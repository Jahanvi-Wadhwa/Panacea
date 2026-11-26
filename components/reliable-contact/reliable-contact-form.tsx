"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Info, Loader2 } from "lucide-react";

import {
  DEFAULT_ESCALATION_DELAY_MINUTES,
  ESCALATION_DELAY_OPTIONS,
  delayLabel,
} from "@/lib/reliable-contact/constants";
import { maskPhone, normalizePhone } from "@/lib/reliable-contact/phone";

export type ReliableContactSettings = {
  enabled: boolean;
  contactName: string;
  contactPhone: string;
  escalationDelayMinutes: number;
  consentConfirmed: boolean;
};

type Feedback =
  | { type: "success"; message: string }
  | { type: "error"; message: string; field?: string }
  | null;

const inputClass =
  "min-h-12 w-full rounded-xl border border-[#d8d5ce] bg-white px-4 text-[15px] outline-none transition-colors placeholder:text-[#a09c92] focus:border-[#286b59] disabled:cursor-not-allowed disabled:opacity-60";

export function ReliableContactForm({
  initial,
}: {
  initial: ReliableContactSettings;
}) {
  const router = useRouter();

  const [saved, setSaved] = useState(initial);
  const [enabled, setEnabled] = useState(initial.enabled);
  const [name, setName] = useState(initial.contactName);
  const [phone, setPhone] = useState(initial.contactPhone);
  const [delay, setDelay] = useState(
    initial.escalationDelayMinutes || DEFAULT_ESCALATION_DELAY_MINUTES,
  );
  const [consent, setConsent] = useState(initial.consentConfirmed);

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const phoneResult = phone.trim() ? normalizePhone(phone) : null;
  const phoneError =
    phoneResult && !phoneResult.ok
      ? phoneResult.error
      : feedback?.type === "error" && feedback.field === "contactPhone"
        ? feedback.message
        : "";

  const consentError =
    feedback?.type === "error" && feedback.field === "consent"
      ? feedback.message
      : "";

  const dirty =
    enabled !== saved.enabled ||
    name.trim() !== saved.contactName ||
    (phoneResult?.ok ? phoneResult.e164 : phone.trim()) !== saved.contactPhone ||
    delay !== saved.escalationDelayMinutes ||
    consent !== saved.consentConfirmed;

  const isConfigured = Boolean(saved.contactPhone) && saved.consentConfirmed;

  function onPhoneChange(value: string) {
    setPhone(value);
    setFeedback(null);

    // Agreement belongs to a specific person, so a new number needs a new confirmation.
    const next = normalizePhone(value);
    const nextE164 = next.ok ? next.e164 : value.trim();

    if (nextE164 !== saved.contactPhone) setConsent(false);
    else setConsent(saved.consentConfirmed);
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (saving) return;

    setFeedback(null);

    if (phone.trim() && phoneResult && !phoneResult.ok) {
      setFeedback({
        type: "error",
        message: phoneResult.error,
        field: "contactPhone",
      });
      return;
    }

    setSaving(true);

    try {
      const response = await fetch("/api/reliable-contact", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled,
          contactName: name,
          contactPhone: phone,
          escalationDelayMinutes: delay,
          consentConfirmed: consent,
        }),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        setFeedback({
          type: "error",
          message:
            data?.error ?? "Couldn't save your settings. Please try again.",
          field: data?.field,
        });
        return;
      }

      const next = data.settings as ReliableContactSettings;

      setSaved(next);
      setEnabled(next.enabled);
      setName(next.contactName);
      setPhone(next.contactPhone);
      setDelay(next.escalationDelayMinutes);
      setConsent(next.consentConfirmed);

      setFeedback({
        type: "success",
        message: next.enabled
          ? "Saved. Reliable Contact is on."
          : "Saved. Reliable Contact is off, so no messages will be sent.",
      });

      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        message: "Couldn't reach Panacea. Check your connection and try again.",
      });
    } finally {
      setSaving(false);
    }
  }

  const contactLabel = saved.contactName || "your contact";

  return (
    <form onSubmit={save} noValidate>
      {/* Status */}
      <div
        className={`mb-6 flex items-start gap-3 rounded-xl border p-4 text-sm leading-6 ${
          saved.enabled && isConfigured
            ? "border-[#cfe0d4] bg-[#eef5ef] text-[#205d4e]"
            : saved.enabled
              ? "border-[#ecd9c4] bg-[#fbf3ea] text-[#8a4f26]"
              : "border-[#e5e1d8] bg-[#f6f3ee] text-[#625e57]"
        }`}
        role="status"
      >
        <Info className="mt-0.5 size-4 shrink-0" />

        <p>
          {saved.enabled && isConfigured
            ? `On. If a dose isn't marked as taken ${delayLabel(
                saved.escalationDelayMinutes,
              )} after its scheduled time, Panacea texts ${contactLabel} at ${maskPhone(
                saved.contactPhone,
              )}. This works even when Panacea is closed.`
            : saved.enabled
              ? "Reliable Contact is on but not finished. Add your contact's phone number and confirm their agreement, then save."
              : "Off. Panacea will not message anyone about your doses."}
        </p>
      </div>

      {/* Toggle */}
      <div className="flex items-start justify-between gap-6 border-b border-[#eeeae2] pb-6">
        <div>
          <label
            htmlFor="reliable-contact-toggle"
            className="text-base font-medium"
          >
            Notify my reliable contact
          </label>

          <p className="mt-1 max-w-xl text-sm leading-6 text-[#77746d]">
            If you don&apos;t mark a dose as taken within the time you choose,
            Panacea sends one text message to the person below. Turn it off at
            any time and no new messages will be sent.
          </p>
        </div>

        <button
          id="reliable-contact-toggle"
          type="button"
          role="switch"
          aria-checked={enabled}
          onClick={() => {
            setEnabled((value) => !value);
            setFeedback(null);
          }}
          disabled={saving}
          className={`relative mt-1 h-7 w-12 shrink-0 rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#286b59] disabled:opacity-60 ${
            enabled ? "bg-[#286b59]" : "bg-[#cfcbc2]"
          }`}
        >
          <span className="sr-only">
            {enabled ? "Turn Reliable Contact off" : "Turn Reliable Contact on"}
          </span>
          <span
            aria-hidden
            className={`absolute left-0.5 top-0.5 size-6 rounded-full bg-white shadow transition-transform ${
              enabled ? "translate-x-5" : "translate-x-0"
            }`}
          />
        </button>
      </div>

      {/* Details */}
      <fieldset
        disabled={saving}
        className={`mt-6 space-y-6 transition-opacity ${
          enabled ? "" : "opacity-60"
        }`}
      >
        <legend className="sr-only">Contact details</legend>

        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <label htmlFor="contact-name" className="mb-2 block text-sm font-medium">
              Contact&apos;s name{" "}
              <span className="font-normal text-[#89867d]">(optional)</span>
            </label>

            <input
              id="contact-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setFeedback(null);
              }}
              maxLength={80}
              placeholder="e.g. Mum"
              autoComplete="off"
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="contact-phone" className="mb-2 block text-sm font-medium">
              Phone number
            </label>

            <input
              id="contact-phone"
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(event) => onPhoneChange(event.target.value)}
              placeholder="98765 43210 or +14155550123"
              autoComplete="off"
              aria-invalid={Boolean(phoneError)}
              aria-describedby="contact-phone-help"
              className={`${inputClass} ${
                phoneError ? "border-[#b4533e] focus:border-[#b4533e]" : ""
              }`}
            />

            <p
              id="contact-phone-help"
              className={`mt-2 text-xs leading-5 ${
                phoneError ? "text-[#9a382c]" : "text-[#77746d]"
              }`}
            >
              {phoneError ||
                (phoneResult?.ok
                  ? `Messages will go to ${phoneResult.e164}.`
                  : "Indian mobile numbers need no country code. For other countries start with + and the country code.")}
            </p>
          </div>
        </div>

        <div>
          <label htmlFor="escalation-delay" className="mb-2 block text-sm font-medium">
            Wait this long after a dose is due
          </label>

          <select
            id="escalation-delay"
            value={delay}
            onChange={(event) => {
              setDelay(Number(event.target.value));
              setFeedback(null);
            }}
            className={`${inputClass} sm:max-w-xs`}
          >
            {ESCALATION_DELAY_OPTIONS.map((option) => (
              <option key={option.minutes} value={option.minutes}>
                {option.label}
                {option.minutes === DEFAULT_ESCALATION_DELAY_MINUTES
                  ? " (recommended)"
                  : ""}
              </option>
            ))}
          </select>

          <p className="mt-2 text-xs leading-5 text-[#77746d]">
            Example: for an 8:00 AM dose and a 2 hour wait, your contact is
            texted at 10:00 AM only if the dose still isn&apos;t marked as
            taken. If you mark it at 9:30 AM, nothing is sent.
          </p>
        </div>

        <div
          className={`rounded-xl border p-4 ${
            consentError ? "border-[#b4533e]" : "border-[#e5e1d8]"
          } bg-[#faf8f4]`}
        >
          <label className="flex cursor-pointer items-start gap-3 text-sm leading-6">
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => {
                setConsent(event.target.checked);
                setFeedback(null);
              }}
              className="mt-1 size-4 shrink-0 accent-[#286b59]"
            />

            <span>
              My contact knows about this and has agreed to receive text
              messages from Panacea about my medicines.
            </span>
          </label>

          {consentError && (
            <p className="mt-2 text-xs text-[#9a382c]">{consentError}</p>
          )}

          <p className="mt-3 text-xs leading-5 text-[#77746d]">
            The message names you and the medicine and its scheduled time. It
            says the dose hasn&apos;t been marked as taken, not that it was
            skipped, because Panacea can&apos;t know that. Your contact&apos;s
            number is only used for these messages.
          </p>
        </div>
      </fieldset>

      {/* Feedback + save */}
      <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-h-6 text-sm" aria-live="polite">
          {feedback?.type === "success" && (
            <p className="flex items-center gap-2 text-[#205d4e]">
              <CheckCircle2 className="size-4" />
              {feedback.message}
            </p>
          )}

          {feedback?.type === "error" && !feedback.field && (
            <p role="alert" className="text-[#9a382c]">
              {feedback.message}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={saving || !dirty}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[#30342d] px-6 font-medium text-white transition-colors hover:bg-[#252820] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving && <Loader2 className="size-4 animate-spin" />}
          {saving ? "Saving..." : "Save settings"}
        </button>
      </div>
    </form>
  );
}
