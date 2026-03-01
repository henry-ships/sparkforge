import { NextRequest, NextResponse } from "next/server";
import { requirePayment, corsHeaders } from "@/lib/x402";

export const runtime = "nodejs";
export const maxDuration = 60;

// ─── Types ────────────────────────────────────────────────────────────────────

interface CrawledPage {
  url: string;
  title: string;
  content: string; // markdown-ish
  links: string[];
  depth: number;
  statusCode: number;
}

// ─── HTML parsing helpers ─────────────────────────────────────────────────────

function extractTitle(html: string): string {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return match
    ? match[1]
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .trim()
    : "";
}

function extractLinks(html: string, baseUrl: string): string[] {
  const links: string[] = [];
  const re = /<a[^>]+href="([^"#][^"]*)"[^>]*>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const href = m[1].trim();
    if (!href || href.startsWith("javascript:") || href.startsWith("mailto:")) continue;
    try {
      const abs = new URL(href, baseUrl).toString();
      links.push(abs);
    } catch {
      // skip malformed
    }
  }
  return links;
}

function htmlToMarkdown(html: string): string {
  let md = html
    // Remove scripts, styles, nav, footer, header, aside
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<nav[\s\S]*?<\/nav>/gi, "")
    .replace(/<footer[\s\S]*?<\/footer>/gi, "")
    .replace(/<header[\s\S]*?<\/header>/gi, "")
    .replace(/<aside[\s\S]*?<\/aside>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");

  // Headings
  md = md.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, (_, t) => `\n# ${stripTags(t)}\n`);
  md = md.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, (_, t) => `\n## ${stripTags(t)}\n`);
  md = md.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, (_, t) => `\n### ${stripTags(t)}\n`);
  md = md.replace(/<h[4-6][^>]*>([\s\S]*?)<\/h[4-6]>/gi, (_, t) => `\n#### ${stripTags(t)}\n`);

  // Lists
  md = md.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, t) => `\n- ${stripTags(t)}`);
  md = md.replace(/<\/[ou]l>/gi, "\n");

  // Paragraphs and breaks
  md = md.replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, (_, t) => `\n${stripTags(t)}\n`);
  md = md.replace(/<br\s*\/?>/gi, "\n");

  // Bold / italic
  md = md.replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi, (_, _tag, t) => `**${stripTags(t)}**`);
  md = md.replace(/<(em|i)[^>]*>([\s\S]*?)<\/\1>/gi, (_, _tag, t) => `*${stripTags(t)}*`);

  // Links — keep text only
  md = md.replace(/<a[^>]*>([\s\S]*?)<\/a>/gi, (_, t) => stripTags(t));

  // Strip remaining tags
  md = stripTags(md);

  // Decode entities
  md = md
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");

  // Collapse whitespace
  md = md.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

  return md;
}

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, "").trim();
}

// ─── Crawler ──────────────────────────────────────────────────────────────────

async function crawlPage(
  url: string,
  depth: number,
): Promise<{ page: CrawledPage | null; links: string[] }> {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; SparkForge/1.0; +https://sparkforge.sh)",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.5",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(10000),
    });

    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("html") && !contentType.includes("text")) {
      return { page: null, links: [] };
    }

    const html = await res.text();
    const title = extractTitle(html);
    const rawLinks = extractLinks(html, url);
    const content = htmlToMarkdown(html).slice(0, 8000); // cap per page

    const page: CrawledPage = {
      url,
      title,
      content,
      links: rawLinks.slice(0, 100),
      depth,
      statusCode: res.status,
    };

    return { page, links: rawLinks };
  } catch {
    return { page: null, links: [] };
  }
}

// ─── Route handlers ───────────────────────────────────────────────────────────

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

export async function GET(req: NextRequest) {
  const demo = new URL(req.url).searchParams.get("demo");
  if (demo === "true") {
    return NextResponse.json(
      {
        pages: [
          {
            url: "https://example.com",
            title: "Example Domain",
            content:
              "# Example Domain\n\nThis domain is for use in illustrative examples in documents.",
            links: ["https://www.iana.org/domains/example"],
            depth: 0,
            statusCode: 200,
          },
        ],
        totalPages: 1,
        startUrl: "https://example.com",
        demo: true,
        message: "Demo response. POST with x402 payment for real site crawling.",
      },
      { headers: corsHeaders },
    );
  }

  return NextResponse.json(
    {
      service: "SparkForge Site Crawler",
      description: "Crawl a website and extract structured content from multiple pages",
      price: "$0.02 USDC",
      endpoints: {
        demo: "GET /api/site-crawl?demo=true",
        crawl: "POST /api/site-crawl (x402 payment required)",
      },
      body: {
        url: "string (required) — starting URL to crawl",
        maxPages: "number (optional, default 10, max 50) — maximum pages to crawl",
        depth: "number (optional, default 2, max 5) — how many link levels deep to follow",
      },
    },
    { status: 200, headers: corsHeaders },
  );
}

export async function POST(req: NextRequest) {
  const paymentError = await requirePayment(req, {
    price: "$0.02",
    priceRaw: "20000",
    resource: "/api/site-crawl",
    description: "Website crawling with structured content extraction",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json();
    const { url, maxPages = 10, depth = 2 } = body;

    // Validate url
    if (!url || typeof url !== "string") {
      return NextResponse.json(
        { error: "url is required and must be a string" },
        { status: 400, headers: corsHeaders },
      );
    }

    let startUrl: URL;
    try {
      startUrl = new URL(url);
    } catch {
      return NextResponse.json(
        { error: "Invalid URL format" },
        { status: 400, headers: corsHeaders },
      );
    }

    if (!["http:", "https:"].includes(startUrl.protocol)) {
      return NextResponse.json(
        { error: "Only http/https URLs are allowed" },
        { status: 400, headers: corsHeaders },
      );
    }

    // Clamp parameters
    const maxPagesNum = Math.min(50, Math.max(1, Number(maxPages) || 10));
    const maxDepthNum = Math.min(5, Math.max(0, Number(depth) || 2));
    const origin = startUrl.origin;

    // BFS crawl — same origin only
    const visited = new Set<string>();
    const queue: Array<{ url: string; depth: number }> = [{ url: startUrl.toString(), depth: 0 }];
    const pages: CrawledPage[] = [];

    while (queue.length > 0 && pages.length < maxPagesNum) {
      const batch = queue.splice(0, 5); // process up to 5 concurrently

      const results = await Promise.all(
        batch
          .filter((item) => {
            if (visited.has(item.url)) return false;
            visited.add(item.url);
            return true;
          })
          .map((item) => crawlPage(item.url, item.depth)),
      );

      for (const { page, links } of results) {
        if (!page) continue;
        pages.push(page);

        // Enqueue same-origin links within depth limit
        if (page.depth < maxDepthNum) {
          for (const link of links) {
            try {
              const parsed = new URL(link);
              // Same origin only
              if (parsed.origin === origin && !visited.has(link)) {
                queue.push({ url: link, depth: page.depth + 1 });
              }
            } catch {
              // skip
            }
          }
        }

        if (pages.length >= maxPagesNum) break;
      }
    }

    return NextResponse.json(
      {
        pages,
        totalPages: pages.length,
        startUrl: startUrl.toString(),
        maxPages: maxPagesNum,
        depth: maxDepthNum,
        crawledAt: new Date().toISOString(),
      },
      { headers: corsHeaders },
    );
  } catch (error: unknown) {
    const err = error as Error;
    console.error("SparkForge site-crawl error:", err);
    return NextResponse.json(
      { error: err.message || "Site crawl failed" },
      { status: 500, headers: corsHeaders },
    );
  }
}
