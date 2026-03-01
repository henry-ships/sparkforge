/**
 * /api/cron/trigger — Internal Cron Dispatcher
 *
 * Called every minute by Vercel Cron (configured in vercel.json).
 * Checks all registered cron jobs, determines which ones are due based on
 * their schedule, and fires their webhooks.
 *
 * Security: Protected by CRON_SECRET env var (set in Vercel project settings).
 * Vercel automatically sends Authorization: Bearer <CRON_SECRET> on cron invocations.
 *
 * vercel.json configuration:
 * {
 *   "crons": [{ "path": "/api/cron/trigger", "schedule": "* * * * *" }]
 * }
 *
 * NOTE (Production): This in-memory approach only works within a single
 * serverless instance. For multi-instance production use, store registrations
 * in Redis/Upstash or a database, and use a proper job queue (BullMQ, Inngest,
 * Trigger.dev) for reliable scheduling and retry logic.
 */

import { NextRequest, NextResponse } from "next/server";
import { cronStore, isValidCronExpression, CronRegistration } from "../route";
import { corsHeaders } from "@/lib/x402";

export const runtime = "nodejs";
export const maxDuration = 30;

const CRON_SECRET = process.env.CRON_SECRET || "";

// ─── Cron Schedule Matching ───────────────────────────────

/**
 * Check if a cron expression matches a given Date.
 * Evaluates minute, hour, day-of-month, month, day-of-week fields.
 */
function cronMatches(expr: string, date: Date): boolean {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) return false;

  const values = [
    date.getUTCMinutes(),   // 0-59
    date.getUTCHours(),     // 0-23
    date.getUTCDate(),      // 1-31
    date.getUTCMonth() + 1, // 1-12
    date.getUTCDay(),       // 0-6 (0=Sunday)
  ];

  return parts.every((part, i) => {
    const val = values[i];

    if (part === "*") return true;

    if (part.includes("/")) {
      const [range, stepStr] = part.split("/");
      const step = parseInt(stepStr, 10);
      if (isNaN(step) || step < 1) return false;
      if (range === "*") return val % step === 0;
      if (range.includes("-")) {
        const [a, b] = range.split("-").map(Number);
        return val >= a && val <= b && (val - a) % step === 0;
      }
      const start = parseInt(range, 10);
      return val >= start && (val - start) % step === 0;
    }

    if (part.includes("-")) {
      const [a, b] = part.split("-").map(Number);
      return val >= a && val <= b;
    }

    if (part.includes(",")) {
      return part.split(",").some((p) => parseInt(p, 10) === val);
    }

    // Day-of-week: 7 is also Sunday
    if (i === 4 && part === "7") return val === 0;

    return parseInt(part, 10) === val;
  });
}

// ─── Webhook Dispatcher ───────────────────────────────────

interface DispatchResult {
  cronId: string;
  webhook: string;
  status: "ok" | "error" | "timeout";
  statusCode?: number;
  error?: string;
}

async function dispatchWebhook(cron: CronRegistration): Promise<DispatchResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000); // 10s timeout

  try {
    const resp = await fetch(cron.webhook, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "SparkForge-Cron/1.0",
        "X-SparkForge-Cron-Id": cron.id,
        "X-SparkForge-Owner": cron.owner,
        "X-SparkForge-Schedule": cron.schedule,
      },
      body: JSON.stringify({
        cronId: cron.id,
        owner: cron.owner,
        schedule: cron.schedule,
        triggeredAt: new Date().toISOString(),
        triggerCount: cron.triggerCount + 1,
        payload: cron.payload,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeout);
    return {
      cronId: cron.id,
      webhook: cron.webhook,
      status: resp.ok ? "ok" : "error",
      statusCode: resp.status,
    };
  } catch (err) {
    clearTimeout(timeout);
    const isTimeout = (err as Error).name === "AbortError";
    return {
      cronId: cron.id,
      webhook: cron.webhook,
      status: isTimeout ? "timeout" : "error",
      error: isTimeout ? "Webhook timed out (10s)" : (err as Error).message,
    };
  }
}

// ─── GET (status / health check) ─────────────────────────

export async function GET() {
  return NextResponse.json(
    {
      service: "cron-trigger",
      registrations: cronStore.size,
      message: "POST to trigger cron dispatch (Vercel Cron uses GET or POST depending on config).",
    },
    { headers: corsHeaders }
  );
}

// ─── POST (Vercel Cron invocation) ────────────────────────

export async function POST(req: NextRequest) {
  // Verify CRON_SECRET if set
  if (CRON_SECRET) {
    const authHeader = req.headers.get("authorization") || "";
    const provided = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    if (provided !== CRON_SECRET) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401, headers: corsHeaders }
      );
    }
  }

  const now = new Date();
  const due: CronRegistration[] = [];

  for (const cron of cronStore.values()) {
    if (!cron.enabled) continue;
    if (!isValidCronExpression(cron.schedule)) continue;
    if (cronMatches(cron.schedule, now)) {
      due.push(cron);
    }
  }

  if (due.length === 0) {
    return NextResponse.json(
      { triggered: 0, results: [], timestamp: now.toISOString() },
      { headers: corsHeaders }
    );
  }

  // Dispatch all due webhooks in parallel (fire-and-forget style with results)
  const results = await Promise.all(due.map(dispatchWebhook));

  // Update store with trigger metadata
  for (const result of results) {
    const cron = cronStore.get(result.cronId);
    if (cron) {
      cron.lastTriggered = now.getTime();
      cron.triggerCount += 1;
    }
  }

  return NextResponse.json(
    {
      triggered: due.length,
      results,
      timestamp: now.toISOString(),
    },
    { headers: corsHeaders }
  );
}
