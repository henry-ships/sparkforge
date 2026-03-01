import { NextRequest, NextResponse } from "next/server";
import { requirePayment, corsHeaders } from "@/lib/x402";
import dns from "dns/promises";

export const runtime = "nodejs";
export const maxDuration = 15;

// ─── Disposable domain list (common throwaway email services) ─────────────────
const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com", "guerrillamail.com", "tempmail.com", "throwaway.email",
  "yopmail.com", "sharklasers.com", "guerrillamailblock.com", "grr.la",
  "guerrillamail.info", "guerrillamail.biz", "guerrillamail.de", "guerrillamail.net",
  "guerrillamail.org", "spam4.me", "trashmail.com", "trashmail.me", "trashmail.net",
  "trashmail.io", "trashmail.at", "dispostable.com", "maildrop.cc", "mailnull.com",
  "tempr.email", "zetmail.com", "fakeinbox.com", "spamgourmet.com", "10minutemail.com",
  "10minutemail.net", "10minutemail.org", "10minutemail.de", "minutemail.com",
  "discard.email", "spambox.us", "spamherelots.com", "spaml.de", "spoofmail.de",
  "tempemail.co", "tempinbox.com", "mailexpire.com", "discard.email", "discardmail.com",
  "discardmail.de", "spambog.com", "spambog.de", "spambog.ru", "binkmail.com",
  "bob.email", "cool.fr.nf", "courriel.fr.nf", "courrieltemporaire.com", "dispostable.com",
  "emailondeck.com", "fakemailgenerator.com", "filzmail.com", "flyspam.com",
  "getairmail.com", "gishpuppy.com", "harakirimail.com", "hatespam.org",
  "incognitomail.com", "incognitomail.net", "incognitomail.org", "jetable.fr.nf",
  "keepmymail.com", "killmail.com", "killmail.net", "klassmaster.com", "klzlk.com",
  "kurzepost.de", "lol.ovpn.to", "lortemail.dk", "mailnew.com", "mailscrap.com",
  "mailsiphon.com", "mailzilla.com", "mega.zik.dj", "meltmail.com", "momentics.ru",
  "moncourrier.fr.nf", "monemail.fr.nf", "monmail.fr.nf", "mt2009.com", "mt2014.com",
  "nospam.ze.tc", "nospam4.us", "nowmymail.com", "objectmail.com", "obobbo.com",
  "odnorazovoe.ru", "oneoffemail.com", "ovpn.to", "owlpic.com", "pecinan.com",
  "pecinan.net", "pecinan.org", "pjjkp.com", "plexolan.de", "pookmail.com",
  "proxymail.eu.org", "rcpt.at", "rklips.com", "rmqkr.net", "royal.net",
  "rppkn.com", "rtrtr.com", "s0ny.net", "safetymail.info", "safetypost.de",
  "sandelf.de", "secure-mail.biz", "send22u.info", "sharedmailbox.org",
  "skeefmail.com", "slapsfromlastnight.com", "slopsbox.com", "smellfear.com",
  "snakemail.com", "sneakemail.com", "sneakmail.de", "snkmail.com", "sofort-mail.de",
  "sogetthis.com", "spamcon.org", "spamevader.com", "spamfree24.de", "spamfree24.eu",
  "spamfree24.info", "spamfree24.net", "spamfree24.org", "spamgoes.in", "spamspot.com",
  "spamthis.co.uk", "spamthisplease.com", "spamtrail.com", "speed.1s.fr",
  "temp-mail.org", "tempail.com", "tempalias.com", "tempmailer.de", "tempmailer.net",
  "throwam.com", "throwam.net", "tittbit.in", "trashcanmail.com", "trashdevil.com",
  "trashdevil.de", "trashemail.de", "trbvm.com", "turual.com", "twinmail.de",
  "tyldd.com", "uggsrock.com", "uroid.com", "veryrealemail.com", "viditag.com",
  "viralplays.com", "vkcode.ru", "vlmail.com", "vomoto.com", "vpn.st",
  "walkmail.net", "walkmail.ru", "wetrainbayarea.com", "wetrainbayarea.org",
  "wh4f.org", "whyspam.me", "willhackforfood.biz", "willselfdestruct.com",
  "wuzupmail.net", "wwwnew.eu", "xagloo.co", "xagloo.com", "xemaps.com",
  "xents.com", "xmaily.com", "xoxy.net", "yapped.net", "yeah.net",
  "yep.it", "yogamaven.com", "yopmail.fr", "yopmail.net", "you-spam.com",
  "ypmail.webarnak.fr.eu.org", "yuurok.com", "zain.site", "zehnminuten.de",
  "zehnminutenmail.de", "zetmail.com", "zippiex.com", "zippymail.info",
  "zoaxe.com", "zoemail.net", "zoemail.org", "zomg.info",
]);

// ─── Email format validation ───────────────────────────────────────────────────
function validateFormat(email: string): { valid: boolean; reason?: string } {
  if (!email || typeof email !== "string") {
    return { valid: false, reason: "Email must be a string" };
  }
  const trimmed = email.trim();
  if (trimmed.length > 254) {
    return { valid: false, reason: "Email exceeds maximum length of 254 characters" };
  }
  // RFC 5322 simplified regex
  const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.[a-zA-Z]{2,}$/;
  if (!emailRegex.test(trimmed)) {
    return { valid: false, reason: "Invalid email format" };
  }
  const [local, domain] = trimmed.split("@");
  if (local.length > 64) {
    return { valid: false, reason: "Local part exceeds 64 characters" };
  }
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) {
    return { valid: false, reason: "Invalid dots in local part" };
  }
  return { valid: true };
}

// ─── Typo suggestions for common domains ──────────────────────────────────────
const COMMON_DOMAINS: Record<string, string> = {
  "gmal.com": "gmail.com", "gmali.com": "gmail.com", "gamil.com": "gmail.com",
  "gnail.com": "gmail.com", "gmail.co": "gmail.com", "gmail.cm": "gmail.com",
  "hotmal.com": "hotmail.com", "hotmai.com": "hotmail.com", "hotmial.com": "hotmail.com",
  "yahooo.com": "yahoo.com", "yaho.com": "yahoo.com", "yhoo.com": "yahoo.com",
  "outlok.com": "outlook.com", "outllook.com": "outlook.com", "outook.com": "outlook.com",
  "iclod.com": "icloud.com", "icoud.com": "icloud.com",
  "protonmal.com": "protonmail.com", "protommail.com": "protonmail.com",
};

function getSuggestion(email: string): string | null {
  const [local, domain] = email.split("@");
  if (!domain) return null;
  const fix = COMMON_DOMAINS[domain.toLowerCase()];
  return fix ? `${local}@${fix}` : null;
}

// ─── MX record check ──────────────────────────────────────────────────────────
async function checkMx(domain: string): Promise<{ hasMx: boolean; records: string[] }> {
  try {
    const records = await dns.resolveMx(domain);
    const sorted = records.sort((a, b) => a.priority - b.priority);
    return {
      hasMx: sorted.length > 0,
      records: sorted.map((r) => r.exchange),
    };
  } catch {
    return { hasMx: false, records: [] };
  }
}

export async function POST(req: NextRequest) {
  const paymentError = await requirePayment(req, {
    price: "$0.005",
    priceRaw: "5000",
    resource: "/api/email-verify",
    description: "Email address verification with MX check",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json();
    const { email } = body;

    if (!email) {
      return NextResponse.json(
        { error: "email is required" },
        { status: 400, headers: corsHeaders },
      );
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const formatResult = validateFormat(cleanEmail);

    if (!formatResult.valid) {
      return NextResponse.json(
        {
          valid: false,
          email: cleanEmail,
          format: { valid: false, reason: formatResult.reason },
          mx: { hasMx: false, records: [] },
          disposable: false,
          suggestion: null,
        },
        { headers: corsHeaders },
      );
    }

    const [, domain] = cleanEmail.split("@");
    const [mxResult] = await Promise.all([checkMx(domain)]);

    const isDisposable = DISPOSABLE_DOMAINS.has(domain);
    const suggestion = getSuggestion(cleanEmail);

    const isValid = formatResult.valid && mxResult.hasMx && !isDisposable;

    return NextResponse.json(
      {
        valid: isValid,
        email: cleanEmail,
        format: { valid: true },
        mx: mxResult,
        disposable: isDisposable,
        suggestion,
        domain,
        riskLevel: isDisposable ? "high" : !mxResult.hasMx ? "medium" : "low",
      },
      { headers: corsHeaders },
    );
  } catch (error: unknown) {
    const err = error as Error;
    console.error("SparkForge email-verify error:", err);
    return NextResponse.json(
      { error: err.message || "Email verification failed" },
      { status: 500, headers: corsHeaders },
    );
  }
}

export async function GET(req: NextRequest) {
  const demo = new URL(req.url).searchParams.get("demo");
  if (demo === "true") {
    return NextResponse.json(
      {
        valid: true,
        email: "user@gmail.com",
        format: { valid: true },
        mx: { hasMx: true, records: ["alt1.gmail-smtp-in.l.google.com", "gmail-smtp-in.l.google.com"] },
        disposable: false,
        suggestion: null,
        domain: "gmail.com",
        riskLevel: "low",
        demo: true,
        message: "Demo response. POST with x402 payment for real email verification.",
      },
      { headers: corsHeaders },
    );
  }

  return NextResponse.json(
    {
      service: "SparkForge Email Verifier",
      description: "Validate email addresses with format checking, MX record lookup, and disposable domain detection. 100+ disposable providers blocked.",
      price: "$0.005 USDC",
      endpoints: {
        demo: "GET /api/email-verify?demo=true",
        verify: "POST /api/email-verify (x402 payment required)",
      },
      body: {
        email: "string (required) — email address to verify",
      },
    },
    { status: 200, headers: corsHeaders },
  );
}
