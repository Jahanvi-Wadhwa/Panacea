import { createHmac, timingSafeEqual } from "node:crypto";

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);

  if (left.length !== right.length) return false;

  return timingSafeEqual(left, right);
}

/**
 * TextBee signs each webhook with HMAC-SHA256 of the raw request body, keyed
 * with the signing secret you set, and sends the hex digest in `X-Signature`.
 */
export function verifyTextBeeSignature(
  rawBody: string,
  signature: string | null,
  secret: string,
): boolean {
  if (!signature) return false;

  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  // Tolerate an optional "sha256=" prefix.
  const received = signature.trim().replace(/^sha256=/i, "").toLowerCase();

  return safeEqual(expected, received);
}
