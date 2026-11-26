import { createAdminClient } from "@/lib/supabase/admin";

import type {
  AlertPatch,
  AlertRow,
  EscalationStore,
  MedicineEligibility,
  ScheduleInfo,
  Settings,
} from "./processor";

type Admin = ReturnType<typeof createAdminClient>;

type SettingsDb = {
  user_id: string;
  enabled: boolean;
  contact_name: string | null;
  contact_phone: string | null;
  escalation_delay_minutes: number;
  timezone: string;
  enabled_at: string | null;
  consent_confirmed_at: string | null;
};

type AlertDb = {
  id: string;
  user_id: string;
  schedule_id: string;
  medicine_id: string | null;
  scheduled_time: string;
  escalation_deadline: string;
  contact_phone: string;
  status: AlertRow["status"];
  attempt_count: number;
  last_attempt_at: string | null;
  next_attempt_at: string | null;
  ambiguous: boolean;
  provider_message_id: string | null;
  updated_at: string;
};

const ALERT_COLUMNS =
  "id, user_id, schedule_id, medicine_id, scheduled_time, escalation_deadline, contact_phone, status, attempt_count, last_attempt_at, next_attempt_at, ambiguous, provider_message_id, updated_at";

const SETTINGS_COLUMNS =
  "user_id, enabled, contact_name, contact_phone, escalation_delay_minutes, timezone, enabled_at, consent_confirmed_at";

function toSettings(row: SettingsDb): Settings {
  return {
    userId: row.user_id,
    enabled: row.enabled,
    contactName: row.contact_name,
    contactPhone: row.contact_phone,
    delayMinutes: row.escalation_delay_minutes,
    timezone: row.timezone,
    enabledAt: row.enabled_at,
    consentConfirmedAt: row.consent_confirmed_at,
  };
}

function toAlert(row: AlertDb): AlertRow {
  return {
    id: row.id,
    userId: row.user_id,
    scheduleId: row.schedule_id,
    medicineId: row.medicine_id,
    scheduledTime: row.scheduled_time,
    escalationDeadline: row.escalation_deadline,
    contactPhone: row.contact_phone,
    status: row.status,
    attemptCount: row.attempt_count,
    lastAttemptAt: row.last_attempt_at,
    nextAttemptAt: row.next_attempt_at,
    ambiguous: row.ambiguous,
    providerMessageId: row.provider_message_id,
    updatedAt: row.updated_at,
  };
}

function toColumns(patch: AlertPatch): Record<string, unknown> {
  const map: Record<keyof AlertPatch, string> = {
    status: "status",
    contactPhone: "contact_phone",
    attemptCount: "attempt_count",
    lastAttemptAt: "last_attempt_at",
    nextAttemptAt: "next_attempt_at",
    ambiguous: "ambiguous",
    providerMessageId: "provider_message_id",
    sentAt: "sent_at",
    deliveredAt: "delivered_at",
    errorCode: "error_code",
    errorMessage: "error_message",
  };

  const columns: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) {
      columns[map[key as keyof AlertPatch]] = value;
    }
  }

  return columns;
}

function fail(action: string, error: { message: string }): never {
  // Messages from Supabase do not contain credentials; still keep the log terse.
  console.error(`Reliable Contact: ${action} failed:`, error.message);
  throw new Error(`Reliable Contact: ${action} failed.`);
}

export function createSupabaseStore(
  admin: Admin = createAdminClient(),
): EscalationStore {
  return {
    async listEnabledSettings() {
      const { data, error } = await admin
        .from("reliable_contact_settings")
        .select(SETTINGS_COLUMNS)
        .eq("enabled", true);

      if (error) fail("loading settings", error);

      return ((data ?? []) as SettingsDb[]).map(toSettings);
    },

    async getSettings(userId) {
      const { data, error } = await admin
        .from("reliable_contact_settings")
        .select(SETTINGS_COLUMNS)
        .eq("user_id", userId)
        .maybeSingle();

      if (error) fail("loading settings", error);

      return data ? toSettings(data as SettingsDb) : null;
    },

    async listSchedules(userIds) {
      if (!userIds.length) return [];

      const { data, error } = await admin
        .from("schedules")
        .select(
          "id, user_id, medicine_id, start_date, end_date, enabled, medicines(name, status), schedule_times(time)",
        )
        .in("user_id", userIds)
        .eq("enabled", true);

      if (error) fail("loading schedules", error);

      type Row = {
        id: string;
        user_id: string;
        medicine_id: string;
        start_date: string;
        end_date: string | null;
        medicines:
          | { name: string; status: string }
          | { name: string; status: string }[]
          | null;
        schedule_times: { time: string }[] | null;
      };

      const schedules: ScheduleInfo[] = [];

      for (const row of (data ?? []) as unknown as Row[]) {
        const medicine = Array.isArray(row.medicines)
          ? row.medicines[0]
          : row.medicines;

        // Only active medicines are included in escalation processing.
        if (!medicine || medicine.status !== "active") continue;

        schedules.push({
          id: row.id,
          userId: row.user_id,
          medicineId: row.medicine_id,
          medicineName: medicine.name,
          startDate: row.start_date,
          endDate: row.end_date,
          times: (row.schedule_times ?? []).map((item) => item.time),
        });
      }

      return schedules;
    },

    async getDoseStatus(userId, scheduleId, scheduledTime) {
      const { data, error } = await admin
        .from("dose_logs")
        .select("status")
        .eq("user_id", userId)
        .eq("schedule_id", scheduleId)
        .eq("scheduled_time", scheduledTime)
        .maybeSingle();

      if (error) fail("checking dose status", error);

      return (data as { status: string } | null)?.status ?? null;
    },

    async getUserName(userId) {
      const { data: profile } = await admin
        .from("profiles")
        .select("full_name")
        .eq("id", userId)
        .maybeSingle();

      const fromProfile = (
        profile as { full_name?: string | null } | null
      )?.full_name?.trim();

      if (fromProfile) return fromProfile;

      const { data } = await admin.auth.admin.getUserById(userId);
      const meta = data?.user?.user_metadata as
        | { full_name?: string; name?: string }
        | undefined;

      return meta?.full_name?.trim() || meta?.name?.trim() || null;
    },

    async getMedicineEligibility(
      medicineId: string | null,
    ): Promise<MedicineEligibility | null> {
      if (!medicineId) return null;

      const { data, error } = await admin
        .from("medicines")
        .select("status, expiry_date, deleted_at")
        .eq("id", medicineId)
        .maybeSingle();

      if (error) fail("checking medicine eligibility", error);

      if (!data) return null;

      const medicine = data as {
        status: string;
        expiry_date: string | null;
        deleted_at: string | null;
      };

      return {
        status: medicine.status,
        expiryDate: medicine.expiry_date,
        deletedAt: medicine.deleted_at,
      };
    },

    async getMedicineName(medicineId) {
      if (!medicineId) return null;

      const { data } = await admin
        .from("medicines")
        .select("name")
        .eq("id", medicineId)
        .maybeSingle();

      return (data as { name: string } | null)?.name ?? null;
    },

    async claimAlert(input) {
      const { data, error } = await admin
        .from("reliable_contact_alerts")
        .insert({
          user_id: input.userId,
          schedule_id: input.scheduleId,
          medicine_id: input.medicineId,
          scheduled_time: input.scheduledTime,
          escalation_deadline: input.escalationDeadline,
          contact_phone: input.contactPhone,
          status: "pending",
        })
        .select(ALERT_COLUMNS)
        .single();

      if (error) {
        // 23505 = unique_violation: this dose was already claimed.
        if (error.code === "23505") return null;
        fail("claiming alert", error);
      }

      return toAlert(data as AlertDb);
    },

    async takeForAttempt(alert, patch) {
      const { data, error } = await admin
        .from("reliable_contact_alerts")
        .update(toColumns(patch))
        .eq("id", alert.id)
        // Only succeeds if nobody else changed the row since we read it.
        .eq("status", alert.status)
        .eq("updated_at", alert.updatedAt)
        .select(ALERT_COLUMNS)
        .maybeSingle();

      if (error) fail("taking alert", error);

      return data ? toAlert(data as AlertDb) : null;
    },

    async updateAlert(id, patch) {
      const { error } = await admin
        .from("reliable_contact_alerts")
        .update(toColumns(patch))
        .eq("id", id);

      if (error) fail("updating alert", error);
    },

    async listDueForRetry(now, staleBefore) {
      const [retries, stale] = await Promise.all([
        admin
          .from("reliable_contact_alerts")
          .select(ALERT_COLUMNS)
          .eq("status", "retry")
          .lte("next_attempt_at", now.toISOString())
          .limit(50),
        admin
          .from("reliable_contact_alerts")
          .select(ALERT_COLUMNS)
          .eq("status", "pending")
          .lt("updated_at", staleBefore.toISOString())
          .limit(50),
      ]);

      if (retries.error) fail("loading retries", retries.error);
      if (stale.error) fail("loading stale alerts", stale.error);

      return [...(retries.data ?? []), ...(stale.data ?? [])].map((row) =>
        toAlert(row as AlertDb),
      );
    },

    async listInFlight(since) {
      const { data, error } = await admin
        .from("reliable_contact_alerts")
        .select(ALERT_COLUMNS)
        .in("status", ["queued", "sent"])
        .not("provider_message_id", "is", null)
        .gte("created_at", since.toISOString())
        .limit(100);

      if (error) fail("loading in-flight alerts", error);

      return ((data ?? []) as AlertDb[]).map(toAlert);
    },
  };
}