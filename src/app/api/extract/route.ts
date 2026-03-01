/**
 * /api/extract — Structured Data Extraction
 *
 * Fetches a URL and uses Claude Haiku to extract structured data matching
 * a caller-provided JSON schema.
 *
 * Price: $0.03 per request
 */

import { NextRequest, NextResponse } from "next/server";
import { requirePayment, corsHeaders } from "@/lib/x402";

export const runtime = "nodejs";
export const maxDuration = 30;

// ─── Types ───────────────────────────────────────────────────────────────────

type SchemaField = "string" | "number" | "boolean" | "array" | "object";
type Schema = Record<string, SchemaField | Record<string, SchemaField>>;

// ─── GET — info / demo ───────────────────────────────────────────────────────

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

export async function GET(req: NextRequest) {
  const demo = new URL(req.url).searchParams.get("demo");
  if (demo === "true") {
    return NextResponse.json(
      {
        data: {
          name: "ACME Widget Pro",
          price: 29.99,
          description: "A high-quality widget for all your professional needs.",
        },
        url: "https://example.com/product",
        extractedAt: new Date().toISOString(),
        demo: true,
        message: "Demo response. POST with x402 payment for real extraction.",
      },
      { headers: corsHeaders }
    );
  }

  return NextResponse.json(
    {
      service: "SparkForge Structured Data Extraction",
      price: "$0.03 USDC per request",
      description: "Fetch a URL and extract structured data matching your schema using Claude AI",
      usage: {
        method: "POST",
        body: {
          url: "string — URL to fetch and extract from",
          schema: "object — field names mapped to types (string|number|boolean|array|object)",
          instructions: "string (optional) — extraction hints for the AI",
        },
      },
      example: {
        url: "https://example.com/product",
        schema: { name: "string", price: "number", description: "string" },
        instructions: "Extract product information",
      },
      demo: "GET /api/extract?demo=true",
    },
    { status: 200, headers: corsHeaders }
  );
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Strip HTML tags and collapse whitespace — gives Claude clean text */
function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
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

/** Build a human-readable schema description for the prompt */
function schemaToDescription(schema: Schema, indent = ""): string {
  return Object.entries(schema)
    .map(([field, type]) => {
      if (typeof type === "object") {
        return `${indent}${field}: {\n${schemaToDescription(type, indent + "  ")}\n${indent}}`;
      }
      return `${indent}${field}: ${type}`;
    })
    .join("\n");
}

// ─── POST ─────────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const paymentError = await requirePayment(req, {
    price: "$0.03",
    priceRaw: "30000",
    resource: "/api/extract",
    description: "Structured data extraction from URL using Claude AI",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json();
    const { url, schema, instructions } = body;

    // ── Validate inputs ──────────────────────────────────────────────────────
    if (!url || typeof url !== "string") {
      return NextResponse.json(
        { error: "url is required and must be a string" },
        { status: 400, headers: corsHeaders }
      );
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      return NextResponse.json(
        { error: "Invalid URL format" },
        { status: 400, headers: corsHeaders }
      );
    }

    if (!["http:", "https:"].includes(parsedUrl.protocol)) {
      return NextResponse.json(
        { error: "Only http/https URLs are allowed" },
        { status: 400, headers: corsHeaders }
      );
    }

    if (!schema || typeof schema !== "object" || Array.isArray(schema)) {
      return NextResponse.json(
        { error: "schema is required and must be an object mapping field names to types" },
        { status: 400, headers: corsHeaders }
      );
    }

    const schemaKeys = Object.keys(schema);
    if (schemaKeys.length === 0 || schemaKeys.length > 50) {
      return NextResponse.json(
        { error: "schema must have 1–50 fields" },
        { status: 400, headers: corsHeaders }
      );
    }

    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "AI extraction is not configured (missing ANTHROPIC_API_KEY)" },
        { status: 503, headers: corsHeaders }
      );
    }

    // ── Fetch the URL ────────────────────────────────────────────────────────
    let pageContent: string;
    try {
      const fetchResp = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; SparkForge/1.0; +https://sparkforge.sh)",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.5",
        },
        redirect: "follow",
        signal: AbortSignal.timeout(10_000),
      });

      if (!fetchResp.ok) {
        return NextResponse.json(
          { error: `Failed to fetch URL: ${fetchResp.status} ${fetchResp.statusText}` },
          { status: 400, headers: corsHeaders }
        );
      }

      const raw = await fetchResp.text();
      pageContent = htmlToText(raw).slice(0, 30_000); // cap at 30k chars for context window
    } catch (fetchErr: unknown) {
      const e = fetchErr as Error;
      return NextResponse.json(
        { error: `Could not fetch URL: ${e.message}` },
        { status: 400, headers: corsHeaders }
      );
    }

    // ── Ask Claude Haiku to extract ──────────────────────────────────────────
    const schemaDesc = schemaToDescription(schema as Schema);
    const extraInstructions = instructions && typeof instructions === "string"
      ? `\nAdditional instructions: ${instructions.slice(0, 500)}`
      : "";

    const prompt = `Extract structured data from the following web page content.

Return ONLY a valid JSON object with exactly these fields:
${schemaDesc}
${extraInstructions}

Rules:
- Return ONLY the JSON object, no markdown fences, no explanation.
- If a field cannot be found, use null for strings/objects and 0 for numbers and false for booleans.
- For array fields, return an empty array [] if none found.
- Coerce values to the correct types (e.g. "29.99" → 29.99 for number fields).

Page content:
${pageContent}`;

    const claudeResp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-haiku-4-5",
        max_tokens: 2048,
        messages: [{ role: "user", content: prompt }],
      }),
      signal: AbortSignal.timeout(25_000),
    });

    if (!claudeResp.ok) {
      const errText = await claudeResp.text().catch(() => "");
      return NextResponse.json(
        { error: `Claude API error: ${claudeResp.status}`, detail: errText.slice(0, 200) },
        { status: 502, headers: corsHeaders }
      );
    }

    const claudeJson = await claudeResp.json() as {
      content: Array<{ type: string; text: string }>;
    };

    const rawText = claudeJson.content
      ?.find((c) => c.type === "text")
      ?.text?.trim() ?? "";

    // Parse the JSON response — strip any accidental markdown fences
    let extractedData: Record<string, unknown>;
    try {
      const cleaned = rawText
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();
      extractedData = JSON.parse(cleaned);
    } catch {
      return NextResponse.json(
        {
          error: "AI returned malformed JSON",
          raw: rawText.slice(0, 500),
        },
        { status: 502, headers: corsHeaders }
      );
    }

    return NextResponse.json(
      {
        data: extractedData,
        url,
        extractedAt: new Date().toISOString(),
      },
      { headers: corsHeaders }
    );
  } catch (err: unknown) {
    const e = err as Error;
    console.error("SparkForge extract error:", e);
    return NextResponse.json(
      { error: e.message || "Extraction failed" },
      { status: 500, headers: corsHeaders }
    );
  }
}
