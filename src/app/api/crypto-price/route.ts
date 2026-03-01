import { NextRequest, NextResponse } from "next/server";
import { requirePayment, corsHeaders } from "@/lib/x402";

export const runtime = "nodejs";
export const maxDuration = 30;

const SYMBOL_MAP: Record<string, string> = {
  BTC: "bitcoin",
  ETH: "ethereum",
  SOL: "solana",
  USDC: "usd-coin",
  USDT: "tether",
  BNB: "binancecoin",
  XRP: "ripple",
  ADA: "cardano",
  AVAX: "avalanche-2",
  DOGE: "dogecoin",
  DOT: "polkadot",
  MATIC: "matic-network",
  LINK: "chainlink",
  UNI: "uniswap",
  ATOM: "cosmos",
  LTC: "litecoin",
  BCH: "bitcoin-cash",
  NEAR: "near",
  APT: "aptos",
  ARB: "arbitrum",
  OP: "optimism",
  SUI: "sui",
  INJ: "injective-protocol",
  IMX: "immutable-x",
  FIL: "filecoin",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

export async function GET(req: NextRequest) {
  const demo = new URL(req.url).searchParams.get("demo");

  if (demo === "true") {
    return NextResponse.json(
      {
        symbol: "BTC",
        price: 65432.18,
        change24h: 2.34,
        marketCap: 1284930000000,
        currency: "usd",
        demo: true,
        message: "Demo response. POST with x402 payment for live crypto prices.",
      },
      { headers: corsHeaders },
    );
  }

  return NextResponse.json(
    {
      service: "SparkForge Crypto Price API",
      price: "$0.001 USDC",
      endpoints: {
        demo: "GET /api/crypto-price?demo=true",
        fetch: "POST /api/crypto-price (x402 payment required)",
      },
      body: {
        symbol: "string (required) — e.g. BTC, ETH, SOL",
        currency: "string (optional, default 'usd') — e.g. usd, eur, gbp",
      },
    },
    { status: 200, headers: corsHeaders },
  );
}

export async function POST(req: NextRequest) {
  const paymentError = await requirePayment(req, {
    price: "$0.001",
    priceRaw: "1000",
    resource: "/api/crypto-price",
    description: "Cryptocurrency price lookup",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json();
    const { symbol, currency = "usd" } = body;

    if (!symbol || typeof symbol !== "string") {
      return NextResponse.json(
        { error: "symbol is required and must be a string (e.g. BTC, ETH)" },
        { status: 400, headers: corsHeaders },
      );
    }

    const upperSymbol = symbol.toUpperCase().trim();
    const coinId = SYMBOL_MAP[upperSymbol] || symbol.toLowerCase().trim();
    const cur = (currency as string).toLowerCase().trim();

    const apiUrl =
      `https://api.coingecko.com/api/v3/simple/price` +
      `?ids=${encodeURIComponent(coinId)}` +
      `&vs_currencies=${encodeURIComponent(cur)}` +
      `&include_24hr_change=true` +
      `&include_market_cap=true`;

    const response = await fetch(apiUrl, {
      headers: { Accept: "application/json" },
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: `CoinGecko API error: ${response.status}` },
        { status: 502, headers: corsHeaders },
      );
    }

    const data = await response.json();

    if (!data[coinId]) {
      return NextResponse.json(
        { error: `Unknown symbol: ${symbol}. Try using the CoinGecko coin ID directly.` },
        { status: 404, headers: corsHeaders },
      );
    }

    const coinData = data[coinId];
    const price = coinData[cur] ?? null;
    const change24h = coinData[`${cur}_24h_change`] ?? null;
    const marketCap = coinData[`${cur}_market_cap`] ?? null;

    return NextResponse.json(
      {
        symbol: upperSymbol,
        coinId,
        price,
        change24h: change24h !== null ? Math.round(change24h * 100) / 100 : null,
        marketCap,
        currency: cur,
      },
      { headers: corsHeaders },
    );
  } catch (error: unknown) {
    const err = error as Error;
    console.error("SparkForge crypto-price error:", err);
    return NextResponse.json(
      { error: err.message || "Crypto price lookup failed" },
      { status: 500, headers: corsHeaders },
    );
  }
}
