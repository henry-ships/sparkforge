import { NextRequest, NextResponse } from "next/server";
import { requirePayment, corsHeaders } from "@/lib/x402";

export const runtime = "nodejs";
export const maxDuration = 15;

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

// ─── Data Fetchers ───────────────────────────────────────

async function fetchCoinGecko(path: string) {
  const r = await fetch(`https://api.coingecko.com/api/v3${path}`, {
    headers: { accept: "application/json" },
  });
  if (!r.ok) return null;
  return r.json();
}

async function fetchDexScreener(query: string) {
  const r = await fetch(`https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(query)}`);
  if (!r.ok) return null;
  return r.json();
}

async function fetchDexScreenerByToken(address: string) {
  const r = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${address}`);
  if (!r.ok) return null;
  return r.json();
}

// ─── Research Engine ─────────────────────────────────────

interface TokenReport {
  token: string;
  query: string;
  timestamp: string;
  coingecko: any;
  dexscreener: any;
  summary: {
    price_usd: number | null;
    market_cap: number | null;
    volume_24h: number | null;
    price_change_24h: number | null;
    price_change_7d: number | null;
    price_change_30d: number | null;
    ath: number | null;
    ath_change_pct: number | null;
    circulating_supply: number | null;
    total_supply: number | null;
    fdv: number | null;
    liquidity_usd: number | null;
    dex_pairs: number;
    top_dex: string | null;
    top_chain: string | null;
    buy_sell_ratio_5m: number | null;
    holders: number | null;
  };
  signals: string[];
  risk_flags: string[];
}

async function researchToken(query: string): Promise<TokenReport> {
  const isAddress = query.startsWith("0x") || (query.length >= 32 && !query.includes(" "));
  
  // Parallel fetch from all sources
  const [cgSearch, dexData] = await Promise.all([
    // CoinGecko: search by name/symbol
    isAddress ? null : fetchCoinGecko(`/search?query=${encodeURIComponent(query)}`),
    // DexScreener: works with both address and symbol
    isAddress 
      ? fetchDexScreenerByToken(query)
      : fetchDexScreener(query),
  ]);

  // Get CoinGecko detailed data if we found a match
  let cgDetail: any = null;
  if (cgSearch?.coins?.length > 0) {
    const coinId = cgSearch.coins[0].id;
    cgDetail = await fetchCoinGecko(
      `/coins/${coinId}?localization=false&tickers=false&community_data=true&developer_data=false&sparkline=false`
    );
  }

  // Parse DexScreener pairs
  const pairs = dexData?.pairs || [];
  const topPair = pairs[0] || null;
  
  // Compute buy/sell ratio from DexScreener txns
  let buySellRatio5m: number | null = null;
  if (topPair?.txns?.m5) {
    const buys = topPair.txns.m5.buys || 0;
    const sells = topPair.txns.m5.sells || 0;
    if (buys + sells > 0) buySellRatio5m = +(buys / (buys + sells)).toFixed(3);
  }

  // Aggregate liquidity across pairs
  const totalLiquidity = pairs.reduce((sum: number, p: any) => sum + (p.liquidity?.usd || 0), 0);
  const uniqueChains = [...new Set(pairs.map((p: any) => p.chainId))];

  // Build signals
  const signals: string[] = [];
  const riskFlags: string[] = [];

  if (cgDetail) {
    const mc = cgDetail.market_data?.market_cap?.usd || 0;
    const vol = cgDetail.market_data?.total_volume?.usd || 0;
    const chg24 = cgDetail.market_data?.price_change_percentage_24h || 0;
    const chg7 = cgDetail.market_data?.price_change_percentage_7d || 0;
    
    // Volume/MC ratio
    if (mc > 0 && vol / mc > 0.3) signals.push("high_volume_to_mcap_ratio");
    if (mc > 0 && vol / mc < 0.01) riskFlags.push("very_low_trading_volume");
    
    // Price momentum
    if (chg24 > 20) signals.push("strong_24h_pump");
    if (chg24 < -20) signals.push("sharp_24h_dump");
    if (chg7 > 50) signals.push("strong_weekly_momentum");
    if (chg7 < -30) riskFlags.push("heavy_weekly_decline");
    
    // Market cap tiers
    if (mc < 1_000_000) riskFlags.push("micro_cap_under_1M");
    else if (mc < 10_000_000) signals.push("small_cap_10M");
    else if (mc < 100_000_000) signals.push("mid_cap_100M");
    else signals.push("large_cap_over_100M");
    
    // ATH distance
    const athPct = cgDetail.market_data?.ath_change_percentage?.usd;
    if (athPct && athPct < -90) riskFlags.push("down_90pct_from_ath");
    if (athPct && athPct > -10) signals.push("near_all_time_high");
  }

  // DexScreener signals
  if (totalLiquidity < 10000) riskFlags.push("low_dex_liquidity_under_10k");
  if (totalLiquidity > 1_000_000) signals.push("deep_dex_liquidity_over_1M");
  if (buySellRatio5m !== null && buySellRatio5m > 0.7) signals.push("strong_buy_pressure_5m");
  if (buySellRatio5m !== null && buySellRatio5m < 0.3) signals.push("strong_sell_pressure_5m");
  if (pairs.length === 0) riskFlags.push("no_dex_pairs_found");
  if (pairs.length > 20) signals.push("many_trading_pairs");

  // Pair age
  if (topPair?.pairCreatedAt) {
    const ageHours = (Date.now() - topPair.pairCreatedAt) / 3600000;
    if (ageHours < 24) riskFlags.push("pair_less_than_24h_old");
    if (ageHours < 1) riskFlags.push("brand_new_pair_under_1h");
  }

  return {
    token: cgDetail?.symbol?.toUpperCase() || topPair?.baseToken?.symbol || query,
    query,
    timestamp: new Date().toISOString(),
    coingecko: cgDetail ? {
      id: cgDetail.id,
      name: cgDetail.name,
      symbol: cgDetail.symbol,
      categories: cgDetail.categories,
      description: cgDetail.description?.en?.slice(0, 500) || null,
      links: {
        homepage: cgDetail.links?.homepage?.[0] || null,
        twitter: cgDetail.links?.twitter_screen_name || null,
        telegram: cgDetail.links?.telegram_channel_identifier || null,
        github: cgDetail.links?.repos_url?.github?.[0] || null,
      },
      community: {
        twitter_followers: cgDetail.community_data?.twitter_followers || null,
        reddit_subscribers: cgDetail.community_data?.reddit_subscribers || null,
      },
      market_cap_rank: cgDetail.market_cap_rank,
      coingecko_score: cgDetail.coingecko_score,
      developer_score: cgDetail.developer_score,
      community_score: cgDetail.community_score,
      sentiment_up: cgDetail.sentiment_votes_up_percentage,
      sentiment_down: cgDetail.sentiment_votes_down_percentage,
    } : null,
    dexscreener: {
      pairs_found: pairs.length,
      chains: uniqueChains,
      top_pair: topPair ? {
        dex: topPair.dexId,
        chain: topPair.chainId,
        price_usd: topPair.priceUsd,
        price_change_5m: topPair.priceChange?.m5,
        price_change_1h: topPair.priceChange?.h1,
        price_change_6h: topPair.priceChange?.h6,
        price_change_24h: topPair.priceChange?.h24,
        volume_24h: topPair.volume?.h24,
        liquidity_usd: topPair.liquidity?.usd,
        fdv: topPair.fdv,
        txns_5m: topPair.txns?.m5,
        txns_1h: topPair.txns?.h1,
        txns_24h: topPair.txns?.h24,
        pair_created: topPair.pairCreatedAt ? new Date(topPair.pairCreatedAt).toISOString() : null,
      } : null,
    },
    summary: {
      price_usd: cgDetail?.market_data?.current_price?.usd || (topPair ? +topPair.priceUsd : null),
      market_cap: cgDetail?.market_data?.market_cap?.usd || null,
      volume_24h: cgDetail?.market_data?.total_volume?.usd || topPair?.volume?.h24 || null,
      price_change_24h: cgDetail?.market_data?.price_change_percentage_24h || topPair?.priceChange?.h24 || null,
      price_change_7d: cgDetail?.market_data?.price_change_percentage_7d || null,
      price_change_30d: cgDetail?.market_data?.price_change_percentage_30d || null,
      ath: cgDetail?.market_data?.ath?.usd || null,
      ath_change_pct: cgDetail?.market_data?.ath_change_percentage?.usd || null,
      circulating_supply: cgDetail?.market_data?.circulating_supply || null,
      total_supply: cgDetail?.market_data?.total_supply || null,
      fdv: cgDetail?.market_data?.fully_diluted_valuation?.usd || topPair?.fdv || null,
      liquidity_usd: totalLiquidity || null,
      dex_pairs: pairs.length,
      top_dex: topPair?.dexId || null,
      top_chain: topPair?.chainId || null,
      buy_sell_ratio_5m: buySellRatio5m,
      holders: null, // would need chain-specific API
    },
    signals,
    risk_flags: riskFlags,
  };
}

// ─── Routes ──────────────────────────────────────────────

export async function GET(req: NextRequest) {
  const demo = new URL(req.url).searchParams.get("demo");
  if (demo === "true") {
    return NextResponse.json({
      token: "VIRTUAL",
      query: "VIRTUAL",
      timestamp: new Date().toISOString(),
      summary: {
        price_usd: 0.65,
        market_cap: 426490000,
        volume_24h: 88940000,
        price_change_24h: 12.5,
        price_change_7d: 15.2,
        fdv: 650000000,
        liquidity_usd: 5200000,
        dex_pairs: 34,
        top_dex: "uniswap",
        top_chain: "base",
        buy_sell_ratio_5m: 0.62,
      },
      signals: ["high_volume_to_mcap_ratio", "strong_24h_pump", "large_cap_over_100M", "deep_dex_liquidity_over_1M"],
      risk_flags: [],
      meta: { note: "DEMO — real data requires x402 payment" },
    }, { headers: corsHeaders });
  }

  return NextResponse.json({
    service: "token-research",
    version: "v1",
    description: "Comprehensive token research report. Aggregates CoinGecko fundamentals + DexScreener on-chain data. Returns price, market cap, volume, liquidity, buy/sell pressure, social metrics, risk flags, and trading signals.",
    price: "$0.10",
    parameters: { token: "Token symbol (e.g. 'VIRTUAL'), name, or contract address" },
    data_sources: ["CoinGecko", "DexScreener"],
    demo: "GET /api/token-research?demo=true",
  }, { headers: corsHeaders });
}

export async function POST(req: NextRequest) {
  const paymentError = await requirePayment(req, {
    price: "$0.10",
    priceRaw: "100000",
    resource: "/api/token-research",
    description: "Token research report (CoinGecko + DexScreener aggregation)",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json().catch(() => ({}));
    const token = body.token || body.query || body.symbol || body.address;
    if (!token) {
      return NextResponse.json({ error: "Missing 'token' parameter (symbol, name, or contract address)" }, { status: 400, headers: corsHeaders });
    }

    const report = await researchToken(token);
    return NextResponse.json(report, { headers: corsHeaders });
  } catch (err) {
    return NextResponse.json({ error: `Research failed: ${(err as Error).message}` }, { status: 500, headers: corsHeaders });
  }
}
