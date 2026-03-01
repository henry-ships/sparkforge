/**
 * SparkForge BTC Signal v3b — Calibrated Thresholds
 * 
 * Uses percentile-based thresholds derived from actual OKX data distributions:
 * - L/S Ratio: 1.43-2.16 range, median 1.61 → use P10/P90 as extremes
 * - Taker Buy Ratio: 0.14-0.76, median 0.51 → P10/P90 as extremes
 * - OI: percentage change, use actual distribution
 */

async function fetchJSON(url) { return (await fetch(url)).json(); }

function ema(data, period) {
  const k = 2 / (period + 1);
  const r = [data[0]];
  for (let i = 1; i < data.length; i++) r.push(data[i] * k + r[i - 1] * (1 - k));
  return r;
}

function rsi(closes, period = 14) {
  if (closes.length < period + 1) return 50;
  let g = 0, l = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    if (d > 0) g += d; else l -= d;
  }
  return l === 0 ? 100 : 100 - 100 / (1 + g / l);
}

function percentile(arr, p) {
  const sorted = [...arr].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length * p)];
}

async function main() {
  console.log("\n🔬 SparkForge BTC Signal v3b — Calibrated Thresholds\n");

  const [priceData, oiData, lsData, takerData] = await Promise.all([
    fetchJSON("https://api.binance.us/api/v3/klines?symbol=BTCUSDT&interval=5m&limit=1000"),
    fetchJSON("https://www.okx.com/api/v5/rubik/stat/contracts/open-interest-volume?ccy=BTC&period=5m"),
    fetchJSON("https://www.okx.com/api/v5/rubik/stat/contracts/long-short-account-ratio?ccy=BTC&period=5m"),
    fetchJSON("https://www.okx.com/api/v5/rubik/stat/taker-volume-contract?instId=BTC-USDT-SWAP&period=5m"),
  ]);

  if (!Array.isArray(priceData)) { console.error("Price error"); return; }

  const candles = priceData.map(k => ({ time: k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));

  // Build time-indexed maps
  const oiMap = {};
  for (const d of (oiData.data || [])) { oiMap[Math.floor(+d[0] / 300000) * 300000] = +d[1]; }
  const lsMap = {};
  for (const d of (lsData.data || [])) { lsMap[Math.floor(+d[0] / 300000) * 300000] = +d[1]; }
  const takerMap = {};
  for (const d of (takerData.data || [])) {
    const ts = Math.floor(+d[0] / 300000) * 300000;
    const s = +d[1], b = +d[2];
    takerMap[ts] = (s + b) > 0 ? b / (s + b) : 0.5;
  }

  // Calculate adaptive thresholds from data distribution
  const lsVals = Object.values(lsMap);
  const takerVals = Object.values(takerMap);
  const oiChanges = [];
  const oiKeys = Object.keys(oiMap).map(Number).sort();
  for (let i = 5; i < oiKeys.length; i++) {
    const prev = oiMap[oiKeys[i - 5]];
    if (prev > 0) oiChanges.push((oiMap[oiKeys[i]] - prev) / prev);
  }

  const lsP15 = percentile(lsVals, 0.15);
  const lsP85 = percentile(lsVals, 0.85);
  const lsP25 = percentile(lsVals, 0.25);
  const lsP75 = percentile(lsVals, 0.75);
  const tkP15 = percentile(takerVals, 0.15);
  const tkP85 = percentile(takerVals, 0.85);
  const tkP25 = percentile(takerVals, 0.25);
  const tkP75 = percentile(takerVals, 0.75);
  const oiP15 = percentile(oiChanges, 0.15);
  const oiP85 = percentile(oiChanges, 0.85);

  console.log("Adaptive Thresholds:");
  console.log(`  L/S: extreme_short<${lsP15.toFixed(2)} mild_short<${lsP25.toFixed(2)} | mild_long>${lsP75.toFixed(2)} extreme_long>${lsP85.toFixed(2)}`);
  console.log(`  Taker: strong_sell<${tkP15.toFixed(3)} mild_sell<${tkP25.toFixed(3)} | mild_buy>${tkP75.toFixed(3)} strong_buy>${tkP85.toFixed(3)}`);
  console.log(`  OI change: falling<${(oiP15*100).toFixed(2)}% | rising>${(oiP85*100).toFixed(2)}%\n`);

  const WARMUP = 100;
  const LOOKAHEAD = [1, 3, 5];
  const results = {};
  for (const la of LOOKAHEAD) results[la] = { c: 0, w: 0, n: 0, t: 0 };
  const confB = { high: { c: 0, w: 0 }, med: { c: 0, w: 0 } };

  for (let i = WARMUP; i < candles.length - 5; i++) {
    const slice = candles.slice(i - WARMUP + 1, i + 1);
    const closes = slice.map(c => c.close);
    const highs = slice.map(c => c.high);
    const lows = slice.map(c => c.low);
    const volumes = slice.map(c => c.volume);
    const price = closes[closes.length - 1];

    const ts = Math.floor(candles[i].time / 300000) * 300000;
    const prevTs = ts - 300000 * 5;

    let score = 0, sigs = 0;

    // ─── Signal 1: Taker Buy/Sell (strongest short-term signal) ───
    const tbr = takerMap[ts];
    if (tbr !== undefined) {
      if (tbr > tkP85) { score += 3.0; sigs++; }
      else if (tbr < tkP15) { score -= 3.0; sigs++; }
      else if (tbr > tkP75) { score += 1.5; sigs++; }
      else if (tbr < tkP25) { score -= 1.5; sigs++; }
    }

    // ─── Signal 2: Long/Short Ratio (contrarian) ───
    const lsr = lsMap[ts];
    if (lsr !== undefined) {
      // HIGH L/S = crowded longs = bearish (contrarian)
      if (lsr > lsP85) { score -= 2.5; sigs++; }
      else if (lsr < lsP15) { score += 2.5; sigs++; }
      else if (lsr > lsP75) { score -= 1.0; sigs++; }
      else if (lsr < lsP25) { score += 1.0; sigs++; }
    }

    // ─── Signal 3: OI Change + Price Direction ───
    if (oiMap[ts] && oiMap[prevTs]) {
      const oiChg = (oiMap[ts] - oiMap[prevTs]) / oiMap[prevTs];
      const priceUp = closes[closes.length - 1] > closes[closes.length - 6];
      
      if (oiChg > oiP85 && priceUp) { score += 2.5; sigs++; }
      else if (oiChg > oiP85 && !priceUp) { score -= 2.0; sigs++; }
      else if (oiChg < oiP15 && priceUp) { score += 1.5; sigs++; } // squeeze
      else if (oiChg < oiP15 && !priceUp) { score -= 1.5; sigs++; }
    }

    // ─── Signal 4: RSI Extreme ───
    const rsiVal = rsi(closes, 14);
    if (rsiVal < 25) { score += 2.0; sigs++; }
    else if (rsiVal > 75) { score -= 2.0; sigs++; }
    else if (rsiVal < 35) { score += 0.8; sigs++; }
    else if (rsiVal > 65) { score -= 0.8; sigs++; }

    // ─── Signal 5: EMA alignment (context) ───
    const e9 = ema(closes, 9);
    const e21 = ema(closes, 21);
    score += e9[e9.length - 1] > e21[e21.length - 1] ? 0.5 : -0.5;

    // ─── Decision ───
    const absScore = Math.abs(score);
    const dir = absScore < 2.0 || sigs < 2 ? "neutral" : (score > 0 ? "up" : "down");
    const conf = Math.min(0.85, 0.50 + absScore * 0.035);

    const currentPrice = candles[i].close;
    for (const la of LOOKAHEAD) {
      if (i + la >= candles.length) continue;
      const fp = candles[i + la].close;
      const actual = fp > currentPrice ? "up" : "down";
      results[la].t++;
      if (dir === "neutral") results[la].n++;
      else if (dir === actual) results[la].c++;
      else results[la].w++;
    }

    if (i + 3 < candles.length && dir !== "neutral") {
      const fp = candles[i + 3].close;
      const correct = (dir === "up" && fp > currentPrice) || (dir === "down" && fp < currentPrice);
      const bucket = conf >= 0.62 ? "high" : "med";
      if (correct) confB[bucket].c++; else confB[bucket].w++;
    }
  }

  console.log("Lookahead | Correct | Wrong | Neutral | Accuracy (decided) | Trade Rate");
  console.log("----------|---------|-------|---------|--------------------|-----------");
  for (const la of LOOKAHEAD) {
    const r = results[la];
    const dec = r.c + r.w;
    const acc = dec > 0 ? ((r.c / dec) * 100).toFixed(1) : "N/A";
    const rate = r.t > 0 ? (((r.t - r.n) / r.t) * 100).toFixed(0) : "0";
    console.log(`${String(la).padStart(6)}x   | ${String(r.c).padStart(7)} | ${String(r.w).padStart(5)} | ${String(r.n).padStart(7)} | ${String(acc).padStart(18)}% | ${String(rate).padStart(9)}%`);
  }

  console.log("\n--- Confidence (3-candle) ---\n");
  for (const [l, d] of Object.entries(confB)) {
    const t = d.c + d.w;
    console.log(`${l.padEnd(6)}: ${d.c}/${t} = ${t > 0 ? ((d.c / t) * 100).toFixed(1) : "N/A"}%`);
  }

  // ─── ABLATION: Test each signal alone ───
  console.log("\n--- Signal Ablation (each alone, 3-candle) ---\n");
  
  const ablationSignals = {
    "taker_only": (ts, closes) => {
      const tbr = takerMap[ts];
      if (tbr === undefined) return "neutral";
      if (tbr > tkP85) return "up";
      if (tbr < tkP15) return "down";
      return "neutral";
    },
    "ls_ratio_contrarian": (ts) => {
      const lsr = lsMap[ts];
      if (lsr === undefined) return "neutral";
      if (lsr > lsP85) return "down";
      if (lsr < lsP15) return "up";
      return "neutral";
    },
    "oi_direction": (ts, closes) => {
      const prevTs = ts - 300000 * 5;
      if (!oiMap[ts] || !oiMap[prevTs]) return "neutral";
      const oiChg = (oiMap[ts] - oiMap[prevTs]) / oiMap[prevTs];
      const priceUp = closes[closes.length - 1] > closes[closes.length - 6];
      if (oiChg > oiP85) return priceUp ? "up" : "down";
      if (oiChg < oiP15) return priceUp ? "up" : "down";
      return "neutral";
    },
    "rsi_extreme": (ts, closes) => {
      const r = rsi(closes, 14);
      if (r < 30) return "up";
      if (r > 70) return "down";
      return "neutral";
    },
  };

  for (const [name, fn] of Object.entries(ablationSignals)) {
    let c = 0, w = 0, n = 0;
    for (let i = WARMUP; i < candles.length - 3; i++) {
      const slice = candles.slice(i - WARMUP + 1, i + 1);
      const closes = slice.map(c => c.close);
      const ts = Math.floor(candles[i].time / 300000) * 300000;
      const dir = fn(ts, closes);
      const fp = candles[i + 3].close;
      const actual = fp > candles[i].close ? "up" : "down";
      if (dir === "neutral") n++;
      else if (dir === actual) c++;
      else w++;
    }
    const dec = c + w;
    const acc = dec > 0 ? ((c / dec) * 100).toFixed(1) : "N/A";
    console.log(`${name.padEnd(22)}: ${c}/${dec} = ${acc}% (traded ${dec}/${c+w+n})`);
  }

  console.log("\n✅ v3b complete");
}

main().catch(console.error);
