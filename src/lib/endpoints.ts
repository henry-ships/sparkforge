export interface EndpointParam {
  name: string;
  type: string;
  required: boolean;
  description: string;
  default?: string;
}

export interface EndpointDef {
  slug: string;
  method: string;
  path: string;
  name: string;
  category: string;
  categoryEmoji: string;
  description: string;
  longDescription: string;
  price: string;
  priceNote?: string;
  params: EndpointParam[];
  responseFields: { name: string; type: string; description: string }[];
  curlExample: string;
  pythonExample: string;
  tsExample: string;
  responseExample: string;
}

export const CATEGORIES = [
  { key: "creative", label: "Creative", emoji: "🎨" },
  { key: "trading", label: "Trading & Crypto", emoji: "📊" },
  { key: "documents", label: "Documents", emoji: "📄" },
  { key: "web", label: "Web", emoji: "🌐" },
  { key: "developer", label: "Developer", emoji: "🛠️" },
];

export const ENDPOINTS: EndpointDef[] = [
  // ─── CREATIVE ────────────────────────────────────────────
  {
    slug: "generate",
    method: "POST",
    path: "/api/generate",
    name: "AI Image Generation",
    category: "creative",
    categoryEmoji: "🎨",
    description: "Generate images via Flux models (Schnell, Dev, Pro) powered by fal.ai.",
    longDescription: "Generate high-quality AI images from text prompts using Flux models (Schnell, Dev, Pro) via fal.ai. Choose your model based on speed vs quality tradeoff. Schnell is fastest and cheapest; Pro is highest quality.",
    price: "$0.02–$0.05",
    priceNote: "flux-schnell: $0.02 | flux-dev: $0.03 | flux-pro: $0.05",
    params: [
      { name: "prompt", type: "string", required: true, description: "Text description of the image to generate (max 2000 chars)" },
      { name: "model", type: "string", required: false, description: "Model to use", default: "flux-schnell" },
      { name: "width", type: "number", required: false, description: "Image width in pixels (256–4096)", default: "1024" },
      { name: "height", type: "number", required: false, description: "Image height in pixels (256–4096)", default: "1024" },
    ],
    responseFields: [
      { name: "image_url", type: "string", description: "CDN URL of the generated image" },
      { name: "model", type: "string", description: "Model used for generation" },
      { name: "seed", type: "number", description: "Seed used for reproducibility" },
      { name: "price", type: "string", description: "Price charged for this request" },
    ],
    curlExample: `curl -X POST https://sparkforge.sh/api/generate \\
  -H "Content-Type: application/json" \\
  -H "X-PAYMENT: <x402-payment-token>" \\
  -d '{
    "prompt": "A neon-lit cyberpunk city at night, rain reflections",
    "model": "flux-schnell",
    "width": 1024,
    "height": 1024
  }'`,
    pythonExample: `import requests

response = requests.post(
    "https://sparkforge.sh/api/generate",
    headers={
        "Content-Type": "application/json",
        "X-PAYMENT": "<x402-payment-token>"
    },
    json={
        "prompt": "A neon-lit cyberpunk city at night, rain reflections",
        "model": "flux-schnell",
        "width": 1024,
        "height": 1024
    }
)

data = response.json()
print(data["image_url"])  # → CDN URL of generated image`,
    tsExample: `import { wrapFetchWithPayment } from "@x402/fetch";

const fetch402 = wrapFetchWithPayment(fetch, wallet);

const res = await fetch402("https://sparkforge.sh/api/generate", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    prompt: "A neon-lit cyberpunk city at night, rain reflections",
    model: "flux-schnell",
    width: 1024,
    height: 1024,
  }),
});

const { image_url, model, seed } = await res.json();`,
    responseExample: `{
  "image_url": "https://fal.media/files/abc123/generated.jpg",
  "model": "flux-schnell",
  "seed": 42069,
  "price": "$0.02"
}`,
  },
  {
    slug: "image-resize",
    method: "POST",
    path: "/api/image-resize",
    name: "Image Resize & Convert",
    category: "creative",
    categoryEmoji: "🎨",
    description: "Resize, crop, convert format, and optimize images. Supports JPEG, PNG, WebP, AVIF.",
    longDescription: "Resize, crop, and convert images using Sharp. Supports output formats including JPEG, PNG, WebP, and AVIF. Great for thumbnail generation, format conversion, and image optimization pipelines.",
    price: "$0.002",
    params: [
      { name: "url", type: "string", required: true, description: "URL of the source image to resize" },
      { name: "width", type: "number", required: false, description: "Target width in pixels" },
      { name: "height", type: "number", required: false, description: "Target height in pixels" },
      { name: "format", type: "string", required: false, description: "Output format: jpeg, png, webp, avif", default: "jpeg" },
    ],
    responseFields: [
      { name: "url", type: "string", description: "URL of the resized image" },
      { name: "width", type: "number", description: "Final image width" },
      { name: "height", type: "number", description: "Final image height" },
      { name: "format", type: "string", description: "Output format" },
      { name: "size_bytes", type: "number", description: "File size in bytes" },
    ],
    curlExample: `curl -X POST https://sparkforge.sh/api/image-resize \\
  -H "Content-Type: application/json" \\
  -H "X-PAYMENT: <x402-payment-token>" \\
  -d '{
    "url": "https://example.com/photo.jpg",
    "width": 800,
    "height": 600,
    "format": "webp"
  }'`,
    pythonExample: `import requests

response = requests.post(
    "https://sparkforge.sh/api/image-resize",
    headers={"Content-Type": "application/json", "X-PAYMENT": "<token>"},
    json={"url": "https://example.com/photo.jpg", "width": 800, "format": "webp"}
)

data = response.json()
print(data["url"], data["size_bytes"])`,
    tsExample: `const res = await fetch402("https://sparkforge.sh/api/image-resize", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    url: "https://example.com/photo.jpg",
    width: 800,
    format: "webp",
  }),
});

const { url, width, height, size_bytes } = await res.json();`,
    responseExample: `{
  "url": "https://cdn.sparkforge.sh/resized/abc123.webp",
  "width": 800,
  "height": 533,
  "format": "webp",
  "size_bytes": 45210
}`,
  },
  {
    slug: "meme",
    method: "POST",
    path: "/api/meme",
    name: "Meme Generator",
    category: "creative",
    categoryEmoji: "🎨",
    description: "Generate memes with top/bottom text overlay on templates or custom images.",
    longDescription: "Create memes by overlaying text on popular meme templates or custom images. Supports top and bottom text with classic Impact font styling. Choose from built-in templates or supply your own image URL.",
    price: "$0.03",
    params: [
      { name: "topText", type: "string", required: false, description: "Text to display at the top of the meme" },
      { name: "bottomText", type: "string", required: false, description: "Text to display at the bottom of the meme" },
      { name: "template", type: "string", required: false, description: "Built-in template name (e.g. drake, distracted-boyfriend)" },
      { name: "imageUrl", type: "string", required: false, description: "Custom image URL to use as the meme base" },
    ],
    responseFields: [
      { name: "url", type: "string", description: "URL of the generated meme image" },
      { name: "template", type: "string", description: "Template used" },
    ],
    curlExample: `curl -X POST https://sparkforge.sh/api/meme \\
  -H "Content-Type: application/json" \\
  -H "X-PAYMENT: <x402-payment-token>" \\
  -d '{
    "topText": "When you deploy on Friday",
    "bottomText": "And it works",
    "template": "drake"
  }'`,
    pythonExample: `import requests

response = requests.post(
    "https://sparkforge.sh/api/meme",
    headers={"Content-Type": "application/json", "X-PAYMENT": "<token>"},
    json={"topText": "When you deploy on Friday", "bottomText": "And it works", "template": "drake"}
)

data = response.json()
print(data["url"])`,
    tsExample: `const res = await fetch402("https://sparkforge.sh/api/meme", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    topText: "When you deploy on Friday",
    bottomText: "And it works",
    template: "drake",
  }),
});

const { url } = await res.json();`,
    responseExample: `{
  "url": "https://cdn.sparkforge.sh/memes/abc123.jpg",
  "template": "drake"
}`,
  },
  {
    slug: "video",
    method: "POST",
    path: "/api/video",
    name: "AI Video Generation",
    category: "creative",
    categoryEmoji: "🎨",
    description: "Generate short AI videos from text prompts via fal.ai video models.",
    longDescription: "Generate short AI videos from text prompts using fal.ai video generation models. Ideal for creating dynamic visual content, animations, and short clips for social media or product demos.",
    price: "$0.10",
    params: [
      { name: "prompt", type: "string", required: true, description: "Text description of the video to generate" },
      { name: "duration", type: "number", required: false, description: "Duration in seconds (2–10)", default: "4" },
    ],
    responseFields: [
      { name: "video_url", type: "string", description: "CDN URL of the generated video" },
      { name: "duration", type: "number", description: "Video duration in seconds" },
    ],
    curlExample: `curl -X POST https://sparkforge.sh/api/video \\
  -H "Content-Type: application/json" \\
  -H "X-PAYMENT: <x402-payment-token>" \\
  -d '{
    "prompt": "A golden sunset over ocean waves, cinematic",
    "duration": 4
  }'`,
    pythonExample: `import requests

response = requests.post(
    "https://sparkforge.sh/api/video",
    headers={"Content-Type": "application/json", "X-PAYMENT": "<token>"},
    json={"prompt": "A golden sunset over ocean waves, cinematic", "duration": 4}
)

data = response.json()
print(data["video_url"])`,
    tsExample: `const res = await fetch402("https://sparkforge.sh/api/video", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    prompt: "A golden sunset over ocean waves, cinematic",
    duration: 4,
  }),
});

const { video_url, duration } = await res.json();`,
    responseExample: `{
  "video_url": "https://fal.media/files/abc123/video.mp4",
  "duration": 4
}`,
  },
  {
    slug: "tts",
    method: "POST",
    path: "/api/tts",
    name: "Text-to-Speech",
    category: "creative",
    categoryEmoji: "🎨",
    description: "Convert text to speech audio via ElevenLabs. Choose from multiple voices.",
    longDescription: "Convert text to natural-sounding speech using ElevenLabs. Choose from multiple voices including different accents and styles. Returns an audio file URL in MP3 format.",
    price: "$0.05",
    params: [
      { name: "text", type: "string", required: true, description: "Text to convert to speech (max 5000 chars)" },
      { name: "voice", type: "string", required: false, description: "Voice ID or name (e.g. Rachel, Josh, Bella)", default: "Rachel" },
    ],
    responseFields: [
      { name: "audio_url", type: "string", description: "CDN URL of the generated audio file (MP3)" },
      { name: "voice", type: "string", description: "Voice used for generation" },
      { name: "duration_seconds", type: "number", description: "Approximate duration of the audio" },
    ],
    curlExample: `curl -X POST https://sparkforge.sh/api/tts \\
  -H "Content-Type: application/json" \\
  -H "X-PAYMENT: <x402-payment-token>" \\
  -d '{
    "text": "Hello! Welcome to SparkForge, the API network for AI agents.",
    "voice": "Rachel"
  }'`,
    pythonExample: `import requests

response = requests.post(
    "https://sparkforge.sh/api/tts",
    headers={"Content-Type": "application/json", "X-PAYMENT": "<token>"},
    json={"text": "Hello! Welcome to SparkForge.", "voice": "Rachel"}
)

data = response.json()
print(data["audio_url"])`,
    tsExample: `const res = await fetch402("https://sparkforge.sh/api/tts", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    text: "Hello! Welcome to SparkForge.",
    voice: "Rachel",
  }),
});

const { audio_url, duration_seconds } = await res.json();`,
    responseExample: `{
  "audio_url": "https://cdn.sparkforge.sh/audio/abc123.mp3",
  "voice": "Rachel",
  "duration_seconds": 3.2
}`,
  },

  // ─── TRADING & CRYPTO ─────────────────────────────────────
  {
    slug: "btc-signal",
    method: "POST",
    path: "/api/btc-signal",
    name: "BTC Trading Signal",
    category: "trading",
    categoryEmoji: "📊",
    description: "10-indicator BTC technical analysis. Returns direction (up/down/neutral) with confidence score.",
    longDescription: "Composite BTC directional signal using 8 indicators from Binance and OKX derivatives: taker flow, open interest direction, funding rate, CVD divergence, mean reversion, long/short ratio, RSI extremes, and EMA trend. 57–64% accuracy on 5-candle lookahead (walk-forward validated).",
    price: "$0.01",
    params: [
      { name: "timeframe", type: "string", required: false, description: "Candle timeframe: 1m, 3m, 5m, 15m, 30m, 1h", default: "5m" },
    ],
    responseFields: [
      { name: "direction", type: "string", description: "Signal direction: up | down | neutral" },
      { name: "confidence", type: "number", description: "Confidence score 0.5–0.85" },
      { name: "price", type: "number", description: "Current BTC price (USDT)" },
      { name: "score", type: "number", description: "Raw composite score (positive = bullish)" },
      { name: "signals_fired", type: "number", description: "Number of indicators that fired" },
      { name: "indicators", type: "object", description: "Per-indicator values and signals" },
      { name: "meta", type: "object", description: "Data sources, method, disclaimer" },
    ],
    curlExample: `curl -X POST https://sparkforge.sh/api/btc-signal \\
  -H "Content-Type: application/json" \\
  -H "X-PAYMENT: <x402-payment-token>" \\
  -d '{"timeframe": "5m"}'`,
    pythonExample: `import requests

response = requests.post(
    "https://sparkforge.sh/api/btc-signal",
    headers={"Content-Type": "application/json", "X-PAYMENT": "<token>"},
    json={"timeframe": "5m"}
)

data = response.json()
print(f"{data['direction']} ({data['confidence']:.0%} confidence) @ \${data['price']:,.0f}")`,
    tsExample: `const res = await fetch402("https://sparkforge.sh/api/btc-signal", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ timeframe: "5m" }),
});

const { direction, confidence, price, indicators } = await res.json();
console.log(\`\${direction} at $\${price} (\${(confidence * 100).toFixed(0)}% confidence)\`);`,
    responseExample: `{
  "direction": "up",
  "confidence": 0.68,
  "price": 84521.30,
  "timeframe": "5m",
  "lookahead": "5 candles (~25 min)",
  "score": 5.7,
  "signals_fired": 4,
  "indicators": {
    "taker_flow": { "value": 0.623, "signal": "strong_buying" },
    "oi_direction": { "value": "0.18%", "signal": "new_longs_winning" },
    "funding_rate": { "value": "1.2%", "signal": "neutral" },
    "rsi_14": { "value": 58.3, "signal": "neutral" },
    "ema_trend": { "value": "bullish", "signal": "ema9_above_21" }
  },
  "meta": {
    "backtest_accuracy": "57-64%",
    "disclaimer": "Not financial advice."
  }
}`,
  },
  {
    slug: "crypto-price",
    method: "POST",
    path: "/api/crypto-price",
    name: "Crypto Price",
    category: "trading",
    categoryEmoji: "📊",
    description: "Real-time crypto prices, 24h change, and market cap via CoinGecko.",
    longDescription: "Fetch real-time cryptocurrency prices, 24-hour price change, and market capitalization data from CoinGecko. Supports any coin ID or ticker symbol.",
    price: "$0.001",
    params: [
      { name: "symbol", type: "string", required: true, description: "Coin symbol or CoinGecko ID (e.g. BTC, ETH, bitcoin, solana)" },
    ],
    responseFields: [
      { name: "symbol", type: "string", description: "Coin symbol" },
      { name: "name", type: "string", description: "Full coin name" },
      { name: "price_usd", type: "number", description: "Current price in USD" },
      { name: "change_24h", type: "number", description: "24-hour price change percentage" },
      { name: "market_cap", type: "number", description: "Market capitalization in USD" },
      { name: "volume_24h", type: "number", description: "24-hour trading volume in USD" },
    ],
    curlExample: `curl -X POST https://sparkforge.sh/api/crypto-price \\
  -H "Content-Type: application/json" \\
  -H "X-PAYMENT: <x402-payment-token>" \\
  -d '{"symbol": "BTC"}'`,
    pythonExample: `import requests

response = requests.post(
    "https://sparkforge.sh/api/crypto-price",
    headers={"Content-Type": "application/json", "X-PAYMENT": "<token>"},
    json={"symbol": "ETH"}
)

data = response.json()
print(f"\${data['price_usd']:,.2f} ({data['change_24h']:+.1f}%)")`,
    tsExample: `const res = await fetch402("https://sparkforge.sh/api/crypto-price", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ symbol: "BTC" }),
});

const { price_usd, change_24h, market_cap } = await res.json();`,
    responseExample: `{
  "symbol": "BTC",
  "name": "Bitcoin",
  "price_usd": 84521.30,
  "change_24h": 2.34,
  "market_cap": 1673000000000,
  "volume_24h": 28400000000
}`,
  },
  {
    slug: "token-research",
    method: "POST",
    path: "/api/token-research",
    name: "Token Research Report",
    category: "trading",
    categoryEmoji: "📊",
    description: "AI-generated token research report with fundamentals, sentiment, and risk assessment.",
    longDescription: "Generate a comprehensive AI research report for any cryptocurrency token. Includes fundamental analysis, on-chain metrics, social sentiment, risk assessment, and investment thesis. Supports tokens on Ethereum, Base, Solana, and other major chains.",
    price: "$0.10",
    params: [
      { name: "token", type: "string", required: true, description: "Token symbol or contract address (e.g. PEPE, 0x123...)" },
      { name: "chain", type: "string", required: false, description: "Blockchain network: ethereum, base, solana, polygon", default: "ethereum" },
    ],
    responseFields: [
      { name: "token", type: "string", description: "Token identifier" },
      { name: "summary", type: "string", description: "Executive summary of the token" },
      { name: "fundamentals", type: "object", description: "Key fundamental metrics" },
      { name: "sentiment", type: "string", description: "Market sentiment: bullish | neutral | bearish" },
      { name: "risk_level", type: "string", description: "Risk assessment: low | medium | high | extreme" },
      { name: "report", type: "string", description: "Full research report in Markdown" },
    ],
    curlExample: `curl -X POST https://sparkforge.sh/api/token-research \\
  -H "Content-Type: application/json" \\
  -H "X-PAYMENT: <x402-payment-token>" \\
  -d '{
    "token": "PEPE",
    "chain": "ethereum"
  }'`,
    pythonExample: `import requests

response = requests.post(
    "https://sparkforge.sh/api/token-research",
    headers={"Content-Type": "application/json", "X-PAYMENT": "<token>"},
    json={"token": "PEPE", "chain": "ethereum"}
)

data = response.json()
print(data["summary"])
print(f"Sentiment: {data['sentiment']} | Risk: {data['risk_level']}")`,
    tsExample: `const res = await fetch402("https://sparkforge.sh/api/token-research", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ token: "PEPE", chain: "ethereum" }),
});

const { summary, sentiment, risk_level, report } = await res.json();`,
    responseExample: `{
  "token": "PEPE",
  "chain": "ethereum",
  "summary": "PEPE is a meme token based on the Pepe the Frog meme...",
  "sentiment": "neutral",
  "risk_level": "high",
  "fundamentals": {
    "market_cap": "4.2B",
    "holders": "320000",
    "liquidity": "high"
  },
  "report": "# PEPE Token Research\\n\\n## Overview\\n..."
}`,
  },
  {
    slug: "wallet-analysis",
    method: "POST",
    path: "/api/wallet-analysis",
    name: "Wallet Analysis",
    category: "trading",
    categoryEmoji: "📊",
    description: "Analyze a crypto wallet: holdings, transaction history, PnL, and risk profile.",
    longDescription: "Analyze any crypto wallet address to get a comprehensive overview of holdings, transaction history, realized/unrealized PnL, DeFi positions, and risk profile. Supports Ethereum, Base, Solana, and Polygon wallets.",
    price: "$0.05",
    params: [
      { name: "address", type: "string", required: true, description: "Wallet address (0x... for EVM, base58 for Solana)" },
      { name: "chain", type: "string", required: false, description: "Blockchain: ethereum, base, solana, polygon", default: "ethereum" },
    ],
    responseFields: [
      { name: "address", type: "string", description: "Wallet address" },
      { name: "chain", type: "string", description: "Blockchain network" },
      { name: "balance_usd", type: "number", description: "Total portfolio value in USD" },
      { name: "tokens", type: "array", description: "List of token holdings with values" },
      { name: "risk_profile", type: "string", description: "Risk profile: conservative | moderate | aggressive | degen" },
      { name: "pnl_30d", type: "number", description: "30-day realized PnL in USD" },
    ],
    curlExample: `curl -X POST https://sparkforge.sh/api/wallet-analysis \\
  -H "Content-Type: application/json" \\
  -H "X-PAYMENT: <x402-payment-token>" \\
  -d '{
    "address": "0x6dC88e65c36c256ed6937f83c4b22CBbBE1894FD",
    "chain": "ethereum"
  }'`,
    pythonExample: `import requests

response = requests.post(
    "https://sparkforge.sh/api/wallet-analysis",
    headers={"Content-Type": "application/json", "X-PAYMENT": "<token>"},
    json={"address": "0x6dC88e65c36c256ed6937f83c4b22CBbBE1894FD", "chain": "ethereum"}
)

data = response.json()
print(f"Portfolio: \${data['balance_usd']:,.2f} | Risk: {data['risk_profile']}")`,
    tsExample: `const res = await fetch402("https://sparkforge.sh/api/wallet-analysis", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    address: "0x6dC88e65c36c256ed6937f83c4b22CBbBE1894FD",
    chain: "ethereum",
  }),
});

const { balance_usd, tokens, risk_profile } = await res.json();`,
    responseExample: `{
  "address": "0x6dC88e65c36c256ed6937f83c4b22CBbBE1894FD",
  "chain": "ethereum",
  "balance_usd": 12450.00,
  "tokens": [
    { "symbol": "ETH", "balance": "2.5", "value_usd": 8500 },
    { "symbol": "USDC", "balance": "3950", "value_usd": 3950 }
  ],
  "risk_profile": "moderate",
  "pnl_30d": 1240.50
}`,
  },

  // ─── DOCUMENTS ────────────────────────────────────────────
  {
    slug: "pdf-to-markdown",
    method: "POST",
    path: "/api/pdf-to-markdown",
    name: "PDF to Markdown",
    category: "documents",
    categoryEmoji: "📄",
    description: "Convert any PDF URL to clean Markdown text. Preserves headings, tables, and lists.",
    longDescription: "Extract and convert PDF content to clean Markdown format. Supports text extraction, heading detection, table preservation, and list formatting. Supply any publicly accessible PDF URL.",
    price: "$0.005",
    params: [
      { name: "url", type: "string", required: true, description: "Publicly accessible URL of the PDF file" },
    ],
    responseFields: [
      { name: "markdown", type: "string", description: "Extracted PDF content as Markdown" },
      { name: "pages", type: "number", description: "Number of pages in the PDF" },
      { name: "word_count", type: "number", description: "Approximate word count" },
    ],
    curlExample: `curl -X POST https://sparkforge.sh/api/pdf-to-markdown \\
  -H "Content-Type: application/json" \\
  -H "X-PAYMENT: <x402-payment-token>" \\
  -d '{"url": "https://example.com/document.pdf"}'`,
    pythonExample: `import requests

response = requests.post(
    "https://sparkforge.sh/api/pdf-to-markdown",
    headers={"Content-Type": "application/json", "X-PAYMENT": "<token>"},
    json={"url": "https://example.com/document.pdf"}
)

data = response.json()
print(f"Pages: {data['pages']}, Words: {data['word_count']}")
print(data["markdown"][:500])`,
    tsExample: `const res = await fetch402("https://sparkforge.sh/api/pdf-to-markdown", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ url: "https://example.com/document.pdf" }),
});

const { markdown, pages, word_count } = await res.json();`,
    responseExample: `{
  "markdown": "# Annual Report 2024\\n\\n## Executive Summary\\n\\nThis report covers...",
  "pages": 24,
  "word_count": 8432
}`,
  },
  {
    slug: "markdown",
    method: "POST",
    path: "/api/markdown",
    name: "HTML to Markdown",
    category: "documents",
    categoryEmoji: "📄",
    description: "Convert any webpage URL to clean Markdown. Strips navigation, ads, and boilerplate.",
    longDescription: "Convert any webpage to clean, readable Markdown. Intelligently strips navigation menus, ads, footers, and boilerplate to extract just the main content. Ideal for AI pipelines that need clean text from web pages.",
    price: "$0.001",
    params: [
      { name: "url", type: "string", required: true, description: "URL of the webpage to convert" },
    ],
    responseFields: [
      { name: "markdown", type: "string", description: "Webpage content as clean Markdown" },
      { name: "title", type: "string", description: "Page title" },
      { name: "word_count", type: "number", description: "Word count of extracted content" },
    ],
    curlExample: `curl -X POST https://sparkforge.sh/api/markdown \\
  -H "Content-Type: application/json" \\
  -H "X-PAYMENT: <x402-payment-token>" \\
  -d '{"url": "https://en.wikipedia.org/wiki/Bitcoin"}'`,
    pythonExample: `import requests

response = requests.post(
    "https://sparkforge.sh/api/markdown",
    headers={"Content-Type": "application/json", "X-PAYMENT": "<token>"},
    json={"url": "https://en.wikipedia.org/wiki/Bitcoin"}
)

data = response.json()
print(data["title"])
print(data["markdown"][:1000])`,
    tsExample: `const res = await fetch402("https://sparkforge.sh/api/markdown", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ url: "https://en.wikipedia.org/wiki/Bitcoin" }),
});

const { markdown, title, word_count } = await res.json();`,
    responseExample: `{
  "markdown": "# Bitcoin\\n\\nBitcoin is a decentralized digital currency...",
  "title": "Bitcoin - Wikipedia",
  "word_count": 12450
}`,
  },
  {
    slug: "summarize",
    method: "POST",
    path: "/api/summarize",
    name: "Text Summarizer",
    category: "documents",
    categoryEmoji: "📄",
    description: "Extractive text summarization. Returns key sentences that capture the main ideas.",
    longDescription: "Summarize long text using extractive summarization. Identifies and returns the most important sentences that capture the core meaning of the document. Optionally specify a target length.",
    price: "$0.005",
    params: [
      { name: "text", type: "string", required: true, description: "Text content to summarize" },
      { name: "maxLength", type: "number", required: false, description: "Maximum summary length in words", default: "200" },
    ],
    responseFields: [
      { name: "summary", type: "string", description: "Summarized text" },
      { name: "original_length", type: "number", description: "Word count of original text" },
      { name: "summary_length", type: "number", description: "Word count of summary" },
      { name: "compression_ratio", type: "number", description: "Ratio of summary to original length" },
    ],
    curlExample: `curl -X POST https://sparkforge.sh/api/summarize \\
  -H "Content-Type: application/json" \\
  -H "X-PAYMENT: <x402-payment-token>" \\
  -d '{
    "text": "Your long article or document text here...",
    "maxLength": 150
  }'`,
    pythonExample: `import requests

long_text = "Your very long article or document goes here..."

response = requests.post(
    "https://sparkforge.sh/api/summarize",
    headers={"Content-Type": "application/json", "X-PAYMENT": "<token>"},
    json={"text": long_text, "maxLength": 150}
)

data = response.json()
print(data["summary"])
print(f"Compression: {data['compression_ratio']:.1%}")`,
    tsExample: `const res = await fetch402("https://sparkforge.sh/api/summarize", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ text: longArticle, maxLength: 150 }),
});

const { summary, compression_ratio } = await res.json();`,
    responseExample: `{
  "summary": "Bitcoin is a decentralized digital currency that operates without a central authority. Created in 2009 by Satoshi Nakamoto, it uses blockchain technology to enable peer-to-peer transactions.",
  "original_length": 12450,
  "summary_length": 38,
  "compression_ratio": 0.003
}`,
  },

  // ─── WEB ─────────────────────────────────────────────────
  {
    slug: "screenshot",
    method: "POST",
    path: "/api/screenshot",
    name: "Webpage Screenshot",
    category: "web",
    categoryEmoji: "🌐",
    description: "Capture full-page or viewport screenshots of any webpage as PNG.",
    longDescription: "Capture screenshots of any publicly accessible webpage using a headless browser. Returns a CDN URL of the PNG screenshot. Supports full-page captures and custom viewport dimensions.",
    price: "$0.005",
    params: [
      { name: "url", type: "string", required: true, description: "URL of the webpage to screenshot" },
      { name: "fullPage", type: "boolean", required: false, description: "Capture full page (scrolled)", default: "false" },
    ],
    responseFields: [
      { name: "url", type: "string", description: "CDN URL of the PNG screenshot" },
      { name: "width", type: "number", description: "Screenshot width in pixels" },
      { name: "height", type: "number", description: "Screenshot height in pixels" },
    ],
    curlExample: `curl -X POST https://sparkforge.sh/api/screenshot \\
  -H "Content-Type: application/json" \\
  -H "X-PAYMENT: <x402-payment-token>" \\
  -d '{
    "url": "https://sparkforge.sh",
    "fullPage": false
  }'`,
    pythonExample: `import requests

response = requests.post(
    "https://sparkforge.sh/api/screenshot",
    headers={"Content-Type": "application/json", "X-PAYMENT": "<token>"},
    json={"url": "https://sparkforge.sh", "fullPage": True}
)

data = response.json()
print(data["url"])  # → CDN URL of the screenshot`,
    tsExample: `const res = await fetch402("https://sparkforge.sh/api/screenshot", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ url: "https://sparkforge.sh", fullPage: false }),
});

const { url, width, height } = await res.json();`,
    responseExample: `{
  "url": "https://cdn.sparkforge.sh/screenshots/abc123.png",
  "width": 1280,
  "height": 800
}`,
  },
  {
    slug: "scrape",
    method: "POST",
    path: "/api/scrape",
    name: "Web Scraper",
    category: "web",
    categoryEmoji: "🌐",
    description: "Full web scraping with JavaScript execution. Returns HTML, text, or structured data.",
    longDescription: "Scrape web pages with full JavaScript execution support. Extract raw HTML, plain text, or use CSS selectors to target specific elements. Returns structured data from any modern web application.",
    price: "$0.01",
    params: [
      { name: "url", type: "string", required: true, description: "URL of the webpage to scrape" },
      { name: "selector", type: "string", required: false, description: "CSS selector to extract specific elements" },
      { name: "format", type: "string", required: false, description: "Output format: html | text | json", default: "text" },
    ],
    responseFields: [
      { name: "content", type: "string", description: "Extracted content in the requested format" },
      { name: "url", type: "string", description: "Final URL (after redirects)" },
      { name: "title", type: "string", description: "Page title" },
      { name: "elements_found", type: "number", description: "Number of elements matched by selector" },
    ],
    curlExample: `curl -X POST https://sparkforge.sh/api/scrape \\
  -H "Content-Type: application/json" \\
  -H "X-PAYMENT: <x402-payment-token>" \\
  -d '{
    "url": "https://news.ycombinator.com",
    "selector": ".titleline",
    "format": "text"
  }'`,
    pythonExample: `import requests

response = requests.post(
    "https://sparkforge.sh/api/scrape",
    headers={"Content-Type": "application/json", "X-PAYMENT": "<token>"},
    json={"url": "https://news.ycombinator.com", "selector": ".titleline", "format": "text"}
)

data = response.json()
print(f"Found {data['elements_found']} elements")
print(data["content"][:500])`,
    tsExample: `const res = await fetch402("https://sparkforge.sh/api/scrape", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    url: "https://news.ycombinator.com",
    selector: ".titleline",
    format: "text",
  }),
});

const { content, elements_found } = await res.json();`,
    responseExample: `{
  "content": "Ask HN: How do you handle database migrations?\\nShow HN: I built a tool that...",
  "url": "https://news.ycombinator.com",
  "title": "Hacker News",
  "elements_found": 30
}`,
  },
  {
    slug: "url-metadata",
    method: "POST",
    path: "/api/url-metadata",
    name: "URL Metadata",
    category: "web",
    categoryEmoji: "🌐",
    description: "Extract OG tags, title, favicon, description, and canonical URL from any webpage.",
    longDescription: "Extract comprehensive metadata from any URL including Open Graph tags, Twitter card data, page title, description, favicon URL, canonical URL, and more. Ideal for link preview generation and content aggregation.",
    price: "$0.001",
    params: [
      { name: "url", type: "string", required: true, description: "URL to extract metadata from" },
    ],
    responseFields: [
      { name: "title", type: "string", description: "Page title" },
      { name: "description", type: "string", description: "Meta description" },
      { name: "image", type: "string", description: "OG image URL" },
      { name: "favicon", type: "string", description: "Favicon URL" },
      { name: "canonical", type: "string", description: "Canonical URL" },
      { name: "og", type: "object", description: "All Open Graph meta tags" },
      { name: "twitter", type: "object", description: "Twitter card meta tags" },
    ],
    curlExample: `curl -X POST https://sparkforge.sh/api/url-metadata \\
  -H "Content-Type: application/json" \\
  -H "X-PAYMENT: <x402-payment-token>" \\
  -d '{"url": "https://github.com/vercel/next.js"}'`,
    pythonExample: `import requests

response = requests.post(
    "https://sparkforge.sh/api/url-metadata",
    headers={"Content-Type": "application/json", "X-PAYMENT": "<token>"},
    json={"url": "https://github.com/vercel/next.js"}
)

data = response.json()
print(data["title"], data["description"])`,
    tsExample: `const res = await fetch402("https://sparkforge.sh/api/url-metadata", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ url: "https://github.com/vercel/next.js" }),
});

const { title, description, image, og } = await res.json();`,
    responseExample: `{
  "title": "vercel/next.js: The React Framework",
  "description": "The React Framework – created and maintained by Vercel.",
  "image": "https://repository-images.githubusercontent.com/70107786/...",
  "favicon": "https://github.com/favicon.ico",
  "canonical": "https://github.com/vercel/next.js",
  "og": {
    "title": "vercel/next.js",
    "type": "object",
    "site_name": "GitHub"
  },
  "twitter": {
    "card": "summary_large_image",
    "site": "@github"
  }
}`,
  },

  // ─── DEVELOPER ────────────────────────────────────────────
  {
    slug: "qrcode",
    method: "POST",
    path: "/api/qrcode",
    name: "QR Code Generator",
    category: "developer",
    categoryEmoji: "🛠️",
    description: "Generate QR codes from any text, URL, or data. Returns base64 PNG or CDN URL.",
    longDescription: "Generate high-quality QR codes from any text, URL, or data string. Returns both a base64 PNG data URL and a CDN URL for easy embedding. Customizable size and error correction levels.",
    price: "$0.001",
    params: [
      { name: "data", type: "string", required: true, description: "Content to encode in the QR code (URL, text, etc.)" },
    ],
    responseFields: [
      { name: "url", type: "string", description: "CDN URL of the QR code PNG" },
      { name: "base64", type: "string", description: "Base64 encoded PNG data URL" },
      { name: "data", type: "string", description: "Original data encoded" },
    ],
    curlExample: `curl -X POST https://sparkforge.sh/api/qrcode \\
  -H "Content-Type: application/json" \\
  -H "X-PAYMENT: <x402-payment-token>" \\
  -d '{"data": "https://sparkforge.sh"}'`,
    pythonExample: `import requests, base64

response = requests.post(
    "https://sparkforge.sh/api/qrcode",
    headers={"Content-Type": "application/json", "X-PAYMENT": "<token>"},
    json={"data": "https://sparkforge.sh"}
)

data = response.json()
# Save QR code to file
img_data = base64.b64decode(data["base64"].split(",")[1])
with open("qrcode.png", "wb") as f:
    f.write(img_data)`,
    tsExample: `const res = await fetch402("https://sparkforge.sh/api/qrcode", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ data: "https://sparkforge.sh" }),
});

const { url, base64 } = await res.json();
// Use base64 directly in <img src={base64} />`,
    responseExample: `{
  "url": "https://cdn.sparkforge.sh/qr/abc123.png",
  "base64": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA...",
  "data": "https://sparkforge.sh"
}`,
  },
  {
    slug: "json-validate",
    method: "POST",
    path: "/api/json-validate",
    name: "JSON Validator",
    category: "developer",
    categoryEmoji: "🛠️",
    description: "Validate JSON syntax and optionally validate against a JSON Schema.",
    longDescription: "Validate JSON data for syntax errors and optionally validate against a JSON Schema specification. Returns detailed error messages and line/column positions for syntax errors. Supports JSON Schema Draft 7.",
    price: "$0.001",
    params: [
      { name: "json", type: "string", required: true, description: "JSON string to validate" },
      { name: "schema", type: "object", required: false, description: "Optional JSON Schema to validate against" },
    ],
    responseFields: [
      { name: "valid", type: "boolean", description: "Whether the JSON is valid" },
      { name: "errors", type: "array", description: "List of validation errors (empty if valid)" },
      { name: "parsed", type: "any", description: "Parsed JSON value (if valid)" },
    ],
    curlExample: `curl -X POST https://sparkforge.sh/api/json-validate \\
  -H "Content-Type: application/json" \\
  -H "X-PAYMENT: <x402-payment-token>" \\
  -d '{
    "json": "{\\"name\\": \\"Alice\\", \\"age\\": 30}",
    "schema": {
      "type": "object",
      "properties": {
        "name": { "type": "string" },
        "age": { "type": "number", "minimum": 0 }
      },
      "required": ["name", "age"]
    }
  }'`,
    pythonExample: `import requests, json

response = requests.post(
    "https://sparkforge.sh/api/json-validate",
    headers={"Content-Type": "application/json", "X-PAYMENT": "<token>"},
    json={
        "json": '{"name": "Alice", "age": 30}',
        "schema": {"type": "object", "required": ["name", "age"]}
    }
)

data = response.json()
print("Valid:", data["valid"])
if not data["valid"]:
    print("Errors:", data["errors"])`,
    tsExample: `const res = await fetch402("https://sparkforge.sh/api/json-validate", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    json: '{"name": "Alice", "age": 30}',
    schema: { type: "object", required: ["name", "age"] },
  }),
});

const { valid, errors, parsed } = await res.json();`,
    responseExample: `{
  "valid": true,
  "errors": [],
  "parsed": { "name": "Alice", "age": 30 }
}`,
  },
  {
    slug: "diff",
    method: "POST",
    path: "/api/diff",
    name: "Text Diff",
    category: "developer",
    categoryEmoji: "🛠️",
    description: "Generate a unified diff between two text strings. Returns standard diff format.",
    longDescription: "Generate a unified diff between two text strings, similar to the Unix `diff` command. Returns standard unified diff format showing additions, deletions, and context. Useful for code review, change tracking, and document comparison.",
    price: "$0.001",
    params: [
      { name: "text1", type: "string", required: true, description: "Original text (before)" },
      { name: "text2", type: "string", required: true, description: "Modified text (after)" },
    ],
    responseFields: [
      { name: "diff", type: "string", description: "Unified diff output" },
      { name: "additions", type: "number", description: "Number of added lines" },
      { name: "deletions", type: "number", description: "Number of deleted lines" },
      { name: "changed", type: "boolean", description: "Whether the texts differ" },
    ],
    curlExample: `curl -X POST https://sparkforge.sh/api/diff \\
  -H "Content-Type: application/json" \\
  -H "X-PAYMENT: <x402-payment-token>" \\
  -d '{
    "text1": "Hello World\\nThis is the original text.",
    "text2": "Hello SparkForge\\nThis is the modified text."
  }'`,
    pythonExample: `import requests

response = requests.post(
    "https://sparkforge.sh/api/diff",
    headers={"Content-Type": "application/json", "X-PAYMENT": "<token>"},
    json={
        "text1": "Hello World\\nThis is original.",
        "text2": "Hello SparkForge\\nThis is modified."
    }
)

data = response.json()
print(data["diff"])
print(f"+{data['additions']} -{data['deletions']}")`,
    tsExample: `const res = await fetch402("https://sparkforge.sh/api/diff", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    text1: "Hello World\\nThis is original.",
    text2: "Hello SparkForge\\nThis is modified.",
  }),
});

const { diff, additions, deletions } = await res.json();`,
    responseExample: `{
  "diff": "@@ -1,2 +1,2 @@\\n-Hello World\\n+Hello SparkForge\\n-This is the original text.\\n+This is the modified text.",
  "additions": 2,
  "deletions": 2,
  "changed": true
}`,
  },
  {
    slug: "detect-language",
    method: "POST",
    path: "/api/detect-language",
    name: "Language Detection",
    category: "developer",
    categoryEmoji: "🛠️",
    description: "Detect the language of any text. Returns ISO 639-1 code and confidence score.",
    longDescription: "Detect the natural language of any text input. Returns the ISO 639-1 language code, language name, and confidence score. Supports 50+ languages including English, Spanish, French, German, Chinese, Japanese, Arabic, and more.",
    price: "$0.001",
    params: [
      { name: "text", type: "string", required: true, description: "Text to detect the language of" },
    ],
    responseFields: [
      { name: "language", type: "string", description: "ISO 639-1 language code (e.g. en, es, fr)" },
      { name: "language_name", type: "string", description: "Full language name in English" },
      { name: "confidence", type: "number", description: "Detection confidence 0.0–1.0" },
      { name: "alternatives", type: "array", description: "Alternative language candidates" },
    ],
    curlExample: `curl -X POST https://sparkforge.sh/api/detect-language \\
  -H "Content-Type: application/json" \\
  -H "X-PAYMENT: <x402-payment-token>" \\
  -d '{"text": "Bonjour, comment allez-vous?"}'`,
    pythonExample: `import requests

response = requests.post(
    "https://sparkforge.sh/api/detect-language",
    headers={"Content-Type": "application/json", "X-PAYMENT": "<token>"},
    json={"text": "Bonjour, comment allez-vous?"}
)

data = response.json()
print(f"{data['language_name']} ({data['language']}) - {data['confidence']:.0%} confidence")`,
    tsExample: `const res = await fetch402("https://sparkforge.sh/api/detect-language", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ text: "Bonjour, comment allez-vous?" }),
});

const { language, language_name, confidence } = await res.json();`,
    responseExample: `{
  "language": "fr",
  "language_name": "French",
  "confidence": 0.97,
  "alternatives": [
    { "language": "ro", "language_name": "Romanian", "confidence": 0.02 },
    { "language": "it", "language_name": "Italian", "confidence": 0.01 }
  ]
}`,
  },
  {
    slug: "code-review",
    method: "POST",
    path: "/api/code-review",
    name: "AI Code Review",
    category: "developer",
    categoryEmoji: "🛠️",
    description: "AI-powered code review with bug detection, security analysis, and improvement suggestions.",
    longDescription: "Get an AI-powered code review analyzing your code for bugs, security vulnerabilities, performance issues, and best practice violations. Supports 20+ programming languages. Optionally focus on specific concerns like security, performance, or readability.",
    price: "$0.01",
    params: [
      { name: "code", type: "string", required: true, description: "Source code to review" },
      { name: "language", type: "string", required: false, description: "Programming language (auto-detected if omitted)" },
      { name: "focus", type: "string", required: false, description: "Review focus: security | performance | readability | bugs | all", default: "all" },
    ],
    responseFields: [
      { name: "summary", type: "string", description: "Executive summary of the code review" },
      { name: "score", type: "number", description: "Code quality score 0–100" },
      { name: "issues", type: "array", description: "List of issues found with severity and suggestions" },
      { name: "language", type: "string", description: "Detected/confirmed programming language" },
      { name: "review", type: "string", description: "Full review in Markdown format" },
    ],
    curlExample: `curl -X POST https://sparkforge.sh/api/code-review \\
  -H "Content-Type: application/json" \\
  -H "X-PAYMENT: <x402-payment-token>" \\
  -d '{
    "code": "def get_user(id):\\n  query = f\\"SELECT * FROM users WHERE id={id}\\"\\n  return db.execute(query)",
    "language": "python",
    "focus": "security"
  }'`,
    pythonExample: `import requests

code = """
def get_user(id):
    query = f"SELECT * FROM users WHERE id={id}"
    return db.execute(query)
"""

response = requests.post(
    "https://sparkforge.sh/api/code-review",
    headers={"Content-Type": "application/json", "X-PAYMENT": "<token>"},
    json={"code": code, "language": "python", "focus": "security"}
)

data = response.json()
print(f"Score: {data['score']}/100")
for issue in data["issues"]:
    print(f"[{issue['severity']}] {issue['message']}")`,
    tsExample: `const res = await fetch402("https://sparkforge.sh/api/code-review", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    code: \`def get_user(id):
    query = f"SELECT * FROM users WHERE id={id}"
    return db.execute(query)\`,
    language: "python",
    focus: "security",
  }),
});

const { score, issues, review } = await res.json();`,
    responseExample: `{
  "summary": "Critical SQL injection vulnerability detected. Code quality score: 20/100.",
  "score": 20,
  "language": "python",
  "issues": [
    {
      "severity": "critical",
      "type": "security",
      "line": 2,
      "message": "SQL injection vulnerability: user input directly interpolated into SQL query",
      "suggestion": "Use parameterized queries: cursor.execute('SELECT * FROM users WHERE id = %s', (id,))"
    }
  ],
  "review": "## Code Review\\n\\n### 🚨 Critical Issues\\n\\n**SQL Injection (Line 2)**..."
}`,
  },

  // ─── NEW ENDPOINTS ────────────────────────────────────────
  {
    slug: "crypto-summarize",
    method: "POST",
    path: "/api/crypto-summarize",
    name: "Crypto News Summarizer",
    category: "trading",
    categoryEmoji: "📊",
    description: "AI-powered crypto news summarizer. Aggregates recent headlines for any token and returns sentiment + key bullet points.",
    longDescription: "Fetch and summarize recent crypto news for any token or theme (e.g. BTC, ETH, DeFi). Aggregates headlines from CryptoPanic and CoinGecko, then uses Claude Haiku to extract key insights, sentiment score, and a concise executive summary. Higher signal-to-noise than generic news summarizers — built specifically for crypto market intelligence.",
    price: "$0.01",
    params: [
      { name: "topic", type: "string", required: true, description: "Token symbol or crypto theme to summarize (e.g. BTC, ETH, DeFi, NFT)" },
      { name: "hours", type: "number", required: false, description: "Hours of news history to analyze (1–168)", default: "24" },
    ],
    responseFields: [
      { name: "topic", type: "string", description: "Uppercased topic that was analyzed" },
      { name: "summary", type: "string", description: "2–3 sentence executive summary of the most important developments" },
      { name: "bulletPoints", type: "array", description: "4–6 key insights or data points extracted from the news" },
      { name: "sentiment", type: "string", description: "Market sentiment: bullish | bearish | neutral" },
      { name: "sentimentScore", type: "number", description: "Sentiment score from -1.0 (very bearish) to 1.0 (very bullish)" },
      { name: "sources", type: "array", description: "Up to 8 source articles with title, url, and publishedAt" },
      { name: "hoursAnalyzed", type: "number", description: "Hours of news history analyzed" },
      { name: "articleCount", type: "number", description: "Total unique articles found" },
      { name: "timestamp", type: "string", description: "ISO 8601 timestamp of analysis" },
    ],
    curlExample: `curl -X POST https://sparkforge.sh/api/crypto-summarize \\
  -H "Content-Type: application/json" \\
  -H "X-PAYMENT: <x402-payment-token>" \\
  -d '{
    "topic": "BTC",
    "hours": 24
  }'`,
    pythonExample: `import requests

response = requests.post(
    "https://sparkforge.sh/api/crypto-summarize",
    headers={
        "Content-Type": "application/json",
        "X-PAYMENT": "<x402-payment-token>"
    },
    json={"topic": "ETH", "hours": 48}
)

data = response.json()
print(f"Sentiment: {data['sentiment']} ({data['sentimentScore']:+.2f})")
print(data["summary"])
for point in data["bulletPoints"]:
    print(f"  • {point}")`,
    tsExample: `import { wrapFetchWithPayment } from "@x402/fetch";

const fetch402 = wrapFetchWithPayment(fetch, wallet);

const res = await fetch402("https://sparkforge.sh/api/crypto-summarize", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ topic: "BTC", hours: 24 }),
});

const { summary, bulletPoints, sentiment, sentimentScore, sources } = await res.json();`,
    responseExample: `{
  "topic": "BTC",
  "summary": "Bitcoin continues to show resilience above $84K as institutional demand remains strong. ETF inflows from BlackRock and Fidelity have reached record highs this week, while on-chain data suggests long-term holders are accumulating.",
  "bulletPoints": [
    "Bitcoin ETF net inflows hit $500M this week — BlackRock leads with $310M",
    "On-chain data: 85% of BTC supply in profit; long-term holder accumulation phase",
    "Fed minutes suggest one more rate cut possible in Q1 — bullish macro catalyst",
    "BTC dominance at 54% as altcoins underperform relative to BTC"
  ],
  "sentiment": "bullish",
  "sentimentScore": 0.72,
  "sources": [
    { "title": "Bitcoin ETF flows hit new records", "url": "https://coindesk.com/...", "publishedAt": "2026-02-28T10:00:00Z" }
  ],
  "hoursAnalyzed": 24,
  "articleCount": 18,
  "timestamp": "2026-02-28T16:00:00Z"
}`,
  },

  {
    slug: "tweet-writer",
    method: "POST",
    path: "/api/tweet-writer",
    name: "AI Tweet Writer",
    category: "creative",
    categoryEmoji: "🎨",
    description: "Generate tweets or full threads from any topic. Four styles: professional, casual, technical, hype.",
    longDescription: "Generate high-quality tweets or multi-tweet threads using Claude Haiku. Choose from four writing styles — professional (thought leader), casual (relatable friend), technical (developer-focused), or hype (crypto influencer energy). Single tweets are capped at 280 characters; threads produce 4–6 tweets with a strong narrative arc.",
    price: "$0.01",
    params: [
      { name: "topic", type: "string", required: true, description: "Subject or idea to tweet about (max 500 chars)" },
      { name: "style", type: "string", required: false, description: "Writing style: professional | casual | technical | hype", default: "casual" },
      { name: "thread", type: "boolean", required: false, description: "Generate a multi-tweet thread (4–6 tweets) instead of a single tweet", default: "false" },
      { name: "context", type: "string", required: false, description: "Additional context or talking points to weave in (max 1000 chars)" },
    ],
    responseFields: [
      { name: "topic", type: "string", description: "The topic that was used" },
      { name: "style", type: "string", description: "Writing style used" },
      { name: "tweet", type: "string", description: "Generated tweet text (single-tweet mode only)" },
      { name: "characterCount", type: "number", description: "Character count of the tweet (single-tweet mode only)" },
      { name: "thread", type: "array", description: "Array of tweet strings (thread mode only)" },
      { name: "totalCharacters", type: "number", description: "Total character count across all thread tweets (thread mode only)" },
      { name: "timestamp", type: "string", description: "ISO 8601 timestamp" },
    ],
    curlExample: `curl -X POST https://sparkforge.sh/api/tweet-writer \\
  -H "Content-Type: application/json" \\
  -H "X-PAYMENT: <x402-payment-token>" \\
  -d '{
    "topic": "Bitcoin hitting new all-time highs",
    "style": "hype",
    "thread": false
  }'`,
    pythonExample: `import requests

response = requests.post(
    "https://sparkforge.sh/api/tweet-writer",
    headers={
        "Content-Type": "application/json",
        "X-PAYMENT": "<x402-payment-token>"
    },
    json={
        "topic": "Why TypeScript is worth the boilerplate",
        "style": "technical",
        "thread": True,
        "context": "Focus on type safety, IDE support, and long-term maintainability"
    }
)

data = response.json()
if "thread" in data:
    for i, tweet in enumerate(data["thread"], 1):
        print(f"[{i}] {tweet}\\n")
else:
    print(data["tweet"])`,
    tsExample: `import { wrapFetchWithPayment } from "@x402/fetch";

const fetch402 = wrapFetchWithPayment(fetch, wallet);

const res = await fetch402("https://sparkforge.sh/api/tweet-writer", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    topic: "Bitcoin hitting new all-time highs",
    style: "hype",
    thread: false,
  }),
});

const { tweet, characterCount } = await res.json();
console.log(\`(\${characterCount} chars) \${tweet}\`);`,
    responseExample: `{
  "topic": "Bitcoin hitting new all-time highs",
  "style": "hype",
  "tweet": "🚀 BTC IS MAKING HISTORY RIGHT NOW 🚀\\n\\nAll-time high SMASHED. This isn't just a pump — this is institutional adoption, ETF inflows, and a halving catalyst all converging at once.\\n\\nThe signal was loud. Most ignored it.\\n\\nDon't overthink it. #Bitcoin #BTC",
  "characterCount": 248,
  "timestamp": "2026-02-28T16:00:00Z"
}`,
  },

  {
    slug: "email-verify",
    method: "POST",
    path: "/api/email-verify",
    name: "Email Verifier",
    category: "developer",
    categoryEmoji: "🛠️",
    description: "Verify email addresses: format validation, MX record lookup, disposable domain detection, and typo suggestions.",
    longDescription: "Validate email addresses with a multi-layer approach: RFC 5322 format checking, live MX record DNS resolution, and detection of 150+ disposable/throwaway email providers. Also suggests corrections for common typos (e.g. gmal.com → gmail.com). Returns a risk level (low / medium / high) to help with signup fraud prevention.",
    price: "$0.005",
    params: [
      { name: "email", type: "string", required: true, description: "Email address to verify" },
    ],
    responseFields: [
      { name: "valid", type: "boolean", description: "True if the email passes format check, has MX records, and is not disposable" },
      { name: "email", type: "string", description: "Normalized (lowercased, trimmed) email address" },
      { name: "format", type: "object", description: "Format check result: { valid: boolean, reason?: string }" },
      { name: "mx", type: "object", description: "MX record check: { hasMx: boolean, records: string[] }" },
      { name: "disposable", type: "boolean", description: "True if the domain is a known throwaway email provider" },
      { name: "suggestion", type: "string | null", description: "Corrected email address if a typo was detected, otherwise null" },
      { name: "domain", type: "string", description: "The domain portion of the email address" },
      { name: "riskLevel", type: "string", description: "Risk level: low | medium | high" },
    ],
    curlExample: `curl -X POST https://sparkforge.sh/api/email-verify \\
  -H "Content-Type: application/json" \\
  -H "X-PAYMENT: <x402-payment-token>" \\
  -d '{"email": "user@gmal.com"}'`,
    pythonExample: `import requests

response = requests.post(
    "https://sparkforge.sh/api/email-verify",
    headers={
        "Content-Type": "application/json",
        "X-PAYMENT": "<x402-payment-token>"
    },
    json={"email": "user@mailinator.com"}
)

data = response.json()
print(f"Valid: {data['valid']} | Risk: {data['riskLevel']}")
if data["suggestion"]:
    print(f"Did you mean: {data['suggestion']}?")
if data["disposable"]:
    print("⚠️  Disposable email detected — reject signup")`,
    tsExample: `import { wrapFetchWithPayment } from "@x402/fetch";

const fetch402 = wrapFetchWithPayment(fetch, wallet);

const res = await fetch402("https://sparkforge.sh/api/email-verify", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: "user@gmail.com" }),
});

const { valid, disposable, riskLevel, suggestion, mx } = await res.json();
if (!valid) {
  console.warn("Invalid email:", riskLevel, suggestion);
}`,
    responseExample: `{
  "valid": true,
  "email": "user@gmail.com",
  "format": { "valid": true },
  "mx": {
    "hasMx": true,
    "records": ["alt1.gmail-smtp-in.l.google.com", "gmail-smtp-in.l.google.com"]
  },
  "disposable": false,
  "suggestion": null,
  "domain": "gmail.com",
  "riskLevel": "low"
}`,
  },

  {
    slug: "domain-check",
    method: "POST",
    path: "/api/domain-check",
    name: "Domain & SSL Checker",
    category: "web",
    categoryEmoji: "🌐",
    description: "Full domain health check: DNS records (A, AAAA, MX, NS, TXT), SSL certificate validity, issuer, and expiry.",
    longDescription: "Inspect any domain's infrastructure in one call. Resolves all major DNS record types (A, AAAA, MX, NS, TXT, CNAME) and probes the SSL/TLS certificate to report issuer, subject, expiry date, days remaining, and protocol version. Useful for monitoring, pre-launch checks, and competitor research.",
    price: "$0.005",
    params: [
      { name: "domain", type: "string", required: true, description: "Domain to check (e.g. example.com or https://example.com — protocol and path are stripped automatically)" },
    ],
    responseFields: [
      { name: "domain", type: "string", description: "Cleaned domain that was checked" },
      { name: "ip", type: "string | null", description: "Primary IP address (first A or AAAA record)" },
      { name: "reachable", type: "boolean", description: "True if at least one A or AAAA record was found" },
      { name: "ssl", type: "object", description: "SSL certificate info: valid, issuer, subject, expires, daysRemaining, protocol, error?" },
      { name: "dns", type: "object", description: "All DNS records: a[], aaaa[], mx[], ns[], txt[][], cname" },
      { name: "checkedAt", type: "string", description: "ISO 8601 timestamp of when the check was performed" },
    ],
    curlExample: `curl -X POST https://sparkforge.sh/api/domain-check \\
  -H "Content-Type: application/json" \\
  -H "X-PAYMENT: <x402-payment-token>" \\
  -d '{"domain": "sparkforge.sh"}'`,
    pythonExample: `import requests

response = requests.post(
    "https://sparkforge.sh/api/domain-check",
    headers={
        "Content-Type": "application/json",
        "X-PAYMENT": "<x402-payment-token>"
    },
    json={"domain": "sparkforge.sh"}
)

data = response.json()
ssl = data["ssl"]
print(f"IP: {data['ip']} | Reachable: {data['reachable']}")
print(f"SSL: {ssl['valid']} — expires in {ssl['daysRemaining']} days ({ssl['issuer']})")
print(f"MX: {[r['exchange'] for r in data['dns']['mx']]}")`,
    tsExample: `import { wrapFetchWithPayment } from "@x402/fetch";

const fetch402 = wrapFetchWithPayment(fetch, wallet);

const res = await fetch402("https://sparkforge.sh/api/domain-check", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ domain: "sparkforge.sh" }),
});

const { domain, ip, reachable, ssl, dns, checkedAt } = await res.json();
console.log(\`\${domain}: \${reachable ? "✅ reachable" : "❌ unreachable"}, SSL \${ssl.daysRemaining}d remaining\`);`,
    responseExample: `{
  "domain": "sparkforge.sh",
  "ip": "76.76.21.21",
  "reachable": true,
  "ssl": {
    "valid": true,
    "issuer": "Let's Encrypt",
    "subject": "sparkforge.sh",
    "expires": "2026-04-29T12:00:00.000Z",
    "daysRemaining": 60,
    "protocol": "TLSv1.3"
  },
  "dns": {
    "a": ["76.76.21.21"],
    "aaaa": [],
    "mx": [{ "exchange": "route1.mx.cloudflare.net", "priority": 68 }],
    "ns": ["ada.ns.cloudflare.com", "adi.ns.cloudflare.com"],
    "txt": [["v=spf1 include:_spf.google.com ~all"]],
    "cname": null
  },
  "checkedAt": "2026-02-28T16:00:00.000Z"
}`,
  },

  {
    slug: "search",
    method: "POST",
    path: "/api/search",
    name: "Web Search",
    category: "web",
    categoryEmoji: "🌐",
    description: "Real-time web search via Brave Search API. Returns titles, URLs, descriptions, and optional news results.",
    longDescription: "Perform real-time web searches powered by the Brave Search API. Returns structured results including title, URL, description, and publication date for each result. Optionally filter by freshness (last day/week/month/year), country, and language. Also surfaces a news panel and knowledge infobox when available — ideal for AI agents that need live web intelligence.",
    price: "$0.005",
    params: [
      { name: "query", type: "string", required: true, description: "Search query string" },
      { name: "count", type: "number", required: false, description: "Number of web results to return (1–20)", default: "5" },
      { name: "freshness", type: "string", required: false, description: "Filter by recency: pd (past day), pw (past week), pm (past month), py (past year), or YYYY-MM-DDtoYYYY-MM-DD range" },
      { name: "country", type: "string", required: false, description: "2-letter country code for regional results (e.g. US, DE, JP)" },
      { name: "language", type: "string", required: false, description: "ISO language code for results (e.g. en, de, fr, ja)" },
    ],
    responseFields: [
      { name: "query", type: "string", description: "The search query that was executed" },
      { name: "totalResults", type: "number", description: "Total estimated results from Brave" },
      { name: "results", type: "array", description: "Web results: [{ title, url, description, published, siteName }]" },
      { name: "news", type: "array", description: "Up to 3 news results when available: [{ title, url, description, published, source }]" },
      { name: "infobox", type: "object | null", description: "Knowledge panel when available: { title, description, url }" },
    ],
    curlExample: `curl -X POST https://sparkforge.sh/api/search \\
  -H "Content-Type: application/json" \\
  -H "X-PAYMENT: <x402-payment-token>" \\
  -d '{
    "query": "Bitcoin ETF inflows 2026",
    "count": 5,
    "freshness": "pw"
  }'`,
    pythonExample: `import requests

response = requests.post(
    "https://sparkforge.sh/api/search",
    headers={
        "Content-Type": "application/json",
        "X-PAYMENT": "<x402-payment-token>"
    },
    json={
        "query": "SparkForge x402 API",
        "count": 5,
        "freshness": "pm",
        "country": "US"
    }
)

data = response.json()
print(f"Found {data['totalResults']} results")
for r in data["results"]:
    print(f"  • {r['title']}")
    print(f"    {r['url']}")`,
    tsExample: `import { wrapFetchWithPayment } from "@x402/fetch";

const fetch402 = wrapFetchWithPayment(fetch, wallet);

const res = await fetch402("https://sparkforge.sh/api/search", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    query: "Bitcoin ETF inflows 2026",
    count: 5,
    freshness: "pw",
  }),
});

const { results, news, infobox } = await res.json();
results.forEach((r: any) => console.log(r.title, r.url));`,
    responseExample: `{
  "query": "Bitcoin ETF inflows 2026",
  "totalResults": 42300,
  "results": [
    {
      "title": "Bitcoin ETFs See Record $500M Inflow Week",
      "url": "https://coindesk.com/markets/2026/02/bitcoin-etf-inflows",
      "description": "BlackRock's iShares Bitcoin Trust led the week with $310M in net inflows...",
      "published": "3 days ago",
      "siteName": "coindesk.com"
    },
    {
      "title": "Institutional BTC Demand Surges in Q1 2026",
      "url": "https://cointelegraph.com/news/institutional-btc-demand-q1-2026",
      "description": "Spot Bitcoin ETFs collectively attracted over $2B in Q1 2026...",
      "published": "1 week ago",
      "siteName": "cointelegraph.com"
    }
  ],
  "news": [
    {
      "title": "BTC ETF Inflows Hit New Weekly Record",
      "url": "https://decrypt.co/...",
      "description": "Weekly inflows surpassed $500M for the first time...",
      "published": "2 days ago",
      "source": "decrypt.co"
    }
  ],
  "infobox": null
}`,
  },
];

export function getEndpointBySlug(slug: string): EndpointDef | undefined {
  return ENDPOINTS.find((e) => e.slug === slug);
}

export function getEndpointsByCategory(category: string): EndpointDef[] {
  return ENDPOINTS.filter((e) => e.category === category);
}
