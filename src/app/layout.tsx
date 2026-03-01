import type { Metadata } from "next";
import Nav from "@/components/Nav";
import "./globals.css";

export const metadata: Metadata = {
  title: "SparkForge — x402-Native AI Agent APIs",
  description:
    "27 utility APIs for AI agents. Pay per call with USDC on Base, Polygon, or Solana via x402. No API keys, no subscriptions, no accounts.",
  keywords: ["x402", "AI", "agents", "API", "USDC", "Base", "image generation", "web scraping"],
  openGraph: {
    title: "SparkForge — x402-Native AI Agent APIs",
    description:
      "27 utility APIs for AI agents. Pay per call with USDC. No API keys, no subscriptions.",
    url: "https://sparkforge.sh",
    siteName: "SparkForge",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "SparkForge — x402-Native AI Agent APIs",
    description: "27 utility APIs for AI agents. Pay per call with USDC. No API keys.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body style={{ margin: 0, padding: 0 }}>
        <Nav />
        {children}
      </body>
    </html>
  );
}
