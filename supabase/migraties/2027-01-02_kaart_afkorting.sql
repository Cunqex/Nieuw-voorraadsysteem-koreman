-- Afkorting van de leverancier (3 letters) die op de kaarten voor het leveranciersnummer komt, bv. RAJ1016-60424.
alter table public.leveranciers add column if not exists kaart_afkorting text;
