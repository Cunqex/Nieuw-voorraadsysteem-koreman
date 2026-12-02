-- Meerdere facturen per verkooporder: eerst een deelfactuur (aanbetaling, bv. 50%), bij levering de eindfactuur voor de rest.
-- Elke factuur heeft een eigen nummer uit dezelfde reeks en verwijst naar dezelfde verkooporder.
-- Veilig om opnieuw te draaien.
create table if not exists public.verkoop_facturen (
  id               bigint generated always as identity primary key,
  verkooporder_id  bigint not null references public.verkooporders(id) on delete cascade,
  factuurnummer    integer not null unique,
  datum            date not null default current_date,
  soort            text not null check (soort in ('deel','eind','volledig')),
  pct              numeric(5,2),          -- bij een deelfactuur: het percentage van het orderbedrag
  bedrag           numeric(12,2),         -- bij een deelfactuur: vast bedrag incl. btw. Leeg bij eind/volledig = de rest van de order
  aangemaakt_op    timestamptz not null default now()
);
create index if not exists verkoop_facturen_order on public.verkoop_facturen (verkooporder_id);
alter table public.verkoop_facturen enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'verkoop_facturen' and policyname = 'ingelogd_alles') then
    create policy "ingelogd_alles" on public.verkoop_facturen for all to authenticated using (true) with check (true);
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then grant all on public.verkoop_facturen to service_role; end if;
end $$;
grant select, insert, update on public.verkoop_facturen to authenticated;   -- geen delete: een factuurnummer blijft bestaan

-- bestaande facturen overnemen: één factuur voor de hele order
insert into public.verkoop_facturen (verkooporder_id, factuurnummer, datum, soort)
select id, factuurnummer, coalesce(factuur_datum, orderdatum), 'volledig' from public.verkooporders where factuurnummer is not null
on conflict (factuurnummer) do nothing;

-- Factuur maken. p_soort 'deel' = deelfactuur over p_pct procent (standaard het aanbetalingspercentage van de order),
-- 'eind' = de rest van de order (of de hele order als er nog geen deelfactuur is). Geeft het factuurnummer terug.
create or replace function public.maak_factuur(p_order bigint, p_soort text, p_pct numeric default null)
returns integer language plpgsql security invoker set search_path = '' as $$
declare so record; tot numeric; al numeric; n integer; pct numeric; bedrag numeric;
begin
  select * into so from public.verkooporders where id = p_order for update;
  if not found then raise exception 'Verkooporder niet gevonden'; end if;
  select factuurnummer into n from public.verkoop_facturen where verkooporder_id = p_order and soort in ('eind','volledig') limit 1;
  if n is not null then
    if p_soort = 'deel' then raise exception 'Deze order heeft al een eindfactuur (%)', n; end if;
    return n;                                                       -- eindfactuur bestaat al
  end if;
  select coalesce(t.totaal, 0) into tot from public.v_verkooporder_totalen t where t.verkooporder_id = p_order;
  tot := coalesce(tot, 0);
  select coalesce(sum(f.bedrag), 0) into al from public.verkoop_facturen f where f.verkooporder_id = p_order;
  if p_soort = 'deel' then
    pct := coalesce(p_pct, so.aanbetaling_pct);
    if pct is null or pct <= 0 or pct >= 100 then raise exception 'Kies een percentage tussen 0 en 100'; end if;
    bedrag := round(tot * pct / 100, 2);
    if bedrag <= 0 then raise exception 'De order heeft nog geen bedrag'; end if;
    if al + bedrag > tot - 0.005 then raise exception 'Er is al % gefactureerd; maak voor de rest de eindfactuur', al; end if;
    n := nextval('public.factuur_nr_seq');
    insert into public.verkoop_facturen (verkooporder_id, factuurnummer, soort, pct, bedrag) values (p_order, n, 'deel', pct, bedrag);
    update public.verkooporders set status = 'bevestigd' where id = p_order and status = 'offerte';
  elsif p_soort = 'eind' then
    if al > tot + 0.005 and tot > 0 then raise exception 'Er is al meer gefactureerd (%) dan het orderbedrag (%)', al, tot; end if;
    n := coalesce(so.factuurnummer, nextval('public.factuur_nr_seq'));
    insert into public.verkoop_facturen (verkooporder_id, factuurnummer, soort) values (p_order, n, case when al > 0 then 'eind' else 'volledig' end);
    update public.verkooporders set factuurnummer = n, factuur_datum = coalesce(factuur_datum, current_date),
           status = case when status in ('offerte','bevestigd','geleverd') then 'gefactureerd' else status end
     where id = p_order;
  else
    raise exception 'Onbekende factuursoort %', p_soort;
  end if;
  return n;
end $$;
revoke execute on function public.maak_factuur(bigint, text, numeric) from public, anon;
grant execute on function public.maak_factuur(bigint, text, numeric) to authenticated;
do $$ begin if exists (select 1 from pg_roles where rolname = 'service_role') then grant execute on function public.maak_factuur(bigint, text, numeric) to service_role; end if; end $$;

-- de datum op de order en op de factuur gelijk houden (bv. een weborder krijgt de orderdatum als factuurdatum)
create or replace function public.factuurdatum_volgen() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.factuur_datum is distinct from old.factuur_datum and new.factuurnummer is not null and new.factuur_datum is not null then
    update public.verkoop_facturen set datum = new.factuur_datum where factuurnummer = new.factuurnummer and verkooporder_id = new.id;
  end if;
  return new;
end $$;
revoke execute on function public.factuurdatum_volgen() from public, anon, authenticated;
drop trigger if exists factuurdatum_volgen on public.verkooporders;
create trigger factuurdatum_volgen after update of factuur_datum on public.verkooporders for each row execute function public.factuurdatum_volgen();

-- het bestaande "factuur"-pad loopt nu via maak_factuur
create or replace function public.ken_nummer_toe(p_order bigint, p_soort text)
returns integer language plpgsql security invoker set search_path = '' as $$
declare n integer;
begin
  if p_soort = 'offerte' then
    update public.verkooporders set offertenummer = coalesce(offertenummer, nextval('public.offerte_nr_seq')),
           offerte_datum = coalesce(offerte_datum, current_date)
     where id = p_order returning offertenummer into n;
  elsif p_soort = 'orderbevestiging' then
    update public.verkooporders set orderbev_nummer = coalesce(orderbev_nummer, nextval('public.orderbev_nr_seq')),
           orderbev_datum = coalesce(orderbev_datum, current_date),
           status = case when status = 'offerte' then 'bevestigd' else status end
     where id = p_order returning orderbev_nummer into n;
  elsif p_soort = 'factuur' then
    n := public.maak_factuur(p_order, 'eind');
  else
    raise exception 'Onbekende documentsoort %', p_soort;
  end if;
  return n;
end $$;
