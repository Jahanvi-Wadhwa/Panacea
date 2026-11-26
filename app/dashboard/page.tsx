import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  CalendarDays,
  Check,
  Clock3,
  Pill,
  Plus,
} from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { DoseTracker } from "@/components/dashboard/dose-tracker";
import { MissedDoseSync } from "@/components/dashboard/missed-dose-sync";
import { WorkspaceSidebar } from "@/components/dashboard/workspace-sidebar";
import { PushNotificationSettings } from "@/components/notifications/push-notification-settings";
import { LogoutButton } from "@/components/auth/logout-button";
import { createClient } from "@/lib/supabase/server";

type Medicine = {
  id: string;
  name: string;
  strength: string | null;
  dosage: string | null;
  expiry_date: string | null;
  deleted_at: string | null;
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

type DoseLog = {
  id: string;
  schedule_id: string;
  scheduled_time: string;
  status: string;
  taken_at: string | null;
};

function getIndiaDateString(date: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function getIndiaScheduledTimestamp(date: string, time: string) {
  return new Date(`${date}T${time.slice(0, 5)}:00+05:30`).toISOString();
}

function formatTime(value: string) {
  const [hours, minutes] = value.slice(0, 5).split(":").map(Number);
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);

  return date.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  });
}

function formatClockTime(value: string) {
  const [hours, minutes] = value.slice(0, 5).split(":").map(Number);
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);

  return date.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  });
}

function formatDate(date: string) {
  return new Date(`${date}T12:00:00+05:30`).toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Asia/Kolkata",
  });
}

function getGreeting(date: Date) {
  const hour = Number(
    new Intl.DateTimeFormat("en-IN", {
      hour: "numeric",
      hour12: false,
      timeZone: "Asia/Kolkata",
    }).format(date),
  );

  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function daysUntil(date: string, today: string) {
  const expiry = new Date(`${date}T12:00:00+05:30`).getTime();
  const current = new Date(`${today}T12:00:00+05:30`).getTime();

  return Math.round((expiry - current) / 86_400_000);
}

export default async function DashboardPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/sign-in");

  const now = new Date();
  const today = getIndiaDateString(now);

  const fiveDaysFromNow = new Date(`${today}T12:00:00+05:30`);
  fiveDaysFromNow.setUTCDate(fiveDaysFromNow.getUTCDate() + 5);

  const expiryLimit = getIndiaDateString(fiveDaysFromNow);

  const [
    { data: profile },
    { data: medicinesData, error: medicinesError },
    { data: schedulesData, error: schedulesError },
    { data: doseLogsData, error: doseLogsError },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("full_name, email")
      .eq("id", user.id)
      .maybeSingle(),

    supabase
      .from("medicines")
      .select("id, name, strength, dosage, expiry_date, deleted_at")
      .eq("user_id", user.id)
      .eq("status", "active")
      .is("deleted_at", null)
      .order("name"),

    supabase
      .from("schedules")
      .select(
        "id, medicine_id, dose, frequency, start_date, end_date, enabled, medicines(id, name, strength, dosage, expiry_date, deleted_at), schedule_times(id, time)",
      )
      .eq("user_id", user.id)
      .eq("enabled", true)
      .lte("start_date", today)
      .order("created_at", { ascending: false }),

    supabase
      .from("dose_logs")
      .select("id, schedule_id, scheduled_time, status, taken_at")
      .eq("user_id", user.id)
      .order("scheduled_time", { ascending: false }),
  ]);

  const displayName =
    profile?.full_name?.trim() ||
    user.user_metadata?.full_name?.trim() ||
    user.user_metadata?.name?.trim() ||
    "there";

  const firstName = displayName.split(/\s+/)[0];
  const displayEmail = profile?.email || user.email || "your account";

  const medicines = (medicinesData ?? []) as Medicine[];
  const doseLogs = (doseLogsData ?? []) as DoseLog[];

  // Only include schedules belonging to non-deleted, non-expired medicines.
  const activeSchedules = ((schedulesData ?? []) as unknown as Schedule[])
  .filter((schedule) => !schedule.end_date || schedule.end_date >= today)
  .filter((schedule) => {
    const medicine = schedule.medicines;

    if (!medicine) return false;

    return (
      Boolean(medicine.id) &&
      !medicine.deleted_at &&
      (!medicine.expiry_date || medicine.expiry_date >= today)
    );
  });

  const todayDoses = activeSchedules
    .flatMap((schedule) => {
      const times = schedule.schedule_times ?? [];

      return times.map((item) => {
        const scheduledTimestamp = getIndiaScheduledTimestamp(
          today,
          item.time,
        );

        const scheduledMilliseconds = new Date(scheduledTimestamp).getTime();

        const log = doseLogs.find(
          (entry) =>
            entry.schedule_id === schedule.id &&
            new Date(entry.scheduled_time).getTime() === scheduledMilliseconds,
        );

        const scheduledDate = new Date(scheduledTimestamp);
        const minutesPastDue = (now.getTime() - scheduledDate.getTime()) / 60000;

        let status: "Taken" | "Upcoming" | "Due" | "Missed";

        if (log?.status === "taken") {
          status = "Taken";
        } else if (log?.status === "skipped" || log?.status === "missed") {
          status = "Missed";
        } else if (scheduledDate.getTime() > now.getTime()) {
          status = "Upcoming";
        } else if (minutesPastDue < 120) {
          status = "Due";
        } else {
          status = "Missed";
        }

        return {
          scheduleId: schedule.id,
          medicineId: schedule.medicine_id,
          medicineName: schedule.medicines!.name,
          strength: schedule.medicines!.strength,
          dosage: schedule.medicines!.dosage,
          dose: schedule.dose,
          time: item.time,
          scheduledTimestamp,
          status,
        };
      });
    })
    .sort((a, b) => a.time.localeCompare(b.time));

  const expiredMedicines = medicines.filter(
    (medicine) => medicine.expiry_date && medicine.expiry_date < today,
  );

  const expiringMedicines = medicines.filter(
    (medicine) =>
      medicine.expiry_date &&
      medicine.expiry_date >= today &&
      medicine.expiry_date <= expiryLimit,
  );

  const hasQueryError = Boolean(
    medicinesError || schedulesError || doseLogsError,
  );

  const takenCount = todayDoses.filter(
    (dose) => dose.status === "Taken",
  ).length;

  const upcomingCount = todayDoses.filter(
    (dose) => dose.status === "Upcoming",
  ).length;

  const dueCount = todayDoses.filter(
    (dose) => dose.status === "Due",
  ).length;

  const missedCount = todayDoses.filter(
    (dose) => dose.status === "Missed",
  ).length;

  const completedPercentage =
    todayDoses.length > 0
      ? Math.round((takenCount / todayDoses.length) * 100)
      : 0;

  const nextDose =
    todayDoses.find((dose) => dose.status === "Due") ??
    todayDoses.find((dose) => dose.status === "Upcoming");

  const nextExpiryMedicine = [...expiringMedicines].sort((a, b) =>
    (a.expiry_date ?? "").localeCompare(b.expiry_date ?? ""),
  )[0];

  return (
    <main className="min-h-screen bg-[#faf8f4] text-[#25231f]">
      <MissedDoseSync />

      <div className="flex min-h-screen flex-col md:h-screen md:flex-row md:overflow-hidden">
        <WorkspaceSidebar
          activePath="/dashboard"
          displayName={displayName}
          displayEmail={displayEmail}
        />

        {/* Main dashboard */}
        <section className="min-h-0 min-w-0 flex-1 md:h-screen md:overflow-y-auto">
          {/* Mobile account header */}
          <div className="flex items-center justify-between border-b border-[#e5e0d7] px-5 py-4 md:hidden">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{displayName}</p>
              <p className="mt-0.5 truncate text-xs text-[#858078]">
                {displayEmail}
              </p>
            </div>
            <LogoutButton />
          </div>

          <div className="mx-auto max-w-[1440px] px-5 py-7 sm:px-7 lg:px-9 lg:py-9">
            {/* Greeting */}
            <header className="mb-7 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="mb-2 text-sm text-[#77736c]">
                  {formatDate(today)}
                </p>

                <h1 className="font-serif text-3xl font-normal tracking-tight sm:text-4xl">
                  {getGreeting(now)}, {firstName}
                </h1>

                <p className="mt-2 max-w-xl text-sm leading-6 text-[#77736c]">
                  Your medicines, schedules, and daily progress—all in one
                  place.
                </p>
              </div>

              <Link
                href="/medicines/new"
                className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 self-start rounded-md bg-[#286b59] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#205747] sm:self-auto"
              >
                <Plus className="size-4" />
                Add medicine
              </Link>
            </header>

            {hasQueryError && (
              <div
                role="alert"
                className="mb-6 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800"
              >
                We couldn&apos;t load all your medication data. Please refresh
                the page or try again later.
              </div>
            )}

            {/* Summary cards */}
            <section
              aria-label="Medication summary"
              className="mb-6 grid overflow-hidden rounded-lg border border-[#e3ded6] bg-white sm:grid-cols-2 lg:grid-cols-3"
            >
              <div className="p-5 sm:border-r sm:border-[#e3ded6] lg:border-r">
                <p className="text-sm text-[#77736c]">Doses today</p>

                <p className="mt-1 font-serif text-3xl">
                  {takenCount}{" "}
                  <span className="text-xl text-[#858078]">
                    of {todayDoses.length}
                  </span>
                </p>

                <div
                  className="mt-3 h-[5px] overflow-hidden rounded-full bg-[#efede7]"
                  role="progressbar"
                  aria-label="Today's completed doses"
                  aria-valuemin={0}
                  aria-valuemax={todayDoses.length || 1}
                  aria-valuenow={takenCount}
                >
                  <div
                    className="h-full rounded-full bg-[#286b59] transition-all"
                    style={{ width: `${completedPercentage}%` }}
                  />
                </div>
              </div>

              <div className="border-t border-[#e3ded6] p-5 sm:border-t-0 lg:border-r">
                <p className="text-sm text-[#77736c]">Active medicines</p>
                <p className="mt-1 font-serif text-3xl">{medicines.length}</p>
                <p className="mt-2 text-xs text-[#77736c]">
                  Your saved medicine library
                </p>
              </div>

              <div className="border-t border-[#e3ded6] p-5 sm:col-span-2 lg:col-span-1 lg:border-t-0">
                <p className="text-sm text-[#77736c]">Expiring soon</p>
                <p className="mt-1 font-serif text-3xl">
                  {expiringMedicines.length}
                </p>
                <p className="mt-2 text-xs text-[#77736c]">
                  Within the next five days
                </p>
              </div>
            </section>

            {/* Expired medicines */}
            {expiredMedicines.length > 0 && (
              <section
                role="alert"
                className="mb-6 rounded-lg border border-red-200 bg-red-50 p-5 text-red-950"
              >
                <div className="flex items-start gap-3">
                  <AlertTriangle className="mt-0.5 size-5 shrink-0" />

                  <div>
                    <h2 className="font-medium">Expired medicines</h2>

                    <p className="mt-1 text-sm leading-6">
                      These medicines are past their recorded expiry date.
                      Check the packaging and consult a pharmacist about safe
                      disposal.
                    </p>

                    <ul className="mt-3 space-y-2 text-sm">
                      {expiredMedicines.map((medicine) => (
                        <li key={medicine.id}>
                          <Link
                            href={`/medicines/${medicine.id}`}
                            className="font-medium underline underline-offset-4"
                          >
                            {medicine.name}
                          </Link>
                          {" — expired on "}
                          {medicine.expiry_date}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </section>
            )}

            {/* Main content */}
            <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(300px,0.95fr)]">
              {/* Today's medication */}
              <section className="min-w-0 overflow-hidden rounded-lg border border-[#e3ded6] bg-white">
                <div className="flex items-center justify-between border-b border-[#e3ded6] px-5 py-4">
                  <div>
                    <h2 className="text-sm font-semibold">
                      Today&apos;s medication
                    </h2>
                    <p className="mt-1 text-xs text-[#858078]">
                      {todayDoses.length} scheduled dose
                      {todayDoses.length === 1 ? "" : "s"}
                    </p>
                  </div>

                  <Link
                    href="/history"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#286b59] hover:underline"
                  >
                    History
                    <ArrowRight className="size-3.5" />
                  </Link>
                </div>

                {todayDoses.length === 0 ? (
                  <div className="px-6 py-12 text-center">
                    <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-[#e8f2ed] text-[#286b59]">
                      <CalendarDays className="size-5" />
                    </div>

                    <h3 className="mt-4 font-serif text-xl">
                      Nothing scheduled yet
                    </h3>

                    <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-[#77736c]">
                      Add a medicine and create a schedule with at least one
                      dose time to see it here.
                    </p>

                    <Link
                      href="/medicines"
                      className="mt-5 inline-flex items-center gap-2 rounded-md border border-[#d9d4cb] px-4 py-2.5 text-sm hover:bg-[#f7f5f0]"
                    >
                      View medicines
                      <ArrowRight className="size-4" />
                    </Link>
                  </div>
                ) : (
                  <ol className="divide-y divide-[#e8e3dc]">
                    {todayDoses.map((dose) => (
                      <li
                        key={`${dose.scheduleId}-${dose.time}`}
                        className="grid grid-cols-[52px_minmax(0,1fr)] items-start gap-3 px-4 py-4 sm:px-5"
                      >
                        <p className="pt-1 text-xs font-medium tabular-nums text-[#77736c] sm:text-sm">
                          {formatTime(dose.time)}
                        </p>

                        <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex min-w-0 items-start gap-3">
                            <div
                              className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md border ${
                                dose.status === "Taken"
                                  ? "border-[#b8d8c8] bg-[#e1f1e9] text-[#286b59]"
                                  : "border-[#e3ded6] bg-[#f4f1eb] text-[#77736c]"
                              }`}
                            >
                              {dose.status === "Taken" ? (
                                <Check className="size-4" />
                              ) : (
                                <Pill className="size-4" />
                              )}
                            </div>

                            <div className="min-w-0">
                              <Link
                                href={`/medicines/${dose.medicineId}`}
                                className="text-sm font-medium hover:text-[#286b59] hover:underline hover:underline-offset-4"
                              >
                                {dose.medicineName}
                              </Link>

                              {dose.strength && (
                                <p className="mt-0.5 text-xs text-[#77736c]">
                                  {dose.strength}
                                </p>
                              )}

                              <p className="mt-1 text-xs text-[#77736c]">
                                {dose.dose}
                              </p>
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 text-xs ${
                                dose.status === "Taken"
                                  ? "border-[#bfdfd0] bg-[#e4f3eb] text-[#286b59]"
                                  : dose.status === "Missed"
                                    ? "border-amber-200 bg-amber-50 text-amber-800"
                                    : dose.status === "Due"
                                      ? "border-orange-200 bg-orange-50 text-orange-800"
                                      : "border-[#e3ded6] bg-[#f5f3ef] text-[#625e57]"
                              }`}
                            >
                              <span className="size-1.5 rounded-full bg-current" />

                              {dose.status === "Taken"
                                ? "Taken"
                                : dose.status === "Missed"
                                  ? "Missed"
                                  : dose.status === "Due"
                                    ? "Due now"
                                    : "Upcoming"}
                            </span>

                            {dose.status !== "Taken" && (
                              <DoseTracker
                                key={`${dose.scheduleId}-${dose.time}`}
                                scheduleId={dose.scheduleId}
                                scheduledTime={dose.time}
                                scheduledTimestamp={dose.scheduledTimestamp}
                              />
                            )}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}

                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[#e3ded6] px-5 py-3 text-xs text-[#77736c]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-[#286b59]" />
                    Taken: {takenCount}
                  </span>

                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-[#a8a399]" />
                    Upcoming: {upcomingCount}
                  </span>

                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-orange-500" />
                    Due: {dueCount}
                  </span>

                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-amber-600" />
                    Missed: {missedCount}
                  </span>
                </div>
              </section>

              {/* Right column */}
              <div className="grid min-w-0 gap-5">
                {/* Upcoming dose */}
                <section className="overflow-hidden rounded-lg border border-[#e3ded6] bg-white">
                  <div className="flex items-center justify-between border-b border-[#e3ded6] px-5 py-4">
                    <h2 className="text-sm font-semibold">Upcoming dose</h2>
                    <Clock3 className="size-4 text-[#858078]" />
                  </div>

                  {nextDose ? (
                    <div className="p-5">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <Link
                            href={`/medicines/${nextDose.medicineId}`}
                            className="font-medium hover:text-[#286b59] hover:underline"
                          >
                            {nextDose.medicineName}
                          </Link>

                          {nextDose.strength && (
                            <p className="mt-1 text-sm text-[#77736c]">
                              {nextDose.strength}
                            </p>
                          )}

                          <p className="mt-1 text-sm text-[#77736c]">
                            Dose: {nextDose.dose}
                          </p>
                        </div>

                        <p className="shrink-0 font-serif text-2xl text-[#286b59]">
                          {formatClockTime(nextDose.time)}
                        </p>
                      </div>

                      <div className="mt-5">
                        <DoseTracker
                          key={`upcoming-${nextDose.scheduleId}-${nextDose.time}`}
                          scheduleId={nextDose.scheduleId}
                          scheduledTime={nextDose.time}
                          scheduledTimestamp={nextDose.scheduledTimestamp}
                        />
                      </div>

                      <p className="mt-3 text-xs leading-5 text-[#858078]">
                        {nextDose.status === "Due"
                          ? "This dose is due. Record it after you have taken it."
                          : "Your next scheduled dose for today."}
                      </p>
                    </div>
                  ) : (
                    <div className="p-5">
                      <p className="font-serif text-xl">
                        {todayDoses.length > 0
                          ? "You're all caught up"
                          : "No dose scheduled"}
                      </p>

                      <p className="mt-2 text-sm leading-6 text-[#77736c]">
                        {todayDoses.length > 0
                          ? "There are no upcoming doses remaining today."
                          : "Add a medicine schedule to see your next dose here."}
                      </p>
                    </div>
                  )}
                </section>

                {/* Expiry awareness */}
                <section className="overflow-hidden rounded-lg border border-[#e3ded6] bg-white">
                  <div className="flex items-center justify-between border-b border-[#e3ded6] px-5 py-4">
                    <h2 className="text-sm font-semibold">Expiry awareness</h2>
                    <AlertTriangle className="size-4 text-[#a16a28]" />
                  </div>

                  {nextExpiryMedicine ? (
                    <div className="flex items-start gap-3 p-5">
                      <div className="flex size-9 shrink-0 items-center justify-center rounded-md border border-[#e9c99b] bg-[#fff0d8] text-[#925a20]">
                        <AlertTriangle className="size-4" />
                      </div>

                      <div className="min-w-0">
                        <Link
                          href={`/medicines/${nextExpiryMedicine.id}`}
                          className="text-sm font-medium hover:text-[#286b59] hover:underline"
                        >
                          {nextExpiryMedicine.name}
                        </Link>

                        <p className="mt-1 text-sm text-[#77736c]">
                          Expires{" "}
                          {formatDate(nextExpiryMedicine.expiry_date!).replace(
                            /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), /,
                            "",
                          )}
                        </p>

                        <span className="mt-2 inline-flex rounded border border-[#e9c99b] bg-[#fff0d8] px-2 py-1 text-xs text-[#925a20]">
                          {daysUntil(nextExpiryMedicine.expiry_date!, today) ===
                          0
                            ? "Expires today"
                            : `${daysUntil(
                                nextExpiryMedicine.expiry_date!,
                                today,
                              )} days left`}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="p-5">
                      <p className="text-sm text-[#77736c]">
                        {expiredMedicines.length > 0
                          ? "Expired medicines need your attention above."
                          : "No medicines are expiring within the next five days."}
                      </p>
                    </div>
                  )}

                  {expiringMedicines.length > 1 && (
                    <div className="border-t border-[#e8e3dc] px-5 py-3">
                      <Link
                        href="/medicines"
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#286b59] hover:underline"
                      >
                        View all {expiringMedicines.length} expiring medicines
                        <ArrowRight className="size-3.5" />
                      </Link>
                    </div>
                  )}
                </section>

                {/* Notification settings */}
                <section className="overflow-hidden rounded-lg border border-[#e3ded6] bg-white">
                  <div className="flex items-center gap-2 border-b border-[#e3ded6] px-5 py-4">
                    <Bell className="size-4 text-[#286b59]" />
                    <h2 className="text-sm font-semibold">
                      Notification preferences
                    </h2>
                  </div>

                  <div className="p-5">
                    <p className="mb-4 text-sm leading-6 text-[#77736c]">
                      Choose whether this browser can receive medication
                      reminders.
                    </p>

                    <PushNotificationSettings />
                  </div>
                </section>
              </div>
            </div>

            {/* Safety disclaimer */}
            <footer className="mt-8 rounded-lg border-l-2 border-[#286b59] bg-[#f3f0e9] px-5 py-4">
              <p className="text-sm font-medium">
                Panacea is a medication management tool.
              </p>

              <p className="mt-1 text-sm leading-6 text-[#77736c]">
                Medication information is provided for organization and
                educational purposes and does not replace advice from a
                qualified healthcare professional.
              </p>
            </footer>

            <p className="mt-5 text-center text-xs text-[#858078] md:hidden">
              Signed in as {displayEmail}
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}