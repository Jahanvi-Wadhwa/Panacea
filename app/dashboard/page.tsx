import { PushNotificationSettings } from "@/components/notifications/push-notification-settings";
import { MissedDoseSync } from "@/components/dashboard/missed-dose-sync";
import { DoseTracker } from "@/components/dashboard/dose-tracker";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LogoutButton } from "@/components/auth/logout-button";
import { Wordmark } from "@/components/brand/wordmark";
import { createClient } from "@/lib/supabase/server";

type Medicine = {
  id: string;
  name: string;
  strength: string | null;
  dosage: string | null;
  expiry_date: string | null;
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
  return new Date(
    `${date}T${time.slice(0, 5)}:00+05:30`
  ).toISOString();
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

function formatDate(date: string) {
  return new Date(`${date}T12:00:00+05:30`).toLocaleDateString(
    "en-IN",
    {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    }
  );
}

export default async function DashboardPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/sign-in");

  const now = new Date();
  const today = getIndiaDateString(now);

  const fiveDaysFromNow = new Date(
    `${today}T12:00:00+05:30`
  );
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
      .select("id, name, strength, dosage, expiry_date")
      .eq("user_id", user.id)
      .eq("status", "active")
      .order("name"),

    supabase
      .from("schedules")
      .select(
        "id, medicine_id, dose, frequency, start_date, end_date, enabled, medicines(id, name, strength, dosage, expiry_date), schedule_times(id, time)"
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

  const displayName = profile?.full_name?.trim() || "there";
  const displayEmail = profile?.email || user.email || "your account";

  const medicines = (medicinesData ?? []) as Medicine[];
  const doseLogs = (doseLogsData ?? []) as DoseLog[];

  const activeSchedules = ((schedulesData ?? []) as unknown as Schedule[])
    .filter(
      (schedule) =>
        !schedule.end_date || schedule.end_date >= today
    )
    .filter((schedule) => schedule.medicines?.id);

  const todayDoses = activeSchedules
    .flatMap((schedule) => {
      const times = schedule.schedule_times ?? [];

      return times.map((item) => {
        const scheduledTimestamp = getIndiaScheduledTimestamp(
          today,
          item.time
        );

        const log = doseLogs.find(
          (entry) =>
            entry.schedule_id === schedule.id &&
            new Date(entry.scheduled_time).getTime() ===
              new Date(scheduledTimestamp).getTime()
        );

        const scheduledDate = new Date(scheduledTimestamp);
        const minutesPastDue =
          (now.getTime() - scheduledDate.getTime()) / 60000;

        let status: "Taken" | "Upcoming" | "Due" | "Missed";

        if (log?.status === "taken") {
          status = "Taken";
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
          dose: schedule.dose,
          time: item.time,
          scheduledTimestamp,
          status,
        };
      });
    })
    .sort((a, b) => a.time.localeCompare(b.time));


  const expiredMedicines = medicines.filter(
    (medicine) => medicine.expiry_date && medicine.expiry_date < today
  );

  const expiringMedicines = medicines.filter(
    (medicine) =>
      medicine.expiry_date &&
      medicine.expiry_date >= today &&
      medicine.expiry_date <= expiryLimit
  );

  const hasQueryError =
    medicinesError || schedulesError || doseLogsError;

  const takenCount = todayDoses.filter(
    (dose) => dose.status === "Taken"
  ).length;

  const upcomingCount = todayDoses.filter(
    (dose) => dose.status === "Upcoming"
  ).length;

  const missedCount = todayDoses.filter(
    (dose) => dose.status === "Missed"
  ).length;

  return (
    <main className="min-h-screen bg-background text-foreground">
      <MissedDoseSync />
      <div className="flex min-h-screen flex-col md:flex-row">
        <aside className="border-b bg-muted/30 md:flex md:min-h-screen md:w-64 md:flex-col md:border-b-0 md:border-r">
          <div className="flex items-center justify-between px-6 py-5 md:block">
            <Wordmark />

            <div className="hidden md:mt-10 md:block">
              <p className="mb-3 text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
                Workspace
              </p>
              <nav className="space-y-1">
                <Link
                  href="/dashboard"
                  className="block rounded-md bg-foreground px-3 py-2.5 text-sm font-medium text-background"
                >
                  Dashboard
                </Link>
                <Link
                  href="/medicines"
                  className="block rounded-md px-3 py-2.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  Medicines
                </Link>
                <Link
                href="/schedule"
                className="block rounded-md px-3 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                Schedule
                </Link>
                <Link
                  href="/history"
                  className="block rounded-md px-3 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  History
                </Link>
              </nav>

              <p className="mb-3 mt-10 text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
                Actions
              </p>
              <nav className="space-y-1">
                <Link
                  href="/medicines/new"
                  className="block rounded-md px-3 py-2.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  Add medicine
                </Link>
              </nav>
            </div>
          </div>

          <div className="hidden border-t p-6 md:mt-auto md:block">
            <p className="truncate text-sm font-medium">{displayName}</p>
            <p className="mt-1 truncate text-xs text-muted-foreground">
              {displayEmail}
            </p>
            <div className="mt-4">
              <LogoutButton />
            </div>
          </div>
        </aside>

        <section className="flex-1">
          <div className="flex items-center justify-between border-b px-6 py-4 md:hidden">
            <div>
              <p className="text-sm font-medium">{displayName}</p>
              <p className="text-xs text-muted-foreground">{displayEmail}</p>
            </div>
            <LogoutButton />
          </div>

          <div className="mx-auto max-w-6xl px-6 py-10 lg:px-10 lg:py-12">
            <header className="mb-10">
              <p className="mb-2 text-sm font-medium text-muted-foreground">
                Your medication overview
              </p>
              <h1 className="font-serif text-4xl font-normal tracking-tight sm:text-5xl">
                Good to see you, {displayName}.
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">
                Keep track of your medicines, doses, and important
                medication information in one place.
              </p>
            </header>

            {hasQueryError && (
              <div
                role="alert"
                className="mb-6 border border-red-300 bg-red-50 p-4 text-sm text-red-800"
              >
                We couldn't load all your medication data. Please refresh
                the page or try again later.
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="border bg-card p-5">
                <p className="text-sm text-muted-foreground">Today's doses</p>
                <p className="mt-3 font-serif text-4xl font-normal">
                  {todayDoses.length}
                </p>
                <p className="mt-2 text-sm text-muted-foreground">
                  Scheduled dose times for today.
                </p>
              </div>

              <div className="border bg-card p-5">
                <p className="text-sm text-muted-foreground">
                  Active medicines
                </p>
                <p className="mt-3 font-serif text-4xl font-normal">
                  {medicines.length}
                </p>
                <p className="mt-2 text-sm text-muted-foreground">
                  Medicines currently in your library.
                </p>
              </div>

              <div className="border bg-card p-5">
                <p className="text-sm text-muted-foreground">Expiring soon</p>
                <p className="mt-3 font-serif text-4xl font-normal">
                  {expiringMedicines.length}
                </p>
                <p className="mt-2 text-sm text-muted-foreground">
                  Active medicines expiring within five days.
                </p>
              </div>
            </div>
            {expiredMedicines.length > 0 && (
  <section
    role="alert"
    className="mt-8 border border-red-300 bg-red-50 p-5 text-red-950"
  >
    <h2 className="font-medium">Expired medicines</h2>
    <p className="mt-1 text-sm">
      These medicines are past their recorded expiry date.
      Check the packaging and consult a pharmacist about safe disposal.
    </p>
    <ul className="mt-3 space-y-2 text-sm">
      {expiredMedicines.map((medicine) => (
        <li key={medicine.id}>
          <Link
            href={`/medicines/${medicine.id}`}
            className="underline underline-offset-4"
          >
            {medicine.name}
          </Link>
          {" — expired on "}
          {medicine.expiry_date}
        </li>
      ))}
    </ul>
  </section>
)}
            {expiringMedicines.length > 0 && (
              <section className="mt-8 border border-amber-300 bg-amber-50 p-5 text-amber-950">
                <h2 className="font-medium">Expiry reminder</h2>
                <ul className="mt-3 space-y-2 text-sm">
                  {expiringMedicines.map((medicine) => (
                    <li key={medicine.id}>
                      <Link
                        href={`/medicines/${medicine.id}`}
                        className="underline underline-offset-4"
                      >
                        {medicine.name}
                      </Link>
                      {" — expires "}
                      {medicine.expiry_date}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="mt-10 border bg-card">
              <div className="border-b px-6 py-5">
                <h2 className="text-lg font-medium">Today's dose timeline</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {formatDate(today)} · Your scheduled doses and recorded
                  status.
                </p>

                <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm">
                  <span className="text-emerald-700">
                    Taken: {takenCount}
                  </span>
                  <span className="text-muted-foreground">
                    Upcoming: {upcomingCount}
                  </span>
                  <span className="text-amber-700">
                    Missed: {missedCount}
                  </span>
                </div>
              </div>

              {todayDoses.length === 0 ? (
                <div className="px-6 py-12 text-center">
                  <p className="font-serif text-2xl font-normal">
                    Nothing scheduled yet
                  </p>
                  <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
                    Add a medicine and create an active schedule with at
                    least one dose time to see it here.
                  </p>
                  <Link
                    href="/medicines"
                    className="mt-5 inline-flex border px-4 py-2 text-sm hover:bg-muted"
                  >
                    View medicines
                  </Link>
                </div>
              ) : (
                <ol className="divide-y">
                  {todayDoses.map((dose) => (
                    <li
                      key={`${dose.scheduleId}-${dose.time}`}
                      className="flex flex-col gap-4 px-6 py-5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex gap-4">
                        <div className="mt-1 flex flex-col items-center">
                          <span
                            className={`h-3 w-3 rounded-full ${
                              dose.status === "Taken"
                                ? "bg-emerald-600"
                                : dose.status === "Missed"
                                  ? "bg-amber-600"
                                  : dose.status === "Due"
                                    ? "bg-orange-500"
                                    : "bg-muted-foreground/40"
                            }`}
                          />
                          <span className="mt-2 h-full min-h-8 w-px bg-border" />
                        </div>

                        <div>
                          <p className="text-sm font-medium">
                            {formatTime(dose.time)}
                          </p>
                          <Link
                            href={`/medicines/${dose.medicineId}`}
                            className="mt-1 inline-block font-medium underline-offset-4 hover:underline"
                          >
                            {dose.medicineName}
                          </Link>

                          {dose.strength && (
                            <p className="mt-1 text-sm text-muted-foreground">
                              {dose.strength}
                            </p>
                          )}

                          <p className="mt-1 text-sm text-muted-foreground">
                            Dose: {dose.dose}
                          </p>

                          <p className="mt-2 text-sm font-medium">
                            {dose.status === "Taken"
                              ? "Taken"
                              : dose.status === "Missed"
                                ? "Missed"
                                : dose.status === "Due"
                                  ? "Due now"
                                  : "Upcoming"}
                          </p>
                        </div>
                      </div>

                      <div className="sm:pl-8">
                        <DoseTracker
                          key={`${dose.scheduleId}-${dose.time}`}
                          scheduleId={dose.scheduleId}
                          scheduledTime={dose.time}
                          scheduledTimestamp={dose.scheduledTimestamp}
                        />
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>
              <section className="mt-10 border bg-card p-6">
              <h2 className="text-lg font-medium">Notification preferences</h2>
              <p className="mt-1 mb-5 text-sm text-muted-foreground">
              Choose whether this browser can receive medication reminders.
              </p>
              <PushNotificationSettings />
              </section>
            <section className="mt-10">
              <div className="mb-4">
                <h2 className="text-lg font-medium">Quick actions</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Manage your medication from one place.
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="border bg-card p-6">
                  <h3 className="font-medium">Your medicine library</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    Review your saved medicines and their details.
                  </p>
                  <Link
                    href="/medicines"
                    className="mt-5 inline-flex border px-4 py-2 text-sm hover:bg-muted"
                  >
                    View medicines
                  </Link>
                </div>
                <div className="border bg-card p-6">
                  <h3 className="font-medium">Add a medicine</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    Add medication details, dosage, frequency, and expiry
                    information.
                  </p>
                  <Link
                    href="/medicines/new"
                    className="mt-5 inline-flex border px-4 py-2 text-sm hover:bg-muted"
                  >
                    Add medicine
                  </Link>
                </div>
              </div>
            </section>

            <div className="mt-10 border-l-2 px-5 py-4">
              <p className="text-sm font-medium">
                Panacea is a medication management tool.
              </p>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                Medication information is provided for organization and
                educational purposes and does not replace advice from a
                qualified healthcare professional.
              </p>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}