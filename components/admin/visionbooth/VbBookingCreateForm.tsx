"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { createVbForBooking } from "@/app/actions/admin-visionbooth";
import type { AdminActionResult } from "@/app/actions/admin";
import { VbPlanOccasionFields, VbSetupPreview } from "@/components/admin/visionbooth/VbPlanFields";
import { getPlan, type VbOccasionId, type VbPlanId } from "@/components/visionbooth/packages";

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="rounded-full bg-anthracite-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-anthracite-700 disabled:opacity-60">
      {pending ? "Wird eingerichtet …" : "VisionBooth einrichten"}
    </button>
  );
}

export function VbBookingCreateForm({ bookingId, plan: p0, occasion: o0, hasEmail, includedPrice = null, inPackage = false }: { bookingId: string; plan: VbPlanId; occasion: VbOccasionId; hasEmail: boolean; includedPrice?: number | null; inPackage?: boolean }) {
  const [open, setOpen] = useState(false);
  const [plan, setPlan] = useState(p0);
  const [occasion, setOccasion] = useState(o0);
  const [state, action] = useActionState<AdminActionResult, FormData>(createVbForBooking.bind(null, bookingId), {});

  if (!open) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-anthracite-500">
          {includedPrice != null
            ? `${inPackage ? "Im gebuchten Paket enthalten" : `Als Extra gebucht (${includedPrice} €)`} – wird bei der Bestätigung automatisch angelegt.`
            : "Noch keine digitale Fotobox zu dieser Buchung."}
        </p>
        <button type="button" onClick={() => setOpen(true)} className="rounded-full border border-anthracite-200 px-4 py-2 text-sm font-medium text-anthracite-800 hover:border-gold-400">
          + VisionBooth hinzufügen
        </button>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-4">
      <VbPlanOccasionFields plan={plan} occasion={occasion} onPlan={setPlan} onOccasion={setOccasion} />
      <VbSetupPreview plan={plan} occasion={occasion} />
      <p className="text-xs text-anthracite-500">Name, Datum, Kunde und E-Mail werden aus der Buchung übernommen.</p>
      {includedPrice != null ? (
        <p className="rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-800">Bezahlt über die Buchung ({inPackage ? "im Paket enthalten" : `${includedPrice} € als Extra`}) – wird nicht noch einmal berechnet.</p>
      ) : getPlan(plan).kind === "addon" && (
        <fieldset className="space-y-1.5 rounded-xl border border-anthracite-100 p-3 text-sm">
          <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-anthracite-400">Abrechnung</legend>
          <label className="flex items-center gap-2 text-anthracite-700">
            <input type="radio" name="price_mode" value="berechnet" defaultChecked /> Mit Preis ({getPlan(plan).price} €) – kommt zum Restbetrag bzw. als Nachzahlung
          </label>
          <label className="flex items-center gap-2 text-anthracite-700">
            <input type="radio" name="price_mode" value="gratis" /> Geschenkt (z. B. Testkunde, Stammkunde)
          </label>
        </fieldset>
      )}
      {hasEmail && (
        <label className="flex items-center gap-2 text-sm text-anthracite-700">
          <input type="checkbox" name="send_mail" defaultChecked className="h-4 w-4" /> Kunden-Link gleich per Mail schicken
        </label>
      )}
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      <div className="flex gap-3">
        <Submit />
        <button type="button" onClick={() => setOpen(false)} className="text-sm text-anthracite-500 hover:underline">
          Abbrechen
        </button>
      </div>
    </form>
  );
}
