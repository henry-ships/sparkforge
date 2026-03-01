import { NextRequest, NextResponse } from "next/server";
import Ajv, { ErrorObject } from "ajv";
import { requirePayment, corsHeaders } from "@/lib/x402";

export const runtime = "nodejs";
export const maxDuration = 15;

const ajv = new Ajv({ allErrors: true });

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

export async function GET(req: NextRequest) {
  const demo = new URL(req.url).searchParams.get("demo");

  if (demo === "true") {
    const parsed = { name: "SparkForge", version: 1, active: true };
    return NextResponse.json(
      {
        valid: true,
        parsed,
        prettified: JSON.stringify(parsed, null, 2),
        errors: null,
        demo: true,
        message: "Demo response. POST with x402 payment for real JSON validation.",
      },
      { headers: corsHeaders },
    );
  }

  return NextResponse.json(
    {
      service: "SparkForge JSON Validator",
      price: "$0.001 USDC",
      endpoints: {
        demo: "GET /api/json-validate?demo=true",
        validate: "POST /api/json-validate (x402 payment required)",
      },
      body: {
        json: "string (required) — JSON string to validate and prettify",
        schema: "object (optional) — JSON Schema to validate against",
      },
    },
    { status: 200, headers: corsHeaders },
  );
}

export async function POST(req: NextRequest) {
  // x402 payment verification via PayAI facilitator
  const paymentError = await requirePayment(req, {
    price: "\$0.001", priceRaw: "1000",
    resource: "/api/json-validate",
    description: "JSON Schema validation",
  });
  if (paymentError) return paymentError;

  try {
    const body = await req.json();
    const { json, schema } = body;

    if (json === undefined || json === null) {
      return NextResponse.json(
        { error: "json field is required (as a string)" },
        { status: 400, headers: corsHeaders },
      );
    }

    if (typeof json !== "string") {
      return NextResponse.json(
        { error: "json must be a string containing the JSON to validate" },
        { status: 400, headers: corsHeaders },
      );
    }

    if (json.length > 500_000) {
      return NextResponse.json(
        { error: "json must be 500,000 characters or fewer" },
        { status: 400, headers: corsHeaders },
      );
    }

    // Parse JSON
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch (parseErr) {
      const e = parseErr as SyntaxError;
      return NextResponse.json(
        {
          valid: false,
          parsed: null,
          prettified: null,
          errors: [{ message: `JSON parse error: ${e.message}`, path: "" }],
        },
        { headers: corsHeaders },
      );
    }

    const prettified = JSON.stringify(parsed, null, 2);

    // Schema validation (optional)
    if (schema !== undefined) {
      if (typeof schema !== "object" || schema === null || Array.isArray(schema)) {
        return NextResponse.json(
          { error: "schema must be a JSON Schema object" },
          { status: 400, headers: corsHeaders },
        );
      }

      let validate: ReturnType<typeof ajv.compile>;
      try {
        validate = ajv.compile(schema);
      } catch (schemaErr) {
        const e = schemaErr as Error;
        return NextResponse.json(
          { error: `Invalid JSON Schema: ${e.message}` },
          { status: 400, headers: corsHeaders },
        );
      }

      const valid = validate(parsed);

      if (!valid) {
        const errors = (validate.errors as ErrorObject[]).map((err) => ({
          path: err.instancePath || "/",
          message: err.message ?? "validation error",
          keyword: err.keyword,
          params: err.params,
        }));
        return NextResponse.json(
          { valid: false, parsed, prettified, errors },
          { headers: corsHeaders },
        );
      }
    }

    return NextResponse.json(
      { valid: true, parsed, prettified, errors: null },
      { headers: corsHeaders },
    );
  } catch (error: unknown) {
    const err = error as Error;
    console.error("SparkForge json-validate error:", err);
    return NextResponse.json(
      { error: err.message || "JSON validation failed" },
      { status: 500, headers: corsHeaders },
    );
  }
}
