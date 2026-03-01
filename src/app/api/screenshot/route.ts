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
        screenshot_url:
          "https://api.microlink.io/v1/?url=https%3A%2F%2Fexample.com&screenshot=true&meta=false&embed=screenshot.url",
        url: "https://example.com",
        width: 1280,
        height: 720,
        demo: true,
        message: "Demo response. POST with x402 payment for real screenshot.",
      },
      { headers: corsHeaders },
    );
  }

  return NextResponse.json(
    {
      service: "SparkForge Screenshot API",
      price: "$0.005 USDC",
      endpoints: {
        demo: "GET /api/screenshot?demo=true",
        screenshot: "POST /api/screenshot (x402 payment required)",
      },
      body: {
        url: "string (required) — page to screenshot",
        width: "number (optional, default 1280)",
        height: "number (optional, default 720)",
        fullPage: "boolean (optional, default false)",
      },
    },
    { status: 200, headers: corsHeaders },
  );
}

export async function POST(req: NextRequest) {
  // x402 payment verification via PayAI facilitator
  const paymentError = await requirePayment(req, {
    price: "\$0.005", priceRaw: "5000",
    resource: "/api/screenshot",
    description: "Webpage screenshot capture",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json();
    const { url, width = 1280, height = 720, fullPage = false } = body;

    if (!url || typeof url !== "string") {
      return NextResponse.json(
        { error: "url is required and must be a string" },
        { status: 400, headers: corsHeaders },
      );
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      return NextResponse.json(
        { error: "url must be a valid URL (include https://)" },
        { status: 400, headers: corsHeaders },
      );
    }

    // Use Microlink free screenshot API
    const microlinkUrl = new URL("https://api.microlink.io");
    microlinkUrl.searchParams.set("url", parsedUrl.toString());
    microlinkUrl.searchParams.set("screenshot", "true");
    microlinkUrl.searchParams.set("meta", "false");
    microlinkUrl.searchParams.set("embed", "screenshot.url");
    if (fullPage) {
      microlinkUrl.searchParams.set("screenshot.fullPage", "true");
    }
    microlinkUrl.searchParams.set("screenshot.width", String(width));
    microlinkUrl.searchParams.set("screenshot.height", String(height));

    const response = await fetch(microlinkUrl.toString());

    if (!response.ok) {
      const text = await response.text();
      return NextResponse.json(
        { error: `Screenshot service error: ${response.status} — ${text.slice(0, 200)}` },
        { status: 502, headers: corsHeaders },
      );
    }

    // Microlink with embed=screenshot.url returns the raw image URL as plain text
    const screenshotUrl = await response.text();

    return NextResponse.json(
      {
        screenshot_url: screenshotUrl.trim(),
        url: parsedUrl.toString(),
        width: Number(width),
        height: Number(height),
        fullPage,
      },
      { headers: corsHeaders },
    );
  } catch (error: unknown) {
    const err = error as Error;
    console.error("SparkForge screenshot error:", err);
    return NextResponse.json(
      { error: err.message || "Screenshot failed" },
      { status: 500, headers: corsHeaders },
    );
  }
}
