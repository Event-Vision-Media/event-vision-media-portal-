-- Foto-Spiel: Glücksrad mit Foto-Aufgaben für Fotobox/Fotospiegel, erreichbar per QR-Code (/f/<token>).
-- Ersetzt die Kartenbox – weiterhin als Extra „Foto-Spiel“ (15 €) buchbar.
create table if not exists public.photo_games (
  booking_id uuid primary key references public.bookings(id) on delete cascade,
  token text not null unique,
  occasion text not null default 'party' check (occasion in ('hochzeit', 'geburtstag', 'firma', 'party')),
  names text,
  -- Runder Geburtstag (z. B. 50) für Titel und Aufgaben
  age smallint check (age is null or (age between 1 and 120)),
  custom_tasks jsonb not null default '[]'::jsonb,
  -- Vom Admin ohne Aufpreis freigeschaltet (z. B. Kulanz)
  admin_enabled boolean not null default false,
  spins integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.photo_games enable row level security;

-- Extra im Portal (Event Highlights) – bisher Kartenbox, jetzt digital
insert into public.extras (name, category, description, price, has_variants, is_active, sort_order)
select 'Foto-Spiel', 'Exclusive Extras',
  'Eure Gäste scannen neben der Fotobox einen QR-Code, drehen am Glücksrad und bekommen eine witzige Foto-Aufgabe – passend zu eurem Anlass, mit euren Namen und auf Wunsch mit eigenen Aufgaben. Den Aufsteller mit QR-Code druckt ihr im Portal aus.',
  15, false, true, 44
where not exists (select 1 from public.extras where name = 'Foto-Spiel');

update public.extras
set description = 'Eure Gäste scannen neben der Fotobox einen QR-Code, drehen am Glücksrad und bekommen eine witzige Foto-Aufgabe – passend zu eurem Anlass, mit euren Namen und auf Wunsch mit eigenen Aufgaben. Den Aufsteller mit QR-Code druckt ihr im Portal aus.'
where name = 'Foto-Spiel';
