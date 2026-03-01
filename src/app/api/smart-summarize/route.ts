import { NextRequest, NextResponse } from "next/server";
import { requirePayment, corsHeaders } from "@/lib/x402";

export const runtime = "nodejs";
export const maxDuration = 60;

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;

// ─── Summary type definitions ─────────────────────────────────────────────────

type SummaryType = "bullet_points" | "executive" | "technical" | "eli5";

const SUMMARY_PROMPTS: Record<SummaryType, string> = {
  bullet_points: `You are a precise content analyst. Summarize the following text as a structured list of bullet points.
Rules:
- Extract the most important facts, findings, and insights
- Each bullet should be concise and self-contained (1-2 sentences max)
- Use clear, direct language
- Aim for 5-10 bullets unless the content is sparse
- Do NOT include filler bullets or repeat information
- Return ONLY the bullet points, one per line, starting with "• "`,

  executive: `You are a C-suite executive assistant. Write an executive summary of the following text.
Rules:
- Lead with the most critical finding or takeaway
- Cover: what happened, why it matters, and what action (if any) is implied
- Use formal business language
- Be concise: 3-5 sentences total
- No jargon unless standard in the domain
- Return ONLY the executive summary text`,

  technical: `You are a senior technical writer. Write a technical summary of the following text.
Rules:
- Preserve technical accuracy and terminology
- Highlight: methods/approaches, key metrics, specifications, dependencies, and limitations
- Use precise language; quantify where possible
- Structure: 1 overview sentence, then key technical details
- Return ONLY the technical summary text`,

  eli5: `You are a teacher explaining things to a curious 10-year-old. Summarize the following text in very simple terms.
Rules:
- Use simple words and short sentences
- Replace jargon with everyday language
- Use analogies if helpful
- Be friendly and engaging
- Keep it to 3-5 sentences
- Return ONLY the simple explanation`,
};

// ─── Fetch URL content ────────────────────────────────────────────────────────

async function fetchUrlContent(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; SparkForge/1.0; +https://sparkforge.sh)",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    throw new Error(`Failed to fetch URL: ${res.status} ${res.statusText}`);
  }

  const contentType = res.headers.get("content-type") || "";
  const rawText = await res.text();

  if (contentType.includes("html")) {
    // Strip HTML tags for clean text
    return rawText
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  return rawText;
}

// ─── Anthropic Claude summarizer ──────────────────────────────────────────────

async function summarizeWithClaude(
  text: string,
  type: SummaryType,
  maxLength: number,
): Promise<string> {
  if (!ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY is not configured");
  }

  const systemPrompt = SUMMARY_PROMPTS[type];
  const truncatedText = text.slice(0, 40000); // protect context window

  const userMessage = `${truncatedText}\n\n---\nKeep your response under ${maxLength} characters.`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-haiku-4-5",
      max_tokens: 1024,
      system: systemPrompt,
      messages: [{ role: "user", content: userMessage }],
    }),
    signal: AbortSignal.timeout(30000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Claude API error: ${res.status} — ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  const summary: string = data.content?.[0]?.text || "";

  if (!summary) {
    throw new Error("Empty response from Claude");
  }

  return summary.slice(0, maxLength * 2); // soft cap
}

// ─── Route handlers ───────────────────────────────────────────────────────────

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

export async function GET(req: NextRequest) {
  const demo = new URL(req.url).searchParams.get("demo");
  if (demo === "true") {
    return NextResponse.json(
      {
        type: "bullet_points",
        summary:
          "• SparkForge is a pay-per-use API platform built on the x402 micropayment protocol\n• Developers access powerful tools including image generation, web scraping, and AI summarization\n• Payments are settled in USDC on Base, Polygon, or Solana\n• No API keys or subscriptions — pay only for what you use",
        inputLength: 980,
        summaryLength: 220,
        source: "text",
        demo: true,
        message: "Demo response. POST with x402 payment for real AI summarization.",
      },
      { headers: corsHeaders },
    );
  }

  return NextResponse.json(
    {
      service: "SparkForge Smart Summarizer",
      description:
        "AI-powered summarization with specialized modes: bullet points, executive, technical, and ELI5",
      price: "$0.02 USDC",
      endpoints: {
        demo: "GET /api/smart-summarize?demo=true",
        summarize: "POST /api/smart-summarize (x402 payment required)",
      },
      body: {
        text: "string — text to summarize (provide text OR url, not both)",
        url: "string — URL to fetch and summarize (alternative to text)",
        type: "bullet_points | executive | technical | eli5 (default: bullet_points)",
        maxLength: "number (optional, default 500, max 2000) — max character length of summary",
      },
    },
    { status: 200, headers: corsHeaders },
  );
}

export async function POST(req: NextRequest) {
  const paymentError = await requirePayment(req, {
    price: "$0.02",
    priceRaw: "20000",
    resource: "/api/smart-summarize",
    description: "AI-powered smart summarization (bullet_points, executive, technical, ELI5)",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json();
    const { text, url, type = "bullet_points", maxLength = 500 } = body;

    // Must provide either text or url
    if (!text && !url) {
      return NextResponse.json(
        { error: "Either text or url is required" },
        { status: 400, headers: corsHeaders },
      );
    }

    if (text && url) {
      return NextResponse.json(
        { error: "Provide either text or url, not both" },
        { status: 400, headers: corsHeaders },
      );
    }

    // Validate summary type
    const validTypes: SummaryType[] = ["bullet_points", "executive", "technical", "eli5"];
    if (!validTypes.includes(type as SummaryType)) {
      return NextResponse.json(
        {
          error: `type must be one of: ${validTypes.join(", ")}`,
        },
        { status: 400, headers: corsHeaders },
      );
    }

    // Clamp maxLength
    const maxLengthNum = Math.min(2000, Math.max(50, Number(maxLength) || 500));

    // Resolve input text
    let inputText: string;
    let source: "text" | "url";

    if (url) {
      // Validate URL
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(url as string);
      } catch {
        return NextResponse.json(
          { error: "Invalid URL format" },
          { status: 400, headers: corsHeaders },
        );
      }

      if (!["http:", "https:"].includes(parsedUrl.protocol)) {
        return NextResponse.json(
          { error: "Only http/https URLs are allowed" },
          { status: 400, headers: corsHeaders },
        );
      }

      inputText = await fetchUrlContent(url as string);
      source = "url";
    } else {
      if (typeof text !== "string" || text.trim().length === 0) {
        return NextResponse.json(
          { error: "text must be a non-empty string" },
          { status: 400, headers: corsHeaders },
        );
      }
      if (text.length > 100_000) {
        return NextResponse.json(
          { error: "text must be 100,000 characters or fewer" },
          { status: 400, headers: corsHeaders },
        );
      }
      inputText = text.trim();
      source = "text";
    }

    if (inputText.trim().length < 20) {
      return NextResponse.json(
        { error: "Input text is too short to summarize (minimum 20 characters)" },
        { status: 400, headers: corsHeaders },
      );
    }

    const summary = await summarizeWithClaude(inputText, type as SummaryType, maxLengthNum);

    return NextResponse.json(
      {
        type,
        summary,
        inputLength: inputText.length,
        summaryLength: summary.length,
        source,
        ...(url ? { sourceUrl: url } : {}),
        timestamp: new Date().toISOString(),
      },
      { headers: corsHeaders },
    );
  } catch (error: unknown) {
    const err = error as Error;
    console.error("SparkForge smart-summarize error:", err);
    return NextResponse.json(
      { error: err.message || "Summarization failed" },
      { status: 500, headers: corsHeaders },
    );
  }
}
