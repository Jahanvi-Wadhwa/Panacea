"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Medicine = {
  id: string;
  name: string;
  expiry_date: string | null;
  deleted_at: string | null;
};

type Schedule = {
  id: string;
  dose: string;
  time: string;
  frequency: string;
  start_date: string;
  end_date: string | null;
  enabled: boolean;
};

const timeCountForFrequency = (frequency: string) => {
  switch (frequency) {
    case "Twice a day":
      return 2;
    case "Three times a day":
      return 3;
    case "Four times a day":
      return 4;
    default:
      return 1;
  }
};

function getLocalDateString() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

export default function MedicineSchedulePage() {
  const params = useParams<{ id: string }>();
  const medicineId = params.id;
  const router = useRouter();
  const supabase = createClient();

  const [medicine, setMedicine] = useState<Medicine | null>(null);
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [dose, setDose] = useState("");
  const [times, setTimes] = useState<string[]>([""]);
  const [frequency, setFrequency] = useState("Once a day");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError("");

      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        router.replace("/sign-in");
        return;
      }

      const { data: medicineData, error: medicineError } = await supabase
        .from("medicines")
        .select("id, name, expiry_date, deleted_at")
        .eq("id", medicineId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (medicineError || !medicineData) {
        setError("Unable to load this medicine.");
        setLoading(false);
        return;
      }

      setMedicine(medicineData);

      if (medicineData.deleted_at) {
        setError("This medicine has been removed. Its schedule cannot be changed.");
        setLoading(false);
        return;
      }

      const { data: scheduleRows, error: scheduleError } = await supabase
        .from("schedules")
        .select("id, dose, time, frequency, start_date, end_date, enabled")
        .eq("medicine_id", medicineId)
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      if (scheduleError) {
        setError("Unable to load the medication schedule.");
        setLoading(false);
        return;
      }

      const existing = (scheduleRows?.[0] as Schedule | undefined) ?? null;

      if (existing) {
        setSchedule(existing);
        setDose(existing.dose);
        setFrequency(existing.frequency);
        setStartDate(existing.start_date);
        setEndDate(existing.end_date ?? "");
        setEnabled(existing.enabled);

        const { data: scheduleTimeRows, error: scheduleTimesError } =
          await supabase
            .from("schedule_times")
            .select("id, time")
            .eq("schedule_id", existing.id)
            .order("time", { ascending: true });

        if (scheduleTimesError) {
          setError("Unable to load the medication times.");
          setLoading(false);
          return;
        }

        if (scheduleTimeRows && scheduleTimeRows.length > 0) {
          setTimes(scheduleTimeRows.map((row) => row.time.slice(0, 5)));
        } else {
          // Backward compatibility with older schedules.
          setTimes([existing.time.slice(0, 5)]);
        }
      } else {
        setSchedule(null);
        setStartDate(getLocalDateString());
        setTimes([""]);
      }

      setLoading(false);
    }

    void load();
  }, [medicineId, router, supabase]);

  function handleFrequencyChange(newFrequency: string) {
    const requiredCount = timeCountForFrequency(newFrequency);

    setFrequency(newFrequency);

    setTimes((currentTimes) => {
      if (currentTimes.length >= requiredCount) {
        return currentTimes.slice(0, requiredCount);
      }

      return [
        ...currentTimes,
        ...Array(requiredCount - currentTimes.length).fill(""),
      ];
    });
  }

  function updateTime(index: number, value: string) {
    setTimes((currentTimes) =>
      currentTimes.map((time, timeIndex) =>
        timeIndex === index ? value : time
      )
    );
  }

  async function updateMedicineStatus(userId: string) {
    if (!medicine) {
      throw new Error("Unable to verify this medicine.");
    }

    const { data: currentMedicine, error: medicineError } = await supabase
      .from("medicines")
      .select("expiry_date, deleted_at")
      .eq("id", medicineId)
      .eq("user_id", userId)
      .maybeSingle();

    if (medicineError) {
      throw medicineError;
    }

    if (!currentMedicine || currentMedicine.deleted_at) {
      throw new Error(
        "This medicine has been removed and its status cannot be changed."
      );
    }

    const { data: enabledSchedules, error: schedulesError } = await supabase
      .from("schedules")
      .select("id")
      .eq("medicine_id", medicineId)
      .eq("user_id", userId)
      .eq("enabled", true);

    if (schedulesError) {
      throw schedulesError;
    }

    // The expiry date remains valid throughout that calendar day.
    const isExpired =
      currentMedicine.expiry_date !== null &&
      currentMedicine.expiry_date < getLocalDateString();

    const hasEnabledSchedule = (enabledSchedules?.length ?? 0) > 0;

    const nextStatus =
      !isExpired && hasEnabledSchedule ? "active" : "inactive";

    const { data: updatedMedicine, error: updateError } = await supabase
      .from("medicines")
      .update({
        status: nextStatus,
        updated_at: new Date().toISOString(),
      })
      .eq("id", medicineId)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .select("id")
      .maybeSingle();

    if (updateError) {
      throw updateError;
    }

    if (!updatedMedicine) {
      throw new Error("Unable to update the medicine status.");
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (saving) return;

    setSaving(true);
    setError("");

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        router.replace("/sign-in");
        return;
      }

      if (!medicine) {
        throw new Error("Unable to verify this medicine.");
      }

      if (medicine.deleted_at) {
        throw new Error(
          "This medicine has been removed and its schedule cannot be changed."
        );
      }

      const requiredTimeCount = timeCountForFrequency(frequency);

      if (
        !dose.trim() ||
        !frequency ||
        !startDate ||
        times.length !== requiredTimeCount ||
        times.some((time) => !time)
      ) {
        throw new Error(
          "Please fill in the dose, all dose times, frequency, and start date."
        );
      }

      if (endDate && endDate < startDate) {
        throw new Error("End date cannot be before the start date.");
      }

      const payload = {
        medicine_id: medicineId,
        user_id: user.id,
        dose: dose.trim(),
        time: times[0],
        frequency,
        start_date: startDate,
        end_date: endDate || null,
        enabled,
      };

      let savedScheduleId = schedule?.id ?? null;

      if (schedule) {
        const { data, error: saveError } = await supabase
          .from("schedules")
          .update(payload)
          .eq("id", schedule.id)
          .eq("medicine_id", medicineId)
          .eq("user_id", user.id)
          .select("id")
          .single();

        if (saveError) {
          throw saveError;
        }

        savedScheduleId = data.id;
      } else {
        const { data, error: saveError } = await supabase
          .from("schedules")
          .insert(payload)
          .select("id")
          .single();

        if (saveError) {
          if (saveError.code === "23505") {
            throw new Error(
              "This medicine already has a schedule. Please edit the existing schedule instead of creating another one."
            );
          }

          throw saveError;
        }

        savedScheduleId = data.id;
      }

      if (!savedScheduleId) {
        throw new Error("The schedule could not be saved.");
      }

      const { error: deleteTimesError } = await supabase
        .from("schedule_times")
        .delete()
        .eq("schedule_id", savedScheduleId);

      if (deleteTimesError) {
        throw deleteTimesError;
      }

      const { error: insertTimesError } = await supabase
        .from("schedule_times")
        .insert(
          times.map((time) => ({
            schedule_id: savedScheduleId,
            time,
          }))
        );

      if (insertTimesError) {
        throw insertTimesError;
      }

      // Recalculate status from every enabled schedule, not just this checkbox.
      await updateMedicineStatus(user.id);

      router.push(`/medicines/${medicineId}`);
      router.refresh();
    } catch (err) {
      console.error("Error saving medicine schedule:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to save the schedule. Please try again."
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-[#f7f5f0] px-6 py-10 text-[#252525]">
        <div className="mx-auto max-w-2xl">
          <p className="text-sm text-[#77746d]">Loading schedule...</p>
        </div>
      </main>
    );
  }

  if (!medicine || medicine.deleted_at) {
    return (
      <main className="min-h-screen bg-[#f7f5f0] px-6 py-10 text-[#252525]">
        <div className="mx-auto max-w-2xl">
          <p className="text-sm text-red-700" role="alert">
            {error || "Medicine not found or removed."}
          </p>

          <Link
            href="/medicines"
            className="mt-5 inline-block text-sm text-[#68705f] underline"
          >
            Back to medicines
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f7f5f0] px-6 py-10 text-[#252525]">
      <div className="mx-auto max-w-2xl">
        <Link
          href={`/medicines/${medicineId}`}
          className="text-sm text-[#68705f] underline underline-offset-4"
        >
          ← Back to medicine
        </Link>

        <header className="mt-8">
          <p className="mb-2 text-sm font-medium text-[#68705f]">PANACEA</p>
          <h1 className="text-4xl font-semibold tracking-tight">
            {schedule ? "Edit schedule" : "Create schedule"}
          </h1>
          <p className="mt-2 text-[#55534e]">{medicine.name}</p>
        </header>

        <form
          onSubmit={handleSubmit}
          className="mt-8 rounded-2xl border border-[#dedbd3] bg-white p-6"
        >
          <div>
            <label className="text-sm font-medium" htmlFor="dose">
              Dose
            </label>
            <input
              id="dose"
              value={dose}
              onChange={(event) => setDose(event.target.value)}
              placeholder="e.g. 1 tablet"
              disabled={saving}
              className="mt-2 min-h-11 w-full border border-[#d8d5ce] bg-white px-3 text-sm outline-none focus:border-[#8c9180] disabled:opacity-60"
            />
          </div>

          <div className="mt-5">
            <label className="text-sm font-medium" htmlFor="frequency">
              Frequency
            </label>
            <select
              id="frequency"
              value={frequency}
              disabled={saving}
              onChange={(event) =>
                handleFrequencyChange(event.target.value)
              }
              className="mt-2 min-h-11 w-full border border-[#d8d5ce] bg-white px-3 text-sm outline-none focus:border-[#8c9180] disabled:opacity-60"
            >
              <option>Once a day</option>
              <option>Twice a day</option>
              <option>Three times a day</option>
              <option>Four times a day</option>
              <option>Every morning</option>
              <option>Every evening</option>
              <option>As prescribed</option>
            </select>
          </div>

          <div className="mt-5">
            <p className="text-sm font-medium">Dose time</p>
            <div className="mt-2 space-y-3">
              {times.map((time, index) => (
                <div key={index}>
                  <label
                    className="mb-1 block text-xs text-[#77746d]"
                    htmlFor={`time-${index}`}
                  >
                    {times.length > 1 ? `Dose ${index + 1}` : "Time"}
                  </label>
                  <input
                    id={`time-${index}`}
                    type="time"
                    value={time}
                    disabled={saving}
                    onChange={(event) =>
                      updateTime(index, event.target.value)
                    }
                    className="min-h-11 w-full border border-[#d8d5ce] bg-white px-3 text-sm outline-none focus:border-[#8c9180] disabled:opacity-60"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <div>
              <label className="text-sm font-medium" htmlFor="startDate">
                Start date
              </label>
              <input
                id="startDate"
                type="date"
                value={startDate}
                disabled={saving}
                onChange={(event) => setStartDate(event.target.value)}
                className="mt-2 min-h-11 w-full border border-[#d8d5ce] bg-white px-3 text-sm outline-none focus:border-[#8c9180] disabled:opacity-60"
              />
            </div>

            <div>
              <label className="text-sm font-medium" htmlFor="endDate">
                End date
              </label>
              <input
                id="endDate"
                type="date"
                value={endDate}
                min={startDate || undefined}
                disabled={saving}
                onChange={(event) => setEndDate(event.target.value)}
                className="mt-2 min-h-11 w-full border border-[#d8d5ce] bg-white px-3 text-sm outline-none focus:border-[#8c9180] disabled:opacity-60"
              />
            </div>
          </div>

          <label className="mt-5 flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={enabled}
              disabled={saving}
              onChange={(event) => setEnabled(event.target.checked)}
            />
            Schedule is active
          </label>

          {error && (
            <p className="mt-5 text-sm text-red-700" role="alert">
              {error}
            </p>
          )}

          <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Link
              href={`/medicines/${medicineId}`}
              className="inline-flex min-h-11 items-center justify-center border border-[#d8d5ce] px-5 text-sm font-medium"
            >
              Cancel
            </Link>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-11 items-center justify-center bg-[#30342d] px-5 text-sm font-medium text-white transition hover:bg-[#252820] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving
                ? "Saving..."
                : schedule
                  ? "Save changes"
                  : "Create schedule"}
            </button>
          </div>
        </form>

        <p className="mt-6 text-xs leading-5 text-[#77746d]">
          Panacea stores your schedule to manage medication reminders. Always
          follow the dose and timing prescribed by your healthcare professional.
        </p>
      </div>
    </main>
  );
}