/**
 * SparkForge BTC Signal v3 Backtester
 * 
 * Uses OKX derivatives data (funding, OI, long/short, taker volume, order book)
 * combined with price action from Binance.US
 * 
 * Since we can't backtest order book (no historical snapshots), we backtest
 * the signals we DO have history for: OI, long/short ratio, taker volume, price.
 * Order book imbalance will be live-only signal added to production.
 */

async function fetchJSON(url) {
  const r = await fetch(url);
  return r.json();
}

function ema(data, period) {
  const k = 2 / (period + 1);
  const result = [data[0]];
  for (let i = 1; i < data.length; i++) result.push(data[i] * k + result[i - 1] * (1 - k));
  return result;
}

function rsi(closes, period = 14) {
  if (closes.length < period + 1) return 50;
  let gains = 0, losses = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) gains += diff; else losses -= diff;
  }
  if (losses === 0) return 100;
  return 100 - 100 / (1 + gains / losses);
}

function vwapStdev(highs, lows, closes, volumes) {
  let cumTPV = 0, cumVol = 0;
  for (let i = 0; i < closes.length; i++) {
    const tp = (highs[i] + lows[i] + closes[i]) / 3;
    cumTPV += tp * volumes[i];
    cumVol += volumes[i];
  }
  const vw = cumVol === 0 ? closes[closes.length - 1] : cumTPV / cumVol;
  let sumSqDev = 0;
  for (let i = 0; i < closes.length; i++) {
    const tp = (highs[i] + lows[i] + closes[i]) / 3;
    sumSqDev += volumes[i] * (tp - vw) ** 2;
  }
  return { vwap: vw, stdev: Math.sqrt(sumSqDev / (cumVol || 1)) };
}

function predictV3(closes, highs, lows, volumes, derivData) {
  const price = closes[closes.length - 1];
  let score = 0;
  let signalCount = 0;
  const details = {};

  // ─── Signal 1: Order Book Imbalance (live only, simulated in backtest) ─── 
  // Skip in backtest — no historical data. Added in production.

  // ─── Signal 2: OI Change + Price Direction ─── Weight: HIGH
  if (derivData.oiChange !== undefined) {
    const priceChange = closes[closes.length - 1] - closes[closes.length - 6];
    const oiRising = derivData.oiChange > 0.01; // OI up > 1%
    const oiFalling = derivData.oiChange < -0.01;
    const priceUp = priceChange > 0;

    if (oiRising && priceUp) {
      // New money entering + price up = strong long trend
      score += 3.0; signalCount++;
      details.oi = { change: derivData.oiChange.toFixed(3), signal: "rising_oi_bullish" };
    } else if (oiRising && !priceUp) {
      // New shorts entering + price down = bearish pressure
      score -= 2.5; signalCount++;
      details.oi = { change: derivData.oiChange.toFixed(3), signal: "rising_oi_bearish" };
    } else if (oiFalling && priceUp) {
      // Short squeeze / position unwinding upward
      score += 1.5; signalCount++;
      details.oi = { change: derivData.oiChange.toFixed(3), signal: "short_squeeze" };
    } else if (oiFalling && !priceUp) {
      // Long liquidation / unwinding
      score -= 1.5; signalCount++;
      details.oi = { change: derivData.oiChange.toFixed(3), signal: "long_unwinding" };
    } else {
      details.oi = { change: derivData.oiChange?.toFixed(3) || "0", signal: "neutral" };
    }
  }

  // ─── Signal 3: Long/Short Ratio Extreme ─── Weight: MEDIUM
  if (derivData.longShortRatio !== undefined) {
    const lsr = derivData.longShortRatio;
    // When too many are long (ratio > 2.5), contrarian short
    // When too many are short (ratio < 0.7), contrarian long
    if (lsr > 2.5) {
      score -= 2.0; signalCount++;
      details.longShort = { ratio: lsr.toFixed(2), signal: "overcrowded_longs_bearish" };
    } else if (lsr < 0.7) {
      score += 2.0; signalCount++;
      details.longShort = { ratio: lsr.toFixed(2), signal: "overcrowded_shorts_bullish" };
    } else if (lsr > 1.8) {
      score -= 1.0; signalCount++;
      details.longShort = { ratio: lsr.toFixed(2), signal: "leaning_long" };
    } else if (lsr < 0.9) {
      score += 1.0; signalCount++;
      details.longShort = { ratio: lsr.toFixed(2), signal: "leaning_short" };
    } else {
      details.longShort = { ratio: lsr.toFixed(2), signal: "balanced" };
    }
  }

  // ─── Signal 4: Taker Buy/Sell Pressure ─── Weight: HIGH
  if (derivData.takerBuyRatio !== undefined) {
    const tbr = derivData.takerBuyRatio;
    // Taker buy ratio > 0.55 = aggressive buying (market orders hitting asks)
    // Taker buy ratio < 0.45 = aggressive selling
    if (tbr > 0.58) {
      score += 2.5; signalCount++;
      details.taker = { buyRatio: tbr.toFixed(3), signal: "strong_buying_pressure" };
    } else if (tbr < 0.42) {
      score -= 2.5; signalCount++;
      details.taker = { buyRatio: tbr.toFixed(3), signal: "strong_selling_pressure" };
    } else if (tbr > 0.53) {
      score += 1.0; signalCount++;
      details.taker = { buyRatio: tbr.toFixed(3), signal: "mild_buying" };
    } else if (tbr < 0.47) {
      score -= 1.0; signalCount++;
      details.taker = { buyRatio: tbr.toFixed(3), signal: "mild_selling" };
    } else {
      details.taker = { buyRatio: tbr.toFixed(3), signal: "neutral" };
    }
  }

  // ─── Signal 5: RSI Extreme Only ─── Weight: MEDIUM
  const rsiVal = rsi(closes, 14);
  if (rsiVal < 25) { score += 2.5; signalCount++; details.rsi = { value: rsiVal.toFixed(1), signal: "extreme_oversold" }; }
  else if (rsiVal > 75) { score -= 2.5; signalCount++; details.rsi = { value: rsiVal.toFixed(1), signal: "extreme_overbought" }; }
  else if (rsiVal < 35) { score += 1.0; signalCount++; details.rsi = { value: rsiVal.toFixed(1), signal: "oversold" }; }
  else if (rsiVal > 65) { score -= 1.0; signalCount++; details.rsi = { value: rsiVal.toFixed(1), signal: "overbought" }; }
  else { details.rsi = { value: rsiVal.toFixed(1), signal: "neutral" }; }

  // ─── Signal 6: VWAP Deviation ─── Weight: MEDIUM
  const { vwap: vw, stdev } = vwapStdev(highs, lows, closes, volumes);
  const vwapDev = stdev > 0 ? (price - vw) / stdev : 0;
  if (vwapDev > 2.0) { score -= 2.0; signalCount++; details.vwap = { dev: vwapDev.toFixed(2), signal: "revert_down" }; }
  else if (vwapDev < -2.0) { score += 2.0; signalCount++; details.vwap = { dev: vwapDev.toFixed(2), signal: "revert_up" }; }
  else { details.vwap = { dev: vwapDev.toFixed(2), signal: "neutral" }; }

  // ─── Signal 7: EMA Trend Alignment ─── Weight: LOW (context only)
  const ema9 = ema(closes, 9);
  const ema21 = ema(closes, 21);
  const e9 = ema9[ema9.length - 1];
  const e21 = ema21[ema21.length - 1];
  if (e9 > e21) { score += 0.5; details.trend = "bullish"; }
  else { score -= 0.5; details.trend = "bearish"; }

  // ─── Decision ───
  const absScore = Math.abs(score);
  if (signalCount < 2 || absScore < 2.5) {
    return { dir: "neutral", conf: 0.50, details, score: +score.toFixed(2), signals: signalCount };
  }

  const confidence = Math.min(0.85, 0.50 + absScore * 0.035);
  return {
    dir: score > 0 ? "up" : "down",
    conf: +confidence.toFixed(2),
    details,
    score: +score.toFixed(2),
    signals: signalCount,
  };
}

async function main() {
  console.log("\n🔬 SparkForge BTC Signal v3 Backtest (OKX Derivatives + Price)\n");

  // Fetch all data in parallel
  const [priceData, oiData, lsData, takerData] = await Promise.all([
    fetchJSON("https://api.binance.us/api/v3/klines?symbol=BTCUSDT&interval=5m&limit=1000"),
    fetchJSON("https://www.okx.com/api/v5/rubik/stat/contracts/open-interest-volume?ccy=BTC&period=5m"),
    fetchJSON("https://www.okx.com/api/v5/rubik/stat/contracts/long-short-account-ratio?ccy=BTC&period=5m"),
    fetchJSON("https://www.okx.com/api/v5/rubik/stat/taker-volume-contract?instId=BTC-USDT-SWAP&period=5m"),
  ]);

  if (!Array.isArray(priceData)) { console.error("Price API error"); return; }

  const candles = priceData.map(k => ({ time: k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
  
  // Build time-indexed maps for derivatives data
  const oiMap = {};
  for (const d of (oiData.data || [])) {
    const ts = Math.floor(+d[0] / 300000) * 300000; // round to 5m
    oiMap[ts] = +d[1]; // OI value
  }

  const lsMap = {};
  for (const d of (lsData.data || [])) {
    const ts = Math.floor(+d[0] / 300000) * 300000;
    lsMap[ts] = +d[1]; // long/short ratio
  }

  const takerMap = {};
  for (const d of (takerData.data || [])) {
    const ts = Math.floor(+d[0] / 300000) * 300000;
    const sell = +d[1], buy = +d[2];
    takerMap[ts] = (sell + buy) > 0 ? buy / (sell + buy) : 0.5;
  }

  console.log(`Price candles: ${candles.length}`);
  console.log(`OI data points: ${Object.keys(oiMap).length}`);
  console.log(`L/S ratio points: ${Object.keys(lsMap).length}`);
  console.log(`Taker data points: ${Object.keys(takerMap).length}\n`);

  const WARMUP = 100;
  const LOOKAHEAD = [1, 3, 5];
  const results = {};
  for (const la of LOOKAHEAD) results[la] = { correct: 0, wrong: 0, neutral: 0, total: 0 };
  const confBuckets = { high: { c: 0, w: 0 }, med: { c: 0, w: 0 }, low: { c: 0, w: 0 } };

  let derivHits = 0, derivMisses = 0;

  for (let i = WARMUP; i < candles.length - 5; i++) {
    const slice = candles.slice(i - WARMUP + 1, i + 1);
    const closes = slice.map(c => c.close);
    const highs = slice.map(c => c.high);
    const lows = slice.map(c => c.low);
    const volumes = slice.map(c => c.volume);

    const ts = Math.floor(candles[i].time / 300000) * 300000;
    const prevTs = ts - 300000 * 5; // 5 candles ago

    // Build derivatives context
    const derivData = {};
    
    if (oiMap[ts] && oiMap[prevTs]) {
      derivData.oiChange = (oiMap[ts] - oiMap[prevTs]) / oiMap[prevTs];
      derivHits++;
    } else { derivMisses++; }

    if (lsMap[ts]) derivData.longShortRatio = lsMap[ts];
    
    if (takerMap[ts]) derivData.takerBuyRatio = takerMap[ts];

    const pred = predictV3(closes, highs, lows, volumes, derivData);
    const currentPrice = candles[i].close;

    for (const la of LOOKAHEAD) {
      if (i + la >= candles.length) continue;
      const futurePrice = candles[i + la].close;
      const actualDir = futurePrice > currentPrice ? "up" : "down";

      results[la].total++;
      if (pred.dir === "neutral") results[la].neutral++;
      else if (pred.dir === actualDir) results[la].correct++;
      else results[la].wrong++;
    }

    if (i + 3 < candles.length && pred.dir !== "neutral") {
      const futurePrice = candles[i + 3].close;
      const correct = (pred.dir === "up" && futurePrice > currentPrice) || (pred.dir === "down" && futurePrice < currentPrice);
      const bucket = pred.conf >= 0.65 ? "high" : pred.conf >= 0.58 ? "med" : "low";
      if (correct) confBuckets[bucket].c++; else confBuckets[bucket].w++;
    }
  }

  console.log(`Derivatives data coverage: ${derivHits}/${derivHits + derivMisses} candles (${((derivHits / (derivHits + derivMisses)) * 100).toFixed(0)}%)\n`);

  console.log("Lookahead | Correct | Wrong | Neutral | Accuracy (decided) | Trade Rate");
  console.log("----------|---------|-------|---------|--------------------|-----------");
  for (const la of LOOKAHEAD) {
    const r = results[la];
    const decided = r.correct + r.wrong;
    const acc = decided > 0 ? ((r.correct / decided) * 100).toFixed(1) : "N/A";
    const rate = r.total > 0 ? (((r.total - r.neutral) / r.total) * 100).toFixed(0) : "0";
    console.log(`${String(la).padStart(6)}x   | ${String(r.correct).padStart(7)} | ${String(r.wrong).padStart(5)} | ${String(r.neutral).padStart(7)} | ${String(acc).padStart(18)}% | ${String(rate).padStart(9)}%`);
  }

  console.log("\n--- Confidence Breakdown (3-candle) ---\n");
  for (const [lvl, d] of Object.entries(confBuckets)) {
    const t = d.c + d.w;
    console.log(`${lvl.padEnd(6)}: ${d.c}/${t} = ${t > 0 ? ((d.c / t) * 100).toFixed(1) : "N/A"}%`);
  }

  console.log("\n✅ v3 Backtest complete");
}

main().catch(console.error);
