-- Elke dag nakijken of de open aanbevelingen, het oordeel per zoekwoord en de punten uit het oordeel nog kloppen.
-- Agents 04 t/m 08 kijken na, agent 13 controleert elke afwijking, daarna past de database de teksten aan.
-- Niemand keurt hier iets goed of af: dat blijft bij de eigenaar.

create table if not exists public.marketing_herkeuringen (
  id bigint generated always as identity primary key,
  run_id bigint not null references public.marketing_runs(id),
  agent_id text not null references public.marketing_agents(id),
  soort text not null check (soort in ('aanbeveling','zoekwoord','adsbevinding')),
  item_id bigint not null,
  uitslag text not null check (uitslag in ('klopt','aanpassen','wachten','vervallen','onbekend')),
  reden text not null,
  bewijs text,
  wijziging jsonb not null default '{}',      -- alleen bij aanpassen: nieuwe tekst per veld
  oud jsonb,                                  -- de tekst van daarvoor, om terug te kunnen
  automatisch boolean not null default false, -- true: cijfers en stand vergeleken, niets veranderd, vorige oordeel geldt nog
  beoordeeld_op timestamptz not null default now(), -- laatste keer dat een agent dit punt inhoudelijk beoordeelde
  vinger text, kosten numeric,
  controleur text check (controleur in ('akkoord','afgekeurd')),
  controleur_reden text,
  toegepast_op timestamptz,
  op timestamptz not null default now(),
  unique (run_id, soort, item_id)
);
create index if not exists marketing_herkeuringen_item on public.marketing_herkeuringen (soort, item_id, id desc);
create index if not exists marketing_herkeuringen_agent on public.marketing_herkeuringen (agent_id);
alter table public.marketing_herkeuringen enable row level security;
revoke all on public.marketing_herkeuringen from anon, authenticated;
grant select on public.marketing_herkeuringen to authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'marketing_herkeuringen' and policyname = 'ingelogd_lezen') then
    create policy ingelogd_lezen on public.marketing_herkeuringen for select to authenticated using (true);
  end if;
end $$;
alter table public.marketing_aanbevelingen add column if not exists herzien_op timestamptz;

-- Laatste geldige uitslag per punt. Een uitslag die de controleur afkeurde telt niet.
create or replace view public.v_marketing_herkeuring with (security_invoker = true) as
  select distinct on (soort, item_id) * from public.marketing_herkeuringen
  where controleur is distinct from 'afgekeurd' order by soort, item_id, id desc;
revoke all on public.v_marketing_herkeuring from anon, authenticated;
grant select on public.v_marketing_herkeuring to authenticated;

-- Welke uitsluitingen houden dit woord tegen in deze campagne?
create or replace function public.marketing_uitsluiting_op(p_campagne text, p_woord text) returns text[]
language sql stable set search_path to '' as $$
  with w as (select ' ' || lower(regexp_replace(trim(p_woord), '\s+', ' ', 'g')) || ' ' as t)
  select coalesce(array_agg(distinct u.woord || ' (' || coalesce(nullif(u.match,''),'soort onbekend') || ', ' || u.niveau || coalesce(' ' || nullif(u.groep,''), '') || ')'), '{}')
  from public.marketing_ads_uitsluitingen_stand u, w
  where u.campagne = p_campagne and coalesce(u.woord,'') <> '' and case u.match
    when 'exact' then w.t = ' ' || lower(trim(u.woord)) || ' '
    when 'breed' then not exists (select 1 from regexp_split_to_table(lower(trim(u.woord)), '\s+') x where position(' ' || x || ' ' in w.t) = 0)
    else position(' ' || lower(trim(u.woord)) || ' ' in w.t) > 0 end
$$;

-- Eén definitie van "de positie van Koreman in Google": Search Console, nieuwste export, nieuwste periode.
create or replace view public.v_marketing_eigen_positie with (security_invoker = true) as
  with laatste as (select max(aangemaakt_op) op from public.marketing_search_console where soort = 'zoekwoord'),
  r as (select s.*, s.periode ilike 'vorige%' as vorige from public.marketing_search_console s, laatste l where s.soort = 'zoekwoord' and s.aangemaakt_op = l.op)
  select lower(n.sleutel) zoekwoord, n.positie, n.klikken, n.vertoningen, n.ctr, n.periode, n.periode_van, n.periode_tot, v.positie positie_vorige, n.aangemaakt_op::date bron_op
    from r n left join r v on v.vorige and lower(v.sleutel) = lower(n.sleutel) where not n.vorige;
revoke all on public.v_marketing_eigen_positie from anon, authenticated;
grant select on public.v_marketing_eigen_positie to authenticated;

-- Stand van een los woord in het hele account
create or replace function public.marketing_woord_stand(p_woord text) returns jsonb
language sql stable set search_path to '' as $$
  with w as (select ' ' || lower(regexp_replace(trim(p_woord), '\s+', ' ', 'g')) || ' ' as t, string_to_array(lower(regexp_replace(trim(p_woord), '\s+', ' ', 'g')), ' ') as delen)
  select jsonb_build_object('woord', p_woord, 'eigen_positie', (select jsonb_build_object('positie', e.positie, 'periode', e.periode, 'bron_op', e.bron_op) from public.v_marketing_eigen_positie e where e.zoekwoord = lower(trim(p_woord))),
    'stand', coalesce((select jsonb_agg(jsonb_build_object('campagne', s.campagne, 'groep', s.groep, 'match', s.match, 'status', s.status, 'kosten_90d', s.kosten_90d) order by s.campagne, s.groep, s.match)
      from public.marketing_ads_zoekwoorden_stand s where lower(s.zoekwoord) = lower(trim(p_woord))), '[]'),
    'uitgesloten', coalesce((select jsonb_object_agg(q.campagne, q.l) from (
      select u.campagne, array_agg(distinct u.woord || ' (' || coalesce(nullif(u.match,''),'soort onbekend') || ', ' || u.niveau || coalesce(' ' || nullif(u.groep,''), '') || ')') l
      from public.marketing_ads_uitsluitingen_stand u, w
      where coalesce(u.woord,'') <> '' and case u.match when 'exact' then w.t = ' ' || lower(trim(u.woord)) || ' '
        when 'breed' then string_to_array(regexp_replace(lower(trim(u.woord)), '\s+', ' ', 'g'), ' ') <@ w.delen
        else position(' ' || lower(trim(u.woord)) || ' ' in w.t) > 0 end
      group by u.campagne) q), '{}'))
$$;

create or replace function public.marketing_herkeur_feiten(p_soort text, p_id bigint) returns jsonb
language plpgsql stable set search_path to '' as $$
declare z public.marketing_zoekwoord_oordeel; b public.marketing_ads_bevindingen; a public.marketing_aanbevelingen; f jsonb; m text; woorden text; vinger text;
begin
  if p_soort = 'zoekwoord' then
    select * into z from public.marketing_zoekwoord_oordeel where id = p_id;
    m := case lower(z.match) when 'exact' then 'exact' when 'phrase' then 'woordgroep' when 'broad' then 'breed' else lower(z.match) end;
    select jsonb_build_object('kosten', coalesce(sum(s.kosten_90d), z.kosten_90d), 'klikken', coalesce(sum(s.klikken_90d), z.klikken_90d), 'stand_op', max(s.stand_op),
      'groepen', coalesce(jsonb_agg(jsonb_build_object('groep', s.groep, 'groep_status', s.groep_status, 'status', s.status, 'qs', s.qs, 'kosten_90d', s.kosten_90d, 'klikken_90d', s.klikken_90d) order by s.groep), '[]')) into f
      from public.marketing_ads_zoekwoorden_stand s where s.campagne = z.campagne and lower(s.zoekwoord) = lower(z.zoekwoord) and s.match = m;
    f := f || jsonb_build_object('aan', exists (select 1 from public.marketing_ads_zoekwoorden_stand s where s.campagne = z.campagne and lower(s.zoekwoord) = lower(z.zoekwoord) and s.match = m and s.status = 'aan'),
      'uitgesloten', to_jsonb(public.marketing_uitsluiting_op(z.campagne, z.zoekwoord)));
    vinger := (select string_agg(concat(x->>'groep', x->>'status') || coalesce(x->>'groep_status','') || coalesce(x->>'qs',''), '|' order by x->>'groep') from jsonb_array_elements(f->'groepen') x) || (f->>'uitgesloten');
    f := f || jsonb_build_object('eigen_positie', (select to_jsonb(e) from public.v_marketing_eigen_positie e where e.zoekwoord = lower(z.zoekwoord)));
    return f || jsonb_build_object('vinger', md5(coalesce(vinger,'') || coalesce(z.oordeel,'') || coalesce(z.onderbouwing,'') || coalesce(z.alternatief,'')));
  end if;
  if p_soort = 'adsbevinding' then
    select * into b from public.marketing_ads_bevindingen where id = p_id;
    woorden := case b.soort when 'uitsluiting' then b.data->>'woord' when 'vervanging' then concat_ws(',', b.data->>'van', b.data->>'naar') when 'nieuwe_kandidaat' then b.data->>'zoekwoord' end;
    f := jsonb_build_object('woorden', coalesce((select jsonb_agg(public.marketing_woord_stand(w) order by w) from (
      select distinct trim(both ' "[]' from x) w from regexp_split_to_table(regexp_replace(coalesce(woorden,''), '\([^)]*\)', '', 'g'), '[,;/+]') x) q where length(w) > 2), '[]'));
    -- Alleen de stand telt mee voor "is er iets veranderd", niet elke cent
    return f || jsonb_build_object('vinger', md5(regexp_replace(f::text, '"kosten_90d": [^,}]*', '', 'g') || b.data::text));
  end if;
  select * into a from public.marketing_aanbevelingen where id = p_id;
  return jsonb_build_object('woorden', coalesce((select jsonb_agg(public.marketing_woord_stand(w) order by w) from (
    select distinct lower(x[1]) w from regexp_matches(concat_ws(' ', a.titel, a.uitvoer_plan), '"([^"]{3,60})"', 'g') x) q), '[]'));
end $$;

-- Wie kijkt wat na? Elk open punt hoort bij precies één agent.
create or replace view public.v_marketing_na_te_kijken with (security_invoker = true) as
  select 'aanbeveling'::text soort, a.id item_id, case
      when a.categorie = 'Meting' then '08' when a.categorie in ('SEO & content','AI-zichtbaarheid') then '06' when a.categorie = 'Website' then '07'
      when a.google_ads_wijziging or a.categorie in ('Google Ads','Bureau') then '04' else '06' end agent_id
    from public.marketing_aanbevelingen a
    where a.status in ('open','goedgekeurd') and coalesce(a.uitvoer_status,'') not in ('wacht','bezig','klaar')
  union all select 'zoekwoord', z.id, '05' from public.marketing_zoekwoord_oordeel z
  union all select 'adsbevinding', b.id, case when b.soort = 'advertentie' then '04' else '05' end
    from public.marketing_ads_bevindingen b where b.soort in ('advertentie','uitsluiting','vervanging','nieuwe_kandidaat');
revoke all on public.v_marketing_na_te_kijken from anon, authenticated;
grant select on public.v_marketing_na_te_kijken to authenticated;

-- Geeft de punten die een agent nog moet beoordelen, met de feiten erbij.
-- Is er sinds het vorige oordeel niets veranderd, dan legt de database dat zelf vast.
create or replace function public.marketing_herkeur_lijst(p_run bigint, p_agent text, p_max int default 40) returns jsonb
language plpgsql set search_path to '' as $$
declare t record; f jsonb; v public.marketing_herkeuringen; uit jsonb := '[]'; n int := 0; open int := 0;
begin
  for t in select k.* from public.v_marketing_na_te_kijken k where k.agent_id = p_agent
      and not exists (select 1 from public.marketing_herkeuringen h where h.run_id = p_run and h.soort = k.soort and h.item_id = k.item_id) order by k.soort, k.item_id loop
    f := public.marketing_herkeur_feiten(t.soort, t.item_id);
    select * into v from public.v_marketing_herkeuring h where h.soort = t.soort and h.item_id = t.item_id;
    if t.soort <> 'aanbeveling' and v.id is not null and (v.uitslag in ('klopt','vervallen') or (v.uitslag = 'aanpassen' and v.toegepast_op is not null)) and v.vinger = f->>'vinger'
       and v.beoordeeld_op > now() - (case when t.soort = 'zoekwoord' and not coalesce((f->>'aan')::boolean, false) then interval '28 days' else interval '7 days' end)
       and (t.soort <> 'zoekwoord' or abs(coalesce((f->>'kosten')::numeric,0) - coalesce((select h2.kosten from public.marketing_herkeuringen h2 where h2.soort = t.soort and h2.item_id = t.item_id and not h2.automatisch order by h2.id desc limit 1),0)) <= greatest(5, 0.15 * coalesce(v.kosten,0)))
       and not exists (select 1 from public.marketing_ads_bevindingen b where t.soort = 'adsbevinding' and b.id = t.item_id and b.soort = 'advertentie') then
      insert into public.marketing_herkeuringen (run_id, agent_id, soort, item_id, uitslag, reden, bewijs, automatisch, beoordeeld_op, vinger, kosten, controleur, controleur_reden, toegepast_op)
      values (p_run, p_agent, t.soort, t.item_id, case v.uitslag when 'aanpassen' then 'klopt' else v.uitslag end,
        case v.uitslag when 'aanpassen' then 'De tekst is op ' || to_char(v.toegepast_op at time zone 'Europe/Amsterdam', 'DD-MM-YYYY') || ' bijgewerkt en sindsdien veranderde er niets.' else v.reden end, 'Opnieuw vergeleken met de stand' || coalesce(' van ' || to_char((select max(stand_op) from public.marketing_ads_zoekwoorden_stand)::date, 'DD-MM-YYYY'), '')
        || ': niets veranderd' || case when t.soort = 'zoekwoord' then ' (' || replace(coalesce(f->>'kosten','0'), '.', ',') || ' euro in 90 dagen)' else '' end || '.', true, v.beoordeeld_op, f->>'vinger', (f->>'kosten')::numeric, v.controleur, v.controleur_reden, now());
      continue;
    end if;
    open := open + 1;
    if n < p_max then
      n := n + 1;
      uit := uit || jsonb_build_object('soort', t.soort, 'id', t.item_id, 'punt', case t.soort
          when 'aanbeveling' then (select to_jsonb(a) - 'prioriteit' - 'uitvoer_gevraagd_op' from public.marketing_aanbevelingen a where a.id = t.item_id)
          when 'zoekwoord' then (select to_jsonb(z) - 'volgorde' - 'bron' from public.marketing_zoekwoord_oordeel z where z.id = t.item_id)
          else (select to_jsonb(b) - 'volgorde' from public.marketing_ads_bevindingen b where b.id = t.item_id) end,
        'feiten', f - 'vinger', 'vorige', case when v.id is not null then jsonb_build_object('uitslag', v.uitslag, 'reden', v.reden, 'op', v.beoordeeld_op::date) end);
    end if;
  end loop;
  return jsonb_build_object('nog_te_beoordelen', open, 'in_deze_lijst', n, 'punten', uit);
end $$;

-- Een agent levert oordelen in, in één of meer porties.
create or replace function public.marketing_herkeuren(p_run bigint, p_agent text, p jsonb) returns jsonb
language plpgsql set search_path to '' as $$
declare x jsonb; f jsonb; mag text[]; s text; st text; bsoort text;
begin
  for x in select * from jsonb_array_elements(p) loop
    s := x->>'soort';
    if not exists (select 1 from public.v_marketing_na_te_kijken k where k.soort = s and k.item_id = (x->>'id')::bigint and k.agent_id = p_agent) then
      raise exception 'Punt % % hoort niet bij agent %', s, x->>'id', p_agent; end if;
    if length(coalesce(x->>'reden','')) < 15 or length(coalesce(x->>'bewijs','')) < 10 then raise exception 'Reden en bewijs zijn verplicht (punt % %)', s, x->>'id'; end if;
    if x->>'uitslag' = 'aanpassen' then
      if s = 'aanbeveling' then
        select status into st from public.marketing_aanbevelingen where id = (x->>'id')::bigint;
        mag := case when st = 'open' then array['titel','wat','waarom','impact','impact_uitleg','inspanning','kosten','wie','termijn','uitvoer_plan','handmatig_deel'] else array['handmatig_deel'] end;
      elsif s = 'zoekwoord' then mag := array['oordeel','onderbouwing','alternatief','pagina'];
      else
        select soort into bsoort from public.marketing_ads_bevindingen where id = (x->>'id')::bigint;
        mag := case bsoort when 'advertentie' then array['bevinding','voorstel','oordeel','stand'] when 'uitsluiting' then array['woord','toelichting','bedrag','campagne'] when 'vervanging' then array['naar','bewijs','pagina'] else array['zoekwoord','past','volume','cpc','concurrenten','pagina'] end;
      end if;
      if coalesce(x->'wijziging','{}') = '{}' then raise exception 'Bij aanpassen hoort de nieuwe tekst in wijziging (punt % %)', s, x->>'id'; end if;
      if exists (select 1 from jsonb_object_keys(x->'wijziging') k where k <> all (mag)) then raise exception 'Alleen deze velden mogen wijzigen bij punt % %: %', s, x->>'id', mag; end if;
      if x->'wijziging' ? 'impact' and x->'wijziging'->>'impact' not in ('hoog','middel','laag') then raise exception 'impact moet hoog, middel of laag zijn'; end if;
      if x->'wijziging' ? 'termijn' and x->'wijziging'->>'termijn' not in ('quick_win','30_dagen','90_dagen') then raise exception 'termijn klopt niet'; end if;
      if s = 'zoekwoord' and x->'wijziging' ? 'oordeel' and x->'wijziging'->>'oordeel' not in ('Goed','Houden maar verbeteren','Slecht: vervangen','Slecht: stoppen','Te weinig data') then raise exception 'oordeel klopt niet'; end if;
    end if;
    f := public.marketing_herkeur_feiten(s, (x->>'id')::bigint);
    insert into public.marketing_herkeuringen (run_id, agent_id, soort, item_id, uitslag, reden, bewijs, wijziging, vinger, kosten)
    values (p_run, p_agent, s, (x->>'id')::bigint, x->>'uitslag', x->>'reden', x->>'bewijs', case when x->>'uitslag' = 'aanpassen' then x->'wijziging' else '{}' end, f->>'vinger', (f->>'kosten')::numeric)
    on conflict (run_id, soort, item_id) do update set uitslag = excluded.uitslag, reden = excluded.reden, bewijs = excluded.bewijs, wijziging = excluded.wijziging, op = now(), beoordeeld_op = now(), automatisch = false,
      vinger = excluded.vinger, kosten = excluded.kosten, controleur = null, controleur_reden = null where public.marketing_herkeuringen.toegepast_op is null;
  end loop;
  return jsonb_build_object('ingeleverd', jsonb_array_length(p), 'nog_te_doen', public.marketing_herkeur_rest(p_run, p_agent));
end $$;

create or replace function public.marketing_herkeur_rest(p_run bigint, p_agent text) returns int
language sql stable set search_path to '' as $$
  select count(*)::int from public.v_marketing_na_te_kijken k where k.agent_id = p_agent
    and not exists (select 1 from public.marketing_herkeuringen h where h.run_id = p_run and h.soort = k.soort and h.item_id = k.item_id)
$$;

-- Agent 13: akkoord of afgekeurd per afwijkende uitslag. Daarna past de database de goedgekeurde teksten aan.
create or replace function public.marketing_herkeur_controle(p_run bigint, p jsonb) returns jsonb
language plpgsql set search_path to '' as $$
declare h public.marketing_herkeuringen; w jsonb; o jsonb; n int := 0;
begin
  update public.marketing_herkeuringen t set controleur = x->>'oordeel', controleur_reden = x->>'reden'
    from jsonb_array_elements(p) x where t.id = (x->>'id')::bigint and t.run_id = p_run and t.toegepast_op is null;
  for h in select * from public.marketing_herkeuringen where run_id = p_run and uitslag = 'aanpassen' and controleur = 'akkoord' and toegepast_op is null for update loop
    w := h.wijziging; o := null;
    if h.soort = 'aanbeveling' then
      select jsonb_object_agg(k, to_jsonb(a)->k) into o from public.marketing_aanbevelingen a, jsonb_object_keys(w) k
        where a.id = h.item_id and a.status in ('open','goedgekeurd') and (a.status = 'open' or not w ?| array['titel','wat','waarom','uitvoer_plan','impact','impact_uitleg','inspanning','kosten','wie','termijn']) and coalesce(a.uitvoer_status,'') not in ('wacht','bezig');
      if o is null then continue; end if;   -- intussen goedgekeurd of afgehandeld: niets meer aanpassen
      update public.marketing_aanbevelingen set titel = coalesce(w->>'titel', titel), wat = coalesce(w->>'wat', wat), waarom = coalesce(w->>'waarom', waarom), impact = coalesce(w->>'impact', impact), impact_uitleg = coalesce(w->>'impact_uitleg', impact_uitleg),
        inspanning = coalesce(w->>'inspanning', inspanning), kosten = coalesce(w->>'kosten', kosten), wie = coalesce(w->>'wie', wie), termijn = coalesce(w->>'termijn', termijn), uitvoer_plan = coalesce(w->>'uitvoer_plan', uitvoer_plan),
        handmatig_deel = coalesce(w->>'handmatig_deel', handmatig_deel), herzien_op = now() where id = h.item_id;
    elsif h.soort = 'zoekwoord' then
      select jsonb_object_agg(k, to_jsonb(z)->k) into o from public.marketing_zoekwoord_oordeel z, jsonb_object_keys(w) k where z.id = h.item_id;
      update public.marketing_zoekwoord_oordeel set oordeel = coalesce(w->>'oordeel', oordeel), onderbouwing = coalesce(w->>'onderbouwing', onderbouwing), alternatief = coalesce(w->>'alternatief', alternatief), pagina = coalesce(w->>'pagina', pagina), bijgewerkt = now() where id = h.item_id;
    else
      select jsonb_object_agg(k, b.data->k) into o from public.marketing_ads_bevindingen b, jsonb_object_keys(w) k where b.id = h.item_id;
      update public.marketing_ads_bevindingen set data = data || w, bijgewerkt = now() where id = h.item_id;
    end if;
    update public.marketing_herkeuringen set oud = o, toegepast_op = now(), vinger = public.marketing_herkeur_feiten(h.soort, h.item_id)->>'vinger' where id = h.id;
    n := n + 1;
  end loop;
  return jsonb_build_object('teksten_aangepast', n, 'nog_te_controleren', (select count(*) from public.marketing_herkeuringen where run_id = p_run and uitslag <> 'klopt' and controleur is null));
end $$;

-- Agent 01: stand van Google Ads bijwerken. Alleen verschillen en de cijfers van de laatste 90 dagen.
create or replace function public.marketing_ads_stand_bijwerken(p jsonb) returns jsonb
language plpgsql set search_path to '' as $$
declare x jsonb; dag date := (now() at time zone 'Europe/Amsterdam')::date; n_c int := 0; n_w int := 0; weg jsonb := '[]'; hit int; g jsonb := coalesce(p->'cijfers','[]');
begin
  for x in select * from jsonb_array_elements(coalesce(p->'wijzigingen','[]')) loop
    if x->>'soort' = 'zoekwoord' then
      if x->>'status' not in ('aan','gepauzeerd','verwijderd') then raise exception 'status klopt niet: %', x; end if;
      update public.marketing_ads_zoekwoorden_stand set status = x->>'status', groep_status = coalesce(x->>'groep_status', groep_status)
        where campagne = x->>'campagne' and coalesce(groep,'') = coalesce(x->>'groep','') and lower(zoekwoord) = lower(x->>'woord') and match = x->>'match';
      if not found then insert into public.marketing_ads_zoekwoorden_stand (campagne, groep, groep_status, zoekwoord, match, status, impr_90d, klikken_90d, kosten_90d, stand_op)
        values (x->>'campagne', x->>'groep', x->>'groep_status', x->>'woord', x->>'match', x->>'status', 0, 0, 0, dag); end if;
    elsif x->>'soort' = 'groep' then
      update public.marketing_ads_zoekwoorden_stand set groep_status = x->>'status' where campagne = x->>'campagne' and groep = x->>'groep';
    elsif x->>'soort' = 'uitsluiting' then
      if coalesce((x->>'weg')::boolean, false) then
        delete from public.marketing_ads_uitsluitingen_stand where campagne = x->>'campagne' and niveau = x->>'niveau' and coalesce(groep,'') = coalesce(x->>'groep','') and lower(woord) = lower(x->>'woord') and match = x->>'match';
      elsif not exists (select 1 from public.marketing_ads_uitsluitingen_stand where campagne = x->>'campagne' and niveau = x->>'niveau' and coalesce(groep,'') = coalesce(x->>'groep','') and lower(woord) = lower(x->>'woord') and match = x->>'match') then
        insert into public.marketing_ads_uitsluitingen_stand (campagne, niveau, groep, woord, match, stand_op) values (x->>'campagne', x->>'niveau', x->>'groep', x->>'woord', x->>'match', dag);
      end if;
    else raise exception 'Onbekende soort: %', x; end if;
    n_w := n_w + 1;
  end loop;
  if jsonb_array_length(g) > 0 then
    -- g is de volledige lijst zoekwoorden met kosten; al het andere had dus geen kosten
    update public.marketing_ads_zoekwoorden_stand set impr_90d = 0, klikken_90d = 0, kosten_90d = 0 where coalesce(kosten_90d,0) <> 0 or coalesce(klikken_90d,0) <> 0;
    for x in select * from jsonb_array_elements(g) loop
      update public.marketing_ads_zoekwoorden_stand set impr_90d = (x->>'impr')::int, klikken_90d = (x->>'klikken')::int, kosten_90d = (x->>'kosten')::numeric, qs = coalesce(x->>'qs', qs)
        where id = (select min(id) from public.marketing_ads_zoekwoorden_stand where campagne = x->>'campagne' and coalesce(groep,'') = coalesce(x->>'groep','') and lower(zoekwoord) = lower(x->>'zoekwoord') and match = x->>'match');
      get diagnostics hit = row_count;
      if hit = 0 then weg := weg || x; else n_c := n_c + 1; end if;
    end loop;
    update public.marketing_zoekwoord_oordeel z set kosten_90d = q.k, klikken_90d = q.c, qs = coalesce(q.qs, z.qs), periode = 'laatste 90 dagen t/m ' || to_char(dag - 1, 'DD-MM-YYYY')
      from (select z2.id, sum(s.kosten_90d) k, sum(s.klikken_90d) c, (max(s.qs) filter (where s.status = 'aan'))::text qs from public.marketing_zoekwoord_oordeel z2 join public.marketing_ads_zoekwoorden_stand s
        on s.campagne = z2.campagne and lower(s.zoekwoord) = lower(z2.zoekwoord) and s.match = case lower(z2.match) when 'exact' then 'exact' when 'phrase' then 'woordgroep' else 'breed' end group by z2.id) q where q.id = z.id;
  end if;
  update public.marketing_zoekwoord_oordeel z set status = case when q.aan then 'enabled' else 'paused' end
    from (select z2.id, bool_or(s.status = 'aan') aan from public.marketing_zoekwoord_oordeel z2 join public.marketing_ads_zoekwoorden_stand s
      on s.campagne = z2.campagne and lower(s.zoekwoord) = lower(z2.zoekwoord) and s.match = case lower(z2.match) when 'exact' then 'exact' when 'phrase' then 'woordgroep' else 'breed' end group by z2.id) q
    where q.id = z.id and q.aan <> (z.status ilike 'enabled%');
  if coalesce((p->>'volledig')::boolean, false) then
    update public.marketing_ads_zoekwoorden_stand set stand_op = dag where stand_op is distinct from dag;
    update public.marketing_ads_uitsluitingen_stand set stand_op = dag where stand_op is distinct from dag;
  end if;
  return jsonb_build_object('wijzigingen', n_w, 'cijfers', n_c, 'niet_gevonden', weg);
end $$;

-- Een agent kan pas inleveren als al zijn punten zijn nagekeken.
do $$ declare d text; begin
  d := pg_get_functiondef('public.marketing_agent_klaar(bigint,text,jsonb)'::regprocedure);
  if d not like '%marketing_herkeur_rest%' then
    d := replace(d, E'  for c in select * from public.marketing_controles where agent_id = p_agent and actief loop',
      E'  if public.marketing_herkeur_rest(p_run, p_agent) > 0 then raise exception ''Nog % punten niet nagekeken; haal ze op met marketing_herkeur_lijst'', public.marketing_herkeur_rest(p_run, p_agent); end if;\n'
      || E'  if p_agent = ''13'' and exists (select 1 from public.marketing_herkeuringen where run_id = p_run and uitslag <> ''klopt'' and controleur is null) then raise exception ''Er zijn nog afwijkende uitslagen zonder oordeel; gebruik marketing_herkeur_controle''; end if;\n\n'
      || E'  for c in select * from public.marketing_controles where agent_id = p_agent and actief loop');
    if d not like '%marketing_herkeur_rest%' then raise exception 'marketing_agent_klaar niet aangepast'; end if;
    execute d;
  end if;
end $$;

-- De kernpunten boven het oordeel vervangen; de vorige versie blijft bewaard
create or replace function public.marketing_kernpunten_bijwerken(p_kernpunten jsonb, p_periode text) returns text
language plpgsql set search_path to '' as $$
begin
  if jsonb_typeof(p_kernpunten) <> 'array' or jsonb_array_length(p_kernpunten) not between 3 and 9
     or exists (select 1 from jsonb_array_elements(p_kernpunten) x where coalesce(x->>'kop','') = '' or x->>'nr' is null) then
    raise exception 'Geef 3 tot 9 kernpunten met nr, kop en tekst'; end if;
  update public.marketing_ads_bevindingen set data = data || jsonb_build_object('kernpunten_vorige', data->'kernpunten', 'kernpunten', p_kernpunten, 'periode', p_periode), bijgewerkt = now()
    where id = (select min(id) from public.marketing_ads_bevindingen where data ? 'kernpunten');
  return 'ok';
end $$;
revoke execute on function public.marketing_kernpunten_bijwerken(jsonb,text) from public, anon, authenticated;

revoke execute on function public.marketing_uitsluiting_op(text,text), public.marketing_woord_stand(text), public.marketing_herkeur_feiten(text,bigint), public.marketing_herkeur_lijst(bigint,text,int),
  public.marketing_herkeuren(bigint,text,jsonb), public.marketing_herkeur_rest(bigint,text), public.marketing_herkeur_controle(bigint,jsonb), public.marketing_ads_stand_bijwerken(jsonb) from public, anon, authenticated;

-- Opdrachten van de agents
update public.marketing_agents set instructie = instructie || E'\nNAKIJKEN WAT ER AL STAAT (eis eigenaar 24 dec 2026). Agents 04 t/m 08 kijken elke dag na of de open aanbevelingen en het oordeel over zoekwoorden en advertenties nog kloppen. Haal je punten op met select marketing_herkeur_lijst(<run>, ''<agent>''), lever in met select marketing_herkeuren(<run>, ''<agent>'', $json$[...]$json$::jsonb), in porties van hoogstens 25, en herhaal tot nog_te_doen 0 is. Doe dit na je gewone analyse, zodat je de cijfers van vandaag gebruikt. Punten waar niets aan veranderde legt de database zelf vast; die krijg je niet te zien.\nPer punt: {soort, id, uitslag, reden, bewijs, wijziging}. Vraag je twee dingen af: klopt het feitelijk nog, en zou je het vandaag nog steeds adviseren? Een punt klopt niet omdat het er al stond.\n- klopt: de feiten kloppen en het is nog steeds een goed advies.\n- aanpassen: goed advies, maar tekst, cijfers of plan zijn verouderd. Zet in wijziging alleen de velden die veranderen, met de volledige nieuwe tekst. Maak een uitvoer_plan alleen kleiner of juister, voeg nooit een nieuwe ingreep toe, en laat de zin die met "Opmerking:" begint staan.\n- wachten: goed advies, maar nu niet uitvoeren. Zeg waarop en tot wanneer.\n- vervallen: al gedaan, niet meer mogelijk, of volgens de cijfers geen goed advies meer. Zeg welke van de drie.\n- onbekend: via de koppelingen niet na te gaan. Zeg wat iemand zelf moet bekijken.\nreden: 1 of 2 korte zinnen voor de eigenaar, zonder jargon. bewijs: cijfer, logboeknummer, URL of tabel, met datum. Alleen wat je echt hebt gezien telt. Twijfel tussen klopt en onbekend is onbekend.\n\nPOSITIE IN GOOGLE (eis eigenaar 24 dec 2026: nooit twee verschillende posities). De positie van Koreman komt altijd uit v_marketing_eigen_positie (Search Console, nieuwste periode, echt gemeten gemiddelde), nooit uit Semrush of een andere bron. Schrijf: Koreman staat gemiddeld op plek 19,1 (Search Console, <periode>). Staat het woord daar niet in, schrijf dan: Koreman: niet gemeten in Search Console. Posities van concurrenten zijn schattingen van Semrush: noem ze apart, met de naam ervoor en plek ervoor (Brokking plek 3), en zet nooit een los getal neer. Een tekst met een andere positie voor Koreman is verouderd: aanpassen.', bijgewerkt_op = now()
  where id = '00' and instructie not like '%NAKIJKEN WAT ER AL STAAT%';
update public.marketing_agents set instructie = instructie || E'\n5. STAND VAN GOOGLE ADS BIJWERKEN (elke dag). a. Lees resource_type history vanaf de dag vóór max(stand_op) in marketing_ads_zoekwoorden_stand, en marketing_ads_wijzigingen met uitgevoerd_op vanaf die dag. Neem elk zoekwoord, elke uitsluiting en elke groep die daarin veranderde mee als wijziging; twijfel je over de stand, lees dan die ene campagne met campaign_and_resource_get (campaign_detail_level ad_group). b. Haal AW KeywordViewQsMetrics op, laatste 90 dagen, filter Cost > 0: Campaignname, Adgroupname, Keyword, Matchtype, Qualityscore, Impressions, Clicks, Cost. c. Schrijf met select marketing_ads_stand_bijwerken($json${"volledig": true, "wijzigingen": [{"soort":"zoekwoord","campagne","groep","groep_status","woord","match","status"} | {"soort":"groep","campagne","groep","status"} | {"soort":"uitsluiting","campagne","niveau","groep","woord","match","weg":true|false}], "cijfers": [{"campagne","groep","zoekwoord","match","impr","klikken","kosten","qs"}]}$json$::jsonb). Campagnenaam zonder " - Warketeer" of " - Koreman"; gebruik voor groep, match (exact, woordgroep, breed) en status (aan, gepauzeerd, verwijderd) precies de schrijfwijze die al in de tabel staat. Zet volledig alleen op true als a en b allebei gelukt zijn. Staat er iets in niet_gevonden, zoek dan uit waarom. Status aan of uit komt nooit uit KeywordViewQsMetrics: dat rapport toont ook uitsluitingen als zoekwoord.', bijgewerkt_op = now()
  where id = '01' and instructie not like '%STAND VAN GOOGLE ADS BIJWERKEN%';
update public.marketing_agents set instructie = instructie || E'\nNAKIJKEN: jouw punten zijn de aanbevelingen over Google Ads en de advertentiepunten uit het oordeel. Leg elke kaart naast het logboek (marketing_ads_wijzigingen), campagnes_stand, zoekwoorden_28d en de feiten in de lijst. Kijk ook of twee kaarten hetzelfde vragen of elkaar tegenspreken. Budget: ongeveer 1.000 euro per maand; past een advies daar nog in?', bijgewerkt_op = now() where id = '04' and instructie not like '%NAKIJKEN: jouw punten%';
update public.marketing_agents set instructie = instructie || E'\nNAKIJKEN: jouw punten zijn het oordeel per zoekwoord en de voorstellen om woorden te vervangen, toe te voegen of uit te sluiten. Gebruik kosten, klikken, kwaliteit en uitsluitingen uit de feiten, plus de zoektermen. Hooguit een klein bedrag of enkele klikken is geen bewijs voor een ander oordeel: dan blijft het oordeel staan, of het wordt Te weinig data. Raad geen pauze aan binnen 4 weken na het aanzetten. Een woord dat uitstaat met een oordeel dat daarbij past, klopt. Staat een woord aan en is het uitgesloten, dan kan het niets opleveren: zeg dat. Is een voorgesteld woord al toegevoegd of al uitgesloten, dan is dat voorstel vervallen. In alternatief leest de pagina elk woord tussen aanhalingstekens als voorstel, tenzij er direct achter staat: staat al aan, is uitgesloten, of is niet nodig.', bijgewerkt_op = now() where id = '05' and instructie not like '%NAKIJKEN: jouw punten%';
update public.marketing_agents set instructie = instructie || E'\nNAKIJKEN: jouw punten zijn de aanbevelingen over vindbaarheid, inhoud en AI-zichtbaarheid. Kijk op de site of in Shopify of het al gedaan is (bestaat de collectie of pagina al, wat is de titel nu).', bijgewerkt_op = now() where id = '06' and instructie not like '%NAKIJKEN: jouw punten%';
update public.marketing_agents set instructie = instructie || E'\nNAKIJKEN: jouw punten zijn de aanbevelingen over de website. Test zelf wat je kunt lezen (doorverwijzingen, pagina, titel) en gebruik dat als bewijs.', bijgewerkt_op = now() where id = '07' and instructie not like '%NAKIJKEN: jouw punten%';
update public.marketing_agents set instructie = instructie || E'\nNAKIJKEN: jouw punten zijn de aanbevelingen over meten. Conversieacties en hun instelling lees je met campaign_and_resource_get resource_type conversion_types; de koppeling met Analytics herken je aan cijfers die binnenkomen.', bijgewerkt_op = now() where id = '08' and instructie not like '%NAKIJKEN: jouw punten%';
update public.marketing_agents set instructie = instructie || E'\n6. Nagekeken punten. Lees select h.* from marketing_herkeuringen h where run_id = <run> and uitslag <> ''klopt'' and controleur is null, met het punt zelf erbij. Controleer elk bewijs bij de bron: staat het echt in het logboek, is het woord echt uitgesloten, klopt het bedrag? Controleer bij aanpassen of de nieuwe tekst niets toevoegt aan het plan en geen ander advies tegenspreekt. Neem daarnaast 5 willekeurige punten met uitslag klopt die niet automatisch zijn en kijk of jij hetzelfde zou zeggen; zo niet, keur ze af. Lever in met select marketing_herkeur_controle(<run>, $json$[{"id": <id van de herkeuring>, "oordeel": "akkoord"|"afgekeurd", "reden": "..."}]$json$::jsonb), voordat je inlevert met marketing_agent_klaar.', bijgewerkt_op = now() where id = '13' and instructie not like '%6. Nagekeken punten%';
update public.marketing_agents set instructie = instructie || E'\n6. Noem onder ## Bewaking in één zin wat het nakijken opleverde (select uitslag, count(*) from marketing_herkeuringen where run_id = <run> and controleur is distinct from ''afgekeurd'' group by 1), bijvoorbeeld: Van de 23 aanbevelingen kloppen er 19, 2 zijn aangepast en 2 zijn niet meer nodig. Reken aanbevelingen en zoekwoorden apart. Baseer een actie nooit op een aanbeveling met uitslag vervallen of wachten.', bijgewerkt_op = now() where id = '14' and instructie not like '%6. Noem onder ## Bewaking%';
update public.marketing_agents set instructie = instructie || E'\nTEKSTEN BLIJVEN ACTUEEL: noem in onderbouwing nooit de kosten, klikken of vertoningen van het woord zelf; die staan al boven de kaart en schuiven elke dag. Cijfers van zoektermen mogen wel, met de datum van de meting erbij. Het kwaliteitscijfer in de tekst moet gelijk zijn aan qs.', bijgewerkt_op = now() where id = '05' and instructie not like '%TEKSTEN BLIJVEN ACTUEEL%';
update public.marketing_agents set instructie = instructie || E'\n7. Kernpunten boven het oordeel (marketing_ads_bevindingen, data ? kernpunten). Lees ze elke dag en vergelijk ze met het logboek, de campagnestand en de 90-dagencijfers van vandaag. Klopt er iets niet meer, schrijf dan de hele lijst opnieuw met select marketing_kernpunten_bijwerken($json$[{"nr","kop","tekst"}]$json$::jsonb, ''laatste 90 dagen (van t/m)''). Verander alleen wat verouderd is, voeg geen nieuw advies toe.', bijgewerkt_op = now() where id = '13' and instructie not like '%7. Kernpunten boven het oordeel%';
