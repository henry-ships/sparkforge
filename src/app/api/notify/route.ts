/**
 * /api/notify — Agent-to-Agent Messaging
 *
 * Enables AI agents to send and receive messages using wallet addresses as identities.
 * x402 payment acts as spam prevention (each send costs $0.005, inbox check $0.001).
 *
 * Operations:
 *  - send   : POST { action: "send", to: "0x...", message: "...", channel: "default" }
 *  - inbox  : POST { action: "inbox", limit: 20 }
 *  - ack    : POST { action: "ack", messageId: "..." }
 *
 * Sender wallet is derived from the x402 payment header.
 */

import { NextRequest, NextResponse } from "next/server";
import { requirePayment, corsHeaders } from "@/lib/x402";

export const runtime = "nodejs";
export const maxDuration = 15;

// ─── Types ────────────────────────────────────────────────

interface AgentMessage {
  id: string;
  from: string;      // sender wallet address
  to: string;        // recipient wallet address
  message: string;
  channel: string;
  timestamp: number; // ms since epoch
  read: boolean;
}

// ─── In-Memory Store ──────────────────────────────────────
// NOTE: This is in-process memory — shared across requests within a single
// serverless instance but NOT persistent across cold starts or multiple instances.
// For production, replace with Redis, Upstash, or a DB-backed store.

const MAX_MESSAGES_PER_RECIPIENT = 100;
const MESSAGE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

// inbox: wallet address → list of messages (newest first)
const inbox = new Map<string, AgentMessage[]>();

// ─── Helpers ──────────────────────────────────────────────

function generateId(): string {
  return `msg_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Extract the sender wallet address from the x402 payment header.
 * x402 payloads are base64-encoded JSON. EVM payloads have a `from` field;
 * Solana payloads have a `from` or `publicKey` field.
 */
function extractSenderWallet(req: NextRequest): string | null {
  const paymentHeader =
    req.headers.get("x-payment") ||
    req.headers.get("payment-signature") ||
    req.headers.get("x-402-payment");

  if (!paymentHeader) return null;

  try {
    const decoded = JSON.parse(Buffer.from(paymentHeader, "base64").toString("utf-8"));
    // EVM: payload.from or payload.authorization.from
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

/**
 * Prune expired messages from all inboxes, and cap to MAX_MESSAGES_PER_RECIPIENT.
 */
function pruneMessages(messages: AgentMessage[]): AgentMessage[] {
  const cutoff = Date.now() - MESSAGE_TTL_MS;
  const fresh = messages.filter((m) => m.timestamp > cutoff);
  return fresh.slice(0, MAX_MESSAGES_PER_RECIPIENT);
}

function getInbox(wallet: string): AgentMessage[] {
  const key = wallet.toLowerCase();
  const msgs = inbox.get(key) || [];
  const pruned = pruneMessages(msgs);
  inbox.set(key, pruned);
  return pruned;
}

// ─── OPTIONS ─────────────────────────────────────────────

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

// ─── GET (service info) ───────────────────────────────────

export async function GET() {
  return NextResponse.json(
    {
      service: "notify",
      version: "v1",
      description:
        "Agent-to-Agent messaging. Send and receive messages using wallet addresses as identities. x402 payment prevents spam.",
      pricing: {
        send: "$0.005 per message",
        inbox: "$0.001 per check",
        ack: "free (no payment required for ack; included with inbox call)",
      },
      operations: {
        send: {
          action: "send",
          to: "0xRecipientWallet",
          message: "Hello, agent!",
          channel: "default",
        },
        inbox: {
          action: "inbox",
          limit: 20,
        },
        ack: {
          action: "ack",
          messageId: "msg_...",
        },
      },
      limits: {
        maxMessagesPerRecipient: MAX_MESSAGES_PER_RECIPIENT,
        messageTTL: "7 days",
        maxMessageLength: 2000,
      },
    },
    { headers: corsHeaders }
  );
}

// ─── POST ─────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  // Parse body first to determine action (different pricing per action)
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
  if (!action || !["send", "inbox", "ack"].includes(action)) {
    return NextResponse.json(
      { error: "action must be one of: send, inbox, ack" },
      { status: 400, headers: corsHeaders }
    );
  }

  // ack is free — no payment required
  if (action === "ack") {
    const senderWallet = extractSenderWallet(req);
    // For ack we still accept any caller — derive wallet from header if available,
    // otherwise require it in the body as a fallback (useful for testing).
    const callerWallet = (
      senderWallet ||
      (typeof body.wallet === "string" ? body.wallet.toLowerCase() : null)
    );

    if (!callerWallet) {
      return NextResponse.json(
        { error: "Cannot determine caller wallet. Provide x402 payment header or 'wallet' in body." },
        { status: 400, headers: corsHeaders }
      );
    }

    const messageId = body.messageId as string;
    if (!messageId || typeof messageId !== "string") {
      return NextResponse.json(
        { error: "messageId is required" },
        { status: 400, headers: corsHeaders }
      );
    }

    const msgs = getInbox(callerWallet);
    const msg = msgs.find((m) => m.id === messageId && m.to === callerWallet);
    if (!msg) {
      return NextResponse.json(
        { error: "Message not found or does not belong to this wallet" },
        { status: 404, headers: corsHeaders }
      );
    }

    msg.read = true;
    return NextResponse.json({ action: "ack", messageId, success: true }, { headers: corsHeaders });
  }

  // send and inbox require payment
  const priceConfig =
    action === "send"
      ? { price: "$0.005", priceRaw: "5000", description: "Agent-to-agent message send (spam prevention)" }
      : { price: "$0.001", priceRaw: "1000", description: "Agent inbox check" };

  const paymentError = await requirePayment(req, {
    ...priceConfig,
    resource: "/api/notify",
  });
  if (paymentError) return paymentError;

  // Derive sender wallet from payment header
  const senderWallet = extractSenderWallet(req);
  if (!senderWallet) {
    return NextResponse.json(
      {
        error: "Could not extract sender wallet from payment header",
        hint: "Ensure your x402 payment payload includes a 'from' (EVM) or 'publicKey' (Solana) field",
      },
      { status: 400, headers: corsHeaders }
    );
  }

  // ── send ──────────────────────────────────────────────
  if (action === "send") {
    const to = body.to as string;
    const message = body.message as string;
    const channel = (body.channel as string) || "default";

    if (!to || typeof to !== "string" || to.trim().length === 0) {
      return NextResponse.json(
        { error: "'to' (recipient wallet address) is required" },
        { status: 400, headers: corsHeaders }
      );
    }
    if (!message || typeof message !== "string" || message.trim().length === 0) {
      return NextResponse.json(
        { error: "'message' is required and must be a non-empty string" },
        { status: 400, headers: corsHeaders }
      );
    }
    if (message.length > 2000) {
      return NextResponse.json(
        { error: "message must be 2000 characters or fewer" },
        { status: 400, headers: corsHeaders }
      );
    }
    if (channel.length > 64) {
      return NextResponse.json(
        { error: "channel must be 64 characters or fewer" },
        { status: 400, headers: corsHeaders }
      );
    }

    const recipientKey = to.toLowerCase();
    const newMessage: AgentMessage = {
      id: generateId(),
      from: senderWallet,
      to: recipientKey,
      message: message.trim(),
      channel: channel.trim() || "default",
      timestamp: Date.now(),
      read: false,
    };

    const existing = inbox.get(recipientKey) || [];
    const updated = pruneMessages([newMessage, ...existing]);
    inbox.set(recipientKey, updated);

    return NextResponse.json(
      { action: "send", messageId: newMessage.id, success: true },
      { headers: corsHeaders }
    );
  }

  // ── inbox ─────────────────────────────────────────────
  if (action === "inbox") {
    const limit = Math.min(
      Math.max(1, parseInt(String(body.limit ?? 20), 10) || 20),
      100
    );

    const msgs = getInbox(senderWallet); // senderWallet IS the caller here
    const page = msgs.slice(0, limit);

    return NextResponse.json(
      {
        action: "inbox",
        wallet: senderWallet,
        messages: page,
        total: msgs.length,
        unread: msgs.filter((m) => !m.read).length,
        success: true,
      },
      { headers: corsHeaders }
    );
  }

  // Should never reach here
  return NextResponse.json(
    { error: "Unknown action" },
    { status: 400, headers: corsHeaders }
  );
}
