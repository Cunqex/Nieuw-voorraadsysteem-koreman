-- Op voorraad sinds: per artikel de datum waarop het (opnieuw) op voorraad kwam, voor de leeftijd van de voorraad.
alter table public.artikelen add column if not exists op_voorraad_sinds date;
alter table public.artikelen add column if not exists op_voorraad_sinds_bron text;  -- inkooporder | ontvangst | voorraad | handmatig

-- Bestaande artikelen: laatste besteldatum van een (niet geannuleerde) inkooporder.
update public.artikelen a set op_voorraad_sinds = p.d, op_voorraad_sinds_bron = 'inkooporder'
from (select r.artikel_id, max(o.orderdatum) d
        from public.inkooporder_regels r join public.inkooporders o on o.id = r.inkooporder_id
       where r.artikel_id is not null and o.orderdatum is not null and o.orderdatum <= current_date
         and o.status <> 'geannuleerd'
       group by r.artikel_id) p
where p.artikel_id = a.id and a.op_voorraad_sinds is null;

-- Vanaf nu automatisch: komt er iets bij terwijl de voorraad op nul stond (of er nog geen datum is), dan is dat de nieuwe datum.
create or replace function public.zet_op_voorraad_sinds() returns trigger
language plpgsql set search_path = public as $$
declare voor numeric;
begin
  if new.aantal is null or new.aantal <= 0 then return new; end if;
  select coalesce(sum(aantal), 0) into voor from public.voorraad_mutaties where artikel_id = new.artikel_id and id <> new.id;
  update public.artikelen
     set op_voorraad_sinds = coalesce(new.datum, now())::date,
         op_voorraad_sinds_bron = case when new.soort = 'ontvangst' then 'ontvangst' else 'voorraad' end
   where id = new.artikel_id and (voor <= 0 or op_voorraad_sinds is null);
  return new;
end $$;
drop trigger if exists trg_op_voorraad_sinds on public.voorraad_mutaties;
create trigger trg_op_voorraad_sinds after insert on public.voorraad_mutaties
  for each row execute function public.zet_op_voorraad_sinds();
