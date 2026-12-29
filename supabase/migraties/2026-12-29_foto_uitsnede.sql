-- Uitsnede van de foto op de staalkaart (zoom en positie), zodat alleen het staal te zien is en niet de achtergrond.
alter table public.artikelen add column if not exists foto_uitsnede jsonb;
