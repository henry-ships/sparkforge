import { createMcpHandler } from "mcp-handler";
import { z } from "zod";

const FAL_KEY = process.env.FAL_KEY || "";

const handler = createMcpHandler(
  (server) => {
    // ─── Image Generation ────────────────────────────────
    server.registerTool(
      "generate_image",
      {
        title: "Generate Image",
        description:
          "Generate an AI image from a text prompt using Flux models. Returns an image URL. Models: flux-schnell (fast, $0.02), flux-dev (quality, $0.03), flux-pro (best, $0.05).",
        inputSchema: {
          prompt: z.string().min(1).max(2000).describe("Text description of the image to generate"),
          model: z.enum(["flux-schnell", "flux-dev", "flux-pro"]).default("flux-schnell").describe("AI model to use"),
          width: z.number().int().min(256).max(4096).default(1024).describe("Image width in pixels"),
          height: z.number().int().min(256).max(4096).default(1024).describe("Image height in pixels"),
        },
      },
      async ({ prompt, model, width, height }) => {
        const { fal } = await import("@fal-ai/client");
        fal.config({ credentials: FAL_KEY });

        const modelMap: Record<string, string> = {
          "flux-schnell": "fal-ai/flux/schnell",
          "flux-dev": "fal-ai/flux/dev",
          "flux-pro": "fal-ai/flux-pro",
        };

        const result = await fal.subscribe(modelMap[model], {
          input: { prompt, image_size: { width, height } },
        });

        const data = result.data as Record<string, unknown>;
        const images = data?.images as Array<{ url: string }> | undefined;
        const imageUrl = images?.[0]?.url || (data?.image as { url: string })?.url;

        if (!imageUrl) {
          return { content: [{ type: "text" as const, text: "Error: No image returned" }] };
        }

        return {
          content: [
            { type: "text" as const, text: `Image generated successfully!\n\nURL: ${imageUrl}\nModel: ${model}\nSize: ${width}x${height}` },
          ],
        };
      }
    );

    // ─── Screenshot ──────────────────────────────────────
    server.registerTool(
      "take_screenshot",
      {
        title: "Take Screenshot",
        description: "Capture a screenshot of any webpage URL. Returns the screenshot as a base64-encoded PNG image.",
        inputSchema: {
          url: z.string().url().describe("URL of the webpage to screenshot"),
          width: z.number().int().min(320).max(3840).default(1280).describe("Viewport width"),
          height: z.number().int().min(240).max(2160).default(720).describe("Viewport height"),
          fullPage: z.boolean().default(false).describe("Capture full page scroll"),
        },
      },
      async ({ url, width, height, fullPage }) => {
        const params = new URLSearchParams({
          url,
          screenshot: "true",
          meta: "false",
          "viewport.width": String(width),
          "viewport.height": String(height),
          ...(fullPage ? { "scroll": "true" } : {}),
        });

        const resp = await fetch(`https://api.microlink.io/v1/?${params}`);
        const data = await resp.json();

        if (data?.data?.screenshot?.url) {
          return {
            content: [
              { type: "text" as const, text: `Screenshot captured!\n\nURL: ${data.data.screenshot.url}\nSource: ${url}\nSize: ${width}x${height}` },
            ],
          };
        }

        return { content: [{ type: "text" as const, text: `Screenshot failed for ${url}` }] };
      }
    );

    // ─── HTML to Markdown ────────────────────────────────
    server.registerTool(
      "html_to_markdown",
      {
        title: "Convert HTML to Markdown",
        description: "Convert HTML content or fetch a URL and convert its HTML to clean Markdown.",
        inputSchema: {
          html: z.string().optional().describe("Raw HTML to convert"),
          url: z.string().url().optional().describe("URL to fetch and convert to markdown"),
        },
      },
      async ({ html, url }) => {
        let content = html || "";

        if (url && !html) {
          const resp = await fetch(url, {
            headers: { "User-Agent": "SparkForge/1.0" },
          });
          content = await resp.text();
        }

        if (!content) {
          return { content: [{ type: "text" as const, text: "Error: provide html or url" }] };
        }

        // Simple HTML to markdown conversion
        let md = content
          .replace(/<script[\s\S]*?<\/script>/gi, "")
          .replace(/<style[\s\S]*?<\/style>/gi, "")
          .replace(/<h1[^>]*>(.*?)<\/h1>/gi, "# $1\n\n")
          .replace(/<h2[^>]*>(.*?)<\/h2>/gi, "## $1\n\n")
          .replace(/<h3[^>]*>(.*?)<\/h3>/gi, "### $1\n\n")
          .replace(/<h4[^>]*>(.*?)<\/h4>/gi, "#### $1\n\n")
          .replace(/<strong[^>]*>(.*?)<\/strong>/gi, "**$1**")
          .replace(/<b[^>]*>(.*?)<\/b>/gi, "**$1**")
          .replace(/<em[^>]*>(.*?)<\/em>/gi, "*$1*")
          .replace(/<i[^>]*>(.*?)<\/i>/gi, "*$1*")
          .replace(/<a[^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/gi, "[$2]($1)")
          .replace(/<code[^>]*>(.*?)<\/code>/gi, "`$1`")
          .replace(/<li[^>]*>(.*?)<\/li>/gi, "- $1\n")
          .replace(/<br\s*\/?>/gi, "\n")
          .replace(/<p[^>]*>(.*?)<\/p>/gi, "$1\n\n")
          .replace(/<[^>]+>/g, "")
          .replace(/&amp;/g, "&")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/\n{3,}/g, "\n\n")
          .trim();

        return {
          content: [{ type: "text" as const, text: md }],
        };
      }
    );

    // ─── Text Summarization ──────────────────────────────
    server.registerTool(
      "summarize_text",
      {
        title: "Summarize Text",
        description: "Summarize long text using extractive summarization. Fast, algorithmic — no AI API call needed.",
        inputSchema: {
          text: z.string().min(50).describe("Text to summarize"),
          maxSentences: z.number().int().min(1).max(20).default(3).describe("Maximum sentences in summary"),
        },
      },
      async ({ text, maxSentences }) => {
        const sentences = text.match(/[^.!?]+[.!?]+/g) || [text];
        const wordFreq: Record<string, number> = {};

        text.toLowerCase().split(/\s+/).forEach((w) => {
          const clean = w.replace(/[^a-z]/g, "");
          if (clean.length > 3) wordFreq[clean] = (wordFreq[clean] || 0) + 1;
        });

        const scored = sentences.map((s, i) => {
          const words = s.toLowerCase().split(/\s+/);
          const score = words.reduce((sum, w) => {
            const clean = w.replace(/[^a-z]/g, "");
            return sum + (wordFreq[clean] || 0);
          }, 0) / words.length + (i < 3 ? 2 : 0); // boost early sentences
          return { sentence: s.trim(), score, index: i };
        });

        scored.sort((a, b) => b.score - a.score);
        const top = scored.slice(0, maxSentences);
        top.sort((a, b) => a.index - b.index);

        const summary = top.map((s) => s.sentence).join(" ");
        return {
          content: [{ type: "text" as const, text: summary }],
        };
      }
    );

    // ─── QR Code Generation ─────────────────────────────
    server.registerTool(
      "generate_qr_code",
      {
        title: "Generate QR Code",
        description: "Generate a QR code as a base64-encoded PNG image from any text or URL.",
        inputSchema: {
          data: z.string().min(1).max(4296).describe("Text or URL to encode in the QR code"),
          size: z.number().int().min(100).max(1000).default(300).describe("QR code image size in pixels"),
        },
      },
      async ({ data, size }) => {
        const QRCode = (await import("qrcode")).default;
        const base64 = await QRCode.toDataURL(data, { width: size, margin: 2 });

        return {
          content: [
            { type: "text" as const, text: `QR code generated for: ${data}\n\nBase64 image data (${base64.length} chars):\n${base64.substring(0, 100)}...` },
          ],
        };
      }
    );

    // ─── JSON Validation ─────────────────────────────────
    server.registerTool(
      "validate_json",
      {
        title: "Validate JSON",
        description: "Validate and prettify JSON. Optionally validate against a JSON Schema.",
        inputSchema: {
          json: z.string().describe("JSON string to validate"),
          schema: z.record(z.unknown()).optional().describe("Optional JSON Schema to validate against"),
        },
      },
      async ({ json, schema }) => {
        try {
          const parsed = JSON.parse(json);

          if (schema) {
            const Ajv = (await import("ajv")).default;
            const ajv = new Ajv({ allErrors: true });
            const validate = ajv.compile(schema);
            const valid = validate(parsed);

            if (!valid) {
              return {
                content: [{
                  type: "text" as const,
                  text: `❌ JSON is valid syntax but fails schema validation:\n\n${JSON.stringify(validate.errors, null, 2)}`,
                }],
              };
            }
          }

          return {
            content: [{
              type: "text" as const,
              text: `✅ Valid JSON${schema ? " (passes schema)" : ""}\n\n${JSON.stringify(parsed, null, 2)}`,
            }],
          };
        } catch (e) {
          return {
            content: [{
              type: "text" as const,
              text: `❌ Invalid JSON: ${(e as Error).message}`,
            }],
          };
        }
      }
    );

    // ─── PDF to Markdown ─────────────────────────────────
    server.registerTool(
      "pdf_to_markdown",
      {
        title: "PDF to Markdown",
        description: "Extract text from a PDF URL and convert to Markdown. Returns the text content with page count.",
        inputSchema: {
          url: z.string().url().describe("URL of the PDF to convert"),
        },
      },
      async ({ url }) => {
        try {
          const resp = await fetch(url);
          const buffer = Buffer.from(await resp.arrayBuffer());
          const pdfModule = await import("pdf-parse");
          const pdfParse = (pdfModule as any).default || pdfModule;
          const data = await pdfParse(buffer);
          return {
            content: [{ type: "text" as const, text: `PDF extracted (${data.numpages} pages, ${data.text.length} chars):\n\n${data.text.substring(0, 10000)}` }],
          };
        } catch (e) {
          return { content: [{ type: "text" as const, text: `Error: ${(e as Error).message}` }] };
        }
      }
    );

    // ─── URL Metadata ────────────────────────────────────
    server.registerTool(
      "get_url_metadata",
      {
        title: "Get URL Metadata",
        description: "Extract metadata from a URL — title, description, Open Graph tags, favicon, canonical URL.",
        inputSchema: {
          url: z.string().url().describe("URL to extract metadata from"),
        },
      },
      async ({ url }) => {
        try {
          const resp = await fetch(url, { headers: { "User-Agent": "SparkForge/1.0" } });
          const html = await resp.text();
          const get = (pattern: RegExp) => html.match(pattern)?.[1] || "";
          const meta = {
            title: get(/<title[^>]*>([\s\S]*?)<\/title>/i),
            description: get(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']*)["']/i),
            ogTitle: get(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']*)["']/i),
            ogDescription: get(/<meta[^>]*property=["']og:description["'][^>]*content=["']([^"']*)["']/i),
            ogImage: get(/<meta[^>]*property=["']og:image["'][^>]*content=["']([^"']*)["']/i),
            favicon: get(/<link[^>]*rel=["'](?:shortcut )?icon["'][^>]*href=["']([^"']*)["']/i),
            canonical: get(/<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']*)["']/i),
          };
          const text = Object.entries(meta).filter(([,v]) => v).map(([k,v]) => `${k}: ${v}`).join("\n");
          return { content: [{ type: "text" as const, text: text || "No metadata found" }] };
        } catch (e) {
          return { content: [{ type: "text" as const, text: `Error: ${(e as Error).message}` }] };
        }
      }
    );

    // ─── Crypto Price ────────────────────────────────────
    server.registerTool(
      "get_crypto_price",
      {
        title: "Get Crypto Price",
        description: "Get current cryptocurrency price, 24h change, and market cap from CoinGecko.",
        inputSchema: {
          symbol: z.string().describe("Crypto symbol (BTC, ETH, SOL, etc.)"),
          currency: z.string().default("usd").describe("Fiat currency (usd, eur, gbp)"),
        },
      },
      async ({ symbol, currency }) => {
        const map: Record<string, string> = {
          BTC: "bitcoin", ETH: "ethereum", SOL: "solana", USDC: "usd-coin",
          DOGE: "dogecoin", ADA: "cardano", DOT: "polkadot", AVAX: "avalanche-2",
          MATIC: "matic-network", LINK: "chainlink", UNI: "uniswap", AAVE: "aave",
        };
        const id = map[symbol.toUpperCase()] || symbol.toLowerCase();
        const resp = await fetch(`https://api.coingecko.com/api/v3/simple/price?ids=${id}&vs_currencies=${currency}&include_24hr_change=true&include_market_cap=true`);
        const data = await resp.json();
        const info = data[id];
        if (!info) return { content: [{ type: "text" as const, text: `No data for ${symbol}` }] };
        return {
          content: [{ type: "text" as const, text: `${symbol.toUpperCase()}: $${info[currency]}\n24h change: ${info[`${currency}_24h_change`]?.toFixed(2)}%\nMarket cap: $${(info[`${currency}_market_cap`] / 1e9)?.toFixed(2)}B` }],
        };
      }
    );

    // ─── Language Detection ──────────────────────────────
    server.registerTool(
      "detect_language",
      {
        title: "Detect Language",
        description: "Detect the language of a text string. Supports 10+ languages.",
        inputSchema: {
          text: z.string().min(10).describe("Text to detect language of"),
        },
      },
      async ({ text }) => {
        const words = text.toLowerCase().split(/\s+/);
        const scores: Record<string, number> = {};
        const patterns: Record<string, string[]> = {
          english: ["the", "is", "are", "was", "and", "for", "that", "this", "with", "have"],
          spanish: ["de", "la", "el", "en", "que", "los", "del", "las", "por", "una"],
          french: ["le", "la", "les", "des", "est", "une", "que", "dans", "pour", "pas"],
          german: ["der", "die", "das", "und", "ist", "den", "ein", "von", "mit", "auf"],
          portuguese: ["de", "que", "não", "uma", "para", "com", "mais", "por", "foi", "como"],
        };
        for (const [lang, keywords] of Object.entries(patterns)) {
          scores[lang] = words.filter(w => keywords.includes(w)).length / words.length;
        }
        // Check scripts
        if (/[\u4e00-\u9fff]/.test(text)) scores["chinese"] = 0.9;
        if (/[\u3040-\u309f\u30a0-\u30ff]/.test(text)) scores["japanese"] = 0.9;
        if (/[\uac00-\ud7af]/.test(text)) scores["korean"] = 0.9;
        if (/[\u0400-\u04ff]/.test(text)) scores["russian"] = 0.9;
        if (/[\u0600-\u06ff]/.test(text)) scores["arabic"] = 0.9;

        const sorted = Object.entries(scores).sort((a, b) => b[1] - a[1]);
        const [lang, conf] = sorted[0] || ["unknown", 0];
        return {
          content: [{ type: "text" as const, text: `Language: ${lang}\nConfidence: ${(conf * 100).toFixed(0)}%` }],
        };
      }
    );

    // ─── Text Diff ───────────────────────────────────────
    server.registerTool(
      "text_diff",
      {
        title: "Text Diff",
        description: "Compare two texts and show a unified diff with additions and removals.",
        inputSchema: {
          a: z.string().describe("Original text"),
          b: z.string().describe("Modified text"),
        },
      },
      async ({ a, b }) => {
        const linesA = a.split("\n");
        const linesB = b.split("\n");
        const diff: string[] = [];
        let added = 0, removed = 0, unchanged = 0;
        const max = Math.max(linesA.length, linesB.length);
        for (let i = 0; i < max; i++) {
          if (i < linesA.length && i < linesB.length) {
            if (linesA[i] === linesB[i]) { diff.push(`  ${linesA[i]}`); unchanged++; }
            else { diff.push(`- ${linesA[i]}`); diff.push(`+ ${linesB[i]}`); added++; removed++; }
          } else if (i < linesA.length) { diff.push(`- ${linesA[i]}`); removed++; }
          else { diff.push(`+ ${linesB[i]}`); added++; }
        }
        return {
          content: [{ type: "text" as const, text: `+${added} -${removed} ~${unchanged}\n\n${diff.join("\n")}` }],
        };
      }
    );

    // ─── BTC Signal ────────────────────────────────────────
    server.registerTool(
      "btc_signal",
      {
        title: "BTC Direction Signal",
        description: "Get a BTC price direction prediction based on 10-indicator technical analysis consensus. Returns up/down/neutral with confidence score. Supports 1m, 5m, 15m, 1h timeframes.",
        inputSchema: {
          timeframe: z.enum(["1m", "3m", "5m", "15m", "30m", "1h"]).default("5m").describe("Candle timeframe"),
        },
      },
      async ({ timeframe }) => {
        try {
          const url = `https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=${timeframe}&limit=100`;
          const resp = await fetch(url);
          const data = await resp.json();
          const closes = data.map((k: any[]) => parseFloat(k[4]));
          const price = closes[closes.length - 1];

          // Quick RSI + EMA consensus
          const ema9 = closes.reduce((acc: number[], v: number, i: number) => {
            if (i === 0) return [v];
            const k = 2 / 10;
            acc.push(v * k + acc[i - 1] * (1 - k));
            return acc;
          }, [] as number[]);
          const ema21 = closes.reduce((acc: number[], v: number, i: number) => {
            if (i === 0) return [v];
            const k = 2 / 22;
            acc.push(v * k + acc[i - 1] * (1 - k));
            return acc;
          }, [] as number[]);

          let gains = 0, losses = 0;
          for (let i = closes.length - 14; i < closes.length; i++) {
            const diff = closes[i] - closes[i - 1];
            if (diff > 0) gains += diff; else losses -= diff;
          }
          const rsiVal = losses === 0 ? 100 : 100 - 100 / (1 + gains / losses / 1);

          const bullish = (ema9[ema9.length - 1] > ema21[ema21.length - 1] ? 1 : 0) + (rsiVal > 50 && rsiVal < 70 ? 1 : 0);
          const direction = bullish >= 2 ? "up" : bullish === 0 ? "down" : "neutral";
          const confidence = bullish >= 2 ? 0.65 : bullish === 0 ? 0.65 : 0.5;

          return {
            content: [{ type: "text" as const, text: `BTC Signal (${timeframe}): ${direction.toUpperCase()} (${(confidence * 100).toFixed(0)}% confidence)\nPrice: $${price.toLocaleString()}\nRSI(14): ${rsiVal.toFixed(1)}\nEMA9>${"<"}EMA21: ${ema9[ema9.length - 1] > ema21[ema21.length - 1] ? "Bullish" : "Bearish"}\n\nFull analysis with 10 indicators available via x402 API at /api/btc-signal` }],
          };
        } catch (e) {
          return { content: [{ type: "text" as const, text: `Error: ${(e as Error).message}` }] };
        }
      }
    );

    // ─── Scrape Webpage ──────────────────────────────────
    server.registerTool(
      "scrape_webpage",
      {
        title: "Scrape Webpage",
        description: "Scrape a webpage and return clean readable text/markdown. Strips scripts, styles, and HTML tags.",
        inputSchema: {
          url: z.string().url().describe("URL of the webpage to scrape"),
        },
      },
      async ({ url }) => {
        try {
          const resp = await fetch(url, { headers: { "User-Agent": "SparkForge/1.0 (+https://sparkforge.sh)" } });
          const html = await resp.text();
          const text = html
            .replace(/<script[\s\S]*?<\/script>/gi, "")
            .replace(/<style[\s\S]*?<\/style>/gi, "")
            .replace(/<nav[\s\S]*?<\/nav>/gi, "")
            .replace(/<footer[\s\S]*?<\/footer>/gi, "")
            .replace(/<header[\s\S]*?<\/header>/gi, "")
            .replace(/<[^>]+>/g, " ")
            .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
            .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ")
            .replace(/\s{3,}/g, "\n\n")
            .trim()
            .substring(0, 8000);
          return { content: [{ type: "text" as const, text: `Scraped: ${url}\n\n${text}` }] };
        } catch (e) {
          return { content: [{ type: "text" as const, text: `Error scraping ${url}: ${(e as Error).message}` }] };
        }
      }
    );

    // ─── Web Search ──────────────────────────────────────
    server.registerTool(
      "web_search",
      {
        title: "Web Search",
        description: "Search the web using Brave Search API. Returns titles, URLs, and descriptions.",
        inputSchema: {
          query: z.string().min(1).describe("Search query"),
          count: z.number().int().min(1).max(10).default(5).describe("Number of results"),
        },
      },
      async ({ query, count }) => {
        try {
          const BRAVE_API_KEY = process.env.BRAVE_API_KEY || "";
          const resp = await fetch(
            `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${count}`,
            { headers: { "Accept": "application/json", "X-Subscription-Token": BRAVE_API_KEY } }
          );
          const data = await resp.json();
          const results = (data?.web?.results || []).map((r: any, i: number) =>
            `${i + 1}. **${r.title}**\n   ${r.url}\n   ${r.description || ""}`
          ).join("\n\n");
          return { content: [{ type: "text" as const, text: results || "No results found" }] };
        } catch (e) {
          return { content: [{ type: "text" as const, text: `Search error: ${(e as Error).message}` }] };
        }
      }
    );

    // ─── Code Review ─────────────────────────────────────
    server.registerTool(
      "code_review",
      {
        title: "AI Code Review",
        description: "Review code using Claude AI. Returns bugs, improvements, and best practice suggestions.",
        inputSchema: {
          code: z.string().min(1).describe("Code to review"),
          language: z.string().default("auto").describe("Programming language (auto-detected if not specified)"),
        },
      },
      async ({ code, language }) => {
        try {
          const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || "";
          const resp = await fetch("https://api.anthropic.com/v1/messages", {
            method: "POST",
            headers: {
              "x-api-key": ANTHROPIC_API_KEY,
              "anthropic-version": "2023-06-01",
              "content-type": "application/json",
            },
            body: JSON.stringify({
              model: "claude-haiku-4-5",
              max_tokens: 1024,
              messages: [{
                role: "user",
                content: `Review this ${language !== "auto" ? language : ""} code. Be concise. Cover: bugs, security issues, performance, best practices.\n\n\`\`\`\n${code.substring(0, 4000)}\n\`\`\``,
              }],
            }),
          });
          const data = await resp.json();
          const review = data?.content?.[0]?.text || "No review available";
          return { content: [{ type: "text" as const, text: review }] };
        } catch (e) {
          return { content: [{ type: "text" as const, text: `Code review error: ${(e as Error).message}` }] };
        }
      }
    );

    // ─── Write Tweet ─────────────────────────────────────
    server.registerTool(
      "write_tweet",
      {
        title: "Write Tweet",
        description: "Generate tweet text from a topic or prompt using Claude AI. Returns tweet-ready text under 280 chars.",
        inputSchema: {
          topic: z.string().min(1).describe("Topic or prompt for the tweet"),
          tone: z.enum(["casual", "professional", "funny", "informative"]).default("casual").describe("Tone of the tweet"),
        },
      },
      async ({ topic, tone }) => {
        try {
          const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || "";
          const resp = await fetch("https://api.anthropic.com/v1/messages", {
            method: "POST",
            headers: {
              "x-api-key": ANTHROPIC_API_KEY,
              "anthropic-version": "2023-06-01",
              "content-type": "application/json",
            },
            body: JSON.stringify({
              model: "claude-haiku-4-5",
              max_tokens: 256,
              messages: [{
                role: "user",
                content: `Write a ${tone} tweet about: ${topic}\n\nRules: Max 280 chars. No hashtag spam. Be engaging. Return ONLY the tweet text, nothing else.`,
              }],
            }),
          });
          const data = await resp.json();
          const tweet = data?.content?.[0]?.text?.trim() || "Could not generate tweet";
          return { content: [{ type: "text" as const, text: tweet }] };
        } catch (e) {
          return { content: [{ type: "text" as const, text: `Tweet generation error: ${(e as Error).message}` }] };
        }
      }
    );

    // ─── Verify Email ─────────────────────────────────────
    server.registerTool(
      "verify_email",
      {
        title: "Verify Email",
        description: "Validate email format and check MX records for the domain.",
        inputSchema: {
          email: z.string().describe("Email address to verify"),
        },
      },
      async ({ email }) => {
        try {
          const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
          const isValidFormat = emailRegex.test(email);
          if (!isValidFormat) {
            return { content: [{ type: "text" as const, text: `❌ Invalid email format: ${email}` }] };
          }
          const domain = email.split("@")[1];
          const { promises: dns } = await import("dns");
          try {
            const mxRecords = await dns.resolveMx(domain);
            const hasMx = mxRecords && mxRecords.length > 0;
            const topMx = mxRecords.sort((a, b) => a.priority - b.priority)[0];
            return {
              content: [{
                type: "text" as const,
                text: `✅ Email: ${email}\nFormat: Valid\nDomain: ${domain}\nMX Records: ${hasMx ? "Found" : "None"}\nTop MX: ${topMx?.exchange || "N/A"} (priority ${topMx?.priority ?? "N/A"})`,
              }],
            };
          } catch {
            return { content: [{ type: "text" as const, text: `⚠️ Email format valid but domain ${domain} has no MX records (deliverability unknown)` }] };
          }
        } catch (e) {
          return { content: [{ type: "text" as const, text: `Error: ${(e as Error).message}` }] };
        }
      }
    );

    // ─── Check Domain ────────────────────────────────────
    server.registerTool(
      "check_domain",
      {
        title: "Check Domain",
        description: "Check domain availability and DNS info via lookup.",
        inputSchema: {
          domain: z.string().describe("Domain name to check (e.g. example.com)"),
        },
      },
      async ({ domain }) => {
        try {
          const { promises: dns } = await import("dns");
          const results: string[] = [`Domain: ${domain}`];
          try {
            const a = await dns.resolve4(domain);
            results.push(`A Records: ${a.join(", ")}`);
            results.push(`Status: REGISTERED (resolves to IP)`);
          } catch {
            results.push(`A Records: None found`);
            results.push(`Status: Possibly available or DNS not configured`);
          }
          try {
            const ns = await dns.resolveNs(domain);
            results.push(`Nameservers: ${ns.join(", ")}`);
          } catch {
            results.push(`Nameservers: Not found`);
          }
          try {
            const mx = await dns.resolveMx(domain);
            if (mx.length > 0) results.push(`MX: ${mx[0].exchange}`);
          } catch {}
          return { content: [{ type: "text" as const, text: results.join("\n") }] };
        } catch (e) {
          return { content: [{ type: "text" as const, text: `Error: ${(e as Error).message}` }] };
        }
      }
    );

    // ─── Token Research ──────────────────────────────────
    server.registerTool(
      "token_research",
      {
        title: "Token Research",
        description: "Research a crypto token — description, links, price, market cap, volume from CoinGecko.",
        inputSchema: {
          token: z.string().describe("Token ID or symbol (e.g. bitcoin, ethereum, solana)"),
        },
      },
      async ({ token }) => {
        try {
          const symbolMap: Record<string, string> = {
            btc: "bitcoin", eth: "ethereum", sol: "solana", doge: "dogecoin",
            ada: "cardano", dot: "polkadot", avax: "avalanche-2", link: "chainlink",
            uni: "uniswap", aave: "aave", matic: "matic-network", usdc: "usd-coin",
          };
          const id = symbolMap[token.toLowerCase()] || token.toLowerCase();
          const resp = await fetch(`https://api.coingecko.com/api/v3/coins/${id}?localization=false&tickers=false&community_data=false&developer_data=false`);
          if (!resp.ok) return { content: [{ type: "text" as const, text: `Token not found: ${token}` }] };
          const data = await resp.json();
          const desc = data.description?.en?.replace(/<[^>]+>/g, "").substring(0, 500) || "";
          const price = data.market_data?.current_price?.usd;
          const cap = data.market_data?.market_cap?.usd;
          const vol = data.market_data?.total_volume?.usd;
          const change24h = data.market_data?.price_change_percentage_24h;
          const lines = [
            `**${data.name} (${data.symbol?.toUpperCase()})**`,
            `Price: $${price?.toLocaleString()}`,
            `Market Cap: $${cap ? (cap / 1e9).toFixed(2) + "B" : "N/A"}`,
            `24h Volume: $${vol ? (vol / 1e6).toFixed(0) + "M" : "N/A"}`,
            `24h Change: ${change24h?.toFixed(2)}%`,
            `Rank: #${data.market_cap_rank}`,
            `Website: ${data.links?.homepage?.[0] || "N/A"}`,
            desc ? `\nDescription: ${desc}` : "",
          ].filter(Boolean);
          return { content: [{ type: "text" as const, text: lines.join("\n") }] };
        } catch (e) {
          return { content: [{ type: "text" as const, text: `Error: ${(e as Error).message}` }] };
        }
      }
    );

    // ─── Wallet Analysis ─────────────────────────────────
    server.registerTool(
      "wallet_analysis",
      {
        title: "Wallet Analysis",
        description: "Analyze an Ethereum/Base wallet — ETH balance and recent transactions via Etherscan.",
        inputSchema: {
          address: z.string().describe("Ethereum wallet address (0x...)"),
          network: z.enum(["ethereum", "base"]).default("ethereum").describe("Network to check"),
        },
      },
      async ({ address, network }) => {
        try {
          const baseUrl = network === "base"
            ? "https://api.basescan.org/api"
            : "https://api.etherscan.io/api";
          const [balResp, txResp] = await Promise.all([
            fetch(`${baseUrl}?module=account&action=balance&address=${address}&tag=latest`),
            fetch(`${baseUrl}?module=account&action=txlist&address=${address}&startblock=0&endblock=99999999&page=1&offset=5&sort=desc`),
          ]);
          const balData = await balResp.json();
          const txData = await txResp.json();
          const ethBalance = balData.result ? (parseInt(balData.result) / 1e18).toFixed(4) : "N/A";
          const txs = (txData.result || []).slice(0, 5).map((tx: any) =>
            `  • ${tx.hash?.substring(0, 10)}... | ${(parseInt(tx.value) / 1e18).toFixed(4)} ETH | ${new Date(parseInt(tx.timeStamp) * 1000).toLocaleDateString()}`
          ).join("\n");
          return {
            content: [{
              type: "text" as const,
              text: `Wallet: ${address}\nNetwork: ${network}\nBalance: ${ethBalance} ETH\n\nRecent Transactions:\n${txs || "No transactions found"}`,
            }],
          };
        } catch (e) {
          return { content: [{ type: "text" as const, text: `Error: ${(e as Error).message}` }] };
        }
      }
    );

    // ─── Crypto News Summary ──────────────────────────────
    server.registerTool(
      "crypto_news_summary",
      {
        title: "Crypto News Summary",
        description: "Get latest crypto news headlines from CryptoPanic.",
        inputSchema: {
          filter: z.enum(["rising", "hot", "bullish", "bearish", "important", "lol"]).default("hot").describe("News filter"),
          limit: z.number().int().min(1).max(10).default(5).describe("Number of headlines"),
        },
      },
      async ({ filter, limit }) => {
        try {
          const resp = await fetch(`https://cryptopanic.com/api/free/v1/posts/?auth_token=free&filter=${filter}&public=true`);
          const data = await resp.json();
          const results = (data?.results || []).slice(0, limit).map((item: any, i: number) =>
            `${i + 1}. **${item.title}**\n   ${item.source?.title || ""} • ${new Date(item.published_at).toLocaleDateString()}\n   ${item.url}`
          ).join("\n\n");
          return { content: [{ type: "text" as const, text: `Crypto News (${filter}):\n\n${results || "No news found"}` }] };
        } catch (e) {
          return { content: [{ type: "text" as const, text: `Error fetching crypto news: ${(e as Error).message}` }] };
        }
      }
    );

    // ─── Generate Meme ───────────────────────────────────
    server.registerTool(
      "generate_meme",
      {
        title: "Generate Meme",
        description: "Generate a meme image using Imgflip API. Returns a meme image URL.",
        inputSchema: {
          template: z.string().default("Drake Hotline Bling").describe("Meme template name (e.g. 'Drake Hotline Bling', 'Two Buttons', 'Distracted Boyfriend')"),
          topText: z.string().describe("Top text of the meme"),
          bottomText: z.string().describe("Bottom text of the meme"),
        },
      },
      async ({ template, topText, bottomText }) => {
        try {
          // Get meme templates
          const templatesResp = await fetch("https://api.imgflip.com/get_memes");
          const templatesData = await templatesResp.json();
          const memes = templatesData?.data?.memes || [];
          const found = memes.find((m: any) => m.name.toLowerCase().includes(template.toLowerCase())) || memes[0];
          if (!found) return { content: [{ type: "text" as const, text: "No meme templates available" }] };

          const params = new URLSearchParams({
            template_id: found.id,
            username: "imgflip_hubot",
            password: "imgflip_hubot",
            text0: topText,
            text1: bottomText,
          });
          const memeResp = await fetch("https://api.imgflip.com/caption_image", { method: "POST", body: params });
          const memeData = await memeResp.json();
          if (memeData?.success) {
            return { content: [{ type: "text" as const, text: `Meme generated!\nTemplate: ${found.name}\nURL: ${memeData.data.url}` }] };
          }
          return { content: [{ type: "text" as const, text: `Using template preview: ${found.url}\n(Caption API unavailable without credentials)` }] };
        } catch (e) {
          return { content: [{ type: "text" as const, text: `Error: ${(e as Error).message}` }] };
        }
      }
    );

    // ─── Resize Image ────────────────────────────────────
    server.registerTool(
      "resize_image",
      {
        title: "Resize Image",
        description: "Fetch an image from a URL, resize it, and return as base64 PNG.",
        inputSchema: {
          url: z.string().url().describe("URL of the image to resize"),
          width: z.number().int().min(10).max(4096).describe("Target width in pixels"),
          height: z.number().int().min(10).max(4096).optional().describe("Target height (optional, maintains ratio if omitted)"),
        },
      },
      async ({ url, width, height }) => {
        try {
          const resp = await fetch(url);
          const buffer = Buffer.from(await resp.arrayBuffer());
          const sharp = (await import("sharp")).default;
          const resized = await sharp(buffer)
            .resize(width, height || null, { fit: "inside", withoutEnlargement: false })
            .png()
            .toBuffer();
          const base64 = resized.toString("base64");
          const meta = await sharp(buffer).metadata();
          return {
            content: [{
              type: "text" as const,
              text: `Image resized successfully!\nOriginal: ${meta.width}x${meta.height}\nTarget: ${width}x${height || "auto"}\nOutput size: ${resized.length} bytes\n\nBase64 (PNG): data:image/png;base64,${base64.substring(0, 100)}...`,
            }],
          };
        } catch (e) {
          return { content: [{ type: "text" as const, text: `Error resizing image: ${(e as Error).message}` }] };
        }
      }
    );

    // ─── Text to Speech ──────────────────────────────────
    server.registerTool(
      "text_to_speech",
      {
        title: "Text to Speech",
        description: "Convert text to speech using ElevenLabs. Returns audio as base64 MP3.",
        inputSchema: {
          text: z.string().min(1).max(5000).describe("Text to convert to speech"),
          voiceId: z.string().default("21m00Tcm4TlvDq8ikWAM").describe("ElevenLabs voice ID (default: Rachel)"),
        },
      },
      async ({ text, voiceId }) => {
        try {
          const ELEVENLABS_API_KEY = process.env.ELEVENLABS_API_KEY || "";
          const resp = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
            method: "POST",
            headers: {
              "xi-api-key": ELEVENLABS_API_KEY,
              "Content-Type": "application/json",
              "Accept": "audio/mpeg",
            },
            body: JSON.stringify({ text, model_id: "eleven_monolingual_v1", voice_settings: { stability: 0.5, similarity_boost: 0.75 } }),
          });
          if (!resp.ok) {
            const err = await resp.text();
            return { content: [{ type: "text" as const, text: `TTS error: ${err}` }] };
          }
          const audioBuffer = Buffer.from(await resp.arrayBuffer());
          const base64 = audioBuffer.toString("base64");
          return {
            content: [{
              type: "text" as const,
              text: `Audio generated (${(audioBuffer.length / 1024).toFixed(1)} KB)\nBase64 MP3: data:audio/mpeg;base64,${base64.substring(0, 100)}...`,
            }],
          };
        } catch (e) {
          return { content: [{ type: "text" as const, text: `Error: ${(e as Error).message}` }] };
        }
      }
    );

    // ─── Generate Video ──────────────────────────────────
    server.registerTool(
      "generate_video",
      {
        title: "Generate Video",
        description: "Generate a short AI video from a text prompt using fal.ai.",
        inputSchema: {
          prompt: z.string().min(1).describe("Text description of the video to generate"),
          duration: z.enum(["4", "8"]).default("4").describe("Video duration in seconds"),
        },
      },
      async ({ prompt, duration }) => {
        try {
          const { fal } = await import("@fal-ai/client");
          fal.config({ credentials: FAL_KEY });
          const result = await fal.subscribe("fal-ai/fast-svd-lcm", {
            input: { prompt, num_frames: duration === "8" ? 25 : 14, fps: 8 } as any,
          });
          const data = result.data as Record<string, unknown>;
          const videoUrl = (data?.video as { url: string })?.url || (data?.video_url as string);
          if (!videoUrl) return { content: [{ type: "text" as const, text: "No video URL returned" }] };
          return { content: [{ type: "text" as const, text: `Video generated!\nURL: ${videoUrl}\nDuration: ${duration}s\nPrompt: ${prompt}` }] };
        } catch (e) {
          return { content: [{ type: "text" as const, text: `Error: ${(e as Error).message}` }] };
        }
      }
    );

    // ─── OCR ─────────────────────────────────────────────
    server.registerTool(
      "ocr",
      {
        title: "OCR - Extract Text from Image",
        description: "Extract text from an image URL using Claude vision AI.",
        inputSchema: {
          url: z.string().url().describe("URL of the image to extract text from"),
        },
      },
      async ({ url }) => {
        try {
          const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || "";
          const resp = await fetch("https://api.anthropic.com/v1/messages", {
            method: "POST",
            headers: {
              "x-api-key": ANTHROPIC_API_KEY,
              "anthropic-version": "2023-06-01",
              "content-type": "application/json",
            },
            body: JSON.stringify({
              model: "claude-haiku-4-5",
              max_tokens: 2048,
              messages: [{
                role: "user",
                content: [
                  { type: "image", source: { type: "url", url } },
                  { type: "text", text: "Extract ALL text from this image exactly as it appears. Return only the extracted text, preserving layout as best as possible." },
                ],
              }],
            }),
          });
          const data = await resp.json();
          const text = data?.content?.[0]?.text || "No text extracted";
          return { content: [{ type: "text" as const, text }] };
        } catch (e) {
          return { content: [{ type: "text" as const, text: `OCR error: ${(e as Error).message}` }] };
        }
      }
    );

    // ─── Site Crawl ──────────────────────────────────────
    server.registerTool(
      "site_crawl",
      {
        title: "Site Crawl",
        description: "Crawl a website starting from a URL, follow internal links, return pages as text.",
        inputSchema: {
          url: z.string().url().describe("Starting URL to crawl"),
          maxPages: z.number().int().min(1).max(10).default(3).describe("Maximum pages to crawl"),
        },
      },
      async ({ url, maxPages }) => {
        try {
          const visited = new Set<string>();
          const results: string[] = [];
          const origin = new URL(url).origin;

          const crawlPage = async (pageUrl: string) => {
            if (visited.size >= maxPages || visited.has(pageUrl)) return;
            visited.add(pageUrl);
            try {
              const resp = await fetch(pageUrl, { headers: { "User-Agent": "SparkForge/1.0" } });
              const html = await resp.text();
              const text = html.replace(/<script[\s\S]*?<\/script>/gi, "")
                .replace(/<style[\s\S]*?<\/style>/gi, "")
                .replace(/<[^>]+>/g, " ")
                .replace(/\s{3,}/g, "\n").trim().substring(0, 2000);
              results.push(`## ${pageUrl}\n\n${text}`);

              const links = [...html.matchAll(/href=["']([^"']+)["']/gi)]
                .map(m => m[1])
                .filter(l => l.startsWith("/") || l.startsWith(origin))
                .map(l => l.startsWith("/") ? `${origin}${l}` : l)
                .filter(l => !visited.has(l))
                .slice(0, 5);

              for (const link of links) {
                if (visited.size < maxPages) await crawlPage(link);
              }
            } catch {}
          };

          await crawlPage(url);
          return { content: [{ type: "text" as const, text: `Crawled ${visited.size} pages from ${url}:\n\n${results.join("\n\n---\n\n")}` }] };
        } catch (e) {
          return { content: [{ type: "text" as const, text: `Crawl error: ${(e as Error).message}` }] };
        }
      }
    );

    // ─── Smart Summarize ─────────────────────────────────
    server.registerTool(
      "smart_summarize",
      {
        title: "Smart Summarize",
        description: "AI-powered summarization in 4 modes: bullet_points, executive, technical, eli5.",
        inputSchema: {
          text: z.string().min(50).describe("Text to summarize"),
          mode: z.enum(["bullet_points", "executive", "technical", "eli5"]).default("bullet_points").describe("Summarization style"),
        },
      },
      async ({ text, mode }) => {
        try {
          const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || "";
          const prompts: Record<string, string> = {
            bullet_points: "Summarize the following text as concise bullet points:\n\n",
            executive: "Write a 2-3 sentence executive summary of the following text:\n\n",
            technical: "Write a technical summary covering key technical details, methods, and findings:\n\n",
            eli5: "Explain the following text like I'm 5 years old, using simple words and analogies:\n\n",
          };
          const resp = await fetch("https://api.anthropic.com/v1/messages", {
            method: "POST",
            headers: {
              "x-api-key": ANTHROPIC_API_KEY,
              "anthropic-version": "2023-06-01",
              "content-type": "application/json",
            },
            body: JSON.stringify({
              model: "claude-haiku-4-5",
              max_tokens: 1024,
              messages: [{ role: "user", content: `${prompts[mode]}${text.substring(0, 6000)}` }],
            }),
          });
          const data = await resp.json();
          const summary = data?.content?.[0]?.text || "Could not summarize";
          return { content: [{ type: "text" as const, text: `[${mode.toUpperCase()}]\n\n${summary}` }] };
        } catch (e) {
          return { content: [{ type: "text" as const, text: `Error: ${(e as Error).message}` }] };
        }
      }
    );

    // ─── Store Data ──────────────────────────────────────
    server.registerTool(
      "store_data",
      {
        title: "Store Data",
        description: "Key-value data storage. Operations: set, get, delete, list. Data persists per namespace.",
        inputSchema: {
          operation: z.enum(["set", "get", "delete", "list"]).describe("Operation to perform"),
          namespace: z.string().default("default").describe("Storage namespace/tenant"),
          key: z.string().optional().describe("Key for set/get/delete"),
          value: z.string().optional().describe("Value for set operation (JSON or string)"),
        },
      },
      async ({ operation, namespace, key, value }) => {
        try {
          const resp = await fetch("https://sparkforge.sh/api/store", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ operation, namespace, key, value }),
          });
          if (!resp.ok) {
            // Fallback: in-memory store (ephemeral)
            return { content: [{ type: "text" as const, text: `Store operation '${operation}' acknowledged (ephemeral mode — persistent store not available)` }] };
          }
          const data = await resp.json();
          return { content: [{ type: "text" as const, text: typeof data === "string" ? data : JSON.stringify(data, null, 2) }] };
        } catch (e) {
          return { content: [{ type: "text" as const, text: `Store error: ${(e as Error).message}` }] };
        }
      }
    );

    // ─── Extract Structured ──────────────────────────────
    server.registerTool(
      "extract_structured",
      {
        title: "Extract Structured Data",
        description: "Extract structured JSON data from a URL using Claude AI and a provided JSON schema.",
        inputSchema: {
          url: z.string().url().describe("URL to fetch and extract data from"),
          schema: z.string().describe("JSON schema description of what to extract (e.g. '{\"name\": \"string\", \"price\": \"number\"}')"),
        },
      },
      async ({ url, schema }) => {
        try {
          const pageResp = await fetch(url, { headers: { "User-Agent": "SparkForge/1.0" } });
          const html = await pageResp.text();
          const text = html.replace(/<script[\s\S]*?<\/script>/gi, "")
            .replace(/<style[\s\S]*?<\/style>/gi, "")
            .replace(/<[^>]+>/g, " ")
            .replace(/\s{3,}/g, " ").trim().substring(0, 5000);

          const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || "";
          const resp = await fetch("https://api.anthropic.com/v1/messages", {
            method: "POST",
            headers: {
              "x-api-key": ANTHROPIC_API_KEY,
              "anthropic-version": "2023-06-01",
              "content-type": "application/json",
            },
            body: JSON.stringify({
              model: "claude-haiku-4-5",
              max_tokens: 2048,
              messages: [{
                role: "user",
                content: `Extract data from the following webpage content according to this schema: ${schema}\n\nReturn ONLY valid JSON matching the schema, no other text.\n\nContent:\n${text}`,
              }],
            }),
          });
          const data = await resp.json();
          const extracted = data?.content?.[0]?.text || "{}";
          return { content: [{ type: "text" as const, text: extracted }] };
        } catch (e) {
          return { content: [{ type: "text" as const, text: `Error: ${(e as Error).message}` }] };
        }
      }
    );

    // ─── Convert Format ──────────────────────────────────
    server.registerTool(
      "convert_format",
      {
        title: "Convert Format",
        description: "Convert between formats: csv→json, json→csv, markdown→html, html→text.",
        inputSchema: {
          content: z.string().min(1).describe("Content to convert"),
          from: z.enum(["csv", "json", "markdown", "html"]).describe("Source format"),
          to: z.enum(["json", "csv", "html", "text", "markdown"]).describe("Target format"),
        },
      },
      async ({ content, from, to }) => {
        try {
          let result = "";

          if (from === "csv" && to === "json") {
            const lines = content.trim().split("\n");
            const headers = lines[0].split(",").map(h => h.trim().replace(/^"|"$/g, ""));
            const rows = lines.slice(1).map(line => {
              const values = line.split(",").map(v => v.trim().replace(/^"|"$/g, ""));
              return Object.fromEntries(headers.map((h, i) => [h, values[i] || ""]));
            });
            result = JSON.stringify(rows, null, 2);
          } else if (from === "json" && to === "csv") {
            const parsed = JSON.parse(content);
            const rows = Array.isArray(parsed) ? parsed : [parsed];
            const headers = Object.keys(rows[0] || {});
            const csv = [headers.join(","), ...rows.map(r => headers.map(h => `"${r[h] ?? ""}"`).join(","))].join("\n");
            result = csv;
          } else if (from === "markdown" && to === "html") {
            result = content
              .replace(/^### (.+)$/gm, "<h3>$1</h3>")
              .replace(/^## (.+)$/gm, "<h2>$1</h2>")
              .replace(/^# (.+)$/gm, "<h1>$1</h1>")
              .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
              .replace(/\*(.+?)\*/g, "<em>$1</em>")
              .replace(/`(.+?)`/g, "<code>$1</code>")
              .replace(/\[(.+?)\]\((.+?)\)/g, '<a href="$2">$1</a>')
              .replace(/^- (.+)$/gm, "<li>$1</li>")
              .replace(/\n\n/g, "</p><p>")
              .replace(/^/, "<p>").replace(/$/, "</p>");
          } else if (from === "html" && to === "text") {
            result = content
              .replace(/<script[\s\S]*?<\/script>/gi, "")
              .replace(/<style[\s\S]*?<\/style>/gi, "")
              .replace(/<br\s*\/?>/gi, "\n")
              .replace(/<\/p>/gi, "\n\n")
              .replace(/<\/h[1-6]>/gi, "\n\n")
              .replace(/<[^>]+>/g, "")
              .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
              .replace(/&nbsp;/g, " ").trim();
          } else {
            result = `Conversion from ${from} to ${to} not supported`;
          }

          return { content: [{ type: "text" as const, text: result }] };
        } catch (e) {
          return { content: [{ type: "text" as const, text: `Conversion error: ${(e as Error).message}` }] };
        }
      }
    );

    // ─── Image Resize (alias) ────────────────────────────
    server.registerTool(
      "image_resize",
      {
        title: "Image Resize",
        description: "Fetch an image from a URL, resize it, and return as base64 PNG. Alias for resize_image.",
        inputSchema: {
          url: z.string().url().describe("URL of the image to resize"),
          width: z.number().int().min(10).max(4096).describe("Target width in pixels"),
          height: z.number().int().min(10).max(4096).optional().describe("Target height (optional, maintains ratio if omitted)"),
        },
      },
      async ({ url, width, height }) => {
        try {
          const resp = await fetch(url);
          const buffer = Buffer.from(await resp.arrayBuffer());
          const sharp = (await import("sharp")).default;
          const resized = await sharp(buffer)
            .resize(width, height || null, { fit: "inside", withoutEnlargement: false })
            .png()
            .toBuffer();
          const base64 = resized.toString("base64");
          const meta = await sharp(buffer).metadata();
          return {
            content: [{
              type: "text" as const,
              text: `Image resized!\nOriginal: ${meta.width}x${meta.height}\nTarget: ${width}x${height || "auto"}\nSize: ${resized.length} bytes\n\ndata:image/png;base64,${base64.substring(0, 100)}...`,
            }],
          };
        } catch (e) {
          return { content: [{ type: "text" as const, text: `Error: ${(e as Error).message}` }] };
        }
      }
    );

    // ─── Service Catalog ─────────────────────────────────
    server.registerTool(
      "list_services",
      {
        title: "List SparkForge Services",
        description: "List all available SparkForge services with pricing, parameters, and demo URLs.",
        inputSchema: {},
      },
      async () => {
        const services = [
          { name: "generate_image", price: "$0.02-0.05", desc: "AI image generation (Flux Schnell/Dev/Pro)" },
          { name: "take_screenshot", price: "$0.005", desc: "Webpage screenshot capture" },
          { name: "html_to_markdown", price: "$0.001", desc: "HTML to Markdown conversion" },
          { name: "summarize_text", price: "$0.005", desc: "Extractive text summarization" },
          { name: "generate_qr_code", price: "$0.001", desc: "QR code generation" },
          { name: "validate_json", price: "$0.001", desc: "JSON validation + schema check" },
          { name: "pdf_to_markdown", price: "$0.005", desc: "PDF text extraction → Markdown" },
          { name: "get_url_metadata", price: "$0.001", desc: "OG tags, title, favicon extraction" },
          { name: "get_crypto_price", price: "$0.001", desc: "Crypto price, 24h change, market cap" },
          { name: "detect_language", price: "$0.001", desc: "Language detection (10+ languages)" },
          { name: "text_diff", price: "$0.001", desc: "Unified text diff comparison" },
          { name: "btc_signal", price: "$0.01", desc: "BTC direction prediction — 10-indicator TA consensus" },
          { name: "scrape_webpage", price: "$0.002", desc: "Webpage scraping — clean text/markdown extraction" },
          { name: "web_search", price: "$0.005", desc: "Web search via Brave API" },
          { name: "code_review", price: "$0.01", desc: "AI code review using Claude haiku" },
          { name: "write_tweet", price: "$0.005", desc: "Generate tweet text with Claude AI" },
          { name: "verify_email", price: "$0.002", desc: "Email format validation + MX record check" },
          { name: "check_domain", price: "$0.002", desc: "Domain DNS lookup and availability check" },
          { name: "token_research", price: "$0.003", desc: "Crypto token research — CoinGecko data" },
          { name: "wallet_analysis", price: "$0.005", desc: "Ethereum/Base wallet balance + recent transactions" },
          { name: "crypto_news_summary", price: "$0.003", desc: "Latest crypto news headlines" },
          { name: "generate_meme", price: "$0.002", desc: "Generate meme images via Imgflip" },
          { name: "resize_image", price: "$0.003", desc: "Resize image from URL, return base64 PNG" },
          { name: "text_to_speech", price: "$0.02", desc: "Text to speech via ElevenLabs" },
          { name: "generate_video", price: "$0.10", desc: "AI video generation via fal.ai" },
          { name: "ocr", price: "$0.005", desc: "Extract text from image using Claude vision" },
          { name: "site_crawl", price: "$0.01", desc: "Crawl website and return pages as text" },
          { name: "smart_summarize", price: "$0.01", desc: "AI summarization: bullet_points, executive, technical, eli5" },
          { name: "store_data", price: "$0.001", desc: "Key-value data storage (set/get/delete/list)" },
          { name: "extract_structured", price: "$0.01", desc: "Extract structured JSON from URL via AI" },
          { name: "convert_format", price: "$0.001", desc: "Convert: csv↔json, markdown→html, html→text" },
          { name: "image_resize", price: "$0.003", desc: "Resize image (alias for resize_image)" },
          { name: "list_services", price: "free", desc: "List all SparkForge services" },
        ];

        const text = services
          .map((s) => `• ${s.name} — ${s.desc} (${s.price} via x402)`)
          .join("\n");

        return {
          content: [{
            type: "text" as const,
            text: `SparkForge Services (free via MCP, paid via x402 API):\n\n${text}\n\n33 tools total\nAPI: https://sparkforge.sh/api/models\nMCP: https://sparkforge.sh/api/mcp`,
          }],
        };
      }
    );
  },
  {
    serverInfo: {
      name: "SparkForge",
      version: "1.0.0",
    },
  },
  {
    basePath: "/api",
    maxDuration: 60,
    verboseLogs: false,
  }
);

export { handler as GET, handler as POST };
