#!/usr/bin/env bash
# Run from repository root. Keep prior hashed chunks for open payroll sessions.
set -euo pipefail
umask 022
mkdir -p dist
exec 9>dist/.payroll-publish.lock
flock 9
stage=$(mktemp -d dist/.payroll-build.XXXXXXXX)
cleanup() {
  if [[ "$stage" == dist/.payroll-build.???????? ]]; then
    rm -rf -- "$stage"
  fi
}
trap cleanup EXIT
node_modules/.bin/vitest run client/src/pages/hr/registration.test.ts
VITE_APP_BRAND=fiscalstack VITE_PRODUCT_SCOPE=hr node_modules/.bin/vite build --outDir "$PWD/$stage/site"
test -s "$stage/site/index.html"
test -d "$stage/site/assets"
target=dist/payroll-public
mkdir -p "$target"
# Publish the entry point last, after every referenced asset is available.
for item in "$stage/site"/*; do
  [[ "${item##*/}" == index.html ]] || cp -R "$item" "$target/"
done
mv -f "$stage/site/index.html" "$target/index.html"
