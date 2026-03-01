/**
 * SparkForge BTC Signal v3-final
 * 
 * Phase 1 from research brief:
 * - Funding rate extremes (contrarian)
 * - CVD approximation from taker buy/sell (divergence from price)
 * - OI + price direction (validated 53.5% standalone)
 * - Taker flow lagged (validated 54.3%)
 * - 3-candle reversal (validated 53.5% at LA=1)
 * 
 * New: funding rate + CVD divergence + smarter combination
 * Target: 3-candle lookahead, medium selectivity
 */

async function fetchJSON(url) { return (await fetch(url)).json(); }

async function main() {
  console.log("\n🔬 v3-FINAL — Funding Rate + CVD + Optimized Composite\n");

  const [priceData, oiData, lsData, takerData, fundingData] = await Promise.all([
    fetchJSON("https://api.binance.us/api/v3/klines?symbol=BTCUSDT&interval=5m&limit=1000"),
    fetchJSON("https://www.okx.com/api/v5/rubik/stat/contracts/open-interest-volume?ccy=BTC&period=5m"),
    fetchJSON("https://www.okx.com/api/v5/rubik/stat/contracts/long-short-account-ratio?ccy=BTC&period=5m"),
    fetchJSON("https://www.okx.com/api/v5/rubik/stat/taker-volume-contract?instId=BTC-USDT-SWAP&period=5m"),
    fetchJSON("https://www.okx.com/api/v5/public/funding-rate-history?instId=BTC-USDT-SWAP&limit=100"),
  ]);

  if (!Array.isArray(priceData)) { console.error("Error"); return; }
  const candles = priceData.map(k => ({ time: k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));

  // Build maps
  const oiMap = {}, lsMap = {}, takerMap = {}, fundingMap = {};
  for (const d of (oiData.data || [])) oiMap[Math.floor(+d[0] / 300000) * 300000] = +d[1];
  for (const d of (lsData.data || [])) lsMap[Math.floor(+d[0] / 300000) * 300000] = +d[1];
  for (const d of (takerData.data || [])) {
    const ts = Math.floor(+d[0] / 300000) * 300000;
    takerMap[ts] = { sell: +d[1], buy: +d[2], delta: +d[2] - +d[1] };
  }
  for (const d of (fundingData.data || [])) {
    // Funding rate applies to 8h windows, map to nearest 5m
    const ts = Math.floor(+d.fundingTime / 300000) * 300000;
    fundingMap[ts] = +d.fundingRate;
  }

  // Compute CVD (cumulative volume delta) from taker data
  // CVD = running sum of (buy - sell) volume
  const takerKeys = Object.keys(takerMap).map(Number).sort();
  const cvdMap = {};
  let cumDelta = 0;
  for (const ts of takerKeys) {
    cumDelta += takerMap[ts].delta;
    cvdMap[ts] = cumDelta;
  }

  // Get nearest funding rate for any timestamp (funding only updates every 8h)
  function getNearestFunding(ts) {
    const keys = Object.keys(fundingMap).map(Number).sort();
    let best = null, bestDist = Infinity;
    for (const k of keys) {
      const dist = Math.abs(k - ts);
      if (dist < bestDist) { bestDist = dist; best = k; }
    }
    return best ? fundingMap[best] : null;
  }

  console.log(`Price: ${candles.length} | OI: ${Object.keys(oiMap).length} | L/S: ${Object.keys(lsMap).length} | Taker: ${Object.keys(takerMap).length} | Funding: ${Object.keys(fundingMap).length} | CVD: ${Object.keys(cvdMap).length}\n`);

  const WARMUP = 100;

  // Test multiple configs
  const configs = [
    { name: "v3-final (medium)", minSigs: 2, minScore: 2.5 },
    { name: "v3-final (strict)", minSigs: 3, minScore: 3.0 },
    { name: "v3-final (loose)", minSigs: 2, minScore: 2.0 },
    { name: "v3-final (very strict)", minSigs: 3, minScore: 3.5 },
  ];

  for (const cfg of configs) {
    const results = { 1: { c: 0, w: 0, n: 0 }, 3: { c: 0, w: 0, n: 0 }, 5: { c: 0, w: 0, n: 0 } };
    const confBuckets = { p60: { c: 0, w: 0 }, p55: { c: 0, w: 0 }, p50: { c: 0, w: 0 } };

    for (let i = WARMUP; i < candles.length - 5; i++) {
      const ts = Math.floor(candles[i].time / 300000) * 300000;
      let score = 0, signals = 0;

      // ─── S1: Taker flow lagged 1 candle (best short-term predictor) ───
      const prevTs = ts - 300000;
      const tk = takerMap[prevTs];
      if (tk && (tk.buy + tk.sell) > 0) {
        const ratio = tk.buy / (tk.buy + tk.sell);
        if (ratio > 0.60) { score += 2.5; signals++; }
        else if (ratio < 0.40) { score -= 2.5; signals++; }
        else if (ratio > 0.55) { score += 1.2; signals++; }
        else if (ratio < 0.45) { score -= 1.2; signals++; }
      }

      // ─── S2: OI + Price direction (validated 53.5%) ───
      const oiPrev = ts - 300000 * 5;
      if (oiMap[ts] && oiMap[oiPrev]) {
        const oiChg = (oiMap[ts] - oiMap[oiPrev]) / oiMap[oiPrev];
        const priceUp = candles[i].close > candles[i - 5].close;
        if (Math.abs(oiChg) > 0.001) {
          if (oiChg > 0 && priceUp) { score += 2.0; signals++; }       // new longs winning
          else if (oiChg > 0 && !priceUp) { score -= 2.0; signals++; } // new shorts winning
          else if (oiChg < 0 && priceUp) { score += 1.5; signals++; }  // short squeeze
          else if (oiChg < 0 && !priceUp) { score -= 1.5; signals++; } // long unwind
        }
      }

      // ─── S3: Funding rate extreme (NEW — contrarian) ───
      const fr = getNearestFunding(ts);
      if (fr !== null) {
        const annualized = fr * 3 * 365; // rough annualization
        // Extreme positive funding = overcrowded longs = bearish
        if (annualized > 0.30) { score -= 2.0; signals++; }  // >30% annualized
        else if (annualized < -0.15) { score += 2.0; signals++; } // deeply negative
        else if (annualized > 0.15) { score -= 0.8; signals++; }
        else if (annualized < -0.05) { score += 0.8; signals++; }
      }

      // ─── S4: CVD Divergence (NEW — price going up but CVD going down = weakness) ───
      if (cvdMap[ts] && cvdMap[ts - 300000 * 5]) {
        const cvdChange = cvdMap[ts] - cvdMap[ts - 300000 * 5];
        const priceChange = candles[i].close - candles[i - 5].close;
        
        // Divergence: price up but CVD down = hidden selling, likely reversal down
        const pricePct = priceChange / candles[i - 5].close;
        if (pricePct > 0.001 && cvdChange < 0) {
          score -= 1.5; signals++; // bearish divergence
        } else if (pricePct < -0.001 && cvdChange > 0) {
          score += 1.5; signals++; // bullish divergence
        }
      }

      // ─── S5: 3-candle reversal (validated 53.5% at LA=1) ───
      if (i >= 3) {
        const c0 = candles[i].close, c1 = candles[i-1].close, c2 = candles[i-2].close, c3 = candles[i-3].close;
        if (c0 > c1 && c1 > c2 && c2 > c3) { score -= 1.5; signals++; }
        else if (c0 < c1 && c1 < c2 && c2 < c3) { score += 1.5; signals++; }
      }

      // ─── S6: L/S extreme contrarian ───
      const lsr = lsMap[ts];
      if (lsr !== undefined) {
        if (lsr > 2.05) { score -= 1.5; signals++; }
        else if (lsr < 1.52) { score += 1.5; signals++; }
      }

      // ─── Decision ───
      const absScore = Math.abs(score);
      const dir = signals >= cfg.minSigs && absScore >= cfg.minScore
        ? (score > 0 ? "up" : "down") : "neutral";
      
      const conf = Math.min(0.85, 0.50 + absScore * 0.03);

      for (const la of [1, 3, 5]) {
        if (i + la >= candles.length) continue;
        const actual = candles[i + la].close > candles[i].close ? "up" : "down";
        if (dir === "neutral") results[la].n++;
        else if (dir === actual) results[la].c++;
        else results[la].w++;
      }

      // Track by confidence (3-candle)
      if (i + 3 < candles.length && dir !== "neutral") {
        const correct = (dir === "up" && candles[i+3].close > candles[i].close) || 
                        (dir === "down" && candles[i+3].close < candles[i].close);
        const bucket = conf >= 0.62 ? "p60" : conf >= 0.57 ? "p55" : "p50";
        if (correct) confBuckets[bucket].c++; else confBuckets[bucket].w++;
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
    console.log("  Confidence breakdown (LA=3):");
    for (const [lvl, d] of Object.entries(confBuckets)) {
      const t = d.c + d.w;
      if (t > 0) console.log(`    ${lvl}: ${d.c}/${t} = ${((d.c/t)*100).toFixed(1)}%`);
    }
  }

  console.log("\n✅ v3-final complete");
}

main().catch(console.error);
