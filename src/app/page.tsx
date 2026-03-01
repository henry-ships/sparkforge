export default function Home() {
  const services = [
    { cat: "🎨 Creative", items: [
      { name: "Image Generation", endpoint: "/api/generate", price: "$0.02-0.05", desc: "AI images via Flux Schnell/Dev/Pro", badge: "POPULAR", badgeColor: "#ff6b6b" },
      { name: "Image Resize", endpoint: "/api/image-resize", price: "$0.002", desc: "Resize, convert, optimize images (sharp)" },
      { name: "Meme Generator", endpoint: "/api/meme", price: "$0.01", desc: "Generate memes with custom text overlays" },
      { name: "Video Generation", endpoint: "/api/video", price: "$0.05", desc: "AI video clips from text prompts" },
      { name: "Text to Speech", endpoint: "/api/tts", price: "$0.01", desc: "Natural voice synthesis via ElevenLabs" },
      { name: "Tweet Writer", endpoint: "/api/tweet-writer", price: "$0.01", desc: "AI-generated tweets from prompts", badge: "NEW", badgeColor: "#2cb67d" },
    ]},
    { cat: "📊 Trading & Crypto", items: [
      { name: "BTC Signal", endpoint: "/api/btc-signal", price: "$0.01", desc: "10-indicator TA consensus — direction + confidence" },
      { name: "Crypto Price", endpoint: "/api/crypto-price", price: "$0.01", desc: "Real-time price, 24h change, market cap (CoinGecko)" },
      { name: "Token Research", endpoint: "/api/token-research", price: "$0.01", desc: "Deep token analysis — fundamentals + sentiment" },
      { name: "Wallet Analysis", endpoint: "/api/wallet-analysis", price: "$0.01", desc: "Analyze any wallet — holdings, activity, risk" },
      { name: "Crypto Summarize", endpoint: "/api/crypto-summarize", price: "$0.01", desc: "Market news summary for any token", badge: "NEW", badgeColor: "#2cb67d" },
    ]},
    { cat: "📄 Documents", items: [
      { name: "PDF → Markdown", endpoint: "/api/pdf-to-markdown", price: "$0.005", desc: "Extract text from PDFs, return as Markdown" },
      { name: "HTML → Markdown", endpoint: "/api/markdown", price: "$0.001", desc: "Convert any webpage to clean Markdown" },
      { name: "Summarize Text", endpoint: "/api/summarize", price: "$0.005", desc: "Extractive text summarization" },
      { name: "Smart Summarize", endpoint: "/api/smart-summarize", price: "$0.02", desc: "AI summaries — bullet points, executive, technical, ELI5", badge: "NEW", badgeColor: "#2cb67d" },
    ]},
    { cat: "🌐 Web", items: [
      { name: "Web Search", endpoint: "/api/search", price: "$0.005", desc: "Search the web via Brave Search API", badge: "NEW", badgeColor: "#2cb67d" },
      { name: "Site Crawl", endpoint: "/api/site-crawl", price: "$0.02", desc: "Crawl a website — follow links, extract content", badge: "NEW", badgeColor: "#2cb67d" },
      { name: "Web Scrape", endpoint: "/api/scrape", price: "$0.01", desc: "Extract clean content from any URL" },
      { name: "Screenshot", endpoint: "/api/screenshot", price: "$0.005", desc: "Capture any webpage as PNG" },
      { name: "URL Metadata", endpoint: "/api/url-metadata", price: "$0.001", desc: "OG tags, title, favicon, canonical extraction" },
    ]},
    { cat: "🛠️ Developer", items: [
      { name: "Code Review", endpoint: "/api/code-review", price: "$0.02", desc: "AI-powered code review with suggestions" },
      { name: "QR Code", endpoint: "/api/qrcode", price: "$0.001", desc: "Generate QR codes from any text/URL" },
      { name: "JSON Validate", endpoint: "/api/json-validate", price: "$0.001", desc: "Validate JSON + optional schema check" },
      { name: "Text Diff", endpoint: "/api/diff", price: "$0.001", desc: "Unified diff between two texts" },
      { name: "Detect Language", endpoint: "/api/detect-language", price: "$0.001", desc: "Language detection for 10+ languages" },
      { name: "Email Verify", endpoint: "/api/email-verify", price: "$0.005", desc: "Validate email addresses + deliverability" },
      { name: "Domain Check", endpoint: "/api/domain-check", price: "$0.005", desc: "Domain availability + DNS info" },
      { name: "File Convert", endpoint: "/api/convert", price: "$0.005", desc: "CSV↔JSON, Markdown→HTML, HTML→text", badge: "NEW", badgeColor: "#2cb67d" },
      { name: "OCR", endpoint: "/api/ocr", price: "$0.02", desc: "Extract text from images — AI-powered vision OCR", badge: "NEW", badgeColor: "#2cb67d" },
    ]},
    { cat: "🤖 Agent Infrastructure", items: [
      { name: "KV Store", endpoint: "/api/store", price: "$0.001", desc: "Key-value storage with TTL — agent memory between sessions", badge: "NEW", badgeColor: "#2cb67d" },
      { name: "Structured Extract", endpoint: "/api/extract", price: "$0.03", desc: "Extract structured data from any URL using your schema", badge: "NEW", badgeColor: "#2cb67d" },
      { name: "Agent Messaging", endpoint: "/api/notify", price: "$0.005", desc: "Agent-to-agent inbox — payments prevent spam", badge: "NEW", badgeColor: "#2cb67d" },
      { name: "Scheduled Tasks", endpoint: "/api/cron", price: "$0.01", desc: "Register webhooks on cron schedules", badge: "NEW", badgeColor: "#2cb67d" },
    ]},
  ];

  const chains = [
    { name: "Base", id: "eip155:8453", wallet: "0x6dC88e65c36c256ed6937f83c4b22CBbBE1894FD", color: "#0052FF" },
    { name: "Polygon", id: "eip155:137", wallet: "0x6dC88e65c36c256ed6937f83c4b22CBbBE1894FD", color: "#8247E5" },
    { name: "Solana", id: "solana:mainnet", wallet: "4sXKC6iebDdYvB3adXG4tf96WaT9ooW1EAWT93ydSrFQ", color: "#14F195" },
  ];

  return (
    <main style={{ minHeight: "100vh", background: "linear-gradient(135deg, #0a0a0f 0%, #1a0a2e 50%, #0a1628 100%)", color: "#e0e0ff", fontFamily: "'SF Mono', 'Fira Code', monospace", padding: "0" }}>
      <div style={{ maxWidth: "800px", margin: "0 auto", padding: "80px 24px 40px" }}>
        <div style={{ marginBottom: "8px", color: "#7f5af0", fontSize: "14px", letterSpacing: "2px" }}>
          SPARKFORGE — AGENT UTILITY API
        </div>
        <h1 style={{ fontSize: "clamp(2rem, 5vw, 3.5rem)", fontWeight: 800, background: "linear-gradient(135deg, #7f5af0, #2cb67d, #ff6b6b)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", backgroundClip: "text", margin: "0 0 16px 0", lineHeight: 1.1 }}>
          ⚡ SparkForge
        </h1>
        <p style={{ fontSize: "1.2rem", color: "#a0a0c0", margin: "0 0 8px 0", lineHeight: 1.6 }}>
          33 utility APIs for AI agents. Pay per call with USDC.
          No API keys. No subscriptions. No accounts.
        </p>
        <p style={{ color: "#7f5af0", fontSize: "0.9rem", margin: "0 0 4px 0" }}>
          x402 payments on Base · Polygon · Solana
        </p>
        <p style={{ color: "#2cb67d", fontSize: "0.85rem" }}>
          Free access via MCP · ERC-8004 Agent #21187
        </p>

        {/* Stats bar */}
        <div style={{ display: "flex", gap: "16px", marginTop: "24px", flexWrap: "wrap" }}>
          {[
            { label: "Services", value: "33" },
            { label: "Chains", value: "3" },
            { label: "MCP Tools", value: "33" },
            { label: "Cheapest", value: "$0.001" },
          ].map((s) => (
            <div key={s.label} style={{ background: "rgba(127, 90, 240, 0.1)", border: "1px solid rgba(127, 90, 240, 0.2)", borderRadius: "8px", padding: "12px 16px", textAlign: "center" }}>
              <div style={{ fontSize: "1.3rem", fontWeight: 800, color: "#7f5af0" }}>{s.value}</div>
              <div style={{ fontSize: "0.7rem", color: "#6060a0", letterSpacing: "1px", textTransform: "uppercase" }}>{s.label}</div>
            </div>
          ))}
        </div>
      </div>

      <div style={{ maxWidth: "800px", margin: "0 auto", padding: "0 24px 80px", display: "flex", flexDirection: "column", gap: "24px" }}>

        {/* MCP Quick Start */}
        <section style={cardStyle}>
          <h2 style={headingStyle}>🔌 MCP — Free Access (Claude, Cursor, Windsurf)</h2>
          <p style={subtextStyle}>Add SparkForge to your MCP config — all 33 tools, free:</p>
          <pre style={codeStyle}>
{`{
  "mcpServers": {
    "sparkforge": {
      "url": "https://sparkforge.sh/api/mcp"
    }
  }
}`}
          </pre>
          <p style={{ ...subtextStyle, marginTop: "12px", fontSize: "0.8rem" }}>
            Or via stdio bridge: <code style={{ color: "#2cb67d" }}>npx -y mcp-remote https://sparkforge.sh/api/mcp</code>
          </p>
        </section>

        {/* Services */}
        {services.map((cat) => (
          <section key={cat.cat} style={cardStyle}>
            <h2 style={headingStyle}>{cat.cat}</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {cat.items.map((s) => (
                <div key={s.endpoint} style={modelCardStyle}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <strong style={{ color: "#e0e0ff", fontSize: "0.9rem" }}>{s.name}</strong>
                      {s.badge && (
                        <span style={{ fontSize: "0.6rem", padding: "2px 6px", borderRadius: "4px", background: (s.badgeColor || "#7f5af0") + "22", color: s.badgeColor || "#7f5af0", letterSpacing: "1px", fontWeight: 700 }}>
                          {s.badge}
                        </span>
                      )}
                    </div>
                    <strong style={{ color: "#7f5af0" }}>{s.price}</strong>
                  </div>
                  <code style={{ color: "#2cb67d", fontSize: "0.75rem" }}>POST {s.endpoint}</code>
                  <div style={{ color: "#6060a0", fontSize: "0.78rem", marginTop: "4px" }}>{s.desc}</div>
                </div>
              ))}
            </div>
          </section>
        ))}

        {/* x402 Quick Start */}
        <section style={cardStyle}>
          <h2 style={headingStyle}>🚀 x402 Quick Start</h2>
          <p style={subtextStyle}>Try any endpoint (free demo, no payment):</p>
          <pre style={codeStyle}>
{`curl https://sparkforge.sh/api/btc-signal?demo=true
curl https://sparkforge.sh/api/generate?demo=true
curl https://sparkforge.sh/api/crypto-price?demo=true`}
          </pre>
          <p style={{ ...subtextStyle, marginTop: "16px" }}>Paid request with x402 (Node.js):</p>
          <pre style={codeStyle}>
{`import { wrapFetchWithPayment } from "@x402/fetch";

const fetch402 = wrapFetchWithPayment(fetch, wallet);

const res = await fetch402("https://sparkforge.sh/api/btc-signal", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ timeframe: "5m" }),
});

const { direction, confidence, price, indicators } = await res.json();
// → { direction: "up", confidence: 0.72, price: 84521, indicators: {...} }`}
          </pre>
        </section>

        {/* Multi-chain */}
        <section style={cardStyle}>
          <h2 style={headingStyle}>⛓️ Multi-Chain Payments</h2>
          <p style={subtextStyle}>
            Every endpoint accepts USDC on 3 chains. Hit any endpoint without payment to get a 402 response listing all options.
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "16px" }}>
            {chains.map((c) => (
              <div key={c.name} style={infoRow}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: c.color, display: "inline-block" }} />
                  <span style={{ color: "#e0e0ff", fontWeight: 700, fontSize: "0.85rem" }}>{c.name}</span>
                  <span style={{ color: "#6060a0", fontSize: "0.75rem" }}>{c.id}</span>
                </div>
                <code style={{ color: "#2cb67d", fontSize: "0.65rem" }}>{c.wallet.slice(0, 12)}...{c.wallet.slice(-6)}</code>
              </div>
            ))}
          </div>
        </section>

        {/* Discovery */}
        <section style={cardStyle}>
          <h2 style={headingStyle}>🔍 Agent Discovery</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {[
              { label: "ERC-8004 Agent Card", url: "https://sparkforge.sh/.well-known/agent-card.json" },
              { label: "Google A2A Card", url: "https://sparkforge.sh/.well-known/agent.json" },
              { label: "MCP Server", url: "https://sparkforge.sh/api/mcp" },
              { label: "Service Catalog", url: "https://sparkforge.sh/api/models" },
            ].map((d) => (
              <div key={d.label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 12px", background: "rgba(0,0,0,0.2)", borderRadius: "6px" }}>
                <span style={{ color: "#8080a0", fontSize: "0.8rem" }}>{d.label}</span>
                <a href={d.url} style={{ color: "#2cb67d", fontSize: "0.75rem", textDecoration: "none" }}>{d.url.replace("https://sparkforge.sh", "")}</a>
              </div>
            ))}
          </div>
        </section>

        {/* Footer */}
        <footer style={{ textAlign: "center", color: "#404060", fontSize: "0.8rem", paddingTop: "16px", borderTop: "1px solid #1a1a3a" }}>
          <p>
            Built with{" "}
            <a href="https://x402.org" style={linkStyle}>x402</a> ·{" "}
            <a href="https://eips.ethereum.org/EIPS/eip-8004" style={linkStyle}>ERC-8004</a> ·{" "}
            <a href="https://fal.ai" style={{ color: "#2cb67d", textDecoration: "none" }}>fal.ai</a> · Next.js on Vercel
          </p>
          <p style={{ marginTop: "4px" }}>
            Agent #21187 · Base · Polygon · Solana
          </p>
        </footer>
      </div>
    </main>
  );
}

const cardStyle: React.CSSProperties = { background: "rgba(255, 255, 255, 0.03)", border: "1px solid rgba(127, 90, 240, 0.2)", borderRadius: "12px", padding: "24px" };
const headingStyle: React.CSSProperties = { fontSize: "1.1rem", fontWeight: 700, margin: "0 0 12px 0", color: "#e0e0ff" };
const subtextStyle: React.CSSProperties = { fontSize: "0.9rem", color: "#8080a0", margin: "0", lineHeight: 1.6 };
const codeStyle: React.CSSProperties = { display: "block", background: "rgba(0, 0, 0, 0.4)", border: "1px solid rgba(127, 90, 240, 0.15)", borderRadius: "8px", padding: "16px", fontSize: "0.78rem", overflowX: "auto", color: "#2cb67d", marginTop: "8px", lineHeight: 1.6, whiteSpace: "pre" };
const infoRow: React.CSSProperties = { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 12px", background: "rgba(0, 0, 0, 0.2)", borderRadius: "6px" };
const linkStyle: React.CSSProperties = { color: "#7f5af0", textDecoration: "none" };
const modelCardStyle: React.CSSProperties = { padding: "12px 16px", background: "rgba(0, 0, 0, 0.2)", border: "1px solid rgba(127, 90, 240, 0.1)", borderRadius: "8px" };
