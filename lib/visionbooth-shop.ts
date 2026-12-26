import "server-only";
import { createHmac, timingSafeEqual } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { vbBaseUrl } from "@/lib/visionbooth";
import { provisionVbEvent } from "@/lib/visionbooth-provision";
import { getOccasion, getPlan, vbTaxNote } from "@/components/visionbooth/packages";
import { vbPromoForOrder } from "@/lib/vb-promo";
import { issueVbInvoice, type VbBilling } from "@/lib/visionbooth-invoice";
import { sendEmail, vbAdminAlertMail, vbAdminOrderMail } from "@/lib/email";
import { lexwareEnabled } from "@/lib/lexware";

/** Rechnungsadresse aus der Stripe-Zahlung (customer_details) übernehmen. */
function billingFrom(session: any, order: VbOrder): VbBilling {
  const d = session?.customer_details ?? {};
  const a = d.address ?? {};
  return {
    name: d.name || order.name,
    company: order.company,
    street: [a.line1, a.line2].filter(Boolean).join(", ") || null,
    zip: a.postal_code || null,
    city: a.city || null,
    country: a.country || "DE",
  };
}

// Online-Buchung visionbooth.de: Bestellung → Stripe Checkout → nach Zahlung Event einrichten.
// Stripe wird direkt über die REST-API angesprochen (kein SDK nötig). Schlüssel: STRIPE_SECRET_KEY,
// STRIPE_WEBHOOK_SECRET. Eingerichtet wird genau einmal – egal ob zuerst der Webhook oder die Danke-Seite kommt.

export interface VbOrder {
  id: string;
  plan: string;
  occasion: string;
  title: string;
  frame_text: string | null;
  event_date: string | null;
  event_days: number;
  name: string;
  email: string;
  company: string | null;
  amount_cents: number;
  /** Tatsächlich bezahlt (nach Rabattcode); null = Listenpreis bzw. noch nicht bezahlt */
  paid_cents?: number | null;
  template: string | null;
  games: Partial<{ missions: boolean; reveal: boolean; leads: boolean; wheel: boolean; guestbook: boolean }> | null;
  status: "offen" | "wird_eingerichtet" | "bezahlt" | "abgebrochen" | "fehler";
  stripe_session_id: string | null;
  vb_event_id: string | null;
  created_at?: string;
}

export const stripeReady = () => Boolean(process.env.STRIPE_SECRET_KEY);
export const stripeTestMode = () => (process.env.STRIPE_SECRET_KEY ?? "").startsWith("sk_test_");

async function stripe(path: string, params?: Record<string, string>) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY fehlt");
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: params ? "POST" : "GET",
    headers: { Authorization: `Bearer ${key}`, ...(params ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
    body: params ? new URLSearchParams(params).toString() : undefined,
    cache: "no-store",
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Stripe ${res.status}: ${data?.error?.message ?? "Fehler"}`);
  return data;
}

/** Name der Aktion, die bei der Bestellung galt (für Mails), z. B. „Black Week −50 %“. */
function promoName(order: VbOrder): string | undefined {
  const p = order.created_at ? vbPromoForOrder(new Date(order.created_at)) : null;
  return p ? `${p.label} −${p.percent} %` : undefined;
}

/** Checkout-Seite bei Stripe öffnen; gibt die Weiterleitungs-URL zurück. */
export async function createCheckout(order: VbOrder): Promise<string> {
  const plan = getPlan(order.plan);
  const occ = getOccasion(order.occasion);
  const base = vbBaseUrl();
  // Aktion (z. B. Black Week): zählt der Zeitpunkt der Bestellung – auch wenn erst später bezahlt wird
  const promo = vbPromoForOrder(order.created_at ? new Date(order.created_at) : new Date());
  const unitCents = promo ? Math.round((order.amount_cents * (100 - promo.percent)) / 100) : order.amount_cents;
  const session = await stripe("checkout/sessions", {
    mode: "payment",
    locale: "de",
    customer_email: order.email,
    // Rechnungsadresse: bei Firmen-Paketen Pflicht (Rechnung > 250 €), sonst nur bei Bedarf
    billing_address_collection: plan.firma || order.amount_cents > 25000 ? "required" : "auto",
    client_reference_id: order.id,
    "metadata[order_id]": order.id,
    "payment_intent_data[metadata][order_id]": order.id,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "eur",
    "line_items[0][price_data][unit_amount]": String(unitCents),
    "line_items[0][price_data][product_data][name]": `VisionBooth ${plan.label}${promo ? ` – ${promo.label} −${promo.percent} %` : ""}`,
    "line_items[0][price_data][product_data][description]": `${occ.label}${order.event_date ? ` am ${new Date(order.event_date).toLocaleDateString("de-DE")}` : ""} – ${plan.summary} · ${vbTaxNote(plan, order.event_date)}`,
    // Rabattcodes (z. B. 100 % für Testkunden) – werden im Stripe-Dashboard angelegt
    allow_promotion_codes: "true",
    success_url: `${base}/vb/buchen/danke?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${base}/vb/buchen?abbruch=${order.id}`,
  });
  await createAdminClient().from("vb_orders").update({ stripe_session_id: session.id }).eq("id", order.id);
  return session.url as string;
}

/**
 * Bezahlte Bestellung einrichten (idempotent): nur wer den Status von „offen“ auf
 * „wird_eingerichtet“ setzen kann, legt das Event an.
 */
/** KI-Bilder für Gratis-Testbuchungen (0 € per Code). */
const FREE_AI_LIMIT = 50;

export async function fulfillOrder(sessionId: string): Promise<{ order: VbOrder | null; manageUrl?: string; error?: string }> {
  const supabase = createAdminClient();
  const { data: found } = await supabase.from("vb_orders").select("*").eq("stripe_session_id", sessionId).maybeSingle();
  const order = found as VbOrder | null;
  if (!order) return { order: null, error: "Bestellung nicht gefunden." };
  if (order.status === "bezahlt") return { order, manageUrl: await manageUrlFor(order.vb_event_id) };

  const session = await stripe(`checkout/sessions/${encodeURIComponent(sessionId)}`);
  // „no_payment_required“ = 0 € dank Rabattcode
  if (session.payment_status !== "paid" && session.payment_status !== "no_payment_required") return { order, error: "Die Zahlung ist noch nicht abgeschlossen." };
  const paidCents = typeof session.amount_total === "number" ? session.amount_total : order.amount_cents;

  const { data: locked } = await supabase
    .from("vb_orders")
    .update({
      status: "wird_eingerichtet",
      stripe_payment_intent: session.payment_intent ?? null,
      paid_at: new Date().toISOString(),
      paid_cents: paidCents,
      billing: billingFrom(session, order),
    })
    .eq("id", order.id)
    .eq("status", "offen")
    .select("id")
    .maybeSingle();
  if (!locked) {
    // Läuft gerade parallel (Webhook + Danke-Seite) – kurz warten und Ergebnis lesen
    for (let i = 0; i < 10; i++) {
      await new Promise((r) => setTimeout(r, 800));
      const { data } = await supabase.from("vb_orders").select("*").eq("id", order.id).maybeSingle();
      if (data?.status === "bezahlt") return { order: data as VbOrder, manageUrl: await manageUrlFor(data.vb_event_id) };
    }
    return { order, error: "Deine VisionBooth wird gerade eingerichtet – du bekommst den Link per E-Mail." };
  }

  const res = await provisionVbEvent({
    plan: getPlan(order.plan).id,
    occasion: getOccasion(order.occasion).id,
    title: order.title,
    frameText: order.frame_text,
    eventDate: order.event_date,
    eventDays: order.event_days,
    contactName: order.name,
    contactEmail: order.email,
    company: order.company,
    template: order.template,
    games:
      order.games && Object.keys(order.games).length
        ? { missions: Boolean(order.games.missions), reveal: Boolean(order.games.reveal), leads: Boolean(order.games.leads), wheel: Boolean(order.games.wheel), guestbook: Boolean(order.games.guestbook) }
        : undefined,
    sendMail: true,
    // Gratis-Testbuchung (100-%-Code): KI-Kontingent begrenzen – im Admin jederzeit erhöhbar
    ...(paidCents === 0 ? { aiLimitCap: FREE_AI_LIMIT } : {}),
    order: { plan: getPlan(order.plan).label, price: paidCents / 100, listPrice: paidCents < order.amount_cents ? order.amount_cents / 100 : undefined, promo: promoName(order), tax: vbTaxNote(getPlan(order.plan), order.event_date), orderNo: order.id.slice(0, 8).toUpperCase() },
  });
  if ("error" in res) {
    await supabase.from("vb_orders").update({ status: "fehler" }).eq("id", order.id);
    console.error("VisionBooth-Bestellung einrichten:", order.id, res.error);
    await alertAdmin(order, paidCents, "Einrichtung fehlgeschlagen", res.error);
    return { order, error: "Bezahlung ist angekommen, beim Einrichten gab es aber ein Problem. Wir melden uns sofort bei dir." };
  }
  await supabase.from("vb_orders").update({ status: "bezahlt", vb_event_id: res.id }).eq("id", order.id);
  // Rechnung über Lexware (nur wenn aktiviert) – Fehler blockieren die Einrichtung nicht
  // 0 € (100-%-Gutschein): keine Rechnung
  if (paidCents > 0 && lexwareEnabled()) {
    const inv = await issueVbInvoice(order.id).catch((e) => ({ ok: false, skipped: false, error: String(e?.message ?? e) }));
    if (!inv.ok && !inv.skipped) {
      console.error("VisionBooth-Rechnung:", order.id, inv.error);
      await alertAdmin(order, paidCents, "Rechnung konnte nicht erstellt werden", inv.error);
    }
  }
  // Info an dich (läuft nur hier, nach dem Sperren der Bestellung – also genau einmal)
  if (process.env.ADMIN_EMAIL) {
    const portal = (process.env.PORTAL_URL || "").replace(/\/$/, "");
    await sendEmail({
      to: process.env.ADMIN_EMAIL,
      ...vbAdminOrderMail({
        title: order.title,
        occasion: getOccasion(order.occasion).label,
        plan: getPlan(order.plan).label,
        eventDate: order.event_date,
        name: order.name,
        email: order.email,
        company: order.company,
        paidEur: paidCents / 100,
        listEur: order.amount_cents / 100,
        promo: promoName(order),
        adminUrl: `${portal}/admin/visionbooth/bestellungen`,
        manageUrl: res.manageUrl ?? null,
        invoice: lexwareEnabled(),
      }),
    }).catch((e) => console.error("VisionBooth-Info an Admin:", e));
  }
  return { order: { ...order, status: "bezahlt", vb_event_id: res.id }, manageUrl: res.manageUrl };
}

const ordersAdminUrl = () => `${(process.env.PORTAL_URL || "").replace(/\/$/, "")}/admin/visionbooth/bestellungen`;
const orderNo = (id: string) => id.slice(0, 8).toUpperCase();

/** Sofort-Warnung an dich, wenn bei einer bezahlten Bestellung etwas schiefgeht. Fehler hier blockieren nichts. */
async function alertAdmin(order: VbOrder, paidCents: number, problem: string, detail?: string | null) {
  if (!process.env.ADMIN_EMAIL) return;
  await sendEmail({
    to: process.env.ADMIN_EMAIL,
    ...vbAdminAlertMail({ items: [{ title: order.title, email: order.email, paidEur: paidCents / 100, orderNo: orderNo(order.id), problem, detail }], adminUrl: ordersAdminUrl() }),
  }).catch((e) => console.error("VisionBooth-Warnung an Admin:", e));
}

/**
 * Täglicher Sicherheitscheck (Cron): bezahlte Bestellungen, die hängen geblieben sind –
 * Einrichtung fehlgeschlagen, seit über 30 Min. „wird eingerichtet“ oder Rechnung fehlt trotz Lexware.
 * Schickt eine Sammel-Mail, solange etwas offen ist.
 */
export async function checkVbOrders(dryRun = false): Promise<{ problems: { order: string; problem: string }[]; mailed: boolean }> {
  const supabase = createAdminClient();
  const { data } = await supabase
    .from("vb_orders")
    .select("id, title, email, status, paid_at, paid_cents, amount_cents, invoice_id, invoice_error")
    .in("status", ["fehler", "wird_eingerichtet", "bezahlt"])
    .order("paid_at", { ascending: false })
    .limit(200);
  const cutoff = Date.now() - 30 * 60_000;
  const items: Parameters<typeof vbAdminAlertMail>[0]["items"] = [];
  for (const o of (data ?? []) as any[]) {
    const paid = o.paid_cents ?? o.amount_cents ?? 0;
    let problem: string | null = null;
    if (o.status === "fehler") problem = "Einrichtung fehlgeschlagen";
    else if (o.status === "wird_eingerichtet" && (!o.paid_at || Date.parse(o.paid_at) < cutoff)) problem = "Einrichtung hängt seit über 30 Minuten";
    else if (o.status === "bezahlt" && paid > 0 && lexwareEnabled() && !o.invoice_id && o.invoice_error && o.invoice_error !== "in_arbeit")
      problem = "Rechnung fehlt";
    if (problem) items.push({ title: o.title, email: o.email, paidEur: paid / 100, orderNo: orderNo(o.id), problem, detail: problem === "Rechnung fehlt" ? o.invoice_error : null });
  }
  let mailed = false;
  if (items.length && !dryRun && process.env.ADMIN_EMAIL) {
    mailed = (await sendEmail({ to: process.env.ADMIN_EMAIL, ...vbAdminAlertMail({ items, adminUrl: ordersAdminUrl(), daily: true }) })).sent;
  }
  return { problems: items.map((i) => ({ order: i.orderNo, problem: i.problem })), mailed };
}

async function manageUrlFor(eventId: string | null): Promise<string | undefined> {
  if (!eventId) return undefined;
  const { data } = await createAdminClient().from("vb_events").select("manage_token").eq("id", eventId).maybeSingle();
  return data ? `${vbBaseUrl()}/vb/verwalten/${data.manage_token}` : undefined;
}

/** Stripe-Webhook-Signatur prüfen (Header „Stripe-Signature“: t=…,v1=…). */
export function verifyStripeSignature(payload: string, header: string | null, toleranceSec = 300): boolean {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=") as [string, string]));
  const t = Number(parts.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > toleranceSec) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");
  return header
    .split(",")
    .filter((p) => p.startsWith("v1="))
    .some((p) => {
      const sig = Buffer.from(p.slice(3), "hex");
      const exp = Buffer.from(expected, "hex");
      return sig.length === exp.length && timingSafeEqual(sig, exp);
    });
}
