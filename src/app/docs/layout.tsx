import type { Metadata } from "next";
import { ENDPOINTS, CATEGORIES } from "@/lib/endpoints";
import SidebarToggle from "./SidebarToggle";

export const metadata: Metadata = {
  title: "SparkForge API Docs — 25 Utility APIs for AI Agents",
  description:
    "Complete documentation for SparkForge's 25 utility APIs. Pay per call with USDC on Base via x402. Covers image generation, crypto signals, web scraping, email verification, domain checks, web search, and more.",
};

export default function DocsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <style>{`
        .docs-root { min-height: 100vh; background: #0a0a0f; color: #e0e0ff; font-family: 'Inter', 'SF Pro Display', system-ui, sans-serif; display: flex; flex-direction: column; }
        .docs-nav { border-bottom: 1px solid rgba(127,90,240,0.2); padding: 0 24px; height: 56px; display: flex; align-items: center; justify-content: space-between; background: rgba(10,10,15,0.95); backdrop-filter: blur(12px); position: sticky; top: 0; z-index: 100; }
        .docs-body { display: flex; flex: 1; }
        .docs-sidebar { width: 240px; flex-shrink: 0; border-right: 1px solid rgba(127,90,240,0.15); padding: 20px 0; overflow-y: auto; position: sticky; top: 56px; height: calc(100vh - 56px); background: rgba(10,10,15,0.5); }
        .docs-main { flex: 1; min-width: 0; padding: 40px 48px 80px; max-width: 860px; }
        .docs-hamburger { display: none; background: none; border: none; color: #e0e0ff; font-size: 1.4rem; cursor: pointer; padding: 4px 8px; }
        .sidebar-overlay { display: none; }

        @media (max-width: 768px) {
          .docs-sidebar { display: none; position: fixed; top: 56px; left: 0; bottom: 0; width: 280px; z-index: 200; background: #0a0a0f; border-right: 1px solid rgba(127,90,240,0.3); }
          .docs-sidebar.open { display: block; }
          .sidebar-overlay.open { display: block; position: fixed; top: 56px; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.6); z-index: 199; }
          .docs-hamburger { display: block; }
          .docs-main { padding: 24px 20px 60px; }
        }

        .sidebar-section { margin-bottom: 6px; }
        .sidebar-cat { padding: 6px 16px; font-size: 0.68rem; letter-spacing: 1.5px; text-transform: uppercase; color: #505070; font-weight: 700; }
        .sidebar-link { display: block; padding: 5px 16px 5px 28px; font-size: 0.8rem; color: #8080a0; text-decoration: none; border-left: 2px solid transparent; transition: all 0.15s; }
        .sidebar-link:hover { color: #c0c0ff; background: rgba(127,90,240,0.08); border-left-color: #7f5af0; }
        .sidebar-top { display: flex; align-items: center; gap: 8px; padding: 6px 12px; border-radius: 6px; color: #8080a0; text-decoration: none; font-size: 0.8rem; }
        .sidebar-top:hover { color: #c0c0ff; background: rgba(127,90,240,0.08); }
      `}</style>

      <div className="docs-root">
        {/* Top nav */}
        <nav className="docs-nav">
          <div style={{ display: "flex", alignItems: "center", gap: "20px" }}>
            <SidebarToggle />
            <a href="/" style={{ color: "#e0e0ff", textDecoration: "none", fontWeight: 700, fontSize: "0.95rem", display: "flex", alignItems: "center", gap: "6px" }}>
              <span style={{ color: "#7f5af0" }}>⚡</span> SparkForge
            </a>
            <a href="/docs" style={{ color: "#e0e0ff", textDecoration: "none", fontSize: "0.85rem", borderBottom: "2px solid #7f5af0", paddingBottom: "2px" }}>
              Docs
            </a>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <a href="/llms.txt" style={{ color: "#606080", textDecoration: "none", fontSize: "0.72rem", fontFamily: "monospace" }}>
              /llms.txt
            </a>
            <a href="https://sparkforge.sh" style={{ background: "linear-gradient(135deg, #7f5af0, #2cb67d)", color: "#fff", padding: "6px 14px", borderRadius: "6px", textDecoration: "none", fontSize: "0.78rem", fontWeight: 600 }}>
              Get Started
            </a>
          </div>
        </nav>

        <div className="docs-body">
          {/* Overlay for mobile */}
          <div className="sidebar-overlay" id="sidebar-overlay" />

          {/* Sidebar */}
          <aside className="docs-sidebar" id="docs-sidebar">
            <div style={{ padding: "0 12px 14px" }}>
              <a href="/docs" className="sidebar-top" style={{ fontWeight: 600 }}>📖 Overview</a>
              <a href="/docs#quickstart" className="sidebar-top">🚀 Quick Start</a>
              <a href="/docs#authentication" className="sidebar-top">🔐 Authentication</a>
              <a href="/docs#mcp" className="sidebar-top">🔌 MCP Access</a>
            </div>

            <div style={{ borderTop: "1px solid rgba(127,90,240,0.1)", paddingTop: "12px" }}>
              {CATEGORIES.map((cat) => {
                const catEndpoints = ENDPOINTS.filter((e) => e.category === cat.key);
                return (
                  <div key={cat.key} className="sidebar-section">
                    <div className="sidebar-cat">{cat.emoji} {cat.label}</div>
                    {catEndpoints.map((ep) => (
                      <a key={ep.slug} href={`/docs/${ep.slug}`} className="sidebar-link">
                        {ep.name}
                      </a>
                    ))}
                  </div>
                );
              })}
            </div>
          </aside>

          {/* Main content */}
          <main className="docs-main">
            {children}
          </main>
        </div>
      </div>
    </>
  );
}

// SidebarToggle imported from ./SidebarToggle.tsx (client component)
