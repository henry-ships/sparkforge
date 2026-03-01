/**
 * /api/ocr — Optical Character Recognition
 *
 * Accepts a base64-encoded image or an image URL and uses Claude's
 * vision capabilities to extract all text from the image.
 *
 * Price: $0.02 per request
 */

import { NextRequest, NextResponse } from "next/server";
import { requirePayment, corsHeaders } from "@/lib/x402";

export const runtime = "nodejs";
export const maxDuration = 60;

// ─── Types ────────────────────────────────────────────────────────────────────

type MediaType = "image/jpeg" | "image/png" | "image/gif" | "image/webp";

interface ClaudeOcrResult {
  text: string;
  language: string;
  confidence: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Detect MIME type from a content-type header or data URI prefix */
function detectMediaType(contentType: string): MediaType {
  if (contentType.includes("png")) return "image/png";
  if (contentType.includes("gif")) return "image/gif";
  if (contentType.includes("webp")) return "image/webp";
  return "image/jpeg"; // safe default
}

/** Detect MIME type from a base64 data URI (e.g. data:image/png;base64,...) */
function parseDataUri(dataUri: string): { mediaType: MediaType; base64: string } | null {
  const match = dataUri.match(/^data:(image\/[a-z+]+);base64,(.+)$/i);
  if (!match) return null;
  return {
    mediaType: detectMediaType(match[1]),
    base64: match[2],
  };
}

/**
 * Fetch an image URL and return it as base64 + media type.
 * Throws on HTTP errors or non-image responses.
 */
async function fetchImageAsBase64(
  url: string,
): Promise<{ base64: string; mediaType: MediaType }> {
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; SparkForge/1.0; +https://sparkforge.sh)",
      Accept: "image/*",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(15_000),
  });

  if (!res.ok) {
    throw new Error(`Failed to fetch image URL: ${res.status} ${res.statusText}`);
  }

  const contentType = res.headers.get("content-type") || "image/jpeg";
  if (!contentType.startsWith("image/")) {
    throw new Error(`URL does not point to an image (content-type: ${contentType})`);
  }

  const buffer = await res.arrayBuffer();
  const base64 = Buffer.from(buffer).toString("base64");
  const mediaType = detectMediaType(contentType);

  return { base64, mediaType };
}

/**
 * Strip leading/trailing whitespace and validate a raw base64 string.
 * Accepts both plain base64 and data URIs.
 */
function normalizeBase64(
  raw: string,
): { base64: string; mediaType: MediaType } | null {
  const trimmed = raw.trim();

  // Data URI format
  if (trimmed.startsWith("data:")) {
    const parsed = parseDataUri(trimmed);
    if (!parsed) return null;
    return parsed;
  }

  // Plain base64 — assume JPEG
  // Quick sanity check: base64 chars only
  if (!/^[A-Za-z0-9+/]+=*$/.test(trimmed)) return null;

  return { base64: trimmed, mediaType: "image/jpeg" };
}

// ─── Claude vision OCR ────────────────────────────────────────────────────────

async function performOcr(
  base64: string,
  mediaType: MediaType,
  hintLanguage: string,
): Promise<ClaudeOcrResult> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not configured");

  const languageHint =
    hintLanguage && hintLanguage.toLowerCase() !== "auto"
      ? `The image is expected to be in language code "${hintLanguage}".`
      : "Detect the language automatically.";

  const systemPrompt = `You are a precise OCR (Optical Character Recognition) engine.
Your job is to extract every piece of text visible in images with maximum accuracy.

Rules:
- Transcribe ALL text you see, exactly as it appears including punctuation, line breaks, and formatting.
- Preserve the reading order (top to bottom, left to right for LTR languages).
- Do NOT paraphrase, summarize, or interpret — just transcribe.
- Separate distinct text blocks with a blank line.
- If the image contains no readable text, return exactly: [NO TEXT FOUND]`;

  const userPrompt = `Extract all text from this image.
${languageHint}

After the text, append a JSON metadata block on its own line in exactly this format (no markdown fences):
---METADATA---
{"detectedLanguage":"<ISO 639-1 code, e.g. en>","confidence":<0.0 to 1.0>}

If no text is found, return:
[NO TEXT FOUND]
---METADATA---
{"detectedLanguage":"unknown","confidence":0.0}`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-haiku-4-5",
      max_tokens: 4096,
      system: systemPrompt,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: {
                type: "base64",
                media_type: mediaType,
                data: base64,
              },
            },
            {
              type: "text",
              text: userPrompt,
            },
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(45_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Claude API error: ${res.status} — ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    content: Array<{ type: string; text: string }>;
  };

  const rawOutput = data.content?.find((c) => c.type === "text")?.text?.trim() ?? "";

  if (!rawOutput) {
    throw new Error("Empty response from Claude");
  }

  // Split on the metadata separator
  const separatorIdx = rawOutput.lastIndexOf("---METADATA---");
  if (separatorIdx === -1) {
    // No metadata block — return raw text with defaults
    return {
      text: rawOutput,
      language: hintLanguage || "en",
      confidence: 0.85,
    };
  }

  const extractedText = rawOutput.slice(0, separatorIdx).trim();
  const metadataRaw = rawOutput.slice(separatorIdx + "---METADATA---".length).trim();

  let language = hintLanguage || "en";
  let confidence = 0.9;

  try {
    const meta = JSON.parse(metadataRaw) as {
      detectedLanguage?: string;
      confidence?: number;
    };
    if (meta.detectedLanguage) language = meta.detectedLanguage;
    if (typeof meta.confidence === "number") {
      confidence = Math.min(1, Math.max(0, meta.confidence));
    }
  } catch {
    // Ignore JSON parse errors from metadata — keep defaults
  }

  return {
    text: extractedText === "[NO TEXT FOUND]" ? "" : extractedText,
    language,
    confidence,
  };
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
        text: "Invoice #4821\nDate: 2024-03-01\nBill To: Acme Corp\nTotal Due: $1,250.00",
        language: "en",
        confidence: 0.97,
        source: "url",
        processedAt: new Date().toISOString(),
        demo: true,
        message: "Demo response. POST with x402 payment for real OCR.",
      },
      { headers: corsHeaders },
    );
  }

  return NextResponse.json(
    {
      service: "SparkForge OCR",
      description:
        "Extract text from images using Claude's vision capabilities. Supports URLs and base64-encoded images.",
      price: "$0.02 USDC",
      endpoints: {
        demo: "GET /api/ocr?demo=true",
        ocr: "POST /api/ocr (x402 payment required)",
      },
      body: {
        image:
          "string — base64-encoded image (with or without data URI prefix) OR a public image URL",
        language:
          'string (optional) — ISO 639-1 language hint, e.g. "eng", "en", "fr". Use "auto" to detect automatically.',
      },
      returns: {
        text: "Extracted text from the image",
        language: "Detected/confirmed ISO 639-1 language code",
        confidence: "Confidence score between 0 and 1",
        source: '"url" or "base64"',
        processedAt: "ISO 8601 timestamp",
      },
    },
    { status: 200, headers: corsHeaders },
  );
}

export async function POST(req: NextRequest) {
  const paymentError = await requirePayment(req, {
    price: "$0.02",
    priceRaw: "20000",
    resource: "/api/ocr",
    description: "OCR — extract text from images using Claude vision",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json();
    const { image, language = "auto" } = body as {
      image?: unknown;
      language?: string;
    };

    // ── Validate image field ────────────────────────────────────────────────
    if (!image || typeof image !== "string" || image.trim().length === 0) {
      return NextResponse.json(
        { error: "image is required (base64 string or image URL)" },
        { status: 400, headers: corsHeaders },
      );
    }

    const trimmedImage = image.trim();

    let base64: string;
    let mediaType: MediaType;
    let source: "url" | "base64";

    // ── Resolve image to base64 ─────────────────────────────────────────────
    if (trimmedImage.startsWith("http://") || trimmedImage.startsWith("https://")) {
      // URL — validate and fetch
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(trimmedImage);
      } catch {
        return NextResponse.json(
          { error: "Invalid image URL format" },
          { status: 400, headers: corsHeaders },
        );
      }

      if (!["http:", "https:"].includes(parsedUrl.protocol)) {
        return NextResponse.json(
          { error: "Only http/https image URLs are supported" },
          { status: 400, headers: corsHeaders },
        );
      }

      try {
        const fetched = await fetchImageAsBase64(trimmedImage);
        base64 = fetched.base64;
        mediaType = fetched.mediaType;
        source = "url";
      } catch (fetchErr: unknown) {
        const e = fetchErr as Error;
        return NextResponse.json(
          { error: `Failed to fetch image: ${e.message}` },
          { status: 400, headers: corsHeaders },
        );
      }
    } else {
      // Treat as base64
      const normalized = normalizeBase64(trimmedImage);
      if (!normalized) {
        return NextResponse.json(
          {
            error:
              "image must be a valid base64 string (optionally prefixed with data URI) or an https:// URL",
          },
          { status: 400, headers: corsHeaders },
        );
      }
      base64 = normalized.base64;
      mediaType = normalized.mediaType;
      source = "base64";
    }

    // Sanity-check image size (Anthropic limit: ~5 MB decoded)
    const estimatedBytes = Math.ceil((base64.length * 3) / 4);
    if (estimatedBytes > 5 * 1024 * 1024) {
      return NextResponse.json(
        { error: "Image is too large. Maximum size is 5 MB." },
        { status: 400, headers: corsHeaders },
      );
    }

    // ── Perform OCR ─────────────────────────────────────────────────────────
    const result = await performOcr(base64, mediaType, language);

    return NextResponse.json(
      {
        text: result.text,
        language: result.language,
        confidence: result.confidence,
        source,
        processedAt: new Date().toISOString(),
      },
      { headers: corsHeaders },
    );
  } catch (err: unknown) {
    const e = err as Error;
    console.error("SparkForge OCR error:", e);
    return NextResponse.json(
      { error: e.message || "OCR processing failed" },
      { status: 500, headers: corsHeaders },
    );
  }
}
