
import Link from "next/link";
import { redirect } from "next/navigation";

import { WorkspaceSidebar } from "@/components/dashboard/workspace-sidebar";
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

  if (!user) {
    redirect("/sign-in");
  }

  const displayName =
    user.user_metadata?.full_name?.trim() ||
    user.user_metadata?.name?.trim() ||
    user.email?.split("@")[0] ||
    "Your account";

  const displayEmail = user.email ?? "";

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
      .select("id, medicine_id, dose, medicines(id, name, strength)")
      .eq("user_id", user.id),
  ]);

  const logs = (logsData ?? []) as DoseLog[];
  const schedules = (schedulesData ?? []) as unknown as Schedule[];

  const schedulesById = new Map(
    schedules.map((schedule) => [schedule.id, schedule]),
  );

  const hasError = Boolean(logsError || schedulesError);

  const takenCount = logs.filter(
    (log) => log.status === "taken",
  ).length;

  const otherStatusCount = logs.filter(
    (log) => log.status !== "taken",
  ).length;

  return (
    <main className="min-h-screen bg-[#faf8f4] text-[#25231f]">
      <div className="flex min-h-screen flex-col md:h-screen md:flex-row md:overflow-hidden">
        {/* Shared workspace sidebar */}
        <WorkspaceSidebar
          activePath="/history"
          displayName={displayName}
          displayEmail={displayEmail}
        />

        {/* Main content scrolls independently on desktop */}
        <section className="min-h-0 min-w-0 flex-1 px-5 py-8 sm:px-8 lg:px-12 lg:py-10 md:h-screen md:overflow-y-auto">
          <div className="mx-auto max-w-5xl">
            <header className="mb-8">

              <p className="mb-2 mt-0 text-sm text-[#77746d]">
                Your medication records
              </p>

              <h1 className="font-serif text-4xl font-normal tracking-tight sm:text-5xl">
                Dose history
              </h1>

              <p className="mt-3 max-w-2xl text-sm leading-6 text-[#77746d] sm:text-base">
                Review your recorded doses and their scheduled times.
              </p>
            </header>

            {/* History summary */}
            <div className="mb-6 grid gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-[#e5e1d8] bg-white p-5">
                <p className="text-sm text-[#77746d]">Records shown</p>
                <p className="mt-3 font-serif text-3xl">{logs.length}</p>
              </div>

              <div className="rounded-2xl border border-[#e5e1d8] bg-white p-5">
                <p className="text-sm text-[#77746d]">Taken</p>
                <p className="mt-3 font-serif text-3xl">{takenCount}</p>
              </div>

              <div className="rounded-2xl border border-[#e5e1d8] bg-white p-5">
                <p className="text-sm text-[#77746d]">Other statuses</p>
                <p className="mt-3 font-serif text-3xl">
                  {otherStatusCount}
                </p>
              </div>
            </div>

            {hasError && (
              <div
                role="alert"
                className="mb-6 border border-red-300 bg-red-50 p-4 text-sm text-red-800"
              >
                We couldn&apos;t load your complete dose history. Please
                refresh the page and try again.
              </div>
            )}

            {/* Dose history records */}
            <section className="rounded-2xl border border-[#e5e1d8] bg-white">
              <div className="border-b border-[#e5e1d8] px-6 py-5">
                <h2 className="font-medium">All recorded doses</h2>
                <p className="mt-1 text-sm text-[#77746d]">
                  Showing up to the latest 200 dose records.
                </p>
              </div>

              {logs.length === 0 ? (
                <div className="px-6 py-14 text-center">
                  <h3 className="font-serif text-2xl">
                    No dose records yet
                  </h3>

                  <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#77746d]">
                    Dose records will appear here after you record a dose
                    from your dashboard.
                  </p>

                  <Link
                    href="/dashboard"
                    className="mt-5 inline-flex rounded-lg border border-[#e5e1d8] px-4 py-2 text-sm transition-colors hover:bg-[#f5f3ee]"
                  >
                    Go to dashboard
                  </Link>
                </div>
              ) : (
                <ol className="divide-y divide-[#eeeae2]">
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
                              <p className="mt-1 text-sm text-[#77746d]">
                                {medicine.strength}
                              </p>
                            )}

                            {schedule && (
                              <p className="mt-1 text-sm text-[#77746d]">
                                Dose: {schedule.dose}
                              </p>
                            )}

                            <p className="mt-3 text-sm text-[#77746d]">
                              Scheduled: {formatDateTime(log.scheduled_time)}
                            </p>

                            {log.taken_at && (
                              <p className="mt-1 text-sm text-[#77746d]">
                                Recorded taken: {formatDateTime(log.taken_at)}
                              </p>
                            )}

                            {medicine && (
                              <Link
                                href={`/medicines/${medicine.id}`}
                                className="mt-3 inline-block text-sm text-[#286b59] underline-offset-4 transition-colors hover:underline"
                              >
                                View medicine
                              </Link>
                            )}
                          </div>

                          <span
                            className={`inline-flex w-fit rounded-lg border px-3 py-1.5 text-sm ${
                              log.status === "taken"
                                ? "border-emerald-300 bg-[#eaf0e9] text-emerald-800"
                                : log.status === "missed"
                                  ? "border-amber-300 bg-amber-50 text-amber-800"
                                  : "border-[#e5e1d8] bg-[#f5f3ee] text-[#77746d]"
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

            <p className="mt-6 rounded-r-lg border-l-2 border-[#c7d6c9] py-4 pl-5 text-sm leading-6 text-[#77746d]">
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
