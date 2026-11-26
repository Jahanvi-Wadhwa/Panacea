"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Medicine = {
  id: string;
  name: string;
  active_ingredient: string | null;
  strength: string | null;
  dosage: string | null;
  frequency: string | null;
  instructions: string | null;
  batch_number: string | null;
  expiry_date: string | null;
  status: "active" | "inactive";
};

function getLocalDateString() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function isExpired(expiryDate: string | null) {
  return expiryDate !== null && expiryDate < getLocalDateString();
}

export default function MedicinesPage() {
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const supabase = createClient();

  const loadMedicines = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        throw new Error("You must be signed in to view your medicines.");
      }

      const { data, error: medicinesError } = await supabase
        .from("medicines")
        .select(`
          id,
          name,
          active_ingredient,
          strength,
          dosage,
          frequency,
          instructions,
          batch_number,
          expiry_date,
          status
        `)
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .order("created_at", { ascending: false });

      if (medicinesError) {
        throw medicinesError;
      }

      setMedicines((data ?? []) as Medicine[]);
    } catch (err) {
      console.error(err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load your medicines."
      );
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    void loadMedicines();
  }, [loadMedicines]);

  function formatExpiryDate(date: string | null) {
    if (!date) {
      return "Expiry not added";
    }

    return new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }

  function getDisplayStatus(medicine: Medicine) {
    if (isExpired(medicine.expiry_date)) {
      return "inactive";
    }

    return medicine.status;
  }

  async function deleteMedicine(medicine: Medicine) {
    setDeletingId(medicine.id);
    setConfirmingId(null);
    setError("");
    setNotice("");

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        throw new Error("Your session has expired. Please sign in again.");
      }

      const { data, error: updateError } = await supabase
        .from("medicines")
        .update({
          status: "inactive",
          deleted_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", medicine.id)
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .select("id, status, deleted_at")
        .maybeSingle();

      if (updateError) {
        throw updateError;
      }

      if (!data) {
        throw new Error(
          "The medicine was not removed. Please refresh and try again."
        );
      }

      setMedicines((current) =>
        current.filter((item) => item.id !== medicine.id)
      );

      setNotice(
        `${medicine.name} was removed from your medicine library.`
      );
    } catch (err) {
      console.error(err);

      setError(
        err instanceof Error
          ? err.message
          : "Couldn't remove this medicine. Please try again."
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <main className="min-h-screen bg-[#f7f5f0] px-6 py-10 text-[#252525]">
      <div className="mx-auto max-w-5xl">
        <Link
          href="/dashboard"
          className="text-sm text-[#77746d] underline-offset-4 transition-colors hover:text-[#25231f] hover:underline"
        >
          ← Back to dashboard
        </Link>

        <header className="mb-10 mt-6 flex items-end justify-between gap-6">
          <div>
            <p className="mb-2 text-sm font-medium text-[#68705f]">
              PANACEA
            </p>

            <h1 className="text-4xl font-semibold tracking-tight">
              Medicines
            </h1>

            <p className="mt-3 max-w-xl text-[#66645f]">
              Keep track of your medicines, their schedules, and expiry dates.
            </p>
          </div>

          <Link
            href="/medicines/new"
            className="rounded-xl bg-[#30342d] px-5 py-3 text-sm font-medium text-white"
          >
            + Add medicine
          </Link>
        </header>

        {loading && (
          <div className="rounded-2xl border border-[#dedbd3] bg-white p-8 text-[#66645f]">
            Loading your medicines...
          </div>
        )}

        {!loading && error && (
          <div
            role="alert"
            className="mb-5 rounded-2xl border border-[#e1c8c3] bg-white p-5 text-sm text-[#8a4b42]"
          >
            {error}
          </div>
        )}

        {!loading && notice && (
          <div
            role="status"
            className="mb-5 rounded-2xl border border-[#cbdcc9] bg-white p-5 text-sm text-[#426344]"
          >
            {notice}
          </div>
        )}

        {!loading && !error && medicines.length === 0 && (
          <section className="rounded-2xl border border-[#dedbd3] bg-white p-10 text-center">
            <div className="mx-auto max-w-md">
              <p className="text-sm font-medium text-[#68705f]">
                No medicines yet
              </p>

              <h2 className="mt-2 text-2xl font-semibold">
                Add your first medicine
              </h2>

              <p className="mt-3 text-sm leading-6 text-[#66645f]">
                Search for a medicine, confirm the product information, and
                add the medication instructions from your prescription or
                package.
              </p>

              <Link
                href="/medicines/new"
                className="mt-6 inline-flex rounded-xl bg-[#30342d] px-5 py-3 text-sm font-medium text-white"
              >
                Add medicine
              </Link>
            </div>
          </section>
        )}

        {!loading && medicines.length > 0 && (
          <section className="grid gap-5 md:grid-cols-2">
            {medicines.map((medicine) => {
              const status = getDisplayStatus(medicine);
              const isActive = status === "active";

              return (
                <article
                  key={medicine.id}
                  className="rounded-2xl border border-[#dedbd3] bg-white p-6 transition hover:border-[#bdb9af] hover:shadow-sm"
                >
                  <Link
                    href={`/medicines/${medicine.id}`}
                    className="block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#68705f]"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h2 className="text-xl font-semibold">
                          {medicine.name}
                        </h2>

                        <p className="mt-1 text-sm text-[#55534e]">
                          {medicine.active_ingredient ||
                            "Ingredient unavailable"}
                          {medicine.strength
                            ? ` · ${medicine.strength}`
                            : ""}
                        </p>
                      </div>

                      <span
                        className={`rounded-full px-3 py-1 text-xs font-medium ${
                          isActive
                            ? "bg-[#eef0e9] text-[#59604f]"
                            : "bg-[#f4e9e6] text-[#8a4b42]"
                        }`}
                      >
                        {isActive ? "Active" : "Inactive"}
                      </span>
                    </div>

                    <div className="mt-6 space-y-3 border-t border-[#ebe8e0] pt-5 text-sm">
                      <div className="flex justify-between gap-4">
                        <span className="text-[#77746d]">Dosage</span>
                        <span className="text-right font-medium">
                          {medicine.dosage || "—"}
                        </span>
                      </div>

                      <div className="flex justify-between gap-4">
                        <span className="text-[#77746d]">Frequency</span>
                        <span className="text-right font-medium">
                          {medicine.frequency || "—"}
                        </span>
                      </div>

                      <div className="flex justify-between gap-4">
                        <span className="text-[#77746d]">Expiry</span>
                        <span className="text-right font-medium">
                          {formatExpiryDate(medicine.expiry_date)}
                        </span>
                      </div>

                      {medicine.batch_number && (
                        <div className="flex justify-between gap-4">
                          <span className="text-[#77746d]">Batch</span>
                          <span className="text-right font-medium">
                            {medicine.batch_number}
                          </span>
                        </div>
                      )}
                    </div>

                    {medicine.instructions && (
                      <div className="mt-5 rounded-xl bg-[#f7f5f0] p-4">
                        <p className="text-xs font-medium uppercase tracking-wide text-[#77746d]">
                          Instructions
                        </p>

                        <p className="mt-1 text-sm leading-5 text-[#4f4d48]">
                          {medicine.instructions}
                        </p>
                      </div>
                    )}

                    {isExpired(medicine.expiry_date) && (
                      <p className="mt-4 text-xs font-medium text-[#a43e30]">
                        This medicine has expired.
                      </p>
                    )}

                    <div className="mt-5 text-xs font-medium text-[#68705f]">
                      View medicine details →
                    </div>
                  </Link>

                  <div className="mt-4 border-t border-[#ebe8e0] pt-4">
                    {confirmingId !== medicine.id ? (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => setConfirmingId(medicine.id)}
                          disabled={deletingId !== null}
                          className="rounded-lg border border-[#e1c8c3] px-4 py-2 text-sm font-medium text-[#8a4b42] transition hover:bg-[#fbf1ef] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          Remove medicine
                        </button>
                      </div>
                    ) : (
                      <div className="rounded-xl bg-[#faf5f2] p-4">
                        <p className="text-sm font-medium text-[#8e3428]">
                          Remove "{medicine.name}" from your Medicine Library?
                        </p>

                        <p className="mt-2 text-xs leading-5 text-[#77746d]">
                          Its records will be retained. This medicine will no
                          longer appear in your library.
                        </p>

                        <div className="mt-4 flex flex-wrap justify-end gap-3">
                          <button
                            type="button"
                            onClick={() => setConfirmingId(null)}
                            disabled={deletingId !== null}
                            className="rounded-lg border border-[#d8d5ce] px-4 py-2 text-sm font-medium text-[#55534e] transition hover:bg-white disabled:opacity-60"
                          >
                            Cancel
                          </button>

                          <button
                            type="button"
                            onClick={() => void deleteMedicine(medicine)}
                            disabled={deletingId !== null}
                            className="rounded-lg bg-[#a43e30] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#873126] disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {deletingId === medicine.id
                              ? "Removing..."
                              : "Yes, remove medicine"}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </section>
        )}

        <p className="mt-10 text-xs leading-5 text-[#77746d]">
          Panacea provides medicine information for reference and medication
          management. It does not replace advice from a qualified healthcare
          professional.
        </p>
      </div>
    </main>
  );
}