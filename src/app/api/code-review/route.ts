import { NextRequest, NextResponse } from "next/server";
import { requirePayment, corsHeaders } from "@/lib/x402";

export const runtime = "nodejs";
export const maxDuration = 60;

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
const FOCUS_DESCRIPTIONS: Record<string, string> = {
  security: "security vulnerabilities, injection flaws, authentication issues, data exposure, and unsafe patterns",
  performance: "performance bottlenecks, inefficient algorithms, memory leaks, unnecessary computations, and scalability issues",
  style: "code style, naming conventions, readability, maintainability, documentation, and best practices",
  all: "security vulnerabilities, performance issues, code style, maintainability, bugs, and best practices",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

export async function GET(req: NextRequest) {
  const demo = new URL(req.url).searchParams.get("demo");
  if (demo === "true") {
    return NextResponse.json({
      language: "javascript",
      focus: "all",
      issues: [
        { severity: "high", category: "security", line: 3, description: "eval() usage is dangerous — can execute arbitrary code", suggestion: "Use JSON.parse() instead" },
        { severity: "medium", category: "performance", line: 7, description: "Array push inside loop creates unnecessary allocations", suggestion: "Pre-allocate array or use map()" },
        { severity: "low", category: "style", line: 1, description: "Missing function documentation", suggestion: "Add JSDoc comment describing parameters and return value" },
      ],
      summary: "Found 3 issues: 1 high severity security risk, 1 medium performance concern, 1 low style issue.",
      score: 62,
      demo: true,
      message: "Demo response. POST with x402 payment for real code review.",
    }, { headers: corsHeaders });
  }
  return NextResponse.json({
    service: "SparkForge Code Review",
    description: "AI-powered code review with severity ratings",
    usage: {
      method: "POST",
      body: {
        code: "string - source code to review",
        language: "optional - programming language (auto-detected if omitted)",
        focus: "security | performance | style | all (default: all)",
      },
    },
    demo: "GET /api/code-review?demo=true",
  }, { headers: corsHeaders });
}

export async function POST(req: NextRequest) {
  const paymentError = await requirePayment(req, {
    price: "$0.01",
    priceRaw: "10000",
    resource: "/api/code-review",
    description: "AI-powered code review with issue detection",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json();
    const { code, language, focus = "all" } = body;

    if (!code || typeof code !== "string" || code.trim().length === 0) {
      return NextResponse.json(
        { error: "code is required and must be a non-empty string" },
        { status: 400, headers: corsHeaders }
      );
    }
    if (code.length > 50000) {
      return NextResponse.json(
        { error: "code must be 50000 characters or fewer" },
        { status: 400, headers: corsHeaders }
      );
    }
    if (!FOCUS_DESCRIPTIONS[focus]) {
      return NextResponse.json(
        { error: `Invalid focus. Must be: ${Object.keys(FOCUS_DESCRIPTIONS).join(", ")}` },
        { status: 400, headers: corsHeaders }
      );
    }

    if (!ANTHROPIC_API_KEY) {
      return NextResponse.json(
        { error: "Code review service not configured" },
        { status: 503, headers: corsHeaders }
      );
    }

    const languageHint = language ? `The code is written in ${language}.` : "Auto-detect the programming language.";
    const focusDesc = FOCUS_DESCRIPTIONS[focus];

    const systemPrompt = `You are an expert code reviewer. Analyze code for ${focusDesc}.

Return ONLY a valid JSON object with this exact structure:
{
  "language": "detected or specified language",
  "issues": [
    {
      "severity": "high|medium|low|info",
      "category": "security|performance|style|bug|maintainability",
      "line": <line number or null>,
      "description": "clear description of the issue",
      "suggestion": "concrete fix or improvement"
    }
  ],
  "summary": "2-3 sentence overall assessment",
  "score": <0-100 quality score>
}

Be specific, actionable, and prioritize the most important issues. Max 15 issues.`;

    const userMessage = `${languageHint}\n\nReview this code for ${focusDesc}:\n\n\`\`\`\n${code}\n\`\`\``;

    const anthropicResp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "claude-3-haiku-20240307",
        max_tokens: 2048,
        system: systemPrompt,
        messages: [{ role: "user", content: userMessage }],
      }),
    });

    if (!anthropicResp.ok) {
      const err = await anthropicResp.text();
      throw new Error(`Anthropic API error: ${anthropicResp.status} ${err}`);
    }

    const anthropicData = await anthropicResp.json() as any;
    const rawText = anthropicData.content?.[0]?.text || "";
    
    // Parse JSON from response
    let review: any;
    try {
      // Extract JSON if wrapped in markdown code blocks
      const jsonMatch = rawText.match(/```(?:json)?\s*([\s\S]*?)```/) || rawText.match(/(\{[\s\S]*\})/);
      const jsonStr = jsonMatch ? jsonMatch[1] : rawText;
      review = JSON.parse(jsonStr.trim());
    } catch {
      // Fallback if JSON parsing fails
      review = {
        language: language || "unknown",
        issues: [],
        summary: rawText.substring(0, 500),
        score: 50,
      };
    }

    return NextResponse.json({
      language: review.language || language || "unknown",
      focus,
      issues: review.issues || [],
      summary: review.summary || "",
      score: review.score || 0,
      issueCount: {
        high: (review.issues || []).filter((i: any) => i.severity === "high").length,
        medium: (review.issues || []).filter((i: any) => i.severity === "medium").length,
        low: (review.issues || []).filter((i: any) => i.severity === "low").length,
        info: (review.issues || []).filter((i: any) => i.severity === "info").length,
      },
      reviewedAt: new Date().toISOString(),
    }, { headers: corsHeaders });
  } catch (err: any) {
    console.error("Code review error:", err);
    return NextResponse.json(
      { error: err.message || "Code review failed" },
      { status: 500, headers: corsHeaders }
    );
  }
}
