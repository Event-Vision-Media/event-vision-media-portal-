// Google Ads Conversion-Tracking für visionbooth.de (nur mit Einwilligung im Cookie-Hinweis).
// Gleiches Google-Ads-Konto wie fotobox-essen.com. Werte aus Google Ads → Ziele → Conversions:
// send_to „AW-…/LABEL“ → id = „AW-…“, purchase = LABEL der Conversion-Aktion „VisionBooth Kauf“.
// Solange purchase leer ist, ist alles aus: kein Hinweis, kein Google-Tag.
export const VB_ADS = { id: "AW-18120275904", purchase: "jWJBCLS22sodEMDvtcBD" };
export const vbAdsActive = () => Boolean(VB_ADS.id && VB_ADS.purchase);
