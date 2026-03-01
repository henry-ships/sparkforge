import { NextRequest, NextResponse } from "next/server";
import { requirePayment, corsHeaders } from "@/lib/x402";

export const runtime = "nodejs";
export const maxDuration = 30;

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;

const STYLE_PROMPTS: Record<string, string> = {
  professional: "professional and authoritative, suitable for thought leaders and executives. Use measured language, cite data points, avoid slang.",
  casual: "casual and conversational, like a knowledgeable friend. Use relatable language, light humor where fitting, feel free to use everyday phrasing.",
  technical: "technical and precise, aimed at developers and engineers. Include relevant technical details, acronyms are fine, assume a smart audience.",
  hype: "high energy and exciting, like a crypto influencer. Use emojis, exclamation points, power words (alpha, signal, LFG), create FOMO.",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

export async function GET(req: NextRequest) {
  const demo = new URL(req.url).searchParams.get("demo");
  if (demo === "true") {
    return NextResponse.json(
      {
        topic: "Bitcoin hitting new all-time highs",
        style: "hype",
        thread: false,
        tweet:
          "🚀 BTC IS MAKING HISTORY RIGHT NOW 🚀\n\nAll-time high SMASHED. This isn't just a pump — this is institutional adoption, ETF inflows, and a halving catalyst all converging at once.\n\nThe signal was loud. Most ignored it.\n\nDon't overthink it. #Bitcoin #BTC",
        characterCount: 248,
        demo: true,
        message: "Demo response. POST with x402 payment for AI tweet writing.",
      },
      { headers: corsHeaders },
    );
  }

  return NextResponse.json(
    {
      service: "SparkForge Tweet Writer",
      description: "AI-powered tweet and thread generator. Four styles: professional, casual, technical, hype. Handles single tweets and multi-tweet threads.",
      price: "$0.01 USDC",
      endpoints: {
        demo: "GET /api/tweet-writer?demo=true",
        write: "POST /api/tweet-writer (x402 payment required)",
      },
      body: {
        topic: "string (required) — the subject or idea to tweet about",
        style: "string (optional) — professional | casual | technical | hype (default: casual)",
        thread: "boolean (optional, default false) — generate a multi-tweet thread",
        context: "string (optional) — additional context or talking points to include",
      },
    },
    { status: 200, headers: corsHeaders },
  );
}

async function generateTweet(
  topic: string,
  style: string,
  isThread: boolean,
  context?: string,
): Promise<{ tweet?: string; characterCount?: number; thread?: string[]; totalCharacters?: number }> {
  if (!ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY not configured");

  const styleDesc = STYLE_PROMPTS[style] || STYLE_PROMPTS.casual;
  const contextBlock = context ? `\n\nAdditional context / talking points:\n${context}` : "";

  let prompt: string;

  if (isThread) {
    prompt = `You are an expert social media writer. Write a Twitter/X thread about the following topic.

Topic: ${topic}${contextBlock}

Style: ${styleDesc}

Write a thread of 4-6 tweets. Rules:
- Each tweet must be under 280 characters
- First tweet is the hook — make it impossible to ignore
- Build a narrative arc across the thread
- Last tweet has a call to action or strong conclusion
- Use thread numbering like "1/" "2/" etc.
- Return ONLY a JSON array of tweet strings, no extra text

Example format: ["Tweet 1 text here...", "Tweet 2 text here...", "Tweet 3 text here..."]`;
  } else {
    prompt = `You are an expert social media writer. Write a single tweet about the following topic.

Topic: ${topic}${contextBlock}

Style: ${styleDesc}

Rules:
- Must be under 280 characters (aim for 200-260 for engagement sweet spot)
- Strong hook, no filler words
- Feels natural, not AI-generated
- Emojis optional but used sparingly unless hype style
- Return ONLY the tweet text, no quotes, no explanation`;
  }

  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-haiku-4-5",
      max_tokens: isThread ? 1200 : 400,
      messages: [{ role: "user", content: prompt }],
    }),
  });

  if (!r.ok) throw new Error(`Claude API error: ${r.status}`);
  const data = await r.json();
  const text = (data.content?.[0]?.text || "").trim();

  if (isThread) {
    // Parse JSON array
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) throw new Error("Failed to parse thread response");
    const threadTweets: string[] = JSON.parse(jsonMatch[0]);
    const totalCharacters = threadTweets.reduce((sum, t) => sum + t.length, 0);
    return { thread: threadTweets, totalCharacters };
  } else {
    return { tweet: text, characterCount: text.length };
  }
}

export async function POST(req: NextRequest) {
  const paymentError = await requirePayment(req, {
    price: "$0.01",
    priceRaw: "10000",
    resource: "/api/tweet-writer",
    description: "AI-powered tweet and thread generation",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json();
    const { topic, style = "casual", thread = false, context } = body;

    if (!topic || typeof topic !== "string" || topic.trim().length === 0) {
      return NextResponse.json(
        { error: "topic is required and must be a non-empty string" },
        { status: 400, headers: corsHeaders },
      );
    }

    const validStyles = ["professional", "casual", "technical", "hype"];
    const cleanStyle = validStyles.includes(style) ? style : "casual";
    const cleanTopic = topic.trim().slice(0, 500);
    const cleanContext = context ? String(context).slice(0, 1000) : undefined;

    const result = await generateTweet(cleanTopic, cleanStyle, Boolean(thread), cleanContext);

    return NextResponse.json(
      {
        topic: cleanTopic,
        style: cleanStyle,
        ...result,
        timestamp: new Date().toISOString(),
      },
      { headers: corsHeaders },
    );
  } catch (error: unknown) {
    const err = error as Error;
    console.error("SparkForge tweet-writer error:", err);
    return NextResponse.json(
      { error: err.message || "Tweet generation failed" },
      { status: 500, headers: corsHeaders },
    );
  }
}
