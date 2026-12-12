import type { Metadata, Viewport } from "next";
import { OccasionIcon, type LineIconName } from "@/components/visionbooth/site/OccasionIcon";
import { VbGuestbookEditor } from "@/components/visionbooth/customer/VbGuestbookEditor";
import { VbWheelEditor } from "@/components/visionbooth/customer/VbWheelEditor";
import { parseWheel, wheelDefaultFor } from "@/components/visionbooth/wheel";
import { GAME_HOW, WALL_INFO } from "@/components/visionbooth/games-info";
import { VbLogo } from "@/components/visionbooth/VbLogo";
import { VbHeroArt } from "@/components/visionbooth/customer/VbHeroArt";
import QRCode from "qrcode";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { loadVbEventByToken, vbClosedReason, vbDeleteAfter, vbGuestUrl, vbProbeKey, VB_BUCKET } from "@/lib/visionbooth";
import { getTemplate } from "@/components/visionbooth/templates";
import { deleteVbPhotoByCustomer, setVbPhotoHiddenByCustomer, toggleVbGame, updateVbChallenges, updateVbDesign, updateVbGuestbook, updateVbLeads, updateVbReveal, updateVbWheel } from "@/app/actions/vb-customer";
import { VbRevealEditor } from "@/components/visionbooth/customer/VbRevealEditor";
import { parseReveal } from "@/components/visionbooth/reveal";
import { VbLeadsEditor } from "@/components/visionbooth/customer/VbLeadsEditor";
import { parseLeadConfig } from "@/components/visionbooth/leads";
import { listVbLeads } from "@/lib/visionbooth-leads";
import { VbChallengesEditor } from "@/components/visionbooth/customer/VbChallengesEditor";
import { parseChallenges } from "@/components/visionbooth/challenges";
import { VbCustomerDesignForm } from "@/components/visionbooth/customer/VbCustomerDesignForm";
import { VbQrDownload } from "@/components/visionbooth/customer/VbQrDownload";
import { VbPhotoGrid } from "@/components/admin/visionbooth/VbPhotoGrid";
import { CopyField } from "@/components/admin/CopyField";
import { LANDLORD } from "@/lib/contract";
import { relevantGames } from "@/components/visionbooth/packages";
import { VbAppBar } from "@/components/visionbooth/customer/VbAppBar";
import { VbFramePreview } from "@/components/visionbooth/customer/VbFramePreview";
import { VbOpenOnHash } from "@/components/visionbooth/customer/VbOpenOnHash";
import { VbTwoLinks } from "@/components/visionbooth/customer/VbTwoLinks";
import { VbGameSwitch } from "@/components/visionbooth/customer/VbGameSwitch";
import { vbBoard } from "@/lib/visionbooth-board";

export const dynamic = "force-dynamic";

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0a0a0c" };

/** Web-App: eigener App-Steckbrief je Event, iPhone-Symbol und Vollbild ohne Browserleiste. */
export async function generateMetadata(props: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const params = await props.params;
  const event = await loadVbEventByToken(params.token);
  const name = event ? (event.frame_text || event.title).slice(0, 40) : "Meine VisionBooth";
  return {
    title: `${name} – Meine VisionBooth`,
    robots: { index: false, follow: false },
    manifest: `/api/vb/verwalten/${params.token}/manifest`,
    // Auf dem Home-Bildschirm klar unterscheidbar von der Gäste-App („Fotobox“, dunkles Symbol)
    appleWebApp: { capable: true, title: "Gastgeber", statusBarStyle: "black-translucent" },
    icons: { apple: "/visionbooth/apple-touch-icon-host.png", icon: "/visionbooth/icon-host-192.png" },
  };
}

const fmtDate = (d: Date | string) => new Date(d).toLocaleDateString("de-DE", { timeZone: "Europe/Berlin", day: "numeric", month: "long", year: "numeric" });

/** Kundenbereich: VisionBooth gestalten, teilen und Fotos verwalten – Zugang über den geheimen Link. */
export default async function VisionBoothCustomerPage(props: { params: Promise<{ token: string }> }) {
  const params = await props.params;
  const event = await loadVbEventByToken(params.token);
  if (!event) {
    return (
      <main className="flex min-h-[100dvh] items-center justify-center bg-sand-50 px-6 text-center">
        <div>
          <p className="font-serif text-2xl text-anthracite-800">Link nicht gefunden</p>
          <p className="mt-2 text-sm text-anthracite-500">Bitte prüfe den Link aus deiner E-Mail oder melde dich bei uns: {LANDLORD.phone}</p>
        </div>
      </main>
    );
  }

  const supabase = createAdminClient();
  const [{ data: photoRows }, { count: photoTotal }, { count: aiDone }, { data: guests }, { data: greetRows, count: greetTotal }] = await Promise.all([
    supabase.from("vb_photos").select("id, kind, style, file_path, thumb_path, hidden, created_at").eq("event_id", event.id).order("created_at", { ascending: false }).limit(120),
    supabase.from("vb_photos").select("id", { count: "exact", head: true }).eq("event_id", event.id),
    supabase.from("vb_ai_jobs").select("id", { count: "exact", head: true }).eq("event_id", event.id).eq("status", "fertig"),
    fetchAll((f, t) => supabase.from("vb_photos").select("id, guest_key").eq("event_id", event.id).not("guest_key", "is", null).order("id").range(f, t)).then((data) => ({ data })),
    supabase.from("vb_photos").select("id, greeting, greeting_name, thumb_path, file_path", { count: "exact" }).eq("event_id", event.id).eq("hidden", false).not("greeting", "is", null).order("created_at", { ascending: false }).limit(6),
  ]);
  const paths = [
    ...(photoRows ?? []).flatMap((p) => (p.thumb_path ? [p.thumb_path, p.file_path] : [p.file_path])),
    ...(greetRows ?? []).map((g) => g.thumb_path || g.file_path),
    ...(event.logo_path ? [event.logo_path] : []),
  ];
  const { data: signed } = paths.length ? await supabase.storage.from(VB_BUCKET).createSignedUrls(paths, 3600) : { data: [] };
  const url = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
  const greetings = (greetRows ?? []).map((g) => ({ id: g.id, text: g.greeting as string, name: g.greeting_name as string | null, thumb: url.get(g.thumb_path || g.file_path) ?? "" }));
  const photos = (photoRows ?? []).map((p) => ({ id: p.id, kind: p.kind, style: p.style, hidden: p.hidden, createdAt: p.created_at, url: url.get(p.thumb_path || p.file_path) ?? "", full: url.get(p.file_path) ?? "" }));

  const guestUrl = vbGuestUrl(event.slug);
  const guestCount = new Set((guests ?? []).map((g) => g.guest_key)).size;
  const probeKey = vbProbeKey(params.token);
  const qrSvg = await QRCode.toString(guestUrl, { type: "svg", margin: 1 });
  const closed = vbClosedReason(event);
  const t = getTemplate(event.template ?? event.frame_style);
  const deleted = Boolean(event.photos_deleted_at);
  // Spiele: Zähler und Reihenfolge für die Schritte (siehe unten)
  const [tips, leadCount] = await Promise.all([tipCounts(event.id), listVbLeads(event.id).then((l) => l.length)]);
  const fit = relevantGames(event.occasion, event.plan);
  // Vorfreude: Countdown bis zum Event (Berliner Datum)
  const todayBerlin = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  const daysToEvent = event.event_date ? Math.round((Date.parse(event.event_date) - Date.parse(todayBerlin)) / 86400000) : null;
  const countdown =
    deleted || daysToEvent === null || daysToEvent < 0
      ? null
      : daysToEvent === 0
        ? "🎉 Heute ist euer Event – viel Spaß!"
        : daysToEvent === 1
          ? "🎉 Morgen ist es so weit!"
          : `🎉 Noch ${daysToEvent} Tage bis zu eurem Event`;
  const status = deleted ? "Abgeschlossen" : closed ? (closed.includes("öffnet") ? "Startet bald" : closed.includes("noch nicht") ? "In Vorbereitung" : "Beendet") : "Live";

  const card = "vbx-card p-6 sm:p-8";
  const box = "rounded-2xl border border-white/10 bg-white/[0.025] p-5";
  // Die Seite zeigt immer nur, was gerade zählt: vorher (vorbereiten & freuen) · heute (live) · danach (Fotos)
  const phase: "vorher" | "heute" | "danach" = deleted || (daysToEvent !== null && daysToEvent < 0) || status === "Beendet" ? "danach" : daysToEvent === 0 ? "heute" : "vorher";
  const stillOpen = !closed && !deleted;
  const activeGames = [
    parseChallenges(event.challenges).length > 0 && "Foto-Missionen",
    parseWheel(event.wheel).enabled && "Glücksrad",
    Boolean(event.guestbook) && "Gästebuch",
    parseReveal(event.reveal).enabled && "Tippspiel",
    parseLeadConfig(event.leads).enabled && "Gewinnspiel",
  ].filter(Boolean) as string[];
  const galleryUrl = `${guestUrl}/galerie`;
  const probeUrl = `/vb/${event.slug}?probe=${probeKey}`;
  const aufstellerUrl = `/vb/verwalten/${params.token}/aufsteller`;
  const frameTitle = event.frame_text || event.title;

  const stats = (
    <div className="mt-5 grid grid-cols-3 gap-2.5">
      {(
        [
          [photoTotal ?? 0, "Fotos", "image"],
          [guestCount, "Gäste dabei", "users"],
          [event.ai_enabled && event.ai_limit > 0 ? `${aiDone ?? 0}` : greetTotal ?? 0, event.ai_enabled && event.ai_limit > 0 ? "KI-Bilder" : "Grüße", event.ai_enabled && event.ai_limit > 0 ? "sparkle" : "heart"],
        ] as const
      ).map(([v, l, icon]) => (
        <div key={l} className="vbx-row rounded-2xl px-3 py-3.5">
          <div className="flex items-center gap-2">
            <OccasionIcon id={icon} className="h-5 w-5 text-[color:var(--vbx-gold)]" />
            <span className="vb-display text-2xl font-semibold leading-none text-white">{v}</span>
          </div>
          <div className="mt-2 text-[10.5px] font-medium uppercase tracking-[0.14em] text-white/55">{l}</div>
        </div>
      ))}
    </div>
  );

  // Spiele: nur was zum Anlass passt (oder schon an ist) – je Spiel ein Schalter, Einstellungen eingeklappt
  const games = (() => {
    const on = {
      missions: parseChallenges(event.challenges).length > 0,
      wheel: parseWheel(event.wheel).enabled,
      guestbook: Boolean(event.guestbook),
      reveal: parseReveal(event.reveal).enabled,
      leads: parseLeadConfig(event.leads).enabled,
    };
    const items: { key: keyof typeof on; icon: LineIconName; title: string; hint: string; how?: { title: string; steps: string[] }; edit: string; show: boolean; editor: React.ReactNode }[] = [
      {
        key: "missions",
        icon: "target",
        title: "Foto-Missionen",
        hint: "Kleine Foto-Aufgaben mit Punkten. Jeder sieht seine Punkte und die Bestenliste direkt auf dem Handy.",
        how: GAME_HOW.missions,
        edit: "Aufgaben anpassen",
        show: fit.missions || on.missions,
        editor: <VbChallengesEditor embedded action={updateVbChallenges.bind(null, params.token)} initial={parseChallenges(event.challenges)} galleryEnabled={event.gallery_enabled} />,
      },
      {
        key: "wheel",
        icon: "wheel",
        title: "Foto-Glücksrad",
        hint: "Am Handy drehen, lustige Foto-Aufgabe bekommen, abdrücken – spontan und ohne Punkte.",
        how: GAME_HOW.wheel,
        edit: "Aufgaben anpassen",
        show: Boolean(fit.wheel) || on.wheel,
        editor: <VbWheelEditor embedded action={updateVbWheel.bind(null, params.token)} initial={parseWheel(event.wheel)} defaults={wheelDefaultFor(event.occasion)} />,
      },
      {
        key: "guestbook",
        icon: "heart",
        title: "Gästebuch-Grüße",
        hint: "Gäste schreiben zum Foto einen kurzen Gruß – am Ende habt ihr ein Gästebuch mit Fotos.",
        how: GAME_HOW.guestbook,
        edit: (greetTotal ?? 0) > 0 ? `${greetTotal} ${greetTotal === 1 ? "Gruß" : "Grüße"} ansehen` : "Grüße ansehen",
        show: Boolean(fit.guestbook) || on.guestbook || (greetTotal ?? 0) > 0,
        editor: <VbGuestbookEditor embedded action={updateVbGuestbook.bind(null, params.token)} enabled={on.guestbook} galleryEnabled={event.gallery_enabled} greetings={greetings} total={greetTotal ?? 0} bookUrl={`/vb/verwalten/${params.token}/gaestebuch`} />,
      },
      {
        key: "reveal",
        icon: "babyparty",
        title: "Gender-Reveal-Tippspiel",
        hint: "Junge oder Mädchen? Gäste tippen auf dem Handy – ihr löst live auf.",
        how: GAME_HOW.reveal,
        edit: "Texte & Auflösen",
        show: fit.reveal || on.reveal,
        editor: <VbRevealEditor embedded action={updateVbReveal.bind(null, params.token)} initial={parseReveal(event.reveal)} counts={tips} />,
      },
      {
        key: "leads",
        icon: "gift",
        title: "Gewinnspiel / Kontakte",
        hint: "Gäste tragen sich freiwillig ein – ihr bekommt die Kontakte als Liste.",
        how: GAME_HOW.leads,
        edit: "Texte & Kontakte",
        show: fit.leads || on.leads,
        editor: <VbLeadsEditor embedded action={updateVbLeads.bind(null, params.token)} initial={parseLeadConfig(event.leads)} count={leadCount} csvUrl={`/api/vb/verwalten/${params.token}/kontakte`} />,
      },
    ];
    return (
      <div className="space-y-3">
        {items
          .filter((i) => i.show)
          .map((i) => (
            <section key={i.key} className="rounded-2xl border border-white/10 bg-white/[0.025] p-4">
              <div className="flex items-center gap-3">
                <span className="vbx-tile flex h-10 w-10 flex-none items-center justify-center rounded-xl">
                  <OccasionIcon id={i.icon} className="h-5 w-5" />
                </span>
                <h3 className="min-w-0 flex-1 text-[16px] font-semibold leading-tight text-white">{i.title}</h3>
                <VbGameSwitch key={`${i.key}-${on[i.key]}`} on={on[i.key]} label={i.title} toggle={toggleVbGame.bind(null, params.token, i.key)} />
              </div>
              <p className="mt-2 text-[13px] leading-snug text-white/60">{i.hint}</p>
              {on[i.key] && (
                <details className="group/edit mt-4 border-t border-white/10 pt-3">
                  <summary className="flex cursor-pointer list-none items-center justify-between text-[13px] font-semibold text-[color:var(--vbx-gold)]">
                    {i.edit}
                    <span className="text-lg text-white/40 transition group-open/edit:rotate-45">+</span>
                  </summary>
                  <div className="mt-4 space-y-4">
                    {i.how && (
                      <ol className="list-decimal space-y-1 pl-4 text-[13px] text-white/65">
                        {i.how.steps.map((st) => (
                          <li key={st}>{st}</li>
                        ))}
                      </ol>
                    )}
                    {i.editor}
                  </div>
                </details>
              )}
            </section>
          ))}
        <p className="px-1 pt-1 text-[12px] leading-relaxed text-white/45">
          Alle Spiele laufen direkt auf den Handys eurer Gäste – ohne Technik vor Ort. Wer mag, zeigt Fotos und Bestenliste zusätzlich groß auf einem Fernseher (Foto-Wand, siehe „QR-Code &amp; Links“).
        </p>
      </div>
    );
  })();

  // Bestenliste für die Gastgeber (heute/danach): Missions-Punkte und wer die meisten Fotos gemacht hat
  const missionsOn = parseChallenges(event.challenges).length > 0;
  const board = phase !== "vorher" && !deleted && missionsOn ? await vbBoard(event, null, 5) : null;
  const perGuest = new Map<string, number>();
  for (const g of guests ?? []) if (g.guest_key) perGuest.set(g.guest_key, (perGuest.get(g.guest_key) ?? 0) + 1);
  const topKeys = [...perGuest.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  const { data: topNames } =
    phase !== "vorher" && !deleted && topKeys.length
      ? await supabase.from("vb_guests").select("guest_key, name").eq("event_id", event.id).in("guest_key", topKeys.map(([k]) => k))
      : { data: [] as { guest_key: string; name: string | null }[] };
  const nameOf = new Map((topNames ?? []).map((n) => [n.guest_key, n.name]));
  const photographers = topKeys.map(([k, n]) => ({ name: nameOf.get(k) || "Gast ohne Namen", photos: n }));
  const medal = ["🥇", "🥈", "🥉", "4.", "5."];
  const boardCard =
    (board && board.players > 0) || photographers.length > 0 ? (
      <section className={card}>
        <p className="vbx-eyebrow text-[11px] font-semibold uppercase tracking-[0.26em]">Bestenliste 🏆</p>
        <h2 className="vb-display mt-1.5 text-[1.4rem] font-semibold leading-snug text-white">Wer war am fleißigsten?</h2>
        <div className={`mt-4 grid gap-4 ${board && board.players > 0 ? "sm:grid-cols-2" : ""}`}>
          {board && board.players > 0 && (
            <div>
              <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.14em] text-white/50">Foto-Missionen · Punkte</p>
              <ol className="space-y-1.5">
                {board.top.map((r, i) => (
                  <li key={i} className="vbx-row flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14px]">
                    <span className="w-6 text-center">{medal[i] ?? `${i + 1}.`}</span>
                    <span className="min-w-0 flex-1 truncate font-semibold text-white">{r.name}</span>
                    <span className="text-white/60">{r.points} P.</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
          {photographers.length > 0 && (
            <div>
              <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.14em] text-white/50">Die meisten Fotos</p>
              <ol className="space-y-1.5">
                {photographers.map((r, i) => (
                  <li key={i} className="vbx-row flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14px]">
                    <span className="w-6 text-center">{medal[i]}</span>
                    <span className="min-w-0 flex-1 truncate font-semibold text-white">{r.name}</span>
                    <span className="text-white/60">{r.photos} {r.photos === 1 ? "Foto" : "Fotos"}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
        {board?.topPhoto && (
          <a href={board.topPhoto.url} target="_blank" className="vbx-row mt-4 flex items-center gap-3 rounded-2xl p-2.5 pr-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={board.topPhoto.url} alt="" className="h-14 w-14 rounded-xl object-cover" />
            <span className="text-[14px] text-white/80">
              <strong className="block text-white">Beliebtestes Foto</strong>
              {board.topPhoto.likes} {board.topPhoto.likes === 1 ? "Herz" : "Herzen"} von euren Gästen
            </span>
          </a>
        )}
        <p className="mt-3 text-[12px] text-white/45">Eure Gäste sehen die Bestenliste auch auf ihrem Handy. Namen erscheinen, wenn Gäste in der App ihren Namen eintragen.</p>
      </section>
    ) : null;

  const share = (
    <div className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-[1fr_170px]">
        <div className="space-y-4">
          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-white/45">Gäste-Link</p>
            <CopyField value={guestUrl} />
            {event.opens_at && event.closes_at && <p className="mt-1.5 text-xs text-white/45">Aktiv vom {fmtDate(event.opens_at)} bis {fmtDate(event.closes_at)}</p>}
          </div>
          {event.gallery_enabled && (
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-white/45">Galerie-Link (für nach dem Event)</p>
              <CopyField value={galleryUrl} />
            </div>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            <a href={aufstellerUrl} target="_blank" className="vb-btn inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold">
              <OccasionIcon id="qr" className="h-[18px] w-[18px]" /> QR-Aufsteller drucken
            </a>
            <VbQrDownload svg={qrSvg} name={`visionbooth-${event.slug}`} />
          </div>
        </div>
        <div className="vbx-keep-light mx-auto w-40 rounded-2xl p-3" dangerouslySetInnerHTML={{ __html: qrSvg }} />
      </div>
      {event.wall_enabled && (
        <details className="group vbx-row rounded-2xl p-4 text-sm">
          <summary className="flex cursor-pointer list-none items-center gap-3 font-semibold text-white">
            <OccasionIcon id="tv" className="h-5 w-5 text-[color:var(--vbx-gold)]" />
            Foto-Wand auf dem Fernseher zeigen
            <span className="ml-auto text-lg text-white/40 transition group-open:rotate-45">+</span>
          </summary>
          <p className="mt-3 leading-relaxed text-white/70">{WALL_INFO.intro}</p>
          <div className="mt-3">
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-white/45">Link zur Foto-Wand</p>
            <CopyField value={`${guestUrl}/wall`} />
          </div>
          <ol className="mt-4 space-y-2.5 text-white/70">
            {WALL_INFO.ways.map((w, i) => (
              <li key={w.title} className="flex gap-3">
                <span className="vbx-badge flex h-5 w-5 flex-none items-center justify-center rounded-full text-[11px] font-bold">{i + 1}</span>
                <span>
                  <strong className="text-white">{w.title}:</strong> {w.text}
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-xs text-white/45">Neue Fotos erscheinen automatisch – niemand muss etwas bedienen. Tipp: Vorher einmal kurz testen, ob der Fernseher den Link öffnet.</p>
        </details>
      )}
    </div>
  );

  // Fotos: schöne Vorschau der neuesten Bilder, die Verwaltung (ausblenden/löschen) eingeklappt
  const preview = photos.filter((p) => !p.hidden && p.url).slice(0, 9);
  const photosCard = (
    <section className={card}>
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="vbx-eyebrow text-[11px] font-semibold uppercase tracking-[0.26em]">Eure Fotos 📸</p>
          <h2 className="vb-display mt-1.5 text-[1.4rem] font-semibold leading-snug text-white">
            {preview.length ? (phase === "heute" ? "Die neuesten Fotos" : "Ein paar Highlights") : "Hier erscheinen eure Fotos"}
          </h2>
        </div>
        {preview.length > 0 && event.gallery_enabled && (
          <a href={galleryUrl} target="_blank" className="flex-none text-sm font-semibold text-[color:var(--vbx-gold)] underline underline-offset-4">
            Alle ansehen
          </a>
        )}
      </div>
      {preview.length ? (
        <div className="mt-4 grid grid-cols-3 gap-1.5 overflow-hidden rounded-2xl">
          {preview.map((p) => (
            <a key={p.id} href={p.full || p.url} target="_blank" className="block aspect-square overflow-hidden bg-white/5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt="" loading="lazy" className="h-full w-full object-cover transition hover:scale-105" />
            </a>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-[15px] leading-relaxed text-white/65">Sobald eure Gäste Fotos teilen, erscheinen sie hier und in eurer Galerie. Schaut einfach zwischendurch rein.</p>
      )}
      {photos.length > 0 && (
        <details className="group/manage mt-5 border-t border-white/10 pt-4">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[14px] font-semibold text-white/80">
            <span>
              Fotos verwalten
              <span className="mt-0.5 block text-[12px] font-normal text-white/50">Unpassendes Foto? Hier ausblenden oder löschen.</span>
            </span>
            <span className="text-lg text-white/40 transition group-open/manage:rotate-45">+</span>
          </summary>
          <div className="mt-4">
            <VbPhotoGrid eventId={event.id} photos={photos} toggle={setVbPhotoHiddenByCustomer.bind(null, params.token)} remove={deleteVbPhotoByCustomer.bind(null, params.token)} />
            <p className="mt-3 text-xs text-white/40">Ausgeblendete Fotos verschwinden von Galerie und Foto-Wand (spätestens nach einer Minute) und lassen sich wieder einblenden. Der Papierkorb löscht ein Foto endgültig.</p>
          </div>
        </details>
      )}
    </section>
  );

  return (
    <main className="vb vbx pb-24" style={{ ["--a" as string]: VB_GOLD, ["--ink" as string]: "#0d0d0f" }}>
      <VbOpenOnHash />
      <div className="vb-aurora" aria-hidden />
      <Swoosh className="pointer-events-none absolute -right-24 top-0 h-[420px] w-[520px] opacity-60" />

      <header className="relative mx-auto max-w-4xl px-5 pb-6" style={{ paddingTop: "max(1.75rem, calc(env(safe-area-inset-top) + 1rem))" }}>
        <p className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.32em] text-white/55">
          <VbLogo height={26} />
          <span className="h-4 w-px bg-white/20" aria-hidden />
          <span>Dein Bereich</span>
        </p>

        <div className="relative mt-5">
          <VbHeroArt className="pointer-events-none absolute -right-4 -top-7 w-[132px] opacity-95 sm:-top-10 sm:w-[220px]" />
          <div className="relative pr-[112px] sm:pr-[210px]">
            <h1 className="vb-display vb-gold-text text-[2.35rem] font-semibold leading-[1.06] sm:text-5xl">{frameTitle}</h1>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-white/75">
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${status === "Live" ? "bg-emerald-400/15 text-emerald-200" : "vbx-chip"}`}>{status}</span>
              {event.event_date && <span>{fmtDate(event.event_date)}</span>}
            </div>
            {countdown && (
              <p className="mt-3 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3.5 py-1.5 text-[13px] font-semibold text-white">
                <OccasionIcon id="party" className="h-4 w-4 text-[color:var(--vbx-gold)]" />
                {countdown.replace("🎉 ", "")}
              </p>
            )}
          </div>
        </div>
        {!deleted && <VbTwoLinks />}
      </header>

      <div className="relative mx-auto mt-2 max-w-4xl space-y-5 px-4">
        {/* VORHER: alles ist fertig – ausprobieren, freuen, QR-Code bereitlegen */}
        {phase === "vorher" && (
          <>
            <section className={card}>
              <div className="grid items-center gap-6 sm:grid-cols-[190px_1fr]">
                <VbFramePreview className="mx-auto w-[160px] sm:w-full" template={t.id} text={frameTitle} subtext={event.frame_subtext ?? ""} accent={event.accent_color} logoUrl={event.logo_path ? url.get(event.logo_path) ?? null : null} />
                <div className="text-center sm:text-left">
                  <p className="vbx-eyebrow text-[11px] font-semibold uppercase tracking-[0.26em]">Alles bereit ✨</p>
                  <h2 className="vb-display mt-1.5 text-[1.6rem] font-semibold leading-snug text-white">Eure VisionBooth ist fertig eingerichtet</h2>
                  <p className="mt-2 text-[15px] leading-relaxed text-white/70">Design und Spiele haben wir passend zu eurem Anlass vorbereitet. Ihr müsst nichts mehr tun – außer euch zu freuen.</p>
                  <a href={probeUrl} target="_blank" className="vb-btn mt-5 inline-flex items-center gap-2 rounded-full px-6 py-3 text-[15px] font-bold">
                    <OccasionIcon id="camera" className="h-[18px] w-[18px]" /> Jetzt selbst ausprobieren
                  </a>
                  <p className="mt-2 text-xs text-white/45">So erleben es eure Gäste – das Probefoto wird nicht gespeichert.</p>
                </div>
              </div>
            </section>

            <section className={card} aria-label="Bis zum Event">
              <p className="vbx-eyebrow text-[11px] font-semibold uppercase tracking-[0.26em]">Bis zum Event</p>
              <h2 className="vb-display mt-1.5 text-[1.4rem] font-semibold leading-snug text-white">Nur noch eine Sache für euch</h2>
              <ul className="mt-5 space-y-2.5">
                <CheckRow done icon="image" title="Design" sub={`${t.name} · „${frameTitle}“`} href="#design" action="Ändern" />
                <CheckRow done icon="target" title="Spiele" sub={activeGames.length ? activeGames.join(" · ") : "Nur Fotos, ohne Spiele"} href="#spiele" action="Ändern" />
                <CheckRow icon="qr" title="QR-Code für eure Gäste" sub="Ausdrucken und aufstellen – oder den Link vorab per WhatsApp schicken." href={aufstellerUrl} action="Drucken" external />
              </ul>
            </section>
          </>
        )}

        {/* HEUTE: live – QR-Code griffbereit, Zähler, Galerie */}
        {phase === "heute" && (
          <section className={card}>
            <p className="vbx-eyebrow text-[11px] font-semibold uppercase tracking-[0.26em]">Heute ist euer Tag 🎉</p>
            <h2 className="vb-display mt-1.5 text-[1.6rem] font-semibold leading-snug text-white">Eure VisionBooth ist live</h2>
            <p className="mt-2 text-[15px] leading-relaxed text-white/70">Gäste scannen den QR-Code und legen los. Alle geteilten Fotos landen sofort in eurer Galerie.</p>
            {stats}
            <div className="mt-6 grid items-center gap-5 sm:grid-cols-[170px_1fr]">
              <div className="vbx-keep-light mx-auto w-40 rounded-2xl p-3" dangerouslySetInnerHTML={{ __html: qrSvg }} />
              <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
                {event.gallery_enabled && (
                  <a href={galleryUrl} target="_blank" className="vb-btn inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold">
                    <OccasionIcon id="image" className="h-[18px] w-[18px]" /> Galerie ansehen
                  </a>
                )}
                {event.wall_enabled && (
                  <a href={`/vb/${event.slug}/wall`} target="_blank" className="vbx-chip inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold">
                    <OccasionIcon id="tv" className="h-[18px] w-[18px] text-[color:var(--vbx-gold)]" /> Foto-Wand
                  </a>
                )}
                <a href={aufstellerUrl} target="_blank" className="vbx-chip inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold">
                  <OccasionIcon id="qr" className="h-[18px] w-[18px] text-[color:var(--vbx-gold)]" /> QR-Aufsteller
                </a>
              </div>
            </div>
          </section>
        )}

        {/* DANACH: die Fotos stehen im Mittelpunkt */}
        {phase === "danach" && (
          <section className={card}>
            <p className="vbx-eyebrow text-[11px] font-semibold uppercase tracking-[0.26em]">{deleted ? "Abgeschlossen" : "Danke für eure Feier 💛"}</p>
            <h2 className="vb-display mt-1.5 text-[1.6rem] font-semibold leading-snug text-white">
              {deleted ? "Die Fotos wurden gelöscht" : (photoTotal ?? 0) === 0 ? "Eure Feier ist vorbei" : `${photoTotal} ${photoTotal === 1 ? "Foto" : "Fotos"} von ${guestCount} ${guestCount === 1 ? "Gast" : "Gästen"}`}
            </h2>
            {deleted ? (
              <p className="mt-2 text-sm text-white/60">Aus Datenschutzgründen wurden alle Fotos am {fmtDate(event.photos_deleted_at!)} gelöscht. Danke, dass ihr VisionBooth genutzt habt!</p>
            ) : (
              <>
                {stats}
                <div className="mt-6 flex flex-wrap gap-2">
                  <a href={galleryUrl} target="_blank" className="vb-btn inline-flex items-center gap-2 rounded-full px-6 py-3 text-[15px] font-bold">
                    <OccasionIcon id="image" className="h-[18px] w-[18px]" /> Alle Fotos ansehen &amp; herunterladen
                  </a>
                  {(greetTotal ?? 0) > 0 && (
                    <a href={`/vb/verwalten/${params.token}/gaestebuch`} target="_blank" className="vbx-chip inline-flex items-center gap-2 rounded-full px-4 py-3 text-sm font-semibold">
                      <OccasionIcon id="heart" className="h-[18px] w-[18px] text-[color:var(--vbx-gold)]" /> Gästebuch öffnen
                    </a>
                  )}
                </div>
                {event.gallery_enabled && (
                  <div className="mt-5">
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-white/45">Galerie-Link für eure Gäste – z. B. per WhatsApp</p>
                    <CopyField value={galleryUrl} />
                  </div>
                )}
                {stillOpen && event.closes_at && <p className="mt-4 text-sm text-white/65">Eure Gäste können noch bis {fmtDate(event.closes_at)} Fotos hinzufügen.</p>}
                <p className="mt-4 rounded-2xl border border-[rgba(220,181,106,0.25)] bg-[rgba(220,181,106,0.08)] px-4 py-3 text-sm leading-relaxed text-white/80">
                  Aus Datenschutzgründen werden alle Fotos am <strong className="text-white">{fmtDate(vbDeleteAfter(event))}</strong> automatisch gelöscht – ladet sie bis dahin über „Alle Fotos ansehen &amp; herunterladen“ als ZIP herunter.
                </p>
              </>
            )}
          </section>
        )}

        {phase !== "vorher" && !deleted && photosCard}

        {phase !== "vorher" && !deleted && boardCard}

        {/* Anpassen – eingeklappt, damit nichts überfordert */}
        {!deleted && phase !== "danach" && (
          <div className="space-y-3 pt-2">
            <p className="px-2 text-[11px] font-semibold uppercase tracking-[0.24em] text-white/45">Anpassen – nur wenn ihr möchtet</p>
            <Fold id="design" icon="image" title="Design & Text" sub={`Aktuell: ${t.name}`}>
              <VbCustomerDesignForm
                action={updateVbDesign.bind(null, params.token)}
                initial={{
                  template: t.id,
                  frameText: event.frame_text ?? event.title,
                  subtext: event.frame_subtext ?? "",
                  accent: event.accent_color,
                  logoUrl: event.logo_path ? url.get(event.logo_path) ?? null : null,
                  formats: event.formats ?? ["einzel"],
                  galleryEnabled: event.gallery_enabled,
                  guestUploads: event.guest_uploads !== false,
                  wallEnabled: event.wall_enabled,
                  occasion: event.occasion,
                }}
              />
            </Fold>
            <Fold id="spiele" icon="target" title="Spiele" sub={activeGames.length ? `An: ${activeGames.join(" · ")}` : "Missionen, Glücksrad & Co."}>
              {games}
            </Fold>
            <Fold id="teilen" icon="link" title="QR-Code & Links" sub="Aufsteller drucken, Link teilen, Foto-Wand">
              {share}
            </Fold>
          </div>
        )}

        {!deleted && phase !== "danach" && <VbAppBar token={params.token} />}

        <p className="px-2 pt-2 text-center text-xs leading-relaxed text-white/40">
          Fragen? {LANDLORD.phone} (auch WhatsApp) · {LANDLORD.email}
          <br />
          Bitte gebt diesen Link nicht weiter – damit lässt sich eure VisionBooth bearbeiten.
        </p>
      </div>
    </main>
  );
}

/** Eine Zeile der Checkliste „Bis zum Event“ – erledigt (Haken) oder noch zu tun (gold hervorgehoben). */
function CheckRow({ done = false, icon, title, sub, href, action, external = false }: { done?: boolean; icon: LineIconName; title: string; sub: string; href: string; action: string; external?: boolean }) {
  return (
    <li>
      <a href={href} target={external ? "_blank" : undefined} className={`vbx-row flex items-center gap-4 rounded-2xl px-4 py-3.5 ${done ? "" : "border-[color:var(--vbx-gold)]/50 bg-[rgba(220,181,106,0.07)]"}`}>
        <span className="vbx-tile relative flex h-11 w-11 flex-none items-center justify-center rounded-2xl">
          <OccasionIcon id={icon} className="h-5 w-5" />
          {done && <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-400 text-[11px] font-bold text-emerald-950">✓</span>}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-white">{title}</span>
          <span className="line-clamp-2 block text-[13px] leading-snug text-white/55">{sub}</span>
        </span>
        <span className={`flex-none rounded-full px-3 py-1.5 text-xs font-semibold ${done ? "vbx-chip" : "vbx-badge"}`}>{action}</span>
      </a>
    </li>
  );
}

/** Eingeklappter Bereich zum Anpassen (öffnet sich auch über #id-Links). */
function Fold({ id, icon, title, sub, children }: { id: string; icon: LineIconName; title: string; sub: string; children: React.ReactNode }) {
  return (
    <details id={id} className="group/fold vbx-card scroll-mt-6 px-5 py-4 sm:px-7">
      <summary className="flex cursor-pointer list-none items-center gap-4 py-1">
        <span className="vbx-tile flex h-11 w-11 flex-none items-center justify-center rounded-2xl">
          <OccasionIcon id={icon} className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-white">{title}</span>
          <span className="block truncate text-[13px] text-white/55">{sub}</span>
        </span>
        <span className="text-2xl text-white/40 transition group-open/fold:rotate-45">+</span>
      </summary>
      <div className="mt-5 pb-2">{children}</div>
    </details>
  );
}

const VB_GOLD = "#c9a04e";

/** Feiner goldener Lichtschwung (Deko). */
function Swoosh({ className = "", small = false }: { className?: string; small?: boolean }) {
  return small ? (
    <svg viewBox="0 0 80 24" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="vbs-s" x1="0" x2="1">
          <stop offset="0" stopColor="#dcb56a" stopOpacity="0" />
          <stop offset=".6" stopColor="#f0d595" />
          <stop offset="1" stopColor="#dcb56a" stopOpacity=".2" />
        </linearGradient>
      </defs>
      <path d="M2 20C24 20 44 6 78 4" stroke="url(#vbs-s)" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <path d="M14 22C34 21 52 12 76 10" stroke="url(#vbs-s)" strokeWidth="1" fill="none" strokeLinecap="round" opacity=".6" />
    </svg>
  ) : (
    <svg viewBox="0 0 520 420" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="vbs-l" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#dcb56a" stopOpacity="0" />
          <stop offset=".55" stopColor="#e8c47a" stopOpacity=".55" />
          <stop offset="1" stopColor="#dcb56a" stopOpacity="0" />
        </linearGradient>
        <filter id="vbs-blur"><feGaussianBlur stdDeviation="1.2" /></filter>
      </defs>
      <path d="M40 400C180 330 300 210 500 20" stroke="url(#vbs-l)" strokeWidth="2" fill="none" filter="url(#vbs-blur)" />
      <path d="M110 410C240 340 340 240 520 80" stroke="url(#vbs-l)" strokeWidth="1.2" fill="none" opacity=".6" />
    </svg>
  );
}

async function tipCounts(eventId: string) {
  // Zählen in der Datenbank statt Zeilen laden (Supabase liefert sonst höchstens 1.000)
  const n = async (c: "a" | "b") => (await createAdminClient().from("vb_tips").select("guest_key", { count: "exact", head: true }).eq("event_id", eventId).eq("choice", c)).count ?? 0;
  return { a: await n("a"), b: await n("b") };
}
