/**
 * /api/store — Key-Value Storage with TTL
 *
 * Operations: set | get | delete | list
 * Price: $0.001 per operation
 *
 * NOTE: Uses in-memory store for local dev / when no KV backend is configured.
 * For production, swap `kvStore` calls for Vercel KV (@vercel/kv) or Neon Postgres:
 *   - Vercel KV: add KV_REST_API_URL + KV_REST_API_TOKEN to env, then use `kv` from "@vercel/kv"
 *   - Neon: add DATABASE_URL to env, create table:
 *       CREATE TABLE kv_store (namespace TEXT, key TEXT, value JSONB, expires_at TIMESTAMPTZ,
 *         PRIMARY KEY (namespace, key));
 *
 * Keys are namespaced by a hash of the payer's wallet address to isolate tenants.
 */

import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { requirePayment, corsHeaders } from "@/lib/x402";

export const runtime = "nodejs";
export const maxDuration = 15;

// ─── In-memory KV store ──────────────────────────────────────────────────────

interface StoreEntry {
  value: unknown;
  expiresAt: number; // Unix ms
}

// Global map persists across hot-reloads in dev (module-level singleton)
const memStore = new Map<string, StoreEntry>();

function kvSet(ns: string, key: string, value: unknown, ttlSeconds: number): void {
  const fullKey = `${ns}:${key}`;
  const expiresAt = Date.now() + ttlSeconds * 1000;
  memStore.set(fullKey, { value, expiresAt });
}

function kvGet(ns: string, key: string): { value: unknown; ttlRemaining: number } | null {
  const fullKey = `${ns}:${key}`;
  const entry = memStore.get(fullKey);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memStore.delete(fullKey);
    return null;
  }
  return { value: entry.value, ttlRemaining: Math.ceil((entry.expiresAt - Date.now()) / 1000) };
}

function kvDelete(ns: string, key: string): boolean {
  const fullKey = `${ns}:${key}`;
  return memStore.delete(fullKey);
}

function kvList(ns: string, prefix: string): string[] {
  const now = Date.now();
  const results: string[] = [];
  const nsPrefix = `${ns}:${prefix}`;

  for (const [fullKey, entry] of memStore.entries()) {
    if (fullKey.startsWith(`${ns}:`) && fullKey.startsWith(nsPrefix)) {
      if (now <= entry.expiresAt) {
        results.push(fullKey.slice(ns.length + 1)); // strip "namespace:"
      } else {
        memStore.delete(fullKey);
      }
    }
  }
  return results;
}

// ─── Wallet namespace helper ─────────────────────────────────────────────────

function walletNamespace(req: NextRequest): string {
  const paymentHeader =
    req.headers.get("x-payment") ||
    req.headers.get("payment-signature") ||
    req.headers.get("x-402-payment") ||
    "anonymous";

  try {
    // Try to extract payer address from decoded payload
    const decoded = JSON.parse(Buffer.from(paymentHeader, "base64").toString("utf-8"));
    const addr = decoded.from || decoded.payer || decoded.address || paymentHeader;
    return createHash("sha256").update(String(addr)).digest("hex").slice(0, 16);
  } catch {
    // Hash the raw header for anonymous / non-decodable payments
    return createHash("sha256").update(paymentHeader).digest("hex").slice(0, 16);
  }
}

// ─── Constants ───────────────────────────────────────────────────────────────

const DEFAULT_TTL = 86_400;       // 24 hours
const MAX_TTL = 30 * 86_400;      // 30 days
const MAX_KEY_LEN = 256;
const MAX_VALUE_SIZE = 64 * 1024; // 64 KB serialized

// ─── GET — info / demo ───────────────────────────────────────────────────────

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

export async function GET(req: NextRequest) {
  const demo = new URL(req.url).searchParams.get("demo");
  if (demo === "true") {
    return NextResponse.json(
      {
        action: "get",
        key: "demo-key",
        value: { hello: "world" },
        ttl: 3599,
        success: true,
        demo: true,
        message: "Demo response. POST with x402 payment for real storage.",
      },
      { headers: corsHeaders }
    );
  }

  return NextResponse.json(
    {
      service: "SparkForge Key-Value Store",
      price: "$0.001 USDC per operation",
      actions: {
        set: '{"action":"set","key":"mykey","value":<any JSON>,"ttl":3600}',
        get: '{"action":"get","key":"mykey"}',
        delete: '{"action":"delete","key":"mykey"}',
        list: '{"action":"list","prefix":"optional-prefix"}',
      },
      limits: {
        maxTTL: "30 days",
        defaultTTL: "24 hours",
        maxKeyLength: MAX_KEY_LEN,
        maxValueSize: "64 KB",
      },
      demo: "GET /api/store?demo=true",
    },
    { status: 200, headers: corsHeaders }
  );
}

// ─── POST — operations ───────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const paymentError = await requirePayment(req, {
    price: "$0.001",
    priceRaw: "1000",
    resource: "/api/store",
    description: "Key-value storage operation",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json();
    const { action, key, value, ttl, prefix = "" } = body;

    if (!action || typeof action !== "string") {
      return NextResponse.json(
        { error: "action is required: set | get | delete | list" },
        { status: 400, headers: corsHeaders }
      );
    }

    const ns = walletNamespace(req);

    // ── set ──────────────────────────────────────────────────────────────────
    if (action === "set") {
      if (!key || typeof key !== "string") {
        return NextResponse.json(
          { error: "key is required for set action" },
          { status: 400, headers: corsHeaders }
        );
      }
      if (key.length > MAX_KEY_LEN) {
        return NextResponse.json(
          { error: `key must be ${MAX_KEY_LEN} characters or fewer` },
          { status: 400, headers: corsHeaders }
        );
      }
      if (value === undefined) {
        return NextResponse.json(
          { error: "value is required for set action" },
          { status: 400, headers: corsHeaders }
        );
      }
      const serialized = JSON.stringify(value);
      if (serialized.length > MAX_VALUE_SIZE) {
        return NextResponse.json(
          { error: `value must be ${MAX_VALUE_SIZE / 1024} KB or smaller` },
          { status: 400, headers: corsHeaders }
        );
      }

      const ttlSec = Math.min(Math.max(Number(ttl) || DEFAULT_TTL, 1), MAX_TTL);
      kvSet(ns, key, value, ttlSec);

      return NextResponse.json(
        { action: "set", key, ttl: ttlSec, success: true },
        { headers: corsHeaders }
      );
    }

    // ── get ──────────────────────────────────────────────────────────────────
    if (action === "get") {
      if (!key || typeof key !== "string") {
        return NextResponse.json(
          { error: "key is required for get action" },
          { status: 400, headers: corsHeaders }
        );
      }
      const result = kvGet(ns, key);
      if (!result) {
        return NextResponse.json(
          { action: "get", key, value: null, found: false, success: true },
          { headers: corsHeaders }
        );
      }
      return NextResponse.json(
        { action: "get", key, value: result.value, ttl: result.ttlRemaining, found: true, success: true },
        { headers: corsHeaders }
      );
    }

    // ── delete ───────────────────────────────────────────────────────────────
    if (action === "delete") {
      if (!key || typeof key !== "string") {
        return NextResponse.json(
          { error: "key is required for delete action" },
          { status: 400, headers: corsHeaders }
        );
      }
      const deleted = kvDelete(ns, key);
      return NextResponse.json(
        { action: "delete", key, deleted, success: true },
        { headers: corsHeaders }
      );
    }

    // ── list ─────────────────────────────────────────────────────────────────
    if (action === "list") {
      const pfx = typeof prefix === "string" ? prefix : "";
      const keys = kvList(ns, pfx);
      return NextResponse.json(
        { action: "list", prefix: pfx, keys, count: keys.length, success: true },
        { headers: corsHeaders }
      );
    }

    return NextResponse.json(
      { error: `Unknown action "${action}". Supported: set | get | delete | list` },
      { status: 400, headers: corsHeaders }
    );
  } catch (err: unknown) {
    const e = err as Error;
    console.error("SparkForge store error:", e);
    return NextResponse.json(
      { error: e.message || "Store operation failed" },
      { status: 500, headers: corsHeaders }
    );
  }
}
