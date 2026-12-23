/** Werbetext für VisionBooth als Zusatz zur Buchung – gleich in Kundenportal und Erinnerungsmail. */
export const vbPitchTitle = (sie: boolean) => (sie ? "Alle Fotos Ihrer Gäste an einem Ort" : "Alle Fotos eurer Gäste an einem Ort");

export const vbPitchText = (sie: boolean) =>
  sie
    ? "QR-Code auf die Tische stellen, Gäste scannen und teilen ihre Fotos in Ihrer Galerie. Dazu Ihr Rahmen und KI-Verwandlungen."
    : "QR-Code auf die Tische stellen, Gäste scannen und teilen ihre Fotos in eurer Galerie. Dazu euer Rahmen und lustige KI-Verwandlungen.";
