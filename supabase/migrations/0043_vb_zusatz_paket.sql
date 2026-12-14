-- VisionBooth als Zusatz: „geschenkt“ (addon-gratis) und „steckt als Extra im Buchungspreis“ (addon-buchung) erlauben.
-- Vorher ließ die Prüfung nur privat/business/addon zu – „Geschenkt“ schlug deshalb still fehl.
alter table public.vb_events drop constraint if exists vb_events_package_check;
alter table public.vb_events
  add constraint vb_events_package_check check (package in ('privat', 'business', 'addon', 'addon-gratis', 'addon-buchung'));
