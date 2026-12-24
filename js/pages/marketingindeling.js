// Indeling van Marketing: vijf onderdelen in het menu, elk met een paar tabbladen.
// De tabbladen gebruiken de bestaande pagina's; alle oude adressen blijven werken.
import { esc, sb } from '../ui.js?v=20261224140417';
import * as marketing from './marketing.js?v=20261224140417';
import { renderTeam } from './marketingteam.js?v=20261224140417';
import { openActies, renderTeDoen } from './marketingacties.js?v=20261224140417';
import { laadNagekeken, nietMeerNodig } from './marketingnagekeken.js?v=20261224140417';
import { renderGegevens } from './marketinggegevens.js?v=20261224140417';

const team = (deel) => ({ pad: '/marketing/team', deel, render: (c, p, q) => renderTeam(c, p, { ...q, deel }) });
const ONDERDELEN = [
  { menu: '/marketing', naam: 'Vandaag', tabs: [
    { ...team('vandaag'), naam: 'Bericht van vandaag', icoon: 'newspaper' },
    { ...team('agents'), naam: 'De 14 agents', icoon: 'users' },
    { ...team('controles'), naam: 'Controles', icoon: 'list-checks' },
    { ...team('meldingen'), naam: 'Meldingen en bronnen', icoon: 'bell' }] },
  { menu: '/marketing/aanbevelingen', naam: 'Te doen', tabs: [
    { pad: '/marketing/aanbevelingen', naam: 'Acties en aanbevelingen', icoon: 'lightbulb', render: renderTeDoen },
    { pad: '/marketing/plan', naam: 'Planning', icoon: 'calendar-range', render: marketing.renderPlan },
    { ...team('opbrengst'), naam: 'Wat het opleverde', icoon: 'euro' }] },
  { menu: '/marketing/oordeel', naam: 'Google Ads', tabs: [
    { pad: '/marketing/oordeel', naam: 'Oordeel en verbeteren', icoon: 'scale', render: marketing.renderOordeel },
    { pad: '/marketing/advertenties', naam: 'Campagnes en kosten', icoon: 'megaphone', render: marketing.renderAdvertenties }] },
  { menu: '/marketing/zoekresultaten', naam: 'Google en concurrenten', tabs: [
    { pad: '/marketing/zoekresultaten', naam: 'Onze plek in Google', icoon: 'search', render: marketing.renderZoekresultaten },
    { pad: '/marketing/zoekwoorden', naam: 'Zoekwoorden vergelijken', icoon: 'table-2', render: marketing.renderZoekwoorden },
    { pad: '/marketing/concurrenten', naam: 'Concurrenten', icoon: 'target', render: marketing.renderConcurrenten },
    { pad: '/marketing/concurrentadvertenties', naam: 'Hun advertenties', icoon: 'megaphone', render: marketing.renderConcurrentAdvertenties }] },
  { menu: '/marketing/cijfers', naam: 'Cijfers en verslagen', tabs: [
    { pad: '/marketing/cijfers', naam: 'Overzicht', icoon: 'gauge', render: marketing.renderOverzicht },
    { pad: '/marketing/historie', naam: 'Per week', icoon: 'history', render: marketing.renderHistorie },
    { pad: '/marketing/rapport', naam: 'Weekverslagen', icoon: 'file-text', render: marketing.renderRapport },
    { pad: '/marketing/gegevens', naam: 'Alle gegevens', icoon: 'database', render: renderGegevens }] },
];
const profiel = { pad: '/marketing/concurrent', render: marketing.renderProfiel };

function zoek(path, query = {}) {
  if (path.startsWith('/marketing/concurrent/')) {
    const deel = ONDERDELEN.find((o) => o.tabs.some((t) => t.pad === '/marketing/concurrenten'));
    return { deel, tab: deel.tabs.find((t) => t.pad === '/marketing/concurrenten'), render: profiel.render };
  }
  const pad = path === '/marketing' ? '/marketing/team' : path;
  const alle = ONDERDELEN.flatMap((deel) => deel.tabs.map((tab) => ({ deel, tab, render: tab.render }))).filter((x) => x.tab.pad === pad);
  return alle.find((x) => x.tab.deel && x.tab.deel === query.deel) || alle[0] || null;
}
// Welk menu-item hoort bij dit adres?
export const menuVan = (path, query) => zoek(path, query)?.deel.menu;

export async function renderMarketing(c, path, params, query = {}) {
  const gevonden = zoek(path, query);
  if (!gevonden) { c.innerHTML = '<div class="card">Pagina niet gevonden. <a href="#/marketing">Naar Marketing</a></div>'; return; }
  const { deel, tab, render } = gevonden;
  const dag = deel.menu === '/marketing' && query.run ? `&run=${encodeURIComponent(query.run)}` : '';
  const href = (t) => `#${t.pad}${t.deel ? `?deel=${t.deel}${dag}` : ''}`;
  c.innerHTML = `<div class="page-head mk-deelkop"><h1>${esc(deel.naam)}</h1></div>
    <nav class="mk-deeltabs" aria-label="${esc(deel.naam)}">${deel.tabs.map((t) => `<a href="${href(t)}"${t === tab ? ' class="actief" aria-current="page"' : ''}><i data-lucide="${t.icoon}"></i> ${esc(t.naam)}</a>`).join('')}</nav>
    <div class="mk-inhoud"></div>`;
  marketing.laadFouten.clear();
  const inhoud = c.querySelector('.mk-inhoud');
  await render(inhoud, params, query);
  // Een tabel die niet geladen kon worden, mag nooit lijken op "er is niets"
  if (marketing.laadFouten.size) inhoud.insertAdjacentHTML('beforebegin', `<div class="mk-meting-let mk-laadfout" role="alert"><i data-lucide="alert-triangle"></i><span><b>Een deel van de gegevens kon niet worden geladen.</b> Wat hieronder staat is dus niet compleet; er is niets gewist. <button type="button" class="btn small" onclick="location.reload()">Opnieuw laden</button></span></div>`);
}

// Teller in het menu: open aanbevelingen die volgens de dagelijkse controle nog nodig zijn, plus losse acties van het team
export async function aantalTeDoen() {
  const [{ data }, acties, nagekeken] = await Promise.all([
    sb.from('marketing_aanbevelingen').select('id').eq('status', 'open'), openActies(), laadNagekeken()]);
  return (data || []).filter((a) => !nietMeerNodig(nagekeken.get(`aanbeveling:${a.id}`))).length + acties.length;
}
