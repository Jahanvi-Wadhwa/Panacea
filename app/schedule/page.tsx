"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Medicine = {
  id: string;
  name: string;
  strength: string | null;
};

type Schedule = {
  id: string;
  medicine_id: string;
  dose: string;
  frequency: string;
  start_date: string;
  end_date: string | null;
  enabled: boolean;
  medicines: Medicine | null;
  schedule_times: { id: string; time: string }[];
};

function formatDate(value: string) {
  return new Date(`${value}T12:00:00`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

function formatTime(value: string) {
  const [hours, minutes] = value.slice(0, 5).split(":").map(Number);
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);

  return date.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

export default function SchedulePage() {
  const router = useRouter();
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadSchedules() {
      setLoading(true);
      setError("");

      try {
        const supabase = createClient();

        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError) throw authError;

        if (!user) {
          router.replace("/sign-in");
          return;
        }

        const { data, error: queryError } = await supabase
          .from("schedules")
          .select(
            "id, medicine_id, dose, frequency, start_date, end_date, enabled, medicines(id, name, strength), schedule_times(id, time)"
          )
          .eq("user_id", user.id)
          .order("created_at", { ascending: false });

        if (queryError) throw queryError;

        if (!cancelled) {
          setSchedules((data ?? []) as unknown as Schedule[]);
        }
      } catch {
        if (!cancelled) {
          setError(
            "We couldn't load your schedules. Please refresh and try again."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadSchedules();

    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-5xl px-6 py-10 lg:px-10 lg:py-12">
        <Link
          href="/dashboard"
          className="text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          ← Back to dashboard
        </Link>

        <header className="mb-8 mt-7">
          <p className="mb-2 text-sm font-medium text-muted-foreground">
            PANACEA · YOUR MEDICATION PLAN
          </p>

          <h1 className="font-serif text-4xl font-normal tracking-tight sm:text-5xl">
            Schedule
          </h1>

          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">
            Review your medication times and manage when each schedule is
            active.
          </p>
        </header>

        {error && (
          <div
            role="alert"
            className="mb-6 border border-red-300 bg-red-50 p-4 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        {loading ? (
          <div className="border bg-card p-8 text-sm text-muted-foreground">
            Loading your schedules...
          </div>
        ) : schedules.length === 0 ? (
          <section className="border bg-card px-6 py-14 text-center">
            <h2 className="font-serif text-2xl">No schedules yet</h2>

            <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">
              Add a medicine and create a schedule to see your medication
              plan here.
            </p>

            <Link
              href="/medicines"
              className="mt-6 inline-flex min-h-11 items-center justify-center bg-foreground px-5 text-sm font-medium text-background hover:opacity-90"
            >
              View medicines
            </Link>
          </section>
        ) : (
          <div className="space-y-4">
            {schedules.map((schedule) => {
              const medicine = schedule.medicines;

              const times = (schedule.schedule_times ?? [])
                .slice()
                .sort((a, b) => a.time.localeCompare(b.time));

              return (
                <article
                  key={schedule.id}
                  className="border bg-card p-5 sm:p-6"
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-3">
                        <h2 className="text-lg font-medium">
                          {medicine?.name ?? "Medicine"}
                        </h2>

                        <span
                          className={`border px-2.5 py-1 text-xs ${
                            schedule.enabled
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                              : "border-stone-200 bg-stone-100 text-stone-600"
                          }`}
                        >
                          {schedule.enabled ? "Active" : "Inactive"}
                        </span>
                      </div>

                      {medicine?.strength && (
                        <p className="mt-1 text-sm text-muted-foreground">
                          {medicine.strength}
                        </p>
                      )}

                      <p className="mt-4 text-sm">
                        <span className="text-muted-foreground">
                          Dose:{" "}
                        </span>
                        {schedule.dose}
                      </p>

                      <p className="mt-2 text-sm">
                        <span className="text-muted-foreground">
                          Frequency:{" "}
                        </span>
                        {schedule.frequency}
                      </p>

                      <div className="mt-4">
                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          Scheduled times
                        </p>

                        {times.length > 0 ? (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {times.map((time) => (
                              <span
                                key={time.id}
                                className="border bg-background px-3 py-1.5 text-sm"
                              >
                                {formatTime(time.time)}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="mt-2 text-sm text-muted-foreground">
                            No dose times added.
                          </p>
                        )}
                      </div>

                      <div className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
                        <p>
                          <span className="text-muted-foreground">
                            Starts:{" "}
                          </span>
                          {formatDate(schedule.start_date)}
                        </p>

                        <p>
                          <span className="text-muted-foreground">
                            Ends:{" "}
                          </span>
                          {schedule.end_date
                            ? formatDate(schedule.end_date)
                            : "No end date set"}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0">
                      <Link
                        href={`/medicines/${schedule.medicine_id}/schedule`}
                        className="inline-flex min-h-10 items-center justify-center border border-border px-4 text-sm font-medium hover:bg-muted"
                      >
                        Edit schedule
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <p className="mt-8 border-l-2 px-4 py-3 text-xs leading-5 text-muted-foreground">
          Follow the dose and timing prescribed by your healthcare
          professional. Schedule dates are separate from the medicine&apos;s
          expiry date.
        </p>
      </div>
    </main>
  );
}