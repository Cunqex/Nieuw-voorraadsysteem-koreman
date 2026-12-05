-- Volledige stand van het Google Ads-account voor de export op #/marketing/oordeel.
-- Alleen de structuur; de gegevens worden rechtstreeks in Supabase gezet (repo is openbaar).
create table if not exists public.marketing_ads_zoekwoorden_stand (
  id bigint generated always as identity primary key,
  campagne text not null, groep text, groep_status text, zoekwoord text not null, match text, status text,
  impr_90d integer default 0, klikken_90d integer default 0, kosten_90d numeric(10,2) default 0, qs text,
  stand_op date not null default current_date
);
create table if not exists public.marketing_ads_uitsluitingen_stand (
  id bigint generated always as identity primary key,
  campagne text not null, niveau text, groep text, woord text not null, match text,
  stand_op date not null default current_date
);
create table if not exists public.marketing_ads_zoektermen_90d (
  id bigint generated always as identity primary key,
  campagne text not null, groep text, zoekwoord text, zoekterm text not null,
  impr integer, klikken integer, kosten numeric(10,2), categorie text, echte_actie text,
  periode text, stand_op date not null default current_date
);
alter table public.marketing_ads_zoekwoorden_stand enable row level security;
alter table public.marketing_ads_uitsluitingen_stand enable row level security;
alter table public.marketing_ads_zoektermen_90d enable row level security;
create policy ingelogd_lezen on public.marketing_ads_zoekwoorden_stand for select to authenticated using (true);
create policy ingelogd_lezen on public.marketing_ads_uitsluitingen_stand for select to authenticated using (true);
create policy ingelogd_lezen on public.marketing_ads_zoektermen_90d for select to authenticated using (true);
revoke all on public.marketing_ads_zoekwoorden_stand, public.marketing_ads_uitsluitingen_stand, public.marketing_ads_zoektermen_90d from anon;
grant select on public.marketing_ads_zoekwoorden_stand, public.marketing_ads_uitsluitingen_stand, public.marketing_ads_zoektermen_90d to authenticated;
