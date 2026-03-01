import { NextRequest, NextResponse } from "next/server";
import { requirePayment, corsHeaders } from "@/lib/x402";
import dns from "dns/promises";
import tls from "tls";

export const runtime = "nodejs";
export const maxDuration = 30;

// ─── DNS resolution ────────────────────────────────────────────────────────────
async function resolveDns(domain: string) {
  const results: {
    a: string[];
    aaaa: string[];
    mx: Array<{ exchange: string; priority: number }>;
    ns: string[];
    txt: string[][];
    cname: string | null;
  } = {
    a: [],
    aaaa: [],
    mx: [],
    ns: [],
    txt: [],
    cname: null,
  };

  await Promise.allSettled([
    dns.resolve4(domain).then((r) => { results.a = r; }),
    dns.resolve6(domain).then((r) => { results.aaaa = r; }),
    dns.resolveMx(domain).then((r) => {
      results.mx = r.sort((a, b) => a.priority - b.priority).slice(0, 5);
    }),
    dns.resolveNs(domain).then((r) => { results.ns = r.slice(0, 5); }),
    dns.resolveTxt(domain).then((r) => { results.txt = r.slice(0, 5); }),
    dns.resolveCname(domain).then((r: string[]) => { results.cname = (r[0] as string) || null; }).catch(() => {}),
  ]);

  return results;
}

// ─── SSL certificate check ────────────────────────────────────────────────────
function checkSsl(domain: string): Promise<{
  valid: boolean;
  issuer: string;
  subject: string;
  expires: string;
  daysRemaining: number;
  protocol: string;
  error?: string;
}> {
  return new Promise((resolve) => {
    const timeout = setTimeout(() => {
      resolve({
        valid: false,
        issuer: "",
        subject: domain,
        expires: "",
        daysRemaining: 0,
        protocol: "",
        error: "SSL connection timed out",
      });
    }, 8000);

    try {
      const socket = tls.connect(
        { host: domain, port: 443, servername: domain, rejectUnauthorized: false },
        () => {
          clearTimeout(timeout);
          try {
            const cert = socket.getPeerCertificate(false);
            const protocol = socket.getProtocol() || "";
            socket.end();

            if (!cert || !cert.subject) {
              resolve({ valid: false, issuer: "", subject: domain, expires: "", daysRemaining: 0, protocol, error: "No certificate found" });
              return;
            }

            const expiresDate = new Date(cert.valid_to);
            const now = new Date();
            const daysRemaining = Math.floor((expiresDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
            const issuerOrg = (Array.isArray(cert.issuer?.O) ? cert.issuer.O[0] : cert.issuer?.O) ||
              (Array.isArray(cert.issuer?.CN) ? cert.issuer.CN[0] : cert.issuer?.CN) || "Unknown";
            const subjectCN = (Array.isArray(cert.subject?.CN) ? cert.subject.CN[0] : cert.subject?.CN) || domain;

            resolve({
              valid: daysRemaining > 0,
              issuer: issuerOrg,
              subject: subjectCN,
              expires: expiresDate.toISOString(),
              daysRemaining,
              protocol,
            });
          } catch (err) {
            socket.end();
            resolve({ valid: false, issuer: "", subject: domain, expires: "", daysRemaining: 0, protocol: "", error: String(err) });
          }
        },
      );

      socket.on("error", (err) => {
        clearTimeout(timeout);
        resolve({
          valid: false,
          issuer: "",
          subject: domain,
          expires: "",
          daysRemaining: 0,
          protocol: "",
          error: err.message,
        });
      });
    } catch (err) {
      clearTimeout(timeout);
      resolve({
        valid: false,
        issuer: "",
        subject: domain,
        expires: "",
        daysRemaining: 0,
        protocol: "",
        error: String(err),
      });
    }
  });
}

// ─── Domain validation ────────────────────────────────────────────────────────
function cleanDomain(raw: string): string | null {
  try {
    let d = raw.trim().toLowerCase();
    // Strip protocol if present
    if (d.startsWith("http://") || d.startsWith("https://")) {
      d = new URL(d).hostname;
    }
    // Remove trailing slash / path
    d = d.split("/")[0].split("?")[0];
    // Basic validation
    if (!/^[a-z0-9][a-z0-9\-\.]{0,251}[a-z0-9]$/.test(d) || !d.includes(".")) return null;
    return d;
  } catch {
    return null;
  }
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

export async function GET(req: NextRequest) {
  const demo = new URL(req.url).searchParams.get("demo");
  if (demo === "true") {
    return NextResponse.json(
      {
        domain: "sparkforge.sh",
        ip: "76.76.21.21",
        ssl: {
          valid: true,
          issuer: "Let's Encrypt",
          subject: "sparkforge.sh",
          expires: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString(),
          daysRemaining: 60,
          protocol: "TLSv1.3",
        },
        dns: {
          a: ["76.76.21.21"],
          aaaa: [],
          mx: [{ exchange: "route1.mx.cloudflare.net", priority: 68 }],
          ns: ["ada.ns.cloudflare.com", "adi.ns.cloudflare.com"],
          txt: [["v=spf1 include:_spf.google.com ~all"]],
          cname: null,
        },
        reachable: true,
        demo: true,
        message: "Demo response. POST with x402 payment for real domain checking.",
      },
      { headers: corsHeaders },
    );
  }

  return NextResponse.json(
    {
      service: "SparkForge Domain & SSL Checker",
      description: "Full domain health check: DNS records (A, AAAA, MX, NS, TXT), SSL certificate validity, issuer, expiry countdown, and TLS protocol version.",
      price: "$0.005 USDC",
      endpoints: {
        demo: "GET /api/domain-check?demo=true",
        check: "POST /api/domain-check (x402 payment required)",
      },
      body: {
        domain: "string (required) — domain to check (e.g. example.com or https://example.com)",
      },
    },
    { status: 200, headers: corsHeaders },
  );
}

export async function POST(req: NextRequest) {
  const paymentError = await requirePayment(req, {
    price: "$0.005",
    priceRaw: "5000",
    resource: "/api/domain-check",
    description: "Domain DNS and SSL certificate check",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json();
    const { domain: rawDomain } = body;

    if (!rawDomain) {
      return NextResponse.json(
        { error: "domain is required" },
        { status: 400, headers: corsHeaders },
      );
    }

    const domain = cleanDomain(String(rawDomain));
    if (!domain) {
      return NextResponse.json(
        { error: "Invalid domain format. Provide a domain like: example.com" },
        { status: 400, headers: corsHeaders },
      );
    }

    // Run DNS and SSL checks in parallel
    const [dnsRecords, sslInfo] = await Promise.all([
      resolveDns(domain),
      checkSsl(domain),
    ]);

    const ip = dnsRecords.a[0] || dnsRecords.aaaa[0] || null;
    const reachable = dnsRecords.a.length > 0 || dnsRecords.aaaa.length > 0;

    return NextResponse.json(
      {
        domain,
        ip,
        reachable,
        ssl: sslInfo,
        dns: dnsRecords,
        checkedAt: new Date().toISOString(),
      },
      { headers: corsHeaders },
    );
  } catch (error: unknown) {
    const err = error as Error;
    console.error("SparkForge domain-check error:", err);
    return NextResponse.json(
      { error: err.message || "Domain check failed" },
      { status: 500, headers: corsHeaders },
    );
  }
}
