-- Logboek van documenten die vanuit het systeem per mail zijn verstuurd (voor de tijdlijn). Veilig om opnieuw te draaien.
create table if not exists public.mail_log (
  id              bigint generated always as identity primary key,
  document        text not null,                       -- bv. 'Factuur 9007', 'Purchase order 3470'
  verkooporder_id bigint references public.verkooporders(id) on delete cascade,
  inkooporder_id  bigint references public.inkooporders(id) on delete cascade,
  reiniging_id    bigint references public.reinigingen(id) on delete cascade,
  aan             text not null,
  cc              text,
  onderwerp       text,
  door            text,
  verstuurd_op    timestamptz not null default now()
);
create index if not exists mail_log_vk on public.mail_log (verkooporder_id);
create index if not exists mail_log_ik on public.mail_log (inkooporder_id);
create index if not exists mail_log_rn on public.mail_log (reiniging_id);
alter table public.mail_log enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'mail_log' and policyname = 'ingelogd_alles') then
    create policy "ingelogd_alles" on public.mail_log for all to authenticated using (true) with check (true);
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then grant all on public.mail_log to service_role; end if;
end $$;
grant select, insert on public.mail_log to authenticated;
