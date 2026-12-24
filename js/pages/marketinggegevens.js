// Alle gegevens (#/marketing/gegevens): elke marketingtabel op één plek, met zoeken, bladeren en downloaden.
// Leest alleen. Zo is ook te vinden wat op de andere pagina's is samengevat of ingekort.
import { sb, esc, num, datum, $, $$, toast, setTitle } from '../ui.js?v=20261224140417';
import { kop, laadFouten, leeg, popBlok, toonPop } from './marketing.js?v=20261224140417';

// [tabel, naam, uitleg, kolommen in de lijst, zoeken in, sorteren op, aflopend]
const SETS = [
  ['Google Ads', [
    ['marketing_ads_zoektermen_90d', 'Zoektermen', 'Wat mensen echt intypten, laatste 90 dagen', ['zoekterm', 'campagne', 'klikken', 'kosten', 'categorie'], ['zoekterm', 'campagne', 'zoekwoord'], 'kosten', true],
    ['marketing_ads_zoekwoorden_stand', 'Zoekwoorden, aan en uit', 'Alle zoekwoorden in het account', ['zoekwoord', 'campagne', 'status', 'klikken_90d', 'kosten_90d'], ['zoekwoord', 'campagne', 'groep'], 'kosten_90d', true],
    ['marketing_ads_uitsluitingen_stand', 'Uitgesloten woorden', 'Waarop de advertenties niet verschijnen', ['woord', 'campagne', 'niveau', 'match'], ['woord', 'campagne', 'groep'], 'woord'],
    ['marketing_ads_campagnes', 'Campagnes per week', 'Kosten, klikken en aanvragen per periode', ['campagne', 'periode_start', 'periode_eind', 'kosten', 'klikken', 'echte_leads'], ['campagne'], 'periode_eind', true],
    ['marketing_ads_wijzigingen', 'Wijzigingen', 'Logboek van alles wat is voorgesteld en aangepast', ['nr', 'onderwerp', 'status', 'uitgevoerd_op'], ['onderwerp', 'wat', 'status'], 'volgorde', true],
    ['marketing_zoekwoord_oordeel', 'Oordeel per zoekwoord', 'Goed, verbeteren, vervangen of stoppen', ['zoekwoord', 'campagne', 'oordeel', 'kosten_90d'], ['zoekwoord', 'campagne', 'oordeel'], 'volgorde'],
    ['marketing_ads_bevindingen', 'Punten uit het oordeel', 'Vervangingen, nieuwe woorden, uitsluitingen, advertenties', ['soort', 'data', 'bijgewerkt'], ['soort'], 'soort']]],
  ['Website en Google', [
    ['marketing_search_console', 'Gratis zoekresultaten', 'Klikken en posities uit Search Console', ['sleutel', 'soort', 'periode', 'klikken', 'vertoningen', 'positie'], ['sleutel', 'periode', 'soort'], 'klikken', true],
    ['marketing_historie', 'Weekcijfers', 'De cijfers die elke week worden bewaard', ['metriek', 'week', 'waarde', 'bron'], ['metriek', 'bron'], 'week', true, (q) => q.not('metriek', 'like', 'webshop_%')],
    ['marketing_dagcijfers', 'Dagcijfers', 'Wat het marketingteam per dag vastlegt', ['datum', 'metriek', 'sleutel', 'waarde', 'bron'], ['metriek', 'sleutel', 'bron'], 'datum', true, (q) => q.neq('bron', 'shopify')]]],
  ['Concurrenten', [
    ['marketing_concurrenten', 'Concurrenten', 'Top 10, reserves en afgewezen', ['naam', 'website', 'rang', 'status', 'verkeer_nl'], ['naam', 'website'], 'rang'],
    ['marketing_profielen', 'Profielen', 'Sterk, zwak en positie per concurrent', ['domein', 'samenvatting', 'bijgewerkt_op'], ['domein', 'samenvatting'], 'domein'],
    ['marketing_zoekwoorden', 'Hun zoekwoorden', 'Posities per website, schatting van Semrush', ['zoekwoord', 'domein', 'soort', 'positie', 'zoekvolume'], ['zoekwoord', 'domein'], 'zoekvolume', true],
    ['marketing_paginas', "Hun sterkste pagina's", 'Schatting van Semrush', ['url', 'domein', 'aantal_zoekwoorden', 'verkeer'], ['url', 'domein'], 'verkeer', true],
    ['marketing_advertenties', 'Hun advertenties', 'Steekproef van Semrush', ['titel', 'domein', 'regio'], ['titel', 'beschrijving', 'domein'], 'domein']]],
  ['Voorstellen en aanvragen', [
    ['marketing_aanbevelingen', 'Aanbevelingen', 'Open, goedgekeurd, uitgevoerd en afgewezen', ['titel', 'status', 'impact', 'status_op'], ['titel', 'wat', 'waarom'], 'id', true],
    ['marketing_herkeuringen', 'Dagelijks nagekeken', 'Klopt elk advies nog? Met reden, bewijs en de oude tekst', ['soort', 'uitslag', 'reden', 'op'], ['reden', 'bewijs', 'uitslag', 'soort'], 'id', true],
    ['marketing_invoer', 'Uw antwoorden en bestanden', 'Wat u bij een aanbeveling instuurde', ['soort', 'bestandsnaam', 'tekst', 'op', 'verwerkt_op'], ['bestandsnaam', 'tekst'], 'op', true, null, 'id, aanbeveling_id, soort, bestandsnaam, tekst, door, op, verwerkt_op'],
    ['marketing_aanvragen', 'Aanvragen van klanten', 'Zonder namen of adressen', ['datum', 'traject', 'herkomst', 'fase', 'land'], ['traject', 'herkomst', 'fase'], 'datum', true],
    ['marketing_effecten', 'Gemeten opbrengst', 'Kosten voor en na een wijziging', ['naam', 'status', 'uitgevoerd_op', 'gerealiseerd_eur'], ['naam'], 'id']]],
  ['Marketingteam en verslagen', [
    ['marketing_runs', 'Dagelijkse berichten', 'Elk bericht sinds de start', ['datum', 'status', 'conclusie'], ['conclusie', 'rapport_md'], 'id', true],
    ['marketing_bevindingen', 'Alles wat de agents zagen', 'Ook wat niet in het bericht kwam', ['titel', 'agent_id', 'ernst', 'besluit', 'op'], ['titel', 'waarneming', 'actie'], 'id', true],
    ['marketing_agent_runs', 'Verslag per agent', 'Per dag wat elke agent deed', ['agent_id', 'status', 'samenvatting', 'klaar_op'], ['samenvatting', 'agent_id'], 'id', true],
    ['marketing_controles', 'Controles', 'Wat er wordt nagekeken en hoe vaak', ['naam', 'frequentie', 'laatste_status', 'laatst_geslaagd'], ['naam', 'vraag'], 'id'],
    ['marketing_controle_uitslagen', 'Uitslagen van controles', 'Per dag, met bewijs', ['controle_id', 'status', 'bewijs', 'op'], ['controle_id', 'bewijs'], 'id', true],
    ['marketing_incidenten', 'Meldingen', 'Open en hersteld', ['titel', 'ernst', 'status', 'eerste_op', 'hersteld_op'], ['titel', 'uitleg'], 'id', true],
    ['marketing_agent_geheugen', 'Geheugen van de agents', 'Wat ze onthouden', ['agent_id', 'inhoud', 'bijgewerkt_op'], ['inhoud', 'sleutel'], 'id', true],
    ['marketing_agents', 'De agents', 'Opdracht per agent', ['id', 'naam', 'rol'], ['naam', 'rol'], 'id'],
    ['marketing_brondata', 'Opgehaalde bronnen', 'Wat wanneer is opgehaald', ['bron', 'rapport', 'status', 'rijen', 'opgehaald_op'], ['bron', 'rapport'], 'id', true],
    ['marketing_rapporten', 'Weekverslagen', 'Alle verslagen', ['titel', 'soort', 'aangemaakt_op'], ['titel', 'inhoud_md'], 'id', true],
    ['marketing_google_ads_ruw', 'Google Ads, ruwe export', 'Oorspronkelijke bestanden', ['rapport', 'periode', 'opgehaald_op'], ['rapport', 'periode'], 'id', true],
    ['marketing_semrush_ruw', 'Semrush, ruwe export', 'Oorspronkelijke bestanden', ['rapport', 'doel', 'regio', 'opgehaald_op'], ['rapport', 'doel'], 'id', true]]],
].map(([groep, l]) => [groep, l.map(([tabel, naam, uitleg, kolommen, zoekIn, sorteer, af, filter, velden]) => ({ tabel, sleutel: tabel.replace('marketing_', ''), naam, uitleg, kolommen, zoekIn, sorteer, af: !!af, filter, velden: velden || '*' }))]);

const NAAM = { nr: 'Nr', id: 'Nr', zoekterm: 'Zoekterm', klikken_90d: 'Klikken', kosten_90d: 'Kosten', impr: 'Vertoningen', impr_90d: 'Vertoningen', echte_leads: 'Aanvragen', periode_start: 'Van', periode_eind: 'Tot en met', op: 'Op', sleutel: 'Wat', metriek: 'Cijfer', agent_id: 'Agent', controle_id: 'Controle', verkeer_nl: 'Bezoekers', gerealiseerd_eur: 'Opbrengst', data: 'Inhoud', match: 'Soort zoekwoord', qs: 'Kwaliteit', url: 'Pagina', rang: 'Plaats', ctr: 'CTR', cpc: 'Klikprijs' };
const label = (k) => NAAM[k] || k.replace(/_op$/, ' op').replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase());
const WAARDE = { enabled: 'aan', paused: 'gepauzeerd', removed: 'verwijderd' };
const GELD = /^(kosten|kosten_90d|cpc|gerealiseerd_eur|conversiewaarde)$/;
const DAG = /^\d{4}-\d{2}-\d{2}$/; const TIJD = /^\d{4}-\d{2}-\d{2}T/;
const isGetal = (k, v) => typeof v === 'number' && k !== 'id';
function tekst(k, v) {
  if (v === null || v === undefined || v === '') return '–';
  if (typeof v === 'boolean') return v ? 'ja' : 'nee';
  if (typeof v === 'object') return Array.isArray(v) ? v.map((x) => tekst('', x)).join(', ') : Object.entries(v).filter(([, x]) => x !== null && x !== '').map(([a, x]) => `${label(a)}: ${tekst(a, x)}`).join(' · ');
  if (isGetal(k, v)) return GELD.test(k) ? `€ ${v.toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : num(v, 2);
  if (DAG.test(v) || TIJD.test(v)) return datum(v);
  return WAARDE[v] || String(v);
}
const kort = (t, n = 160) => (t.length > n ? `${t.slice(0, n).trimEnd()}…` : t);
const PER = 25;

const vraag = (s, zoek, opties) => {
  let q = sb.from(s.tabel).select(s.velden, opties);
  if (s.filter) q = s.filter(q);
  // Tekens die in het zoekfilter een eigen betekenis hebben, tellen als "maakt niet uit"
  const z = zoek.trim().replace(/[,()"\\%*]/g, '_');
  return z ? q.or(s.zoekIn.map((k) => `${k}.ilike.%${z}%`).join(',')) : q;
};
const ordenen = (s, q) => {
  const r = q.order(s.sorteer, { ascending: !s.af, nullsFirst: false });
  if (s.tabel === 'marketing_dagcijfers') return ['bron', 'metriek', 'dimensie', 'sleutel'].reduce((x, k) => x.order(k), r);
  return s.sorteer === 'id' ? r : r.order('id');
};

export async function renderGegevens(c, _p, query = {}) {
  setTitle('Marketing - Alle gegevens');
  const set = SETS.flatMap(([, l]) => l).find((s) => s.sleutel === query.set);
  if (set) { await toonSet(c, set); return; }
  const tellen = new Map(await Promise.all(SETS.flatMap(([, l]) => l).map(async (s) => {
    const q = sb.from(s.tabel).select('*', { count: 'exact', head: true });
    const { count, error } = await (s.filter ? s.filter(q) : q);
    if (error) laadFouten.add(s.tabel);
    return [s.sleutel, error ? null : count];
  })));
  c.innerHTML = `${kop('Marketing · Alle gegevens')}
    <div class="help">Alles wat voor Marketing wordt bewaard, ook wat op de andere pagina's is samengevat. Kies een onderwerp om te zoeken, te bladeren of te downloaden voor Excel. Webshopverkopen staan er op uw verzoek niet bij; die blijven wel bewaard.</div>
    ${SETS.map(([groep, l]) => `<h2 class="mk-sectie">${groep}</h2><div class="wr-kaarten">${l.map((s) => `<a class="wr-kaart" href="#/marketing/gegevens?set=${s.sleutel}"><h4>${s.naam}</h4><p class="mt-tekst">${s.uitleg}</p><div class="wr-kaart-voet"><span class="small muted">${tellen.get(s.sleutel) === null ? 'niet geladen' : `${num(tellen.get(s.sleutel))} regels`}</span></div></a>`).join('')}</div>`).join('')}`;
}

async function toonSet(c, s) {
  const st = { zoek: '', van: 0 }; let rijen = []; let beurt = 0;
  c.innerHTML = `${kop('Marketing · Alle gegevens', '<a class="btn small" href="#/marketing/gegevens"><i data-lucide="arrow-left"></i> Alle onderwerpen</a>')}
    <h2 class="mk-sectie">${s.naam}</h2><p class="muted">${s.uitleg}. Klik op een regel voor alles wat erbij hoort.</p>
    <div class="toolbar mk-filters"><input type="search" id="g-zoek" placeholder="Zoeken" aria-label="Zoeken in ${s.naam}"><button type="button" class="btn" id="g-csv"><i data-lucide="download"></i> Downloaden voor Excel</button><span class="muted small" id="g-tel" aria-live="polite"></span></div>
    <div id="g-lijst"></div>`;
  const teken = async () => {
    const mijn = ++beurt;
    const { data, count, error } = await ordenen(s, vraag(s, st.zoek, { count: 'exact' })).range(st.van, st.van + PER - 1);
    if (mijn !== beurt) return;
    const vak = $('#g-lijst', c);
    if (error) { $('#g-tel', c).textContent = ''; vak.innerHTML = leeg('Deze gegevens konden niet worden geladen. Er is niets gewist; probeer het opnieuw.', 'alert-triangle'); return; }
    rijen = data || [];
    const totaal = count ?? rijen.length;
    $('#g-tel', c).textContent = totaal ? `${num(st.van + 1)} t/m ${num(st.van + rijen.length)} van ${num(totaal)}` : '';
    const getal = new Set(s.kolommen.filter((k) => rijen.some((r) => isGetal(k, r[k]))));
    vak.innerHTML = rijen.length ? `<div class="card flush"><div class="table-wrap"><table class="list mk-stapel mk-gegevens"><thead><tr>${s.kolommen.map((k) => `<th${getal.has(k) ? ' class="num"' : ''}>${esc(label(k))}</th>`).join('')}</tr></thead>
      <tbody>${rijen.map((r, i) => `<tr data-i="${i}" tabindex="0" role="button">${s.kolommen.map((k) => `<td${getal.has(k) ? ' class="num"' : ''} data-l="${esc(label(k))}">${esc(kort(tekst(k, r[k])))}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>
      ${totaal > PER ? `<div class="toolbar"><button type="button" class="btn" data-ga="-1"${st.van ? '' : ' disabled'}><i data-lucide="chevron-left"></i> Vorige</button><button type="button" class="btn" data-ga="1"${st.van + PER < totaal ? '' : ' disabled'}>Volgende <i data-lucide="chevron-right"></i></button></div>` : ''}`
      : leeg(st.zoek ? 'Niets gevonden met deze zoekterm.' : 'Hier staat nog niets.', 'search');
    $$('[data-ga]', vak).forEach((b) => { b.onclick = () => { st.van += Number(b.dataset.ga) * PER; teken().then(() => c.scrollIntoView()); }; });
    $$('[data-i]', vak).forEach((tr) => {
      const open = () => { const r = rijen[Number(tr.dataset.i)]; toonPop(Object.entries(r).filter(([, v]) => v !== null && v !== '').map(([k, v]) => popBlok(esc(label(k)), `<div class="mk-uitvoer-plan">${esc(tekst(k, v))}</div>`)).join(''), { kop: s.naam }); };
      tr.onclick = open; tr.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };
    });
  };
  let wacht;
  $('#g-zoek', c).oninput = (e) => { clearTimeout(wacht); wacht = setTimeout(() => { st.zoek = e.target.value; st.van = 0; teken(); }, 300); };
  $('#g-csv', c).onclick = async (e) => {
    const knop = e.currentTarget; knop.disabled = true;
    try {
      const alles = [];
      for (;;) {
        const { data, error } = await ordenen(s, vraag(s, st.zoek)).range(alles.length, alles.length + 499);
        if (error) throw error;
        alles.push(...data);
        if (data.length < 500) break;
      }
      if (!alles.length) { toast('Er is niets om te downloaden.', 'error'); return; }
      const cel = (v) => {
        let t = v === null || v === undefined ? '' : typeof v === 'number' ? String(v).replace('.', ',') : typeof v === 'object' ? JSON.stringify(v) : String(v);
        if (typeof v === 'string' && /^[=+\-@\t]/.test(t)) t = `'${t}`;   // Excel mag tekst niet als formule lezen
        return `"${t.replace(/"/g, '""')}"`;
      };
      const kolommen = Object.keys(alles[0]);
      const csv = `\ufeff${[kolommen.map((k) => cel(label(k))), ...alles.map((r) => kolommen.map((k) => cel(r[k])))].map((r) => r.join(';')).join('\r\n')}`;
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `${s.sleutel}.csv`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    } catch (err) { toast(`Downloaden lukte niet: ${err.message}`, 'error'); } finally { knop.disabled = false; }
  };
  await teken();
}
