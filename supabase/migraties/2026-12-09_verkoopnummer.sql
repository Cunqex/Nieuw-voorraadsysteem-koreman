-- Uniek verkoopnummer per verkooporder (los van offerte-, orderbevestiging- en factuurnummers).
-- IOne-orders houden hun IOne-ordernummer; nieuwe orders lopen daarna door (hoogste IOne-nummer + 1).
alter table public.verkooporders add column if not exists verkoopnummer bigint;
create sequence if not exists public.verkoopnummer_seq;

do $$
declare start bigint;
begin
  update public.verkooporders set verkoopnummer = orderbev_nummer where bron = 'ione' and verkoopnummer is null;
  select coalesce(max(verkoopnummer), 0) + 1 into start from public.verkooporders;
  perform setval('public.verkoopnummer_seq', start, false);
  -- overige (app, website, portaal) op volgorde van aanmaken
  update public.verkooporders v set verkoopnummer = n.nr
    from (select id, nextval('public.verkoopnummer_seq') nr from (select id from public.verkooporders where verkoopnummer is null order by id) x) n
   where v.id = n.id;
end $$;

alter table public.verkooporders alter column verkoopnummer set default nextval('public.verkoopnummer_seq');
alter table public.verkooporders alter column verkoopnummer set not null;
create unique index if not exists verkooporders_verkoopnummer_uniek on public.verkooporders (verkoopnummer);
alter sequence public.verkoopnummer_seq owned by public.verkooporders.verkoopnummer;
grant usage, select on sequence public.verkoopnummer_seq to authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then grant usage, select on sequence public.verkoopnummer_seq to service_role; end if;
end $$;
