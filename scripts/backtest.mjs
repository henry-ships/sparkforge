/**
 * SparkForge BTC Signal Backtester
 * 
 * Fetches historical Binance candles, runs the same TA logic as the endpoint,
 * and checks if the prediction was correct N candles later.
 */

const TIMEFRAME = process.argv[2] || "5m";
const CANDLES = 500; // fetch 500 candles, use first 100 as warmup

function ema(data, period) {
  const k = 2 / (period + 1);
  const result = [data[0]];
  for (let i = 1; i < data.length; i++) {
    result.push(data[i] * k + result[i - 1] * (1 - k));
  }
  return result;
}

function sma(data, period) {
  const result = [];
  for (let i = 0; i < data.length; i++) {
    if (i < period - 1) { result.push(NaN); continue; }
    result.push(data.slice(i - period + 1, i + 1).reduce((a, b) => a + b, 0) / period);
  }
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

function macd(closes) {
  const ema12 = ema(closes, 12);
  const ema26 = ema(closes, 26);
  const macdLine = ema12.map((v, i) => v - ema26[i]);
  const signalLine = ema(macdLine, 9);
  const last = macdLine.length - 1;
  return { macd: macdLine[last], signal: signalLine[last], histogram: macdLine[last] - signalLine[last] };
}

function bollingerBands(closes, period = 20) {
  const mid = sma(closes, period);
  const last = closes.length - 1;
  const midVal = mid[last];
  if (isNaN(midVal)) return { percentB: 0.5 };
  const slice = closes.slice(last - period + 1, last + 1);
  const std = Math.sqrt(slice.reduce((s, v) => s + (v - midVal) ** 2, 0) / period);
  const upper = midVal + 2 * std;
  const lower = midVal - 2 * std;
  return { percentB: (closes[last] - lower) / (upper - lower) };
}

function stochastic(highs, lows, closes, period = 14) {
  const len = closes.length;
  if (len < period) return { k: 50 };
  const hh = Math.max(...highs.slice(len - period));
  const ll = Math.min(...lows.slice(len - period));
  return { k: hh === ll ? 50 : ((closes[len - 1] - ll) / (hh - ll)) * 100 };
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

function obv(closes, volumes) {
  let val = 0;
  for (let i = 1; i < closes.length; i++) {
    if (closes[i] > closes[i - 1]) val += volumes[i];
    else if (closes[i] < closes[i - 1]) val -= volumes[i];
  }
  return val;
}

function predict(closes, highs, lows, volumes) {
  const signals = [];
  const price = closes[closes.length - 1];

  // RSI
  const rsiVal = rsi(closes, 14);
  signals.push({ s: rsiVal > 70 ? -1 : rsiVal < 30 ? 1 : rsiVal > 55 ? 1 : rsiVal < 45 ? -1 : 0, w: 1.5 });

  // MACD
  const m = macd(closes);
  signals.push({ s: m.histogram > 0 && m.macd > m.signal ? 1 : m.histogram < 0 && m.macd < m.signal ? -1 : 0, w: 1.5 });

  // EMA 9/21
  const ema9 = ema(closes, 9);
  const ema21 = ema(closes, 21);
  signals.push({ s: ema9[ema9.length - 1] > ema21[ema21.length - 1] ? 1 : -1, w: 1.2 });

  // EMA 50
  const ema50 = ema(closes, 50);
  signals.push({ s: price > ema50[ema50.length - 1] ? 1 : -1, w: 1.0 });

  // Bollinger
  const bb = bollingerBands(closes, 20);
  signals.push({ s: bb.percentB > 0.8 ? -1 : bb.percentB < 0.2 ? 1 : 0, w: 1.0 });

  // Stochastic
  const stoch = stochastic(highs, lows, closes, 14);
  signals.push({ s: stoch.k > 80 ? -1 : stoch.k < 20 ? 1 : stoch.k > 55 ? 1 : stoch.k < 45 ? -1 : 0, w: 1.0 });

  // Volume
  const recentVol = volumes.slice(-5).reduce((a, b) => a + b, 0) / 5;
  const prevVol = volumes.slice(-10, -5).reduce((a, b) => a + b, 0) / 5;
  const volRatio = prevVol > 0 ? recentVol / prevVol : 1;
  const priceUp = closes[closes.length - 1] > closes[closes.length - 6];
  signals.push({ s: volRatio > 1.1 ? (priceUp ? 1 : -1) : 0, w: 0.8 });

  // OBV
  const obvVal = obv(closes, volumes);
  const obvPrev = obv(closes.slice(0, -5), volumes.slice(0, -5));
  signals.push({ s: obvVal > obvPrev ? 1 : -1, w: 0.8 });

  // VWAP
  const vwapVal = vwap(highs, lows, closes, volumes);
  signals.push({ s: price > vwapVal ? 1 : -1, w: 1.0 });

  let bull = 0, bear = 0, total = 0;
  for (const { s, w } of signals) {
    total += w;
    if (s > 0) bull += w;
    else if (s < 0) bear += w;
  }

  const bullPct = bull / total;
  const bearPct = bear / total;
  if (bullPct > bearPct + 0.1) return { dir: "up", conf: +(0.5 + (bullPct - bearPct) * 0.5).toFixed(2) };
  if (bearPct > bullPct + 0.1) return { dir: "down", conf: +(0.5 + (bearPct - bullPct) * 0.5).toFixed(2) };
  return { dir: "neutral", conf: 0.5 };
}

async function main() {
  console.log(`\n🔬 SparkForge BTC Signal Backtest — ${TIMEFRAME} candles\n`);
  
  const url = `https://api.binance.us/api/v3/klines?symbol=BTCUSDT&interval=${TIMEFRAME}&limit=${CANDLES}`;
  const resp = await fetch(url);
  const raw = await resp.json();
  
  const candles = raw.map(k => ({
    time: k[0],
    open: parseFloat(k[1]),
    high: parseFloat(k[2]),
    low: parseFloat(k[3]),
    close: parseFloat(k[4]),
    volume: parseFloat(k[5]),
  }));

  const WARMUP = 100; // need 100 candles for indicators
  const LOOKAHEAD = [1, 3, 5]; // check accuracy after 1, 3, 5 candles
  
  const results = {};
  for (const la of LOOKAHEAD) results[la] = { correct: 0, wrong: 0, neutral: 0, total: 0 };

  for (let i = WARMUP; i < candles.length - 5; i++) {
    const slice = candles.slice(i - WARMUP + 1, i + 1);
    const closes = slice.map(c => c.close);
    const highs = slice.map(c => c.high);
    const lows = slice.map(c => c.low);
    const volumes = slice.map(c => c.volume);

    const pred = predict(closes, highs, lows, volumes);
    const currentPrice = candles[i].close;

    for (const la of LOOKAHEAD) {
      if (i + la >= candles.length) continue;
      const futurePrice = candles[i + la].close;
      const actualDir = futurePrice > currentPrice ? "up" : futurePrice < currentPrice ? "down" : "neutral";

      results[la].total++;
      if (pred.dir === "neutral") {
        results[la].neutral++;
      } else if (pred.dir === actualDir) {
        results[la].correct++;
      } else {
        results[la].wrong++;
      }
    }
  }

  console.log(`Data: ${candles.length} candles (${TIMEFRAME})`);
  console.log(`Test window: ${candles.length - WARMUP - 5} predictions\n`);
  
  console.log("Lookahead | Correct | Wrong | Neutral | Accuracy (excl. neutral) | Hit Rate (all)");
  console.log("----------|---------|-------|---------|-------------------------|---------------");
  
  for (const la of LOOKAHEAD) {
    const r = results[la];
    const decided = r.correct + r.wrong;
    const accDecided = decided > 0 ? ((r.correct / decided) * 100).toFixed(1) : "N/A";
    const accAll = r.total > 0 ? ((r.correct / r.total) * 100).toFixed(1) : "N/A";
    console.log(`${String(la).padStart(6)}x   | ${String(r.correct).padStart(7)} | ${String(r.wrong).padStart(5)} | ${String(r.neutral).padStart(7)} | ${String(accDecided).padStart(23)}% | ${String(accAll).padStart(13)}%`);
  }

  // Confidence bucketing
  console.log("\n--- Accuracy by Confidence Level ---\n");
  const confBuckets = { high: { correct: 0, wrong: 0 }, medium: { correct: 0, wrong: 0 }, low: { correct: 0, wrong: 0 } };
  
  for (let i = WARMUP; i < candles.length - 3; i++) {
    const slice = candles.slice(i - WARMUP + 1, i + 1);
    const closes = slice.map(c => c.close);
    const highs = slice.map(c => c.high);
    const lows = slice.map(c => c.low);
    const volumes = slice.map(c => c.volume);
    
    const pred = predict(closes, highs, lows, volumes);
    if (pred.dir === "neutral") continue;
    
    const futurePrice = candles[i + 3].close;
    const actualDir = futurePrice > candles[i].close ? "up" : "down";
    const correct = pred.dir === actualDir;
    
    const bucket = pred.conf >= 0.7 ? "high" : pred.conf >= 0.6 ? "medium" : "low";
    if (correct) confBuckets[bucket].correct++;
    else confBuckets[bucket].wrong++;
  }

  for (const [level, data] of Object.entries(confBuckets)) {
    const total = data.correct + data.wrong;
    const acc = total > 0 ? ((data.correct / total) * 100).toFixed(1) : "N/A";
    console.log(`${level.padEnd(8)} (conf ${level === "high" ? "≥0.70" : level === "medium" ? "0.60-0.69" : "<0.60"}): ${data.correct}/${total} = ${acc}%`);
  }

  console.log("\n✅ Backtest complete");
}

main().catch(console.error);
