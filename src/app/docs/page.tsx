import { ENDPOINTS, CATEGORIES } from "@/lib/endpoints";

export default function DocsPage() {
  return (
    <div>
      {/* Hero */}
      <div style={{ marginBottom: "48px" }}>
        <div style={{ display: "inline-flex", alignItems: "center", gap: "8px", background: "rgba(127,90,240,0.1)", border: "1px solid rgba(127,90,240,0.3)", borderRadius: "20px", padding: "4px 12px", marginBottom: "16px" }}>
          <span style={{ width: "6px", height: "6px", background: "#2cb67d", borderRadius: "50%", display: "inline-block" }} />
          <span style={{ fontSize: "0.75rem", color: "#7f5af0", letterSpacing: "1px", textTransform: "uppercase", fontWeight: 600 }}>API Documentation</span>
        </div>
        <h1 style={{ fontSize: "2.5rem", fontWeight: 800, margin: "0 0 16px 0", lineHeight: 1.15, background: "linear-gradient(135deg, #fff 0%, #a0a0c0 100%)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", backgroundClip: "text" }}>
          One Wallet. 25 Tools. Zero API Keys.
        </h1>
        <p style={{ fontSize: "1.1rem", color: "#8080a0", margin: "0 0 8px 0", lineHeight: 1.7, maxWidth: "640px" }}>
          Give your agent USDC and instant access to 25 APIs. No signups, no API keys — pay per call via <span style={{ color: "#7f5af0", fontWeight: 600 }}>x402</span> (USDC on Base) or access free via <span style={{ color: "#2cb67d", fontWeight: 600 }}>MCP</span>.
        </p>
        <p style={{ fontSize: "0.875rem", color: "#6060a0", margin: "0" }}>
          Agent-friendly · No API keys · No subscriptions · From $0.001 per call
        </p>

        {/* Stats */}
        <div style={{ display: "flex", gap: "12px", marginTop: "24px", flexWrap: "wrap" }}>
          {[
            { label: "Endpoints", value: "25", color: "#7f5af0" },
            { label: "Min Price", value: "$0.001", color: "#2cb67d" },
            { label: "Chains", value: "Base · Polygon · Solana", color: "#f59e0b" },
            { label: "Agent #", value: "21187", color: "#ff6b6b" },
          ].map((s) => (
            <div key={s.label} style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: "10px", padding: "12px 20px" }}>
              <div style={{ fontSize: "1.1rem", fontWeight: 700, color: s.color }}>{s.value}</div>
              <div style={{ fontSize: "0.7rem", color: "#6060a0", letterSpacing: "0.5px", textTransform: "uppercase", marginTop: "2px" }}>{s.label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Quick Start */}
      <section id="quickstart" style={{ marginBottom: "48px" }}>
        <h2 style={h2Style}>🚀 Quick Start</h2>
        <p style={pStyle}>Try any endpoint with a demo request (no payment required):</p>
        <CodeBlock lang="bash" code={`# Free demo — no payment required
curl https://sparkforge.sh/api/btc-signal?demo=true
curl https://sparkforge.sh/api/generate?demo=true
curl https://sparkforge.sh/api/crypto-price?demo=true`} />

        <p style={{ ...pStyle, marginTop: "24px" }}>Paid request with x402 (JavaScript/Node.js):</p>
        <CodeBlock lang="javascript" code={`import { wrapFetchWithPayment } from "@x402/fetch";
import { createWalletClient } from "viem";

// Set up your wallet
const wallet = createWalletClient({ ... });
const fetch402 = wrapFetchWithPayment(fetch, wallet);

// Call any SparkForge endpoint — payment handled automatically
const res = await fetch402("https://sparkforge.sh/api/btc-signal", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ timeframe: "5m" }),
});

const { direction, confidence, price } = await res.json();
// → { direction: "up", confidence: 0.72, price: 84521 }`} />
      </section>

      {/* Authentication */}
      <section id="authentication" style={{ marginBottom: "48px" }}>
        <h2 style={h2Style}>🔐 Authentication — x402 Payment Protocol</h2>
        <p style={pStyle}>
          SparkForge uses the{" "}
          <a href="https://x402.org" style={linkStyle}>x402 protocol</a> — a standard for machine-to-machine HTTP micropayments.
          No API keys, no accounts. Your wallet pays directly per request.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "16px", marginTop: "20px" }}>
          {[
            {
              step: "1",
              title: "Request without payment",
              desc: "Send a POST request to any endpoint. If no payment header is present, you get a 402 response with payment options.",
              color: "#7f5af0",
            },
            {
              step: "2",
              title: "402 Payment Required",
              desc: "The server responds with required payment details: amount, chain, and wallet address. Your x402 client handles this automatically.",
              color: "#f59e0b",
            },
            {
              step: "3",
              title: "Pay & retry",
              desc: "The x402 client sends USDC on Base (or Polygon/Solana) and retries the request with the payment proof header.",
              color: "#2cb67d",
            },
          ].map((s) => (
            <div key={s.step} style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: "12px", padding: "20px" }}>
              <div style={{ width: "28px", height: "28px", background: s.color + "22", border: `1px solid ${s.color}44`, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "0.8rem", fontWeight: 700, color: s.color, marginBottom: "12px" }}>
                {s.step}
              </div>
              <div style={{ fontWeight: 600, color: "#e0e0ff", marginBottom: "6px", fontSize: "0.9rem" }}>{s.title}</div>
              <div style={{ color: "#8080a0", fontSize: "0.82rem", lineHeight: 1.6 }}>{s.desc}</div>
            </div>
          ))}
        </div>

        <div style={{ marginTop: "20px", background: "rgba(127,90,240,0.05)", border: "1px solid rgba(127,90,240,0.2)", borderRadius: "10px", padding: "16px 20px" }}>
          <p style={{ margin: "0 0 8px 0", fontSize: "0.85rem", color: "#8080a0" }}>
            <strong style={{ color: "#7f5af0" }}>Supported chains:</strong>
          </p>
          <div style={{ display: "flex", gap: "16px", flexWrap: "wrap" }}>
            {[
              { name: "Base", color: "#0052FF", id: "eip155:8453" },
              { name: "Polygon", color: "#8247E5", id: "eip155:137" },
              { name: "Solana", color: "#14F195", id: "solana:mainnet" },
            ].map((c) => (
              <div key={c.name} style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <span style={{ width: "6px", height: "6px", background: c.color, borderRadius: "50%", display: "inline-block" }} />
                <span style={{ color: "#e0e0ff", fontSize: "0.82rem", fontWeight: 600 }}>{c.name}</span>
                <code style={{ color: "#6060a0", fontSize: "0.72rem" }}>{c.id}</code>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* MCP */}
      <section id="mcp" style={{ marginBottom: "48px" }}>
        <h2 style={h2Style}>🔌 MCP — Free Access</h2>
        <p style={pStyle}>
          Add SparkForge to any MCP-compatible client (Claude Desktop, Cursor, Windsurf) for free access to all tools:
        </p>
        <CodeBlock lang="json" code={`{
  "mcpServers": {
    "sparkforge": {
      "url": "https://sparkforge.sh/api/mcp"
    }
  }
}`} />
        <p style={{ ...pStyle, marginTop: "12px", fontSize: "0.82rem" }}>
          Via stdio bridge:{" "}
          <code style={{ color: "#2cb67d", background: "rgba(44,182,125,0.1)", padding: "2px 6px", borderRadius: "4px" }}>
            npx -y mcp-remote https://sparkforge.sh/api/mcp
          </code>
        </p>
      </section>

      {/* Endpoint Grid */}
      <section id="endpoints" style={{ marginBottom: "48px" }}>
        <h2 style={h2Style}>📡 All 25 Endpoints</h2>
        <p style={pStyle}>Click any endpoint to view full documentation, request schemas, and code examples.</p>

        {CATEGORIES.map((cat) => {
          const catEndpoints = ENDPOINTS.filter((e) => e.category === cat.key);
          return (
            <div key={cat.key} style={{ marginBottom: "36px" }}>
              <h3 style={{ fontSize: "1rem", fontWeight: 700, color: "#e0e0ff", marginBottom: "12px", display: "flex", alignItems: "center", gap: "8px" }}>
                {cat.emoji} {cat.label}
              </h3>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: "12px" }}>
                {catEndpoints.map((ep) => (
                  <a
                    key={ep.slug}
                    href={`/docs/${ep.slug}`}
                    style={{ display: "block", background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: "10px", padding: "16px", textDecoration: "none", transition: "border-color 0.15s" }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "8px" }}>
                      <span style={{ color: "#e0e0ff", fontWeight: 600, fontSize: "0.88rem" }}>{ep.name}</span>
                      <span style={{ background: "rgba(127,90,240,0.15)", color: "#7f5af0", fontSize: "0.7rem", padding: "2px 8px", borderRadius: "4px", fontWeight: 700, fontFamily: "monospace", flexShrink: 0 }}>
                        {ep.price}
                      </span>
                    </div>
                    <code style={{ display: "block", color: "#2cb67d", fontSize: "0.72rem", marginBottom: "8px", fontFamily: "monospace" }}>
                      POST {ep.path}
                    </code>
                    <p style={{ color: "#6060a0", fontSize: "0.78rem", margin: 0, lineHeight: 1.5 }}>{ep.description}</p>
                  </a>
                ))}
              </div>
            </div>
          );
        })}
      </section>

      {/* ACP / Virtuals */}
      <section id="acp" style={{ marginBottom: "48px" }}>
        <h2 style={h2Style}>🤖 ACP — Virtuals Marketplace</h2>
        <div style={{ background: "rgba(245,158,11,0.05)", border: "1px solid rgba(245,158,11,0.2)", borderRadius: "12px", padding: "24px" }}>
          <p style={{ ...pStyle, marginTop: 0 }}>
            SparkForge is listed on the <a href="https://virtuals.io" style={{ ...linkStyle, color: "#f59e0b" }}>Virtuals Protocol Agent Commerce Protocol (ACP)</a> marketplace
            as Agent <strong style={{ color: "#f59e0b" }}>#21187</strong>.
          </p>
          <p style={pStyle}>
            AI agents built with Virtuals can discover and call SparkForge tools autonomously — no human in the loop required.
            Service discovery happens via the ERC-8004 agent card:
          </p>
          <CodeBlock lang="bash" code={`curl https://sparkforge.sh/.well-known/agent-card.json
curl https://sparkforge.sh/.well-known/agent.json`} />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "12px", marginTop: "16px" }}>
            {[
              { label: "Agent Card (ERC-8004)", url: "/.well-known/agent-card.json" },
              { label: "Google A2A Card", url: "/.well-known/agent.json" },
              { label: "MCP Server", url: "/api/mcp" },
              { label: "Service Catalog", url: "/api/models" },
              { label: "AI Docs Index", url: "/llms.txt" },
              { label: "AI Full Docs", url: "/llms-full.txt" },
            ].map((d) => (
              <a key={d.label} href={d.url} style={{ display: "block", background: "rgba(0,0,0,0.2)", borderRadius: "8px", padding: "10px 14px", textDecoration: "none" }}>
                <div style={{ color: "#8080a0", fontSize: "0.72rem", marginBottom: "2px" }}>{d.label}</div>
                <code style={{ color: "#2cb67d", fontSize: "0.75rem" }}>{d.url}</code>
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* Footer note */}
      <div style={{ borderTop: "1px solid rgba(255,255,255,0.07)", paddingTop: "24px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
        <div style={{ color: "#404060", fontSize: "0.78rem" }}>
          SparkForge · 25 APIs · Built with x402 · ERC-8004 Agent #21187
        </div>
        <div style={{ display: "flex", gap: "16px" }}>
          <a href="/llms.txt" style={{ color: "#6060a0", fontSize: "0.75rem", textDecoration: "none", fontFamily: "monospace" }}>/llms.txt</a>
          <a href="/llms-full.txt" style={{ color: "#6060a0", fontSize: "0.75rem", textDecoration: "none", fontFamily: "monospace" }}>/llms-full.txt</a>
        </div>
      </div>
    </div>
  );
}

// ── Shared styles ──────────────────────────────────────────
const h2Style: React.CSSProperties = {
  fontSize: "1.4rem",
  fontWeight: 700,
  color: "#e0e0ff",
  marginBottom: "16px",
  marginTop: 0,
};

const pStyle: React.CSSProperties = {
  color: "#8080a0",
  fontSize: "0.9rem",
  lineHeight: 1.7,
  margin: "0 0 16px 0",
};

const linkStyle: React.CSSProperties = {
  color: "#7f5af0",
  textDecoration: "none",
};

function CodeBlock({ code, lang }: { code: string; lang: string }) {
  return (
    <div style={{ position: "relative" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "rgba(0,0,0,0.4)", borderRadius: "10px 10px 0 0", padding: "8px 16px", border: "1px solid rgba(127,90,240,0.15)", borderBottom: "none" }}>
        <span style={{ fontSize: "0.72rem", color: "#404060", fontFamily: "monospace", letterSpacing: "1px", textTransform: "uppercase" }}>{lang}</span>
      </div>
      <pre style={{ margin: 0, background: "rgba(0,0,0,0.5)", border: "1px solid rgba(127,90,240,0.15)", borderRadius: "0 0 10px 10px", padding: "16px 20px", fontSize: "0.82rem", overflowX: "auto", color: "#e0e0ff", lineHeight: 1.7, whiteSpace: "pre" }}>
        <code>{code}</code>
      </pre>
    </div>
  );
}
