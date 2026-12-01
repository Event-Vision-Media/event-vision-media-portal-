// Foto-Spiel: Gäste scannen neben Fotobox/Fotospiegel einen QR-Code, drehen am Glücksrad und bekommen
// eine Foto-Aufgabe. Inhalte hier (läuft auch im Browser), Daten in public.photo_games.
import { GAME_OCCASIONS, type GameOccasion } from "@/lib/guestbook-game";

export { GAME_OCCASIONS as PHOTO_OCCASIONS };
export type PhotoOccasion = GameOccasion;

/** Katalog-Extra (lib/catalog-data.json id „spiel“) und Name in public.extras */
export const PHOTO_EXTRA_ID = "spiel";
export const PHOTO_EXTRA_NAME = "Foto-Spiel";

export const PHOTO_MAX_CUSTOM_TASKS = 15;
export const PHOTO_MAX_TASK_LENGTH = 140;
export const PHOTO_MAX_NAMES_LENGTH = 60;

/** [Beschriftung im Rad, Aufgaben] – {n} = Namen, {n0} = Vorname, {age} = Alters-Aufgabe */
export type PhotoCategory = [string, string[]];

const JOKER: PhotoCategory = ["Joker", [
  "Freestyle! Die verrückteste Pose, die euch einfällt.",
  "Holt euch jemanden dazu, den ihr heute zum ersten Mal trefft.",
  "Alle springen – genau im Moment, wenn der Auslöser klickt.",
  "Ein Foto, auf dem nur eure Hände zu sehen sind.",
  "Stellt euch zu zweit spiegelverkehrt auf – wie Zwillinge.",
]];

const PROPS: PhotoCategory = ["Requisiten", [
  "Jeder schnappt sich das verrückteste Teil aus der Requisitenkiste.",
  "Tragt eure Requisiten – aber an der falschen Stelle.",
  "Tauscht Brillen, Hüte oder Krawatten untereinander.",
  "Verkleidet einen von euch so schräg wie möglich – mit allem, was da ist.",
  "Alle Schilder hoch – jeder sucht sich das passendste aus.",
]];

export const PHOTO_GAME: Record<PhotoOccasion, { label: string; defaultNames: string; namesLabel: string; namesPlaceholder: string; cats: PhotoCategory[] }> = {
  hochzeit: {
    label: "Hochzeit", defaultNames: "das Brautpaar", namesLabel: "Eure Namen", namesPlaceholder: "z. B. Anna & Max",
    cats: [
      ["Kussfoto", [
        "Alle schicken {n} gleichzeitig einen Luftkuss.",
        "Kussmund-Parade: der übertriebenste Kussmund gewinnt.",
        "Formt mit euren Händen ein großes Herz – und haltet es in die Kamera.",
        "Bussi-Kette: Jeder gibt dem Nachbarn ein Küsschen auf die Wange.",
        "Stellt den ersten Kuss von {n} nach – mit viel Gefühl.",
      ]],
      ["Nachgestellt", [
        "Stellt den Heiratsantrag nach – mit Kniefall!",
        "Das Jawort: Einer spielt den Standesbeamten, die anderen das Brautpaar.",
        "Der erste Tanz – friert genau in der Drehung ein.",
        "Brautstrauß-Wurf: Einer wirft, alle anderen hechten danach.",
        "Stellt das erste Date von {n} nach – so, wie ihr es euch vorstellt.",
      ]],
      ["Große Gefühle", [
        "Alle weinen vor Rührung – so dramatisch wie möglich.",
        "Euer Gesicht, wenn das Buffet eröffnet wird.",
        "Der Blick: „Ich hab's ja immer gewusst!“",
        "Schock! Jemand hat die Torte angeschnitten.",
        "Jubelsprung für {n}!",
      ]],
      ["Zukunft", [
        "Goldene Hochzeit: Zeigt euch als Rentner auf der Parkbank.",
        "Der erste Ehestreit – natürlich um die Fernbedienung.",
        "Familienfoto aus der Zukunft. Wer spielt die Kinder?",
        "Flitterwochen: Posiert, als läget ihr am Strand.",
        "So sieht der Sonntagmorgen bei {n} in zehn Jahren aus.",
      ]],
      PROPS,
      JOKER,
    ],
  },
  geburtstag: {
    label: "Geburtstag", defaultNames: "das Geburtstagskind", namesLabel: "Name des Geburtstagskinds", namesPlaceholder: "z. B. Sabine",
    cats: [
      ["Hoch soll {n0} leben", [
        "Hebt {n} hoch – oder tut zumindest sehr überzeugend so.",
        "Alle verbeugen sich tief vor {n}.",
        "Bildet mit euren Händen eine Krone über dem Kopf von {n}.",
        "Überreicht {n} ein unsichtbares, riesiges Geschenk.",
        "Gruppenumarmung für {n}!",
      ]],
      ["Zeitreise", [
        "Klassenfoto wie früher: steif, ernst und mit Seitenscheitel.",
        "Stellt nach, wie {n} als Kind geschmollt hat.",
        "Disco-Fieber: Alle in die Saturday-Night-Fever-Pose.",
        "Baut das erste Auto von {n} mit euren Körpern nach.",
        "Euer bester Tanzschritt aus der Jugend – eingefroren.",
      ]],
      ["Gesichter", [
        "Euer Blick, wenn die Kerzen auf der Torte nicht ausgehen.",
        "Überraschung!!! Tut so, als wäre das eine Überraschungsparty.",
        "Der Blick, wenn jemand nach dem Alter fragt.",
        "Die schlimmste Grimasse des Abends.",
        "Ganz cool – Sonnenbrillen-Blick, auch ohne Sonnenbrille.",
      ]],
      ["Party-Modus", [
        "Stoßt an – mit Gläsern, Flaschen oder Fäusten.",
        "Polonaise! Hintereinander, Hände auf die Schultern.",
        "Luftgitarre: Ihr seid jetzt eine Band.",
        "So seht ihr um drei Uhr nachts aus.",
        "Alle heben das Glas Richtung Kamera – auf {n}!",
      ]],
      ["Wünsche", [
        "Zeigt pantomimisch euren Geburtstagswunsch für {n}.",
        "{age}",
        "Pustet gemeinsam unsichtbare Kerzen aus.",
        "Alle singen „Happy Birthday“ – das Foto zeigt den höchsten Ton.",
        "Zeigt mit dem Daumen, wie das neue Lebensjahr wird.",
      ]],
      JOKER,
    ],
  },
  firma: {
    label: "Firmenfeier", defaultNames: "das Team", namesLabel: "Firma bzw. Titel", namesPlaceholder: "z. B. Weihnachtsfeier der Musterfirma",
    cats: [
      ["Teamgeist", [
        "Das beste Teamfoto: Alle zeigen auf die Chefin oder den Chef.",
        "Aufstellung wie eine Fußballmannschaft vor dem Finale.",
        "Pyramide! Oder zumindest der ernsthafte Versuch.",
        "Siegerpose – als hättet ihr gerade den Jahresabschluss gerettet.",
        "Holt euch jemanden aus einer anderen Abteilung dazu.",
      ]],
      ["Büro-Alltag", [
        "Stellt das typische Montagsmeeting nach.",
        "Euer Gesicht, wenn das WLAN ausfällt.",
        "Die Kaffeeküche – der wichtigste Ort im Büro.",
        "Der Blick, wenn um 16:59 Uhr noch eine Mail kommt.",
        "Feierabend! Die Freude um Punkt 17 Uhr.",
      ]],
      ["Karriere", [
        "Posiert wie auf dem Cover eines Wirtschaftsmagazins.",
        "Der Handschlag zum Millionen-Deal.",
        "Ihr seid jetzt alle CEO: die mächtigste Pose bitte.",
        "Stockfoto-Lächeln – so übertrieben freundlich wie möglich.",
        "Daumen hoch fürs Team – mit vollem Körpereinsatz.",
      ]],
      ["Emojis", [
        "Tränen lachen – alle zusammen. 😂",
        "Der coolste Blick der Firmengeschichte. 😎",
        "Ihr habt gerade die Quartalszahlen gesehen. 🤯",
        "Nichts sehen, nichts hören, nichts sagen. 🙈🙉🙊",
        "Volle Partylaune! 🥳",
      ]],
      ["Feier", [
        "Stoßt auf das Jahr an!",
        "Tanzt, als würde keiner aus dem Team zuschauen.",
        "Einer hält eine Rede, alle anderen hängen an seinen Lippen.",
        "Jubel wie an Silvester um Mitternacht.",
        "Euer bester Move von der letzten Firmenfeier.",
      ]],
      JOKER,
    ],
  },
  party: {
    label: "Party / Sonstiges", defaultNames: "die Gastgeber", namesLabel: "Titel", namesPlaceholder: "z. B. Lisas Gartenparty",
    cats: [
      ["Film & Musik", [
        "Stellt ein berühmtes Filmplakat nach.",
        "Titanic! Einer vorne, einer dahinter – ihr wisst Bescheid.",
        "Ihr seid jetzt eine Boyband: Albumcover-Pose!",
        "Superhelden-Landung – alle gleichzeitig.",
        "Action-Szene: Hinter euch explodiert gerade etwas.",
      ]],
      ["Tierisch", [
        "Ihr seid eine Gruppe Pinguine.",
        "Flamingo-Pose: alle auf einem Bein.",
        "Ein Rudel Wölfe heult den Mond an.",
        "Faultier-Modus: so entspannt wie nur möglich.",
        "Euer bestes Raubtier-Fauchen.",
      ]],
      ["Gesichter", [
        "Die schlimmste Grimasse des Abends.",
        "Alle staunen über etwas über der Kamera.",
        "Euer Blick, wenn das Lieblingslied läuft.",
        "Total verliebt – in die Kamera.",
        "Böse gucken. Richtig böse.",
      ]],
      ["Gruppe", [
        "Alle in einer Reihe, nach Größe sortiert.",
        "Stapelt eure Köpfe übereinander wie ein Totem.",
        "Gruppenumarmung – so eng, dass alle aufs Bild passen.",
        "Jeder zeigt auf den, der heute am meisten getanzt hat.",
        "Holt die Gastgeber dazu – und jubelt ihnen zu.",
      ]],
      PROPS,
      JOKER,
    ],
  },
};

export interface PhotoGameConfig {
  occasion: PhotoOccasion;
  names: string;
  age: number | null;
  customTasks: string[];
}

/** Überschrift für die Gäste */
export function photoGameTitle(c: Pick<PhotoGameConfig, "occasion" | "names" | "age">): string {
  const n = c.names.trim();
  switch (c.occasion) {
    case "hochzeit":
      return n ? `Hochzeit von ${n}` : "Unsere Hochzeit";
    case "geburtstag":
      return `${c.age ? `${c.age}. ` : ""}Geburtstag${n ? ` von ${n}` : ""}`;
    case "firma":
      return n || "Unsere Firmenfeier";
    default:
      return n || "Foto-Party";
  }
}

/**
 * Felder fürs Glücksrad (immer sechs). Eigene Aufgaben der Gastgeber ersetzen als Feld „Spezial“
 * den Joker. Platzhalter sind schon ersetzt.
 */
export function photoGameCategories(c: PhotoGameConfig): PhotoCategory[] {
  const o = PHOTO_GAME[c.occasion];
  const name = c.names.trim() || o.defaultNames;
  const first = c.names.trim().split(/\s+/)[0] || "es";
  const fill = (t: string) =>
    t === "{age}"
      ? c.age
        ? `Formt die ${c.age} – mit Fingern, Armen oder ganzen Körpern.`
        : `Zeigt mit den Fingern, wie alt sich ${name} heute fühlt.`
      : t.replaceAll("{n0}", first).replaceAll("{n}", name);
  const cats: PhotoCategory[] = o.cats.map(([label, tasks]) => [fill(label), tasks.map(fill)]);
  const custom = c.customTasks.map((t) => t.trim()).filter(Boolean);
  if (custom.length) cats[cats.length - 1] = ["Spezial", custom];
  return cats;
}

/** Runder Geburtstag aus dem Anlass der Buchung („50. Geburtstag“ → 50) */
export function ageFromOccasion(occasion: string | null | undefined): number | null {
  const m = /(\d{1,3})\s*\.?\s*(geburtstag|bday|birthday)/i.exec(occasion ?? "");
  const n = m ? Number(m[1]) : NaN;
  return n >= 1 && n <= 120 ? n : null;
}

export function cleanPhotoTasks(input: unknown): string[] {
  const list = Array.isArray(input) ? input : String(input ?? "").split(/\r?\n/);
  return list
    .map((t) => String(t).replace(/\s+/g, " ").trim().slice(0, PHOTO_MAX_TASK_LENGTH))
    .filter(Boolean)
    .slice(0, PHOTO_MAX_CUSTOM_TASKS);
}
