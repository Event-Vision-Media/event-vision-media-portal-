-- Versand (z. B. Audiogästebuch): Sendungsnummer, Versanddienst, versendet am, zurück erhalten am.
alter table public.bookings
  add column if not exists shipping_carrier text,
  add column if not exists shipping_tracking text,
  add column if not exists shipped_at timestamptz,
  add column if not exists returned_at timestamptz;
