-- WLAN der Location (Netzwerkname & Passwort) für den Foto-Download per QR-Code – vom Kunden im Portal eingetragen.
alter table public.bookings
  add column if not exists wifi_info text;
