
import Link from "next/link";
import {
  AlertCircle,
  Bell,
  CalendarClock,
  CheckCircle2,
  Clock3,
  Pill,
  Settings2,
} from "lucide-react";
import { redirect } from "next/navigation";

import { WorkspaceSidebar } from "@/components/dashboard/workspace-sidebar";
import { PushNotificationSettings } from "@/components/notifications/push-notification-settings";
import { createClient } from "@/lib/supabase/server";

type Schedule = {
  id: string;
  medicine_id: string;
  dose: string;
  frequency: string;
  start_date: string;
  end_date: string | null;
  enabled: boolean;
  medicines:
    | {
        name: string;
        strength: string | null;
        status: string;
      }
    | null;
  schedule_times: { id: string; time: string }[];
};

type Delivery = {
  id: string;
  scheduled_time: string;
  reminder_type: string;
  status: "pending" | "sent" | "failed";
  sent_at: string | null;
};

function formatTime(time: string) {
  const [hours, minutes] = time.split(":").map(Number);

  return new Date(2000, 0, 1, hours, minutes).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatDateTime(value: string) {
  return new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default async function RemindersPage() {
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

  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  const { data: scheduleRows, error: schedulesError } = await supabase
    .from("schedules")
    .select(`
      id,
      medicine_id,
      dose,
      frequency,
      start_date,
      end_date,
      enabled,
      medicines (
        name,
        strength,
        status
      ),
      schedule_times (
        id,
        time
      )
    `)
    .eq("user_id", user.id)
    .order("start_date", { ascending: true });

  const schedules = (scheduleRows ?? []) as unknown as Schedule[];

  const { data: deliveryRows, error: deliveriesError } = await supabase
    .from("reminder_deliveries")
    .select(`
      id,
      scheduled_time,
      reminder_type,
      status,
      sent_at
    `)
    .eq("user_id", user.id)
    .order("scheduled_time", { ascending: false })
    .limit(20);

  const deliveries = (deliveryRows ?? []) as Delivery[];

  const activeSchedules = schedules.filter(
    (schedule) =>
      schedule.enabled &&
      schedule.medicines?.status === "active" &&
      schedule.start_date <= today &&
      (!schedule.end_date || schedule.end_date >= today),
  );

  const upcoming = activeSchedules
    .flatMap((schedule) =>
      schedule.schedule_times.map((time) => ({
        ...time,
        scheduleId: schedule.id,
        medicineId: schedule.medicine_id,
        medicineName: schedule.medicines?.name ?? "Medicine",
        strength: schedule.medicines?.strength,
        dose: schedule.dose,
        frequency: schedule.frequency,
      })),
    )
    .sort((a, b) => a.time.localeCompare(b.time));

  const sentCount = deliveries.filter(
    (delivery) => delivery.status === "sent",
  ).length;

  const failedCount = deliveries.filter(
    (delivery) => delivery.status === "failed",
  ).length;

  return (
    <main className="min-h-screen bg-[#faf8f4] text-[#25231f]">
      <div className="flex min-h-screen flex-col md:h-screen md:flex-row md:overflow-hidden">
        {/* Shared sidebar: consistent across dashboard pages. */}
        <WorkspaceSidebar
          activePath="/reminders"
          displayName={displayName}
          displayEmail={displayEmail}
        />

        {/* Main content scrolls independently on desktop. */}
        <section className="min-h-0 min-w-0 flex-1 px-5 py-8 sm:px-8 lg:px-12 lg:py-10 md:h-screen md:overflow-y-auto">
          <div className="mx-auto max-w-5xl">
            <header className="mb-9">
              <p className="text-sm text-[#77746d]">
                Your medication routine
              </p>

              <h1 className="mt-2 font-serif text-4xl font-normal tracking-tight sm:text-5xl">
                Reminders
              </h1>

              <p className="mt-3 max-w-2xl text-sm leading-6 text-[#77746d]">
                Keep track of scheduled doses and manage this browser&apos;s
                medication notifications.
              </p>
            </header>

            {schedulesError && (
              <div className="mb-6 flex gap-3 border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                <AlertCircle className="mt-0.5 size-5 shrink-0" />
                <p>
                  We couldn&apos;t load your medication schedules. Please
                  refresh and try again.
                </p>
              </div>
            )}

            <div className="mb-8 grid gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-[#e5e1d8] bg-white p-5">
                <CalendarClock className="size-5 text-[#286b59]" />
                <p className="mt-4 text-3xl font-medium">{upcoming.length}</p>
                <p className="mt-1 text-sm text-[#77746d]">
                  Daily scheduled times
                </p>
              </div>

              <div className="rounded-2xl border border-[#e5e1d8] bg-white p-5">
                <CheckCircle2 className="size-5 text-[#286b59]" />
                <p className="mt-4 text-3xl font-medium">{sentCount}</p>
                <p className="mt-1 text-sm text-[#77746d]">
                  Sent in recent delivery records
                </p>
              </div>

              <div className="rounded-2xl border border-[#e5e1d8] bg-white p-5">
                <AlertCircle className="size-5 text-[#a15c35]" />
                <p className="mt-4 text-3xl font-medium">{failedCount}</p>
                <p className="mt-1 text-sm text-[#77746d]">
                  Failed in recent delivery records
                </p>
              </div>
            </div>

            {/* Notification preferences */}
            <section className="mb-8 rounded-2xl border border-[#e5e1d8] bg-white">
              <div className="flex items-start gap-3 border-b border-[#e5e1d8] p-6">
                <div className="rounded-xl bg-[#eaf0e9] p-3">
                  <Bell className="size-5 text-[#286b59]" />
                </div>

                <div>
                  <h2 className="text-lg font-medium">
                    Notification preferences
                  </h2>
                  <p className="mt-1 text-sm leading-6 text-[#77746d]">
                    Enable browser notifications on this device to receive
                    medication reminders.
                  </p>
                </div>
              </div>

              <div className="p-6">
                <PushNotificationSettings />
              </div>
            </section>

            {/* Daily medication schedule */}
            <section className="mb-8 rounded-2xl border border-[#e5e1d8] bg-white">
              <div className="flex items-start justify-between gap-4 border-b border-[#e5e1d8] p-6">
                <div>
                  <h2 className="text-lg font-medium">Your daily schedule</h2>
                  <p className="mt-1 text-sm text-[#77746d]">
                    Times from your active medication schedules.
                  </p>
                </div>

                <Clock3 className="size-5 text-[#286b59]" />
              </div>

              {upcoming.length === 0 ? (
                <div className="p-10 text-center">
                  <Pill className="mx-auto size-8 text-[#89867d]" />

                  <p className="mt-4 font-medium">No active reminders yet</p>

                  <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-[#77746d]">
                    Add a medicine and create an active schedule with at least
                    one dose time to see it here.
                  </p>

                  <Link
                    href="/medicines"
                    className="mt-5 inline-flex rounded-lg bg-[#30342d] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#252820]"
                  >
                    View medicines
                  </Link>
                </div>
              ) : (
                <div className="divide-y divide-[#eeeae2]">
                  {upcoming.map((item) => (
                    <div
                      key={`${item.scheduleId}-${item.id}`}
                      className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                    >
                      <div className="flex items-start gap-4">
                        <div className="rounded-xl bg-[#f5f3ee] p-3">
                          <Pill className="size-5 text-[#286b59]" />
                        </div>

                        <div>
                          <p className="font-medium">{item.medicineName}</p>

                          {item.strength && (
                            <p className="mt-1 text-sm text-[#77746d]">
                              {item.strength}
                            </p>
                          )}

                          <p className="mt-1 text-sm text-[#77746d]">
                            Dose: {item.dose}
                          </p>

                          <p className="mt-1 text-xs text-[#89867d]">
                            {item.frequency}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-4 sm:justify-end">
                        <span className="rounded-lg bg-[#f5f3ee] px-3 py-2 text-sm font-medium">
                          {formatTime(item.time)}
                        </span>

                        <Link
                          href={`/medicines/${item.medicineId}/schedule`}
                          className="inline-flex items-center gap-2 text-sm font-medium text-[#286b59] underline-offset-4 transition-colors hover:underline"
                        >
                          <Settings2 className="size-4" />
                          Edit
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Recent notification delivery activity */}
            <section className="rounded-2xl border border-[#e5e1d8] bg-white">
              <div className="border-b border-[#e5e1d8] p-6">
                <h2 className="text-lg font-medium">
                  Recent reminder activity
                </h2>

                <p className="mt-1 text-sm text-[#77746d]">
                  Delivery records from Panacea&apos;s reminder service.
                </p>
              </div>

              {deliveriesError ? (
                <p className="p-6 text-sm text-[#77746d]">
                  Delivery history is currently unavailable.
                </p>
              ) : deliveries.length === 0 ? (
                <div className="p-8 text-center">
                  <p className="font-medium">No delivery records yet</p>

                  <p className="mt-2 text-sm text-[#77746d]">
                    Records will appear here when the reminder service
                    processes scheduled notifications.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#eeeae2]">
                  {deliveries.map((delivery) => (
                    <div
                      key={delivery.id}
                      className="flex flex-col gap-2 p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                    >
                      <div>
                        <p className="text-sm font-medium">
                          {delivery.reminder_type === "scheduled"
                            ? "Medication reminder"
                            : delivery.reminder_type}
                        </p>

                        <p className="mt-1 text-sm text-[#77746d]">
                          Scheduled for{" "}
                          {formatDateTime(delivery.scheduled_time)}
                        </p>
                      </div>

                      <span
                        className={`inline-flex w-fit rounded-full px-3 py-1 text-xs font-medium ${
                          delivery.status === "sent"
                            ? "bg-[#eaf0e9] text-[#286b59]"
                            : delivery.status === "failed"
                              ? "bg-[#f8e9e3] text-[#9b4d32]"
                              : "bg-[#f5f3ee] text-[#77746d]"
                        }`}
                      >
                        {delivery.status === "sent"
                          ? "Sent"
                          : delivery.status === "failed"
                            ? "Failed"
                            : "Pending"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <p className="mt-8 border-l-2 border-[#c7d6c9] py-2 pl-4 text-xs leading-5 text-[#77746d]">
              A sent notification does not guarantee it was displayed or seen.
              Keep following the schedule provided by your healthcare
              professional. Panacea does not replace medical advice.
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
