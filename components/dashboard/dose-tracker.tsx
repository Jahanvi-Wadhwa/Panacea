
"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type DoseTrackerProps = {
  scheduleId: string;
  scheduledTime: string;
  scheduledTimestamp: string;
};

type DoseStatus = "scheduled" | "taken" | "missed";

export function DoseTracker({
  scheduleId,
  scheduledTime,
  scheduledTimestamp,
}: DoseTrackerProps) {
  const [now, setNow] = useState(() => new Date());
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<DoseStatus>("scheduled");
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState("");
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);

  const scheduledDate = new Date(scheduledTimestamp);
  const isUpcoming = now < scheduledDate;
  const minutesPastDue =
    (now.getTime() - scheduledDate.getTime()) / 60000;

  const loadDoseStatus = useCallback(async () => {
    setChecking(true);
    setError("");

    try {
      const supabase = createClient();
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        throw new Error("Please sign in again to view dose status.");
      }

      const { data, error: fetchError } = await supabase
        .from("dose_logs")
        .select("status")
        .eq("schedule_id", scheduleId)
        .eq("user_id", user.id)
        .eq("scheduled_time", scheduledTimestamp)
        .maybeSingle();

      if (fetchError) throw new Error(fetchError.message);

      if (data?.status === "taken") {
        setStatus("taken");
      } else if (data?.status === "missed") {
        setStatus("missed");
      } else {
        setStatus("scheduled");
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Couldn't load dose status."
      );
    } finally {
      setChecking(false);
    }
  }, [scheduleId, scheduledTimestamp]);

  useEffect(() => {
    void loadDoseStatus();

    const clock = window.setInterval(() => setNow(new Date()), 15000);

    return () => window.clearInterval(clock);
  }, [loadDoseStatus]);

  useEffect(() => {
    setNotificationsEnabled(
      typeof Notification !== "undefined" &&
        Notification.permission === "granted"
    );
  }, []);

  useEffect(() => {
    if (
      !notificationsEnabled ||
      checking ||
      status === "taken" ||
      isUpcoming ||
      typeof Notification === "undefined"
    ) {
      return;
    }

    const notificationKey = `panacea-dose-${scheduleId}-${scheduledTimestamp}`;

    if (window.localStorage.getItem(notificationKey)) return;

    const notification = new Notification("Panacea dose reminder", {
      body: `Your scheduled dose at ${scheduledTime.slice(0, 5)} is due. Open Panacea to record it.`,
      tag: notificationKey,
    });

    notification.onclick = () => {
      window.focus();
      notification.close();
    };

    window.localStorage.setItem(notificationKey, "sent");
  }, [
    notificationsEnabled,
    checking,
    status,
    isUpcoming,
    scheduleId,
    scheduledTimestamp,
    scheduledTime,
  ]);

  async function enableNotifications() {
    setError("");

    if (!("Notification" in window)) {
      setError("This browser does not support notifications.");
      return;
    }

    try {
      const permission = await Notification.requestPermission();

      setNotificationsEnabled(permission === "granted");

      if (permission !== "granted") {
        setError("Notifications weren't enabled. You can change this in your browser settings.");
      }
    } catch {
      setError("Couldn't enable browser notifications.");
    }
  }

  async function markAsTaken() {
    if (new Date() < scheduledDate) {
      setNow(new Date());
      return;
    }

    setLoading(true);
    setError("");

    try {
      const supabase = createClient();
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        throw new Error("Please sign in again to record this dose.");
      }

      const { error: saveError } = await supabase
        .from("dose_logs")
        .upsert(
          {
            schedule_id: scheduleId,
            user_id: user.id,
            scheduled_time: scheduledTimestamp,
            status: "taken",
            taken_at: new Date().toISOString(),
          },
          { onConflict: "schedule_id,scheduled_time" }
        );

      if (saveError) throw new Error(saveError.message);

      setStatus("taken");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "We couldn't record this dose. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  async function undoDose() {
    const confirmed = window.confirm(
      "Undo this dose record? This will remove the 'taken' status."
    );

    if (!confirmed) return;

    setLoading(true);
    setError("");

    try {
      const supabase = createClient();
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        throw new Error("Please sign in again to update dose status.");
      }

      const { error: updateError } = await supabase
        .from("dose_logs")
        .update({
          status: minutesPastDue >= 120 ? "missed" : "scheduled",
          taken_at: null,
        })
        .eq("schedule_id", scheduleId)
        .eq("user_id", user.id)
        .eq("scheduled_time", scheduledTimestamp)
        .eq("status", "taken");

      if (updateError) throw new Error(updateError.message);

      setStatus(minutesPastDue >= 120 ? "missed" : "scheduled");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "We couldn't undo this dose. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      {status === "taken" ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-medium">Dose recorded</span>
          <button
            type="button"
            onClick={undoDose}
            disabled={loading || checking}
            className="border px-3 py-2 text-sm transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Updating..." : "Undo"}
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <button
            type="button"
            onClick={markAsTaken}
            disabled={loading || checking || isUpcoming}
            className="border px-4 py-2 text-sm font-medium transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
          >
            {checking
              ? "Checking..."
              : loading
                ? "Saving..."
                : isUpcoming
                  ? "Upcoming"
                  : "I've Taken It"}
          </button>

          {!checking && !isUpcoming && (
            <p
              className={`text-sm ${
                status === "missed" || minutesPastDue >= 120
                  ? "text-amber-700"
                  : "text-orange-700"
              }`}
              role="status"
            >
              {status === "missed" || minutesPastDue >= 120
                ? "This dose is marked as missed."
                : "Your dose is due. Record it after taking it."}
            </p>
          )}
        </div>
      )}

      {isUpcoming && !checking && status !== "taken" && (
        <p className="mt-2 text-xs text-muted-foreground">
          Scheduled for{" "}
          {scheduledDate.toLocaleTimeString("en-IN", {
            hour: "numeric",
            minute: "2-digit",
            timeZone: "Asia/Kolkata",
          })}{" "}
          IST
        </p>
      )}

      {!notificationsEnabled && (
        <button
          type="button"
          onClick={enableNotifications}
          className="mt-3 block text-left text-xs underline underline-offset-4 text-muted-foreground hover:text-foreground"
        >
          Enable browser notifications
        </button>
      )}

      {error && (
        <p role="alert" className="mt-2 max-w-xs text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}