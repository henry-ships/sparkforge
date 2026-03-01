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
        markdown:
          "# Sample PDF Document\n\n## Introduction\n\nThis is a sample document extracted from a PDF file. It demonstrates the PDF to Markdown conversion service.\n\n## Section 1: Overview\n\nLorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.\n\n## Section 2: Details\n\n- Item one: First bullet point\n- Item two: Second bullet point\n- Item three: Third bullet point\n\n## Conclusion\n\nThis concludes the sample PDF document.",
        pages: 3,
        length: 412,
        demo: true,
        message: "Demo response. POST with x402 payment and a PDF url for real extraction.",
      },
      { headers: corsHeaders },
    );
  }

  return NextResponse.json(
    {
      service: "SparkForge PDF to Markdown API",
      price: "$0.005 USDC",
      endpoints: {
        demo: "GET /api/pdf-to-markdown?demo=true",
        convert: "POST /api/pdf-to-markdown (x402 payment required)",
      },
      body: {
        url: "string (required) — publicly accessible URL to a PDF file",
      },
    },
    { status: 200, headers: corsHeaders },
  );
}

export async function POST(req: NextRequest) {
  const paymentError = await requirePayment(req, {
    price: "$0.005",
    priceRaw: "5000",
    resource: "/api/pdf-to-markdown",
    description: "PDF to Markdown extraction",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json();
    const { url } = body;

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

    // Fetch the PDF
    const response = await fetch(parsedUrl.toString());
    if (!response.ok) {
      return NextResponse.json(
        { error: `Failed to fetch PDF: ${response.status} ${response.statusText}` },
        { status: 502, headers: corsHeaders },
      );
    }

    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("pdf") && !url.toLowerCase().endsWith(".pdf")) {
      return NextResponse.json(
        { error: "URL does not appear to point to a PDF file" },
        { status: 400, headers: corsHeaders },
      );
    }

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Dynamically import pdf-parse to avoid build-time issues
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pdfMod = await import("pdf-parse");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pdfParse: (buf: Buffer) => Promise<any> =
      (pdfMod as unknown as { default?: unknown }).default
        ? (pdfMod as unknown as { default: (buf: Buffer) => Promise<unknown> }).default
        : (pdfMod as unknown as (buf: Buffer) => Promise<unknown>);
    const data = await pdfParse(buffer);

    // Convert plain text to basic markdown
    const lines = data.text.split("\n").filter((l: string) => l.trim().length > 0);
    const markdown = lines.join("\n\n");

    return NextResponse.json(
      {
        markdown,
        pages: data.numpages,
        length: markdown.length,
      },
      { headers: corsHeaders },
    );
  } catch (error: unknown) {
    const err = error as Error;
    console.error("SparkForge pdf-to-markdown error:", err);
    return NextResponse.json(
      { error: err.message || "PDF extraction failed" },
      { status: 500, headers: corsHeaders },
    );
  }
}
