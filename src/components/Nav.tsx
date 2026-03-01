"use client";

export default function Nav() {
  return (
    <nav
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        zIndex: 100,
        background: "rgba(10, 10, 15, 0.85)",
        backdropFilter: "blur(12px)",
        WebkitBackdropFilter: "blur(12px)",
        borderBottom: "1px solid rgba(127, 90, 240, 0.15)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 24px",
        height: "56px",
        fontFamily: "'SF Mono', 'Fira Code', monospace",
      }}
    >
      <a
        href="/"
        style={{
          display: "flex",
          alignItems: "center",
          gap: "8px",
          textDecoration: "none",
          color: "#e0e0ff",
          fontWeight: 800,
          fontSize: "1rem",
          letterSpacing: "-0.3px",
        }}
      >
        <span style={{ color: "#7f5af0" }}>⚡</span>
        <span>SparkForge</span>
      </a>

      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
        {[
          { label: "Home", href: "/" },
          { label: "Docs", href: "/docs" },
          { label: "Blog", href: "/blog" },
        ].map((link) => (
          <a
            key={link.href}
            href={link.href}
            style={{
              color: "#8080a0",
              textDecoration: "none",
              fontSize: "0.82rem",
              padding: "6px 12px",
              borderRadius: "6px",
              transition: "color 0.15s, background 0.15s",
              letterSpacing: "0.5px",
            }}
            onMouseEnter={(e) => {
              (e.currentTarget as HTMLAnchorElement).style.color = "#e0e0ff";
              (e.currentTarget as HTMLAnchorElement).style.background = "rgba(127, 90, 240, 0.1)";
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLAnchorElement).style.color = "#8080a0";
              (e.currentTarget as HTMLAnchorElement).style.background = "transparent";
            }}
          >
            {link.label}
          </a>
        ))}

        <a
          href="https://github.com/henry-ships/sparkforge-mcp-server"
          target="_blank"
          rel="noopener noreferrer"
          style={{
            marginLeft: "8px",
            background: "rgba(127, 90, 240, 0.15)",
            border: "1px solid rgba(127, 90, 240, 0.3)",
            color: "#7f5af0",
            textDecoration: "none",
            fontSize: "0.78rem",
            padding: "6px 14px",
            borderRadius: "6px",
            fontWeight: 700,
            letterSpacing: "0.5px",
          }}
        >
          MCP ↗
        </a>
      </div>
    </nav>
  );
}
