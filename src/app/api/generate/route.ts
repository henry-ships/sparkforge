import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import { requirePayment, corsHeaders } from "@/lib/x402";

export const runtime = "nodejs";
export const maxDuration = 60;

fal.config({ credentials: process.env.FAL_KEY });

const MODEL_MAP: Record<string, { falId: string; price: string; priceRaw: string }> = {
  "flux-schnell": { falId: "fal-ai/flux/schnell", price: "$0.02", priceRaw: "20000" },
  "flux-dev": { falId: "fal-ai/flux/dev", price: "$0.03", priceRaw: "30000" },
  "flux-pro": { falId: "fal-ai/flux-pro", price: "$0.05", priceRaw: "50000" },
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

export async function GET(req: NextRequest) {
  const demo = new URL(req.url).searchParams.get("demo");
  if (demo === "true") {
    return NextResponse.json({
      image_url: "https://fal.media/files/zebra/8s5tRq4mfkfBCZuTi7tLk_flux-schnell-demo.jpg",
      model: "flux-schnell", seed: 42, demo: true,
      message: "Demo response. POST with x402 payment for real generation.",
      pricing: Object.fromEntries(Object.entries(MODEL_MAP).map(([k, v]) => [k, v.price])),
    }, { headers: corsHeaders });
  }
  return NextResponse.json({
    service: "SparkForge Image Generation",
    endpoints: { demo: "GET /api/generate?demo=true", generate: "POST /api/generate (x402 payment required)", models: "GET /api/models" },
  }, { status: 200, headers: corsHeaders });
}

export async function POST(req: NextRequest) {
  // x402 payment verification via PayAI facilitator
  const paymentError = await requirePayment(req, {
    price: "$0.02", priceRaw: "20000",
    resource: "/api/generate",
    description: "AI image generation via Flux models",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json();
    const { prompt, width = 1024, height = 1024, model = "flux-schnell" } = body;

    if (!prompt || typeof prompt !== "string" || prompt.trim().length === 0) {
      return NextResponse.json({ error: "prompt is required and must be a non-empty string" }, { status: 400, headers: corsHeaders });
    }
    if (prompt.length > 2000) {
      return NextResponse.json({ error: "prompt must be 2000 characters or fewer" }, { status: 400, headers: corsHeaders });
    }
    const modelConfig = MODEL_MAP[model];
    if (!modelConfig) {
      return NextResponse.json({ error: `Invalid model "${model}". Supported: ${Object.keys(MODEL_MAP).join(", ")}` }, { status: 400, headers: corsHeaders });
    }
    const w = Number(width), h = Number(height);
    if (!w || !h || w < 256 || h < 256 || w > 4096 || h > 4096) {
      return NextResponse.json({ error: "width and height must be between 256 and 4096" }, { status: 400, headers: corsHeaders });
    }

    const result = await fal.subscribe(modelConfig.falId, {
      input: { prompt: prompt.trim(), image_size: { width: w, height: h } },
    });
    const data = result.data as Record<string, unknown>;
    const images = data?.images as Array<{ url: string }> | undefined;
    const imageUrl = images?.[0]?.url || (data?.image as { url: string })?.url;
    if (!imageUrl) {
      return NextResponse.json({ error: "No image returned from generation service" }, { status: 500, headers: corsHeaders });
    }
    return NextResponse.json({ image_url: imageUrl, model, seed: (data?.seed as number) ?? null, price: modelConfig.price }, { headers: corsHeaders });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("SparkForge generation error:", err);
    return NextResponse.json({ error: err.message || "Image generation failed" }, { status: 500, headers: corsHeaders });
  }
}
