-- Factuur vervangen als de prijs van een order verandert nadat de factuur gemaakt is:
-- de oude factuur blijft bestaan maar vervalt (doorgestreept), de nieuwe krijgt een nieuw factuurnummer.
alter table public.verkoop_facturen add column if not exists orderbedrag numeric(12,2);      -- orderbedrag (incl. btw) toen de factuur gemaakt werd
alter table public.verkoop_facturen add column if not exists vervallen_op timestamptz;
alter table public.verkoop_facturen add column if not exists vervangen_door integer;         -- factuurnummer van de nieuwe factuur

-- bestaande facturen: orderbedrag invullen (bij een aanbetaling terugrekenen als het orderbedrag inmiddels veranderd is)
update public.verkoop_facturen f set orderbedrag = case
    when f.soort = 'deel' and f.pct > 0 and abs(round(coalesce(t.totaal, 0) * f.pct / 100, 2) - f.bedrag) > 0.01 then round(f.bedrag * 100 / f.pct, 2)
    else coalesce(t.totaal, 0) end
  from public.v_verkooporder_totalen t
 where t.verkooporder_id = f.verkooporder_id and f.orderbedrag is null;

create or replace function public.maak_factuur(p_order bigint, p_soort text, p_pct numeric default null)
returns integer language plpgsql set search_path = '' as $$
declare so record; tot numeric; al numeric; n integer; pct numeric; bedrag numeric;
begin
  select * into so from public.verkooporders where id = p_order for update;
  if not found then raise exception 'Verkooporder niet gevonden'; end if;
  select factuurnummer into n from public.verkoop_facturen where verkooporder_id = p_order and soort in ('eind','volledig') and vervallen_op is null limit 1;
  if n is not null then
    if p_soort = 'deel' then raise exception 'Deze order heeft al een eindfactuur (%)', n; end if;
    return n;
  end if;
  select coalesce(t.totaal, 0) into tot from public.v_verkooporder_totalen t where t.verkooporder_id = p_order;
  tot := coalesce(tot, 0);
  select coalesce(sum(f.bedrag), 0) into al from public.verkoop_facturen f where f.verkooporder_id = p_order and f.vervallen_op is null;
  if p_soort = 'deel' then
    pct := coalesce(p_pct, so.aanbetaling_pct);
    if pct is null or pct <= 0 or pct >= 100 then raise exception 'Kies een percentage tussen 0 en 100'; end if;
    bedrag := round(tot * pct / 100, 2);
    if bedrag <= 0 then raise exception 'De order heeft nog geen bedrag'; end if;
    if al + bedrag > tot - 0.005 then raise exception 'Er is al % gefactureerd; maak voor de rest de eindfactuur', al; end if;
    n := nextval('public.factuur_nr_seq');
    insert into public.verkoop_facturen (verkooporder_id, factuurnummer, soort, pct, bedrag, orderbedrag) values (p_order, n, 'deel', pct, bedrag, tot);
    update public.verkooporders set status = 'bevestigd' where id = p_order and status = 'offerte';
  elsif p_soort = 'eind' then
    if al > tot + 0.005 and tot > 0 then raise exception 'Er is al meer gefactureerd (%) dan het orderbedrag (%)', al, tot; end if;
    n := coalesce(so.factuurnummer, nextval('public.factuur_nr_seq'));
    insert into public.verkoop_facturen (verkooporder_id, factuurnummer, soort, orderbedrag) values (p_order, n, case when al > 0 then 'eind' else 'volledig' end, tot);
    update public.verkooporders set factuurnummer = n, factuur_datum = coalesce(factuur_datum, current_date),
           status = case when status in ('offerte','bevestigd','geleverd') then 'gefactureerd' else status end
     where id = p_order;
  else
    raise exception 'Onbekende factuursoort %', p_soort;
  end if;
  return n;
end $$;

-- Een factuur vervangen door een nieuwe met het huidige orderbedrag. Geeft het nieuwe factuurnummer terug.
create or replace function public.vervang_factuur(p_factuur bigint)
returns integer language plpgsql set search_path = '' as $$
declare f record; tot numeric; n integer;
begin
  select * into f from public.verkoop_facturen where id = p_factuur for update;
  if not found then raise exception 'Factuur niet gevonden'; end if;
  if f.vervallen_op is not null then raise exception 'Factuur % is al vervallen (vervangen door %)', f.factuurnummer, f.vervangen_door; end if;
  perform 1 from public.verkooporders where id = f.verkooporder_id for update;
  select coalesce(t.totaal, 0) into tot from public.v_verkooporder_totalen t where t.verkooporder_id = f.verkooporder_id;
  tot := coalesce(tot, 0);
  n := nextval('public.factuur_nr_seq');
  if f.soort = 'deel' then
    insert into public.verkoop_facturen (verkooporder_id, factuurnummer, soort, pct, bedrag, orderbedrag)
    values (f.verkooporder_id, n, 'deel', f.pct, round(tot * f.pct / 100, 2), tot);
  else
    insert into public.verkoop_facturen (verkooporder_id, factuurnummer, soort, orderbedrag) values (f.verkooporder_id, n, f.soort, tot);
    update public.verkooporders set factuurnummer = n, factuur_datum = current_date where id = f.verkooporder_id;
  end if;
  update public.verkoop_facturen set vervallen_op = now(), vervangen_door = n where id = f.id;
  return n;
end $$;
revoke execute on function public.vervang_factuur(bigint) from public, anon;
grant execute on function public.vervang_factuur(bigint) to authenticated;
do $$ begin if exists (select 1 from pg_roles where rolname = 'service_role') then grant execute on function public.vervang_factuur(bigint) to service_role; end if; end $$;
