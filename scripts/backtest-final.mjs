/**
 * SparkForge BTC Signal FINAL — Multi-horizon composite
 * 
 * Key findings from ablation:
 * - Taker lagged 1 candle: 54.3% at 1-candle lookahead (leading indicator)
 * - OI+Taker combo: 53.4% at 3-candle lookahead
 * - 3-candle reversal: 53.5% at 1-candle (mean reversion)
 * 
 * Strategy: Score = weighted sum, but different signals for different horizons.
 * Only trade when 2+ signals agree. Higher bar = fewer trades but better accuracy.
 */

async function fetchJSON(url) { return (await fetch(url)).json(); }

async function main() {
  console.log("\n🔬 FINAL Model — Multi-signal Composite\n");

  const [priceData, oiData, lsData, takerData] = await Promise.all([
    fetchJSON("https://api.binance.us/api/v3/klines?symbol=BTCUSDT&interval=5m&limit=1000"),
    fetchJSON("https://www.okx.com/api/v5/rubik/stat/contracts/open-interest-volume?ccy=BTC&period=5m"),
    fetchJSON("https://www.okx.com/api/v5/rubik/stat/contracts/long-short-account-ratio?ccy=BTC&period=5m"),
    fetchJSON("https://www.okx.com/api/v5/rubik/stat/taker-volume-contract?instId=BTC-USDT-SWAP&period=5m"),
  ]);

  if (!Array.isArray(priceData)) { console.error("Error"); return; }
  const candles = priceData.map(k => ({ time: k[0], close: +k[4], high: +k[2], low: +k[3], volume: +k[5] }));

  const oiMap = {}, lsMap = {}, takerMap = {};
  for (const d of (oiData.data || [])) oiMap[Math.floor(+d[0] / 300000) * 300000] = +d[1];
  for (const d of (lsData.data || [])) lsMap[Math.floor(+d[0] / 300000) * 300000] = +d[1];
  for (const d of (takerData.data || [])) {
    const ts = Math.floor(+d[0] / 300000) * 300000;
    takerMap[ts] = { sell: +d[1], buy: +d[2] };
  }

  const WARMUP = 100;
  
  // Test multiple threshold configurations
  const configs = [
    { name: "Strict (3+ agree)", minSignals: 3, minScore: 3.0 },
    { name: "Medium (2+ agree, score≥2.5)", minSignals: 2, minScore: 2.5 },
    { name: "Loose (2+ agree, score≥2)", minSignals: 2, minScore: 2.0 },
    { name: "Very strict (3+, score≥4)", minSignals: 3, minScore: 4.0 },
  ];

  for (const cfg of configs) {
    const results = { 1: { c: 0, w: 0, n: 0 }, 3: { c: 0, w: 0, n: 0 }, 5: { c: 0, w: 0, n: 0 } };

    for (let i = WARMUP; i < candles.length - 5; i++) {
      const ts = Math.floor(candles[i].time / 300000) * 300000;
      let score = 0, signals = 0;

      // Signal 1: Taker flow (lagged 1 candle) — best for 1-candle prediction
      const prevTs = ts - 300000;
      const tk = takerMap[prevTs];
      if (tk) {
        const ratio = tk.buy / (tk.buy + tk.sell);
        if (ratio > 0.58) { score += 2.0; signals++; }
        else if (ratio < 0.42) { score -= 2.0; signals++; }
        else if (ratio > 0.54) { score += 1.0; signals++; }
        else if (ratio < 0.46) { score -= 1.0; signals++; }
      }

      // Signal 2: OI + Price direction — best for 3-candle
      const oiPrevTs = ts - 300000 * 5;
      if (oiMap[ts] && oiMap[oiPrevTs]) {
        const oiChg = (oiMap[ts] - oiMap[oiPrevTs]) / oiMap[oiPrevTs];
        const priceChg = candles[i].close - candles[i - 5].close;
        if (Math.abs(oiChg) > 0.001) {
          const oiDir = (oiChg > 0 && priceChg > 0) || (oiChg < 0 && priceChg > 0) ? 1 : -1;
          score += oiDir * 1.5;
          signals++;
        }
      }

      // Signal 3: 3-candle reversal — best for 1-candle mean reversion
      if (i >= 3) {
        const c0 = candles[i].close, c1 = candles[i-1].close, c2 = candles[i-2].close, c3 = candles[i-3].close;
        if (c0 > c1 && c1 > c2 && c2 > c3) { score -= 1.5; signals++; }
        else if (c0 < c1 && c1 < c2 && c2 < c3) { score += 1.5; signals++; }
      }

      // Signal 4: L/S extreme contrarian
      const lsr = lsMap[ts];
      if (lsr !== undefined) {
        if (lsr > 2.05) { score -= 1.5; signals++; }
        else if (lsr < 1.52) { score += 1.5; signals++; }
      }

      // Signal 5: Current taker (not lagged)
      const tkCurr = takerMap[ts];
      if (tkCurr) {
        const ratio = tkCurr.buy / (tkCurr.buy + tkCurr.sell);
        if (ratio > 0.62) { score += 1.5; signals++; }
        else if (ratio < 0.38) { score -= 1.5; signals++; }
      }

      const absScore = Math.abs(score);
      const dir = signals >= cfg.minSignals && absScore >= cfg.minScore 
        ? (score > 0 ? "up" : "down") 
        : "neutral";

      for (const la of [1, 3, 5]) {
        if (i + la >= candles.length) continue;
        const actual = candles[i + la].close > candles[i].close ? "up" : "down";
        if (dir === "neutral") results[la].n++;
        else if (dir === actual) results[la].c++;
        else results[la].w++;
      }
    }

    console.log(`\n📊 ${cfg.name}`);
    for (const la of [1, 3, 5]) {
      const r = results[la];
      const dec = r.c + r.w;
      const total = r.c + r.w + r.n;
      const acc = dec > 0 ? ((r.c / dec) * 100).toFixed(1) : "N/A";
      console.log(`  LA=${la}: ${r.c}/${dec} = ${acc}% (${dec} trades / ${total} candles = ${((dec/total)*100).toFixed(0)}% rate)`);
    }
  }

  console.log("\n✅ Final backtest complete");
}

main().catch(console.error);
