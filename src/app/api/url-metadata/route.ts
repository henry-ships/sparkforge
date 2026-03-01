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
        title: "Example Domain",
        description: "This domain is for use in illustrative examples in documents.",
        ogTitle: null,
        ogDescription: null,
        ogImage: null,
        favicon: "https://example.com/favicon.ico",
        canonical: "https://example.com/",
        url: "https://example.com",
        demo: true,
        message: "Demo response. POST with x402 payment for real URL metadata.",
      },
      { headers: corsHeaders },
    );
  }

  return NextResponse.json(
    {
      service: "SparkForge URL Metadata API",
      price: "$0.001 USDC",
      endpoints: {
        demo: "GET /api/url-metadata?demo=true",
        fetch: "POST /api/url-metadata (x402 payment required)",
      },
      body: {
        url: "string (required) — publicly accessible URL to extract metadata from",
      },
      returns: {
        title: "Page <title>",
        description: "Meta description",
        ogTitle: "Open Graph title",
        ogDescription: "Open Graph description",
        ogImage: "Open Graph image URL",
        favicon: "Favicon URL",
        canonical: "Canonical URL",
        url: "Final URL after redirects",
      },
    },
    { status: 200, headers: corsHeaders },
  );
}

function extractMeta(html: string, baseUrl: string) {
  const get = (pattern: RegExp): string | null => {
    const m = html.match(pattern);
    return m ? (m[1] || m[2] || null) : null;
  };

  const title =
    get(/<title[^>]*>([^<]{1,500})<\/title>/i) ||
    get(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']{1,500})["']/i) ||
    null;

  const description =
    get(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']{1,500})["']/i) ||
    get(/<meta[^>]+content=["']([^"']{1,500})["'][^>]+name=["']description["']/i) ||
    null;

  const ogTitle =
    get(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']{1,500})["']/i) ||
    get(/<meta[^>]+content=["']([^"']{1,500})["'][^>]+property=["']og:title["']/i) ||
    null;

  const ogDescription =
    get(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']{1,500})["']/i) ||
    get(/<meta[^>]+content=["']([^"']{1,500})["'][^>]+property=["']og:description["']/i) ||
    null;

  const ogImage =
    get(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']{1,500})["']/i) ||
    get(/<meta[^>]+content=["']([^"']{1,500})["'][^>]+property=["']og:image["']/i) ||
    null;

  const canonical =
    get(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']{1,500})["']/i) ||
    get(/<link[^>]+href=["']([^"']{1,500})["'][^>]+rel=["']canonical["']/i) ||
    null;

  // Favicon: look for <link rel="icon"> or <link rel="shortcut icon">
  const faviconPath =
    get(/<link[^>]+rel=["'](?:shortcut icon|icon)["'][^>]+href=["']([^"']{1,500})["']/i) ||
    get(/<link[^>]+href=["']([^"']{1,500})["'][^>]+rel=["'](?:shortcut icon|icon)["']/i) ||
    "/favicon.ico";

  let favicon: string | null = null;
  try {
    const base = new URL(baseUrl);
    favicon = faviconPath.startsWith("http")
      ? faviconPath
      : new URL(faviconPath, base.origin).toString();
  } catch {
    favicon = faviconPath;
  }

  return { title, description, ogTitle, ogDescription, ogImage, favicon, canonical };
}

export async function POST(req: NextRequest) {
  const paymentError = await requirePayment(req, {
    price: "$0.001",
    priceRaw: "1000",
    resource: "/api/url-metadata",
    description: "URL metadata extraction",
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

    const response = await fetch(parsedUrl.toString(), {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; SparkForge/1.0; +https://sparkforge.sh)",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
      redirect: "follow",
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: `Failed to fetch URL: ${response.status} ${response.statusText}` },
        { status: 502, headers: corsHeaders },
      );
    }

    const finalUrl = response.url || url;
    const html = await response.text();
    const meta = extractMeta(html, finalUrl);

    return NextResponse.json(
      { ...meta, url: finalUrl },
      { headers: corsHeaders },
    );
  } catch (error: unknown) {
    const err = error as Error;
    console.error("SparkForge url-metadata error:", err);
    return NextResponse.json(
      { error: err.message || "URL metadata extraction failed" },
      { status: 500, headers: corsHeaders },
    );
  }
}
