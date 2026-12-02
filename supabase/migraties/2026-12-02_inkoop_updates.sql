-- Inkooporder: wanneer is de levering klaar uit de productie, wanneer verzonden, en losse updates (veilig om opnieuw te draaien).
-- Alles intern: niets hiervan staat op de PO voor de leverancier.
alter table public.inkooporders add column if not exists productie_verwacht_op date; -- wanneer het volgens de leverancier klaar is
alter table public.inkooporders add column if not exists productie_klaar_op date;    -- wanneer het echt klaar gemeld is
alter table public.inkooporders add column if not exists verzonden_op date;         -- door de leverancier verzonden

create table if not exists public.inkooporder_updates (
  id              bigint generated always as identity primary key,
  inkooporder_id  bigint not null references public.inkooporders(id) on delete cascade,
  datum           date not null default current_date,
  tekst           text not null,
  soort           text not null default 'notitie',   -- 'notitie' (zelf getypt) of 'productie' (automatisch bij een nieuwe verwachting)
  aangemaakt_op   timestamptz not null default now()
);
alter table public.inkooporder_updates add column if not exists soort text not null default 'notitie';
create index if not exists inkooporder_updates_po on public.inkooporder_updates (inkooporder_id);
alter table public.inkooporder_updates enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'inkooporder_updates' and policyname = 'ingelogd_alles') then
    create policy "ingelogd_alles" on public.inkooporder_updates for all to authenticated using (true) with check (true);
  end if;
end $$;
grant select, insert, update, delete on public.inkooporder_updates to authenticated;
grant all on public.inkooporder_updates to service_role;

-- status 'verzonden' vult de verzenddatum; 'in productie' doet niets met datums
create or replace function public.zet_statusdatums() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    if tg_table_name = 'verkooporders' then
      if new.status = 'geleverd' and new.geleverd_op is null then new.geleverd_op := current_date; end if;
      if new.status = 'betaald'  and new.betaald_op  is null then new.betaald_op  := current_date; end if;
    else
      if new.status = 'verstuurd' and new.verstuurd_op is null then new.verstuurd_op := now(); end if;
      if new.status = 'bevestigd' and new.bevestigd_op is null then new.bevestigd_op := current_date; end if;
      if new.status = 'verzonden' and new.verzonden_op is null then new.verzonden_op := current_date; end if;
      if new.status = 'ontvangen' and new.ontvangen_op is null then new.ontvangen_op := current_date; end if;
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.zet_statusdatums() from public, anon, authenticated;
