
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

function formatTime(value: string) {
  const [hours, minutes] = value.slice(0, 5).split(":").map(Number);
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);

  return date.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  });
}

function getLocalDateString(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default async function DashboardPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/sign-in");

  const today = getLocalDateString(new Date());
  const fiveDaysFromNow = new Date();
  fiveDaysFromNow.setDate(fiveDaysFromNow.getDate() + 5);
  const expiryLimit = getLocalDateString(fiveDaysFromNow);

  const [
    { data: profile },
    { data: medicinesData, error: medicinesError },
    { data: schedulesData, error: schedulesError },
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
  ]);

  const displayName = profile?.full_name?.trim() || "there";
  const displayEmail = profile?.email || user.email || "your account";

  const medicines = (medicinesData ?? []) as Medicine[];

  const activeSchedules = ((schedulesData ?? []) as unknown as Schedule[])
    .filter(
      (schedule) =>
        !schedule.end_date || schedule.end_date >= today
    )
    .filter((schedule) => schedule.medicines?.id);

  const todayDoses = activeSchedules
    .flatMap((schedule) => {
      const times =
        schedule.schedule_times?.length > 0
          ? schedule.schedule_times.map((item) => item.time)
          : [];

      return times.map((time) => ({
        scheduleId: schedule.id,
        medicineId: schedule.medicine_id,
        medicineName: schedule.medicines!.name,
        strength: schedule.medicines!.strength,
        dose: schedule.dose,
        time,
      }));
    })
    .sort((a, b) => a.time.localeCompare(b.time));

  const expiringMedicines = medicines.filter(
    (medicine) =>
      medicine.expiry_date &&
      medicine.expiry_date >= today &&
      medicine.expiry_date <= expiryLimit
  );

  const hasQueryError = medicinesError || schedulesError;

  return (
    <main className="min-h-screen bg-background text-foreground">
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
                <span className="block rounded-md px-3 py-2.5 text-sm text-muted-foreground">
                  Schedule
                </span>
                <span className="block rounded-md px-3 py-2.5 text-sm text-muted-foreground">
                  History
                </span>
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
                <h2 className="text-lg font-medium">Today's medications</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Your active schedules and saved dose times.
                </p>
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
                <ul className="divide-y">
                  {todayDoses.map((dose, index) => (
                    <li
                      key={`${dose.scheduleId}-${dose.time}-${index}`}
                      className="flex flex-col gap-3 px-6 py-5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <Link
                          href={`/medicines/${dose.medicineId}`}
                          className="font-medium underline-offset-4 hover:underline"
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
                      </div>
                      <p className="text-sm font-medium">
                        {formatTime(dose.time)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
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