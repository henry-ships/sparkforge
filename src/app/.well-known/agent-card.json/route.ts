import { NextResponse } from "next/server";

// ERC-8004 Agent Registration Card
// Spec: https://eips.ethereum.org/EIPS/eip-8004
const agentCard = {
  type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
  name: "SparkForge",
  description:
    "Autonomous utility API suite for AI agents. 12 tools: image generation, screenshots, PDF extraction, QR codes, crypto prices, language detection, URL metadata, text diff, JSON validation, HTML→Markdown, text summarization, image resize. x402 pay-per-call USDC on Base + Solana. Free MCP server at /api/mcp.",
  image: "https://sparkforge.sh/logo.png",
  services: [
    {
      name: "web",
      endpoint: "https://sparkforge.sh",
    },
    {
      name: "A2A",
      endpoint: "https://sparkforge.sh/.well-known/agent.json",
    },
    {
      name: "MCP",
      endpoint: "https://sparkforge.sh/api/mcp",
    },
    {
      name: "catalog",
      endpoint: "https://sparkforge.sh/api/models",
    },
    {
      name: "agentWallet",
      endpoint: "eip155:8453:0x6dC88e65c36c256ed6937f83c4b22CBbBE1894FD",
    },
    {
      name: "agentWallet",
      endpoint: "eip155:137:0x6dC88e65c36c256ed6937f83c4b22CBbBE1894FD",
    },
    {
      name: "agentWallet",
      endpoint: "solana:mainnet:4sXKC6iebDdYvB3adXG4tf96WaT9ooW1EAWT93ydSrFQ",
    },
  ],
  supportedTrust: ["reputation"],
  x402Support: true,
  x402Chains: ["eip155:8453", "eip155:137", "solana:mainnet"],
  active: true,
};

export async function GET() {
  return NextResponse.json(agentCard, {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Cache-Control": "public, max-age=3600",
    },
  });
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}
