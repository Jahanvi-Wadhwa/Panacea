import { NextResponse } from "next/server";

import { reconcileDeliveries } from "@/lib/reliable-contact/processor";
import { ConfigurationError, createRuntimeDeps } from "@/lib/reliable-contact/runtime";
import { verifyTextBeeSignature } from "@/lib/reliable-contact/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Receives TextBee webhook events (subscribe to MESSAGE_SENT, MESSAGE_DELIVERED,
 * MESSAGE_FAILED and SMS_STATUS_UPDATED).
 *
 * The request is authenticated with TextBee's HMAC-SHA256 `X-Signature`.
 * TextBee does not publish a schema for status-event payloads, so the payload
 * is deliberately not trusted for data: a verified event just triggers a
 * re-check of in-flight messages against TextBee's own API. Repeated or
 * retried deliveries are therefore harmless.
 */
export async function POST(request: Request) {
  const secret = process.env.TEXTBEE_WEBHOOK_SECRET;

  if (!secret) {
    return NextResponse.json(
      { error: "Webhook secret is not configured." },
      { status: 500 },
    );
  }

  // The signature covers the raw bytes, so read the body as text first.
  const rawBody = await request.text();

  if (
    !verifyTextBeeSignature(rawBody, request.headers.get("x-signature"), secret)
  ) {
    return NextResponse.json({ error: "Invalid signature." }, { status: 401 });
  }

  try {
    const changed = await reconcileDeliveries(createRuntimeDeps(), new Date());

    return NextResponse.json({ ok: true, updated: changed });
  } catch (error) {
    if (error instanceof ConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    console.error("TextBee webhook processing failed:", error);

    // A non-2xx makes TextBee retry, which is what we want for a transient error.
    return NextResponse.json({ error: "Processing failed." }, { status: 500 });
  }
}
