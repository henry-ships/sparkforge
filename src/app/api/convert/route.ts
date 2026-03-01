/**
 * /api/convert — File Format Conversion
 *
 * Supported conversions:
 *   csv  → json   (parse CSV rows to array of objects)
 *   json → csv    (flatten JSON array/object to CSV)
 *   markdown → html (Markdown to HTML rendering)
 *   html → text   (strip HTML tags to plain text)
 *
 * Input: base64-encoded content OR a URL to fetch
 * Price: $0.005 per conversion
 */

import { NextRequest, NextResponse } from "next/server";
import { requirePayment, corsHeaders } from "@/lib/x402";

export const runtime = "nodejs";
export const maxDuration = 15;

// ─── GET — info / demo ───────────────────────────────────────────────────────

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

export async function GET(req: NextRequest) {
  const demo = new URL(req.url).searchParams.get("demo");
  if (demo === "true") {
    return NextResponse.json(
      {
        from: "csv",
        to: "json",
        output: '[{"name":"Alice","age":"30"},{"name":"Bob","age":"25"}]',
        size: 46,
        demo: true,
        message: "Demo response. POST with x402 payment for real conversion.",
      },
      { headers: corsHeaders }
    );
  }

  return NextResponse.json(
    {
      service: "SparkForge File Conversion",
      price: "$0.005 USDC per conversion",
      supportedConversions: [
        "csv → json",
        "json → csv",
        "markdown → html",
        "html → text",
      ],
      usage: {
        method: "POST",
        body: {
          input: "string — base64-encoded content OR a URL (http/https)",
          from: "string — source format: csv | json | markdown | html",
          to: "string — target format: json | csv | html | text",
        },
      },
      demo: "GET /api/convert?demo=true",
    },
    { status: 200, headers: corsHeaders }
  );
}

// ─── Converters ──────────────────────────────────────────────────────────────

/** Parse CSV text → array of row objects using first row as headers */
function csvToJson(csv: string): string {
  const lines = csv.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const nonEmpty = lines.filter((l) => l.trim().length > 0);
  if (nonEmpty.length === 0) return "[]";

  const parseRow = (line: string): string[] => {
    const fields: string[] = [];
    let field = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"') {
          // Check for escaped quote ("")
          if (line[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        fields.push(field);
        field = "";
      } else {
        field += ch;
      }
    }
    fields.push(field);
    return fields;
  };

  const headers = parseRow(nonEmpty[0]);
  const rows: Array<Record<string, string>> = [];

  for (let i = 1; i < nonEmpty.length; i++) {
    const values = parseRow(nonEmpty[i]);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h.trim()] = values[idx] !== undefined ? values[idx].trim() : "";
    });
    rows.push(row);
  }

  return JSON.stringify(rows, null, 2);
}

/** Serialize JSON → CSV. Handles array of objects; if plain object wraps in array. */
function jsonToCsv(json: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error("Input is not valid JSON");
  }

  // Normalize to array of flat objects
  const rows: Array<Record<string, unknown>> = Array.isArray(parsed)
    ? (parsed as Array<Record<string, unknown>>)
    : [parsed as Record<string, unknown>];

  if (rows.length === 0) return "";

  // Flatten nested objects one level deep
  const flattenRow = (obj: Record<string, unknown>): Record<string, string> => {
    const result: Record<string, string> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== null && typeof v === "object" && !Array.isArray(v)) {
        for (const [subK, subV] of Object.entries(v as Record<string, unknown>)) {
          result[`${k}.${subK}`] = String(subV ?? "");
        }
      } else if (Array.isArray(v)) {
        result[k] = JSON.stringify(v);
      } else {
        result[k] = String(v ?? "");
      }
    }
    return result;
  };

  const flatRows = rows.map(flattenRow);

  // Collect all unique headers preserving order
  const headerSet = new Set<string>();
  for (const row of flatRows) {
    for (const key of Object.keys(row)) headerSet.add(key);
  }
  const headers = Array.from(headerSet);

  const escapeCell = (s: string): string =>
    s.includes(",") || s.includes('"') || s.includes("\n")
      ? `"${s.replace(/"/g, '""')}"`
      : s;

  const csvLines = [
    headers.map(escapeCell).join(","),
    ...flatRows.map((row) => headers.map((h) => escapeCell(row[h] ?? "")).join(",")),
  ];

  return csvLines.join("\n");
}

/** Minimal Markdown → HTML converter (no dependencies) */
function markdownToHtml(md: string): string {
  const lines = md.split("\n");
  const html: string[] = [];
  let inPre = false;
  let inUl = false;
  let inOl = false;

  const closeList = () => {
    if (inUl) { html.push("</ul>"); inUl = false; }
    if (inOl) { html.push("</ol>"); inOl = false; }
  };

  const inlineFormat = (s: string): string =>
    s
      .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img alt="$1" src="$2">')
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*\*(.+?)\*\*\*/g, "<strong><em>$1</em></strong>")
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.+?)\*/g, "<em>$1</em>")
      .replace(/~~(.+?)~~/g, "<del>$1</del>")
      .replace(/\*\*\*(.+?)\*\*\*/g, "<strong><em>$1</em></strong>");

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Fenced code blocks
    if (line.startsWith("```")) {
      if (!inPre) {
        closeList();
        const lang = line.slice(3).trim();
        html.push(lang ? `<pre><code class="language-${lang}">` : "<pre><code>");
        inPre = true;
      } else {
        html.push("</code></pre>");
        inPre = false;
      }
      continue;
    }
    if (inPre) { html.push(line); continue; }

    // Headings
    const hMatch = line.match(/^(#{1,6})\s+(.*)$/);
    if (hMatch) {
      closeList();
      const level = hMatch[1].length;
      html.push(`<h${level}>${inlineFormat(hMatch[2])}</h${level}>`);
      continue;
    }

    // Horizontal rule
    if (/^---+$|^===+$|^\*\*\*+$/.test(line.trim())) {
      closeList();
      html.push("<hr>");
      continue;
    }

    // Blockquote
    if (line.startsWith("> ")) {
      closeList();
      html.push(`<blockquote>${inlineFormat(line.slice(2))}</blockquote>`);
      continue;
    }

    // Unordered list
    const ulMatch = line.match(/^[-*+]\s+(.*)$/);
    if (ulMatch) {
      if (!inUl) { if (inOl) { html.push("</ol>"); inOl = false; } html.push("<ul>"); inUl = true; }
      html.push(`<li>${inlineFormat(ulMatch[1])}</li>`);
      continue;
    }

    // Ordered list
    const olMatch = line.match(/^\d+\.\s+(.*)$/);
    if (olMatch) {
      if (!inOl) { if (inUl) { html.push("</ul>"); inUl = false; } html.push("<ol>"); inOl = true; }
      html.push(`<li>${inlineFormat(olMatch[1])}</li>`);
      continue;
    }

    // Blank line
    if (line.trim() === "") {
      closeList();
      html.push("");
      continue;
    }

    // Regular paragraph
    closeList();
    html.push(`<p>${inlineFormat(line)}</p>`);
  }

  closeList();
  if (inPre) html.push("</code></pre>");

  return html.join("\n");
}

/** Strip HTML to plain text */
function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<\/div>/gi, "\n")
    .replace(/<\/h[1-6]>/gi, "\n\n")
    .replace(/<\/li>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// ─── Supported conversion map ─────────────────────────────────────────────────

type ConvertFn = (input: string) => string;

const CONVERSIONS: Record<string, ConvertFn> = {
  "csv:json": csvToJson,
  "json:csv": jsonToCsv,
  "markdown:html": markdownToHtml,
  "md:html": markdownToHtml,
  "html:text": htmlToText,
};

// ─── POST ─────────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const paymentError = await requirePayment(req, {
    price: "$0.005",
    priceRaw: "5000",
    resource: "/api/convert",
    description: "File format conversion",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json();
    const { input, from, to } = body;

    if (!input || typeof input !== "string") {
      return NextResponse.json(
        { error: "input is required: base64-encoded content or a URL" },
        { status: 400, headers: corsHeaders }
      );
    }
    if (!from || typeof from !== "string") {
      return NextResponse.json(
        { error: "from is required: csv | json | markdown | html" },
        { status: 400, headers: corsHeaders }
      );
    }
    if (!to || typeof to !== "string") {
      return NextResponse.json(
        { error: "to is required: json | csv | html | text" },
        { status: 400, headers: corsHeaders }
      );
    }

    const convKey = `${from.toLowerCase()}:${to.toLowerCase()}`;
    const converterFn = CONVERSIONS[convKey];
    if (!converterFn) {
      return NextResponse.json(
        {
          error: `Unsupported conversion: ${from} → ${to}`,
          supported: Object.keys(CONVERSIONS).map((k) => k.replace(":", " → ")),
        },
        { status: 400, headers: corsHeaders }
      );
    }

    // ── Resolve input content ─────────────────────────────────────────────────
    let content: string;

    if (input.startsWith("http://") || input.startsWith("https://")) {
      // Fetch from URL
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(input);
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
      try {
        const fetchResp = await fetch(input, {
          headers: { "User-Agent": "SparkForge/1.0 (+https://sparkforge.sh)" },
          redirect: "follow",
          signal: AbortSignal.timeout(10_000),
        });
        if (!fetchResp.ok) {
          return NextResponse.json(
            { error: `Failed to fetch URL: ${fetchResp.status} ${fetchResp.statusText}` },
            { status: 400, headers: corsHeaders }
          );
        }
        content = await fetchResp.text();
      } catch (fetchErr: unknown) {
        const e = fetchErr as Error;
        return NextResponse.json(
          { error: `Could not fetch URL: ${e.message}` },
          { status: 400, headers: corsHeaders }
        );
      }
    } else {
      // Decode base64
      try {
        content = Buffer.from(input, "base64").toString("utf-8");
        // Sanity-check: if decoding produces non-printable garbage, use input as-is
        // (caller might have passed raw text without base64 encoding)
        if (content.includes("\x00") || content.split("").filter((c) => c.charCodeAt(0) < 9).length > 10) {
          content = input; // treat as raw text
        }
      } catch {
        content = input; // treat as raw text
      }
    }

    if (content.length > 5_000_000) {
      return NextResponse.json(
        { error: "Input exceeds 5 MB limit" },
        { status: 400, headers: corsHeaders }
      );
    }

    // ── Run conversion ────────────────────────────────────────────────────────
    let output: string;
    try {
      output = converterFn(content);
    } catch (convErr: unknown) {
      const e = convErr as Error;
      return NextResponse.json(
        { error: `Conversion failed: ${e.message}` },
        { status: 422, headers: corsHeaders }
      );
    }

    return NextResponse.json(
      {
        from: from.toLowerCase(),
        to: to.toLowerCase(),
        output,
        size: Buffer.byteLength(output, "utf-8"),
      },
      { headers: corsHeaders }
    );
  } catch (err: unknown) {
    const e = err as Error;
    console.error("SparkForge convert error:", e);
    return NextResponse.json(
      { error: e.message || "Conversion failed" },
      { status: 500, headers: corsHeaders }
    );
  }
}
