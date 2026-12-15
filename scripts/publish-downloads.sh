#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Publish the mobile (Android) and desktop (Windows) installers.
#
# Picks the newest build artifacts, copies them into ./downloads with stable
# filenames, and writes a manifest that the /download page reads.
#
# The files are served by the app at:
#   /downloads/fieldpos-android.apk
#   /downloads/fiscalstack-pos-windows.exe
#
# Usage:
#   ./scripts/publish-downloads.sh              # copy artifacts locally
#   ./scripts/publish-downloads.sh --upload     # copy, then sync to the server
#
# For --upload, set:
#   DEPLOY_HOST=user@your-server
#   DEPLOY_PATH=/var/www/fisczim                # optional, this is the default
#
# Binaries are intentionally NOT committed to git (the desktop installer is
# larger than GitHub's 100 MB file limit). Upload them to the server once with
# --upload; they then survive every `git pull` + rebuild.
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail
shopt -s nullglob

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="$ROOT/downloads"

# Return the most recently modified file among the arguments.
newest() {
  local newest_file=""
  local candidate
  for candidate in "$@"; do
    [[ -f "$candidate" ]] || continue
    if [[ -z "$newest_file" || "$candidate" -nt "$newest_file" ]]; then
      newest_file="$candidate"
    fi
  done
  printf '%s' "$newest_file"
}

# Read the version out of a JSON file (app.json / package.json).
json_version() {
  node -e '
    const fs = require("fs");
    const json = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    process.stdout.write(String((json.expo && json.expo.version) || json.version || ""));
  ' "$1"
}

mkdir -p "$DEST"

# Optional explicit overrides (otherwise the newest build artifacts are used):
#   ANDROID_APK=/path/to/FieldPOS-production.apk \
#   WINDOWS_INSTALLER=/path/to/Setup.exe \
#   ./scripts/publish-downloads.sh
APK="${ANDROID_APK:-}"
if [[ -z "$APK" ]]; then
  APK="$(newest \
    "$ROOT"/mobile/build-*.apk \
    "$ROOT"/mobile/android/app/build/outputs/apk/release/*.apk \
    "$ROOT"/mobile/android/app/build/outputs/apk/debug/*.apk)"
fi

EXE="${WINDOWS_INSTALLER:-}"
if [[ -z "$EXE" ]]; then
  EXE="$(newest \
    "$ROOT"/desktop/dist/*Setup*.exe \
    "$ROOT"/desktop/dist/*.exe)"
fi

APK_VERSION=""
EXE_VERSION=""

if [[ -n "$APK" ]]; then
  cp -pf "$APK" "$DEST/fieldpos-android.apk"
  APK_VERSION="$(json_version "$ROOT/mobile/app.json" || true)"
  echo "✅ Android  $(basename "$APK") -> fieldpos-android.apk"
else
  echo "⚠  No Android APK found (build one with: cd mobile && npx eas build -p android --profile production)"
fi

if [[ -n "$EXE" ]]; then
  cp -pf "$EXE" "$DEST/fiscalstack-pos-windows.exe"
  EXE_VERSION="$(json_version "$ROOT/desktop/package.json" || true)"
  echo "✅ Windows  $(basename "$EXE") -> fiscalstack-pos-windows.exe"
else
  echo "⚠  No Windows installer found (build one with: npm run desktop:build)"
fi

# Manifest consumed by /download to show version, size and last-updated date.
node - "$DEST" "$APK_VERSION" "$EXE_VERSION" <<'NODE'
const fs = require("fs");
const path = require("path");

const [dest, apkVersion, exeVersion] = process.argv.slice(2);

function entry(file, version) {
  const full = path.join(dest, file);
  if (!fs.existsSync(full)) return { version: version || null, available: false };
  const stat = fs.statSync(full);
  return {
    version: version || null,
    file,
    size: stat.size,
    updated: stat.mtime.toISOString().slice(0, 10),
    available: true,
  };
}

const manifest = {
  generatedAt: new Date().toISOString(),
  android: entry("fieldpos-android.apk", apkVersion),
  windows: entry("fiscalstack-pos-windows.exe", exeVersion),
};

fs.writeFileSync(
  path.join(dest, "manifest.json"),
  JSON.stringify(manifest, null, 2) + "\n",
);
NODE

echo "📦 Wrote $DEST/manifest.json"

if [[ "${1:-}" == "--upload" ]]; then
  : "${DEPLOY_HOST:?Set DEPLOY_HOST=user@your-server before using --upload}"
  DEPLOY_PATH="${DEPLOY_PATH:-/var/www/fisczim}"
  echo "🚀 Uploading to $DEPLOY_HOST:$DEPLOY_PATH/downloads"
  ssh "$DEPLOY_HOST" "mkdir -p '$DEPLOY_PATH/downloads'"
  rsync -avh --progress "$DEST/" "$DEPLOY_HOST:$DEPLOY_PATH/downloads/"
  echo "✅ Upload complete"
  echo "   https://fiscalstack.co.zw/download"
  echo "   https://fiscalstack.co.zw/download/android"
  echo "   https://fiscalstack.co.zw/download/windows"
fi
