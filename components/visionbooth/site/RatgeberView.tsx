import Link from "next/link";
import type { Metadata } from "next";
import { VbConsent, VbConsentLink } from "@/components/visionbooth/site/VbConsent";
import { VbLogo } from "@/components/visionbooth/VbLogo";
import { LANDLORD } from "@/lib/contract";
import { ANLASS_PAGES } from "./anlass-pages";
import { RATGEBER, RATGEBER_ORDER, ratgeberUrl, type RatgeberArticle, type RatgeberBlock } from "./ratgeber";
import { VbVisit } from "./vbTrack";

const OG_IMAGE = { url: "https://visionbooth.de/vb/og-bild", width: 1200, height: 630, alt: "VisionBooth – die digitale Fotobox fürs Handy" };

// Bestimmte Begriffe im Fließtext automatisch verlinken (interne Verlinkung, ohne Markdown im Datenfile)
const AUTO_LINKS: [string, string][] = [
  ["fotobox-essen.com", "https://fotobox-essen.com/"],
  ["Datenschutzerklärung", "/vb/datenschutz"],
];
function Rich({ text }: { text: string }) {
  const hit = AUTO_LINKS.find(([w]) => text.includes(w));
  if (!hit) return <>{text}</>;
  const [word, href] = hit;
  const [before, ...rest] = text.split(word);
  return (
    <>
      {before}
      <a href={href} className="font-semibold text-white underline decoration-[color:var(--a)] underline-offset-4">{word}</a>
      <Rich text={rest.join(word)} />
    </>
  );
}

function Block({ b }: { b: RatgeberBlock }) {
  if (typeof b === "string") return <p className="mt-3"><Rich text={b} /></p>;
  if ("ul" in b)
    return (
      <ul className="mt-3 space-y-2">
        {b.ul.map((li) => (
          <li key={li} className="flex gap-3">
            <span className="mt-[0.55em] h-1.5 w-1.5 shrink-0 rounded-full bg-[color:var(--a)]" aria-hidden />
            <span><Rich text={li} /></span>
          </li>
        ))}
      </ul>
    );
  return <p className="vb-glass mt-5 rounded-2xl px-5 py-4 text-white/85"><Rich text={b.tip} /></p>;
}

function Nav() {
  return (
    <nav className="relative z-20 mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
      <Link href="/" aria-label="VisionBooth Startseite">
        <VbLogo height={40} />
      </Link>
      <div className="flex items-center gap-2">
        <a href="/vb/demo" className="hidden rounded-full px-4 py-2 text-sm font-semibold text-white/80 hover:text-white sm:inline-block">
          Live-Demo
        </a>
        <Link href="/vb/buchen" className="vb-btn rounded-full px-5 py-2.5 text-sm font-bold">
          Jetzt buchen
        </Link>
      </div>
    </nav>
  );
}

function Footer() {
  return (
    <footer className="relative border-t border-white/10 px-5 py-8 text-center text-[13px] text-white/45">
      <VbLogo variant="logo" height={88} className="mx-auto mb-4 opacity-90" />
      <p>VisionBooth ist ein Angebot von Event Vision Media · {LANDLORD.phone} · {LANDLORD.email}</p>
      <RatgeberLinks className="mt-3" />
      <p className="mt-2 space-x-4">
        <a href="/vb/impressum" className="hover:text-white">Impressum</a>
        <a href="/vb/datenschutz" className="hover:text-white">Datenschutz</a>
        <a href="/vb/agb" className="hover:text-white">AGB</a>
        <a href="/vb/widerruf" className="hover:text-white">Widerruf</a>
        <VbConsentLink className="hover:text-white" />
      </p>
    </footer>
  );
}

/** Kleine Linkzeile zu allen Ratgeber-Artikeln – für die Fußzeilen (interne Verlinkung). */
export function RatgeberLinks({ className = "" }: { className?: string }) {
  return (
    <p className={`mx-auto max-w-3xl leading-relaxed ${className}`}>
      <a href="/ratgeber" className="font-semibold hover:text-white">Ratgeber:</a>{" "}
      {RATGEBER_ORDER.map((s, i) => (
        <span key={s}>
          {i > 0 && " · "}
          <a href={`/ratgeber/${s}`} className="hover:text-white">{RATGEBER[s].short}</a>
        </span>
      ))}
    </p>
  );
}

function CtaBox() {
  return (
    <div className="vb-glass mt-12 rounded-[28px] px-6 py-9 text-center">
      <p className="vb-display text-2xl font-semibold sm:text-3xl">
        Selbst <span className="vb-gold-text">ausprobieren</span>?
      </p>
      <p className="mx-auto mt-2 max-w-md text-white/65">Testet die VisionBooth direkt am Handy – kostenlos und ohne Anmeldung. Gebucht ist sie in zwei Minuten, ab 79 €.</p>
      <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
        <a href="/vb/demo" className="vb-btn rounded-full px-7 py-3.5 text-[16px] font-bold">Live-Demo testen</a>
        <Link href="/" className="text-sm font-semibold text-white/70 underline underline-offset-4">Pakete &amp; Preise ansehen</Link>
      </div>
    </div>
  );
}

function articleJsonLd(a: RatgeberArticle) {
  const url = ratgeberUrl(a.slug);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "VisionBooth", item: "https://visionbooth.de/" },
          { "@type": "ListItem", position: 2, name: "Ratgeber", item: ratgeberUrl() },
          { "@type": "ListItem", position: 3, name: a.short, item: url },
        ],
      },
      {
        "@type": "Article",
        headline: a.h1,
        description: a.seoDesc,
        url,
        mainEntityOfPage: url,
        image: OG_IMAGE.url,
        datePublished: "2026-12-13",
        dateModified: a.updated,
        inLanguage: "de-DE",
        author: { "@type": "Organization", name: "VisionBooth", url: "https://visionbooth.de/" },
        publisher: { "@id": "https://visionbooth.de/#org" },
      },
      {
        "@type": "FAQPage",
        mainEntity: a.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
      },
    ],
  };
}

/** Ein Ratgeber-Artikel (visionbooth.de/ratgeber/<slug>). */
export function RatgeberView({ article: a }: { article: RatgeberArticle }) {
  const others = RATGEBER_ORDER.filter((s) => s !== a.slug).map((s) => RATGEBER[s]);
  const anlass = a.anlass ? ANLASS_PAGES[a.anlass] : null;
  return (
    <main className="vb" style={{ ["--a" as string]: "#c4933f" }}>
      <VbVisit />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(articleJsonLd(a)) }} />
      <div className="vb-aurora" aria-hidden />
      <Nav />

      <article className="relative mx-auto max-w-2xl px-5 pb-16 pt-4">
        <p className="text-[13px] text-white/45">
          <Link href="/" className="hover:text-white">VisionBooth</Link> › <Link href="/ratgeber" className="hover:text-white">Ratgeber</Link>
        </p>
        <h1 className="vb-display mt-4 hyphens-auto break-words text-[2.1rem] font-semibold leading-[1.12] sm:text-5xl">{a.h1}</h1>
        <p className="mt-3 text-[13px] text-white/40">
          Aktualisiert am {new Date(a.updated + "T12:00:00").toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" })}
        </p>
        <p className="mt-6 text-[18px] leading-relaxed text-white/80">{a.lead}</p>

        <div className="mt-6 text-[16px] leading-relaxed text-white/72">
          {a.sections.map((s) => (
            <section key={s.h2} className="mt-10">
              <h2 className="vb-display text-2xl font-semibold text-white sm:text-[1.7rem]">{s.h2}</h2>
              {s.blocks.map((b, i) => <Block key={i} b={b} />)}
            </section>
          ))}
        </div>

        <CtaBox />

        <section className="mt-14">
          <h2 className="vb-display text-2xl font-semibold sm:text-[1.7rem]">Häufige Fragen</h2>
          <div className="mt-5 space-y-3">
            {a.faq.map((f) => (
              <details key={f.q} className="vb-glass group rounded-2xl px-5 py-4">
                <summary className="cursor-pointer list-none font-semibold text-white">
                  {f.q}
                  <span className="float-right text-white/40 transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-2 text-[15px] leading-relaxed text-white/70">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="mt-14">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-white/45">Weiterlesen</p>
          <div className="mt-4 grid gap-3">
            {anlass && (
              <Link href={`/${anlass.slug}`} className="vb-glass rounded-2xl px-5 py-4 text-[15px] font-semibold hover:text-white">
                Digitale Fotobox {anlass.slug === "hochzeit" ? "für die " : "für "}{anlass.name} →
              </Link>
            )}
            {others.map((o) => (
              <Link key={o.slug} href={`/ratgeber/${o.slug}`} className="vb-glass rounded-2xl px-5 py-4 text-[15px] font-semibold hover:text-white">
                {o.h1} →
              </Link>
            ))}
          </div>
        </section>
      </article>

      <Footer />
      <VbConsent />
    </main>
  );
}

/** Übersicht aller Artikel (visionbooth.de/ratgeber). */
export function RatgeberIndexView() {
  return (
    <main className="vb" style={{ ["--a" as string]: "#c4933f" }}>
      <VbVisit />
      <div className="vb-aurora" aria-hidden />
      <Nav />
      <section className="relative mx-auto max-w-3xl px-5 pb-16 pt-6">
        <h1 className="vb-display text-center text-[2.4rem] font-semibold leading-[1.08] sm:text-6xl">
          Ratgeber <span className="vb-gold-text">Fotobox</span>
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-center text-[17px] leading-relaxed text-white/70">
          Ehrliche Antworten rund um Fotobox, Gästefotos und digitale Alternativen – von uns, einem Fotobox-Verleih aus dem Ruhrgebiet.
        </p>
        <div className="mt-10 grid gap-4">
          {RATGEBER_ORDER.map((s) => {
            const a = RATGEBER[s];
            return (
              <Link key={s} href={`/ratgeber/${s}`} className="vb-glass block rounded-3xl px-6 py-6 hover:text-white">
                <h2 className="vb-display text-xl font-semibold sm:text-2xl">{a.h1}</h2>
                <p className="mt-2 text-[15px] leading-relaxed text-white/65">{a.seoDesc}</p>
                <span className="mt-3 inline-block text-sm font-semibold text-[color:var(--a)]">Weiterlesen →</span>
              </Link>
            );
          })}
        </div>
        <CtaBox />
      </section>
      <Footer />
      <VbConsent />
    </main>
  );
}

export function ratgeberMetadata(a?: RatgeberArticle): Metadata {
  const url = ratgeberUrl(a?.slug);
  const title = a ? a.seoTitle : "Fotobox-Ratgeber: Tipps & ehrliche Vergleiche | VisionBooth";
  const description = a
    ? a.seoDesc
    : "Ehrliche Tipps rund um Fotobox, Hochzeitsfotos der Gäste und digitale Fotobox-Alternativen – vom Fotobox-Verleih Event Vision Media.";
  return {
    metadataBase: new URL("https://visionbooth.de"),
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: a ? "article" : "website", url, siteName: "VisionBooth", locale: "de_DE", title, description, images: [OG_IMAGE] },
    twitter: { card: "summary_large_image", title, description, images: [OG_IMAGE.url] },
  };
}
