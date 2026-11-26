import { redirect } from "next/navigation";
import { MessageSquareWarning, UserRoundCheck } from "lucide-react";

import { WorkspaceSidebar } from "@/components/dashboard/workspace-sidebar";
import {
  ReliableContactForm,
  type ReliableContactSettings,
} from "@/components/reliable-contact/reliable-contact-form";
import {
  DEFAULT_ESCALATION_DELAY_MINUTES,
  type AlertStatus,
} from "@/lib/reliable-contact/constants";
import { createClient } from "@/lib/supabase/server";

type AlertRow = {
  id: string;
  scheduled_time: string;
  status: AlertStatus;
  error_message: string | null;
  medicines: { name: string } | { name: string }[] | null;
};

const statusStyle: Record<AlertStatus, { label: string; className: string }> = {
  pending: { label: "Sending", className: "bg-[#f5f3ee] text-[#77746d]" },
  retry: { label: "Retrying", className: "bg-[#f5f3ee] text-[#77746d]" },
  queued: { label: "Sending", className: "bg-[#f5f3ee] text-[#77746d]" },
  sent: { label: "Sent to phone", className: "bg-[#eaf0e9] text-[#286b59]" },
  delivered: { label: "Delivered", className: "bg-[#eaf0e9] text-[#286b59]" },
  failed: { label: "Failed", className: "bg-[#f8e9e3] text-[#9b4d32]" },
  cancelled: { label: "Not sent", className: "bg-[#f5f3ee] text-[#77746d]" },
};

function formatDateTime(value: string) {
  return new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default async function ReliableContactPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/sign-in");

  const displayName =
    user.user_metadata?.full_name?.trim() ||
    user.user_metadata?.name?.trim() ||
    user.email?.split("@")[0] ||
    "Your account";

  const { data: settingsRow, error: settingsError } = await supabase
    .from("reliable_contact_settings")
    .select(
      "enabled, contact_name, contact_phone, escalation_delay_minutes, consent_confirmed_at",
    )
    .eq("user_id", user.id)
    .maybeSingle();

  const { data: alertRows, error: alertsError } = await supabase
    .from("reliable_contact_alerts")
    .select("id, scheduled_time, status, error_message, medicines(name)")
    .eq("user_id", user.id)
    .order("scheduled_time", { ascending: false })
    .limit(10);

  const initial: ReliableContactSettings = {
    enabled: settingsRow?.enabled ?? false,
    contactName: settingsRow?.contact_name ?? "",
    contactPhone: settingsRow?.contact_phone ?? "",
    escalationDelayMinutes:
      settingsRow?.escalation_delay_minutes ?? DEFAULT_ESCALATION_DELAY_MINUTES,
    consentConfirmed: Boolean(settingsRow?.consent_confirmed_at),
  };

  const alerts = (alertRows ?? []) as unknown as AlertRow[];

  return (
    <main className="min-h-screen bg-[#faf8f4] text-[#25231f]">
      <div className="flex min-h-screen flex-col md:h-screen md:flex-row md:overflow-hidden">
        <WorkspaceSidebar
          activePath="/reliable-contact"
          displayName={displayName}
          displayEmail={user.email ?? ""}
        />

        <section className="min-h-0 min-w-0 flex-1 px-5 py-8 sm:px-8 md:h-screen md:overflow-y-auto lg:px-12 lg:py-10">
          <div className="mx-auto max-w-3xl">
            <header className="mb-9">
              <p className="text-sm text-[#77746d]">Someone who has your back</p>

              <h1 className="mt-2 font-serif text-4xl font-normal tracking-tight sm:text-5xl">
                Reliable Contact
              </h1>

              <p className="mt-3 max-w-2xl text-sm leading-6 text-[#77746d]">
                Choose someone you trust. If you haven&apos;t marked a dose as
                taken after the time you set, Panacea sends them a text so they
                can check in on you.
              </p>
            </header>

            <section className="mb-8 rounded-2xl border border-[#e5e1d8] bg-white">
              <div className="flex items-start gap-3 border-b border-[#e5e1d8] p-6">
                <div className="rounded-xl bg-[#eaf0e9] p-3">
                  <UserRoundCheck className="size-5 text-[#286b59]" />
                </div>

                <div>
                  <h2 className="text-lg font-medium">Settings</h2>
                  <p className="mt-1 text-sm leading-6 text-[#77746d]">
                    Off by default. Nothing is sent until you turn it on and
                    save.
                  </p>
                </div>
              </div>

              <div className="p-6">
                {settingsError ? (
                  <p role="alert" className="text-sm text-[#9a382c]">
                    We couldn&apos;t load your Reliable Contact settings.
                    Please refresh and try again.
                  </p>
                ) : (
                  <ReliableContactForm initial={initial} />
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-[#e5e1d8] bg-white">
              <div className="flex items-start gap-3 border-b border-[#e5e1d8] p-6">
                <div className="rounded-xl bg-[#f5f3ee] p-3">
                  <MessageSquareWarning className="size-5 text-[#286b59]" />
                </div>

                <div>
                  <h2 className="text-lg font-medium">Recent messages</h2>
                  <p className="mt-1 text-sm leading-6 text-[#77746d]">
                    Messages Panacea has sent, or tried to send, to your
                    contact.
                  </p>
                </div>
              </div>

              {alertsError ? (
                <p className="p-6 text-sm text-[#77746d]">
                  Message history is currently unavailable.
                </p>
              ) : alerts.length === 0 ? (
                <div className="p-8 text-center">
                  <p className="font-medium">No messages yet</p>
                  <p className="mt-2 text-sm text-[#77746d]">
                    If a dose goes unmarked past your chosen time, the message
                    will be listed here.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#eeeae2]">
                  {alerts.map((alert) => {
                    const medicine = Array.isArray(alert.medicines)
                      ? alert.medicines[0]
                      : alert.medicines;
                    const style = statusStyle[alert.status];

                    return (
                      <div
                        key={alert.id}
                        className="flex flex-col gap-2 p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                      >
                        <div>
                          <p className="text-sm font-medium">
                            {medicine?.name ?? "Medicine"}
                          </p>

                          <p className="mt-1 text-sm text-[#77746d]">
                            Dose scheduled for{" "}
                            {formatDateTime(alert.scheduled_time)}
                          </p>

                          {alert.status === "failed" && alert.error_message && (
                            <p className="mt-1 text-xs text-[#9b4d32]">
                              {alert.error_message}
                            </p>
                          )}
                        </div>

                        <span
                          className={`inline-flex w-fit rounded-full px-3 py-1 text-xs font-medium ${style.className}`}
                        >
                          {style.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <p className="mt-8 border-l-2 border-[#c7d6c9] py-2 pl-4 text-xs leading-5 text-[#77746d]">
              Panacea only knows that a dose hasn&apos;t been marked as taken.
              It can&apos;t tell whether you actually took it, and a text
              message isn&apos;t guaranteed to arrive. Reliable Contact is a
              convenience, not an emergency service. In an emergency, call your
              local emergency number.
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
