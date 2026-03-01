import { NextRequest, NextResponse } from "next/server";
import { requirePayment, corsHeaders } from "@/lib/x402";

export const runtime = "nodejs";
export const maxDuration = 30;

// Myers diff algorithm (simple O(nd) LCS-based diff)
function computeDiff(a: string, b: string): {
  diff: string;
  linesAdded: number;
  linesRemoved: number;
  linesUnchanged: number;
} {
  const aLines = a.split("\n");
  const bLines = b.split("\n");

  // Build LCS table
  const m = aLines.length;
  const n = bLines.length;

  // dp[i][j] = length of LCS of aLines[0..i-1] and bLines[0..j-1]
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (aLines[i - 1] === bLines[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }

  // Backtrack to build diff
  const diffLines: string[] = [];
  let linesAdded = 0;
  let linesRemoved = 0;
  let linesUnchanged = 0;
  let i = m;
  let j = n;
  const ops: Array<{ type: "equal" | "add" | "remove"; line: string }> = [];

  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && aLines[i - 1] === bLines[j - 1]) {
      ops.push({ type: "equal", line: aLines[i - 1] });
      i--;
      j--;
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      ops.push({ type: "add", line: bLines[j - 1] });
      j--;
    } else {
      ops.push({ type: "remove", line: aLines[i - 1] });
      i--;
    }
  }

  ops.reverse();

  for (const op of ops) {
    if (op.type === "equal") {
      diffLines.push(` ${op.line}`);
      linesUnchanged++;
    } else if (op.type === "add") {
      diffLines.push(`+${op.line}`);
      linesAdded++;
    } else {
      diffLines.push(`-${op.line}`);
      linesRemoved++;
    }
  }

  return {
    diff: diffLines.join("\n"),
    linesAdded,
    linesRemoved,
    linesUnchanged,
  };
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

export async function GET(req: NextRequest) {
  const demo = new URL(req.url).searchParams.get("demo");

  if (demo === "true") {
    const sampleA = "Hello world\nThis is line two\nThis line will be removed\nFinal line";
    const sampleB = "Hello world\nThis is line two\nThis new line was added\nFinal line";
    const result = computeDiff(sampleA, sampleB);
    return NextResponse.json(
      {
        ...result,
        demo: true,
        message: "Demo diff between two sample texts. POST with x402 payment for real diffs.",
      },
      { headers: corsHeaders },
    );
  }

  return NextResponse.json(
    {
      service: "SparkForge Diff API",
      price: "$0.001 USDC",
      endpoints: {
        demo: "GET /api/diff?demo=true",
        diff: "POST /api/diff (x402 payment required)",
      },
      body: {
        a: "string (required) — original text",
        b: "string (required) — modified text",
      },
      returns: {
        diff: "Unified diff with +/- prefix per line",
        linesAdded: "Number of added lines",
        linesRemoved: "Number of removed lines",
        linesUnchanged: "Number of unchanged lines",
      },
    },
    { status: 200, headers: corsHeaders },
  );
}

export async function POST(req: NextRequest) {
  const paymentError = await requirePayment(req, {
    price: "$0.001",
    priceRaw: "1000",
    resource: "/api/diff",
    description: "Text diff computation",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json();
    const { a, b } = body;

    if (typeof a !== "string") {
      return NextResponse.json(
        { error: "a is required and must be a string" },
        { status: 400, headers: corsHeaders },
      );
    }

    if (typeof b !== "string") {
      return NextResponse.json(
        { error: "b is required and must be a string" },
        { status: 400, headers: corsHeaders },
      );
    }

    if (a.length > 500000 || b.length > 500000) {
      return NextResponse.json(
        { error: "a and b must each be 500,000 characters or fewer" },
        { status: 400, headers: corsHeaders },
      );
    }

    const result = computeDiff(a, b);

    return NextResponse.json(result, { headers: corsHeaders });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("SparkForge diff error:", err);
    return NextResponse.json(
      { error: err.message || "Diff computation failed" },
      { status: 500, headers: corsHeaders },
    );
  }
}
