"use client";

import React, { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { useRouter } from "next/navigation";

type MedicineResult = {
  medicineSctid: string;
  medicineName: string;
  "brand.brandName"?: string;
  "manufacturer.manufacturerName"?: string;
  "manufacturer.country"?: string;
  genericDetail?: {
    name?: string;
    doseForm?: string;
    routeOfAdministration?: string;
    composition?: {
      substanceName?: string;
      unit?: string;
      strength?: string;
    }[];
  };
};

export default function AddMedicinePage() {
  const supabase = createClient();
  const router = useRouter();

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MedicineResult[]>([]);
  const [selectedMedicine, setSelectedMedicine] =
    useState<MedicineResult | null>(null);

  const [dosage, setDosage] = useState("");
  const [frequency, setFrequency] = useState("");
  const [instructions, setInstructions] = useState("");
  const [batchNumber, setBatchNumber] = useState("");
  const [expiryDate, setExpiryDate] = useState("");

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function searchMedicine(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!query.trim() || loading) return;

    setLoading(true);
    setError("");
    setSuccess("");
    setResults([]);

    try {
      const response = await fetch(
        `/api/medicines/search?q=${encodeURIComponent(query.trim())}`
      );

      if (!response.ok) {
        throw new Error("Medicine search failed.");
      }

      const data = await response.json();
      const medicines: MedicineResult[] = data.results ?? [];

      setResults(medicines);

      if (!medicines.length) {
        setError("No medicine found. Try a broader medicine name.");
      }
    } catch (error) {
      console.error(error);

      setError(
        error instanceof Error && error.message === "Medicine search failed."
          ? error.message
          : "Unable to search medicines right now."
      );
    } finally {
      setLoading(false);
    }
  }

  function selectMedicine(medicine: MedicineResult) {
    setSelectedMedicine(medicine);
    setError("");
    setSuccess("");
    setResults([]);
  }

  function changeMedicine() {
    setSelectedMedicine(null);
    setDosage("");
    setFrequency("");
    setInstructions("");
    setBatchNumber("");
    setExpiryDate("");
    setError("");
    setSuccess("");
  }

  async function saveMedicine(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!selectedMedicine || saving) return;

    const submitter = (event.nativeEvent as SubmitEvent)
      .submitter as HTMLButtonElement | null;

    const createSchedule = submitter?.value === "schedule";

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        throw new Error("You must be signed in to save a medicine.");
      }

      const ingredient =
        selectedMedicine.genericDetail?.composition?.[0];

      const { data: savedMedicine, error: insertError } =
        await supabase
          .from("medicines")
          .insert({
            user_id: user.id,
            name:
              selectedMedicine["brand.brandName"] ||
              selectedMedicine.medicineName,
            active_ingredient: ingredient?.substanceName || null,
            strength: ingredient
              ? `${ingredient.strength} ${ingredient.unit}`
              : null,
            dosage: dosage.trim() || null,
            frequency: frequency.trim() || null,
            instructions: instructions.trim() || null,
            barcode: null,
            gtin: null,
            batch_number: batchNumber.trim() || null,
            expiry_date: expiryDate || null,

            // A medicine must have an enabled schedule before becoming active.
            status: "inactive",
          })
          .select("id")
          .single();

      if (insertError) {
        throw insertError;
      }

      if (!savedMedicine?.id) {
        throw new Error(
          "Medicine was saved, but its ID could not be retrieved."
        );
      }

      if (createSchedule) {
        router.push(`/medicines/${savedMedicine.id}/schedule`);
      } else {
        router.push("/medicines");
      }

      router.refresh();
    } catch (error) {
      console.error("Error saving medicine:", error);

      setError(
        error instanceof Error
          ? error.message
          : "Unable to save medicine. Please try again."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f7f5f0] px-6 py-12 text-[#252525]">
      <div className="mx-auto max-w-3xl">
        {!selectedMedicine ? (
          <>
            <Link
              href="/dashboard"
              className="text-sm text-[#77746d] underline-offset-4 transition-colors hover:text-[#25231f] hover:underline"
            >
              ← Back to dashboard
            </Link>

            <div className="mb-10 mt-6">
              <p className="mb-2 text-sm font-medium text-[#68705f]">
                PANACEA
              </p>

              <h1 className="text-4xl font-semibold tracking-tight">
                Add a medicine
              </h1>

              <p className="mt-3 max-w-xl text-[#66645f]">
                Search for your medicine and select the product that matches
                your prescription or package.
              </p>
            </div>

            <form onSubmit={searchMedicine} className="flex gap-3">
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="e.g. Dolo 650"
                required
                className="min-h-12 flex-1 rounded-xl border border-[#d8d5ce] bg-white px-4 outline-none focus:border-[#777b69]"
              />

              <button
                type="submit"
                disabled={loading || !query.trim()}
                className="min-h-12 rounded-xl bg-[#30342d] px-6 font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading ? "Searching..." : "Search"}
              </button>
            </form>

            {error && (
              <p role="alert" className="mt-4 text-sm text-[#8a4b42]">
                {error}
              </p>
            )}

            <section className="mt-8 space-y-4">
              {results.map((medicine) => (
                <article
                  key={medicine.medicineSctid}
                  className="rounded-2xl border border-[#dedbd3] bg-white p-6"
                >
                  <h2 className="text-xl font-semibold">
                    {medicine["brand.brandName"] ||
                      medicine.medicineName}
                  </h2>

                  <p className="mt-1 text-[#55534e]">
                    {medicine.genericDetail?.name ||
                      "Generic information unavailable"}
                  </p>

                  {medicine.genericDetail?.composition?.map(
                    (ingredient, index) => (
                      <p
                        key={`${ingredient.substanceName ?? "ingredient"}-${index}`}
                        className="mt-2 text-sm text-[#66645f]"
                      >
                        {ingredient.substanceName} —{" "}
                        {ingredient.strength} {ingredient.unit}
                      </p>
                    )
                  )}

                  <div className="mt-4 grid gap-2 text-sm text-[#66645f]">
                    <p>
                      <strong>Form:</strong>{" "}
                      {medicine.genericDetail?.doseForm || "—"}
                    </p>

                    <p>
                      <strong>Manufacturer:</strong>{" "}
                      {medicine["manufacturer.manufacturerName"] || "—"}
                    </p>

                    <p>
                      <strong>Country:</strong>{" "}
                      {medicine["manufacturer.country"] || "—"}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => selectMedicine(medicine)}
                    className="mt-6 rounded-xl border border-[#30342d] px-5 py-2.5 text-sm font-medium transition-colors hover:bg-[#f2f0e9]"
                  >
                    Select medicine
                  </button>
                </article>
              ))}
            </section>
          </>
        ) : (
          <>
            <div className="mb-8">
              <Link
                href="/dashboard"
                className="text-sm text-[#77746d] underline-offset-4 transition-colors hover:text-[#25231f] hover:underline"
              >
                ← Back to dashboard
              </Link>

              <p className="mb-2 mt-6 text-sm font-medium text-[#68705f]">
                PANACEA
              </p>

              <h1 className="text-4xl font-semibold tracking-tight">
                Set up your medicine
              </h1>

              <p className="mt-3 max-w-xl text-[#66645f]">
                Confirm the medicine information and add the details from your
                prescription or package.
              </p>
            </div>

            <section className="rounded-2xl border border-[#dedbd3] bg-white p-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm text-[#77746d]">Medicine</p>

                  <h2 className="mt-1 text-2xl font-semibold">
                    {selectedMedicine["brand.brandName"] ||
                      selectedMedicine.medicineName}
                  </h2>

                  <p className="mt-1 text-[#55534e]">
                    {selectedMedicine.genericDetail?.name ||
                      "Generic information unavailable"}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={changeMedicine}
                  disabled={saving}
                  className="text-sm font-medium text-[#68705f] underline underline-offset-4 disabled:opacity-50"
                >
                  Change
                </button>
              </div>

              <div className="mt-6 grid gap-3 border-t border-[#ebe8e0] pt-6 text-sm text-[#66645f]">
                <p>
                  <strong>Active ingredient:</strong>{" "}
                  {selectedMedicine.genericDetail?.composition?.[0]
                    ?.substanceName || "—"}
                </p>

                <p>
                  <strong>Strength:</strong>{" "}
                  {selectedMedicine.genericDetail?.composition?.[0]
                    ? `${selectedMedicine.genericDetail.composition[0].strength} ${selectedMedicine.genericDetail.composition[0].unit}`
                    : "—"}
                </p>

                <p>
                  <strong>Form:</strong>{" "}
                  {selectedMedicine.genericDetail?.doseForm || "—"}
                </p>

                <p>
                  <strong>Manufacturer:</strong>{" "}
                  {selectedMedicine["manufacturer.manufacturerName"] || "—"}
                </p>
              </div>
            </section>

            <form onSubmit={saveMedicine} className="mt-6 space-y-6">
              <section className="rounded-2xl border border-[#dedbd3] bg-white p-6">
                <h2 className="text-lg font-semibold">
                  Your medication instructions
                </h2>

                <p className="mt-1 text-sm text-[#77746d]">
                  Enter the instructions given to you by your doctor,
                  pharmacist, or prescription.
                </p>

                <div className="mt-6 grid gap-5">
                  <div>
                    <label
                      htmlFor="dosage"
                      className="mb-2 block text-sm font-medium"
                    >
                      Dosage
                    </label>

                    <input
                      id="dosage"
                      value={dosage}
                      onChange={(event) => setDosage(event.target.value)}
                      placeholder="e.g. 1 tablet"
                      required
                      disabled={saving}
                      className="min-h-12 w-full rounded-xl border border-[#d8d5ce] bg-white px-4 outline-none focus:border-[#777b69] disabled:opacity-60"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="frequency"
                      className="mb-2 block text-sm font-medium"
                    >
                      Frequency
                    </label>

                    <input
                      id="frequency"
                      value={frequency}
                      onChange={(event) => setFrequency(event.target.value)}
                      placeholder="e.g. Twice a day"
                      required
                      disabled={saving}
                      className="min-h-12 w-full rounded-xl border border-[#d8d5ce] bg-white px-4 outline-none focus:border-[#777b69] disabled:opacity-60"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="instructions"
                      className="mb-2 block text-sm font-medium"
                    >
                      Instructions
                    </label>

                    <textarea
                      id="instructions"
                      value={instructions}
                      onChange={(event) =>
                        setInstructions(event.target.value)
                      }
                      placeholder="e.g. Take after food"
                      rows={3}
                      disabled={saving}
                      className="w-full rounded-xl border border-[#d8d5ce] bg-white px-4 py-3 outline-none focus:border-[#777b69] disabled:opacity-60"
                    />
                  </div>
                </div>
              </section>

              <section className="rounded-2xl border border-[#dedbd3] bg-white p-6">
                <h2 className="text-lg font-semibold">Package details</h2>

                <p className="mt-1 text-sm text-[#77746d]">
                  Optional details from your medicine package.
                </p>

                <div className="mt-6 grid gap-5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="batchNumber"
                      className="mb-2 block text-sm font-medium"
                    >
                      Batch number
                    </label>

                    <input
                      id="batchNumber"
                      value={batchNumber}
                      onChange={(event) =>
                        setBatchNumber(event.target.value)
                      }
                      placeholder="e.g. ABC123"
                      disabled={saving}
                      className="min-h-12 w-full rounded-xl border border-[#d8d5ce] bg-white px-4 outline-none focus:border-[#777b69] disabled:opacity-60"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="expiryDate"
                      className="mb-2 block text-sm font-medium"
                    >
                      Expiry date
                    </label>

                    <input
                      id="expiryDate"
                      type="date"
                      value={expiryDate}
                      onChange={(event) => setExpiryDate(event.target.value)}
                      disabled={saving}
                      className="min-h-12 w-full rounded-xl border border-[#d8d5ce] bg-white px-4 outline-none focus:border-[#777b69] disabled:opacity-60"
                    />
                  </div>
                </div>
              </section>

              {error && (
                <p role="alert" className="text-sm text-[#8a4b42]">
                  {error}
                </p>
              )}

              {success && (
                <p className="text-sm text-[#4d6549]">{success}</p>
              )}

              <div className="space-y-3">
                <button
                  type="submit"
                  name="next"
                  value="schedule"
                  disabled={saving}
                  className="min-h-12 w-full rounded-xl bg-[#30342d] px-6 font-medium text-white transition-colors hover:bg-[#454a40] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving ? "Saving medicine..." : "Save & Create Schedule"}
                </button>

                <button
                  type="submit"
                  name="next"
                  value="library"
                  disabled={saving}
                  className="min-h-12 w-full rounded-xl border border-[#d8d5ce] bg-white px-6 font-medium text-[#30342d] transition-colors hover:bg-[#f2f0e9] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving ? "Saving medicine..." : "Save Without Schedule"}
                </button>
              </div>
            </form>
          </>
        )}

        <p className="mt-10 text-xs leading-5 text-[#77746d]">
          Panacea provides medicine information for reference and medication
          management. It does not replace advice from a qualified healthcare
          professional. Always follow the instructions provided by your
          healthcare professional.
        </p>
      </div>
    </main>
  );
}