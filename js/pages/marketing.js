// Marketing: concurrenten, zoekwoorden, advertenties, aanbevelingen, activiteitenplan, historie en rapport.
// De cijfers over concurrenten komen uit Semrush en zijn schattingen; Claude schrijft ze in de tabellen marketing_*.
// De frontend leest alleen; schrijven gebeurt alleen bij het bevestigen van concurrenten en de status van aanbevelingen.
import { sb, check, esc, num, money, datum, $, $$, toast, setTitle, confirmBox, modal } from '../ui.js?v=20261224140417';
import { eigenPlekRegel, laadEigenPlek, laadNagekeken, nagekekenRegel, nagekekenTelling, nietMeerNodig, plekBron, plekVan } from './marketingnagekeken.js?v=20261224140417';
import { accountStand, keur, keurAlternatieven, keurUitsluitingen, losseWoorden, noemtWoord, staatVan } from '../zoekwoordkeuze.js?v=20261224140417';

// Vastgesteld op 23 dec 2026 door Google Ads (op dag van conversie) naast de bedankpagina's in GA4 te leggen.
const AFSPRAKEN_UITLEG = 'Staat er "0 afspraken"? Vanaf <b>23 november 2026</b> betekent dat: Google Ads telde geen afspraak via een advertentie. Van daarvoor is niet zeker of alles werd geteld, dus dan zegt 0 niets.';

const KOREMAN = 'koremanmaastricht.nl';
// Laatste bekende Semrush-cijfers voor Koreman (2 december 2026), zolang er geen weekcijfers in marketing_historie staan.
const KOREMAN_BASIS = { verkeer: 644, zoekwoorden: 837, adverteert: 'ja (Google Ads)', datum: '2 december 2026' };
const SCHAT = '<span class="mk-schat" title="Schatting van Semrush, geen exact cijfer">schatting (Semrush)</span>';

const C_STATUS = { voorgesteld: ['Voorgesteld', 'blue'], bevestigd: ['Bevestigd', 'green'], afgewezen: ['Afgewezen', 'red'] };
const A_STATUS = { open: ['Open', 'orange'], goedgekeurd: ['Goedgekeurd', 'blue'], uitgevoerd: ['Uitgevoerd', 'green'], afgewezen: ['Afgewezen', 'red'] };
const TERMIJN = { quick_win: ['Quick win', 'Deze week'], '30_dagen': ['30 dagen', 'Binnen 30 dagen'], '90_dagen': ['90 dagen', 'Binnen 90 dagen'] };
const REGIO = { nl: 'Nederland', be: 'België', de: 'Duitsland' };
const bdg = (map, k) => { const [t, c] = map[k] || [k || '–', '']; return `<span class="badge ${c}">${esc(t)}</span>`; };
const impactKleur = (v) => (/hoog|groot|high/i.test(v || '') ? 'green' : /laag|klein|low/i.test(v || '') ? '' : 'blue');
export const leeg = (tekst, icoon = 'inbox') => `<div class="card mk-leeg"><i data-lucide="${icoon}"></i><p>${tekst}</p></div>`;
// De naam van de pagina staat al in de tabbladen (marketingindeling.js); hier alleen nog de knoppen en een eigen naam, zoals van een concurrent
export const kop = (titel, extra = '') => (titel.startsWith('Marketing · ') ? (extra ? `<div class="mk-paginaknoppen">${extra}</div>` : '') : `<div class="page-head"><h2>${esc(titel)}</h2><span class="spacer"></span>${extra}</div>`);

// ---------- Data ophalen: een fout geeft een lege lijst en een melding boven de pagina ----------
export const laadFouten = new Set();
export async function veilig(q) {
  try {
    const { data, error } = await q;
    if (error) { console.warn('marketing:', error.message || error); laadFouten.add(error.message || 'fout'); return []; }
    return data || [];
  } catch (e) { console.warn('marketing:', e); laadFouten.add(String(e)); return []; }
}
export async function allesVeilig(maak, max = 20000) {
  const out = [];
  for (let van = 0; van < max; van += 1000) {
    const deel = await veilig(maak().range(van, van + 999));
    out.push(...deel);
    if (deel.length < 1000) break;
  }
  return out;
}
const concurrenten = () => veilig(sb.from('marketing_concurrenten').select('*').order('rang', { nullsFirst: false }).order('verkeer_nl', { ascending: false, nullsFirst: false }));
const topTien = (rows) => rows.filter((r) => r.voorstel === 'top10' && r.status !== 'afgewezen').sort((a, b) => (a.rang ?? 99) - (b.rang ?? 99));

// Een concurrent kan meerdere domeinen hebben ("benuta.nl / benuta.de", "rugvista.nl / .de / .be"): vergelijk op de naam vóór de eerste punt.
const wortel = (d) => String(d || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[./]/)[0];
const wortels = (c) => new Set(String(c?.website || '').split(/[\s/]+/).filter((d) => d.includes('.') && !d.startsWith('.')).map(wortel).filter(Boolean));
function domeinZoeker(lijst) {
  const map = new Map();
  lijst.forEach((c) => wortels(c).forEach((w) => map.set(w, c)));
  return (d) => map.get(wortel(d)) || null;
}
const isKoreman = (d) => wortel(d) === wortel(KOREMAN);

// ---------- Kleine bouwstenen ----------
function posCel(p) {
  if (p === null || p === undefined || p === '') return '<span class="mk-pos mk-p0">–</span>';
  const n = Number(p);
  const k = n <= 3 ? 'mk-p1' : n <= 10 ? 'mk-p2' : n <= 20 ? 'mk-p3' : 'mk-p4';
  return `<span class="mk-pos ${k}">${num(n, Number.isInteger(n) ? 0 : 1)}</span>`;
}
function kv(obj) {
  const e = Object.entries(obj || {}).filter(([, v]) => v !== null && v !== undefined && v !== '' && typeof v !== 'object');
  if (!e.length) return '<p class="muted">Niet beschikbaar.</p>';
  const lbl = (k) => k.replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase());
  const waarde = (v) => (v === true ? 'ja' : v === false ? 'nee' : typeof v === 'number' ? num(v) : esc(v));
  return `<div class="mk-kv">${e.map(([k, v]) => `<div><span>${esc(lbl(k))}</span><b>${waarde(v)}</b></div>`).join('')}</div>`;
}
const linkUrl = (u) => {
  if (!u) return '–';
  const kort = String(u).replace(/^https?:\/\/(www\.)?/, '');
  return /^https?:\/\//.test(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(kort)}</a>` : esc(kort);
};

// Pop-up met het hele verhaal van één kaart. klik(e, sluit) vangt knoppen in de pop-up op.
export function toonPop(inhoud, { kop: kopTekst = '', klik } = {}) {
  const root = document.getElementById('modal-root') || document.body;
  const bron = document.activeElement;
  const bg = document.createElement('div');
  bg.className = 'modal-bg wr-pop-bg';
  bg.innerHTML = `<div class="modal wr-pop mk-pop" tabindex="-1" role="dialog" aria-modal="true" aria-label="${esc(kopTekst)}">
    <div class="wr-pop-balk"><span class="small muted">${esc(kopTekst)}</span><button type="button" class="btn small wr-pop-x" data-sluit aria-label="Sluiten"><i data-lucide="x"></i></button></div>
    <div class="modal-body wr-pop-body">${inhoud}</div></div>`;
  const sluit = () => { document.removeEventListener('keydown', opToets); window.removeEventListener('hashchange', sluit); bg.remove(); document.body.classList.remove('wr-pop-open'); bron?.focus?.(); };
  const opToets = (e) => { if (e.key === 'Escape' && root.lastElementChild === bg) { e.preventDefault(); sluit(); } };
  document.addEventListener('keydown', opToets);
  window.addEventListener('hashchange', sluit);
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) sluit(); });
  bg.addEventListener('click', (e) => { if (e.target.closest('[data-sluit]')) sluit(); else klik?.(e, sluit); });
  root.appendChild(bg);
  document.body.classList.add('wr-pop-open');
  window.lucide?.createIcons();
  bg.querySelector('.wr-pop').focus();
}
export const popBlok = (titel, inhoud) => (inhoud ? `<section class="mk-pop-blok"><span class="mk-lbl">${titel}</span><div>${inhoud}</div></section>` : '');

// Eenvoudige lijngrafiek als inline SVG (geen externe bibliotheek)
function lijnGrafiek(punten, { hoogte = 150, label = (v) => num(v) } = {}) {
  const p = punten.filter((x) => x.y !== null && x.y !== undefined && !Number.isNaN(Number(x.y)));
  if (!p.length) return '<p class="muted">Nog geen waarden.</p>';
  const W = 600; const H = hoogte; const L = 8; const R = 8; const T = 18; const B = 22;
  const ys = p.map((x) => Number(x.y)); let min = Math.min(...ys); let max = Math.max(...ys);
  if (min === max) { min -= 1; max += 1; }
  const x = (i) => (p.length === 1 ? W / 2 : L + (i * (W - L - R)) / (p.length - 1));
  const y = (v) => T + (1 - (v - min) / (max - min)) * (H - T - B);
  const d = p.map((pt, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(Number(pt.y)).toFixed(1)}`).join(' ');
  const vlak = p.length > 1 ? `<path d="${d} L${x(p.length - 1).toFixed(1)},${H - B} L${x(0).toFixed(1)},${H - B} Z" class="mk-g-vlak"/>` : '';
  const laatste = p[p.length - 1];
  return `<svg class="mk-grafiek" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Verloop per week">
    <line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" class="mk-g-as"/>
    ${vlak}<path d="${d}" class="mk-g-lijn" vector-effect="non-scaling-stroke"/>
    ${p.map((pt, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(Number(pt.y)).toFixed(1)}" r="3" class="mk-g-punt" vector-effect="non-scaling-stroke"><title>${esc(pt.x)}: ${esc(label(pt.y))}</title></circle>`).join('')}
  </svg>
  <div class="mk-g-voet"><span>${esc(p[0].x)}</span><span>laatste: <b>${esc(label(laatste.y))}</b></span><span>${esc(laatste.x)}</span></div>`;
}
const weekLabel = (w) => (w ? new Date(w).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: '2-digit' }) : '');
function perMetriek(hist) {
  const g = new Map();
  // Webshopcijfers worden wel bewaard, maar op verzoek van de eigenaar nergens getoond
  hist.filter((h) => !/^webshop_/.test(h.metriek)).forEach((h) => { const k = h.metriek; if (!g.has(k)) g.set(k, []); g.get(k).push(h); });
  g.forEach((l) => l.sort((a, b) => String(a.week).localeCompare(String(b.week))));
  const volg = Object.keys(METRIEK_NAMEN);
  const rang = (k) => { const i = volg.indexOf(k); return i < 0 ? 999 : i; };
  return new Map([...g].sort((a, b) => rang(a[0]) - rang(b[0])));
}
const METRIEK_NAMEN = {
  actieve_gebruikers_totaal: 'Actieve gebruikers, alle landen',
  actieve_gebruikers_nl: 'Actieve gebruikers Nederland',
  actieve_gebruikers_be: 'Actieve gebruikers België',
  actieve_gebruikers_de: 'Actieve gebruikers Duitsland',
  actieve_gebruikers_vs: 'Actieve gebruikers VS (deels automatisch verkeer)',
  organisch_bezoek_alle_landen: 'Bezoek via Google (gratis), alle landen',
  organisch_bezoek_nl_be_de: 'Bezoek via Google (gratis), NL/BE/DE',
  advertentiebezoek_nl_be_de: 'Bezoek via advertenties, NL/BE/DE',
  direct_bezoek_nl_be_de: 'Direct bezoek, NL/BE/DE',
  bezoeken_totaal_alle_landen: 'Alle bezoeken, alle landen (incl. bots)',
};
const metriekNaam = (m) => METRIEK_NAMEN[m] || String(m || '').replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase());

// =====================================================================
// Overzicht (#/marketing/cijfers)
// =====================================================================
export async function renderOverzicht(c) {
  setTitle('Marketing - Overzicht');
  const [conc, camps, aanb, hist] = await Promise.all([
    concurrenten(),
    veilig(sb.from('marketing_ads_campagnes').select('*').order('periode_eind', { ascending: false })),
    veilig(sb.from('marketing_aanbevelingen').select('id, status, termijn, google_ads_wijziging')),
    allesVeilig(() => sb.from('marketing_historie').select('week, bron, metriek, waarde').order('week').order('id')),
  ]);
  const top = topTien(conc);
  const laatstePeriode = camps[0]?.periode_eind;
  const periode = camps.filter((r) => r.periode_eind === laatstePeriode);
  const kosten = periode.reduce((s, r) => s + Number(r.kosten || 0), 0);
  const leadsBekend = periode.some((r) => r.echte_leads !== null && r.echte_leads !== undefined);
  const leads = periode.reduce((s, r) => s + Number(r.echte_leads || 0), 0);
  const open = aanb.filter((a) => a.status === 'open');
  // Echte websitecijfers uit Google Analytics (GA4): som van de laatste 4 weken in marketing_historie.
  const ga = (m) => hist.filter((h) => h.bron === 'ga4' && h.metriek === m).sort((a, b) => String(a.week).localeCompare(String(b.week)));
  const laatste4 = (m) => { const l = ga(m).slice(-4); return l.length ? { som: l.reduce((s, h) => s + Number(h.waarde || 0), 0), van: l[0].week, tot: l[l.length - 1].week } : null; };
  const gaOrg = laatste4('organisch_bezoek_nl_be_de');
  const gaOrgAlle = laatste4('organisch_bezoek_alle_landen');
  const gaTot = laatste4('bezoeken_totaal_alle_landen');
  const gaPeriode = gaOrg ? `weken van ${datum(gaOrg.van)} t/m ${datum(gaOrg.tot)}` : '';
  // Actieve gebruikers per land, zoals Google Analytics ze telt (laatste volle week, maandag t/m zondag).
  const laatsteWk = (m) => { const l = ga(m); return l.length ? l[l.length - 1] : null; };
  const vorigeWk = (m) => { const l = ga(m); return l.length > 1 ? l[l.length - 2] : null; };
  const LANDEN = [['nl', 'Nederland'], ['be', 'België'], ['de', 'Duitsland'], ['vs', 'Verenigde Staten']];
  const auTot = laatsteWk('actieve_gebruikers_totaal');
  const auRijen = LANDEN.map(([k, n]) => ({ k, n, nu: laatsteWk(`actieve_gebruikers_${k}`), voor: vorigeWk(`actieve_gebruikers_${k}`) })).filter((r) => r.nu);
  const auMax = Math.max(1, ...auRijen.map((r) => Number(r.nu.waarde || 0)));
  const landenKaart = auRijen.length ? `<div class="card"><h2>Actieve gebruikers per land <span class="spacer"></span><span class="mk-echt">Google Analytics</span></h2>
      <p class="muted small">Week van ${datum(auRijen[0].nu.week)} (maandag t/m zondag), alle kanalen samen, zoals Google Analytics ze telt${auTot ? `. Alle landen samen: <b>${num(auTot.waarde)}</b>` : ''}.</p>
      <div class="mk-balken">${auRijen.map((r) => { const v = r.voor ? Number(r.nu.waarde) - Number(r.voor.waarde) : null; return `
        <div class="mk-balk">
          <span class="mk-balk-naam">${esc(r.n)}</span>
          <span class="mk-balk-spoor"><span style="width:${Math.max(1.5, (Number(r.nu.waarde || 0) / auMax) * 100).toFixed(1)}%"></span></span>
          <span class="mk-balk-cijfers"><b>${num(r.nu.waarde)}</b> actieve gebruikers${v === null ? '' : ` · <span class="mk-delta ${v > 0 ? 'op' : v < 0 ? 'neer' : ''}">${v > 0 ? '+' : ''}${num(v)} t.o.v. week ervoor</span>`}${r.k === 'vs' ? ' · let op: een groot deel blijft gemiddeld ±1 seconde (waarschijnlijk automatisch verkeer)' : ''}</span>
        </div>`; }).join('')}</div></div>` : '';
  const openAds = open.filter((a) => a.google_ads_wijziging).length;

  const rijen = [{ naam: 'Koreman', verkeer_nl: gaOrgAlle ? gaOrgAlle.som : gaOrg ? gaOrg.som : KOREMAN_BASIS.verkeer, echt: !!(gaOrgAlle || gaOrg), zoekwoorden_nl: KOREMAN_BASIS.zoekwoorden, adverteert: KOREMAN_BASIS.adverteert, wij: true }, ...top];
  const maxV = Math.max(1, ...rijen.map((r) => Number(r.verkeer_nl || 0)));
  const vergelijk = rijen.length > 1 ? rijen.sort((a, b) => Number(b.verkeer_nl || 0) - Number(a.verkeer_nl || 0)).map((r) => `
    <${r.wij ? 'div' : `a href="#/marketing/concurrent/${r.id}"`} class="mk-balk${r.wij ? ' mk-wij' : ''}">
      <span class="mk-balk-naam">${esc(r.naam)}</span>
      <span class="mk-balk-spoor"><span style="width:${Math.max(1.5, (Number(r.verkeer_nl || 0) / maxV) * 100).toFixed(1)}%"></span></span>
      <span class="mk-balk-cijfers"><b>${num(r.verkeer_nl)}</b> bezoekers${r.echt ? ` <span class="mk-echt">Google Analytics, alle landen, laatste 4 weken</span>${gaOrgAlle && gaOrg ? ` · waarvan ${num(gaOrg.som)} uit NL/BE/DE; een groot deel van de rest komt uit de VS en blijft gemiddeld ±1 seconde (mogelijk automatisch verkeer)` : ''} · Semrush schatte ${num(KOREMAN_BASIS.verkeer)}` : ''} · ${num(r.zoekwoorden_nl)} zoekwoorden · adverteert: ${esc(r.adverteert || '–')}</span>
    </${r.wij ? 'div' : 'a'}>`).join('') : '<p class="muted">Nog geen bevestigde top 10.</p>';

  c.innerHTML = `
    ${kop('Marketing · Overzicht')}
    <div class="help">Waar staat Koreman online ten opzichte van de 10 belangrijkste concurrenten, wat kost Google Ads en wat levert het echt op?
      De eigen bezoekers komen uit Google Analytics (echte metingen${gaPeriode ? `, ${esc(gaPeriode)}` : ''}).
      Actieve gebruikers tonen we per land precies zoals Google Analytics ze telt, ook de VS. Let op: een groot deel van het bezoek uit de VS blijft gemiddeld ±1 seconde en is waarschijnlijk automatisch verkeer${gaTot ? `; alle landen samen waren het ${num(gaTot.som)} bezoeken in 4 weken` : ''}.
      De vergelijking met concurrenten gebruikt voor iedereen, ook Koreman, ${SCHAT}, omdat we van concurrenten geen echte cijfers hebben.</div>
    <div class="stats mk-stats">
      <a class="stat" href="#/marketing/historie"><div class="num">${auRijen.find((r) => r.k === 'nl') ? num(auRijen.find((r) => r.k === 'nl').nu.waarde) : '–'}</div><div class="lbl">Actieve gebruikers uit Nederland, vorige week (alle kanalen) · <span class="mk-echt">Google Analytics</span></div></a>
      <a class="stat" href="#/marketing/historie"><div class="num">${auTot ? num(auTot.waarde) : '–'}</div><div class="lbl">Actieve gebruikers alle landen, vorige week (incl. VS) · <span class="mk-echt">Google Analytics</span></div></a>
      <a class="stat" href="#/marketing/historie"><div class="num">${gaOrg ? num(gaOrg.som) : '–'}</div><div class="lbl">Bezoeken via Google (gratis), NL/BE/DE, laatste 4 weken · <span class="mk-echt">echt, Google Analytics</span></div></a>
      <a class="stat" href="#/marketing/advertenties"><div class="num">${periode.length ? money(kosten).replace(',00', '') : '–'}</div><div class="lbl">Google Ads-kosten${laatstePeriode ? ` (${datum(periode[0].periode_start)} t/m ${datum(laatstePeriode)})` : ''}</div></a>
      <a class="stat" href="#/marketing/advertenties"><div class="num">${periode.length && leadsBekend ? num(leads, 1) : '–'}</div><div class="lbl">Echte leads uit Google Ads${periode.length && leadsBekend && leads ? ` · ${money(kosten / leads).replace(',00', '')} per lead` : ''}</div></a>
      <a class="stat" href="#/marketing/aanbevelingen"><div class="num">${open.length}</div><div class="lbl">Open aanbevelingen${openAds ? ` · ${openAds} met Google Ads-wijziging` : ''}</div></a>
    </div>
    ${landenKaart}
    <div class="card"><h2>Koreman tegenover de top 10 <span class="spacer"></span>${SCHAT}</h2>
      <p class="muted small">Gratis bezoekers per maand via Google. Voor Koreman is dat het echte getal uit Google Analytics (kanaal "Organic Search", alle landen, laatste 4 weken). Van concurrenten bestaan alleen schattingen van Semrush voor Google in Nederland; die zitten vaak ernaast, net als bij Koreman, dus zie de vergelijking als richting, niet als exact. Klik op een concurrent voor het profiel.</p>
      <div class="mk-balken">${vergelijk}</div></div>`;
}

// =====================================================================
// Concurrenten (#/marketing/concurrenten) — top 10 bevestigen of afwijzen
// =====================================================================
export async function renderConcurrenten(c) {
  setTitle('Marketing - Concurrenten');
  const [rows, prof] = await Promise.all([
    veilig(sb.from('marketing_concurrenten').select('*').order('voorstel', { ascending: false }).order('rang', { nullsFirst: false }).order('verkeer_nl', { ascending: false, nullsFirst: false })),
    veilig(sb.from('marketing_profielen').select('concurrent_id')),
  ]);
  const metProfiel = new Set(prof.map((p) => p.concurrent_id));
  const top = rows.filter((r) => r.voorstel === 'top10');
  const res = rows.filter((r) => r.voorstel === 'reserve');
  const bevestigd = rows.filter((r) => r.status === 'bevestigd').length;

  const rij = (r) => `<div class="mk-rij${r.status === 'afgewezen' ? ' mk-af' : ''}" data-id="${r.id}">
      <div class="mk-kop">
        <div class="mk-naam">${r.rang ? `${r.rang}. ` : ''}${esc(r.naam)}
          ${r.genoemd_door_koreman ? '<span class="badge orange" title="Door Koreman zelf genoemd">eigen keuze</span>' : ''} ${bdg(C_STATUS, r.status)}</div>
        <div class="muted">${r.website ? esc(r.website) : 'website onbekend'} · ${esc(r.markten || '')} · ${esc(r.type_bedrijf || '')}</div>
      </div>
      <div class="mk-cijfers">
        <span><b>${num(r.verkeer_nl)}</b> bezoekers/mnd</span>
        <span><b>${num(r.zoekwoorden_nl)}</b> zoekwoorden</span>
        <span><b>${num(r.overlap_nl)}</b> overlap</span>
        <span>Adverteert: <b>${esc(r.adverteert || '–')}</b></span>
      </div>
      ${r.reden || r.opmerking ? `<div class="muted">${esc([r.reden, r.opmerking].filter(Boolean).join(' · '))}</div>` : ''}
      <div class="mk-knoppen">
        ${metProfiel.has(r.id) ? `<a class="btn small primary" href="#/marketing/concurrent/${r.id}"><i data-lucide="file-search"></i> Profiel</a>` : ''}
        <button class="btn small ok" data-act="bevestigd"><i data-lucide="check"></i> Bevestigen</button>
        <button class="btn small" data-act="afgewezen"><i data-lucide="x"></i> Afwijzen</button>
        ${r.voorstel === 'reserve' ? '<button class="btn small" data-act="naar-top"><i data-lucide="arrow-up"></i> Naar top 10</button>' : '<button class="btn small" data-act="naar-reserve"><i data-lucide="arrow-down"></i> Naar reserve</button>'}
      </div></div>`;
  const tabel = (lijst) => `<div class="card mk-lijst">${lijst.map(rij).join('') || '<p class="muted mk-pad">Geen concurrenten.</p>'}</div>`;

  c.innerHTML = `
    ${kop('Marketing · Concurrenten', rows.length ? '<button class="btn primary" id="alles-ok"><i data-lucide="check-check"></i> Top 10 bevestigen</button>' : '')}
    <div class="help">Onze 10 belangrijkste online concurrenten. Bevestig of wijs af per concurrent, of schuif er een van de reservelijst naar de top 10. Klik op <b>Profiel</b> voor de analyse per concurrent.<br>
      <b>Let op:</b> bezoekers, zoekwoorden en advertenties zijn ${SCHAT}, geen exacte cijfers.
      "Overlap" is het aantal zoekwoorden waarop zowel Koreman als de concurrent in Google staat. Het soort bedrijf is een eerste inschatting.</div>
    <div class="stats mk-stats">
      <div class="stat"><div class="num">${num(KOREMAN_BASIS.verkeer)}</div><div class="lbl">Koreman: bezoekers/mnd via Google NL ${SCHAT}</div></div>
      <div class="stat"><div class="num">${num(KOREMAN_BASIS.zoekwoorden)}</div><div class="lbl">Koreman: zoekwoorden in Google NL ${SCHAT}</div></div>
      <div class="stat"><div class="num">${bevestigd} / 10</div><div class="lbl">Concurrenten bevestigd</div></div>
    </div>
    ${rows.length ? `<h2 class="mk-sectie">Top 10 (${top.length})</h2>${tabel(top)}
    <h2 class="mk-sectie">Reservelijst (${res.length})</h2>${tabel(res)}` : leeg('Er zijn nog geen concurrenten voorgesteld.', 'target')}`;

  const zet = async (id, velden) => {
    check(await sb.from('marketing_concurrenten').update({ ...velden, bijgewerkt_op: new Date().toISOString() }).eq('id', id).select('id'));
  };
  $$('button[data-act]', c).forEach((b) => {
    b.onclick = async () => {
      const id = Number(b.closest('[data-id]').dataset.id);
      const act = b.dataset.act;
      if (act === 'naar-top') await zet(id, { voorstel: 'top10' });
      else if (act === 'naar-reserve') await zet(id, { voorstel: 'reserve', rang: null });
      else await zet(id, { status: act });
      renderConcurrenten(c);
    };
  });
  const knop = $('#alles-ok', c);
  if (knop) knop.onclick = async () => {
    const open = top.filter((r) => r.status === 'voorgesteld');
    if (!open.length) { toast('Alle concurrenten in de top 10 zijn al bevestigd of afgewezen.'); return; }
    if (!(await confirmBox(`De ${open.length} voorgestelde concurrenten in de top 10 bevestigen?`, 'Bevestigen'))) return;
    for (const r of open) await zet(r.id, { status: 'bevestigd' });
    toast('Top 10 bevestigd.', 'ok');
    renderConcurrenten(c);
  };
}

// =====================================================================
// Profiel van één concurrent (#/marketing/concurrent/:id)
// =====================================================================
export async function renderProfiel(c, [idTxt]) {
  const id = Number(idTxt);
  const terug = '<a class="btn small" href="#/marketing/concurrenten"><i data-lucide="arrow-left"></i> Concurrenten</a>';
  const [conc] = await veilig(sb.from('marketing_concurrenten').select('*').eq('id', id));
  if (!conc) { c.innerHTML = `${kop('Concurrent', terug)}${leeg('Deze concurrent bestaat niet (meer).', 'search-x')}`; return; }
  setTitle(`Marketing - ${conc.naam}`);
  const [[p], alleZw, paginasAlle, advAlle] = await Promise.all([
    veilig(sb.from('marketing_profielen').select('*').eq('concurrent_id', id).limit(1)),
    allesVeilig(() => sb.from('marketing_zoekwoorden').select('domein, regio, soort, zoekwoord, positie, zoekvolume, verkeer_pct, url').order('id')),
    veilig(sb.from('marketing_paginas').select('*').order('verkeer', { ascending: false, nullsFirst: false })),
    veilig(sb.from('marketing_advertenties').select('*').order('id')),
  ]);
  const plekken = await laadEigenPlek();
  const w = wortels(conc);
  const vanHen = (d) => w.has(wortel(d));
  const zw = alleZw.filter((r) => vanHen(r.domein));
  const paginas = paginasAlle.filter((r) => vanHen(r.domein));
  const adv = advAlle.filter((r) => vanHen(r.domein));
  const org = p?.organisch || {}; const bet = p?.betaald || {};

  // Top-zoekwoorden: uit de tabel (organisch, op aandeel verkeer), anders uit het profiel
  let topZw = zw.filter((r) => r.soort === 'organisch').sort((a, b) => Number(b.verkeer_pct || 0) - Number(a.verkeer_pct || 0) || Number(b.zoekvolume || 0) - Number(a.zoekvolume || 0)).slice(0, 20)
    .map((r) => ({ kw: r.zoekwoord, pos: r.positie, vol: r.zoekvolume, regio: r.regio }));
  if (!topZw.length && Array.isArray(org.top_zoekwoorden)) topZw = org.top_zoekwoorden.slice(0, 20);
  const kPos = (kw) => plekVan(plekken, kw)?.positie;

  // Vergelijking: zoekwoorden waar beide in Google staan
  const gezien = new Set();
  const zelfde = zw.filter((r) => r.soort === 'organisch' && kPos(r.zoekwoord) !== undefined && r.positie !== null)
    .sort((a, b) => Number(a.positie) - Number(b.positie)).filter((r) => { const k = `${r.regio}|${r.zoekwoord.toLowerCase()}`; if (gezien.has(k)) return false; gezien.add(k); return true; })
    .sort((a, b) => Number(b.zoekvolume || 0) - Number(a.zoekvolume || 0)).slice(0, 30);

  let topPag = paginas.slice(0, 10).map((r) => ({ url: r.url, verkeer: r.verkeer, zoekwoorden: r.aantal_zoekwoorden }));
  if (!topPag.length && Array.isArray(org.top_paginas)) topPag = org.top_paginas.slice(0, 10);

  const pos = p?.positionering && typeof p.positionering === 'object' ? p.positionering : {};
  const lijst = (l, cls) => (Array.isArray(l) && l.length ? `<ul class="mk-punten ${cls}">${l.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted">Niet beschikbaar.</p>');

  c.innerHTML = `
    ${kop(conc.naam, terug)}
    <div class="mk-profielkop">
      ${bdg(C_STATUS, conc.status)} ${conc.rang ? `<span class="badge">Nr. ${conc.rang} in de top 10</span>` : ''}
      <span class="muted">${esc(conc.website || '')}${conc.markten ? ` · ${esc(conc.markten)}` : ''}${conc.type_bedrijf ? ` · ${esc(conc.type_bedrijf)}` : ''}</span>
    </div>
    <div class="stats mk-stats">
      <div class="stat"><div class="num">${num(org.verkeer ?? conc.verkeer_nl)}</div><div class="lbl">Bezoekers/mnd via Google ${SCHAT}</div></div>
      <div class="stat"><div class="num">${num(conc.zoekwoorden_nl)}</div><div class="lbl">Zoekwoorden in Google NL ${SCHAT}</div></div>
      <div class="stat"><div class="num">${num(conc.overlap_nl)}</div><div class="lbl">Zelfde zoekwoorden als Koreman ${SCHAT}</div></div>
      <div class="stat"><div class="num mk-num-tekst">${bet.adverteert === true ? 'Ja' : bet.adverteert === false ? 'Nee' : esc(conc.adverteert || '–')}</div><div class="lbl">Adverteert in Google</div></div>
    </div>
    ${p ? `
    <div class="card mk-samenvatting"><h2>Samenvatting</h2><p>${esc(p.samenvatting || 'Nog geen samenvatting.')}</p></div>
    <div class="card"><h2>Positionering</h2>${kv(pos)}</div>
    <div class="cols-2">
      <div class="card"><h2><i data-lucide="trending-up"></i> Sterk</h2>${lijst(p.sterk, 'sterk')}</div>
      <div class="card"><h2><i data-lucide="trending-down"></i> Zwak</h2>${lijst(p.zwak, 'zwak')}</div>
    </div>` : leeg('Het profiel van deze concurrent is nog niet gemaakt.', 'file-search')}
    <div class="cols-2">
      <div class="card"><h2>Top-zoekwoorden <span class="spacer"></span>${SCHAT}</h2>
        <p class="muted small">Koreman: echt gemeten gemiddelde (${plekBron(plekken)}). Zij: schatting van Semrush.</p>
        ${topZw.length ? `<div class="table-wrap"><table class="list mk-compact"><thead><tr><th>Zoekwoord</th><th class="num">Zij</th><th class="num">Koreman</th><th class="num">Volume</th></tr></thead><tbody>
          ${topZw.map((r) => `<tr><td>${esc(r.kw)}${r.regio && r.regio !== 'nl' ? ` <span class="badge">${esc(r.regio.toUpperCase())}</span>` : ''}</td><td class="num">${posCel(r.pos)}</td><td class="num">${posCel(kPos(r.kw))}</td><td class="num">${num(r.vol)}</td></tr>`).join('')}
        </tbody></table></div>` : '<p class="muted">Nog geen zoekwoorden ingelezen.</p>'}</div>
      <div class="card"><h2>Beste pagina's <span class="spacer"></span>${SCHAT}</h2>
        ${topPag.length ? `<div class="table-wrap"><table class="list mk-compact"><thead><tr><th>Pagina</th><th class="num">Bezoekers</th><th class="num">Zoekw.</th></tr></thead><tbody>
          ${topPag.map((r) => `<tr><td class="mk-url">${linkUrl(r.url)}</td><td class="num">${num(r.verkeer == null ? null : Math.round(r.verkeer))}</td><td class="num">${num(r.zoekwoorden)}</td></tr>`).join('')}
        </tbody></table></div>` : '<p class="muted">Nog geen pagina\'s ingelezen.</p>'}</div>
    </div>
    <div class="card"><h2>Vergelijking met Koreman <span class="spacer"></span>${SCHAT}</h2>
      ${zelfde.length ? `<p class="muted small">Zoekwoorden waarop beide in Google staan, op zoekvolume. Koreman is het echt gemeten gemiddelde (${plekBron(plekken)}), zij een schatting van Semrush. Groen = top 3, blauw = top 10, oranje = top 20.</p>
        <div class="mk-vs">${zelfde.map((r) => { const k = Number(kPos(r.zoekwoord)); const z = Number(r.positie); return `
          <div class="mk-vs-rij"><span class="mk-vs-kw">${esc(r.zoekwoord)} <span class="muted small">${num(r.zoekvolume)}/mnd</span></span>
            <span>Koreman ${posCel(k)}</span><span>${esc(conc.naam.length <= 14 ? conc.naam : conc.naam.split(' ')[0])} ${posCel(z)}</span>
            <span class="badge ${k < z ? 'green' : k > z ? 'red' : ''}">${k < z ? 'wij voor' : k > z ? 'zij voor' : 'gelijk'}</span></div>`; }).join('')}</div>`
        : `<p class="muted">${plekken.size ? 'Koreman en deze concurrent staan (in de ingelezen gegevens) nog niet op dezelfde zoekwoorden.' : 'De posities van Koreman zelf zijn nog niet ingelezen. Zodra dat gebeurd is, ziet u hier de zoekwoorden naast elkaar.'}</p>`}</div>
    <div class="card"><h2>Advertenties in Google <span class="spacer"></span>${SCHAT}</h2>
      ${adv.length ? `<div class="mk-advs">${adv.map(advKaart).join('')}</div>` : `<p class="muted">${bet.adverteert === false ? 'Deze concurrent adverteert niet in Google (volgens Semrush).' : 'Geen advertenties gevonden.'}</p>`}
      ${Object.keys(bet).some((k) => k !== 'adverteert') ? `<div class="mk-sub">${kv(Object.fromEntries(Object.entries(bet).filter(([k]) => k !== 'adverteert')))}</div>` : ''}</div>
    ${p ? `<div class="card"><h2>Overig</h2><div class="mk-kv"><div><span>Zichtbaarheid in AI-antwoorden</span><b>${esc(p.ai_zichtbaarheid || 'Niet beschikbaar')}</b></div>
      ${org.verkeer_opmerking ? `<div><span>Over het verkeer</span><b>${esc(org.verkeer_opmerking)}</b></div>` : ''}
      <div><span>Bijgewerkt</span><b>${datum(p.bijgewerkt_op)}</b></div></div>
      ${Array.isArray(p.bronnen) && p.bronnen.length ? `<p class="muted small mk-bronnen">Bronnen: ${p.bronnen.map(esc).join(' · ')}</p>` : ''}</div>` : ''}`;
}

const advKaart = (a) => `<div class="mk-adv">
  <div class="mk-adv-url">${a.regio ? `<span class="badge">${esc(String(a.regio).toUpperCase())}</span>` : ''} ${esc(String(a.zichtbare_url || a.landingspagina || a.domein || '').replace(/^https?:\/\/(www\.)?/, ''))}</div>
  <div class="mk-adv-titel">${esc(a.titel || '(zonder titel)')}</div>
  ${a.beschrijving ? `<div class="mk-adv-tekst">${esc(a.beschrijving)}</div>` : ''}
  <div class="muted small">${a.landingspagina ? `Landingspagina: ${linkUrl(a.landingspagina)}` : ''}${a.aantal_zoekwoorden ? ` · ${num(a.aantal_zoekwoorden)} zoekwoord${a.aantal_zoekwoorden === 1 ? '' : 'en'}` : ''}</div>
</div>`;

// =====================================================================
// Zoekwoorden: gap-matrix (#/marketing/zoekwoorden)
// =====================================================================
const kortNaam = (t) => (t.naam.length <= 17 ? t.naam : t.naam.split(' ')[0]);
const zwFilter = { regio: '', q: '', kansen: false, koreman: false, soort: 'organisch', minVol: '' };
export async function renderZoekwoorden(c) {
  setTitle('Marketing - Zoekwoorden');
  c.innerHTML = `${kop('Marketing · Zoekwoorden')}<p class="muted">Zoekwoorden laden…</p>`;
  const [conc, rows] = await Promise.all([
    concurrenten(),
    allesVeilig(() => sb.from('marketing_zoekwoorden').select('domein, regio, soort, zoekwoord, positie, zoekvolume, cpc, url, bron').order('id')),
  ]);
  const plekken = await laadEigenPlek();
  const top = topTien(conc);
  const vind = domeinZoeker(top);
  const regios = [...new Set(rows.map((r) => r.regio).filter(Boolean))].sort();

  c.innerHTML = `
    ${kop('Marketing · Zoekwoorden', '<a class="btn small" href="#/marketing/oordeel"><i data-lucide="scale"></i> Oordeel per Ads-zoekwoord</a>')}
    <div class="help">Per zoekwoord: de positie van Koreman in Google naast die van elke concurrent uit de top 10. <b>Koreman</b> is echt gemeten: het gemiddelde uit ${plekBron(plekken)}, alle landen samen. De concurrenten en de zoekvolumes zijn een ${SCHAT}.
      <b>Kansen</b> zijn zoekwoorden waar Koreman niet in de top 20 staat of helemaal niet gevonden wordt.
      ${plekken.size ? '' : '<br><b>Let op:</b> de posities van Koreman zelf zijn nog niet ingelezen; daarom staat Koreman nu overal op "–".'}</div>
    ${rows.length ? `
    <div class="toolbar mk-filters">
      <div class="segmented" id="f-soort">${[['organisch', 'Organisch'], ['betaald', 'Betaald']].map(([k, l]) => `<button type="button" class="btn${zwFilter.soort === k ? ' primary' : ''}" data-v="${k}">${l}</button>`).join('')}</div>
      <div class="segmented" id="f-regio"><button type="button" class="btn${!zwFilter.regio ? ' primary' : ''}" data-v="">Alle regio's</button>${regios.map((r) => `<button type="button" class="btn${zwFilter.regio === r ? ' primary' : ''}" data-v="${esc(r)}">${esc(r.toUpperCase())}</button>`).join('')}</div>
      <input type="search" id="f-q" placeholder="Zoek zoekwoord…" value="${esc(zwFilter.q)}" aria-label="Zoek zoekwoord">
      <label class="mk-minvol">Min. volume <input type="number" id="f-vol" min="0" step="10" value="${esc(zwFilter.minVol)}" inputmode="numeric"></label>
      <label class="check"><input type="checkbox" id="f-kor"${zwFilter.koreman ? ' checked' : ''}> Alleen waar Koreman gevonden wordt</label>
      <label class="check"><input type="checkbox" id="f-kans"${zwFilter.kansen ? ' checked' : ''}> Alleen kansen</label>
    </div>
    <div class="mk-legenda"><span>${posCel(1)} top 3</span><span>${posCel(7)} top 10</span><span>${posCel(15)} top 20</span><span>${posCel(35)} lager</span><span>${posCel(null)} niet gevonden</span></div>
    <div id="matrix"></div>` : leeg('Er zijn nog geen zoekwoorden ingelezen.', 'search')}`;
  if (!rows.length) return;

  const teken = (meer = 300) => {
    const f = zwFilter; const q = f.q.trim().toLowerCase(); const minVol = Number(f.minVol || 0);
    const g = new Map();
    rows.forEach((r) => {
      if (r.soort !== f.soort && r.domein !== '(markt)') return;
      if (f.regio && r.regio !== f.regio) return;
      if (q && !r.zoekwoord.toLowerCase().includes(q)) return;
      const k = `${r.regio}|${r.zoekwoord.toLowerCase()}`;
      let o = g.get(k);
      if (!o) { o = { zoekwoord: r.zoekwoord, regio: r.regio, vol: null, kor: null, korAds: null, pos: {}, eigen: false }; if (f.soort === 'organisch') o.kor = plekVan(plekken, r.zoekwoord)?.positie ?? null; g.set(k, o); }
      if (r.zoekvolume !== null && (o.vol === null || r.zoekvolume > o.vol)) o.vol = r.zoekvolume;
      if (r.domein === '(markt)') return;
      o.eigen = true;
      const p = r.positie === null ? null : Number(r.positie);
      if (isKoreman(r.domein)) { if (r.bron === 'google_ads') { o.korAds = r; } return; }
      const cc = vind(r.domein); if (!cc) return;
      if (p !== null && (o.pos[cc.id] === undefined || p < o.pos[cc.id])) o.pos[cc.id] = p;
    });
    let lijst = [...g.values()].filter((o) => (f.soort === 'organisch' || o.eigen) && Number(o.vol || 0) >= minVol);
    if (f.koreman) lijst = lijst.filter((o) => o.kor !== null || o.korAds);
    if (f.kansen) lijst = lijst.filter((o) => !o.korAds && (o.kor === null || o.kor > 20));
    const korAantal = [...g.values()].filter((o) => o.kor !== null || o.korAds).length;
    const korTop10 = [...g.values()].filter((o) => o.kor !== null && o.kor <= 10).length;
    lijst.sort((a, b) => Number(b.vol || 0) - Number(a.vol || 0) || a.zoekwoord.localeCompare(b.zoekwoord));
    const toon = lijst.slice(0, meer);
    $('#matrix', c).innerHTML = lijst.length ? `
      <p class="muted small">${f.soort === 'betaald'
        ? `Koreman adverteert (binnen deze filters) op <b>${num(korAantal)}</b> zoekwoorden. Bij Koreman staan de echte cijfers uit Google Ads (laatste 90 dagen, gemiddelde klikprijs; ga met de muis op het bedrag staan voor klikken en kosten). Bij concurrenten zijn het ${SCHAT}.`
        : `Koreman wordt (binnen deze filters) gevonden op <b>${num(korAantal)}</b> zoekwoorden, waarvan <b>${num(korTop10)}</b> in de top 10.`} Vink "Alleen waar Koreman gevonden wordt" aan om alleen die te zien.</p>
      <p class="muted small">${num(lijst.length)} zoekwoorden${lijst.length > toon.length ? `, de ${num(toon.length)} met het meeste zoekvolume getoond` : ''}. Klik op een naam voor het profiel van die concurrent.</p>
      <div class="card flush mk-vast"><div class="table-wrap"><table class="list mk-matrix"><thead><tr>
        <th>Zoekwoord</th><th class="num">Volume</th><th class="num mk-kor">Koreman</th>
        ${top.map((t) => `<th class="num" title="${esc(t.naam)}"><a href="#/marketing/concurrent/${t.id}">${esc(kortNaam(t))}</a></th>`).join('')}
      </tr></thead><tbody>
        ${toon.map((o) => `<tr><td>${esc(o.zoekwoord)}${!zwFilter.regio ? ` <span class="mk-regio">${esc(String(o.regio || '').toUpperCase())}</span>` : ''}</td>
          <td class="num" data-l="Volume">${num(o.vol)}</td><td class="num mk-kor" data-l="Koreman">${o.korAds ? `<span class="mk-pos mk-p2" title="${esc(o.korAds.url || '')}">${o.korAds.cpc !== null && o.korAds.cpc !== undefined ? money(o.korAds.cpc) : 'ja'}</span>` : posCel(o.kor)}</td>
          ${top.map((t) => `<td class="num${o.pos[t.id] === undefined ? ' mk-niet' : ''}" data-l="${esc(kortNaam(t))}">${posCel(o.pos[t.id])}</td>`).join('')}</tr>`).join('')}
      </tbody></table></div></div>
      ${lijst.length > toon.length ? '<p class="mk-meer"><button class="btn" id="meer">Meer tonen</button></p>' : ''}`
      : leeg('Geen zoekwoorden met deze filters.', 'search-x');
    const m = $('#meer', c); if (m) m.onclick = () => teken(meer + 300);
  };
  const seg = (id, key) => $$(`#${id} .btn`, c).forEach((b) => { b.onclick = () => { zwFilter[key] = b.dataset.v; $$(`#${id} .btn`, c).forEach((x) => x.classList.toggle('primary', x === b)); teken(); }; });
  seg('f-soort', 'soort'); seg('f-regio', 'regio');
  let t;
  $('#f-q', c).oninput = (e) => { zwFilter.q = e.target.value; clearTimeout(t); t = setTimeout(() => teken(), 200); };
  $('#f-vol', c).oninput = (e) => { zwFilter.minVol = e.target.value; clearTimeout(t); t = setTimeout(() => teken(), 250); };
  $('#f-kans', c).onchange = (e) => { zwFilter.kansen = e.target.checked; teken(); };
  $('#f-kor', c).onchange = (e) => { zwFilter.koreman = e.target.checked; teken(); };
  teken();
}

// =====================================================================
// Advertenties (#/marketing/advertenties)
// =====================================================================
// Webshopverkopen horen niet in het dashboard: dat deel van een opmerking (gescheiden door ;) laten we weg
const zonderWebshop = (t) => String(t || '').split(';').map((d) => d.trim()).filter((d) => d && !/aankoop|aankopen|webshopverkoop|webshopomzet/i.test(d)).join('; ');
export async function renderAdvertenties(c) {
  setTitle('Marketing - Advertenties');
  const camps = await veilig(sb.from('marketing_ads_campagnes').select('*').order('periode_eind', { ascending: false }).order('kosten', { ascending: false, nullsFirst: false }));
  const laatste = camps[0]?.periode_eind;
  const periode = camps.filter((r) => r.periode_eind === laatste);
  const som = (k) => periode.reduce((s, r) => s + Number(r[k] || 0), 0);
  const leadsBekend = periode.some((r) => r.echte_leads !== null && r.echte_leads !== undefined);
  const perLead = (r) => (r.echte_leads ? money(Number(r.kosten || 0) / Number(r.echte_leads)) : '–');
  const ctr = (r) => (Number(r.vertoningen) ? `${num((Number(r.klikken || 0) / Number(r.vertoningen)) * 100, 1)}%` : '–');

  const wij = periode.length ? `
    <div class="stats mk-stats">
      <div class="stat"><div class="num">${money(som('kosten')).replace(',00', '')}</div><div class="lbl">Kosten</div></div>
      <div class="stat"><div class="num">${num(som('klikken'))}</div><div class="lbl">Klikken</div></div>
      <div class="stat"><div class="num">${leadsBekend ? num(som('echte_leads'), 1) : '–'}</div><div class="lbl">Echte leads (afspraken en aanvragen)</div></div>
      <div class="stat"><div class="num">${leadsBekend && som('echte_leads') ? money(som('kosten') / som('echte_leads')).replace(',00', '') : '–'}</div><div class="lbl">Kosten per echte lead</div></div>
    </div>
    <div class="card flush mk-camp-tabel"><div class="table-wrap"><table class="list mk-camp"><thead><tr>
      <th>Campagne</th><th class="num">Kosten</th><th class="num">Klikken</th><th class="num hide-sm">CTR</th><th class="num">Echte leads</th><th class="num">Per lead</th><th class="num hide-sm" title="Volgens Google Ads; onbetrouwbaar">Conversies*</th>
    </tr></thead><tbody>${periode.map((r) => `<tr><td><b>${esc(r.campagne.replace(/ - Warketeer$/, ''))}</b></td><td class="num">${money(r.kosten)}</td><td class="num">${num(r.klikken)}</td>
      <td class="num hide-sm">${ctr(r)}</td><td class="num"><b>${num(r.echte_leads, 1)}</b></td><td class="num">${perLead(r)}</td><td class="num hide-sm muted">${num(r.conversies, 0)}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="mk-camp-kaarten">${periode.map((r) => `<div class="mk-camp-kaart"><b>${esc(r.campagne.replace(/ - Warketeer$/, ''))}</b>
      <div class="mk-kv"><div><span>Kosten</span><b>${money(r.kosten)}</b></div><div><span>Klikken</span><b>${num(r.klikken)}</b></div>
      <div><span>Echte leads</span><b>${num(r.echte_leads, 1)}</b></div><div><span>Per lead</span><b>${perLead(r)}</b></div>
      <div><span>CTR</span><b>${ctr(r)}</b></div><div><span>Conversies*</span><b class="muted">${num(r.conversies, 0)}</b></div></div></div>`).join('')}</div>
    <div class="mk-opm">${periode.map((r) => [r, zonderWebshop(r.opmerking)]).filter(([, o]) => o).map(([r, o]) => `<p><b>${esc(r.campagne.replace(/ - Warketeer$/, ''))}:</b> ${esc(o)}</p>`).join('')}
      <p class="muted small">* "Conversies" volgens Google Ads zijn onbetrouwbaar (een bot-piek op 20 oktober en klikken op een knop telden mee). Kijk naar de echte leads.</p></div>`
    : leeg('De Google Ads-campagnes zijn nog niet ingelezen.', 'megaphone');

  // Per dag bijgehouden door het marketingteam: altijd t/m de laatste volledige dag
  const dagen = await allesVeilig(() => sb.from('marketing_dagcijfers').select('datum, metriek, sleutel, waarde').eq('bron', 'google_ads').eq('dimensie', 'campagne').in('metriek', ['kosten', 'klikken']).order('datum', { ascending: false }).order('sleutel').order('metriek'), 1000);
  const datums = [...new Set(dagen.map((d) => d.datum))].slice(0, 14);
  const telDag = (naam, m, l) => dagen.filter((d) => (!naam || d.sleutel === naam) && d.metriek === m && l.includes(d.datum)).reduce((t, d) => t + Number(d.waarde || 0), 0);
  const [week, ervoor] = [datums.slice(0, 7), datums.slice(7, 14)];
  const namen = [...new Set(dagen.filter((d) => datums.includes(d.datum)).map((d) => d.sleutel))].sort((a, b) => telDag(b, 'kosten', week) - telDag(a, 'kosten', week));
  const rij7 = (naam, label) => `<tr><td>${label}</td><td class="num" data-l="Kosten"><b>${money(telDag(naam, 'kosten', week))}</b></td><td class="num" data-l="Klikken">${num(telDag(naam, 'klikken', week))}</td><td class="num muted" data-l="7 dagen ervoor">${money(telDag(naam, 'kosten', ervoor))}</td></tr>`;
  const blok7 = datums.length === 14 ? `<h2 class="mk-sectie">Laatste 7 dagen <span class="muted small">${datum(week[6])} t/m ${datum(week[0])}, elke dag bijgewerkt</span></h2>
    <div class="card"><div class="table-wrap"><table class="list mk-stapel mk-cijfertabel"><thead><tr><th>Campagne</th><th class="num">Kosten</th><th class="num">Klikken</th><th class="num">7 dagen ervoor</th></tr></thead><tbody>
      ${namen.map((n) => rij7(n, esc(n.replace(/ - (Warketeer|Koreman)$/, '')))).join('')}${rij7('', '<b>Totaal</b>')}</tbody></table></div></div>` : '';

  c.innerHTML = `
    ${kop('Marketing · Campagnes')}
    <div class="help">Onze eigen Google Ads-campagnes met wat ze <b>echt</b> opleverden in de laatste hele week. Eerdere weken staan bij <a href="#/marketing/gegevens?set=ads_campagnes">Alle gegevens</a>.</div>
    ${blok7}
    <h2 class="mk-sectie">Per week${laatste ? ` <span class="muted small">${datum(periode[0].periode_start)} t/m ${datum(laatste)}</span>` : ''}</h2>
    ${wij}`;
}

// Advertenties van concurrenten (#/marketing/concurrentadvertenties)
export async function renderConcurrentAdvertenties(c) {
  setTitle('Marketing - Advertenties van concurrenten');
  const [adv, conc, betaald] = await Promise.all([
    veilig(sb.from('marketing_advertenties').select('*').order('domein').order('id')),
    concurrenten(),
    allesVeilig(() => sb.from('marketing_zoekwoorden').select('domein').eq('soort', 'betaald').order('id')),
  ]);
  const vind = domeinZoeker(conc);
  const groepen = new Map();
  adv.forEach((a) => {
    const cc = vind(a.domein); const k = cc ? `c${cc.id}` : a.domein;
    if (!groepen.has(k)) groepen.set(k, { conc: cc, domein: a.domein, ads: [] });
    groepen.get(k).ads.push(a);
  });
  const betaaldPer = new Map();
  betaald.forEach((r) => { const cc = vind(r.domein); if (cc) betaaldPer.set(cc.id, (betaaldPer.get(cc.id) || 0) + 1); });
  const zonder = topTien(conc).filter((t) => ![...groepen.values()].some((g) => g.conc?.id === t.id));
  const hun = groepen.size ? [...groepen.values()].sort((a, b) => (a.conc?.rang ?? 99) - (b.conc?.rang ?? 99)).map((g) => `
    <details class="card mk-groep" open>
      <summary><b>${esc(g.conc?.naam || g.domein)}</b> <span class="muted small">${g.ads.length} advertentie${g.ads.length === 1 ? '' : 's'}${g.conc && betaaldPer.get(g.conc.id) ? ` · ${num(betaaldPer.get(g.conc.id))} betaalde zoekwoorden in onze gegevens` : ''}</span>
        ${g.conc ? `<a class="btn small mk-ml" href="#/marketing/concurrent/${g.conc.id}">Profiel</a>` : ''}</summary>
      <div class="mk-advs">${g.ads.map(advKaart).join('')}</div>
    </details>`).join('') : leeg('Er zijn nog geen advertenties van concurrenten ingelezen.', 'megaphone');

  c.innerHTML = `
    ${kop('Marketing · Advertenties van concurrenten')}
    <div class="help">Wat de concurrenten adverteren. Dit is ${SCHAT}: een steekproef van wat Semrush in Google zag, niet hun volledige account.</div>
    ${hun}
    ${groepen.size && zonder.length ? `<p class="muted small">Geen advertenties gevonden van: ${zonder.map((z) => esc(z.naam)).join(', ')}.</p>` : ''}`;
}

// =====================================================================
// Aanbevelingen (#/marketing/aanbevelingen)
// =====================================================================
const aFilter = { termijn: '', status: 'open', id: null };
const isAuto = (a) => a.uitvoering === 'automatisch' || a.uitvoering === 'deels';
const UITVOER = {
  wacht: ['Wacht op Claude', 'orange', 'Claude pakt dit zo snel mogelijk op, uiterlijk binnen een uur.'],
  bezig: ['Claude is bezig', 'blue', 'Claude voert dit nu uit.'],
  klaar: ['Uitgevoerd door Claude', 'green', ''],
  deels: ['Deels uitgevoerd', 'orange', ''],
  mislukt: ['Uitvoeren mislukt', 'red', ''],
  overgeslagen: ['Niet uitgevoerd', 'red', ''],
};
// Vraagt de server om Claude direct te starten. Lukt dat niet, dan pakt de uurlijkse taak het op.
async function startUitvoer(id) {
  try { await sb.functions.invoke('marketing-uitvoeren', { body: { id } }); } catch { /* vangnet: uurlijkse taak */ }
}
function uitvoerStand(a) {
  const st = a.uitvoer_status && UITVOER[a.uitvoer_status];
  if (!st) return '';
  return `<div class="mk-uitvoer-stand"><div><span class="badge ${st[1]}">${st[0]}</span>${a.uitvoer_klaar_op ? ` <span class="muted small">${esc(tijdNL(a.uitvoer_klaar_op))}</span>` : ''}</div>${a.uitvoer_resultaat ? `<details class="small mk-klap"><summary>Wat is er gedaan?</summary><div class="mk-uitvoer-plan">${esc(a.uitvoer_resultaat)}</div></details>` : st[2] ? `<div class="muted small">${st[2]}</div>` : ''}</div>`;
}
// Wat er na de klik gebeurt (staat in het uitklapdeel, en nog eens in het bevestigingsscherm)
function uitvoerBlok(a) {
  if (isAuto(a)) {
    return a.uitvoer_plan || a.handmatig_deel ? `<div class="mk-uitvoer">
      ${a.uitvoer_plan ? `<div><span class="mk-lbl">Dit gebeurt na uw klik</span><div class="mk-uitvoer-plan">${esc(a.uitvoer_plan)}</div></div>` : ''}
      ${a.handmatig_deel ? `<div><span class="mk-lbl">Blijft handmatig</span><div>${esc(a.handmatig_deel)}</div></div>` : ''}</div>` : '';
  }
  return `<div class="mk-uitvoer mk-uitvoer-hand"><div><span class="mk-lbl">Met de hand</span><div>${esc(a.handmatig_deel || 'De knop voert dit niet uit. Iemand van Koreman of de websitebouwer doet dit zelf; zet de kaart daarna op Uitgevoerd.')}</div></div></div>`;
}
const uitvoerBadge = (a) => (isAuto(a) ? `<span class="badge blue"><i data-lucide="zap"></i> ${a.uitvoering === 'deels' ? 'Deels automatisch' : 'Automatisch'}</span>` : '<span class="badge"><i data-lucide="hand"></i> Niet automatisch</span>') + (a.google_ads_wijziging ? '<span class="badge orange">Google Ads</span>' : '');
async function invoerLijst() {
  return veilig(sb.from('marketing_invoer').select('id, aanbeveling_id, soort, bestandsnaam, tekst, door, op, verwerkt_op').order('op', { ascending: false }));
}
// Leest een Excel-, CSV- of ZIP-bestand (Search Console-export) in de browser uit, bewaart het origineel en zet de bladen in marketing_invoer.
async function uploadInvoer(id, file, email) {
  if (file.size > 20 * 1024 * 1024) throw new Error(`${file.name} is te groot (max 20 MB).`);
  const X = await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs');
  const bladen = {};
  const leesBoek = (wb, voorvoegsel = '') => { wb.SheetNames.forEach((n) => { bladen[(voorvoegsel + n).slice(0, 80)] = X.utils.sheet_to_json(wb.Sheets[n], { defval: null }).slice(0, 5000); }); };
  const naam = file.name.toLowerCase();
  if (naam.endsWith('.zip')) {
    const JSZip = (await import('https://esm.sh/jszip@3.10.1')).default;
    const zip = await JSZip.loadAsync(file);
    for (const [pad, entry] of Object.entries(zip.files)) {
      if (entry.dir || !/\.(csv|xlsx|xls)$/i.test(pad)) continue;
      const data = pad.toLowerCase().endsWith('.csv') ? await entry.async('string') : await entry.async('arraybuffer');
      const wb = X.read(data, { type: typeof data === 'string' ? 'string' : 'array' });
      const kort = pad.split('/').pop().replace(/\.(csv|xlsx|xls)$/i, '');
      if (wb.SheetNames.length === 1) bladen[kort.slice(0, 80)] = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: null }).slice(0, 5000);
      else leesBoek(wb, `${kort} - `);
    }
  } else if (/\.(xlsx|xls|csv)$/.test(naam)) {
    const buf = await file.arrayBuffer();
    leesBoek(X.read(buf, { type: 'array' }));
  } else throw new Error(`${file.name}: kies een Excel-, CSV- of ZIP-bestand.`);
  if (!Object.keys(bladen).length) throw new Error(`${file.name}: geen tabellen gevonden.`);
  const pad = `marketing/uploads/${Date.now()}-${file.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80)}`;
  check(await sb.storage.from('media').upload(pad, file, { upsert: false, contentType: file.type || 'application/octet-stream' }));
  check(await sb.from('marketing_invoer').insert({ aanbeveling_id: id, soort: 'bestand', bestandsnaam: file.name, opslag_pad: pad, bladen, door: email }));
}
function invoerBlok(a, eerder) {
  if (!a.invoer) return '';
  const lijst = eerder.length ? `<div class="mk-invoer-eerder"><span class="mk-lbl">Al ${a.invoer === 'bestand' ? 'geüpload' : 'ingevuld'}</span>${eerder.map((v) => `<div class="small">${v.soort === 'bestand' ? `<i data-lucide="file-spreadsheet"></i> ${esc(v.bestandsnaam || '')}` : `“${esc((v.tekst || '').slice(0, 300))}”`} <span class="muted">· ${esc(tijdNL(v.op))}${v.verwerkt_op ? ' · verwerkt' : ''}</span></div>`).join('')}</div>` : '';
  if (a.status === 'uitgevoerd' || a.status === 'afgewezen') return lijst ? `<div class="mk-invoer">${lijst}</div>` : '';
  const bezig = ['wacht', 'bezig'].includes(a.uitvoer_status);
  const veld = a.invoer === 'bestand'
    ? `<input type="file" data-bestand multiple accept=".xlsx,.xls,.csv,.zip">`
    : `<textarea data-antw rows="3" placeholder="Uw antwoord"></textarea>`;
  return `<div class="mk-invoer">
    <span class="mk-lbl">${a.invoer === 'bestand' ? 'Wat u moet doen' : 'Uw antwoord nodig'}</span>
    <div class="mk-uitvoer-plan small">${esc(a.invoer_uitleg || '')}</div>
    ${lijst}
    ${bezig ? '' : `${veld}<div><button class="btn small ok" data-verstuur><i data-lucide="${a.invoer === 'bestand' ? 'upload' : 'send'}"></i> ${a.invoer === 'bestand' ? 'Uploaden en laten verwerken' : 'Versturen naar Claude'}</button></div>`}
  </div>`;
}
async function aanbevelingen() {
  return veilig(sb.from('marketing_aanbevelingen').select('*').order('prioriteit', { nullsFirst: false }).order('id'));
}
export async function renderAanbevelingen(c, _p, query = {}) {
  aFilter.id = Number(query.id) || null;   // vanuit een andere pagina naar één kaart
  setTitle('Marketing - Aanbevelingen');
  let rows = await aanbevelingen();
  let invoer = await invoerLijst();
  const nagekeken = await laadNagekeken();
  const oordeelVan = (a) => nagekeken.get(`aanbeveling:${a.id}`);
  const loopt = (a) => ['open', 'goedgekeurd'].includes(a.status);
  const vervalt = (a) => loopt(a) && nietMeerNodig(oordeelVan(a)) && !['wacht', 'bezig'].includes(a.uitvoer_status);
  const { data: sess } = await sb.auth.getSession();
  const email = sess?.session?.user?.email || null;

  c.innerHTML = `
    ${kop('Marketing · Aanbevelingen')}
    <div class="help">Voorstellen van Claude om online meer klanten te krijgen. Keur goed wat u wilt laten doen, markeer het als uitgevoerd zodra het klaar is, of wijs het af.
      <b>Wijzigingen in Google Ads gebeuren alleen na uw goedkeuring, per aanbeveling.</b> Bij een kaart met <span class="badge blue">Automatisch</span> of <span class="badge blue">Deels automatisch</span> voert Claude na een klik op "Goedkeuren en uitvoeren" precies uit wat in het bevestigingsscherm onder "Dit gebeurt na uw klik" staat, en zet op de kaart wat er gebeurd is. Kaarten met <span class="badge">Niet automatisch</span> voert iemand zelf uit.</div>
    ${rows.length ? `${aFilter.id ? '<p><a class="btn small" href="#/marketing/aanbevelingen"><i data-lucide="arrow-left"></i> Alle aanbevelingen</a></p>' : ''}<div class="toolbar"${aFilter.id ? ' hidden' : ''}>
      <div class="segmented" id="f-termijn"><button type="button" class="btn" data-v="">Alle termijnen</button>${Object.entries(TERMIJN).map(([k, [l]]) => `<button type="button" class="btn" data-v="${k}">${l}</button>`).join('')}</div>
      <div class="segmented" id="f-status">${[['open', 'Open'], ['goedgekeurd', 'Goedgekeurd'], ['uitgevoerd', 'Uitgevoerd'], ['afgewezen', 'Afgewezen'], ['', 'Alle']].map(([k, l]) => `<button type="button" class="btn" data-v="${k}">${l}</button>`).join('')}</div>
    </div><div id="lijst"></div>` : leeg('Er zijn nog geen aanbevelingen. Die verschijnen hier na de analyse.', 'lightbulb')}`;
  if (!rows.length) return;

  const kaart = (a) => `<div class="card mk-aanb${a.status === 'afgewezen' ? ' mk-af' : ''}" data-id="${a.id}">
    <div class="mk-aanb-kop">
      <div class="mk-aanb-titel">${a.prioriteit ? `<span class="mk-prio" title="Prioriteit">${esc(a.prioriteit)}</span>` : ''}<b>${esc(a.titel)}</b></div>
      <div class="mk-badges">${bdg(A_STATUS, a.status)}${uitvoerBadge(a)}<span class="badge">${esc(TERMIJN[a.termijn]?.[0] || a.termijn || '')}</span>${a.categorie ? `<span class="badge">${esc(a.categorie)}</span>` : ''}${a.impact ? `<span class="badge ${impactKleur(a.impact)}">Impact: ${esc(a.impact)}</span>` : ''}</div>
    </div>
    ${loopt(a) ? nagekekenRegel(oordeelVan(a)) : ''}
    <p class="mk-wat">${esc(a.wat)}</p>
    ${uitvoerStand(a)}
    ${invoerBlok(a, invoer.filter((v) => v.aanbeveling_id === a.id))}
    <details class="mk-klap mk-aanb-meer"><summary>Uitleg, kosten en opmerking${a.opmerking ? ' <span class="badge">opmerking ingevuld</span>' : ''}</summary><div class="mk-aanb-uitleg">
    ${uitvoerBlok(a)}
    ${a.waarom ? `<p><span class="mk-lbl">Waarom</span>${esc(a.waarom)}</p>` : ''}
    ${a.impact_uitleg ? `<p><span class="mk-lbl">Wat het oplevert</span>${esc(a.impact_uitleg)}</p>` : ''}
    <div class="mk-kv">${[['Inspanning', a.inspanning], ['Kosten', a.kosten], ['Wie', a.wie]].filter(([, v]) => v).map(([k, v]) => `<div><span>${k}</span><b>${esc(v)}</b></div>`).join('')}</div>
    ${a.status !== 'open' && (a.status_door || a.status_op) ? `<p class="muted small">${esc(A_STATUS[a.status]?.[0] || a.status)}${a.status_door ? ` door ${esc(a.status_door)}` : ''}${a.status_op ? ` op ${datum(a.status_op)}` : ''}</p>` : ''}
    <label class="mk-opm-veld"><span class="mk-lbl">Opmerking</span><input type="text" data-opm value="${esc(a.opmerking || '')}" placeholder="${isAuto(a) ? 'Optioneel. Iets uit het plan weglaten? Bijv.: hondenurine niet uitsluiten' : 'Optioneel, bijvoorbeeld een voorwaarde of vraag'}"></label>
    <div><button class="btn small" data-st="" title="Alleen de opmerking opslaan"><i data-lucide="save"></i> Opmerking opslaan</button></div>
    </div></details>
    <div class="mk-knoppen">
      ${a.status !== 'goedgekeurd' && a.status !== 'uitgevoerd' && !a.invoer && !vervalt(a) && a.uitvoer_status !== 'bezig' ? `<button class="btn small ok" data-st="goedgekeurd"><i data-lucide="${isAuto(a) ? 'play' : 'check'}"></i> ${isAuto(a) ? 'Goedkeuren en uitvoeren' : 'Goedkeuren'}</button>` : ''}
      ${a.status === 'goedgekeurd' && isAuto(a) && ['mislukt', 'overgeslagen'].includes(a.uitvoer_status) ? '<button class="btn small" data-opnieuw><i data-lucide="rotate-cw"></i> Opnieuw proberen</button>' : ''}
      ${a.status !== 'uitgevoerd' ? '<button class="btn small" data-st="uitgevoerd"><i data-lucide="check-check"></i> Uitgevoerd</button>' : ''}
      ${a.status !== 'afgewezen' ? '<button class="btn small" data-st="afgewezen"><i data-lucide="x"></i> Afwijzen</button>' : ''}
      ${a.status !== 'open' ? '<button class="btn small" data-st="open"><i data-lucide="undo-2"></i> Terug naar open</button>' : ''}
    </div></div>`;

  const teken = () => {
    $$('#f-termijn .btn', c).forEach((b) => b.classList.toggle('primary', b.dataset.v === aFilter.termijn));
    $$('#f-status .btn', c).forEach((b) => b.classList.toggle('primary', b.dataset.v === aFilter.status));
    const lijst = aFilter.id ? rows.filter((a) => a.id === aFilter.id) : rows.filter((a) => (!aFilter.termijn || a.termijn === aFilter.termijn) && (!aFilter.status || a.status === aFilter.status));
    // Wat volgens de dagelijkse controle niet meer nodig is, staat apart; u beslist zelf of het weg mag
    const over = aFilter.id ? [] : lijst.filter(vervalt); const nog = lijst.filter((a) => !over.includes(a));
    const gekeken = lijst.filter(loopt).map(oordeelVan).filter(Boolean);
    $('#lijst', c).innerHTML = `${!aFilter.id && gekeken.length ? `<p class="mk-nagekeken-som"><i data-lucide="shield-check"></i><span>Laatst nagekeken op ${datum(gekeken.map((h) => h.op).sort().pop())}: ${nagekekenTelling(gekeken)}.</span></p>` : ''}
      ${nog.map(kaart).join('') || (over.length ? '' : leeg('Geen aanbevelingen met deze filters.', 'filter-x'))}
      ${over.length ? `<details class="mk-klap mk-rest"><summary>Volgens de controle niet meer nodig <span class="badge">${over.length}</span></summary><p class="muted small">Deze tellen niet mee bij Te doen. Kies Uitgevoerd of Afwijzen om ze op te ruimen; laten staan mag ook.</p>${over.map(kaart).join('')}</details>` : ''}`;
    $$('#lijst [data-st]', c).forEach((b) => {
      b.onclick = async () => {
        const el = b.closest('[data-id]'); const id = Number(el.dataset.id);
        const opm = $('[data-opm]', el).value.trim() || null;
        const rij = rows.find((r) => r.id === id) || {};
        const uitvoeren = b.dataset.st === 'goedgekeurd' && isAuto(rij);
        if (uitvoeren && !await modal({ title: 'Goedkeuren en uitvoeren?', submitLabel: 'Goedkeuren en uitvoeren', onSubmit: () => true,
          body: `<p>Claude voert dit kort na uw klik uit${rij.google_ads_wijziging ? ' in Google Ads' : ''}, en doet niets anders:</p><div class="mk-uitvoer-plan">${esc(rij.uitvoer_plan || rij.titel)}</div>${opm ? `<p><b>Uw opmerking:</b> ${esc(opm)}<br><span class="muted small">Claude laat weg wat u hierin uitsluit. Iets toevoegen of veranderen via een opmerking kan niet.</span></p>` : ''}${rij.handmatig_deel ? `<p class="muted small">Blijft handmatig: ${esc(rij.handmatig_deel)}</p>` : ''}` })) return;
        const velden = { opmerking: opm };
        if (b.dataset.st) Object.assign(velden, { status: b.dataset.st, status_door: email, status_op: new Date().toISOString() });
        $$('button', el).forEach((x) => { x.disabled = true; });
        // Goedkeuren geldt alleen voor de tekst die u ziet: is de kaart intussen bijgewerkt, dan eerst opnieuw lezen
        let vraag = sb.from('marketing_aanbevelingen').update(velden).eq('id', id);
        if (b.dataset.st === 'goedgekeurd') vraag = rij.herzien_op ? vraag.eq('herzien_op', rij.herzien_op) : vraag.is('herzien_op', null);
        const res = await vraag.select('id');
        if (!res.error && !res.data?.length && b.dataset.st === 'goedgekeurd') {
          rows = await aanbevelingen(); teken();
          toast('Deze kaart is net bijgewerkt. Lees de nieuwe tekst en keur daarna opnieuw goed.', 'error');
          return;
        }
        if (res.error || !res.data?.length) {
          toast(`Opslaan lukte niet${res.error ? `: ${res.error.message}` : ''}.`, 'error');
          $$('button', el).forEach((x) => { x.disabled = false; });
          return;
        }
        if (uitvoeren) { await startUitvoer(id); toast('Goedgekeurd. Claude gaat het uitvoeren; de stand ziet u op de kaart.', 'ok'); } else toast(b.dataset.st ? `Aanbeveling: ${A_STATUS[b.dataset.st][0].toLowerCase()}.` : 'Opmerking opgeslagen.', 'ok');
        rows = await aanbevelingen();
        teken();
      };
    });
    $$('#lijst [data-opnieuw]', c).forEach((b) => {
      b.onclick = async () => {
        const id = Number(b.closest('[data-id]').dataset.id); b.disabled = true;
        const res = await sb.from('marketing_aanbevelingen').update({ uitvoer_status: 'wacht', uitvoer_resultaat: null, uitvoer_gevraagd_op: new Date().toISOString(), uitvoer_klaar_op: null }).eq('id', id).select('id');
        if (res.error || !res.data?.length) { toast(`Opslaan lukte niet${res.error ? `: ${res.error.message}` : ''}.`, 'error'); b.disabled = false; return; }
        await startUitvoer(id); toast('Claude probeert het opnieuw.', 'ok');
        rows = await aanbevelingen(); teken();
      };
    });
    $$('#lijst [data-verstuur]', c).forEach((b) => {
      b.onclick = async () => {
        const el = b.closest('[data-id]'); const id = Number(el.dataset.id);
        const rij = rows.find((r) => r.id === id) || {};
        b.disabled = true; const oud = b.innerHTML; b.textContent = 'Bezig met versturen…';
        try {
          if (rij.invoer === 'bestand') {
            const files = [...($('[data-bestand]', el).files || [])];
            if (!files.length) throw new Error('Kies eerst een bestand.');
            for (const f of files) await uploadInvoer(id, f, email);
          } else {
            const tekst = $('[data-antw]', el).value.trim();
            if (!tekst) throw new Error('Vul eerst uw antwoord in.');
            check(await sb.from('marketing_invoer').insert({ aanbeveling_id: id, soort: 'antwoord', tekst, door: email }));
          }
          const nu = new Date().toISOString();
          const res = await sb.from('marketing_aanbevelingen').update({ status: 'goedgekeurd', status_door: email, status_op: nu, uitvoer_status: 'wacht', uitvoer_gevraagd_op: nu, uitvoer_resultaat: null, uitvoer_klaar_op: null }).eq('id', id).select('id');
          if (res.error || !res.data?.length) throw new Error(res.error?.message || 'Opslaan lukte niet');
          await startUitvoer(id);
          toast('Verstuurd. Claude gaat ermee aan de slag; de stand ziet u op de kaart.', 'ok');
        } catch (e) {
          toast(e.message || 'Versturen lukte niet.', 'error'); b.disabled = false; b.innerHTML = oud; return;
        }
        rows = await aanbevelingen(); invoer = await invoerLijst(); teken();
      };
    });
    // Zolang er iets wacht of bezig is: elke 20 seconden de stand verversen.
    clearTimeout(c._mkPoll);
    if (rows.some((r) => ['wacht', 'bezig'].includes(r.uitvoer_status))) {
      c._mkPoll = setTimeout(async () => { if (!document.body.contains(c) || !location.hash.startsWith('#/marketing/aanbevelingen')) return; rows = await aanbevelingen(); teken(); }, 20000);
    }
  };
  $$('#f-termijn .btn', c).forEach((b) => { b.onclick = () => { aFilter.termijn = b.dataset.v; teken(); }; });
  $$('#f-status .btn', c).forEach((b) => { b.onclick = () => { aFilter.status = b.dataset.v; teken(); }; });
  teken();
}

// =====================================================================
// Google-zoekresultaten uit Search Console (#/marketing/zoekresultaten)
// =====================================================================
export async function renderZoekresultaten(c) {
  setTitle('Marketing - Google-zoekresultaten');
  const rijen = await allesVeilig(() => sb.from('marketing_search_console').select('periode, periode_van, periode_tot, soort, sleutel, klikken, vertoningen, ctr, positie, aangemaakt_op').order('klikken', { ascending: false, nullsFirst: false }).order('id'));
  // Alleen de nieuwste export. "Vorige ..." is de periode ervoor en staat er klein bij, nooit als de positie van nu.
  const nieuwste = rijen.map((r) => r.aangemaakt_op).sort().pop();
  const export_ = rijen.filter((r) => r.aangemaakt_op === nieuwste);
  const vorige = new Map(export_.filter((r) => /^vorige/i.test(r.periode)).map((r) => [`${r.soort}|${r.sleutel}`, r]));
  const nu = export_.filter((r) => !/^vorige/i.test(r.periode));
  const SOORT = [['zoekwoord', 'Zoekwoorden', 'Zoekwoord'], ['pagina', "Pagina's", 'Pagina'], ['land', 'Landen', 'Land'], ['apparaat', 'Apparaten', 'Apparaat']];
  const ctr = (x) => (x.ctr == null ? '–' : `${num(Number(x.ctr) * (Number(x.ctr) <= 1 ? 100 : 1), 1)}%`);
  const blok = ([k, l, een]) => {
    const alle = nu.filter((x) => x.soort === k); const l2 = alle.slice(0, 50); const meer = alle.length - l2.length;
    if (!l2.length) return '';
    return `<div class="card"><h2>${l}</h2>${meer > 0 ? `<p class="muted small">De 50 met de meeste klikken. De andere ${num(meer)} staan bij <a href="#/marketing/gegevens?set=search_console">Alle gegevens</a>.</p>` : ''}<div class="table-wrap"><table class="list mk-stapel mk-cijfertabel"><thead><tr><th>${een}</th><th class="num">Klikken</th><th class="num">Vertoningen</th><th class="num">CTR</th><th class="num">Positie nu</th><th class="num">Periode ervoor</th></tr></thead><tbody>${l2.map((x) => { const v = vorige.get(`${k}|${x.sleutel}`); return `<tr><td>${k === 'pagina' ? linkUrl(x.sleutel) : esc(x.sleutel)}</td><td class="num" data-l="Klikken">${x.klikken == null ? '–' : num(x.klikken)}</td><td class="num" data-l="Vertoningen">${x.vertoningen == null ? '–' : num(x.vertoningen)}</td><td class="num" data-l="CTR">${ctr(x)}</td><td class="num" data-l="Positie nu"><b>${x.positie == null ? '–' : num(x.positie, 1)}</b></td><td class="num muted" data-l="Periode ervoor">${v?.positie == null ? '–' : num(v.positie, 1)}</td></tr>`; }).join('')}</tbody></table></div></div>`;
  };
  const p = nu[0];
  c.innerHTML = `
    ${kop('Marketing · Google-zoekresultaten')}
    <div class="help">Echte cijfers uit Google Search Console: hoe vaak Koreman gratis in Google verscheen (vertoningen), hoe vaak erop geklikt werd en op welke gemiddelde positie. <span class="mk-echt">echt, Google Search Console</span>. Een lager getal is beter: plek 1 staat bovenaan.
      <b>Dit is op elke pagina de positie van Koreman.</b> Nieuwe cijfers voegt u toe door op de aanbeveling "Search Console-gegevens exporteren" een export te uploaden.</div>
    ${nu.length ? `<p class="muted small">Periode: <b>${p.periode_van ? `${datum(p.periode_van)} t/m ${datum(p.periode_tot)}` : `${esc(p.periode)}, ingelezen op ${datum(p.aangemaakt_op)}`}</b>. In de laatste kolom staat de positie in de periode daarvoor.</p>${SOORT.map(blok).join('')}`
    : leeg('Nog geen Search Console-cijfers. Upload een export op de aanbeveling "Search Console-gegevens exporteren"; Claude zet de cijfers dan hier.', 'search')}`;
}

// =====================================================================
// Activiteitenplan (#/marketing/plan)
// =====================================================================
export async function renderPlan(c) {
  setTitle('Marketing - Activiteitenplan');
  const rows = (await aanbevelingen()).filter((a) => a.status !== 'afgewezen');
  const blok = (k) => {
    const l = rows.filter((a) => a.termijn === k);
    const klaar = l.filter((a) => a.status === 'uitgevoerd').length;
    return `<section class="mk-fase">
      <div class="mk-fase-kop"><span class="mk-fase-stip"></span><div><b>${TERMIJN[k][0] === 'Quick win' ? 'Quick wins' : TERMIJN[k][0]}</b><span class="muted small">${TERMIJN[k][1]}${l.length ? ` · ${klaar} van ${l.length} uitgevoerd` : ''}</span></div></div>
      ${l.length ? `<div class="mk-fase-voortgang"><span style="width:${((klaar / l.length) * 100).toFixed(0)}%"></span></div>` : ''}
      ${l.length ? l.map((a) => `<a class="mk-taak${a.status === 'uitgevoerd' ? ' mk-klaar' : ''}" href="#/marketing/aanbevelingen?id=${a.id}">
        <div class="mk-taak-kop">${bdg(A_STATUS, a.status)}${a.google_ads_wijziging ? '<span class="badge orange" title="Wordt pas uitgevoerd na uw goedkeuring">Google Ads</span>' : ''}${isAuto(a) ? '<span class="badge blue" title="Claude voert dit uit na Goedkeuren">Automatisch</span>' : ''}${a.uitvoer_status && UITVOER[a.uitvoer_status] ? `<span class="badge ${UITVOER[a.uitvoer_status][1]}">${UITVOER[a.uitvoer_status][0]}</span>` : ''}</div>
        <b>${esc(a.titel)}</b>
        <span class="muted small">${[a.wie, a.inspanning && `inspanning: ${a.inspanning}`].filter(Boolean).map(esc).join(' · ')}</span>
      </a>`).join('') : '<p class="muted small mk-pad">Niets gepland.</p>'}
    </section>`;
  };
  c.innerHTML = `
    ${kop('Marketing · Activiteitenplan')}
    <div class="help">Wat wanneer gebeurt, op basis van de aanbevelingen. Afgewezen aanbevelingen staan er niet in. Keur aanbevelingen goed of markeer ze als uitgevoerd door erop te klikken.</div>
    ${rows.length ? `<div class="mk-plan">${Object.keys(TERMIJN).map(blok).join('')}</div>` : leeg('Het activiteitenplan wordt gevuld zodra er aanbevelingen zijn.', 'calendar-range')}`;
}

// =====================================================================
// Historie (#/marketing/historie)
// =====================================================================
const verschil = (l) => {
  const v = l.length > 1 ? Number(l[l.length - 1].waarde) - Number(l[l.length - 2].waarde) : NaN;
  return Number.isNaN(v) ? '' : `<span class="mk-delta ${v > 0 ? 'op' : v < 0 ? 'neer' : ''}">${v > 0 ? '+' : ''}${num(v)} t.o.v. vorige week</span>`;
};
export async function renderHistorie(c) {
  setTitle('Marketing - Historie');
  const hist = await allesVeilig(() => sb.from('marketing_historie').select('*').order('week').order('id'));
  const g = perMetriek(hist);
  const weken = [...new Set(hist.map((h) => h.week))].sort().reverse();
  const metr = [...g.keys()];
  const waarde = new Map(hist.map((h) => [`${h.metriek}|${h.week}`, h.waarde]));
  c.innerHTML = `
    ${kop('Marketing · Historie')}
    <div class="help">Elke week worden de belangrijkste cijfers bewaard, zodat u ziet of het beter of slechter gaat. Cijfers uit Semrush zijn ${SCHAT}.</div>
    ${hist.length ? `
    <div class="mk-trends">${[...g].map(([m, l]) => `<div class="card mk-trend"><div class="mk-trend-kop"><b>${esc(metriekNaam(m))}</b><span class="muted small">${esc(l[l.length - 1].bron || '')}</span></div>${verschil(l)}
      ${lijnGrafiek(l.map((h) => ({ x: weekLabel(h.week), y: h.waarde })), { hoogte: 120 })}</div>`).join('')}</div>
    <div id="hist-tabel"></div>`
    : leeg('Nog geen historie. De cijfers worden hier vanaf de eerste wekelijkse update bijgehouden.', 'history')}`;
  if (!hist.length) return;
  // Cijfers onder elkaar, weken naast elkaar: zoveel weken als er passen, bladeren met de knoppen
  let vanaf = 0;
  const teken = () => {
    const n = window.innerWidth < 700 ? 3 : 6;
    vanaf = Math.max(0, Math.min(vanaf, weken.length - n));
    const toon = weken.slice(vanaf, vanaf + n).reverse();
    $('#hist-tabel', c).innerHTML = `<div class="card"><h2>Cijfers per week <span class="spacer"></span>
        <button type="button" class="btn small" data-blader="1"${vanaf + n >= weken.length ? ' disabled' : ''}><i data-lucide="chevron-left"></i> Ouder</button>
        <button type="button" class="btn small" data-blader="-1"${vanaf === 0 ? ' disabled' : ''}>Nieuwer <i data-lucide="chevron-right"></i></button></h2>
      <div class="table-wrap"><table class="list mk-hist"><thead><tr><th>Week van</th>${toon.map((w) => `<th class="num">${weekLabel(w)}</th>`).join('')}</tr></thead>
      <tbody>${metr.map((m) => `<tr><td>${esc(metriekNaam(m))}</td>${toon.map((w) => `<td class="num">${num(waarde.get(`${m}|${w}`))}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`;
    $$('[data-blader]', c).forEach((b) => { b.onclick = () => { vanaf += Number(b.dataset.blader) * n; teken(); }; });
    window.lucide?.createIcons();
  };
  teken();
}

// =====================================================================
// Rapport (#/marketing/rapport)
// =====================================================================
export async function renderRapport(c, _p, query = {}) {
  setTitle('Marketing - Rapport');
  const lijst = await veilig(sb.from('marketing_rapporten').select('id, soort, titel, aangemaakt_op').order('aangemaakt_op', { ascending: false }).limit(1000));
  if (!lijst.length) {
    c.innerHTML = `${kop('Marketing · Rapport')}${leeg('Er is nog geen rapport. Het eerste rapport verschijnt hier na de analyse.', 'file-text')}`;
    return;
  }
  const kies = lijst.find((r) => String(r.id) === String(query.id)) || lijst[0];
  const [r] = await veilig(sb.from('marketing_rapporten').select('*').eq('id', kies.id));
  const keuze = lijst.length > 1 ? `<select id="rap-kies" aria-label="Kies rapport">${lijst.map((x) => `<option value="${x.id}"${x.id === kies.id ? ' selected' : ''}>${esc(x.titel)} (${datum(x.aangemaakt_op)})</option>`).join('')}</select>` : '';
  if (r?.soort === 'week') {
    const { renderWeekRapport, koppelWeekRapport } = await import('./weekrapport.js?v=20261224140417');
    const [hist, aanb, wijz] = await Promise.all([
      allesVeilig(() => sb.from('marketing_historie').select('week, metriek, waarde, detail').order('week')),
      veilig(sb.from('marketing_aanbevelingen').select('id, titel, status')),
      veilig(sb.from('marketing_ads_wijzigingen').select('nr, onderwerp, status')),
    ]);
    c.innerHTML = `${kop('Marketing · Weekrapport', keuze)}${renderWeekRapport(r, hist, aanb, wijz, markdown)}`;
    koppelWeekRapport(c.querySelector('.wr'));
    const s2 = $('#rap-kies', c);
    if (s2) s2.onchange = () => { location.hash = `#/marketing/rapport?id=${s2.value}`; };
    return;
  }
  c.innerHTML = `
    ${kop('Marketing · Rapport', lijst.length > 1 ? `<select id="rap-kies" aria-label="Kies rapport">${lijst.map((x) => `<option value="${x.id}"${x.id === kies.id ? ' selected' : ''}>${esc(x.titel)} (${datum(x.aangemaakt_op)})</option>`).join('')}</select>` : '')}
    <article class="card mk-rapport">
      <div class="muted small">${esc(r?.soort || '')} · ${datum(r?.aangemaakt_op)}</div>
      ${r ? markdown(r.inhoud_md) : '<p class="muted">Dit rapport kon niet geladen worden.</p>'}
    </article>`;
  const sel = $('#rap-kies', c);
  if (sel) sel.onchange = () => { location.hash = `#/marketing/rapport?id=${sel.value}`; };
}

// Eenvoudige markdown: koppen, lijsten, tabellen, vet/cursief, code, links, citaten en lijnen. Alle HTML wordt eerst ge-escaped.
export function markdown(md) {
  const inline = (t) => esc(t)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^*\w])\*([^*\s][^*]*)\*(?!\*)/g, '$1<i>$2</i>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  const regels = String(md || '').replace(/\r\n?/g, '\n').split('\n');
  const out = []; let i = 0;
  const cellen = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((x) => x.trim());
  while (i < regels.length) {
    const l = regels[i];
    if (!l.trim()) { i++; continue; }
    let m;
    if ((m = l.match(/^(#{1,6})\s+(.*)$/))) { const n = Math.min(6, m[1].length + 1); out.push(`<h${n}>${inline(m[2])}</h${n}>`); i++; continue; }
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
    if (/^\s*\|/.test(l) && i + 1 < regels.length && /^\s*\|?\s*:?-{2,}/.test(regels[i + 1])) {
      const kopC = cellen(l); i += 2; const body = [];
      while (i < regels.length && /^\s*\|/.test(regels[i])) body.push(cellen(regels[i++]));
      out.push(`<div class="table-wrap"><table class="list mk-md-tabel${kopC.length > 5 ? ' mk-breed' : kopC.length > 3 ? ' mk-stapel' : ''}"><thead><tr>${kopC.map((x) => `<th>${inline(x)}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((x, n) => `<td data-l="${esc((kopC[n] || '').replace(/[*`]/g, ''))}">${inline(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    if (/^\s*>/.test(l)) {
      const b = []; while (i < regels.length && /^\s*>/.test(regels[i])) b.push(regels[i++].replace(/^\s*>\s?/, ''));
      out.push(`<blockquote>${inline(b.join(' '))}</blockquote>`); continue;
    }
    if (/^\s*([-*+]|\d+[.)])\s+/.test(l)) {
      const geordend = /^\s*\d+[.)]\s+/.test(l); const items = [];
      while (i < regels.length && /^\s*([-*+]|\d+[.)])\s+/.test(regels[i]) && (/^\s{2,}/.test(regels[i]) || /^\s*\d+[.)]\s+/.test(regels[i]) === geordend)) {
        const ingesprongen = /^\s{2,}/.test(regels[i]);
        const tekst = regels[i].replace(/^\s*([-*+]|\d+[.)])\s+/, '');
        items.push(`<li${ingesprongen ? ' class="mk-sub-li"' : ''}>${inline(tekst)}</li>`); i++;
        while (i < regels.length && /^\s{2,}\S/.test(regels[i]) && !/^\s*([-*+]|\d+[.)])\s+/.test(regels[i])) { items[items.length - 1] = items[items.length - 1].replace(/<\/li>$/, ` ${inline(regels[i].trim())}</li>`); i++; }
      }
      out.push(`<${geordend ? 'ol' : 'ul'}>${items.join('')}</${geordend ? 'ol' : 'ul'}>`); continue;
    }
    const p = [];
    while (i < regels.length && regels[i].trim() && !/^(#{1,6}\s|\s*\||\s*>|\s*([-*+]|\d+[.)])\s+)/.test(regels[i]) && !/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(regels[i])) p.push(regels[i++].trim());
    if (p.length) out.push(`<p>${inline(p.join(' '))}</p>`); else i++;
  }
  return out.join('\n');
}

// =====================================================================
// Oordeel zoekwoorden & advertenties Google Ads (#/marketing/oordeel)
// Gegevens: marketing_zoekwoord_oordeel en marketing_ads_bevindingen (fase 5).
// Alles is een voorstel: hier wordt niets in Google Ads gewijzigd.
// =====================================================================
const OORDELEN = [
  ['Goed', 'green', 'goed'],
  ['Houden maar verbeteren', 'blue', 'verbeter'],
  ['Slecht: vervangen', 'orange', 'vervang'],
  ['Slecht: stoppen', 'red', 'stop'],
  ['Te weinig data', '', 'weinig'],
];
const oordeelInfo = (o) => OORDELEN.find(([n]) => n === o) || [o || '–', '', 'weinig'];
const oordeelBadge = (o) => { const [n, k] = oordeelInfo(o); return `<span class="badge ${k}">${esc(n)}</span>`; };
// Algemeen oordeel van een advertentiebevinding ("Slecht (voorlopig)", "Keuze voor de eigenaar")
const bevBadge = (o) => { const t = String(o || ''); const k = /^goed/i.test(t) ? 'green' : /^slecht/i.test(t) ? 'red' : /houden|verbeter/i.test(t) ? 'blue' : 'orange'; return `<span class="badge ${k}">${esc(t || '–')}</span>`; };
const EERST_OK = '<span class="badge orange mk-eerst-ok" title="Wordt niet vanzelf uitgevoerd"><i data-lucide="shield-alert"></i> Voorstel · eerst goedkeuren</span>';
const bronRegel = (bron, periode) => (bron || periode ? `<p class="muted small mk-bronregel">Bron: ${esc(bron || '–')}${periode ? ` · periode: ${esc(periode)}` : ''}</p>` : '');
const SEMRUSH_RE = /(semrush|schatting)/i;
const metSchat = (t) => esc(t || '–') + (SEMRUSH_RE.test(t || '') ? ` ${SCHAT}` : '');

// ---------- Logboek Google Ads-wijzigingen (marketing_ads_wijzigingen) + export ----------
const W_STATUS = [
  [/^uitgevoerd \(test\)/, 'Uitgevoerd (test)', 'green'],
  [/^uitgevoerd/, 'Uitgevoerd', 'green'],
  [/^goedgekeurd/, 'Goedgekeurd, nog uitvoeren', 'blue'],
  [/^mislukt/, 'Handmatig doen', 'orange'],
  [/warketeer/i, 'Via Warketeer', 'blue'],
  [/^afgewezen/, 'Afgewezen', 'red'],
  [/^voorgesteld/, 'Voorstel', 'orange'],
];
const wStatus = (s) => { const t = String(s || ''); const r = W_STATUS.find(([re]) => re.test(t)); return r ? [r[1], r[2]] : [t || '–', '']; };
const wBadge = (s) => { const [t, k] = wStatus(s); return `<span class="badge ${k}">${esc(t)}</span>`; };
const tijdNL = (t) => (t ? new Date(t).toLocaleString('nl-NL', { timeZone: 'Europe/Amsterdam', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const dagNL = (t) => (t ? new Date(t).toLocaleDateString('nl-NL', { timeZone: 'Europe/Amsterdam', day: 'numeric', month: 'long', year: 'numeric' }) : '');
const lijst = (d) => (Array.isArray(d) ? d : []);


// Volledige stand van het account (marketing_ads_zoekwoorden_stand / _uitsluitingen_stand / _zoektermen_90d)
const mNorm = (m) => { const t = String(m || '').toLowerCase(); return t === 'broad' ? 'breed' : t === 'phrase' ? 'woordgroep' : t; };
const zwSleutel = (woord, match, camp) => `${String(woord || '').toLowerCase().trim()}|${mNorm(match)}|${camp || ''}`;
function zwMetOordeel(stand, zw) {
  const map = new Map(zw.map((z) => [zwSleutel(z.zoekwoord, z.match, z.campagne), z]));
  return stand.map((k) => ({ ...k, _o: map.get(zwSleutel(k.zoekwoord, k.match, k.campagne)) || null }));
}
const euro2 = (n) => `€ ${Number(n || 0).toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const somKosten = (rows) => rows.reduce((t, r) => t + Number(r.kosten_90d ?? r.kosten ?? 0), 0);
// Datum van de laatste uitlezing; zoektermen worden apart ververst en houden hun eigen datum
const standOp = (rows) => rows.map((r) => r.stand_op).filter(Boolean).sort().pop() || '';
function standNoot(rows) {
  const op = standOp(rows); if (!op) return 'Bron: Google Ads via Supermetrics.';
  const dag = (n) => { const d = new Date(`${op}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return dagNL(d); };
  return `Stand van ${dag(0)}. Cijfers: laatste 90 dagen (${dag(90)} t/m ${dag(1)}), bron Google Ads via Supermetrics.`;
}
const sorteerKosten = (rows, veld) => [...rows].sort((a, b) => Number(b[veld] || 0) - Number(a[veld] || 0));

function standRegel(st) {
  if (!st.kw.length && !st.neg.length && !st.zt.length) return '';
  const aan = st.kw.filter((k) => k.status === 'aan').length;
  return `<p class="small">De export bevat ook de volledige lijsten uit het account: <b>${num(st.kw.length)}</b> zoekwoorden (${num(aan)} aan),
    <b>${num(st.neg.filter((n) => n.niveau !== 'opmerking').length)}</b> uitsluitingen en <b>${num(st.zt.length)}</b> zoektermen waarop geklikt is (90 dagen).
    ${standOp(st.kw) ? `Uitgelezen op ${esc(dagNL(standOp(st.kw)))}${standOp(st.zt) && standOp(st.zt) !== standOp(st.kw) ? `; de zoektermen op ${esc(dagNL(standOp(st.zt)))}` : ''}.` : ''}</p>`;
}

const wDatum = (w) => (w.uitgevoerd_op ? `Uitgevoerd ${esc(dagNL(w.uitgevoerd_op))}` : w.besluit_op ? `Besluit ${esc(dagNL(w.besluit_op))}` : `Voorgesteld ${esc(dagNL(w.voorgesteld_op))}`);
function wijzigingenBlok(log, st = { kw: [], neg: [], zt: [] }) {
  const tel = {};
  log.forEach((w) => { const [t, k] = wStatus(w.status); tel[t] = { n: (tel[t]?.n || 0) + 1, k }; });
  const laatst = log.map((w) => w.uitgevoerd_op || w.besluit_op).filter(Boolean).sort().pop();
  return `<div class="card" id="wijzigingen"><h2>Wijzigingen in Google Ads <span class="spacer"></span>
      <button type="button" class="btn small" id="wz-excel"><i data-lucide="file-spreadsheet"></i> Excel</button>
      <button type="button" class="btn small" id="wz-print"><i data-lucide="printer"></i> Afdrukken / PDF</button></h2>
    <p class="muted small">Niets wordt uitgevoerd zonder uw goedkeuring per wijziging. Klik op een wijziging voor waar, waarom en hoe u het terugdraait.${laatst ? ` Laatst bijgewerkt: ${esc(tijdNL(laatst))}.` : ''}</p>
    <p class="mk-wz-tel">${Object.entries(tel).map(([t, x]) => `<span><span class="badge ${x.k}">${esc(t)}</span> <b>${num(x.n)}</b></span>`).join('')}</p>
    <div class="mk-log">${log.map((w, i) => `<button type="button" class="mk-log-rij" data-meer="log:${i}" aria-haspopup="dialog">
      <span class="mk-log-nr">${esc(w.nr)}</span>
      <span class="mk-log-tekst"><b>${esc(w.onderwerp)}</b><span>${esc(w.wat || '')}</span></span>
      <span class="mk-log-stand">${wBadge(w.status)}<span class="muted small">${wDatum(w)}</span></span>
      <i data-lucide="chevron-right"></i></button>`).join('')}</div>
    ${standRegel(st)}
    <p class="muted small mk-bronregel">Bron: Google Ads-account 7395496174 (via Supermetrics), uitgelezen na elke wijziging. Het account wordt beheerd door Warketeer.</p></div>`;
}
// Onderdelen van een wijziging: een lijst met regels, of een oud/nieuw-overzicht
function wOnderdelen(d) {
  if (Array.isArray(d)) return d.length ? `<ul class="mk-pop-lijst">${d.map((x) => `<li>${esc(typeof x === 'string' ? x : JSON.stringify(x))}</li>`).join('')}</ul>` : '';
  if (!d || typeof d !== 'object') return '';
  const STAND = { ENABLED: 'staat aan', PAUSED: 'staat op pauze' };
  const rij = [['Was', d.oud], ['Is nu', d.nieuw]].filter(([, v]) => typeof v === 'string' && v).map(([k, v]) => `<div><b>${k}:</b> ${esc(STAND[v] || v)}</div>`);
  const woorden = [...lijst(d.zoekwoorden), ...lijst(d.toegevoegd)].map((x) => (typeof x === 'string' ? x : x?.text)).filter(Boolean);
  if (woorden.length) rij.push(`<div><b>Woorden:</b> ${woorden.map(esc).join(', ')}</div>`);
  return rij.join('');
}
const wDetail = (w) => `<div class="mk-pop-kop"><h3>${esc(w.onderwerp)}</h3><div class="mk-badges">${wBadge(w.status)}<span class="muted small">${wDatum(w)}</span></div></div>
  ${popBlok('Wat', esc(w.wat || ''))}${popBlok('Waar', esc(w.waar || ''))}${popBlok('Waarom', esc(w.waarom || ''))}${popBlok('Verwacht effect', esc(w.verwacht_effect || ''))}
  ${popBlok('Onderdelen', wOnderdelen(w.details))}${popBlok('Terugdraaien', esc(w.terugdraaien || ''))}${popBlok('Opmerking', esc(w.opmerking || ''))}`;

const wRij = (w) => [w.nr, w.onderwerp, wStatus(w.status)[0], w.wat || '', w.waar || '', w.waarom || '', w.verwacht_effect || '',
  dagNL(w.voorgesteld_op), dagNL(w.besluit_op), tijdNL(w.uitgevoerd_op), w.uitgevoerd_door || '', w.terugdraaien || '', w.opmerking || '', w.warketeer ? 'ja' : 'nee'];
const W_KOP = ['Nr', 'Onderwerp', 'Status', 'Wat er verandert', 'Waar (campagne/groep)', 'Waarom (bron en cijfer)', 'Verwacht effect',
  'Voorgesteld op', 'Besluit op', 'Uitgevoerd op', 'Uitgevoerd door', 'Terugdraaien', 'Opmerking', 'Raakt werk Warketeer'];

async function wijzigingenExcel(log, zw, st = { kw: [], neg: [], zt: [] }) {
  const vandaag = new Date().toISOString().slice(0, 10);
  const naam = `google-ads-wijzigingen-koreman-${vandaag}`;
  const details = [['Nr', 'Onderwerp', 'Status', 'Onderdeel']];
  log.forEach((w) => lijst(w.details).forEach((d) => details.push([w.nr, w.onderwerp, wStatus(w.status)[0], d])));
  const ovz = [['Google Ads-wijzigingen Koreman Exclusive Carpets'], [`Geëxporteerd op ${tijdNL(new Date().toISOString())}`], ['Account 7395496174, beheerd door Warketeer. Elke wijziging is eerst per stuk goedgekeurd door de eigenaar.'], [], W_KOP, ...log.map(wRij)];
  const oord = [['Zoekwoord', 'Match', 'Campagne', 'Status', 'Kosten 90d (€)', 'Klikken 90d', 'QS', 'Oordeel', 'Waarom', 'Beter alternatief', 'Juiste pagina'],
    ...zw.map((z) => [z.zoekwoord, z.match || '', z.campagne || '', z.status || '', Number(z.kosten_90d || 0), Number(z.klikken_90d || 0), z.qs || '', z.oordeel || '', z.onderbouwing || '', z.alternatief || '', z.pagina || ''])];
  const ZW_KOP = ['Campagne', 'Advertentiegroep', 'Groep staat', 'Zoekwoord', 'Match', 'Status', 'Vertoningen 90d', 'Klikken 90d', 'Kosten 90d (€)', 'Kwaliteitsscore', 'Oordeel', 'Waarom (oordeel)', 'Wijziging'];
  const kwRijen = zwMetOordeel(st.kw, zw).map((k) => [k.campagne, k.groep, k.groep_status, k.zoekwoord, k.match, k.status, Number(k.impr_90d || 0), Number(k.klikken_90d || 0), Number(k.kosten_90d || 0), k.qs || '',
    k._o?.oordeel || '', k._o?.onderbouwing || '', (String(k._o?.status || '').split('→')[1] || '').trim()]);
  const NEG_KOP = ['Campagne', 'Niveau', 'Advertentiegroep of gedeelde lijst', 'Uitgesloten woord', 'Match'];
  const negRijen = st.neg.map((n) => [n.campagne, n.niveau, n.groep || '', n.woord, n.match || '']);
  const ZT_KOP = ['Campagne', 'Advertentiegroep', 'Via zoekwoord', 'Zoekterm (wat de klant typte)', 'Vertoningen', 'Klikken', 'Kosten (€)', 'Soort zoekterm', 'Echte acties'];
  const ztRijen = sorteerKosten(st.zt, 'kosten').map((z) => [z.campagne, z.groep || '', z.zoekwoord || '', z.zoekterm, Number(z.impr || 0), Number(z.klikken || 0), Number(z.kosten || 0), z.categorie || '', z.echte_actie || '']);
  const kop = (titel, rows, extra) => [[titel], [standNoot(rows)], ...(extra ? [[extra]] : []), []];
  const bladen = [
    ['Wijzigingen', ovz, [6, 30, 18, 50, 40, 60, 34, 16, 16, 22, 26, 45, 40, 10]],
    ['Details per woord', details, [6, 34, 18, 70]],
    ...(zw.length ? [['Oordeel per zoekwoord', oord, [30, 8, 26, 18, 12, 10, 6, 22, 60, 50, 34]]] : []),
    ...(st.kw.length ? [['Alle zoekwoorden', [...kop('Alle zoekwoorden in het account', st.kw, 'Groep staat "niet in huidige uitlezing": woord dat in de 90 dagen kosten had maar nu verwijderd is.'), ZW_KOP, ...kwRijen], [28, 20, 14, 34, 10, 14, 12, 10, 12, 10, 22, 60, 30]]] : []),
    ...(st.neg.length ? [['Uitsluitingen', [...kop('Uitgesloten zoekwoorden (hierop wordt de advertentie níet getoond)', st.neg), NEG_KOP, ...negRijen], [28, 16, 20, 50, 12]]] : []),
    ...(st.zt.length ? [['Zoektermen 90d', [...kop('Zoektermen waarop geklikt is', st.zt, 'Alleen zoektermen met minimaal 1 klik. "Echte acties" = afspraak, formulier of aankoop; geen paginabezoek.'), ZT_KOP, ...ztRijen], [28, 20, 26, 44, 12, 10, 12, 34, 40]]] : []),
  ];
  try {
    const X = await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs');
    const wb = X.utils.book_new();
    bladen.forEach(([n, rijen, br]) => { const sh = X.utils.aoa_to_sheet(rijen); sh['!cols'] = br.map((wch) => ({ wch })); X.utils.book_append_sheet(wb, sh, n); });
    X.writeFile(wb, `${naam}.xlsx`);
  } catch {
    const cel = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = (rijen, bestand) => {
      const blob = new Blob(['﻿' + rijen.map((r) => r.map(cel).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = bestand; a.click();
    };
    csv([W_KOP, ...log.map(wRij)], `${naam}.csv`);
    if (kwRijen.length) setTimeout(() => csv([ZW_KOP, ...kwRijen], `google-ads-zoekwoorden-${vandaag}.csv`), 400);
    if (negRijen.length) setTimeout(() => csv([NEG_KOP, ...negRijen], `google-ads-uitsluitingen-${vandaag}.csv`), 800);
    if (ztRijen.length) setTimeout(() => csv([ZT_KOP, ...ztRijen], `google-ads-zoektermen-${vandaag}.csv`), 1200);
    toast('Excel kon niet geladen worden; er zijn CSV-bestanden gemaakt die Excel ook opent.');
  }
}

function wijzigingenPrint(log, zw = [], st = { kw: [], neg: [], zt: [] }) {
  const w = window.open('', '_blank');
  if (!w) { toast('Sta pop-ups toe om af te drukken.'); return; }
  const tel = {}; log.forEach((x) => { const [t] = wStatus(x.status); tel[t] = (tel[t] || 0) + 1; });
  const kleur = { green: '#e6f4ea', blue: '#e8f0fe', orange: '#fff4e0', red: '#fde8e8', '': '#eee' };
  w.document.write(`<!doctype html><html lang="nl"><head><meta charset="utf-8"><title>Google Ads-wijzigingen Koreman</title><style>
    @page { size: A4 landscape; margin: 12mm; }
    body { font: 10.5px/1.4 -apple-system, "Segoe UI", Arial, sans-serif; color: #1c2a3a; margin: 0; }
    h1 { font-size: 18px; margin: 0 0 4px; } .sub { color: #5b6b7c; margin: 0 0 10px; }
    .tel span { display: inline-block; margin-right: 12px; }
    table { width: 100%; border-collapse: collapse; } th, td { border: 1px solid #d6dde5; padding: 5px 6px; text-align: left; vertical-align: top; }
    th { background: #f1f4f7; font-size: 10px; } tr { page-break-inside: avoid; }
    .st { display: inline-block; padding: 1px 6px; border-radius: 8px; font-weight: 600; white-space: nowrap; }
    .det { color: #5b6b7c; font-size: 9.5px; margin-top: 3px; } h2 { font-size: 14px; margin: 18px 0 4px; page-break-after: avoid; } .nieuw { page-break-before: always; }
    td.r, th.r { text-align: right; white-space: nowrap; } .woorden { font-size: 9.5px; line-height: 1.5; } .knop { margin: 10px 0; } @media screen { body { padding: 16px; } } @media print { .knop { display: none; } }
  </style></head><body>
    <h1>Google Ads-wijzigingen · Koreman Exclusive Carpets</h1>
    <p class="sub">Afgedrukt op ${esc(tijdNL(new Date().toISOString()))} · account 7395496174, beheerd door Warketeer · elke wijziging is eerst per stuk goedgekeurd door de eigenaar.</p>
    <p class="tel">${Object.entries(tel).map(([t, n]) => `<span><b>${n}</b> ${esc(t)}</span>`).join('')}</p>
    <div class="knop"><button onclick="window.print()">Afdrukken of opslaan als PDF</button></div>
    <table><thead><tr><th>Nr</th><th style="width:22%">Wijziging</th><th>Status en datum</th><th>Waar</th><th style="width:22%">Waarom</th><th>Verwacht effect</th><th>Terugdraaien</th></tr></thead><tbody>
    ${log.map((x) => { const [t, k] = wStatus(x.status); return `<tr><td><b>${esc(x.nr)}</b></td>
      <td><b>${esc(x.onderwerp)}</b><br>${esc(x.wat || '')}${lijst(x.details).length ? `<div class="det">${lijst(x.details).map((d) => esc(d)).join(' · ')}</div>` : ''}${x.opmerking ? `<div class="det"><b>Let op:</b> ${esc(x.opmerking)}</div>` : ''}</td>
      <td><span class="st" style="background:${kleur[k]}">${esc(t)}</span><br>${x.uitgevoerd_op ? `Uitgevoerd ${esc(tijdNL(x.uitgevoerd_op))}` : x.besluit_op ? `Besluit ${esc(dagNL(x.besluit_op))}` : `Voorgesteld ${esc(dagNL(x.voorgesteld_op))}`}</td>
      <td>${esc(x.waar || '–')}</td><td>${esc(x.waarom || '–')}</td><td>${esc(x.verwacht_effect || '–')}</td><td>${esc(x.terugdraaien || '–')}</td></tr>`; }).join('')}
    </tbody></table>
    <p class="sub" style="margin-top:8px">Bron: Google Ads (via Supermetrics), uitgelezen na elke wijziging. Volumes: Google Keyword Planner; Semrush-cijfers zijn schattingen.</p>
    ${standPrint(zw, st)}
    <script>setTimeout(() => window.print(), 400);<\/script></body></html>`);
  w.document.close();
}

// Extra hoofdstukken voor de afdruk: zoekwoorden, uitsluitingen en zoektermen (alles wat op één A4-overzicht past).
function standPrint(zw, st) {
  if (!st.kw.length && !st.neg.length && !st.zt.length) return '';
  const kw = zwMetOordeel(st.kw, zw);
  const aan = sorteerKosten(kw.filter((k) => k.status === 'aan'), 'kosten_90d');
  const uitMet = sorteerKosten(kw.filter((k) => k.status !== 'aan' && Number(k.kosten_90d) > 0), 'kosten_90d');
  const uitZonder = kw.length - aan.length - uitMet.length;
  const kwTabel = (rows) => `<table><thead><tr><th>Zoekwoord</th><th>Match</th><th>Campagne · groep</th><th>Status</th><th class="r">Vertoningen</th><th class="r">Klikken</th><th class="r">Kosten</th><th class="r">QS</th><th>Oordeel</th></tr></thead><tbody>
    ${rows.map((k) => `<tr><td><b>${esc(k.zoekwoord)}</b></td><td>${esc(k.match)}</td><td>${esc(k.campagne)} · ${esc(k.groep)}</td><td>${esc(k.status)}</td><td class="r">${num(k.impr_90d)}</td><td class="r">${num(k.klikken_90d)}</td><td class="r">${euro2(k.kosten_90d)}</td><td class="r">${esc(k.qs || '–')}</td><td>${esc(k._o?.oordeel || '–')}</td></tr>`).join('')}
    </tbody></table>`;
  const negGroep = {};
  st.neg.forEach((n) => { const s = n.niveau === 'opmerking' ? `${n.campagne} · opmerking` : `${n.campagne} · ${n.niveau === 'campagne' ? n.groep || 'hele campagne' : `groep ${n.groep}`}`; (negGroep[s] = negGroep[s] || []).push(n); });
  const cat = {};
  st.zt.forEach((z) => { const k = z.categorie || 'onbekend'; cat[k] = cat[k] || { n: 0, kl: 0, k: 0 }; cat[k].n++; cat[k].kl += Number(z.klikken || 0); cat[k].k += Number(z.kosten || 0); });
  const topZt = sorteerKosten(st.zt, 'kosten').slice(0, 60);
  return `
    <h2 class="nieuw">Alle zoekwoorden in het account</h2>
    <p class="sub">${esc(standNoot(kw))} In totaal ${num(kw.length)} zoekwoorden: ${num(aan.length)} staan aan, ${num(uitMet.length)} staan uit of zijn verwijderd maar hadden wel kosten, ${num(uitZonder)} staan uit zonder kosten (die staan alleen in de Excel).</p>
    <h2>Zoekwoorden die aan staan (${num(aan.length)}, samen ${euro2(somKosten(aan))} in 90 dagen)</h2>${kwTabel(aan)}
    ${uitMet.length ? `<h2>Uitgezet of verwijderd, wel kosten in 90 dagen (${num(uitMet.length)}, samen ${euro2(somKosten(uitMet))})</h2>${kwTabel(uitMet)}` : ''}
    ${st.neg.length ? `<h2 class="nieuw">Uitsluitingen (${num(st.neg.filter((n) => n.niveau !== 'opmerking').length)})</h2>
    <p class="sub">Op deze woorden wordt de advertentie níet getoond. (E) = exact, (W) = woordgroep, (B) = breed.</p>
    <table><tbody>${Object.entries(negGroep).map(([g, rows]) => `<tr><td style="width:24%"><b>${esc(g)}</b><br><span class="sub">${num(rows.length)}</span></td><td class="woorden">${rows.map((n) => `${esc(n.woord)}${n.match ? ` (${esc(n.match[0].toUpperCase())})` : ''}`).join(' · ')}</td></tr>`).join('')}</tbody></table>` : ''}
    ${st.zt.length ? `<h2 class="nieuw">Zoektermen waarop geklikt is (90 dagen, ${num(st.zt.length)} termen, ${euro2(somKosten(st.zt))})</h2>
    <table><thead><tr><th>Soort zoekterm</th><th class="r">Aantal</th><th class="r">Klikken</th><th class="r">Kosten</th></tr></thead><tbody>
    ${Object.entries(cat).sort((a, b) => b[1].k - a[1].k).map(([k, x]) => `<tr><td>${esc(k)}</td><td class="r">${num(x.n)}</td><td class="r">${num(x.kl)}</td><td class="r">${euro2(x.k)}</td></tr>`).join('')}</tbody></table>
    <h2>De ${num(topZt.length)} duurste zoektermen</h2>
    <table><thead><tr><th>Zoekterm</th><th>Campagne</th><th>Via zoekwoord</th><th class="r">Klikken</th><th class="r">Kosten</th><th>Soort</th><th>Echte acties</th></tr></thead><tbody>
    ${topZt.map((z) => `<tr><td><b>${esc(z.zoekterm)}</b></td><td>${esc(z.campagne)}</td><td>${esc(z.zoekwoord || '–')}</td><td class="r">${num(z.klikken)}</td><td class="r">${euro2(z.kosten)}</td><td>${esc(z.categorie || '')}</td><td>${esc(z.echte_actie || '')}</td></tr>`).join('')}</tbody></table>
    <p class="sub">De volledige lijst van ${num(st.zt.length)} zoektermen staat in de Excel.</p>` : ''}`;
}

const oFilter = { oordeel: '', campagne: '', deel: 'kort', alles: false };
// ---------- Doorvoeren vanaf de oordeelpagina ----------
// Een klik maakt (via de databasefunctie oordeel_doorvoeren) een goedgekeurde aanbeveling met een vast plan.
// De Claude-taak "goedgekeurde aanbevelingen uitvoeren" voert precies dat plan uit in Google Ads.
const uitsWoorden = (u) => String(u.woord || '').replace(/\s*\([^)]*\)/g, '').split(',').map((w) => w.trim()).filter((w) => w.length >= 2);
// Moet de pagina waar het zoekwoord naartoe linkt anders? (staat in het oordeel of de aanbeveling)
const paginaAanpassen = (z) => /^\/[a-z0-9/_-]+$/.test(z.pagina || '') && /enabled/i.test(z.status || '')
  && /eind-?url|url aanpassen|homepage|oude? adres|linkt naar|gaat naar|pagina-ervaring|landingspagina|juiste pagina/i.test(`${z.onderbouwing || ''} ${z.alternatief || ''}`);
// Een pagina per zoekwoord instellen kan Claude niet (gebleken op 16 december 2026): dus geen knop, wel wat er met de hand moet
const paginaHand = (acties, z) => `<div class="mk-door-cel"><span class="badge"><i data-lucide="hand"></i> Pagina: met de hand</span>
  <div class="muted small">Google Ads › Zoekwoorden › "${esc(z.zoekwoord)}" › Uiteindelijke URL › koremanmaastricht.nl${esc(z.pagina)}</div>${doorStand(acties.get(`oordeel:zw_pagina:${z.id}`))}</div>`;
const staatAan = (z) => /enabled/i.test(z.status || '');
function doorStand(a) {
  if (!a) return '';
  const st = UITVOER[a.uitvoer_status] || (a.status === 'uitgevoerd' ? UITVOER.klaar : null);
  if (!st) return '';
  return `<div class="mk-door-stand"><span class="badge ${st[1]}">${st[0]}</span>${a.uitvoer_klaar_op ? `<span class="muted small"> ${esc(dagNL(a.uitvoer_klaar_op))}</span>` : ''}
    ${a.uitvoer_resultaat ? `<details class="small"><summary>Wat is er gedaan?</summary>${esc(a.uitvoer_resultaat)}</details>` : st[2] ? `<div class="muted small">${st[2]}</div>` : ''}</div>`;
}
const bezig = (a) => a && a.status === 'goedgekeurd' && ['wacht', 'bezig'].includes(a.uitvoer_status);
// Knop + stand voor één voorstel. acties: Map van bron -> laatste aanbeveling
function doorKnop(acties, actie, id, label, icoon = 'zap') {
  const a = acties.get(`oordeel:${actie}:${id}`);
  return `<div class="mk-door-cel">${bezig(a) ? '' : `<button type="button" class="btn small mk-door-knop" data-door="${actie}" data-id="${id}"><i data-lucide="${icoon}"></i> ${esc(a ? `${label} (opnieuw)` : label)}</button>`}${doorStand(a)}</div>`;
}
// Waarom een genoemd woord niet (meer) als nieuw zoekwoord wordt voorgesteld
const redenen = (keuring) => {
  const aan = keuring.filter((k) => k.reden === 'staat al aan'); const af = keuring.filter((k) => !k.ok && !aan.includes(k));
  const regels = [...(aan.length ? [`Staat al aan: ${aan.map((k) => `"${esc(k.woord)}"`).join(', ')}`] : []), ...af.map((k) => `"${esc(k.woord)}" ${esc(k.reden)}`)];
  return regels.length ? `<div class="muted small mk-door-af">${regels.join('<br>')}</div>` : '';
};
// Knop alleen als er nog minstens één woord toe te voegen is; anders de reden (en wat er eerder is gedaan).
// Bij Vervangen en Nieuwe woorden gaat het hele voorstel in één keer mee: daar is één uitgesloten woord genoeg om niets aan te bieden.
function doorKnopWoorden(acties, actie, id, label, icoon, keuring) {
  if (!keuring.length || (keuring.some((k) => k.ok) && (actie === 'zw_toevoegen' || !keuring.some((k) => k.uitgesloten)))) return doorKnop(acties, actie, id, label, icoon);
  return `<div class="mk-door-cel">${redenen(keuring)}${doorStand(acties.get(`oordeel:${actie}:${id}`))}</div>`;
}
// Uitsluitingswoorden: knop alleen als er nog iets ontbreekt
function doorKnopUitsluiten(acties, id, keuring) {
  const klaar = keuring.filter((k) => !k.ok);
  const af = klaar.length ? `<div class="muted small mk-door-af">${klaar.length === keuring.length ? '' : `Staat er al: ${klaar.map((k) => esc(k.woord)).join(', ')}`}</div>` : '';
  if (keuring.length && klaar.length === keuring.length) return `<div class="mk-door-cel">${AL_GEDAAN}${doorStand(acties.get(`oordeel:uitsluiten:${id}`))}</div>`;
  return `${doorKnop(acties, 'uitsluiten', id, 'Uitsluiten', 'ban')}${af}`;
}
const dagSleutel = (t) => (t ? new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' }) : '');
const KEUZE_LINK = '<div class="small"><a href="#/marketing/aanbevelingen">Uw keuze staat bij Aanbevelingen</a></div>';
const AL_GEDAAN = '<span class="badge green"><i data-lucide="check"></i> Al gedaan</span>';
// Advertentiebevinding: de wekelijkse scan zet in data.stand wat er al gedaan of besloten is
const ADV_STAND = { gedaan: AL_GEDAAN, afgewezen: '<span class="badge red">Afgewezen</span>', niets_nodig: '<span class="badge green">Niets nodig</span>', deels: '<span class="badge orange">Deels gedaan</span>' };
function advStand(a) {
  const st = a.stand; if (!st || !ADV_STAND[st.status]) return '';
  return `<div class="mk-door-stand">${ADV_STAND[st.status]}${st.datum ? ` <span class="muted small">nagekeken ${esc(dagNL(st.datum))}</span>` : ''}${st.uitleg ? `<div class="small">${esc(st.uitleg)}</div>` : ''}</div>`;
}
async function doorvoerModal({ titel, gebeurt, waarom, extra = '', lees = () => ({}) }) {
  return modal({ title: titel, submitLabel: 'Goedkeuren en doorvoeren',
    body: `<div class="mk-uitvoer"><div><span class="mk-lbl">Dit gebeurt na uw klik</span><div class="mk-uitvoer-plan">${gebeurt}</div></div></div>
      ${extra}
      ${waarom ? `<div class="mk-door-waarom"><span class="mk-lbl">Waarom</span><div class="small">${waarom}</div></div>` : ''}
      <label class="field" style="margin-top:12px"><span>Opmerking <span class="muted small">(optioneel; kan het plan alleen kleiner maken, bv. "x niet doen")</span></span><input name="opmerking" autocomplete="off"></label>
      <p class="muted small" style="margin-top:10px">Claude voert dit binnen enkele minuten uit in Google Ads en zet het resultaat hier en in het logboek, met hoe u het terugdraait. Er wordt niets verwijderd en het dagbudget verandert niet.</p>`,
    onOpen: () => window.lucide?.createIcons(),
    onSubmit: (v, form) => { const k = lees(form); if (k === false) return false; return { keuzes: k, opmerking: v.opmerking || null }; } });
}

export async function renderOordeel(c, _p, query = {}) {
  if (query.deel) oFilter.deel = query.deel;
  setTitle('Marketing - Oordeel zoekwoorden');
  c.innerHTML = `${kop('Marketing · Oordeel zoekwoorden & advertenties')}<p class="muted">Laden…</p>`;
  const [zwRijen, bev] = await Promise.all([
    allesVeilig(() => sb.from('marketing_zoekwoord_oordeel').select('*').order('volgorde', { nullsFirst: false }).order('id')),
    allesVeilig(() => sb.from('marketing_ads_bevindingen').select('*').order('soort').order('volgorde', { nullsFirst: false }).order('id')),
  ]);
  const log = await allesVeilig(() => sb.from('marketing_ads_wijzigingen').select('*').order('volgorde', { nullsFirst: false }).order('id'));
  const [stKw, stNeg, stZt] = await Promise.all([
    allesVeilig(() => sb.from('marketing_ads_zoekwoorden_stand').select('*').order('id')),
    allesVeilig(() => sb.from('marketing_ads_uitsluitingen_stand').select('*').order('id')),
    allesVeilig(() => sb.from('marketing_ads_zoektermen_90d').select('*').order('id')),
  ]);
  const st = { kw: stKw, neg: stNeg, zt: stZt };
  const [nagekeken, plekken] = await Promise.all([laadNagekeken(), laadEigenPlek()]);
  const gekekenBev = (id) => nagekeken.get(`adsbevinding:${id}`);
  const isVervallen = (id) => nietMeerNodig(gekekenBev(id));
  const stand = accountStand({ kw: stKw, neg: stNeg, oordeel: zwRijen, log });
  const keurLos = (tekst) => losseWoorden(tekst).map((w) => keur(stand, w));
  const keurUits = (u) => keurUitsluitingen(stand, uitsWoorden(u), u.campagne);
  const doorRijen = await veilig(sb.from('marketing_aanbevelingen').select('id, bron, status, uitvoer_status, uitvoer_resultaat, uitvoer_klaar_op').like('bron', 'oordeel:%').order('id'));
  // Aanbevelingen waar u nog over moet beslissen: een woord dat daarin staat, is nog niet afgerond
  const openKaarten = await veilig(sb.from('marketing_aanbevelingen').select('id, titel').eq('status', 'open').order('id'));
  const heeftOpenKeuze = (woord) => openKaarten.some((a) => noemtWoord(a.titel, woord));
  // Resultaat van vóór de laatste weekanalyse: niet meer bij een nieuw voorstel tonen
  const [analyse] = await veilig(sb.from('marketing_rapporten').select('aangemaakt_op').eq('soort', 'week').order('aangemaakt_op', { ascending: false }).limit(1));
  const isOud = (t) => !!analyse && dagSleutel(t) < dagSleutel(analyse.aangemaakt_op);
  const alleActies = new Map(doorRijen.map((a) => [a.bron, a]));   // laatste per voorstel
  const acties = new Map([...alleActies].filter(([, a]) => bezig(a) || !a.uitvoer_klaar_op || !isOud(a.uitvoer_klaar_op)));
  // Net uitgevoerd via een knop, na de laatste keer dat deze regel is bijgewerkt
  const isKlaar = (actie, id, bijgewerkt) => { const a = alleActies.get(`oordeel:${actie}:${id}`); return !!a && a.uitvoer_status === 'klaar' && new Date(a.uitvoer_klaar_op || 0) >= new Date(bijgewerkt || 0); };
  const isBezig = (actie, id) => bezig(alleActies.get(`oordeel:${actie}:${id}`));
  // Het oordeel wordt wekelijks bijgewerkt; een zoekwoord dat daarna is gepauzeerd, telt meteen als gestopt
  const netGestopt = (z) => staatAan(z) && (isKlaar('zw_pauzeer', z.id, z.bijgewerkt) || (/^exact$/i.test(z.match || '') && staatVan(stand, z.campagne, z.zoekwoord) === 'gepauzeerd'));
  const zw = zwRijen.map((z) => (netGestopt(z) ? { ...z, status: 'paused' } : z));
  const altKeuring = new Map(zw.map((z) => [z.id, keurAlternatieven(stand, z)]));
  const laatstBij = [...zw.map((z) => z.bijgewerkt), ...bev.map((b) => b.bijgewerkt)].filter(Boolean).sort().pop();
  const groepen = [...new Map(stKw.filter((k) => k.status === 'aan' && k.groep && !/gepauzeerd|verwijderd|paused|removed/i.test(k.groep_status || '')).map((k) => [`${k.campagne}|${k.groep}`, { campagne: k.campagne, groep: k.groep }])).values()];
  const soort = (s) => bev.filter((b) => b.soort === s);
  const kernRij = soort('kern')[0];
  const kern = kernRij?.data || {};
  const periode = kern.periode || zw[0]?.periode || kernRij?.periode || '';
  const terug = '<a class="btn small" href="#/marketing/zoekwoorden"><i data-lucide="search"></i> Zoekwoorden-matrix</a>';

  if (!zw.length && !bev.length) {
    c.innerHTML = `${kop('Marketing · Oordeel zoekwoorden & advertenties', terug)}
      <div class="mk-meting-let"><i data-lucide="alert-triangle"></i><span>${AFSPRAKEN_UITLEG}</span></div>
      ${leeg('Het oordeel over de zoekwoorden en advertenties is nog niet ingelezen.', 'scale')}`;
    return;
  }

  // Knoppen en stand per zoekwoord (zelfde op de kaart en in de pop-up)
  const zwActie = (z) => {
    const weg = /removed|verwijderd/i.test(z.status || '');
    return `${staatAan(z) && /^Slecht/.test(z.oordeel) ? doorKnop(acties, 'zw_pauzeer', z.id, 'Pauzeren', 'pause') : ''}${altKeuring.get(z.id).length ? doorKnopWoorden(acties, 'zw_toevoegen', z.id, 'Alternatief toevoegen', 'plus', altKeuring.get(z.id)) : ''}${paginaAanpassen(z) ? paginaHand(acties, z) : ''}${staatAan(z)
      ? (!/^Slecht/.test(z.oordeel) && !altKeuring.get(z.id).some((k) => k.ok) && !paginaAanpassen(z) ? `<span class="muted small">${z.oordeel === 'Goed' ? 'Loopt goed, niets nodig' : 'Laten lopen, niets nodig'}</span>` : '')
      : `<span class="badge"><i data-lucide="${weg ? 'trash-2' : 'pause'}"></i> ${weg ? 'Is verwijderd' : 'Is gestopt'}${altKeuring.get(z.id).some((k) => k.ok) ? ', alternatief kan nog' : ''}</span>`}${heeftOpenKeuze(z.zoekwoord) ? KEUZE_LINK : ''}`;
  };
  // Een gestopt zoekwoord waar niets meer aan te doen is, hoort meteen bij Historie
  const isAf = (z) => !staatAan(z) && !zwActie(z).includes('data-door=') && !isBezig('zw_pauzeer', z.id) && !isBezig('zw_toevoegen', z.id) && !heeftOpenKeuze(z.zoekwoord);
  const zwNu = zw.filter((z) => !isAf(z));
  const zwAf = zw.filter(isAf);

  // Tellers per oordeel (aantal + kosten), berekend uit de rijen zelf
  const telling = OORDELEN.map(([n, k, cls]) => {
    const l = zwNu.filter((z) => z.oordeel === n);
    return { n, k, cls, aantal: l.length, kosten: l.reduce((s, z) => s + Number(z.kosten_90d || 0), 0) };
  });
  const campagnes = [...new Set(zwNu.map((z) => z.campagne).filter(Boolean))];
  const k90 = kern.kosten_90d || {};
  const KAMP = { tapijten_afspraken: 'Tapijten Afspraken', performance_max: 'Performance Max', reinigen_reparatie: 'Reinigen & Reparatie', branding: 'Branding', shopping: 'Shopping' };

  const kernpunten = Array.isArray(kern.kernpunten) && kern.kernpunten.length ? `
    <div class="card"><h2>In het kort <span class="spacer"></span><span class="mk-echt">Google Ads, echte kosten</span></h2>
      <ol class="mk-kern">${kern.kernpunten.map((p) => `<li><b>${esc(p.kop)}</b> ${esc(p.tekst || '')}${/semrush/i.test(`${p.kop} ${p.tekst}`) ? ` ${SCHAT}` : ''}</li>`).join('')}</ol>
      ${k90.totaal ? `<p class="muted small">Kosten per campagne (90 dagen): ${Object.entries(KAMP).filter(([k]) => k90[k] != null).map(([k, n]) => `${esc(n)} <b>${money(k90[k])}</b>`).join(' · ')} · totaal <b>${money(k90.totaal)}</b>.</p>` : ''}
      ${bronRegel(kernRij?.bron, periode)}</div>` : '';

  const bijgewerktOp = (id) => bev.find((b) => b.id === id)?.bijgewerkt;
  const lijstVan = (s) => soort(s).map((b) => ({ ...(b.data || {}), _id: b.id }));
  const KLIK = '<span class="badge blue mk-eerst-ok" title="Er gebeurt pas iets na uw klik op de knop"><i data-lucide="zap"></i> Met één klik door te voeren</span>';
  const verv = lijstVan('vervanging');
  const kand = lijstVan('nieuwe_kandidaat');
  const uits = lijstVan('uitsluiting');
  const adv = lijstVan('advertentie');
  const nv = lijstVan('niet_vastgesteld');
  const wijz = lijstVan('wijziging');
  const bronVan = (s) => soort(s)[0]?.bron;
  const perVan = (s) => soort(s)[0]?.periode || periode;
  const tabel = (koppen, rijen) => `<div class="table-wrap"><table class="list mk-md-tabel"><thead><tr>${koppen.map((k) => `<th>${esc(k)}</th>`).join('')}</tr></thead><tbody>${rijen.join('')}</tbody></table></div>`;
  const vakKop = (titel, badge, uitleg) => `<div class="mk-vak-kop"><h2>${titel}</h2>${badge}<p class="muted small">${uitleg}</p></div>`;

  // Eén kaart: kop, cijfers, korte tekst, en onderaan wat u kunt doen. Lange tekst staat helemaal in de pop-up.
  const LANG = 150;
  const kaart = ({ kleur = '', titel, badge = '', sub = '', cijfers = '', tekst = '', pagina = '', meer = '', actie = '', gekeken = '', plek = '' }) => `<article class="mk-k${kleur ? ` mk-o-${kleur}` : ''}">
      <div class="mk-k-kop"><h3>${titel}</h3>${badge}</div>
      ${sub ? `<div class="muted small">${sub}</div>` : ''}
      ${cijfers ? `<div class="mk-zw-cijfers">${cijfers}</div>` : ''}
      ${plek}
      ${tekst ? `<p class="mk-k-tekst${meer ? ' mk-k-kort' : ''}">${tekst}</p>` : ''}
      ${pagina ? `<div class="mk-k-pag"><i data-lucide="link"></i> <span>${esc(pagina)}</span></div>` : ''}
      ${meer ? `<button type="button" class="mk-k-meer" data-meer="${meer}" aria-haspopup="dialog">Alles lezen <i data-lucide="chevron-right"></i></button>` : ''}
      ${gekeken}
      ${actie ? `<div class="mk-k-actie">${actie}</div>` : ''}</article>`;
  const raster = (kaarten) => `<div class="mk-kaarten">${kaarten.join('')}</div>`;
  const naarHistorie = (n) => `<p class="muted small">${n === 1 ? '1 afgerond punt staat' : `${num(n)} afgeronde punten staan`} in <button type="button" class="mk-k-meer" data-naar="logboek">Historie</button></p>`;
  // Eerst wat nog een klik van u vraagt, daaronder wat ergens op wacht. Wat klaar is staat alleen onder Historie
  const openVan = (l) => l.filter((x) => !x.klaar && x.actie.includes('data-door='));
  const afVan = (l) => l.filter((x) => x.klaar);
  const gesplitst = (alles) => {
    const af = afVan(alles); const l = alles.filter((x) => !af.includes(x));
    const open = openVan(l); const rest = l.filter((x) => !open.includes(x));
    return `${open.length ? `<h3 class="mk-tussen">Nog te beslissen <span class="badge blue">${open.length}</span></h3>${raster(open.map(kaart))}` : `<p class="mk-klaar-regel"><i data-lucide="check-circle"></i> Hier hoeft u nu niets te beslissen.</p>`}
      ${rest.length ? `<details class="mk-klap mk-rest"${open.length ? '' : ' open'}><summary>Hier loopt nog iets <span class="badge">${rest.length}</span></summary>${raster(rest.map(kaart))}</details>` : ''}
      ${af.length ? naarHistorie(af.length) : ''}`;
  };

  // Is een voorstel klaar? Dan staat alles al aan, of is het uitgesloten zonder dat er nog een keuze over openstaat.
  const klaarWoorden = (actie, id, keuring) => !isBezig(actie, id)
    && (isKlaar(actie, id, bijgewerktOp(id)) || (keuring.length > 0 && keuring.every((k) => !k.ok && !(k.uitgesloten && heeftOpenKeuze(k.woord)))));
  const klaarUits = (u) => !isBezig('uitsluiten', u._id) && (isKlaar('uitsluiten', u._id, bijgewerktOp(u._id)) || !keurUits(u).some((k) => k.ok));
  const klaarAdv = (a) => !isBezig('advertentie', a._id) && (isKlaar('advertentie', a._id, bijgewerktOp(a._id)) || ['gedaan', 'afgewezen', 'niets_nodig'].includes(a.stand?.status));
  // Net uitgevoerd: geen knop meer, wel wat er gedaan is
  const metKlaar = (actie, id, knop) => (!isBezig(actie, id) && isKlaar(actie, id, bijgewerktOp(id))
    ? `<div class="mk-door-cel">${AL_GEDAAN}${doorStand(alleActies.get(`oordeel:${actie}:${id}`))}</div>` : knop);
  const keuzeLink = (keuring) => (keuring.some((k) => k.uitgesloten && heeftOpenKeuze(k.woord)) ? KEUZE_LINK : '');
  const vervK = verv.map((v) => ({ gekeken: nagekekenRegel(gekekenBev(v._id)), klaar: isVervallen(v._id) || klaarWoorden('vervangen', v._id, keurLos(v.naar)), titel: `<span class="mk-van">${esc(v.van)}</span> <i data-lucide="arrow-right"></i> <span class="mk-door">${esc(v.naar)}</span>`,
    tekst: metSchat(v.bewijs), pagina: v.pagina, meer: String(v.bewijs || '').length > LANG ? `verv:${v._id}` : '',
    actie: metKlaar('vervangen', v._id, doorKnopWoorden(acties, 'vervangen', v._id, 'Vervangen', 'replace', keurLos(v.naar))) + keuzeLink(keurLos(v.naar)) }));
  const kandK = kand.map((k) => ({ gekeken: nagekekenRegel(gekekenBev(k._id)), plek: eigenPlekRegel(plekken, k.zoekwoord), klaar: isVervallen(k._id) || klaarWoorden('kandidaat', k._id, keurLos(k.zoekwoord)), titel: esc(k.zoekwoord), cijfers: `<span>Volume <b>${esc(k.volume || '–')}</b></span><span>Klikprijs <b>${esc(k.cpc || '–')}</b></span>`,
    tekst: `<b>Concurrenten in Google:</b> ${esc(k.concurrenten || '–')}${/schatting/i.test(k.concurrenten || '') ? '' : ` ${SCHAT}`}<br><b>Past bij Koreman:</b> ${esc(k.past || '–')}`, pagina: k.pagina,
    actie: metKlaar('kandidaat', k._id, doorKnopWoorden(acties, 'kandidaat', k._id, 'Toevoegen', 'plus', keurLos(k.zoekwoord))) + keuzeLink(keurLos(k.zoekwoord)) }));
  const uitsK = uits.map((u) => ({ gekeken: nagekekenRegel(gekekenBev(u._id)), klaar: isVervallen(u._id) || klaarUits(u), titel: esc(u.woord), sub: `Campagne: ${esc(u.campagne || '–')}`, cijfers: `<span><b>${esc(u.bedrag || '–')}</b> in 90 dagen</span>`,
    tekst: `${esc(u.toelichting || '')}${u.bron ? ` <span class="muted small">Bron: ${esc(u.bron)}</span>` : ''}`, actie: metKlaar('uitsluiten', u._id, doorKnopUitsluiten(acties, u._id, keurUits(u))) }));
  const advK = adv.map((a) => ({ gekeken: nagekekenRegel(gekekenBev(a._id)), klaar: isVervallen(a._id) || klaarAdv(a), titel: esc(a.onderwerp), badge: bevBadge(a.oordeel), tekst: a.voorstel ? `<b>Aanbeveling:</b> ${esc(a.voorstel)}` : esc(a.bevinding || ''),
    meer: `adv:${a._id}`, actie: a.voorstel ? `${advStand(a)}${ADV_STAND[a.stand?.status] ? '' : metKlaar('advertentie', a._id, doorKnop(acties, 'advertentie', a._id, 'Doorvoeren'))}` : '' }));

  const blokVerv = verv.length ? `${vakKop('Vervang dit door dat', KLIK, 'De belangrijkste vervangingen. Volumes en biedingen: Google Keyword Planner (Nederland), tenzij er Semrush (schatting) staat.')}
      ${gesplitst(vervK)}${bronRegel(bronVan('vervanging'), perVan('vervanging'))}` : '';
  const blokKand = kand.length ? `${vakKop('Nieuwe zoekwoorden die concurrenten wél hebben', `${SCHAT}${KLIK}`, `Koreman: echt gemeten (${plekBron(plekken)}). Concurrenten: gratis resultaten, tenzij er "adverteert" staat. Alle Semrush-cijfers zijn schattingen; "KP" = Google Keyword Planner.`)}
      ${gesplitst(kandK)}${bronRegel(bronVan('nieuwe_kandidaat'), perVan('nieuwe_kandidaat'))}` : '';
  const blokUits = uits.length ? `${vakKop('Uitsluitingswoorden', KLIK, 'Woorden waarbij de advertentie juist níet getoond moet worden. Bedrag = wat zoektermen met dit woord in 90 dagen kostten.')}
      ${gesplitst(uitsK)}${bronRegel(bronVan('uitsluiting'), perVan('uitsluiting'))}` : '';
  const blokAdv = adv.length ? `${vakKop('Advertenties, Performance Max en Shopping', '<span class="mk-echt">Google Ads + Google Analytics</span>', 'Wat we aan de advertenties zelf zagen, met de aanbeveling erbij.')}
      ${gesplitst(advK)}${bronRegel(bronVan('advertentie'), perVan('advertentie'))}` : '';

  const blokWijz = wijz.length && !log.length ? `<div class="card"><h2>Alle voorgestelde Google Ads-wijzigingen <span class="spacer"></span>${EERST_OK}</h2>
      <p class="muted small">Per wijziging goedkeuren; daarna voert Claude alleen de goedgekeurde uit. Aanbevolen volgorde: eerst W11 (meting), W1–W2 (links) en W3 (uitsluitingen).</p>
      ${tabel(['Nr', 'Voorgestelde wijziging', 'Status'], wijz.map((w) => `<tr><td><b>${esc(w.id)}</b></td><td>${esc(w.wijziging)}</td><td><span class="badge orange">${esc(w.status || 'voorstel - eerst goedkeuren')}</span></td></tr>`))}
      ${bronRegel(bronVan('wijziging'), perVan('wijziging'))}</div>` : '';

  const blokNv = nv.length ? `<details class="card mk-groep"><summary><b>Wat we niet konden vaststellen</b> <span class="muted small">${nv.length} punten, met oplossing</span></summary>
      ${raster(nv.map((n) => kaart({ titel: esc(n.wat), tekst: `${n.waarom ? `<b>Waarom niet:</b> ${esc(n.waarom)}` : ''}${n.oplossing ? `<br><b>Oplossing:</b> ${esc(n.oplossing)}` : ''}` })))}
      ${bronRegel(bronVan('niet_vastgesteld'), perVan('niet_vastgesteld'))}</details>` : '';

  const zwStatus = (z) => String(z.status || '').replace(/enabled/g, 'aan').replace(/paused/g, 'gepauzeerd').replace(/removed/g, 'verwijderd');
  const zwCijfers = (z) => `<span><b>${money(z.kosten_90d)}</b> kosten</span><span><b>${num(z.klikken_90d)}</b> klikken</span><span>Kwaliteit <b>${esc(z.qs || '–')}</b></span>`;

  // Alles wat achter "Alles lezen" zit
  const vindId = (l, id) => l.find((x) => String(x._id ?? x.id) === id);
  const DETAIL = {
    zw: (id) => { const z = vindId(zw, id); return ['Zoekwoord', `<div class="mk-pop-kop"><h3>${esc(z.zoekwoord)}</h3><div class="mk-badges">${oordeelBadge(z.oordeel)}</div><div class="muted small">${esc([z.match, z.campagne, zwStatus(z)].filter(Boolean).join(' · '))}</div><div class="mk-zw-cijfers">${zwCijfers(z)}</div></div>
      ${popBlok('Waarom dit oordeel', metSchat(z.onderbouwing))}${popBlok('Aanbeveling', z.alternatief ? metSchat(z.alternatief) : '')}${popBlok('Juiste pagina', esc(z.pagina || ''))}${popBlok('Doorvoeren', zwActie(z))}`]; },
    verv: (id) => { const v = vindId(verv, id); return ['Vervanging', `<div class="mk-pop-kop"><h3><span class="mk-van">${esc(v.van)}</span> → <span class="mk-door">${esc(v.naar)}</span></h3></div>
      ${popBlok('Waarom', metSchat(v.bewijs))}${popBlok('Pagina', esc(v.pagina || ''))}${popBlok('Doorvoeren', metKlaar('vervangen', v._id, doorKnopWoorden(acties, 'vervangen', v._id, 'Vervangen', 'replace', keurLos(v.naar))))}`]; },
    adv: (id) => { const a = vindId(adv, id); return ['Advertentiebevinding', `<div class="mk-pop-kop"><h3>${esc(a.onderwerp)}</h3><div class="mk-badges">${bevBadge(a.oordeel)}</div></div>
      ${popBlok('Wat we zagen', esc(a.bevinding || ''))}${popBlok('Aanbeveling', esc(a.voorstel || ''))}${popBlok('Stand', a.voorstel ? `${advStand(a)}${ADV_STAND[a.stand?.status] ? '' : metKlaar('advertentie', a._id, doorKnop(acties, 'advertentie', a._id, 'Doorvoeren'))}` : '')}${popBlok('Bron', esc(a.bron || ''))}`]; },
    log: (id) => { const w = log[Number(id)]; return [`Wijziging ${w.nr}`, wDetail(w)]; },
  };

  // Tabbladen: één onderwerp tegelijk. Het getal is wat nog een besluit vraagt.
  const zwKaart = (z) => kaart({ kleur: oordeelInfo(z.oordeel)[2], titel: esc(z.zoekwoord), badge: oordeelBadge(z.oordeel),
    sub: esc([z.match, z.campagne].filter(Boolean).join(' · ')), cijfers: zwCijfers(z), plek: eigenPlekRegel(plekken, z.zoekwoord), gekeken: nagekekenRegel(nagekeken.get(`zoekwoord:${z.id}`)), tekst: metSchat(z.onderbouwing), meer: `zw:${z.id}`, actie: zwActie(z) });
  // Historie: alles wat klaar is. Er wordt niets gewist.
  const AF = [['Gestopte zoekwoorden', zwAf.map(zwKaart)], ['Vervangingen', afVan(vervK).map(kaart)], ['Nieuwe woorden', afVan(kandK).map(kaart)],
    ['Uitsluitingen', afVan(uitsK).map(kaart)], ['Advertenties', afVan(advK).map(kaart)]].filter(([, l]) => l.length);
  const blokAf = AF.length ? `<div class="card"><h2>Afgeronde punten uit het oordeel</h2>
      <p class="muted small">Wat uitgevoerd, gestopt, uitgesloten of afgewezen is, verhuist meteen hierheen. Er wordt niets gewist.</p>
      ${AF.map(([naam, l]) => `<details class="mk-klap mk-rest"><summary>${naam} <span class="badge">${l.length}</span></summary>${raster(l)}</details>`).join('')}</div>` : '';
  const blokLog = `${log.length ? wijzigingenBlok(log, st) : ''}${blokAf}`;

  const zwOpen = zwNu.filter((z) => zwActie(z).includes('data-door=')).length;
  const blokZw = zw.length ? `
    <div class="stats mk-stats mk-oordeel-tellers">${telling.map((t) => `<button type="button" class="stat mk-teller mk-o-${t.cls}" data-o="${esc(t.n)}"><div class="num">${num(t.aantal)}</div><div class="lbl"><b>${esc(t.n)}</b><br>${money(t.kosten)}</div></button>`).join('')}</div>
    <div class="toolbar mk-filters">
      <button type="button" class="btn" id="f-alles">Alle oordelen</button>
      ${campagnes.length > 1 ? `<select id="f-camp" aria-label="Kies campagne"><option value="">Alle campagnes</option>${campagnes.map((n) => `<option value="${esc(n)}"${n === oFilter.campagne ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>` : ''}
      <span class="muted small" id="zw-tel"></span>
    </div>
    <div id="oordeel-tabel"></div>
    ${zwAf.length ? naarHistorie(zwAf.length) : ''}
    ${bronRegel(zw[0]?.bron ? `${zw[0].bron}; zoekvolumes Keyword Planner, concurrentieposities Semrush (schatting)` : '', periode)}` : '';
  const DELEN = [
    ['kort', 'In het kort', 'star', `${kernpunten}${blokWijz}${blokNv}`, 0],
    ['zoekwoorden', 'Zoekwoorden', 'search', blokZw, zwOpen],
    ['vervangen', 'Vervangen', 'replace', blokVerv, openVan(vervK).length],
    ['nieuw', 'Nieuwe woorden', 'plus', blokKand, openVan(kandK).length],
    ['uitsluiten', 'Uitsluiten', 'ban', blokUits, openVan(uitsK).length],
    ['advertenties', 'Advertenties', 'megaphone', blokAdv, openVan(advK).length],
    ['logboek', 'Historie', 'history', blokLog, 0],
  ].filter(([, , , inhoud]) => inhoud);
  if (!DELEN.some(([k]) => k === oFilter.deel)) oFilter.deel = DELEN[0]?.[0];

  c.innerHTML = `
    ${kop('Marketing · Oordeel zoekwoorden & advertenties', terug)}
    <div class="mk-meting-let"><i data-lucide="alert-triangle"></i><span><b>Er verandert pas iets in Google Ads nadat u op een knop klikt en het plan bevestigt.</b> ${AFSPRAKEN_UITLEG}
      <details class="mk-klap"><summary>Hoe leest u deze pagina?</summary>
        <p>Per zoekwoord waarop Koreman in Google Ads adverteert: wat het kostte, wat het opleverde en of het goed is, beter kan, vervangen of gestopt moet worden.
          Kosten, klikken en kwaliteitsscore zijn <span class="mk-echt">echte Google Ads-cijfers</span>${periode ? ` (${esc(periode)})` : ''}; posities van concurrenten zijn een ${SCHAT}. De positie van Koreman is echt gemeten (${plekBron(plekken)}). Kwaliteit gaat van 1 tot 10: 3 of lager is slecht.</p>
        <p>Testafspraken werden op 23 november en 22 december 2026 goed geteld, en reinigingsaanvragen via advertenties tellen mee sinds 29 november. Niet elke aanvraag wordt gezien, dus de mailbox en de agenda blijven leidend.
          Wat Google "conversies" noemt is meestal een klik op "plan uw bezoek" (tot half oktober: "iemand bleef 3 minuten op de site"), nog geen afspraak. Daarom is beoordeeld op kosten, kwaliteitsscore, echte zoektermen, koopintentie, zoekvolume, concurrentie en of er een passende pagina is.</p>
        <p>Dit oordeel wordt elke dinsdagochtend automatisch bijgewerkt${laatstBij ? ` (laatst: ${esc(tijdNL(laatstBij))})` : ''}. ${log.some((w) => w.uitgevoerd_op) ? 'Een deel van de voorstellen is na uw goedkeuring uitgevoerd; elke wijziging staat onder Historie, met hoe u het terugdraait.' : 'Er is nog niets veranderd in Google Ads.'}${kern.account ? ` Account: ${esc(kern.account)}${kern.opgesteld ? `, opgesteld ${datum(kern.opgesteld)}` : ''}.` : ''}</p>
      </details></span></div>
    <div class="mk-tabs" role="tablist">${DELEN.map(([k, naam, ic, , n]) => `<button type="button" role="tab" class="mk-tab" id="tab-${k}" aria-controls="deel-${k}" data-deel="${k}"><i data-lucide="${ic}"></i> ${naam}${n ? ` <span class="mk-tab-tel" title="Nog te beslissen">${n}</span>` : ''}</button>`).join('')}</div>
    ${DELEN.map(([k, , , inhoud]) => `<section class="mk-deel" role="tabpanel" id="deel-${k}" aria-labelledby="tab-${k}">${inhoud}</section>`).join('')}`;

  const toonDeel = () => {
    $$('.mk-tab', c).forEach((b) => { const aan = b.dataset.deel === oFilter.deel; b.classList.toggle('actief', aan); b.setAttribute('aria-selected', aan); });
    $$('.mk-deel', c).forEach((d) => { d.hidden = d.id !== `deel-${oFilter.deel}`; });
  };
  $$('.mk-tab', c).forEach((b) => { b.onclick = () => { oFilter.deel = b.dataset.deel; toonDeel(); }; });
  toonDeel();

  if (log.length) {
    const ex = $('#wz-excel', c); if (ex) ex.onclick = () => wijzigingenExcel(log, zw, st);
    const pr = $('#wz-print', c); if (pr) pr.onclick = () => wijzigingenPrint(log, zw, st);
  }
  c.onclick = (e) => {
    const n = e.target.closest('[data-naar]');
    if (n) { oFilter.deel = n.dataset.naar; toonDeel(); window.scrollTo(0, 0); return; }
    const m = e.target.closest('[data-meer]');
    if (m) {
      const [soortD, id] = m.dataset.meer.split(':'); const [titel, inhoud] = DETAIL[soortD](id);
      toonPop(inhoud, { kop: titel, klik: (ev, sluit) => { const k = ev.target.closest('[data-door]'); if (k) { sluit(); doorvoeren(k); } } });
      return;
    }
    const k = e.target.closest('[data-door]'); if (k) doorvoeren(k);
  };
  const doorvoeren = async (knop) => {
    const actie = knop.dataset.door; const id = Number(knop.dataset.id);
    const z = zw.find((x) => x.id === id); const b = (bev.find((x) => x.id === id) || {}).data || {};
    const vink = (woorden, aan = true) => `<div class="mk-door-keuze">${woorden.map((w) => `<label class="check"><input type="checkbox" name="w" value="${esc(w)}" ${aan ? 'checked' : ''}> ${esc(w)}</label>`).join('')}</div>`;
    // Een woord dat bewust gepauzeerd is, staat er wel bij maar niet vooraf aangevinkt
    const vinkKeuring = (keuring) => `<div class="mk-door-keuze">${keuring.filter((k) => k.ok).map((k) => `<label class="check"><input type="checkbox" name="w" value="${esc(k.woord)}" ${k.gepauzeerd ? '' : 'checked'}> ${esc(k.woord)}${k.gepauzeerd ? ' <span class="muted small">(staat nu gepauzeerd)</span>' : ''}</label>`).join('')}</div>
      ${keuring.some((k) => !k.ok) ? `<div style="margin-top:8px"><span class="mk-lbl">Niet voorgesteld</span>${redenen(keuring)}</div>` : ''}`;
    const gekozen = (form) => { const l = [...form.querySelectorAll('input[name=w]:checked')].map((i) => i.value); if (!l.length) { toast('Kies minstens één woord', 'error'); return false; } return l; };
    let uit = null;
    if (actie === 'zw_pauzeer' && z) uit = await doorvoerModal({ titel: `Zoekwoord pauzeren: ${z.zoekwoord}`,
      gebeurt: `Het zoekwoord <b>${esc(z.zoekwoord)}</b> wordt gepauzeerd in campagne ${esc(z.campagne || '')}. Het wordt niet verwijderd; weer aanzetten kan altijd.`,
      waarom: `${oordeelBadge(z.oordeel)} ${esc(z.onderbouwing || '')} <span class="muted">(${money(z.kosten_90d)} in 90 dagen, ${num(z.klikken_90d)} klikken)</span>` });
    else if (actie === 'zw_toevoegen' && z) uit = await doorvoerModal({ titel: `Beter zoekwoord toevoegen voor: ${z.zoekwoord}`,
      gebeurt: `De aangevinkte zoekwoorden worden als <b>exact zoekwoord</b> toegevoegd in de advertentiegroep van "${esc(z.zoekwoord)}" (${esc(z.campagne || '')}). Ze gaan meteen aan; het dagbudget van de campagne blijft gelijk.`,
      extra: `<div style="margin-top:12px"><span class="mk-lbl">Nieuwe zoekwoorden</span>${vinkKeuring(altKeuring.get(z.id))}</div>
        ${staatAan(z) ? `<label class="check" style="margin-top:8px"><input type="checkbox" name="pauzeer" ${/^Slecht/.test(z.oordeel) ? 'checked' : ''}> Het oude zoekwoord "${esc(z.zoekwoord)}" daarna pauzeren</label>` : ''}`,
      waarom: `${oordeelBadge(z.oordeel)} ${esc(z.onderbouwing || '')}<div style="margin-top:6px"><b>Aanbeveling:</b> ${esc(z.alternatief || '')}</div>`,
      lees: (form) => { const w = gekozen(form); return w === false ? false : { woorden: w, pauzeer: !!form.querySelector('input[name=pauzeer]')?.checked }; } });
    else if (actie === 'uitsluiten') uit = await doorvoerModal({ titel: 'Uitsluitingswoorden toevoegen',
      gebeurt: `De aangevinkte woorden worden als uitsluitingswoord toegevoegd aan: <b>${esc(b.campagne || '')}</b>. De advertentie wordt dan niet meer getoond als iemand zo'n woord intypt. Woorden die er al staan, worden overgeslagen.`,
      extra: `<div style="margin-top:12px"><span class="mk-lbl">Uitsluiten</span>${vink(keurUits(b).filter((k) => k.ok).map((k) => k.woord))}</div>`,
      waarom: `${esc(b.toelichting || '')}${b.bedrag ? ` <b>Kosten:</b> ${esc(b.bedrag)}` : ''}`,
      lees: (form) => { const w = gekozen(form); return w === false ? false : { woorden: w }; } });
    else if (actie === 'vervangen') uit = await doorvoerModal({ titel: 'Zoekwoord vervangen',
      gebeurt: `Nieuw: <b>${esc(b.naar || '')}</b> wordt als exact zoekwoord toegevoegd in dezelfde advertentiegroep (meteen aan, zelfde dagbudget).<br>Oud: <b>${esc(b.van || '')}</b> wordt gepauzeerd, niet verwijderd.<br>Is niet eenduidig welke groep bedoeld is, dan voert Claude het niet uit en meldt hij wat er handmatig moet.`,
      waarom: esc(b.bewijs || '') });
    else if (actie === 'kandidaat') {
      if (!groepen.length) { toast('Er zijn geen advertentiegroepen bekend die aan staan', 'error'); return; }
      uit = await doorvoerModal({ titel: `Nieuw zoekwoord toevoegen: ${b.zoekwoord || ''}`,
        gebeurt: `Het zoekwoord <b>${esc(b.zoekwoord || '')}</b> wordt als exact zoekwoord toegevoegd in de advertentiegroep die u hieronder kiest. Het gaat meteen aan; het dagbudget van de campagne blijft gelijk.`,
        extra: `<label class="field" style="margin-top:12px"><span>In welke advertentiegroep?</span><select name="groep">${groepen.map((g, i) => `<option value="${i}">${esc(g.campagne)} › ${esc(g.groep)}</option>`).join('')}</select></label>
          ${b.pagina ? `<p class="muted small">Passende pagina volgens het oordeel: ${esc(b.pagina)}. Kies een groep die naar een vergelijkbare pagina linkt.</p>` : ''}`,
        waarom: `Concurrenten: ${esc(b.concurrenten || '–')}. Volume: ${esc(b.volume || '–')}. Past bij Koreman: ${esc(b.past || '–')}`,
        lees: (form) => groepen[Number(form.querySelector('select[name=groep]').value)] });
    } else if (actie === 'advertentie') uit = await doorvoerModal({ titel: `Advertentie verbeteren: ${b.onderwerp || ''}`,
      gebeurt: `${esc(b.voorstel || '')}<br><br>Claude voert alleen uit wat hier letterlijk en eenduidig staat (bijvoorbeeld een link aanpassen of iets pauzeren). Nieuwe advertentieteksten schrijft hij niet zelf: dat meldt hij, zodat er een apart voorstel voor komt. Nieuwe advertenties worden altijd gepauzeerd aangemaakt.`,
      waarom: `${bevBadge(b.oordeel)} ${esc(b.bevinding || '')}` });
    if (!uit) return;
    const { data, error } = await sb.rpc('oordeel_doorvoeren', { p_actie: actie, p_id: id, p_keuzes: uit.keuzes || {}, p_opmerking: uit.opmerking });
    if (error) { toast(error.message, 'error'); return; }
    startUitvoer(data);
    toast('Goedgekeurd. Claude voert het nu uit; het resultaat verschijnt hier.', 'ok');
    renderOordeel(c);
  };
  if (!zw.length) return;
  const EERST = 24;
  const teken = () => {
    $('#f-alles', c).classList.toggle('primary', !oFilter.oordeel);
    $$('.mk-teller', c).forEach((b) => { const aan = b.dataset.o === oFilter.oordeel; b.classList.toggle('actief', aan); b.setAttribute('aria-pressed', aan); });
    const l = zwNu.filter((z) => (!oFilter.oordeel || z.oordeel === oFilter.oordeel) && (!oFilter.campagne || z.campagne === oFilter.campagne));
    const som = l.reduce((s, z) => s + Number(z.kosten_90d || 0), 0);
    const toon = oFilter.alles ? l : l.slice(0, EERST);
    $('#zw-tel', c).textContent = `${num(l.length)} zoekwoorden · ${money(som)} in 90 dagen`;
    $('#oordeel-tabel', c).innerHTML = l.length ? `${raster(toon.map(zwKaart))}
      ${l.length > toon.length ? `<p class="mk-meer"><button type="button" class="btn" id="zw-alles">Toon alle ${num(l.length)} zoekwoorden</button></p>` : ''}` : leeg('Geen zoekwoorden met dit oordeel.', 'filter-x');
    const m = $('#zw-alles', c); if (m) m.onclick = () => { oFilter.alles = true; teken(); };
    window.lucide?.createIcons();
  };
  $('#f-alles', c).onclick = () => { oFilter.oordeel = ''; teken(); };
  const fc = $('#f-camp', c); if (fc) fc.onchange = () => { oFilter.campagne = fc.value; teken(); };
  $$('.mk-teller', c).forEach((b) => { b.onclick = () => { oFilter.oordeel = oFilter.oordeel === b.dataset.o ? '' : b.dataset.o; teken(); }; });
  teken();
}
