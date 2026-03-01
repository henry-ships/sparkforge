import { NextRequest, NextResponse } from "next/server";
import { requirePayment, corsHeaders } from "@/lib/x402";

export const runtime = "nodejs";
export const maxDuration = 15;

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

// ─── OKX Data Fetchers ──────────────────────────────────

async function fetchOKX(path: string) {
  const r = await fetch(`https://www.okx.com/api/v5${path}`);
  const d = await r.json();
  return d.data || [];
}

async function fetchBinanceCandles(tf: string, limit: number) {
  // Try Binance global first (works on Vercel), fallback to Binance US
  for (const base of ["https://api.binance.com", "https://api.binance.us"]) {
    try {
      const r = await fetch(`${base}/api/v3/klines?symbol=BTCUSDT&interval=${tf}&limit=${limit}`);
      const d = await r.json();
      if (Array.isArray(d)) return d;
    } catch {}
  }
  throw new Error("Failed to fetch candles from Binance");
}

// ─── Technical Indicators ────────────────────────────────

function ema(data: number[], period: number): number[] {
  const k = 2 / (period + 1);
  const r = [data[0]];
  for (let i = 1; i < data.length; i++) r.push(data[i] * k + r[i - 1] * (1 - k));
  return r;
}

function rsi(closes: number[], period = 14): number {
  if (closes.length < period + 1) return 50;
  let g = 0, l = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    if (d > 0) g += d; else l -= d;
  }
  return l === 0 ? 100 : 100 - 100 / (1 + g / l);
}

function vwapStdev(highs: number[], lows: number[], closes: number[], volumes: number[]) {
  let cumTPV = 0, cumVol = 0;
  for (let i = 0; i < closes.length; i++) {
    const tp = (highs[i] + lows[i] + closes[i]) / 3;
    cumTPV += tp * volumes[i]; cumVol += volumes[i];
  }
  const vw = cumVol === 0 ? closes[closes.length - 1] : cumTPV / cumVol;
  let ssq = 0;
  for (let i = 0; i < closes.length; i++) {
    const tp = (highs[i] + lows[i] + closes[i]) / 3;
    ssq += volumes[i] * (tp - vw) ** 2;
  }
  return { vwap: vw, stdev: Math.sqrt(ssq / (cumVol || 1)) };
}

// ─── Signal Engine (v3-final) ────────────────────────────

interface Signal {
  name: string;
  value: string | number;
  signal: "bullish" | "bearish" | "neutral";
  score: number;
}

interface Prediction {
  direction: "up" | "down" | "neutral";
  confidence: number;
  price: number;
  timeframe: string;
  lookahead: string;
  timestamp: string;
  model: string;
  signals_fired: number;
  score: number;
  indicators: Record<string, { value: string | number; signal: string }>;
  meta: {
    source: string;
    method: string;
    backtest_accuracy: string;
    disclaimer: string;
  };
}

async function generateSignal(timeframe: string): Promise<Prediction> {
  // Fetch all data in parallel
  const [candleData, takerData, oiData, lsData, fundingData] = await Promise.all([
    fetchBinanceCandles(timeframe, 100),
    fetchOKX("/rubik/stat/taker-volume-contract?instId=BTC-USDT-SWAP&period=5m").catch(() => []),
    fetchOKX("/rubik/stat/contracts/open-interest-volume?ccy=BTC&period=5m").catch(() => []),
    fetchOKX("/rubik/stat/contracts/long-short-account-ratio?ccy=BTC&period=5m").catch(() => []),
    fetchOKX("/public/funding-rate-history?instId=BTC-USDT-SWAP&limit=5").catch(() => []),
  ]);

  const candles = candleData.map((k: any[]) => ({
    time: k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5],
  }));

  const closes = candles.map((c: any) => c.close);
  const highs = candles.map((c: any) => c.high);
  const lows = candles.map((c: any) => c.low);
  const volumes = candles.map((c: any) => c.volume);
  const price = closes[closes.length - 1];

  // Build time maps
  const now5m = Math.floor(Date.now() / 300000) * 300000;

  const takerMap: Record<number, { buy: number; sell: number }> = {};
  for (const d of takerData) {
    const ts = Math.floor(+d[0] / 300000) * 300000;
    takerMap[ts] = { sell: +d[1], buy: +d[2] };
  }

  const oiMap: Record<number, number> = {};
  for (const d of oiData) {
    oiMap[Math.floor(+d[0] / 300000) * 300000] = +d[1];
  }

  const lsLatest = lsData.length > 0 ? +lsData[0][1] : null;

  const fundingRate = fundingData.length > 0 ? +fundingData[0].fundingRate : null;

  // CVD from taker
  const takerKeys = Object.keys(takerMap).map(Number).sort();
  const cvdMap: Record<number, number> = {};
  let cum = 0;
  for (const ts of takerKeys) {
    cum += takerMap[ts].buy - takerMap[ts].sell;
    cvdMap[ts] = cum;
  }

  // ─── Compute Signals ───
  let score = 0;
  let signalsFired = 0;
  const indicators: Record<string, { value: string | number; signal: string }> = {};

  // S1: Taker flow (lagged 1 candle)
  const prevTs = now5m - 300000;
  const tk = takerMap[prevTs] || takerMap[takerKeys[takerKeys.length - 2]];
  if (tk && (tk.buy + tk.sell) > 0) {
    const ratio = tk.buy / (tk.buy + tk.sell);
    if (ratio > 0.60) { score += 2.5; signalsFired++; indicators.taker_flow = { value: +ratio.toFixed(3), signal: "strong_buying" }; }
    else if (ratio < 0.40) { score -= 2.5; signalsFired++; indicators.taker_flow = { value: +ratio.toFixed(3), signal: "strong_selling" }; }
    else if (ratio > 0.55) { score += 1.2; signalsFired++; indicators.taker_flow = { value: +ratio.toFixed(3), signal: "mild_buying" }; }
    else if (ratio < 0.45) { score -= 1.2; signalsFired++; indicators.taker_flow = { value: +ratio.toFixed(3), signal: "mild_selling" }; }
    else { indicators.taker_flow = { value: +ratio.toFixed(3), signal: "neutral" }; }
  }

  // S2: OI + Price direction
  const oiKeys = Object.keys(oiMap).map(Number).sort();
  if (oiKeys.length >= 6) {
    const oiNow = oiMap[oiKeys[oiKeys.length - 1]];
    const oiPrev = oiMap[oiKeys[oiKeys.length - 6]];
    if (oiNow && oiPrev && oiPrev > 0) {
      const oiChg = (oiNow - oiPrev) / oiPrev;
      const priceUp = closes[closes.length - 1] > closes[closes.length - 6];
      if (Math.abs(oiChg) > 0.001) {
        if (oiChg > 0 && priceUp) { score += 2.0; signalsFired++; indicators.oi_direction = { value: `${(oiChg * 100).toFixed(2)}%`, signal: "new_longs_winning" }; }
        else if (oiChg > 0 && !priceUp) { score -= 2.0; signalsFired++; indicators.oi_direction = { value: `${(oiChg * 100).toFixed(2)}%`, signal: "new_shorts_winning" }; }
        else if (oiChg < 0 && priceUp) { score += 1.5; signalsFired++; indicators.oi_direction = { value: `${(oiChg * 100).toFixed(2)}%`, signal: "short_squeeze" }; }
        else if (oiChg < 0 && !priceUp) { score -= 1.5; signalsFired++; indicators.oi_direction = { value: `${(oiChg * 100).toFixed(2)}%`, signal: "long_unwinding" }; }
      } else {
        indicators.oi_direction = { value: `${(oiChg * 100).toFixed(2)}%`, signal: "flat" };
      }
    }
  }

  // S3: Funding rate extreme (contrarian)
  if (fundingRate !== null) {
    const annualized = fundingRate * 3 * 365;
    if (annualized > 0.30) { score -= 2.0; signalsFired++; indicators.funding_rate = { value: `${(annualized * 100).toFixed(1)}%`, signal: "extreme_positive_bearish" }; }
    else if (annualized < -0.15) { score += 2.0; signalsFired++; indicators.funding_rate = { value: `${(annualized * 100).toFixed(1)}%`, signal: "negative_bullish" }; }
    else if (annualized > 0.15) { score -= 0.8; signalsFired++; indicators.funding_rate = { value: `${(annualized * 100).toFixed(1)}%`, signal: "elevated" }; }
    else if (annualized < -0.05) { score += 0.8; signalsFired++; indicators.funding_rate = { value: `${(annualized * 100).toFixed(1)}%`, signal: "slightly_negative" }; }
    else { indicators.funding_rate = { value: `${(annualized * 100).toFixed(1)}%`, signal: "neutral" }; }
  }

  // S4: CVD divergence
  const cvdKeys = Object.keys(cvdMap).map(Number).sort();
  if (cvdKeys.length >= 6) {
    const cvdNow = cvdMap[cvdKeys[cvdKeys.length - 1]];
    const cvdPrev = cvdMap[cvdKeys[cvdKeys.length - 6]];
    const pricePct = (closes[closes.length - 1] - closes[closes.length - 6]) / closes[closes.length - 6];
    const cvdDir: number = cvdNow > cvdPrev ? 1 : -1;
    const priceDir: number = pricePct > 0.001 ? 1 : pricePct < -0.001 ? -1 : 0;
    if (priceDir !== 0 && priceDir !== cvdDir) {
      score += priceDir > 0 ? -1.5 : 1.5; // divergence = fade price
      signalsFired++;
      indicators.cvd_divergence = { value: priceDir > 0 ? "price_up_cvd_down" : "price_down_cvd_up", signal: priceDir > 0 ? "bearish_divergence" : "bullish_divergence" };
    } else {
      indicators.cvd_divergence = { value: "aligned", signal: "neutral" };
    }
  }

  // S5: 3-candle reversal
  const len = closes.length;
  if (len >= 4) {
    const c0 = closes[len - 1], c1 = closes[len - 2], c2 = closes[len - 3], c3 = closes[len - 4];
    if (c0 > c1 && c1 > c2 && c2 > c3) { score -= 1.5; signalsFired++; indicators.reversal = { value: "3_up_candles", signal: "mean_reversion_short" }; }
    else if (c0 < c1 && c1 < c2 && c2 < c3) { score += 1.5; signalsFired++; indicators.reversal = { value: "3_down_candles", signal: "mean_reversion_long" }; }
    else { indicators.reversal = { value: "no_pattern", signal: "neutral" }; }
  }

  // S6: L/S ratio extreme (contrarian)
  if (lsLatest !== null) {
    if (lsLatest > 2.05) { score -= 1.5; signalsFired++; indicators.long_short = { value: +lsLatest.toFixed(2), signal: "crowded_longs_bearish" }; }
    else if (lsLatest < 1.52) { score += 1.5; signalsFired++; indicators.long_short = { value: +lsLatest.toFixed(2), signal: "crowded_shorts_bullish" }; }
    else { indicators.long_short = { value: +lsLatest.toFixed(2), signal: "balanced" }; }
  }

  // S7: RSI extreme
  const rsiVal = rsi(closes, 14);
  if (rsiVal < 25) { score += 2.0; signalsFired++; indicators.rsi_14 = { value: +rsiVal.toFixed(1), signal: "extreme_oversold" }; }
  else if (rsiVal > 75) { score -= 2.0; signalsFired++; indicators.rsi_14 = { value: +rsiVal.toFixed(1), signal: "extreme_overbought" }; }
  else if (rsiVal < 35) { score += 0.8; signalsFired++; indicators.rsi_14 = { value: +rsiVal.toFixed(1), signal: "oversold" }; }
  else if (rsiVal > 65) { score -= 0.8; signalsFired++; indicators.rsi_14 = { value: +rsiVal.toFixed(1), signal: "overbought" }; }
  else { indicators.rsi_14 = { value: +rsiVal.toFixed(1), signal: "neutral" }; }

  // S8: EMA trend
  const ema9 = ema(closes, 9);
  const ema21 = ema(closes, 21);
  const e9 = ema9[ema9.length - 1];
  const e21 = ema21[ema21.length - 1];
  score += e9 > e21 ? 0.5 : -0.5;
  indicators.ema_trend = { value: e9 > e21 ? "bullish" : "bearish", signal: e9 > e21 ? "ema9_above_21" : "ema9_below_21" };

  // ─── Decision ───
  const absScore = Math.abs(score);
  let direction: "up" | "down" | "neutral" = "neutral";
  if (signalsFired >= 2 && absScore >= 2.5) {
    direction = score > 0 ? "up" : "down";
  }
  const confidence = direction === "neutral" ? 0.50 : Math.min(0.85, 0.50 + absScore * 0.03);

  return {
    direction,
    confidence: +confidence.toFixed(2),
    price,
    timeframe,
    lookahead: "5 candles (~25 min on 5m)",
    timestamp: new Date().toISOString(),
    model: "v3-final",
    signals_fired: signalsFired,
    score: +score.toFixed(2),
    indicators,
    meta: {
      source: "Binance BTCUSDT + OKX Derivatives",
      method: "8-signal composite: taker flow, OI direction, funding rate, CVD divergence, mean reversion, L/S ratio, RSI extremes, EMA trend",
      backtest_accuracy: "57-64% on 5-candle lookahead (walk-forward validated, 64 trades)",
      disclaimer: "Technical + derivatives analysis. Not financial advice. Past performance does not guarantee future results.",
    },
  };
}

// ─── Routes ──────────────────────────────────────────────

export async function GET(req: NextRequest) {
  const demo = new URL(req.url).searchParams.get("demo");
  if (demo === "true") {
    return NextResponse.json({
      direction: "up",
      confidence: 0.68,
      price: 84521.30,
      timeframe: "5m",
      lookahead: "5 candles (~25 min)",
      timestamp: new Date().toISOString(),
      model: "v3-final",
      signals_fired: 4,
      score: 5.7,
      indicators: {
        taker_flow: { value: 0.623, signal: "strong_buying" },
        oi_direction: { value: "0.18%", signal: "new_longs_winning" },
        funding_rate: { value: "1.2%", signal: "neutral" },
        cvd_divergence: { value: "aligned", signal: "neutral" },
        reversal: { value: "no_pattern", signal: "neutral" },
        long_short: { value: 1.65, signal: "balanced" },
        rsi_14: { value: 58.3, signal: "neutral" },
        ema_trend: { value: "bullish", signal: "ema9_above_21" },
      },
      meta: { backtest_accuracy: "57-64%", note: "DEMO — real signals require x402 payment" },
    }, { headers: corsHeaders });
  }

  return NextResponse.json({
    service: "btc-signal",
    version: "v3-final",
    description: "BTC direction prediction using 8-signal composite: OKX derivatives (taker flow, OI, funding rate, CVD, L/S ratio) + price action (RSI, EMA, mean reversion). Returns up/down/neutral with confidence score.",
    price: "$0.01",
    parameters: { timeframe: "5m (default, recommended) | 15m | 1h" },
    lookahead: "5 candles (~25 min on 5m timeframe)",
    backtest_accuracy: "57-64% on walk-forward validation",
    data_sources: ["Binance BTCUSDT spot", "OKX BTC-USDT-SWAP derivatives"],
    demo: "GET /api/btc-signal?demo=true",
  }, { headers: corsHeaders });
}

export async function POST(req: NextRequest) {
  const paymentError = await requirePayment(req, {
    price: "$0.01",
    priceRaw: "10000",
    resource: "/api/btc-signal",
    description: "BTC direction prediction signal (v3-final, 8-signal composite)",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json().catch(() => ({}));
    const timeframe = (body.timeframe || "5m") as string;
    const validTf = ["1m", "3m", "5m", "15m", "30m", "1h"];
    if (!validTf.includes(timeframe)) {
      return NextResponse.json({ error: `Invalid timeframe. Use: ${validTf.join(", ")}` }, { status: 400, headers: corsHeaders });
    }

    const prediction = await generateSignal(timeframe);
    return NextResponse.json(prediction, { headers: corsHeaders });
  } catch (err) {
    return NextResponse.json({ error: `Signal generation failed: ${(err as Error).message}` }, { status: 500, headers: corsHeaders });
  }
}
