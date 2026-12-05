-- E-mailsjablonen (eigen tekst per soort document en taal) en reviewverzoeken na levering. Veilig om opnieuw te draaien.
create table if not exists public.mail_sjablonen (
  soort      text not null,            -- po, offerte, orderbevestiging, factuur_deel, factuur_eind, factuur, review
  taal       text not null check (taal in ('nl','en')),
  onderwerp  text not null,
  tekst      text not null,
  primary key (soort, taal)
);
create table if not exists public.review_verzoeken (
  verkooporder_id bigint primary key references public.verkooporders(id) on delete cascade,
  status          text not null check (status in ('verstuurd','overgeslagen')),
  aan             text,
  datum           timestamptz not null default now()
);
alter table public.instellingen add column if not exists review_link text;
alter table public.mail_sjablonen enable row level security;
alter table public.review_verzoeken enable row level security;
do $$ declare t text; begin
  foreach t in array array['mail_sjablonen','review_verzoeken'] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'ingelogd_alles') then
      execute format('create policy "ingelogd_alles" on public.%I for all to authenticated using (true) with check (true)', t);
    end if;
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    if exists (select 1 from pg_roles where rolname = 'service_role') then execute format('grant all on public.%I to service_role', t); end if;
  end loop;
end $$;
