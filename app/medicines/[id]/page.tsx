
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { RemoveMedicineForm } from "@/components/medicines/remove-medicine-form";

type MedicineDetails = {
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

type Schedule = {
  id: string;
  dose: string;
  time: string;
  frequency: string;
  start_date: string;
  end_date: string | null;
  enabled: boolean;
};

type ScheduleTime = {
  id: string;
  time: string;
};

type MedicineDetailsPageProps = {
  params: Promise<{ id: string }>;
};

export default async function MedicineDetailsPage({
  params,
}: MedicineDetailsPageProps) {
  const { id } = await params;

  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/sign-in");
  }

  const { data: medicine, error: medicineError } = await supabase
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
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (medicineError) {
    console.error("Medicine details error:", medicineError);
  }

  if (!medicine) {
    notFound();
  }

  async function updateExpiryDate(formData: FormData) {
    "use server";

    const expiryDateValue = formData.get("expiry_date");

    if (
      expiryDateValue !== null &&
      typeof expiryDateValue !== "string"
    ) {
      throw new Error("Invalid expiry date.");
    }

    const expiryDate = expiryDateValue?.trim() || null;

    if (
      expiryDate !== null &&
      !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(expiryDate)
    ) {
      throw new Error("Please enter a valid expiry date.");
    }

    const actionSupabase = await createClient();

    const {
      data: { user: actionUser },
    } = await actionSupabase.auth.getUser();

    if (!actionUser) {
      redirect("/sign-in");
    }

    const { error: updateError } = await actionSupabase
      .from("medicines")
      .update({ expiry_date: expiryDate })
      .eq("id", id)
      .eq("user_id", actionUser.id)
      .eq("status", "active");

    if (updateError) {
      console.error("Expiry date update error:", updateError);
      throw new Error("Could not save the expiry date. Please try again.");
    }

    redirect(`/medicines/${id}`);
  }

  async function removeMedicine(formData: FormData) {
    "use server";

    const actionSupabase = await createClient();

    const {
      data: { user: actionUser },
    } = await actionSupabase.auth.getUser();

    if (!actionUser) {
      redirect("/sign-in");
    }

    // Soft-delete only this user's active medicine.
    const { data, error } = await actionSupabase
      .from("medicines")
      .update({
        status: "inactive",
        deleted_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("user_id", actionUser.id)
      .is("deleted_at", null)
      .select("id")
      .maybeSingle();

    if (error) {
      console.error("Medicine removal error:", error);
      throw new Error("Could not remove this medicine. Please try again.");
    }

    if (!data) {
      throw new Error(
        "This medicine could not be removed. It may already be inactive."
      );
    }

    redirect("/medicines");
  }

  const { data: schedule, error: scheduleError } = await supabase
    .from("schedules")
    .select(`
      id,
      dose,
      time,
      frequency,
      start_date,
      end_date,
      enabled
    `)
    .eq("medicine_id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (scheduleError) {
    console.error("Schedule loading error:", scheduleError);
  }

  const medicineSchedule = schedule as Schedule | null;

  // Load all dose times for this schedule.
  let scheduleTimes: ScheduleTime[] = [];

  if (medicineSchedule) {
    const { data: scheduleTimeRows, error: scheduleTimesError } =
      await supabase
        .from("schedule_times")
        .select("id, time")
        .eq("schedule_id", medicineSchedule.id)
        .order("time", { ascending: true });

    if (scheduleTimesError) {
      console.error("Schedule times loading error:", scheduleTimesError);
    } else if (scheduleTimeRows && scheduleTimeRows.length > 0) {
      scheduleTimes = scheduleTimeRows as ScheduleTime[];
    } else {
      // Backward compatibility for older schedules.
      scheduleTimes = [
        {
          id: "legacy-time",
          time: medicineSchedule.time,
        },
      ];
    }
  }

  function formatExpiryDate(date: string | null) {
    if (!date) {
      return "Not added";
    }

    return new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  }

  function formatDate(date: string) {
    return new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  }

  function formatTime(time: string) {
    const [hours, minutes] = time.slice(0, 5).split(":").map(Number);

    const date = new Date();
    date.setHours(hours, minutes, 0, 0);

    return date.toLocaleTimeString("en-IN", {
      hour: "numeric",
      minute: "2-digit",
    });
  }

  function formatStrength(strength: string | null) {
    if (!strength) {
      return "—";
    }

    if (strength.includes("650/1 milligram/Tablet")) {
      return "650 mg";
    }

    return strength;
  }

  return (
    <main className="min-h-screen bg-[#f7f5f0] px-6 py-10 text-[#252525]">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/medicines"
          className="text-sm text-[#68705f] underline underline-offset-4"
        >
          ← Back to medicines
        </Link>

        {/* Medicine header */}
        <header className="mt-8">
          <p className="mb-2 text-sm font-medium text-[#68705f]">
            PANACEA
          </p>

          <div className="flex items-start justify-between gap-6">
            <div>
              <h1 className="text-4xl font-semibold tracking-tight">
                {medicine.name}
              </h1>

              <p className="mt-2 text-[#55534e]">
                {medicine.active_ingredient ||
                  "Active ingredient unavailable"}

                {medicine.strength
                  ? ` · ${formatStrength(medicine.strength)}`
                  : ""}
              </p>
            </div>

            <span className="rounded-full bg-[#eef0e9] px-3 py-1 text-xs font-medium text-[#59604f]">
              {medicine.status === "active" ? "Active" : "Inactive"}
            </span>
          </div>
        </header>

        {/* Medication information */}
        <section className="mt-8 rounded-2xl border border-[#dedbd3] bg-white p-6">
          <h2 className="text-lg font-semibold">
            Medication information
          </h2>

          <div className="mt-6 divide-y divide-[#ebe8e0]">
            <div className="flex justify-between gap-6 py-4">
              <span className="text-sm text-[#77746d]">Medicine</span>
              <span className="text-right text-sm font-medium">
                {medicine.name}
              </span>
            </div>

            <div className="flex justify-between gap-6 py-4">
              <span className="text-sm text-[#77746d]">
                Active ingredient
              </span>
              <span className="text-right text-sm font-medium">
                {medicine.active_ingredient || "—"}
              </span>
            </div>

            <div className="flex justify-between gap-6 py-4">
              <span className="text-sm text-[#77746d]">Strength</span>
              <span className="text-right text-sm font-medium">
                {formatStrength(medicine.strength)}
              </span>
            </div>

            <div className="flex justify-between gap-6 py-4">
              <span className="text-sm text-[#77746d]">Dosage</span>
              <span className="text-right text-sm font-medium">
                {medicine.dosage || "—"}
              </span>
            </div>

            <div className="flex justify-between gap-6 py-4">
              <span className="text-sm text-[#77746d]">Frequency</span>
              <span className="text-right text-sm font-medium">
                {medicine.frequency || "—"}
              </span>
            </div>

            <div className="flex justify-between gap-6 py-4">
              <span className="text-sm text-[#77746d]">Expiry date</span>
              <span className="text-right text-sm font-medium">
                {formatExpiryDate(medicine.expiry_date)}
              </span>
            </div>

            <div className="flex justify-between gap-6 py-4">
              <span className="text-sm text-[#77746d]">Batch number</span>
              <span className="text-right text-sm font-medium">
                {medicine.batch_number || "—"}
              </span>
            </div>
          </div>
        </section>

        {/* Edit expiry date */}
        <section className="mt-6 rounded-2xl border border-[#dedbd3] bg-white p-6">
          <h2 className="text-lg font-semibold">Update expiry date</h2>

          <p className="mt-2 text-sm leading-6 text-[#77746d]">
            Enter the expiry date printed on the medicine packaging. Leave it
            blank if the date is not available.
          </p>

          {medicine.status === "active" ? (
            <form
              action={updateExpiryDate}
              className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end"
            >
              <div className="flex-1">
                <label
                  htmlFor="expiry_date"
                  className="mb-2 block text-sm font-medium text-[#55534e]"
                >
                  Expiry date
                </label>

                <input
                  id="expiry_date"
                  name="expiry_date"
                  type="date"
                  defaultValue={medicine.expiry_date ?? ""}
                  className="min-h-12 w-full rounded-xl border border-[#d8d5ce] bg-white px-4 text-sm outline-none focus:border-[#777b69]"
                />
              </div>

              <button
                type="submit"
                className="min-h-12 rounded-xl bg-[#30342d] px-5 py-3 text-sm font-medium text-white transition hover:bg-[#252820]"
              >
                Save expiry date
              </button>
            </form>
          ) : (
            <p className="mt-4 text-sm text-[#77746d]">
              This medicine is inactive. Its details are available for
              reference only.
            </p>
          )}
        </section>

        {/* Instructions */}
        <section className="mt-6 rounded-2xl border border-[#dedbd3] bg-white p-6">
          <h2 className="text-lg font-semibold">Instructions</h2>

          {medicine.instructions ? (
            <p className="mt-4 text-sm leading-6 text-[#55534e]">
              {medicine.instructions}
            </p>
          ) : (
            <p className="mt-4 text-sm text-[#77746d]">
              No additional instructions were added.
            </p>
          )}
        </section>

        {/* Schedule */}
        <section className="mt-6 rounded-2xl border border-[#dedbd3] bg-white p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold">Schedule</h2>
              <p className="mt-1 text-sm text-[#77746d]">
                Your medication schedule.
              </p>
            </div>

            {medicineSchedule && medicine.status === "active" && (
              <Link
                href={`/medicines/${medicine.id}/schedule`}
                className="shrink-0 text-sm font-medium text-[#59604f] underline underline-offset-4"
              >
                Edit schedule
              </Link>
            )}
          </div>

          {!medicineSchedule ? (
            <div className="mt-6 rounded-xl border border-dashed border-[#d8d5ce] bg-[#faf9f6] p-6 text-center">
              <p className="text-sm font-medium text-[#55534e]">
                No schedule created yet.
              </p>

              <p className="mt-2 text-xs leading-5 text-[#77746d]">
                Create a schedule to tell Panacea when you should take this
                medicine.
              </p>

              {medicine.status === "active" && (
                <Link
                  href={`/medicines/${medicine.id}/schedule`}
                  className="mt-4 inline-flex rounded-xl bg-[#30342d] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#252820]"
                >
                  Create schedule
                </Link>
              )}
            </div>
          ) : (
            <div className="mt-6 rounded-xl border border-[#e2dfd7] bg-[#faf9f6] p-5">
              <div className="flex items-start justify-between gap-5">
                <div>
                  <p className="text-sm font-medium text-[#77746d]">
                    {medicineSchedule.frequency}
                  </p>

                  <p className="mt-1 text-lg font-semibold">
                    {medicineSchedule.dose}
                  </p>
                </div>

                <span
                  className={
                    medicineSchedule.enabled
                      ? "rounded-full bg-[#eef0e9] px-3 py-1 text-xs font-medium text-[#59604f]"
                      : "rounded-full bg-[#f0efec] px-3 py-1 text-xs font-medium text-[#77746d]"
                  }
                >
                  {medicineSchedule.enabled ? "Active" : "Disabled"}
                </span>
              </div>

              <div className="mt-5">
                <p className="text-xs font-medium uppercase tracking-wide text-[#77746d]">
                  Dose time
                </p>

                <div className="mt-3 flex flex-wrap gap-2">
                  {scheduleTimes.map((scheduleTime, index) => (
                    <span
                      key={scheduleTime.id}
                      className="inline-flex rounded-lg border border-[#d8d5ce] bg-white px-3 py-2 text-sm font-medium"
                    >
                      {formatTime(scheduleTime.time)}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-5 border-t border-[#e5e2da] pt-4 text-xs leading-5 text-[#77746d]">
                <p>
                  Starts: {formatDate(medicineSchedule.start_date)}
                </p>

                <p>
                  Ends:{" "}
                  {medicineSchedule.end_date
                    ? formatDate(medicineSchedule.end_date)
                    : "No end date"}
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Remove medicine */}
        {medicine.status === "active" && (
          <RemoveMedicineForm action={removeMedicine} />
        )}

        {/* Disclaimer */}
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
