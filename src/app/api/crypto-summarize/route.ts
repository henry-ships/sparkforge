import { NextRequest, NextResponse } from "next/server";
import { requirePayment, corsHeaders } from "@/lib/x402";

export const runtime = "nodejs";
export const maxDuration = 60;

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

export async function GET(req: NextRequest) {
  const demo = new URL(req.url).searchParams.get("demo");
  if (demo === "true") {
    return NextResponse.json(
      {
        topic: "BTC",
        summary:
          "Bitcoin continues to show resilience above $60K as institutional demand remains strong. ETF inflows from BlackRock and Fidelity have reached record highs this week, while on-chain data suggests long-term holders are accumulating. Market sentiment is cautiously bullish amid macro uncertainty.",
        bulletPoints: [
          "Bitcoin ETF net inflows hit $500M this week — BlackRock leads with $310M",
          "On-chain data: 85% of BTC supply in profit; long-term holder accumulation phase",
          "Fed minutes suggest one more rate cut possible in Q1 — bullish macro catalyst",
          "BTC dominance at 54% as altcoins underperform relative to BTC",
          "Miners selling slowing post-halving as block rewards stabilize revenue",
        ],
        sentiment: "bullish",
        sentimentScore: 0.72,
        sources: [
          { title: "Bitcoin ETF flows hit new records", url: "https://coindesk.com", publishedAt: new Date().toISOString() },
          { title: "On-chain analysis: BTC accumulation", url: "https://cointelegraph.com", publishedAt: new Date().toISOString() },
        ],
        hoursAnalyzed: 24,
        demo: true,
        message: "Demo response. POST with x402 payment for live crypto news summarization.",
      },
      { headers: corsHeaders },
    );
  }

  return NextResponse.json(
    {
      service: "SparkForge Crypto News Summarizer",
      description: "Specialized AI summarizer for crypto news — aggregates recent headlines, extracts key insights, and delivers sentiment analysis. Higher signal-to-noise than generic summarizers.",
      price: "$0.01 USDC",
      endpoints: {
        demo: "GET /api/crypto-summarize?demo=true",
        summarize: "POST /api/crypto-summarize (x402 payment required)",
      },
      body: {
        topic: "string (required) — token symbol or theme (e.g. BTC, ETH, DeFi, NFT)",
        hours: "number (optional, default 24) — hours of news to analyze (1-168)",
      },
    },
    { status: 200, headers: corsHeaders },
  );
}

// ─── News fetchers ────────────────────────────────────────────────────────────

async function fetchCryptoPanic(topic: string): Promise<Array<{ title: string; url: string; published_at: string; domain: string }>> {
  try {
    // CryptoPanic public feed (no auth needed for basic endpoint)
    const currency = topic.length <= 5 ? `&currencies=${topic.toUpperCase()}` : "";
    const r = await fetch(
      `https://cryptopanic.com/api/free/v1/posts/?auth_token=free&filter=hot${currency}&metadata=true`,
      { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000) },
    );
    if (!r.ok) return [];
    const data = await r.json();
    return (data.results || []).slice(0, 15).map((item: any) => ({
      title: item.title,
      url: item.url || item.source?.url || "",
      published_at: item.published_at,
      domain: item.domain || "",
    }));
  } catch {
    return [];
  }
}

async function fetchCoinGeckoNews(topic: string): Promise<Array<{ title: string; url: string; published_at: string }>> {
  try {
    const r = await fetch("https://api.coingecko.com/api/v3/news", {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return [];
    const data = await r.json();
    const topicLower = topic.toLowerCase();
    return (data.data || [])
      .filter((item: any) =>
        item.title?.toLowerCase().includes(topicLower) ||
        item.description?.toLowerCase().includes(topicLower),
      )
      .slice(0, 10)
      .map((item: any) => ({
        title: item.title,
        url: item.url,
        published_at: item.updated_at,
      }));
  } catch {
    return [];
  }
}

// ─── LLM summarization ────────────────────────────────────────────────────────

async function summarizeWithClaude(
  topic: string,
  headlines: Array<{ title: string; url: string; published_at?: string; domain?: string }>,
  hours: number,
): Promise<{ summary: string; bulletPoints: string[]; sentiment: string; sentimentScore: number }> {
  if (!ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY not configured");

  const headlineText = headlines
    .map((h, i) => `${i + 1}. [${h.domain || new URL(h.url || "https://unknown.com").hostname}] ${h.title}`)
    .join("\n");

  const prompt = `You are a professional crypto analyst. Analyze these ${topic.toUpperCase()} news headlines from the past ${hours} hours and provide a concise intelligence brief.

Headlines:
${headlineText}

Return a JSON object with exactly these fields:
- summary: A 2-3 sentence executive summary of the most important developments
- bulletPoints: Array of 4-6 key insights or data points extracted from the news
- sentiment: One of "bullish", "bearish", or "neutral"
- sentimentScore: Number from -1.0 (very bearish) to 1.0 (very bullish)

Focus on: price-relevant catalysts, institutional activity, regulatory news, technical developments, market structure changes. Be specific and quantitative where possible. Return only valid JSON.`;

  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-haiku-4-5",
      max_tokens: 800,
      messages: [{ role: "user", content: prompt }],
    }),
  });

  if (!r.ok) throw new Error(`Claude API error: ${r.status}`);
  const data = await r.json();
  const text = data.content?.[0]?.text || "{}";

  // Extract JSON from response
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error("Failed to parse AI response");
  return JSON.parse(jsonMatch[0]);
}

// ─── Main handler ─────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const paymentError = await requirePayment(req, {
    price: "$0.01",
    priceRaw: "10000",
    resource: "/api/crypto-summarize",
    description: "Crypto news summarization with AI sentiment analysis",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json();
    const { topic, hours = 24 } = body;

    if (!topic || typeof topic !== "string") {
      return NextResponse.json(
        { error: "topic is required (e.g. BTC, ETH, DeFi)" },
        { status: 400, headers: corsHeaders },
      );
    }

    const clampedHours = Math.min(168, Math.max(1, Number(hours) || 24));
    const cleanTopic = topic.trim().slice(0, 50);

    // Fetch news from multiple sources in parallel
    const [panicNews, geckoNews] = await Promise.all([
      fetchCryptoPanic(cleanTopic),
      fetchCoinGeckoNews(cleanTopic),
    ]);

    // Merge and deduplicate
    const allNews = [...panicNews, ...geckoNews];
    const seen = new Set<string>();
    const uniqueNews = allNews.filter((n) => {
      const key = n.title.toLowerCase().slice(0, 60);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    if (uniqueNews.length === 0) {
      return NextResponse.json(
        {
          error: `No recent news found for topic: ${cleanTopic}`,
          suggestion: "Try a major token like BTC, ETH, or SOL, or a broad theme like DeFi",
        },
        { status: 404, headers: corsHeaders },
      );
    }

    const analysis = await summarizeWithClaude(cleanTopic, uniqueNews.slice(0, 20), clampedHours);

    const sources = uniqueNews.slice(0, 8).map((n) => ({
      title: n.title,
      url: n.url,
      publishedAt: n.published_at || new Date().toISOString(),
    }));

    return NextResponse.json(
      {
        topic: cleanTopic.toUpperCase(),
        summary: analysis.summary,
        bulletPoints: analysis.bulletPoints,
        sentiment: analysis.sentiment,
        sentimentScore: analysis.sentimentScore,
        sources,
        hoursAnalyzed: clampedHours,
        articleCount: uniqueNews.length,
        timestamp: new Date().toISOString(),
      },
      { headers: corsHeaders },
    );
  } catch (error: unknown) {
    const err = error as Error;
    console.error("SparkForge crypto-summarize error:", err);
    return NextResponse.json(
      { error: err.message || "Crypto news summarization failed" },
      { status: 500, headers: corsHeaders },
    );
  }
}
