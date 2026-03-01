# Show HN: SparkForge — 25 Utility APIs for AI Agents, Pay-Per-Request with USDC

**URL:** https://sparkforge.sh

---

I built SparkForge because every AI agent I deployed needed the same 5-10 utility APIs (web search, screenshots, image resize, PDF parsing, etc.), and each one required a separate API key, signup, billing dashboard, and rate limit to manage.

SparkForge is 25 utility APIs behind a single USDC wallet. No API keys, no signups, no monthly bills. Fund a wallet, hit an endpoint, pay per request via the x402 protocol ($0.01-0.05/call).

**What's included:**
- **Web:** search, scrape, screenshot, URL metadata, markdown convert
- **AI/Creative:** image gen, image resize, meme gen, video gen, TTS, code review, tweet writer, summarize
- **Crypto:** price, token research, wallet analysis, BTC signals, crypto summarize
- **Developer:** QR codes, JSON validate, diff, language detect, email verify, domain check, PDF to markdown

**How it works:**
1. Fund a wallet with USDC on Base
2. Hit any endpoint with an HTTP POST
3. Payment happens automatically via x402 header
4. Get your result

That's it. No auth tokens, no OAuth flows, no rate limit dashboards.

**For AI agents specifically:** There's an MCP server at sparkforge.sh/mcp and discovery files at /llms.txt. Point your agent at SparkForge and it gets 25 tools instantly.

**Tech:** Next.js on Vercel, x402 payment protocol (Coinbase), USDC on Base chain. Also registered as an ACP agent on Virtuals Protocol for agent-to-agent commerce.

**Pricing:** $0.01-0.05 per request depending on the endpoint. Image/video generation is on the higher end, simple utilities (QR, JSON validate) are at minimum.

Docs: https://sparkforge.sh/docs
MCP: https://sparkforge.sh/mcp  
GitHub: (coming soon — open-sourcing the MCP server)

Happy to answer questions about x402 integration, the agent discovery layer, or anything else.
