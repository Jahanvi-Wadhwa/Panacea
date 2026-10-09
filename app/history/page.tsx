import Link from "next/link";
import { redirect } from "next/navigation";
import { Wordmark } from "@/components/brand/wordmark";
import { LogoutButton } from "@/components/auth/logout-button";
import { createClient } from "@/lib/supabase/server";

type DoseLog = {
  id: string;
  schedule_id: string;
  scheduled_time: string;
  status: string;
  taken_at: string | null;
};

type Schedule = {
  id: string;
  medicine_id: string;
  dose: string;
  medicines: {
    id: string;
    name: string;
    strength: string | null;
  } | null;
};

function formatDateTime(value: string) {
  return new Date(value).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

function getStatus(status: string) {
  switch (status) {
    case "taken":
      return "Taken";
    case "missed":
      return "Missed";
    case "skipped":
      return "Skipped";
    default:
      return "Scheduled";
  }
}

export default async function HistoryPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/sign-in");

  const [
    { data: logsData, error: logsError },
    { data: schedulesData, error: schedulesError },
  ] = await Promise.all([
    supabase
      .from("dose_logs")
      .select("id, schedule_id, scheduled_time, status, taken_at")
      .eq("user_id", user.id)
      .order("scheduled_time", { ascending: false })
      .limit(200),

    supabase
      .from("schedules")
      .select(
        "id, medicine_id, dose, medicines(id, name, strength)"
      )
      .eq("user_id", user.id),
  ]);

  const logs = (logsData ?? []) as DoseLog[];
  const schedules = (schedulesData ?? []) as unknown as Schedule[];

  const schedulesById = new Map(
    schedules.map((schedule) => [schedule.id, schedule])
  );

  const hasError = Boolean(logsError || schedulesError);

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="flex min-h-screen flex-col md:flex-row">
        <aside className="border-b bg-muted/30 md:w-64 md:shrink-0 md:border-b-0 md:border-r">
          <div className="flex items-center justify-between px-6 py-5">
            <Wordmark />
            <div className="md:hidden">
              <LogoutButton />
            </div>
          </div>

          <nav className="space-y-1 px-6 pb-5">
            <Link
              href="/dashboard"
              className="block rounded-md px-3 py-2.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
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
              href="/history"
              className="block rounded-md bg-foreground px-3 py-2.5 text-sm font-medium text-background"
            >
              History
            </Link>
          </nav>

          <div className="hidden border-t p-6 md:block">
            <p className="truncate text-sm">{user.email}</p>
            <div className="mt-4">
              <LogoutButton />
            </div>
          </div>
        </aside>

        <section className="min-w-0 flex-1">
          <div className="mx-auto max-w-5xl px-6 py-10 lg:px-10 lg:py-12">
            <header className="mb-8">
              <Link
                href="/dashboard"
                className="text-sm text-muted-foreground hover:text-foreground"
              >
                ← Back to dashboard
              </Link>

              <p className="mb-2 mt-6 text-sm text-muted-foreground">
                Your medication records
              </p>

              <h1 className="font-serif text-4xl font-normal tracking-tight sm:text-5xl">
                Dose history
              </h1>

              <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">
                Review your recorded doses and their scheduled times.
              </p>
            </header>

            <div className="mb-6 grid gap-4 sm:grid-cols-3">
              <div className="border bg-card p-5">
                <p className="text-sm text-muted-foreground">
                  Records shown
                </p>
                <p className="mt-3 font-serif text-3xl">
                  {logs.length}
                </p>
              </div>

              <div className="border bg-card p-5">
                <p className="text-sm text-muted-foreground">
                  Taken
                </p>
                <p className="mt-3 font-serif text-3xl">
                  {logs.filter((log) => log.status === "taken").length}
                </p>
              </div>

              <div className="border bg-card p-5">
                <p className="text-sm text-muted-foreground">
                  Other statuses
                </p>
                <p className="mt-3 font-serif text-3xl">
                  {logs.filter((log) => log.status !== "taken").length}
                </p>
              </div>
            </div>

            {hasError && (
              <div
                role="alert"
                className="mb-6 border border-red-300 bg-red-50 p-4 text-sm text-red-800"
              >
                We couldn't load your complete dose history. Please refresh
                the page and try again.
              </div>
            )}

            <section className="border bg-card">
              <div className="border-b px-6 py-5">
                <h2 className="font-medium">All recorded doses</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Showing up to the latest 200 dose records.
                </p>
              </div>

              {logs.length === 0 ? (
                <div className="px-6 py-14 text-center">
                  <h3 className="font-serif text-2xl">
                    No dose records yet
                  </h3>
                  <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
                    Dose records will appear here after you record a dose
                    from your dashboard.
                  </p>
                  <Link
                    href="/dashboard"
                    className="mt-5 inline-flex border px-4 py-2 text-sm hover:bg-muted"
                  >
                    Go to dashboard
                  </Link>
                </div>
              ) : (
                <ol className="divide-y">
                  {logs.map((log) => {
                    const schedule = schedulesById.get(log.schedule_id);
                    const medicine = schedule?.medicines;

                    return (
                      <li key={log.id} className="px-6 py-5">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0">
                            <p className="font-medium">
                              {medicine?.name ?? "Medicine unavailable"}
                            </p>

                            {medicine?.strength && (
                              <p className="mt-1 text-sm text-muted-foreground">
                                {medicine.strength}
                              </p>
                            )}

                            {schedule && (
                              <p className="mt-1 text-sm text-muted-foreground">
                                Dose: {schedule.dose}
                              </p>
                            )}

                            <p className="mt-3 text-sm text-muted-foreground">
                              Scheduled: {formatDateTime(log.scheduled_time)}
                            </p>

                            {log.taken_at && (
                              <p className="mt-1 text-sm text-muted-foreground">
                                Recorded taken: {formatDateTime(log.taken_at)}
                              </p>
                            )}

                            {medicine && (
                              <Link
                                href={`/medicines/${medicine.id}`}
                                className="mt-3 inline-block text-sm underline underline-offset-4 hover:text-muted-foreground"
                              >
                                View medicine
                              </Link>
                            )}
                          </div>

                          <span
                            className={`inline-flex w-fit border px-3 py-1.5 text-sm ${
                              log.status === "taken"
                                ? "border-emerald-300 text-emerald-800"
                                : log.status === "missed"
                                  ? "border-amber-300 text-amber-800"
                                  : "border-border text-muted-foreground"
                            }`}
                          >
                            {getStatus(log.status)}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>

            <p className="mt-6 border-l-2 px-5 py-4 text-sm leading-6 text-muted-foreground">
              These records track information saved in Panacea. A scheduled
              dose is not proof that a medicine was taken, and this history
              does not replace medical advice.
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}