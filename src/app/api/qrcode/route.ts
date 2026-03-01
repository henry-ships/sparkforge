import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { requirePayment, corsHeaders } from "@/lib/x402";

export const runtime = "nodejs";
export const maxDuration = 15;

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

export async function GET(req: NextRequest) {
  const demo = new URL(req.url).searchParams.get("demo");

  if (demo === "true") {
    // Generate a real demo QR code for SparkForge
    const demoData = "https://sparkforge.sh";
    const image = await QRCode.toDataURL(demoData, { width: 300, margin: 2 });
    return NextResponse.json(
      {
        image,
        data: demoData,
        size: 300,
        format: "png",
        demo: true,
        message: "Demo response. POST with x402 payment for custom QR codes.",
      },
      { headers: corsHeaders },
    );
  }

  return NextResponse.json(
    {
      service: "SparkForge QR Code Generator",
      price: "$0.001 USDC",
      endpoints: {
        demo: "GET /api/qrcode?demo=true",
        generate: "POST /api/qrcode (x402 payment required)",
      },
      body: {
        data: "string (required) — content to encode (URL, text, etc.)",
        size: "number (optional, default 300) — output size in pixels (64–1024)",
        format: "string (optional, default 'png') — only 'png' supported",
      },
    },
    { status: 200, headers: corsHeaders },
  );
}

export async function POST(req: NextRequest) {
  // x402 payment verification via PayAI facilitator
  const paymentError = await requirePayment(req, {
    price: "\$0.001", priceRaw: "1000",
    resource: "/api/qrcode",
    description: "QR code generation",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json();
    const { data, size = 300, format = "png" } = body;

    if (!data || typeof data !== "string" || data.trim().length === 0) {
      return NextResponse.json(
        { error: "data is required and must be a non-empty string" },
        { status: 400, headers: corsHeaders },
      );
    }

    if (data.length > 2953) {
      // QR code max capacity for alphanumeric
      return NextResponse.json(
        { error: "data must be 2953 characters or fewer for QR code compatibility" },
        { status: 400, headers: corsHeaders },
      );
    }

    const sz = Math.min(Math.max(Number(size) || 300, 64), 1024);

    if (format !== "png") {
      return NextResponse.json(
        { error: "Only format 'png' is supported" },
        { status: 400, headers: corsHeaders },
      );
    }

    const image = await QRCode.toDataURL(data.trim(), {
      width: sz,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#000000", light: "#ffffff" },
    });

    return NextResponse.json(
      { image, data: data.trim(), size: sz, format },
      { headers: corsHeaders },
    );
  } catch (error: unknown) {
    const err = error as Error;
    console.error("SparkForge qrcode error:", err);
    return NextResponse.json(
      { error: err.message || "QR code generation failed" },
      { status: 500, headers: corsHeaders },
    );
  }
}
