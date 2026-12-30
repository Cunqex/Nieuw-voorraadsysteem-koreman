import { sb, $, $$, toast, esc, comboSet, onopgeslagen, zetBewaker, confirmBox } from './ui.js?v=20261230150429';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js?v=20261230150429';
import * as dashboard from './pages/dashboard.js?v=20261230150429';
import * as artikelen from './pages/artikelen.js?v=20261230150429';
import * as designs from './pages/designs.js?v=20261230150429';
import * as relaties from './pages/relaties.js?v=20261230150429';
import * as inkoop from './pages/inkoop.js?v=20261230150429';
import * as verkoop from './pages/verkoop.js?v=20261230150429';
import * as stalen from './pages/stalen.js?v=20261230150429';
import * as instellingen from './pages/instellingen.js?v=20261230150429';
import * as importeren from './pages/importeren.js?v=20261230150429';
import * as rapportage from './pages/rapportage.js?v=20261230150429';
import * as voorraadwaarde from './pages/voorraadwaarde.js?v=20261230150429';
import * as reiniging from './pages/reiniging.js?v=20261230150429';
import * as reviews from './pages/reviews.js?v=20261230150429';
import * as telling from './pages/telling.js?v=20261230150429';
import * as kasboek from './pages/kasboek.js?v=20261230150429';
import * as boekhouding from './pages/boekhouding.js?v=20261230150429';
import * as marketing from './pages/marketingindeling.js?v=20261230150429';
import * as docs from './docs.js?v=20261230150429';
import { prodMeldingen } from './orderkaart.js?v=20261230150429';
import { initZoeken, zoekContext, wisZoeken } from './zoeken.js?v=20261230150429';

// route-patroon → handler(container, params)
const routes = [
  [/^\/?$/, dashboard.render],
  [/^\/artikelen$/, artikelen.renderList],
  [/^\/artikel\/(new|\d+)$/, artikelen.renderDetail],
  [/^\/designs$/, designs.renderList],
  [/^\/design\/(new|\d+)$/, designs.renderDetail],
  [/^\/klanten$/, (c) => relaties.renderList(c, 'klanten')],
  [/^\/klant\/(\d+)$/, (c, p) => relaties.renderKlant(c, p)],
  [/^\/leveranciers$/, (c) => relaties.renderList(c, 'leveranciers')],
  [/^\/leverancier\/(\d+)$/, (c, p) => relaties.renderLeverancier(c, p)],
  [/^\/inkoop$/, inkoop.renderList],
  [/^\/inkoop\/(\d+)$/, inkoop.renderDetail],
  [/^\/verkoop$/, verkoop.renderList],
  [/^\/verkoop\/(\d+)$/, verkoop.renderDetail],
  [/^\/stalen$/, stalen.render],
  [/^\/instellingen$/, instellingen.render],
  [/^\/importeren$/, importeren.render],
  [/^\/rapportage$/, rapportage.render],
  [/^\/rapportage\/voorraad$/, voorraadwaarde.render],
  [/^\/voorraadwaarde$/, voorraadwaarde.render],
  [/^\/reviews$/, reviews.render],
  [/^\/reiniging$/, reiniging.renderList],
  [/^\/reiniging\/(\d+)$/, reiniging.renderDetail],
  [/^\/telling$/, telling.render],
  [/^\/kasboek$/, kasboek.render],
  [/^\/kasboek\/kosten$/, boekhouding.renderKosten],
  [/^\/kasboek\/bank$/, boekhouding.renderBank],
  [/^\/kasboek\/totaal$/, boekhouding.renderTotaal],
  [/^\/telling\/correcties$/, telling.renderCorrecties],
  // Alle adressen van Marketing, met hun tabbladen, staan in marketingindeling.js
  [/^(\/marketing(?:\/(?:concurrent\/(\d+)|[a-z]+))?)$/, (c, [pad, id], q) => marketing.renderMarketing(c, pad, [id], q)],
];

let laatstePad = null;
// Zoekwoord per lijst onthouden: het blijft staan (ook na het openen van een artikel of order en weer terug) tot je het zelf weghaalt
const zoekGeheugen = () => { try { return JSON.parse(sessionStorage.getItem('zoek-per-lijst') || '{}'); } catch { return {}; } };
const onthoudZoek = (pad, w) => { const g = zoekGeheugen(); if (w) g[pad] = w; else delete g[pad]; try { sessionStorage.setItem('zoek-per-lijst', JSON.stringify(g)); } catch { /* geen opslag */ } };
const BALK_LIJST = /^\/(verkoop|inkoop)$/;   // lijsten die met de zoekbalk bovenin gefilterd worden
let routeToken = 0;
// Bolletje in het menu bij Inkooporders: hoeveel bestellingen horen binnen een week klaar te zijn (hooguit eens per minuut opnieuw geteld)
let meldTijd = 0;
async function menuMelding() {
  if (Date.now() - meldTijd < 60000) return;
  meldTijd = Date.now();
  const link = document.querySelector('#sidebar a[href="#/inkoop"]');
  const n = link ? (await prodMeldingen().catch(() => [])).length : 0;
  let b = link?.querySelector('.nav-teller');
  if (!n) b?.remove();
  else { if (!b) { b = document.createElement('b'); b.className = 'nav-teller'; link.appendChild(b); }
  b.textContent = n; b.title = n === 1 ? '1 bestelling is bijna klaar uit de productie' : `${n} bestellingen zijn bijna klaar uit de productie`; }
  // Reviews: hoeveel klanten staan klaar voor een reviewverzoek
  const rl = document.querySelector('#sidebar a[href="#/reviews"]'); if (rl) {
    const k = await reviews.aantalKlaar(); let t = rl.querySelector('.nav-teller');
    if (!k) t?.remove(); else { if (!t) { t = document.createElement('b'); t.className = 'nav-teller'; rl.appendChild(t); } t.textContent = k; t.title = `${k} klant${k === 1 ? '' : 'en'} klaar voor een reviewverzoek`; }
  }
  // Marketing: hoeveel aanbevelingen en acties wachten op een besluit
  const ml = document.querySelector('#sidebar a[href="#/marketing/aanbevelingen"]'); if (ml) {
    const k = await marketing.aantalTeDoen().catch(() => 0); let t = ml.querySelector('.nav-teller');
    if (!k) t?.remove(); else { if (!t) { t = document.createElement('b'); t.className = 'nav-teller'; ml.appendChild(t); } t.textContent = k; t.title = `${k} ${k === 1 ? 'punt wacht' : 'punten wachten'} op uw besluit`; }
  }
}

async function route(opts = {}) {
  const hash = location.hash.slice(1) || '/';
  const [path, qs] = hash.split('?');
  const query = Object.fromEntries(new URLSearchParams(qs || ''));

  // Documentweergave (inkooporder / offerte / orderbevestiging / factuur)
  const dm = path.match(/^\/doc\/(po|so|rn)\/(\d+)(?:\/(\w+))?$/);
  if (dm) {
    document.body.classList.add('doc-mode');
    $('#doc').classList.remove('hidden');
    await docs.render($('#doc'), dm[1], Number(dm[2]), dm[3], query);
    return;
  }
  document.body.classList.remove('doc-mode');
  if (path !== laatstePad) {
    if (BALK_LIJST.test(laatstePad || '')) onthoudZoek(laatstePad, $('#global-q').value.trim());   // zoekwoord van de orderlijst bewaren
    wisZoeken();   // andere pagina: zoekbalk leeg
    if (BALK_LIJST.test(path)) { const w = query.q || zoekGeheugen()[path]; if (w) $('#global-q').value = w; }   // terug op de lijst: zelfde zoekwoord
  }
  if (!query.q && !BALK_LIJST.test(path) && zoekGeheugen()[path]) query.q = zoekGeheugen()[path];
  laatstePad = path;
  $('#doc').classList.add('hidden');
  $('#doc').innerHTML = '';

  closeMenu();
  $$('#sidebar a').forEach((a) => {
    const target = a.getAttribute('href').slice(1);
    const first = '/' + (path.split('/')[1] || '');
    const tfirst = '/' + (target.split('/')[1] || '');
    const same = tfirst === first || (tfirst === '/artikelen' && first === '/artikel') || (tfirst === '/designs' && first === '/design')
      || (tfirst === '/klanten' && first === '/klant') || (tfirst === '/leveranciers' && first === '/leverancier');
    // Marketing heeft eigen menu-items: de indeling weet welk item bij dit adres hoort
    const mk = first === '/marketing' ? target === marketing.menuVan(path, query) : null;
    a.classList.toggle('active', mk ?? same);
  });
  menuMelding();

  // Elke weergave wordt in een NIEUW element opgebouwd en pas daarna getoond.
  // Zo blijven er nooit oude klik-handlers hangen (voorheen ging een knop
  // daardoor meerdere keren af) en flikkert de pagina niet bij verversen.
  const main = $('#main');
  const token = ++routeToken;
  const view = document.createElement('div');
  view.className = path.startsWith('/marketing') ? 'view mk-view' : 'view';  // mk-view: tabellen passen altijd, tekst loopt door
  main.classList.add('loading');
  let found = false;
  for (const [re, handler] of routes) {
    const m = path.match(re);
    if (!m) continue;
    found = true;
    try {
      await handler(view, m.slice(1), query);
    } catch (e) {
      console.error(e);
      view.innerHTML = `<div class="card"><h2>Er ging iets mis</h2><p>${esc(e.message || e)}</p><p><button class="btn" onclick="location.reload()">Pagina opnieuw laden</button></p></div>`;
    }
    break;
  }
  if (!found) view.innerHTML = '<div class="card">Pagina niet gevonden. <a href="#/">Naar overzicht</a></div>';
  if (token !== routeToken) return; // er is intussen al een nieuwere weergave gevraagd
  const keep = opts.keepScroll ? captureState(main) : null;
  const y = window.scrollY;
  main.replaceChildren(view);
  main.classList.remove('loading');
  zoekContext(view);
  // lijst met een eigen zoekveld: zoekwoord terugzetten en bijhouden
  const zq = view.querySelector('input#q:not([type=hidden])');
  if (zq) {
    const w = zoekGeheugen()[path];
    if (w && !zq.value) { zq.value = w; zq.dispatchEvent(new Event('input', { bubbles: true })); }
    zq.addEventListener('input', () => onthoudZoek(path, zq.value.trim()));
    zq.addEventListener('search', () => onthoudZoek(path, zq.value.trim()));   // kruisje in het zoekveld
  }
  if (keep) { restoreState(view, keep); window.scrollTo(0, y); } else window.scrollTo(0, 0);
}

// Onthoud bij verversen wat de gebruiker aan het typen was (focus + nog niet opgeslagen velden)
function keyOf(el) {
  const regel = el.closest('[data-regel]');
  if (regel && el.dataset.f) return `[data-regel="${regel.dataset.regel}"] [data-f="${el.dataset.f}"]`;
  const form = el.closest('form[id]');
  if (form && el.name) return `#${form.id} [name="${el.name}"]`;
  if (el.id) return '#' + el.id;
  return null;
}
function captureState(root) {
  const dirty = [];
  $$('input, textarea, select', root).forEach((el) => {
    if (el.type === 'file' || el.type === 'checkbox' || el.classList.contains('combo-q')) return;
    const changed = el.tagName === 'SELECT' ? [...el.options].some((o) => o.selected !== o.defaultSelected) : el.value !== el.defaultValue;
    const key = changed && keyOf(el);
    if (key) dirty.push([key, el.value]);
  });
  const act = document.activeElement && root.contains(document.activeElement) ? keyOf(document.activeElement) : null;
  return { dirty, act };
}
function restoreState(view, { dirty, act }) {
  dirty.forEach(([key, val]) => {
    const el = view.querySelector(key);
    if (!el || el.value === val) return;
    el.value = val;
    const combo = el.closest('.combo');
    if (combo) comboSet(combo, val);
  });
  if (act) { const el = view.querySelector(act); if (el) { el.focus(); el.select?.(); } }
}

function closeMenu() {
  $('#sidebar').classList.remove('open');
  $('#backdrop').classList.remove('open');
}

// Lijn-iconen: vervang <i data-lucide="..."> door SVG, ook na elke schermwissel
let iconTimer;
function refreshIcons() {
  clearTimeout(iconTimer);
  iconTimer = setTimeout(() => {
    if (window.lucide && document.querySelector('i[data-lucide]')) window.lucide.createIcons();
  }, 0);
}
new MutationObserver(refreshIcons).observe(document.body, { childList: true, subtree: true });
refreshIcons();

async function showApp(session) {
  if (!session) {
    $('#app').classList.add('hidden');
    $('#login').classList.remove('hidden');
    return;
  }
  $('#login').classList.add('hidden');
  $('#app').classList.remove('hidden');
  $('#user-email').textContent = session.user.email;
  $('#user-initials').textContent = session.user.email.slice(0, 2);
  await route();
}

// ---------- Init ----------
if (SUPABASE_URL.includes('JOUW-PROJECT') || SUPABASE_ANON_KEY.includes('JOUW-')) {
  document.body.innerHTML = `<div class="login"><div class="login-box"><h1>Nog niet ingesteld</h1>
    <p>Vul in <code>js/config.js</code> de Supabase anon key in.</p></div></div>`;
} else {
  $('#login-form').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    $('#login-msg').textContent = 'Bezig…';
    const { error } = await sb.auth.signInWithPassword({ email: f.email.value, password: f.password.value });
    $('#login-msg').textContent = error ? 'Inloggen mislukt: ' + error.message : '';
  };
  $('#logout').onclick = async () => { try { localStorage.removeItem('media-urls-v1'); } catch { /* geen opslag */ } await sb.auth.signOut(); };
  $('#menu-toggle').onclick = () => { $('#sidebar').classList.add('open'); $('#backdrop').classList.add('open'); };
  $('#backdrop').onclick = closeMenu;
  initZoeken();

  let current = null;
  sb.auth.onAuthStateChange((_ev, session) => {
    const id = session?.user?.id || null;
    if (id === current) return;
    current = id;
    showApp(session);
  });
  // Waarschuwen als je weggaat terwijl er nog niet-opgeslagen wijzigingen zijn
  let vorigeHash = location.hash;
  window.addEventListener('hashchange', async () => {
    if (!current) return;
    if (onopgeslagen()) {
      const doel = location.hash;
      history.replaceState(null, '', vorigeHash || '#/');
      const ok = await confirmBox('Je hebt wijzigingen die nog niet zijn opgeslagen. Wil je deze pagina verlaten zonder op te slaan?', 'Verlaten zonder opslaan');
      if (!ok) return;
      zetBewaker(null);
      location.hash = doel;
      return;
    }
    vorigeHash = location.hash;
    zetBewaker(null);
    route();
  });
  window.addEventListener('beforeunload', (e) => { if (onopgeslagen()) { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('app:refresh', () => { if (current) route({ keepScroll: true }); });
  const { data } = await sb.auth.getSession();
  if (!data.session) showApp(null);
}

window.addEventListener('unhandledrejection', (e) => {
  if (e.reason?.message) toast(e.reason.message, 'error');
});
