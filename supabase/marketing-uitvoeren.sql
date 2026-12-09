-- Koreman: Goedkeuren laat Claude de aanbeveling uitvoeren (9 december 2026)
-- Plak dit geheel in de Supabase SQL-editor en klik op Run. Er wordt niets verwijderd.
alter table public.marketing_aanbevelingen
  add column if not exists uitvoering text not null default 'handmatig' check (uitvoering in ('automatisch','deels','handmatig')),
  add column if not exists uitvoer_plan text,
  add column if not exists handmatig_deel text,
  add column if not exists uitvoer_status text check (uitvoer_status in ('wacht','bezig','klaar','deels','mislukt','overgeslagen')),
  add column if not exists uitvoer_resultaat text,
  add column if not exists uitvoer_gevraagd_op timestamptz,
  add column if not exists uitvoer_klaar_op timestamptz;

create or replace function public.marketing_aanbeveling_uitvoer_wacht() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status = 'goedgekeurd' and coalesce(old.status,'') <> 'goedgekeurd' and new.uitvoering in ('automatisch','deels') then
    new.uitvoer_status := 'wacht';
    new.uitvoer_resultaat := null;
    new.uitvoer_gevraagd_op := now();
    new.uitvoer_klaar_op := null;
  elsif new.status in ('open','afgewezen') and coalesce(new.uitvoer_status,'') = 'wacht' then
    new.uitvoer_status := null;
    new.uitvoer_gevraagd_op := null;
  end if;
  return new;
end $$;

drop trigger if exists trg_marketing_aanbeveling_uitvoer on public.marketing_aanbevelingen;
create trigger trg_marketing_aanbeveling_uitvoer before update of status on public.marketing_aanbevelingen
for each row execute function public.marketing_aanbeveling_uitvoer_wacht();

-- Per aanbeveling: wat Claude na een klik precies doet (uitvoer_plan) en wat handmatig blijft.
update public.marketing_aanbevelingen set uitvoering = 'handmatig', handmatig_deel = null where true;

update public.marketing_aanbevelingen set uitvoering='deels',
uitvoer_plan=$$• Conversieactie "Klik op 'plan uw bezoek' - Warketeer" van hoofdconversie naar secundair (telt dan niet meer mee voor het bieden).
• Conversieactie "Afspraak showroom - Warketeer" van "elke conversie" naar "één per klik".
Andere conversieacties worden niet aangeraakt.$$,
handmatig_deel=$$De bedankpagina's /pages/showroom-bedankt en /pages/reiniging-reparatie-bedankt als doel in GA4 zetten en in Google Ads importeren (GA4/Warketeer). Aan Warketeer vragen waar "Sessieduur 3min" vandaan komt (die staat al op secundair).$$
where id=1;

update public.marketing_aanbevelingen set uitvoering='automatisch',
uitvoer_plan=$$• Campagne "Performance Max - Afspraken Showroom KEC - Warketeer" pauzeren. Niet verwijderen.
Weer aanzetten gebeurt alleen na een aparte goedkeuring.$$,
handmatig_deel=null where id=2;

update public.marketing_aanbevelingen set uitvoering='handmatig',
handmatig_deel=$$Een data-uitsluiting voor 20 oktober kan niet via de koppeling die Claude gebruikt. Warketeer of Benoit zet dit in Google Ads (Hulpmiddelen > Biedstrategieën > Geavanceerde instellingen > Data-uitsluitingen) en laat de oorzaak van de piek uitzoeken.$$
where id=3;

update public.marketing_aanbevelingen set uitvoering='automatisch',
uitvoer_plan=$$In campagne "Tapijten Reinigen & Reparatie - Warketeer" deze uitsluitingswoorden toevoegen op woordgroep: huren, stoomreiniger, baking soda, waspoeder, zelf, hoe, oma, action, karcher, kärcher, kek, vanish, hondenurine, urine, rode wijn, vlek verwijderen, machine, kopen, near me, cleaning services, carpet cleaning, vloerbedekking, trap, sale, goedkoop, krefel, brico, hubo, koreman.
• "tapijtreiniger" alleen als exacte uitsluiting ([tapijtreiniger]).
• "reinigung" en "teppich" alleen als Duitsland niet in het doelgebied van deze campagne zit (Claude controleert dat eerst).
Woorden die er al staan, worden overgeslagen.$$,
handmatig_deel=null where id=5;

update public.marketing_aanbevelingen set uitvoering='deels',
uitvoer_plan=$$• Een gedeelde uitsluitingslijst "Uitsluitingen account (Claude)" maken met deze woorden op woordgroep: ikea, marktplaats, tweedehands, gebruikt, kringloop, bol, bol com, xenos, leenbakker, kwantum, action, eijerkamp, riviera maison, loberon, puzzel, zelf maken, goedkoop, riverdale, ondertapijt, ondervloer.
• Die lijst koppelen aan de campagnes Tapijten Afspraken Showroom, Tapijten Reinigen & Reparatie, Shopping KEC en Branding KEC.
Performance Max wordt niet aangeraakt.$$,
handmatig_deel=$$"koreman" uitsluiten in Performance Max kan niet via de koppeling (merkuitsluiting); dat doet Warketeer. "vloerbedekking" in Tapijten Afspraken alleen als Koreman geen kamerbreed tapijt legt: dat beslist Koreman eerst.$$
where id=6;

update public.marketing_aanbevelingen set uitvoering='automatisch',
uitvoer_plan=$$• België als doelgebied toevoegen aan campagne "Branding KEC - Warketeer".
• Dagbudget van Branding met €0,50 verhogen (ongeveer €15 per maand extra).
Voorwaarde: niet uitvoeren als de biedtest in Branding (aanbeveling 25) in de afgelopen 4 weken is uitgevoerd.$$,
handmatig_deel=null where id=7;

update public.marketing_aanbevelingen set uitvoering='deels',
uitvoer_plan=$$• Conversieacties "Leadformulier - Verzenden", "YouTube follow-on views" en "YouTube channel subscriptions" van hoofdconversie naar secundair.
Let op: bij de YouTube-acties weigerde Google dit eerder via de koppeling. Lukt het weer niet, dan meldt Claude dat ze handmatig moeten.$$,
handmatig_deel=$$De ±80 oude, verwijderde of verborgen conversieacties opruimen en één toerekeningsmodel kiezen (data-driven): Warketeer.$$
where id=9;

update public.marketing_aanbevelingen set uitvoering='automatisch',
uitvoer_plan=$$• Advertentieschema instellen voor de campagnes Tapijten Afspraken Showroom, Tapijten Reinigen & Reparatie en Shopping KEC: elke dag van 07:00 tot 24:00, dus geen advertenties tussen 00:00 en 07:00.
• Branding en Performance Max niet aanraken.
Staat er bij een van die campagnes al een ander schema, dan verandert Claude daar niets en meldt het.$$,
handmatig_deel=null where id=10;

update public.marketing_aanbevelingen set uitvoering='deels',
uitvoer_plan=$$• In alle advertenties (alle campagnes behalve Performance Max) oude adressen van vóór de Shopify-overstap (zoals /tapijtreiniging/ en /product-categorie/...) vervangen door het nieuwe adres waar ze nu naar doorverwijzen.
• Alleen als dat nieuwe adres een van deze pagina's is: /pages/reservering-showroom, /pages/maatwerk-vloerkleden, /pages/reiniging-reparatie, /collections/perzisch-tapijt, /collections/design-vloerkleden, /collections/luxe-vloerkleden, /collections/alle-vloerkleden, /collections/oosterse-tapijten, /collections/ziegler, /collections/moderne-vloerkleden, /collections/laagpolig, /collections/outlet. Anders blijft het adres staan en meldt Claude dat.
Sitelinks staan al goed (gedaan op 8 december).$$,
handmatig_deel=$$Per zoekwoord een andere pagina (bijv. "perzische tapijten" naar /collections/perzisch-tapijt) kan pas als de groep "Tapijten algemeen" is gesplitst (aanbeveling 35).$$
where id=12;

update public.marketing_aanbevelingen set uitvoering='deels',
uitvoer_plan=$$In campagne "Tapijten Afspraken Showroom - Warketeer":
• "tapijten winkel" als exact zoekwoord toevoegen in de groep waar "verkoop tapijten" staat; daarna "verkoop tapijten" pauzeren.
• "vloerkleden winkel" als exact zoekwoord toevoegen in dezelfde groep.
• Exacte uitsluitingen [vloerkleed], [tapijten] en [tapijt] toevoegen (wat er al staat wordt overgeslagen).
"vloerkleden kopen" blijft aan.$$,
handmatig_deel=$$Na 4 tot 6 weken vergelijken met de eigen afsprakentelling. Of "tapijten kopen" erbij komt, beslist Koreman.$$
where id=13;

update public.marketing_aanbevelingen set uitvoering='automatisch',
uitvoer_plan=$$In campagne "Tapijten Afspraken Showroom - Warketeer" een nieuwe advertentiegroep "Maatwerk" aanmaken, GEPAUZEERD:
• Zoekwoorden op woordgroep: tapijt op maat, vloerkleed op maat laten maken, maatwerk vloerkleed, wollen vloerkleed op maat.
• Eén advertentie met de koppen en beschrijvingen van set A uit het rapport (hoofdstuk 7), zonder de kop "Ook Ronde en XL-Formaten" (XL is niet bevestigd), naar /pages/maatwerk-vloerkleden.
• Het bestaande zoekwoord "vloerkleed op maat" blijft waar het staat.
Alles blijft gepauzeerd; aanzetten alleen na een aparte goedkeuring.$$,
handmatig_deel=null where id=15;

update public.marketing_aanbevelingen set handmatig_deel=$$Eerst moet Koreman de feiten in de nieuwe koppen bevestigen (bijv. "3e generatie" staat niet op de site). Daarna maakt Claude er een nieuwe aanbeveling van met de exacte teksten, die wel automatisch kan.$$ where id=16;
update public.marketing_aanbevelingen set handmatig_deel=$$Eerst kiest Koreman wat er met meubels en decoratie gebeurt. De productfeed (categorie "Rugs", producttype) wordt in Shopify/Merchant Center aangepast, niet in Google Ads.$$ where id=17;
update public.marketing_aanbevelingen set handmatig_deel=$$Automatisch taggen en de koppeling met GA4 kunnen niet via de koppeling die Claude gebruikt. Warketeer of Benoit controleert dit in Google Ads en GA4.$$ where id=18;

update public.marketing_aanbevelingen set uitvoering='automatisch',
uitvoer_plan=$$Exacte zoekwoorden toevoegen (wat er al staat wordt overgeslagen):
• Tapijten Afspraken Showroom, groep "Tapijten algemeen": tapijten winkel, vloerkleden winkel, wollen vloerkleed, perzisch tapijt, perzisch vloerkleed, oosters tapijt, ziegler vloerkleed, vloerkleden showroom, vloerkleden maastricht.
• Tapijten Afspraken Showroom, in de groep met "handgeknoopt" in de naam (of anders "Tapijten algemeen"): handgeknoopte vloerkleden, handgeknoopt vloerkleed, perzisch tapijt handgeknoopt, handgeknoopte perzische tapijten.
• Tapijten Reinigen & Reparatie: tapijtreiniging (groep Reinigen), perzisch tapijt repareren (groep Reparatie), vloerkleed laten reinigen kosten (groep Reinigen); de gepauzeerde exacte woorden "vloerkleed reinigen kosten" en "tapijt laten reinigen kosten" weer aanzetten.
Voorwaarde: de uitsluitingen van aanbeveling 6 staan er al (kwantum en leenbakker). Zo niet, dan gebeurt er niets.$$,
handmatig_deel=null where id=20;

update public.marketing_aanbevelingen set handmatig_deel=$$De Duitse advertentieteksten (set D) moeten eerst door een Duitstalige worden gecontroleerd. Daarna maakt Claude er een aanbeveling van die de campagne gepauzeerd aanmaakt.$$ where id=23;

update public.marketing_aanbevelingen set uitvoering='automatisch',
uitvoer_plan=$$• Dagbudget van "Tapijten Afspraken Showroom - Warketeer" met €3,30 per dag verhogen (ongeveer €100 per maand).
Voorwaarde: aanbeveling 12 (juiste pagina's) en aanbeveling 1 (meting) zijn uitgevoerd. Zo niet, dan gebeurt er niets.$$,
handmatig_deel=null where id=24;

update public.marketing_aanbevelingen set uitvoering='automatisch',
uitvoer_plan=$$• Het maximale bod per klik in "Branding KEC - Warketeer" verlagen naar het bedrag dat u in het veld Opmerking zet (bijvoorbeeld "€0,80").
Zonder bedrag in Opmerking gebeurt er niets. Niet uitvoeren als België in de afgelopen 4 weken aan Branding is toegevoegd (aanbeveling 7).$$,
handmatig_deel=$$Na 4 weken het aantal afspraken vergelijken met de 4 weken ervoor.$$ where id=25;

update public.marketing_aanbevelingen set handmatig_deel=$$De nieuwe teksten noemen een prijsindicatie, ophaalservice en doorlooptijd; Koreman moet eerst bevestigen wat echt geboden wordt. De link naar /pages/reiniging-reparatie is op 8 december al aangepast.$$ where id=26;

update public.marketing_aanbevelingen set uitvoering='deels',
uitvoer_plan=$$• Dagbudget van "Shopping KEC - Warketeer" op €5 per dag zetten.$$,
handmatig_deel=$$Met Warketeer een harde grens van €1.000 per maand voor het hele account afspreken.$$ where id=29;

update public.marketing_aanbevelingen set uitvoering='automatisch',
uitvoer_plan=$$• Biedstrategie van "Tapijten Afspraken Showroom - Warketeer" van "Conversies maximaliseren" naar "Klikken maximaliseren" met een maximaal bod per klik van €1,60.
Terug naar bieden op conversies gaat alleen na een aparte goedkeuring.$$,
handmatig_deel=null where id=30;

update public.marketing_aanbevelingen set uitvoering='automatisch',
uitvoer_plan=$$Deze zoekwoorden pauzeren (niet verwijderen; wat al gepauzeerd is wordt overgeslagen):
• Tapijten Afspraken Showroom: scandinavische vloerkleden, scandinavisch tapijt, brokking vloerkleden, klassieke tapijten, handgeweven tapijten, luxe karpetten.
• "wol vloerkleed" alleen als "wollen vloerkleed" actief is, en "tapijten showroom afspraak" alleen als "vloerkleden showroom" en "vloerkleden maastricht" actief zijn.
• Tapijten Reinigen & Reparatie: vloerbedekking reinigen, tapijt reinigen met stoomreiniger, trapbekleding schoonmaken, vloerkleed schoonmaken, tapijt schoonmaken, tapijt herstellen.$$,
handmatig_deel=$$"tapijt reinigen aan huis" blijft aan tot Koreman zegt of er aan huis gereinigd wordt.$$ where id=33;

update public.marketing_aanbevelingen set handmatig_deel=$$Hier zijn eerst nieuwe advertentieteksten en een keuze over de indeling nodig. Het pauzeren van de kopie-advertenties is op 8 december afgewezen.$$ where id=35;

update public.marketing_aanbevelingen set uitvoering='deels',
uitvoer_plan=$$Op de campagnes Tapijten Afspraken Showroom, Tapijten Reinigen & Reparatie en Branding KEC toevoegen:
• Highlights: Sinds 1960, Showroom in Maastricht, Handgeknoopt, Maatwerk mogelijk, Persoonlijk advies.
• Gestructureerde fragmenten: "Typen": Perzisch, Ziegler, Design, Hoogpolig, Zijde; "Service catalog": Reiniging, Reparatie, Maatwerk.
Bestaande extensies blijven staan.$$,
handmatig_deel=$$Telefoonnummer met openingstijden en de koppeling met het Google Bedrijfsprofiel: Warketeer. "Eigen atelier", "Gratis parkeren" en "Levering NL en BE" alleen als Koreman bevestigt dat het klopt.$$ where id=36;
