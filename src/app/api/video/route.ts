import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import { requirePayment, corsHeaders } from "@/lib/x402";

export const runtime = "nodejs";
export const maxDuration = 120;

fal.config({ credentials: process.env.FAL_KEY });

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

export async function GET(req: NextRequest) {
  const demo = new URL(req.url).searchParams.get("demo");
  if (demo === "true") {
    return NextResponse.json({
      video_url: "https://fal.media/files/demo-video.mp4",
      prompt: "A beautiful sunset over the ocean, cinematic",
      duration: 5,
      model: "fal-ai/fast-animatediff/text-to-video",
      demo: true,
      message: "Demo response. POST with x402 payment for real video generation.",
    }, { headers: corsHeaders });
  }
  return NextResponse.json({
    service: "SparkForge Video Generation",
    description: "AI text-to-video generation",
    usage: {
      method: "POST",
      body: {
        prompt: "string - description of the video to generate",
        duration: "optional - duration in seconds (default: 5, max: 10)",
      },
    },
    demo: "GET /api/video?demo=true",
  }, { headers: corsHeaders });
}

export async function POST(req: NextRequest) {
  const paymentError = await requirePayment(req, {
    price: "$0.10",
    priceRaw: "100000",
    resource: "/api/video",
    description: "AI text-to-video generation",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json();
    const { prompt, duration = 5 } = body;

    if (!prompt || typeof prompt !== "string" || prompt.trim().length === 0) {
      return NextResponse.json(
        { error: "prompt is required and must be a non-empty string" },
        { status: 400, headers: corsHeaders }
      );
    }
    if (prompt.length > 2000) {
      return NextResponse.json(
        { error: "prompt must be 2000 characters or fewer" },
        { status: 400, headers: corsHeaders }
      );
    }

    const dur = Math.min(Math.max(Number(duration) || 5, 1), 10);

    // Use fal.ai AnimateDiff for text-to-video
    const result = await fal.subscribe("fal-ai/fast-animatediff/text-to-video", {
      input: {
        prompt: prompt.trim(),
        num_frames: dur * 8, // ~8fps
        guidance_scale: 7.5,
        num_inference_steps: 25,
        fps: 8,
      },
    }) as any;

    const videoUrl = result?.video?.url || result?.video_url || result?.output?.video?.url;

    if (!videoUrl) {
      throw new Error("No video URL returned from generation model");
    }

    return NextResponse.json({
      video_url: videoUrl,
      prompt: prompt.trim(),
      duration: dur,
      model: "fal-ai/fast-animatediff/text-to-video",
      generatedAt: new Date().toISOString(),
    }, { headers: corsHeaders });
  } catch (err: any) {
    console.error("Video generation error:", err);
    return NextResponse.json(
      { error: err.message || "Video generation failed" },
      { status: 500, headers: corsHeaders }
    );
  }
}
