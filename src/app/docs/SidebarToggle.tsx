"use client";

export default function SidebarToggle() {
  return (
    <button
      className="docs-hamburger"
      aria-label="Toggle sidebar"
      onClick={() => {
        document.getElementById("docs-sidebar")?.classList.toggle("open");
        document.getElementById("sidebar-overlay")?.classList.toggle("open");
      }}
    >
      ☰
    </button>
  );
}
