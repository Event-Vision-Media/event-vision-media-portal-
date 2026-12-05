"use client";

import { useState, useTransition } from "react";
import { setReviewReceived } from "@/app/actions/review-received";

/** „Hat schon bewertet ✓“ – stoppt Bewertungsbitte in der Danke-Mail und die Erinnerung. */
export function ReviewReceivedButton({ bookingId, received }: { bookingId: string; received: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const toggle = (next: boolean) =>
    start(async () => {
      setError(null);
      const r = await setReviewReceived(bookingId, next);
      if (r.error) setError(r.error);
    });
  return (
    <div className="mt-2">
      {received ? (
        <button type="button" disabled={pending} onClick={() => toggle(false)} className="text-xs text-anthracite-400 underline hover:text-anthracite-600 disabled:opacity-50">
          {pending ? "…" : "Rückgängig"}
        </button>
      ) : (
        <button
          type="button"
          disabled={pending}
          onClick={() => toggle(true)}
          className="rounded-lg border border-gold-300 bg-gold-50 px-3 py-1.5 text-xs font-medium text-anthracite-800 hover:bg-gold-100 disabled:opacity-50"
        >
          {pending ? "Speichert …" : "Hat schon bewertet ✓"}
        </button>
      )}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
