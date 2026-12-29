-- Mails van de leverancier bij een inkooporder: opgehaald uit het eigen postvak met de knop 'Updates ophalen'.
-- Alleen de kop en de eerste regels worden bewaard; de mail zelf blijft in Outlook (link erbij).
create table if not exists public.inkooporder_mails (
  id             bigint generated always as identity primary key,
  inkooporder_id bigint not null references public.inkooporders(id) on delete cascade,
  bericht_id     text not null,
  van            text,
  onderwerp      text,
  ontvangen_op   timestamptz,
  voorbeeld      text,
  link           text,
  over_deze_po   boolean not null default false,
  opgehaald_op   timestamptz not null default now(),
  unique (inkooporder_id, bericht_id)
);
create index if not exists inkooporder_mails_po on public.inkooporder_mails (inkooporder_id);
alter table public.inkooporder_mails enable row level security;
drop policy if exists ingelogd_alles on public.inkooporder_mails;
create policy ingelogd_alles on public.inkooporder_mails for all to authenticated using (true) with check (true);
