-- Pakbonnen: per (deel)levering een pakbon met de gekozen tapijten, om te laten tekenen bij afgifte. Veilig om opnieuw te draaien.
create table if not exists public.pakbonnen (
  id              bigint generated always as identity primary key,
  verkooporder_id bigint not null references public.verkooporders(id) on delete cascade,
  volgnummer      int not null,                         -- 1, 2, 3 … per order; nummer op de pakbon = <ordernummer>-<volgnummer>
  datum           date not null default current_date,   -- leverdatum
  levermethode    text,
  regel_ids       bigint[] not null,                    -- verkooporder_regels op deze pakbon
  met_prijzen     boolean not null default false,
  opmerking       text,
  aangemaakt_op   timestamptz not null default now(),
  unique (verkooporder_id, volgnummer)
);
create index if not exists pakbonnen_vk on public.pakbonnen (verkooporder_id);
alter table public.pakbonnen enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'pakbonnen' and policyname = 'ingelogd_alles') then
    create policy "ingelogd_alles" on public.pakbonnen for all to authenticated using (true) with check (true);
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then grant all on public.pakbonnen to service_role; end if;
end $$;
grant select, insert, update, delete on public.pakbonnen to authenticated;
