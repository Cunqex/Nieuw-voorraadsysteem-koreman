-- Kasboek: factuurnummer van een ingelezen inkomende factuur (handig voor de accountant en om de betaling op de bank terug te vinden).
alter table public.kasboek_posten add column if not exists factuurnummer text;
