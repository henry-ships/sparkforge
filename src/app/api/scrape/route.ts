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
    return NextResponse.json({
      url: "https://example.com",
      title: "Example Domain",
      description: "Example domain for illustrative examples",
      headings: [{ level: "h1", text: "Example Domain" }],
      links: [{ text: "More information...", href: "https://www.iana.org/domains/example" }],
      images: [],
      meta: { description: "Example domain for illustrative examples" },
      text: "Example Domain This domain is for use in illustrative examples in documents.",
      wordCount: 12,
      demo: true,
      message: "Demo response. POST with x402 payment for real scraping.",
    }, { headers: corsHeaders });
  }
  return NextResponse.json({
    service: "SparkForge Web Scraping",
    description: "Extract structured data from any webpage",
    usage: {
      method: "POST",
      body: {
        url: "string - URL to scrape",
        selector: "optional CSS selector to focus on specific element",
        format: "json | text (default: json)",
      },
    },
    demo: "GET /api/scrape?demo=true",
  }, { headers: corsHeaders });
}

export async function POST(req: NextRequest) {
  const paymentError = await requirePayment(req, {
    price: "$0.01",
    priceRaw: "10000",
    resource: "/api/scrape",
    description: "Web scraping with structured data extraction",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json();
    const { url, selector, format = "json" } = body;

    if (!url || typeof url !== "string") {
      return NextResponse.json(
        { error: "url is required and must be a string" },
        { status: 400, headers: corsHeaders }
      );
    }

    // Validate URL
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      return NextResponse.json(
        { error: "Invalid URL format" },
        { status: 400, headers: corsHeaders }
      );
    }

    if (!["http:", "https:"].includes(parsedUrl.protocol)) {
      return NextResponse.json(
        { error: "Only http/https URLs are allowed" },
        { status: 400, headers: corsHeaders }
      );
    }

    // Fetch the page
    const response = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; SparkForge/1.0; +https://sparkforge.sh)",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.5",
      },
      redirect: "follow",
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: `Failed to fetch URL: ${response.status} ${response.statusText}` },
        { status: 400, headers: corsHeaders }
      );
    }

    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("html") && !contentType.includes("text")) {
      return NextResponse.json(
        { error: `URL returned non-HTML content: ${contentType}` },
        { status: 400, headers: corsHeaders }
      );
    }

    const html = await response.text();

    // Simple HTML parser (no external deps needed)
    const extract = (html: string) => {
      // Remove script/style blocks
      const cleaned = html
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<!--[\s\S]*?-->/g, " ");

      // Extract title
      const titleMatch = cleaned.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const title = titleMatch ? titleMatch[1].replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim() : "";

      // Extract meta tags
      const meta: Record<string, string> = {};
      const metaRegex = /<meta[^>]+>/gi;
      let metaMatch;
      while ((metaMatch = metaRegex.exec(cleaned)) !== null) {
        const tag = metaMatch[0];
        const nameMatch = tag.match(/(?:name|property)="([^"]+)"/i);
        const contentMatch = tag.match(/content="([^"]+)"/i);
        if (nameMatch && contentMatch) {
          meta[nameMatch[1]] = contentMatch[1];
        }
      }

      // Extract headings
      const headings: Array<{ level: string; text: string }> = [];
      const headingRegex = /<(h[1-6])[^>]*>([\s\S]*?)<\/\1>/gi;
      let hMatch;
      while ((hMatch = headingRegex.exec(cleaned)) !== null) {
        const text = hMatch[2].replace(/<[^>]+>/g, "").trim();
        if (text) headings.push({ level: hMatch[1].toLowerCase(), text });
      }

      // Extract links
      const links: Array<{ text: string; href: string }> = [];
      const linkRegex = /<a[^>]+href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
      let lMatch;
      while ((lMatch = linkRegex.exec(cleaned)) !== null) {
        const href = lMatch[1];
        const text = lMatch[2].replace(/<[^>]+>/g, "").trim();
        if (href && !href.startsWith("javascript:") && text) {
          links.push({ text: text.substring(0, 200), href });
        }
      }

      // Extract images
      const images: Array<{ src: string; alt: string }> = [];
      const imgRegex = /<img[^>]+>/gi;
      let imgMatch;
      while ((imgMatch = imgRegex.exec(cleaned)) !== null) {
        const tag = imgMatch[0];
        const srcMatch = tag.match(/src="([^"]+)"/i);
        const altMatch = tag.match(/alt="([^"]*)"/i);
        if (srcMatch) {
          images.push({ src: srcMatch[1], alt: altMatch ? altMatch[1] : "" });
        }
      }

      // Extract plain text
      let text = cleaned.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      // Decode common HTML entities
      text = text
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&nbsp;/g, " ");

      return { title, meta, headings, links, images, text };
    };

    // Apply selector if provided (simple approach: find element by tag/class/id)
    let targetHtml = html;
    if (selector) {
      // Basic support for simple selectors
      const idMatch = selector.match(/^#(.+)$/);
      const classMatch = selector.match(/^\.(.+)$/);
      const tagMatch = selector.match(/^([a-z][a-z0-9]*)$/i);
      
      if (idMatch) {
        const re = new RegExp(`<[^>]+id="${idMatch[1]}"[^>]*>([\\s\\S]*?)<\\/`, "i");
        const m = html.match(re);
        if (m) targetHtml = m[0] + m[1];
      } else if (classMatch) {
        const re = new RegExp(`<[^>]+class="[^"]*${classMatch[1]}[^"]*"[^>]*>([\\s\\S]*?)<\\/`, "i");
        const m = html.match(re);
        if (m) targetHtml = m[0] + m[1];
      } else if (tagMatch) {
        const re = new RegExp(`<${tagMatch[1]}[^>]*>([\\s\\S]*?)<\\/${tagMatch[1]}>`, "gi");
        const parts: string[] = [];
        let m;
        while ((m = re.exec(html)) !== null) parts.push(m[0]);
        if (parts.length) targetHtml = parts.join("\n");
      }
    }

    const extracted = extract(targetHtml);

    if (format === "text") {
      return NextResponse.json({
        url,
        text: extracted.text.substring(0, 50000),
        wordCount: extracted.text.split(/\s+/).filter(Boolean).length,
      }, { headers: corsHeaders });
    }

    return NextResponse.json({
      url,
      title: extracted.title,
      description: extracted.meta["description"] || extracted.meta["og:description"] || "",
      headings: extracted.headings.slice(0, 50),
      links: extracted.links.slice(0, 100),
      images: extracted.images.slice(0, 50),
      meta: extracted.meta,
      text: extracted.text.substring(0, 10000),
      wordCount: extracted.text.split(/\s+/).filter(Boolean).length,
      selector: selector || null,
      scrapedAt: new Date().toISOString(),
    }, { headers: corsHeaders });
  } catch (err: any) {
    console.error("Scrape error:", err);
    return NextResponse.json(
      { error: err.message || "Scraping failed" },
      { status: 500, headers: corsHeaders }
    );
  }
}
