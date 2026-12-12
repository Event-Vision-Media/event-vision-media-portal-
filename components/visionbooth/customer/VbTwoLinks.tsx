"use client";

import { useEffect, useState } from "react";

/** Einmaliger, kleiner Hinweis: dieser Bereich ist nur für den Gastgeber – Gäste bekommen den QR-Code. */
export function VbTwoLinks() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    try {
      setShow(!localStorage.getItem("vb-two-links-ok"));
    } catch {
      /* privater Modus: einfach nicht zeigen */
    }
  }, []);
  if (!show) return null;
  return (
    <div className="vb-fade mt-5 flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-[13px] leading-snug text-white/75">
      <span className="flex-1">
        🔒 <strong className="text-white">Dieser Bereich ist nur für euch.</strong> Eure Gäste bekommen den QR-Code bzw. Gäste-Link.
      </span>
      <button
        type="button"
        onClick={() => {
          setShow(false);
          try {
            localStorage.setItem("vb-two-links-ok", "1");
          } catch {
            /* egal */
          }
        }}
        className="flex-none rounded-full bg-white/10 px-3 py-1.5 text-[12px] font-semibold text-white"
      >
        OK
      </button>
    </div>
  );
}
