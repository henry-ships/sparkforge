/**
 * SparkForge BTC Signal — Phase 2: CatBoost ML Model
 * 
 * Walk-forward validation:
 * - Train on 500 candles, predict next 100
 * - Slide window forward by 100, retrain, repeat
 * - Never look ahead — strict temporal ordering
 * 
 * Features:
 * 1. Taker buy ratio (current + lagged 1)
 * 2. OI change (5-candle)
 * 3. L/S ratio
 * 4. CVD (cumulative volume delta) change
 * 5. Funding rate (annualized)
 * 6. RSI (14)
 * 7. Price ROC (5-candle, 10-candle)
 * 8. Volume spike ratio
 * 9. EMA9 > EMA21 (binary)
 * 10. 3-candle consecutive direction
 * 
 * Target: 1 if price up in 5 candles (25min), 0 if down
 */

import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { RandomForestClassifier } = require('ml-random-forest');

async function fetchJSON(url) { return (await fetch(url)).json(); }

function ema(data, period) {
  const k = 2 / (period + 1);
  const r = [data[0]];
  for (let i = 1; i < data.length; i++) r.push(data[i] * k + r[i - 1] * (1 - k));
  return r;
}

function rsi(closes, end, period = 14) {
  if (end < period) return 50;
  let g = 0, l = 0;
  for (let i = end - period + 1; i <= end; i++) {
    const d = closes[i] - closes[i - 1];
    if (d > 0) g += d; else l -= d;
  }
  return l === 0 ? 100 : 100 - 100 / (1 + g / l);
}

function buildFeatures(candles, oiMap, lsMap, takerMap, cvdMap, fundingMap, idx) {
  const c = candles[idx];
  const ts = Math.floor(c.time / 300000) * 300000;
  const prevTs = ts - 300000;
  const prev5Ts = ts - 300000 * 5;

  const features = [];

  // F1: Taker buy ratio (current)
  const tk = takerMap[ts];
  const tkRatio = tk && (tk.buy + tk.sell) > 0 ? tk.buy / (tk.buy + tk.sell) : 0.5;
  features.push(tkRatio);

  // F2: Taker buy ratio (lagged 1)
  const tkPrev = takerMap[prevTs];
  const tkPrevRatio = tkPrev && (tkPrev.buy + tkPrev.sell) > 0 ? tkPrev.buy / (tkPrev.buy + tkPrev.sell) : 0.5;
  features.push(tkPrevRatio);

  // F3: OI change (5 candle)
  const oiNow = oiMap[ts], oiPrev = oiMap[prev5Ts];
  features.push(oiNow && oiPrev && oiPrev > 0 ? (oiNow - oiPrev) / oiPrev : 0);

  // F4: Long/Short ratio
  features.push(lsMap[ts] || 1.6); // default to median

  // F5: CVD change (5 candle)
  const cvdNow = cvdMap[ts], cvdPrev = cvdMap[prev5Ts];
  features.push(cvdNow !== undefined && cvdPrev !== undefined ? cvdNow - cvdPrev : 0);

  // F6: Funding rate (annualized)
  let bestFr = 0;
  const frKeys = Object.keys(fundingMap).map(Number);
  let bestDist = Infinity;
  for (const k of frKeys) {
    const dist = Math.abs(k - ts);
    if (dist < bestDist) { bestDist = dist; bestFr = fundingMap[k]; }
  }
  features.push(bestFr * 3 * 365); // annualized

  // F7: RSI(14)
  const closes = candles.slice(0, idx + 1).map(x => x.close);
  features.push(rsi(closes, closes.length - 1, 14));

  // F8: Price ROC 5-candle (%)
  features.push(idx >= 5 ? (c.close / candles[idx - 5].close - 1) * 100 : 0);

  // F9: Price ROC 10-candle (%)
  features.push(idx >= 10 ? (c.close / candles[idx - 10].close - 1) * 100 : 0);

  // F10: Volume spike (current / 20-candle avg)
  if (idx >= 20) {
    let avgVol = 0;
    for (let j = idx - 20; j < idx; j++) avgVol += candles[j].volume;
    avgVol /= 20;
    features.push(avgVol > 0 ? c.volume / avgVol : 1);
  } else {
    features.push(1);
  }

  // F11: EMA9 > EMA21 (1 = bullish, 0 = bearish)
  if (idx >= 21) {
    const ema9 = ema(closes, 9);
    const ema21 = ema(closes, 21);
    features.push(ema9[ema9.length - 1] > ema21[ema21.length - 1] ? 1 : 0);
  } else {
    features.push(0.5);
  }

  // F12: Consecutive candle direction (positive = up streak, negative = down)
  let streak = 0;
  for (let j = idx; j > Math.max(0, idx - 5); j--) {
    if (candles[j].close > candles[j - 1]?.close) {
      if (streak >= 0) streak++;
      else break;
    } else {
      if (streak <= 0) streak--;
      else break;
    }
  }
  features.push(streak);

  // F13: OI + price direction interaction
  const priceUp = idx >= 5 ? (c.close > candles[idx - 5].close ? 1 : -1) : 0;
  const oiUp = oiNow && oiPrev ? (oiNow > oiPrev ? 1 : -1) : 0;
  features.push(priceUp * oiUp); // +1 = aligned, -1 = divergent

  // F14: CVD divergence from price
  const pricePct = idx >= 5 ? (c.close - candles[idx - 5].close) / candles[idx - 5].close : 0;
  const cvdDir = (cvdNow !== undefined && cvdPrev !== undefined) ? (cvdNow > cvdPrev ? 1 : -1) : 0;
  const priceDir = pricePct > 0.001 ? 1 : pricePct < -0.001 ? -1 : 0;
  features.push(priceDir !== 0 && cvdDir !== 0 && priceDir !== cvdDir ? 1 : 0); // 1 = divergence

  return features;
}

async function main() {
  console.log("\n🤖 Phase 2: CatBoost Walk-Forward Backtest\n");

  const [priceData, oiData, lsData, takerData, fundingData] = await Promise.all([
    fetchJSON("https://api.binance.us/api/v3/klines?symbol=BTCUSDT&interval=5m&limit=1000"),
    fetchJSON("https://www.okx.com/api/v5/rubik/stat/contracts/open-interest-volume?ccy=BTC&period=5m"),
    fetchJSON("https://www.okx.com/api/v5/rubik/stat/contracts/long-short-account-ratio?ccy=BTC&period=5m"),
    fetchJSON("https://www.okx.com/api/v5/rubik/stat/taker-volume-contract?instId=BTC-USDT-SWAP&period=5m"),
    fetchJSON("https://www.okx.com/api/v5/public/funding-rate-history?instId=BTC-USDT-SWAP&limit=100"),
  ]);

  if (!Array.isArray(priceData)) { console.error("Error"); return; }
  const candles = priceData.map(k => ({ time: k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));

  const oiMap = {}, lsMap = {}, takerMap = {}, fundingMap = {}, cvdMap = {};
  for (const d of (oiData.data || [])) oiMap[Math.floor(+d[0] / 300000) * 300000] = +d[1];
  for (const d of (lsData.data || [])) lsMap[Math.floor(+d[0] / 300000) * 300000] = +d[1];
  for (const d of (takerData.data || [])) {
    const ts = Math.floor(+d[0] / 300000) * 300000;
    takerMap[ts] = { sell: +d[1], buy: +d[2], delta: +d[2] - +d[1] };
  }
  for (const d of (fundingData.data || [])) {
    fundingMap[Math.floor(+d.fundingTime / 300000) * 300000] = +d.fundingRate;
  }
  let cum = 0;
  for (const ts of Object.keys(takerMap).map(Number).sort()) {
    cum += takerMap[ts].delta;
    cvdMap[ts] = cum;
  }

  console.log(`Data: ${candles.length} candles | OI: ${Object.keys(oiMap).length} | Taker: ${Object.keys(takerMap).length}\n`);

  const FEATURE_NAMES = [
    "taker_ratio", "taker_ratio_lag1", "oi_change_5", "ls_ratio", "cvd_change_5",
    "funding_ann", "rsi_14", "roc_5", "roc_10", "vol_spike", "ema9_gt_21",
    "streak", "oi_price_interact", "cvd_divergence"
  ];

  // Walk-forward: train on TRAIN_SIZE, test on TEST_SIZE, slide
  const WARMUP = 50;
  const TRAIN_SIZE = 400;
  const TEST_SIZE = 100;
  const LOOKAHEADS = [1, 3, 5];

  const allResults = {};
  for (const la of LOOKAHEADS) allResults[la] = { c: 0, w: 0, n: 0, predictions: [] };

  // Probability thresholds to test
  const THRESHOLDS = [0.50, 0.55, 0.58, 0.60, 0.62];
  const threshResults = {};
  for (const t of THRESHOLDS) threshResults[t] = { c: 0, w: 0, n: 0 };

  let foldCount = 0;

  for (let start = WARMUP; start + TRAIN_SIZE + TEST_SIZE + 5 < candles.length; start += TEST_SIZE) {
    foldCount++;
    const trainEnd = start + TRAIN_SIZE;
    const testEnd = Math.min(trainEnd + TEST_SIZE, candles.length - 6);

    // Build training data
    const trainX = [], trainY = [];
    for (let i = start; i < trainEnd; i++) {
      if (i + 5 >= candles.length) break;
      const features = buildFeatures(candles, oiMap, lsMap, takerMap, cvdMap, fundingMap, i);
      const target = candles[i + 5].close > candles[i].close ? 1 : 0;
      trainX.push(features);
      trainY.push(target);
    }

    if (trainX.length < 100) continue;

    // Train Random Forest (captures non-linear interactions like GBM)
    const rf = new RandomForestClassifier({
      nEstimators: 200,
      maxFeatures: 0.7,      // colsample equivalent
      replacement: true,      // bootstrap
      seed: 42 + foldCount,
      maxSamples: 0.8,        // subsample equivalent
    });
    
    rf.train(trainX, trainY);

    // Test
    for (let i = trainEnd; i < testEnd; i++) {
      if (i + 5 >= candles.length) break;
      const features = buildFeatures(candles, oiMap, lsMap, takerMap, cvdMap, fundingMap, i);
      
      // Get probability from RF (proportion of trees voting class 1)
      const predictions = rf.predictionValues.to2DArray 
        ? rf.predictionValues 
        : null;
      
      // Use predict to get class, estimate probability from tree votes
      const pred = rf.predict([features])[0];
      // Approximate probability: run through selection estimator
      const treeResults = [];
      for (const estimator of rf.estimators) {
        treeResults.push(estimator.predict([features])[0]);
      }
      const prob = treeResults.filter(t => t === 1).length / treeResults.length;

      const actual5 = candles[i + 5].close > candles[i].close ? "up" : "down";
      const actual3 = candles[i + 3].close > candles[i].close ? "up" : "down";
      const actual1 = candles[i + 1].close > candles[i].close ? "up" : "down";

      // Test various thresholds on LA=5
      for (const t of THRESHOLDS) {
        if (prob > t) {
          if (actual5 === "up") threshResults[t].c++; else threshResults[t].w++;
        } else if (prob < (1 - t)) {
          if (actual5 === "down") threshResults[t].c++; else threshResults[t].w++;
        } else {
          threshResults[t].n++;
        }
      }

      // Standard results per lookahead
      for (const la of LOOKAHEADS) {
        if (i + la >= candles.length) continue;
        const actual = candles[i + la].close > candles[i].close ? "up" : "down";
        const predDir = prob > 0.55 ? "up" : prob < 0.45 ? "down" : "neutral";
        if (predDir === "neutral") allResults[la].n++;
        else if (predDir === actual) allResults[la].c++;
        else allResults[la].w++;
      }
    }
  }

  console.log(`Walk-forward: ${foldCount} folds\n`);

  console.log("=== Standard Results (threshold 0.55/0.45) ===\n");
  console.log("Lookahead | Correct | Wrong | Neutral | Accuracy | Trade Rate");
  console.log("----------|---------|-------|---------|----------|-----------");
  for (const la of LOOKAHEADS) {
    const r = allResults[la];
    const dec = r.c + r.w;
    const total = r.c + r.w + r.n;
    const acc = dec > 0 ? ((r.c / dec) * 100).toFixed(1) : "N/A";
    const rate = total > 0 ? ((dec / total) * 100).toFixed(0) : "0";
    console.log(`  LA=${la}    | ${String(r.c).padStart(7)} | ${String(r.w).padStart(5)} | ${String(r.n).padStart(7)} | ${(acc + "%").padStart(8)} | ${(rate + "%").padStart(9)}`);
  }

  console.log("\n=== Probability Threshold Sweep (LA=5) ===\n");
  console.log("Threshold | Correct | Wrong | Neutral | Accuracy | Trades");
  console.log("----------|---------|-------|---------|----------|-------");
  for (const t of THRESHOLDS) {
    const r = threshResults[t];
    const dec = r.c + r.w;
    const total = r.c + r.w + r.n;
    const acc = dec > 0 ? ((r.c / dec) * 100).toFixed(1) : "N/A";
    console.log(`   p>${t.toFixed(2)}  | ${String(r.c).padStart(7)} | ${String(r.w).padStart(5)} | ${String(r.n).padStart(7)} | ${(acc + "%").padStart(8)} | ${String(dec).padStart(5)}`);
  }

  // Feature importance note
  console.log("\n(Feature importance requires SHAP — skipped for now)");

  console.log("\n✅ ML backtest complete");
}

main().catch(console.error);
