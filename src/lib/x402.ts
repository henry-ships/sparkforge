/**
 * x402 Payment Verification — Multi-Chain (Base + Solana)
 * 
 * Supports both EVM (Base mainnet) and Solana mainnet USDC payments.
 * Uses PayAI facilitator for verify + settle on both chains.
 * 
 * Flow:
 * 1. Client sends X-PAYMENT header with signed authorization
 * 2. We detect chain from payment payload and forward to facilitator
 * 3. Facilitator verifies + settles on-chain
 */

import { NextRequest, NextResponse } from "next/server";

// Base (EVM)
const PAYTO_BASE = "0xC9a83d67dE65DE0c67DC6A638F1c80d1f38068B5";
const USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

// Polygon
const PAYTO_POLYGON = PAYTO_BASE; // Same EVM address
const USDC_POLYGON = "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359";

// Solana
const PAYTO_SOLANA = "GcC2BxToADy17DwoG9eyLCs7rjQawZ4pSjQ7yBtFR1k8";
const USDC_SOLANA = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

// PayAI facilitator — supports Base + Solana mainnet
const FACILITATOR_URL = process.env.X402_FACILITATOR_URL || "https://facilitator.payai.network";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, X-Payment, X-402-Payment, Payment-Signature, PAYMENT-SIGNATURE",
};

interface PaymentConfig {
  price: string; // e.g. "$0.02"
  priceRaw: string; // e.g. "20000" (USDC 6-decimal units)
  resource: string; // e.g. "/api/generate"
  description: string;
}

/**
 * Returns 402 Payment Required response with both Base and Solana options
 */
export function paymentRequired(config: PaymentConfig): NextResponse {
  return NextResponse.json(
    {
      x402Version: 1,
      error: "Payment required",
      accepts: [
        {
          scheme: "exact",
          network: "base",
          maxAmountRequired: config.priceRaw,
          resource: `https://sparkforge.sh${config.resource}`,
          asset: USDC_BASE,
          payTo: PAYTO_BASE,
          description: config.description,
          mimeType: "application/json",
          maxTimeoutSeconds: 60,
          extra: {
            name: "USD Coin",
            version: "2",
            price: config.price,
            chain: "Base",
          },
        },
        {
          scheme: "exact",
          network: "polygon",
          maxAmountRequired: config.priceRaw,
          resource: `https://sparkforge.sh${config.resource}`,
          asset: USDC_POLYGON,
          payTo: PAYTO_POLYGON,
          description: config.description,
          mimeType: "application/json",
          maxTimeoutSeconds: 60,
          extra: {
            name: "USD Coin",
            version: "2",
            price: config.price,
            chain: "Polygon",
          },
        },
        {
          scheme: "exact",
          network: "solana",
          maxAmountRequired: config.priceRaw,
          resource: `https://sparkforge.sh${config.resource}`,
          asset: USDC_SOLANA,
          payTo: PAYTO_SOLANA,
          description: config.description,
          mimeType: "application/json",
          maxTimeoutSeconds: 60,
          extra: {
            price: config.price,
            chain: "Solana",
          },
        },
      ],
    },
    {
      status: 402,
      headers: {
        ...corsHeaders,
        "X-Payment-Required": "true",
      },
    }
  );
}

/**
 * Detect chain from payment payload
 * Solana payloads are typically base58/different structure from EVM base64
 */
function detectChain(paymentHeader: string): "base" | "polygon" | "solana" {
  try {
    const decoded = JSON.parse(
      Buffer.from(paymentHeader, "base64").toString("utf-8")
    );
    // Solana payloads have "network" field with "solana" prefix
    if (decoded.network?.startsWith("solana")) return "solana";
    // Polygon detection
    if (decoded.network === "polygon" || decoded.network === "eip155:137") return "polygon";
    // Or check for Solana-specific fields
    if (decoded.signature && !decoded.v && !decoded.r && !decoded.s) return "solana";
  } catch {
    // Not base64 JSON — try to detect from structure
  }
  return "base"; // default to Base/EVM
}

/**
 * Verify payment via the x402 facilitator (supports both chains)
 */
async function verifyViaFacilitator(
  paymentHeader: string,
  config: PaymentConfig
): Promise<{ valid: boolean; error?: string }> {
  try {
    const chain = detectChain(paymentHeader);
    
    const chainConfigs = {
      solana: { network: "solana", asset: USDC_SOLANA, payTo: PAYTO_SOLANA },
      polygon: { network: "polygon", asset: USDC_POLYGON, payTo: PAYTO_POLYGON },
      base: { network: "base", asset: USDC_BASE, payTo: PAYTO_BASE },
    };
    const cc = chainConfigs[chain];
    const extraFields = chain === "solana" 
      ? { price: config.price, chain: "Solana" }
      : { name: "USD Coin", version: "2", price: config.price, chain: chain === "polygon" ? "Polygon" : "Base" };
    
    const paymentRequirements = {
      scheme: "exact",
      network: cc.network,
      maxAmountRequired: config.priceRaw,
      resource: `https://sparkforge.sh${config.resource}`,
      asset: cc.asset,
      payTo: cc.payTo,
      description: config.description,
      mimeType: "application/json",
      maxTimeoutSeconds: 60,
      extra: extraFields,
    };

    // Decode base64 payment payload to JSON object
    let paymentPayload: Record<string, unknown>;
    try {
      paymentPayload = JSON.parse(Buffer.from(paymentHeader, "base64").toString("utf-8"));
    } catch {
      // If already JSON string, try parsing directly
      try {
        paymentPayload = JSON.parse(paymentHeader);
      } catch {
        return { valid: false, error: "Invalid payment payload encoding" };
      }
    }

    // Step 1: Verify
    const verifyResp = await fetch(`${FACILITATOR_URL}/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        paymentPayload,
        paymentRequirements,
      }),
    });

    if (!verifyResp.ok) {
      return { valid: false, error: `Facilitator verify failed: ${verifyResp.status}` };
    }

    const verifyResult = await verifyResp.json();
    if (!verifyResult.isValid) {
      return {
        valid: false,
        error: verifyResult.invalidReason || "Payment verification failed",
      };
    }

    // Step 2: Settle
    const settleResp = await fetch(`${FACILITATOR_URL}/settle`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        paymentPayload,
        paymentRequirements,
      }),
    });

    if (!settleResp.ok) {
      return { valid: false, error: `Facilitator settle failed: ${settleResp.status}` };
    }

    const settleResult = await settleResp.json();
    if (!settleResult.success) {
      return { valid: false, error: "Payment settlement failed" };
    }

    return { valid: true };
  } catch (err) {
    return {
      valid: false,
      error: `Facilitator error: ${(err as Error).message}`,
    };
  }
}

/**
 * Check payment header and verify via facilitator
 * Returns null if payment is valid, or a 402/error response if not
 */
export async function requirePayment(
  req: NextRequest,
  config: PaymentConfig
): Promise<NextResponse | null> {
  const paymentHeader =
    req.headers.get("x-payment") ||
    req.headers.get("payment-signature") ||
    req.headers.get("x-402-payment");

  if (!paymentHeader) {
    return paymentRequired(config);
  }

  // Verify payment via facilitator
  const result = await verifyViaFacilitator(paymentHeader, config);

  if (!result.valid) {
    return NextResponse.json(
      {
        error: "Payment verification failed",
        reason: result.error,
        hint: "Ensure your x402 payment is signed for Base (eip155:8453), Polygon (eip155:137), or Solana (solana:mainnet) USDC",
      },
      { status: 402, headers: corsHeaders }
    );
  }

  // Payment verified — proceed with request
  return null;
}

export { corsHeaders, PAYTO_BASE, PAYTO_SOLANA, USDC_BASE, USDC_SOLANA };
