import { NextRequest, NextResponse } from "next/server";
import { requirePayment, corsHeaders } from "@/lib/x402";

export const runtime = "nodejs";
export const maxDuration = 30;

const ELEVENLABS_API_KEY = process.env.ELEVENLABS_API_KEY || "sk_17b7ae4a165d5ea98767e5ece74dcc0bb3958d9f9693d41e";
const ELEVENLABS_API_URL = "https://api.elevenlabs.io/v1";

// Default voices from ElevenLabs
const VOICE_MAP: Record<string, string> = {
  "rachel": "21m00Tcm4TlvDq8ikWAM",
  "adam": "pNInz6obpgDQGcFmaJgB",
  "bella": "EXAVITQu4vr4xnSDxMaL",
  "sam": "yoZ06aMxZJJ28mfd3POQ",
  "default": "21m00Tcm4TlvDq8ikWAM", // Rachel
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

export async function GET(req: NextRequest) {
  const demo = new URL(req.url).searchParams.get("demo");
  if (demo === "true") {
    return NextResponse.json({
      audio_url: "data:audio/mp3;base64,DEMO_AUDIO_BASE64",
      text: "Hello from SparkForge text to speech!",
      voice: "rachel",
      characters: 38,
      demo: true,
      message: "Demo response. POST with x402 payment for real TTS audio.",
    }, { headers: corsHeaders });
  }
  return NextResponse.json({
    service: "SparkForge Text-to-Speech",
    description: "Convert text to natural speech audio using ElevenLabs",
    usage: {
      method: "POST",
      body: {
        text: "string - text to convert to speech (max 5000 chars)",
        voice: `optional - voice name: ${Object.keys(VOICE_MAP).filter(v => v !== "default").join(", ")} (default: rachel)`,
      },
    },
    availableVoices: Object.keys(VOICE_MAP).filter(v => v !== "default"),
    demo: "GET /api/tts?demo=true",
  }, { headers: corsHeaders });
}

export async function POST(req: NextRequest) {
  const paymentError = await requirePayment(req, {
    price: "$0.05",
    priceRaw: "50000",
    resource: "/api/tts",
    description: "Text-to-speech audio generation via ElevenLabs",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json();
    const { text, voice = "rachel" } = body;

    if (!text || typeof text !== "string" || text.trim().length === 0) {
      return NextResponse.json(
        { error: "text is required and must be a non-empty string" },
        { status: 400, headers: corsHeaders }
      );
    }
    if (text.length > 5000) {
      return NextResponse.json(
        { error: "text must be 5000 characters or fewer" },
        { status: 400, headers: corsHeaders }
      );
    }

    const voiceId = VOICE_MAP[voice.toLowerCase()] || VOICE_MAP["default"];

    const ttsResp = await fetch(`${ELEVENLABS_API_URL}/text-to-speech/${voiceId}`, {
      method: "POST",
      headers: {
        "xi-api-key": ELEVENLABS_API_KEY,
        "Content-Type": "application/json",
        "Accept": "audio/mpeg",
      },
      body: JSON.stringify({
        text: text.trim(),
        model_id: "eleven_monolingual_v1",
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.75,
        },
      }),
    });

    if (!ttsResp.ok) {
      const errText = await ttsResp.text();
      throw new Error(`ElevenLabs API error: ${ttsResp.status} ${errText}`);
    }

    const audioBuffer = Buffer.from(await ttsResp.arrayBuffer());
    const audioBase64 = audioBuffer.toString("base64");
    const dataUrl = `data:audio/mpeg;base64,${audioBase64}`;

    return NextResponse.json({
      audio_url: dataUrl,
      text: text.trim(),
      voice: voice.toLowerCase(),
      voiceId,
      characters: text.trim().length,
      format: "mp3",
      generatedAt: new Date().toISOString(),
    }, { headers: corsHeaders });
  } catch (err: any) {
    console.error("TTS error:", err);
    return NextResponse.json(
      { error: err.message || "Text-to-speech generation failed" },
      { status: 500, headers: corsHeaders }
    );
  }
}
