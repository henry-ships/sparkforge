import { notFound } from "next/navigation";
import { ENDPOINTS, getEndpointBySlug, CATEGORIES } from "@/lib/endpoints";
import type { Metadata } from "next";

export async function generateStaticParams() {
  return ENDPOINTS.map((ep) => ({ endpoint: ep.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ endpoint: string }> }): Promise<Metadata> {
  const { endpoint } = await params;
  const ep = getEndpointBySlug(endpoint);
  if (!ep) return { title: "Not Found" };
  return {
    title: `${ep.name} — SparkForge API Docs`,
    description: ep.longDescription,
  };
}

export default async function EndpointPage({ params }: { params: Promise<{ endpoint: string }> }) {
  const { endpoint } = await params;
  const ep = getEndpointBySlug(endpoint);
  if (!ep) notFound();

  const category = CATEGORIES.find((c) => c.key === ep.category);

  // Prev/next navigation
  const epIndex = ENDPOINTS.findIndex((e) => e.slug === ep.slug);
  const prevEp = epIndex > 0 ? ENDPOINTS[epIndex - 1] : null;
  const nextEp = epIndex < ENDPOINTS.length - 1 ? ENDPOINTS[epIndex + 1] : null;

  return (
    <div>
      {/* Breadcrumb */}
      <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "24px", fontSize: "0.8rem", color: "#6060a0" }}>
        <a href="/docs" style={{ color: "#6060a0", textDecoration: "none" }}>Docs</a>
        <span>›</span>
        <span style={{ color: "#8080a0" }}>{category?.emoji} {category?.label}</span>
        <span>›</span>
        <span style={{ color: "#e0e0ff" }}>{ep.name}</span>
      </div>

      {/* Header */}
      <div style={{ marginBottom: "40px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "12px", flexWrap: "wrap" }}>
          <span style={{ background: "rgba(44,182,125,0.15)", color: "#2cb67d", padding: "4px 10px", borderRadius: "6px", fontSize: "0.75rem", fontWeight: 700, fontFamily: "monospace" }}>
            {ep.method}
          </span>
          <code style={{ color: "#e0e0ff", fontSize: "1rem", fontFamily: "monospace", fontWeight: 600 }}>
            {ep.path}
          </code>
          <span style={{ background: "rgba(127,90,240,0.15)", color: "#7f5af0", padding: "4px 10px", borderRadius: "6px", fontSize: "0.75rem", fontWeight: 700 }}>
            {ep.price}
          </span>
        </div>
        <h1 style={{ fontSize: "2rem", fontWeight: 800, color: "#ffffff", margin: "0 0 12px 0", lineHeight: 1.2 }}>
          {ep.categoryEmoji} {ep.name}
        </h1>
        <p style={{ color: "#8080a0", fontSize: "0.95rem", lineHeight: 1.7, margin: 0, maxWidth: "640px" }}>
          {ep.longDescription}
        </p>
        {ep.priceNote && (
          <div style={{ marginTop: "12px", background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.2)", borderRadius: "8px", padding: "10px 14px", fontSize: "0.8rem", color: "#f59e0b" }}>
            💡 {ep.priceNote}
          </div>
        )}
      </div>

      {/* Parameters */}
      <section style={{ marginBottom: "40px" }}>
        <h2 style={h2Style}>Request Body</h2>
        <div style={{ background: "rgba(0,0,0,0.3)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: "10px", overflow: "hidden" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                <th style={thStyle}>Parameter</th>
                <th style={thStyle}>Type</th>
                <th style={thStyle}>Required</th>
                <th style={thStyle}>Description</th>
                <th style={thStyle}>Default</th>
              </tr>
            </thead>
            <tbody>
              {ep.params.map((p, i) => (
                <tr key={p.name} style={{ borderBottom: i < ep.params.length - 1 ? "1px solid rgba(255,255,255,0.04)" : "none" }}>
                  <td style={tdStyle}>
                    <code style={{ color: "#2cb67d", fontSize: "0.82rem" }}>{p.name}</code>
                  </td>
                  <td style={tdStyle}>
                    <span style={{ color: "#f59e0b", fontSize: "0.78rem", fontFamily: "monospace" }}>{p.type}</span>
                  </td>
                  <td style={tdStyle}>
                    {p.required ? (
                      <span style={{ color: "#ff6b6b", fontSize: "0.75rem", fontWeight: 600 }}>required</span>
                    ) : (
                      <span style={{ color: "#6060a0", fontSize: "0.75rem" }}>optional</span>
                    )}
                  </td>
                  <td style={{ ...tdStyle, color: "#8080a0", fontSize: "0.82rem" }}>{p.description}</td>
                  <td style={tdStyle}>
                    {p.default ? (
                      <code style={{ color: "#6060a0", fontSize: "0.75rem" }}>{p.default}</code>
                    ) : (
                      <span style={{ color: "#3a3a5a", fontSize: "0.75rem" }}>—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Response Fields */}
      <section style={{ marginBottom: "40px" }}>
        <h2 style={h2Style}>Response Fields</h2>
        <div style={{ background: "rgba(0,0,0,0.3)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: "10px", overflow: "hidden" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                <th style={thStyle}>Field</th>
                <th style={thStyle}>Type</th>
                <th style={thStyle}>Description</th>
              </tr>
            </thead>
            <tbody>
              {ep.responseFields.map((f, i) => (
                <tr key={f.name} style={{ borderBottom: i < ep.responseFields.length - 1 ? "1px solid rgba(255,255,255,0.04)" : "none" }}>
                  <td style={tdStyle}>
                    <code style={{ color: "#7f5af0", fontSize: "0.82rem" }}>{f.name}</code>
                  </td>
                  <td style={tdStyle}>
                    <span style={{ color: "#f59e0b", fontSize: "0.78rem", fontFamily: "monospace" }}>{f.type}</span>
                  </td>
                  <td style={{ ...tdStyle, color: "#8080a0", fontSize: "0.82rem" }}>{f.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Code Examples */}
      <section style={{ marginBottom: "40px" }}>
        <h2 style={h2Style}>Code Examples</h2>

        <div style={{ marginBottom: "16px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
            <span style={{ fontSize: "0.85rem", fontWeight: 600, color: "#e0e0ff" }}>cURL</span>
          </div>
          <CodeBlock lang="bash" code={ep.curlExample} />
        </div>

        <div style={{ marginBottom: "16px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
            <span style={{ fontSize: "0.85rem", fontWeight: 600, color: "#e0e0ff" }}>Python</span>
          </div>
          <CodeBlock lang="python" code={ep.pythonExample} />
        </div>

        <div style={{ marginBottom: "16px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
            <span style={{ fontSize: "0.85rem", fontWeight: 600, color: "#e0e0ff" }}>TypeScript / Node.js</span>
          </div>
          <CodeBlock lang="typescript" code={ep.tsExample} />
        </div>
      </section>

      {/* Response Example */}
      <section style={{ marginBottom: "40px" }}>
        <h2 style={h2Style}>Example Response</h2>
        <CodeBlock lang="json" code={ep.responseExample} />
      </section>

      {/* x402 Note */}
      <div style={{ background: "rgba(127,90,240,0.05)", border: "1px solid rgba(127,90,240,0.2)", borderRadius: "12px", padding: "20px 24px", marginBottom: "40px" }}>
        <h3 style={{ fontSize: "0.9rem", fontWeight: 700, color: "#7f5af0", margin: "0 0 10px 0" }}>💳 Payment via x402</h3>
        <p style={{ color: "#8080a0", fontSize: "0.82rem", lineHeight: 1.6, margin: "0 0 12px 0" }}>
          This endpoint costs <strong style={{ color: "#e0e0ff" }}>{ep.price}</strong> per call, paid in USDC on Base, Polygon, or Solana.
          Use the{" "}
          <a href="https://www.npmjs.com/package/@x402/fetch" style={{ color: "#7f5af0", textDecoration: "none" }}>@x402/fetch</a>{" "}
          library to handle payments automatically, or implement the x402 handshake manually.
        </p>
        <CodeBlock lang="bash" code={`# Free demo mode (no payment)
curl https://sparkforge.sh${ep.path}?demo=true

# Or try via MCP (Claude Desktop, Cursor, Windsurf)
# Add to mcp config: { "url": "https://sparkforge.sh/api/mcp" }`} />
      </div>

      {/* Prev/Next Nav */}
      <div style={{ display: "flex", justifyContent: "space-between", gap: "16px", borderTop: "1px solid rgba(255,255,255,0.07)", paddingTop: "24px" }}>
        {prevEp ? (
          <a href={`/docs/${prevEp.slug}`} style={{ display: "flex", alignItems: "center", gap: "8px", padding: "12px 16px", background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: "8px", textDecoration: "none", flex: 1, maxWidth: "280px" }}>
            <span style={{ color: "#6060a0" }}>←</span>
            <div>
              <div style={{ fontSize: "0.7rem", color: "#6060a0", marginBottom: "2px" }}>Previous</div>
              <div style={{ fontSize: "0.85rem", color: "#e0e0ff", fontWeight: 600 }}>{prevEp.name}</div>
            </div>
          </a>
        ) : <div />}
        {nextEp ? (
          <a href={`/docs/${nextEp.slug}`} style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "8px", padding: "12px 16px", background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: "8px", textDecoration: "none", flex: 1, maxWidth: "280px", textAlign: "right" }}>
            <div>
              <div style={{ fontSize: "0.7rem", color: "#6060a0", marginBottom: "2px" }}>Next</div>
              <div style={{ fontSize: "0.85rem", color: "#e0e0ff", fontWeight: 600 }}>{nextEp.name}</div>
            </div>
            <span style={{ color: "#6060a0" }}>→</span>
          </a>
        ) : <div />}
      </div>
    </div>
  );
}

// ── Shared styles ──────────────────────────────────────────
const h2Style: React.CSSProperties = {
  fontSize: "1.2rem",
  fontWeight: 700,
  color: "#e0e0ff",
  marginBottom: "16px",
  marginTop: 0,
};

const thStyle: React.CSSProperties = {
  padding: "10px 16px",
  textAlign: "left",
  fontSize: "0.72rem",
  letterSpacing: "0.5px",
  textTransform: "uppercase",
  color: "#6060a0",
  fontWeight: 600,
  background: "rgba(0,0,0,0.2)",
};

const tdStyle: React.CSSProperties = {
  padding: "10px 16px",
  verticalAlign: "top",
};

function CodeBlock({ code, lang }: { code: string; lang: string }) {
  const langColors: Record<string, string> = {
    bash: "#2cb67d",
    json: "#f59e0b",
    python: "#3b82f6",
    typescript: "#7f5af0",
    javascript: "#f59e0b",
  };

  return (
    <div style={{ position: "relative" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "rgba(0,0,0,0.5)", borderRadius: "10px 10px 0 0", padding: "8px 16px", border: "1px solid rgba(127,90,240,0.15)", borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
        <span style={{ fontSize: "0.7rem", color: langColors[lang] || "#8080a0", fontFamily: "monospace", letterSpacing: "1px", textTransform: "uppercase", fontWeight: 600 }}>{lang}</span>
      </div>
      <pre style={{ margin: 0, background: "rgba(0,0,0,0.4)", border: "1px solid rgba(127,90,240,0.15)", borderTop: "none", borderRadius: "0 0 10px 10px", padding: "16px 20px", fontSize: "0.82rem", overflowX: "auto", color: "#e0e0ff", lineHeight: 1.7, whiteSpace: "pre" }}>
        <code>{code}</code>
      </pre>
    </div>
  );
}
