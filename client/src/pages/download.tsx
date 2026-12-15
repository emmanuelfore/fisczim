import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useLocation } from "wouter";
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  HardDrive,
  Monitor,
  ShieldCheck,
  Smartphone,
  Link2,
} from "lucide-react";
import { useBranding } from "@/hooks/use-branding";

const C = {
  navy: "#0D1B2A",
  slate: "#1E2D3D",
  steel: "#6B7F96",
  ash: "#F0EEE9",
  white: "#FFFFFF",
  line: "rgba(13,27,42,0.10)",
};

const ANDROID_URL = "/downloads/fieldpos-android.apk";
const WINDOWS_URL = "/downloads/fiscalstack-pos-windows.exe";

type Artifact = {
  version?: string | null;
  file?: string;
  size?: number;
  updated?: string;
  available?: boolean;
};

type Manifest = {
  android?: Artifact;
  windows?: Artifact;
};

function formatBytes(bytes?: number): string | null {
  if (!bytes || bytes <= 0) return null;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${mb.toFixed(1)} MB`;
}

function detectPlatform(): "android" | "windows" | "other" {
  if (typeof navigator === "undefined") return "other";
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes("android")) return "android";
  if (ua.includes("windows")) return "windows";
  return "other";
}

function CopyLinkButton({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    const absolute = `${window.location.origin}${url}`;
    try {
      await navigator.clipboard.writeText(absolute);
    } catch {
      // Older browsers / insecure contexts: fall back to a temporary input.
      const input = document.createElement("input");
      input.value = absolute;
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      document.body.removeChild(input);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <button
      type="button"
      onClick={copy}
      title="Copy link"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        border: `1px solid ${C.line}`,
        background: C.white,
        color: C.steel,
        borderRadius: 9999,
        padding: "6px 12px",
        fontSize: 12,
        fontWeight: 600,
        cursor: "pointer",
        transition: "all .15s ease",
      }}
    >
      {copied ? <Check size={13} /> : <Copy size={13} />}
      {copied ? "Copied" : "Copy link"}
    </button>
  );
}

type CardProps = {
  icon: typeof Smartphone;
  title: string;
  subtitle: string;
  artifact?: Artifact;
  href: string;
  downloadName: string;
  recommended: boolean;
  requirements: string[];
  steps: string[];
  accent: string;
};

function DownloadCard({
  icon: Icon,
  title,
  subtitle,
  artifact,
  href,
  downloadName,
  recommended,
  requirements,
  steps,
  accent,
}: CardProps) {
  const size = formatBytes(artifact?.size);
  const version = artifact?.version;

  return (
    <div
      className="relative flex flex-col overflow-hidden"
      style={{
        background: C.white,
        border: `1px solid ${recommended ? accent : C.line}`,
        borderRadius: 24,
        padding: "clamp(22px, 3vw, 34px)",
        boxShadow: recommended
          ? `0 24px 70px ${accent}22`
          : "0 12px 40px rgba(13,27,42,0.06)",
      }}
    >
      {recommended && (
        <span
          style={{
            position: "absolute",
            top: 18,
            right: 18,
            background: accent,
            color: "#fff",
            borderRadius: 9999,
            padding: "4px 12px",
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: "0.04em",
            textTransform: "uppercase",
          }}
        >
          Recommended
        </span>
      )}

      <div
        style={{
          width: 54,
          height: 54,
          borderRadius: 16,
          display: "grid",
          placeItems: "center",
          background: `${accent}14`,
          color: accent,
          marginBottom: 18,
        }}
      >
        <Icon size={27} strokeWidth={1.8} />
      </div>

      <h3
        style={{
          margin: 0,
          fontSize: "clamp(20px, 2.4vw, 25px)",
          fontWeight: 800,
          letterSpacing: "-0.02em",
          color: C.navy,
        }}
      >
        {title}
      </h3>
      <p style={{ margin: "8px 0 0", color: C.steel, fontSize: 14, lineHeight: 1.6 }}>
        {subtitle}
      </p>

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 8,
          margin: "18px 0 22px",
          fontSize: 12,
          fontWeight: 600,
          color: C.slate,
        }}
      >
        {version && (
          <span style={chipStyle}>
            <HardDrive size={12} /> v{version}
          </span>
        )}
        {size && <span style={chipStyle}>{size}</span>}
        {artifact?.updated && <span style={chipStyle}>Updated {artifact.updated}</span>}
      </div>

      <a
        href={href}
        download={downloadName}
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 10,
          width: "100%",
          background: accent,
          color: "#fff",
          borderRadius: 9999,
          padding: "14px 22px",
          fontSize: 15,
          fontWeight: 700,
          textDecoration: "none",
          boxShadow: `0 10px 28px ${accent}44`,
          transition: "transform .15s ease",
        }}
        onMouseEnter={(e) => {
          (e.currentTarget as HTMLAnchorElement).style.transform = "translateY(-1px)";
        }}
        onMouseLeave={(e) => {
          (e.currentTarget as HTMLAnchorElement).style.transform = "translateY(0)";
        }}
      >
        <Download size={18} /> Download for {title.split(" ")[0]}
      </a>

      <div style={{ marginTop: 20 }}>
        <p style={labelStyle}>Requirements</p>
        <ul style={listStyle}>
          {requirements.map((item) => (
            <li key={item} style={listItemStyle}>
              <Check size={14} color={accent} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>

      <div style={{ marginTop: 18 }}>
        <p style={labelStyle}>How to install</p>
        <ol style={{ ...listStyle, listStyle: "none" }}>
          {steps.map((step, index) => (
            <li key={step} style={listItemStyle}>
              <span
                style={{
                  flexShrink: 0,
                  width: 18,
                  height: 18,
                  borderRadius: 9999,
                  background: `${accent}18`,
                  color: accent,
                  fontSize: 11,
                  fontWeight: 800,
                  display: "grid",
                  placeItems: "center",
                }}
              >
                {index + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

const chipStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 5,
  background: C.ash,
  borderRadius: 9999,
  padding: "4px 10px",
};

const labelStyle: CSSProperties = {
  margin: "0 0 8px",
  fontSize: 11,
  fontWeight: 800,
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  color: C.steel,
};

const listStyle: CSSProperties = {
  margin: 0,
  padding: 0,
  listStyle: "none",
  display: "flex",
  flexDirection: "column",
  gap: 8,
  fontSize: 13,
  lineHeight: 1.5,
  color: C.slate,
};

const listItemStyle: CSSProperties = {
  display: "flex",
  alignItems: "flex-start",
  gap: 8,
};

export default function DownloadPage() {
  const { brand } = useBranding();
  const [, setLocation] = useLocation();
  const platform = useMemo(detectPlatform, []);
  const [manifest, setManifest] = useState<Manifest | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/downloads/manifest.json", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: Manifest | null) => {
        if (!cancelled) setManifest(data);
      })
      .catch(() => {
        /* No manifest yet — cards still work, just without version/size. */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const accent = brand.primaryColorHex;

  return (
    <div style={{ minHeight: "100vh", background: C.ash, color: C.navy }}>
      {/* Nav */}
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 20,
          background: "rgba(240,238,233,0.85)",
          backdropFilter: "blur(18px)",
          borderBottom: `1px solid ${C.line}`,
        }}
      >
        <div
          style={{
            maxWidth: 1080,
            margin: "0 auto",
            padding: "14px clamp(18px, 4vw, 32px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
          }}
        >
          <button
            type="button"
            onClick={() => setLocation("/")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              background: "none",
              border: "none",
              cursor: "pointer",
              color: C.slate,
              fontSize: 13,
              fontWeight: 600,
              padding: 0,
            }}
          >
            <ArrowLeft size={16} /> Back
          </button>
          <img src={brand.logo} alt={brand.name} style={{ height: 30, width: "auto" }} />
          <a
            href="/auth"
            style={{
              fontSize: 13,
              fontWeight: 700,
              color: "#fff",
              background: accent,
              borderRadius: 9999,
              padding: "8px 18px",
              textDecoration: "none",
            }}
          >
            Sign in
          </a>
        </div>
      </header>

      <main
        style={{
          maxWidth: 1080,
          margin: "0 auto",
          padding: "clamp(36px, 6vw, 72px) clamp(18px, 4vw, 32px) 64px",
        }}
      >
        {/* Hero */}
        <div style={{ maxWidth: 720, margin: "0 auto", textAlign: "center" }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              background: `${accent}12`,
              color: accent,
              borderRadius: 9999,
              padding: "6px 14px",
              fontSize: 12,
              fontWeight: 700,
              marginBottom: 20,
            }}
          >
            <ShieldCheck size={14} /> Official downloads
          </span>
          <h1
            style={{
              margin: 0,
              fontSize: "clamp(30px, 5vw, 50px)",
              lineHeight: 1.08,
              letterSpacing: "-0.035em",
              fontWeight: 800,
            }}
          >
            Get {brand.name} on every device
          </h1>
          <p
            style={{
              margin: "16px auto 0",
              maxWidth: 560,
              fontSize: "clamp(15px, 2vw, 17px)",
              lineHeight: 1.65,
              color: C.steel,
            }}
          >
            Download the mobile point-of-sale for Android or the desktop POS for
            Windows. Both work offline and sync automatically when you reconnect.
          </p>
        </div>

        {/* Cards */}
        <div
          className="grid gap-6 md:grid-cols-2"
          style={{ marginTop: "clamp(32px, 5vw, 52px)", alignItems: "stretch" }}
        >
          <DownloadCard
            icon={Smartphone}
            title="Android"
            subtitle="FieldPOS mobile app for phones and handheld terminals — sell, print receipts and track stock from anywhere."
            artifact={manifest?.android}
            href={ANDROID_URL}
            downloadName="fieldpos-android.apk"
            recommended={platform === "android"}
            accent={accent}
            requirements={[
              "Android 8.0 (Oreo) or newer",
              "Allow installs from this browser when prompted",
              "Optional: Bluetooth or built-in thermal printer",
            ]}
            steps={[
              "Tap the download button above",
              "Open the downloaded APK from your notifications",
              "Allow “Install unknown apps” for your browser",
              "Open FieldPOS and sign in with your account",
            ]}
          />

          <DownloadCard
            icon={Monitor}
            title="Windows"
            subtitle="Full desktop POS for tills and back-office machines, with direct fiscal printer and serial-port support."
            artifact={manifest?.windows}
            href={WINDOWS_URL}
            downloadName="fiscalstack-pos-windows.exe"
            recommended={platform === "windows"}
            accent={accent}
            requirements={[
              "Windows 10 or 11 (64-bit)",
              "Administrator rights to install",
              "Internet connection for first sign-in and sync",
            ]}
            steps={[
              "Click the download button above",
              "Run the downloaded Setup file",
              "If SmartScreen appears, choose “More info” → “Run anyway”",
              "Launch Fiscal Stack POS and sign in",
            ]}
          />
        </div>

        {/* Stable links */}
        <section
          style={{
            marginTop: "clamp(32px, 5vw, 52px)",
            background: C.white,
            border: `1px solid ${C.line}`,
            borderRadius: 24,
            padding: "clamp(22px, 3vw, 32px)",
          }}
        >
          <h2
            style={{
              margin: 0,
              fontSize: 19,
              fontWeight: 800,
              letterSpacing: "-0.02em",
            }}
          >
            Shareable download links
          </h2>
          <p style={{ margin: "6px 0 20px", color: C.steel, fontSize: 14, lineHeight: 1.6 }}>
            These links always point at the latest release, so you can print them on
            packaging, put them on a QR code, or send them to a customer.
          </p>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {[
              { label: "Download page", path: "/download", icon: Link2 },
              { label: "Android APK", path: "/download/android", icon: Smartphone },
              { label: "Windows installer", path: "/download/windows", icon: Monitor },
            ].map(({ label, path, icon: Icon }) => (
              <div
                key={path}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  flexWrap: "wrap",
                  border: `1px solid ${C.line}`,
                  borderRadius: 14,
                  padding: "12px 14px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                  <Icon size={17} color={accent} style={{ flexShrink: 0 }} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: C.steel }}>
                      {label}
                    </div>
                    <code
                      style={{
                        fontSize: 13,
                        color: C.navy,
                        wordBreak: "break-all",
                      }}
                    >
                      {typeof window !== "undefined" ? window.location.origin : ""}
                      {path}
                    </code>
                  </div>
                </div>
                <CopyLinkButton url={path} />
              </div>
            ))}
          </div>
        </section>

        {/* Notes */}
        <section
          className="grid gap-4 md:grid-cols-2"
          style={{ marginTop: 20 }}
        >
          <div style={noteStyle}>
            <h3 style={noteTitleStyle}>Using an iPhone or iPad?</h3>
            <p style={noteTextStyle}>
              iOS apps are distributed through Apple’s App Store and TestFlight
              rather than a direct file. Contact{" "}
              <a href={`mailto:${brand.supportEmail}`} style={{ color: accent, fontWeight: 600 }}>
                {brand.supportEmail}
              </a>{" "}
              to be added to the TestFlight beta.
            </p>
          </div>
          <div style={noteStyle}>
            <h3 style={noteTitleStyle}>Need help installing?</h3>
            <p style={noteTextStyle}>
              Our team can walk you through setup, printer pairing and your first
              fiscal receipt. Reach us at{" "}
              <a href={`mailto:${brand.supportEmail}`} style={{ color: accent, fontWeight: 600 }}>
                {brand.supportEmail}
              </a>
              .
            </p>
          </div>
        </section>

        <footer
          style={{
            marginTop: 40,
            textAlign: "center",
            fontSize: 12,
            color: C.steel,
          }}
        >
          © {new Date().getFullYear()} {brand.name}. All downloads are the official
          signed releases.
        </footer>
      </main>
    </div>
  );
}

const noteStyle: CSSProperties = {
  background: "rgba(255,255,255,0.6)",
  border: `1px solid ${C.line}`,
  borderRadius: 18,
  padding: "20px 22px",
};

const noteTitleStyle: CSSProperties = {
  margin: 0,
  fontSize: 15,
  fontWeight: 800,
  color: C.navy,
};

const noteTextStyle: CSSProperties = {
  margin: "6px 0 0",
  fontSize: 13,
  lineHeight: 1.6,
  color: C.steel,
};
