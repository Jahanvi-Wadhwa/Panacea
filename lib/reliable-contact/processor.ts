
import type { AlertStatus } from "./constants";
import type { SmsProvider } from "./textbee";
import { formatLocalTime, localDate, zonedTimeToInstant } from "./time";

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export type Settings = {
  userId: string;
  enabled: boolean;
  contactName: string | null;
  contactPhone: string | null;
  delayMinutes: number;
  timezone: string;
  /** Doses scheduled before this instant are never escalated. */
  enabledAt: string | null;
  consentConfirmedAt: string | null;
};

export type ScheduleInfo = {
  id: string;
  userId: string;
  medicineId: string;
  medicineName: string;
  startDate: string;
  endDate: string | null;
  /** "HH:MM" or "HH:MM:SS" wall-clock times in the user's time zone. */
  times: string[];
};

export type MedicineEligibility = {
  status: string;
  expiryDate: string | null;
  deletedAt: string | null;
};

export type AlertRow = {
  id: string;
  userId: string;
  scheduleId: string;
  medicineId: string | null;
  scheduledTime: string;
  escalationDeadline: string;
  contactPhone: string;
  status: AlertStatus;
  attemptCount: number;
  lastAttemptAt: string | null;
  nextAttemptAt: string | null;
  ambiguous: boolean;
  providerMessageId: string | null;
  updatedAt: string;
};

export type AlertPatch = Partial<{
  status: AlertStatus;
  contactPhone: string;
  attemptCount: number;
  lastAttemptAt: string | null;
  nextAttemptAt: string | null;
  ambiguous: boolean;
  providerMessageId: string | null;
  sentAt: string | null;
  deliveredAt: string | null;
  errorCode: string | null;
  errorMessage: string | null;
}>;

export interface EscalationStore {
  listEnabledSettings(): Promise<Settings[]>;
  getSettings(userId: string): Promise<Settings | null>;
  listSchedules(userIds: string[]): Promise<ScheduleInfo[]>;

  /** Status of the dose_logs row for this dose, or null if there is none. */
  getDoseStatus(
    userId: string,
    scheduleId: string,
    scheduledTime: string,
  ): Promise<string | null>;

  getUserName(userId: string): Promise<string | null>;
  getMedicineName(medicineId: string | null): Promise<string | null>;

  /** Current status, expiry date, and deletion state of a medicine. */
  getMedicineEligibility(
    medicineId: string | null,
  ): Promise<MedicineEligibility | null>;

  /**
   * Inserts the alert for a dose.
   * Returns null when one already exists (unique constraint on
   * schedule_id + scheduled_time).
   */
  claimAlert(input: {
    userId: string;
    scheduleId: string;
    medicineId: string;
    scheduledTime: string;
    escalationDeadline: string;
    contactPhone: string;
  }): Promise<AlertRow | null>;

  /**
   * Atomically takes ownership of a retry (or a stale pending) alert.
   * Returns null if another worker got there first.
   */
  takeForAttempt(
    alert: AlertRow,
    patch: AlertPatch,
  ): Promise<AlertRow | null>;

  updateAlert(id: string, patch: AlertPatch): Promise<void>;

  /** Alerts in retry whose time has come, plus stale pending alerts. */
  listDueForRetry(now: Date, staleBefore: Date): Promise<AlertRow[]>;

  /** Alerts accepted by TextBee but not yet confirmed delivered or failed. */
  listInFlight(since: Date): Promise<AlertRow[]>;
}

export type Deps = {
  store: EscalationStore;
  sms: SmsProvider;
};

export type RunSummary = {
  evaluated: number;
  attempted: number;
  accepted: number;
  cancelled: number;
  retryScheduled: number;
  failed: number;
  duplicatesSkipped: number;
  reconciled: number;
};

/* -------------------------------------------------------------------------- */
/* Tunables                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * If a deadline passed longer ago than this, the alert is considered stale.
 */
export const MAX_LATENESS_MS = 2 * 60 * 60 * 1000;

/** Retried attempts are abandoned once the dose is this old. */
export const MAX_ALERT_AGE_MS = 12 * 60 * 60 * 1000;

export const MAX_ATTEMPTS = 4;

/** Wait before attempts 2, 3 and 4. */
export const RETRY_BACKOFF_MS = [2 * 60_000, 5 * 60_000, 15 * 60_000];

/** Wait before retrying an unavailable provider-history lookup. */
export const LOOKUP_RETRY_MS = 2 * 60_000;

export const STALE_PENDING_MS = 5 * 60_000;
export const MAX_SENDS_PER_RUN = 50;

/* -------------------------------------------------------------------------- */
/* Pure helpers                                                               */
/* -------------------------------------------------------------------------- */

export type DueDose = {
  scheduleId: string;
  medicineId: string;
  medicineName: string;
  scheduledTime: Date;
  escalationDeadline: Date;
};

/**
 * Finds doses whose escalation deadline has passed according to the user's
 * current settings. Looks at yesterday and today in the user's time zone.
 */
export function findDueDoses(
  settings: Settings,
  schedules: ScheduleInfo[],
  now: Date,
): DueDose[] {
  const dates = [
    ...new Set([
      localDate(
        new Date(now.getTime() - 24 * 60 * 60 * 1000),
        settings.timezone,
      ),
      localDate(now, settings.timezone),
    ]),
  ];

  const enabledAt = settings.enabledAt
    ? new Date(settings.enabledAt)
    : null;

  const delayMs = settings.delayMinutes * 60_000;
  const due: DueDose[] = [];

  for (const schedule of schedules) {
    for (const date of dates) {
      if (date < schedule.startDate) continue;
      if (schedule.endDate && date > schedule.endDate) continue;

      for (const time of schedule.times) {
        const scheduledTime = zonedTimeToInstant(
          date,
          time,
          settings.timezone,
        );

        const escalationDeadline = new Date(
          scheduledTime.getTime() + delayMs,
        );

        if (escalationDeadline.getTime() > now.getTime()) continue;

        if (
          now.getTime() - escalationDeadline.getTime() >
          MAX_LATENESS_MS
        ) {
          continue;
        }

        if (
          enabledAt &&
          scheduledTime.getTime() < enabledAt.getTime()
        ) {
          continue;
        }

        due.push({
          scheduleId: schedule.id,
          medicineId: schedule.medicineId,
          medicineName: schedule.medicineName,
          scheduledTime,
          escalationDeadline,
        });
      }
    }
  }

  return due;
}

function clean(value: string, max: number): string {
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

export function buildAlertMessage(input: {
  userName: string | null;
  medicineName: string;
  scheduledTime: Date;
  timezone: string;
}): string {
  const who = clean(input.userName ?? "", 40) || "A Panacea user";
  const medicine = clean(input.medicineName, 40) || "a medicine";
  const time = formatLocalTime(input.scheduledTime, input.timezone);

  return `Panacea Alert: ${who} has not marked their scheduled medicine dose as taken. Medicine: ${medicine}. Scheduled time: ${time}. Please check on them.`;
}

function isHandled(status: string | null): boolean {
  return status === "taken" || status === "skipped";
}

/**
 * Checks whether a medicine is eligible for Reliable Contact escalation.
 *
 * A medicine is eligible only when:
 * - It exists.
 * - It is active.
 * - It has not been soft-deleted.
 * - Its expiry date has not passed in the user's timezone.
 *
 * A medicine remains valid throughout its expiry date.
 */
function isMedicineEligible(
  medicine: MedicineEligibility | null,
  timezone: string,
  now: Date,
): boolean {
  if (!medicine) return false;
  if (medicine.status !== "active") return false;
  if (medicine.deletedAt !== null) return false;

  if (medicine.expiryDate) {
    const today = localDate(now, timezone);

    if (medicine.expiryDate < today) {
      return false;
    }
  }

  return true;
}

/* -------------------------------------------------------------------------- */
/* Sending one alert                                                          */
/* -------------------------------------------------------------------------- */

type AttemptResult = "accepted" | "cancelled" | "retry" | "failed";

async function cancel(
  store: EscalationStore,
  alert: AlertRow,
  code: string,
  message: string,
): Promise<AttemptResult> {
  await store.updateAlert(alert.id, {
    status: "cancelled",
    nextAttemptAt: null,
    ambiguous: false,
    errorCode: code,
    errorMessage: message,
  });

  return "cancelled";
}

/**
 * Performs one send attempt for an alert this worker already owns.
 *
 * previousAttemptAt is deliberately passed separately from alert because
 * takeForAttempt updates alert.lastAttemptAt to the current retry time.
 * For ambiguous retries, reconciliation must use the ORIGINAL attempt time.
 */
async function attemptSend(
  { store, sms }: Deps,
  alert: AlertRow,
  checkProvider: boolean,
  now: Date,
  previousAttemptAt: string | null = null,
): Promise<AttemptResult> {
  const settings = await store.getSettings(alert.userId);

  if (
    !settings ||
    !settings.enabled ||
    !settings.contactPhone ||
    !settings.consentConfirmedAt
  ) {
    return cancel(
      store,
      alert,
      "feature_disabled",
      "Reliable Contact was turned off before this alert was sent.",
    );
  }

  const doseStatus = await store.getDoseStatus(
    alert.userId,
    alert.scheduleId,
    alert.scheduledTime,
  );

  if (isHandled(doseStatus)) {
    return cancel(
      store,
      alert,
      "dose_taken",
      "The dose was marked before the alert was sent.",
    );
  }

  // Re-check medicine eligibility before every send, including retries.
  const medicineEligibility = await store.getMedicineEligibility(
    alert.medicineId,
  );

  if (
    !isMedicineEligible(
      medicineEligibility,
      settings.timezone,
      now,
    )
  ) {
    return cancel(
      store,
      alert,
      "medicine_ineligible",
      "The medicine is inactive, deleted, expired, or unavailable.",
    );
  }

  if (
    now.getTime() - new Date(alert.scheduledTime).getTime() >
    MAX_ALERT_AGE_MS
  ) {
    await store.updateAlert(alert.id, {
      status: "failed",
      nextAttemptAt: null,
      ambiguous: false,
      errorCode: "expired",
      errorMessage: "The alert could not be sent in time and was dropped.",
    });

    return "failed";
  }

  const [userName, medicineName] = await Promise.all([
    store.getUserName(alert.userId),
    store.getMedicineName(alert.medicineId),
  ]);

  const message = buildAlertMessage({
    userName,
    medicineName: medicineName ?? "your medicine",
    scheduledTime: new Date(alert.scheduledTime),
    timezone: settings.timezone,
  });

  /*
   * Reconcile an earlier possibly accepted SMS before attempting another send.
   *
   * Only a confirmed "not_found" result allows the normal send flow to continue.
   * A lookup failure must never be treated as proof that no SMS was sent.
   */
  if (checkProvider) {
    const originalAttempt = previousAttemptAt
      ? new Date(previousAttemptAt)
      : null;

    const validOriginalAttempt =
      originalAttempt && !Number.isNaN(originalAttempt.getTime())
        ? originalAttempt
        : null;

    // Without the original timestamp, we cannot safely check provider history.
    if (!validOriginalAttempt) {
      await store.updateAlert(alert.id, {
        status: "retry",
        attemptCount: Math.max(0, alert.attemptCount - 1),
        lastAttemptAt: previousAttemptAt,
        nextAttemptAt: new Date(
          now.getTime() + LOOKUP_RETRY_MS,
        ).toISOString(),
        ambiguous: true,
        errorCode: "lookup_missing_timestamp",
        errorMessage:
          "Cannot safely verify the previous SMS attempt. Will check again.",
      });

      return "retry";
    }

    const searchSince = new Date(
      validOriginalAttempt.getTime() - 60_000,
    );

    const existing = await sms.findSent({
      to: alert.contactPhone,
      message,
      since: searchSince,
    });

    if (existing.kind === "found") {
      await store.updateAlert(alert.id, {
        status: "queued",
        providerMessageId: existing.messageId,
        ambiguous: false,
        nextAttemptAt: null,
        errorCode: null,
        errorMessage: null,
      });

      return "accepted";
    }

    if (existing.kind === "unknown") {
      // Lookup failed. Preserve the original attempt information and retry
      // the lookup later without sending another SMS.
      await store.updateAlert(alert.id, {
        status: "retry",
        attemptCount: Math.max(0, alert.attemptCount - 1),
        lastAttemptAt: previousAttemptAt,
        nextAttemptAt: new Date(
          now.getTime() + LOOKUP_RETRY_MS,
        ).toISOString(),
        ambiguous: true,
        errorCode: existing.code,
        errorMessage: existing.message,
      });

      return "retry";
    }

    // existing.kind === "not_found":
    // TextBee successfully checked its history and found no matching SMS.
    // Continue to the normal validation and send logic.
  }

  // Respect the latest escalation delay if the user changed it.
  // This check comes after provider reconciliation to avoid duplicate SMS.
  const currentDeadline = new Date(
    new Date(alert.scheduledTime).getTime() +
      settings.delayMinutes * 60_000,
  );

  if (now < currentDeadline) {
    await store.updateAlert(alert.id, {
      status: "retry",
      attemptCount: Math.max(0, alert.attemptCount - 1),
      lastAttemptAt: null,
      nextAttemptAt: currentDeadline.toISOString(),
      ambiguous: false,
      errorCode: null,
      errorMessage: null,
    });

    return "retry";
  }

  // Never redirect an existing alert to a different contact number.
  if (settings.contactPhone !== alert.contactPhone) {
    return cancel(
      store,
      alert,
      "contact_changed",
      "The saved contact number changed after this alert was created.",
    );
  }

  const outcome = await sms.send({
    to: alert.contactPhone,
    message,
  });

  if (outcome.kind === "accepted") {
    await store.updateAlert(alert.id, {
      status: "queued",
      providerMessageId: outcome.messageId,
      ambiguous: false,
      nextAttemptAt: null,
      errorCode: null,
      errorMessage: null,
    });

    return "accepted";
  }

  if (outcome.kind === "permanent") {
    await store.updateAlert(alert.id, {
      status: "failed",
      ambiguous: false,
      nextAttemptAt: null,
      errorCode: outcome.code,
      errorMessage: outcome.message,
    });

    return "failed";
  }

  // Temporary failure.
  if (alert.attemptCount >= MAX_ATTEMPTS) {
    await store.updateAlert(alert.id, {
      status: "failed",
      ambiguous: outcome.maybeAccepted,
      nextAttemptAt: null,
      errorCode: "retries_exhausted",
      errorMessage:
        `${outcome.message} (gave up after ${alert.attemptCount} attempts)`.slice(
          0,
          500,
        ),
    });

    return "failed";
  }

  const backoff =
    RETRY_BACKOFF_MS[
      Math.min(alert.attemptCount - 1, RETRY_BACKOFF_MS.length - 1)
    ];

  await store.updateAlert(alert.id, {
    status: "retry",
    ambiguous: outcome.maybeAccepted,
    nextAttemptAt: new Date(now.getTime() + backoff).toISOString(),
    errorCode: outcome.code,
    errorMessage: outcome.message,
  });

  return "retry";
}

/* -------------------------------------------------------------------------- */
/* Delivery status                                                            */
/* -------------------------------------------------------------------------- */

export async function reconcileDeliveries(
  { store, sms }: Deps,
  now: Date,
): Promise<number> {
  const inFlight = await store.listInFlight(
    new Date(now.getTime() - 48 * 60 * 60 * 1000),
  );

  let changed = 0;

  for (const alert of inFlight) {
    if (!alert.providerMessageId) continue;

    const state = await sms.getState(alert.providerMessageId);

    if (!state) continue;

    if (state.status === "delivered" && alert.status !== "delivered") {
      await store.updateAlert(alert.id, {
        status: "delivered",
        sentAt: state.sentAt,
        deliveredAt: state.deliveredAt ?? now.toISOString(),
        errorCode: null,
        errorMessage: null,
      });

      changed++;
    } else if (
      state.status === "sent" &&
      alert.status === "queued"
    ) {
      await store.updateAlert(alert.id, {
        status: "sent",
        sentAt: state.sentAt ?? now.toISOString(),
      });

      changed++;
    } else if (state.status === "failed") {
      await store.updateAlert(alert.id, {
        status: "failed",
        errorCode: state.errorCode ?? "provider_failed",
        errorMessage:
          state.errorMessage ??
          "TextBee reported that the message failed.",
      });

      changed++;
    }
  }

  return changed;
}

/* -------------------------------------------------------------------------- */
/* Main entry point                                                           */
/* -------------------------------------------------------------------------- */

export async function runEscalations(
  deps: Deps,
  now: Date = new Date(),
): Promise<RunSummary> {
  const { store } = deps;

  const summary: RunSummary = {
    evaluated: 0,
    attempted: 0,
    accepted: 0,
    cancelled: 0,
    retryScheduled: 0,
    failed: 0,
    duplicatesSkipped: 0,
    reconciled: 0,
  };

  const tally = (result: AttemptResult) => {
    summary.attempted++;

    if (result === "accepted") summary.accepted++;
    else if (result === "cancelled") summary.cancelled++;
    else if (result === "retry") summary.retryScheduled++;
    else summary.failed++;
  };

  // 1. Retries and abandoned attempts.
  const dueForRetry = await store.listDueForRetry(
    now,
    new Date(now.getTime() - STALE_PENDING_MS),
  );

  for (const alert of dueForRetry) {
    if (summary.attempted >= MAX_SENDS_PER_RUN) break;

    // A stale pending alert with no previous attempt timestamp has not
    // reached the SMS send step. Only reconcile when a prior attempt exists.
    const wasAmbiguous =
      alert.ambiguous ||
      (alert.status === "pending" && alert.lastAttemptAt !== null);

    /*
     * Preserve the original attempt timestamp BEFORE claiming the alert.
     * takeForAttempt will replace lastAttemptAt with now.
     */
    const previousAttemptAt = alert.lastAttemptAt;

    const owned = await store.takeForAttempt(alert, {
      status: "pending",
      attemptCount: alert.attemptCount + 1,
      lastAttemptAt: now.toISOString(),
      nextAttemptAt: null,
      ambiguous: true,
    });

    if (!owned) {
      summary.duplicatesSkipped++;
      continue;
    }

    tally(
      await attemptSend(
        deps,
        owned,
        wasAmbiguous,
        now,
        previousAttemptAt,
      ),
    );
  }

  // 2. New escalations.
  const enabled = (await store.listEnabledSettings()).filter(
    (settings) =>
      settings.enabled &&
      settings.contactPhone &&
      settings.consentConfirmedAt,
  );

  if (enabled.length) {
    const schedules = await store.listSchedules(
      enabled.map((settings) => settings.userId),
    );

    for (const settings of enabled) {
      const userSchedules = schedules.filter(
        (schedule) => schedule.userId === settings.userId,
      );

      for (const dose of findDueDoses(settings, userSchedules, now)) {
        if (summary.attempted >= MAX_SENDS_PER_RUN) break;

        summary.evaluated++;

        const scheduledIso = dose.scheduledTime.toISOString();

        const doseStatus = await store.getDoseStatus(
          settings.userId,
          dose.scheduleId,
          scheduledIso,
        );

        if (isHandled(doseStatus)) continue;

        const claimed = await store.claimAlert({
          userId: settings.userId,
          scheduleId: dose.scheduleId,
          medicineId: dose.medicineId,
          scheduledTime: scheduledIso,
          escalationDeadline: dose.escalationDeadline.toISOString(),
          contactPhone: settings.contactPhone!,
        });

        if (!claimed) {
          summary.duplicatesSkipped++;
          continue;
        }

        await store.updateAlert(claimed.id, {
          attemptCount: 1,
          lastAttemptAt: now.toISOString(),
          ambiguous: true,
        });

        tally(
          await attemptSend(
            deps,
            {
              ...claimed,
              attemptCount: 1,
              lastAttemptAt: now.toISOString(),
              ambiguous: true,
            },
            false,
            now,
          ),
        );
      }
    }
  }

  // 3. Delivery status for messages already accepted.
  summary.reconciled = await reconcileDeliveries(deps, now);

  return summary;
}
