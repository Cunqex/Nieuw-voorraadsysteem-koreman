-- Deellevering: per regel van een verkooporder leveren (en een levering ongedaan maken).
alter table public.verkooporder_regels add column if not exists geleverd_op date;

create or replace function public.lever_verkoopregel(p_regel bigint)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare r record;
begin
  select vr.id, vr.verkooporder_id, vr.artikel_id, vr.aantal, vr.geleverd, so.klant_id, a.soort
    into r
    from public.verkooporder_regels vr
    join public.verkooporders so on so.id = vr.verkooporder_id
    left join public.artikelen a on a.id = vr.artikel_id
   where vr.id = p_regel
   for update of vr;
  if not found then raise exception 'Regel niet gevonden'; end if;
  if r.geleverd then return; end if;

  if r.artikel_id is not null and r.soort <> 'dienst' then
    insert into public.voorraad_mutaties (artikel_id, aantal, soort, verkoopregel_id, omschrijving)
    values (r.artikel_id, -r.aantal, 'verkoop', r.id, 'Levering verkooporder (per tapijt)');
    -- Lag het artikel op zicht bij dezelfde klant? Dan is de uitlening afgesloten.
    update public.uitleningen set datum_terug = current_date, notitie = concat_ws(' – ', notitie, 'verkocht')
     where klant_id = r.klant_id and artikel_id = r.artikel_id and datum_terug is null;
  end if;

  update public.verkooporder_regels set geleverd = true, geleverd_op = current_date where id = p_regel;

  -- Alle tapijten geleverd (diensten en vrije regels tellen niet mee)? Dan is de hele order geleverd.
  if not exists (select 1 from public.verkooporder_regels vr
                   left join public.artikelen a on a.id = vr.artikel_id
                  where vr.verkooporder_id = r.verkooporder_id and not vr.geleverd
                    and vr.artikel_id is not null and a.soort <> 'dienst') then
    update public.verkooporder_regels set geleverd = true, geleverd_op = coalesce(geleverd_op, current_date)
     where verkooporder_id = r.verkooporder_id and not geleverd;
    update public.verkooporders set status = 'geleverd' where id = r.verkooporder_id and status in ('offerte','bevestigd');
    update public.verkooporders set geleverd_op = current_date where id = r.verkooporder_id and geleverd_op is null;
  end if;
end $$;

-- Levering van één regel terugdraaien (alleen leveringen die in deze app zijn geboekt).
create or replace function public.lever_verkoopregel_terug(p_regel bigint)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare r record;
begin
  select id, verkooporder_id, geleverd, geleverd_op into r
    from public.verkooporder_regels where id = p_regel for update;
  if not found then raise exception 'Regel niet gevonden'; end if;
  if not r.geleverd then return; end if;
  if r.geleverd_op is null then raise exception 'Deze levering komt uit IOne en kan hier niet ongedaan worden gemaakt'; end if;

  delete from public.voorraad_mutaties where verkoopregel_id = p_regel and soort = 'verkoop';
  update public.verkooporder_regels set geleverd = false, geleverd_op = null where id = p_regel;
  update public.verkooporders set status = 'bevestigd', geleverd_op = null where id = r.verkooporder_id and status = 'geleverd';
  update public.verkooporders set geleverd_op = null where id = r.verkooporder_id;
end $$;

-- Hele order leveren: ook de leverdatum per regel vastleggen.
create or replace function public.lever_verkooporder(p_order bigint)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.voorraad_mutaties (artikel_id, aantal, soort, verkoopregel_id, omschrijving)
  select vr.artikel_id, -vr.aantal, 'verkoop', vr.id, 'Levering verkooporder'
  from public.verkooporder_regels vr
  join public.artikelen a on a.id = vr.artikel_id
  where vr.verkooporder_id = p_order and not vr.geleverd and a.soort <> 'dienst';

  update public.uitleningen u set datum_terug = current_date,
         notitie = concat_ws(' – ', u.notitie, 'verkocht')
    from public.verkooporders so
   where so.id = p_order and u.klant_id = so.klant_id and u.datum_terug is null
     and u.artikel_id in (select artikel_id from public.verkooporder_regels
                          where verkooporder_id = p_order and not geleverd and artikel_id is not null);

  update public.verkooporder_regels set geleverd = true, geleverd_op = current_date
   where verkooporder_id = p_order and not geleverd;

  update public.verkooporders set status = 'geleverd'
   where id = p_order and status in ('offerte','bevestigd');
end $$;

grant execute on function public.lever_verkoopregel(bigint), public.lever_verkoopregel_terug(bigint) to authenticated;
