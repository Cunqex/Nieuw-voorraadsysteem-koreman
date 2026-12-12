// Eén zoekbalk bovenin voor alles.
// - Op de lijsten van inkoop- en verkooporders filtert hij die lijst (de pagina heeft een verborgen veld met data-globaal).
// - Overal elders toont hij direct resultaten uit artikelen, verkooporders, inkooporders, klanten en leveranciers.
import { sb, $, esc, loadImages, artFoto, badge, SO_STATUS, PO_STATUS } from './ui.js?v=20261212132534';

const STANDAARD = 'Zoek overal: nummer, naam, maat (bv. 240x170), klant of leverancier…';
let timer = null; let laatste = ''; let keuze = -1; let items = []; let enterDoel = null; let enterTerm = '';

const veilig = (s) => s.replace(/[%,()"*\\]/g, ' ').trim();
// nummers die beginnen met wat je typt: 357 → 357, 3570–3579, 35700–35799 … (tot 7 cijfers)
const begintMet = (kol, t) => {
  const uit = [`${kol}.eq.${t}`];
  for (let extra = 1; t.length + extra <= 7; extra++) { const f = 10 ** extra; uit.push(`and(${kol}.gte.${Number(t) * f},${kol}.lte.${Number(t) * f + f - 1})`); }
  return uit;
};
// "240x170", "240 x 170", "240*170 cm", "240×170" → [240, 170]
export const leesMaat = (t) => { const m = String(t).trim().match(/^(\d{2,4})\s*(?:x|×|\*|bij)\s*(\d{2,4})(?:\s*cm)?$/i); return m ? [Number(m[1]), Number(m[2])] : null; };

// tekstpatroon voor een maat in naam/omschrijving: 240x170, 240 x 170, 240×170 (losse getallen, niet 2400)
const maatRe = (kol, a, b) => `${kol}.imatch."\\\\m${a} ?[x×*] ?${b}\\\\M"`;   // \\m en \\M: woordgrens (PostgREST haalt één backslash weg)
// artikelen die bij een tekst of maat horen (naam, nummer, of lengte × breedte in beide richtingen)
async function artikelIds(term, max = 300) {
  const t = veilig(term); const maat = leesMaat(t);
  let or;
  if (maat) { const [a, b] = maat; or = [`and(lengte_cm.eq.${a},breedte_cm.eq.${b})`, `and(lengte_cm.eq.${b},breedte_cm.eq.${a})`, maatRe('naam', a, b), maatRe('naam', b, a)]; }
  else or = [`artikelnummer.ilike.${t}%`, `naam.ilike.%${t}%`];
  return ((await sb.from('artikelen').select('id').or(or.join(',')).limit(max)).data || []).map((x) => x.id);
}

// verkoop- en inkooporders met een regel die bij de tekst of maat past (artikel of omschrijving op de regel)
export async function orderIdsViaRegels(term) {
  const t = veilig(term); if (t.length < 2 || /^\d+$/.test(t)) return { vk: new Set(), ik: new Set() };
  const maat = leesMaat(t);
  const oms = maat ? [maatRe('omschrijving', maat[0], maat[1]), maatRe('omschrijving', maat[1], maat[0])] : [`omschrijving.ilike.%${t}%`];
  const ids = await artikelIds(t);
  const metArt = ids.length ? [...oms, `artikel_id.in.(${ids.join(',')})`] : oms;
  const [vr, ir] = await Promise.all([
    sb.from('verkooporder_regels').select('verkooporder_id').or(metArt.join(',')).limit(1000),
    sb.from('inkooporder_regels').select('inkooporder_id').or(metArt.join(',')).limit(1000),
  ]);
  return { vk: new Set((vr.data || []).map((x) => x.verkooporder_id)), ik: new Set((ir.data || []).map((x) => x.inkooporder_id)) };
}

const lokaalDoel = () => document.querySelector('#main [data-globaal]');

// na elke paginawissel: placeholder aanpassen aan de pagina
export function zoekContext(view) {
  const doel = view.querySelector('[data-globaal]');
  const inp = $('#global-q');
  inp.placeholder = doel ? doel.dataset.globaal : STANDAARD;
  inp.setAttribute('aria-label', inp.placeholder);
  document.body.classList.toggle('zoek-lokaal', !!doel);
  if (doel) sluit();
}
export function wisZoeken() { $('#global-q').value = ''; sluit(); }

function lijstEl() {
  let el = $('#zoek-lijst');
  if (!el) { el = document.createElement('div'); el.id = 'zoek-lijst'; el.className = 'zoek-lijst'; el.setAttribute('role', 'listbox'); $('#global-search').appendChild(el); }
  return el;
}
function sluit() { const el = $('#zoek-lijst'); if (el) el.hidden = true; keuze = -1; }

async function zoek(term) {
  const t = veilig(term); const n = /^\d+$/.test(t) ? Number(t) : null; const like = `%${t}%`;
  const [klantIds, levIds] = await Promise.all([
    sb.from('klanten').select('id').ilike('naam', like).limit(30).then((r) => (r.data || []).map((x) => x.id)),
    sb.from('leveranciers').select('id').ilike('naam', like).limit(30).then((r) => (r.data || []).map((x) => x.id)),
  ]);
  const vkOr = [`klant_referentie.ilike.${like}`];
  if (n !== null) ['verkoopnummer', 'orderbev_nummer', 'factuurnummer', 'offertenummer'].forEach((k) => vkOr.push(...begintMet(k, t)));
  if (klantIds.length) vkOr.push(`klant_id.in.(${klantIds.join(',')})`);
  // deelfacturen hebben een eigen factuurnummer
  const deelIds = n !== null ? ((await sb.from('verkoop_facturen').select('verkooporder_id').or(begintMet('factuurnummer', t).join(',')).limit(30)).data || []).map((x) => x.verkooporder_id) : [];
  if (deelIds.length) vkOr.push(`id.in.(${deelIds.join(',')})`);
  const ikOr = [`referentie.ilike.${like}`];
  if (n !== null) ikOr.push(...begintMet('ordernummer', t));
  if (levIds.length) ikOr.push(`leverancier_id.in.(${levIds.join(',')})`);
  const maat = leesMaat(t);
  const artOr = maat ? [`and(lengte_cm.eq.${maat[0]},breedte_cm.eq.${maat[1]})`, `and(lengte_cm.eq.${maat[1]},breedte_cm.eq.${maat[0]})`, maatRe('naam', maat[0], maat[1]), maatRe('naam', maat[1], maat[0])]
    : [`artikelnummer.ilike.${t}%`, `naam.ilike.${like}`];
  const viaRegels = await orderIdsViaRegels(t);
  if (viaRegels.vk.size) vkOr.push(`id.in.(${[...viaRegels.vk].slice(0, 300).join(',')})`);
  if (viaRegels.ik.size) ikOr.push(`id.in.(${[...viaRegels.ik].slice(0, 300).join(',')})`);
  const [art, vk, ik, kl, lv] = await Promise.all([
    sb.from('artikelen').select('id, artikelnummer, naam, lengte_cm, breedte_cm, foto_pad, designs(hoofdfoto_pad)').or(artOr.join(',')).order('artikelnummer', { ascending: false }).limit(6),
    sb.from('verkooporders').select('id, verkoopnummer, orderbev_nummer, factuurnummer, offertenummer, status, klant_referentie, klanten(naam)').or(vkOr.join(',')).order('verkoopnummer', { ascending: false }).limit(9),
    sb.from('inkooporders').select('id, ordernummer, status, referentie, leveranciers(naam)').or(ikOr.join(',')).order('ordernummer', { ascending: false }).limit(5),
    sb.from('klanten').select('id, naam, nummer, postcode_plaats').or([`naam.ilike.${like}`, ...(n !== null ? begintMet('nummer', t) : [])].filter(Boolean).join(',')).order('naam').limit(5),
    sb.from('leveranciers').select('id, naam, land').ilike('naam', like).order('naam').limit(3),
  ]);
  // precies dezelfde nummers eerst
  const exact = (s) => [s.verkoopnummer, s.orderbev_nummer, s.factuurnummer, s.offertenummer].some((x) => String(x) === t);
  const vkL = (vk.data || []).sort((a, b) => Number(exact(b)) - Number(exact(a)));
  return { meerVk: vkL.length > 8, art: art.data || [], vk: vkL.slice(0, 8), ik: ik.data || [], kl: kl.data || [], lv: lv.data || [] };
}

function teken(r, term) {
  const el = lijstEl(); items = [];
  // Enter zonder iets te kiezen: de hele lijst van de eerste soort die gevonden is
  const q = encodeURIComponent(term); enterTerm = term;
  enterDoel = r.vk.length ? `#/verkoop?q=${q}` : r.art.length ? `#/artikelen?q=${q}` : r.ik.length ? `#/inkoop?q=${q}`
    : r.kl.length === 1 ? `#/klant/${r.kl[0].id}` : r.lv.length === 1 ? `#/leverancier/${r.lv[0].id}` : `#/artikelen?q=${q}`;
  const groep = (titel, rijen, maak) => (rijen.length ? `<div class="zl-groep">${titel}</div>${rijen.map((x) => { const [href, html] = maak(x); items.push(href); return `<a class="zl-item" role="option" href="${href}" data-i="${items.length - 1}">${html}</a>`; }).join('')}` : '');
  const docnrs = (s) => [s.orderbev_nummer && `OB ${s.orderbev_nummer}`, s.factuurnummer && `F ${s.factuurnummer}`, s.offertenummer && !s.orderbev_nummer && `OF ${s.offertenummer}`].filter(Boolean).join(' · ');
  const html = [
    groep('Verkooporders', r.vk, (s) => [`#/verkoop/${s.id}`, `<span class="zl-ic"><i data-lucide="file-text"></i></span><span class="zl-tekst"><b>Order ${s.verkoopnummer}</b> ${esc(s.klanten?.naam || '')}<small>${esc([docnrs(s), s.klant_referentie].filter(Boolean).join(' · '))}</small></span>${badge(SO_STATUS, s.status)}`]),
    groep('Artikelen', r.art, (a) => [`#/artikel/${a.id}`, `<span class="zl-foto">${artFoto(a) ? `<img data-path="${esc(artFoto(a))}" alt="">` : '<i data-lucide="image-off"></i>'}</span><span class="zl-tekst"><b>${esc(a.artikelnummer)}</b> ${esc(a.naam)}${a.lengte_cm && a.breedte_cm ? `<small>${Number(a.lengte_cm)} × ${Number(a.breedte_cm)} cm</small>` : ''}</span>`]),
    groep('Inkooporders', r.ik, (p) => [`#/inkoop/${p.id}`, `<span class="zl-ic"><i data-lucide="shopping-cart"></i></span><span class="zl-tekst"><b>PO ${p.ordernummer}</b> ${esc(p.leveranciers?.naam || '')}<small>${esc(p.referentie || '')}</small></span>${badge(PO_STATUS, p.status)}`]),
    groep('Klanten', r.kl, (k) => [`#/klant/${k.id}`, `<span class="zl-ic"><i data-lucide="user"></i></span><span class="zl-tekst"><b>${esc(k.naam)}</b><small>${esc([k.nummer && 'klant ' + k.nummer, k.postcode_plaats].filter(Boolean).join(' · '))}</small></span>`]),
    groep('Leveranciers', r.lv, (l) => [`#/leverancier/${l.id}`, `<span class="zl-ic"><i data-lucide="factory"></i></span><span class="zl-tekst"><b>${esc(l.naam)}</b><small>${esc(l.land || '')}</small></span>`]),
  ].join('');
  el.innerHTML = html || `<div class="zl-leeg">Niets gevonden voor "${esc(term)}".</div>`;
  if (r.vk.length) {
    items.push(`#/verkoop?q=${encodeURIComponent(term)}`);
    el.insertAdjacentHTML('beforeend', `<a class="zl-item zl-alles" href="${items.at(-1)}" data-i="${items.length - 1}"><i data-lucide="file-text"></i> Alle verkooporders met "${esc(term)}" naast elkaar bekijken <kbd>Enter</kbd></a>`);
  }
  items.push(`#/artikelen?q=${encodeURIComponent(term)}`);
  el.insertAdjacentHTML('beforeend', `<a class="zl-item zl-alles" href="${items.at(-1)}" data-i="${items.length - 1}"><i data-lucide="search"></i> Zoek "${esc(term)}" in alle artikelen</a>`);
  el.hidden = false; keuze = -1;
  if (window.lucide) window.lucide.createIcons();
  loadImages(el);
}

function markeer() { $$all('.zl-item').forEach((a) => a.classList.toggle('actief', Number(a.dataset.i) === keuze)); $$all('.zl-item.actief')[0]?.scrollIntoView({ block: 'nearest' }); }
const $$all = (s) => [...document.querySelectorAll(`#zoek-lijst ${s}`)];

export function initZoeken() {
  const inp = $('#global-q'); const form = $('#global-search');
  inp.placeholder = STANDAARD;
  inp.addEventListener('input', () => {
    const v = inp.value;
    const doel = lokaalDoel();
    if (doel) { doel.value = v; doel.dispatchEvent(new Event('input', { bubbles: true })); return; }
    clearTimeout(timer);
    if (v.trim().length < 2) { sluit(); return; }
    timer = setTimeout(async () => {
      const term = v.trim(); laatste = term;
      try { const r = await zoek(term); if (laatste === term && inp.value.trim() === term) teken(r, term); } catch (e) { console.error(e); }
    }, 220);
  });
  inp.addEventListener('keydown', (e) => {
    const lijst = $('#zoek-lijst'); if (!lijst || lijst.hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); keuze = Math.min(items.length - 1, keuze + 1); markeer(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); keuze = Math.max(-1, keuze - 1); markeer(); }
    else if (e.key === 'Escape') { sluit(); }
  });
  inp.addEventListener('focus', () => { const l = $('#zoek-lijst'); if (l && l.innerHTML && inp.value.trim().length >= 2 && !lokaalDoel()) l.hidden = false; });
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (lokaalDoel()) return;              // lijst filtert al terwijl je typt
    const q = inp.value.trim();
    if (q.length >= 2 && keuze < 0 && enterTerm !== q) {   // nog geen resultaten voor deze tekst: eerst zoeken
      clearTimeout(timer); laatste = q;
      try { teken(await zoek(q), q); } catch (err) { console.error(err); }
    }
    const href = keuze >= 0 ? items[keuze] : enterDoel && q ? enterDoel : `#/artikelen${q ? '?q=' + encodeURIComponent(q) : ''}`;
    location.hash = href; inp.value = ''; sluit(); inp.blur();
  };
  form.addEventListener('click', (e) => { if (e.target.closest('.zl-item')) { inp.value = ''; sluit(); } });
  document.addEventListener('mousedown', (e) => { if (!e.target.closest('#global-search')) sluit(); });
}
