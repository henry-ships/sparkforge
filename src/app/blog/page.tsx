"use client";



const posts = [
  {
    slug: "x402-api-key-killer",
    title: "Why x402 is the API Key Killer",
    date: "March 1, 2026",
    readTime: "5 min read",
    excerpt:
      "Every AI agent builder hits the same wall: API keys. HTTP 402 was reserved for future use since 1997. The future is here — and it changes everything about how agents access services.",
    tags: ["x402", "AI Agents", "Payments", "HTTP"],
  },
];

export default function BlogIndex() {
  return (
    <main
      style={{
        minHeight: "100vh",
        background: "linear-gradient(135deg, #0a0a0f 0%, #1a0a2e 50%, #0a1628 100%)",
        color: "#e0e0ff",
        fontFamily: "'SF Mono', 'Fira Code', monospace",
        paddingTop: "56px",
      }}
    >
      <div style={{ maxWidth: "760px", margin: "0 auto", padding: "64px 24px 80px" }}>
        {/* Header */}
        <div style={{ marginBottom: "8px", color: "#7f5af0", fontSize: "13px", letterSpacing: "2px" }}>
          SPARKFORGE / BLOG
        </div>
        <h1
          style={{
            fontSize: "clamp(2rem, 4vw, 2.8rem)",
            fontWeight: 800,
            background: "linear-gradient(135deg, #7f5af0, #2cb67d)",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            backgroundClip: "text",
            margin: "0 0 12px 0",
            lineHeight: 1.15,
          }}
        >
          Blog
        </h1>
        <p style={{ fontSize: "1rem", color: "#8080a0", margin: "0 0 48px 0", lineHeight: 1.6 }}>
          Thoughts on x402, AI agents, micropayments, and the future of the agent economy.
        </p>

        {/* Post list */}
        <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          {posts.map((post) => (
            <a
              key={post.slug}
              href={`/blog/${post.slug}`}
              style={{ textDecoration: "none" }}
            >
              <article
                style={{
                  background: "rgba(255, 255, 255, 0.03)",
                  border: "1px solid rgba(127, 90, 240, 0.2)",
                  borderRadius: "12px",
                  padding: "28px 32px",
                  transition: "border-color 0.2s, background 0.2s",
                  cursor: "pointer",
                }}
                onMouseEnter={(e) => {
                  (e.currentTarget as HTMLElement).style.borderColor = "rgba(127, 90, 240, 0.5)";
                  (e.currentTarget as HTMLElement).style.background = "rgba(127, 90, 240, 0.05)";
                }}
                onMouseLeave={(e) => {
                  (e.currentTarget as HTMLElement).style.borderColor = "rgba(127, 90, 240, 0.2)";
                  (e.currentTarget as HTMLElement).style.background = "rgba(255, 255, 255, 0.03)";
                }}
              >
                {/* Tags */}
                <div style={{ display: "flex", gap: "8px", marginBottom: "14px", flexWrap: "wrap" }}>
                  {post.tags.map((tag) => (
                    <span
                      key={tag}
                      style={{
                        fontSize: "0.65rem",
                        padding: "3px 8px",
                        borderRadius: "4px",
                        background: "rgba(127, 90, 240, 0.12)",
                        color: "#7f5af0",
                        letterSpacing: "0.8px",
                        fontWeight: 700,
                        textTransform: "uppercase",
                      }}
                    >
                      {tag}
                    </span>
                  ))}
                </div>

                {/* Title */}
                <h2
                  style={{
                    fontSize: "1.25rem",
                    fontWeight: 700,
                    color: "#e0e0ff",
                    margin: "0 0 10px 0",
                    lineHeight: 1.3,
                  }}
                >
                  {post.title}
                </h2>

                {/* Excerpt */}
                <p
                  style={{
                    fontSize: "0.875rem",
                    color: "#8080a0",
                    margin: "0 0 16px 0",
                    lineHeight: 1.65,
                  }}
                >
                  {post.excerpt}
                </p>

                {/* Meta */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "16px",
                    fontSize: "0.75rem",
                    color: "#6060a0",
                  }}
                >
                  <span>{post.date}</span>
                  <span style={{ color: "rgba(96, 96, 160, 0.4)" }}>·</span>
                  <span>{post.readTime}</span>
                  <span
                    style={{
                      marginLeft: "auto",
                      color: "#2cb67d",
                      fontSize: "0.8rem",
                      fontWeight: 700,
                    }}
                  >
                    Read →
                  </span>
                </div>
              </article>
            </a>
          ))}
        </div>

        {/* Footer */}
        <footer
          style={{
            marginTop: "64px",
            paddingTop: "24px",
            borderTop: "1px solid #1a1a3a",
            textAlign: "center",
            color: "#404060",
            fontSize: "0.78rem",
          }}
        >
          <p>
            <a href="/" style={{ color: "#7f5af0", textDecoration: "none" }}>← Back to SparkForge</a>
            {" · "}
            <a href="/docs" style={{ color: "#2cb67d", textDecoration: "none" }}>Docs</a>
          </p>
        </footer>
      </div>
    </main>
  );
}
