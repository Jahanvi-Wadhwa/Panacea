export const ESCALATION_DELAY_OPTIONS = [
  { minutes: 30, label: "30 minutes" },
  { minutes: 60, label: "1 hour" },
  { minutes: 120, label: "2 hours" },
  { minutes: 180, label: "3 hours" },
  { minutes: 240, label: "4 hours" },
  { minutes: 360, label: "6 hours" },
] as const;

export const DEFAULT_ESCALATION_DELAY_MINUTES = 120;

export function isValidEscalationDelay(value: unknown): value is number {
  return ESCALATION_DELAY_OPTIONS.some((option) => option.minutes === value);
}

export function delayLabel(minutes: number): string {
  return (
    ESCALATION_DELAY_OPTIONS.find((option) => option.minutes === minutes)
      ?.label ?? `${minutes} minutes`
  );
}

export const DEFAULT_TIMEZONE = "Asia/Kolkata";

export type AlertStatus =
  | "pending"
  | "retry"
  | "queued"
  | "sent"
  | "delivered"
  | "failed"
  | "cancelled";
