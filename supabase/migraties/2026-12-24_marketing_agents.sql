-- Koreman: dagelijks marketingteam van 14 agents (24 december 2026)
-- Voegt alleen nieuwe tabellen, functies en één overzicht toe. Er wordt niets gewijzigd of verwijderd.
-- Mag vaker worden uitgevoerd. Terugdraaien: zie onderaan.

create table if not exists public.marketing_agents (
  id text primary key check (id ~ '^\d\d$'),
  naam text not null,
  rol text not null,                       -- verantwoordelijkheid in één zin
  instructie text not null,
  invoer text,                             -- welke gegevens deze agent mag gebruiken
  na text[] not null default '{}',         -- agents die eerst klaar moeten zijn
  model text not null default 'sonnet',
  actief boolean not null default true,
  versie integer not null default 1,
  bijgewerkt_op timestamptz not null default now()
);

create table if not exists public.marketing_agent_geheugen (
  id bigint generated always as identity primary key,
  agent_id text not null references public.marketing_agents(id),
  sleutel text not null,
  soort text not null default 'feit' check (soort in ('feit','les','nulmeting','open_vraag','besluit')),
  inhoud text not null check (length(inhoud) <= 1200),
  geldig_tot date,
  bijgewerkt_op timestamptz not null default now(),
  unique (agent_id, sleutel)
);

create table if not exists public.marketing_runs (
  id bigint generated always as identity primary key,
  datum date not null,
  soort text not null check (soort in ('dag','proef')),
  uitgebreid boolean not null default false,   -- dinsdag: uitgebreid rapport
  status text not null default 'bezig' check (status in ('bezig','klaar','gedeeltelijk','mislukt','uitgevallen')),
  gestart_op timestamptz not null default now(),
  hartslag_op timestamptz not null default now(),
  klaar_op timestamptz,
  peildatum date,                              -- laatste dag die in alle bronnen compleet is
  conclusie text,
  rapport_md text,
  bijlage_md text,
  verbruik jsonb,
  bewaking_op timestamptz,
  bewaking_uitslag text,
  unique (datum, soort)
);

create table if not exists public.marketing_agent_runs (
  id bigint generated always as identity primary key,
  run_id bigint not null references public.marketing_runs(id),
  agent_id text not null references public.marketing_agents(id),
  status text not null default 'wacht' check (status in ('wacht','bezig','klaar','gedeeltelijk','mislukt','uitgevallen')),
  poging integer not null default 0,
  gestart_op timestamptz,
  klaar_op timestamptz,
  samenvatting text,
  uitvoer jsonb,
  tokens integer,
  fout text,
  unique (run_id, agent_id)
);
create index if not exists marketing_agent_runs_agent on public.marketing_agent_runs (agent_id);

create table if not exists public.marketing_controles (
  id text primary key,
  agent_id text not null references public.marketing_agents(id),
  naam text not null,
  vraag text not null,
  bron text not null,
  frequentie text not null default 'dagelijks' check (frequentie in ('dagelijks','wekelijks','maandelijks')),
  actief boolean not null default true,
  laatste_status text,
  laatst_geslaagd date,
  bewijs text,
  volgende_poging date
);
create index if not exists marketing_controles_agent on public.marketing_controles (agent_id);

create table if not exists public.marketing_controle_uitslagen (
  id bigint generated always as identity primary key,
  run_id bigint not null references public.marketing_runs(id),
  controle_id text not null references public.marketing_controles(id),
  status text not null check (status in ('uitgevoerd','geen_afwijking','beperkt','mislukt','geblokkeerd','niet_van_toepassing')),
  bewijs text,
  hergebruikt_van date,
  op timestamptz not null default now(),
  unique (run_id, controle_id)
);
create index if not exists marketing_controle_uitslagen_controle on public.marketing_controle_uitslagen (controle_id);

create table if not exists public.marketing_bevindingen (
  id bigint generated always as identity primary key,
  run_id bigint not null references public.marketing_runs(id),
  agent_id text not null references public.marketing_agents(id),
  controle_id text references public.marketing_controles(id),
  ernst text not null default 'normaal' check (ernst in ('kritiek','hoog','normaal','laag')),
  incident_sleutel text,
  titel text not null,
  periode text, vergelijking text, bron_en_filters jsonb not null default '[]',
  campagne_of_url text, waarneming text not null,
  waarde numeric, referentiewaarde numeric, eenheid text, aantallen text,
  verklaring text, alternatieve_verklaring text, onzekerheid text,
  actie text, effect_eur_per_maand numeric, berekening text, risico text,
  eigenaar text, meetpunt text, evaluatiedatum date,
  oordeel text check (oordeel in ('akkoord','aanpassen','tegenhouden')),   -- van agent 13
  oordeel_reden text,
  rang integer,                                                              -- plaats in het advies van agent 14
  aanbeveling_id bigint references public.marketing_aanbevelingen(id),
  op timestamptz not null default now()
);
create index if not exists marketing_bevindingen_run on public.marketing_bevindingen (run_id, agent_id);
create index if not exists marketing_bevindingen_agent on public.marketing_bevindingen (agent_id);
create index if not exists marketing_bevindingen_controle on public.marketing_bevindingen (controle_id);
create index if not exists marketing_bevindingen_aanbeveling on public.marketing_bevindingen (aanbeveling_id);

create table if not exists public.marketing_incidenten (
  id bigint generated always as identity primary key,
  sleutel text not null unique,
  titel text not null,
  ernst text not null,
  status text not null default 'open' check (status in ('open','hersteld')),
  agent_id text references public.marketing_agents(id),
  uitleg text,
  eerste_op date not null, laatste_op date not null, hersteld_op date,
  keren integer not null default 1
);
create index if not exists marketing_incidenten_agent on public.marketing_incidenten (agent_id);

-- Eén keer centraal opgehaalde cijfers per dag. Geen rij = niet gemeten; 0 = echt nul.
create table if not exists public.marketing_dagcijfers (
  datum date not null,
  bron text not null,
  metriek text not null,
  dimensie text not null default 'totaal',
  sleutel text not null default '',
  waarde numeric not null,
  opgehaald_op timestamptz not null default now(),
  primary key (bron, metriek, dimensie, sleutel, datum)
);
create index if not exists marketing_dagcijfers_datum on public.marketing_dagcijfers (datum);

-- Per opgehaald rapport een gedateerde versie met herkomst.
create table if not exists public.marketing_brondata (
  id bigint generated always as identity primary key,
  run_id bigint references public.marketing_runs(id),
  bron text not null, rapport text not null, account text,
  tijdzone text default 'Europe/Amsterdam', valuta text,
  periode_van date, periode_tot date, laatste_complete_datum date,
  rijen integer, status text not null check (status in ('groen','beperkt','geblokkeerd','mislukt')),
  reden text, data jsonb,
  opgehaald_op timestamptz not null default now()
);
create index if not exists marketing_brondata_run on public.marketing_brondata (run_id);
create index if not exists marketing_brondata_bron on public.marketing_brondata (bron, rapport, opgehaald_op desc);

-- Wat leverde een uitgevoerde wijziging op? De bedragen worden door marketing_effecten_berekenen() uitgerekend.
create table if not exists public.marketing_effecten (
  id bigint generated always as identity primary key,
  naam text not null unique,
  aanbeveling_ids bigint[] not null default '{}',
  wijziging_nrs text[] not null default '{}',
  soort text not null check (soort in ('besparing','verschuiving','investering','extra_bijdrage','meting')),
  telt_mee boolean not null default false,        -- alleen niet-overlappende regels tellen mee in het totaal
  uitgevoerd_op date not null,
  bron text, metriek text, dimensie text, sleutel text,
  voor_van date, voor_tot date, na_tot date,
  min_dagen integer not null default 14,
  doel text, evaluatiedatum date, terugdraaien text,
  voor_per_dag numeric, na_per_dag numeric, dagen_na integer,
  effect_eur_per_maand numeric, gerealiseerd_eur numeric,
  status text not null default 'te_vroeg' check (status in ('te_vroeg','voorlopig','bewezen','geen_effect','negatief','niet_meetbaar','onbeslist')),
  uitleg text,
  bijgewerkt_op timestamptz not null default now()
);

-- Aanvragen zonder herkenbare klantgegevens.
create table if not exists public.marketing_aanvragen (
  id bigint generated always as identity primary key,
  aanvraag_ref text not null unique,              -- onherleidbare code
  datum date not null,
  traject text not null check (traject in ('webshop','maatwerk_showroom','b2b','dienst','onbekend')),
  herkomst text, campagne text, land text,
  fase text not null default 'aanvraag' check (fase in ('aanvraag','gekwalificeerd','offerte','order','verloren','test')),
  offertedatum date, orderdatum date, verkooporder_id bigint references public.verkooporders(id),
  netto_omzet numeric, variabele_kosten numeric, verliesreden text,
  bijgewerkt_op timestamptz not null default now()
);
create index if not exists marketing_aanvragen_order on public.marketing_aanvragen (verkooporder_id);

-- Orders met netto-omzet en bijdrage, zonder klantgegevens. Bijdrage alleen als van elke regel de inkoop bekend is.
create or replace view public.v_marketing_orders with (security_invoker = true) as
select o.id as order_id,
  coalesce(o.orderdatum, o.offerte_datum) as datum,
  o.status, o.website_order,
  case when o.website_order is not null or o.bron = 'website' then 'webshop' when o.bron = 'portaal' then 'agentenportaal' else 'winkel' end as kanaal,
  coalesce(o.herkomst, 'onbekend') as herkomst,
  coalesce(k.soort, 'onbekend') as klantsoort,
  case when k.postcode_plaats is null and k.land is null then 'onbekend' else coalesce(nullif(k.land,''), 'onbekend') end as land,
  r.regels, r.netto_omzet,
  r.regels_zonder_inkoop,
  case when r.regels_zonder_inkoop = 0 then r.inkoop end as inkoop,
  case when r.regels_zonder_inkoop = 0 then r.netto_omzet - r.inkoop end as bijdrage_voor_reclame,
  (o.status = 'offerte') as is_offerte, (o.status = 'geannuleerd') as is_geannuleerd
from public.verkooporders o
left join public.klanten k on k.id = o.klant_id
cross join lateral (
  select count(*) as regels,
    round(coalesce(sum((vr.aantal * vr.prijs * (1 - coalesce(vr.korting_pct,0)/100) - coalesce(vr.korting_bedrag,0))
      / case when o.prijzen_incl_btw and o.btw_regeling = 'nl21' then 1.21 else 1 end), 0), 2) as netto_omzet,
    round(sum(vr.aantal * coalesce(kp.kostprijs_eur_stuk, v.gem_kostprijs_eur)), 2) as inkoop,
    count(*) filter (where vr.aantal * vr.prijs <> 0 and coalesce(kp.kostprijs_eur_stuk, v.gem_kostprijs_eur) is null) as regels_zonder_inkoop
  from public.verkooporder_regels vr
  left join public.v_inkoopregel_kostprijs kp on kp.inkoopregel_id = vr.inkoopregel_id
  left join public.v_voorraad v on v.artikel_id = vr.artikel_id
  where vr.verkooporder_id = o.id
) r;

-- Vaste vergelijkingen: laatste dag met dezelfde weekdag, 7 en 28 dagen met de periode ervoor, en vorig jaar.
create or replace function public.marketing_vergelijk(p_peildatum date, p_bron text default null, p_dimensie text default null)
returns table (bron text, metriek text, dimensie text, sleutel text, laatste_dag numeric, zelfde_weekdag_gem numeric, zelfde_weekdag_n bigint,
  d7 numeric, d7_ervoor numeric, d28 numeric, d28_ervoor numeric, d28_vorig_jaar numeric, dagen_met_meting_28 bigint)
language sql stable set search_path = '' as $$
  select c.bron, c.metriek, c.dimensie, c.sleutel,
    max(c.waarde) filter (where c.datum = p_peildatum),
    round(avg(c.waarde) filter (where c.datum in (p_peildatum-7, p_peildatum-14, p_peildatum-21, p_peildatum-28)), 2),
    count(*) filter (where c.datum in (p_peildatum-7, p_peildatum-14, p_peildatum-21, p_peildatum-28)),
    sum(c.waarde) filter (where c.datum > p_peildatum-7),
    sum(c.waarde) filter (where c.datum > p_peildatum-14 and c.datum <= p_peildatum-7),
    sum(c.waarde) filter (where c.datum > p_peildatum-28),
    sum(c.waarde) filter (where c.datum > p_peildatum-56 and c.datum <= p_peildatum-28),
    sum(c.waarde) filter (where c.datum > p_peildatum-392 and c.datum <= p_peildatum-364),
    count(*) filter (where c.datum > p_peildatum-28)
  from public.marketing_dagcijfers c
  where c.datum <= p_peildatum and c.datum > p_peildatum-392
    and (p_bron is null or c.bron = p_bron) and (p_dimensie is null or c.dimensie = p_dimensie)
  group by 1,2,3,4
$$;

-- Start een run. Precies één run per dag en soort; een tweede start doet niets of hervat een vastgelopen run.
create or replace function public.marketing_run_start(p_datum date, p_soort text default 'dag')
returns jsonb language plpgsql set search_path = '' as $$
declare r public.marketing_runs; nieuw boolean; actie text;
begin
  insert into public.marketing_runs (datum, soort, uitgebreid) values (p_datum, p_soort, extract(isodow from p_datum) = 2)
  on conflict (datum, soort) do nothing;
  nieuw := found;
  select * into r from public.marketing_runs where datum = p_datum and soort = p_soort for update;
  if nieuw then actie := 'gestart';
  elsif r.status in ('klaar','gedeeltelijk') then actie := 'al_klaar';
  elsif r.status = 'bezig' and r.hartslag_op > now() - interval '45 minutes' then actie := 'loopt_al';
  else actie := 'hervat';
    update public.marketing_runs set status = 'bezig', hartslag_op = now(), klaar_op = null where id = r.id;
  end if;
  insert into public.marketing_agent_runs (run_id, agent_id) select r.id, a.id from public.marketing_agents a where a.actief
  on conflict (run_id, agent_id) do nothing;
  return jsonb_build_object('run_id', r.id, 'actie', actie, 'uitgebreid', r.uitgebreid,
    'agents', (select jsonb_agg(jsonb_build_object('id', a.id, 'naam', a.naam, 'na', a.na, 'model', a.model, 'status', ar.status, 'poging', ar.poging) order by a.id)
      from public.marketing_agent_runs ar join public.marketing_agents a on a.id = ar.agent_id where ar.run_id = r.id));
end $$;

-- Een agent haalt hier zijn eigen opdracht, geheugen en controles op. Niet meer dan drie pogingen.
create or replace function public.marketing_agent_start(p_run bigint, p_agent text)
returns jsonb language plpgsql set search_path = '' as $$
declare a public.marketing_agents; ar public.marketing_agent_runs; r public.marketing_runs; wacht_op text;
begin
  select * into a from public.marketing_agents where id = p_agent;
  select * into r from public.marketing_runs where id = p_run;
  select * into ar from public.marketing_agent_runs where run_id = p_run and agent_id = p_agent for update;
  if ar.id is null then raise exception 'Agent % hoort niet bij run %', p_agent, p_run; end if;
  if ar.status in ('klaar','gedeeltelijk') then return jsonb_build_object('stop', 'Deze agent is in deze run al klaar.'); end if;
  if ar.poging >= 3 then return jsonb_build_object('stop', 'Al drie pogingen gedaan.'); end if;
  select string_agg(x.agent_id, ', ') into wacht_op from public.marketing_agent_runs x
    where x.run_id = p_run and x.agent_id = any (a.na) and x.status in ('wacht','bezig');
  if wacht_op is not null then return jsonb_build_object('stop', 'Wacht nog op agent ' || wacht_op); end if;
  update public.marketing_agent_runs set status = 'bezig', poging = poging + 1, gestart_op = now(), fout = null where id = ar.id;
  update public.marketing_runs set hartslag_op = now() where id = p_run;
  return jsonb_build_object('run_id', p_run, 'datum', r.datum, 'soort', r.soort, 'uitgebreid', r.uitgebreid, 'peildatum', r.peildatum,
    'agent', a.naam, 'rol', a.rol, 'instructie', a.instructie, 'invoer', a.invoer,
    'geheugen', coalesce((select jsonb_agg(jsonb_build_object('sleutel', g.sleutel, 'soort', g.soort, 'inhoud', g.inhoud, 'van', g.bijgewerkt_op::date) order by g.sleutel)
      from public.marketing_agent_geheugen g where g.agent_id = p_agent and (g.geldig_tot is null or g.geldig_tot >= r.datum)), '[]'),
    'controles', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'naam', c.naam, 'vraag', c.vraag, 'bron', c.bron, 'frequentie', c.frequentie,
        'nu_nodig', (c.frequentie = 'dagelijks' or r.uitgebreid or c.volgende_poging is null or c.volgende_poging <= r.datum),
        'laatste_status', c.laatste_status, 'laatst_geslaagd', c.laatst_geslaagd) order by c.id)
      from public.marketing_controles c where c.agent_id = p_agent and c.actief), '[]'),
    'uitgevallen_voorgangers', coalesce((select jsonb_agg(x.agent_id) from public.marketing_agent_runs x where x.run_id = p_run and x.agent_id = any (a.na) and x.status in ('mislukt','uitgevallen')), '[]'));
end $$;

-- Een agent levert hier alles in één keer in. De database controleert of elke controle is beantwoord en bewaakt de spelregels van 13 en 14.
create or replace function public.marketing_agent_klaar(p_run bigint, p_agent text, p jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare r public.marketing_runs; ar public.marketing_agent_runs; c record; b jsonb; u jsonb; o jsonb; a jsonb; st text; n_open int := 0; n_bev int := 0; bev_id bigint; maxn int; eind text; f public.marketing_bevindingen;
begin
  select * into r from public.marketing_runs where id = p_run;
  select * into ar from public.marketing_agent_runs where run_id = p_run and agent_id = p_agent for update;
  if ar.status is distinct from 'bezig' then raise exception 'Agent % staat niet op bezig (nu: %)', p_agent, ar.status; end if;

  for c in select * from public.marketing_controles where agent_id = p_agent and actief loop
    select x into u from jsonb_array_elements(coalesce(p->'controles','[]')) x where x->>'id' = c.id limit 1;
    if u is null and c.frequentie <> 'dagelijks' and not r.uitgebreid and c.volgende_poging > r.datum and c.laatste_status is not null then
      insert into public.marketing_controle_uitslagen (run_id, controle_id, status, bewijs, hergebruikt_van)
      values (p_run, c.id, coalesce(c.laatste_status,'uitgevoerd'), 'Niet opnieuw gedaan; uitslag hergebruikt, geldig tot ' || c.volgende_poging, c.volgende_poging - case when c.frequentie = 'wekelijks' then 7 else 28 end)
      on conflict (run_id, controle_id) do nothing;
      if c.laatste_status = 'beperkt' then n_open := n_open + 1; end if;
      continue;
    end if;
    st := coalesce(u->>'status', 'mislukt');
    if u is null or st in ('beperkt','mislukt','geblokkeerd') then n_open := n_open + 1; end if;
    insert into public.marketing_controle_uitslagen (run_id, controle_id, status, bewijs)
    values (p_run, c.id, st, coalesce(u->>'bewijs', 'De agent heeft over deze controle niets gemeld.'))
    on conflict (run_id, controle_id) do update set status = excluded.status, bewijs = excluded.bewijs, hergebruikt_van = null, op = now();
    update public.marketing_controles set laatste_status = st, bewijs = u->>'bewijs',
      laatst_geslaagd = case when st in ('uitgevoerd','geen_afwijking','niet_van_toepassing') then r.datum else laatst_geslaagd end,
      volgende_poging = r.datum + case when st in ('mislukt','geblokkeerd') or c.frequentie = 'dagelijks' then 1 when c.frequentie = 'wekelijks' then 7 else 28 end
      where id = c.id;
  end loop;

  for b in select * from jsonb_array_elements(coalesce(p->'bevindingen','[]')) loop
    insert into public.marketing_bevindingen (run_id, agent_id, controle_id, ernst, incident_sleutel, titel, periode, vergelijking, bron_en_filters, campagne_of_url, waarneming,
      waarde, referentiewaarde, eenheid, aantallen, verklaring, alternatieve_verklaring, onzekerheid, actie, effect_eur_per_maand, berekening, risico, eigenaar, meetpunt, evaluatiedatum, aanbeveling_id)
    values (p_run, p_agent, b->>'controle_id', coalesce(b->>'ernst','normaal'), b->>'incident_sleutel', coalesce(b->>'titel', left(b->>'waarneming', 80)), b->>'periode', b->>'vergelijking',
      coalesce(b->'bron_en_filters','[]'), b->>'campagne_of_url', b->>'waarneming', (b->>'waarde')::numeric, (b->>'referentiewaarde')::numeric, b->>'eenheid', b->>'aantallen',
      b->>'verklaring', b->>'alternatieve_verklaring', b->>'onzekerheid', b->>'actie', (b->>'effect_eur_per_maand')::numeric, b->>'berekening', b->>'risico', b->>'eigenaar', b->>'meetpunt',
      (b->>'evaluatiedatum')::date, (b->>'aanbeveling_id')::bigint);
    n_bev := n_bev + 1;
    if b->>'incident_sleutel' is not null and coalesce(b->>'ernst','') in ('kritiek','hoog') then
      insert into public.marketing_incidenten (sleutel, titel, ernst, agent_id, uitleg, eerste_op, laatste_op)
      values (b->>'incident_sleutel', coalesce(b->>'titel', left(b->>'waarneming',80)), b->>'ernst', p_agent, b->>'waarneming', r.datum, r.datum)
      on conflict (sleutel) do update set ernst = excluded.ernst, uitleg = excluded.uitleg, status = 'open', hersteld_op = null,
        keren = public.marketing_incidenten.keren + (public.marketing_incidenten.laatste_op < excluded.laatste_op)::int, laatste_op = excluded.laatste_op;
    end if;
  end loop;

  update public.marketing_incidenten set status = 'hersteld', hersteld_op = r.datum
    where status = 'open' and sleutel in (select jsonb_array_elements_text(coalesce(p->'herstelde_incidenten','[]')));

  insert into public.marketing_agent_geheugen (agent_id, sleutel, soort, inhoud, geldig_tot)
    select p_agent, x->>'sleutel', coalesce(x->>'soort','feit'), x->>'inhoud', (x->>'geldig_tot')::date from jsonb_array_elements(coalesce(p->'geheugen','[]')) x
    on conflict (agent_id, sleutel) do update set soort = excluded.soort, inhoud = excluded.inhoud, geldig_tot = excluded.geldig_tot, bijgewerkt_op = now();

  if p_agent = '13' then
    for o in select * from jsonb_array_elements(coalesce(p->'oordelen','[]')) loop
      update public.marketing_bevindingen set oordeel = o->>'oordeel', oordeel_reden = o->>'reden' where id = (o->>'bevinding_id')::bigint and run_id = p_run;
    end loop;
  end if;

  if p_agent = '14' then
    maxn := case when r.uitgebreid then 5 else 3 end;
    if jsonb_array_length(coalesce(p->'acties','[]')) > maxn then raise exception 'Hoogstens % acties toegestaan', maxn; end if;
    for a in select * from jsonb_array_elements(coalesce(p->'acties','[]')) loop
      bev_id := (a->>'bevinding_id')::bigint;
      select * into f from public.marketing_bevindingen where id = bev_id and run_id = p_run;
      if f.id is null then raise exception 'Actie zonder geldige bevinding: %', a; end if;
      if coalesce(f.oordeel,'tegenhouden') = 'tegenhouden' and coalesce(a->>'soort','') <> 'onderzoek' then
        raise exception 'Bevinding % is tegengehouden of niet gecontroleerd; alleen een actie met soort onderzoek mag', bev_id; end if;
      update public.marketing_bevindingen set rang = (a->>'rang')::int, actie = coalesce(a->>'actie', actie), eigenaar = coalesce(a->>'eigenaar', eigenaar),
        meetpunt = coalesce(a->>'meetpunt', meetpunt), evaluatiedatum = coalesce((a->>'evaluatiedatum')::date, evaluatiedatum),
        aanbeveling_id = coalesce((a->>'aanbeveling_id')::bigint, aanbeveling_id) where id = bev_id;
    end loop;
    if not r.uitgebreid and array_length(regexp_split_to_array(trim(coalesce(p->>'rapport_md','')), '\s+'), 1) > 200 then
      raise exception 'Het dagbericht is langer dan 200 woorden'; end if;
    update public.marketing_runs set conclusie = p->>'conclusie', rapport_md = p->>'rapport_md', bijlage_md = p->>'bijlage_md' where id = p_run;
  end if;

  if p_agent = '01' and p->>'peildatum' is not null then update public.marketing_runs set peildatum = (p->>'peildatum')::date where id = p_run; end if;
  eind := case when n_open > 0 then 'gedeeltelijk' else 'klaar' end;
  update public.marketing_agent_runs set status = eind, klaar_op = now(), samenvatting = p->>'samenvatting',
    uitvoer = p - 'bevindingen' - 'controles' - 'geheugen' - 'rapport_md' - 'bijlage_md' where id = ar.id;
  update public.marketing_runs set hartslag_op = now() where id = p_run;
  return jsonb_build_object('status', eind, 'bevindingen', n_bev, 'controles_niet_volledig', n_open);
end $$;

create or replace function public.marketing_agent_mislukt(p_run bigint, p_agent text, p_fout text)
returns void language sql set search_path = '' as $$
  update public.marketing_agent_runs set status = 'mislukt', fout = p_fout, klaar_op = now() where run_id = p_run and agent_id = p_agent and status in ('wacht','bezig');
$$;

-- Rekent de opbrengst van uitgevoerde wijzigingen uit: gemiddelde per dag ervoor en erna, alleen over complete dagen.
create or replace function public.marketing_effecten_berekenen(p_peildatum date)
returns integer language plpgsql set search_path = '' as $$
declare e record; v numeric; n numeric; d int; nv int; k int := 0; teken int;
begin
  for e in select * from public.marketing_effecten where metriek is not null and status <> 'niet_meetbaar' loop
    d := greatest(0, least(p_peildatum, coalesce(e.na_tot, p_peildatum)) - e.uitgevoerd_op);
    nv := e.voor_tot - e.voor_van + 1;
    select coalesce(sum(waarde),0) / nv into v from public.marketing_dagcijfers where bron = e.bron and metriek = e.metriek and dimensie = e.dimensie
      and (sleutel = e.sleutel or e.dimensie = 'totaal') and datum between e.voor_van and e.voor_tot;
    select case when d > 0 then coalesce(sum(waarde),0) / d end into n from public.marketing_dagcijfers where bron = e.bron and metriek = e.metriek and dimensie = e.dimensie
      and (sleutel = e.sleutel or e.dimensie = 'totaal') and datum > e.uitgevoerd_op and datum <= e.uitgevoerd_op + d;
    teken := case when e.metriek = 'kosten' then 1 else -1 end;  -- lagere kosten is winst, hogere opbrengst ook
    update public.marketing_effecten set voor_per_dag = round(v,2), na_per_dag = round(n,2), dagen_na = d,
      effect_eur_per_maand = case when d >= e.min_dagen and e.metriek in ('kosten','bijdrage') then round(teken * (v - n) * 30.4, 0) end,
      gerealiseerd_eur = case when d >= e.min_dagen and e.metriek in ('kosten','bijdrage') then round(teken * (v - n) * d, 0) end,
      status = case when d < e.min_dagen then 'te_vroeg' when e.status = 'te_vroeg' then 'voorlopig' else e.status end, bijgewerkt_op = now()
      where id = e.id;
    k := k + 1;
  end loop;
  return k;
end $$;

-- Sluit de run af: vergelijkt verwachte en ontvangen agents.
create or replace function public.marketing_run_afsluiten(p_run bigint, p_verbruik jsonb default null)
returns jsonb language plpgsql set search_path = '' as $$
declare weg text; deel int; heeft boolean; st text;
begin
  update public.marketing_agent_runs set status = 'uitgevallen', fout = coalesce(fout, 'Heeft in deze run niets ingeleverd.') where run_id = p_run and status in ('wacht','bezig');
  update public.marketing_agent_runs ar set tokens = (p_verbruik->'tokens'->>ar.agent_id)::int where run_id = p_run and p_verbruik->'tokens' ? ar.agent_id;
  select string_agg(agent_id, ', ' order by agent_id) filter (where status in ('mislukt','uitgevallen')), count(*) filter (where status = 'gedeeltelijk') into weg, deel
    from public.marketing_agent_runs where run_id = p_run;
  select rapport_md is not null into heeft from public.marketing_runs where id = p_run;
  st := case when not heeft then 'mislukt' when weg is not null then 'gedeeltelijk' else 'klaar' end;
  update public.marketing_runs set status = st, klaar_op = now(), verbruik = p_verbruik where id = p_run;
  return jsonb_build_object('status', st, 'uitgevallen', weg, 'agents_met_beperkte_controles', deel);
end $$;

-- Onafhankelijke bewaking: bestaat de run van vandaag, is hij af en is er een rapport?
create or replace function public.marketing_bewaking(p_datum date)
returns jsonb language plpgsql set search_path = '' as $$
declare r public.marketing_runs; uit text; weg text;
begin
  select * into r from public.marketing_runs where datum = p_datum and soort = 'dag';
  if r.id is null then
    insert into public.marketing_runs (datum, soort, uitgebreid, status, klaar_op) values (p_datum, 'dag', extract(isodow from p_datum) = 2, 'uitgevallen', now()) returning * into r;
    uit := 'De dagelijkse uitvoering is niet gestart.';
  else
    select string_agg(agent_id, ', ' order by agent_id) into weg from public.marketing_agent_runs where run_id = r.id and status not in ('klaar','gedeeltelijk');
    uit := case when r.status = 'bezig' then 'De uitvoering is nog bezig of vastgelopen.' when r.rapport_md is null then 'Er is geen rapport.'
      when weg is not null then 'Rapport is er, maar deze agents ontbreken: ' || weg else 'In orde: alle agents hebben gedraaid en het rapport staat klaar.' end;
  end if;
  update public.marketing_runs set bewaking_op = now(), bewaking_uitslag = uit where id = r.id;
  return jsonb_build_object('run_id', r.id, 'status', r.status, 'uitslag', uit, 'in_orde', uit like 'In orde%');
end $$;

-- Toegang: ingelogde gebruikers mogen lezen, verder niets. De functies zijn alleen voor de uitvoerende taak.
do $$ declare t text; begin
  foreach t in array array['marketing_agents','marketing_agent_geheugen','marketing_runs','marketing_agent_runs','marketing_controles','marketing_controle_uitslagen',
    'marketing_bevindingen','marketing_incidenten','marketing_dagcijfers','marketing_brondata','marketing_effecten','marketing_aanvragen'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'ingelogd_lezen') then
      execute format('create policy ingelogd_lezen on public.%I for select to authenticated using (true)', t);
    end if;
  end loop;
end $$;
revoke all on public.v_marketing_orders from anon, authenticated;
grant select on public.v_marketing_orders to authenticated;
revoke execute on function public.marketing_vergelijk(date,text,text), public.marketing_run_start(date,text), public.marketing_agent_start(bigint,text),
  public.marketing_agent_klaar(bigint,text,jsonb), public.marketing_agent_mislukt(bigint,text,text), public.marketing_effecten_berekenen(date),
  public.marketing_run_afsluiten(bigint,jsonb), public.marketing_bewaking(date) from public, anon, authenticated;

-- Terugdraaien (alleen als u het hele agentteam weg wilt): drop view v_marketing_orders, de 8 functies hierboven en de 12 tabellen hierboven.
