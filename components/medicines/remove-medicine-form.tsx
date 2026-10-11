"use client";

import { useState } from "react";

type RemoveMedicineFormProps = {
  action: (formData: FormData) => void | Promise<void>;
};

export function RemoveMedicineForm({
  action,
}: RemoveMedicineFormProps) {
  const [confirming, setConfirming] = useState(false);

  return (
    <section className="mt-6 rounded-2xl border border-[#dedbd3] bg-white p-6">
      {confirming ? (
        <div className="rounded-xl bg-[#faf5f2] p-4">
          <p className="text-sm font-medium text-[#8e3428]">
            Remove medicine from your active Medicine Library?
          </p>

          <p className="mt-2 text-xs leading-5 text-[#77746d]">
            Its records will be retained. This medicine will no longer
            appear in your active library.
          </p>

          <div className="mt-4 flex flex-wrap justify-end gap-3">
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="rounded-lg border border-[#d8d5ce] px-4 py-2 text-sm font-medium text-[#55534e] transition hover:bg-white"
            >
              Cancel
            </button>

            <form action={action}>
              <button
                type="submit"
                className="rounded-lg bg-[#a43e30] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#873126]"
              >
                Yes, remove medicine
              </button>
            </form>
          </div>
        </div>
      ) : (
        <>
          <h2 className="text-lg font-semibold text-[#8e3428]">
            Remove medicine
          </h2>

          <p className="mt-2 text-sm leading-6 text-[#77746d]">
            This will remove the medicine from your active medicine library.
            Its record will be retained rather than permanently deleted.
          </p>

          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="mt-5 min-h-11 rounded-xl border border-[#e5bdb5] px-5 py-2.5 text-sm font-medium text-[#a43e30] transition hover:bg-[#fff6f4]"
          >
            Remove medicine
          </button>
        </>
      )}
    </section>
  );
}