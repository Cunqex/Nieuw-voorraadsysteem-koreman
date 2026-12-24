// Klopt het nog? De agents kijken elke dag alle aanbevelingen, zoekwoorden en punten uit het oordeel na (tabel marketing_herkeuringen).
// Hier staat ook de enige plek waar de positie van Koreman in Google vandaan komt: Search Console, nieuwste periode.
import { sb, esc, num, datum } from '../ui.js?v=20261224140417';
import { allesVeilig, veilig } from './marketing.js?v=20261224140417';

const STAND = { klopt: ['Klopt nog', 'green'], bijgewerkt: ['Bijgewerkt', 'blue'], aanpassen: ['Wordt aangepast', 'orange'], wachten: ['Nog even wachten', 'orange'], vervallen: ['Niet meer nodig', 'red'], onbekend: ['Zelf nakijken', 'orange'] };
export const standVan = (h) => (h.uitslag === 'aanpassen' && h.toegepast_op ? 'bijgewerkt' : h.uitslag);
const dagNL = (t) => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' });

// Laatste uitslag per punt, met als sleutel bijvoorbeeld "aanbeveling:62"
export async function laadNagekeken() {
  const rijen = await allesVeilig(() => sb.from('v_marketing_herkeuring').select('*').order('soort').order('item_id'));
  return new Map(rijen.map((h) => [`${h.soort}:${h.item_id}`, h]));
}
export const nietMeerNodig = (h) => h?.uitslag === 'vervallen';

// Eén regel met de uitslag en de datum; de reden en het bewijs klappen open
export function nagekekenRegel(h) {
  if (!h) return '<p class="mk-nagekeken muted small">Nog niet nagekeken; dat gebeurt bij de volgende dagelijkse ronde.</p>';
  const [t, k] = STAND[standVan(h)];
  const eerder = dagNL(h.beoordeeld_op) !== dagNL(h.op);
  return `<details class="mk-klap mk-nagekeken"><summary><span class="badge ${k}">${t}</span> <span class="muted small">nagekeken op ${datum(h.op)}</span></summary>
    <p>${esc(h.reden)}</p>${h.bewijs ? `<p class="muted small"><b>Bewijs:</b> ${esc(h.bewijs)}</p>` : ''}${eerder ? `<p class="muted small">Helemaal beoordeeld op ${datum(h.beoordeeld_op)}. Sindsdien veranderde er niets.</p>` : ''}</details>`;
}

// Tellingen in gewone taal, voor boven een lijst
export function nagekekenTelling(lijst) {
  const n = (s) => lijst.filter((h) => standVan(h) === s).length;
  const goed = n('klopt') + n('bijgewerkt');
  return [`<b>${num(goed)}</b> ${goed === 1 ? 'klopt' : 'kloppen'}${n('bijgewerkt') ? ` (waarvan ${num(n('bijgewerkt'))} bijgewerkt)` : ''}`,
    n('aanpassen') && `<b>${num(n('aanpassen'))}</b> ${n('aanpassen') === 1 ? 'wordt' : 'worden'} aangepast`, n('wachten') && `<b>${num(n('wachten'))}</b> ${n('wachten') === 1 ? 'kan' : 'kunnen'} beter wachten`,
    n('vervallen') && `<b>${num(n('vervallen'))}</b> niet meer nodig`, n('onbekend') && `<b>${num(n('onbekend'))}</b> zelf na te kijken`].filter(Boolean).join(' · ');
}

// Wat het nakijken op één dag opleverde (bericht van vandaag)
export async function nagekekenOpDag(runId) {
  const rijen = (await allesVeilig(() => sb.from('marketing_herkeuringen').select('id, soort, uitslag, toegepast_op, controleur').eq('run_id', runId).order('id'))).filter((h) => h.controleur !== 'afgekeurd');
  if (!rijen.length) return '';
  const rij = (soort, naam, link) => { const l = rijen.filter((h) => h.soort === soort); return l.length ? `<li><a href="${link}">${num(l.length)} ${naam}</a>: ${nagekekenTelling(l)}</li>` : ''; };
  return `<div class="card"><h2>Klopt alles nog?</h2><p class="muted small">Elke dag kijken de agents na of eerdere adviezen nog goed zijn. Bij elk punt staan de datum en de reden.</p>
    <ul class="mk-punten">${rij('aanbeveling', 'aanbevelingen', '#/marketing/aanbevelingen')}${rij('zoekwoord', 'zoekwoorden in Google Ads', '#/marketing/oordeel?deel=zoekwoorden')}${rij('adsbevinding', 'andere punten over de advertenties', '#/marketing/oordeel?deel=kort')}</ul></div>`;
}

// ---------- Eigen positie in Google ----------
export async function laadEigenPlek() {
  const rijen = await allesVeilig(() => sb.from('v_marketing_eigen_positie').select('*').order('zoekwoord'));
  return new Map(rijen.map((r) => [r.zoekwoord, r]));
}
export const plekVan = (plekken, woord) => plekken.get(String(woord || '').trim().toLowerCase());
const eersteVan = (plekken) => plekken.values().next().value;
export const plekBron = (plekken) => { const r = eersteVan(plekken); return r ? `Search Console, ${r.periode_van ? `${datum(r.periode_van)} t/m ${datum(r.periode_tot)}` : `${esc(r.periode)}, ingelezen op ${datum(r.bron_op)}`}` : 'Search Console, nog niet ingelezen'; };
// Voor op een kaart: "Koreman in Google: gemiddeld plek 19,1". Staan er twee woorden in ("a / b"), dan allebei.
export function eigenPlekRegel(plekken, tekst) {
  const woorden = String(tekst || '').split(/\s\/\s|,/).map((w) => w.trim()).filter(Boolean);
  const een = (w) => { const r = plekVan(plekken, w); return r ? `gemiddeld plek <b>${num(r.positie, 1)}</b>` : 'niet gemeten'; };
  return `<div class="mk-eigenplek" title="${plekBron(plekken)}"><b>Koreman in Google:</b> ${woorden.length > 1 ? woorden.map((w) => `${esc(w)} ${een(w)}`).join(', ') : een(woorden[0])}</div>`;
}
