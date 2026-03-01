import { NextRequest, NextResponse } from "next/server";

const BRAVE_API_KEY = process.env.BRAVE_API_KEY || "";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { query, count = 5, freshness, country, language } = body;

    if (!query || typeof query !== "string" || query.trim().length === 0) {
      return NextResponse.json({ error: "query is required" }, { status: 400 });
    }

    if (count < 1 || count > 20) {
      return NextResponse.json({ error: "count must be 1-20" }, { status: 400 });
    }

    // Build Brave Search API request
    const params = new URLSearchParams({
      q: query.trim(),
      count: String(Math.min(count, 20)),
    });
    if (freshness) params.set("freshness", freshness); // pd, pw, pm, py, or YYYY-MM-DDtoYYYY-MM-DD
    if (country) params.set("country", country); // 2-letter code
    if (language) params.set("search_lang", language); // ISO lang code

    const resp = await fetch(`https://api.search.brave.com/res/v1/web/search?${params}`, {
      headers: {
        "Accept": "application/json",
        "Accept-Encoding": "gzip",
        "X-Subscription-Token": BRAVE_API_KEY,
      },
    });

    if (!resp.ok) {
      const errText = await resp.text();
      return NextResponse.json(
        { error: `Brave API error: ${resp.status}`, detail: errText },
        { status: 502 }
      );
    }

    const data = await resp.json();

    // Extract clean results
    const results = (data.web?.results || []).map((r: any) => ({
      title: r.title,
      url: r.url,
      description: r.description,
      published: r.page_age || r.age || null,
      siteName: r.meta_url?.hostname || null,
    }));

    // Extract news if available
    const news = (data.news?.results || []).slice(0, 3).map((n: any) => ({
      title: n.title,
      url: n.url,
      description: n.description,
      published: n.age || null,
      source: n.meta_url?.hostname || null,
    }));

    // Extract infobox if available
    const infobox = data.infobox
      ? {
          title: data.infobox.title,
          description: data.infobox.long_desc || data.infobox.description,
          url: data.infobox.url,
        }
      : null;

    return NextResponse.json({
      query: query.trim(),
      totalResults: data.web?.totalResults || results.length,
      results,
      ...(news.length > 0 && { news }),
      ...(infobox && { infobox }),
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({
    name: "Web Search",
    description: "Real-time web search powered by Brave Search. Returns titles, URLs, descriptions, and optional news results.",
    price: "$0.005/search",
    method: "POST",
    body: {
      query: "string (required) — search query",
      count: "number (1-20, default 5) — number of results",
      freshness: "string (optional) — pd (past day), pw (past week), pm (past month), py (past year)",
      country: "string (optional) — 2-letter country code (US, DE, etc.)",
      language: "string (optional) — ISO language code (en, de, fr, etc.)",
    },
  });
}
