import { vbPitchText, vbPitchTitle } from "@/lib/vb-pitch";
import "server-only";
import { WIFI_PRICE, type WifiState } from "@/lib/wifi";
import { grossTotal, taxMode, taxNote, vatRows } from "@/lib/tax";
import { extraFeatures, extraWasPrice, followupLine, formatEuro, freeExtraInfo, packageFeatures } from "@/lib/catalog";
import { formatDateGerman } from "@/lib/format";
import { logMail } from "@/lib/mail-log";
import { greetingLine, usesSie } from "@/lib/address";
import { LANDLORD, NO_DEPOSIT_UP_TO, depositForBooking, fullPaymentTerms, isShortNotice, shortNoticeLastDay } from "@/lib/contract";
import type { WeeklyPlan, WeeklyPlanItem } from "@/lib/weekly-plan";
import { VB_LEGAL_VERSION, VB_WIDERRUF, VB_WIDERRUF_FORM, legalText } from "@/lib/vb-legal";

/**
 * E-Mail-Versand über die Resend-API (https://resend.com) – ohne zusätzliche
 * Abhängigkeit, per fetch. Ist RESEND_API_KEY nicht gesetzt (z. B. lokal),
 * wird nichts verschickt und nur protokolliert, damit der Buchungsablauf
 * trotzdem funktioniert.
 */

const BRAND = "Event Vision Media";

interface MailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  /** Dateianhänge, Inhalt base64-kodiert (z. B. Rechnungs-PDF). */
  attachments?: { filename: string; content: string }[];
  /** Optional: Buchung für den Mail-Verlauf (sonst Zuordnung über die E-Mail-Adresse). */
  bookingId?: string;
}

export async function sendEmail(mail: MailInput): Promise<{ sent: boolean; error?: string; id?: string }> {
  const r = await deliverEmail(mail);
  const status = r.sent ? "gesendet" : r.error === "test_address" ? "test" : r.error === "not_configured" ? "aus" : "fehler";
  await logMail({ to: mail.to, subject: mail.subject, html: mail.html, status, resendId: r.id, bookingId: mail.bookingId });
  return r;
}

async function deliverEmail(mail: MailInput): Promise<{ sent: boolean; error?: string; id?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM || `${BRAND} <info@fotobox-essen.com>`;
  // Reservierte Test-Domains (RFC 2606) nie anschreiben – schützt die Absender-Reputation
  if (/@(example\.(com|org|net)|[^@]+\.(test|invalid|example))$/i.test(mail.to.trim())) {
    console.info(`[email] Test-Adresse – Mail nicht verschickt: "${mail.subject}" an ${mail.to}`);
    return { sent: false, error: "test_address" };
  }
  if (!apiKey) {
    console.info(`[email] RESEND_API_KEY fehlt – Mail nicht verschickt: "${mail.subject}" an ${mail.to}`);
    return { sent: false, error: "not_configured" };
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [mail.to],
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        reply_to: mail.replyTo ?? process.env.ADMIN_EMAIL ?? undefined,
        ...(mail.attachments?.length ? { attachments: mail.attachments } : {}),
      }),
      cache: "no-store",
    });
    if (!res.ok) {
      const body = await res.text();
      console.error(`[email] Versand fehlgeschlagen (${res.status}): ${body}`);
      return { sent: false, error: `http_${res.status}` };
    }
    const json = (await res.json().catch(() => null)) as { id?: string } | null;
    return { sent: true, id: json?.id };
  } catch (err) {
    console.error("[email] Versand fehlgeschlagen:", err);
    return { sent: false, error: "network" };
  }
}

/** Zustellstatus einer verschickten Mail bei Resend (delivered, bounced, …). */
export async function mailDeliveryStatus(id: string): Promise<{ status: string; at: string | null } | null> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || !/^[\w-]{8,}$/.test(id)) return null;
  try {
    const res = await fetch(`https://api.resend.com/emails/${id}`, { headers: { Authorization: `Bearer ${apiKey}` }, cache: "no-store" });
    if (!res.ok) return null;
    const j = (await res.json()) as { last_event?: string; created_at?: string };
    return { status: j.last_event ?? "unknown", at: j.created_at ?? null };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Vorlagen
// ---------------------------------------------------------------------------

export interface MailBooking {
  booking_code: string;
  /** Bestätigt am (für „kurzfristige Buchung“; fehlt = noch nicht bestätigt) */
  confirmed_at?: string | null;
  /** Ansprache „du“ | „sie“ (leer = automatisch) und Anrede „frau“ | „herr“ */
  address_form?: string | null;
  salutation?: string | null;
  customer_type?: "business" | "privat" | null;
  access_code: string | null;
  custom_login_code: string | null;
  customer_name: string | null;
  couple_names: string;
  event_date: string;
  event_days: number;
  location: string | null;
  occasion: string | null;
  total_price: number | null;
  inquiry_items: {
    packages?: { id?: string; name: string; price: number }[];
    extras?: { id?: string; name: string; price: number; from?: boolean; listPrice?: number }[];
    isFromPrice?: boolean;
    days?: number;
    packagesTotal?: number;
    /** Steuer-Merker (lib/tax.ts) */
    tax?: string | null;
    payment?: { full?: boolean; dueDays?: number; after?: boolean; deposit?: number } | null;
  } | null;
  /** Anzahlung schon erhalten (z. B. Bestandsbuchung mit individueller Anzahlung) */
  deposit_paid_at?: string | null;
  /** „bar“ = Barzahlung vor Ort vereinbart (im Admin gesetzt oder im Vertrag gewählt) */
  rest_payment_method?: "ueberweisung" | "bar" | null;
}

function esc(s: string | null | undefined): string {
  return String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

function portalUrl(): string {
  return (process.env.PORTAL_URL || "").replace(/\/$/, "");
}

function loginCode(b: MailBooking): string {
  return b.access_code || b.custom_login_code || b.booking_code;
}

/** features = Leistungen je Paket (wie auf der Website) unter dem Paket anzeigen – fürs Angebot. */
function itemsRows(b: MailBooking, opts: { features?: boolean } = {}): { html: string; text: string } {
  const follow = followupLine(b.inquiry_items);
  const items: { name: string; price: string; was?: string; features?: string[] }[] = [
    ...(b.inquiry_items?.packages ?? []).map((p) => ({ name: p.name, price: formatEuro(p.price), features: opts.features && p.id ? packageFeatures(p.id) : [] })),
    ...(follow ? [{ name: follow.label, price: formatEuro(follow.amount) }] : []),
    ...(b.inquiry_items?.extras ?? []).map((e) => {
      const free = e.id ? freeExtraInfo({ ...e, id: e.id }) : null;
      const was = extraWasPrice(e);
      return free
        ? { name: free.name, price: "inklusive", was: formatEuro(free.listPrice) }
        : { name: e.name, price: (e.from ? "ab " : "") + formatEuro(e.price), was: was ? formatEuro(was) : undefined, features: opts.features ? extraFeatures(e.id) : [] };
    }),
  ];
  const from = b.inquiry_items?.isFromPrice ? "ab " : "";
  const gross = grossTotal(b);
  const total = gross != null ? from + formatEuro(gross) : "–";
  // Neue Firmen-Buchungen ab 2027: Netto-Summe und MwSt. ausweisen
  const vat = vatRows(taxMode(b), b.total_price != null ? Number(b.total_price) : null).map((v) => ({ name: v.name, price: from + formatEuro(v.amount) }));
  const html =
    items
      .map(
        (i) =>
          `<tr><td style="padding:6px 0;color:#3a4048${i.features?.length ? ";font-weight:600" : ""}">${esc(i.name)}</td><td style="padding:6px 0;text-align:right;color:#1f2227;white-space:nowrap;vertical-align:top">${i.was ? `<s style="color:#9aa1a8">${esc(i.was)}</s> ` : ""}${esc(i.price)}</td></tr>` +
          (i.features?.length
            ? `<tr><td colspan="2" style="padding:0 0 10px;color:#5b636d;font-size:13px;line-height:1.55">${i.features.map((f) => `<span style="color:#a87731">✓</span>&nbsp;${esc(f)}`).join("<br>")}</td></tr>`
            : "")
      )
      .join("") +
    vat.map((v) => `<tr><td style="padding:4px 0;color:#6f7882">${esc(v.name)}</td><td style="padding:4px 0;text-align:right;color:#6f7882;white-space:nowrap">${esc(v.price)}</td></tr>`).join("") +
    `<tr><td style="padding:10px 0 0;border-top:1px solid #e4e6e8;font-weight:600">Gesamt</td><td style="padding:10px 0 0;border-top:1px solid #e4e6e8;text-align:right;font-weight:600;white-space:nowrap">${esc(total)}</td></tr>`;
  const text = items.map((i) => `- ${i.name}: ${i.price}${i.features?.length ? `\n${i.features.map((f) => `    ✓ ${f}`).join("\n")}` : ""}`).join("\n") + vat.map((v) => `\n${v.name}: ${v.price}`).join("") + `\nGesamt: ${total}`;
  return { html, text };
}

function layout(title: string, body: string): string {
  return `<!doctype html><html lang="de"><body style="margin:0;background:#faf8f4;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1f2227">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#faf8f4;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e4e6e8;border-radius:16px">
<tr><td style="background:#16181c;border-radius:16px 16px 0 0;padding:22px 28px;color:#dfc186;font-family:Georgia,serif;font-size:18px;font-weight:600">${BRAND}</td></tr>
<tr><td style="padding:28px">
${title ? `<h1 style="margin:0 0 16px;font-family:Georgia,serif;font-size:24px;color:#1f2227">${title}</h1>` : ""}
${body}
<p style="margin:28px 0 0;color:#6f7882;font-size:13px;line-height:1.6">${BRAND} · Mönkhoffs Busch 34 · 45277 Essen<br>Telefon/WhatsApp 0176 22748363 · info@fotobox-essen.com</p>
</td></tr></table></td></tr></table></body></html>`;
}

function codeBox(b: MailBooking): string {
  const url = portalUrl();
  return `<div style="margin:22px 0;padding:18px;border-radius:12px;background:#fbf8f1;border:1px solid #ebdab3;text-align:center">
<div style="font-size:13px;color:#6f7882">${isSie(b) ? "Ihr" : "Dein"} Zugangscode fürs Kundenportal</div>
<div style="margin:6px 0 12px;font-size:24px;font-weight:700;letter-spacing:2px;color:#1f2227">${esc(loginCode(b))}</div>
${url ? `<a href="${esc(url)}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#a87731;color:#ffffff;text-decoration:none;font-weight:600">Zum Kundenportal</a>` : ""}
</div>`;
}

/** Businesskunden werden gesiezt, Privatkunden geduzt – wie auf der Website. */
function isSie(b: MailBooking): boolean {
  return usesSie(b);
}

function greeting(b: MailBooking): string {
  return greetingLine(b);
}

function details(b: MailBooking, opts: { features?: boolean } = {}): string {
  return `<table role="presentation" width="100%" style="font-size:14px;margin:8px 0 4px">
<tr><td style="color:#6f7882;padding:3px 0">Buchungsnummer</td><td style="text-align:right">${esc(b.booking_code)}</td></tr>
<tr><td style="color:#6f7882;padding:3px 0">Datum</td><td style="text-align:right">${esc(formatDateGerman(b.event_date))}${b.event_days > 1 ? ` · ${b.event_days} Tage` : ""}</td></tr>
${b.occasion ? `<tr><td style="color:#6f7882;padding:3px 0">Anlass</td><td style="text-align:right">${esc(b.occasion)}</td></tr>` : ""}
${b.location ? `<tr><td style="color:#6f7882;padding:3px 0">Location</td><td style="text-align:right">${esc(b.location)}</td></tr>` : ""}
</table>
<table role="presentation" width="100%" style="font-size:14px;margin-top:12px">${itemsRows(b, opts).html}</table>`;
}

/** Steuerhinweis passend zum Event-Datum und Kundentyp */
const tax = (b: MailBooking) => taxNote(taxMode(b));

/**
 * Sofort nach der Anfrage, wenn der Termin frei ist: Termin ist vorgemerkt,
 * der Admin prüft. Den Portal-Zugang gibt es erst mit der Auftragsbestätigung.
 */
export function reservationMail(b: MailBooking) {
  const t = isSie(b)
    ? {
        subject: `Ihr Termin ist vorgemerkt – ${BRAND}`,
        title: "Vielen Dank – Ihr Termin ist vorgemerkt",
        intro: `vielen Dank für Ihre Anfrage! Ihr Wunschtermin ist <strong>für Sie vorgemerkt</strong> und wird in dieser Zeit niemand anderem angeboten.`,
        next: "Wir prüfen jetzt kurz Location und Details. <strong>Innerhalb von 24 Stunden</strong> erhalten Sie Ihr persönliches Angebot – haben Sie uns eine Frage gestellt, beantworten wir sie gleich mit. Sagt Ihnen das Angebot zu, nehmen Sie es mit einem Klick an und erhalten sofort die Auftragsbestätigung mit Ihrem Zugang zum Kundenportal.",
        call: "Fragen oder Wünsche? Antworten Sie einfach auf diese E-Mail oder rufen Sie uns an: 0176 22748363.",
      }
    : {
        subject: `Dein Termin ist vorgemerkt – ${BRAND}`,
        title: "Danke – dein Termin ist vorgemerkt! ✨",
        intro: `vielen Dank für deine Anfrage! Dein Wunschtermin ist <strong>für dich vorgemerkt</strong> und wird in der Zeit niemand anderem angeboten.`,
        next: "Wir prüfen jetzt kurz Location und Details. <strong>Innerhalb von 24 Stunden</strong> bekommst du dein persönliches Angebot – hast du uns eine Frage gestellt, beantworten wir sie gleich mit. Sagt dir das Angebot zu, nimmst du es mit einem Klick an und bekommst sofort die Auftragsbestätigung mit deinem Zugang zum Kundenportal.",
        call: "Fragen oder Wünsche? Antworte einfach auf diese E-Mail oder ruf uns an: 0176 22748363.",
      };
  const note = "Richtpreis, unverbindlich – verbindlich wird die Buchung erst mit der Zusage zum Angebot und dem Mietvertrag.";
  return {
    subject: t.subject,
    html: layout(
      t.title,
      `<p style="line-height:1.6">${esc(greeting(b))},</p>
<p style="line-height:1.6">${t.intro}</p>
<p style="line-height:1.6">${t.next}</p>
${details(b)}
<p style="margin-top:18px;line-height:1.6">${t.call}</p>
<p style="margin-top:12px;color:#6f7882;font-size:13px;line-height:1.6">${note} ${tax(b)}</p>`
    ),
    text: `${greeting(b)},\n\n${stripTags(t.intro)}\n\n${stripTags(t.next)}\n\nAnfrage: ${b.booking_code}\nDatum: ${formatDateGerman(b.event_date)}\n${itemsRows(b).text}\n\n${t.call}\n\n${note} ${tax(b)}\n\n${BRAND}`,
  };
}

export function confirmationMail(b: MailBooking) {
  const url = portalUrl();
  const short = isShortNotice(b);
  const noDeposit = b.total_price != null && depositForBooking(grossTotal(b)!, b) === 0;
  const cash = b.rest_payment_method === "bar" && b.customer_type !== "business";
  // Layout-Auswahl gibt es nur für Fotobox/Fotospiegel – nicht für 360°, Audiogästebuch, LOVE
  const photo = /spiegel|mirror|fotobox/i.test((b.inquiry_items?.packages ?? []).map((p) => p.name).join(" "));
  const t = isSie(b)
    ? {
        title: "Ihre Buchung ist bestätigt",
        intro: "gute Nachrichten: Wir haben alles geprüft und bestätigen Ihnen Ihren Termin. Wir freuen uns auf Ihr Event!",
        next: `<strong>Nächster Schritt:</strong> Bitte melden Sie sich mit dem Zugangscode unten im Kundenportal an und unterschreiben Sie dort Ihren Mietvertrag – er ist bereits vorausgefüllt und in ca. 2 Minuten erledigt. ${short && cash ? "Wie besprochen ist keine Anzahlung nötig: Sie zahlen den Gesamtbetrag bar vor Ort bei der Übergabe." : short ? "Da Ihr Event schon bald ist, ist keine Anzahlung nötig: Sie zahlen den Gesamtbetrag auf einmal – per Überweisung innerhalb von 3 Tagen nach Rechnung oder bar bei der Übergabe." : noDeposit && cash ? "Eine Anzahlung ist nicht nötig – wie besprochen zahlen Sie alles bar bei der Übergabe." : noDeposit ? "Eine Anzahlung ist nicht nötig." : b.deposit_paid_at ? "Ihre Anzahlung haben wir bereits erhalten – vielen Dank!" : "Danach erhalten Sie die Rechnung über die Anzahlung."} Im Portal ${photo ? "wählen Sie außerdem Ihr Foto-Layout und sehen" : "sehen Sie"} jederzeit den Stand Ihrer Buchung.`,
      }
    : {
        title: "Deine Buchung ist bestätigt 🎉",
        intro: "gute Nachrichten: Wir haben alles geprüft und bestätigen dir deinen Termin. Wir freuen uns riesig auf dein Event!",
        next: `<strong>Nächster Schritt:</strong> Melde dich mit dem Zugangscode unten im Kundenportal an und unterschreib dort deinen Mietvertrag – er ist schon vorausgefüllt und in ca. 2 Minuten erledigt. ${short && cash ? "Wie besprochen brauchst du keine Anzahlung: Du zahlst den Gesamtbetrag bar vor Ort bei der Übergabe." : short ? "Da dein Event schon bald ist, brauchst du keine Anzahlung: Du zahlst den Gesamtbetrag auf einmal – per Überweisung innerhalb von 3 Tagen nach Rechnung oder bar bei der Übergabe." : noDeposit && cash ? "Eine Anzahlung brauchst du nicht – wie besprochen zahlst du alles bar bei der Übergabe." : noDeposit ? "Eine Anzahlung brauchst du nicht – du zahlst alles auf einmal." : b.deposit_paid_at ? "Deine Anzahlung haben wir schon erhalten – danke!" : "Danach bekommst du die Rechnung über die Anzahlung."} Im Portal ${photo ? "wählst du außerdem dein Foto-Layout und siehst" : "siehst du"} jederzeit den Stand deiner Buchung.`,
      };
  return {
    subject: `Auftragsbestätigung ${b.booking_code} – ${BRAND}`,
    html: layout(
      t.title,
      `<p style="line-height:1.6">${esc(greeting(b))},</p>
<p style="line-height:1.6">${t.intro}</p>
${details(b)}${codeBox(b)}
<p style="line-height:1.6">${t.next}</p>
<p style="margin-top:18px;color:#6f7882;font-size:13px;line-height:1.6">${tax(b)}</p>`
    ),
    text: `${greeting(b)},\n\n${t.intro}\n\nBuchungsnummer: ${b.booking_code}\nDatum: ${formatDateGerman(b.event_date)}\n${itemsRows(b).text}\n\nZugangscode Kundenportal: ${loginCode(b)}${url ? `\n${url}` : ""}\n\n${stripTags(t.next)}\n\n${tax(b)}\n\n${BRAND} · 0176 22748363`,
  };
}

/**
 * Portal-Einladung für Bestandsbuchungen: Termin stand schon fest (z. B. per Telefon/WhatsApp),
 * jetzt bekommt der Kunde Zugang zum neuen Kundenportal. Keine „Auftragsbestätigung“,
 * Vertrag nur erwähnen, wenn er noch nicht vorliegt.
 */
export function portalInviteMail(b: MailBooking, opts: { contractOnFile: boolean }) {
  const sie = isSie(b);
  const names = (b.inquiry_items?.packages ?? []).map((p) => p.name).join(" ");
  const photo = /spiegel|mirror|fotobox/i.test(names);
  const audio = /audio/i.test(names);
  const todo = [
    photo && (sie ? "Ihr Foto-Layout auswählen und personalisieren" : "dein Foto-Layout auswählen und personalisieren"),
    audio && (sie ? "Ihre persönliche Begrüßungsansage fürs Audiogästebuch hochladen" : "deine persönliche Begrüßungsansage fürs Audiogästebuch hochladen"),
    sie ? "Lieferung, Abholung und Ansprechpartner einsehen" : "Lieferung, Abholung und Ansprechpartner einsehen",
    sie ? "den Stand Ihrer Zahlungen und Rechnungen sehen" : "den Stand deiner Zahlungen und Rechnungen sehen",
  ].filter(Boolean) as string[];
  const contract = opts.contractOnFile
    ? ""
    : sie
      ? "Bitte unterschreiben Sie dort außerdem Ihren Mietvertrag – er ist bereits vorausgefüllt und in ca. 2 Minuten erledigt."
      : "Bitte unterschreib dort außerdem deinen Mietvertrag – er ist schon vorausgefüllt und in ca. 2 Minuten erledigt.";
  const t = sie
    ? {
        title: "Ihr Kundenportal ist bereit",
        intro: `Ihr Termin am <strong>${esc(formatDateGerman(b.event_date))}</strong> steht – und ab sofort finden Sie alles dazu an einem Ort: in Ihrem persönlichen Kundenportal.`,
        lead: "Dort können Sie:",
      }
    : {
        title: "Dein Kundenportal ist bereit 🎉",
        intro: `Dein Termin am <strong>${esc(formatDateGerman(b.event_date))}</strong> steht – und ab sofort findest du alles dazu an einem Ort: in deinem persönlichen Kundenportal.`,
        lead: "Dort kannst du:",
      };
  const list = `<ul style="line-height:1.7;padding-left:20px;margin:8px 0">${todo.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
  return {
    subject: `${sie ? "Ihr" : "Dein"} Kundenportal für den ${formatDateGerman(b.event_date)} – ${BRAND}`,
    html: layout(
      t.title,
      `<p style="line-height:1.6">${esc(greeting(b))},</p>
<p style="line-height:1.6">${t.intro}</p>
${details(b)}${codeBox(b)}
<p style="line-height:1.6;margin-bottom:0">${t.lead}</p>
${list}
${contract ? `<p style="line-height:1.6">${contract}</p>` : ""}
<p style="line-height:1.6">${sie ? "Bei Fragen erreichen Sie uns jederzeit" : "Bei Fragen erreichst du uns jederzeit"} telefonisch oder per WhatsApp unter 0176 22748363.</p>`
    ),
    text: `${greeting(b)},\n\n${stripTags(t.intro)}\n\nBuchungsnummer: ${b.booking_code}\nDatum: ${formatDateGerman(b.event_date)}\n\nZugangscode Kundenportal: ${loginCode(b)}${portalUrl() ? `\n${portalUrl()}` : ""}\n\n${t.lead}\n${todo.map((x) => `- ${x}`).join("\n")}\n${contract ? `\n${contract}\n` : ""}\nBei Fragen: 0176 22748363 (Telefon/WhatsApp)\n\n${BRAND}`,
  };
}

export function declineMail(b: MailBooking, reason: string | null) {
  const date = formatDateGerman(b.event_date);
  const t = isSie(b)
    ? {
        subject: `Ihre Anfrage für den ${date} – ${BRAND}`,
        intro: `vielen Dank für Ihre Anfrage. Leider können wir den Termin am <strong>${esc(date)}</strong> nicht übernehmen.`,
        outro: "Gerne unterbreiten wir Ihnen ein Angebot für einen anderen Termin oder eine Alternative – telefonisch oder per WhatsApp unter 0176 22748363.",
      }
    : {
        subject: `Deine Anfrage für den ${date} – ${BRAND}`,
        intro: `vielen Dank für deine Anfrage. Leider können wir den Termin am <strong>${esc(date)}</strong> nicht übernehmen.`,
        outro: "Melde dich gern, wenn ein anderer Termin oder ein anderes Produkt für dich in Frage kommt – per Telefon/WhatsApp unter 0176 22748363.",
      };
  return {
    subject: t.subject,
    html: layout(
      "Leider klappt es diesmal nicht",
      `<p style="line-height:1.6">${esc(greeting(b))},</p>
<p style="line-height:1.6">${t.intro}${reason ? ` ${esc(reason)}` : ""}</p>
<p style="line-height:1.6">${t.outro}</p>`
    ),
    text: `${greeting(b)},\n\n${stripTags(t.intro)}${reason ? ` ${reason}` : ""}\n\n${t.outro}\n\n${BRAND}`,
  };
}

/** Erinnerung ca. 4 Wochen vor dem Event (bei kurzfristigen Buchungen später): offene Schritte + passende Extras. */
export function reminderMail(
  b: MailBooking,
  openSteps: string[],
  recs: { name: string; priceLabel: string }[],
  vbOffer: { price: number; list: number; promo?: string; tryUrl?: string } | null = null,
  wifi: WifiState = { needed: false }
) {
  const sie = isSie(b);
  const url = portalUrl();
  const date = formatDateGerman(b.event_date);
  // Abstand zum Event: „4 Wochen“, „3 Wochen“ … bzw. „10 Tage“ (bei kurzfristigen Buchungen)
  const left = Math.max(1, Math.round((Date.parse(b.event_date) - Date.parse(new Date().toISOString().slice(0, 10))) / 86_400_000));
  const span = left >= 14 ? `${Math.round(left / 7)} Wochen` : left === 1 ? "1 Tag" : `${left} Tage`;
  const title = sie ? `Noch ${span} bis zu Ihrem Event` : `Noch ${span} bis zu deinem Event 🎉`;
  const intro = sie
    ? `am <strong>${esc(date)}</strong> ist es so weit – wir freuen uns schon! Damit alles perfekt vorbereitet ist, fehlen noch ein paar Angaben im Kundenportal:`
    : `am <strong>${esc(date)}</strong> ist es so weit – wir freuen uns schon riesig! Damit alles perfekt vorbereitet ist, fehlen noch ein paar Kleinigkeiten in deinem Kundenportal:`;
  const steps = openSteps.length
    ? `<ul style="margin:14px 0;padding-left:20px;line-height:1.8">${openSteps.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>`
    : `<p style="line-height:1.6">${sie ? "Sie haben bereits alles erledigt – vielen Dank!" : "Du hast schon alles erledigt – super!"}</p>`;
  const recHtml = recs.length
    ? `<div style="margin-top:22px;padding:16px;border-radius:12px;background:#fbf8f1;border:1px solid #ebdab3">
<p style="margin:0 0 8px;font-weight:600">${sie ? "An Ihrem Termin noch verfügbar:" : "An deinem Termin noch frei:"}</p>
${recs.map((r) => `<p style="margin:4px 0">${esc(r.name)} – <strong>${esc(r.priceLabel)}</strong></p>`).join("")}
<p style="margin:8px 0 0;font-size:13px;color:#6f7882">${sie ? "Mit einem Klick im Kundenportal hinzubuchbar." : "Mit einem Klick im Kundenportal dazubuchbar."}</p></div>`
    : "";
  return {
    subject: sie ? `Noch ${span} bis zu Ihrem Event – ${b.booking_code}` : `Noch ${span} bis zu deinem Event! – ${b.booking_code}`,
    html: layout(title, `<p style="line-height:1.6">${esc(greeting(b))},</p><p style="line-height:1.6">${intro}</p>${steps}${wifiBlock(sie, wifi)}${codeBox(b)}${vbOffer ? vbOfferBlock(sie, vbOffer) : ""}${recHtml}`),
    text: `${greeting(b)},\n\n${stripTags(intro)}\n${openSteps.map((s) => `- ${s}`).join("\n")}${wifi.needed ? `\n\n${stripTags(wifiText(sie, wifi))}` : ""}\n\nZugangscode: ${loginCode(b)}${url ? `\n${url}` : ""}${vbOffer ? `\n\nNeu: ${vbPitchTitle(sie)} – ${vbPitchText(sie)}${vbOffer.tryUrl ? ` Kurz ausprobieren: ${vbOffer.tryUrl}` : ""}\n${euro2(vbOffer.price)} statt ${euro2(vbOffer.list)}, im Kundenportal dazubuchbar.` : ""}${recs.length ? `\n\nNoch verfügbar:\n${recs.map((r) => `- ${r.name}: ${r.priceLabel}`).join("\n")}` : ""}\n\n${BRAND}`,
  };
}

/** Erinnerungsmail: WLAN vor Ort (QR-Download) – Daten eintragen oder Router dazubuchen. */
function wifiText(sie: boolean, w: Extract<WifiState, { needed: true }>): string {
  if (w.router)
    return sie
      ? "<strong>📶 WLAN vor Ort:</strong> Unseren mobilen WLAN-Router haben Sie mitgebucht – um Internet für den Foto-Download per QR-Code müssen Sie sich nicht kümmern."
      : "<strong>📶 WLAN vor Ort:</strong> Unser mobiler WLAN-Router ist dabei – um Internet für den Foto-Download per QR-Code musst du dich nicht kümmern.";
  if (w.info)
    return sie
      ? `<strong>📶 WLAN vor Ort:</strong> Danke, die WLAN-Daten der Location liegen uns vor. Falls der Empfang am Aufstellort schwach ist, können Sie unseren mobilen WLAN-Router für ${esc(euro2(WIFI_PRICE))} im Kundenportal dazubuchen.`
      : `<strong>📶 WLAN vor Ort:</strong> Danke, die WLAN-Daten deiner Location haben wir. Falls der Empfang am Aufstellort schwach ist, kannst du unseren mobilen WLAN-Router für ${esc(euro2(WIFI_PRICE))} im Kundenportal dazubuchen.`;
  return sie
    ? `<strong>📶 Wichtig: WLAN vor Ort.</strong> Damit Ihre Gäste die Fotos direkt per QR-Code aufs Handy laden können, brauchen wir am Aufstellort Internet. Bitte fragen Sie bei der Location nach WLAN-Name und Passwort und tragen Sie beides im Kundenportal ein.<br><br><strong>Kein WLAN vorhanden oder Empfang unsicher?</strong> Dann bringen wir unseren mobilen WLAN-Router mit – <strong>${esc(euro2(WIFI_PRICE))}</strong>, mit einem Klick im Kundenportal dazubuchbar.`
    : `<strong>📶 Wichtig: WLAN vor Ort.</strong> Damit eure Gäste die Fotos direkt per QR-Code aufs Handy laden können, brauchen wir am Aufstellort Internet. Frag am besten bei deiner Location nach WLAN-Name und Passwort und trag beides im Kundenportal ein.<br><br><strong>Kein WLAN vorhanden oder Empfang unsicher?</strong> Dann bringen wir unseren mobilen WLAN-Router mit – <strong>${esc(euro2(WIFI_PRICE))}</strong>, mit einem Klick im Kundenportal dazubuchbar.`;
}

function wifiBlock(sie: boolean, w: WifiState): string {
  if (!w.needed) return "";
  const ok = w.router || !!w.info;
  return `<div style="margin-top:18px;padding:16px;border-radius:12px;background:${ok ? "#f1f8f3" : "#fbf8f1"};border:1px solid ${ok ? "#cfe6d6" : "#ebdab3"};font-size:14px;line-height:1.6">${wifiText(sie, w)}</div>`;
}

/** Erinnerungsmail: kurzer Hinweis auf VisionBooth (Gästefotos per QR-Code) – mit Ausprobier-Link (ohne Login). */
function vbOfferBlock(sie: boolean, o: { price: number; list: number; promo?: string; tryUrl?: string }): string {
  const btn = o.tryUrl
    ? `<div style="margin-top:14px"><a href="${esc(o.tryUrl)}" style="display:inline-block;padding:11px 20px;border-radius:999px;background:#d9b264;color:#1a1408;text-decoration:none;font-weight:700;font-size:14px">📸 Kurz am Handy ausprobieren</a></div>`
    : "";
  return `<div style="margin-top:22px;padding:18px;border-radius:14px;background:#0d0d10;color:#f3eee5">
<div style="font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:#dcb56a;font-weight:600">${esc(o.promo ?? "Neu · nur für Kunden")}</div>
<div style="margin-top:6px;font-family:Georgia,serif;font-size:19px;color:#ffffff">${vbPitchTitle(sie)}</div>
<p style="margin:6px 0 0;font-size:14px;line-height:1.55;color:rgba(243,238,229,.8)">${vbPitchText(sie)}</p>
${btn}
<p style="margin:12px 0 0;font-size:13px;color:rgba(243,238,229,.6)">${sie ? "Gefällt es Ihnen?" : "Gefällt's euch?"} <strong style="color:#f0d595">${esc(euro2(o.price))}</strong> statt <span style="text-decoration:line-through">${esc(euro2(o.list))}</span> – im Kundenportal dazubuchbar.</p>
</div>`;
}

/** Nach dem Event: Online-Galerie ist freigeschaltet + Bitte um Google-Bewertung. */
/** Was nach dem Event bereitliegt – steuert Betreff und Text der „Ist da“-Mails. */
export interface MediaReady {
  /** Online-Galerie mit Fotos (Fotospiegel/Fotobox) ist hinterlegt */
  photos: boolean;
  /** Online-Galerie mit 360°-Videos ist hinterlegt */
  videos?: boolean;
  /** Anzahl hochgeladener Audio-Nachrichten */
  audios: number;
}

function readyTexts(b: MailBooking, m: MediaReady) {
  const sie = isSie(b);
  const audios = m.audios > 0;
  const n = m.audios;
  const audioLine = sie
    ? `${n === 1 ? "Die Sprachnachricht Ihrer Gäste ist" : `Alle ${n} Sprachnachrichten Ihrer Gäste sind`} jetzt im Kundenportal – zum Anhören und mit einem Klick als Gesamtpaket (ZIP) zum Herunterladen.`
    : `${n === 1 ? "Die Sprachnachricht deiner Gäste ist" : `Alle ${n} Sprachnachrichten deiner Gäste sind`} jetzt im Kundenportal – zum Anhören und mit einem Klick als Gesamtpaket (ZIP) zum Herunterladen.`;
  const galleryWhat = m.photos && m.videos ? "Fotos und 360°-Videos" : m.videos ? "360°-Videos" : "Fotos";
  const galleryLine = sie
    ? `Alle ${galleryWhat} stehen in Ihrer Online-Galerie im Kundenportal zum Download bereit.`
    : `Alle ${galleryWhat} stehen in deiner Online-Galerie im Kundenportal zum Download bereit.`;
  const words = [m.photos && "Fotos", m.videos && "Videos", audios && "Audio-Nachrichten"].filter(Boolean) as string[];
  const list = words.length > 1 ? `${words.slice(0, -1).join(", ")} & ${words[words.length - 1]}` : words[0];
  const emoji = words.length > 1 ? " 🎉" : m.photos ? " 📸" : m.videos ? " 🎬" : audios ? " 🎙️" : "";
  const verb = m.photos || m.videos ? "sind online" : "sind da";
  const title = list
    ? sie ? `Ihre ${list} ${verb}` : `Deine ${list} ${verb}${emoji}`
    : sie ? "Danke, dass wir dabei sein durften" : "Danke, dass wir dabei sein durften 💛";
  const lines = [m.photos || m.videos ? galleryLine : "", audios ? audioLine : ""].filter(Boolean);
  return { title, lines };
}

/**
 * Nach dem Event: Fotos und/oder Audios sind da (je nach Buchung) plus Bitte um Bewertung.
 * informed = Kunde hat die „Ist da“-Info schon per Knopf bekommen → nur noch Danke + Bewertung.
 */
export function followupMail(b: MailBooking, reviewUrl: string | null, m: MediaReady = { photos: true, audios: 0 }, informed = false, reviewed = false) {
  const sie = isSie(b);
  const url = portalUrl();
  const r = readyTexts(b, informed ? { photos: false, videos: false, audios: 0 } : m);
  const thanks = sie ? "vielen Dank, dass wir bei Ihrem Event dabei sein durften!" : "danke, dass wir bei deinem Event dabei sein durften!";
  const still = informed
    ? sie
      ? "Ihre Erinnerungen finden Sie weiterhin jederzeit im Kundenportal."
      : "Deine Erinnerungen findest du weiterhin jederzeit im Kundenportal."
    : "";
  const ask = reviewed
    ? sie
      ? "Und herzlichen Dank für Ihre Google-Bewertung – darüber haben wir uns sehr gefreut!"
      : "Und danke dir für deine tolle Google-Bewertung – darüber haben wir uns riesig gefreut! 💛"
    : sie
    ? "Hat Ihnen unser Service gefallen? Wir würden uns sehr über eine kurze Google-Bewertung freuen – das hilft uns als kleinem Unternehmen enorm."
    : "Hat es dir gefallen? Wir würden uns riesig über eine kurze Google-Bewertung freuen – das hilft uns als kleinem Unternehmen enorm. 💛";
  if (reviewed) reviewUrl = null;
  const review = reviewUrl
    ? `<p style="margin:22px 0 0;text-align:center"><a href="${esc(reviewUrl)}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#16181c;color:#ffffff;text-decoration:none;font-weight:600">★★★★★ Bewertung schreiben</a></p>`
    : "";
  const body = [thanks, ...r.lines, still].filter(Boolean);
  return {
    subject: `${r.title} – ${BRAND}`,
    html: layout(r.title, `<p style="line-height:1.6">${esc(greeting(b))},</p>${body.map((l) => `<p style="line-height:1.6">${esc(l)}</p>`).join("")}${codeBox(b)}<p style="line-height:1.6">${ask}</p>${review}`),
    text: `${greeting(b)},\n\n${body.join("\n\n")}\n\nZugangscode: ${loginCode(b)}${url ? `\n${url}` : ""}\n\n${ask}${reviewUrl ? `\n${reviewUrl}` : ""}\n\n${BRAND}`,
  };
}

/**
 * Einmalige, freundliche Erinnerung an die Google-Bewertung – nur wenn der Link aus der
 * Danke-Mail (bzw. im Portal) noch nicht geöffnet wurde. Kein Druck, keine Gegenleistung (Google-Richtlinien).
 */
export function reviewReminderMail(b: MailBooking, link: string) {
  const sie = isSie(b);
  const date = formatDateGerman(b.event_date);
  const lines = sie
    ? [
        `wir hoffen, Sie denken noch gern an Ihr Event am ${date} zurück!`,
        "Wir haben eine kleine Bitte: Falls Sie mit uns zufrieden waren, würden Sie uns mit einer kurzen Google-Bewertung sehr helfen. Das dauert keine zwei Minuten – und für uns als kleines Familienunternehmen ist jede Bewertung Gold wert.",
        "Falls Sie schon bewertet haben: herzlichen Dank! Dann ignorieren Sie diese Nachricht einfach.",
      ]
    : [
        `wir hoffen, du denkst noch gern an euer Event am ${date} zurück!`,
        "Wir hätten eine kleine Bitte: Wenn es dir gefallen hat, würdest du uns mit einer kurzen Google-Bewertung riesig helfen. Das dauert keine zwei Minuten – und für uns als kleines Familienunternehmen ist jede Bewertung Gold wert. 💛",
        "Falls du schon bewertet hast: tausend Dank! Dann ignorier diese Nachricht einfach.",
      ];
  const bye = sie ? "Herzliche Grüße" : "Liebe Grüße";
  return {
    subject: sie ? `Eine kurze Bitte – ${BRAND}` : `Eine kleine Bitte 💛 – ${BRAND}`,
    html: layout(
      "",
      `<p style="line-height:1.6">${esc(greeting(b))},</p>${lines.map((l) => `<p style="line-height:1.6">${esc(l)}</p>`).join("")}
<p style="margin:22px 0;text-align:center"><a href="${esc(link)}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#16181c;color:#ffffff;text-decoration:none;font-weight:600">★★★★★ Bewertung schreiben</a></p>
<p style="line-height:1.6">${bye}<br>Dustin von ${BRAND}</p>`
    ),
    text: `${greeting(b)},\n\n${lines.join("\n\n")}\n\n${link}\n\n${bye}\nDustin von ${BRAND}`,
  };
}

/**
 * Per Knopf im Admin: Layout-Entwürfe (und ggf. persönlicher Startbildschirm) liegen zur Ansicht
 * im Kundenportal – bitte freigeben oder Änderungswunsch schreiben.
 */
export function layoutProofsMail(b: MailBooking, o: { layouts: string[]; screen: boolean; revised: boolean }) {
  const sie = isSie(b);
  const url = portalUrl();
  const n = o.layouts.length;
  const names = n ? (n > 1 ? `${o.layouts.slice(0, -1).map((l) => `„${l}“`).join(", ")} und „${o.layouts[n - 1]}“` : `„${o.layouts[0]}“`) : "";
  const thing = n === 0 ? (sie ? "Ihr persönlicher Startbildschirm" : "dein persönlicher Startbildschirm") : n === 1 ? (sie ? "Ihr Layout" : "dein Layout") : sie ? "Ihre Layouts" : "deine Layouts";
  const title = o.revised
    ? n > 1 ? (sie ? "Ihre überarbeiteten Layouts sind da" : "Deine überarbeiteten Layouts sind da 🎨") : n === 1 ? (sie ? "Ihr überarbeitetes Layout ist da" : "Dein überarbeitetes Layout ist da 🎨") : sie ? "Ihr überarbeiteter Startbildschirm ist da" : "Dein überarbeiteter Startbildschirm ist da 🎨"
    : n > 1 ? (sie ? "Ihre Layouts sind da" : "Deine Layouts sind da 🎨") : n === 1 ? (sie ? "Ihr Layout ist da" : "Dein Layout ist da 🎨") : sie ? "Ihr Startbildschirm ist da" : "Dein Startbildschirm ist da 🎨";
  const date = formatDateGerman(b.event_date);
  const what = n ? `${thing} ${names}` : thing;
  const intro = o.revised
    ? sie
      ? `wir haben Ihre Änderungswünsche umgesetzt – ${what} für Ihr Event am ${date} ${n > 1 ? "liegen" : "liegt"} jetzt in der neuen Version im Kundenportal für Sie bereit.`
      : `wir haben deine Änderungswünsche umgesetzt – ${what} für euer Event am ${date} ${n > 1 ? "liegen" : "liegt"} jetzt in der neuen Version im Kundenportal für dich bereit.`
    : sie
      ? `wir haben ${what} für Ihr Event am ${date} gestaltet – ${n > 1 ? "sie liegen" : n === 1 ? "es liegt" : "er liegt"} ab sofort zur Ansicht im Kundenportal bereit.`
      : `wir haben ${what} für euer Event am ${date} gestaltet – ${n > 1 ? "sie liegen" : n === 1 ? "es liegt" : "er liegt"} ab sofort zur Ansicht im Kundenportal bereit.`;
  const screenLine = n && o.screen ? (sie ? "Außerdem wartet Ihr persönlicher Startbildschirm auf Ihre Freigabe." : "Außerdem wartet dein persönlicher Startbildschirm auf deine Freigabe.") : "";
  // Knopf-Namen wie im Portal (LayoutProofsSection / PersonalizedScreenWorkflow)
  const ok = n ? "Layout freigeben" : "Startbildschirm freigeben";
  const steps = sie
    ? [`Gefällt Ihnen alles? Dann klicken Sie einfach auf „${ok}“.`, "Sie möchten etwas ändern? Dann auf „Änderungen anfordern“ klicken und Ihren Wunsch dazuschreiben – wir passen es gern an."]
    : [`Gefällt dir alles? Dann tipp einfach auf „${ok}“.`, "Du möchtest etwas ändern? Dann auf „Änderungen anfordern“ tippen und deinen Wunsch dazuschreiben – wir passen es gern an."];
  const soon = sie ? "Am besten geben Sie uns in den nächsten Tagen Rückmeldung, damit wir alles rechtzeitig für Ihr Event vorbereiten können." : "Am besten gibst du uns in den nächsten Tagen Rückmeldung, damit wir alles rechtzeitig für euer Event vorbereiten können.";
  const target = n ? "/dashboard/layout-freigabe" : "/dashboard/startbildschirm";
  const label = n ? (n > 1 ? "Layouts ansehen" : "Layout ansehen") : "Startbildschirm ansehen";
  const button = url ? `<p style="margin:22px 0;text-align:center"><a href="${esc(url)}${target}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#a87731;color:#ffffff;text-decoration:none;font-weight:600">${label}</a></p>` : "";
  const subject = `${title.replace(/ 🎨$/, "")} – ${b.booking_code}`;
  return {
    subject,
    html: layout(
      esc(title),
      `<p style="line-height:1.6">${esc(greeting(b))},</p><p style="line-height:1.6">${esc(intro)}</p>${screenLine ? `<p style="line-height:1.6">${esc(screenLine)}</p>` : ""}
<ul style="margin:12px 0;padding-left:20px;line-height:1.7">${steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>${button}
<p style="line-height:1.6">${esc(soon)}</p>${codeBox(b)}`
    ),
    text: `${greeting(b)},\n\n${intro}${screenLine ? `\n\n${screenLine}` : ""}\n\n${steps.map((s) => `– ${s}`).join("\n")}\n\n${url ? `${url}${target}\n\n` : ""}${soon}\n\nZugangscode: ${loginCode(b)}\n\n${BRAND}`,
  };
}

/** Per Knopf im Admin: „Deine Fotos/Audios sind da“ – sofort nach dem Hochladen, ohne Bewertungsbitte. */
export function mediaReadyMail(b: MailBooking, m: MediaReady) {
  const sie = isSie(b);
  const url = portalUrl();
  const r = readyTexts(b, m);
  const hello = "es ist so weit:";
  const look = m.photos || m.videos;
  const enjoy = look && m.audios ? (sie ? "Viel Freude beim Anschauen und Anhören!" : "Viel Freude beim Anschauen und Anhören! 💛") : m.audios ? (sie ? "Viel Freude beim Anhören!" : "Viel Freude beim Anhören! 💛") : sie ? "Viel Freude beim Anschauen!" : "Viel Freude beim Anschauen! 💛";
  return {
    subject: `${r.title} – ${BRAND}`,
    html: layout(r.title, `<p style="line-height:1.6">${esc(greeting(b))},</p><p style="line-height:1.6">${hello}</p>${r.lines.map((l) => `<p style="line-height:1.6">${esc(l)}</p>`).join("")}${codeBox(b)}<p style="line-height:1.6">${esc(enjoy)}</p>`),
    text: `${greeting(b)},\n\n${hello}\n\n${r.lines.join("\n\n")}\n\nZugangscode: ${loginCode(b)}${url ? `\n${url}` : ""}\n\n${enjoy}\n\n${BRAND}`,
  };
}

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, "");
}

export function adminNotificationMail(b: MailBooking & { email: string | null; phone: string | null; company: string | null; lifecycle: string; inquiry_message: string | null; reason?: string | null; accessNote?: string | null }) {
  const status = b.lifecycle === "reserviert" ? "RESERVIERT – bitte bestätigen" : `ANFRAGE – ${b.reason ?? "bitte prüfen"}`;
  const url = portalUrl();
  return {
    subject: `Neue Website-Anfrage ${b.booking_code} · ${formatDateGerman(b.event_date)} · ${status}`,
    html: layout(
      "Neue Website-Anfrage",
      `<p><strong>${esc(status)}</strong></p>
<p style="line-height:1.6">${esc(b.customer_name)}${b.company ? ` · ${esc(b.company)}` : ""}<br>${esc(b.email)} · ${esc(b.phone)}</p>
${details(b)}
${b.accessNote ? `<p style="margin-top:14px;padding:12px;background:#fff7e6;border-radius:10px;color:#8a5a00"><strong>⚠️ Bitte beachten:</strong> ${esc(b.accessNote)}</p>` : ""}
${b.inquiry_message ? `<p style="margin-top:14px;padding:12px;background:#f4f5f6;border-radius:10px;white-space:pre-wrap">${esc(b.inquiry_message)}</p>` : ""}
${url ? `<p style="margin-top:18px"><a href="${esc(url)}/admin/anfragen" style="color:#a87731;font-weight:600">Im Admin öffnen →</a></p>` : ""}`
    ),
    text: `${status}\n${b.customer_name} ${b.company ?? ""}\n${b.email} ${b.phone ?? ""}\n${formatDateGerman(b.event_date)} · ${b.location ?? ""}\n${itemsRows(b).text}${b.accessNote ? `\n\nBitte beachten: ${b.accessNote}` : ""}\n\n${b.inquiry_message ?? ""}`,
    replyTo: b.email ?? undefined,
  };
}

/**
 * Nach der Unterschrift: vollständiger Vertragstext per E-Mail – so hat der
 * Kunde den Vertrag inkl. Widerrufsbelehrung auf einem dauerhaften Datenträger.
 */
export function contractSignedMail(b: MailBooking, contractHtml: string, contractText: string, noDeposit = false, depositPaid = false) {
  const sie = isSie(b);
  const url = portalUrl();
  const intro = sie
    ? `vielen Dank – Ihr Mietvertrag ist unterschrieben und damit abgeschlossen. Nachfolgend finden Sie Ihr Exemplar zur Aufbewahrung. ${noDeposit ? "Eine Anzahlung ist nicht nötig – die Rechnung über den Gesamtbetrag erhalten Sie gesondert." : depositPaid ? "Ihre Anzahlung haben wir bereits erhalten – die Rechnung über den Restbetrag erhalten Sie gesondert." : "Die Rechnung über die Anzahlung erhalten Sie in Kürze gesondert per E-Mail."}`
    : `danke – dein Mietvertrag ist unterschrieben und damit abgeschlossen! Nachfolgend findest du dein Exemplar zum Aufbewahren. ${noDeposit ? "Eine Anzahlung brauchst du nicht – du zahlst alles auf einmal, so wie im Vertrag gewählt." : depositPaid ? "Deine Anzahlung haben wir schon erhalten – die Rechnung über den Restbetrag bekommst du gesondert." : "Die Rechnung über die Anzahlung bekommst du in Kürze gesondert per E-Mail."}`;
  return {
    subject: `${sie ? "Ihr" : "Dein"} Mietvertrag ${b.booking_code} – ${BRAND}`,
    html: layout(
      sie ? "Ihr Mietvertrag" : "Dein Mietvertrag ✍️",
      `<p style="line-height:1.6">${esc(greeting(b))},</p><p style="line-height:1.6">${intro}</p>
${url ? `<p style="margin:16px 0"><a href="${esc(url)}/dashboard/vertrag" style="color:#a87731;font-weight:600">Vertrag im Kundenportal ansehen →</a></p>` : ""}
<div style="margin-top:20px;padding-top:16px;border-top:1px solid #e4e6e8">${contractHtml}</div>`
    ),
    text: `${greeting(b)},\n\n${intro}\n\n${contractText}\n\n${BRAND}`,
  };
}

export function contractAdminMail(b: MailBooking, signer: string, noDeposit = false, shortNotice = false, depositPaid = false) {
  const url = portalUrl();
  return {
    subject: `Mietvertrag unterschrieben: ${b.booking_code} · ${formatDateGerman(b.event_date)}`,
    html: layout(
      "Mietvertrag unterschrieben",
      `<p style="line-height:1.6"><strong>${esc(signer)}</strong> hat den Mietvertrag für <strong>${esc(b.booking_code)}</strong> (${esc(formatDateGerman(b.event_date))}) digital unterschrieben.</p>
${details(b)}
<p style="line-height:1.6"><strong>Nächster Schritt für dich:</strong> ${shortNotice ? `Kurzfristige Buchung, keine Anzahlung – Rechnung über den Gesamtbetrag in Lexware Office schreiben, zahlbar innerhalb von 3 Tagen (spätestens ${esc(formatDateGerman(shortNoticeLastDay(b.event_date)))})` : noDeposit && fullPaymentTerms(b)?.after ? `Keine Anzahlung (so vereinbart) – Rechnung über den Gesamtbetrag erst <strong>nach der Veranstaltung</strong> in Lexware Office schreiben, zahlbar innerhalb von ${fullPaymentTerms(b)!.dueDays} Tagen` : noDeposit ? `Keine Anzahlung${fullPaymentTerms(b) ? ` (so vereinbart, fällig ${fullPaymentTerms(b)!.dueDays} Tage vorher)` : ` (bis ${NO_DEPOSIT_UP_TO} €)`} – Rechnung über den Gesamtbetrag in Lexware Office schreiben` : depositPaid ? "Anzahlung ist schon erhalten – nichts zu tun, Restbetrag wie vereinbart" : "Anzahlungsrechnung in Lexware Office schreiben"} – Verwendungszweck ${esc(b.booking_code)}.</p>
${url ? `<p style="margin-top:18px"><a href="${esc(url)}/admin/zahlungen" style="color:#a87731;font-weight:600">Zu den Zahlungen →</a></p>` : ""}`
    ),
    text: `${signer} hat den Mietvertrag für ${b.booking_code} (${formatDateGerman(b.event_date)}) unterschrieben.${url ? `\n${url}/admin/anfragen` : ""}`,
  };
}

/**
 * Eingangsbestätigung, wenn der Termin nicht automatisch reserviert werden
 * konnte (Gerät belegt oder kurzfristig) – der Admin prüft persönlich.
 */
export function inquiryReceivedMail(b: MailBooking, reason: "belegt" | "kurzfristig") {
  const sie = isSie(b);
  const date = formatDateGerman(b.event_date);
  const why =
    reason === "kurzfristig"
      ? sie
        ? "Da Ihr Termin sehr kurzfristig ist, prüfen wir Verfügbarkeit und Vorbereitung persönlich."
        : "Da dein Termin sehr kurzfristig ist, prüfen wir Verfügbarkeit und Vorbereitung persönlich."
      : sie
        ? "Ihr Wunschgerät ist an diesem Tag leider bereits gebucht. Wir prüfen persönlich, ob wir es trotzdem möglich machen können, oder schlagen Ihnen eine passende Alternative vor."
        : "Dein Wunschgerät ist an diesem Tag leider schon gebucht. Wir prüfen persönlich, ob wir es trotzdem möglich machen können, oder schlagen dir eine passende Alternative vor.";
  const intro = sie
    ? `vielen Dank für Ihre Anfrage für den <strong>${esc(date)}</strong>! ${why}`
    : `danke für deine Anfrage für den <strong>${esc(date)}</strong>! ${why}`;
  const next = sie
    ? "Sie erhalten innerhalb von 24 Stunden eine persönliche Rückmeldung von uns. Eilt es? Dann rufen Sie uns gern an oder schreiben per WhatsApp: 0176 22748363."
    : "Du bekommst innerhalb von 24 Stunden eine persönliche Rückmeldung von uns. Eilt es? Dann ruf uns gern an oder schreib per WhatsApp: 0176 22748363.";
  return {
    subject: sie ? `Ihre Anfrage für den ${date} – ${BRAND}` : `Deine Anfrage für den ${date} – ${BRAND}`,
    html: layout(
      sie ? "Ihre Anfrage ist bei uns angekommen" : "Deine Anfrage ist angekommen",
      `<p style="line-height:1.6">${esc(greeting(b))},</p><p style="line-height:1.6">${intro}</p>
<p style="line-height:1.6">${next}</p>${details(b)}
<p style="margin-top:18px;color:#6f7882;font-size:13px;line-height:1.6">Richtpreis, unverbindlich. ${tax(b)}</p>`
    ),
    text: `${greeting(b)},\n\n${stripTags(intro)}\n\n${next}\n\nDatum: ${date}\n${itemsRows(b).text}\n\n${tax(b)}\n\n${BRAND}`,
  };
}

/** Freundliche Erinnerung, den Mietvertrag im Portal zu unterschreiben. */
export function contractReminderMail(b: MailBooking) {
  const sie = isSie(b);
  const url = portalUrl();
  const intro = sie
    ? `Ihr Termin am <strong>${esc(formatDateGerman(b.event_date))}</strong> ist bestätigt – es fehlt nur noch Ihre Unterschrift unter dem Mietvertrag, damit alles unter Dach und Fach ist. Er ist bereits vollständig vorausgefüllt – in ca. 2 Minuten erledigt, direkt am Handy.`
    : `dein Termin am <strong>${esc(formatDateGerman(b.event_date))}</strong> ist bestätigt – es fehlt nur noch deine Unterschrift unter dem Mietvertrag, damit alles unter Dach und Fach ist. Er ist schon vorausgefüllt – in ca. 2 Minuten erledigt, direkt am Handy.`;
  const button = url
    ? `<p style="margin:22px 0;text-align:center"><a href="${esc(url)}/dashboard/vertrag" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#a87731;color:#ffffff;text-decoration:none;font-weight:600">Mietvertrag unterschreiben</a></p>`
    : "";
  return {
    subject: sie ? `Nur noch ein Schritt: Ihr Mietvertrag – ${b.booking_code}` : `Nur noch ein Schritt: Dein Mietvertrag – ${b.booking_code}`,
    html: layout(
      "Nur noch ein Schritt",
      `<p style="line-height:1.6">${esc(greeting(b))},</p><p style="line-height:1.6">${intro}</p>${button}${codeBox(b)}
<p style="color:#6f7882;font-size:13px;line-height:1.6">${sie ? "Fragen zum Vertrag? Antworten Sie einfach auf diese E-Mail." : "Fragen zum Vertrag? Antworte einfach auf diese E-Mail."}</p>`
    ),
    text: `${greeting(b)},\n\n${stripTags(intro)}\n\n${url ? `${url}/dashboard/vertrag\n` : ""}Zugangscode: ${loginCode(b)}\n\n${BRAND}`,
  };
}

/**
 * Letzte Erinnerung ca. 10 Tage vor dem Event – nur wenn im Portal noch etwas fehlt
 * (Startbildschirm, Layout, Motiv, WLAN …). deadline = „bitte bis“ (null = so bald wie möglich).
 */
export function finalReminderMail(b: MailBooking, openSteps: string[], deadline: string | null) {
  const sie = isSie(b);
  const url = portalUrl();
  const date = esc(formatDateGerman(b.event_date));
  const by = deadline ? `bis spätestens <strong>${esc(formatDateGerman(deadline))}</strong>` : "so bald wie möglich";
  const intro = sie
    ? `Ihr Event am <strong>${date}</strong> rückt näher! Damit wir alles rechtzeitig für Sie vorbereiten können, fehlt im Kundenportal noch Folgendes – bitte ergänzen Sie das ${by}:`
    : `dein Event am <strong>${date}</strong> rückt näher! Damit wir alles rechtzeitig für dich vorbereiten können, fehlt in deinem Kundenportal noch Folgendes – bitte erledige das ${by}:`;
  const steps = `<ul style="margin:14px 0;padding-left:20px;line-height:1.8">${openSteps.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
  const outro = sie
    ? "Dauert nur ein paar Minuten. Falls bis dahin nichts ausgewählt ist, melden wir uns kurz bei Ihnen. Fragen? Antworten Sie einfach auf diese E-Mail."
    : "Dauert nur ein paar Minuten. Falls bis dahin nichts ausgewählt ist, melden wir uns kurz bei dir. Fragen? Antworte einfach auf diese E-Mail.";
  return {
    subject: sie ? `Bitte noch ergänzen: Angaben für Ihr Event – ${b.booking_code}` : `Kurze Erinnerung: Es fehlen noch ein paar Angaben – ${b.booking_code}`,
    html: layout(
      sie ? "Bitte noch ergänzen" : "Fast geschafft!",
      `<p style="line-height:1.6">${esc(greeting(b))},</p><p style="line-height:1.6">${intro}</p>${steps}${codeBox(b)}<p style="color:#6f7882;font-size:13px;line-height:1.6">${outro}</p>`
    ),
    text: `${greeting(b)},\n\n${stripTags(intro)}\n${openSteps.map((x) => `- ${x}`).join("\n")}\n\n${url ? `${url}/dashboard\n` : ""}Zugangscode: ${loginCode(b)}\n\n${outro}\n\n${BRAND}`,
  };
}

/** Für dich: Bei diesen Buchungen fehlt kurz vor dem Event noch etwas im Portal (Kunde wurde schon erinnert). */
export function openStepsAdminMail(list: { id: string; booking_code: string; name: string; event_date: string; steps: string[] }[]) {
  const url = portalUrl();
  const rows = list
    .map(
      (x) => `<div style="margin:0 0 14px;padding:12px 14px;border-radius:10px;background:#fbf8f1;border:1px solid #ebdab3">
<p style="margin:0;font-weight:600">${url ? `<a href="${esc(url)}/admin/bookings/${esc(x.id)}" style="color:#1f2328">${esc(x.booking_code)} · ${esc(x.name)}</a>` : `${esc(x.booking_code)} · ${esc(x.name)}`}</p>
<p style="margin:2px 0 6px;font-size:13px;color:#6f7882">Event am ${esc(formatDateGerman(x.event_date))}</p>
<p style="margin:0;font-size:14px">Fehlt noch: ${esc(x.steps.join(", "))}</p></div>`
    )
    .join("");
  const n = list.length;
  return {
    subject: n === 1 ? `Kurz vor dem Event fehlt noch etwas – ${list[0].booking_code}` : `${n} Buchungen: kurz vor dem Event fehlt noch etwas`,
    html: layout(
      "Kunde hat noch nicht alles ausgewählt",
      `<p style="line-height:1.6">${n === 1 ? "Bei dieser Buchung" : "Bei diesen Buchungen"} fehlt wenige Tage vor dem Event noch etwas im Kundenportal. Der Kunde wurde automatisch erinnert (bzw. hat die Schritte bei kurzfristiger Buchung in der Bestätigung bekommen). Am besten kurz anrufen oder per WhatsApp nachfassen, notfalls selbst ein passendes Standard-Layout bzw. einen Startbildschirm auswählen.</p>${rows}`
    ),
    text: `Kurz vor dem Event fehlt noch etwas:\n${list.map((x) => `- ${x.booking_code} ${x.name} (${formatDateGerman(x.event_date)}): ${x.steps.join(", ")}${url ? ` – ${url}/admin/bookings/${x.id}` : ""}`).join("\n")}`,
  };
}

/**
 * Erinnerung: Begrüßungsansage fürs Audiogästebuch fehlt noch.
 * overdue = Frist schon vorbei (Upload geht trotzdem weiter).
 */
export function greetingReminderMail(b: MailBooking, deadline: string, overdue: boolean) {
  const sie = isSie(b);
  const url = portalUrl();
  const dl = esc(formatDateGerman(deadline));
  const what = sie
    ? "Das ist die kurze Nachricht, die Ihre Gäste hören, wenn sie den Hörer abnehmen."
    : "Das ist die kurze Nachricht, die deine Gäste hören, wenn sie den Hörer abnehmen.";
  const intro = overdue
    ? sie
      ? `für Ihr Audiogästebuch am <strong>${esc(formatDateGerman(b.event_date))}</strong> fehlt uns noch Ihre Begrüßungsansage. ${what} Die Frist (${dl}) ist zwar schon vorbei – Sie können die Ansage aber trotzdem noch hochladen. Bitte erledigen Sie das so bald wie möglich, damit wir alles rechtzeitig vorbereiten können.`
      : `für dein Audiogästebuch am <strong>${esc(formatDateGerman(b.event_date))}</strong> fehlt uns noch deine Begrüßungsansage. ${what} Die Frist (${dl}) ist zwar schon vorbei – du kannst die Ansage aber trotzdem noch hochladen. Bitte erledige das so bald wie möglich, damit wir alles rechtzeitig vorbereiten können.`
    : sie
      ? `bald ist es so weit! Für Ihr Audiogästebuch fehlt nur noch Ihre Begrüßungsansage. ${what} Bitte laden Sie sie bis zum <strong>${dl}</strong> im Kundenportal hoch.`
      : `bald ist es so weit! Für dein Audiogästebuch fehlt nur noch deine Begrüßungsansage. ${what} Bitte lade sie bis zum <strong>${dl}</strong> im Kundenportal hoch.`;
  const tip = sie
    ? "So geht’s ganz einfach: Nehmen Sie die Ansage mit der Sprachmemo-App Ihres Handys auf (ca. 10–30 Sekunden) und laden Sie die Datei im Portal hoch (MP3, M4A oder WAV). Zum Beispiel: „Schön, dass Sie da sind! Hinterlassen Sie uns nach dem Signalton eine kleine Nachricht.“"
    : "So geht’s ganz einfach: Nimm die Ansage mit der Sprachmemo-App deines Handys auf (ca. 10–30 Sekunden) und lade die Datei im Portal hoch (MP3, M4A oder WAV). Zum Beispiel: „Schön, dass du da bist! Hinterlass uns nach dem Signalton eine kleine Nachricht.“";
  const help = sie
    ? "Falls Sie Hilfe benötigen oder nicht zurechtkommen, melden Sie sich gern – antworten Sie einfach auf diese E-Mail. Sie können uns die Aufnahme auch direkt als Anhang schicken."
    : "Falls du Hilfe brauchst oder nicht zurechtkommst, melde dich gern – antworte einfach auf diese E-Mail. Du kannst uns die Aufnahme auch direkt als Anhang schicken.";
  const button = url
    ? `<p style="margin:22px 0;text-align:center"><a href="${esc(url)}/dashboard/audiogaestebuch" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#a87731;color:#ffffff;text-decoration:none;font-weight:600">Begrüßungsansage hochladen</a></p>`
    : "";
  const subject = overdue
    ? sie
      ? `Bitte noch Ihre Begrüßungsansage hochladen – ${b.booking_code}`
      : `Bitte noch deine Begrüßungsansage hochladen – ${b.booking_code}`
    : sie
      ? `Ihre Begrüßungsansage fürs Audiogästebuch – ${b.booking_code}`
      : `Deine Begrüßungsansage fürs Audiogästebuch – ${b.booking_code}`;
  return {
    subject,
    html: layout(
      "Begrüßungsansage",
      `<p style="line-height:1.6">${esc(greeting(b))},</p><p style="line-height:1.6">${intro}</p>${button}
<div style="margin:18px 0;padding:14px 16px;border-radius:12px;background:#f7f3ec;line-height:1.6;font-size:14px">🎙️ ${esc(tip)}</div>${codeBox(b)}
<p style="line-height:1.6">${esc(help)}</p>`
    ),
    text: `${greeting(b)},\n\n${stripTags(intro)}\n\n${url ? `${url}/dashboard/audiogaestebuch\n\n` : ""}${tip}\n\nZugangscode: ${loginCode(b)}\n\n${help}\n\n${BRAND}`,
  };
}

/** An dich: Begrüßungsansage fehlt trotz abgelaufener Frist (Kunde wurde gerade erinnert). */
export function greetingAdminMail(b: MailBooking, deadline: string) {
  const name = b.customer_name || b.couple_names || b.booking_code;
  const line = `${name} (${b.booking_code}) hat die Begrüßungsansage fürs Audiogästebuch noch nicht hochgeladen. Frist war der ${formatDateGerman(deadline)}, Event am ${formatDateGerman(b.event_date)}. Der Kunde wurde gerade automatisch erinnert – ggf. kurz anrufen oder per WhatsApp nachfassen.`;
  return {
    subject: `Begrüßungsansage fehlt noch – ${b.booking_code}`,
    html: layout("Begrüßungsansage fehlt", `<p style="line-height:1.6">${esc(line)}</p>`),
    text: line,
  };
}

// ---------------------------------------------------------------------------
// Zahlungen (Rechnungen selbst kommen aus Lexware Office)
// ---------------------------------------------------------------------------

export interface MailBank {
  holder: string | null;
  iban: string | null;
  bic: string | null;
}

function euro2(n: number): string {
  return n.toLocaleString("de-DE", { style: "currency", currency: "EUR" });
}

function bankBox(b: MailBooking, bank: MailBank | null, amount: number): { html: string; text: string } {
  if (!bank?.iban) {
    return { html: `<p style="line-height:1.6">Betrag: <strong>${esc(euro2(amount))}</strong> · Verwendungszweck: <strong>${esc(b.booking_code)}</strong> · Bankverbindung siehe Rechnung.</p>`, text: `Betrag: ${euro2(amount)}\nVerwendungszweck: ${b.booking_code}\nBankverbindung: siehe Rechnung` };
  }
  const rows = [
    ["Betrag", euro2(amount)],
    ...(bank.holder ? [["Empfänger", bank.holder]] : []),
    ["IBAN", bank.iban],
    ...(bank.bic ? [["BIC", bank.bic]] : []),
    ["Verwendungszweck", b.booking_code],
  ];
  return {
    html: `<table role="presentation" width="100%" style="margin:18px 0;padding:14px;border-radius:12px;background:#fbf8f1;border:1px solid #ebdab3;font-size:14px">${rows
      .map(([k, v]) => `<tr><td style="color:#6f7882;padding:3px 0">${esc(k)}</td><td style="text-align:right;font-weight:600">${esc(v)}</td></tr>`)
      .join("")}</table>`,
    text: rows.map(([k, v]) => `${k}: ${v}`).join("\n"),
  };
}

/** Bestätigung an den Kunden: Gesamtbetrag ist vollständig eingegangen (vom Admin per Knopf ausgelöst). */
export function paymentCompleteMail(b: MailBooking, total: number | null) {
  const sie = isSie(b);
  const url = portalUrl();
  const amount = total != null ? ` von <strong>${esc(euro2(total))}</strong>` : "";
  const intro = sie
    ? `der Gesamtbetrag${amount} für Ihre Buchung <strong>${esc(b.booking_code)}</strong> ist vollständig bei uns eingegangen – herzlichen Dank! Damit ist alles bezahlt, es folgen keine weiteren Zahlungsaufforderungen.`
    : `der Gesamtbetrag${amount} für deine Buchung <strong>${esc(b.booking_code)}</strong> ist vollständig bei uns eingegangen – herzlichen Dank! Damit ist alles bezahlt, es kommen keine weiteren Zahlungsaufforderungen.`;
  const outro = sie
    ? `Wir freuen uns auf Ihr Event am <strong>${esc(formatDateGerman(b.event_date))}</strong>. Alle Details und Ihre Rechnung finden Sie jederzeit in Ihrem Kundenportal.`
    : `Wir freuen uns auf dein Event am <strong>${esc(formatDateGerman(b.event_date))}</strong>. Alle Details und deine Rechnung findest du jederzeit in deinem Kundenportal.`;
  const portal = url
    ? `<p style="margin:18px 0"><a href="${esc(url)}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#a87731;color:#ffffff;text-decoration:none;font-weight:600">Zum Kundenportal</a></p>`
    : "";
  return {
    subject: sie ? `Zahlung vollständig erhalten · ${b.booking_code}` : `Zahlung vollständig erhalten ✓ · ${b.booking_code}`,
    html: layout("Zahlung vollständig erhalten ✓", `<p style="line-height:1.6">${esc(greeting(b))},</p><p style="line-height:1.6">${intro}</p><p style="line-height:1.6">${outro}</p>${portal}`),
    text: `${greeting(b)},\n\n${stripTags(intro)}\n\n${stripTags(outro)}\n\n${url ? `Kundenportal: ${url}\n\n` : ""}${BRAND}`,
  };
}

/** Online-Galerie läuft bald ab – mit Verlängerung im Kundenportal (+30 / +60 Tage). */
export function galleryExpiryMail(b: MailBooking, o: { url: string; until: string; days: number; canExtend: boolean }) {
  const sie = isSie(b);
  const portal = portalUrl();
  const until = esc(formatDateGerman(o.until));
  const intro = sie
    ? `Ihre Online-Galerie mit den 360°-Videos ist noch <strong>${o.days} Tage</strong> online – bis zum <strong>${until}</strong>. Danach werden die Videos aus Datenschutzgründen automatisch gelöscht.`
    : `deine Online-Galerie mit den 360°-Videos ist noch <strong>${o.days} Tage</strong> online – bis zum <strong>${until}</strong>. Danach werden die Videos aus Datenschutzgründen automatisch gelöscht.`;
  const tip = sie
    ? "Laden Sie Ihre Lieblingsvideos am besten jetzt herunter – am Computer geht das mit einem Klick für alle."
    : "Lade deine Lieblingsvideos am besten jetzt herunter – am Computer geht das mit einem Klick für alle.";
  const extend = o.canExtend
    ? sie
      ? "Sie möchten die Galerie länger behalten? Im Kundenportal verlängern Sie mit einem Klick: <strong>+30 Tage für 9 €</strong> oder <strong>+60 Tage für 15 €</strong>" + (taxMode(b) === "zzgl" ? " (zzgl. MwSt.)." : ".")
      : "Du möchtest die Galerie länger behalten? Im Kundenportal verlängerst du mit einem Klick: <strong>+30 Tage für 9 €</strong> oder <strong>+60 Tage für 15 €</strong>."
    : "";
  const btn = (href: string, label: string, gold: boolean) =>
    `<a href="${esc(href)}" style="display:inline-block;margin:4px;padding:12px 20px;border-radius:10px;background:${gold ? "#a87731" : "#1f2227"};color:#ffffff;text-decoration:none;font-weight:600">${label}</a>`;
  return {
    subject: sie ? `Ihre Video-Galerie ist noch ${o.days} Tage online – ${b.booking_code}` : `Deine Video-Galerie ist noch ${o.days} Tage online – ${b.booking_code}`,
    html: layout(
      "Nur noch wenige Tage online",
      `<p style="line-height:1.6">${esc(greeting(b))},</p><p style="line-height:1.6">${intro}</p><p style="line-height:1.6">${esc(tip)}</p>${extend ? `<p style="line-height:1.6">${extend}</p>` : ""}
<p style="margin:20px 0;text-align:center">${btn(o.url, "Galerie öffnen", false)}${o.canExtend && portal ? btn(portal, "Im Portal verlängern", true) : ""}</p>${o.canExtend ? codeBox(b) : ""}`
    ),
    text: `${greeting(b)},\n\n${stripTags(intro)}\n\n${tip}\n\n${extend ? stripTags(extend) + "\n\n" : ""}Galerie: ${o.url}${o.canExtend && portal ? `\nKundenportal: ${portal}\nZugangscode: ${loginCode(b)}` : ""}\n\n${BRAND}`,
  };
}

/** Bestätigung an den Kunden: Anzahlung ist eingegangen – plus was noch offen ist (je nach Zahlungsweise). */
export function depositReceivedMail(
  b: MailBooking,
  o: { deposit: number; rest: number; method: "ueberweisung" | "bar" | null; restDueDate: string; afterEventDays: number | null; pickupOnly: boolean }
) {
  const sie = isSie(b);
  const url = portalUrl();
  const date = esc(formatDateGerman(b.event_date));
  const rest = `<strong>${esc(euro2(o.rest))}</strong>`;
  const intro = sie
    ? `vielen Dank – Ihre <strong>Anzahlung über ${esc(euro2(o.deposit))}</strong> ist bei uns eingegangen. Damit ist Ihr Termin am <strong>${date}</strong> fest für Sie reserviert.`
    : `vielen Dank – deine <strong>Anzahlung über ${esc(euro2(o.deposit))}</strong> ist bei uns eingegangen. Damit ist dein Termin am <strong>${date}</strong> fest für dich reserviert.`;
  const open =
    o.afterEventDays != null
      ? sie
        ? `Den Restbetrag von ${rest} stellen wir Ihnen wie vereinbart nach der Veranstaltung in Rechnung (zahlbar innerhalb von ${o.afterEventDays} Tagen).`
        : `Den Restbetrag von ${rest} stellen wir dir wie vereinbart nach der Veranstaltung in Rechnung (zahlbar innerhalb von ${o.afterEventDays} Tagen).`
      : o.method === "bar"
        ? sie
          ? `Den Restbetrag von ${rest} zahlen Sie wie vereinbart bar bei der ${o.pickupOnly ? "Abholung" : "Lieferung"}.`
          : `Den Restbetrag von ${rest} zahlst du wie vereinbart bar bei der ${o.pickupOnly ? "Abholung" : "Lieferung"}.`
        : o.method === "ueberweisung"
          ? o.restDueDate < new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" })
            ? sie
              ? `Den Restbetrag von ${rest} überweisen Sie bitte zeitnah – die Frist (${esc(formatDateGerman(o.restDueDate))}) ist bereits erreicht.`
              : `Den Restbetrag von ${rest} überweist du bitte zeitnah – die Frist (${esc(formatDateGerman(o.restDueDate))}) ist bereits erreicht.`
            : sie
              ? `Den Restbetrag von ${rest} überweisen Sie bitte bis zum <strong>${esc(formatDateGerman(o.restDueDate))}</strong> – wir erinnern Sie rechtzeitig daran.`
              : `Den Restbetrag von ${rest} überweist du bitte bis zum <strong>${esc(formatDateGerman(o.restDueDate))}</strong> – wir erinnern dich rechtzeitig daran.`
          : sie
            ? `Noch offen ist der Restbetrag von ${rest}. Teilen Sie uns gern kurz mit, ob Sie ihn überweisen oder bar bei der Übergabe zahlen möchten.`
            : `Noch offen ist der Restbetrag von ${rest}. Sag uns gern kurz, ob du ihn überweisen oder bar bei der Übergabe zahlen möchtest.`;
  const portal = url
    ? `<p style="margin:18px 0"><a href="${esc(url)}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#a87731;color:#ffffff;text-decoration:none;font-weight:600">Zum Kundenportal</a></p>`
    : "";
  return {
    subject: sie ? `Anzahlung erhalten · ${b.booking_code}` : `Anzahlung erhalten ✓ · ${b.booking_code}`,
    html: layout(
      "Anzahlung erhalten ✓",
      `<p style="line-height:1.6">${esc(greeting(b))},</p><p style="line-height:1.6">${intro}</p>
<div style="margin:18px 0;padding:14px 16px;border-radius:12px;background:#f7f3ec;line-height:1.6">${open}</div>${portal}`
    ),
    text: `${greeting(b)},\n\n${stripTags(intro)}\n\n${stripTags(open)}\n\n${url ? `Kundenportal: ${url}\n\n` : ""}${BRAND}`,
  };
}

/** Anzahlung 7 Tage nach der Auftragsbestätigung noch nicht eingegangen. */
export function depositReminderMail(b: MailBooking, amount: number, bank: MailBank | null) {
  const sie = isSie(b);
  const box = bankBox(b, bank, amount);
  const intro = sie
    ? `wir freuen uns auf Ihr Event am <strong>${esc(formatDateGerman(b.event_date))}</strong>! Bei uns ist die Anzahlung für Ihre Buchung noch nicht eingegangen. Damit Ihr Termin verbindlich für Sie geblockt bleibt, überweisen Sie diese bitte in den nächsten Tagen:`
    : `wir freuen uns auf dein Event am <strong>${esc(formatDateGerman(b.event_date))}</strong>! Bei uns ist die Anzahlung für deine Buchung noch nicht eingegangen. Damit dein Termin verbindlich für dich geblockt bleibt, überweise sie bitte in den nächsten Tagen:`;
  const outro = sie
    ? "Haben Sie bereits überwiesen? Dann betrachten Sie diese E-Mail bitte als gegenstandslos – Überweisungen brauchen manchmal ein, zwei Tage."
    : "Du hast schon überwiesen? Dann ist diese E-Mail gegenstandslos – Überweisungen brauchen manchmal ein, zwei Tage.";
  return {
    subject: sie ? `Erinnerung: Anzahlung für ${b.booking_code}` : `Kurze Erinnerung: Anzahlung für ${b.booking_code}`,
    html: layout("Kurze Erinnerung zur Anzahlung", `<p style="line-height:1.6">${esc(greeting(b))},</p><p style="line-height:1.6">${intro}</p>${box.html}<p style="color:#6f7882;font-size:13px;line-height:1.6">${outro}</p>`),
    text: `${greeting(b)},\n\n${stripTags(intro)}\n\n${box.text}\n\n${outro}\n\n${BRAND}`,
  };
}

/**
 * Neue Rechnung (PDF im Anhang, liegt auch im Kundenportal). Mit Überweisung: Bankverbindung;
 * bei Barzahlung nur der Hinweis, dass bei Abholung/Lieferung bezahlt wird.
 */
export function invoiceMail(
  b: MailBooking,
  o: { title: string; amount: number | null; pay: "ueberweisung" | "bar_abholung" | "bar_lieferung" | "bezahlt"; dueText: string | null; bank: MailBank | null; note?: string | null }
) {
  const sie = isSie(b);
  const url = portalUrl();
  // Persönlicher Hinweis aus dem Admin (z. B. „Gesamtrechnung statt Anzahlung, da das Event bald ist“)
  const note = o.note?.trim() || "";
  const noteHtml = note ? `<p style="line-height:1.6">${esc(note).replace(/\n/g, "<br>")}</p>` : "";
  const intro = sie
    ? `anbei erhalten Sie die <strong>${esc(o.title)}</strong> für Ihr Event am <strong>${esc(formatDateGerman(b.event_date))}</strong>. Sie finden sie außerdem jederzeit in Ihrem Kundenportal unter „Zahlung“.`
    : `anbei bekommst du die <strong>${esc(o.title)}</strong> für dein Event am <strong>${esc(formatDateGerman(b.event_date))}</strong>. Du findest sie außerdem jederzeit in deinem Kundenportal unter „Zahlung“.`;
  const box =
    o.pay === "ueberweisung" && o.amount != null
      ? bankBox(b, o.bank, o.amount)
      : { html: "", text: "" };
  const payLine =
    o.pay === "ueberweisung"
      ? o.dueText
        ? sie ? `Bitte überweisen Sie den Betrag ${esc(o.dueText)}.` : `Bitte überweise den Betrag ${esc(o.dueText)}.`
        : ""
      : o.pay === "bezahlt"
        ? "Der Betrag ist bereits bezahlt – vielen Dank!"
        : sie
          ? `Wie vereinbart zahlen Sie ${o.amount != null ? `den Betrag von <strong>${esc(euro2(o.amount))}</strong> ` : ""}bar bei der ${o.pay === "bar_abholung" ? "Abholung" : "Lieferung"}.`
          : `Wie vereinbart zahlst du ${o.amount != null ? `den Betrag von <strong>${esc(euro2(o.amount))}</strong> ` : ""}bar bei der ${o.pay === "bar_abholung" ? "Abholung" : "Lieferung"}.`;
  const portal = url
    ? `<p style="margin:18px 0"><a href="${esc(url)}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#a87731;color:#ffffff;text-decoration:none;font-weight:600">Zum Kundenportal</a></p>`
    : "";
  // Ab 2027 steht die Steuer nur auf der Rechnung selbst (eine Anzahlungsrechnung aus 2026 ist noch ohne MwSt.)
  const invoiceTax = taxMode(b) === "keine" ? tax(b) : "";
  return {
    subject: `${o.title} · ${b.booking_code}`,
    html: layout(o.title, `<p style="line-height:1.6">${esc(greeting(b))},</p><p style="line-height:1.6">${intro}</p>${noteHtml}${payLine ? `<p style="line-height:1.6">${payLine}</p>` : ""}${box.html}${portal}${invoiceTax ? `<p style="color:#6f7882;font-size:13px;line-height:1.6">${esc(invoiceTax)}</p>` : ""}`),
    text: `${greeting(b)},\n\n${stripTags(intro)}\n\n${note ? note + "\n\n" : ""}${payLine ? stripTags(payLine) + "\n\n" : ""}${box.text ? box.text + "\n\n" : ""}${url ? `Kundenportal: ${url}\n\n` : ""}${invoiceTax ? `${invoiceTax}\n\n` : ""}${BRAND}`,
  };
}

/** Gästebuch-Spiel: ca. eine Woche vor dem Event an den QR-Aufsteller erinnern (einmalig). */
export function gameReminderMail(b: MailBooking, title: string) {
  const sie = isSie(b);
  const url = portalUrl();
  const intro = sie
    ? `bald ist es so weit! Für Ihr Audiogästebuch ist auch das <strong>Gästebuch-Spiel</strong> dabei: Ihre Gäste scannen einen QR-Code, drehen an einer Wählscheibe und bekommen eine witzige Aufgabe, was sie aufs Band sprechen können. Damit das klappt, drucken Sie bitte den <strong>QR-Aufsteller</strong> aus und stellen ihn neben das Telefon.`
    : `bald ist es so weit! Für dein Audiogästebuch ist auch das <strong>Gästebuch-Spiel</strong> dabei: Deine Gäste scannen einen QR-Code, drehen an einer Wählscheibe und bekommen eine witzige Aufgabe, was sie aufs Band sprechen können. Damit das klappt, druck bitte den <strong>QR-Aufsteller</strong> aus und stell ihn neben das Telefon.`;
  const tips = sie
    ? ["Im Kundenportal unter „Audiogästebuch“ → „QR-Code-Aufsteller drucken“ (Format A5).", `Ihre Gäste sehen als Überschrift: „${title}“ – Anlass, Namen und eigene Aufgaben können Sie dort noch anpassen.`, "Am schönsten auf festem Papier in einem A5-Bilderrahmen."]
    : ["Im Kundenportal unter „Audiogästebuch“ → „QR-Code-Aufsteller drucken“ (Format A5).", `Deine Gäste sehen als Überschrift: „${title}“ – Anlass, Namen und eigene Aufgaben kannst du dort noch anpassen.`, "Am schönsten auf festem Papier in einem A5-Bilderrahmen."];
  const help = sie
    ? "Sie haben keinen Drucker? Antworten Sie einfach auf diese E-Mail – dann drucken wir ihn aus und geben ihn mit dem Telefon mit."
    : "Du hast keinen Drucker? Antworte einfach auf diese E-Mail – dann drucken wir ihn aus und geben ihn mit dem Telefon mit.";
  const button = url
    ? `<p style="margin:22px 0;text-align:center"><a href="${esc(url)}/dashboard/audiogaestebuch" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#a87731;color:#ffffff;text-decoration:none;font-weight:600">QR-Aufsteller drucken</a></p>`
    : "";
  return {
    subject: sie ? `Ihr QR-Aufsteller fürs Gästebuch-Spiel – ${b.booking_code}` : `Dein QR-Aufsteller fürs Gästebuch-Spiel – ${b.booking_code}`,
    html: layout(
      "Gästebuch-Spiel",
      `<p style="line-height:1.6">${esc(greeting(b))},</p><p style="line-height:1.6">${intro}</p>${button}
<div style="margin:18px 0;padding:14px 16px;border-radius:12px;background:#f7f3ec;line-height:1.6;font-size:14px">${tips.map((t) => `✓ ${esc(t)}`).join("<br>")}</div>${codeBox(b)}
<p style="line-height:1.6">${esc(help)}</p>`
    ),
    text: `${greeting(b)},\n\n${stripTags(intro)}\n\n${url ? `${url}/dashboard/audiogaestebuch\n\n` : ""}${tips.map((t) => `- ${t}`).join("\n")}\n\nZugangscode: ${loginCode(b)}\n\n${help}\n\n${BRAND}`,
  };
}

/** Foto-Spiel (Glücksrad): Erinnerung, den QR-Aufsteller für die Fotobox auszudrucken. */
export function photoGameReminderMail(b: MailBooking, title: string) {
  const sie = isSie(b);
  const url = portalUrl();
  const intro = sie
    ? `bald ist es so weit! Für Ihre Fotobox ist auch das <strong>Foto-Spiel</strong> dabei: Ihre Gäste scannen einen QR-Code, drehen am Glücksrad und bekommen eine witzige Foto-Aufgabe. Damit das klappt, drucken Sie bitte den <strong>QR-Aufsteller</strong> aus und stellen ihn neben die Fotobox.`
    : `bald ist es so weit! Für deine Fotobox ist auch das <strong>Foto-Spiel</strong> dabei: Deine Gäste scannen einen QR-Code, drehen am Glücksrad und bekommen eine witzige Foto-Aufgabe. Damit das klappt, druck bitte den <strong>QR-Aufsteller</strong> aus und stell ihn neben die Fotobox.`;
  const tips = sie
    ? ["Im Kundenportal unter „Foto-Spiel“ → „QR-Code-Aufsteller drucken“ (Format A5).", `Ihre Gäste sehen als Überschrift: „${title}“ – Anlass, Namen und eigene Foto-Aufgaben können Sie dort noch anpassen.`, "Am schönsten auf festem Papier in einem A5-Bilderrahmen."]
    : ["Im Kundenportal unter „Foto-Spiel“ → „QR-Code-Aufsteller drucken“ (Format A5).", `Deine Gäste sehen als Überschrift: „${title}“ – Anlass, Namen und eigene Foto-Aufgaben kannst du dort noch anpassen.`, "Am schönsten auf festem Papier in einem A5-Bilderrahmen."];
  const help = sie
    ? "Sie haben keinen Drucker? Antworten Sie einfach auf diese E-Mail – dann drucken wir ihn aus und bringen ihn mit der Fotobox mit."
    : "Du hast keinen Drucker? Antworte einfach auf diese E-Mail – dann drucken wir ihn aus und bringen ihn mit der Fotobox mit.";
  const button = url
    ? `<p style="margin:22px 0;text-align:center"><a href="${esc(url)}/dashboard/foto-spiel" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#a87731;color:#ffffff;text-decoration:none;font-weight:600">QR-Aufsteller drucken</a></p>`
    : "";
  return {
    subject: sie ? `Ihr QR-Aufsteller fürs Foto-Spiel – ${b.booking_code}` : `Dein QR-Aufsteller fürs Foto-Spiel – ${b.booking_code}`,
    html: layout(
      "Foto-Spiel",
      `<p style="line-height:1.6">${esc(greeting(b))},</p><p style="line-height:1.6">${intro}</p>${button}
<div style="margin:18px 0;padding:14px 16px;border-radius:12px;background:#f7f3ec;line-height:1.6;font-size:14px">${tips.map((t) => `✓ ${esc(t)}`).join("<br>")}</div>${codeBox(b)}
<p style="line-height:1.6">${esc(help)}</p>`
    ),
    text: `${greeting(b)},\n\n${stripTags(intro)}\n\n${url ? `${url}/dashboard/foto-spiel\n\n` : ""}${tips.map((t) => `- ${t}`).join("\n")}\n\nZugangscode: ${loginCode(b)}\n\n${help}\n\n${BRAND}`,
  };
}

/** Versand: Gerät ist unterwegs – mit Sendungsverfolgung und Hinweis zur Rücksendung. */
export function shippedMail(b: MailBooking, o: { device: string; carrier: string; tracking: string; url: string | null; returnBy: string }) {
  const sie = isSie(b);
  const intro = sie
    ? `gute Nachrichten: Ihr <strong>${esc(o.device)}</strong> ist auf dem Weg zu Ihnen! 📦`
    : `gute Nachrichten: Dein <strong>${esc(o.device)}</strong> ist auf dem Weg zu dir! 📦`;
  const track = `<div style="margin:18px 0;padding:16px;border-radius:12px;background:#f7f3ec;text-align:center;line-height:1.6">
<div style="font-size:13px;color:#6f7882">Sendungsnummer (${esc(o.carrier)})</div>
<div style="margin:4px 0 ${o.url ? "12px" : "0"};font-size:20px;font-weight:700;letter-spacing:1px;color:#1f2227">${esc(o.tracking)}</div>
${o.url ? `<a href="${esc(o.url)}" style="display:inline-block;padding:11px 20px;border-radius:10px;background:#a87731;color:#ffffff;text-decoration:none;font-weight:600">Sendung verfolgen</a>` : ""}
</div>`;
  const tips = sie
    ? [
        "Im Paket finden Sie das Gerät samt Zubehör und ein Rücksendeetikett.",
        "Bitte bewahren Sie den Karton auf – darin geht alles wieder zurück.",
        `Rücksendung bitte spätestens am ${formatDateGerman(o.returnBy)}: alles einpacken, Etikett aufkleben, bei der Post bzw. dem Paketshop abgeben.`,
      ]
    : [
        "Im Paket findest du das Gerät samt Zubehör und ein Rücksendeetikett.",
        "Heb bitte den Karton auf – darin geht alles wieder zurück.",
        `Rücksendung bitte spätestens am ${formatDateGerman(o.returnBy)}: alles einpacken, Etikett aufkleben, bei der Post bzw. dem Paketshop abgeben.`,
      ];
  const help = sie ? "Fragen? Antworten Sie einfach auf diese E-Mail oder schreiben Sie uns per WhatsApp." : "Fragen? Antworte einfach auf diese E-Mail oder schreib uns per WhatsApp.";
  return {
    subject: sie ? `Ihr ${o.device} ist unterwegs – ${b.booking_code}` : `Dein ${o.device} ist unterwegs 📦 – ${b.booking_code}`,
    html: layout(
      "Unterwegs zu " + (sie ? "Ihnen" : "dir"),
      `<p style="line-height:1.6">${esc(greeting(b))},</p><p style="line-height:1.6">${intro}</p>${track}
<div style="margin:18px 0;padding:14px 16px;border-radius:12px;background:#fbf8f1;border:1px solid #ebdab3;line-height:1.6;font-size:14px">${tips.map((t) => `✓ ${esc(t)}`).join("<br>")}</div>
<p style="line-height:1.6">${esc(help)}</p>`
    ),
    text: `${greeting(b)},\n\n${stripTags(intro)}\n\nSendungsnummer (${o.carrier}): ${o.tracking}${o.url ? `\n${o.url}` : ""}\n\n${tips.map((t) => `- ${t}`).join("\n")}\n\n${help}\n\n${BRAND}`,
  };
}

/** Versand: freundliche Erinnerung am Tag nach dem Event, das Gerät zurückzuschicken. */
export function returnReminderMail(b: MailBooking, o: { device: string; returnBy: string; today: boolean }) {
  const sie = isSie(b);
  const when = o.today ? "heute" : `bis spätestens ${formatDateGerman(o.returnBy)}`;
  const intro = sie
    ? `wir hoffen, Sie hatten eine wunderschöne Feier! Bitte schicken Sie das <strong>${esc(o.device)}</strong> <strong>${esc(when)}</strong> an uns zurück – sobald es da ist, sichern wir die Aufnahmen und stellen sie Ihnen ins Kundenportal.`
    : `wir hoffen, ihr hattet eine wunderschöne Feier! Bitte schick das <strong>${esc(o.device)}</strong> <strong>${esc(when)}</strong> an uns zurück – sobald es da ist, sichern wir die Aufnahmen und stellen sie dir ins Kundenportal.`;
  const steps = sie
    ? ["Alles in den Original-Karton packen (Gerät und Zubehör).", "Das beiliegende Rücksendeetikett aufkleben.", "Bei der Post bzw. im Paketshop abgeben – fertig!"]
    : ["Alles in den Original-Karton packen (Gerät und Zubehör).", "Das beiliegende Rücksendeetikett aufkleben.", "Bei der Post bzw. im Paketshop abgeben – fertig!"];
  const help = sie ? "Etikett verlegt oder etwas unklar? Antworten Sie einfach auf diese E-Mail – wir helfen sofort." : "Etikett verlegt oder etwas unklar? Antworte einfach auf diese E-Mail – wir helfen sofort.";
  return {
    subject: sie ? `Bitte zurücksenden: Ihr ${o.device} – ${b.booking_code}` : `Bitte zurückschicken: dein ${o.device} – ${b.booking_code}`,
    html: layout(
      "Danke & ab zurück 📦",
      `<p style="line-height:1.6">${esc(greeting(b))},</p><p style="line-height:1.6">${intro}</p>
<ol style="margin:16px 0;padding-left:20px;line-height:1.8">${steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
<p style="line-height:1.6">${esc(help)}</p>`
    ),
    text: `${greeting(b)},\n\n${stripTags(intro)}\n\n${steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}\n\n${help}\n\n${BRAND}`,
  };
}

/** Restbetrag per Überweisung – Erinnerung ca. 3 Tage vor Fälligkeit. */
export function restTransferReminderMail(b: MailBooking, amount: number, dueDate: string, bank: MailBank | null) {
  const sie = isSie(b);
  const box = bankBox(b, bank, amount);
  const intro = sie
    ? `bald ist es so weit – wir freuen uns auf Ihr Event am <strong>${esc(formatDateGerman(b.event_date))}</strong>! Wie vereinbart ist der Restbetrag bis zum <strong>${esc(formatDateGerman(dueDate))}</strong> per Überweisung fällig:`
    : `bald ist es so weit – wir freuen uns auf dein Event am <strong>${esc(formatDateGerman(b.event_date))}</strong>! Wie vereinbart ist der Restbetrag bis zum <strong>${esc(formatDateGerman(dueDate))}</strong> per Überweisung fällig:`;
  return {
    subject: sie ? `Restzahlung für Ihr Event am ${formatDateGerman(b.event_date)}` : `Restzahlung für dein Event am ${formatDateGerman(b.event_date)}`,
    html: layout("Restzahlung", `<p style="line-height:1.6">${esc(greeting(b))},</p><p style="line-height:1.6">${intro}</p>${box.html}`),
    text: `${greeting(b)},\n\n${stripTags(intro)}\n\n${box.text}\n\n${BRAND}`,
  };
}

/** Selbstabholung: Erinnerung am Tag vor der Abholung – Zeit, Adresse, Rückgabe, ggf. Barbetrag. */
export function pickupReminderMail(b: MailBooking, o: { devices: string; handover: string; ret: string | null; cash: number | null; wifi?: WifiState }) {
  const sie = isSie(b);
  const address = `${LANDLORD.street}, ${LANDLORD.zipCity}`;
  const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
  const intro = sie
    ? `morgen holen Sie bei uns ab: <strong>${esc(o.devices)}</strong>. Hier noch einmal alles Wichtige:`
    : `morgen holst du bei uns ab: <strong>${esc(o.devices)}</strong>. Hier noch einmal alles Wichtige:`;
  const rows = [
    ["Abholung", o.handover],
    ["Adresse", address],
    ...(o.ret ? [["Rückgabe", o.ret]] : []),
    ...(o.cash ? [["Bitte bar mitbringen", euro2(o.cash)]] : []),
  ];
  const table = `<table role="presentation" width="100%" style="margin:14px 0;font-size:14px">${rows
    .map(([k, v]) => `<tr><td style="padding:6px 0;color:#6f7882;width:42%">${esc(k)}</td><td style="padding:6px 0;font-weight:600">${k === "Adresse" ? `<a href="${maps}" style="color:#a87731">${esc(v)}</a>` : esc(v)}</td></tr>`)
    .join("")}</table>`;
  const outro = sie
    ? `Sie werden kurz eingewiesen – das dauert nur ein paar Minuten. Falls sich etwas verschiebt, rufen Sie uns gern an: ${esc(LANDLORD.phone)}.`
    : `Wir zeigen dir kurz, wie alles funktioniert – das dauert nur ein paar Minuten. Falls sich etwas verschiebt, ruf uns einfach an: ${esc(LANDLORD.phone)}.`;
  const w = o.wifi;
  const wifiLine = !w?.needed
    ? ""
    : w.router
    ? sie
      ? "📶 Den mobilen WLAN-Router bekommen Sie gleich mit – damit klappt der Foto-Download per QR-Code ohne WLAN der Location."
      : "📶 Den mobilen WLAN-Router bekommst du gleich mit – damit klappt der Foto-Download per QR-Code auch ohne WLAN der Location."
    : sie
    ? "📶 Bitte halten Sie WLAN-Name und Passwort der Location bereit: Damit verbinden Sie das Gerät vor Ort für den Foto-Download per QR-Code – wir zeigen Ihnen bei der Übergabe, wie das geht."
    : "📶 Bitte hab WLAN-Name und Passwort deiner Location parat: Damit verbindest du das Gerät vor Ort für den Foto-Download per QR-Code – wir zeigen dir bei der Abholung, wie das geht.";
  const wifiHtml = wifiLine ? `<p style="margin:0 0 14px;padding:12px 14px;border-radius:10px;background:#fbf8f1;border:1px solid #ebdab3;font-size:14px;line-height:1.6">${esc(wifiLine)}</p>` : "";
  return {
    subject: sie ? `Morgen: Abholung ${o.devices} (${b.booking_code})` : `Morgen holst du ${o.devices} ab 📦`,
    html: layout(sie ? "Erinnerung an die Abholung" : "Morgen ist Abholung", `<p style="line-height:1.6">${esc(greeting(b))},</p><p style="line-height:1.6">${intro}</p>${table}${wifiHtml}<p style="color:#6f7882;font-size:13px;line-height:1.6">${outro}</p>`),
    text: `${greeting(b)},\n\n${stripTags(intro)}\n\n${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}${wifiLine ? `\n\n${wifiLine}` : ""}\n\n${stripTags(outro)}\n\n${BRAND}`,
  };
}

/** Barzahlung bei Lieferung bzw. Abholung – kurzer Hinweis 1–2 Tage vorher. */
export function cashReminderMail(b: MailBooking, amount: number, opts: { pickup?: boolean; full?: boolean } = {}) {
  const sie = isSie(b);
  const what = opts.full ? "den Betrag" : "den Restbetrag";
  const when = opts.pickup ? "bei der Abholung" : "bei der Lieferung";
  const intro = sie
    ? `morgen bzw. übermorgen ist es so weit – wir freuen uns auf Ihr Event! Wie vereinbart zahlen Sie ${what} von <strong>${esc(euro2(amount))}</strong> bar ${when}. Bitte halten Sie den Betrag möglichst passend bereit${opts.pickup ? "" : " bzw. geben Sie ihn Ihrem Ansprechpartner vor Ort mit"}. Sie erhalten dafür selbstverständlich eine Rechnung mit Zahlungsvermerk.`
    : `bald ist es so weit – wir freuen uns auf dein Event! Wie vereinbart zahlst du ${what} von <strong>${esc(euro2(amount))}</strong> bar ${when}. Bitte halte den Betrag möglichst passend bereit${opts.pickup ? "" : " oder gib ihn deinem Ansprechpartner vor Ort mit"}. Du bekommst dafür natürlich eine Rechnung mit Zahlungsvermerk.`;
  return {
    subject: sie ? `Bald ist es so weit – Zahlung bar ${when}` : `Bald ist es so weit! Kurzer Hinweis zur Barzahlung`,
    html: layout(sie ? "Bald ist es so weit" : "Bald ist es so weit 🎉", `<p style="line-height:1.6">${esc(greeting(b))},</p><p style="line-height:1.6">${intro}</p>`),
    text: `${greeting(b)},\n\n${stripTags(intro)}\n\n${BRAND}`,
  };
}

/** Sammel-Mail an dich: Anfragen, die seit über 24 Stunden auf Bestätigung warten. */
export function waitingInquiriesMail(list: { booking_code: string; customer_name: string | null; couple_names: string; event_date: string; lifecycle: string }[]) {
  const url = portalUrl();
  const rows = list
    .map((w) => `<tr><td style="padding:4px 0">${esc(w.booking_code)}</td><td>${esc(w.customer_name || w.couple_names)}</td><td style="text-align:right">${esc(formatDateGerman(w.event_date))}</td></tr>`)
    .join("");
  return {
    subject: `${list.length} Anfrage${list.length > 1 ? "n warten" : " wartet"} seit über 24 Stunden`,
    html: layout(
      "Kunden warten auf deine Rückmeldung",
      `<p style="line-height:1.6">Diese Anfragen sind seit mehr als 24 Stunden offen. Den Kunden wurde eine Rückmeldung innerhalb von 24 Stunden versprochen:</p>
<table role="presentation" width="100%" style="font-size:14px;margin:12px 0">${rows}</table>
${url ? `<p><a href="${esc(url)}/admin/anfragen" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#a87731;color:#ffffff;text-decoration:none;font-weight:600">Jetzt bestätigen</a></p>` : ""}`
    ),
    text: `Offene Anfragen (> 24 Std.):\n${list.map((w) => `- ${w.booking_code} ${w.customer_name || w.couple_names} (${formatDateGerman(w.event_date)})`).join("\n")}${url ? `\n${url}/admin/anfragen` : ""}`,
  };
}

/**
 * Firmenkunden, ca. 3 Monate vor dem Jahrestag: "Nächstes Jahr wieder?"
 * Vorschlag: gleicher Wochentag im Folgejahr (Datum + 364 Tage).
 */
export function rebookingMail(b: MailBooking, suggestedDate: string, bookingLink: string) {
  const sie = isSie(b);
  const last = formatDateGerman(b.event_date);
  const next = new Date(suggestedDate + "T12:00:00Z").toLocaleDateString("de-DE", {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Berlin",
  });
  const your = sie ? "Ihrer" : "deiner";
  const what = b.occasion ? `${your} Veranstaltung „${b.occasion}“` : `${your} Veranstaltung`;
  const packages = (b.inquiry_items?.packages ?? []).map((p) => p.name).join(", ");
  const intro = sie
    ? `am <strong>${esc(last)}</strong> durften wir bei ${esc(what)} dabei sein – vielen Dank noch einmal für Ihr Vertrauen! Planen Sie im nächsten Jahr wieder etwas Ähnliches? Beliebte Termine sind erfahrungsgemäß früh vergeben.`
    : `am <strong>${esc(last)}</strong> durften wir bei ${esc(what)} dabei sein – vielen Dank noch einmal für dein Vertrauen! Planst du im nächsten Jahr wieder etwas Ähnliches? Beliebte Termine sind erfahrungsgemäß früh vergeben.`;
  const offer = sie
    ? `Gern halten wir Ihnen einen Termin frei, zum Beispiel <strong>${esc(next)}</strong>${packages ? ` – wieder mit ${esc(packages)}` : ""}. Ein Klick genügt, die Anfrage ist bereits vorausgefüllt:`
    : `Gern halten wir dir einen Termin frei, zum Beispiel <strong>${esc(next)}</strong>${packages ? ` – wieder mit ${esc(packages)}` : ""}. Ein Klick genügt, die Anfrage ist bereits vorausgefüllt:`;
  const other = sie
    ? "Anderer Termin oder andere Idee? Antworten Sie einfach auf diese E-Mail – wir melden uns umgehend."
    : "Anderer Termin oder andere Idee? Antworte einfach auf diese E-Mail – wir melden uns umgehend.";
  return {
    subject: `Nächstes Jahr wieder dabei? – ${BRAND}`,
    html: layout(
      "Nächstes Jahr wieder dabei?",
      `<p style="line-height:1.6">${esc(greeting(b))},</p><p style="line-height:1.6">${intro}</p><p style="line-height:1.6">${offer}</p>
<p style="margin:22px 0;text-align:center"><a href="${esc(bookingLink)}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#a87731;color:#ffffff;text-decoration:none;font-weight:600">Termin ${esc(formatDateGerman(suggestedDate))} anfragen</a></p>
<p style="color:#6f7882;font-size:13px;line-height:1.6">${esc(other)}</p>`
    ),
    text: `${greeting(b)},\n\n${stripTags(intro)}\n\n${stripTags(offer)}\n${bookingLink}\n\n${other}\n\n${BRAND}`,
  };
}

/** Wochenplan für dich (Sonntagabend): Einsätze der kommenden Woche, To-dos, Geräte-Check, Vorschau. */
export function weeklyPlanMail(plan: WeeklyPlan) {
  const url = portalUrl();
  const short = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", timeZone: "Europe/Berlin" });
  const dayName = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("de-DE", { weekday: "long", day: "2-digit", month: "2-digit", timeZone: "Europe/Berlin" });
  const KIND = { aufbau: ["🚚", "Aufbau"], event: ["🎉", "Event"], abbau: ["📦", "Abbau"], termin: ["📌", "Eigener Termin"] } as const;
  const label = (i: WeeklyPlanItem) =>
    i.shipped && i.kind !== "event" ? (i.kind === "aufbau" ? "Versenden" : "Rücksendung") :
    i.selfService ? (i.kind === "aufbau" ? "Abholung bei dir" : i.kind === "abbau" ? "Rückgabe bei dir" : "Event") : KIND[i.kind][1];

  const daysHtml = plan.days
    .filter((d) => d.items.length)
    .map((d) => `<h3 style="margin:22px 0 8px;font-family:Georgia,serif;font-size:17px;color:#1f2227;border-bottom:1px solid #ebdab3;padding-bottom:4px">${esc(dayName(d.date))}</h3>${d.items
      .map((i) => `<div style="margin:0 0 10px;padding:10px 12px;border-radius:10px;background:${i.warn ? "#fff7ed" : "#faf8f4"};border:1px solid ${i.warn ? "#fed7aa" : "#efe9dd"};font-size:14px;line-height:1.5">
<div><strong>${KIND[i.kind][0]} ${esc(label(i))}${i.time ? ` · ${esc(i.time)}` : ""}</strong></div>
<div>${esc(i.title)}${i.kind === "termin" ? "" : ` <span style="color:#9ea5ad">(${esc(i.code)})</span>`}</div>
${i.devices ? `<div style="color:#4f5761">📸 ${esc(i.devices)}${i.place ? ` · 📍 ${esc(i.place)}` : ""}</div>` : ""}
${i.address ? `<div style="color:#4f5761">🧭 ${esc(i.address)}${i.phone ? ` · ☎️ ${esc(i.phone)}` : ""}</div>` : ""}
${i.notes.length ? `<div style="margin-top:4px;color:${i.warn ? "#9a3412" : i.kind === "termin" ? "#4f5761" : "#047857"}">${i.notes.map((n) => esc(n)).join(" · ")}</div>` : ""}
</div>`).join("")}`)
    .join("");

  const empty = `<p style="line-height:1.6;color:#6f7882">Diese Woche stehen keine Einsätze an. 🌿</p>`;
  const alerts = plan.deviceAlerts.length
    ? `<h2 style="margin:26px 0 8px;font-size:16px">🔧 Geräte-Check</h2><ul style="margin:0;padding-left:18px;line-height:1.7;font-size:14px">${plan.deviceAlerts.map((a) => `<li><strong>${esc(short(a.date))}</strong>: ${esc(a.text)}</li>`).join("")}</ul>`
    : "";
  const todos = plan.todos.length
    ? `<h2 style="margin:26px 0 8px;font-size:16px">⚠️ Noch offen (nächste 4 Wochen)</h2><ul style="margin:0;padding-left:18px;line-height:1.7;font-size:14px">${plan.todos.map((t) => `<li><strong>${esc(short(t.date))}</strong> ${esc(t.title)} <span style="color:#9ea5ad">(${esc(t.code)})</span>: ${esc(t.text)}</li>`).join("")}</ul>`
    : `<p style="margin-top:22px;color:#047857">✓ Keine offenen Punkte in den nächsten 4 Wochen.</p>`;
  const next = `<h2 style="margin:26px 0 8px;font-size:16px">👀 Vorschau Woche danach</h2>${plan.nextWeek.length
    ? `<ul style="margin:0;padding-left:18px;line-height:1.7;font-size:14px">${plan.nextWeek.map((n) => `<li><strong>${esc(short(n.date))}</strong> ${esc(n.title)}${n.devices ? ` · ${esc(n.devices)}` : ""}${n.place ? ` · ${esc(n.place)}` : ""}</li>`).join("")}</ul>`
    : `<p style="color:#6f7882;font-size:14px">Noch keine Einsätze.</p>`}`;
  const link = url
    ? `<p style="margin:24px 0 0"><a href="${esc(url)}/admin/kalender" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#a87731;color:#ffffff;text-decoration:none;font-weight:600">Zum Kalender</a></p>`
    : "";

  const range = `${short(plan.weekStart)}–${short(plan.weekEnd)}`;
  const subject = `Wochenplan ${range} · ${plan.eventCount === 1 ? "1 Einsatz" : `${plan.eventCount} Einsätze`}${plan.todos.length ? ` · ${plan.todos.length} To-do${plan.todos.length > 1 ? "s" : ""}` : ""}`;

  const textDays = plan.days
    .filter((d) => d.items.length)
    .map((d) => `${dayName(d.date)}\n${d.items.map((i) => `- ${label(i)}${i.time ? ` (${i.time})` : ""}: ${i.title}${i.kind === "termin" ? "" : ` [${i.code}] – ${i.devices}`}${i.place ? `, ${i.place}` : ""}${i.address ? `\n  ${i.address}${i.phone ? `, ${i.phone}` : ""}` : ""}${i.notes.length ? `\n  ${i.notes.join(" · ")}` : ""}`).join("\n")}`)
    .join("\n\n");
  const text = [
    `Wochenplan ${range}`,
    textDays || "Diese Woche stehen keine Einsätze an.",
    plan.deviceAlerts.length ? `Geräte-Check:\n${plan.deviceAlerts.map((a) => `- ${short(a.date)}: ${a.text}`).join("\n")}` : "",
    plan.todos.length ? `Noch offen:\n${plan.todos.map((t) => `- ${short(t.date)} ${t.title} (${t.code}): ${t.text}`).join("\n")}` : "Keine offenen Punkte.",
    `Vorschau Woche danach:\n${plan.nextWeek.map((n) => `- ${short(n.date)} ${n.title}${n.devices ? ` – ${n.devices}` : ""}`).join("\n") || "Noch keine Einsätze."}`,
    url ? `Kalender: ${url}/admin/kalender` : "",
  ].filter(Boolean).join("\n\n");

  return {
    subject,
    html: layout(`Deine Woche ${range}`, `${daysHtml || empty}${alerts}${todos}${next}${link}`),
    text,
  };
}

/** VisionBooth: Verwaltungs-Link für den Kunden (Design, QR-Code, Galerie). */
/** Online-Buchung: Vertragsbestätigung mit Widerrufsbelehrung (dauerhafter Datenträger, § 312f BGB). */
export interface VbOrderConfirmation {
  plan: string;
  price: number;
  /** Listenpreis, falls ein Rabattcode eingelöst wurde bzw. eine Aktion lief */
  listPrice?: number;
  /** Name der Aktion (z. B. „Black Week −50 %“), sonst Rabattcode */
  promo?: string;
  /** Steuerhinweis zum Preis */
  tax?: string;
  orderNo: string;
}

function vbContractBlock(c: VbOrderConfirmation): { html: string; text: string } {
  const fmt = (n: number) => n.toLocaleString("de-DE", { style: "currency", currency: "EUR" });
  const eur = c.listPrice != null ? `${fmt(c.price)} (statt ${fmt(c.listPrice)} – ${c.promo ?? "Gutschein eingelöst"})` : fmt(c.price);
  const para = (t: string) => `<p style="margin:6px 0;line-height:1.5">${esc(t)}</p>`;
  const sections = VB_WIDERRUF.map((s) => `<p style="margin:14px 0 4px;font-weight:600">${esc(s.title)}</p>${s.blocks.map((b) => (typeof b === "string" ? para(b) : "")).join("")}`).join("");
  const form = VB_WIDERRUF_FORM.map((l, i) => (i === 0 ? `<p style="margin:14px 0 4px;font-weight:600">${esc(l)}</p>` : para(l))).join("");
  const html = `<div style="margin-top:26px;padding-top:16px;border-top:1px solid #e4e6e8;font-size:12.5px;color:#4f5761">
<p style="margin:0 0 6px;font-size:14px;font-weight:600;color:#1f2227">Deine Buchung (Vertragsbestätigung)</p>
${para(`Paket „${c.plan}“ · ${eur} (Endpreis${c.tax ? `, ${c.tax.replace(/^Gemäß/, "gemäß").replace(/\.$/, "")}` : ""}) · Bestellnummer ${c.orderNo}`)}
${para("Wie von dir verlangt, haben wir deine VisionBooth sofort nach der Zahlung eingerichtet – also vor Ablauf der Widerrufsfrist. Bei einem Widerruf zahlst du anteiligen Wertersatz; mit vollständiger Vertragserfüllung erlischt das Widerrufsrecht.")}
${para(`Es gelten unsere AGB (Stand ${VB_LEGAL_VERSION}): visionbooth.de/vb/agb`)}
${sections}${form}
</div>`;
  const text = `

——
Deine Buchung (Vertragsbestätigung)
Paket „${c.plan}“ · ${eur} (Endpreis${c.tax ? `, ${c.tax.replace(/^Gemäß/, "gemäß").replace(/\.$/, "")}` : ""}) · Bestellnummer ${c.orderNo}
Wie von dir verlangt, haben wir deine VisionBooth sofort nach der Zahlung eingerichtet – also vor Ablauf der Widerrufsfrist. Bei einem Widerruf zahlst du anteiligen Wertersatz; mit vollständiger Vertragserfüllung erlischt das Widerrufsrecht.
AGB (Stand ${VB_LEGAL_VERSION}): visionbooth.de/vb/agb

${legalText(VB_WIDERRUF)}

${VB_WIDERRUF_FORM.join("\n")}`;
  return { html, text };
}

export function vbManageMail(o: { name: string | null; title: string; date: string | null; url: string; order?: VbOrderConfirmation }) {
  const hello = o.name ? `Hallo ${o.name.split(" ")[0]}` : "Hallo";
  const when = o.date ? ` am <strong>${esc(formatDateGerman(o.date))}</strong>` : "";
  const contract = o.order ? vbContractBlock(o.order) : { html: "", text: "" };
  return {
    subject: `Deine VisionBooth für „${o.title}“ – ${BRAND}`,
    html: layout(
      "Deine VisionBooth ist bereit 📸",
      `<p style="line-height:1.6">${esc(hello)},</p>
<p style="line-height:1.6">deine digitale Fotobox für „${esc(o.title)}“${when} ist eingerichtet. In drei kurzen Schritten ist sie startklar:</p>
<ol style="line-height:1.8;padding-left:20px">
<li><strong>Design &amp; Text anpassen</strong> – Vorlage, Namen, Farbe und Logo, mit Live-Vorschau</li>
<li><strong>Spiele auswählen</strong> – Foto-Missionen, Glücksrad &amp; Co.</li>
<li><strong>QR-Aufsteller drucken</strong> oder den Gäste-Link teilen – fertig!</li>
</ol>
<p style="line-height:1.6">Nach dem Event findest du dort alle Fotos und kannst sie als ZIP herunterladen.</p>
<div style="margin:22px 0;text-align:center"><a href="${esc(o.url)}" style="display:inline-block;padding:13px 24px;border-radius:10px;background:#a87731;color:#ffffff;text-decoration:none;font-weight:600">Meine VisionBooth gestalten</a></div>
<p style="color:#6f7882;font-size:13px;line-height:1.6">🔒 Dieser Link ist nur für dich – dein Gastgeber-Bereich. Deine Gäste bekommen den QR-Code bzw. Gäste-Link, den du darin findest. Fragen? Ruf uns an oder schreib per WhatsApp: 0176 22748363.</p>${contract.html}`
    ),
    text: `${hello},\n\ndeine digitale Fotobox für „${o.title}“ ist eingerichtet. In drei Schritten startklar:\n1. Design & Text anpassen\n2. Spiele auswählen\n3. QR-Aufsteller drucken oder Link teilen\n\nDein Gastgeber-Bereich (nur für dich):\n${o.url}\n\nDeine Gäste bekommen den QR-Code bzw. Gäste-Link, den du darin findest.\nFragen: 0176 22748363 (Telefon/WhatsApp)\n\n${BRAND}${contract.text}`,
  };
}

export function vbInvoiceMail(o: { name: string | null; title: string; number: string; amount: number }) {
  const hello = o.name ? `Hallo ${o.name.split(" ")[0]}` : "Hallo";
  const euro = o.amount.toLocaleString("de-DE", { style: "currency", currency: "EUR" });
  return {
    subject: `Deine Rechnung ${o.number} – VisionBooth – ${BRAND}`,
    html: layout(
      "Danke für deine Buchung 🧾",
      `<p style="line-height:1.6">${esc(hello)},</p>
<p style="line-height:1.6">vielen Dank für deine Buchung der VisionBooth für „${esc(o.title)}“. Im Anhang findest du deine Rechnung <strong>${esc(o.number)}</strong> über <strong>${esc(euro)}</strong>.</p>
<p style="line-height:1.6">Der Betrag ist bereits bezahlt – du musst nichts weiter tun.</p>
<p style="color:#6f7882;font-size:13px;line-height:1.6">Fragen zur Rechnung? Antworte einfach auf diese E-Mail oder ruf uns an: 0176 22748363.</p>`
    ),
    text: `${hello},\n\nvielen Dank für deine Buchung der VisionBooth für „${o.title}“. Im Anhang findest du deine Rechnung ${o.number} über ${euro}. Der Betrag ist bereits bezahlt.\n\nFragen: 0176 22748363\n\n${BRAND}`,
  };
}

// ---------- VisionBooth: Erinnerungen ----------

const vbButton = (url: string, label: string) =>
  `<div style="margin:22px 0;text-align:center"><a href="${esc(url)}" style="display:inline-block;padding:13px 24px;border-radius:10px;background:#a87731;color:#ffffff;text-decoration:none;font-weight:600">${esc(label)}</a></div>`;

/** Eine Woche vorher: gestalten, QR-Aufsteller drucken, Link teilen. */
export function vbBeforeMail(o: { name: string | null; title: string; date: string; days: number; manageUrl: string; posterUrl: string; guestUrl?: string }) {
  const hello = o.name ? `Hallo ${o.name.split(" ")[0]}` : "Hallo";
  const when = o.days === 1 ? "morgen" : `in ${o.days} Tagen`;
  // WhatsApp-Nachricht mit dem Gäste-Link, die der Gastgeber in seine Gruppe weiterleiten kann
  const waText = o.guestUrl ? `📸 Unsere Fotobox für „${o.title}“: einfach öffnen, Fotos machen, mit KI verwandeln und mit allen teilen – ganz ohne App:\n${o.guestUrl}` : "";
  const waUrl = o.guestUrl ? `https://wa.me/?text=${encodeURIComponent(waText)}` : "";
  const tip = (icon: string, title: string, text: string) =>
    `<tr><td style="vertical-align:top;padding:8px 10px 8px 0;font-size:20px">${icon}</td><td style="padding:8px 0;line-height:1.55"><strong>${title}</strong><br><span style="color:#5d6670;font-size:14px">${text}</span></td></tr>`;
  return {
    subject: `${o.days === 1 ? "Morgen" : `In ${o.days} Tagen`} geht's los – eure VisionBooth für „${o.title}“`,
    html: layout(
      "Bald ist es so weit 🎉",
      `<p style="line-height:1.6">${esc(hello)},</p>
<p style="line-height:1.6">${when} ist euer Event „${esc(o.title)}“ am <strong>${esc(formatDateGerman(o.date))}</strong>. Damit eure Gäste direkt loslegen können, kurz checken:</p>
<ul style="line-height:1.8;padding-left:20px">
<li>✅ Design, Text und Logo passen?</li>
<li>🖨️ QR-Aufsteller ausgedruckt (am besten auf festes Papier)?</li>
<li>🎯 Missionen oder Spiele gewählt?</li>
</ul>
${vbButton(o.manageUrl, "Meine VisionBooth öffnen")}
<p style="text-align:center;font-size:13px"><a href="${esc(o.posterUrl)}" style="color:#a87731">QR-Aufsteller direkt drucken</a></p>
<p style="margin:24px 0 6px;font-weight:700;font-size:16px">So machen möglichst viele Gäste mit</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse">
${tip("💬", "Link vorab per WhatsApp teilen", "Schickt den Fotobox-Link in eure Gäste-Gruppe – dann haben ihn alle sofort im Chat und müssen nichts scannen.")}
${tip("🪧", "Ein Aufsteller pro Tisch", "Zusätzlich einen an Bar oder Eingang. Je öfter der QR-Code zu sehen ist, desto mehr Fotos.")}
${tip("🎤", "Kurz ankündigen", "Ein Satz reicht: „Scannt den QR-Code auf eurem Tisch – macht Fotos und verwandelt sie mit KI!“")}
${tip("📲", "Als App speichern", "Nach dem ersten Foto können Gäste die Fotobox als App aufs Handy legen – dann öffnet sie sich mit einem Tipp.")}
${tip("🖼️", "Eigene Handyfotos teilen", "In der Event-Galerie können alle zusätzlich normale Fotos aus ihrer Handy-Galerie hochladen.")}
</table>
${waUrl ? `<p style="margin:16px 0;text-align:center"><a href="${esc(waUrl)}" style="display:inline-block;padding:11px 20px;border-radius:10px;background:#25d366;color:#ffffff;text-decoration:none;font-weight:600">Link per WhatsApp teilen</a></p>` : ""}
<p style="margin:14px 0;padding:12px 14px;border-radius:12px;background:#f7f3ec;line-height:1.6;font-size:14px">📱 <strong>Ein Bildschirm ist nicht nötig:</strong> Alle Fotos, die Bestenliste der Missionen und die Spiel-Ergebnisse sehen eure Gäste direkt auf dem eigenen Handy. Die Foto-Wand ist ein optionales Extra-Highlight – wer mag, zeigt sie auf einem Fernseher, Beamer oder Laptop.</p>
<p style="color:#6f7882;font-size:13px;line-height:1.6">Fragen? Ruf uns an oder schreib per WhatsApp: 0176 22748363.</p>`
    ),
    text: `${hello},\n\n${when} ist euer Event „${o.title}“. Kurz checken: Design, QR-Aufsteller gedruckt, Missionen/Spiele.\n\nSo machen möglichst viele Gäste mit:\n- Link vorab per WhatsApp in eure Gäste-Gruppe schicken${o.guestUrl ? `: ${o.guestUrl}` : ""}\n- Ein Aufsteller pro Tisch, zusätzlich an Bar oder Eingang\n- Kurz ankündigen: „Scannt den QR-Code auf eurem Tisch!“\n- Nach dem ersten Foto als App speichern\n- In der Galerie eigene Handyfotos hochladen\n\nEin Bildschirm ist nicht nötig: Fotos, Bestenliste und Spiel-Ergebnisse sehen eure Gäste direkt auf dem Handy. Die Foto-Wand (Fernseher, Beamer oder Laptop) ist optional.\n\nMeine VisionBooth: ${o.manageUrl}\nQR-Aufsteller: ${o.posterUrl}\n\nFragen: 0176 22748363\n\n${BRAND}`,
  };
}

/** Tag danach: Danke + Galerie-Link zum Teilen mit den Gästen. */
export interface VbHighlights {
  aiPhotos: number;
  guests: number;
  winner: { name: string; points: number } | null;
  topPhoto: { url: string; likes: number } | null;
}

function vbHighlightsHtml(o: { photos: number; h: VbHighlights }) {
  const tiles = [
    [String(o.photos), "Fotos"],
    ...(o.h.aiPhotos ? [[String(o.h.aiPhotos), "KI-Verwandlungen"]] : []),
    ...(o.h.guests ? [[String(o.h.guests), "Gäste bei den Missionen"]] : []),
  ];
  const cells = tiles
    .map(([n, l]) => `<td style="padding:10px 6px;text-align:center;background:#faf6ef;border-radius:10px"><div style="font-size:24px;font-weight:700;color:#a87731">${esc(n)}</div><div style="font-size:12px;color:#6f7882">${esc(l)}</div></td>`)
    .join('<td style="width:8px"></td>');
  const photo = o.h.topPhoto
    ? `<p style="margin:20px 0 6px;font-weight:600">❤️ Foto des Abends${o.h.topPhoto.likes > 1 ? ` (${o.h.topPhoto.likes} Herzen)` : ""}</p><img src="${esc(o.h.topPhoto.url)}" alt="Foto des Abends" style="display:block;width:100%;max-width:480px;border-radius:12px" />`
    : "";
  const winner = o.h.winner ? `<p style="margin:16px 0 0;line-height:1.6">🏆 <strong>Missions-Sieger:</strong> ${esc(o.h.winner.name)} mit ${o.h.winner.points} Punkten – Glückwunsch!</p>` : "";
  return `<table role="presentation" style="width:100%;border-collapse:separate;margin:18px 0 4px"><tr>${cells}</tr></table>${winner}${photo}`;
}

export function vbAfterMail(o: { name: string | null; title: string; photos: number; galleryUrl: string; manageUrl: string; deleteDate: string; highlights?: VbHighlights }) {
  const hello = o.name ? `Hallo ${o.name.split(" ")[0]}` : "Hallo";
  const h = o.highlights;
  return {
    subject: h ? `Eure Highlights von „${o.title}“ ✨ ${o.photos} Fotos` : `${o.photos} Fotos von „${o.title}“ warten auf euch 📸`,
    html: layout(
      "Danke – was für ein Fest! 💛",
      `<p style="line-height:1.6">${esc(hello)},</p>
<p style="line-height:1.6">was für ein Fest! Hier sind eure Highlights auf einen Blick:</p>${h ? vbHighlightsHtml({ photos: o.photos, h }) : ""}
<p style="line-height:1.6;margin-top:20px">Alle Erinnerungen findet ihr an einem Ort – teilt den Galerie-Link gern mit euren Gästen, dort können sie auch eigene Handy-Fotos dazulegen:</p>
${vbButton(o.galleryUrl, "Zur Galerie")}
<p style="line-height:1.6">Tipp: In der Galerie könnt ihr mit „Alle (ZIP)“ alle Fotos auf einmal herunterladen. Die Fotos werden am <strong>${esc(formatDateGerman(o.deleteDate))}</strong> automatisch gelöscht.</p>
<p style="color:#6f7882;font-size:13px;line-height:1.6">Hat euch die VisionBooth gefallen? Über eine kurze Bewertung freuen wir uns riesig. Fragen: 0176 22748363.</p>`
    ),
    text: `${hello},\n\neure Gäste haben ${o.photos} Fotos geteilt${h?.aiPhotos ? `, davon ${h.aiPhotos} KI-Verwandlungen` : ""}.${h?.winner ? ` Missions-Sieger: ${h.winner.name} (${h.winner.points} Punkte).` : ""} Galerie (gern an die Gäste weitergeben): ${o.galleryUrl}\n\nAlle Fotos als ZIP: in der Galerie „Alle (ZIP)“. Automatische Löschung am ${formatDateGerman(o.deleteDate)}.\n\n${BRAND}`,
  };
}

/** 7 Tage vor der Löschung: jetzt sichern. */
export function vbDeletionMail(o: { name: string | null; title: string; photos: number; days: number; deleteDate: string; galleryUrl: string }) {
  const hello = o.name ? `Hallo ${o.name.split(" ")[0]}` : "Hallo";
  return {
    subject: `Nur noch ${o.days} Tage: Fotos von „${o.title}“ jetzt sichern`,
    html: layout(
      "Jetzt eure Fotos sichern ⏳",
      `<p style="line-height:1.6">${esc(hello)},</p>
<p style="line-height:1.6">aus Datenschutzgründen werden die <strong>${o.photos} Fotos</strong> von „${esc(o.title)}“ am <strong>${esc(formatDateGerman(o.deleteDate))}</strong> automatisch und endgültig gelöscht.</p>
<p style="line-height:1.6">Ladet sie vorher mit einem Klick als ZIP herunter – in der Galerie oben auf <strong>„Alle (ZIP)“</strong> (am besten am Computer).</p>
${vbButton(o.galleryUrl, "Fotos jetzt herunterladen")}
<p style="color:#6f7882;font-size:13px;line-height:1.6">Ihr braucht mehr Zeit? Meldet euch kurz bei uns: 0176 22748363.</p>`
    ),
    text: `${hello},\n\ndie ${o.photos} Fotos von „${o.title}“ werden am ${formatDateGerman(o.deleteDate)} automatisch gelöscht. Jetzt als ZIP sichern: ${o.galleryUrl} (oben „Alle (ZIP)“).\n\nMehr Zeit nötig? 0176 22748363\n\n${BRAND}`,
  };
}

// ---------------------------------------------------------------------------
// Angebote (Weg B): Rückfrage beantwortet / Anpassung → Kunde nimmt per Link an
// ---------------------------------------------------------------------------

export interface MailOffer {
  message: string;
  validUntil: string;
  url: string;
  version: number;
  /** Termin ist für den Kunden reserviert (lifecycle reserviert). */
  reserved: boolean;
  /** Kunde hat eine Änderung gewünscht – dann „angepasstes Angebot“ (sonst normales Angebot, auch bei Version 2+). */
  changed?: boolean;
}

/** Angebot an den Kunden – auch als Erinnerung (3 Tage vor Ablauf bzw. nach 3 Tagen ohne Antwort). */
/** „Darum Event Vision Media“ – Vorteile im Angebot (überzeugt beim Vergleich mit anderen Anbietern). */
function offerBenefits(b: MailBooking): string {
  const sie = isSie(b);
  const items = [
    ["★★★★★", sie ? "5,0 Sterne bei Google – unsere Kunden empfehlen uns weiter" : "5,0 Sterne bei Google – unsere Kunden empfehlen uns weiter"],
    ["✓", sie ? "Persönlicher Ansprechpartner von der Anfrage bis zum Event" : "Persönlicher Ansprechpartner von der Anfrage bis zum Event"],
    ["✓", sie ? "Eigenes Kundenportal: Layout gestalten, Vertrag und Zahlungen bequem online" : "Eigenes Kundenportal: Layout gestalten, Vertrag und Zahlungen bequem online"],
    ["✓", sie ? "Individuelles Design mit Ihren Namen bzw. Ihrem Logo" : "Individuelles Design mit euren Namen oder eurem Motto"],
    ["✓", "Faire Preise – keine versteckten Kosten"],
  ];
  return `<div style="margin:20px 0 4px;padding:16px 18px;border-radius:12px;background:#16181c;color:#f3eee5">
<div style="font-family:Georgia,serif;font-size:16px;color:#dfc186;margin-bottom:8px">Darum ${BRAND}</div>
${items.map(([ic, t]) => `<div style="padding:3px 0;font-size:14px;line-height:1.5"><span style="display:inline-block;min-width:22px;color:#dfc186">${ic === "★★★★★" ? "★" : ic}</span>${esc(t)}</div>`).join("")}
</div>`;
}

export function offerMail(b: MailBooking, o: MailOffer, opts: { reminder?: boolean } = {}) {
  const sie = isSie(b);
  const until = formatDateGerman(o.validUntil);
  const updated = o.changed ?? false;
  const t = sie
    ? {
        subject: opts.reminder ? `Erinnerung: Ihr Angebot ${b.booking_code} – gültig bis ${until}` : `${updated ? "Ihr angepasstes" : "Ihr persönliches"} Angebot ${b.booking_code} – ${BRAND}`,
        title: opts.reminder ? "Ihr Angebot wartet noch auf Sie" : updated ? "Ihr angepasstes Angebot" : "Ihr persönliches Angebot",
        intro: opts.reminder
          ? `kurze Erinnerung: Ihr Angebot ist noch <strong>bis ${esc(until)}</strong> gültig.`
          : updated
            ? "vielen Dank für Ihre Rückmeldung! Wir haben das Angebot für Sie angepasst."
            : "vielen Dank für Ihre Anfrage. In Ihrem Angebot finden Sie alle Leistungen, die Sie angefragt haben. Wenn alles für Sie passt, können Sie das Angebot mit einem Klick annehmen.",
        reserved: `Das Angebot gilt bis <strong>${esc(until)}</strong>${o.reserved ? " – bis dahin ist Ihr Termin für Sie reserviert" : ""}.`,
        how: "Der Knopf öffnet zunächst nur Ihr Angebot – dort sehen Sie alles in Ruhe an und entscheiden selbst: <strong>annehmen</strong>, <strong>Änderung wünschen</strong> oder ablehnen. Erst wenn Sie dort auf „Angebot annehmen“ klicken, erhalten Sie die Auftragsbestätigung mit Ihrem Zugang zum Kundenportal.",
        button: "Angebot ansehen & annehmen",
        standard: "Wenn alles für Sie passt, können Sie das Angebot mit einem Klick annehmen. Damit ist Ihre Buchung sofort bestätigt.",
        call: "Fragen? Antworten Sie einfach auf diese E-Mail oder rufen Sie uns an: 0176 22748363.",
      }
    : {
        subject: opts.reminder ? `Erinnerung: Dein Angebot ${b.booking_code} – gültig bis ${until}` : `${updated ? "Dein angepasstes" : "Dein persönliches"} Angebot ${b.booking_code} – ${BRAND}`,
        title: opts.reminder ? "Dein Angebot wartet noch auf dich" : updated ? "Dein angepasstes Angebot ✨" : "Dein persönliches Angebot ✨",
        intro: opts.reminder
          ? `kurze Erinnerung: Dein Angebot ist noch <strong>bis ${esc(until)}</strong> gültig.`
          : updated
            ? "danke für deine Rückmeldung! Wir haben das Angebot für dich angepasst."
            : "vielen Dank für deine Anfrage. In deinem Angebot findest du alle Leistungen, die du angefragt hast. Wenn alles für dich passt, kannst du das Angebot mit einem Klick annehmen.",
        reserved: `Das Angebot gilt bis <strong>${esc(until)}</strong>${o.reserved ? " – bis dahin ist dein Termin für dich reserviert" : ""}.`,
        how: "Der Knopf öffnet zunächst nur dein Angebot – dort schaust du dir alles in Ruhe an und entscheidest selbst: <strong>annehmen</strong>, <strong>Änderung wünschen</strong> oder ablehnen. Erst wenn du dort auf „Angebot annehmen“ klickst, bekommst du die Auftragsbestätigung mit deinem Zugang zum Kundenportal.",
        button: "Angebot ansehen & annehmen",
        standard: "Wenn alles für dich passt, kannst du das Angebot mit einem Klick annehmen. Damit ist deine Buchung sofort bestätigt.",
        call: "Fragen? Antworte einfach auf diese E-Mail oder ruf uns an: 0176 22748363.",
      };
  // Ohne persönliche Nachricht reicht die Einleitung – nur ein angepasstes Angebot bekommt den Standardsatz
  const answer = o.message.trim()
    ? `<div style="margin:18px 0;padding:14px 16px;border-radius:12px;background:#fbf8f1;border:1px solid #ebdab3;line-height:1.6;white-space:pre-wrap">${esc(o.message.trim())}</div>`
    : updated || opts.reminder
      ? `<p style="line-height:1.6">${t.standard}</p>`
      : "";
  return {
    subject: t.subject,
    html: layout(
      t.title,
      `<p style="line-height:1.6">${esc(greeting(b))},</p>
<p style="line-height:1.6">${t.intro}</p>
${answer}
${details(b, { features: true })}
${offerBenefits(b)}
<p style="margin-top:18px;line-height:1.6">${t.reserved}</p>
<p style="margin:22px 0;text-align:center"><a href="${esc(o.url)}" style="display:inline-block;padding:13px 24px;border-radius:10px;background:#a87731;color:#ffffff;text-decoration:none;font-weight:600">${t.button}</a></p>
<p style="line-height:1.6;color:#4f5761">${t.how}</p>
<p style="margin-top:12px;line-height:1.6">${t.call}</p>
<p style="margin-top:12px;color:#6f7882;font-size:13px;line-height:1.6">${tax(b)}</p>`
    ),
    text: `${greeting(b)},\n\n${stripTags(t.intro)}\n\n${o.message.trim() ? `${o.message.trim()}\n\n` : updated || opts.reminder ? `${t.standard}\n\n` : ""}Anfrage: ${b.booking_code}\nDatum: ${formatDateGerman(b.event_date)}\n${itemsRows(b, { features: true }).text}\n\n${stripTags(t.reserved)}\n\nAngebot ansehen & annehmen: ${o.url}\n\n${stripTags(t.how)}\n\n${tax(b)}\n\n${BRAND} · 0176 22748363`,
  };
}

/** Angebot ist abgelaufen – Termin wieder frei, freundlich die Tür offen halten. */
export function offerExpiredMail(b: MailBooking) {
  const sie = isSie(b);
  const body = sie
    ? "Ihr Angebot ist leider abgelaufen, deshalb haben wir den Termin wieder freigegeben. Sie möchten doch noch buchen? Antworten Sie einfach auf diese E-Mail – ist der Termin noch frei, schicken wir Ihnen gern ein neues Angebot."
    : "dein Angebot ist leider abgelaufen, deshalb haben wir den Termin wieder freigegeben. Du möchtest doch noch buchen? Antworte einfach auf diese E-Mail – ist der Termin noch frei, schicken wir dir gern ein neues Angebot.";
  return {
    subject: `${sie ? "Ihr" : "Dein"} Angebot ${b.booking_code} ist abgelaufen – ${BRAND}`,
    html: layout("Angebot abgelaufen", `<p style="line-height:1.6">${esc(greeting(b))},</p>\n<p style="line-height:1.6">${body}</p>\n${details(b)}`),
    text: `${greeting(b)},\n\n${body}\n\nAnfrage: ${b.booking_code}\nDatum: ${formatDateGerman(b.event_date)}\n\n${BRAND} · 0176 22748363`,
  };
}

export type OfferAdminEvent = "bestaetigt" | "angenommen_belegt" | "aenderung" | "abgelehnt" | "abgelaufen";

/** Info an dich, sobald der Kunde auf ein Angebot reagiert (oder es abläuft). */
export function offerAdminMail(b: MailBooking & { email: string | null; phone: string | null }, event: OfferAdminEvent, note: string | null) {
  const head: Record<OfferAdminEvent, string> = {
    bestaetigt: "✅ Angebot angenommen – automatisch bestätigt",
    angenommen_belegt: "⚠️ Angebot angenommen – Gerät inzwischen belegt, bitte selbst bestätigen",
    aenderung: "✏️ Änderungswunsch zum Angebot",
    abgelehnt: "❌ Angebot abgelehnt – Termin ist wieder frei",
    abgelaufen: "⌛ Angebot abgelaufen – Termin ist wieder frei",
  };
  const url = portalUrl();
  return {
    subject: `${head[event]} · ${b.booking_code} · ${formatDateGerman(b.event_date)}`,
    html: layout(
      "Angebot",
      `<p><strong>${esc(head[event])}</strong></p>
<p style="line-height:1.6">${esc(b.customer_name || b.couple_names)}<br>${esc(b.email)}${b.phone ? ` · ${esc(b.phone)}` : ""}</p>
${note ? `<p style="margin-top:14px;padding:12px;background:#f4f5f6;border-radius:10px;white-space:pre-wrap">${esc(note)}</p>` : ""}
${details(b)}
${url ? `<p style="margin-top:18px"><a href="${esc(url)}/admin/anfragen" style="color:#a87731;font-weight:600">Im Admin öffnen →</a></p>` : ""}`
    ),
    text: `${head[event]}\n${b.customer_name || b.couple_names} · ${b.email ?? ""} ${b.phone ?? ""}\n${formatDateGerman(b.event_date)}\n${note ? `\n${note}\n` : ""}\n${itemsRows(b).text}`,
    replyTo: b.email ?? undefined,
  };
}

/**
 * Persönliche Nachricht, die du im Admin selbst schreibst. Absätze durch Leerzeilen,
 * Zeilen mit „– “ oder „- “ werden zur Liste. Optional mit Knopf zum Kundenportal
 * (Link über /m/… – so siehst du, wann der Kunde ihn geöffnet hat).
 */
export function personalMail(b: MailBooking, subject: string, body: string, link: string | null) {
  const blocks = body.replace(/\r/g, "").trim().split(/\n\s*\n/);
  const html = blocks
    .map((block) => {
      const lines = block.split("\n");
      const isList = (l: string) => /^\s*[–\-•]\s+/.test(l);
      if (lines.length > 1 && lines.slice(1).every(isList) && !isList(lines[0])) {
        return `<p style="margin:0 0 6px;line-height:1.6">${esc(lines[0])}</p><ul style="margin:0 0 14px;padding-left:20px;line-height:1.7">${lines
          .slice(1)
          .map((l) => `<li>${esc(l.replace(/^\s*[–\-•]\s+/, ""))}</li>`)
          .join("")}</ul>`;
      }
      if (lines.every(isList)) {
        return `<ul style="margin:0 0 14px;padding-left:20px;line-height:1.7">${lines.map((l) => `<li>${esc(l.replace(/^\s*[–\-•]\s+/, ""))}</li>`).join("")}</ul>`;
      }
      return `<p style="margin:0 0 14px;line-height:1.6">${lines.map(esc).join("<br>")}</p>`;
    })
    .join("");
  const button = link
    ? `<div style="margin:22px 0;padding:18px;border-radius:12px;background:#fbf8f1;border:1px solid #ebdab3;text-align:center">
<div style="font-size:13px;color:#6f7882">${isSie(b) ? "Ihr" : "Dein"} Zugangscode fürs Kundenportal</div>
<div style="margin:6px 0 12px;font-size:22px;font-weight:700;letter-spacing:2px;color:#1f2227">${esc(loginCode(b))}</div>
<a href="${esc(link)}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#a87731;color:#ffffff;text-decoration:none;font-weight:600">Zum Kundenportal</a>
</div>`
    : "";
  return {
    subject,
    html: layout("", html + button),
    text: `${body.trim()}${link ? `\n\nZum Kundenportal: ${link}\nZugangscode: ${loginCode(b)}` : ""}`,
  };
}

/** Für dich: neue VisionBooth-Buchung (online bezahlt bzw. per Gratis-Code) – nichts zu tun, nur zur Info. */
/** Warn-Mail an dich: Bei VisionBooth-Bestellungen ist etwas schiefgelaufen (Einrichtung/Rechnung). */
export function vbAdminAlertMail(o: { items: { title: string; email: string; paidEur: number; orderNo: string; problem: string; detail?: string | null }[]; adminUrl: string; daily?: boolean }) {
  const n = o.items.length;
  const subject = o.daily
    ? `⚠️ VisionBooth: ${n} Bestellung${n === 1 ? "" : "en"} noch ungelöst`
    : `⚠️ VisionBooth-Bestellung: ${o.items[0]?.problem ?? "Problem"} – ${o.items[0]?.title ?? ""}`;
  const intro = o.daily
    ? "Diese bezahlten VisionBooth-Bestellungen brauchen noch deine Hilfe (diese Mail kommt jeden Morgen, bis alles erledigt ist):"
    : "Bei einer bezahlten VisionBooth-Bestellung ist etwas schiefgelaufen. Der Kunde hat bezahlt – bitte kümmere dich zeitnah darum und melde dich bei ihm.";
  const block = (i: (typeof o.items)[number]) => `<div style="margin:12px 0;padding:14px;border-radius:12px;background:#fdf2f2;border:1px solid #f3c9c9;font-size:14px;line-height:1.6">
<strong>${esc(i.problem)}</strong><br>${esc(i.title)} · Bestellung ${esc(i.orderNo)}<br>Kunde: ${esc(i.email)} · bezahlt ${esc(formatEuro(i.paidEur))}${i.detail ? `<br><span style="color:#6f7882;font-size:13px">Technisch: ${esc(i.detail)}</span>` : ""}</div>`;
  return {
    subject,
    html: layout(
      "VisionBooth: bitte prüfen",
      `<p style="line-height:1.6">${esc(intro)}</p>${o.items.map(block).join("")}
<p style="margin:20px 0;text-align:center"><a href="${esc(o.adminUrl)}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#a87731;color:#ffffff;text-decoration:none;font-weight:600">Bestellungen im Admin öffnen</a></p>`
    ),
    text: `${subject}\n\n${intro}\n\n${o.items.map((i) => `- ${i.problem}: ${i.title} (${i.orderNo}), ${i.email}, ${formatEuro(i.paidEur)}${i.detail ? ` – ${i.detail}` : ""}`).join("\n")}\n\n${o.adminUrl}`,
  };
}

export function vbAdminOrderMail(o: {
  title: string;
  occasion: string;
  plan: string;
  eventDate: string | null;
  name: string | null;
  email: string;
  company: string | null;
  paidEur: number;
  listEur: number;
  /** Name der Aktion (z. B. „Black Week −50 %“) */
  promo?: string;
  adminUrl: string;
  manageUrl: string | null;
  /** Lexware-Rechnungen eingeschaltet? */
  invoice?: boolean;
}) {
  const free = o.paidEur === 0;
  const price = free ? `0 € (Gratis-Code, statt ${formatEuro(o.listEur)})` : o.paidEur < o.listEur ? `${formatEuro(o.paidEur)} (${o.promo ?? "mit Rabattcode"}, statt ${formatEuro(o.listEur)})` : formatEuro(o.paidEur);
  const date = o.eventDate ? formatDateGerman(o.eventDate) : "ohne Datum";
  const rows: [string, string][] = [
    ["Event", o.title],
    ["Anlass", o.occasion],
    ["Datum", date],
    ["Paket", o.plan],
    ["Bezahlt", price],
    ["Kunde", [o.name, o.company].filter(Boolean).join(" · ") || "–"],
    ["E-Mail", o.email],
  ];
  const subject = `${free ? "🎁 Gratis-" : "🎉 Neue "}VisionBooth-Buchung: ${o.title} – ${date}`;
  return {
    subject,
    html: layout(
      free ? "Neue VisionBooth – Gratis-Code eingelöst" : "Neue VisionBooth-Buchung 🎉",
      `<p style="line-height:1.6">Gerade wurde eine VisionBooth gebucht und automatisch eingerichtet – du musst nichts tun. ${free ? "Bei 0 € gibt es keine Rechnung." : o.invoice ? "Die Rechnung geht automatisch über Lexware raus." : "Automatische Rechnungen sind ausgeschaltet – bitte selbst eine Rechnung schreiben."}</p>
<table role="presentation" width="100%" style="font-size:14px;margin:14px 0">${rows.map(([k, v]) => `<tr><td style="color:#6f7882;padding:4px 0;width:90px">${esc(k)}</td><td style="padding:4px 0">${esc(v)}</td></tr>`).join("")}</table>
<p style="margin:20px 0;text-align:center"><a href="${esc(o.adminUrl)}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#a87731;color:#ffffff;text-decoration:none;font-weight:600">Bestellung im Admin ansehen</a></p>
${o.manageUrl ? `<p style="font-size:13px;color:#6f7882;line-height:1.6">Kundenbereich (zum Reinschauen, nicht weitergeben): <a href="${esc(o.manageUrl)}">${esc(o.manageUrl)}</a></p>` : ""}`
    ),
    text: `${subject}\n\n${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\nAdmin: ${o.adminUrl}${o.manageUrl ? `\nKundenbereich: ${o.manageUrl}` : ""}`,
  };
}
