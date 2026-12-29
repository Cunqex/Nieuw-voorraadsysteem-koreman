// Kaartjes voor verkoop- en inkooporders (zelfde stijl als de artikelkaarten).
import { otStatus } from './ondertapijt.js?v=20261229134309';
import { sb, check, esc, money, datum, badge, PO_STATUS, SO_STATUS, artFoto } from './ui.js?v=20261229134309';

// ---- Productie: wanneer hoort een inkooporder klaar te zijn ----
const vandaagIso = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const dagenTot = (d) => Math.round((new Date(String(d).slice(0, 10) + 'T00:00:00') - new Date(vandaagIso() + 'T00:00:00')) / 86400000);
const WACHT_OP_PRODUCTIE = ['verstuurd', 'bevestigd', 'in_productie'];
// Tekst als een bestelling binnen een week klaar hoort te zijn (of al over tijd is); anders null
export function prodMelding(p) {
  if (!p.productie_verwacht_op || p.productie_klaar_op || !WACHT_OP_PRODUCTIE.includes(p.status)) return null;
  const n = dagenTot(p.productie_verwacht_op);
  if (n > 7) return null;
  const tekst = n === 7 ? 'hoort over een week klaar te zijn' : n > 1 ? `hoort over ${n} dagen klaar te zijn` : n === 1 ? 'hoort morgen klaar te zijn'
    : n === 0 ? 'hoort vandaag klaar te zijn' : `had ${-n} ${n === -1 ? 'dag' : 'dagen'} geleden klaar moeten zijn`;
  return { dagen: n, laat: n < 0, tekst };
}
const prodRegel = (p) => {
  if (['ontvangen', 'geannuleerd', 'verzonden'].includes(p.status)) return '';
  if (p.productie_klaar_op) return `<div class="art-meta ord-prod"><i data-lucide="factory" class="ord-ic"></i> Klaar uit productie ${datum(p.productie_klaar_op)}</div>`;
  if (!p.productie_verwacht_op) return '';
  const m = prodMelding(p);
  return `<div class="art-meta ord-prod ${m ? (m.laat ? 'laat' : 'bijna') : 'later'}"><i data-lucide="${m ? 'bell' : 'hourglass'}" class="ord-ic"></i> ${m ? `Tapijt ${m.tekst}` : `Verwacht klaar ${datum(p.productie_verwacht_op)}`}</div>`;
};
// Meldingen voor het dashboard en de inkooporderlijst: alles wat binnen een week klaar hoort te zijn
export async function prodMeldingen() {
  const grens = new Date(); grens.setDate(grens.getDate() + 7);
  const { data, error } = await sb.from('inkooporders').select('id, ordernummer, status, referentie, productie_verwacht_op, productie_klaar_op, leveranciers(naam)')
    .in('status', WACHT_OP_PRODUCTIE).is('productie_klaar_op', null).not('productie_verwacht_op', 'is', null)
    .lte('productie_verwacht_op', grens.toISOString().slice(0, 10)).order('productie_verwacht_op');
  if (error) return [];
  return (data || []).map((p) => ({ ...p, _m: prodMelding(p) })).filter((p) => p._m);
}
export function prodMeldingenHtml(lijst) {
  if (!lijst.length) return '';
  return `<div class="prod-meld"><div class="prod-meld-kop"><i data-lucide="bell"></i> <b>${lijst.length === 1 ? '1 bestelling is bijna klaar uit de productie' : `${lijst.length} bestellingen zijn bijna klaar uit de productie`}</b></div>
    ${lijst.map((p) => `<div class="prod-meld-rij"><a href="#/inkoop/${p.id}" class="${p._m.laat ? 'laat' : ''}"><span><b>PO ${p.ordernummer}</b> ${esc(p.leveranciers?.naam || '')}${p.referentie ? ' · ' + esc(p.referentie) : ''}</span>
      <span>Tapijt ${esc(p._m.tekst)} <span class="muted">(${datum(p.productie_verwacht_op)})</span></span></a>
      <a class="btn small prod-meld-mail" href="#/doc/po/${p.id}?mail=status" target="_blank" title="Zet een mail aan de leverancier klaar"><i data-lucide="mail"></i> Status opvragen</a></div>`).join('')}</div>`;
}

// Haalt per order de regels op (artikelnaam + foto), voor de foto's en de inhoud op het kaartje.
export async function metRegels(rows, tabel, key) {
  const nodig = rows.filter((r) => !r._r);
  if (!nodig.length) return rows;
  const ids = nodig.map((r) => r.id);
  const delen = [];
  for (let i = 0; i < ids.length; i += 150) delen.push(ids.slice(i, i + 150));
  const out = (await Promise.all(delen.map((d) => sb.from(tabel)
    .select(`${key}, omschrijving, aantal, volgorde${tabel === 'verkooporder_regels' ? ', geleverd' : ''}, artikelen(artikelnummer, naam, foto_pad, designs(hoofdfoto_pad))`)
    .in(key, d).order('volgorde').order('id').limit(5000)))).flatMap(check);
  const per = new Map();
  out.forEach((l) => { const a = per.get(l[key]) || []; a.push(l); per.set(l[key], a); });
  nodig.forEach((r) => { r._r = per.get(r.id) || []; });
  return rows;
}

const fotoVan = (l) => artFoto(l.artikelen) || '';

function fotos(regels) {
  const paden = [...new Set(regels.map(fotoVan).filter(Boolean))];
  const toon = paden.slice(0, 3);
  if (!toon.length) return `<div class="ord-img leeg"><i data-lucide="${regels.length ? 'image-off' : 'file-plus'}"></i></div>`;
  const rest = paden.length - toon.length;
  return `<div class="ord-img n${toon.length}">${toon.map((p, i) => `<span><img data-path="${esc(p)}" alt="" loading="lazy">${rest > 0 && i === toon.length - 1 ? `<em>+${rest}</em>` : ''}</span>`).join('')}</div>`;
}

function inhoud(regels) {
  const namen = regels.map((l) => (l.artikelen ? `${l.artikelen.artikelnummer} ${l.artikelen.naam}` : l.omschrijving)).filter((x) => x && x.trim());
  if (!namen.length) return '<span class="muted">Nog geen regels</span>';
  const st = regels.reduce((x, l) => x + (Number(l.aantal) || 0), 0);
  return `${esc(namen[0])}${namen.length > 1 ? ` <span class="muted">+ ${namen.length - 1} meer</span>` : ''}<span class="ord-stuks">${st} st.</span>`;
}

export const soNummer = (s) => (s.factuurnummer ? 'F ' + s.factuurnummer : s.orderbev_nummer ? 'OB ' + s.orderbev_nummer : s.offertenummer ? 'OF ' + s.offertenummer : 'Concept');
const OPEN = ['bevestigd', 'geleverd', 'gefactureerd'];

export function vkKaart(s) {
  const t = s._t || {};
  const tot = Number(t.totaal || 0);
  const bet = Number(t.betaald || 0);
  const open = Math.max(0, tot - bet);
  const pct = tot ? Math.min(100, Math.round((bet / tot) * 100)) : 0;
  const nrs = [s.offertenummer && 'OF ' + s.offertenummer, s.orderbev_nummer && 'OB ' + s.orderbev_nummer, s.factuurnummer && 'F ' + s.factuurnummer].filter(Boolean);
  const hoofdNr = s.verkoopnummer ? `Order ${s.verkoopnummer}` : '';
  const geld = OPEN.includes(s.status) || s.status === 'betaald';
  return `<a class="art-card ord-card${s._controleren ? ' te-controleren' : s.bron === 'website' ? ' van-website' : s.bron === 'portaal' ? ' van-portaal' : ''}" href="#/verkoop/${s.id}"${s._controleren ? ' title="Betaling van het bankafschrift: nog nakijken"' : s.bron === 'website' ? ' title="Bestelling van de website"' : s.bron === 'portaal' ? ' title="Aangemaakt vanuit het Koreman Portaal"' : ''}>
    ${fotos(s._r || [])}
    <div class="art-body">
      <div class="ord-top"><span class="art-nr"><b class="ord-hoofdnr">${hoofdNr || 'Concept'}</b>${nrs.length ? `<span class="ord-docnrs">${nrs.join(' · ')}</span>` : ''}</span>${badge(SO_STATUS, s.status)}</div>
      <div class="art-naam">${esc(s.klanten?.naam || '–')}</div>
      ${'ondertapijt_klaar_op' in s && otStatus(s, s._r || []).letop ? '<div class="art-meta ord-ot"><i data-lucide="layers" class="ord-ic"></i> Ondertapijt meeleveren</div>' : ''}
      ${s._controleren ? '<div class="art-meta ord-controle"><i data-lucide="landmark" class="ord-ic"></i> Bank: nog nakijken</div>' : ''}
      <div class="art-meta">${[datum(s.orderdatum), s.klant_referentie].filter(Boolean).map(esc).join(' · ')}</div>
      <div class="art-meta ord-inhoud">${inhoud(s._r || [])}</div>
      <div class="art-foot ord-foot">
        <div><span class="art-prijs">${money(tot)}</span>${geld ? (open > 0.005 ? `<small class="ord-open">nog ${money(open)} open</small>` : '<small class="ord-ok">volledig betaald</small>') : '<small class="muted">offerte</small>'}</div>
        ${geld ? `<div class="ord-bet" title="${pct}% betaald"><div class="db-balk"><i style="width:${pct}%"></i></div><span>${pct}%</span></div>` : ''}
      </div>
    </div></a>`;
}

const lever = (p) => (/^\d{4}-\d{2}-\d{2}/.test(p.leverdatum || '') ? datum(p.leverdatum) : /^\d/.test(p.leverdatum || '') ? p.leverdatum : p.leverdatum ? 'z.s.m.' : '');

export function ikKaart(p) {
  const t = p._t || {};
  const v = p.verkooporders;
  const voor = v ? `${esc(v.klanten?.naam || p.klanten?.naam || 'klant')} <span class="muted">${v.orderbev_nummer ? 'OB ' + v.orderbev_nummer : v.offertenummer ? 'OF ' + v.offertenummer : ''}</span>`
    : p.voor_wie === 'klant' ? esc(p.klanten?.naam || 'klant') : 'Eigen voorraad';
  const lv = lever(p);
  return `<a class="art-card ord-card" href="#/inkoop/${p.id}">
    ${fotos(p._r || [])}
    <div class="art-body">
      <div class="ord-top"><span class="art-nr">PO ${p.ordernummer}</span>${badge(PO_STATUS, p.status)}</div>
      <div class="art-naam">${esc(p.leveranciers?.naam || '–')}</div>
      <div class="art-meta"><i data-lucide="user" class="ord-ic"></i> ${voor}</div>
      <div class="art-meta">Besteld ${datum(p.orderdatum) || '–'}${lv ? ` · levering ${esc(lv)}` : ''}${p.referentie ? ' · ' + esc(p.referentie) : ''}</div>
      <div class="art-meta ord-inhoud">${inhoud(p._r || [])}</div>
      ${prodRegel(p)}
      <div class="art-foot ord-foot">
        <div><span class="art-prijs">${t.totaal != null ? money(t.totaal, p.valuta) : '–'}</span>${Number(t.betaald) > 0 ? `<small class="muted">${money(t.betaald, p.valuta)} betaald</small>` : ''}</div>
      </div>
    </div></a>`;
}
