export type PhoneResult =
  | { ok: true; e164: string }
  | { ok: false; error: string };

const E164 = /^\+[1-9]\d{7,14}$/;

/**
 * Accepts Indian mobile numbers (10 digits starting 6-9, with or without
 * +91 / 91 / 0) and any international number in E.164 form (+<country><number>).
 * Returns the number in E.164 form.
 */
export function normalizePhone(input: unknown): PhoneResult {
  if (typeof input !== "string") {
    return { ok: false, error: "Enter a phone number." };
  }

  let value = input.trim().replace(/[\s().-]/g, "");

  if (!value) {
    return { ok: false, error: "Enter a phone number." };
  }

  if (value.startsWith("00")) {
    value = `+${value.slice(2)}`;
  }

  if (value.startsWith("+")) {
    if (!E164.test(value)) {
      return {
        ok: false,
        error:
          "Use the international format, for example +919876543210 or +14155550123.",
      };
    }

    if (value.startsWith("+91") && !/^\+91[6-9]\d{9}$/.test(value)) {
      return {
        ok: false,
        error: "Indian mobile numbers have 10 digits and start with 6, 7, 8 or 9.",
      };
    }

    return { ok: true, e164: value };
  }

  if (!/^\d+$/.test(value)) {
    return { ok: false, error: "A phone number can only contain digits." };
  }

  // 9876543210
  if (/^[6-9]\d{9}$/.test(value)) {
    return { ok: true, e164: `+91${value}` };
  }

  // 09876543210
  if (/^0[6-9]\d{9}$/.test(value)) {
    return { ok: true, e164: `+91${value.slice(1)}` };
  }

  // 919876543210
  if (/^91[6-9]\d{9}$/.test(value)) {
    return { ok: true, e164: `+${value}` };
  }

  return {
    ok: false,
    error:
      "Enter a 10-digit Indian mobile number, or an international number starting with +.",
  };
}

export function maskPhone(e164: string | null | undefined): string {
  if (!e164) return "";
  if (e164.length <= 6) return e164;
  return `${e164.slice(0, 3)}${"•".repeat(Math.max(e164.length - 7, 2))}${e164.slice(-4)}`;
}
