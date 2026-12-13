// Ratgeber-Artikel von visionbooth.de (SEO): je Artikel genau eine Suchfrage, ehrlich beantwortet.
// Neue Seite = Eintrag hier (+ RATGEBER_ORDER). Adresse, Sitemap und Verlinkung entstehen automatisch.

export type RatgeberBlock = string | { ul: string[] } | { tip: string };

export interface RatgeberArticle {
  slug: string;
  /** Kurztitel für Links und Übersicht */
  short: string;
  seoTitle: string;
  seoDesc: string;
  h1: string;
  lead: string;
  sections: { h2: string; blocks: RatgeberBlock[] }[];
  faq: { q: string; a: string }[];
  /** Passende Anlass-Seite für den Abschluss-Link */
  anlass?: "hochzeit" | "geburtstag" | "firmenfeier" | "kindergeburtstag";
  /** Stand (YYYY-MM-DD) – für Google („dateModified“) */
  updated: string;
}

export const RATGEBER: Record<string, RatgeberArticle> = {
  "hochzeitsfotos-gaeste-sammeln": {
    slug: "hochzeitsfotos-gaeste-sammeln",
    short: "Hochzeitsfotos der Gäste sammeln",
    seoTitle: "Hochzeitsfotos der Gäste sammeln – 5 Wege | VisionBooth",
    seoDesc:
      "WhatsApp-Gruppe, geteiltes Album, Einwegkamera oder QR-Code? So sammelt ihr die Fotos eurer Hochzeitsgäste am einfachsten – mit Vor- und Nachteilen und Tipps für den Tag.",
    h1: "Hochzeitsfotos der Gäste sammeln: So klappt's wirklich",
    lead:
      "Eure Gäste machen an einem Hochzeitstag hunderte Fotos – nur landen die meisten nie bei euch. Hier sind die gängigen Wege, die Bilder einzusammeln, ehrlich verglichen. Plus ein paar Tipps, damit am Ende wirklich alle mitmachen.",
    updated: "2026-12-13",
    anlass: "hochzeit",
    sections: [
      {
        h2: "Warum die Gästefotos so oft verloren gehen",
        blocks: [
          "Der Fotograf hält die großen Momente fest. Die lustigen, spontanen Bilder vom Tisch, von der Tanzfläche oder vom Sektempfang entstehen aber auf den Handys eurer Gäste. Und genau dort bleiben sie meistens: Nach der Feier hat niemand mehr Zeit, Fotos herauszusuchen und zu verschicken.",
          "Deshalb lohnt es sich, schon vor der Hochzeit festzulegen, wie die Fotos zu euch kommen – und es den Gästen so einfach wie möglich zu machen.",
        ],
      },
      {
        h2: "1. WhatsApp-Gruppe",
        blocks: [
          "Der Klassiker: eine Gruppe für alle Gäste, in die jeder seine Bilder schickt.",
          { ul: ["Vorteil: Fast jeder hat WhatsApp, keine Einrichtung nötig.", "Nachteil: Die Bilder werden verkleinert, die Gruppe wird schnell unübersichtlich, und alle Gäste sehen gegenseitig ihre Telefonnummern.", "Nachteil: Am Ende müsst ihr jedes Foto einzeln speichern."] },
        ],
      },
      {
        h2: "2. Geteiltes Album (Google Fotos, iCloud)",
        blocks: [
          "Ein gemeinsames Online-Album, in das Gäste ihre Bilder hochladen.",
          { ul: ["Vorteil: Gute Bildqualität, alles an einem Ort.", "Nachteil: Je nach Dienst brauchen Gäste ein passendes Konto oder Gerät – iCloud-Alben funktionieren zum Beispiel am besten mit Apple-Geräten.", "Nachteil: Viele Gäste vergessen das Hochladen nach der Feier."] },
        ],
      },
      {
        h2: "3. Einwegkameras auf den Tischen",
        blocks: [
          "Romantisch und ein schöner Hingucker – aber auch der aufwändigste Weg.",
          { ul: ["Vorteil: Echter Retro-Charme, auch Gäste ohne Smartphone machen mit.", "Nachteil: Kameras und Entwicklung kosten pro Tisch schnell 15–25 €, und ihr seht die Fotos erst Wochen später.", "Nachteil: Viele Bilder sind unscharf oder zu dunkel – nachfotografieren geht nicht."] },
        ],
      },
      {
        h2: "4. Klassische Fotobox",
        blocks: [
          "Eine Fotobox mit Drucker ist ein echtes Highlight und liefert sofort Ausdrucke für die Gäste.",
          { ul: ["Vorteil: Sofortbilder zum Mitnehmen, hohe Qualität, großer Spaßfaktor.", "Nachteil: Sie steht an einem Platz – Fotos vom Essen oder vom Sektempfang entstehen dort nicht.", "Nachteil: Eine Miet-Fotobox kostet je nach Anbieter und Region meist mehrere hundert Euro."] },
        ],
      },
      {
        h2: "5. Digitale Fotobox per QR-Code",
        blocks: [
          "Bei einer digitalen Fotobox wie VisionBooth stellt ihr QR-Codes auf die Tische. Gäste scannen den Code, fotografieren direkt im Browser – ohne App – und jedes Foto landet sofort in eurer gemeinsamen Galerie. Auf Wunsch bekommt jedes Bild euren Rahmen mit Namen und Datum.",
          { ul: ["Vorteil: Fotos entstehen überall auf der Feier und kommen automatisch bei euch an.", "Vorteil: Keine App, kein Konto – funktioniert auf iPhone und Android.", "Vorteil: Alle Bilder am Ende mit einem Klick als ZIP herunterladen.", "Nachteil: Es gibt keine Ausdrucke vor Ort, und in der Location braucht es mobiles Internet oder WLAN."] },
          { tip: "Unser Tipp: Eine digitale Fotobox und eine klassische Fotobox schließen sich nicht aus. Viele Paare kombinieren beides – die Box für Ausdrucke, den QR-Code für alle Momente dazwischen." },
        ],
      },
      {
        h2: "So machen wirklich alle Gäste mit",
        blocks: [
          {
            ul: [
              "QR-Codes gut sichtbar platzieren: auf jedem Tisch, an der Bar und beim Sektempfang.",
              "Einmal ansagen: Ein kurzer Satz vom Trauzeugen oder DJ wirkt Wunder.",
              "Kleine Aufgaben stellen: „Selfie mit dem Brautpaar“ oder „Foto mit jemandem, den du heute kennengelernt hast“ bringen auch Fotomuffel zum Mitmachen.",
              "Fotos live zeigen: Eine Foto-Wand auf Beamer oder TV motiviert enorm, weil jeder sein Bild sehen will.",
              "Frist nennen: „Bis Sonntag alles hochladen“ – sonst geraten die Fotos schnell in Vergessenheit.",
            ],
          },
        ],
      },
    ],
    faq: [
      { q: "Wie bekomme ich die Fotos meiner Hochzeitsgäste in voller Qualität?", a: "WhatsApp verkleinert Bilder. Besser sind ein geteiltes Album oder eine digitale Fotobox per QR-Code, bei der die Fotos direkt in eine gemeinsame Galerie hochgeladen werden." },
      { q: "Brauchen die Gäste eine App, um Fotos per QR-Code hochzuladen?", a: "Bei VisionBooth nicht: Der QR-Code öffnet die Fotobox direkt im Browser des Handys. Es ist weder eine App noch ein Konto nötig." },
      { q: "Was kostet es, die Hochzeitsfotos der Gäste digital zu sammeln?", a: "WhatsApp und geteilte Alben sind kostenlos, aber umständlich. Eine digitale Fotobox mit eigenem Rahmen, Galerie und Foto-Spielen gibt es bei VisionBooth ab 79 € als Einmalzahlung." },
    ],
  },

  "digitale-fotobox-oder-fotobox-mieten": {
    slug: "digitale-fotobox-oder-fotobox-mieten",
    short: "Digitale Fotobox oder Fotobox mieten?",
    seoTitle: "Digitale Fotobox oder Fotobox mieten? Vergleich | VisionBooth",
    seoDesc:
      "Klassische Fotobox mit Drucker oder digitale Fotobox fürs Handy? Kosten, Vor- und Nachteile im ehrlichen Vergleich – und wann sich welche Lösung für eure Feier lohnt.",
    h1: "Digitale Fotobox oder Fotobox mieten? Der ehrliche Vergleich",
    lead:
      "Wir vermieten selbst klassische Fotoboxen und Fotospiegel – und haben mit VisionBooth eine digitale Fotobox entwickelt. Deshalb können wir ehrlich sagen, wann welche Lösung besser passt.",
    updated: "2026-12-13",
    sections: [
      {
        h2: "Der Unterschied in einem Satz",
        blocks: [
          "Eine klassische Fotobox ist ein Gerät mit Kamera, Bildschirm und meist einem Drucker, das an einem festen Platz auf eurer Feier steht. Eine digitale Fotobox ist eine Web-App: Eure Gäste fotografieren mit dem eigenen Handy, und alle Bilder landen in einer gemeinsamen Online-Galerie.",
        ],
      },
      {
        h2: "Kosten im Überblick",
        blocks: [
          { ul: ["Klassische Fotobox mieten: je nach Anbieter, Region und Ausstattung meist zwischen 250 und 500 € – oft zuzüglich Lieferung, Aufbau oder Druckmaterial.", "Digitale Fotobox (VisionBooth): ab 79 €, mit KI-Bildern ab 129 € – als Einmalzahlung, ohne Lieferung und ohne Abo."] },
          "Der Preisunterschied hat einen Grund: Bei der klassischen Fotobox bezahlt ihr Gerät, Drucker, Papier, Transport und Aufbau mit. Bei der digitalen Fotobox fällt das alles weg.",
        ],
      },
      {
        h2: "Wann eine klassische Fotobox besser ist",
        blocks: [
          { ul: ["Ihr wollt Sofortausdrucke, die Gäste mitnehmen oder ins Gästebuch kleben.", "Viele Gäste haben kein Smartphone oder fotografieren ungern mit dem Handy, zum Beispiel ältere Verwandte.", "Ihr wünscht euch einen echten Hingucker mit Requisiten, der die Leute anzieht.", "In der Location gibt es weder Mobilfunk noch WLAN."] },
        ],
      },
      {
        h2: "Wann eine digitale Fotobox besser ist",
        blocks: [
          { ul: ["Das Budget ist knapp, ihr wollt aber trotzdem Fotobox-Spaß.", "Ihr möchtet Fotos von der ganzen Feier – vom Sektempfang bis zur Tanzfläche, nicht nur von einem Platz.", "Die Feier ist weit weg vom nächsten Fotobox-Verleih oder es gibt keinen Platz für ein Gerät.", "Ihr wollt alle Bilder digital in einer Galerie haben, statt sie später einzusammeln.", "Ihr möchtet Extras wie KI-Verwandlungen, Foto-Aufgaben oder eine Live-Foto-Wand."] },
        ],
      },
      {
        h2: "Unsere ehrliche Empfehlung",
        blocks: [
          "Bei großen Hochzeiten mit vielen Generationen ist die Kombination am schönsten: eine klassische Fotobox oder ein Fotospiegel für Ausdrucke – und die digitale Fotobox für alle Momente dazwischen. Für Geburtstage, Partys und kleinere Feiern reicht die digitale Fotobox oft völlig aus.",
          { tip: "Ihr feiert im Ruhrgebiet? Dann bekommt ihr bei uns beides aus einer Hand: Fotobox und Fotospiegel mieten auf fotobox-essen.com – die VisionBooth gibt es dazu als günstiges Extra." },
        ],
      },
    ],
    faq: [
      { q: "Was ist günstiger: digitale Fotobox oder Fotobox mieten?", a: "Die digitale Fotobox ist deutlich günstiger. VisionBooth gibt es ab 79 €, eine klassische Miet-Fotobox kostet je nach Anbieter meist zwischen 250 und 500 €." },
      { q: "Kann eine digitale Fotobox Fotos ausdrucken?", a: "Nein, Ausdrucke vor Ort gibt es nur mit einer klassischen Fotobox. Dafür können die Gäste ihre Fotos sofort auf dem Handy speichern, und ihr ladet alle Bilder als ZIP herunter." },
      { q: "Kann ich digitale und klassische Fotobox kombinieren?", a: "Ja, das ist sogar ideal: Die Fotobox liefert Ausdrucke, die digitale Fotobox sammelt Fotos von der ganzen Feier in einer Galerie." },
    ],
  },

  "fotobox-app-ohne-download": {
    slug: "fotobox-app-ohne-download",
    short: "Fotobox-App ohne Download",
    seoTitle: "Fotobox-App ohne Download: Virtuelle Fotobox | VisionBooth",
    seoDesc:
      "Eine Fotobox-App, die eure Gäste nicht installieren müssen: Wie eine virtuelle Fotobox im Browser funktioniert, was sie kann und worauf ihr beim Datenschutz achten solltet.",
    h1: "Fotobox-App ohne Download: So funktioniert eine virtuelle Fotobox",
    lead:
      "Niemand lädt auf einer Feier gern eine App herunter. Eine virtuelle Fotobox läuft deshalb direkt im Browser – ein QR-Code genügt. Hier erfahrt ihr, wie das funktioniert und was ihr dafür braucht.",
    updated: "2026-12-13",
    anlass: "geburtstag",
    sections: [
      {
        h2: "Was ist eine virtuelle Fotobox?",
        blocks: [
          "Eine virtuelle (oder digitale) Fotobox ist eine Fotobox ohne Gerät. Statt einer Kamera-Box fotografieren eure Gäste mit ihrem eigenen Smartphone. Die „App“ ist eine Webseite, die sich wie eine App anfühlt: mit Kamera, Rahmen, Effekten und Galerie – aber ohne Installation.",
        ],
      },
      {
        h2: "So funktioniert es Schritt für Schritt",
        blocks: [
          { ul: ["Ihr bucht die Fotobox online und wählt Design, Rahmen-Text und Farben.", "Ihr bekommt einen QR-Code zum Ausdrucken, zum Beispiel als Tischaufsteller.", "Gäste scannen den QR-Code mit der Handykamera – die Fotobox öffnet sich im Browser.", "Foto machen, Rahmen ist automatisch drauf. Wer mag, probiert KI-Stile oder Foto-Aufgaben aus.", "Jedes Foto landet in eurer gemeinsamen Galerie – auf Wunsch live auf einer Foto-Wand."] },
        ],
      },
      {
        h2: "Was ihr braucht",
        blocks: [
          { ul: ["Gäste mit Smartphone – iPhone oder Android, ein aktueller Browser reicht.", "Mobiles Internet oder WLAN in der Location.", "Optional: einen Beamer oder Fernseher für die Live-Foto-Wand."] },
          { tip: "Tipp: Wenn der Handyempfang in eurer Location schwach ist, hängt das WLAN-Passwort direkt neben den QR-Code." },
        ],
      },
      {
        h2: "Warum ohne Download besser ist",
        blocks: [
          "Jeder zusätzliche Schritt kostet Mitmacher. Wenn Gäste erst eine App suchen, installieren und sich anmelden müssen, steigen viele aus. Ein QR-Code, der direkt die Kamera öffnet, ist in Sekunden erledigt – auch für Oma und Opa.",
        ],
      },
      {
        h2: "Datenschutz: Darauf solltet ihr achten",
        blocks: [
          { ul: ["Wo werden die Fotos gespeichert, und wie lange?", "Können Gäste ihre eigenen Fotos wieder löschen?", "Werden Fotos an KI-Dienste weitergegeben – und wenn ja, wann?"] },
          "Bei VisionBooth werden die Fotos nach Ablauf der Speicherfrist automatisch gelöscht – je nach Paket nach 2 bis 6 Monaten. Gäste können eigene Fotos selbst löschen, und bei Kindergeburtstagen ist die KI-Verwandlung bewusst ausgeschaltet. Alle Details stehen in unserer Datenschutzerklärung.",
        ],
      },
    ],
    faq: [
      { q: "Gibt es eine Fotobox-App, die Gäste nicht herunterladen müssen?", a: "Ja. Eine virtuelle Fotobox wie VisionBooth läuft direkt im Browser. Gäste scannen einen QR-Code und können sofort fotografieren – ohne App und ohne Konto." },
      { q: "Funktioniert die virtuelle Fotobox auf iPhone und Android?", a: "Ja, sie funktioniert auf aktuellen iPhones und Android-Handys im normalen Browser." },
      { q: "Was ist der Unterschied zwischen virtueller und digitaler Fotobox?", a: "Meist nichts – beide Begriffe beschreiben eine Fotobox ohne Gerät, bei der Gäste mit dem eigenen Handy fotografieren." },
    ],
  },

  "guenstige-fotobox-alternative": {
    slug: "guenstige-fotobox-alternative",
    short: "Günstige Fotobox-Alternativen",
    seoTitle: "Günstige Fotobox-Alternative: 5 Ideen | VisionBooth",
    seoDesc:
      "Eine Fotobox mieten ist euch zu teuer? Diese günstigen Alternativen bringen trotzdem Foto-Spaß auf eure Hochzeit, euren Geburtstag oder eure Party – mit ungefähren Kosten.",
    h1: "Günstige Fotobox-Alternativen: 5 Ideen für eure Feier",
    lead:
      "Eine gemietete Fotobox ist toll, kostet aber schnell mehrere hundert Euro. Wenn das Budget knapp ist, gibt es gute Alternativen. Hier sind fünf Ideen mit ungefähren Kosten – von selbst gebaut bis digital.",
    updated: "2026-12-13",
    anlass: "geburtstag",
    sections: [
      {
        h2: "1. Selfie-Ecke mit Requisiten",
        blocks: [
          "Ein schöner Hintergrund, ein Ringlicht, ein paar lustige Requisiten – fertig. Gäste fotografieren sich gegenseitig mit dem Handy.",
          { ul: ["Kosten: ca. 30–80 € für Hintergrund, Licht und Requisiten.", "Haken: Die Fotos bleiben auf den Handys der Gäste – ihr müsst sie später einsammeln."] },
        ],
      },
      {
        h2: "2. Tablet mit Fotobox-Funktion",
        blocks: [
          "Ein Tablet auf einem Stativ, mit einer Selfie- oder Fotobox-Anwendung.",
          { ul: ["Kosten: günstig, wenn ihr schon ein Tablet besitzt.", "Haken: Jemand muss es aufbauen, Akku und Diebstahl im Blick behalten, und Bildqualität sowie Licht sind oft mäßig."] },
        ],
      },
      {
        h2: "3. Einwegkameras",
        blocks: [
          { ul: ["Kosten: ca. 15–25 € pro Kamera inklusive Entwicklung.", "Haken: Fotos erst Wochen später, viele unscharf oder zu dunkel. Bei zehn Tischen wird es schnell teurer als gedacht."] },
        ],
      },
      {
        h2: "4. Sofortbildkamera",
        blocks: [
          { ul: ["Kosten: Kamera ab ca. 70 €, dazu rund 1 € pro Bild.", "Haken: Bei vielen Gästen geht der Film schnell aus – und digital habt ihr am Ende nichts."] },
        ],
      },
      {
        h2: "5. Digitale Fotobox per QR-Code",
        blocks: [
          "Die digitale Fotobox verbindet den Spaß einer echten Fotobox mit dem Komfort des Handys: Gäste scannen einen QR-Code, fotografieren mit eurem Rahmen, und alle Fotos landen automatisch in einer gemeinsamen Galerie.",
          { ul: ["Kosten: VisionBooth ab 79 €, mit KI-Bildern ab 129 € – einmalig, ohne Abo.", "Dazu: Foto-Aufgaben mit Bestenliste, Fotostreifen, Live-Foto-Wand und ZIP-Download.", "Haken: Keine Ausdrucke vor Ort, und es braucht Internet in der Location."] },
          { tip: "Unser Fazit: Wenn ihr die Fotos am Ende auch haben wollt, ist die digitale Fotobox die bequemste günstige Alternative – alles andere bedeutet Einsammeln, Entwickeln oder Abtippen." },
        ],
      },
    ],
    faq: [
      { q: "Was ist die günstigste Alternative zur Fotobox?", a: "Am günstigsten ist eine selbst gemachte Selfie-Ecke. Wenn ihr die Fotos aber auch gesammelt haben wollt, ist eine digitale Fotobox wie VisionBooth ab 79 € die bequemste Lösung." },
      { q: "Was kostet eine Fotobox normalerweise?", a: "Eine gemietete Fotobox mit Drucker kostet je nach Anbieter, Region und Ausstattung meist zwischen 250 und 500 €." },
      { q: "Lohnt sich eine digitale Fotobox auch für kleine Feiern?", a: "Ja, gerade dort: Es muss nichts geliefert oder aufgebaut werden, und schon wenige Gäste füllen eine Galerie mit schönen Erinnerungen." },
    ],
  },
};

export const RATGEBER_ORDER = [
  "hochzeitsfotos-gaeste-sammeln",
  "digitale-fotobox-oder-fotobox-mieten",
  "fotobox-app-ohne-download",
  "guenstige-fotobox-alternative",
] as const;

export const ratgeberUrl = (slug?: string) => `https://visionbooth.de/ratgeber${slug ? `/${slug}` : ""}`;
