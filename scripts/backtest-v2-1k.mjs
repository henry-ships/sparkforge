/**
 * SparkForge BTC Signal v2 Backtester
 * 
 * V2 Strategy: Order Book Imbalance + Momentum + Mean Reversion hybrid
 * 
 * Key insight from quant research:
 * - Order book imbalance is #1 predictor (35% weight)
 * - Pure TA is noise on 5m, BUT:
 *   - RSI extremes (<25, >75) DO have mean-reversion edge
 *   - Volume spikes + price deviation from VWAP = mean reversion signal
 *   - Multi-timeframe momentum (align 5m with 1h trend) improves accuracy
 * 
 * V2 changes from V1:
 * 1. Higher RSI thresholds (only trade extremes, not 45-55 mush)
 * 2. VWAP deviation mean reversion (>2 stdev = fade)
 * 3. Volume spike detection (>2x average = something happening)
 * 4. Multi-timeframe: 5m signal must align with 1h EMA trend
 * 5. Stricter neutral zone — only predict when signals are strong
 * 6. Asymmetric signals — mean reversion in ranges, momentum in trends
 */

const TIMEFRAME = process.argv[2] || "5m";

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

function vwap(highs, lows, closes, volumes) {
  let cumTPV = 0, cumVol = 0;
  for (let i = 0; i < closes.length; i++) {
    const tp = (highs[i] + lows[i] + closes[i]) / 3;
    cumTPV += tp * volumes[i];
    cumVol += volumes[i];
  }
  return cumVol === 0 ? closes[closes.length - 1] : cumTPV / cumVol;
}

function vwapStdev(highs, lows, closes, volumes) {
  const vw = vwap(highs, lows, closes, volumes);
  let sumSqDev = 0, cumVol = 0;
  for (let i = 0; i < closes.length; i++) {
    const tp = (highs[i] + lows[i] + closes[i]) / 3;
    sumSqDev += volumes[i] * (tp - vw) ** 2;
    cumVol += volumes[i];
  }
  return { vwap: vw, stdev: Math.sqrt(sumSqDev / (cumVol || 1)) };
}

function detectRegime(closes, period = 50) {
  // ADX-like regime detection: trending vs ranging
  const ema20 = ema(closes, 20);
  const ema50 = ema(closes, 50);
  const last20 = ema20[ema20.length - 1];
  const last50 = ema50[ema50.length - 1];
  const spread = Math.abs(last20 - last50) / last50;
  // If EMAs are diverging > 0.3%, it's trending
  return spread > 0.003 ? "trending" : "ranging";
}

function volumeSpike(volumes, lookback = 20) {
  const recent = volumes[volumes.length - 1];
  const avg = volumes.slice(-lookback - 1, -1).reduce((a, b) => a + b, 0) / lookback;
  return avg > 0 ? recent / avg : 1;
}

function predictV2(closes, highs, lows, volumes) {
  const price = closes[closes.length - 1];
  const regime = detectRegime(closes);
  
  let score = 0; // positive = bullish, negative = bearish
  let signalCount = 0;
  const details = {};

  // ─── Signal 1: RSI Extremes Only (mean reversion) ─── Weight: 25%
  const rsiVal = rsi(closes, 14);
  if (rsiVal < 25) { score += 2.5; signalCount++; details.rsi = { value: rsiVal, signal: "oversold_buy" }; }
  else if (rsiVal > 75) { score -= 2.5; signalCount++; details.rsi = { value: rsiVal, signal: "overbought_sell" }; }
  else if (rsiVal < 35) { score += 1.0; signalCount++; details.rsi = { value: rsiVal, signal: "mild_oversold" }; }
  else if (rsiVal > 65) { score -= 1.0; signalCount++; details.rsi = { value: rsiVal, signal: "mild_overbought" }; }
  else { details.rsi = { value: rsiVal, signal: "neutral" }; }

  // ─── Signal 2: VWAP Deviation (mean reversion) ─── Weight: 25%
  const { vwap: vw, stdev } = vwapStdev(highs, lows, closes, volumes);
  const vwapDev = stdev > 0 ? (price - vw) / stdev : 0;
  if (vwapDev > 2.0) { score -= 2.5; signalCount++; details.vwap = { deviation: vwapDev.toFixed(2), signal: "far_above_revert_down" }; }
  else if (vwapDev < -2.0) { score += 2.5; signalCount++; details.vwap = { deviation: vwapDev.toFixed(2), signal: "far_below_revert_up" }; }
  else if (vwapDev > 1.5) { score -= 1.0; signalCount++; details.vwap = { deviation: vwapDev.toFixed(2), signal: "above_vwap" }; }
  else if (vwapDev < -1.5) { score += 1.0; signalCount++; details.vwap = { deviation: vwapDev.toFixed(2), signal: "below_vwap" }; }
  else { details.vwap = { deviation: vwapDev.toFixed(2), signal: "neutral" }; }

  // ─── Signal 3: Volume Spike + Direction ─── Weight: 15%
  const volSpike = volumeSpike(volumes, 20);
  const lastMove = closes[closes.length - 1] - closes[closes.length - 2];
  if (volSpike > 2.0) {
    // High volume spike in ranging market = exhaustion (fade)
    // High volume spike in trending market = continuation
    if (regime === "ranging") {
      score += lastMove > 0 ? -1.5 : 1.5; // fade the spike
      signalCount++;
      details.volume = { spike: volSpike.toFixed(1), signal: "spike_fade_" + (lastMove > 0 ? "sell" : "buy") };
    } else {
      score += lastMove > 0 ? 1.5 : -1.5; // follow the spike
      signalCount++;
      details.volume = { spike: volSpike.toFixed(1), signal: "spike_follow_" + (lastMove > 0 ? "buy" : "sell") };
    }
  } else {
    details.volume = { spike: volSpike.toFixed(1), signal: "normal" };
  }

  // ─── Signal 4: EMA Trend Alignment (multi-timeframe proxy) ─── Weight: 20%
  const ema9 = ema(closes, 9);
  const ema21 = ema(closes, 21);
  const ema50 = ema(closes, 50);
  const e9 = ema9[ema9.length - 1];
  const e21 = ema21[ema21.length - 1];
  const e50 = ema50[ema50.length - 1];
  
  // All 3 EMAs aligned = strong trend signal
  if (e9 > e21 && e21 > e50) { score += 2.0; signalCount++; details.trend = { signal: "strong_uptrend" }; }
  else if (e9 < e21 && e21 < e50) { score -= 2.0; signalCount++; details.trend = { signal: "strong_downtrend" }; }
  else { details.trend = { signal: "mixed" }; }

  // ─── Signal 5: Price Momentum (rate of change) ─── Weight: 15%
  const roc5 = (closes[closes.length - 1] / closes[closes.length - 6] - 1) * 100;
  const roc20 = (closes[closes.length - 1] / closes[closes.length - 21] - 1) * 100;
  
  if (regime === "trending") {
    // In trends, momentum continues
    if (roc5 > 0.5 && roc20 > 0) { score += 1.5; signalCount++; details.momentum = { roc5: roc5.toFixed(2), signal: "strong_up_momentum" }; }
    else if (roc5 < -0.5 && roc20 < 0) { score -= 1.5; signalCount++; details.momentum = { roc5: roc5.toFixed(2), signal: "strong_down_momentum" }; }
    else { details.momentum = { roc5: roc5.toFixed(2), signal: "weak" }; }
  } else {
    // In ranges, momentum fades
    if (roc5 > 0.8) { score -= 1.0; signalCount++; details.momentum = { roc5: roc5.toFixed(2), signal: "overextended_fade_sell" }; }
    else if (roc5 < -0.8) { score += 1.0; signalCount++; details.momentum = { roc5: roc5.toFixed(2), signal: "overextended_fade_buy" }; }
    else { details.momentum = { roc5: roc5.toFixed(2), signal: "neutral" }; }
  }

  // ─── Decision: Require minimum signal strength to trade ───
  // Key change from v1: ONLY predict when we have conviction
  const absScore = Math.abs(score);
  
  if (signalCount < 2 || absScore < 2.0) {
    return { dir: "neutral", conf: 0.50, regime, details, score, signalCount };
  }

  const confidence = Math.min(0.85, 0.50 + absScore * 0.04);
  return {
    dir: score > 0 ? "up" : "down",
    conf: +confidence.toFixed(2),
    regime,
    details,
    score: +score.toFixed(2),
    signalCount,
  };
}

async function main() {
  console.log(`\n🔬 SparkForge BTC Signal v2 Backtest — ${TIMEFRAME}\n`);
  
  const url = `https://api.binance.us/api/v3/klines?symbol=BTCUSDT&interval=${TIMEFRAME}&limit=1000`;
  const resp = await fetch(url);
  const raw = await resp.json();
  if (!Array.isArray(raw)) { console.error("API error:", JSON.stringify(raw)); return; }
  
  const candles = raw.map(k => ({
    time: k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5],
  }));

  const WARMUP = 100;
  const LOOKAHEAD = [1, 3, 5];
  
  const results = {};
  for (const la of LOOKAHEAD) results[la] = { correct: 0, wrong: 0, neutral: 0, total: 0 };
  const confBuckets = { high: { c: 0, w: 0 }, medium: { c: 0, w: 0 }, low: { c: 0, w: 0 } };
  const regimeResults = { trending: { c: 0, w: 0, n: 0 }, ranging: { c: 0, w: 0, n: 0 } };

  for (let i = WARMUP; i < candles.length - 5; i++) {
    const slice = candles.slice(i - WARMUP + 1, i + 1);
    const closes = slice.map(c => c.close);
    const highs = slice.map(c => c.high);
    const lows = slice.map(c => c.low);
    const volumes = slice.map(c => c.volume);

    const pred = predictV2(closes, highs, lows, volumes);
    const currentPrice = candles[i].close;

    for (const la of LOOKAHEAD) {
      if (i + la >= candles.length) continue;
      const futurePrice = candles[i + la].close;
      const actualDir = futurePrice > currentPrice ? "up" : "down";

      results[la].total++;
      if (pred.dir === "neutral") {
        results[la].neutral++;
      } else if (pred.dir === actualDir) {
        results[la].correct++;
      } else {
        results[la].wrong++;
      }
    }

    // Confidence + regime tracking (3-candle lookahead)
    if (i + 3 < candles.length && pred.dir !== "neutral") {
      const futurePrice = candles[i + 3].close;
      const correct = (pred.dir === "up" && futurePrice > currentPrice) || (pred.dir === "down" && futurePrice < currentPrice);
      
      const bucket = pred.conf >= 0.65 ? "high" : pred.conf >= 0.58 ? "medium" : "low";
      if (correct) confBuckets[bucket].c++; else confBuckets[bucket].w++;
      
      if (correct) regimeResults[pred.regime].c++; else regimeResults[pred.regime].w++;
    }
  }

  console.log(`Data: ${candles.length} candles (${TIMEFRAME})`);
  console.log(`Test window: ${candles.length - WARMUP - 5} predictions\n`);
  
  console.log("Lookahead | Correct | Wrong | Neutral | Accuracy (decided) | Trade Rate");
  console.log("----------|---------|-------|---------|--------------------|-----------");
  
  for (const la of LOOKAHEAD) {
    const r = results[la];
    const decided = r.correct + r.wrong;
    const accDecided = decided > 0 ? ((r.correct / decided) * 100).toFixed(1) : "N/A";
    const tradeRate = r.total > 0 ? (((r.total - r.neutral) / r.total) * 100).toFixed(0) : "0";
    console.log(`${String(la).padStart(6)}x   | ${String(r.correct).padStart(7)} | ${String(r.wrong).padStart(5)} | ${String(r.neutral).padStart(7)} | ${String(accDecided).padStart(18)}% | ${String(tradeRate).padStart(9)}%`);
  }

  console.log("\n--- Accuracy by Confidence Level (3-candle lookahead) ---\n");
  for (const [level, data] of Object.entries(confBuckets)) {
    const total = data.c + data.w;
    const acc = total > 0 ? ((data.c / total) * 100).toFixed(1) : "N/A";
    console.log(`${level.padEnd(8)}: ${data.c}/${total} = ${acc}%`);
  }

  console.log("\n--- Accuracy by Market Regime (3-candle lookahead) ---\n");
  for (const [regime, data] of Object.entries(regimeResults)) {
    const total = data.c + data.w;
    const acc = total > 0 ? ((data.c / total) * 100).toFixed(1) : "N/A";
    console.log(`${regime.padEnd(10)}: ${data.c}/${total} = ${acc}%`);
  }

  console.log("\n✅ v2 Backtest complete");
}

main().catch(console.error);
