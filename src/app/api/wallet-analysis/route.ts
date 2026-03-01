import { NextRequest, NextResponse } from "next/server";
import { requirePayment, corsHeaders } from "@/lib/x402";

export const runtime = "nodejs";
export const maxDuration = 15;

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

// ─── Chain Detection ─────────────────────────────────────

function detectChain(address: string, chain?: string): string {
  if (chain) return chain.toLowerCase();
  if (address.length >= 32 && !address.startsWith("0x")) return "solana";
  return "ethereum"; // default EVM — works for Base, Polygon, Ethereum
}

// ─── EVM Fetchers (Etherscan-compatible) ─────────────────

const EXPLORERS: Record<string, { api: string; key?: string; name: string }> = {
  ethereum: { api: "https://api.etherscan.io/api", name: "Ethereum" },
  base: { api: "https://api.basescan.org/api", name: "Base" },
  polygon: { api: "https://api.polygonscan.com/api", name: "Polygon" },
  arbitrum: { api: "https://api.arbiscan.io/api", name: "Arbitrum" },
  optimism: { api: "https://api-optimistic.etherscan.io/api", name: "Optimism" },
};

async function fetchExplorer(chain: string, params: Record<string, string>) {
  const explorer = EXPLORERS[chain] || EXPLORERS.ethereum;
  const qs = new URLSearchParams({ ...params, ...(explorer.key ? { apikey: explorer.key } : {}) });
  const r = await fetch(`${explorer.api}?${qs}`);
  if (!r.ok) return null;
  return r.json();
}

async function getEVMBalance(address: string, chain: string) {
  return fetchExplorer(chain, { module: "account", action: "balance", address, tag: "latest" });
}

async function getEVMTxns(address: string, chain: string, limit = 20) {
  return fetchExplorer(chain, { 
    module: "account", action: "txlist", address, 
    startblock: "0", endblock: "99999999", page: "1", offset: String(limit), sort: "desc" 
  });
}

async function getEVMTokenTxns(address: string, chain: string, limit = 20) {
  return fetchExplorer(chain, {
    module: "account", action: "tokentx", address,
    startblock: "0", endblock: "99999999", page: "1", offset: String(limit), sort: "desc"
  });
}

// ─── Solana Fetchers ─────────────────────────────────────

async function getSolanaBalance(address: string) {
  const r = await fetch("https://api.mainnet-beta.solana.com", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getBalance", params: [address] }),
  });
  const d = await r.json();
  return d.result?.value || 0;
}

async function getSolanaTokens(address: string) {
  const r = await fetch("https://api.mainnet-beta.solana.com", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0", id: 1,
      method: "getTokenAccountsByOwner",
      params: [address, { programId: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" }, { encoding: "jsonParsed" }],
    }),
  });
  const d = await r.json();
  return d.result?.value || [];
}

async function getSolanaSignatures(address: string, limit = 20) {
  const r = await fetch("https://api.mainnet-beta.solana.com", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0", id: 1,
      method: "getSignaturesForAddress",
      params: [address, { limit }],
    }),
  });
  const d = await r.json();
  return d.result || [];
}

// ─── Analysis Engine ─────────────────────────────────────

interface WalletReport {
  address: string;
  chain: string;
  timestamp: string;
  balance: {
    native: number;
    native_symbol: string;
    native_usd: number | null;
  };
  tokens: Array<{
    symbol: string;
    name: string;
    balance: number;
    contract: string;
    decimals: number;
  }>;
  recent_activity: {
    total_txns_sampled: number;
    recent_txns: Array<{
      hash: string;
      from: string;
      to: string;
      value: string;
      timestamp: string;
      type: string;
    }>;
  };
  token_transfers: Array<{
    token_symbol: string;
    from: string;
    to: string;
    value: string;
    timestamp: string;
    direction: "in" | "out";
  }>;
  profile: {
    age_estimate: string | null;
    is_contract: boolean | null;
    activity_level: string;
    primary_activity: string;
  };
  signals: string[];
  risk_flags: string[];
}

async function analyzeEVM(address: string, chain: string): Promise<WalletReport> {
  const [balData, txData, tokenTxData] = await Promise.all([
    getEVMBalance(address, chain),
    getEVMTxns(address, chain),
    getEVMTokenTxns(address, chain),
  ]);

  const nativeBalance = balData?.result ? parseInt(balData.result) / 1e18 : 0;
  
  // Get native price
  const nativeSymbol = chain === "polygon" ? "MATIC" : "ETH";
  let nativeUsd: number | null = null;
  try {
    const priceId = chain === "polygon" ? "matic-network" : "ethereum";
    const priceData = await fetch(`https://api.coingecko.com/api/v3/simple/price?ids=${priceId}&vs_currencies=usd`).then(r => r.json());
    nativeUsd = priceData?.[priceId]?.usd ? nativeBalance * priceData[priceId].usd : null;
  } catch {}

  const txns = (txData?.result || []).slice(0, 20);
  const tokenTxns = (tokenTxData?.result || []).slice(0, 20);
  const addrLower = address.toLowerCase();

  // Parse transactions
  const recentTxns = txns.map((tx: any) => ({
    hash: tx.hash,
    from: tx.from,
    to: tx.to || "contract_creation",
    value: (parseInt(tx.value || "0") / 1e18).toFixed(6),
    timestamp: new Date(parseInt(tx.timeStamp) * 1000).toISOString(),
    type: tx.from?.toLowerCase() === addrLower ? "outgoing" : "incoming",
  }));

  // Parse token transfers
  const tokenTransfers = tokenTxns.map((tx: any) => ({
    token_symbol: tx.tokenSymbol || "UNKNOWN",
    from: tx.from,
    to: tx.to,
    value: (parseInt(tx.value || "0") / Math.pow(10, parseInt(tx.tokenDecimal) || 18)).toFixed(4),
    timestamp: new Date(parseInt(tx.timeStamp) * 1000).toISOString(),
    direction: (tx.to?.toLowerCase() === addrLower ? "in" : "out") as "in" | "out",
  }));

  // Unique tokens from transfers
  const tokenSet = new Map<string, any>();
  for (const tx of tokenTxns) {
    if (!tokenSet.has(tx.contractAddress)) {
      tokenSet.set(tx.contractAddress, {
        symbol: tx.tokenSymbol || "UNKNOWN",
        name: tx.tokenName || "Unknown Token",
        balance: 0, // can't get current balance from just transfers
        contract: tx.contractAddress,
        decimals: parseInt(tx.tokenDecimal) || 18,
      });
    }
  }

  // Profile analysis
  const signals: string[] = [];
  const riskFlags: string[] = [];
  let ageEstimate: string | null = null;
  let activityLevel = "unknown";
  let primaryActivity = "unknown";

  if (txns.length > 0) {
    const oldest = new Date(parseInt(txns[txns.length - 1].timeStamp) * 1000);
    const newest = new Date(parseInt(txns[0].timeStamp) * 1000);
    ageEstimate = `First sampled tx: ${oldest.toISOString().split("T")[0]}`;
    
    const daysBetween = (newest.getTime() - oldest.getTime()) / 86400000;
    if (daysBetween > 0) {
      const txPerDay = txns.length / daysBetween;
      if (txPerDay > 10) { activityLevel = "very_high"; signals.push("very_active_wallet"); }
      else if (txPerDay > 2) activityLevel = "high";
      else if (txPerDay > 0.5) activityLevel = "moderate";
      else activityLevel = "low";
    }
  }

  // Contract interactions
  const contractCalls = txns.filter((tx: any) => tx.input && tx.input !== "0x" && tx.input.length > 10);
  if (contractCalls.length > txns.length * 0.7) {
    primaryActivity = "defi_heavy";
    signals.push("primarily_contract_interactions");
  } else if (tokenTransfers.length > txns.length * 0.5) {
    primaryActivity = "token_trading";
  } else {
    primaryActivity = "general";
  }

  // Risk flags
  if (nativeBalance === 0 && txns.length > 0) riskFlags.push("zero_native_balance");
  if (nativeBalance > 100) signals.push("whale_native_balance");
  const outgoing = recentTxns.filter((tx: any) => tx.type === "outgoing");
  const incoming = recentTxns.filter((tx: any) => tx.type === "incoming");
  if (outgoing.length > incoming.length * 3) riskFlags.push("mostly_outflows");
  if (incoming.length > outgoing.length * 3) signals.push("accumulating");

  // Check if likely contract
  const isContract = txns.some((tx: any) => tx.to?.toLowerCase() === addrLower && tx.input === "0x");

  return {
    address,
    chain: EXPLORERS[chain]?.name || chain,
    timestamp: new Date().toISOString(),
    balance: { native: +nativeBalance.toFixed(6), native_symbol: nativeSymbol, native_usd: nativeUsd ? +nativeUsd.toFixed(2) : null },
    tokens: Array.from(tokenSet.values()),
    recent_activity: { total_txns_sampled: txns.length, recent_txns: recentTxns.slice(0, 10) },
    token_transfers: tokenTransfers.slice(0, 10),
    profile: { age_estimate: ageEstimate, is_contract: isContract, activity_level: activityLevel, primary_activity: primaryActivity },
    signals,
    risk_flags: riskFlags,
  };
}

async function analyzeSolana(address: string): Promise<WalletReport> {
  const [balance, tokens, sigs] = await Promise.all([
    getSolanaBalance(address),
    getSolanaTokens(address),
    getSolanaSignatures(address),
  ]);

  const solBalance = balance / 1e9;
  let solUsd: number | null = null;
  try {
    const p = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd").then(r => r.json());
    solUsd = p?.solana?.usd ? solBalance * p.solana.usd : null;
  } catch {}

  const tokenList = tokens.map((t: any) => {
    const info = t.account?.data?.parsed?.info;
    return {
      symbol: "SPL",
      name: info?.mint || "Unknown",
      balance: info?.tokenAmount?.uiAmount || 0,
      contract: info?.mint || "",
      decimals: info?.tokenAmount?.decimals || 0,
    };
  }).filter((t: any) => t.balance > 0);

  const recentTxns = sigs.slice(0, 10).map((s: any) => ({
    hash: s.signature,
    from: address,
    to: "unknown",
    value: "0",
    timestamp: s.blockTime ? new Date(s.blockTime * 1000).toISOString() : "unknown",
    type: "unknown",
  }));

  const signals: string[] = [];
  const riskFlags: string[] = [];
  if (solBalance > 100) signals.push("whale_sol_balance");
  if (solBalance === 0) riskFlags.push("zero_sol_balance");
  if (tokenList.length > 20) signals.push("diverse_token_portfolio");
  if (sigs.length >= 20) signals.push("active_wallet");

  return {
    address,
    chain: "Solana",
    timestamp: new Date().toISOString(),
    balance: { native: +solBalance.toFixed(6), native_symbol: "SOL", native_usd: solUsd ? +solUsd.toFixed(2) : null },
    tokens: tokenList.slice(0, 20),
    recent_activity: { total_txns_sampled: sigs.length, recent_txns: recentTxns },
    token_transfers: [],
    profile: {
      age_estimate: sigs.length > 0 && sigs[sigs.length - 1].blockTime
        ? `First sampled tx: ${new Date(sigs[sigs.length - 1].blockTime * 1000).toISOString().split("T")[0]}`
        : null,
      is_contract: null,
      activity_level: sigs.length >= 20 ? "high" : sigs.length >= 5 ? "moderate" : "low",
      primary_activity: tokenList.length > 5 ? "token_trading" : "general",
    },
    signals,
    risk_flags: riskFlags,
  };
}

// ─── Routes ──────────────────────────────────────────────

export async function GET(req: NextRequest) {
  const demo = new URL(req.url).searchParams.get("demo");
  if (demo === "true") {
    return NextResponse.json({
      address: "0x6dC88e65c36c256ed6937f83c4b22CBbBE1894FD",
      chain: "Base",
      timestamp: new Date().toISOString(),
      balance: { native: 0.002, native_symbol: "ETH", native_usd: 6.40 },
      tokens: [{ symbol: "USDC", name: "USD Coin", balance: 15.0, contract: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", decimals: 6 }],
      profile: { activity_level: "moderate", primary_activity: "defi_heavy" },
      signals: ["primarily_contract_interactions"],
      risk_flags: [],
      meta: { note: "DEMO — real analysis requires x402 payment" },
    }, { headers: corsHeaders });
  }

  return NextResponse.json({
    service: "wallet-analysis",
    version: "v1",
    description: "Wallet analysis: native balance, token holdings, recent transactions, activity profiling, risk flags. Supports EVM chains (Ethereum, Base, Polygon, Arbitrum, Optimism) and Solana.",
    price: "$0.05",
    parameters: {
      address: "Wallet address (EVM 0x... or Solana base58)",
      chain: "(optional) ethereum | base | polygon | arbitrum | optimism | solana — auto-detected if omitted",
    },
    demo: "GET /api/wallet-analysis?demo=true",
  }, { headers: corsHeaders });
}

export async function POST(req: NextRequest) {
  const paymentError = await requirePayment(req, {
    price: "$0.05",
    priceRaw: "50000",
    resource: "/api/wallet-analysis",
    description: "Wallet analysis report (balance, tokens, activity, risk flags)",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json().catch(() => ({}));
    const address = body.address || body.wallet;
    if (!address) {
      return NextResponse.json({ error: "Missing 'address' parameter" }, { status: 400, headers: corsHeaders });
    }

    const chain = detectChain(address, body.chain);
    const report = chain === "solana"
      ? await analyzeSolana(address)
      : await analyzeEVM(address, chain);

    return NextResponse.json(report, { headers: corsHeaders });
  } catch (err) {
    return NextResponse.json({ error: `Analysis failed: ${(err as Error).message}` }, { status: 500, headers: corsHeaders });
  }
}
