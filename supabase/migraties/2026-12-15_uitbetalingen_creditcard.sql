-- Uitbetalingen van betaalproviders (Mollie, Stripe/Shopify, Rabo Smart Pay) en creditcard-afrekeningen.
-- Een uitbetaling op de bank = som van klantbetalingen min transactiekosten. De kosten worden als kasboekpost geboekt,
-- zodat ontvangen (bruto) min kosten precies gelijk is aan wat er op de bank binnenkwam. Veilig om opnieuw te draaien.
create table if not exists public.uitbetalingen (
  id             bigint generated always as identity primary key,
  bank_regel_id  bigint unique references public.bank_regels(id) on delete cascade,
  aanbieder      text not null,                      -- Mollie, Shopify (Stripe), Rabo Smart Pay, PayPal
  datum          date not null,
  bruto          numeric(12,2) not null,             -- som van de klantbetalingen
  kosten         numeric(12,2) not null default 0,   -- ingehouden transactiekosten
  netto          numeric(12,2) not null,             -- wat er op de bank binnenkwam
  post_id        bigint references public.kasboek_posten(id) on delete set null,
  aangemaakt_op  timestamptz not null default now()
);
alter table public.uitbetalingen enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'uitbetalingen' and policyname = 'ingelogd_alles') then
    create policy "ingelogd_alles" on public.uitbetalingen for all to authenticated using (true) with check (true);
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then grant all on public.uitbetalingen to service_role; end if;
end $$;
grant select, insert, update, delete on public.uitbetalingen to authenticated;

alter table public.verkoop_betalingen add column if not exists uitbetaling_id bigint references public.uitbetalingen(id) on delete set null;
create index if not exists verkoop_betalingen_uitbetaling on public.verkoop_betalingen (uitbetaling_id);

-- Creditcard: welke uitgaven horen bij welke maandelijkse afschrijving van de bank
alter table public.kasboek_posten    add column if not exists afrekening_regel_id bigint references public.bank_regels(id) on delete set null;
alter table public.inkoop_betalingen add column if not exists afrekening_regel_id bigint references public.bank_regels(id) on delete set null;

-- nieuwe betaalwijze 'online' (webshop: Shopify / Mollie / Stripe)
alter table public.kasboek_posten drop constraint if exists kasboek_posten_betaalwijze_check;
alter table public.kasboek_posten add constraint kasboek_posten_betaalwijze_check check (betaalwijze in ('bank','pin','creditcard','contant','online'));

-- betalingen van website-orders zijn altijd online betaald
create or replace function public.zet_betaalwijze_website() returns trigger language plpgsql set search_path = public as $$
begin
  if new.betaalwijze is null and new.omschrijving = 'Betaald via de website' then new.betaalwijze := 'online'; end if;
  return new;
end $$;
drop trigger if exists verkoop_betalingen_website on public.verkoop_betalingen;
create trigger verkoop_betalingen_website before insert on public.verkoop_betalingen for each row execute function public.zet_betaalwijze_website();
