// Warteschlange für Galerie-Uploads im Handy (IndexedDB): Ein Foto, dem der Gast zugestimmt hat,
// bleibt hier liegen, bis der Server es bestätigt – auch wenn das Netz weg ist oder die App
// geschlossen und später wieder geöffnet wird. Ohne IndexedDB (z. B. manche privaten Tabs)
// läuft alles wie vorher, nur eben ohne Nachladen.

import { photoBody } from "./thumb";

export interface QueuedUpload {
  id: string;
  slug: string;
  data: ArrayBuffer;
  headers: Record<string, string>;
  createdAt: number;
  tries: number;
}

const DB = "vb-uploads";
const STORE = "queue";

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id" });
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(null);
      r.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => {
        db.close();
        resolve(req.result);
      };
      tx.onerror = tx.onabort = () => {
        db.close();
        resolve(undefined);
      };
    } catch {
      db.close();
      resolve(undefined);
    }
  });
}

export const queuePut = (item: QueuedUpload) => run("readwrite", (s) => s.put(item));
export const queueRemove = (id: string) => run("readwrite", (s) => s.delete(id));
export async function queueList(slug: string): Promise<QueuedUpload[]> {
  const all = ((await run("readonly", (s) => s.getAll())) ?? []) as QueuedUpload[];
  return all.filter((q) => q.slug === slug).sort((a, b) => a.createdAt - b.createdAt);
}

export const newUploadId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
      });

export interface SendResult {
  ok: boolean;
  /** true = sinnlos zu wiederholen (Event geschlossen, Foto ungültig …) */
  permanent: boolean;
  data: any;
  error?: string;
}

/** Ein Foto an den Server schicken (mit fester ID, damit Wiederholungen nicht doppelt speichern). */
export async function sendUpload(slug: string, id: string, blob: Blob, headers: Record<string, string>): Promise<SendResult> {
  try {
    const { body, multipart } = await photoBody(blob);
    const h: Record<string, string> = { ...headers, "x-vb-upload-id": id };
    if (!multipart) h["content-type"] = "image/jpeg";
    const res = await fetch(`/api/vb/${slug}/upload`, { method: "POST", headers: h, body });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return { ok: true, permanent: false, data };
    return { ok: false, permanent: [400, 403, 404, 413, 415].includes(res.status), data, error: data?.error || "Upload fehlgeschlagen" };
  } catch {
    return { ok: false, permanent: false, data: null, error: "Keine Verbindung" };
  }
}
