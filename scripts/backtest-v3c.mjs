/**
 * v3c — OI-first model with taker confirmation
 * 
 * Research finding: OI direction = 53.5% standalone.
 * Hypothesis: OI + taker confirmation should push to 55-58%.
 * Also test: taker-LEADING (not concurrent) — does taker predict NEXT candle's price?
 */

async function fetchJSON(url) { return (await fetch(url)).json(); }

function percentile(arr, p) {
  const sorted = [...arr].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length * p)];
}

async function main() {
  console.log("\n🔬 v3c — OI-First + Taker Confirmation + Lead/Lag Tests\n");

  const [priceData, oiData, lsData, takerData] = await Promise.all([
    fetchJSON("https://api.binance.us/api/v3/klines?symbol=BTCUSDT&interval=5m&limit=1000"),
    fetchJSON("https://www.okx.com/api/v5/rubik/stat/contracts/open-interest-volume?ccy=BTC&period=5m"),
    fetchJSON("https://www.okx.com/api/v5/rubik/stat/contracts/long-short-account-ratio?ccy=BTC&period=5m"),
    fetchJSON("https://www.okx.com/api/v5/rubik/stat/taker-volume-contract?instId=BTC-USDT-SWAP&period=5m"),
  ]);

  if (!Array.isArray(priceData)) { console.error("Error"); return; }
  const candles = priceData.map(k => ({ time: k[0], close: +k[4] }));

  const oiMap = {}, lsMap = {}, takerMap = {};
  for (const d of (oiData.data || [])) oiMap[Math.floor(+d[0] / 300000) * 300000] = +d[1];
  for (const d of (lsData.data || [])) lsMap[Math.floor(+d[0] / 300000) * 300000] = +d[1];
  for (const d of (takerData.data || [])) {
    const ts = Math.floor(+d[0] / 300000) * 300000;
    takerMap[ts] = { sell: +d[1], buy: +d[2] };
  }

  // Test multiple strategies
  const strategies = {
    // Strategy A: OI trend (5-candle OI change + price direction)
    "A: OI+Price direction": (i) => {
      const ts = Math.floor(candles[i].time / 300000) * 300000;
      const prevTs = ts - 300000 * 5;
      if (!oiMap[ts] || !oiMap[prevTs]) return "neutral";
      const oiChg = (oiMap[ts] - oiMap[prevTs]) / oiMap[prevTs];
      const priceChg = candles[i].close - candles[i - 5].close;
      if (Math.abs(oiChg) < 0.001) return "neutral";
      if (oiChg > 0 && priceChg > 0) return "up";    // new longs + price up
      if (oiChg > 0 && priceChg < 0) return "down";   // new shorts + price down
      if (oiChg < 0 && priceChg > 0) return "up";     // short squeeze
      if (oiChg < 0 && priceChg < 0) return "down";   // long liquidation
      return "neutral";
    },

    // Strategy B: Taker imbalance (lagged 1 candle — does buying in candle N predict N+1?)
    "B: Taker lagged 1": (i) => {
      const ts = Math.floor(candles[i].time / 300000) * 300000;
      const prevTs = ts - 300000; // 1 candle ago
      const tk = takerMap[prevTs];
      if (!tk) return "neutral";
      const total = tk.buy + tk.sell;
      if (total === 0) return "neutral";
      const ratio = tk.buy / total;
      if (ratio > 0.60) return "up";
      if (ratio < 0.40) return "down";
      return "neutral";
    },

    // Strategy C: L/S extreme contrarian (only P10/P90)
    "C: L/S contrarian P10/90": (i) => {
      const ts = Math.floor(candles[i].time / 300000) * 300000;
      const lsr = lsMap[ts];
      if (!lsr) return "neutral";
      if (lsr > 2.05) return "down";  // extreme longs → short
      if (lsr < 1.52) return "up";    // extreme shorts → long
      return "neutral";
    },

    // Strategy D: OI + Taker confirmation
    "D: OI+Taker combo": (i) => {
      const ts = Math.floor(candles[i].time / 300000) * 300000;
      const prevTs = ts - 300000 * 5;
      if (!oiMap[ts] || !oiMap[prevTs]) return "neutral";
      const oiChg = (oiMap[ts] - oiMap[prevTs]) / oiMap[prevTs];
      const priceChg = candles[i].close - candles[i - 5].close;
      
      const tk = takerMap[ts];
      let takerBias = 0;
      if (tk) {
        const ratio = tk.buy / (tk.buy + tk.sell);
        if (ratio > 0.55) takerBias = 1;
        else if (ratio < 0.45) takerBias = -1;
      }

      if (Math.abs(oiChg) < 0.001) return "neutral";
      
      let oiSignal = 0;
      if (oiChg > 0 && priceChg > 0) oiSignal = 1;
      else if (oiChg > 0 && priceChg < 0) oiSignal = -1;
      else if (oiChg < 0 && priceChg > 0) oiSignal = 1;
      else if (oiChg < 0 && priceChg < 0) oiSignal = -1;

      // Only trade when OI and taker agree, or OI is strong
      if (oiSignal !== 0 && takerBias === oiSignal) {
        return oiSignal > 0 ? "up" : "down"; // Confirmed
      }
      if (Math.abs(oiChg) > 0.003 && oiSignal !== 0) {
        return oiSignal > 0 ? "up" : "down"; // Strong OI alone
      }
      return "neutral";
    },

    // Strategy E: Price momentum reversal (3-candle consecutive move → fade)
    "E: 3-candle reversal": (i) => {
      if (i < 3) return "neutral";
      const c0 = candles[i].close, c1 = candles[i-1].close, c2 = candles[i-2].close, c3 = candles[i-3].close;
      // 3 consecutive up candles → fade down
      if (c0 > c1 && c1 > c2 && c2 > c3) return "down";
      // 3 consecutive down → fade up
      if (c0 < c1 && c1 < c2 && c2 < c3) return "up";
      return "neutral";
    },

    // Strategy F: OI acceleration (is OI change accelerating?)
    "F: OI acceleration": (i) => {
      const ts = Math.floor(candles[i].time / 300000) * 300000;
      const t1 = ts - 300000 * 3;
      const t2 = ts - 300000 * 6;
      if (!oiMap[ts] || !oiMap[t1] || !oiMap[t2]) return "neutral";
      const chg1 = (oiMap[ts] - oiMap[t1]) / oiMap[t1];
      const chg2 = (oiMap[t1] - oiMap[t2]) / oiMap[t2];
      const accel = chg1 - chg2;
      const priceUp = candles[i].close > candles[i - 3].close;
      if (accel > 0.002 && priceUp) return "up";     // accelerating OI + price up
      if (accel > 0.002 && !priceUp) return "down";   // accelerating OI + price down
      if (accel < -0.002 && priceUp) return "up";     // decelerating but price up = squeeze
      if (accel < -0.002 && !priceUp) return "down";
      return "neutral";
    },
  };

  const WARMUP = 100;
  console.log("Strategy                       | Correct | Wrong | Neutral | Accuracy | Trades");
  console.log("-------------------------------|---------|-------|---------|----------|-------");

  for (const [name, fn] of Object.entries(strategies)) {
    let c = 0, w = 0, n = 0;
    for (let i = WARMUP; i < candles.length - 3; i++) {
      const dir = fn(i);
      const fp = candles[i + 3].close;
      const actual = fp > candles[i].close ? "up" : "down";
      if (dir === "neutral") n++;
      else if (dir === actual) c++;
      else w++;
    }
    const dec = c + w;
    const acc = dec > 0 ? ((c / dec) * 100).toFixed(1) : "N/A";
    console.log(`${name.padEnd(31)}| ${String(c).padStart(7)} | ${String(w).padStart(5)} | ${String(n).padStart(7)} | ${(acc + "%").padStart(8)} | ${String(dec).padStart(5)}`);
  }

  // Also test with 1-candle and 5-candle lookahead for the best strategies
  console.log("\n--- Best strategies across lookaheads ---\n");
  for (const name of ["A: OI+Price direction", "D: OI+Taker combo", "E: 3-candle reversal"]) {
    const fn = strategies[name];
    for (const la of [1, 3, 5]) {
      let c = 0, w = 0, n = 0;
      for (let i = WARMUP; i < candles.length - la; i++) {
        const dir = fn(i);
        const fp = candles[i + la].close;
        const actual = fp > candles[i].close ? "up" : "down";
        if (dir === "neutral") n++;
        else if (dir === actual) c++;
        else w++;
      }
      const dec = c + w;
      const acc = dec > 0 ? ((c / dec) * 100).toFixed(1) : "N/A";
      console.log(`${name.padEnd(25)} LA=${la}: ${c}/${dec} = ${acc}%`);
    }
    console.log();
  }

  console.log("✅ v3c complete");
}

main().catch(console.error);
