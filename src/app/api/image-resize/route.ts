import { NextRequest, NextResponse } from "next/server";
import { requirePayment, corsHeaders } from "@/lib/x402";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

export async function GET(req: NextRequest) {
  const demo = new URL(req.url).searchParams.get("demo");

  if (demo === "true") {
    return NextResponse.json(
      {
        message: "Image Resize Service. POST a url, width, height, format, and quality to resize an image.",
        example: {
          url: "https://example.com/photo.jpg",
          width: 400,
          height: 300,
          format: "jpeg",
          quality: 80,
        },
        demo: true,
      },
      { headers: corsHeaders },
    );
  }

  return NextResponse.json(
    {
      service: "SparkForge Image Resize API",
      price: "$0.002 USDC",
      endpoints: {
        demo: "GET /api/image-resize?demo=true",
        resize: "POST /api/image-resize (x402 payment required)",
      },
      body: {
        url: "string (required) — publicly accessible image URL",
        width: "number (required) — target width in pixels (1–4000)",
        height: "number (optional) — target height in pixels; omit to preserve aspect ratio",
        format: "string (optional, default 'jpeg') — png | jpeg | webp",
        quality: "number (optional, default 80) — 1–100",
      },
    },
    { status: 200, headers: corsHeaders },
  );
}

export async function POST(req: NextRequest) {
  const paymentError = await requirePayment(req, {
    price: "$0.002",
    priceRaw: "2000",
    resource: "/api/image-resize",
    description: "Image resize and convert",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json();
    const { url, width, height, format = "jpeg", quality = 80 } = body;

    if (!url || typeof url !== "string") {
      return NextResponse.json(
        { error: "url is required and must be a string" },
        { status: 400, headers: corsHeaders },
      );
    }

    if (!width || typeof width !== "number" || width < 1 || width > 4000) {
      return NextResponse.json(
        { error: "width is required and must be a number between 1 and 4000" },
        { status: 400, headers: corsHeaders },
      );
    }

    if (height !== undefined && (typeof height !== "number" || height < 1 || height > 4000)) {
      return NextResponse.json(
        { error: "height must be a number between 1 and 4000" },
        { status: 400, headers: corsHeaders },
      );
    }

    const allowedFormats = ["png", "jpeg", "webp"];
    if (!allowedFormats.includes(format)) {
      return NextResponse.json(
        { error: "format must be one of: png, jpeg, webp" },
        { status: 400, headers: corsHeaders },
      );
    }

    const q = Math.min(Math.max(Number(quality) || 80, 1), 100);

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      return NextResponse.json(
        { error: "url must be a valid URL (include https://)" },
        { status: 400, headers: corsHeaders },
      );
    }

    // Fetch the image
    const response = await fetch(parsedUrl.toString());
    if (!response.ok) {
      return NextResponse.json(
        { error: `Failed to fetch image: ${response.status} ${response.statusText}` },
        { status: 502, headers: corsHeaders },
      );
    }

    const arrayBuffer = await response.arrayBuffer();
    const inputBuffer = Buffer.from(arrayBuffer);

    // Dynamically import sharp
    const sharp = (await import("sharp")).default;

    let pipeline = sharp(inputBuffer).resize(
      width,
      height ?? null,
      { fit: "inside", withoutEnlargement: false },
    );

    let outputBuffer: Buffer;
    if (format === "jpeg") {
      pipeline = pipeline.jpeg({ quality: q });
      outputBuffer = await pipeline.toBuffer();
    } else if (format === "webp") {
      pipeline = pipeline.webp({ quality: q });
      outputBuffer = await pipeline.toBuffer();
    } else {
      pipeline = pipeline.png({ compressionLevel: Math.round((100 - q) / 11) });
      outputBuffer = await pipeline.toBuffer();
    }

    // Get actual output dimensions
    const metadata = await sharp(outputBuffer).metadata();

    const base64 = outputBuffer.toString("base64");

    return NextResponse.json(
      {
        image: `data:image/${format};base64,${base64}`,
        width: metadata.width ?? width,
        height: metadata.height ?? (height ?? null),
        format,
        size: outputBuffer.length,
      },
      { headers: corsHeaders },
    );
  } catch (error: unknown) {
    const err = error as Error;
    console.error("SparkForge image-resize error:", err);
    return NextResponse.json(
      { error: err.message || "Image resize failed" },
      { status: 500, headers: corsHeaders },
    );
  }
}
