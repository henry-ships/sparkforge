/**
 * /api/cron — Scheduled Task Runner (Registration)
 *
 * Agents register webhooks they want called on a schedule. SparkForge stores
 * the registration and a Vercel Cron job hits /api/cron/trigger every minute
 * to dispatch due webhooks.
 *
 * Operations:
 *  - register : POST { action: "register", webhook: "https://...", schedule: "every-5-min", payload: {} }
 *  - list     : POST { action: "list" }
 *  - delete   : POST { action: "delete", cronId: "..." }
 *
 * NOTE (Production): In-process memory is NOT durable across Vercel cold starts
 * or multiple instances. For production, store registrations in Redis (Upstash),
 * a database (PlanetScale, Supabase), or use Vercel's native cron with a durable
 * queue like BullMQ + Redis or Inngest.
 *
 * Pricing:
 *  - register : $0.01
 *  - list     : $0.001
 *  - delete   : free
 */

import { NextRequest, NextResponse } from "next/server";
import { requirePayment, corsHeaders } from "@/lib/x402";

export const runtime = "nodejs";
export const maxDuration = 15;

// ─── Types ────────────────────────────────────────────────

export interface CronRegistration {
  id: string;
  owner: string;           // wallet address that registered
  webhook: string;         // URL to POST to on schedule
  schedule: string;        // cron expression (5-field standard)
  payload: Record<string, unknown>;
  createdAt: number;       // ms since epoch
  lastTriggered: number | null;
  triggerCount: number;
  enabled: boolean;
}

// ─── In-Memory Store ──────────────────────────────────────
// NOTE: See production note above.

const MAX_CRONS_PER_WALLET = 20;

// cronId → registration
export const cronStore = new Map<string, CronRegistration>();

// ─── Cron Expression Validation ───────────────────────────

/**
 * Validates a 5-field cron expression (minute hour dom month dow).
 * Supports: numbers, *, ranges (1-5), steps (* /5), lists (1,2,3).
 * This is a lightweight validator — not a full cron parser.
 */
export function isValidCronExpression(expr: string): boolean {
  if (typeof expr !== "string") return false;
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) return false;

  const ranges = [
    [0, 59],   // minute
    [0, 23],   // hour
    [1, 31],   // day of month
    [1, 12],   // month
    [0, 7],    // day of week (0 and 7 = Sunday)
  ];

  return parts.every((part, i) => {
    const [min, max] = ranges[i];
    // Wildcard
    if (part === "*") return true;
    // Step: */5 or 1-5/2
    if (part.includes("/")) {
      const [range, step] = part.split("/");
      const stepNum = parseInt(step, 10);
      if (isNaN(stepNum) || stepNum < 1) return false;
      if (range === "*") return true;
      if (range.includes("-")) {
        const [a, b] = range.split("-").map(Number);
        return !isNaN(a) && !isNaN(b) && a >= min && b <= max && a <= b;
      }
      const n = parseInt(range, 10);
      return !isNaN(n) && n >= min && n <= max;
    }
    // Range: 1-5
    if (part.includes("-")) {
      const [a, b] = part.split("-").map(Number);
      return !isNaN(a) && !isNaN(b) && a >= min && b <= max && a <= b;
    }
    // List: 1,2,3
    if (part.includes(",")) {
      return part.split(",").every((p) => {
        const n = parseInt(p, 10);
        return !isNaN(n) && n >= min && n <= max;
      });
    }
    // Single number
    const n = parseInt(part, 10);
    return !isNaN(n) && n >= min && n <= max;
  });
}

// ─── Helpers ──────────────────────────────────────────────

function generateId(): string {
  return `cron_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Extract the caller wallet address from the x402 payment header.
 */
function extractCallerWallet(req: NextRequest): string | null {
  const paymentHeader =
    req.headers.get("x-payment") ||
    req.headers.get("payment-signature") ||
    req.headers.get("x-402-payment");

  if (!paymentHeader) return null;

  try {
    const decoded = JSON.parse(Buffer.from(paymentHeader, "base64").toString("utf-8"));
    const from =
      decoded.from ||
      decoded.authorization?.from ||
      decoded.publicKey || // Solana
      decoded.payer ||
      null;
    return typeof from === "string" ? from.toLowerCase() : null;
  } catch {
    return null;
  }
}

function walletCrons(wallet: string): CronRegistration[] {
  const key = wallet.toLowerCase();
  return Array.from(cronStore.values()).filter((c) => c.owner === key);
}

// ─── OPTIONS ─────────────────────────────────────────────

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

// ─── GET (service info) ───────────────────────────────────

export async function GET() {
  return NextResponse.json(
    {
      service: "cron",
      version: "v1",
      description:
        "Register webhooks to be called on a cron schedule. SparkForge stores your registration; a Vercel Cron job triggers /api/cron/trigger every minute to dispatch due webhooks.",
      pricing: {
        register: "$0.01 per registration",
        list: "$0.001 per check",
        delete: "free",
      },
      operations: {
        register: {
          action: "register",
          webhook: "https://your-agent.example.com/callback",
          schedule: "*/5 * * * *",
          payload: { key: "value" },
        },
        list: { action: "list" },
        delete: { action: "delete", cronId: "cron_..." },
      },
      limits: {
        maxPerWallet: MAX_CRONS_PER_WALLET,
        scheduleFormat: "5-field cron (minute hour dom month dow)",
        examples: ["*/5 * * * *", "0 * * * *", "0 9 * * 1-5"],
      },
      triggerEndpoint: {
        url: "/api/cron/trigger",
        description:
          "Hit this every minute via Vercel Cron (vercel.json: { \"crons\": [{ \"path\": \"/api/cron/trigger\", \"schedule\": \"* * * * *\" }] }). Secured with CRON_SECRET env var.",
      },
    },
    { headers: corsHeaders }
  );
}

// ─── POST ─────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body" },
      { status: 400, headers: corsHeaders }
    );
  }

  const action = body.action as string;
  if (!action || !["register", "list", "delete"].includes(action)) {
    return NextResponse.json(
      { error: "action must be one of: register, list, delete" },
      { status: 400, headers: corsHeaders }
    );
  }

  // ── delete is free ────────────────────────────────────
  if (action === "delete") {
    const callerWallet = extractCallerWallet(req);
    const walletFallback =
      typeof body.wallet === "string" ? body.wallet.toLowerCase() : null;
    const caller = callerWallet || walletFallback;

    if (!caller) {
      return NextResponse.json(
        {
          error:
            "Cannot determine caller wallet. Provide x402 payment header or 'wallet' in body.",
        },
        { status: 400, headers: corsHeaders }
      );
    }

    const cronId = body.cronId as string;
    if (!cronId || typeof cronId !== "string") {
      return NextResponse.json(
        { error: "cronId is required" },
        { status: 400, headers: corsHeaders }
      );
    }

    const cron = cronStore.get(cronId);
    if (!cron) {
      return NextResponse.json(
        { error: "Cron registration not found" },
        { status: 404, headers: corsHeaders }
      );
    }
    if (cron.owner !== caller) {
      return NextResponse.json(
        { error: "You do not own this cron registration" },
        { status: 403, headers: corsHeaders }
      );
    }

    cronStore.delete(cronId);
    return NextResponse.json(
      { action: "delete", cronId, success: true },
      { headers: corsHeaders }
    );
  }

  // register and list require payment
  const priceConfig =
    action === "register"
      ? { price: "$0.01", priceRaw: "10000", description: "Register a cron-triggered webhook" }
      : { price: "$0.001", priceRaw: "1000", description: "List cron registrations" };

  const paymentError = await requirePayment(req, {
    ...priceConfig,
    resource: "/api/cron",
  });
  if (paymentError) return paymentError;

  const callerWallet = extractCallerWallet(req);
  if (!callerWallet) {
    return NextResponse.json(
      {
        error: "Could not extract caller wallet from payment header",
        hint: "Ensure your x402 payment payload includes a 'from' (EVM) or 'publicKey' (Solana) field",
      },
      { status: 400, headers: corsHeaders }
    );
  }

  // ── list ──────────────────────────────────────────────
  if (action === "list") {
    const crons = walletCrons(callerWallet).map((c) => ({
      cronId: c.id,
      webhook: c.webhook,
      schedule: c.schedule,
      payload: c.payload,
      enabled: c.enabled,
      createdAt: new Date(c.createdAt).toISOString(),
      lastTriggered: c.lastTriggered
        ? new Date(c.lastTriggered).toISOString()
        : null,
      triggerCount: c.triggerCount,
    }));

    return NextResponse.json(
      { action: "list", wallet: callerWallet, crons, total: crons.length, success: true },
      { headers: corsHeaders }
    );
  }

  // ── register ──────────────────────────────────────────
  if (action === "register") {
    const webhook = body.webhook as string;
    const schedule = body.schedule as string;
    const payload = (body.payload as Record<string, unknown>) || {};

    if (!webhook || typeof webhook !== "string" || webhook.trim().length === 0) {
      return NextResponse.json(
        { error: "'webhook' URL is required" },
        { status: 400, headers: corsHeaders }
      );
    }
    try {
      const url = new URL(webhook.trim());
      if (!["http:", "https:"].includes(url.protocol)) throw new Error("Protocol must be http or https");
    } catch {
      return NextResponse.json(
        { error: "'webhook' must be a valid http/https URL" },
        { status: 400, headers: corsHeaders }
      );
    }
    if (!schedule || typeof schedule !== "string") {
      return NextResponse.json(
        { error: "'schedule' is required (5-field cron expression)" },
        { status: 400, headers: corsHeaders }
      );
    }
    if (!isValidCronExpression(schedule)) {
      return NextResponse.json(
        {
          error: "Invalid cron expression. Must be 5-field (minute hour dom month dow).",
          examples: ["*/5 * * * *", "0 * * * *", "0 9 * * 1-5"],
        },
        { status: 400, headers: corsHeaders }
      );
    }
    if (typeof payload !== "object" || Array.isArray(payload)) {
      return NextResponse.json(
        { error: "'payload' must be a JSON object" },
        { status: 400, headers: corsHeaders }
      );
    }

    // Enforce per-wallet limit
    const existing = walletCrons(callerWallet);
    if (existing.length >= MAX_CRONS_PER_WALLET) {
      return NextResponse.json(
        {
          error: `Maximum ${MAX_CRONS_PER_WALLET} cron registrations per wallet reached. Delete some before adding new ones.`,
        },
        { status: 429, headers: corsHeaders }
      );
    }

    const cronId = generateId();
    const registration: CronRegistration = {
      id: cronId,
      owner: callerWallet,
      webhook: webhook.trim(),
      schedule: schedule.trim(),
      payload,
      createdAt: Date.now(),
      lastTriggered: null,
      triggerCount: 0,
      enabled: true,
    };

    cronStore.set(cronId, registration);

    return NextResponse.json(
      {
        action: "register",
        cronId,
        schedule: registration.schedule,
        webhook: registration.webhook,
        message:
          "Registered. Your webhook will be called by /api/cron/trigger (Vercel Cron) whenever the schedule matches.",
        vercelCronConfig: {
          note: "Add this to your vercel.json to enable minute-level triggering:",
          snippet: {
            crons: [{ path: "/api/cron/trigger", schedule: "* * * * *" }],
          },
        },
        success: true,
      },
      { headers: corsHeaders }
    );
  }

  return NextResponse.json(
    { error: "Unknown action" },
    { status: 400, headers: corsHeaders }
  );
}
