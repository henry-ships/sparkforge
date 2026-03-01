import { NextRequest, NextResponse } from "next/server";
import { requirePayment, corsHeaders } from "@/lib/x402";

export const runtime = "nodejs";
export const maxDuration = 15;

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

export async function GET(req: NextRequest) {
  const demo = new URL(req.url).searchParams.get("demo");

  if (demo === "true") {
    const demoSummary =
      "SparkForge is a pay-per-use AI API platform built on the x402 micropayment protocol. " +
      "It enables developers to access powerful tools including image generation, screenshots, and more. " +
      "Payments are made in USDC on the Base network.";
    return NextResponse.json(
      {
        summary: demoSummary,
        originalLength: 980,
        summaryLength: demoSummary.length,
        sentencesUsed: 3,
        demo: true,
        message: "Demo response. POST with x402 payment for real summarization.",
      },
      { headers: corsHeaders },
    );
  }

  return NextResponse.json(
    {
      service: "SparkForge Extractive Summarizer",
      price: "$0.005 USDC",
      endpoints: {
        demo: "GET /api/summarize?demo=true",
        summarize: "POST /api/summarize (x402 payment required)",
      },
      body: {
        text: "string (required) — text to summarize",
        maxLength: "number (optional, default 200) — approximate max character length of summary",
      },
    },
    { status: 200, headers: corsHeaders },
  );
}

// ─── Extractive summarization ─────────────────────────────────────────────────

function extractiveSummarize(text: string, maxLength: number): { summary: string; sentencesUsed: number } {
  // Split into sentences
  const sentences = text
    .replace(/\n+/g, " ")
    .match(/[^.!?]+[.!?]+/g) ?? [text];

  if (sentences.length <= 3) {
    const summary = sentences.join(" ").trim();
    return { summary: summary.slice(0, maxLength * 2), sentencesUsed: sentences.length };
  }

  // Build keyword frequency map (ignore stop words)
  const stopWords = new Set([
    "a","an","and","are","as","at","be","been","but","by","do","for",
    "from","has","have","he","her","his","i","in","is","it","its","my",
    "not","of","on","or","our","s","she","so","that","the","their",
    "them","they","this","to","was","we","were","which","with","you",
  ]);

  const wordFreq: Record<string, number> = {};
  const allWords = text.toLowerCase().match(/\b[a-z]{3,}\b/g) ?? [];
  for (const w of allWords) {
    if (!stopWords.has(w)) wordFreq[w] = (wordFreq[w] ?? 0) + 1;
  }

  // Score each sentence
  const scored = sentences.map((sentence, idx) => {
    const words = sentence.toLowerCase().match(/\b[a-z]{3,}\b/g) ?? [];
    const wordCount = words.length || 1;

    // Keyword density score
    const keywordScore = words.reduce((sum, w) => sum + (stopWords.has(w) ? 0 : (wordFreq[w] ?? 0)), 0) / wordCount;

    // Position score: early sentences get a boost (intro + conclusion)
    const positionScore =
      idx === 0 ? 2.0
      : idx === sentences.length - 1 ? 1.5
      : idx < sentences.length * 0.2 ? 1.3
      : 1.0;

    // Length penalty: prefer medium-length sentences (15–40 words)
    const lengthScore = wordCount < 5 ? 0.3 : wordCount > 60 ? 0.6 : 1.0;

    return { sentence: sentence.trim(), score: keywordScore * positionScore * lengthScore, idx };
  });

  // Sort by score, pick top sentences, then re-sort by original order
  scored.sort((a, b) => b.score - a.score);

  const selected: typeof scored = [];
  let totalLen = 0;

  for (const item of scored) {
    if (totalLen + item.sentence.length > maxLength * 2) break;
    selected.push(item);
    totalLen += item.sentence.length + 1;
    if (totalLen >= maxLength) break;
  }

  selected.sort((a, b) => a.idx - b.idx);
  const summary = selected.map((s) => s.sentence).join(" ").trim();

  return { summary: summary.slice(0, maxLength * 2), sentencesUsed: selected.length };
}

// ─── Route handlers ───────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  // x402 payment verification via PayAI facilitator
  const paymentError = await requirePayment(req, {
    price: "\$0.005", priceRaw: "5000",
    resource: "/api/summarize",
    description: "Text summarization",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json();
    const { text, maxLength = 200 } = body;

    if (!text || typeof text !== "string" || text.trim().length === 0) {
      return NextResponse.json(
        { error: "text is required and must be a non-empty string" },
        { status: 400, headers: corsHeaders },
      );
    }

    if (text.length > 100_000) {
      return NextResponse.json(
        { error: "text must be 100,000 characters or fewer" },
        { status: 400, headers: corsHeaders },
      );
    }

    const maxLen = Math.min(Math.max(Number(maxLength) || 200, 50), 2000);
    const originalLength = text.length;

    const { summary, sentencesUsed } = extractiveSummarize(text.trim(), maxLen);

    return NextResponse.json(
      { summary, originalLength, summaryLength: summary.length, sentencesUsed },
      { headers: corsHeaders },
    );
  } catch (error: unknown) {
    const err = error as Error;
    console.error("SparkForge summarize error:", err);
    return NextResponse.json(
      { error: err.message || "Summarization failed" },
      { status: 500, headers: corsHeaders },
    );
  }
}
