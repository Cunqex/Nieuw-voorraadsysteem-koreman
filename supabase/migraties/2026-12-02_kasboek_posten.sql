-- Kasboek: losse kosten en inkomsten (bonnetjes, tanken, eten) en de regels van het bankafschrift ter controle.
-- Veilig om opnieuw te draaien.
create table if not exists public.kasboek_posten (
  id            bigint generated always as identity primary key,
  datum         date not null default current_date,
  richting      text not null default 'uit' check (richting in ('uit','in')),
  bedrag        numeric(12,2) not null check (bedrag >= 0),      -- inclusief btw
  btw_pct       numeric(5,2),                                    -- 21, 9, 0 of leeg (gemengd/onbekend)
  btw_bedrag    numeric(12,2) not null default 0,
  categorie     text not null default 'Overig',
  tegenpartij   text,                                            -- winkel, tankstation, restaurant
  omschrijving  text,
  betaalwijze   text not null default 'bank' check (betaalwijze in ('bank','pin','creditcard','contant')),
  bon_pad       text,                                            -- foto of pdf in storage-bucket 'media'
  bron          text not null default 'handmatig',               -- handmatig, bon (door AI gelezen), bank
  aangemaakt_op timestamptz not null default now()
);
create index if not exists kasboek_posten_datum on public.kasboek_posten (datum);

create table if not exists public.bank_regels (
  id            bigint generated always as identity primary key,
  rekening      text not null,
  volgnr        text not null,
  datum         date not null,
  bedrag        numeric(12,2) not null,                          -- plus = bij, min = af
  saldo         numeric(14,2),
  tegenrekening text,
  naam          text,
  omschrijving  text,
  status        text not null default 'open' check (status in ('open','gekoppeld','genegeerd')),
  koppel_ref    text,                                            -- waar hij bij hoort, bv. post:12, vb:345, ib:67
  koppel_tekst  text,
  post_id       bigint references public.kasboek_posten(id) on delete set null,
  aangemaakt_op timestamptz not null default now(),
  unique (rekening, volgnr)
);
create index if not exists bank_regels_datum on public.bank_regels (datum);
create index if not exists bank_regels_post on public.bank_regels (post_id);

alter table public.kasboek_posten enable row level security;
alter table public.bank_regels enable row level security;
do $$ declare t text; begin
  foreach t in array array['kasboek_posten','bank_regels'] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'ingelogd_alles') then
      execute format('create policy "ingelogd_alles" on public.%I for all to authenticated using (true) with check (true)', t);
    end if;
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    if exists (select 1 from pg_roles where rolname = 'service_role') then execute format('grant all on public.%I to service_role', t); end if;
  end loop;
end $$;
