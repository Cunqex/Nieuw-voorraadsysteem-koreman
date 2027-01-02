-- =====================================================================
-- Koreman Voorraad App — databaseschema voor Supabase
-- Uitvoeren: Supabase dashboard → SQL Editor → plak dit hele bestand → Run
-- Veilig om één keer uit te voeren op een lege database.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Nummering (alles start voorlopig bij 9000; later aan te passen naar
-- de IOne-reeksen met:  select setval('artikel_nr_seq', <laatste nr>); )
-- ---------------------------------------------------------------------
create sequence if not exists public.artikel_nr_seq      start 9000;
create sequence if not exists public.inkoop_nr_seq       start 9000;
create sequence if not exists public.offerte_nr_seq      start 9000;
create sequence if not exists public.orderbev_nr_seq     start 9000;
create sequence if not exists public.factuur_nr_seq      start 9000;
create sequence if not exists public.leverancier_nr_seq  start 9000;
create sequence if not exists public.klant_nr_seq        start 9000;

-- ---------------------------------------------------------------------
-- Instellingen (bedrijfsgegevens voor documenten) — één rij
-- ---------------------------------------------------------------------
create table public.instellingen (
  id            smallint primary key default 1 check (id = 1),
  bedrijfsnaam  text not null default 'Koreman',
  adres         text not null default 'Helmstraat 12',
  postcode_plaats text not null default '6211 TA MAASTRICHT',
  land          text not null default 'Nederland',
  telefoon      text default '043 321 2926',
  email         text default 'info@koremanmaastricht.nl',
  website       text default 'www.koremanmaastricht.nl',
  btw_nummer    text default 'NL856189790B01',
  kvk_nummer    text default '65620917',
  iban          text default 'NL93RABO0309129524',
  bic           text default 'RABONL2U',
  verkoper      text default 'R. Koreman',
  afleveradres_inkoop text default E'Helmstraat 12\n6211 TA MAASTRICHT\nThe Netherlands',
  voorwaarden_nl text default 'Op al onze leveringen zijn onze algemene voorwaarden van toepassing.',
  voorwaarden_en text default 'All deliveries are subject to our general terms and conditions.',
  bijgewerkt_op timestamptz not null default now()
);
insert into public.instellingen (id) values (1) on conflict do nothing;

-- ---------------------------------------------------------------------
-- Leveranciers
-- ---------------------------------------------------------------------
create table public.leveranciers (
  id             bigint generated always as identity primary key,
  nummer         integer not null unique default nextval('public.leverancier_nr_seq'),
  naam           text not null,
  contactpersoon text,
  email          text,
  telefoon       text,
  adres          text,
  land           text default 'India',
  valuta         text not null default 'EUR' check (valuta in ('EUR','USD')),
  notities       text,
  actief         boolean not null default true,
  aangemaakt_op  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Klanten (incl. architecten, zakelijk, particulier)
-- ---------------------------------------------------------------------
create table public.klanten (
  id             bigint generated always as identity primary key,
  nummer         integer not null unique default nextval('public.klant_nr_seq'),
  aanhef         text,
  naam           text not null,
  soort          text not null default 'particulier'
                 check (soort in ('particulier','zakelijk','architect','agent')),
  contactpersoon text,
  email          text,
  telefoon       text,
  mobiel         text,
  adres          text,
  postcode_plaats text,
  land           text default 'Nederland',
  btw_nummer     text,
  taal           text not null default 'nl' check (taal in ('nl','en')),
  btw_regeling   text not null default 'nl21'
                 check (btw_regeling in ('nl21','eu_verlegd','export0')),
  notities       text,
  actief         boolean not null default true,
  aangemaakt_op  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Designs (bv. JO#8010 "Fawn") met foto's en CAD's
-- ---------------------------------------------------------------------
create table public.designs (
  id                 bigint generated always as identity primary key,
  naam               text not null,
  leverancier_id     bigint references public.leveranciers(id) on delete set null,
  design_code_lev    text,               -- designnaam/-code van de leverancier (staat op het staal)
  omschrijving       text,
  hoofdfoto_pad      text,               -- pad in storage-bucket 'media'
  notities           text,
  aangemaakt_op      timestamptz not null default now()
);
create index on public.designs (leverancier_id);

create table public.design_bestanden (
  id            bigint generated always as identity primary key,
  design_id     bigint not null references public.designs(id) on delete cascade,
  pad           text not null,
  bestandsnaam  text,
  soort         text not null default 'foto' check (soort in ('foto','cad','overig')),
  aangemaakt_op timestamptz not null default now()
);
create index on public.design_bestanden (design_id);

-- ---------------------------------------------------------------------
-- Artikelen
-- ---------------------------------------------------------------------
create table public.artikelen (
  id                  bigint generated always as identity primary key,
  artikelnummer       integer not null unique default nextval('public.artikel_nr_seq'),
  soort               text not null default 'voorraad'
                      check (soort in ('voorraad','maatwerk','staal','dienst')),
  naam                text not null,
  omschrijving        text,               -- aanvullende omschrijving (materiaal, designnr, maat)
  design_id           bigint references public.designs(id) on delete set null,
  leverancier_id      bigint references public.leveranciers(id) on delete set null,
  productnr_lev       text,
  breedte_cm          numeric(8,1),
  lengte_cm           numeric(8,1),
  vorm                text,               -- recht, rond, ovaal, organisch, afgeronde hoeken
  materiaal           text,
  techniek            text,
  kleurcode           text,
  poolhoogte          text,
  gewicht_kg          numeric(8,2),
  hs_code             text,
  inkoopprijs         numeric(12,2),      -- per stuk, in valuta van de leverancier
  inkoopprijs_m2      numeric(12,2),
  verkoopprijs        numeric(12,2),      -- per stuk, EUR incl. btw (winkelprijs)
  verkoopprijs_m2     numeric(12,2),
  foto_pad            text,               -- eigen foto; anders hoofdfoto van design
  actief              boolean not null default true,
  notities            text,
  aangemaakt_op       timestamptz not null default now()
);
create index on public.artikelen (design_id);
create index on public.artikelen (leverancier_id);

-- ---------------------------------------------------------------------
-- Inkooporders
-- ---------------------------------------------------------------------
create table public.inkooporders (
  id                bigint generated always as identity primary key,
  ordernummer       integer not null unique default nextval('public.inkoop_nr_seq'),
  leverancier_id    bigint not null references public.leveranciers(id),
  orderdatum        date not null default current_date,
  leverdatum        text default 'As soon as possible, unless otherwise stated',
  status            text not null default 'concept'
                    check (status in ('concept','verstuurd','bevestigd','in_productie','verzonden','ontvangen','geannuleerd')),
  voor_wie          text not null default 'voorraad' check (voor_wie in ('voorraad','klant')),
  klant_id          bigint references public.klanten(id) on delete set null,  -- INTERN, nooit op PO
  referentie        text,                 -- interne referentie, wél op PO
  verkooporder_id   bigint,               -- FK hieronder toegevoegd
  valuta            text not null default 'EUR' check (valuta in ('EUR','USD')),
  koers_schatting   numeric(10,6),        -- EUR per 1 USD, alleen schatting tot betaald
  afleveradres      text,
  opmerking_lev     text,                 -- op de PO (Engels)
  notities_intern   text,
  verstuurd_op      timestamptz,
  aangemaakt_op     timestamptz not null default now()
);
create index on public.inkooporders (leverancier_id);
create index on public.inkooporders (klant_id);
create index on public.inkooporders (status);

create table public.inkooporder_regels (
  id              bigint generated always as identity primary key,
  inkooporder_id  bigint not null references public.inkooporders(id) on delete cascade,
  artikel_id      bigint references public.artikelen(id) on delete set null,
  omschrijving    text,
  aantal          numeric(10,2) not null default 1 check (aantal > 0),
  prijs           numeric(12,2) not null default 0,   -- per stuk, valuta van de PO
  foto_pad        text,                               -- gekozen foto/CAD voor deze regel
  aantal_ontvangen numeric(10,2) not null default 0,
  volgorde        integer not null default 0
);
create index on public.inkooporder_regels (inkooporder_id);
create index on public.inkooporder_regels (artikel_id);

-- Betalingen aan leverancier (bedrag in PO-valuta + werkelijk afgeschreven EUR)
create table public.inkoop_betalingen (
  id              bigint generated always as identity primary key,
  inkooporder_id  bigint not null references public.inkooporders(id) on delete cascade,
  datum           date not null default current_date,
  bedrag          numeric(12,2) not null,          -- in valuta van de PO
  bedrag_eur      numeric(12,2) not null,          -- werkelijk afgeschreven in euro
  omschrijving    text,
  aangemaakt_op   timestamptz not null default now()
);
create index on public.inkoop_betalingen (inkooporder_id);

-- Bijkomende kosten (vracht, invoerrechten) — telt NIET mee in voorraadwaarde
create table public.inkoop_kosten (
  id              bigint generated always as identity primary key,
  inkooporder_id  bigint not null references public.inkooporders(id) on delete cascade,
  datum           date not null default current_date,
  soort           text not null default 'vracht'
                  check (soort in ('vracht','invoerrechten','inklaring','verzekering','overig')),
  bedrag_eur      numeric(12,2) not null,
  omschrijving    text
);
create index on public.inkoop_kosten (inkooporder_id);

-- ---------------------------------------------------------------------
-- Verkooporders (offerte → orderbevestiging → factuur), altijd in EUR
-- ---------------------------------------------------------------------
create table public.verkooporders (
  id                 bigint generated always as identity primary key,
  offertenummer      integer unique,
  orderbev_nummer    integer unique,
  factuurnummer      integer unique,
  klant_id           bigint not null references public.klanten(id),
  status             text not null default 'offerte'
                     check (status in ('offerte','bevestigd','geleverd','gefactureerd','betaald','geannuleerd')),
  taal               text not null default 'nl' check (taal in ('nl','en')),
  btw_regeling       text not null default 'nl21' check (btw_regeling in ('nl21','eu_verlegd','export0')),
  orderdatum         date not null default current_date,
  offerte_datum      date,
  orderbev_datum     date,
  factuur_datum      date,
  aanbetaling_pct    numeric(5,2) not null default 50,
  betaalvoorwaarden  text,
  levermethode       text,
  afleveradres       text,
  klant_referentie   text,
  opmerking          text,               -- op documenten
  notities_intern    text,
  aangemaakt_op      timestamptz not null default now()
);
create index on public.verkooporders (klant_id);
create index on public.verkooporders (status);

alter table public.inkooporders
  add constraint inkooporders_verkooporder_fk
  foreign key (verkooporder_id) references public.verkooporders(id) on delete set null;
create index on public.inkooporders (verkooporder_id);

create table public.verkooporder_regels (
  id               bigint generated always as identity primary key,
  verkooporder_id  bigint not null references public.verkooporders(id) on delete cascade,
  artikel_id       bigint references public.artikelen(id) on delete set null,
  omschrijving     text,
  aantal           numeric(10,2) not null default 1 check (aantal > 0),
  prijs            numeric(12,2) not null default 0,  -- per stuk, EUR excl. btw
  korting_pct      numeric(5,2) not null default 0,
  bestellen        boolean not null default false,    -- moet bij leverancier besteld worden
  inkoopregel_id   bigint references public.inkooporder_regels(id) on delete set null,
  geleverd         boolean not null default false,
  volgorde         integer not null default 0
);
create index on public.verkooporder_regels (verkooporder_id);
create index on public.verkooporder_regels (artikel_id);
create index on public.verkooporder_regels (inkoopregel_id);

create table public.verkoop_betalingen (
  id               bigint generated always as identity primary key,
  verkooporder_id  bigint not null references public.verkooporders(id) on delete cascade,
  datum            date not null default current_date,
  bedrag           numeric(12,2) not null,
  soort            text not null default 'aanbetaling' check (soort in ('aanbetaling','restbetaling','overig')),
  omschrijving     text
);
create index on public.verkoop_betalingen (verkooporder_id);

-- ---------------------------------------------------------------------
-- Voorraadmutaties (ontvangst +, verkoop -, correctie ±)
-- ---------------------------------------------------------------------
create table public.voorraad_mutaties (
  id               bigint generated always as identity primary key,
  artikel_id       bigint not null references public.artikelen(id) on delete cascade,
  aantal           numeric(10,2) not null,
  soort            text not null check (soort in ('ontvangst','verkoop','correctie','beginvoorraad')),
  inkoopregel_id   bigint references public.inkooporder_regels(id) on delete set null,
  verkoopregel_id  bigint references public.verkooporder_regels(id) on delete set null,
  waarde_eur_stuk  numeric(12,2),        -- alleen bij correctie/beginvoorraad
  omschrijving     text,
  datum            timestamptz not null default now()
);
create index on public.voorraad_mutaties (artikel_id);
create index on public.voorraad_mutaties (inkoopregel_id);
create index on public.voorraad_mutaties (verkoopregel_id);

-- Uitlenen / op zicht (stalen én tapijten) bij klant of architect
create table public.uitleningen (
  id               bigint generated always as identity primary key,
  artikel_id       bigint not null references public.artikelen(id) on delete cascade,
  klant_id         bigint not null references public.klanten(id) on delete cascade,
  aantal           numeric(10,2) not null default 1 check (aantal > 0),
  datum_uit        date not null default current_date,
  verwacht_terug   date,
  datum_terug      date,
  notitie          text
);
create index on public.uitleningen (artikel_id);
create index on public.uitleningen (klant_id);
create index on public.uitleningen (artikel_id) where datum_terug is null;

-- =====================================================================
-- Views
-- =====================================================================

-- Werkelijke EUR-kostprijs per inkoopregel:
--  EUR-PO: prijs.
--  USD-PO: prijs × (som betaald EUR / som betaald USD); nog niet betaald → schattingskoers.
create view public.v_inkoopregel_kostprijs with (security_invoker = true) as
select r.id as inkoopregel_id,
       r.artikel_id,
       po.valuta,
       r.prijs,
       case
         when po.valuta = 'EUR' then r.prijs
         when b.som_bedrag > 0 then round(r.prijs * b.som_eur / b.som_bedrag, 2)
         when po.koers_schatting is not null then round(r.prijs * po.koers_schatting, 2)
         else null
       end as kostprijs_eur_stuk,
       (po.valuta = 'USD' and coalesce(b.som_bedrag,0) = 0) as is_schatting
from public.inkooporder_regels r
join public.inkooporders po on po.id = r.inkooporder_id
left join lateral (
  select sum(bedrag) as som_bedrag, sum(bedrag_eur) as som_eur
  from public.inkoop_betalingen pb where pb.inkooporder_id = po.id
) b on true;

-- Voorraad per artikel: totaal, uitgeleend, in showroom, gemiddelde kostprijs en waarde
create view public.v_voorraad with (security_invoker = true) as
with mut as (
  select artikel_id, sum(aantal) as totaal from public.voorraad_mutaties group by artikel_id
),
uit as (
  select artikel_id, sum(aantal) as uitgeleend
  from public.uitleningen where datum_terug is null group by artikel_id
),
kost as (
  select m.artikel_id,
         sum(m.aantal * coalesce(k.kostprijs_eur_stuk, m.waarde_eur_stuk)) / nullif(sum(m.aantal),0) as gem_kostprijs_eur,
         bool_or(coalesce(k.is_schatting,false)) as bevat_schatting
  from public.voorraad_mutaties m
  left join public.v_inkoopregel_kostprijs k on k.inkoopregel_id = m.inkoopregel_id
  where m.aantal > 0 and m.soort in ('ontvangst','beginvoorraad','correctie')
  group by m.artikel_id
)
select a.id as artikel_id,
       coalesce(mut.totaal,0)                         as voorraad_totaal,
       coalesce(uit.uitgeleend,0)                     as uitgeleend,
       coalesce(mut.totaal,0) - coalesce(uit.uitgeleend,0) as in_showroom,
       round(kost.gem_kostprijs_eur, 2)               as gem_kostprijs_eur,
       round(coalesce(mut.totaal,0) * kost.gem_kostprijs_eur, 2) as voorraadwaarde_eur,
       coalesce(kost.bevat_schatting,false)           as bevat_schatting
from public.artikelen a
left join mut  on mut.artikel_id  = a.id
left join uit  on uit.artikel_id  = a.id
left join kost on kost.artikel_id = a.id;

-- Totalen per inkooporder
create view public.v_inkooporder_totalen with (security_invoker = true) as
select po.id as inkooporder_id,
       coalesce((select sum(aantal*prijs) from public.inkooporder_regels r where r.inkooporder_id = po.id),0) as totaal,
       coalesce((select sum(bedrag)      from public.inkoop_betalingen b where b.inkooporder_id = po.id),0) as betaald,
       coalesce((select sum(bedrag_eur)  from public.inkoop_betalingen b where b.inkooporder_id = po.id),0) as betaald_eur,
       coalesce((select sum(bedrag_eur)  from public.inkoop_kosten k where k.inkooporder_id = po.id),0) as kosten_eur
from public.inkooporders po;

-- Totalen per verkooporder
create view public.v_verkooporder_totalen with (security_invoker = true) as
select so.id as verkooporder_id,
       round(coalesce(r.netto,0),2) as netto,
       round(coalesce(r.netto,0) * case when so.btw_regeling = 'nl21' then 0.21 else 0 end, 2) as btw,
       round(coalesce(r.netto,0) * case when so.btw_regeling = 'nl21' then 1.21 else 1 end, 2) as totaal,
       coalesce(b.betaald,0) as betaald
from public.verkooporders so
left join lateral (
  select sum(aantal * prijs * (1 - korting_pct/100)) as netto
  from public.verkooporder_regels where verkooporder_id = so.id
) r on true
left join lateral (
  select sum(bedrag) as betaald from public.verkoop_betalingen where verkooporder_id = so.id
) b on true;

-- =====================================================================
-- Functies (acties)
-- =====================================================================

-- Volgend document-nummer toekennen aan verkooporder
create or replace function public.ken_nummer_toe(p_order bigint, p_soort text)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare n integer;
begin
  if p_soort = 'offerte' then
    update public.verkooporders set offertenummer = coalesce(offertenummer, nextval('public.offerte_nr_seq')),
           offerte_datum = coalesce(offerte_datum, current_date)
     where id = p_order returning offertenummer into n;
  elsif p_soort = 'orderbevestiging' then
    update public.verkooporders set orderbev_nummer = coalesce(orderbev_nummer, nextval('public.orderbev_nr_seq')),
           orderbev_datum = coalesce(orderbev_datum, current_date),
           status = case when status = 'offerte' then 'bevestigd' else status end
     where id = p_order returning orderbev_nummer into n;
  elsif p_soort = 'factuur' then
    update public.verkooporders set factuurnummer = coalesce(factuurnummer, nextval('public.factuur_nr_seq')),
           factuur_datum = coalesce(factuur_datum, current_date),
           status = case when status in ('offerte','bevestigd','geleverd') then 'gefactureerd' else status end
     where id = p_order returning factuurnummer into n;
  else
    raise exception 'Onbekende documentsoort %', p_soort;
  end if;
  return n;
end $$;

-- Concept-inkooporders maken voor alle "bestellen"-regels van een verkooporder
-- (één PO per leverancier). Geeft het aantal aangemaakte PO's terug.
create or replace function public.maak_inkooporders_voor_verkoop(p_order bigint)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  so record;
  lev record;
  po_id bigint;
  aantal_po integer := 0;
  r record;
begin
  select * into so from public.verkooporders where id = p_order;
  if not found then raise exception 'Verkooporder % niet gevonden', p_order; end if;

  for lev in
    select distinct a.leverancier_id
    from public.verkooporder_regels vr
    join public.artikelen a on a.id = vr.artikel_id
    where vr.verkooporder_id = p_order and vr.bestellen and vr.inkoopregel_id is null
      and a.leverancier_id is not null
  loop
    insert into public.inkooporders (leverancier_id, voor_wie, klant_id, referentie, verkooporder_id, valuta, afleveradres)
    select lev.leverancier_id, 'klant', so.klant_id,
           'KOR-' || coalesce(so.orderbev_nummer, so.offertenummer, so.id)::text,
           so.id, l.valuta, i.afleveradres_inkoop
    from public.leveranciers l, public.instellingen i
    where l.id = lev.leverancier_id
    returning id into po_id;
    aantal_po := aantal_po + 1;

    for r in
      select vr.id as vr_id, vr.aantal, a.id as art_id, a.inkoopprijs,
             coalesce(a.foto_pad, d.hoofdfoto_pad) as foto,
             concat_ws(E'\n', a.naam, a.omschrijving,
               case when d.design_code_lev is not null then 'Design: ' || d.design_code_lev end) as oms
      from public.verkooporder_regels vr
      join public.artikelen a on a.id = vr.artikel_id
      left join public.designs d on d.id = a.design_id
      where vr.verkooporder_id = p_order and vr.bestellen and vr.inkoopregel_id is null
        and a.leverancier_id = lev.leverancier_id
    loop
      with nieuw as (
        insert into public.inkooporder_regels (inkooporder_id, artikel_id, omschrijving, aantal, prijs, foto_pad)
        values (po_id, r.art_id, r.oms, r.aantal, coalesce(r.inkoopprijs,0), r.foto)
        returning id
      )
      update public.verkooporder_regels set inkoopregel_id = (select id from nieuw) where id = r.vr_id;
    end loop;
  end loop;
  return aantal_po;
end $$;

-- Ontvangst boeken op een inkoopregel (deellevering mogelijk)
create or replace function public.ontvang_inkoopregel(p_regel bigint, p_aantal numeric)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare r record;
begin
  select * into r from public.inkooporder_regels where id = p_regel for update;
  if not found then raise exception 'Regel niet gevonden'; end if;
  if p_aantal <= 0 then raise exception 'Aantal moet groter dan 0 zijn'; end if;
  if r.aantal_ontvangen + p_aantal > r.aantal then
    raise exception 'Er wordt meer ontvangen (%) dan besteld (%)', r.aantal_ontvangen + p_aantal, r.aantal;
  end if;

  update public.inkooporder_regels set aantal_ontvangen = aantal_ontvangen + p_aantal where id = p_regel;

  if r.artikel_id is not null then
    insert into public.voorraad_mutaties (artikel_id, aantal, soort, inkoopregel_id, omschrijving)
    values (r.artikel_id, p_aantal, 'ontvangst', p_regel, 'Ontvangst inkooporder');
  end if;

  -- Hele PO ontvangen? Status bijwerken.
  if not exists (select 1 from public.inkooporder_regels
                 where inkooporder_id = r.inkooporder_id and aantal_ontvangen < aantal) then
    update public.inkooporders set status = 'ontvangen' where id = r.inkooporder_id;
  end if;
end $$;

-- Verkooporder leveren: voorraad afboeken voor alle nog niet geleverde regels
create or replace function public.lever_verkooporder(p_order bigint)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.voorraad_mutaties (artikel_id, aantal, soort, verkoopregel_id, omschrijving)
  select vr.artikel_id, -vr.aantal, 'verkoop', vr.id, 'Levering verkooporder'
  from public.verkooporder_regels vr
  join public.artikelen a on a.id = vr.artikel_id
  where vr.verkooporder_id = p_order and not vr.geleverd and a.soort <> 'dienst';

  -- Lag het artikel op zicht bij dezelfde klant? Dan is de uitlening afgesloten.
  update public.uitleningen u set datum_terug = current_date,
         notitie = concat_ws(' – ', u.notitie, 'verkocht')
    from public.verkooporders so
   where so.id = p_order and u.klant_id = so.klant_id and u.datum_terug is null
     and u.artikel_id in (select artikel_id from public.verkooporder_regels
                          where verkooporder_id = p_order and not geleverd and artikel_id is not null);

  update public.verkooporder_regels set geleverd = true
   where verkooporder_id = p_order and not geleverd;

  update public.verkooporders set status = 'geleverd'
   where id = p_order and status in ('offerte','bevestigd');
end $$;

-- Verkooporder maken vanuit een inkooporder: regels worden overgenomen en gekoppeld
create or replace function public.maak_verkooporder_voor_inkoop(p_po bigint, p_klant bigint)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  po record;
  k record;
  so_id bigint;
begin
  select * into po from public.inkooporders where id = p_po for update;
  if not found then raise exception 'Inkooporder niet gevonden'; end if;
  if po.verkooporder_id is not null then
    raise exception 'Deze inkooporder is al gekoppeld aan een verkooporder';
  end if;
  select * into k from public.klanten where id = p_klant;
  if not found then raise exception 'Klant niet gevonden'; end if;

  insert into public.verkooporders (klant_id, taal, btw_regeling, aanbetaling_pct)
  values (k.id, k.taal, k.btw_regeling, case when k.soort = 'particulier' then 100 else 50 end)
  returning id into so_id;

  insert into public.verkooporder_regels (verkooporder_id, artikel_id, omschrijving, aantal, prijs, bestellen, inkoopregel_id, volgorde)
  select so_id, r.artikel_id,
         coalesce(nullif(concat_ws(E'\n', a.naam, a.omschrijving), ''), r.omschrijving),
         r.aantal, coalesce(round(a.verkoopprijs / 1.21, 2), 0),
         r.artikel_id is not null, r.id, r.volgorde
  from public.inkooporder_regels r
  left join public.artikelen a on a.id = r.artikel_id
  where r.inkooporder_id = p_po
    and not exists (select 1 from public.verkooporder_regels v where v.inkoopregel_id = r.id)
  order by r.volgorde, r.id;

  update public.inkooporders set verkooporder_id = so_id, voor_wie = 'klant', klant_id = k.id where id = p_po;
  return so_id;
end $$;
revoke execute on function public.maak_verkooporder_voor_inkoop(bigint, bigint) from public, anon;
grant execute on function public.maak_verkooporder_voor_inkoop(bigint, bigint) to authenticated;

-- =====================================================================
-- Beveiliging: alleen ingelogde gebruikers (iedereen ziet alles)
-- =====================================================================
do $$
declare t text;
begin
  foreach t in array array[
    'instellingen','leveranciers','klanten','designs','design_bestanden','artikelen',
    'inkooporders','inkooporder_regels','inkoop_betalingen','inkoop_kosten',
    'verkooporders','verkooporder_regels','verkoop_betalingen',
    'voorraad_mutaties','uitleningen']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "ingelogd_alles" on public.%I for all to authenticated using (true) with check (true)', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

revoke all on all sequences in schema public from anon;
grant usage, select on all sequences in schema public to authenticated;
revoke all on public.v_inkoopregel_kostprijs, public.v_voorraad,
              public.v_inkooporder_totalen, public.v_verkooporder_totalen from anon;
grant select on public.v_inkoopregel_kostprijs, public.v_voorraad,
                public.v_inkooporder_totalen, public.v_verkooporder_totalen to authenticated;
revoke execute on function public.ken_nummer_toe(bigint,text),
                           public.maak_inkooporders_voor_verkoop(bigint),
                           public.ontvang_inkoopregel(bigint,numeric),
                           public.lever_verkooporder(bigint) from public, anon;
grant execute on function public.ken_nummer_toe(bigint,text),
                          public.maak_inkooporders_voor_verkoop(bigint),
                          public.ontvang_inkoopregel(bigint,numeric),
                          public.lever_verkooporder(bigint) to authenticated;

-- =====================================================================
-- Opslag voor foto's en CAD's (privé bucket 'media')
-- =====================================================================
insert into storage.buckets (id, name, public)
values ('media', 'media', false)
on conflict (id) do nothing;

create policy "media_lezen"     on storage.objects for select to authenticated using (bucket_id = 'media');
create policy "media_uploaden"  on storage.objects for insert to authenticated with check (bucket_id = 'media');
create policy "media_wijzigen"  on storage.objects for update to authenticated using (bucket_id = 'media');
create policy "media_verwijderen" on storage.objects for delete to authenticated using (bucket_id = 'media');


-- =====================================================================
-- IOne-import (zelfde inhoud als supabase/migraties/2026-11-14_ione_import.sql)
-- =====================================================================
-- Voorbereiding op de import uit IOne (veilig om opnieuw te draaien)

-- Artikelnummers uit IOne hebben voorloopnullen en tot 16 cijfers: tekst i.p.v. getal
alter table public.artikelen alter column artikelnummer drop default;
alter table public.artikelen alter column artikelnummer type text using artikelnummer::text;
alter table public.artikelen alter column artikelnummer set default nextval('public.artikel_nr_seq')::text;

alter table public.artikelen     add column if not exists omzetgroep text;
alter table public.artikelen     add column if not exists bron text;      -- 'ione' = overgenomen uit IOne
alter table public.inkooporders  add column if not exists bron text;
alter table public.verkooporders add column if not exists bron text;
-- IOne-orders hebben regelprijzen inclusief btw; zo blijven de totalen tot op de cent gelijk
alter table public.verkooporders add column if not exists prijzen_incl_btw boolean not null default false;
alter table public.inkooporder_regels  add column if not exists notitie text;   -- intern, niet op documenten
alter table public.verkooporder_regels add column if not exists notitie text;   -- intern, niet op documenten
create index if not exists artikelen_bron_idx     on public.artikelen (bron)     where bron is not null;
create index if not exists inkooporders_bron_idx  on public.inkooporders (bron)  where bron is not null;
create index if not exists verkooporders_bron_idx on public.verkooporders (bron) where bron is not null;

create or replace view public.v_verkooporder_totalen with (security_invoker = true) as
select so.id as verkooporder_id,
       round(case when so.prijzen_incl_btw and so.btw_regeling = 'nl21' then coalesce(r.som,0) / 1.21 else coalesce(r.som,0) end, 2) as netto,
       round(case when so.btw_regeling <> 'nl21' then 0
                  when so.prijzen_incl_btw then coalesce(r.som,0) - coalesce(r.som,0) / 1.21
                  else coalesce(r.som,0) * 0.21 end, 2) as btw,
       round(case when so.btw_regeling = 'nl21' and not so.prijzen_incl_btw then coalesce(r.som,0) * 1.21 else coalesce(r.som,0) end, 2) as totaal,
       coalesce(b.betaald,0) as betaald
from public.verkooporders so
left join lateral (
  select sum(aantal * prijs * (1 - korting_pct/100)) as som
  from public.verkooporder_regels where verkooporder_id = so.id
) r on true
left join lateral (
  select sum(bedrag) as betaald from public.verkoop_betalingen where verkooporder_id = so.id
) b on true;


-- Datums bijhouden op orders (veilig om opnieuw te draaien)
alter table public.verkooporders add column if not exists geleverd_op date;
alter table public.verkooporders add column if not exists betaald_op  date;
alter table public.inkooporders  add column if not exists bevestigd_op date;
alter table public.inkooporders  add column if not exists ontvangen_op date;

-- Datum automatisch invullen zodra de status verandert (alleen als hij nog leeg is)
create or replace function public.zet_statusdatums() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    if tg_table_name = 'verkooporders' then
      if new.status = 'geleverd' and new.geleverd_op is null then new.geleverd_op := current_date; end if;
      if new.status = 'betaald'  and new.betaald_op  is null then new.betaald_op  := current_date; end if;
    else
      if new.status = 'verstuurd' and new.verstuurd_op is null then new.verstuurd_op := now(); end if;
      if new.status = 'bevestigd' and new.bevestigd_op is null then new.bevestigd_op := current_date; end if;
      if new.status = 'ontvangen' and new.ontvangen_op is null then new.ontvangen_op := current_date; end if;
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.zet_statusdatums() from public, anon, authenticated;

drop trigger if exists statusdatums on public.verkooporders;
create trigger statusdatums before update on public.verkooporders
  for each row execute function public.zet_statusdatums();
drop trigger if exists statusdatums on public.inkooporders;
create trigger statusdatums before update on public.inkooporders
  for each row execute function public.zet_statusdatums();

-- Koppeling met de website (QR-code staalkaart)
alter table public.artikelen add column if not exists website_handle text;
alter table public.designs   add column if not exists website_handle text;


-- Reinigingen: tapijt van een klant laten reinigen, los van verkooporders (veilig om opnieuw te draaien)
create sequence if not exists public.reiniging_nr_seq start 9000;

create table if not exists public.reinigingen (
  id               bigint generated always as identity primary key,
  nummer           integer not null unique default nextval('public.reiniging_nr_seq'),
  klant_id         bigint not null references public.klanten(id),
  reiniger_id      bigint references public.leveranciers(id) on delete set null,   -- aan wie het is uitbesteed
  status           text not null default 'aangenomen'
                   check (status in ('aangenomen','bij_reiniger','klaar','opgehaald','geannuleerd')),
  datum_binnen     date not null default current_date,
  verwacht_klaar   date,
  naar_reiniger_op date,
  klaar_op         date,
  opgehaald_op     date,
  kosten_reiniger  numeric(12,2),              -- wat de reiniger ons rekent (excl. btw), intern
  factuurnummer    integer unique,
  factuur_datum    date,
  betaald_op       date,
  betaalwijze      text,
  opmerking        text,                       -- komt op de bon en de factuur
  notities_intern  text,
  aangemaakt_op    timestamptz not null default now()
);
create index if not exists reinigingen_klant_idx  on public.reinigingen (klant_id);
create index if not exists reinigingen_status_idx on public.reinigingen (status);

create table if not exists public.reiniging_regels (
  id            bigint generated always as identity primary key,
  reiniging_id  bigint not null references public.reinigingen(id) on delete cascade,
  omschrijving  text,                          -- welk tapijt
  lengte_cm     numeric(8,1),
  breedte_cm    numeric(8,1),
  behandeling   text,                          -- bv. reinigen, franjes herstellen
  prijs         numeric(12,2) not null default 0,   -- inclusief btw
  foto_pad      text,
  volgorde      integer not null default 0
);
create index if not exists reiniging_regels_reiniging_idx on public.reiniging_regels (reiniging_id);

do $$
declare t text;
begin
  foreach t in array array['reinigingen','reiniging_regels'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "ingelogd_alles" on public.%I', t);
    execute format('create policy "ingelogd_alles" on public.%I for all to authenticated using (true) with check (true)', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
grant usage, select on sequence public.reiniging_nr_seq to authenticated;

-- Factuurnummer uit dezelfde reeks als de verkoopfacturen (één doorlopende nummering)
create or replace function public.reiniging_factuur(p_id bigint) returns integer
language plpgsql security invoker set search_path = '' as $$
declare n integer;
begin
  update public.reinigingen
     set factuurnummer = coalesce(factuurnummer, nextval('public.factuur_nr_seq')),
         factuur_datum = coalesce(factuur_datum, current_date)
   where id = p_id returning factuurnummer into n;
  if n is null then raise exception 'Reiniging niet gevonden'; end if;
  return n;
end $$;
revoke execute on function public.reiniging_factuur(bigint) from public, anon;
grant execute on function public.reiniging_factuur(bigint) to authenticated;
-- Reiniging: standaard € 30 per m², extra behandelingen Scotchgard en antimot (+ € 5 per m² per stuk)
alter table public.reiniging_regels add column if not exists scotchgard boolean not null default false;
alter table public.reiniging_regels add column if not exists antimot boolean not null default false;
alter table public.reiniging_regels add column if not exists prijs_handmatig boolean not null default false;
-- Bestaande regels met een ingevulde prijs houden hun prijs
update public.reiniging_regels set prijs_handmatig = true where prijs > 0 and not prijs_handmatig;
-- Reiniging: reparatie per tapijt, prijs zelf in te vullen
alter table public.reiniging_regels add column if not exists reparatie text;
alter table public.reiniging_regels add column if not exists reparatie_prijs numeric(12,2);


-- Voorraadcontrole: bijhouden welke artikelen zijn nagelopen (veilig om opnieuw te draaien)
alter table public.artikelen add column if not exists voorraad_gecontroleerd_op date;


-- Korting in euro's op een verkoopregel, naast de korting in procenten (veilig om opnieuw te draaien).
-- Het bedrag gaat van het regeltotaal af, in dezelfde prijssoort als de regelprijs (excl. of incl. btw).
alter table public.verkooporder_regels add column if not exists korting_bedrag numeric(12,2) not null default 0;

create or replace view public.v_verkooporder_totalen with (security_invoker = true) as
select so.id as verkooporder_id,
       round(case when so.prijzen_incl_btw and so.btw_regeling = 'nl21' then coalesce(r.som,0) / 1.21 else coalesce(r.som,0) end, 2) as netto,
       round(case when so.btw_regeling <> 'nl21' then 0
                  when so.prijzen_incl_btw then coalesce(r.som,0) - coalesce(r.som,0) / 1.21
                  else coalesce(r.som,0) * 0.21 end, 2) as btw,
       round(case when so.btw_regeling = 'nl21' and not so.prijzen_incl_btw then coalesce(r.som,0) * 1.21 else coalesce(r.som,0) end, 2) as totaal,
       coalesce(b.betaald,0) as betaald
from public.verkooporders so
left join lateral (
  select sum(aantal * prijs * (1 - korting_pct/100) - korting_bedrag) as som
  from public.verkooporder_regels where verkooporder_id = so.id
) r on true
left join lateral (
  select sum(bedrag) as betaald from public.verkoop_betalingen where verkooporder_id = so.id
) b on true;


-- Websiteorder (Shopify, koremanmaastricht.nl) doorzetten naar de voorraad-app. Veilig om opnieuw te draaien.
-- De knop in de Shopify-admin stuurt de order naar de edge function "website-order"; die roept deze functie aan.
alter table public.verkooporders add column if not exists website_order text;
create unique index if not exists verkooporders_website_order_uq on public.verkooporders (website_order) where website_order is not null;

create or replace function public.website_order_ontvangen(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  nr      text := nullif(trim(p->>'order'), '');
  mail    text := lower(nullif(trim(p->>'email'), ''));
  fa      jsonb := coalesce(nullif(p->'factuuradres', 'null'::jsonb), '{}'::jsonb);
  aa      jsonb := coalesce(nullif(p->'afleveradres', 'null'::jsonb), '{}'::jsonb);
  adr     jsonb;
  naam    text;
  bedrijf text;
  land    text;
  so_id   bigint;
  so_nr   integer;
  kid     bigint;
  klant_nieuw boolean := false;
  dag     date;
  totaal  numeric;
  app_totaal numeric;
  btw     numeric;
  verzend numeric;
  incl    boolean;
  regeling text := 'nl21';
  r       jsonb;
  i       integer := 0;
  sku     text;
  art     bigint;
  n       numeric;
  gekoppeld integer := 0;
  los     integer := 0;
  getal   constant text := '[^0-9.\-]';
begin
  if nr is null then raise exception 'Het ordernummer van de website ontbreekt'; end if;

  select id, orderbev_nummer into so_id, so_nr from public.verkooporders where website_order = nr;
  if found then
    return jsonb_build_object('nieuw', false, 'verkooporder_id', so_id, 'ordernummer', so_nr, 'website_order', nr);
  end if;

  adr := case when fa <> '{}'::jsonb then fa else aa end;
  bedrijf := nullif(trim(coalesce(adr->>'bedrijf', p#>>'{klant,bedrijf}', '')), '');
  naam := nullif(trim(coalesce(nullif(trim(adr->>'naam'), ''), concat_ws(' ', p#>>'{klant,voornaam}', p#>>'{klant,achternaam}'), '')), '');
  land := nullif(trim(coalesce(adr->>'land', '')), '');
  dag := coalesce((nullif(p->>'datum', '')::timestamptz at time zone 'Europe/Amsterdam')::date, current_date);
  totaal  := coalesce(nullif(regexp_replace(coalesce(p->>'totaal', ''), getal, '', 'g'), '')::numeric, 0);
  btw     := coalesce(nullif(regexp_replace(coalesce(p->>'btw', ''), getal, '', 'g'), '')::numeric, 0);
  verzend := coalesce(nullif(regexp_replace(coalesce(p->>'verzendkosten', ''), getal, '', 'g'), '')::numeric, 0);
  incl := coalesce(lower(p->>'incl_btw') in ('true', 't', '1', 'ja'), true);
  if btw = 0 and totaal > 0 then regeling := 'export0'; incl := false; end if;

  -- klant: bestaande klant met hetzelfde e-mailadres, anders een nieuwe
  if mail is not null then
    select id into kid from public.klanten where lower(email) = mail order by id limit 1;
  end if;
  if kid is null then
    insert into public.klanten (naam, soort, contactpersoon, email, telefoon, adres, postcode_plaats, land, taal, btw_regeling, notities)
    values (coalesce(bedrijf, naam, mail, 'Websiteklant ' || nr),
            case when bedrijf is not null then 'zakelijk' else 'particulier' end,
            case when bedrijf is not null then naam end,
            mail, nullif(trim(coalesce(nullif(adr->>'telefoon', ''), p->>'telefoon', '')), ''),
            nullif(trim(concat_ws(' ', adr->>'adres1', adr->>'adres2')), ''),
            nullif(trim(concat_ws(' ', adr->>'postcode', adr->>'plaats')), ''),
            case when land is null or land ~* '^(nederland|netherlands|the netherlands)$' then 'Nederland' else land end,
            case when land is null or land ~* '^(nederland|netherlands|the netherlands|belgi)' then 'nl' else 'en' end,
            regeling, 'Aangemaakt vanuit websiteorder ' || nr)
    returning id into kid;
    klant_nieuw := true;
  end if;

  begin
    insert into public.verkooporders (klant_id, status, taal, btw_regeling, prijzen_incl_btw, orderdatum, orderbev_datum, klant_referentie,
                                      afleveradres, opmerking, notities_intern, bron, website_order, aanbetaling_pct)
    values (kid, 'offerte', (select taal from public.klanten where id = kid), regeling, incl, dag, dag, 'Website ' || nr,
            case when aa <> '{}'::jsonb and aa is distinct from fa then
              nullif(trim(concat_ws(E'\n', nullif(trim(aa->>'naam'), ''), nullif(trim(aa->>'bedrijf'), ''),
                nullif(trim(concat_ws(' ', aa->>'adres1', aa->>'adres2')), ''), nullif(trim(concat_ws(' ', aa->>'postcode', aa->>'plaats')), ''), nullif(trim(aa->>'land'), ''))), '') end,
            null, nullif(trim(concat_ws(E'\n', 'Doorgezet vanaf de website (order ' || nr || ').', nullif(trim(p->>'opmerking'), ''))), ''),
            'website', nr, 100)
    returning id into so_id;
  exception when unique_violation then
    select id, orderbev_nummer into so_id, so_nr from public.verkooporders where website_order = nr;
    return jsonb_build_object('nieuw', false, 'verkooporder_id', so_id, 'ordernummer', so_nr, 'website_order', nr);
  end;
  so_nr := public.ken_nummer_toe(so_id, 'orderbevestiging');

  -- regels: artikel zoeken op artikelnummer (SKU), ook als de voorloopnullen ontbreken
  for r in select value from jsonb_array_elements(case when jsonb_typeof(p->'regels') = 'array' then p->'regels' else '[]'::jsonb end) loop
    n := coalesce(nullif(regexp_replace(coalesce(r->>'aantal', ''), getal, '', 'g'), '')::numeric, 1);
    if n <= 0 then continue; end if;
    sku := nullif(trim(r->>'sku'), ''); art := null;
    if sku is not null then
      select id into art from public.artikelen where upper(artikelnummer) = upper(sku) limit 1;
      if art is null and sku ~ '^[0-9]+$' then
        select id into art from public.artikelen where artikelnummer ~ '^[0-9]+$' and ltrim(artikelnummer, '0') = ltrim(sku, '0') order by id limit 1;
      end if;
    end if;
    if art is null then los := los + 1; else gekoppeld := gekoppeld + 1; end if;
    insert into public.verkooporder_regels (verkooporder_id, artikel_id, omschrijving, aantal, prijs, korting_bedrag, notitie, volgorde)
    values (so_id, art,
            nullif(trim(concat_ws(' - ', nullif(trim(r->>'titel'), ''), nullif(nullif(trim(r->>'variant'), ''), 'Default Title'))), ''),
            n, coalesce(nullif(regexp_replace(coalesce(r->>'prijs', ''), getal, '', 'g'), '')::numeric, 0),
            -- korting: verschil tussen de stuksprijs en de prijs na alle kortingen (ook kortingscodes), anders het opgegeven kortingsbedrag
            greatest(coalesce(
              (nullif(regexp_replace(coalesce(r->>'prijs', ''), getal, '', 'g'), '')::numeric
                - nullif(regexp_replace(coalesce(r->>'prijs_na_korting', ''), getal, '', 'g'), '')::numeric) * n,
              nullif(regexp_replace(coalesce(r->>'korting', ''), getal, '', 'g'), '')::numeric, 0), 0),
            case when art is null then 'Niet gekoppeld aan een artikel' || coalesce(' (artikelnummer op de website: ' || sku || ')', ' (geen artikelnummer op de website)') end,
            i);
    i := i + 1;
  end loop;
  if verzend > 0 then
    insert into public.verkooporder_regels (verkooporder_id, omschrijving, aantal, prijs, volgorde) values (so_id, 'Verzendkosten', 1, verzend, i);
  end if;

  if upper(coalesce(p->>'betaald', '')) = 'PAID' and totaal > 0 then
    insert into public.verkoop_betalingen (verkooporder_id, datum, bedrag, soort, omschrijving) values (so_id, dag, totaal, 'overig', 'Betaald via de website');
  end if;

  -- controle: komt het totaal overeen met het totaal op de website?
  select t.totaal into app_totaal from public.v_verkooporder_totalen t where t.verkooporder_id = so_id;
  if totaal > 0 and abs(coalesce(app_totaal, 0) - totaal) > 0.05 then
    update public.verkooporders set notities_intern = concat_ws(E'\n', notities_intern,
      'Let op: het totaal op de website is € ' || to_char(totaal, 'FM999G999G990D00') || ', hier € ' || to_char(coalesce(app_totaal, 0), 'FM999G999G990D00') || '. Controleer de regels.')
     where id = so_id;
  end if;

  return jsonb_build_object('nieuw', true, 'verkooporder_id', so_id, 'ordernummer', so_nr, 'website_order', nr,
                            'totaal_website', totaal, 'totaal_app', app_totaal,
                            'klant_id', kid, 'klant_nieuw', klant_nieuw, 'regels_gekoppeld', gekoppeld, 'regels_los', los);
end $$;

revoke all on function public.website_order_ontvangen(jsonb) from public, anon, authenticated;
grant execute on function public.website_order_ontvangen(jsonb) to service_role;


-- Kleuren van een artikel: een lijst met ARS-kleuren en/of zelf omschreven kleuren (veilig om opnieuw te draaien).
-- Elk item: {"soort": "ars" | "eigen", "naam": "..."}
alter table public.artikelen add column if not exists kleuren jsonb not null default '[]'::jsonb;


-- Websiteorder: regels die niet op voorraad zijn krijgen 'Bestellen' en er wordt meteen een concept-inkooporder gemaakt.
-- Veilig om opnieuw te draaien.
create or replace function public.website_order_ontvangen(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  nr      text := nullif(trim(p->>'order'), '');
  mail    text := lower(nullif(trim(p->>'email'), ''));
  fa      jsonb := coalesce(nullif(p->'factuuradres', 'null'::jsonb), '{}'::jsonb);
  aa      jsonb := coalesce(nullif(p->'afleveradres', 'null'::jsonb), '{}'::jsonb);
  adr     jsonb;
  naam    text;
  bedrijf text;
  land    text;
  so_id   bigint;
  so_nr   integer;
  f_nr    integer;
  kid     bigint;
  klant_nieuw boolean := false;
  dag     date;
  totaal  numeric;
  app_totaal numeric;
  btw     numeric;
  verzend numeric;
  incl    boolean;
  regeling text := 'nl21';
  r       jsonb;
  i       integer := 0;
  sku     text;
  art     bigint;
  n       numeric;
  gekoppeld integer := 0;
  los     integer := 0;
  moet_bestellen boolean;
  n_po    integer := 0;
  getal   constant text := '[^0-9.\-]';
begin
  if nr is null then raise exception 'Het ordernummer van de website ontbreekt'; end if;

  select id, orderbev_nummer into so_id, so_nr from public.verkooporders where website_order = nr;
  if found then
    return jsonb_build_object('nieuw', false, 'verkooporder_id', so_id, 'ordernummer', so_nr, 'website_order', nr);
  end if;

  adr := case when fa <> '{}'::jsonb then fa else aa end;
  bedrijf := nullif(trim(coalesce(adr->>'bedrijf', p#>>'{klant,bedrijf}', '')), '');
  naam := nullif(trim(coalesce(nullif(trim(adr->>'naam'), ''), concat_ws(' ', p#>>'{klant,voornaam}', p#>>'{klant,achternaam}'), '')), '');
  land := nullif(trim(coalesce(adr->>'land', '')), '');
  dag := coalesce((nullif(p->>'datum', '')::timestamptz at time zone 'Europe/Amsterdam')::date, current_date);
  totaal  := coalesce(nullif(regexp_replace(coalesce(p->>'totaal', ''), getal, '', 'g'), '')::numeric, 0);
  btw     := coalesce(nullif(regexp_replace(coalesce(p->>'btw', ''), getal, '', 'g'), '')::numeric, 0);
  verzend := coalesce(nullif(regexp_replace(coalesce(p->>'verzendkosten', ''), getal, '', 'g'), '')::numeric, 0);
  incl := coalesce(lower(p->>'incl_btw') in ('true', 't', '1', 'ja'), true);
  -- De webshop rekent prijzen inclusief btw en legt zelf geen btw-bedrag vast: altijd 21% inbegrepen (uitzonderingen pas je op de order aan)

  -- klant: bestaande klant met hetzelfde e-mailadres, anders een nieuwe
  if mail is not null then
    select id into kid from public.klanten where lower(email) = mail order by id limit 1;
  end if;
  if kid is null then
    insert into public.klanten (naam, soort, contactpersoon, email, telefoon, adres, postcode_plaats, land, taal, btw_regeling, notities)
    values (coalesce(bedrijf, naam, mail, 'Websiteklant ' || nr),
            case when bedrijf is not null then 'zakelijk' else 'particulier' end,
            case when bedrijf is not null then naam end,
            mail, nullif(trim(coalesce(nullif(adr->>'telefoon', ''), p->>'telefoon', '')), ''),
            nullif(trim(concat_ws(' ', adr->>'adres1', adr->>'adres2')), ''),
            nullif(trim(concat_ws(' ', adr->>'postcode', adr->>'plaats')), ''),
            case when land is null or land ~* '^(nederland|netherlands|the netherlands)$' then 'Nederland' else land end,
            case when land is null or land ~* '^(nederland|netherlands|the netherlands|belgi)' then 'nl' else 'en' end,
            regeling, 'Aangemaakt vanuit websiteorder ' || nr)
    returning id into kid;
    klant_nieuw := true;
  end if;

  begin
    insert into public.verkooporders (klant_id, status, taal, btw_regeling, prijzen_incl_btw, orderdatum, orderbev_datum, klant_referentie,
                                      afleveradres, opmerking, notities_intern, bron, website_order, aanbetaling_pct)
    values (kid, 'offerte', (select taal from public.klanten where id = kid), regeling, incl, dag, dag, 'Website ' || nr,
            case when aa <> '{}'::jsonb and aa is distinct from fa then
              nullif(trim(concat_ws(E'\n', nullif(trim(aa->>'naam'), ''), nullif(trim(aa->>'bedrijf'), ''),
                nullif(trim(concat_ws(' ', aa->>'adres1', aa->>'adres2')), ''), nullif(trim(concat_ws(' ', aa->>'postcode', aa->>'plaats')), ''), nullif(trim(aa->>'land'), ''))), '') end,
            null, nullif(trim(concat_ws(E'\n', 'Doorgezet vanaf de website (order ' || nr || ').', nullif(trim(p->>'opmerking'), ''))), ''),
            'website', nr, 100)
    returning id into so_id;
  exception when unique_violation then
    select id, orderbev_nummer into so_id, so_nr from public.verkooporders where website_order = nr;
    return jsonb_build_object('nieuw', false, 'verkooporder_id', so_id, 'ordernummer', so_nr, 'website_order', nr);
  end;
  -- Op de website betaald: geen orderbevestiging nodig, de factuur staat meteen klaar. Nog niet betaald: gewone orderbevestiging.
  if upper(coalesce(p->>'betaald', '')) = 'PAID' and totaal > 0 then
    f_nr := public.ken_nummer_toe(so_id, 'factuur');
    update public.verkooporders set factuur_datum = dag, orderbev_datum = null where id = so_id;
  else
    so_nr := public.ken_nummer_toe(so_id, 'orderbevestiging');
  end if;

  -- regels: artikel zoeken op artikelnummer (SKU), ook als de voorloopnullen ontbreken
  for r in select value from jsonb_array_elements(case when jsonb_typeof(p->'regels') = 'array' then p->'regels' else '[]'::jsonb end) loop
    n := coalesce(nullif(regexp_replace(coalesce(r->>'aantal', ''), getal, '', 'g'), '')::numeric, 1);
    if n <= 0 then continue; end if;
    sku := nullif(trim(r->>'sku'), ''); art := null;
    if sku is not null then
      select id into art from public.artikelen where upper(artikelnummer) = upper(sku) limit 1;
      if art is null and sku ~ '^[0-9]+$' then
        select id into art from public.artikelen where artikelnummer ~ '^[0-9]+$' and ltrim(artikelnummer, '0') = ltrim(sku, '0') order by id limit 1;
      end if;
    end if;
    if art is null then los := los + 1; else gekoppeld := gekoppeld + 1; end if;
    -- niet (genoeg) op voorraad in de showroom: bestellen bij de leverancier
    moet_bestellen := art is not null
      and exists (select 1 from public.artikelen a where a.id = art and a.soort in ('voorraad', 'maatwerk'))
      and coalesce((select v.in_showroom from public.v_voorraad v where v.artikel_id = art), 0) < n;
    insert into public.verkooporder_regels (verkooporder_id, artikel_id, omschrijving, aantal, prijs, korting_bedrag, notitie, volgorde, bestellen)
    values (so_id, art,
            nullif(trim(concat_ws(' - ', nullif(trim(r->>'titel'), ''), nullif(nullif(trim(r->>'variant'), ''), 'Default Title'))), ''),
            n, coalesce(nullif(regexp_replace(coalesce(r->>'prijs', ''), getal, '', 'g'), '')::numeric, 0),
            -- korting: verschil tussen de stuksprijs en de prijs na alle kortingen (ook kortingscodes), anders het opgegeven kortingsbedrag
            greatest(coalesce(
              (nullif(regexp_replace(coalesce(r->>'prijs', ''), getal, '', 'g'), '')::numeric
                - nullif(regexp_replace(coalesce(r->>'prijs_na_korting', ''), getal, '', 'g'), '')::numeric) * n,
              nullif(regexp_replace(coalesce(r->>'korting', ''), getal, '', 'g'), '')::numeric, 0), 0),
            case when art is null then 'Niet gekoppeld aan een artikel' || coalesce(' (artikelnummer op de website: ' || sku || ')', ' (geen artikelnummer op de website)') end,
            i, moet_bestellen);
    i := i + 1;
  end loop;
  if verzend > 0 then
    insert into public.verkooporder_regels (verkooporder_id, omschrijving, aantal, prijs, volgorde) values (so_id, 'Verzendkosten', 1, verzend, i);
  end if;

  if upper(coalesce(p->>'betaald', '')) = 'PAID' and totaal > 0 then
    insert into public.verkoop_betalingen (verkooporder_id, datum, bedrag, soort, omschrijving) values (so_id, dag, totaal, 'overig', 'Betaald via de website');
  end if;

  -- te bestellen regels: meteen een concept-inkooporder per leverancier (de leverancier ziet alleen de referentie, nooit de klant)
  n_po := public.maak_inkooporders_voor_verkoop(so_id);

  -- controle: komt het totaal overeen met het totaal op de website?
  select t.totaal into app_totaal from public.v_verkooporder_totalen t where t.verkooporder_id = so_id;
  if totaal > 0 and abs(coalesce(app_totaal, 0) - totaal) > 0.05 then
    update public.verkooporders set notities_intern = concat_ws(E'\n', notities_intern,
      'Let op: het totaal op de website is € ' || to_char(totaal, 'FM999G999G990D00') || ', hier € ' || to_char(coalesce(app_totaal, 0), 'FM999G999G990D00') || '. Controleer de regels.')
     where id = so_id;
  end if;

  return jsonb_build_object('nieuw', true, 'verkooporder_id', so_id, 'ordernummer', so_nr, 'factuurnummer', f_nr, 'website_order', nr,
                            'melding', case when f_nr is not null then 'Betaald op de website: factuur ' || f_nr || ' staat klaar' else 'Verkooporder ' || so_nr || ' aangemaakt' end,
                            'totaal_website', totaal, 'totaal_app', app_totaal,
                            'klant_id', kid, 'klant_nieuw', klant_nieuw, 'regels_gekoppeld', gekoppeld, 'regels_los', los, 'inkooporders', n_po);
end $$;

revoke all on function public.website_order_ontvangen(jsonb) from public, anon, authenticated;
grant execute on function public.website_order_ontvangen(jsonb) to service_role;

-- Logboek van wat er van de website binnenkomt (zichtbaar bij Instellingen)
create table if not exists public.website_meldingen (
  id              bigint generated always as identity primary key,
  ontvangen_op    timestamptz not null default now(),
  website_order   text,
  gelukt          boolean not null,
  melding         text,
  verkooporder_id bigint references public.verkooporders(id) on delete set null
);
alter table public.website_meldingen enable row level security;
drop policy if exists ingelogd_lezen on public.website_meldingen;
create policy ingelogd_lezen on public.website_meldingen for select to authenticated using (true);
grant select on public.website_meldingen to authenticated;
grant all on public.website_meldingen to service_role;
create index if not exists website_meldingen_tijd on public.website_meldingen (ontvangen_op desc);
create index if not exists website_meldingen_order on public.website_meldingen (verkooporder_id);


-- Inkooporder: wanneer is de levering klaar uit de productie, wanneer verzonden, en losse updates (veilig om opnieuw te draaien).
-- Alles intern: niets hiervan staat op de PO voor de leverancier.
alter table public.inkooporders add column if not exists productie_verwacht_op date; -- wanneer het volgens de leverancier klaar is
alter table public.inkooporders add column if not exists productie_klaar_op date;    -- wanneer het echt klaar gemeld is
alter table public.inkooporders add column if not exists verzonden_op date;         -- door de leverancier verzonden

create table if not exists public.inkooporder_updates (
  id              bigint generated always as identity primary key,
  inkooporder_id  bigint not null references public.inkooporders(id) on delete cascade,
  datum           date not null default current_date,
  tekst           text not null,
  soort           text not null default 'notitie',   -- 'notitie' (zelf getypt) of 'productie' (automatisch bij een nieuwe verwachting)
  aangemaakt_op   timestamptz not null default now()
);
alter table public.inkooporder_updates add column if not exists soort text not null default 'notitie';
create index if not exists inkooporder_updates_po on public.inkooporder_updates (inkooporder_id);
alter table public.inkooporder_updates enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'inkooporder_updates' and policyname = 'ingelogd_alles') then
    create policy "ingelogd_alles" on public.inkooporder_updates for all to authenticated using (true) with check (true);
  end if;
end $$;
grant select, insert, update, delete on public.inkooporder_updates to authenticated;
grant all on public.inkooporder_updates to service_role;

-- status 'verzonden' vult de verzenddatum; 'in productie' doet niets met datums
create or replace function public.zet_statusdatums() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    if tg_table_name = 'verkooporders' then
      if new.status = 'geleverd' and new.geleverd_op is null then new.geleverd_op := current_date; end if;
      if new.status = 'betaald'  and new.betaald_op  is null then new.betaald_op  := current_date; end if;
    else
      if new.status = 'verstuurd' and new.verstuurd_op is null then new.verstuurd_op := now(); end if;
      if new.status = 'bevestigd' and new.bevestigd_op is null then new.bevestigd_op := current_date; end if;
      if new.status = 'verzonden' and new.verzonden_op is null then new.verzonden_op := current_date; end if;
      if new.status = 'ontvangen' and new.ontvangen_op is null then new.ontvangen_op := current_date; end if;
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.zet_statusdatums() from public, anon, authenticated;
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
-- Meerdere facturen per verkooporder: eerst een deelfactuur (aanbetaling, bv. 50%), bij levering de eindfactuur voor de rest.
-- Elke factuur heeft een eigen nummer uit dezelfde reeks en verwijst naar dezelfde verkooporder.
-- Veilig om opnieuw te draaien.
create table if not exists public.verkoop_facturen (
  id               bigint generated always as identity primary key,
  verkooporder_id  bigint not null references public.verkooporders(id) on delete cascade,
  factuurnummer    integer not null unique,
  datum            date not null default current_date,
  soort            text not null check (soort in ('deel','eind','volledig')),
  pct              numeric(5,2),          -- bij een deelfactuur: het percentage van het orderbedrag
  bedrag           numeric(12,2),         -- bij een deelfactuur: vast bedrag incl. btw. Leeg bij eind/volledig = de rest van de order
  aangemaakt_op    timestamptz not null default now()
);
create index if not exists verkoop_facturen_order on public.verkoop_facturen (verkooporder_id);
alter table public.verkoop_facturen enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'verkoop_facturen' and policyname = 'ingelogd_alles') then
    create policy "ingelogd_alles" on public.verkoop_facturen for all to authenticated using (true) with check (true);
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then grant all on public.verkoop_facturen to service_role; end if;
end $$;
grant select, insert, update on public.verkoop_facturen to authenticated;   -- geen delete: een factuurnummer blijft bestaan

-- bestaande facturen overnemen: één factuur voor de hele order
insert into public.verkoop_facturen (verkooporder_id, factuurnummer, datum, soort)
select id, factuurnummer, coalesce(factuur_datum, orderdatum), 'volledig' from public.verkooporders where factuurnummer is not null
on conflict (factuurnummer) do nothing;

-- Factuur maken. p_soort 'deel' = deelfactuur over p_pct procent (standaard het aanbetalingspercentage van de order),
-- 'eind' = de rest van de order (of de hele order als er nog geen deelfactuur is). Geeft het factuurnummer terug.
create or replace function public.maak_factuur(p_order bigint, p_soort text, p_pct numeric default null)
returns integer language plpgsql security invoker set search_path = '' as $$
declare so record; tot numeric; al numeric; n integer; pct numeric; bedrag numeric;
begin
  select * into so from public.verkooporders where id = p_order for update;
  if not found then raise exception 'Verkooporder niet gevonden'; end if;
  select factuurnummer into n from public.verkoop_facturen where verkooporder_id = p_order and soort in ('eind','volledig') limit 1;
  if n is not null then
    if p_soort = 'deel' then raise exception 'Deze order heeft al een eindfactuur (%)', n; end if;
    return n;                                                       -- eindfactuur bestaat al
  end if;
  select coalesce(t.totaal, 0) into tot from public.v_verkooporder_totalen t where t.verkooporder_id = p_order;
  tot := coalesce(tot, 0);
  select coalesce(sum(f.bedrag), 0) into al from public.verkoop_facturen f where f.verkooporder_id = p_order;
  if p_soort = 'deel' then
    pct := coalesce(p_pct, so.aanbetaling_pct);
    if pct is null or pct <= 0 or pct >= 100 then raise exception 'Kies een percentage tussen 0 en 100'; end if;
    bedrag := round(tot * pct / 100, 2);
    if bedrag <= 0 then raise exception 'De order heeft nog geen bedrag'; end if;
    if al + bedrag > tot - 0.005 then raise exception 'Er is al % gefactureerd; maak voor de rest de eindfactuur', al; end if;
    n := nextval('public.factuur_nr_seq');
    insert into public.verkoop_facturen (verkooporder_id, factuurnummer, soort, pct, bedrag) values (p_order, n, 'deel', pct, bedrag);
    update public.verkooporders set status = 'bevestigd' where id = p_order and status = 'offerte';
  elsif p_soort = 'eind' then
    if al > tot + 0.005 and tot > 0 then raise exception 'Er is al meer gefactureerd (%) dan het orderbedrag (%)', al, tot; end if;
    n := coalesce(so.factuurnummer, nextval('public.factuur_nr_seq'));
    insert into public.verkoop_facturen (verkooporder_id, factuurnummer, soort) values (p_order, n, case when al > 0 then 'eind' else 'volledig' end);
    update public.verkooporders set factuurnummer = n, factuur_datum = coalesce(factuur_datum, current_date),
           status = case when status in ('offerte','bevestigd','geleverd') then 'gefactureerd' else status end
     where id = p_order;
  else
    raise exception 'Onbekende factuursoort %', p_soort;
  end if;
  return n;
end $$;
revoke execute on function public.maak_factuur(bigint, text, numeric) from public, anon;
grant execute on function public.maak_factuur(bigint, text, numeric) to authenticated;
do $$ begin if exists (select 1 from pg_roles where rolname = 'service_role') then grant execute on function public.maak_factuur(bigint, text, numeric) to service_role; end if; end $$;

-- de datum op de order en op de factuur gelijk houden (bv. een weborder krijgt de orderdatum als factuurdatum)
create or replace function public.factuurdatum_volgen() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.factuur_datum is distinct from old.factuur_datum and new.factuurnummer is not null and new.factuur_datum is not null then
    update public.verkoop_facturen set datum = new.factuur_datum where factuurnummer = new.factuurnummer and verkooporder_id = new.id;
  end if;
  return new;
end $$;
revoke execute on function public.factuurdatum_volgen() from public, anon, authenticated;
drop trigger if exists factuurdatum_volgen on public.verkooporders;
create trigger factuurdatum_volgen after update of factuur_datum on public.verkooporders for each row execute function public.factuurdatum_volgen();

-- het bestaande "factuur"-pad loopt nu via maak_factuur
create or replace function public.ken_nummer_toe(p_order bigint, p_soort text)
returns integer language plpgsql security invoker set search_path = '' as $$
declare n integer;
begin
  if p_soort = 'offerte' then
    update public.verkooporders set offertenummer = coalesce(offertenummer, nextval('public.offerte_nr_seq')),
           offerte_datum = coalesce(offerte_datum, current_date)
     where id = p_order returning offertenummer into n;
  elsif p_soort = 'orderbevestiging' then
    update public.verkooporders set orderbev_nummer = coalesce(orderbev_nummer, nextval('public.orderbev_nr_seq')),
           orderbev_datum = coalesce(orderbev_datum, current_date),
           status = case when status = 'offerte' then 'bevestigd' else status end
     where id = p_order returning orderbev_nummer into n;
  elsif p_soort = 'factuur' then
    n := public.maak_factuur(p_order, 'eind');
  else
    raise exception 'Onbekende documentsoort %', p_soort;
  end if;
  return n;
end $$;
-- Koreman Portaal: een order uit een mail komt als concept-verkooporder in het voorraadsysteem,
-- en elk product uit de mail wordt een artikel (maatwerk), zo goed mogelijk ingevuld. Veilig om opnieuw te draaien.
-- p = {nr, ref, aanb, lev, klant:{nr,naam,contact,email,tel,mob,adres,pcp}, regels:[{oms,aantal,prijs,artnr,design,collectie,b,l,vorm,kleur,materiaal,maakwijze,m2prijs,winkelprijs}]}
-- p_vid = id van de eerder doorgezette verkooporder (bijwerken) of leeg (nieuw).
create or replace function public.portaal_order_ontvangen(p jsonb, p_vid bigint default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  so_id bigint; k_id bigint; nieuwe_klant int := 0; r jsonb; ord int := 0; n int := 0;
  oud bigint[]; art bigint; d_id bigint; lev_id bigint; d_lev bigint; nieuw_art int := 0; nrs text[] := '{}';
  nm text; dn text; kl jsonb; stuk text; vrm text; anr text; b numeric; l numeric; getal constant text := '^[0-9]+([.][0-9]+)?$';
begin
  if p_vid is null then
    select id into k_id from (
      select 1 pr, k.id from public.klanten k where (p->'klant'->>'nr') ~ '^[0-9]{1,9}$' and k.nummer = (p->'klant'->>'nr')::int
      union all select 2, k.id from public.klanten k where coalesce(p->'klant'->>'email','') <> '' and lower(k.email) = lower(p->'klant'->>'email')
      union all select 3, k.id from public.klanten k where coalesce(p->'klant'->>'naam','') <> '' and lower(k.naam) = lower(p->'klant'->>'naam')) x order by pr, id limit 1;
    if k_id is null then
      insert into public.klanten (naam, contactpersoon, email, telefoon, mobiel, adres, postcode_plaats, notities)
      values (coalesce(nullif(p->'klant'->>'naam',''),'Onbekend'), nullif(p->'klant'->>'contact',''), nullif(p->'klant'->>'email',''), nullif(p->'klant'->>'tel',''),
              nullif(p->'klant'->>'mob',''), nullif(p->'klant'->>'adres',''), nullif(p->'klant'->>'pcp',''), 'Aangemaakt vanuit het Koreman Portaal')
      returning id into k_id;
      nieuwe_klant := 1;
    end if;
    insert into public.verkooporders (klant_id, status, aanbetaling_pct, klant_referentie, notities_intern, bron, prijzen_incl_btw)
    values (k_id, 'offerte', coalesce((p->>'aanb')::numeric, 50), nullif(p->>'ref',''), 'Aangemaakt vanuit het Koreman Portaal (order ' || coalesce(p->>'nr','') || ').', 'portaal', false)
    returning id into so_id;
  else
    update public.verkooporders set klant_referentie = nullif(p->>'ref',''), aanbetaling_pct = coalesce((p->>'aanb')::numeric, aanbetaling_pct)
     where id = p_vid and bron = 'portaal' and status = 'offerte' returning id into so_id;
    if so_id is null then return jsonb_build_object('id', null); end if;       -- al bevestigd of verwijderd: daar aanpassen
    -- de artikelen van de vorige keer onthouden (op volgorde), zodat bijwerken geen dubbele artikelen maakt
    select array_agg(artikel_id order by volgorde, id) into oud from public.verkooporder_regels where verkooporder_id = so_id;
    delete from public.verkooporder_regels where verkooporder_id = so_id;
  end if;

  -- leverancier van de order (naam uit het portaal)
  if coalesce(p->>'lev','') <> '' then
    select id into lev_id from public.leveranciers where lower(naam) = lower(p->>'lev') limit 1;
    if lev_id is null then select id into lev_id from public.leveranciers where lower(naam) like '%' || lower(p->>'lev') || '%' or lower(p->>'lev') like '%' || lower(naam) || '%' order by length(naam) desc limit 1; end if;
  end if;

  for r in select value from jsonb_array_elements(case when jsonb_typeof(p->'regels') = 'array' then p->'regels' else '[]'::jsonb end) loop
    ord := ord + 1; art := null; d_id := null; d_lev := null;
    anr := nullif(btrim(coalesce(r->>'artnr','')), '');
    dn := nullif(btrim(coalesce(r->>'design','')), '');
    b := case when coalesce(r->>'b','') ~ getal then (r->>'b')::numeric end;
    l := case when coalesce(r->>'l','') ~ getal then (r->>'l')::numeric end;

    -- 1) bestaand artikel op artikelnummer (ook zonder voorloopnullen)
    if anr is not null then
      select id into art from public.artikelen where artikelnummer = anr or ltrim(artikelnummer,'0') = ltrim(anr,'0') order by (artikelnummer = anr) desc limit 1;
    end if;
    -- 2) het artikel dat bij een eerdere keer voor deze regel is aangemaakt
    if art is null and oud is not null and ord <= array_length(oud, 1) and oud[ord] is not null then
      select id into art from public.artikelen where id = oud[ord] and bron = 'portaal';
    end if;

    if dn is not null then
      select id, leverancier_id into d_id, d_lev from public.designs
       where regexp_replace(lower(naam), '[^a-z0-9]', '', 'g') in (regexp_replace(lower(dn), '[^a-z0-9]', '', 'g'), regexp_replace(lower(dn), '[^a-z0-9]', '', 'g') || 'design',
             regexp_replace(regexp_replace(lower(dn), '[^a-z0-9]', '', 'g'), 'design$', ''))
       order by id limit 1;
    end if;
    -- kleuren: "ARS 133, zand" -> [{soort:'ars',naam:'133'},{soort:'eigen',naam:'zand'}]
    kl := '[]'::jsonb;
    for stuk in select btrim(x) from regexp_split_to_table(coalesce(r->>'kleur',''), '\s*(,|/|;|\+|\men\M)\s*') x where btrim(x) <> '' loop
      kl := kl || case when stuk ~* '^ars[ .:-]*[a-z0-9]' then jsonb_build_object('soort','ars','naam', upper(regexp_replace(stuk, '^ars[ .:-]*', '', 'i')))
                       else jsonb_build_object('soort','eigen','naam', stuk) end;
    end loop;
    vrm := lower(coalesce(r->>'vorm',''));
    vrm := case when vrm = '' then null when vrm like '%afgerond%' then 'Recht met afgeronde hoeken' when vrm like 'recht%' then 'Recht' when vrm like 'rond%' then 'Rond'
                when vrm like 'ova%' then 'Ovaal' when vrm like 'organi%' or vrm like 'kidney%' or vrm like 'vrij%' then 'Organisch' else 'Anders' end;
    nm := coalesce(dn, split_part(coalesce(r->>'oms','Tapijt'), E'\n', 1));

    if art is null then
      insert into public.artikelen (soort, naam, omschrijving, design_id, leverancier_id, breedte_cm, lengte_cm, vorm, materiaal, techniek, kleuren,
                                    verkoopprijs, verkoopprijs_m2, omzetgroep, bron, notities)
      values ('maatwerk', nm, nullif(concat_ws(E'\n', nullif(r->>'collectie','') , case when vrm in ('Anders','Organisch') and lower(r->>'vorm') not like 'organi%' then 'Vorm: ' || (r->>'vorm') end), ''),
              d_id, coalesce(lev_id, d_lev), b, l, vrm, nullif(r->>'materiaal',''), nullif(r->>'maakwijze',''), kl,
              case when coalesce(r->>'winkelprijs','') ~ getal and (r->>'winkelprijs')::numeric > 0 then (r->>'winkelprijs')::numeric end,
              case when coalesce(r->>'m2prijs','') ~ getal and (r->>'m2prijs')::numeric > 0 then (r->>'m2prijs')::numeric end,
              null, 'portaal', 'Automatisch aangemaakt vanuit het Koreman Portaal, uit een mail (portaalorder ' || coalesce(p->>'nr','') || '). Controleer de gegevens.')
      returning id, artikelnummer into art, anr;
      nieuw_art := nieuw_art + 1; nrs := nrs || anr;
    elsif exists (select 1 from public.artikelen where id = art and bron = 'portaal') then
      -- eerder door het portaal aangemaakt: bijwerken met de laatste gegevens uit het portaal (alleen wat daar is ingevuld)
      update public.artikelen a set naam = nm, design_id = coalesce(d_id, a.design_id), leverancier_id = coalesce(lev_id, d_lev, a.leverancier_id),
             breedte_cm = coalesce(b, a.breedte_cm), lengte_cm = coalesce(l, a.lengte_cm), vorm = coalesce(vrm, a.vorm),
             materiaal = coalesce(nullif(r->>'materiaal',''), a.materiaal), techniek = coalesce(nullif(r->>'maakwijze',''), a.techniek),
             kleuren = case when jsonb_array_length(kl) > 0 then kl else a.kleuren end,
             verkoopprijs = case when coalesce(r->>'winkelprijs','') ~ getal and (r->>'winkelprijs')::numeric > 0 then (r->>'winkelprijs')::numeric else a.verkoopprijs end,
             verkoopprijs_m2 = case when coalesce(r->>'m2prijs','') ~ getal and (r->>'m2prijs')::numeric > 0 then (r->>'m2prijs')::numeric else a.verkoopprijs_m2 end
       where a.id = art;
    end if;

    insert into public.verkooporder_regels (verkooporder_id, artikel_id, omschrijving, aantal, prijs, bestellen, volgorde)
    values (so_id, art, r->>'oms', greatest(case when coalesce(r->>'aantal','') ~ getal then (r->>'aantal')::numeric else 1 end, 1),
            case when coalesce(r->>'prijs','') ~ '^-?[0-9]+([.][0-9]+)?$' then (r->>'prijs')::numeric else 0 end, true, ord - 1);
    n := n + 1;
  end loop;

  return jsonb_build_object('id', so_id, 'nieuwe_klant', nieuwe_klant, 'n', n, 'artikelen_nieuw', nieuw_art, 'artikelnrs', to_jsonb(nrs));
end $$;
revoke execute on function public.portaal_order_ontvangen(jsonb, bigint) from public, anon, authenticated;
-- Bij elke betaling vastleggen hoe er betaald is: bank (overgemaakt), pin, contant of creditcard. Veilig om opnieuw te draaien.
alter table public.verkoop_betalingen add column if not exists betaalwijze text;
alter table public.inkoop_betalingen  add column if not exists betaalwijze text;
-- Hoe is de klant bij ons terechtgekomen (organisch, Google Ads, Meta Ads, Instagram, ...). Alleen intern, niet op documenten.
-- Veilig om opnieuw te draaien.
alter table public.verkooporders add column if not exists herkomst text;
update public.verkooporders set herkomst = 'Webshop' where bron = 'website' and herkomst is null;
-- weborders krijgen vanzelf 'Webshop'
create or replace function public.herkomst_vullen() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.herkomst is null and new.bron = 'website' then new.herkomst := 'Webshop'; end if;
  return new;
end $$;
revoke execute on function public.herkomst_vullen() from public, anon, authenticated;
drop trigger if exists herkomst_vullen on public.verkooporders;
create trigger herkomst_vullen before insert on public.verkooporders for each row execute function public.herkomst_vullen();
-- Betalingen die automatisch vanaf een bankafschrift bij een verkooporder zijn geboekt:
-- 'controleren' = nog nakijken (paarse markering), 'bank_regel_id' = de bankregel waar hij vandaan komt. Veilig om opnieuw te draaien.
alter table public.verkoop_betalingen add column if not exists controleren boolean not null default false;
alter table public.verkoop_betalingen add column if not exists bank_regel_id bigint references public.bank_regels(id) on delete set null;
create index if not exists verkoop_betalingen_bankregel on public.verkoop_betalingen (bank_regel_id);
create index if not exists verkoop_betalingen_controleren on public.verkoop_betalingen (verkooporder_id) where controleren;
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
-- Kasboek: factuurnummer van een ingelezen inkomende factuur (handig voor de accountant en om de betaling op de bank terug te vinden).
alter table public.kasboek_posten add column if not exists factuurnummer text;

-- Koreman Portaal <-> voorraadsysteem: stand van een order in beide richtingen. Veilig om opnieuw te draaien.
--
-- portaal_orders_stand(ids): het portaal leest hiermee de stand van zijn doorgezette verkooporders:
--   status, nummers, betalingen, gekoppelde inkooporders (met status en datums), updates en verstuurde mails.
-- portaal_order_actie(id, actie, p): het portaal meldt hiermee wat daar is afgevinkt:
--   'bevestigd'    {datum, aan, onderwerp}  offerte -> bevestigd (nummer + concept-inkooporders), mail in het logboek
--   'aanbetaling' / 'restbetaling' {datum, bedrag}  betaling vastleggen (omschrijving 'Via Koreman Portaal')
--   'betaling_weg' {soort}                  die betaling weer weghalen (alleen als hij uit het portaal kwam en niet aan de bank hangt)
--   'besteld'      {datum}                  concept-inkooporders op 'verstuurd'
--   'besteld_weg'                           dat terugdraaien (alleen als het uit het portaal kwam en er niet gemaild is)
--   'binnen'       {datum}                  openstaande regels van de inkooporders ontvangen (boekt voorraad)

create or replace function public.portaal_orders_stand(p_ids bigint[])
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_object_agg(x.id::text, x.j), '{}'::jsonb) from (
    select i.id, case when v.id is null then jsonb_build_object('weg', true) else jsonb_build_object(
      'st', v.status, 'ob_nr', v.orderbev_nummer, 'ob_datum', v.orderbev_datum, 'fac_nr', v.factuurnummer, 'fac_datum', v.factuur_datum,
      'geleverd_op', v.geleverd_op, 'betaald_op', v.betaald_op, 'totaal', t.totaal, 'betaald', t.betaald,
      'bet', (select coalesce(jsonb_agg(jsonb_build_object('datum', b.datum, 'bedrag', b.bedrag, 'soort', b.soort,
                       'portaal', coalesce(b.omschrijving, '') = 'Via Koreman Portaal') order by b.datum, b.id), '[]'::jsonb)
                from public.verkoop_betalingen b where b.verkooporder_id = v.id),
      'po', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nr', p.ordernummer, 'st', p.status, 'lev', l.naam,
                       'verstuurd', p.verstuurd_op, 'bevestigd', p.bevestigd_op, 'verwacht', p.productie_verwacht_op, 'klaar', p.productie_klaar_op,
                       'verzonden', p.verzonden_op, 'ontvangen', p.ontvangen_op) order by p.id), '[]'::jsonb)
               from public.inkooporders p left join public.leveranciers l on l.id = p.leverancier_id
              where p.verkooporder_id = v.id
                 or p.id in (select ir.inkooporder_id from public.inkooporder_regels ir
                               join public.verkooporder_regels r on r.inkoopregel_id = ir.id where r.verkooporder_id = v.id)),
      'upd', (select coalesce(jsonb_agg(u.j), '[]'::jsonb) from (
                select jsonb_build_object('d', u.datum, 't', left(u.tekst, 200), 'po', p.ordernummer) j
                  from public.inkooporder_updates u join public.inkooporders p on p.id = u.inkooporder_id
                 where p.verkooporder_id = v.id order by u.id desc limit 5) u),
      'mails', (select coalesce(jsonb_agg(m.j), '[]'::jsonb) from (
                select jsonb_build_object('doc', m.document, 'aan', m.aan, 'op', m.verstuurd_op, 'po', p.ordernummer) j
                  from public.mail_log m left join public.inkooporders p on p.id = m.inkooporder_id
                 where m.verkooporder_id = v.id or p.verkooporder_id = v.id order by m.verstuurd_op desc limit 8) m)
    ) end j
    from unnest(p_ids) i(id)
    left join public.verkooporders v on v.id = i.id
    left join public.v_verkooporder_totalen t on t.verkooporder_id = v.id) x
$$;
revoke execute on function public.portaal_orders_stand(bigint[]) from public, anon, authenticated;

create or replace function public.portaal_order_actie(p_vid bigint, p_actie text, p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  so record; d date; n int := 0; bedrag numeric; r record; merk constant text := 'Via Koreman Portaal';
  besteld_merk constant text := 'Besteld gemeld vanuit het Koreman Portaal';
begin
  select * into so from public.verkooporders where id = p_vid;
  if not found then return jsonb_build_object('ok', false, 'reden', 'weg'); end if;
  if so.status = 'geannuleerd' then return jsonb_build_object('ok', false, 'reden', 'geannuleerd'); end if;
  d := case when coalesce(p->>'datum', '') ~ '^\d{4}-\d{2}-\d{2}' then left(p->>'datum', 10)::date else current_date end;

  if p_actie = 'bevestigd' then
    if so.status = 'offerte' then
      perform public.ken_nummer_toe(p_vid, 'orderbevestiging');
      update public.verkooporders set orderbev_datum = d where id = p_vid;
      n := public.maak_inkooporders_voor_verkoop(p_vid);
    end if;
    if coalesce(p->>'aan', '') <> '' and not exists (select 1 from public.mail_log where verkooporder_id = p_vid and door = 'Koreman Portaal' and document like 'Orderbevestiging%') then
      insert into public.mail_log (document, verkooporder_id, aan, onderwerp, door, verstuurd_op)
      values ('Orderbevestiging (Koreman Portaal)', p_vid, p->>'aan', nullif(p->>'onderwerp', ''), 'Koreman Portaal', d + time '12:00');
    end if;
    return jsonb_build_object('ok', true, 'inkooporders', n);

  elsif p_actie in ('aanbetaling', 'restbetaling') then
    bedrag := case when coalesce(p->>'bedrag', '') ~ '^[0-9]+([.][0-9]+)?$' then round((p->>'bedrag')::numeric, 2) end;
    if bedrag is null or bedrag <= 0 then return jsonb_build_object('ok', false, 'reden', 'bedrag'); end if;
    if exists (select 1 from public.verkoop_betalingen where verkooporder_id = p_vid and soort = p_actie) then
      return jsonb_build_object('ok', true, 'bestond', true);
    end if;
    insert into public.verkoop_betalingen (verkooporder_id, datum, bedrag, soort, omschrijving) values (p_vid, d, bedrag, p_actie, merk);
    return jsonb_build_object('ok', true);

  elsif p_actie = 'betaling_weg' then
    delete from public.verkoop_betalingen
     where verkooporder_id = p_vid and soort = p->>'soort' and omschrijving = merk and bank_regel_id is null;
    get diagnostics n = row_count;
    if n = 0 and exists (select 1 from public.verkoop_betalingen where verkooporder_id = p_vid and soort = p->>'soort') then
      return jsonb_build_object('ok', false, 'reden', 'niet_van_portaal');
    end if;
    return jsonb_build_object('ok', true, 'n', n);

  elsif p_actie = 'besteld' then
    for r in update public.inkooporders set status = 'verstuurd', verstuurd_op = d + time '12:00'
              where verkooporder_id = p_vid and status = 'concept' returning id loop
      insert into public.inkooporder_updates (inkooporder_id, datum, tekst, soort) values (r.id, d, besteld_merk, 'notitie');
      n := n + 1;
    end loop;
    if n = 0 and not exists (select 1 from public.inkooporders where verkooporder_id = p_vid and status not in ('concept', 'geannuleerd')) then
      return jsonb_build_object('ok', false, 'reden', 'geen_inkooporder');
    end if;
    return jsonb_build_object('ok', true, 'n', n);

  elsif p_actie = 'besteld_weg' then
    for r in update public.inkooporders i set status = 'concept', verstuurd_op = null
              where i.verkooporder_id = p_vid and i.status = 'verstuurd'
                and exists (select 1 from public.inkooporder_updates u where u.inkooporder_id = i.id and u.tekst = besteld_merk)
                and not exists (select 1 from public.mail_log m where m.inkooporder_id = i.id) returning i.id loop
      delete from public.inkooporder_updates where inkooporder_id = r.id and tekst = besteld_merk;
      n := n + 1;
    end loop;
    if n = 0 and exists (select 1 from public.inkooporders where verkooporder_id = p_vid and status not in ('concept', 'geannuleerd')) then
      return jsonb_build_object('ok', false, 'reden', 'niet_van_portaal');
    end if;
    return jsonb_build_object('ok', true, 'n', n);

  elsif p_actie = 'binnen' then
    if not exists (select 1 from public.inkooporders where verkooporder_id = p_vid and status not in ('concept', 'geannuleerd')) then
      return jsonb_build_object('ok', false, 'reden', 'geen_inkooporder');
    end if;
    for r in select ir.id, ir.aantal - ir.aantal_ontvangen as rest
               from public.inkooporder_regels ir join public.inkooporders i on i.id = ir.inkooporder_id
              where i.verkooporder_id = p_vid and i.status not in ('concept', 'geannuleerd') and ir.aantal_ontvangen < ir.aantal loop
      perform public.ontvang_inkoopregel(r.id, r.rest);
      n := n + 1;
    end loop;
    if n > 0 then
      update public.inkooporders set ontvangen_op = d where verkooporder_id = p_vid and status = 'ontvangen' and ontvangen_op = current_date;
    end if;
    return jsonb_build_object('ok', true, 'n', n);
  end if;

  return jsonb_build_object('ok', false, 'reden', 'onbekend');
end $$;
revoke execute on function public.portaal_order_actie(bigint, text, jsonb) from public, anon, authenticated;
-- Op voorraad sinds: per artikel de datum waarop het (opnieuw) op voorraad kwam, voor de leeftijd van de voorraad.
alter table public.artikelen add column if not exists op_voorraad_sinds date;
alter table public.artikelen add column if not exists op_voorraad_sinds_bron text;  -- inkooporder | ontvangst | voorraad | handmatig

-- Bestaande artikelen: laatste besteldatum van een (niet geannuleerde) inkooporder.
update public.artikelen a set op_voorraad_sinds = p.d, op_voorraad_sinds_bron = 'inkooporder'
from (select r.artikel_id, max(o.orderdatum) d
        from public.inkooporder_regels r join public.inkooporders o on o.id = r.inkooporder_id
       where r.artikel_id is not null and o.orderdatum is not null and o.orderdatum <= current_date
         and o.status <> 'geannuleerd'
       group by r.artikel_id) p
where p.artikel_id = a.id and a.op_voorraad_sinds is null;

-- Vanaf nu automatisch: komt er iets bij terwijl de voorraad op nul stond (of er nog geen datum is), dan is dat de nieuwe datum.
create or replace function public.zet_op_voorraad_sinds() returns trigger
language plpgsql set search_path = public as $$
declare voor numeric;
begin
  if new.aantal is null or new.aantal <= 0 then return new; end if;
  select coalesce(sum(aantal), 0) into voor from public.voorraad_mutaties where artikel_id = new.artikel_id and id <> new.id;
  update public.artikelen
     set op_voorraad_sinds = coalesce(new.datum, now())::date,
         op_voorraad_sinds_bron = case when new.soort = 'ontvangst' then 'ontvangst' else 'voorraad' end
   where id = new.artikel_id and (voor <= 0 or op_voorraad_sinds is null);
  return new;
end $$;
drop trigger if exists trg_op_voorraad_sinds on public.voorraad_mutaties;
create trigger trg_op_voorraad_sinds after insert on public.voorraad_mutaties
  for each row execute function public.zet_op_voorraad_sinds();
-- Deellevering: per regel van een verkooporder leveren (en een levering ongedaan maken).
alter table public.verkooporder_regels add column if not exists geleverd_op date;

create or replace function public.lever_verkoopregel(p_regel bigint)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare r record;
begin
  select vr.id, vr.verkooporder_id, vr.artikel_id, vr.aantal, vr.geleverd, so.klant_id, a.soort
    into r
    from public.verkooporder_regels vr
    join public.verkooporders so on so.id = vr.verkooporder_id
    left join public.artikelen a on a.id = vr.artikel_id
   where vr.id = p_regel
   for update of vr;
  if not found then raise exception 'Regel niet gevonden'; end if;
  if r.geleverd then return; end if;

  if r.artikel_id is not null and r.soort <> 'dienst' then
    insert into public.voorraad_mutaties (artikel_id, aantal, soort, verkoopregel_id, omschrijving)
    values (r.artikel_id, -r.aantal, 'verkoop', r.id, 'Levering verkooporder (per tapijt)');
    -- Lag het artikel op zicht bij dezelfde klant? Dan is de uitlening afgesloten.
    update public.uitleningen set datum_terug = current_date, notitie = concat_ws(' – ', notitie, 'verkocht')
     where klant_id = r.klant_id and artikel_id = r.artikel_id and datum_terug is null;
  end if;

  update public.verkooporder_regels set geleverd = true, geleverd_op = current_date where id = p_regel;

  -- Alle tapijten geleverd (diensten en vrije regels tellen niet mee)? Dan is de hele order geleverd.
  if not exists (select 1 from public.verkooporder_regels vr
                   left join public.artikelen a on a.id = vr.artikel_id
                  where vr.verkooporder_id = r.verkooporder_id and not vr.geleverd
                    and vr.artikel_id is not null and a.soort <> 'dienst') then
    update public.verkooporder_regels set geleverd = true, geleverd_op = coalesce(geleverd_op, current_date)
     where verkooporder_id = r.verkooporder_id and not geleverd;
    update public.verkooporders set status = 'geleverd' where id = r.verkooporder_id and status in ('offerte','bevestigd');
    update public.verkooporders set geleverd_op = current_date where id = r.verkooporder_id and geleverd_op is null;
  end if;
end $$;

-- Levering van één regel terugdraaien (alleen leveringen die in deze app zijn geboekt).
create or replace function public.lever_verkoopregel_terug(p_regel bigint)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare r record;
begin
  select id, verkooporder_id, geleverd, geleverd_op into r
    from public.verkooporder_regels where id = p_regel for update;
  if not found then raise exception 'Regel niet gevonden'; end if;
  if not r.geleverd then return; end if;
  if r.geleverd_op is null then raise exception 'Deze levering komt uit IOne en kan hier niet ongedaan worden gemaakt'; end if;

  delete from public.voorraad_mutaties where verkoopregel_id = p_regel and soort = 'verkoop';
  update public.verkooporder_regels set geleverd = false, geleverd_op = null where id = p_regel;
  update public.verkooporders set status = 'bevestigd', geleverd_op = null where id = r.verkooporder_id and status = 'geleverd';
  update public.verkooporders set geleverd_op = null where id = r.verkooporder_id;
end $$;

-- Hele order leveren: ook de leverdatum per regel vastleggen.
create or replace function public.lever_verkooporder(p_order bigint)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.voorraad_mutaties (artikel_id, aantal, soort, verkoopregel_id, omschrijving)
  select vr.artikel_id, -vr.aantal, 'verkoop', vr.id, 'Levering verkooporder'
  from public.verkooporder_regels vr
  join public.artikelen a on a.id = vr.artikel_id
  where vr.verkooporder_id = p_order and not vr.geleverd and a.soort <> 'dienst';

  update public.uitleningen u set datum_terug = current_date,
         notitie = concat_ws(' – ', u.notitie, 'verkocht')
    from public.verkooporders so
   where so.id = p_order and u.klant_id = so.klant_id and u.datum_terug is null
     and u.artikel_id in (select artikel_id from public.verkooporder_regels
                          where verkooporder_id = p_order and not geleverd and artikel_id is not null);

  update public.verkooporder_regels set geleverd = true, geleverd_op = current_date
   where verkooporder_id = p_order and not geleverd;

  update public.verkooporders set status = 'geleverd'
   where id = p_order and status in ('offerte','bevestigd');
end $$;

grant execute on function public.lever_verkoopregel(bigint), public.lever_verkoopregel_terug(bigint) to authenticated;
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
-- Uniek verkoopnummer per verkooporder (los van offerte-, orderbevestiging- en factuurnummers).
-- IOne-orders houden hun IOne-ordernummer; nieuwe orders lopen daarna door (hoogste IOne-nummer + 1).
alter table public.verkooporders add column if not exists verkoopnummer bigint;
create sequence if not exists public.verkoopnummer_seq;

do $$
declare start bigint;
begin
  update public.verkooporders set verkoopnummer = orderbev_nummer where bron = 'ione' and verkoopnummer is null;
  select coalesce(max(verkoopnummer), 0) + 1 into start from public.verkooporders;
  perform setval('public.verkoopnummer_seq', start, false);
  -- overige (app, website, portaal) op volgorde van aanmaken
  update public.verkooporders v set verkoopnummer = n.nr
    from (select id, nextval('public.verkoopnummer_seq') nr from (select id from public.verkooporders where verkoopnummer is null order by id) x) n
   where v.id = n.id;
end $$;

alter table public.verkooporders alter column verkoopnummer set default nextval('public.verkoopnummer_seq');
alter table public.verkooporders alter column verkoopnummer set not null;
create unique index if not exists verkooporders_verkoopnummer_uniek on public.verkooporders (verkoopnummer);
alter sequence public.verkoopnummer_seq owned by public.verkooporders.verkoopnummer;
grant usage, select on sequence public.verkoopnummer_seq to authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then grant usage, select on sequence public.verkoopnummer_seq to service_role; end if;
end $$;
-- Factuur vervangen als de prijs van een order verandert nadat de factuur gemaakt is:
-- de oude factuur blijft bestaan maar vervalt (doorgestreept), de nieuwe krijgt een nieuw factuurnummer.
alter table public.verkoop_facturen add column if not exists orderbedrag numeric(12,2);      -- orderbedrag (incl. btw) toen de factuur gemaakt werd
alter table public.verkoop_facturen add column if not exists vervallen_op timestamptz;
alter table public.verkoop_facturen add column if not exists vervangen_door integer;         -- factuurnummer van de nieuwe factuur

-- bestaande facturen: orderbedrag invullen (bij een aanbetaling terugrekenen als het orderbedrag inmiddels veranderd is)
update public.verkoop_facturen f set orderbedrag = case
    when f.soort = 'deel' and f.pct > 0 and abs(round(coalesce(t.totaal, 0) * f.pct / 100, 2) - f.bedrag) > 0.01 then round(f.bedrag * 100 / f.pct, 2)
    else coalesce(t.totaal, 0) end
  from public.v_verkooporder_totalen t
 where t.verkooporder_id = f.verkooporder_id and f.orderbedrag is null;

create or replace function public.maak_factuur(p_order bigint, p_soort text, p_pct numeric default null)
returns integer language plpgsql set search_path = '' as $$
declare so record; tot numeric; al numeric; n integer; pct numeric; bedrag numeric;
begin
  select * into so from public.verkooporders where id = p_order for update;
  if not found then raise exception 'Verkooporder niet gevonden'; end if;
  select factuurnummer into n from public.verkoop_facturen where verkooporder_id = p_order and soort in ('eind','volledig') and vervallen_op is null limit 1;
  if n is not null then
    if p_soort = 'deel' then raise exception 'Deze order heeft al een eindfactuur (%)', n; end if;
    return n;
  end if;
  select coalesce(t.totaal, 0) into tot from public.v_verkooporder_totalen t where t.verkooporder_id = p_order;
  tot := coalesce(tot, 0);
  select coalesce(sum(f.bedrag), 0) into al from public.verkoop_facturen f where f.verkooporder_id = p_order and f.vervallen_op is null;
  if p_soort = 'deel' then
    pct := coalesce(p_pct, so.aanbetaling_pct);
    if pct is null or pct <= 0 or pct >= 100 then raise exception 'Kies een percentage tussen 0 en 100'; end if;
    bedrag := round(tot * pct / 100, 2);
    if bedrag <= 0 then raise exception 'De order heeft nog geen bedrag'; end if;
    if al + bedrag > tot - 0.005 then raise exception 'Er is al % gefactureerd; maak voor de rest de eindfactuur', al; end if;
    n := nextval('public.factuur_nr_seq');
    insert into public.verkoop_facturen (verkooporder_id, factuurnummer, soort, pct, bedrag, orderbedrag) values (p_order, n, 'deel', pct, bedrag, tot);
    update public.verkooporders set status = 'bevestigd' where id = p_order and status = 'offerte';
  elsif p_soort = 'eind' then
    if al > tot + 0.005 and tot > 0 then raise exception 'Er is al meer gefactureerd (%) dan het orderbedrag (%)', al, tot; end if;
    n := coalesce(so.factuurnummer, nextval('public.factuur_nr_seq'));
    insert into public.verkoop_facturen (verkooporder_id, factuurnummer, soort, orderbedrag) values (p_order, n, case when al > 0 then 'eind' else 'volledig' end, tot);
    update public.verkooporders set factuurnummer = n, factuur_datum = coalesce(factuur_datum, current_date),
           status = case when status in ('offerte','bevestigd','geleverd') then 'gefactureerd' else status end
     where id = p_order;
  else
    raise exception 'Onbekende factuursoort %', p_soort;
  end if;
  return n;
end $$;

-- Een factuur vervangen door een nieuwe met het huidige orderbedrag. Geeft het nieuwe factuurnummer terug.
create or replace function public.vervang_factuur(p_factuur bigint)
returns integer language plpgsql set search_path = '' as $$
declare f record; tot numeric; n integer;
begin
  select * into f from public.verkoop_facturen where id = p_factuur for update;
  if not found then raise exception 'Factuur niet gevonden'; end if;
  if f.vervallen_op is not null then raise exception 'Factuur % is al vervallen (vervangen door %)', f.factuurnummer, f.vervangen_door; end if;
  perform 1 from public.verkooporders where id = f.verkooporder_id for update;
  select coalesce(t.totaal, 0) into tot from public.v_verkooporder_totalen t where t.verkooporder_id = f.verkooporder_id;
  tot := coalesce(tot, 0);
  n := nextval('public.factuur_nr_seq');
  if f.soort = 'deel' then
    insert into public.verkoop_facturen (verkooporder_id, factuurnummer, soort, pct, bedrag, orderbedrag)
    values (f.verkooporder_id, n, 'deel', f.pct, round(tot * f.pct / 100, 2), tot);
  else
    insert into public.verkoop_facturen (verkooporder_id, factuurnummer, soort, orderbedrag) values (f.verkooporder_id, n, f.soort, tot);
    update public.verkooporders set factuurnummer = n, factuur_datum = current_date where id = f.verkooporder_id;
  end if;
  update public.verkoop_facturen set vervallen_op = now(), vervangen_door = n where id = f.id;
  return n;
end $$;
revoke execute on function public.vervang_factuur(bigint) from public, anon;
grant execute on function public.vervang_factuur(bigint) to authenticated;
do $$ begin if exists (select 1 from pg_roles where rolname = 'service_role') then grant execute on function public.vervang_factuur(bigint) to service_role; end if; end $$;
-- Ondertapijt niet meer vergeten: per verkooporder vastleggen dat het ondertapijt klaarstaat.
-- "Nodig" volgt uit de regels (artikel of omschrijving met ondertapijt/antislip); ondertapijt_mee zet het
-- handmatig aan voor orders zonder aparte regel (bv. gratis erbij).
alter table public.verkooporders
  add column if not exists ondertapijt_mee       boolean not null default false,
  add column if not exists ondertapijt_klaar_op  timestamptz,
  add column if not exists ondertapijt_klaar_door text;
-- Regelprijzen preciezer opslaan: een prijs incl. btw (bv. 2500) wordt zonder btw 2066,115702…
-- Met 2 decimalen werd dat 2066,12 en kwam er 2500,01 op de order. Nu blijft 2500 gewoon 2500.
drop view if exists public.v_verkooporder_totalen;
alter table public.verkooporder_regels
  alter column prijs type numeric(16,6),
  alter column korting_bedrag type numeric(16,6);
create view public.v_verkooporder_totalen with (security_invoker = true) as
 SELECT so.id AS verkooporder_id,
    round(CASE WHEN so.prijzen_incl_btw AND so.btw_regeling = 'nl21' THEN COALESCE(r.som, 0) / 1.21 ELSE COALESCE(r.som, 0) END, 2) AS netto,
    round(CASE WHEN so.btw_regeling <> 'nl21' THEN 0
               WHEN so.prijzen_incl_btw THEN COALESCE(r.som, 0) - COALESCE(r.som, 0) / 1.21
               ELSE COALESCE(r.som, 0) * 0.21 END, 2) AS btw,
    round(CASE WHEN so.btw_regeling = 'nl21' AND NOT so.prijzen_incl_btw THEN COALESCE(r.som, 0) * 1.21 ELSE COALESCE(r.som, 0) END, 2) AS totaal,
    COALESCE(b.betaald, 0) AS betaald
   FROM public.verkooporders so
     LEFT JOIN LATERAL (SELECT sum(vr.aantal * vr.prijs * (1 - vr.korting_pct / 100) - vr.korting_bedrag) AS som
           FROM public.verkooporder_regels vr WHERE vr.verkooporder_id = so.id) r ON true
     LEFT JOIN LATERAL (SELECT sum(vb.bedrag) AS betaald
           FROM public.verkoop_betalingen vb WHERE vb.verkooporder_id = so.id) b ON true;
grant select on public.v_verkooporder_totalen to authenticated, service_role;
-- Uitbetalingen van betaalproviders (Mollie, Stripe/Shopify, Rabo Smart Pay) en creditcard-afrekeningen.
-- Een uitbetaling op de bank = som van klantbetalingen min transactiekosten. De kosten worden als kasboekpost geboekt,
-- zodat ontvangen (bruto) min kosten precies gelijk is aan wat er op de bank binnenkwam. Veilig om opnieuw te draaien.
create table if not exists public.uitbetalingen (
  id             bigint generated always as identity primary key,
  bank_regel_id  bigint unique references public.bank_regels(id) on delete cascade,
  aanbieder      text not null,                      -- Mollie, Shopify (Stripe), Rabo Smart Pay, PayPal
  datum          date not null,
  bruto          numeric(12,2) not null,             -- som van de klantbetalingen
  kosten         numeric(12,2) not null default 0,   -- ingehouden transactiekosten
  netto          numeric(12,2) not null,             -- wat er op de bank binnenkwam
  post_id        bigint references public.kasboek_posten(id) on delete set null,
  aangemaakt_op  timestamptz not null default now()
);
alter table public.uitbetalingen enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'uitbetalingen' and policyname = 'ingelogd_alles') then
    create policy "ingelogd_alles" on public.uitbetalingen for all to authenticated using (true) with check (true);
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then grant all on public.uitbetalingen to service_role; end if;
end $$;
grant select, insert, update, delete on public.uitbetalingen to authenticated;

alter table public.verkoop_betalingen add column if not exists uitbetaling_id bigint references public.uitbetalingen(id) on delete set null;
create index if not exists verkoop_betalingen_uitbetaling on public.verkoop_betalingen (uitbetaling_id);

-- Creditcard: welke uitgaven horen bij welke maandelijkse afschrijving van de bank
alter table public.kasboek_posten    add column if not exists afrekening_regel_id bigint references public.bank_regels(id) on delete set null;
alter table public.inkoop_betalingen add column if not exists afrekening_regel_id bigint references public.bank_regels(id) on delete set null;

-- nieuwe betaalwijze 'online' (webshop: Shopify / Mollie / Stripe)
alter table public.kasboek_posten drop constraint if exists kasboek_posten_betaalwijze_check;
alter table public.kasboek_posten add constraint kasboek_posten_betaalwijze_check check (betaalwijze in ('bank','pin','creditcard','contant','online'));

-- betalingen van website-orders zijn altijd online betaald
create or replace function public.zet_betaalwijze_website() returns trigger language plpgsql set search_path = public as $$
begin
  if new.betaalwijze is null and new.omschrijving = 'Betaald via de website' then new.betaalwijze := 'online'; end if;
  return new;
end $$;
drop trigger if exists verkoop_betalingen_website on public.verkoop_betalingen;
create trigger verkoop_betalingen_website before insert on public.verkoop_betalingen for each row execute function public.zet_betaalwijze_website();

-- Nummer van de leverancier op de staalkaart zonder foto (1-60404); leeg = gewone leveranciersnummer
alter table public.leveranciers add column if not exists kaartnummer text;
-- Een tapijt definitief wissen, alsof het nooit heeft bestaan (kapot, weggegeven, kwijt).
-- Weg: het artikel, de inkoopregel(s), alle voorraadmutaties (dus ook uit de voorraadwaarde), uitleningen, tellingen,
-- websitekoppeling. Blijft een inkooporder daardoor leeg, dan verdwijnt die ook. De betalingen en kosten van zo'n
-- inkooporder gaan als losse post naar het kasboek, zodat het kasboek blijft kloppen met de bank.
-- Niet mogelijk als het tapijt op een verkooporder staat (dan is het verkocht).

-- Wat er gewist gaat worden (voor de bevestiging in het scherm)
create or replace function public.wis_artikel_voorbeeld(p_artikel bigint) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'verkooporders', coalesce((select jsonb_agg(distinct coalesce(so.verkoopnummer, so.orderbev_nummer)) from verkooporder_regels r join verkooporders so on so.id = r.verkooporder_id where r.artikel_id = p_artikel), '[]'),
    'inkooporders', coalesce((select jsonb_agg(jsonb_build_object(
        'nummer', po.ordernummer,
        'andere_regels', (select count(*) from inkooporder_regels x where x.inkooporder_id = po.id and x.artikel_id is distinct from p_artikel),
        'betalingen', (select count(*) from inkoop_betalingen b where b.inkooporder_id = po.id),
        'kosten', (select count(*) from inkoop_kosten k where k.inkooporder_id = po.id)))
      from inkooporders po where po.id in (select inkooporder_id from inkooporder_regels where artikel_id = p_artikel)), '[]'),
    'mutaties', (select count(*) from voorraad_mutaties where artikel_id = p_artikel),
    'uitleningen', (select count(*) from uitleningen where artikel_id = p_artikel)
  );
$$;

create or replace function public.wis_artikel(p_artikel bigint) returns jsonb
language plpgsql set search_path = public as $$
declare
  v_art   artikelen%rowtype;
  v_po    record;
  v_b     record;
  v_post  bigint;
  v_lev   text;
  n_po    int := 0;
  n_post  int := 0;
begin
  select * into v_art from artikelen where id = p_artikel;
  if not found then raise exception 'Artikel bestaat niet (meer)'; end if;
  if exists (select 1 from verkooporder_regels where artikel_id = p_artikel) then
    raise exception 'Dit tapijt staat op een verkooporder en is dus verkocht; het kan niet gewist worden';
  end if;

  for v_po in select distinct po.id, po.ordernummer, po.leverancier_id from inkooporders po join inkooporder_regels r on r.inkooporder_id = po.id where r.artikel_id = p_artikel loop
    update verkooporder_regels set inkoopregel_id = null where inkoopregel_id in (select id from inkooporder_regels where inkooporder_id = v_po.id and artikel_id = p_artikel);
    delete from voorraad_mutaties where inkoopregel_id in (select id from inkooporder_regels where inkooporder_id = v_po.id and artikel_id = p_artikel);
    delete from inkooporder_regels where inkooporder_id = v_po.id and artikel_id = p_artikel;

    if not exists (select 1 from inkooporder_regels where inkooporder_id = v_po.id) then
      -- inkooporder is leeg: betalingen en kosten als losse post in het kasboek houden, dan de order weg
      select naam into v_lev from leveranciers where id = v_po.leverancier_id;
      for v_b in select id, datum, coalesce(bedrag_eur, bedrag) as bedrag, betaalwijze from inkoop_betalingen where inkooporder_id = v_po.id loop
        insert into kasboek_posten (datum, richting, bedrag, btw_pct, btw_bedrag, categorie, tegenpartij, omschrijving, betaalwijze, bron)
        values (v_b.datum, 'uit', v_b.bedrag, 0, 0, 'Inkoop tapijten', v_lev, 'Betaling aan leverancier', coalesce(v_b.betaalwijze, 'bank'), 'handmatig')
        returning id into v_post;
        update bank_regels set koppel_ref = 'post:' || v_post where koppel_ref = 'ib:' || v_b.id;
        n_post := n_post + 1;
      end loop;
      for v_b in select id, datum, bedrag_eur as bedrag, soort from inkoop_kosten where inkooporder_id = v_po.id loop
        insert into kasboek_posten (datum, richting, bedrag, btw_pct, btw_bedrag, categorie, tegenpartij, omschrijving, betaalwijze, bron)
        values (v_b.datum, 'uit', v_b.bedrag, 0, 0, 'Inkoop tapijten', v_lev, initcap(coalesce(v_b.soort, 'kosten')), 'bank', 'handmatig')
        returning id into v_post;
        update bank_regels set koppel_ref = 'post:' || v_post where koppel_ref = 'ik:' || v_b.id;
        n_post := n_post + 1;
      end loop;
      delete from inkooporders where id = v_po.id;   -- regels, betalingen, kosten, updates, mails en leveranciersportaal gaan mee
      n_po := n_po + 1;
    end if;
  end loop;

  delete from naam_voorstel where artikel_id = p_artikel;
  delete from backup_fotos_20261118 where artikelnummer::text = v_art.artikelnummer::text;
  delete from backup_b2b_maat_20261121 where artikelnummer::text = v_art.artikelnummer::text;
  delete from backup_staal_verkoopprijzen_20261121 where artikelnummer::text = v_art.artikelnummer::text;
  delete from backup_stukprijs_maatwerk_20261121 where artikelnummer::text = v_art.artikelnummer::text;
  delete from artikelen where id = p_artikel;   -- voorraadmutaties, uitleningen, tellingen en websitekoppeling gaan mee

  return jsonb_build_object('artikelnummer', v_art.artikelnummer, 'foto_pad', v_art.foto_pad, 'inkooporders_weg', n_po, 'kasboekposten', n_post);
end $$;

grant execute on function public.wis_artikel(bigint), public.wis_artikel_voorbeeld(bigint) to authenticated;
revoke execute on function public.wis_artikel(bigint), public.wis_artikel_voorbeeld(bigint) from anon, public;
-- Wissen van een tapijt op een inkooporder met meerdere tapijten: de regel blijft staan als
-- "Vervallen tapijt: beschadigd/verkeerd" met hetzelfde bedrag (zodat de order blijft kloppen met de factuur en de betaling),
-- maar zonder artikel, foto of notitie. Staat het tapijt alleen op de inkooporder, dan verdwijnt de hele order (zoals voorheen).
create or replace function public.wis_artikel(p_artikel bigint) returns jsonb
language plpgsql set search_path = public as $$
declare
  v_art   artikelen%rowtype;
  v_po    record;
  v_b     record;
  v_post  bigint;
  v_lev   text;
  v_ids   bigint[];
  n_po    int := 0;
  n_post  int := 0;
  n_verv  int := 0;
begin
  select * into v_art from artikelen where id = p_artikel;
  if not found then raise exception 'Artikel bestaat niet (meer)'; end if;
  if exists (select 1 from verkooporder_regels where artikel_id = p_artikel) then
    raise exception 'Dit tapijt staat op een verkooporder en is dus verkocht; het kan niet gewist worden';
  end if;

  for v_po in select distinct po.id, po.leverancier_id from inkooporders po join inkooporder_regels r on r.inkooporder_id = po.id where r.artikel_id = p_artikel loop
    select array_agg(id) into v_ids from inkooporder_regels where inkooporder_id = v_po.id and artikel_id = p_artikel;
    update verkooporder_regels set inkoopregel_id = null where inkoopregel_id = any(v_ids);
    delete from voorraad_mutaties where inkoopregel_id = any(v_ids);

    if exists (select 1 from inkooporder_regels where inkooporder_id = v_po.id and not (id = any(v_ids))) then
      -- er staan nog andere tapijten op: regel houden als vervallen tapijt, zonder sporen van het artikel
      delete from lp_fotos where inkoopregel_id = any(v_ids);
      delete from lp_regels where inkoopregel_id = any(v_ids);
      update inkooporder_regels set artikel_id = null, omschrijving = 'Vervallen tapijt: beschadigd/verkeerd', foto_pad = null, notitie = null where id = any(v_ids);
      n_verv := n_verv + 1;
    else
      -- het enige tapijt op de order: hele order weg; betalingen en kosten blijven als losse post in het kasboek
      select naam into v_lev from leveranciers where id = v_po.leverancier_id;
      for v_b in select id, datum, coalesce(bedrag_eur, bedrag) as bedrag, betaalwijze from inkoop_betalingen where inkooporder_id = v_po.id loop
        insert into kasboek_posten (datum, richting, bedrag, btw_pct, btw_bedrag, categorie, tegenpartij, omschrijving, betaalwijze, bron)
        values (v_b.datum, 'uit', v_b.bedrag, 0, 0, 'Inkoop tapijten', v_lev, 'Betaling aan leverancier', coalesce(v_b.betaalwijze, 'bank'), 'handmatig')
        returning id into v_post;
        update bank_regels set koppel_ref = 'post:' || v_post where koppel_ref = 'ib:' || v_b.id;
        n_post := n_post + 1;
      end loop;
      for v_b in select id, datum, bedrag_eur as bedrag, soort from inkoop_kosten where inkooporder_id = v_po.id loop
        insert into kasboek_posten (datum, richting, bedrag, btw_pct, btw_bedrag, categorie, tegenpartij, omschrijving, betaalwijze, bron)
        values (v_b.datum, 'uit', v_b.bedrag, 0, 0, 'Inkoop tapijten', v_lev, initcap(coalesce(v_b.soort, 'kosten')), 'bank', 'handmatig')
        returning id into v_post;
        update bank_regels set koppel_ref = 'post:' || v_post where koppel_ref = 'ik:' || v_b.id;
        n_post := n_post + 1;
      end loop;
      delete from inkooporders where id = v_po.id;
      n_po := n_po + 1;
    end if;
  end loop;

  delete from naam_voorstel where artikel_id = p_artikel;
  delete from backup_fotos_20261118 where artikelnummer::text = v_art.artikelnummer::text;
  delete from backup_b2b_maat_20261121 where artikelnummer::text = v_art.artikelnummer::text;
  delete from backup_staal_verkoopprijzen_20261121 where artikelnummer::text = v_art.artikelnummer::text;
  delete from backup_stukprijs_maatwerk_20261121 where artikelnummer::text = v_art.artikelnummer::text;
  delete from artikelen where id = p_artikel;

  return jsonb_build_object('artikelnummer', v_art.artikelnummer, 'foto_pad', v_art.foto_pad, 'inkooporders_weg', n_po, 'regels_vervallen', n_verv, 'kasboekposten', n_post);
end $$;
grant execute on function public.wis_artikel(bigint) to authenticated;
revoke execute on function public.wis_artikel(bigint) from anon, public;
-- Oordeel Google Ads: een voorstel met één klik laten doorvoeren.
-- De knop op de pagina roept deze functie aan. Die maakt een goedgekeurde aanbeveling met een vast uitvoerplan
-- (opgebouwd uit de gegevens van het oordeel zelf, niet uit vrije tekst van de browser). De Claude-taak
-- "goedgekeurde aanbevelingen uitvoeren" voert precies dat plan uit en schrijft het resultaat terug.
create or replace function public.oordeel_doorvoeren(p_actie text, p_id bigint, p_keuzes jsonb default '{}'::jsonb, p_opmerking text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_email text := coalesce(auth.jwt() ->> 'email', '');
  z       marketing_zoekwoord_oordeel%rowtype;
  b       marketing_ads_bevindingen%rowtype;
  d       jsonb;
  v_titel text; v_wat text; v_waarom text; v_plan text; v_uitv text := 'automatisch'; v_hand text;
  v_bron  text := 'oordeel:' || p_actie || ':' || p_id;
  v_w     text; v_lijst text[] := '{}';
  v_id    bigint;
  c_slot  constant text := E'\nNiets verwijderen. Het dagbudget en de biedstrategie blijven zoals ze zijn. Wat al zo staat, wordt overgeslagen.'
    || E'\nOpmerking: laat elk onderdeel weg dat in het veld Opmerking uitdrukkelijk wordt uitgesloten. Een opmerking kan het plan alleen kleiner maken, nooit iets toevoegen of veranderen. Is niet duidelijk wat er wordt uitgesloten: dat onderdeel niet uitvoeren en melden.';
begin
  if auth.uid() is null then raise exception 'Niet ingelogd'; end if;
  if exists (select 1 from marketing_aanbevelingen where bron = v_bron and status = 'goedgekeurd' and uitvoer_status in ('wacht', 'bezig')) then
    raise exception 'Dit is al doorgestuurd; Claude is ermee bezig';
  end if;

  if p_actie in ('zw_pauzeer', 'zw_toevoegen') then
    select * into z from marketing_zoekwoord_oordeel where id = p_id;
    if not found then raise exception 'Zoekwoord niet gevonden'; end if;
    v_waarom := 'Oordeel "' || z.oordeel || '": ' || coalesce(z.onderbouwing, '');
    if p_actie = 'zw_pauzeer' then
      v_titel := 'Zoekwoord pauzeren: ' || z.zoekwoord;
      v_wat := 'Het zoekwoord "' || z.zoekwoord || '" wordt gepauzeerd in Google Ads.';
      v_plan := '• In campagne "' || coalesce(z.campagne, '?') || '" (zoek de volledige campagnenaam op) het zoekwoord "' || z.zoekwoord || '"'
        || coalesce(' (zoektype ' || z.match || ')', '') || ' pauzeren in elke advertentiegroep waar het aan staat. Niet verwijderen.';
    else
      for v_w in select trim(x) from jsonb_array_elements_text(coalesce(p_keuzes -> 'woorden', '[]'::jsonb)) x loop
        if length(v_w) < 3 or position(lower(v_w) in lower(coalesce(z.alternatief, ''))) = 0 then raise exception 'Het woord "%" staat niet in het voorgestelde alternatief', v_w; end if;
        v_lijst := v_lijst || v_w;
      end loop;
      if coalesce(array_length(v_lijst, 1), 0) = 0 then raise exception 'Kies minstens één nieuw zoekwoord'; end if;
      if array_length(v_lijst, 1) > 6 then raise exception 'Kies maximaal 6 zoekwoorden per keer'; end if;
      v_titel := 'Beter zoekwoord toevoegen voor: ' || z.zoekwoord;
      v_wat := 'Nieuw(e) zoekwoord(en) ' || array_to_string(v_lijst, ', ') || ' toevoegen in de groep van "' || z.zoekwoord || '"'
        || case when coalesce((p_keuzes ->> 'pauzeer')::boolean, false) then ', en het oude zoekwoord pauzeren.' else '.' end;
      v_plan := '• In campagne "' || coalesce(z.campagne, '?') || '" (zoek de volledige campagnenaam op), in de advertentiegroep waar het zoekwoord "' || z.zoekwoord
        || '" staat of stond, deze zoekwoorden toevoegen als exact zoekwoord, status aan: ' || array_to_string(v_lijst, ', ') || '.'
        || E'\n• Staat "' || z.zoekwoord || '" in meer dan één advertentiegroep: gebruik de groep waar het de meeste kosten had. Is die groep gepauzeerd of verwijderd: niets toevoegen en dit melden.'
        || case when coalesce((p_keuzes ->> 'pauzeer')::boolean, false) then E'\n• Daarna het oude zoekwoord "' || z.zoekwoord || '" pauzeren in die campagne (niet verwijderen).' else '' end
        || coalesce(E'\n• Uiteindelijke pagina van de groep niet wijzigen. Past de groep niet bij pagina ' || nullif(z.pagina, '') || ': dat melden, niets aanpassen.', '');
    end if;

  else
    select * into b from marketing_ads_bevindingen where id = p_id;
    if not found then raise exception 'Voorstel niet gevonden'; end if;
    d := b.data;
    if p_actie = 'uitsluiten' and b.soort = 'uitsluiting' then
      for v_w in select trim(x) from jsonb_array_elements_text(coalesce(p_keuzes -> 'woorden', '[]'::jsonb)) x loop
        if length(v_w) < 2 or position(lower(v_w) in lower(d ->> 'woord')) = 0 then raise exception 'Het woord "%" staat niet in dit voorstel', v_w; end if;
        v_lijst := v_lijst || v_w;
      end loop;
      if coalesce(array_length(v_lijst, 1), 0) = 0 then raise exception 'Kies minstens één woord'; end if;
      v_titel := 'Uitsluitingswoorden toevoegen: ' || left(array_to_string(v_lijst, ', '), 80);
      v_wat := 'Advertenties niet meer tonen bij zoekopdrachten met: ' || array_to_string(v_lijst, ', ') || ' (' || coalesce(d ->> 'campagne', '') || ').';
      v_waarom := coalesce(d ->> 'toelichting', '') || coalesce(' Kosten: ' || (d ->> 'bedrag') || '.', '');
      v_plan := '• Deze uitsluitingswoorden toevoegen op campagneniveau, zoektype woordgroep (staat een woord tussen [ ] dan exact): ' || array_to_string(v_lijst, ', ') || '.'
        || E'\n• Campagne(s): ' || coalesce(d ->> 'campagne', '?') || '. Dit is een korte aanduiding: "Afspraken" = Tapijten Afspraken Showroom, "Reinigen" = Tapijten Reinigen & Reparatie, "Shopping" = Shopping KEC, "alle zoekcampagnes" = de zoekcampagnes die aan staan. Zoek de volledige campagnenamen op. Is niet duidelijk welke campagne bedoeld is: niet uitvoeren en melden.'
        || E'\n• Bestaat de uitsluiting al in een campagne: overslaan.';
    elsif p_actie = 'vervangen' and b.soort = 'vervanging' then
      v_titel := 'Zoekwoord vervangen: ' || left(d ->> 'van', 70);
      v_wat := 'Vervang "' || (d ->> 'van') || '" door "' || (d ->> 'naar') || '".';
      v_waarom := coalesce(d ->> 'bewijs', '');
      v_plan := '• Nieuwe zoekwoorden toevoegen als exact zoekwoord, status aan: ' || (d ->> 'naar') || '. Voeg ze toe in de advertentiegroep waar "' || (d ->> 'van') || '" staat of stond (bij meerdere groepen: die met de meeste kosten). Tekst tussen haakjes is toelichting, geen zoekwoord.'
        || E'\n• Daarna de oude zoekwoorden pauzeren (niet verwijderen): ' || (d ->> 'van') || '.'
        || E'\n• Is niet eenduidig welke zoekwoorden of welke groep bedoeld zijn, of is de groep gepauzeerd of verwijderd: dat onderdeel niet uitvoeren en melden wat er handmatig moet.';
    elsif p_actie = 'kandidaat' and b.soort = 'nieuwe_kandidaat' then
      if not exists (select 1 from marketing_ads_zoekwoorden_stand where campagne = p_keuzes ->> 'campagne' and groep = p_keuzes ->> 'groep') then raise exception 'Kies een bestaande advertentiegroep'; end if;
      v_titel := 'Nieuw zoekwoord toevoegen: ' || (d ->> 'zoekwoord');
      v_wat := 'Het zoekwoord "' || (d ->> 'zoekwoord') || '" toevoegen in groep "' || (p_keuzes ->> 'groep') || '".';
      v_waarom := 'Concurrenten: ' || coalesce(d ->> 'concurrenten', '–') || '. Volume: ' || coalesce(d ->> 'volume', '–') || '. Past bij Koreman: ' || coalesce(d ->> 'past', '–') || '.';
      v_plan := '• In campagne "' || (p_keuzes ->> 'campagne') || '", advertentiegroep "' || (p_keuzes ->> 'groep') || '" het zoekwoord "' || (d ->> 'zoekwoord') || '" toevoegen als exact zoekwoord, status aan.'
        || E'\n• Is de groep gepauzeerd of verwijderd: niets toevoegen en dit melden. De pagina van de groep niet wijzigen.';
    elsif p_actie = 'advertentie' and b.soort = 'advertentie' and coalesce(d ->> 'voorstel', '') <> '' then
      v_uitv := 'deels';
      v_titel := 'Advertentie verbeteren: ' || left(d ->> 'onderwerp', 70);
      v_wat := d ->> 'voorstel';
      v_waarom := coalesce(d ->> 'bevinding', '');
      v_plan := '• Onderwerp: ' || (d ->> 'onderwerp') || E'.\n• Uitvoeren: ' || (d ->> 'voorstel')
        || E'\n• Alleen uitvoeren wat hier letterlijk en eenduidig staat (bijvoorbeeld een link aanpassen of iets pauzeren). Nieuwe advertenties of koppen alleen als de tekst hier letterlijk staat; nieuwe advertenties altijd gepauzeerd. Wat een eigen keuze vraagt (zelf teksten schrijven, kiezen tussen opties): niet uitvoeren en in het resultaat zetten wat er handmatig moet.';
      v_hand := 'Wat Claude niet letterlijk kan uitvoeren (bijvoorbeeld nieuwe advertentieteksten schrijven) blijft voor Warketeer. Claude meldt precies wat er nog moet gebeuren.';
    else
      raise exception 'Onbekende actie';
    end if;
  end if;

  insert into marketing_aanbevelingen (titel, wat, waarom, impact, inspanning, kosten, wie, prioriteit, termijn, categorie, google_ads_wijziging, status, status_door, status_op,
      opmerking, bron, uitvoering, uitvoer_plan, handmatig_deel, uitvoer_status, uitvoer_gevraagd_op)
  values (left(v_titel, 200), v_wat, nullif(v_waarom, ''), 'middel', 'laag', 'geen extra budget', 'Claude (na uw klik)', (select coalesce(max(prioriteit), 0) + 1 from marketing_aanbevelingen),
      'quick_win', 'Google Ads', true, 'goedgekeurd', v_email, now(), nullif(trim(coalesce(p_opmerking, '')), ''), v_bron, v_uitv, v_plan || c_slot, v_hand, 'wacht', now())
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.oordeel_doorvoeren(text, bigint, jsonb, text) from public, anon;
grant execute on function public.oordeel_doorvoeren(text, bigint, jsonb, text) to authenticated;
-- Oordeel Google Ads: extra actie 'zw_pagina' (de pagina waar een zoekwoord naartoe linkt aanpassen).
-- Past de bestaande functie oordeel_doorvoeren aan; veilig om opnieuw te draaien.
do $mig$
declare src text;
begin
  select pg_get_functiondef('public.oordeel_doorvoeren(text,bigint,jsonb,text)'::regprocedure) into src;
  if position('zw_pagina' in src) > 0 then return; end if;
  src := replace(src, $a$if p_actie in ('zw_pauzeer', 'zw_toevoegen') then$a$, $a$if p_actie in ('zw_pauzeer', 'zw_toevoegen', 'zw_pagina') then$a$);
  src := replace(src, $a$    else
      for v_w in select trim(x)$a$, $a$    elsif p_actie = 'zw_pagina' then
      if coalesce(z.pagina, '') !~ '^/[a-z0-9/_-]+$' then raise exception 'Bij dit zoekwoord staat geen pagina om naartoe te linken'; end if;
      v_titel := 'Pagina aanpassen voor zoekwoord: ' || z.zoekwoord;
      v_wat := 'Wie op "' || z.zoekwoord || '" zoekt en klikt, komt voortaan op ' || z.pagina || '.';
      v_plan := '• In campagne "' || coalesce(z.campagne, '?') || '" (zoek de volledige campagnenaam op) bij het zoekwoord "' || z.zoekwoord || '" de uiteindelijke URL op zoekwoordniveau instellen op https://koremanmaastricht.nl' || z.pagina || ' in elke advertentiegroep waar het zoekwoord aan staat.'
        || E'\n• Alleen de URL van dit zoekwoord aanpassen; de advertenties en de andere zoekwoorden in de groep niet wijzigen.'
        || E'\n• Controleer eerst dat die pagina bestaat en geen foutpagina geeft. Bestaat de pagina niet, of kan de URL niet op zoekwoordniveau worden gezet: niet uitvoeren en melden wat er handmatig moet.';
    else
      for v_w in select trim(x)$a$);
  if position('zw_pagina'' then' in src) = 0 then raise exception 'Aanpassen van oordeel_doorvoeren is niet gelukt'; end if;
  execute src;
end $mig$;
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
-- Kwartaaloverzicht voor de accountant: welke soort boeking op welke grootboekrekening komt (aanpasbaar),
-- en welk kwartaal het laatst is klaargezet (voor de herinnering op het dashboard).
alter table public.instellingen add column if not exists grootboek_koppeling jsonb not null default '{}'::jsonb;
alter table public.instellingen add column if not exists grootboek_laatste text;
-- Uitsnede van de foto op de staalkaart (zoom en positie), zodat alleen het staal te zien is en niet de achtergrond.
alter table public.artikelen add column if not exists foto_uitsnede jsonb;
-- Afkorting van de leverancier (3 letters) die op de kaarten voor het leveranciersnummer komt, bv. RAJ1016-60424.
alter table public.leveranciers add column if not exists kaart_afkorting text;
