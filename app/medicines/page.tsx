"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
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

export default function MedicinesPage() {
  const supabase = createClient();

  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadMedicines() {
      setLoading(true);
      setError("");

      try {
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (userError || !user) {
          throw new Error(
            "You must be signed in to view your medicines."
          );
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
          .eq("status", "active")
          .order("created_at", { ascending: false });

        if (medicinesError) {
          throw medicinesError;
        }

        setMedicines(data ?? []);
      } catch (error) {
        console.error(error);

        setError(
          error instanceof Error
            ? error.message
            : "Unable to load your medicines."
        );
      } finally {
        setLoading(false);
      }
    }

    loadMedicines();
  }, []);

  function formatExpiryDate(date: string | null) {
    if (!date) {
      return "Expiry not added";
    }

    return new Date(`${date}T00:00:00`).toLocaleDateString(
      "en-IN",
      {
        day: "numeric",
        month: "short",
        year: "numeric",
      }
    );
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
        {/* Header */}
        <header className="mb-10 mt-6 flex items-end justify-between gap-6">
          <div>
            <p className="mb-2 text-sm font-medium text-[#68705f]">
              PANACEA
            </p>

            <h1 className="text-4xl font-semibold tracking-tight">
              Medicines
            </h1>

            <p className="mt-3 max-w-xl text-[#66645f]">
              Keep track of the medicines you are currently taking.
            </p>
          </div>

          <Link
            href="/medicines/new"
            className="rounded-xl bg-[#30342d] px-5 py-3 text-sm font-medium text-white"
          >
            + Add medicine
          </Link>
        </header>

        {/* Loading */}
        {loading && (
          <div className="rounded-2xl border border-[#dedbd3] bg-white p-8 text-[#66645f]">
            Loading your medicines...
          </div>
        )}

        {/* Error */}
        {!loading && error && (
          <div className="rounded-2xl border border-[#e1c8c3] bg-white p-8">
            <p className="text-sm text-[#8a4b42]">
              {error}
            </p>
          </div>
        )}

        {/* Empty state */}
        {!loading &&
          !error &&
          medicines.length === 0 && (
            <section className="rounded-2xl border border-[#dedbd3] bg-white p-10 text-center">
              <div className="mx-auto max-w-md">
                <p className="text-sm font-medium text-[#68705f]">
                  No medicines yet
                </p>

                <h2 className="mt-2 text-2xl font-semibold">
                  Add your first medicine
                </h2>

                <p className="mt-3 text-sm leading-6 text-[#66645f]">
                  Search for a medicine, confirm the product
                  information, and add the medication
                  instructions from your prescription or package.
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

        {/* Medicines */}
        {!loading &&
          !error &&
          medicines.length > 0 && (
            <section className="grid gap-5 md:grid-cols-2">
              {medicines.map((medicine) => (
                <Link
                  key={medicine.id}
                  href={`/medicines/${medicine.id}`}
                  className="block rounded-2xl border border-[#dedbd3] bg-white p-6 transition hover:border-[#bdb9af] hover:shadow-sm"
                >
                  {/* Medicine name */}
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

                    <span className="rounded-full bg-[#eef0e9] px-3 py-1 text-xs font-medium text-[#59604f]">
                      Active
                    </span>
                  </div>

                  {/* Medicine details */}
                  <div className="mt-6 space-y-3 border-t border-[#ebe8e0] pt-5 text-sm">

                    <div className="flex justify-between gap-4">
                      <span className="text-[#77746d]">
                        Dosage
                      </span>

                      <span className="text-right font-medium">
                        {medicine.dosage || "—"}
                      </span>
                    </div>

                    <div className="flex justify-between gap-4">
                      <span className="text-[#77746d]">
                        Frequency
                      </span>

                      <span className="text-right font-medium">
                        {medicine.frequency || "—"}
                      </span>
                    </div>

                    <div className="flex justify-between gap-4">
                      <span className="text-[#77746d]">
                        Expiry
                      </span>

                      <span className="text-right font-medium">
                        {formatExpiryDate(medicine.expiry_date)}
                      </span>
                    </div>

                    {medicine.batch_number && (
                      <div className="flex justify-between gap-4">
                        <span className="text-[#77746d]">
                          Batch
                        </span>

                        <span className="text-right font-medium">
                          {medicine.batch_number}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Instructions */}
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

                  {/* Details link */}
                  <div className="mt-5 text-xs font-medium text-[#68705f]">
                    View medicine details →
                  </div>
                </Link>
              ))}
            </section>
          )}

        {/* Disclaimer */}
        <p className="mt-10 text-xs leading-5 text-[#77746d]">
          Panacea provides medicine information for reference
          and medication management. It does not replace advice
          from a qualified healthcare professional.
        </p>
      </div>
    </main>
  );
}