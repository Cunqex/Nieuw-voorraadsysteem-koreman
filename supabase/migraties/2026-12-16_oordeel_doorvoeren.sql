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
