"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { updateAccessNotes, updateWifiInfo } from "@/app/actions/booking";
import { WIFI_MAX_LENGTH, WIFI_PRICE, type WifiState } from "@/lib/wifi";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { formatDateGerman, formatTimeGerman } from "@/lib/format";
import type { Booking } from "@/lib/types";
import { bookingHandover, HANDOVER_LABELS, TRAVEL } from "@/lib/catalog";
import { usesSie } from "@/lib/address";

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 text-sm">
      <span className="text-anthracite-400">{label}</span>
      <span className="text-right font-medium text-anthracite-800">{value}</span>
    </div>
  );
}

function InfoBlock({
  title,
  date,
  time,
  timeWindow,
  contactName,
  contactPhone,
}: {
  title: string;
  date: string | null;
  time: string | null;
  timeWindow: string | null;
  contactName: string | null;
  contactPhone: string | null;
}) {
  const notSet = <span className="text-anthracite-400">Noch nicht festgelegt</span>;

  return (
    <div className="flex-1 rounded-xl border border-anthracite-100 bg-white p-4">
      <h3 className="mb-3 font-medium text-anthracite-800">{title}</h3>
      <div className="space-y-2">
        <DetailRow label="Datum" value={date ? formatDateGerman(date) : notSet} />
        <DetailRow
          label="Uhrzeit"
          value={
            time || timeWindow ? (
              <>
                {time && formatTimeGerman(time)}
                {time && timeWindow && " · "}
                {timeWindow}
              </>
            ) : (
              notSet
            )
          }
        />
        <DetailRow
          label="Ansprechpartner"
          value={
            contactName || contactPhone ? (
              <span className="flex flex-col items-end">
                {contactName && <span>{contactName}</span>}
                {contactPhone && (
                  <a href={`tel:${contactPhone.replace(/\s+/g, "")}`} className="text-gold-700 underline">
                    {contactPhone}
                  </a>
                )}
              </span>
            ) : (
              notSet
            )
          }
        />
      </div>
    </div>
  );
}

export function DeliveryPickupSection({ booking, wifi = { needed: false }, wifiExtraId = null }: { booking: Booking; wifi?: WifiState; wifiExtraId?: string | null }) {
  const router = useRouter();
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState(booking.access_notes ?? "");
  const [isPending, startTransition] = useTransition();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  function handleSaveNotes() {
    setErrorMessage(null);
    startTransition(async () => {
      const result = await updateAccessNotes(notesDraft);
      if (result.error) {
        setErrorMessage(result.error);
        return;
      }
      setIsEditingNotes(false);
      router.refresh();
    });
  }

  const handover = bookingHandover(booking.inquiry_items);
  const labels = HANDOVER_LABELS[handover];
  const sie = usesSie(booking);
  const intro = {
    lieferung: sie ? "Hier sehen Sie, wann und von wem die Technik geliefert und wieder abgeholt wird." : "Hier seht ihr, wann und von wem die Technik geliefert und wieder abgeholt wird.",
    abholung: sie
      ? `Sie holen die Technik bei uns ab (${TRAVEL.origin}) und bringen sie wieder zurück. Hier sehen Sie die vereinbarten Termine.`
      : `Ihr holt die Technik bei uns ab (${TRAVEL.origin}) und bringt sie wieder zurück. Hier seht ihr die vereinbarten Termine.`,
    versand: sie ? "Wir schicken Ihnen die Technik per Paket zu. Hier sehen Sie, wann sie verschickt wird und wann sie zurück soll." : "Wir schicken euch die Technik per Paket zu. Hier seht ihr, wann sie verschickt wird und wann sie zurück soll.",
  }[handover];

  return (
    <Card>
      <h2 className="font-serif text-lg font-semibold text-anthracite-800">{labels.title}</h2>
      <p className="mt-1 text-sm text-anthracite-500">{intro}</p>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        <InfoBlock
          title={labels.first}
          date={booking.delivery_date}
          time={booking.delivery_time}
          timeWindow={booking.delivery_time_window}
          contactName={booking.delivery_contact_name}
          contactPhone={booking.delivery_contact_phone}
        />
        <InfoBlock
          title={labels.second}
          date={booking.pickup_date}
          time={booking.pickup_time}
          timeWindow={booking.pickup_time_window}
          contactName={booking.pickup_contact_name}
          contactPhone={booking.pickup_contact_phone}
        />
      </div>

      {handover === "lieferung" && (
      <div className="mt-4">
        <div className="flex items-center justify-between gap-2">
          <label className="text-sm font-medium text-anthracite-600">
            Besonderheiten zur Lieferung / Zugangshinweise
          </label>
          {!isEditingNotes && (
            <button
              type="button"
              onClick={() => setIsEditingNotes(true)}
              className="flex-none text-xs font-medium text-anthracite-500 hover:text-anthracite-800"
            >
              {booking.access_notes ? "Bearbeiten" : "Hinzufügen"}
            </button>
          )}
        </div>

        {isEditingNotes ? (
          <div className="mt-2 space-y-3">
            <textarea
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              rows={3}
              placeholder="Bitte geben Sie wichtige Informationen für die Anlieferung an, z. B. Treppen, fehlender Aufzug, Etage, enge Zufahrt, Hinterhof, Parkplatzsituation, Klingelschild, Zugangscode oder sonstige Hinweise."
              className="input-field"
              autoFocus
            />
            {errorMessage && <p className="text-sm text-red-600">{errorMessage}</p>}
            <div className="flex gap-3">
              <Button
                variant="ghost"
                className="flex-1"
                disabled={isPending}
                onClick={() => {
                  setNotesDraft(booking.access_notes ?? "");
                  setIsEditingNotes(false);
                  setErrorMessage(null);
                }}
              >
                Abbrechen
              </Button>
              <Button className="flex-1" disabled={isPending} onClick={handleSaveNotes}>
                {isPending ? "Speichert…" : "Speichern"}
              </Button>
            </div>
          </div>
        ) : (
          <p className="mt-2 rounded-lg bg-anthracite-50 px-3 py-2.5 text-sm text-anthracite-700">
            {booking.access_notes || (
              <span className="text-anthracite-400">Keine Angaben hinterlegt.</span>
            )}
          </p>
        )}
      </div>
      )}

      {wifi.needed && <WifiBlock sie={sie} wifi={wifi} extraId={wifiExtraId} pickup={handover !== "lieferung"} />}
    </Card>
  );
}

/** WLAN der Location eintragen – oder Router dazubuchen (für den Foto-Download per QR-Code). */
function WifiBlock({ sie, wifi, extraId, pickup }: { sie: boolean; wifi: Extract<WifiState, { needed: true }>; extraId: string | null; pickup: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(wifi.info ?? "");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (wifi.router) {
    return (
      <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-sm text-emerald-900">
        📶 <strong>WLAN:</strong>{" "}
        {pickup
          ? sie ? "Der mobile WLAN-Router ist dabei – Sie müssen sich um kein WLAN kümmern." : "Der mobile WLAN-Router ist dabei – ihr müsst euch um kein WLAN kümmern."
          : sie ? "Unseren mobilen WLAN-Router bringen wir mit – Sie müssen sich um nichts kümmern." : "Unseren mobilen WLAN-Router bringen wir mit – ihr müsst euch um nichts kümmern."}
      </div>
    );
  }

  const save = () => {
    setError(null);
    start(async () => {
      const r = await updateWifiInfo(draft);
      if (r.error) return setError(r.error);
      setEditing(false);
      router.refresh();
    });
  };

  return (
    <div className="mt-4 rounded-xl border border-gold-200 bg-gold-50/50 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-anthracite-800">📶 WLAN der Location</p>
          <p className="mt-0.5 text-xs leading-relaxed text-anthracite-500">
            {sie
              ? "Damit Ihre Gäste die Fotos direkt per QR-Code aufs Handy laden können, brauchen wir vor Ort Internet. Bitte fragen Sie bei der Location nach Netzwerkname und Passwort."
              : "Damit eure Gäste die Fotos direkt per QR-Code aufs Handy laden können, brauchen wir vor Ort Internet. Frag am besten bei der Location nach Netzwerkname und Passwort."}
          </p>
        </div>
        {!editing && wifi.info && (
          <button type="button" onClick={() => setEditing(true)} className="flex-none text-xs font-medium text-anthracite-500 hover:text-anthracite-800">
            Bearbeiten
          </button>
        )}
      </div>

      {editing || !wifi.info ? (
        <div className="mt-3 space-y-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={2}
            maxLength={WIFI_MAX_LENGTH}
            placeholder={"Netzwerkname: Schloss-Gaeste\nPasswort: …"}
            className="input-field text-sm"
          />
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button className="flex-1" disabled={pending || !draft.trim()} onClick={save}>
              {pending ? "Speichert…" : "WLAN speichern"}
            </Button>
            {editing && (
              <Button variant="ghost" disabled={pending} onClick={() => { setDraft(wifi.info ?? ""); setEditing(false); setError(null); }}>
                Abbrechen
              </Button>
            )}
          </div>
        </div>
      ) : (
        <p className="mt-2 whitespace-pre-line rounded-lg bg-white px-3 py-2 text-sm text-anthracite-700">{wifi.info}</p>
      )}

      {extraId && (
        <p className="mt-3 border-t border-gold-200 pt-3 text-sm text-anthracite-600">
          Kein WLAN oder schlechter Empfang?{" "}
          <Link href={`/dashboard/event-highlights?extra=${extraId}`} className="font-semibold text-gold-700 underline">
            Mobilen WLAN-Router dazubuchen (+{WIFI_PRICE} €)
          </Link>
        </p>
      )}
    </div>
  );
}
