"use client";

import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { savePhotoGame, type PhotoGameActionResult } from "@/app/actions/photo-game";
import { PHOTO_GAME, PHOTO_MAX_CUSTOM_TASKS, PHOTO_MAX_NAMES_LENGTH, PHOTO_OCCASIONS, photoGameTitle, type PhotoOccasion } from "@/lib/photo-game";

const initial: PhotoGameActionResult = {};

export function PhotoGameSettings({
  sie,
  occasion: initialOccasion,
  names: initialNames,
  age: initialAge,
  customTasks,
  gameHref,
  printHref,
}: {
  sie: boolean;
  occasion: PhotoOccasion;
  names: string;
  age: number | null;
  customTasks: string[];
  gameHref: string;
  printHref: string;
}) {
  const [state, action] = useFormState(savePhotoGame, initial);
  const [occasion, setOccasion] = useState<PhotoOccasion>(initialOccasion);
  const [names, setNames] = useState(initialNames);
  const [age, setAge] = useState(initialAge ? String(initialAge) : "");
  const t = (du: string, s: string) => (sie ? s : du);
  const o = PHOTO_GAME[occasion];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row">
        <a href={printHref} className="inline-flex items-center justify-center rounded-xl bg-anthracite-800 px-5 py-3 text-sm font-medium text-white transition hover:bg-anthracite-700">
          QR-Code-Aufsteller drucken
        </a>
        <a href={gameHref} target="_blank" rel="noopener" className="inline-flex items-center justify-center rounded-xl border border-anthracite-200 bg-white px-5 py-3 text-sm font-medium text-anthracite-700 transition hover:border-gold-300 hover:bg-gold-50/60">
          Spiel ausprobieren ↗
        </a>
      </div>

      <form action={action} className="space-y-4 rounded-2xl border border-anthracite-100 bg-white p-4 sm:p-5">
        <div>
          <p className="mb-2 text-sm font-medium text-anthracite-700">Anlass</p>
          <div className="flex flex-wrap gap-2">
            {PHOTO_OCCASIONS.map((k) => (
              <label key={k} className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-sm transition ${occasion === k ? "border-anthracite-800 bg-anthracite-800 text-white" : "border-anthracite-200 text-anthracite-600 hover:border-anthracite-400"}`}>
                <input type="radio" name="occasion" value={k} checked={occasion === k} onChange={() => setOccasion(k)} className="sr-only" />
                {PHOTO_GAME[k].label}
              </label>
            ))}
          </div>
        </div>

        <div className={occasion === "geburtstag" ? "grid gap-3 sm:grid-cols-[1fr_9rem]" : ""}>
          <div className="min-w-0">
            <label htmlFor="pg-names" className="mb-1.5 block text-sm font-medium text-anthracite-700">{o.namesLabel}</label>
            <input id="pg-names" name="names" value={names} onChange={(e) => setNames(e.target.value)} maxLength={PHOTO_MAX_NAMES_LENGTH} placeholder={o.namesPlaceholder} className="input-field" />
          </div>
          {occasion === "geburtstag" && (
            <div>
              <label htmlFor="pg-age" className="mb-1.5 block text-sm font-medium text-anthracite-700">Wievielter? <span className="font-normal text-anthracite-400">(optional)</span></label>
              <input id="pg-age" name="age" inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="z. B. 50" className="input-field" />
            </div>
          )}
        </div>
        <p className="-mt-2 text-xs text-anthracite-400">
          {t("Überschrift für eure Gäste:", "Überschrift für Ihre Gäste:")}{" "}
          <span className="font-medium text-anthracite-600">{photoGameTitle({ occasion, names, age: occasion === "geburtstag" && age ? Number(age) : null })}</span>
        </p>

        <div>
          <label htmlFor="pg-tasks" className="mb-1.5 block text-sm font-medium text-anthracite-700">
            Eigene Foto-Aufgaben <span className="font-normal text-anthracite-400">(optional)</span>
          </label>
          <textarea
            id="pg-tasks"
            name="custom_tasks"
            rows={5}
            defaultValue={customTasks.join("\n")}
            placeholder={"Eine Aufgabe pro Zeile, z. B.\nStellt nach, wie Max beim Antrag vor Aufregung fast umgefallen ist.\nAlle zeigen ihr bestes Kegelclub-Gesicht."}
            className="input-field"
          />
          <p className="mt-1.5 text-xs text-anthracite-400">
            {t(
              `Bis zu ${PHOTO_MAX_CUSTOM_TASKS} Aufgaben, eine pro Zeile. Sie bekommen im Glücksrad ein eigenes Feld „Spezial“ – perfekt für Insider, die nur eure Gäste verstehen.`,
              `Bis zu ${PHOTO_MAX_CUSTOM_TASKS} Aufgaben, eine pro Zeile. Sie bekommen im Glücksrad ein eigenes Feld „Spezial“ – perfekt für Insider, die nur Ihre Gäste verstehen.`
            )}
          </p>
        </div>

        {state.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
        {state.success && <p className="text-sm text-emerald-700">✓ Gespeichert – {t("eure Gäste sehen die Änderung sofort.", "Ihre Gäste sehen die Änderung sofort.")}</p>}
        <SaveButton />
      </form>
    </div>
  );
}

function SaveButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="w-full rounded-xl bg-gold-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-gold-600 disabled:opacity-60 sm:w-auto">
      {pending ? "Wird gespeichert …" : "Speichern"}
    </button>
  );
}
