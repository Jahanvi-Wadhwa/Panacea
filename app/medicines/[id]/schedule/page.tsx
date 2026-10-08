"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Medicine = {
  id: string;
  name: string;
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

export default function MedicineSchedulePage() {
  const params = useParams<{ id: string }>();
  const medicineId = params.id;
  const router = useRouter();
  const supabase = createClient();

  const [medicine, setMedicine] = useState<Medicine | null>(null);
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [dose, setDose] = useState("");
  const [time, setTime] = useState("");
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
      } = await supabase.auth.getUser();

      if (!user) {
        router.replace("/sign-in");
        return;
      }

      const { data: medicineData, error: medicineError } = await supabase
        .from("medicines")
        .select("id, name")
        .eq("id", medicineId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (medicineError || !medicineData) {
        setError("Unable to load this medicine.");
        setLoading(false);
        return;
      }

      setMedicine(medicineData);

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
        setTime(existing.time.slice(0, 5));
        setFrequency(existing.frequency);
        setStartDate(existing.start_date);
        setEndDate(existing.end_date ?? "");
        setEnabled(existing.enabled);
      } else {
        setSchedule(null);
        setStartDate(new Date().toISOString().slice(0, 10));
      }

      setLoading(false);
    }

    void load();
  }, [medicineId, router, supabase]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      router.replace("/sign-in");
      return;
    }

    if (!dose.trim() || !time || !frequency || !startDate) {
      setError("Please fill in dose, time, frequency, and start date.");
      setSaving(false);
      return;
    }

    if (endDate && endDate < startDate) {
      setError("End date cannot be before the start date.");
      setSaving(false);
      return;
    }

    const payload = {
      medicine_id: medicineId,
      user_id: user.id,
      dose: dose.trim(),
      time,
      frequency,
      start_date: startDate,
      end_date: endDate || null,
      enabled,
    };

    let saveError = null;

    if (schedule) {
      const result = await supabase
        .from("schedules")
        .update(payload)
        .eq("id", schedule.id)
        .eq("medicine_id", medicineId)
        .eq("user_id", user.id);

      saveError = result.error;
    } else {
      const result = await supabase.from("schedules").insert(payload);
      saveError = result.error;
    }

    if (saveError) {
      setError(
        saveError.code === "23505"
          ? "This medicine already has a schedule. Please edit the existing schedule instead of creating another one."
          : "Unable to save the schedule. Please try again."
      );
      setSaving(false);
      return;
    }

    router.push(`/medicines/${medicineId}`);
    router.refresh();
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

  if (!medicine) {
    return (
      <main className="min-h-screen bg-[#f7f5f0] px-6 py-10 text-[#252525]">
        <div className="mx-auto max-w-2xl">
          <p className="text-sm text-red-700">{error || "Medicine not found."}</p>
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
          <p className="mt-2 text-[#55534e]">
            {medicine.name}
          </p>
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
              className="mt-2 min-h-11 w-full border border-[#d8d5ce] bg-white px-3 text-sm outline-none focus:border-[#8c9180]"
            />
          </div>

          <div className="mt-5">
            <label className="text-sm font-medium" htmlFor="time">
              Dose time
            </label>
            <input
              id="time"
              type="time"
              value={time}
              onChange={(event) => setTime(event.target.value)}
              className="mt-2 min-h-11 w-full border border-[#d8d5ce] bg-white px-3 text-sm outline-none focus:border-[#8c9180]"
            />
          </div>

          <div className="mt-5">
            <label className="text-sm font-medium" htmlFor="frequency">
              Frequency
            </label>
            <select
              id="frequency"
              value={frequency}
              onChange={(event) => setFrequency(event.target.value)}
              className="mt-2 min-h-11 w-full border border-[#d8d5ce] bg-white px-3 text-sm outline-none focus:border-[#8c9180]"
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

          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <div>
              <label className="text-sm font-medium" htmlFor="startDate">
                Start date
              </label>
              <input
                id="startDate"
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
                className="mt-2 min-h-11 w-full border border-[#d8d5ce] bg-white px-3 text-sm outline-none focus:border-[#8c9180]"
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
                onChange={(event) => setEndDate(event.target.value)}
                className="mt-2 min-h-11 w-full border border-[#d8d5ce] bg-white px-3 text-sm outline-none focus:border-[#8c9180]"
              />
            </div>
          </div>

          <label className="mt-5 flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={enabled}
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
