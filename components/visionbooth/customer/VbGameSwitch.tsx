"use client";

import { useState, useTransition } from "react";

/** Großer An/Aus-Schalter für ein Spiel – speichert sofort. */
export function VbGameSwitch({ on, label, toggle }: { on: boolean; label: string; toggle: (on: boolean) => Promise<{ error?: string }> }) {
  const [state, setState] = useState(on);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <span className="flex flex-none items-center gap-2">
      <span className={`text-[11px] font-semibold ${state ? "text-[color:var(--vbx-gold)]" : "text-white/45"}`}>{state ? "An" : "Aus"}</span>
      <button
        type="button"
        role="switch"
        aria-checked={state}
        aria-label={`${label} ${state ? "ausschalten" : "einschalten"}`}
        disabled={pending}
        onClick={() => {
          const next = !state;
          setState(next);
          setError(null);
          start(async () => {
            const r = await toggle(next);
            if (r?.error) {
              setState(!next);
              setError(r.error);
            }
          });
        }}
        className={`relative h-8 w-14 rounded-full transition ${state ? "bg-[color:var(--vbx-gold)]" : "bg-white/15"} ${pending ? "opacity-70" : ""}`}
      >
        <span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${state ? "left-7" : "left-1"}`} />
      </button>
      {error && <span className="max-w-[8rem] text-[11px] text-red-300">{error}</span>}
    </span>
  );
}
