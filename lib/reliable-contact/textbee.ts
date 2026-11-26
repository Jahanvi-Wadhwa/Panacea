
/**
 * Minimal TextBee client. Endpoints, headers and fields follow TextBee's
 * published API reference (https://textbee.dev/docs/api-reference).
 *
 * Credentials are read from server-side environment variables only.
 */

export type SendOutcome =
  | { kind: "accepted"; messageId: string }
  | {
      kind: "temporary";
      maybeAccepted: boolean;
      code: string;
      message: string;
    }
  | { kind: "permanent"; code: string; message: string };

export type FindSentOutcome =
  | { kind: "found"; messageId: string }
  | { kind: "not_found" }
  | { kind: "unknown"; code: string; message: string };

export type ProviderMessageStatus =
  | "pending"
  | "dispatched"
  | "sent"
  | "delivered"
  | "failed"
  | "unknown";

export type MessageState = {
  status: ProviderMessageStatus;
  sentAt: string | null;
  deliveredAt: string | null;
  errorCode: string | null;
  errorMessage: string | null;
};

export interface SmsProvider {
  send(input: { to: string; message: string }): Promise<SendOutcome>;

  /** Checks whether an earlier ambiguous SMS was accepted. */
  findSent(input: {
    to: string;
    message: string;
    since: Date;
  }): Promise<FindSentOutcome>;

  /** Current state of a previously accepted message. */
  getState(messageId: string): Promise<MessageState | null>;
}

type TextBeeConfig = {
  apiKey: string;
  deviceId: string | undefined;
  baseUrl: string;
};

const REQUEST_TIMEOUT_MS = 15_000;

export function readTextBeeConfig(): TextBeeConfig | null {
  const apiKey = process.env.TEXTBEE_API_KEY;

  if (!apiKey) return null;

  return {
    apiKey,
    deviceId: process.env.TEXTBEE_DEVICE_ID || undefined,
    baseUrl: (
      process.env.TEXTBEE_BASE_URL || "https://api.textbee.dev/api/v1"
    ).replace(/\/+$/, ""),
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

function batchIdOf(message: Record<string, unknown>): string | null {
  const batch = message.smsBatch;

  if (typeof batch === "string") return batch;

  return asString(asRecord(batch)._id) ?? asString(asRecord(batch).id);
}

export function createTextBeeProvider(config: TextBeeConfig): SmsProvider {
  async function request(path: string, init?: RequestInit) {
    return fetch(`${config.baseUrl}${path}`, {
      ...init,
      headers: {
        "x-api-key": config.apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(init?.headers ?? {}),
      },
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  }

  async function errorText(response: Response): Promise<string> {
    try {
      const body = asRecord(await response.json());
      const message = body.message;

      if (Array.isArray(message)) return message.join("; ").slice(0, 300);
      if (typeof message === "string") return message.slice(0, 300);
    } catch {
      // Body was not JSON.
    }

    return `TextBee responded with HTTP ${response.status}.`;
  }

  return {
    async send({ to, message }) {
      let response: Response;

      try {
        response = await request("/gateway/send-sms", {
          method: "POST",
          body: JSON.stringify({
            recipients: [to],
            message,
            ...(config.deviceId ? { deviceId: config.deviceId } : {}),
          }),
        });
      } catch (error) {
        return {
          kind: "temporary",
          maybeAccepted: true,
          code: "network",
          message:
            error instanceof Error
              ? `Could not reach TextBee (${error.name}).`
              : "Could not reach TextBee.",
        };
      }

      if (response.ok) {
        const body = asRecord(await response.json().catch(() => null));
        const data = asRecord(body.data);
        const messageId = asString(data.smsBatchId);

        if (messageId && data.success !== false) {
          return { kind: "accepted", messageId };
        }

        return {
          kind: "temporary",
          maybeAccepted: true,
          code: "no_batch_id",
          message:
            asString(data.message) ??
            "TextBee did not return a message identifier.",
        };
      }

      const text = await errorText(response);

      if (response.status === 429) {
        return {
          kind: "temporary",
          maybeAccepted: false,
          code: "rate_limited",
          message: text,
        };
      }

      if (response.status >= 500) {
        return {
          kind: "temporary",
          maybeAccepted: true,
          code: `http_${response.status}`,
          message: text,
        };
      }

      return {
        kind: "permanent",
        code: `http_${response.status}`,
        message: text,
      };
    },

    async findSent({ to, message, since }) {
      let response: Response;

      try {
        const params = new URLSearchParams({
          direction: "sent",
          from: since.toISOString(),
          search: to,
          limit: "20",
          order: "desc",
        });

        response = await request(`/gateway/messages?${params}`);
      } catch (error) {
        return {
          kind: "unknown",
          code: "lookup_network",
          message:
            error instanceof Error
              ? `Could not check TextBee message history (${error.name}).`
              : "Could not check TextBee message history.",
        };
      }

      if (!response.ok) {
        return {
          kind: "unknown",
          code: `lookup_http_${response.status}`,
          message: await errorText(response),
        };
      }

      let body: Record<string, unknown>;

      try {
        body = asRecord(await response.json());
      } catch {
        return {
          kind: "unknown",
          code: "lookup_invalid_response",
          message: "TextBee returned an unreadable message-history response.",
        };
      }

      if (!Array.isArray(body.data)) {
        return {
          kind: "unknown",
          code: "lookup_missing_data",
          message: "TextBee returned an unexpected message-history response.",
        };
      }

      for (const row of body.data) {
        const item = asRecord(row);

        if (item.message === message) {
          const id = batchIdOf(item);

          if (id) {
            return { kind: "found", messageId: id };
          }

          return {
            kind: "unknown",
            code: "lookup_missing_batch_id",
            message:
              "A matching TextBee message was found, but its batch ID was missing.",
          };
        }
      }

      // Only a successful, well-formed lookup can establish not_found.
      return { kind: "not_found" };
    },

    async getState(messageId) {
      try {
        const params = new URLSearchParams({
          smsBatchId: messageId,
          direction: "sent",
          limit: "5",
        });

        const response = await request(`/gateway/messages?${params}`);

        if (!response.ok) return null;

        const body = asRecord(await response.json());
        const rows = Array.isArray(body.data) ? body.data : [];
        const item = asRecord(rows[0]);

        if (!rows.length) return null;

        const raw = asString(item.status);
        const known: ProviderMessageStatus[] = [
          "pending",
          "dispatched",
          "sent",
          "delivered",
          "failed",
          "unknown",
        ];

        const status = known.includes(raw as ProviderMessageStatus)
          ? (raw as ProviderMessageStatus)
          : "unknown";

        return {
          status,
          sentAt: asString(item.sentAt),
          deliveredAt: asString(item.deliveredAt),
          errorCode: asString(item.errorCode),
          errorMessage: asString(item.errorMessage),
        };
      } catch {
        return null;
      }
    },
  };
}
