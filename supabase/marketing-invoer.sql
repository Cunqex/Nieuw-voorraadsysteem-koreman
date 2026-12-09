-- Koreman: bestanden uploaden en vragen beantwoorden op de aanbevelingskaart (9 december 2026)
-- Plak dit geheel in de Supabase SQL-editor en klik op Run. Er wordt niets verwijderd.

alter table public.marketing_aanbevelingen
  add column if not exists invoer text check (invoer in ('bestand','antwoord')),
  add column if not exists invoer_uitleg text;

-- Wat er op een kaart is geüpload of ingevuld
create table if not exists public.marketing_invoer (
  id bigserial primary key,
  aanbeveling_id bigint references public.marketing_aanbevelingen(id),
  soort text not null check (soort in ('bestand','antwoord')),
  bestandsnaam text,
  opslag_pad text,
  bladen jsonb,
  tekst text,
  door text,
  op timestamptz not null default now(),
  verwerkt_op timestamptz
);
alter table public.marketing_invoer enable row level security;
drop policy if exists ingelogd_alles on public.marketing_invoer;
create policy ingelogd_alles on public.marketing_invoer for all to authenticated using (true) with check (true);

-- Echte cijfers uit Google Search Console
create table if not exists public.marketing_search_console (
  id bigserial primary key,
  invoer_id bigint references public.marketing_invoer(id),
  periode text not null,
  periode_van date,
  periode_tot date,
  soort text not null check (soort in ('zoekwoord','pagina','land','apparaat','datum')),
  sleutel text not null,
  klikken integer,
  vertoningen integer,
  ctr numeric,
  positie numeric,
  aangemaakt_op timestamptz not null default now()
);
create index if not exists marketing_search_console_soort on public.marketing_search_console (soort, periode);
alter table public.marketing_search_console enable row level security;
drop policy if exists ingelogd_lezen on public.marketing_search_console;
create policy ingelogd_lezen on public.marketing_search_console for select to authenticated using (true);

-- Kaarten die een bestand of antwoord vragen
update public.marketing_aanbevelingen set uitvoering='automatisch', invoer='bestand',
invoer_uitleg=$$1. Open Google Search Console › Prestaties › Zoekresultaten.
2. Klik op Datum › Vergelijken › "Laatste 3 maanden vergelijken met vorige periode" › Toepassen.
3. Klik rechtsboven op Exporteren › Excel downloaden.
4. Zet daarna Datum op "Laatste 16 maanden" (zonder vergelijken) en exporteer opnieuw naar Excel.
5. Kies hieronder beide bestanden en klik op "Uploaden en laten verwerken".$$,
uitvoer_plan=$$Claude leest de geüploade Search Console-bestanden van deze kaart (tabel marketing_invoer) en:
• zet per periode de zoekwoorden, pagina's, landen en apparaten met klikken, vertoningen, CTR en positie in de tabel marketing_search_console (soort zoekwoord/pagina/land/apparaat/datum; periode = de periode uit het blad Filters of de kolomkop, bijv. "laatste 3 maanden", "vorige 3 maanden", "laatste 16 maanden"); bestaande rijen van dezelfde upload eerst niet dubbel invoeren;
• vergelijkt vóór en na de Shopify-overstap (juli 2026) en zet de belangrijkste verschillen (klikken, vertoningen, posities van de grootste zoekwoorden en pagina's) kort in het resultaat;
• zet verwerkt_op bij de verwerkte uploads.
Er verandert niets in Google Ads. Lukt het lezen van een bestand niet: meld welk bestand en waarom.$$,
handmatig_deel=null
where id=8;

update public.marketing_aanbevelingen set uitvoering='automatisch', invoer='antwoord',
invoer_uitleg=$$Twee feiten staan niet op de website. Kloppen ze? Schrijf per punt ja of nee:
1. Koreman is een familiebedrijf in de 3e generatie.
2. Koreman maakt ook XL-formaten (heel grote vloerkleden).
(Eigen atelier in Jaipur, Care & Fair en "sinds 1960" staan al op de site.)$$,
uitvoer_plan=$$Claude maakt met uw antwoord een NIEUWE aanbeveling (status open, uitvoering automatisch) met de exacte nieuwe koppen en beschrijvingen uit set B en C van het rapport (hoofdstuk 7) voor de advertenties in Tapijten Afspraken en Branding. Alleen feiten die op de site staan of die u met ja bevestigt komen erin; de zwakste bestaande koppen worden vervangen. Die nieuwe kaart keurt u daarna apart goed.
Er verandert nu nog niets in Google Ads.$$,
handmatig_deel=null
where id=16;

update public.marketing_aanbevelingen set uitvoering='automatisch', invoer='antwoord',
invoer_uitleg=$$Wat wilt u met meubels en decoratie (kasten, beeldjes, fauteuils) in Google Shopping?
• Schrijf "eruit" als Shopping alleen nog tapijten mag tonen.
• Schrijf "apart" en een budget per dag (bijv. "apart, €3 per dag") als u ze via een eigen campagne wilt blijven verkopen.$$,
uitvoer_plan=$$Claude maakt met uw keuze een NIEUWE aanbeveling (status open, uitvoering automatisch) met de exacte wijziging: bij "eruit" een productfilter in "Shopping KEC - Warketeer" zodat alleen tapijten worden getoond; bij "apart" bovendien een aparte Shopping-campagne voor meubels, GEPAUZEERD aangemaakt, met het genoemde dagbudget. Die nieuwe kaart keurt u daarna apart goed.
Er verandert nu nog niets in Google Ads.$$,
handmatig_deel=$$Tapijten in de productfeed de Google-categorie "Rugs" en een producttype geven: dat gebeurt in Shopify/Merchant Center (websitebouwer of Benoit).$$
where id=17;

update public.marketing_aanbevelingen set uitvoering='automatisch', invoer='antwoord',
invoer_uitleg=$$Laat een Duitstalige deze teksten nakijken. Schrijf "akkoord" als alles goed is, of plak de verbeterde teksten.
Koppen: Teppich nach Maß · Handgeknüpfte Teppiche · Eigenes Atelier in Jaipur · Maßanfertigung in Wolle · Seidenteppiche nach Maß · Showroom in Maastricht · Nahe Aachen: Showroom NL · Über 60 Jahre Erfahrung · Care & Fair: Fair Geknüpft · Für Architekten & Designer · Persönliche Beratung · Termin im Showroom · Koreman Exclusive Carpets
Beschrijvingen: Ihr Teppich nach Maß, von Hand gefertigt in unserem eigenen Atelier in Jaipur. · Größe, Farbe, Material und Design frei wählbar. Persönliche Beratung im Showroom. · Familienunternehmen mit über 60 Jahren Erfahrung. Showroom in Maastricht. · Fair geknüpft nach Care & Fair. Vereinbaren Sie unverbindlich einen Termin.$$,
uitvoer_plan=$$Claude maakt met de gecontroleerde teksten een NIEUWE aanbeveling (status open, uitvoering automatisch) die een Duitstalige zoekcampagne GEPAUZEERD aanmaakt: ±50 km rond Aken, taal Duits, dagbudget €3,30 (±€100 per maand), zoekwoorden Teppich nach Maß, handgeknüpfte Teppiche, Seidenteppich, Teppich Maßanfertigung, bestemming /de/pages/maatwerk-vloerkleden, met deze teksten. Die nieuwe kaart keurt u daarna apart goed; aanzetten is weer een aparte stap.
Er verandert nu nog niets in Google Ads.$$,
handmatig_deel=null
where id=23;

update public.marketing_aanbevelingen set uitvoering='automatisch', invoer='antwoord',
invoer_uitleg=$$Wat biedt Koreman echt bij reinigen en reparatie? Schrijf kort:
1. Prijsindicatie (bijv. "reinigen vanaf €.. per m²", of "geen prijs noemen")
2. Ophaalservice (ja/nee, en waar)
3. Doorlooptijd (bijv. "2 à 3 weken")$$,
uitvoer_plan=$$Claude maakt met uw antwoord een NIEUWE aanbeveling (status open, uitvoering automatisch) met de exacte extra koppen en beschrijvingen voor de advertenties Reinigen en Reparatie (Reparatie aangevuld tot 15 koppen), met alleen wat u bevestigt; de extra koppen uit hoofdstuk 11.6 van de zoekwoordanalyse dienen als basis. Die nieuwe kaart keurt u daarna apart goed.
Er verandert nu nog niets in Google Ads.$$,
handmatig_deel=null
where id=26;
