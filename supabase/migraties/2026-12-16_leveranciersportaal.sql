-- Koppeling met het Koreman Leveranciersportaal (github.com/Cunqex/koreman-leveranciersportaal).
-- Veilig om opnieuw te draaien. Alleen nieuwe tabellen/functies (lp_*) en één nieuwe kolom op leveranciers.
--
-- Hoe het werkt
-- * Een inkooporder die verstuurd is (status niet 'concept'), komt automatisch in het portaal bij die leverancier.
--   Elke inkooporderregel is daar een tapijt/staal waarvan de leverancier de status bijhoudt.
-- * Wat de leverancier invult (bevestigd, in productie + verwachte klaardatum, klaar, verzonden, foto's, notities),
--   komt terug op de inkooporder: status, bevestigd_op, productie_verwacht_op, productie_klaar_op, verzonden_op,
--   en als regel bij "Updates" (inkooporder_updates). Ontvangen boek je zelf in het voorraadsysteem: dan staat het
--   in het portaal op "Delivered".
-- * Een order die de leverancier zelf invoert (uit mail/WhatsApp), wordt een concept-inkooporder (bron
--   'leveranciersportaal'). Na goedkeuring door Koreman in het portaal gaat hij naar 'bevestigd'.
-- * Zendingen, pakbonnen en facturen van de leverancier staan in lp_zendingen / lp_facturen.
-- * Leveranciers loggen in met een eigen gebruikersnaam (lp_accounts), NIET met Supabase Auth: zo blijven de
--   bestaande RLS-regels ("ingelogd = alles") veilig en ziet een leverancier alleen zijn eigen orders.
--   Koreman-medewerkers loggen in het portaal in met hun gewone voorraadsysteem-login (e-mail + wachtwoord).
-- * Het portaal praat alleen via lp_login / lp_logout / lp_api (security definer) met de database.
--   Foto's lopen via de edge function 'leveranciersportaal' (bucket media, map leveranciersportaal/).

create extension if not exists pgcrypto with schema extensions;

alter table public.leveranciers add column if not exists betaaltermijn_dagen int not null default 30;

create table if not exists public.lp_accounts (
  id              bigint generated always as identity primary key,
  gebruikersnaam  text not null,
  naam            text not null,
  email           text,
  leverancier_id  bigint not null references public.leveranciers(id) on delete cascade,
  wachtwoord      text not null,                 -- bcrypt
  actief          boolean not null default true,
  mislukt         int not null default 0,
  geblokkeerd_tot timestamptz,
  aangemaakt_op   timestamptz not null default now()
);
create unique index if not exists lp_accounts_naam_uniek on public.lp_accounts (lower(gebruikersnaam));

create table if not exists public.lp_sessies (
  token_hash   text primary key,
  account_id   bigint not null references public.lp_accounts(id) on delete cascade,
  verloopt_op  timestamptz not null,
  aangemaakt_op timestamptz not null default now()
);

create table if not exists public.lp_orders (
  inkooporder_id  bigint primary key references public.inkooporders(id) on delete cascade,
  soort           text not null default 'order' check (soort in ('order','proposal')),
  lev_nummer      text,
  aangemaakt_door text
);

create table if not exists public.lp_zendingen (
  id              bigint generated always as identity primary key,
  leverancier_id  bigint not null references public.leveranciers(id) on delete cascade,
  referentie      text not null,
  methode         text not null default 'sea' check (methode in ('sea','air','courier','road')),
  vervoerder      text,
  tracking        text,
  status          text not null default 'preparing' check (status in ('preparing','shipped','arrived')),
  vertrek         date,
  eta             date,
  aankomst        date,
  notities        text,
  aangemaakt_door text,
  aangemaakt_op   timestamptz not null default now()
);

create table if not exists public.lp_regels (
  inkoopregel_id  bigint primary key references public.inkooporder_regels(id) on delete cascade,
  status          text check (status in ('new','confirmed','in_production','ready','shipped','delivered','on_hold','cancelled')),
  goedkeuring     text check (goedkeuring in ('pending','approved','rejected')),
  bevestigd_op    date,
  productie_start date,
  verwacht_klaar  date,
  klaar_op        date,
  notitie_lev     text,
  gegevens        jsonb not null default '{}'::jsonb,   -- door de leverancier ingevoerde regel: design, maat, kleur, ...
  zending_id      bigint references public.lp_zendingen(id) on delete set null,
  colli           text,
  netto_kg        numeric,
  bruto_kg        numeric,
  aangemaakt_door text,
  bijgewerkt_op   timestamptz not null default now()
);

create table if not exists public.lp_fotos (
  id              bigint generated always as identity primary key,
  inkoopregel_id  bigint not null references public.inkooporder_regels(id) on delete cascade,
  pad             text not null,
  bijschrift      text,
  door            text,
  op              timestamptz not null default now()
);

create table if not exists public.lp_facturen (
  id              bigint generated always as identity primary key,
  leverancier_id  bigint not null references public.leveranciers(id) on delete cascade,
  nummer          text not null,
  datum           date not null,
  vervaldatum     date,
  valuta          text not null default 'EUR',
  zending_id      bigint references public.lp_zendingen(id) on delete set null,
  notities        text,
  regels          jsonb not null default '[]'::jsonb,
  aangemaakt_door text,
  aangemaakt_op   timestamptz not null default now(),
  unique (leverancier_id, nummer)
);

create table if not exists public.lp_betalingen (
  id          bigint generated always as identity primary key,
  factuur_id  bigint not null references public.lp_facturen(id) on delete cascade,
  datum       date not null,
  bedrag      numeric not null check (bedrag > 0),
  referentie  text,
  door        text,
  op          timestamptz not null default now()
);

create table if not exists public.lp_events (
  id              bigint generated always as identity primary key,
  op              timestamptz not null default now(),
  door            text,
  leverancier_id  bigint,
  entiteit        text not null,
  entiteit_id     text not null,
  tekst           text not null
);
create index if not exists lp_events_lev on public.lp_events (leverancier_id, op desc);

-- RLS: medewerkers (ingelogd) mogen alles, zoals op de rest van het voorraadsysteem. anon heeft geen toegang;
-- leveranciers komen alleen via de functies hieronder binnen.
do $$ declare t text; begin
  foreach t in array array['lp_accounts','lp_sessies','lp_orders','lp_zendingen','lp_regels','lp_fotos','lp_facturen','lp_betalingen','lp_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "ingelogd_alles" on public.%I', t);
    if t not in ('lp_accounts','lp_sessies') then
      execute format('create policy "ingelogd_alles" on public.%I for all to authenticated using (true) with check (true)', t);
    else
      -- wachtwoorden en sessies: alleen lezen voor medewerkers, schrijven gaat via de functies
      execute format('create policy "ingelogd_alles" on public.%I for select to authenticated using (true)', t);
    end if;
  end loop;
end $$;

-- ===================================================================== hulpfuncties

-- Is deze inkooporder zichtbaar in het portaal?
create or replace function public.lp_po_zichtbaar(p_id bigint, p_status text, p_ontvangen date, p_orderdatum date)
returns boolean language sql stable set search_path = '' as $$
  select (p_status not in ('concept','geannuleerd') or exists (select 1 from public.lp_orders o where o.inkooporder_id = p_id))
     and (p_status <> 'ontvangen' or coalesce(p_ontvangen, p_orderdatum) >= current_date - 120)
$$;

-- Status van een regel zoals het portaal hem toont
create or replace function public.lp_regel_status(p_po_status text, p_lp_status text, p_aantal numeric, p_ontvangen numeric)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_aantal > 0 and p_ontvangen >= p_aantal then 'delivered'
    when p_po_status = 'geannuleerd' then 'cancelled'
    when p_lp_status is not null then p_lp_status
    else case p_po_status when 'bevestigd' then 'confirmed' when 'in_productie' then 'in_production'
                          when 'verzonden' then 'shipped' when 'ontvangen' then 'delivered' else 'new' end
  end
$$;

create or replace function public.lp_status_label(s text) returns text language sql immutable set search_path = '' as $$
  select case s when 'new' then 'Awaiting confirmation' when 'confirmed' then 'Confirmed' when 'in_production' then 'In production'
    when 'ready' then 'Ready' when 'shipped' then 'Shipped' when 'delivered' then 'Delivered' when 'on_hold' then 'On hold'
    when 'cancelled' then 'Cancelled' else s end
$$;

-- Wie roept aan? Leverancier (token) of Koreman-medewerker (Supabase-login).
create or replace function public.lp_wie(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a record; uid uuid := auth.uid();
begin
  if coalesce(p_token, '') <> '' then
    select ac.* into a from public.lp_sessies s join public.lp_accounts ac on ac.id = s.account_id
     where s.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and s.verloopt_op > now() and ac.actief;
    if not found then raise exception 'LP_SESSIE: Your session has expired. Please log in again.'; end if;
    return jsonb_build_object('rol', 'supplier', 'uid', 'a' || a.id, 'acc', a.id, 'lev', a.leverancier_id, 'naam', a.naam);
  end if;
  if uid is not null then
    return jsonb_build_object('rol', 'admin', 'uid', 'k' || uid,
      'naam', coalesce((select coalesce(u.raw_user_meta_data->>'name', split_part(u.email, '@', 1)) from auth.users u where u.id = uid), 'Koreman'));
  end if;
  raise exception 'LP_SESSIE: Not logged in';
end $$;

-- Gebeurtenis vastleggen; met p_po ook als update op de inkooporder in het voorraadsysteem
drop function if exists public.lp_log(jsonb, text, text, bigint, text, bigint);
create or replace function public.lp_log(w jsonb, p_entiteit text, p_id text, p_lev bigint, p_tekst text, p_po bigint default null, p_wat text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.lp_events (door, leverancier_id, entiteit, entiteit_id, tekst) values (w->>'uid', p_lev, p_entiteit, p_id, left(p_tekst, 500));
  if p_po is not null then
    insert into public.inkooporder_updates (inkooporder_id, datum, tekst, soort)
    values (p_po, current_date, left('Leveranciersportaal (' || coalesce(w->>'naam', '?') || '): ' || p_tekst || coalesce(' (' || nullif(p_wat, '') || ')', ''), 1000), 'productie');
  end if;
end $$;

-- Regel ophalen en controleren of de aanroeper erbij mag
create or replace function public.lp_regel(w jsonb, p_id bigint)
returns table (id bigint, po_id bigint, po_status text, lev bigint, aantal numeric, ontvangen numeric, artikel_id bigint, omschrijving text,
               lp_status text, goedkeuring text, zending_id bigint, gegevens jsonb, portaal_order boolean, aangemaakt_door text)
language plpgsql stable security definer set search_path = '' as $$
begin
  return query
    select r.id, p.id, p.status, p.leverancier_id, r.aantal, r.aantal_ontvangen, r.artikel_id, r.omschrijving,
           l.status, l.goedkeuring, l.zending_id, coalesce(l.gegevens, '{}'::jsonb),
           (p.status = 'concept' and exists (select 1 from public.lp_orders o where o.inkooporder_id = p.id)), l.aangemaakt_door
      from public.inkooporder_regels r join public.inkooporders p on p.id = r.inkooporder_id
      left join public.lp_regels l on l.inkoopregel_id = r.id
     where r.id = p_id and public.lp_po_zichtbaar(p.id, p.status, p.ontvangen_op, p.orderdatum)
       and (w->>'rol' = 'admin' or p.leverancier_id = (w->>'lev')::bigint);
  if not found then raise exception 'LP: Item not found'; end if;
end $$;

-- Na wijzigingen in het portaal de inkooporder bijwerken (alleen vooruit, 'ontvangen' blijft voor het voorraadsysteem)
create or replace function public.lp_po_bijwerken(p_po bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare po record; mn int; v date; k date; b date; z date; nieuw text; rang_nu int; rang_nieuw int;
begin
  select * into po from public.inkooporders where id = p_po;
  if not found or po.status in ('ontvangen', 'geannuleerd') then return; end if;
  if po.status = 'concept' then
    if not exists (select 1 from public.lp_orders where inkooporder_id = p_po and soort = 'order') then return; end if;
    if exists (select 1 from public.inkooporder_regels r join public.lp_regels l on l.inkoopregel_id = r.id where r.inkooporder_id = p_po and l.goedkeuring = 'pending') then return; end if;
    if exists (select 1 from public.inkooporder_regels r join public.lp_regels l on l.inkoopregel_id = r.id where r.inkooporder_id = p_po and l.goedkeuring = 'approved') then
      update public.inkooporders set status = 'bevestigd', verstuurd_op = coalesce(verstuurd_op, now()), bevestigd_op = coalesce(bevestigd_op, current_date) where id = p_po;
      po.status := 'bevestigd';
    elsif exists (select 1 from public.inkooporder_regels where inkooporder_id = p_po) then
      update public.inkooporders set status = 'geannuleerd' where id = p_po;   -- alles afgewezen
      return;
    else
      return;
    end if;
  end if;
  if not exists (select 1 from public.inkooporder_regels r join public.lp_regels l on l.inkoopregel_id = r.id where r.inkooporder_id = p_po) then return; end if;

  select min(case s.st when 'new' then 0 when 'confirmed' then 1 when 'in_production' then 2 when 'ready' then 3 when 'shipped' then 4 when 'delivered' then 5 end)
           filter (where s.st not in ('cancelled', 'on_hold')),
         max(s.verwacht_klaar) filter (where s.st not in ('cancelled', 'delivered')),
         max(s.klaar_op), min(s.bevestigd_op), min(s.vertrek)
    into mn, v, k, b, z
    from (select public.lp_regel_status(po.status, l.status, r.aantal, r.aantal_ontvangen) st, l.verwacht_klaar, l.klaar_op, l.bevestigd_op, zd.vertrek
            from public.inkooporder_regels r left join public.lp_regels l on l.inkoopregel_id = r.id
            left join public.lp_zendingen zd on zd.id = l.zending_id
           where r.inkooporder_id = p_po) s;

  nieuw := case when mn = 1 then 'bevestigd' when mn in (2, 3) then 'in_productie' when mn >= 4 then 'verzonden' end;
  rang_nu := case po.status when 'verstuurd' then 0 when 'bevestigd' then 1 when 'in_productie' then 2 when 'verzonden' then 4 else 0 end;
  rang_nieuw := case nieuw when 'bevestigd' then 1 when 'in_productie' then 2 when 'verzonden' then 4 else -1 end;

  update public.inkooporders set
    status = case when rang_nieuw > rang_nu then nieuw else status end,
    bevestigd_op = case when coalesce(mn, 0) >= 1 then coalesce(bevestigd_op, b, current_date) else bevestigd_op end,
    productie_verwacht_op = coalesce(v, productie_verwacht_op),
    productie_klaar_op = case when coalesce(mn, 0) >= 3 then coalesce(productie_klaar_op, k, current_date) else productie_klaar_op end,
    verzonden_op = case when coalesce(mn, 0) >= 4 then coalesce(verzonden_op, z, current_date) else verzonden_op end
  where id = p_po;
end $$;

-- Regelgegevens zoals de leverancier ze invoert -> omschrijving en prijs op de inkooporderregel
create or replace function public.lp_regel_tekst(g jsonb) returns text language sql immutable set search_path = '' as $$
  select nullif(concat_ws(' – ',
    case g->>'kind' when 'sample' then 'Sample' end,
    nullif(g->>'design', ''), nullif(g->>'quality', ''), nullif(g->>'color', ''),
    case when coalesce(g->>'widthCm', '') <> '' and coalesce(g->>'lengthCm', '') <> '' then (g->>'widthCm') || ' x ' || (g->>'lengthCm') || ' cm' end,
    case when g->>'shape' in ('round', 'oval', 'custom') then g->>'shape' end,
    nullif(g->>'customerReference', '')), '')
$$;
create or replace function public.lp_regel_prijs(g jsonb) returns numeric language sql immutable set search_path = '' as $$
  select round(case when g->>'pricingUnit' = 'm2' and (g->>'widthCm') ~ '^[0-9.]+$' and (g->>'lengthCm') ~ '^[0-9.]+$'
                    then coalesce((g->>'unitPrice')::numeric, 0) * (g->>'widthCm')::numeric * (g->>'lengthCm')::numeric / 10000
                    else coalesce((g->>'unitPrice')::numeric, 0) end, 2)
$$;

-- Velden die bij een regel horen (voor nieuw en bewerken)
create or replace function public.lp_gegevens(p jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'kind', coalesce(nullif(p->>'kind', ''), 'rug'), 'design', p->>'design', 'quality', p->>'quality', 'color', p->>'color',
    'shape', p->>'shape', 'widthCm', case when (p->>'widthCm') ~ '^[0-9.]+$' then (p->>'widthCm')::numeric end,
    'lengthCm', case when (p->>'lengthCm') ~ '^[0-9.]+$' then (p->>'lengthCm')::numeric end,
    'pricingUnit', coalesce(nullif(p->>'pricingUnit', ''), 'piece'),
    'unitPrice', case when (p->>'unitPrice') ~ '^[0-9.]+$' then (p->>'unitPrice')::numeric end,
    'customerReference', p->>'customerReference'))
$$;

-- Nieuwe regel op een portaal-order
create or replace function public.lp_regel_nieuw(w jsonb, p_po bigint, p jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare g jsonb := public.lp_gegevens(p); rid bigint; lev_gemaakt boolean := w->>'rol' = 'supplier';
begin
  if coalesce(g->>'design', '') = '' then raise exception 'LP: Design is required'; end if;
  insert into public.inkooporder_regels (inkooporder_id, omschrijving, aantal, prijs, volgorde, notitie)
  values (p_po, public.lp_regel_tekst(g), greatest(coalesce(case when (p->>'quantity') ~ '^[0-9.]+$' then (p->>'quantity')::numeric end, 1), 1),
          public.lp_regel_prijs(g), coalesce((select max(volgorde) + 1 from public.inkooporder_regels where inkooporder_id = p_po), 0),
          case when not lev_gemaakt then nullif(p->>'koremanNote', '') end)
  returning id into rid;
  insert into public.lp_regels (inkoopregel_id, status, goedkeuring, notitie_lev, verwacht_klaar, gegevens, aangemaakt_door)
  values (rid, 'new', case when lev_gemaakt then 'pending' end, nullif(p->>'supplierNote', ''),
          case when (p->>'expectedReadyDate') ~ '^\d{4}-\d{2}-\d{2}' then left(p->>'expectedReadyDate', 10)::date end, g, w->>'uid');
  return rid;
end $$;

-- ===================================================================== alles wat de gebruiker mag zien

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
               'managed', lo.inkooporder_id is null)) order by p.orderdatum desc, p.id desc)
          from po p left join public.lp_orders lo on lo.inkooporder_id = p.id), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
               'id', r.id::text, 'orderId', r.inkooporder_id::text, 'supplierId', r.leverancier_id::text, 'lineNo', r.volgorde + 1,
               'kind', coalesce(r.g->>'kind', case r.a_soort when 'staal' then 'sample' when 'dienst' then 'other' else 'rug' end),
               'design', coalesce(r.g->>'design', nullif(concat_ws(' ', r.design_code_lev, case when r.design_code_lev is null then coalesce(r.d_naam, r.a_naam) end), ''),
                                  split_part(coalesce(r.omschrijving, 'Item'), E'\n', 1)),
               'description', case when r.g = '{}'::jsonb then r.omschrijving end,
               'quality', coalesce(r.g->>'quality', nullif(concat_ws(', ', r.materiaal, r.techniek), '')),
               'color', coalesce(r.g->>'color', (select string_agg(k->>'naam', ', ') from jsonb_array_elements(coalesce(r.kleuren, '[]'::jsonb)) k)),
               'shape', coalesce(r.g->>'shape', case when r.vorm is null then null when r.vorm = 'Rond' then 'round' when r.vorm = 'Ovaal' then 'oval'
                                 when r.vorm like 'Recht%' then 'rectangle' else 'custom' end),
               'widthCm', coalesce((r.g->>'widthCm')::numeric, r.breedte_cm), 'lengthCm', coalesce((r.g->>'lengthCm')::numeric, r.lengte_cm),
               'quantity', r.aantal, 'pricingUnit', coalesce(r.g->>'pricingUnit', 'piece'),
               'unitPrice', coalesce((r.g->>'unitPrice')::numeric, r.prijs),
               'customerReference', coalesce(r.g->>'customerReference', r.referentie),
               'koremanNote', r.notitie, 'supplierNote', r.notitie_lev,
               'status', public.lp_regel_status(r.po_status, r.lp_status, r.aantal, r.aantal_ontvangen),
               'confirmedDate', r.bevestigd_op, 'productionStartDate', r.productie_start,
               'expectedReadyDate', coalesce(r.verwacht_klaar, case when r.po_datum_geldt then r.productie_verwacht_op end), 'readyDate', r.klaar_op,
               'shipmentId', r.zending_id::text, 'packageNo', r.colli, 'netWeightKg', r.netto_kg, 'grossWeightKg', r.bruto_kg,
               'approval', r.goedkeuring, 'createdBy', r.aangemaakt_door, 'managed', not r.bewerkbaar,
               'updatedAt', coalesce(r.bijgewerkt_op, now()),
               'photos', (select coalesce(jsonb_agg(f), '[]'::jsonb) from (
                    select jsonb_build_object('id', 'po' || r.id, 'url', 'pad:' || fp, 'at', now(), 'by', 'koreman', 'caption', 'Design (purchase order)') f
                      from (select coalesce(r.foto_pad, r.a_foto, r.hoofdfoto_pad) fp) x where fp is not null
                    union all
                    select jsonb_strip_nulls(jsonb_build_object('id', f.id::text, 'url', 'pad:' || f.pad, 'at', f.op, 'by', f.door, 'caption', f.bijschrift))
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

-- ===================================================================== inloggen


-- Geeft {token, userId} of {fout}. Geen exception bij een fout wachtwoord, zodat de teller blijft staan.
create or replace function public.lp_login(p_gebruiker text, p_wachtwoord text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare a record; token text;
begin
  select * into a from public.lp_accounts where lower(gebruikersnaam) = lower(btrim(coalesce(p_gebruiker, '')));
  if not found or not a.actief then
    perform pg_sleep(0.5);
    return jsonb_build_object('fout', 'Unknown username or password');
  end if;
  if a.geblokkeerd_tot > now() then return jsonb_build_object('fout', 'Too many wrong passwords. Try again in 15 minutes.'); end if;
  if a.wachtwoord <> extensions.crypt(coalesce(p_wachtwoord, ''), a.wachtwoord) then
    update public.lp_accounts set mislukt = case when mislukt + 1 >= 5 then 0 else mislukt + 1 end,
           geblokkeerd_tot = case when mislukt + 1 >= 5 then now() + interval '15 minutes' end
     where id = a.id;
    return jsonb_build_object('fout', 'Unknown username or password');
  end if;
  update public.lp_accounts set mislukt = 0, geblokkeerd_tot = null where id = a.id;
  delete from public.lp_sessies where verloopt_op < now();
  token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.lp_sessies (token_hash, account_id, verloopt_op)
  values (encode(extensions.digest(token, 'sha256'), 'hex'), a.id, now() + interval '30 days');
  return jsonb_build_object('token', token, 'userId', 'a' || a.id);
end $$;

create or replace function public.lp_logout(p_token text) returns void
language sql volatile security definer set search_path = '' as $$
  delete from public.lp_sessies where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
$$;

-- ===================================================================== alle acties

create or replace function public.lp_api(p_token text, p_actie text, p jsonb default '{}'::jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  w jsonb := public.lp_wie(p_token);
  adm boolean := w->>'rol' = 'admin';
  mijn_lev bigint := (w->>'lev')::bigint;
  r record; x jsonb; i jsonb; id_ bigint; lev bigint; n int := 0; d date; tekst text; st text; result jsonb := null;
  pos bigint[] := '{}';
begin
  d := case when coalesce(p->'opts'->>'date', p->>'date', '') ~ '^\d{4}-\d{2}-\d{2}' then left(coalesce(p->'opts'->>'date', p->>'date'), 10)::date else current_date end;

  if p_actie = 'laden' then
    null;

  -- ---------------------------------------------------------------- account
  elsif p_actie = 'changeOwnPassword' then
    if adm then raise exception 'LP: Change your Koreman password in the stock system (Supabase login).'; end if;
    select * into r from public.lp_accounts where id = (w->>'acc')::bigint;
    if r.wachtwoord <> extensions.crypt(coalesce(p->>'current', ''), r.wachtwoord) then raise exception 'LP: Current password is wrong'; end if;
    if length(coalesce(p->>'next', '')) < 8 then raise exception 'LP: New password needs at least 8 characters'; end if;
    update public.lp_accounts set wachtwoord = extensions.crypt(p->>'next', extensions.gen_salt('bf', 10)) where id = r.id;

  -- ---------------------------------------------------------------- leveranciers en accounts (Koreman)
  elsif p_actie = 'saveSupplier' then
    if not adm then raise exception 'LP: Only Koreman can do this'; end if;
    x := p->'data';
    if coalesce(btrim(x->>'name'), '') = '' then raise exception 'LP: Name is required'; end if;
    if coalesce(x->>'id', '') <> '' then
      update public.leveranciers set naam = x->>'name', contactpersoon = nullif(x->>'contactName', ''), email = nullif(x->>'email', ''),
             telefoon = nullif(x->>'phone', ''), adres = nullif(x->>'address', ''), land = nullif(x->>'country', ''),
             valuta = case when x->>'currency' in ('EUR', 'USD') then x->>'currency' else valuta end,
             betaaltermijn_dagen = coalesce(case when (x->>'paymentTermsDays') ~ '^[0-9]+$' then (x->>'paymentTermsDays')::int end, betaaltermijn_dagen)
       where id = (x->>'id')::bigint returning id into id_;
      if id_ is null then raise exception 'LP: Supplier not found'; end if;
      perform public.lp_log(w, 'supplier', id_::text, id_, 'Supplier ' || (x->>'name') || ' updated');
    else
      insert into public.leveranciers (naam, contactpersoon, email, telefoon, adres, land, valuta, betaaltermijn_dagen)
      values (x->>'name', nullif(x->>'contactName', ''), nullif(x->>'email', ''), nullif(x->>'phone', ''), nullif(x->>'address', ''),
              nullif(x->>'country', ''), case when x->>'currency' in ('EUR', 'USD') then x->>'currency' else 'EUR' end,
              coalesce(case when (x->>'paymentTermsDays') ~ '^[0-9]+$' then (x->>'paymentTermsDays')::int end, 30))
      returning id into id_;
      perform public.lp_log(w, 'supplier', id_::text, id_, 'Supplier ' || (x->>'name') || ' added');
    end if;
    result := jsonb_build_object('id', id_::text);

  elsif p_actie = 'createUser' then
    if not adm then raise exception 'LP: Only Koreman can do this'; end if;
    x := p->'data';
    if x->>'role' = 'admin' then raise exception 'LP: Koreman staff log in with their stock-system account. Add them in Supabase (Authentication > Users).'; end if;
    if coalesce(btrim(x->>'username'), '') = '' then raise exception 'LP: Username is required'; end if;
    if coalesce(x->>'supplierId', '') = '' then raise exception 'LP: Pick the supplier this account belongs to'; end if;
    if length(coalesce(x->>'password', '')) < 8 then raise exception 'LP: Password needs at least 8 characters'; end if;
    if exists (select 1 from public.lp_accounts where lower(gebruikersnaam) = lower(btrim(x->>'username'))) then raise exception 'LP: Username already exists'; end if;
    insert into public.lp_accounts (gebruikersnaam, naam, email, leverancier_id, wachtwoord)
    values (lower(btrim(x->>'username')), coalesce(nullif(x->>'name', ''), lower(btrim(x->>'username'))), nullif(x->>'email', ''),
            (x->>'supplierId')::bigint, extensions.crypt(x->>'password', extensions.gen_salt('bf', 10)))
    returning id into id_;
    perform public.lp_log(w, 'user', 'a' || id_, (x->>'supplierId')::bigint, 'Account ' || lower(btrim(x->>'username')) || ' created');
    result := jsonb_build_object('id', 'a' || id_);

  elsif p_actie = 'updateUser' then
    if not adm then raise exception 'LP: Only Koreman can do this'; end if;
    if coalesce(p->>'id', '') !~ '^a[0-9]+$' then raise exception 'LP: Koreman staff accounts are managed in Supabase'; end if;
    id_ := substr(p->>'id', 2)::bigint; x := p->'patch';
    if x ? 'password' and coalesce(x->>'password', '') <> '' and length(x->>'password') < 8 then raise exception 'LP: Password needs at least 8 characters'; end if;
    update public.lp_accounts set
      naam = coalesce(nullif(x->>'name', ''), naam),
      email = case when x ? 'email' then nullif(x->>'email', '') else email end,
      actief = coalesce((x->>'active')::boolean, actief),
      wachtwoord = case when coalesce(x->>'password', '') <> '' then extensions.crypt(x->>'password', extensions.gen_salt('bf', 10)) else wachtwoord end,
      mislukt = case when coalesce(x->>'password', '') <> '' then 0 else mislukt end,
      geblokkeerd_tot = case when coalesce(x->>'password', '') <> '' then null else geblokkeerd_tot end
    where id = id_;
    if (x->>'active')::boolean is false or coalesce(x->>'password', '') <> '' then delete from public.lp_sessies where account_id = id_; end if;

  -- ---------------------------------------------------------------- orders en regels
  elsif p_actie = 'createOrder' then
    x := p->'order';
    lev := (x->>'supplierId')::bigint;
    if not adm and lev is distinct from mijn_lev then raise exception 'LP: No access to this supplier'; end if;
    if jsonb_array_length(coalesce(p->'items', '[]'::jsonb)) = 0 then raise exception 'LP: Add at least one rug or sample'; end if;
    insert into public.inkooporders (leverancier_id, orderdatum, leverdatum, status, opmerking_lev, valuta, bron, notities_intern, verstuurd_op)
    values (lev, case when (x->>'orderDate') ~ '^\d{4}-\d{2}-\d{2}' then left(x->>'orderDate', 10)::date else current_date end,
            coalesce(nullif(x->>'requiredBy', ''), 'As soon as possible, unless otherwise stated'),
            case when adm and coalesce(x->>'kind', 'order') = 'order' then 'verstuurd' else 'concept' end,
            nullif(x->>'notes', ''), coalesce((select valuta from public.leveranciers where id = lev), 'EUR'), 'leveranciersportaal',
            case when adm then 'Aangemaakt in het leveranciersportaal door ' || (w->>'naam') || '.'
                 when x->>'kind' = 'proposal' then 'Designvoorstel van de leverancier (leveranciersportaal, ' || (w->>'naam') || '). Nog geen bestelling.'
                 else 'Ingevoerd door de leverancier in het leveranciersportaal (' || (w->>'naam') || '). Keur de regels goed in het portaal.' end,
            case when adm and coalesce(x->>'kind', 'order') = 'order' then now() end)
    returning id into id_;
    insert into public.lp_orders (inkooporder_id, soort, lev_nummer, aangemaakt_door)
    values (id_, case when x->>'kind' = 'proposal' then 'proposal' else 'order' end, nullif(btrim(coalesce(x->>'number', '')), ''), w->>'uid');
    for i in select value from jsonb_array_elements(p->'items') loop perform public.lp_regel_nieuw(w, id_, i); end loop;
    if adm then update public.lp_regels set status = 'new' where inkoopregel_id in (select id from public.inkooporder_regels where inkooporder_id = id_); end if;
    perform public.lp_log(w, 'order', id_::text, lev,
      case when x->>'kind' = 'proposal' then 'Design proposal' else 'Order' end || ' ' || (select ordernummer from public.inkooporders where id = id_)
      || ' created with ' || jsonb_array_length(p->'items') || ' item(s)' || case when not adm then ' (awaiting Koreman approval)' else '' end, id_);
    result := jsonb_build_object('id', id_::text);

  elsif p_actie = 'updateOrder' then
    select po.*, lo.aangemaakt_door lo_door, (lo.inkooporder_id is not null) portaal into r
      from public.inkooporders po left join public.lp_orders lo on lo.inkooporder_id = po.id
     where po.id = (p->>'id')::bigint and (adm or po.leverancier_id = mijn_lev);
    if not found then raise exception 'LP: Order not found'; end if;
    if not r.portaal then raise exception 'LP: This order comes from the Koreman stock system; change it there.'; end if;
    if not adm and (r.lo_door is distinct from w->>'uid' or r.status <> 'concept') then raise exception 'LP: Only Koreman can change this order'; end if;
    x := p->'patch';
    update public.inkooporders set
      orderdatum = case when (x->>'orderDate') ~ '^\d{4}-\d{2}-\d{2}' then left(x->>'orderDate', 10)::date else orderdatum end,
      leverdatum = case when x ? 'requiredBy' then coalesce(nullif(x->>'requiredBy', ''), 'As soon as possible, unless otherwise stated') else leverdatum end,
      opmerking_lev = case when x ? 'notes' then nullif(x->>'notes', '') else opmerking_lev end
    where id = r.id;
    if x ? 'number' then
      update public.lp_orders set lev_nummer = nullif(btrim(regexp_replace(coalesce(x->>'number', ''), '^' || r.ordernummer || '( / )?', '')), '') where inkooporder_id = r.id;
    end if;
    perform public.lp_log(w, 'order', r.id::text, r.leverancier_id, 'Order ' || r.ordernummer || ' details updated');

  elsif p_actie = 'deleteOrder' then
    select po.*, lo.aangemaakt_door lo_door, (lo.inkooporder_id is not null) portaal into r
      from public.inkooporders po left join public.lp_orders lo on lo.inkooporder_id = po.id
     where po.id = (p->>'id')::bigint and (adm or po.leverancier_id = mijn_lev);
    if not found then return jsonb_build_object('db', public.lp_laden(w)); end if;
    if not r.portaal or r.status not in ('concept', 'geannuleerd') then raise exception 'LP: This order is in the Koreman stock system and cannot be deleted here.'; end if;
    if not adm and (r.lo_door is distinct from w->>'uid'
        or exists (select 1 from public.inkooporder_regels ir join public.lp_regels l on l.inkoopregel_id = ir.id
                    where ir.inkooporder_id = r.id and coalesce(l.goedkeuring, '') not in ('pending', 'rejected'))) then
      raise exception 'LP: Only Koreman can delete this order';
    end if;
    if exists (select 1 from public.inkooporder_regels ir join public.lp_regels l on l.inkoopregel_id = ir.id where ir.inkooporder_id = r.id and l.zending_id is not null) then
      raise exception 'LP: Some items are already in a shipment. Remove them from the shipment first.';
    end if;
    delete from public.inkooporders where id = r.id;
    perform public.lp_log(w, 'order', r.id::text, r.leverancier_id, 'Order ' || r.ordernummer || ' deleted');

  elsif p_actie = 'addItem' then
    select po.*, (lo.inkooporder_id is not null) portaal into r
      from public.inkooporders po left join public.lp_orders lo on lo.inkooporder_id = po.id
     where po.id = (p->>'orderId')::bigint and (adm or po.leverancier_id = mijn_lev);
    if not found then raise exception 'LP: Order not found'; end if;
    if not r.portaal or r.status not in ('concept', 'verstuurd', 'bevestigd', 'in_productie') then raise exception 'LP: Add items to this order in the Koreman stock system.'; end if;
    if not adm and r.status <> 'concept' then
      -- leverancier voegt iets toe aan een goedgekeurde portaal-order: weer ter goedkeuring
      null;
    end if;
    id_ := public.lp_regel_nieuw(w, r.id, p->'data');
    perform public.lp_log(w, 'item', id_::text, r.leverancier_id, 'Item added to ' || r.ordernummer || ': ' || coalesce(p->'data'->>'design', '')
      || case when not adm then ' (awaiting Koreman approval)' else '' end, r.id);

  elsif p_actie = 'updateItem' then
    select * into r from public.lp_regel(w, (p->>'id')::bigint);
    x := coalesce(p->'patch', '{}'::jsonb);
    insert into public.lp_regels (inkoopregel_id) values (r.id) on conflict (inkoopregel_id) do nothing;
    -- inhoud (design, maat, prijs, ...) alleen bij regels die in het portaal zijn ingevoerd en nog niet besteld zijn
    if r.portaal_order and (adm or r.goedkeuring = 'pending') and (x ?| array['design', 'quality', 'color', 'shape', 'widthCm', 'lengthCm', 'quantity', 'unitPrice', 'pricingUnit', 'kind', 'customerReference']) then
      i := public.lp_gegevens(r.gegevens || x);
      update public.lp_regels set gegevens = i where inkoopregel_id = r.id;
      update public.inkooporder_regels set omschrijving = public.lp_regel_tekst(i), prijs = public.lp_regel_prijs(i),
             aantal = greatest(coalesce(case when (x->>'quantity') ~ '^[0-9.]+$' then (x->>'quantity')::numeric end, aantal), 1)
       where id = r.id;
    end if;
    if adm and x ? 'koremanNote' then update public.inkooporder_regels set notitie = nullif(x->>'koremanNote', '') where id = r.id; end if;
    update public.lp_regels set
      notitie_lev = case when x ? 'supplierNote' then nullif(x->>'supplierNote', '') else notitie_lev end,
      verwacht_klaar = case when x ? 'expectedReadyDate' then case when (x->>'expectedReadyDate') ~ '^\d{4}-\d{2}-\d{2}' then left(x->>'expectedReadyDate', 10)::date end else verwacht_klaar end,
      colli = case when x ? 'packageNo' then nullif(x->>'packageNo', '') else colli end,
      netto_kg = case when x ? 'netWeightKg' then case when (x->>'netWeightKg') ~ '^[0-9.]+$' then (x->>'netWeightKg')::numeric end else netto_kg end,
      bruto_kg = case when x ? 'grossWeightKg' then case when (x->>'grossWeightKg') ~ '^[0-9.]+$' then (x->>'grossWeightKg')::numeric end else bruto_kg end,
      bijgewerkt_op = now()
    where inkoopregel_id = r.id;
    if coalesce(x->>'supplierNote', '') <> '' then
      perform public.lp_log(w, 'item', r.id::text, r.lev, 'Note: ' || (x->>'supplierNote'), r.po_id, left(coalesce(r.gegevens->>'design', r.omschrijving, ''), 60));
    else
      perform public.lp_log(w, 'item', r.id::text, r.lev, 'Details updated');
    end if;
    perform public.lp_po_bijwerken(r.po_id);

  elsif p_actie = 'deleteItem' then
    select * into r from public.lp_regel(w, (p->>'id')::bigint);
    if not r.portaal_order then raise exception 'LP: This item is on a Koreman purchase order; change it in the stock system.'; end if;
    if not adm and coalesce(r.goedkeuring, '') not in ('pending', 'rejected') then raise exception 'LP: Only Koreman can delete this item'; end if;
    if r.zending_id is not null then raise exception 'LP: Item is in a shipment. Remove it from the shipment first.'; end if;
    delete from public.inkooporder_regels where id = r.id;
    perform public.lp_log(w, 'item', r.id::text, r.lev, 'Item ' || coalesce(r.gegevens->>'design', r.omschrijving, '') || ' removed');

  elsif p_actie = 'setItemStatus' then
    st := p->>'status';
    if st not in ('new', 'confirmed', 'in_production', 'ready', 'on_hold', 'cancelled', 'delivered') then raise exception 'LP: Unknown status'; end if;
    if not adm and st not in ('confirmed', 'in_production', 'ready', 'on_hold') then raise exception 'LP: This status follows from the shipment'; end if;
    for i in select value from jsonb_array_elements(coalesce(p->'ids', '[]'::jsonb)) loop
      select * into r from public.lp_regel(w, (i #>> '{}')::bigint);
      continue when r.lp_status = 'cancelled' and not adm;
      continue when not adm and public.lp_regel_status(r.po_status, r.lp_status, r.aantal, r.ontvangen) in ('shipped', 'delivered', 'cancelled');
      if not adm and coalesce(r.goedkeuring, '') in ('pending', 'rejected') then
        if jsonb_array_length(p->'ids') = 1 then raise exception 'LP: Koreman has to approve this item first'; end if;
        continue;
      end if;
      insert into public.lp_regels (inkoopregel_id) values (r.id) on conflict (inkoopregel_id) do nothing;
      update public.lp_regels set
        status = st,
        goedkeuring = case when goedkeuring = 'pending' then 'approved' else goedkeuring end,
        bevestigd_op = case when st = 'confirmed' then d when st in ('in_production', 'ready') then coalesce(bevestigd_op, d) else bevestigd_op end,
        productie_start = case when st = 'in_production' then d else productie_start end,
        klaar_op = case when st = 'ready' then d else klaar_op end,
        verwacht_klaar = coalesce(case when (p->'opts'->>'expectedReadyDate') ~ '^\d{4}-\d{2}-\d{2}' then left(p->'opts'->>'expectedReadyDate', 10)::date end, verwacht_klaar),
        notitie_lev = coalesce(nullif(p->'opts'->>'note', ''), notitie_lev),
        bijgewerkt_op = now()
      where inkoopregel_id = r.id;
      tekst := 'Status → ' || public.lp_status_label(st)
        || coalesce(' · expected ready ' || to_char(left(p->'opts'->>'expectedReadyDate', 10)::date, 'DD-MM-YYYY'), '')
        || coalesce(' · ' || nullif(p->'opts'->>'note', ''), '');
      perform public.lp_log(w, 'item', r.id::text, r.lev,
        tekst, r.po_id, left(coalesce(r.gegevens->>'design', r.omschrijving, ''), 60));
      if not (r.po_id = any(pos)) then pos := pos || r.po_id; end if;
    end loop;
    foreach id_ in array pos loop perform public.lp_po_bijwerken(id_); end loop;

  elsif p_actie = 'setExpectedReady' then
    for i in select value from jsonb_array_elements(coalesce(p->'ids', '[]'::jsonb)) loop
      select * into r from public.lp_regel(w, (i #>> '{}')::bigint);
      insert into public.lp_regels (inkoopregel_id) values (r.id) on conflict (inkoopregel_id) do nothing;
      update public.lp_regels set verwacht_klaar = left(p->>'date', 10)::date, notitie_lev = coalesce(nullif(p->>'note', ''), notitie_lev), bijgewerkt_op = now()
       where inkoopregel_id = r.id;
      perform public.lp_log(w, 'item', r.id::text, r.lev, 'Expected ready date → ' || to_char(left(p->>'date', 10)::date, 'DD-MM-YYYY')
        || coalesce(' · ' || nullif(p->>'note', ''), ''), r.po_id, left(coalesce(r.gegevens->>'design', r.omschrijving, ''), 60));
      if not (r.po_id = any(pos)) then pos := pos || r.po_id; end if;
    end loop;
    foreach id_ in array pos loop perform public.lp_po_bijwerken(id_); end loop;

  elsif p_actie in ('approveItems', 'rejectItems') then
    if not adm then raise exception 'LP: Only Koreman can do this'; end if;
    for i in select value from jsonb_array_elements(coalesce(p->'ids', '[]'::jsonb)) loop
      select * into r from public.lp_regel(w, (i #>> '{}')::bigint);
      continue when r.goedkeuring is distinct from 'pending';
      if p_actie = 'approveItems' then
        update public.lp_regels set goedkeuring = 'approved', status = case when status = 'new' then 'confirmed' else status end,
               bevestigd_op = coalesce(bevestigd_op, current_date), bijgewerkt_op = now() where inkoopregel_id = r.id;
        perform public.lp_log(w, 'item', r.id::text, r.lev, 'Approved by Koreman', r.po_id, left(coalesce(r.gegevens->>'design', r.omschrijving, ''), 60));
      else
        update public.lp_regels set goedkeuring = 'rejected', status = 'cancelled', bijgewerkt_op = now() where inkoopregel_id = r.id;
        if coalesce(p->>'reason', '') <> '' then update public.inkooporder_regels set notitie = p->>'reason' where id = r.id; end if;
        perform public.lp_log(w, 'item', r.id::text, r.lev, 'Rejected by Koreman' || coalesce(' · ' || nullif(p->>'reason', ''), ''), r.po_id, left(coalesce(r.gegevens->>'design', r.omschrijving, ''), 60));
      end if;
      if not (r.po_id = any(pos)) then pos := pos || r.po_id; end if;
    end loop;
    foreach id_ in array pos loop perform public.lp_po_bijwerken(id_); end loop;

  elsif p_actie = 'addPhotos' then
    select * into r from public.lp_regel(w, (p->>'itemId')::bigint);
    for i in select value from jsonb_array_elements(coalesce(p->'paden', '[]'::jsonb)) loop
      if (i #>> '{}') !~ ('^leveranciersportaal/' || r.lev || '/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$') then raise exception 'LP: Invalid photo'; end if;
      insert into public.lp_fotos (inkoopregel_id, pad, bijschrift, door) values (r.id, i #>> '{}', nullif(p->>'caption', ''), w->>'uid');
      n := n + 1;
    end loop;
    perform public.lp_log(w, 'item', r.id::text, r.lev, n || ' photo(s) added' || coalesce(' · ' || nullif(p->>'caption', ''), '')
, r.po_id, left(coalesce(r.gegevens->>'design', r.omschrijving, ''), 60));

  elsif p_actie = 'removePhoto' then
    select * into r from public.lp_regel(w, (p->>'itemId')::bigint);
    if coalesce(p->>'photoId', '') !~ '^[0-9]+$' then raise exception 'LP: The design photo comes from the purchase order and cannot be removed here'; end if;
    delete from public.lp_fotos where id = (p->>'photoId')::bigint and inkoopregel_id = r.id and (adm or door = w->>'uid') returning pad into tekst;
    if tekst is null then raise exception 'LP: You can only remove your own photos'; end if;
    result := jsonb_build_object('pad', tekst);
    perform public.lp_log(w, 'item', r.id::text, r.lev, 'Photo removed');

  -- ---------------------------------------------------------------- zendingen
  elsif p_actie in ('createShipment', 'updateShipment', 'addItemsToShipment', 'setShipmentStatus', 'deleteShipment') then
    if p_actie = 'createShipment' then
      x := p->'data'; lev := (x->>'supplierId')::bigint;
      if not adm and lev is distinct from mijn_lev then raise exception 'LP: No access to this supplier'; end if;
      if coalesce(btrim(x->>'reference'), '') = '' then raise exception 'LP: Reference is required'; end if;
      insert into public.lp_zendingen (leverancier_id, referentie, methode, vervoerder, tracking, vertrek, eta, notities, aangemaakt_door)
      values (lev, btrim(x->>'reference'), coalesce(nullif(x->>'method', ''), 'sea'), nullif(x->>'carrier', ''), nullif(x->>'trackingNumber', ''),
              case when (x->>'departureDate') ~ '^\d{4}-\d{2}-\d{2}' then left(x->>'departureDate', 10)::date end,
              case when (x->>'etaDate') ~ '^\d{4}-\d{2}-\d{2}' then left(x->>'etaDate', 10)::date end, nullif(x->>'notes', ''), w->>'uid')
      returning * into r;
      result := jsonb_build_object('id', r.id::text);
    else
      select * into r from public.lp_zendingen where id = (p->>'id')::bigint and (adm or leverancier_id = mijn_lev);
      if not found then raise exception 'LP: Shipment not found'; end if;
    end if;

    if p_actie = 'updateShipment' then
      x := p->'patch';
      update public.lp_zendingen set
        referentie = coalesce(nullif(btrim(x->>'reference'), ''), referentie),
        methode = case when x->>'method' in ('sea', 'air', 'courier', 'road') then x->>'method' else methode end,
        vervoerder = case when x ? 'carrier' then nullif(x->>'carrier', '') else vervoerder end,
        tracking = case when x ? 'trackingNumber' then nullif(x->>'trackingNumber', '') else tracking end,
        vertrek = case when x ? 'departureDate' then case when (x->>'departureDate') ~ '^\d{4}-\d{2}-\d{2}' then left(x->>'departureDate', 10)::date end else vertrek end,
        eta = case when x ? 'etaDate' then case when (x->>'etaDate') ~ '^\d{4}-\d{2}-\d{2}' then left(x->>'etaDate', 10)::date end else eta end,
        aankomst = case when x ? 'arrivedDate' then case when (x->>'arrivedDate') ~ '^\d{4}-\d{2}-\d{2}' then left(x->>'arrivedDate', 10)::date end else aankomst end,
        notities = case when x ? 'notes' then nullif(x->>'notes', '') else notities end
      where id = r.id;
      perform public.lp_log(w, 'shipment', r.id::text, r.leverancier_id, 'Shipment ' || r.referentie || ' details updated');

    elsif p_actie in ('createShipment', 'addItemsToShipment') then
      for i in select value from jsonb_array_elements(coalesce(p->'itemIds', '[]'::jsonb)) loop
        select (to_jsonb(q)) into x from public.lp_regel(w, (i #>> '{}')::bigint) q;
        if (x->>'lev')::bigint <> r.leverancier_id then raise exception 'LP: Item belongs to another supplier'; end if;
        st := public.lp_regel_status(x->>'po_status', x->>'lp_status', (x->>'aantal')::numeric, (x->>'ontvangen')::numeric);
        continue when st = 'cancelled';
        if x->>'goedkeuring' = 'pending' then raise exception 'LP: % still needs Koreman''s approval', coalesce(x->'gegevens'->>'design', 'This item'); end if;
        if (x->>'zending_id') is not null and (x->>'zending_id')::bigint <> r.id then
          raise exception 'LP: Item is already in shipment %', (select referentie from public.lp_zendingen where id = (x->>'zending_id')::bigint);
        end if;
        insert into public.lp_regels (inkoopregel_id) values ((x->>'id')::bigint) on conflict (inkoopregel_id) do nothing;
        update public.lp_regels set zending_id = r.id,
          status = case when r.status = 'shipped' then 'shipped' when r.status = 'arrived' then 'delivered' when st = 'ready' then status else 'ready' end,
          klaar_op = coalesce(klaar_op, current_date), bijgewerkt_op = now()
        where inkoopregel_id = (x->>'id')::bigint;
        n := n + 1;
        if not ((x->>'po_id')::bigint = any(pos)) then pos := pos || (x->>'po_id')::bigint; end if;
      end loop;
      perform public.lp_log(w, 'shipment', r.id::text, r.leverancier_id,
        case when p_actie = 'createShipment' then 'Shipment ' || r.referentie || ' created with ' || n || ' item(s)' else n || ' item(s) added to ' || r.referentie end);
      foreach id_ in array pos loop perform public.lp_po_bijwerken(id_); end loop;

    elsif p_actie = 'setShipmentStatus' then
      st := p->>'status';
      if st not in ('preparing', 'shipped', 'arrived') then raise exception 'LP: Unknown status'; end if;
      if not adm and r.status = 'arrived' then raise exception 'LP: Shipment already arrived; ask Koreman to change it'; end if;
      update public.lp_zendingen set status = st,
        vertrek = case when st = 'shipped' then coalesce(vertrek, d) else vertrek end,
        aankomst = case when st = 'arrived' then d else aankomst end
      where id = r.id;
      for x in select to_jsonb(q) from (select l.inkoopregel_id, ir.inkooporder_id, l.status from public.lp_regels l join public.inkooporder_regels ir on ir.id = l.inkoopregel_id
                                        where l.zending_id = r.id and coalesce(l.status, '') <> 'cancelled') q loop
        update public.lp_regels set status = case st when 'preparing' then 'ready' when 'shipped' then 'shipped' else 'delivered' end,
               klaar_op = coalesce(klaar_op, (select vertrek from public.lp_zendingen where id = r.id)), bijgewerkt_op = now()
         where inkoopregel_id = (x->>'inkoopregel_id')::bigint;
        if not ((x->>'inkooporder_id')::bigint = any(pos)) then pos := pos || (x->>'inkooporder_id')::bigint; end if;
      end loop;
      foreach id_ in array pos loop
        perform public.lp_log(w, 'shipment', r.id::text, r.leverancier_id,
          'Shipment ' || r.referentie || ' (' || r.methode || coalesce(', ' || nullif((select tracking from public.lp_zendingen where id = r.id), ''), '') || ') marked as ' || st
          || case when st = 'arrived' then '. Boek de ontvangst in het voorraadsysteem.' else '' end, id_);
        perform public.lp_po_bijwerken(id_);
      end loop;
      if cardinality(pos) = 0 then perform public.lp_log(w, 'shipment', r.id::text, r.leverancier_id, 'Shipment ' || r.referentie || ' marked as ' || st); end if;

    elsif p_actie = 'deleteShipment' then
      if r.status <> 'preparing' then raise exception 'LP: Only shipments that are still being prepared can be deleted'; end if;
      delete from public.lp_zendingen where id = r.id;
      perform public.lp_log(w, 'shipment', r.id::text, r.leverancier_id, 'Shipment ' || r.referentie || ' deleted');
    end if;

  elsif p_actie = 'removeItemFromShipment' then
    select * into r from public.lp_regel(w, (p->>'itemId')::bigint);
    if r.zending_id is null then return jsonb_build_object('db', public.lp_laden(w)); end if;
    if not adm and (select status from public.lp_zendingen where id = r.zending_id) = 'arrived' then raise exception 'LP: Shipment already arrived'; end if;
    update public.lp_regels set zending_id = null, status = case when status in ('shipped', 'delivered') then 'ready' else status end, bijgewerkt_op = now()
     where inkoopregel_id = r.id;
    perform public.lp_log(w, 'item', r.id::text, r.lev, 'Removed from shipment ' || coalesce((select referentie from public.lp_zendingen where id = r.zending_id), ''));

  elsif p_actie = 'updatePacking' then
    select * into r from public.lp_regel(w, (p->>'itemId')::bigint);
    x := coalesce(p->'patch', '{}'::jsonb);
    insert into public.lp_regels (inkoopregel_id) values (r.id) on conflict (inkoopregel_id) do nothing;
    update public.lp_regels set colli = nullif(x->>'packageNo', ''),
      netto_kg = case when (x->>'netWeightKg') ~ '^[0-9.]+$' then (x->>'netWeightKg')::numeric end,
      bruto_kg = case when (x->>'grossWeightKg') ~ '^[0-9.]+$' then (x->>'grossWeightKg')::numeric end, bijgewerkt_op = now()
    where inkoopregel_id = r.id;

  -- ---------------------------------------------------------------- facturen
  elsif p_actie = 'saveInvoice' then
    x := p->'data'; lev := (x->>'supplierId')::bigint;
    if not adm and lev is distinct from mijn_lev then raise exception 'LP: No access to this supplier'; end if;
    if coalesce(btrim(x->>'number'), '') = '' then raise exception 'LP: Invoice number is required'; end if;
    if exists (select 1 from public.lp_facturen where leverancier_id = lev and nummer = btrim(x->>'number') and id::text is distinct from x->>'id') then
      raise exception 'LP: Invoice % already exists', btrim(x->>'number');
    end if;
    if x->>'shipmentId' is not null and not exists (select 1 from public.lp_zendingen where id = (x->>'shipmentId')::bigint and leverancier_id = lev) then
      raise exception 'LP: Shipment not found';
    end if;
    i := coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', coalesce(nullif(l->>'id', ''), 'l' || md5(random()::text)),
                   'itemId', l->>'itemId', 'description', coalesce(l->>'description', ''),
                   'quantity', coalesce(case when (l->>'quantity') ~ '^-?[0-9.]+$' then (l->>'quantity')::numeric end, 1),
                   'unitPrice', coalesce(case when (l->>'unitPrice') ~ '^-?[0-9.]+$' then (l->>'unitPrice')::numeric end, 0))))
              from jsonb_array_elements(coalesce(x->'lines', '[]'::jsonb)) l
             where btrim(coalesce(l->>'description', '')) <> '' or coalesce(l->>'unitPrice', '0') not in ('0', '')), '[]'::jsonb);
    if coalesce(x->>'id', '') <> '' then
      select * into r from public.lp_facturen where id = (x->>'id')::bigint and (adm or leverancier_id = mijn_lev);
      if not found then raise exception 'LP: Invoice not found'; end if;
      if not adm and exists (select 1 from public.lp_betalingen where factuur_id = r.id) then raise exception 'LP: This invoice already has payments; ask Koreman to change it'; end if;
      update public.lp_facturen set nummer = btrim(x->>'number'), datum = left(x->>'date', 10)::date,
        vervaldatum = case when (x->>'dueDate') ~ '^\d{4}-\d{2}-\d{2}' then left(x->>'dueDate', 10)::date end,
        valuta = coalesce(nullif(x->>'currency', ''), valuta), zending_id = (x->>'shipmentId')::bigint, notities = nullif(x->>'notes', ''), regels = i
      where id = r.id returning id into id_;
      perform public.lp_log(w, 'invoice', id_::text, r.leverancier_id, 'Invoice ' || btrim(x->>'number') || ' updated');
    else
      insert into public.lp_facturen (leverancier_id, nummer, datum, vervaldatum, valuta, zending_id, notities, regels, aangemaakt_door)
      values (lev, btrim(x->>'number'), left(x->>'date', 10)::date, case when (x->>'dueDate') ~ '^\d{4}-\d{2}-\d{2}' then left(x->>'dueDate', 10)::date end,
              coalesce(nullif(x->>'currency', ''), 'EUR'), (x->>'shipmentId')::bigint, nullif(x->>'notes', ''), i, w->>'uid')
      returning id into id_;
      perform public.lp_log(w, 'invoice', id_::text, lev, 'Invoice ' || btrim(x->>'number') || ' created');
    end if;
    result := jsonb_build_object('id', id_::text);

  elsif p_actie = 'deleteInvoice' then
    select * into r from public.lp_facturen where id = (p->>'id')::bigint and (adm or leverancier_id = mijn_lev);
    if found then
      if exists (select 1 from public.lp_betalingen where factuur_id = r.id) then raise exception 'LP: Invoice has payments and cannot be deleted'; end if;
      delete from public.lp_facturen where id = r.id;
      perform public.lp_log(w, 'invoice', r.id::text, r.leverancier_id, 'Invoice ' || r.nummer || ' deleted');
    end if;

  elsif p_actie in ('addPayment', 'deletePayment') then
    if not adm then raise exception 'LP: Only Koreman can do this'; end if;
    select * into r from public.lp_facturen where id = (p->>'invoiceId')::bigint;
    if not found then raise exception 'LP: Invoice not found'; end if;
    if p_actie = 'addPayment' then
      x := p->'p';
      if coalesce(case when (x->>'amount') ~ '^[0-9.]+$' then (x->>'amount')::numeric end, 0) <= 0 then raise exception 'LP: Amount must be more than 0'; end if;
      insert into public.lp_betalingen (factuur_id, datum, bedrag, referentie, door)
      values (r.id, case when (x->>'date') ~ '^\d{4}-\d{2}-\d{2}' then left(x->>'date', 10)::date else current_date end, (x->>'amount')::numeric, nullif(x->>'reference', ''), w->>'uid');
      perform public.lp_log(w, 'invoice', r.id::text, r.leverancier_id, 'Payment of ' || r.valuta || ' ' || to_char((x->>'amount')::numeric, 'FM999999990.00') || ' recorded on ' || r.nummer);
    else
      delete from public.lp_betalingen where id = (p->>'paymentId')::bigint and factuur_id = r.id;
      perform public.lp_log(w, 'invoice', r.id::text, r.leverancier_id, 'Payment removed from ' || r.nummer);
    end if;

  else
    raise exception 'LP: Unknown action %', p_actie;
  end if;

  return jsonb_build_object('db', public.lp_laden(w), 'result', result);
end $$;

-- ===================================================================== foto's (voor de edge function)

-- Map waarin een nieuwe foto voor deze regel mag komen (controleert de toegang)
create or replace function public.lp_foto_map(p_token text, p_regel bigint) returns text
language plpgsql stable security definer set search_path = '' as $$
declare w jsonb := public.lp_wie(p_token); r record;
begin
  select * into r from public.lp_regel(w, p_regel);
  return 'leveranciersportaal/' || r.lev || '/';
end $$;

-- Mag de aanroeper deze foto zien?
create or replace function public.lp_foto_mag(p_token text, p_pad text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare w jsonb := public.lp_wie(p_token); lev bigint := (w->>'lev')::bigint;
begin
  if w->>'rol' = 'admin' then return true; end if;
  return exists (
    select 1 from public.inkooporder_regels r join public.inkooporders p on p.id = r.inkooporder_id
      left join public.artikelen a on a.id = r.artikel_id left join public.designs d on d.id = a.design_id
     where p.leverancier_id = lev and public.lp_po_zichtbaar(p.id, p.status, p.ontvangen_op, p.orderdatum)
       and (p_pad = coalesce(r.foto_pad, a.foto_pad, d.hoofdfoto_pad)
            or exists (select 1 from public.lp_fotos f where f.inkoopregel_id = r.id and f.pad = p_pad)));
end $$;

-- ===================================================================== rechten

do $$ declare f text; begin
  foreach f in array array[
    'lp_po_zichtbaar(bigint,text,date,date)', 'lp_regel_status(text,text,numeric,numeric)', 'lp_status_label(text)', 'lp_wie(text)',
    'lp_log(jsonb,text,text,bigint,text,bigint,text)', 'lp_regel(jsonb,bigint)', 'lp_po_bijwerken(bigint)', 'lp_regel_tekst(jsonb)',
    'lp_regel_prijs(jsonb)', 'lp_gegevens(jsonb)', 'lp_regel_nieuw(jsonb,bigint,jsonb)', 'lp_laden(jsonb)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
revoke execute on function public.lp_login(text, text) from public;
revoke execute on function public.lp_logout(text) from public;
revoke execute on function public.lp_api(text, text, jsonb) from public;
revoke execute on function public.lp_foto_map(text, bigint) from public;
revoke execute on function public.lp_foto_mag(text, text) from public;
grant execute on function public.lp_login(text, text) to anon, authenticated;
grant execute on function public.lp_logout(text) to anon, authenticated;
grant execute on function public.lp_api(text, text, jsonb) to anon, authenticated;
grant execute on function public.lp_foto_map(text, bigint) to anon, authenticated;
grant execute on function public.lp_foto_mag(text, text) to anon, authenticated;
