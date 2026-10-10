
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock3,
  Pill,
} from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { WorkspaceSidebar } from "@/components/dashboard/workspace-sidebar";
import { createClient } from "@/lib/supabase/server";

type Medicine = {
  id: string;
  name: string;
  strength: string | null;
  dosage: string | null;
  expiry_date: string | null;
  status: string | null;
};

function getIndiaDateString(date: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function getDaysUntilExpiry(expiryDate: string, today: string) {
  const expiry = new Date(`${expiryDate}T12:00:00+05:30`);
  const current = new Date(`${today}T12:00:00+05:30`);

  return Math.round(
    (expiry.getTime() - current.getTime()) / 86_400_000,
  );
}

function formatExpiryDate(date: string) {
  return new Date(`${date}T12:00:00+05:30`).toLocaleDateString(
    "en-IN",
    {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    },
  );
}

function getExpiryStatus(expiryDate: string | null, today: string) {
  if (!expiryDate) {
    return {
      label: "Date not set",
      className: "border-[#e3ded6] bg-[#f5f3ef] text-[#77736c]",
      rank: 3,
    };
  }

  const days = getDaysUntilExpiry(expiryDate, today);

  if (days < 0) {
    return {
      label: "Expired",
      className: "border-red-200 bg-red-50 text-red-800",
      rank: 0,
    };
  }

  if (days === 0) {
    return {
      label: "Expires today",
      className: "border-red-200 bg-red-50 text-red-800",
      rank: 0,
    };
  }

  if (days <= 5) {
    return {
      label: `${days} day${days === 1 ? "" : "s"} left`,
      className: "border-amber-200 bg-amber-50 text-amber-800",
      rank: 1,
    };
  }

  return {
    label: "Not expiring soon",
    className: "border-[#bfdfd0] bg-[#e4f3eb] text-[#286b59]",
    rank: 2,
  };
}

export default async function ExpiryPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/sign-in");

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, email")
    .eq("id", user.id)
    .maybeSingle();

  const { data, error } = await supabase
    .from("medicines")
    .select("id, name, strength, dosage, expiry_date, status")
    .eq("user_id", user.id)
    .eq("status", "active");

  const today = getIndiaDateString(new Date());

  const medicines = ((data ?? []) as Medicine[]).sort((a, b) => {
    if (!a.expiry_date && !b.expiry_date) {
      return a.name.localeCompare(b.name);
    }

    if (!a.expiry_date) return 1;
    if (!b.expiry_date) return -1;

    return (
      a.expiry_date.localeCompare(b.expiry_date) ||
      a.name.localeCompare(b.name)
    );
  });

  const expiredCount = medicines.filter(
    (medicine) =>
      medicine.expiry_date !== null &&
      medicine.expiry_date < today,
  ).length;

  const expiringSoonCount = medicines.filter((medicine) => {
    if (!medicine.expiry_date) return false;

    const days = getDaysUntilExpiry(medicine.expiry_date, today);
    return days >= 0 && days <= 5;
  }).length;

  const missingDateCount = medicines.filter(
    (medicine) => !medicine.expiry_date,
  ).length;

  const displayName =
    profile?.full_name?.trim() ||
    user.user_metadata?.full_name?.trim() ||
    user.user_metadata?.name?.trim() ||
    user.email?.split("@")[0] ||
    "Your account";

  const displayEmail = profile?.email || user.email || "";

  return (
    <main className="min-h-screen bg-[#faf8f4] text-[#25231f]">
      <div className="flex min-h-screen flex-col md:h-screen md:flex-row md:overflow-hidden">
        <WorkspaceSidebar
          activePath="/expiry"
          displayName={displayName}
          displayEmail={displayEmail}
        />

        <section className="min-h-0 min-w-0 flex-1 md:h-screen md:overflow-y-auto">
          <div className="mx-auto max-w-5xl px-5 py-8 sm:px-8 lg:px-12 lg:py-10">

            <header className="mb-8 mt-0">
              <p className="mb-2 text-sm font-medium text-[#77736c]">
                PANACEA · MEDICINE MANAGEMENT
              </p>
              <h1 className="font-serif text-4xl font-normal tracking-tight sm:text-5xl">
                Expiry overview
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-[#77736c] sm:text-base">
                Keep track of expiry dates and review your medicines in
                order of what expires first.
              </p>
            </header>

            {error && (
              <div
                role="alert"
                className="mb-6 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800"
              >
                We couldn&apos;t load your medicines. Please refresh the
                page and try again.
              </div>
            )}

            <section
              aria-label="Expiry summary"
              className="mb-6 grid overflow-hidden rounded-2xl border border-[#e5e1d8] bg-white sm:grid-cols-3"
            >
              <div className="border-b border-[#e5e1d8] p-5 sm:border-b-0 sm:border-r">
                <p className="text-sm text-[#77736c]">Total medicines</p>
                <p className="mt-1 font-serif text-3xl">
                  {medicines.length}
                </p>
              </div>

              <div className="border-b border-[#e5e1d8] p-5 sm:border-b-0 sm:border-r">
                <p className="text-sm text-[#77736c]">Expired</p>
                <p className="mt-1 font-serif text-3xl text-red-800">
                  {expiredCount}
                </p>
              </div>

              <div className="p-5">
                <p className="text-sm text-[#77736c]">
                  Expiring within five days
                </p>
                <p className="mt-1 font-serif text-3xl text-amber-800">
                  {expiringSoonCount}
                </p>
              </div>
            </section>

            <section className="overflow-hidden rounded-2xl border border-[#e5e1d8] bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5e1d8] px-5 py-4">
                <div>
                  <h2 className="text-sm font-semibold">All medicines</h2>
                  <p className="mt-1 text-xs text-[#858078]">
                    Earliest expiry first
                  </p>
                </div>

                <span className="text-xs text-[#77736c]">
                  {medicines.length} medicine
                  {medicines.length === 1 ? "" : "s"}
                </span>
              </div>

              {medicines.length === 0 && !error ? (
                <div className="px-6 py-14 text-center">
                  <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-[#e8f2ed] text-[#286b59]">
                    <Pill className="size-5" />
                  </div>
                  <h3 className="mt-4 font-serif text-xl">
                    No medicines yet
                  </h3>
                  <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-[#77736c]">
                    Add a medicine to start tracking its expiry date here.
                  </p>
                  <Link
                    href="/medicines/new"
                    className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#30342d] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#252820]"
                  >
                    Add medicine
                  </Link>
                </div>
              ) : (
                <ul className="divide-y divide-[#e8e3dc]">
                  {medicines.map((medicine) => {
                    const expiry = getExpiryStatus(
                      medicine.expiry_date,
                      today,
                    );

                    return (
                      <li key={medicine.id}>
                        <Link
                          href={`/medicines/${medicine.id}`}
                          className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-[#faf8f4] sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="flex min-w-0 items-start gap-3">
                            <div
                              className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border ${
                                expiry.rank === 0
                                  ? "border-red-200 bg-red-50 text-red-800"
                                  : expiry.rank === 1
                                    ? "border-amber-200 bg-amber-50 text-amber-800"
                                    : "border-[#e5e1d8] bg-[#f5f3ee] text-[#77736c]"
                              }`}
                            >
                              {expiry.rank <= 1 ? (
                                <AlertTriangle className="size-4" />
                              ) : (
                                <Pill className="size-4" />
                              )}
                            </div>

                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-[#25231f]">
                                {medicine.name}
                              </p>
                              {medicine.strength && (
                                <p className="mt-1 text-xs text-[#77736c]">
                                  {medicine.strength}
                                </p>
                              )}
                              {medicine.dosage && (
                                <p className="mt-1 text-xs text-[#77736c]">
                                  {medicine.dosage}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 sm:justify-end">
                            <div className="sm:text-right">
                              <p className="text-xs text-[#858078]">
                                Expiry date
                              </p>
                              <p className="mt-1 text-sm">
                                {medicine.expiry_date
                                  ? formatExpiryDate(medicine.expiry_date)
                                  : "Not recorded"}
                              </p>
                            </div>

                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs ${expiry.className}`}
                            >
                              {expiry.label}
                            </span>
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}

              {missingDateCount > 0 && (
                <div className="border-t border-[#e5e1d8] bg-[#f6f3ee] px-5 py-3 text-xs leading-5 text-[#77736c]">
                  {missingDateCount} medicine
                  {missingDateCount === 1 ? " has" : "s have"} no recorded
                  expiry date and appear at the bottom of the list.
                </div>
              )}
            </section>

            <div className="mt-6 flex items-start gap-3 rounded-xl border-l-2 border-[#c7d6c9] bg-[#f3f0e9] px-5 py-4">
              <CalendarClock className="mt-0.5 size-4 shrink-0 text-[#286b59]" />
              <p className="text-sm leading-6 text-[#77736c]">
                Always check the expiry printed on the medicine packaging.
                If a medicine has expired, consult a pharmacist about safe
                disposal and whether you need an alternative.
              </p>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
