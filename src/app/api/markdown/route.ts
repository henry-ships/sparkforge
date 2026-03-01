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
    const demoMarkdown = `# Example Domain\n\nThis domain is for use in illustrative examples in documents.\n\n## More Information\n\n- [More information...](https://www.iana.org/domains/example)\n`;
    return NextResponse.json(
      {
        markdown: demoMarkdown,
        source: "url",
        length: demoMarkdown.length,
        demo: true,
        message: "Demo response. POST with x402 payment for real conversion.",
      },
      { headers: corsHeaders },
    );
  }

  return NextResponse.json(
    {
      service: "SparkForge HTML → Markdown API",
      price: "$0.001 USDC",
      endpoints: {
        demo: "GET /api/markdown?demo=true",
        convert: "POST /api/markdown (x402 payment required)",
      },
      body: {
        url: "string — fetch this URL and convert to markdown (mutually exclusive with html)",
        html: "string — convert this HTML string directly to markdown",
      },
    },
    { status: 200, headers: corsHeaders },
  );
}

// ─── HTML → Markdown conversion ──────────────────────────────────────────────

function htmlToMarkdown(html: string): string {
  let md = html;

  // Remove <script> and <style> blocks entirely
  md = md.replace(/<script[\s\S]*?<\/script>/gi, "");
  md = md.replace(/<style[\s\S]*?<\/style>/gi, "");
  md = md.replace(/<!--[\s\S]*?-->/g, "");

  // Extract <title> for a top-level heading if no h1 exists
  const titleMatch = md.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const pageTitle = titleMatch ? titleMatch[1].trim() : "";
  md = md.replace(/<title[^>]*>[\s\S]*?<\/title>/gi, "");

  // Headings
  md = md.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, (_, t) => `\n\n# ${stripTags(t).trim()}\n\n`);
  md = md.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, (_, t) => `\n\n## ${stripTags(t).trim()}\n\n`);
  md = md.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, (_, t) => `\n\n### ${stripTags(t).trim()}\n\n`);
  md = md.replace(/<h4[^>]*>([\s\S]*?)<\/h4>/gi, (_, t) => `\n\n#### ${stripTags(t).trim()}\n\n`);
  md = md.replace(/<h5[^>]*>([\s\S]*?)<\/h5>/gi, (_, t) => `\n\n##### ${stripTags(t).trim()}\n\n`);
  md = md.replace(/<h6[^>]*>([\s\S]*?)<\/h6>/gi, (_, t) => `\n\n###### ${stripTags(t).trim()}\n\n`);

  // Bold / italic
  md = md.replace(/<(strong|b)[^>]*>([\s\S]*?)<\/(strong|b)>/gi, (_, _t, c) => `**${stripTags(c)}**`);
  md = md.replace(/<(em|i)[^>]*>([\s\S]*?)<\/(em|i)>/gi, (_, _t, c) => `_${stripTags(c)}_`);
  md = md.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_, c) => `\`${stripTags(c)}\``);
  md = md.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_, c) => `\n\n\`\`\`\n${stripTags(c).trim()}\n\`\`\`\n\n`);

  // Links
  md = md.replace(/<a[^>]+href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, text) => {
    const t = stripTags(text).trim();
    return t ? `[${t}](${href})` : href;
  });

  // Images
  md = md.replace(/<img[^>]+src=["']([^"']*)["'][^>]*alt=["']([^"']*)["'][^>]*\/?>/gi, (_, src, alt) => `![${alt}](${src})`);
  md = md.replace(/<img[^>]+src=["']([^"']*)["'][^>]*\/?>/gi, (_, src) => `![](${src})`);

  // Lists
  md = md.replace(/<ul[^>]*>([\s\S]*?)<\/ul>/gi, (_, c) => {
    const items = c.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_: string, item: string) => `- ${stripTags(item).trim()}\n`);
    return `\n\n${stripTags(items, false)}\n\n`;
  });
  md = md.replace(/<ol[^>]*>([\s\S]*?)<\/ol>/gi, (_, c) => {
    let i = 0;
    const items = c.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_: string, item: string) => {
      i++;
      return `${i}. ${stripTags(item).trim()}\n`;
    });
    return `\n\n${stripTags(items, false)}\n\n`;
  });

  // Blockquote
  md = md.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, c) =>
    stripTags(c).trim().split("\n").map((l: string) => `> ${l}`).join("\n") + "\n\n",
  );

  // Paragraphs & breaks
  md = md.replace(/<br\s*\/?>/gi, "\n");
  md = md.replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, (_, c) => `\n\n${stripTags(c).trim()}\n\n`);
  md = md.replace(/<div[^>]*>([\s\S]*?)<\/div>/gi, (_, c) => `\n${c}\n`);
  md = md.replace(/<hr\s*\/?>/gi, "\n\n---\n\n");

  // Strip remaining tags
  md = stripTags(md);

  // Decode HTML entities
  md = md
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&mdash;/g, "—")
    .replace(/&ndash;/g, "–")
    .replace(/&hellip;/g, "…");

  // Collapse excessive blank lines
  md = md.replace(/\n{3,}/g, "\n\n").trim();

  // Prepend title if no h1 was found
  if (pageTitle && !md.startsWith("# ")) {
    md = `# ${pageTitle}\n\n${md}`;
  }

  return md;
}

function stripTags(html: string, collapseWhitespace = true): string {
  let text = html.replace(/<[^>]+>/g, "");
  if (collapseWhitespace) {
    text = text.replace(/\s+/g, " ").trim();
  }
  return text;
}

// ─── Route handlers ───────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  // x402 payment verification via PayAI facilitator
  const paymentError = await requirePayment(req, {
    price: "\$0.001", priceRaw: "1000",
    resource: "/api/markdown",
    description: "HTML to Markdown conversion",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json();
    const { url, html } = body;

    if (!url && !html) {
      return NextResponse.json(
        { error: "Either url or html is required" },
        { status: 400, headers: corsHeaders },
      );
    }

    if (url && html) {
      return NextResponse.json(
        { error: "Provide either url or html, not both" },
        { status: 400, headers: corsHeaders },
      );
    }

    let rawHtml: string;
    let source: "url" | "html";

    if (url) {
      if (typeof url !== "string") {
        return NextResponse.json(
          { error: "url must be a string" },
          { status: 400, headers: corsHeaders },
        );
      }
      try {
        new URL(url);
      } catch {
        return NextResponse.json(
          { error: "url must be a valid URL (include https://)" },
          { status: 400, headers: corsHeaders },
        );
      }

      const response = await fetch(url, {
        headers: { "User-Agent": "SparkForge-Markdown-Bot/1.0" },
      });

      if (!response.ok) {
        return NextResponse.json(
          { error: `Failed to fetch URL: HTTP ${response.status}` },
          { status: 502, headers: corsHeaders },
        );
      }

      rawHtml = await response.text();
      source = "url";
    } else {
      if (typeof html !== "string") {
        return NextResponse.json(
          { error: "html must be a string" },
          { status: 400, headers: corsHeaders },
        );
      }
      rawHtml = html;
      source = "html";
    }

    const markdown = htmlToMarkdown(rawHtml);

    return NextResponse.json(
      { markdown, source, length: markdown.length },
      { headers: corsHeaders },
    );
  } catch (error: unknown) {
    const err = error as Error;
    console.error("SparkForge markdown error:", err);
    return NextResponse.json(
      { error: err.message || "Markdown conversion failed" },
      { status: 500, headers: corsHeaders },
    );
  }
}
