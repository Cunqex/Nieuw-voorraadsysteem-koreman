-- Kwartaaloverzicht voor de accountant: welke soort boeking op welke grootboekrekening komt (aanpasbaar),
-- en welk kwartaal het laatst is klaargezet (voor de herinnering op het dashboard).
alter table public.instellingen add column if not exists grootboek_koppeling jsonb not null default '{}'::jsonb;
alter table public.instellingen add column if not exists grootboek_laatste text;
