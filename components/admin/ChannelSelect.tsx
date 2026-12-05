"use client";

import { useState, useTransition } from "react";
import { setBookingChannel } from "@/app/actions/booking-channel";
import { DIRECT_CHANNELS } from "@/lib/direct-channels";

/** Herkunft einer selbst angelegten Buchung – speichert direkt beim Auswählen. */
export function ChannelSelect({ bookingId, channel }: { bookingId: string; channel: string }) {
  const [value, setValue] = useState(channel);
  const [state, setState] = useState<"" | "ok" | string>("");
  const [pending, start] = useTransition();
  return (
    <span className="flex items-center gap-2">
      <select
        value={value}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value;
          const before = value;
          setValue(next);
          start(async () => {
            const r = await setBookingChannel(bookingId, next);
            if (r.error) {
              setValue(before);
              setState(r.error);
            } else setState("ok");
          });
        }}
        className="rounded-lg border border-anthracite-200 bg-white px-2 py-1 text-xs text-anthracite-700"
      >
        {!value && <option value="">ohne Angabe</option>}
        {DIRECT_CHANNELS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
      </select>
      {pending ? <span className="text-xs text-anthracite-400">…</span> : state === "ok" ? <span className="text-xs text-emerald-700">✓</span> : state ? <span className="text-xs text-red-600">{state}</span> : null}
    </span>
  );
}
