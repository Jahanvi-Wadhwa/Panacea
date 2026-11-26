import { describe, expect, it } from "vitest";

import { ESCALATION_DELAY_OPTIONS, isValidEscalationDelay } from "./constants";
import { normalizePhone } from "./phone";
import {
  MAX_ATTEMPTS,
  buildAlertMessage,
  findDueDoses,
  runEscalations,
  type Settings,
} from "./processor";
import { verifyTextBeeSignature } from "./security";
import { FakeSms, FakeStore } from "./test-helpers";
import { localDate, zonedTimeToInstant } from "./time";
import { createHmac } from "node:crypto";

/* Fixtures ---------------------------------------------------------------- */

// 2026-11-02 08:00 IST is 02:30 UTC.
const DOSE_0800_IST = "2026-11-02T02:30:00.000Z";
const at = (iso: string) => new Date(iso);
// 10:01 IST: one minute past the deadline of an 08:00 dose with a 2 hour delay.
const T_1001 = at("2026-11-02T04:31:00.000Z");

function setup(overrides: Partial<Settings> = {}) {
  const store = new FakeStore();
  const sms = new FakeSms();

  const settings: Settings = {
    userId: "u1",
    enabled: true,
    contactName: "Asha",
    contactPhone: "+919876543210",
    delayMinutes: 120,
    timezone: "Asia/Kolkata",
    enabledAt: "2026-10-01T00:00:00.000Z",
    consentConfirmedAt: "2026-10-01T00:00:00.000Z",
    ...overrides,
  };

  store.settings.set("u1", settings);
  store.names.set("u1", "Ravi Kumar");
  store.medicines.set("m1", "Metformin");
  store.schedules.push({
    id: "s1",
    userId: "u1",
    medicineId: "m1",
    medicineName: "Metformin",
    startDate: "2026-01-01",
    endDate: null,
    times: ["08:00:00"],
  });

  return { store, sms, deps: { store, sms } };
}

/* 1. Feature disabled ----------------------------------------------------- */

describe("feature disabled", () => {
  it("sends nothing", async () => {
    const { deps, sms } = setup({ enabled: false });

    const summary = await runEscalations(deps, T_1001);

    expect(sms.sent).toHaveLength(0);
    expect(summary.attempted).toBe(0);
  });

  it("sends nothing when enabled without a number or consent", async () => {
    const noPhone = setup({ contactPhone: null });
    await runEscalations(noPhone.deps, T_1001);
    expect(noPhone.sms.sent).toHaveLength(0);

    const noConsent = setup({ consentConfirmedAt: null });
    await runEscalations(noConsent.deps, T_1001);
    expect(noConsent.sms.sent).toHaveLength(0);
  });
});

/* 3 + 4. Taken vs untaken -------------------------------------------------- */

describe("deadline handling", () => {
  it("does not send when the dose was marked taken before the deadline", async () => {
    const { deps, store, sms } = setup();

    store.setDose("u1", "s1", DOSE_0800_IST, "taken"); // e.g. marked at 09:30

    await runEscalations(deps, T_1001);

    expect(sms.sent).toHaveLength(0);
    expect(store.alerts).toHaveLength(0);
  });

  it("does not send for a dose that was skipped on purpose", async () => {
    const { deps, store, sms } = setup();

    store.setDose("u1", "s1", DOSE_0800_IST, "skipped");

    await runEscalations(deps, T_1001);

    expect(sms.sent).toHaveLength(0);
  });

  it("sends once the deadline has passed and the dose is untaken", async () => {
    const { deps, store, sms } = setup();

    await runEscalations(deps, T_1001);

    expect(sms.sent).toHaveLength(1);
    expect(sms.sent[0].to).toBe("+919876543210");
    expect(sms.sent[0].message).toBe(
      "Panacea Alert: Ravi Kumar has not marked their scheduled medicine dose as taken. Medicine: Metformin. Scheduled time: 8:00 am. Please check on them.",
    );
    expect(store.alerts[0].status).toBe("queued");
    expect(store.alerts[0].providerMessageId).toBe("batch-1");
  });

  it("treats a dose logged as 'missed' (the app's own marker) as still untaken", async () => {
    const { deps, store, sms } = setup();

    store.setDose("u1", "s1", DOSE_0800_IST, "missed");

    await runEscalations(deps, T_1001);

    expect(sms.sent).toHaveLength(1);
  });

  it("does not send before the deadline, and never for future doses", async () => {
    const { deps, sms } = setup();

    // 09:59 IST: one minute short.
    await runEscalations(deps, at("2026-11-02T04:29:00.000Z"));
    expect(sms.sent).toHaveLength(0);

    // Before the dose itself.
    await runEscalations(deps, at("2026-11-02T01:00:00.000Z"));
    expect(sms.sent).toHaveLength(0);
  });

  it("drops alerts that are far past their deadline instead of sending late", async () => {
    const { deps, sms } = setup();

    // 13:01 IST: deadline was 3 hours ago.
    await runEscalations(deps, at("2026-11-02T07:31:00.000Z"));

    expect(sms.sent).toHaveLength(0);
  });

  it("ignores doses from before the feature was switched on", async () => {
    // Switched on at 09:00 IST, after the 08:00 dose.
    const { deps, sms } = setup({ enabledAt: "2026-11-02T03:30:00.000Z" });

    await runEscalations(deps, T_1001);

    expect(sms.sent).toHaveLength(0);
  });

  it("respects the schedule's date range", async () => {
    const { deps, store, sms } = setup();

    store.schedules[0].endDate = "2026-11-01"; // ended yesterday

    await runEscalations(deps, T_1001);

    expect(sms.sent).toHaveLength(0);
  });
});

/* 5. Disabled before the alert is processed -------------------------------- */

describe("disabled or changed before sending", () => {
  it("does not send if the feature is switched off after the alert is claimed", async () => {
    const { deps, store, sms } = setup();

    store.afterClaim = () => {
      store.settings.set("u1", { ...store.settings.get("u1")!, enabled: false });
    };

    await runEscalations(deps, T_1001);

    expect(sms.sent).toHaveLength(0);
    expect(store.alerts[0].status).toBe("cancelled");
  });

  it("does not send if the dose is marked taken after the alert is claimed", async () => {
    const { deps, store, sms } = setup();

    store.afterClaim = () => store.setDose("u1", "s1", DOSE_0800_IST, "taken");

    await runEscalations(deps, T_1001);

    expect(sms.sent).toHaveLength(0);
    expect(store.alerts[0].status).toBe("cancelled");
  });

  it("cancels a queued retry when the user turns the feature off", async () => {
    const { deps, store, sms } = setup();

    sms.script = [{ kind: "temporary", maybeAccepted: false, code: "rate_limited", message: "slow down" }];
    await runEscalations(deps, T_1001);
    expect(store.alerts[0].status).toBe("retry");

    store.settings.set("u1", { ...store.settings.get("u1")!, enabled: false });

    await runEscalations(deps, at("2026-11-02T04:40:00.000Z"));

    expect(sms.sent).toHaveLength(1);
    expect(store.alerts[0].status).toBe("cancelled");
  });

  it("uses the current delay: shortening it makes a dose due, lengthening it defers it", async () => {
    const shorter = setup({ delayMinutes: 120 });
    // 09:15 IST: not due at 2 hours...
    await runEscalations(shorter.deps, at("2026-11-02T03:45:00.000Z"));
    expect(shorter.sms.sent).toHaveLength(0);
    // ...but due once the user picks 1 hour.
    shorter.store.settings.set("u1", { ...shorter.store.settings.get("u1")!, delayMinutes: 60 });
    await runEscalations(shorter.deps, at("2026-11-02T03:46:00.000Z"));
    expect(shorter.sms.sent).toHaveLength(1);

    const longer = setup({ delayMinutes: 240 });
    longer.store.settings.set("u1", { ...longer.store.settings.get("u1")!, delayMinutes: 360 });
    await runEscalations(longer.deps, T_1001);
    expect(longer.sms.sent).toHaveLength(0);
  });

  it("defers an existing retry when the escalation delay is increased", async () => {
  const { deps, store, sms } = setup({ delayMinutes: 120 });

  sms.script = [
    {
      kind: "temporary",
      maybeAccepted: false,
      code: "rate_limited",
      message: "slow down",
    },
  ];

  // First attempt: 10:01 IST, after the original 2-hour deadline.
  await runEscalations(deps, T_1001);

  expect(store.alerts[0].status).toBe("retry");
  expect(store.alerts[0].attemptCount).toBe(1);

  // Increase the delay to 6 hours.
  store.settings.set("u1", {
    ...store.settings.get("u1")!,
    delayMinutes: 360,
  });

  // 10:04 IST: the new deadline is 14:00 IST.
  await runEscalations(deps, at("2026-11-02T04:34:00.000Z"));

  expect(sms.sent).toHaveLength(1);
  expect(store.alerts[0].status).toBe("retry");
  expect(store.alerts[0].attemptCount).toBe(1);
  expect(store.alerts[0].nextAttemptAt).toBe("2026-11-02T08:30:00.000Z");
});

  it("cancels a pending retry when the saved contact number changes", async () => {
  const { deps, store, sms } = setup();

  sms.script = [
    {
      kind: "temporary",
      maybeAccepted: false,
      code: "rate_limited",
      message: "slow down",
    },
  ];

  await runEscalations(deps, T_1001);

  store.settings.set("u1", {
    ...store.settings.get("u1")!,
    contactPhone: "+14155550123",
  });

  await runEscalations(deps, at("2026-11-02T04:40:00.000Z"));

  expect(sms.sent).toHaveLength(1);
  expect(sms.sent[0].to).toBe("+919876543210");
  expect(store.alerts[0].contactPhone).toBe("+919876543210");
  expect(store.alerts[0].status).toBe("cancelled");
  expect(store.alertDetails[0].errorCode).toBe("contact_changed");
});
});

/* 6. Multiple medicines ---------------------------------------------------- */

describe("multiple medicines and doses", () => {
  it("evaluates every dose independently", async () => {
    const { deps, store, sms } = setup();

    store.medicines.set("m2", "Amlodipine");
    store.medicines.set("m3", "Vitamin D");

    // s1 08:00 Metformin: taken. s2 08:00 Amlodipine: untaken. s3 09:00 Vitamin D: deadline 11:00, not yet.
    store.setDose("u1", "s1", DOSE_0800_IST, "taken");
    store.schedules.push(
      { id: "s2", userId: "u1", medicineId: "m2", medicineName: "Amlodipine", startDate: "2026-01-01", endDate: null, times: ["08:00"] },
      { id: "s3", userId: "u1", medicineId: "m3", medicineName: "Vitamin D", startDate: "2026-01-01", endDate: null, times: ["09:00"] },
    );

    await runEscalations(deps, T_1001);

    expect(sms.sent).toHaveLength(1);
    expect(sms.sent[0].message).toContain("Medicine: Amlodipine.");
  });

  it("handles several times of the same medicine separately", async () => {
    const { deps, store, sms } = setup();

    store.schedules[0].times = ["06:00", "08:00"];
    store.setDose("u1", "s1", "2026-11-02T00:30:00.000Z", "taken"); // 06:00 IST taken

    await runEscalations(deps, T_1001);

    expect(sms.sent).toHaveLength(1);
    expect(sms.sent[0].message).toContain("8:00 am");
  });
});

/* 7. Duplicate scheduler runs ---------------------------------------------- */

describe("duplicate scheduler executions", () => {
  it("sends only once across repeated runs", async () => {
    const { deps, sms } = setup();

    await runEscalations(deps, T_1001);
    await runEscalations(deps, at("2026-11-02T04:32:00.000Z"));
    await runEscalations(deps, at("2026-11-02T04:33:00.000Z"));

    expect(sms.sent).toHaveLength(1);
  });

  it("sends only once when two runs overlap", async () => {
    const { deps, sms } = setup();

    await Promise.all([
      runEscalations(deps, T_1001),
      runEscalations(deps, T_1001),
    ]);

    expect(sms.sent).toHaveLength(1);
  });

  it("does not resend a dose whose first alert already failed permanently", async () => {
    const { deps, store, sms } = setup();

    sms.script = [{ kind: "permanent", code: "http_400", message: "no enabled device" }];

    await runEscalations(deps, T_1001);
    await runEscalations(deps, at("2026-11-02T04:35:00.000Z"));

    expect(sms.sent).toHaveLength(1);
    expect(store.alerts[0].status).toBe("failed");
  });
});

/* 8. Phone validation ------------------------------------------------------ */

describe("phone validation", () => {
  it.each([
    ["9876543210", "+919876543210"],
    ["98765 43210", "+919876543210"],
    ["09876543210", "+919876543210"],
    ["919876543210", "+919876543210"],
    ["+91 98765-43210", "+919876543210"],
    ["+919876543210", "+919876543210"],
    ["+14155550123", "+14155550123"],
    ["+44 20 7946 0958", "+442079460958"],
    ["0014155550123", "+14155550123"],
  ])("accepts %s", (input, expected) => {
    expect(normalizePhone(input)).toEqual({ ok: true, e164: expected });
  });

  it.each([
    "",
    "   ",
    "12345",
    "5876543210", // Indian numbers start 6-9
    "+915876543210",
    "+91987654321", // 9 digits
    "+0123456789",
    "+1",
    "abcdefghij",
    "98765-43210x",
    "++919876543210",
  ])("rejects %j", (input) => {
    expect(normalizePhone(input).ok).toBe(false);
  });

  it("rejects non-strings", () => {
    expect(normalizePhone(undefined).ok).toBe(false);
    expect(normalizePhone(9876543210).ok).toBe(false);
  });

  it("only allows the documented delay options", () => {
    for (const option of ESCALATION_DELAY_OPTIONS) {
      expect(isValidEscalationDelay(option.minutes)).toBe(true);
    }

    expect(isValidEscalationDelay(45)).toBe(false);
    expect(isValidEscalationDelay("120")).toBe(false);
    expect(isValidEscalationDelay(0)).toBe(false);
  });
});

/* 9. TextBee failures ------------------------------------------------------ */

describe("TextBee failures", () => {
  it("records a temporary failure and retries after a back-off", async () => {
    const { deps, store, sms } = setup();

    sms.script = [{ kind: "temporary", maybeAccepted: false, code: "rate_limited", message: "limit reached" }];

    const first = await runEscalations(deps, T_1001);

    expect(first.retryScheduled).toBe(1);
    expect(store.alerts[0].status).toBe("retry");
    expect(store.alertDetails[0].errorCode).toBe("rate_limited");
    expect(store.alerts[0].attemptCount).toBe(1);

    // Too early: still backing off.
    await runEscalations(deps, at("2026-11-02T04:31:30.000Z"));
    expect(sms.sent).toHaveLength(1);

    // After the 2 minute back-off the retry goes through.
    await runEscalations(deps, at("2026-11-02T04:34:00.000Z"));
    expect(sms.sent).toHaveLength(2);
    expect(store.alerts[0].status).toBe("queued");
    expect(store.alerts[0].attemptCount).toBe(2);
    expect(store.alertDetails[0].errorCode).toBeNull();
  });

  it("does not resend when an ambiguous attempt was in fact accepted", async () => {
    const { deps, store, sms } = setup();

    sms.script = [{ kind: "temporary", maybeAccepted: true, code: "network", message: "timed out" }];
    sms.existing = {
  kind: "found",
  messageId: "batch-from-first-attempt",
};

    await runEscalations(deps, T_1001);
    expect(store.alerts[0].status).toBe("retry");
    expect(store.alerts[0].ambiguous).toBe(true);

    await runEscalations(deps, at("2026-11-02T04:34:00.000Z"));

    expect(sms.findCalls).toBe(1);
    expect(sms.sent).toHaveLength(1); // no second SMS
    expect(store.alerts[0].status).toBe("queued");
    expect(store.alerts[0].providerMessageId).toBe("batch-from-first-attempt");
  });

  it("resends an ambiguous attempt only after confirming TextBee has no copy", async () => {
    const { deps, store, sms } = setup();

    sms.script = [{ kind: "temporary", maybeAccepted: true, code: "http_503", message: "unavailable" }];
    sms.existing = null;

    await runEscalations(deps, T_1001);
    await runEscalations(deps, at("2026-11-02T04:34:00.000Z"));

    expect(sms.findCalls).toBe(1);
    expect(sms.sent).toHaveLength(2);
    expect(store.alerts[0].status).toBe("queued");
  });

  it("gives up after the maximum number of attempts", async () => {
    const { deps, store, sms } = setup();

    sms.script = Array.from({ length: 10 }, () => ({
      kind: "temporary" as const,
      maybeAccepted: false,
      code: "http_429",
      message: "limit reached",
    }));

    // Re-run every 20 minutes (longer than the longest back-off).
    for (let i = 0; i < 8; i++) {
      await runEscalations(
        deps,
        new Date(T_1001.getTime() + i * 20 * 60_000),
      );
    }

    expect(sms.sent).toHaveLength(MAX_ATTEMPTS);
    expect(store.alerts[0].status).toBe("failed");
    expect(store.alertDetails[0].errorCode).toBe("retries_exhausted");
  });

  it("does not retry permanent failures such as an invalid API key", async () => {
    const { deps, store, sms } = setup();

    sms.script = [{ kind: "permanent", code: "http_401", message: "Invalid API key" }];

    const summary = await runEscalations(deps, T_1001);
    await runEscalations(deps, at("2026-11-02T05:30:00.000Z"));

    expect(summary.failed).toBe(1);
    expect(sms.sent).toHaveLength(1);
    expect(store.alerts[0].status).toBe("failed");
    expect(store.alertDetails[0].errorMessage).toBe("Invalid API key");
  });

  it("recovers an alert abandoned mid-attempt (worker crash) without double-sending", async () => {
    const { deps, store, sms } = setup();

    // Simulate a crash: the row was claimed and marked in-flight, nothing came back.
    store.alerts.push({
      id: "crashed",
      userId: "u1",
      scheduleId: "s1",
      medicineId: "m1",
      scheduledTime: DOSE_0800_IST,
      escalationDeadline: "2026-11-02T04:30:00.000Z",
      contactPhone: "+919876543210",
      status: "pending",
      attemptCount: 1,
      lastAttemptAt: "2026-11-02T04:31:00.000Z",
      nextAttemptAt: null,
      ambiguous: true,
      providerMessageId: null,
      updatedAt: "v-old",
    });
    sms.existing = {
  kind: "found",
  messageId: "already-there",
};

    await runEscalations(deps, at("2026-11-02T04:40:00.000Z"));

    expect(sms.sent).toHaveLength(0);
    expect(store.alerts[0].status).toBe("queued");
    expect(store.alerts[0].providerMessageId).toBe("already-there");
  });
});

/* Delivery tracking -------------------------------------------------------- */

describe("delivery tracking", () => {
  it("does not treat acceptance as delivery, and follows the provider's status", async () => {
    const { deps, store, sms } = setup();

    await runEscalations(deps, T_1001);
    expect(store.alerts[0].status).toBe("queued"); // accepted, not delivered

    sms.states.set("batch-1", { status: "pending", sentAt: null, deliveredAt: null, errorCode: null, errorMessage: null });
    await runEscalations(deps, at("2026-11-02T04:32:00.000Z"));
    expect(store.alerts[0].status).toBe("queued");

    sms.states.set("batch-1", { status: "sent", sentAt: "2026-11-02T04:32:30.000Z", deliveredAt: null, errorCode: null, errorMessage: null });
    await runEscalations(deps, at("2026-11-02T04:33:00.000Z"));
    expect(store.alerts[0].status).toBe("sent");

    sms.states.set("batch-1", { status: "delivered", sentAt: "2026-11-02T04:32:30.000Z", deliveredAt: "2026-11-02T04:32:40.000Z", errorCode: null, errorMessage: null });
    await runEscalations(deps, at("2026-11-02T04:34:00.000Z"));
    expect(store.alerts[0].status).toBe("delivered");
  });

  it("records a provider-reported failure and does not resend", async () => {
    const { deps, store, sms } = setup();

    await runEscalations(deps, T_1001);

    sms.states.set("batch-1", { status: "failed", sentAt: null, deliveredAt: null, errorCode: "NO_SIGNAL", errorMessage: "Phone had no signal" });
    await runEscalations(deps, at("2026-11-02T04:35:00.000Z"));

    expect(store.alerts[0].status).toBe("failed");
    expect(store.alertDetails[0].errorMessage).toBe("Phone had no signal");
    expect(sms.sent).toHaveLength(1);
  });
});

/* 11. Different users ------------------------------------------------------ */

describe("separate users", () => {
  it("keeps each user's contact, doses and alerts apart", async () => {
    const { deps, store, sms } = setup();

    store.settings.set("u2", {
      userId: "u2",
      enabled: true,
      contactName: "Priya",
      contactPhone: "+14155550123",
      delayMinutes: 120,
      timezone: "Asia/Kolkata",
      enabledAt: "2026-10-01T00:00:00.000Z",
      consentConfirmedAt: "2026-10-01T00:00:00.000Z",
    });
    store.names.set("u2", "Meera Shah");
    store.medicines.set("m9", "Atorvastatin");
    store.schedules.push({
      id: "s9",
      userId: "u2",
      medicineId: "m9",
      medicineName: "Atorvastatin",
      startDate: "2026-01-01",
      endDate: null,
      times: ["08:00"],
    });

    // u1 marked their dose; u2 did not.
    store.setDose("u1", "s1", DOSE_0800_IST, "taken");

    await runEscalations(deps, T_1001);

    expect(sms.sent).toHaveLength(1);
    expect(sms.sent[0].to).toBe("+14155550123");
    expect(sms.sent[0].message).toContain("Meera Shah");
    expect(sms.sent[0].message).not.toContain("Metformin");
    expect(store.alerts.every((alert) => alert.userId === "u2")).toBe(true);
  });

  it("works from stored data alone, with no user session or browser involved", async () => {
    // runEscalations takes only the store and SMS provider: nothing about a
    // signed-in user, cookies, or a client timer. This is what lets it run from a scheduler.
    const { deps, sms } = setup();

    await runEscalations(deps, T_1001);

    expect(sms.sent).toHaveLength(1);
  });
});

/* 12. Time zones and midnight ---------------------------------------------- */

describe("time zones and midnight", () => {
  it("converts local wall-clock time to the right instant", () => {
    expect(zonedTimeToInstant("2026-11-02", "08:00", "Asia/Kolkata").toISOString()).toBe(DOSE_0800_IST);
    // New York is UTC-4 in summer, UTC-5 in winter.
    expect(zonedTimeToInstant("2026-07-01", "08:00", "America/New_York").toISOString()).toBe("2026-07-01T12:00:00.000Z");
    expect(zonedTimeToInstant("2026-12-01", "08:00", "America/New_York").toISOString()).toBe("2026-12-01T13:00:00.000Z");
    expect(zonedTimeToInstant("2026-11-02", "23:30", "Asia/Kolkata").toISOString()).toBe("2026-11-02T18:00:00.000Z");
  });

  it("reads the local calendar date, not the UTC one", () => {
    // 00:30 IST on 3 Nov is still 2 Nov in UTC.
    expect(localDate(at("2026-11-02T19:00:00.000Z"), "Asia/Kolkata")).toBe("2026-11-03");
    expect(localDate(at("2026-11-02T19:00:00.000Z"), "UTC")).toBe("2026-11-02");
  });

  it("escalates a late-evening dose after midnight, using yesterday's schedule date", async () => {
    const { deps, store, sms } = setup({ delayMinutes: 180 });

    store.schedules[0].times = ["23:00"];
    store.schedules[0].endDate = "2026-11-02"; // last day of the course

    // 23:00 IST on 2 Nov + 3h = 02:00 IST on 3 Nov. At 02:05 IST it is already "tomorrow".
    const now = at("2026-11-02T20:35:00.000Z");
    expect(localDate(now, "Asia/Kolkata")).toBe("2026-11-03");

    await runEscalations(deps, now);

    expect(sms.sent).toHaveLength(1);
    expect(sms.sent[0].message).toContain("11:00 pm");
  });

  it("does not escalate the midnight-straddling dose early", async () => {
    const { deps, store, sms } = setup({ delayMinutes: 180 });

    store.schedules[0].times = ["23:00"];

    await runEscalations(deps, at("2026-11-02T20:29:00.000Z")); // 01:59 IST

    expect(sms.sent).toHaveLength(0);
    expect(store.alerts).toHaveLength(0);
  });

  it("does not look back across midnight for a dose that was marked taken", async () => {
    const { deps, store, sms } = setup({ delayMinutes: 180 });

    store.schedules[0].times = ["23:00"];
    store.setDose("u1", "s1", "2026-11-02T17:30:00.000Z", "taken");

    await runEscalations(deps, at("2026-11-02T20:35:00.000Z"));

    expect(sms.sent).toHaveLength(0);
  });

  it("evaluates in the user's own time zone", () => {
    const settings: Settings = {
      userId: "u1",
      enabled: true,
      contactName: null,
      contactPhone: "+14155550123",
      delayMinutes: 60,
      timezone: "America/New_York",
      enabledAt: null,
      consentConfirmedAt: "2026-01-01T00:00:00.000Z",
    };

    const schedule = {
      id: "s1",
      userId: "u1",
      medicineId: "m1",
      medicineName: "Metformin",
      startDate: "2026-01-01",
      endDate: null,
      times: ["08:00"],
    };

    // 8:00 EDT = 12:00Z; deadline 13:00Z.
    expect(findDueDoses(settings, [schedule], at("2026-07-01T12:59:00.000Z"))).toHaveLength(0);
    expect(findDueDoses(settings, [schedule], at("2026-07-01T13:01:00.000Z"))).toHaveLength(1);
  });
});

/* Message and webhook ------------------------------------------------------ */

describe("message wording", () => {
  it("is factual, short and does not claim the dose was skipped", () => {
    const message = buildAlertMessage({
      userName: "Ravi Kumar",
      medicineName: "Metformin",
      scheduledTime: at(DOSE_0800_IST),
      timezone: "Asia/Kolkata",
    });

    expect(message).toContain("has not marked");
    expect(message).not.toMatch(/skipp|missed|forgot/i);
    expect(message.length).toBeLessThanOrEqual(160);
  });

  it("copes with missing or oversized names", () => {
    const message = buildAlertMessage({
      userName: null,
      medicineName: "x".repeat(200),
      scheduledTime: at(DOSE_0800_IST),
      timezone: "Asia/Kolkata",
    });

    expect(message).toContain("A Panacea user");
    expect(message.length).toBeLessThan(220);
  });
});

describe("webhook signature", () => {
  const secret = "a-signing-secret-of-20+chars";
  const body = JSON.stringify({ webhookEvent: "MESSAGE_DELIVERED", idempotencyKey: "abc" });
  const good = createHmac("sha256", secret).update(body).digest("hex");

  it("accepts a correct HMAC-SHA256 of the raw body", () => {
    expect(verifyTextBeeSignature(body, good, secret)).toBe(true);
  });

  it("rejects a missing, wrong, or tampered signature", () => {
    expect(verifyTextBeeSignature(body, null, secret)).toBe(false);
    expect(verifyTextBeeSignature(body, "deadbeef", secret)).toBe(false);
    expect(verifyTextBeeSignature(`${body} `, good, secret)).toBe(false);
    expect(verifyTextBeeSignature(body, good, "another-secret-of-20+chars")).toBe(false);
  });
});
