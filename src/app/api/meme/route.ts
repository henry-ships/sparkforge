import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";
import { requirePayment, corsHeaders } from "@/lib/x402";
import sharp from "sharp";

export const runtime = "nodejs";
export const maxDuration = 60;

fal.config({ credentials: process.env.FAL_KEY });

const TEMPLATE_PROMPTS: Record<string, string> = {
  drake: "drake pointing meme template, two panels, white background, simple illustration",
  distracted: "distracted boyfriend meme template, three people, street background, photo style",
  buttons: "two buttons meme template, person sweating choosing between two red buttons, photo style",
  custom: "viral internet meme style image, funny, relatable, white background",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

export async function GET(req: NextRequest) {
  const demo = new URL(req.url).searchParams.get("demo");
  if (demo === "true") {
    return NextResponse.json({
      meme_url: "https://fal.media/files/zebra/8s5tRq4mfkfBCZuTi7tLk_flux-schnell-demo.jpg",
      topText: "When you deploy on Friday",
      bottomText: "And it actually works",
      template: "drake",
      demo: true,
      message: "Demo response. POST with x402 payment for real meme generation.",
    }, { headers: corsHeaders });
  }
  return NextResponse.json({
    service: "SparkForge Meme Generation",
    description: "Generate memes with AI-generated base images and custom text overlays",
    usage: {
      method: "POST",
      body: {
        topText: "string - text for top of meme",
        bottomText: "string - text for bottom of meme",
        template: "drake | distracted | buttons | custom",
        imageUrl: "optional - use your own base image URL",
      },
    },
    demo: "GET /api/meme?demo=true",
  }, { headers: corsHeaders });
}

export async function POST(req: NextRequest) {
  const paymentError = await requirePayment(req, {
    price: "$0.03",
    priceRaw: "30000",
    resource: "/api/meme",
    description: "AI meme generation with text overlay",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json();
    const { topText = "", bottomText = "", template = "custom", imageUrl } = body;

    if (!topText && !bottomText) {
      return NextResponse.json(
        { error: "At least topText or bottomText is required" },
        { status: 400, headers: corsHeaders }
      );
    }

    let baseImageUrl = imageUrl;

    // Generate base image if no custom URL provided
    if (!baseImageUrl) {
      const prompt = TEMPLATE_PROMPTS[template] || TEMPLATE_PROMPTS.custom;
      const result = await fal.subscribe("fal-ai/flux/schnell", {
        input: {
          prompt,
          image_size: "square_hd",
          num_inference_steps: 4,
        },
      }) as any;
      baseImageUrl = result?.images?.[0]?.url || result?.image?.url;
    }

    if (!baseImageUrl) {
      return NextResponse.json(
        { error: "Failed to generate or retrieve base image" },
        { status: 500, headers: corsHeaders }
      );
    }

    // Fetch base image
    const imgResp = await fetch(baseImageUrl);
    const imgBuffer = Buffer.from(await imgResp.arrayBuffer());

    // Get image metadata
    const meta = await sharp(imgBuffer).metadata();
    const width = meta.width || 1024;
    const height = meta.height || 1024;

    // Create SVG text overlay
    const fontSize = Math.max(36, Math.floor(width / 15));
    const strokeWidth = Math.max(3, Math.floor(fontSize / 10));

    const makeLine = (text: string, x: number, y: number) =>
      `<text x="${x}" y="${y}" font-size="${fontSize}" font-weight="bold" font-family="Impact, Arial Black, sans-serif"
        fill="white" stroke="black" stroke-width="${strokeWidth}" text-anchor="middle"
        dominant-baseline="middle" paint-order="stroke">${text.toUpperCase()}</text>`;

    const svgText = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      ${topText ? makeLine(topText, width / 2, fontSize + 10) : ""}
      ${bottomText ? makeLine(bottomText, width / 2, height - fontSize - 10) : ""}
    </svg>`;

    // Composite text over image
    const outputBuffer = await sharp(imgBuffer)
      .composite([{ input: Buffer.from(svgText), top: 0, left: 0 }])
      .jpeg({ quality: 90 })
      .toBuffer();

    // Return as base64 data URL
    const dataUrl = `data:image/jpeg;base64,${outputBuffer.toString("base64")}`;

    return NextResponse.json({
      meme_url: dataUrl,
      base_image_url: baseImageUrl,
      topText,
      bottomText,
      template,
      width,
      height,
    }, { headers: corsHeaders });
  } catch (err: any) {
    console.error("Meme generation error:", err);
    return NextResponse.json(
      { error: err.message || "Meme generation failed" },
      { status: 500, headers: corsHeaders }
    );
  }
}
