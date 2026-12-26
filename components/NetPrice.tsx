"use client";

import { createContext, useContext } from "react";
import { toGross, VAT_RATE } from "@/lib/tax";

/**
 * Kundenportal, Firmen ab 2027: Preise zum Dazubuchen sind netto. app/dashboard/layout.tsx setzt den
 * Schalter einmal für alle Seiten – die Bausteine hier zeigen bei allen anderen Kunden einfach nichts an.
 */
const NetContext = createContext(false);

export function NetProvider({ net, children }: { net: boolean; children: React.ReactNode }) {
  return <NetContext.Provider value={net}>{children}</NetContext.Provider>;
}

const euro = (n: number) =>
  `${n.toLocaleString("de-DE", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })} €`;

/** Text für Rückfragen und Knöpfe: „ zzgl. 19 % MwSt. (177,31 €)“ – sonst leer. */
export function useNetText(): (price: number) => string {
  const net = useContext(NetContext);
  return (price) => (net && price > 0 ? ` zzgl. ${VAT_RATE} % MwSt. (${euro(toGross("zzgl", price))})` : "");
}

/** Kurzer Zusatz hinter einem Preis: „zzgl. 19 % MwSt. (177,31 €)“. */
export function NetHint({ price, className = "" }: { price: number; className?: string }) {
  const text = useNetText()(price);
  return text ? <span className={className}>{text}</span> : null;
}

/** Zeilen unter einer Netto-Summe: MwSt. und Betrag, der wirklich dazukommt. */
export function NetTotal({ sum, className = "" }: { sum: number; className?: string }) {
  const net = useContext(NetContext);
  if (!net || sum <= 0) return null;
  const gross = toGross("zzgl", sum);
  return (
    <div className={`space-y-0.5 text-xs ${className}`}>
      <div className="flex justify-between"><span>zzgl. {VAT_RATE} % MwSt.</span><span>{euro(Math.round((gross - sum) * 100) / 100)}</span></div>
      <div className="flex justify-between font-semibold"><span>Gesamt inkl. MwSt.</span><span>{euro(gross)}</span></div>
    </div>
  );
}

/** Beschriftung einer Summe: bei Firmen „Summe netto“, sonst der normale Text. */
export function SumLabel({ children }: { children: React.ReactNode }) {
  return <>{useContext(NetContext) ? "Summe netto" : children}</>;
}

/** Kleiner Zusatz hinter „Neuer Gesamtpreis“, wenn dieser schon die MwSt. enthält. */
export function NetGross() {
  return useContext(NetContext) ? <span className="font-normal"> inkl. {VAT_RATE} % MwSt.</span> : null;
}
