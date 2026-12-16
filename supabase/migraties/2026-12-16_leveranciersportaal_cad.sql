-- Leveranciersportaal, deel 2. Veilig om opnieuw te draaien.
-- 1. Meer gegevens van de inkooporder overnemen in het portaal: de volledige omschrijving (regel + artikel), en maat,
--    vorm, kleur en kwaliteit worden uit die tekst gehaald als ze niet apart op het artikel staan (IOne-orders).
--    Regelnummers tellen nu gewoon 1, 2, 3. De interne notitie op een regel ("Verkocht aan …") gaat NIET meer naar
--    de leverancier.
-- 2. Concept-inkooporders doorzetten naar het portaal (knop op de inkooporder): de leverancier ziet de order als
--    "not placed yet", uploadt de CAD per regel en Koreman keurt die in het portaal goed of af. Daarna plaats je de
--    inkooporder zoals altijd (status Verstuurd).

create table if not exists public.lp_doorgezet (
  inkooporder_id bigint primary key references public.inkooporders(id) on delete cascade,
  op             timestamptz not null default now(),
  opmerking      text
);
alter table public.lp_doorgezet enable row level security;
drop policy if exists "ingelogd_alles" on public.lp_doorgezet;
create policy "ingelogd_alles" on public.lp_doorgezet for all to authenticated using (true) with check (true);

alter table public.lp_fotos add column if not exists soort text not null default 'foto';
alter table public.lp_fotos add column if not exists cad_status text;
alter table public.lp_fotos add column if not exists cad_opmerking text;
alter table public.lp_fotos add column if not exists beoordeeld_op timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'lp_fotos_soort_check') then
    alter table public.lp_fotos add constraint lp_fotos_soort_check check (soort in ('foto', 'cad'));
    alter table public.lp_fotos add constraint lp_fotos_cad_status_check check (cad_status in ('pending', 'approved', 'rejected'));
  end if;
end $$;

-- Zichtbaar in het portaal: verstuurde orders, portaal-orders en doorgezette concepten
create or replace function public.lp_po_zichtbaar(p_id bigint, p_status text, p_ontvangen date, p_orderdatum date)
returns boolean language sql stable set search_path = '' as $$
  select (p_status not in ('concept','geannuleerd') or exists (select 1 from public.lp_orders o where o.inkooporder_id = p_id)
          or (p_status = 'concept' and exists (select 1 from public.lp_doorgezet d where d.inkooporder_id = p_id)))
     and (p_status <> 'ontvangen' or coalesce(p_ontvangen, p_orderdatum) >= current_date - 120)
$$;

-- Twee teksten onder elkaar, dubbele regels één keer, en zonder klantnamen (de leverancier mag geen klanten zien)
create or replace function public.lp_tekst_samen(a text, b text) returns text language plpgsql stable set search_path = '' as $$
declare t text; k record;
begin
  select string_agg(l, E'\n' order by n) into t from (
    select min(l) l, min(n) n from (
      select btrim(l) l, n from unnest(string_to_array(concat_ws(E'\n', a, b), E'\n')) with ordinality x(l, n)) y
     where l <> '' group by lower(l)) z;
  if coalesce(t, '') = '' then return null; end if;
  for k in select n from (select btrim(naam) n from public.klanten union select btrim(contactpersoon) from public.klanten) x
            where length(n) >= 5 and position(lower(n) in lower(t)) > 0 order by length(n) desc loop
    t := regexp_replace(t, '(?<![[:alnum:]])' || regexp_replace(k.n, '([^[:alnum:][:space:]])', '\\\1', 'g') || '(?![[:alnum:]])', '', 'gi');
  end loop;
  select string_agg(l, E'\n' order by n) into t from (
    select btrim(regexp_replace(l, '[ \t]{2,}', ' ', 'g'), ' -–·,/') l, n from unnest(string_to_array(t, E'\n')) with ordinality x(l, n)) y
   where l <> '' and lower(l) not in ('custom', 'for', 'voor')
     -- regels met een prijs of bedrag (verkoopprijzen, kortingen) gaan niet naar de leverancier
     and l !~* '\m(prijs|prijzen|price|verkoop|korting|discount|marge|margin|inkoop)|€|\mEUR(O)?\M|\$|\mUSD\M|\d\s*,-';
  return nullif(t, '');
end $$;

-- Maat, vorm, kleur en kwaliteit uit een vrije omschrijving halen (zoals "Shape: Round 200cm", "160x230", "ARS colour: 1: G099 / 2: G017")
create or replace function public.lp_uit_tekst(t text) returns jsonb language plpgsql immutable set search_path = '' as $$
declare m text[]; w numeric; l numeric; vorm text; kleur text; kw text; spec text; s text := coalesce(t, '');
begin
  m := regexp_match(s, '(\d{2,4})\s*(?:cm)?\s*[xX×]\s*(\d{2,4})');
  if m is not null then w := m[1]::numeric; l := m[2]::numeric;
  else
    m := regexp_match(s, '(?:round|rond)[^\n\d]{0,12}(\d{2,4})\s*cm|(\d{2,4})\s*cm\s*(?:round|rond)|[øØ]\s*(\d{2,4})', 'i');
    if m is not null then w := coalesce(m[1], m[2], m[3])::numeric; l := w; vorm := 'round'; end if;
  end if;
  m := regexp_match(s, '(?:shape|vorm)\s*:\s*([^\n]+)', 'i');
  if m is not null then
    vorm := case when m[1] ~* 'round|rond' then 'round' when m[1] ~* 'oval|ovaal' then 'oval' when m[1] ~* 'rect|recht|square' then 'rectangle' else 'custom' end;
  end if;
  m := regexp_match(s, 'colou?rs?\M\s*:?\s*([^\n]+)', 'i');
  if m is not null then kleur := btrim(m[1]); end if;
  m := regexp_match(s, 'quality\s*:\s*([^\n]+)', 'i');
  if m is not null then kw := btrim(m[1]); end if;
  m := regexp_match(s, 'specification\s*:\s*((?:(?!quality\s*:)[^\n])+)', 'i');
  if m is not null then spec := btrim(m[1]); end if;
  if kw is null and spec is null then
    m := regexp_match(s, '(hand[ -]?tufted|hand[ -]?loom(?:ed)?|hand[ -]?knotted|hand[ -]?woven|handgeknoopt|handgetuft)', 'i');
    if m is not null then kw := initcap(m[1]); end if;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('widthCm', w, 'lengthCm', l, 'shape', vorm, 'color', left(kleur, 120),
    'quality', left(nullif(concat_ws(', ', spec, kw), ''), 120)));
end $$;

-- ===================================================================== alles wat de gebruiker mag zien (vervangt de eerdere versie)

create or replace function public.lp_laden(w jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare lev bigint := (w->>'lev')::bigint; adm boolean := w->>'rol' = 'admin'; res jsonb;
begin
  with po as (
    select p.* from public.inkooporders p
     where (adm or p.leverancier_id = lev) and public.lp_po_zichtbaar(p.id, p.status, p.ontvangen_op, p.orderdatum)
  ), reg as (
    select r.id, r.inkooporder_id, r.omschrijving, r.aantal, r.aantal_ontvangen, r.prijs, r.foto_pad, r.volgorde, r.notitie,
           p.leverancier_id, p.status po_status, p.referentie, p.productie_verwacht_op, p.ontvangen_op,
           l.status lp_status, l.goedkeuring, l.bevestigd_op, l.productie_start, l.verwacht_klaar, l.klaar_op, l.notitie_lev,
           coalesce(l.gegevens, '{}'::jsonb) g, l.zending_id, l.colli, l.netto_kg, l.bruto_kg, l.aangemaakt_door, l.bijgewerkt_op,
           (p.status = 'concept' and lo.inkooporder_id is not null) bewerkbaar,
           (p.status = 'concept' and lo.inkooporder_id is null) vooraf, lo.inkooporder_id is not null portaal_order,
           row_number() over (partition by r.inkooporder_id order by r.volgorde, r.id) regelnr,
           public.lp_tekst_samen(r.omschrijving, a.omschrijving) tekst,
           public.lp_uit_tekst(concat_ws(E'\n', a.omschrijving, r.omschrijving)) t,
           (select case when count(*) = 0 then null when count(*) filter (where f.cad_status = 'pending') > 0 then 'pending'
                        else (array_agg(f.cad_status order by f.op desc, f.id desc))[1] end
              from public.lp_fotos f where f.inkoopregel_id = r.id and f.soort = 'cad') cad,
           not exists (select 1 from public.inkooporder_regels r2 join public.lp_regels l2 on l2.inkoopregel_id = r2.id
                        where r2.inkooporder_id = p.id and l2.verwacht_klaar is not null) po_datum_geldt,
           a.soort a_soort, a.naam a_naam, a.breedte_cm, a.lengte_cm, a.vorm, a.materiaal, a.techniek, a.kleuren, a.foto_pad a_foto,
           d.design_code_lev, d.naam d_naam, d.hoofdfoto_pad
      from public.inkooporder_regels r join po p on p.id = r.inkooporder_id
      left join public.lp_orders lo on lo.inkooporder_id = p.id
      left join public.lp_regels l on l.inkoopregel_id = r.id
      left join public.artikelen a on a.id = r.artikel_id
      left join public.designs d on d.id = a.design_id
  ), zend as (
    select z.* from public.lp_zendingen z where adm or z.leverancier_id = lev
  ), lv as (
    select l.* from public.leveranciers l
     where (adm and (l.actief or exists (select 1 from po where po.leverancier_id = l.id))) or l.id = lev
  )
  select jsonb_build_object(
    'version', 1,
    'users', coalesce((select jsonb_agg(u) from (
        select jsonb_strip_nulls(jsonb_build_object('id', 'a' || ac.id, 'username', ac.gebruikersnaam, 'name', ac.naam, 'email', ac.email, 'role', 'supplier',
               'supplierId', ac.leverancier_id::text, 'active', ac.actief, 'createdAt', ac.aangemaakt_op, 'salt', '', 'passwordHash', '')) u
          from public.lp_accounts ac where adm or ac.id = (w->>'acc')::bigint
        union all
        select jsonb_build_object('id', 'k' || au.id, 'username', coalesce(au.email, ''),
               'name', case when adm then coalesce(au.raw_user_meta_data->>'name', split_part(au.email, '@', 1)) else 'Koreman' end,
               'role', 'admin', 'active', true, 'createdAt', au.created_at, 'salt', '', 'passwordHash', '')
          from auth.users au) x), '[]'::jsonb),
    'suppliers', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', l.id::text, 'name', l.naam, 'contactName', l.contactpersoon,
               'email', l.email, 'phone', l.telefoon, 'address', l.adres, 'country', l.land, 'currency', coalesce(l.valuta, 'EUR'),
               'paymentTermsDays', l.betaaltermijn_dagen, 'createdAt', l.aangemaakt_op,
               'inPortal', exists (select 1 from po where po.leverancier_id = l.id) or exists (select 1 from public.lp_accounts ac where ac.leverancier_id = l.id)
                           or exists (select 1 from zend z where z.leverancier_id = l.id))) order by l.naam) from lv l), '[]'::jsonb),
    'orders', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', p.id::text, 'number', p.ordernummer::text || coalesce(' / ' || lo.lev_nummer, ''),
               'supplierId', p.leverancier_id::text, 'orderDate', p.orderdatum,
               'requiredBy', case when p.leverdatum ~ '^\d{4}-\d{2}-\d{2}$' then p.leverdatum end,
               'notes', nullif(concat_ws(E'\n', nullif(p.opmerking_lev, ''), case when p.leverdatum !~ '^\d{4}-\d{2}-\d{2}$' and p.leverdatum <> 'As soon as possible, unless otherwise stated' then 'Delivery: ' || p.leverdatum end), ''),
               'kind', coalesce(lo.soort, 'order'), 'createdBy', coalesce(lo.aangemaakt_door, 'koreman'), 'createdAt', p.aangemaakt_op,
               'managed', lo.inkooporder_id is null,
               'draft', case when p.status = 'concept' and lo.inkooporder_id is null then true end)) order by p.orderdatum desc, p.id desc)
          from po p left join public.lp_orders lo on lo.inkooporder_id = p.id), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
               'id', r.id::text, 'orderId', r.inkooporder_id::text, 'supplierId', r.leverancier_id::text, 'lineNo', r.regelnr,
               'kind', coalesce(r.g->>'kind', case r.a_soort when 'staal' then 'sample' when 'dienst' then 'other' else 'rug' end),
               'design', coalesce(r.g->>'design', nullif(concat_ws(' ', r.design_code_lev, case when r.design_code_lev is null then coalesce(r.d_naam, r.a_naam) end), ''),
                                  split_part(coalesce(r.omschrijving, 'Item'), E'\n', 1)),
               'description', case when r.g = '{}'::jsonb then r.tekst end,
               'quality', coalesce(r.g->>'quality', nullif(concat_ws(', ', r.materiaal, r.techniek), ''), r.t->>'quality'),
               'color', coalesce(r.g->>'color', (select string_agg(k->>'naam', ', ') from jsonb_array_elements(coalesce(r.kleuren, '[]'::jsonb)) k), r.t->>'color'),
               'shape', coalesce(r.g->>'shape', case when r.vorm is null then null when r.vorm = 'Rond' then 'round' when r.vorm = 'Ovaal' then 'oval'
                                 when r.vorm like 'Recht%' then 'rectangle' else 'custom' end, r.t->>'shape'),
               'widthCm', coalesce((r.g->>'widthCm')::numeric, r.breedte_cm, case when r.lengte_cm is null then (r.t->>'widthCm')::numeric end),
               'lengthCm', coalesce((r.g->>'lengthCm')::numeric, r.lengte_cm, case when r.breedte_cm is null then (r.t->>'lengthCm')::numeric end),
               'quantity', r.aantal, 'pricingUnit', coalesce(r.g->>'pricingUnit', 'piece'),
               'unitPrice', coalesce((r.g->>'unitPrice')::numeric, r.prijs),
               'customerReference', coalesce(r.g->>'customerReference', r.referentie),
               'koremanNote', case when adm or r.portaal_order then r.notitie end, 'supplierNote', r.notitie_lev,
               'status', public.lp_regel_status(r.po_status, r.lp_status, r.aantal, r.aantal_ontvangen),
               'confirmedDate', r.bevestigd_op, 'productionStartDate', r.productie_start,
               'expectedReadyDate', coalesce(r.verwacht_klaar, case when r.po_datum_geldt then r.productie_verwacht_op end), 'readyDate', r.klaar_op,
               'shipmentId', r.zending_id::text, 'packageNo', r.colli, 'netWeightKg', r.netto_kg, 'grossWeightKg', r.bruto_kg,
               'approval', r.goedkeuring, 'preOrder', case when r.vooraf then true end,
               'cad', coalesce(r.cad, case when r.vooraf then 'requested' end), 'createdBy', r.aangemaakt_door, 'managed', not r.bewerkbaar,
               'updatedAt', coalesce(r.bijgewerkt_op, now()),
               'photos', (select coalesce(jsonb_agg(f), '[]'::jsonb) from (
                    select jsonb_build_object('id', 'po' || r.id, 'url', 'pad:' || fp, 'at', now(), 'by', 'koreman', 'caption', 'Design (purchase order)') f
                      from (select coalesce(r.foto_pad, r.a_foto, r.hoofdfoto_pad) fp) x where fp is not null
                    union all
                    select jsonb_strip_nulls(jsonb_build_object('id', f.id::text, 'url', 'pad:' || f.pad, 'at', f.op, 'by', f.door, 'caption', f.bijschrift,
                             'kind', case when f.soort = 'cad' then 'cad' end, 'cadStatus', f.cad_status, 'cadNote', f.cad_opmerking))
                      from public.lp_fotos f where f.inkoopregel_id = r.id) y)
             )) order by r.inkooporder_id desc, r.volgorde, r.id) from reg r), '[]'::jsonb),
    'shipments', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', z.id::text, 'supplierId', z.leverancier_id::text, 'reference', z.referentie,
               'method', z.methode, 'carrier', z.vervoerder, 'trackingNumber', z.tracking, 'status', z.status, 'departureDate', z.vertrek,
               'etaDate', z.eta, 'arrivedDate', z.aankomst, 'notes', z.notities, 'createdBy', z.aangemaakt_door, 'createdAt', z.aangemaakt_op)) order by z.id) from zend z), '[]'::jsonb),
    'invoices', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', f.id::text, 'supplierId', f.leverancier_id::text, 'number', f.nummer,
               'date', f.datum, 'dueDate', f.vervaldatum, 'currency', f.valuta, 'shipmentId', f.zending_id::text, 'notes', f.notities, 'lines', f.regels,
               'payments', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', b.id::text, 'date', b.datum, 'amount', b.bedrag,
                                'reference', b.referentie, 'createdBy', b.door)) order by b.datum, b.id), '[]'::jsonb) from public.lp_betalingen b where b.factuur_id = f.id),
               'createdBy', f.aangemaakt_door, 'createdAt', f.aangemaakt_op)) order by f.datum, f.id)
          from public.lp_facturen f where adm or f.leverancier_id = lev), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(e) from (
        select jsonb_strip_nulls(jsonb_build_object('id', e.id::text, 'at', e.op, 'userId', e.door, 'supplierId', e.leverancier_id::text,
               'entity', e.entiteit, 'entityId', e.entiteit_id, 'text', e.tekst)) e
          from public.lp_events e where adm or e.leverancier_id = lev order by e.op desc, e.id desc limit 500) x), '[]'::jsonb)
  ) into res;
  return res;
end $$;

-- ===================================================================== CAD's (ontwerptekeningen)
-- addCad: {itemId, paden[], caption}   reviewCad: {itemId, photoId, approve, note} (alleen Koreman)
create or replace function public.lp_cad(p_token text, p_actie text, p jsonb default '{}'::jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare w jsonb := public.lp_wie(p_token); adm boolean := w->>'rol' = 'admin'; r record; i jsonb; n int := 0; f record; wat text;
begin
  select * into r from public.lp_regel(w, (p->>'itemId')::bigint);
  wat := left(split_part(coalesce(r.gegevens->>'design', r.omschrijving, ''), E'\n', 1), 60);
  if p_actie = 'addCad' then
    for i in select value from jsonb_array_elements(coalesce(p->'paden', '[]'::jsonb)) loop
      if (i #>> '{}') !~ ('^leveranciersportaal/' || r.lev || '/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$') then raise exception 'LP: Invalid file'; end if;
      insert into public.lp_fotos (inkoopregel_id, pad, bijschrift, door, soort, cad_status)
      values (r.id, i #>> '{}', nullif(p->>'caption', ''), w->>'uid', 'cad', case when adm then 'approved' else 'pending' end);
      n := n + 1;
    end loop;
    if n = 0 then raise exception 'LP: No file'; end if;
    perform public.lp_log(w, 'item', r.id::text, r.lev, 'CAD uploaded' || case when adm then '' else ' · waiting for approval by Koreman' end
      || coalesce(' · ' || nullif(p->>'caption', ''), ''), r.po_id, wat);
  elsif p_actie = 'reviewCad' then
    if not adm then raise exception 'LP: Only Koreman can do this'; end if;
    select * into f from public.lp_fotos where id = (p->>'photoId')::bigint and inkoopregel_id = r.id and soort = 'cad';
    if not found then raise exception 'LP: CAD not found'; end if;
    update public.lp_fotos set cad_status = case when (p->>'approve')::boolean then 'approved' else 'rejected' end,
           cad_opmerking = nullif(p->>'note', ''), beoordeeld_op = now() where id = f.id;
    perform public.lp_log(w, 'item', r.id::text, r.lev, case when (p->>'approve')::boolean then 'CAD approved by Koreman' else 'CAD rejected by Koreman' end
      || coalesce(' · ' || nullif(p->>'note', ''), ''), r.po_id, wat);
  else
    raise exception 'LP: Unknown action %', p_actie;
  end if;
  return jsonb_build_object('db', public.lp_laden(w), 'result', null);
end $$;

revoke execute on function public.lp_cad(text, text, jsonb) from public;
grant execute on function public.lp_cad(text, text, jsonb) to anon, authenticated;
do $$ declare f text; begin
  foreach f in array array['lp_po_zichtbaar(bigint,text,date,date)', 'lp_laden(jsonb)', 'lp_tekst_samen(text,text)', 'lp_uit_tekst(text)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
