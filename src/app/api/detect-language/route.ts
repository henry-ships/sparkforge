import { NextRequest, NextResponse } from "next/server";
import { requirePayment, corsHeaders } from "@/lib/x402";

export const runtime = "nodejs";
export const maxDuration = 30;

// Script detection via Unicode ranges
function detectScript(text: string): string {
  const counts: Record<string, number> = {
    cjk: 0,
    cyrillic: 0,
    arabic: 0,
    devanagari: 0,
    latin: 0,
  };

  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (
      (cp >= 0x4e00 && cp <= 0x9fff) || // CJK Unified Ideographs
      (cp >= 0x3040 && cp <= 0x30ff) || // Hiragana + Katakana
      (cp >= 0xac00 && cp <= 0xd7af)    // Korean Hangul
    ) counts.cjk++;
    else if (cp >= 0x0400 && cp <= 0x04ff) counts.cyrillic++;
    else if (cp >= 0x0600 && cp <= 0x06ff) counts.arabic++;
    else if (cp >= 0x0900 && cp <= 0x097f) counts.devanagari++;
    else if (
      (cp >= 0x0041 && cp <= 0x005a) ||
      (cp >= 0x0061 && cp <= 0x007a) ||
      (cp >= 0x00c0 && cp <= 0x024f)
    ) counts.latin++;
  }

  const total = Object.values(counts).reduce((a, b) => a + b, 0) || 1;

  let maxScript = "latin";
  let maxCount = 0;
  for (const [script, count] of Object.entries(counts)) {
    if (count > maxCount) {
      maxCount = count;
      maxScript = script;
    }
  }

  return { script: maxScript, dominance: maxCount / total } as unknown as string;
}

interface ScriptResult {
  script: string;
  dominance: number;
}

// Word-frequency-based Latin language detection
const LANG_PATTERNS: Array<{ lang: string; words: string[]; weight: number }> = [
  { lang: "English",    words: ["the", "and", "is", "in", "it", "of", "to", "a", "that", "this", "was", "for", "on", "are"], weight: 1 },
  { lang: "Spanish",   words: ["de", "la", "el", "en", "que", "es", "un", "una", "los", "las", "por", "se", "con", "para"], weight: 1 },
  { lang: "French",    words: ["le", "la", "les", "de", "du", "en", "un", "une", "et", "est", "que", "pour", "dans", "qui"], weight: 1 },
  { lang: "German",    words: ["der", "die", "das", "und", "ist", "in", "von", "mit", "den", "ein", "eine", "nicht", "des", "auf"], weight: 1 },
  { lang: "Portuguese",words: ["de", "a", "o", "que", "e", "do", "da", "em", "um", "para", "com", "uma", "os", "no"], weight: 1 },
  { lang: "Italian",   words: ["di", "il", "la", "e", "in", "un", "che", "per", "del", "della", "si", "non", "con", "dei"], weight: 1 },
  { lang: "Dutch",     words: ["de", "het", "een", "van", "in", "is", "dat", "op", "te", "en", "aan", "zijn", "er", "met"], weight: 1 },
  { lang: "Polish",    words: ["w", "i", "na", "z", "do", "się", "nie", "to", "że", "jest", "jak", "co", "go", "przez"], weight: 1 },
  { lang: "Swedish",   words: ["och", "i", "att", "det", "som", "en", "är", "på", "av", "för", "till", "med", "ett", "har"], weight: 1 },
  { lang: "Turkish",   words: ["ve", "bir", "bu", "da", "de", "için", "ile", "çok", "ben", "ne", "ama", "gibi", "daha", "kadar"], weight: 1 },
];

function detectLatin(text: string): { language: string; confidence: number } {
  const words = text.toLowerCase().match(/\b[a-záàâäãåçéèêëíìîïñóòôöõúùûüýÿæœA-ZÁÀÂÄÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝŸÆŒ]+\b/g) || [];
  if (words.length === 0) return { language: "Unknown", confidence: 0 };

  const scores: Record<string, number> = {};
  for (const { lang, words: keywords } of LANG_PATTERNS) {
    let hits = 0;
    for (const w of words) {
      if (keywords.includes(w)) hits++;
    }
    scores[lang] = hits / words.length;
  }

  let bestLang = "English";
  let bestScore = 0;
  let secondScore = 0;
  for (const [lang, score] of Object.entries(scores)) {
    if (score > bestScore) {
      secondScore = bestScore;
      bestScore = score;
      bestLang = lang;
    } else if (score > secondScore) {
      secondScore = score;
    }
  }

  // Confidence: how much better is best vs second
  const rawConf = bestScore > 0 ? Math.min(1, (bestScore - secondScore) / bestScore + 0.3) : 0.2;
  const confidence = Math.round(rawConf * 100) / 100;

  return { language: bestLang, confidence };
}

function detectLanguage(text: string): { language: string; confidence: number; script: string } {
  const { script, dominance } = detectScript(text) as unknown as ScriptResult;

  if (script === "cjk" && dominance > 0.1) {
    // Distinguish CJK by checking Hiragana/Katakana (Japanese) vs Hangul (Korean)
    let hiragana = 0, katakana = 0, hangul = 0;
    for (const ch of text) {
      const cp = ch.codePointAt(0) ?? 0;
      if (cp >= 0x3040 && cp <= 0x309f) hiragana++;
      else if (cp >= 0x30a0 && cp <= 0x30ff) katakana++;
      else if (cp >= 0xac00 && cp <= 0xd7af) hangul++;
    }
    if (hangul > 5) return { language: "Korean", confidence: 0.9, script: "Hangul" };
    if (hiragana + katakana > 5) return { language: "Japanese", confidence: 0.9, script: "CJK/Kana" };
    return { language: "Chinese", confidence: 0.85, script: "CJK" };
  }

  if (script === "cyrillic" && dominance > 0.1) {
    return { language: "Russian", confidence: 0.85, script: "Cyrillic" };
  }

  if (script === "arabic" && dominance > 0.1) {
    return { language: "Arabic", confidence: 0.85, script: "Arabic" };
  }

  if (script === "devanagari" && dominance > 0.1) {
    return { language: "Hindi", confidence: 0.85, script: "Devanagari" };
  }

  // Latin script — do word-frequency analysis
  const { language, confidence } = detectLatin(text);
  return { language, confidence, script: "Latin" };
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

export async function GET(req: NextRequest) {
  const demo = new URL(req.url).searchParams.get("demo");

  if (demo === "true") {
    return NextResponse.json(
      {
        language: "English",
        confidence: 0.92,
        script: "Latin",
        demo: true,
        message: "Demo: detected 'Hello world' as English. POST with x402 payment for real detection.",
      },
      { headers: corsHeaders },
    );
  }

  return NextResponse.json(
    {
      service: "SparkForge Language Detection API",
      price: "$0.001 USDC",
      endpoints: {
        demo: "GET /api/detect-language?demo=true",
        detect: "POST /api/detect-language (x402 payment required)",
      },
      body: {
        text: "string (required) — text to detect language of",
      },
    },
    { status: 200, headers: corsHeaders },
  );
}

export async function POST(req: NextRequest) {
  const paymentError = await requirePayment(req, {
    price: "$0.001",
    priceRaw: "1000",
    resource: "/api/detect-language",
    description: "Language detection",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json();
    const { text } = body;

    if (!text || typeof text !== "string") {
      return NextResponse.json(
        { error: "text is required and must be a string" },
        { status: 400, headers: corsHeaders },
      );
    }

    if (text.length > 50000) {
      return NextResponse.json(
        { error: "text must be 50,000 characters or fewer" },
        { status: 400, headers: corsHeaders },
      );
    }

    const result = detectLanguage(text);

    return NextResponse.json(result, { headers: corsHeaders });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("SparkForge detect-language error:", err);
    return NextResponse.json(
      { error: err.message || "Language detection failed" },
      { status: 500, headers: corsHeaders },
    );
  }
}
