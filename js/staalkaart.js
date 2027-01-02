// Staalkaart (B2B): het kaartje aan de stalen, zoals het Canva-ontwerp "B2B Stalen".
// Gegevens komen van de B2B-productpagina op koremanmaastricht.nl (collectie, compositie,
// maakwijze, knoopdichtheid, prijs per m², maatwerk per m²). De QR-code linkt naar die pagina,
// de streepjescode is het artikelnummer (Code 128) zodat de voorraad te scannen is.
import { sb, check, esc, $, toast, kleurenTekst, artFoto } from './ui.js?v=20270102150645';
import { WEG, volgGebruiker, kaartWaarde, naVinkjes, keuzeSelect, zetWaarde, materiaalKeuze, METHODES_EN, KNOOP_EN, MATERIALEN_EN } from './keuzes.js?v=20270102150645';

const SITE = 'https://www.koremanmaastricht.nl';
export const productUrl = (handle) => `${SITE}/products/${handle}`;
// Inkoopcode op de kaart: 60 + inkoopprijs per m² afgerond op hele euro's + 4 (bv. € 398,16 per m² -> 603984)
// Inkoopprijs per m² van het artikel. Volgorde: de zelf ingevulde inkoopprijs per m² op het artikel,
// anders de laatste inkooporderregel (kostprijs in euro per stuk ÷ m²), anders inkoopprijs per stuk ÷ m².
// Zonder maat: de inkoopprijs per stuk. Met bron, zodat je in het venster ziet waar de code vandaan komt.
export async function inkoopInfo(a) {
  const opp = a.lengte_cm && a.breedte_cm ? (Number(a.lengte_cm) * Number(a.breedte_cm)) / 10000 : null;
  if (a.inkoopprijs_m2 != null && Number(a.inkoopprijs_m2) > 0) return { m2: Number(a.inkoopprijs_m2), bron: 'inkoopprijs per m² van het artikel' };
  let stuk = null;
  try {
    const { data } = await sb.from('v_inkoopregel_kostprijs').select('inkoopregel_id, kostprijs_eur_stuk').eq('artikel_id', a.id).order('inkoopregel_id', { ascending: false }).limit(1);
    if (Number(data?.[0]?.kostprijs_eur_stuk) > 0) stuk = Number(data[0].kostprijs_eur_stuk);
  } catch { /* geen inkooporder */ }
  if (stuk != null && opp) return { m2: stuk / opp, bron: `inkooporder: € ${stuk.toFixed(2).replace('.', ',')} per stuk ÷ ${opp.toLocaleString('nl-NL', { maximumFractionDigits: 3 })} m²` };
  if (Number(a.inkoopprijs) > 0 && opp) return { m2: Number(a.inkoopprijs) / opp, bron: `inkoopprijs per stuk van het artikel ÷ ${opp.toLocaleString('nl-NL', { maximumFractionDigits: 3 })} m²` };
  const p = stuk ?? (Number(a.inkoopprijs) > 0 ? Number(a.inkoopprijs) : null);
  return { m2: p, bron: p == null ? 'geen inkoopprijs bekend' : 'inkoopprijs per stuk (geen maat bekend)' };
}
export async function inkoopPerM2(a) { return (await inkoopInfo(a)).m2; }
// Inkoopprijs van het hele tapijt (stukprijs): uit de inkooporder, anders de inkoopprijs per stuk van het artikel, anders m²-prijs × oppervlak
export async function inkoopStuk(a) {
  try {
    const { data } = await sb.from('v_inkoopregel_kostprijs').select('inkoopregel_id, kostprijs_eur_stuk').eq('artikel_id', a.id).order('inkoopregel_id', { ascending: false }).limit(1);
    if (Number(data?.[0]?.kostprijs_eur_stuk) > 0) return { stuk: Number(data[0].kostprijs_eur_stuk), bron: 'kostprijs per stuk uit de inkooporder' };
  } catch { /* geen inkooporder */ }
  if (Number(a.inkoopprijs) > 0) return { stuk: Number(a.inkoopprijs), bron: 'inkoopprijs per stuk van het artikel' };
  const opp = a.lengte_cm && a.breedte_cm ? (Number(a.lengte_cm) * Number(a.breedte_cm)) / 10000 : null;
  if (Number(a.inkoopprijs_m2) > 0 && opp) return { stuk: Number(a.inkoopprijs_m2) * opp, bron: `inkoopprijs per m² × ${opp.toLocaleString('nl-NL', { maximumFractionDigits: 3 })} m²` };
  return { stuk: null, bron: 'geen inkoopprijs bekend' };
}
// Afkorting van de leverancier voor op het prijskaartje (eerste 4 letters, bv. Shivam Carpets -> shiv): wij herkennen hem, de klant niet
export async function levNaam(a) {
  if (a.leveranciers?.naam) return a.leveranciers.naam;
  if (!a.leverancier_id) return '';
  return (await sb.from('leveranciers').select('naam').eq('id', a.leverancier_id).maybeSingle()).data?.naam || '';
}
export const levAfkorting = (naam) => String(naam || '').normalize('NFD').replace(/[^a-zA-Z]/g, '').slice(0, 4).toLowerCase();
export const inkoopcode = (p) => (!(Number(p) > 0) ? '' : `60${Math.round(Number(p))}4`);
// Leverancier vóór de code: drie letters + het leveranciersnummer uit het systeem, bv. RAJ1016.
// De letters stel je in bij de leverancier ("Afkorting op de kaarten"); zonder eigen afkorting zijn het de eerste drie letters van de naam.
export const levPrefix = (lev) => { if (!lev) return '';
  const afk = String(lev.kaart_afkorting || '').replace(/[^a-zA-Z0-9]/g, '') || String(lev.naam || '').normalize('NFD').replace(/[^a-zA-Z]/g, '').slice(0, 3);
  return `${afk.toUpperCase()}${lev.nummer ?? ''}`; };
export async function levNummer(a) {
  let lev = a.leveranciers;
  if (a.leverancier_id && (lev?.kaart_afkorting === undefined || lev?.naam === undefined || lev?.nummer === undefined)) lev = check(await sb.from('leveranciers').select('nummer, naam, kaart_afkorting').eq('id', a.leverancier_id).single());
  return levPrefix(lev);
}
// Volledige code op de kaarten, bv. RAJ1016-60404
export const kaartCode = (lev, p) => { const c = inkoopcode(p); return c ? [lev, c].filter(Boolean).join('-') : ''; };
// Geen inkoopprijs bekend = geen code op de kaart. Met dit veldje vul je hem direct bij de kaart in; hij wordt op het artikel bewaard.
export const inkoopVeld = (nr) => `<span style="display:flex;gap:6px;align-items:center;margin-top:4px;width:100%"><input type="text" inputmode="decimal" data-ink="${esc(nr)}" placeholder="Inkoopprijs per m²" aria-label="Inkoopprijs per m² van ${esc(nr)}" style="flex:1;min-width:0;padding:2px 8px;margin:0"><button type="button" class="btn small" data-ink-ok="${esc(nr)}">Opslaan</button></span>`;
export function volgInkoopVeld(root, klaar) {
  const bewaar = async (nr, inp, knop) => {
    const t = inp.value.trim(); const m2 = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t);
    if (!(m2 > 0)) { toast('Vul een inkoopprijs per m² in', 'error'); inp.focus(); return; }
    knop.disabled = true;
    try {
      const rij = check(await sb.from('artikelen').update({ inkoopprijs_m2: m2 }).eq('artikelnummer', nr).select('id, artikelnummer'));
      if (!rij?.length) throw new Error(`Artikel ${nr} niet gevonden`);
      toast(`Inkoopprijs van ${nr} opgeslagen`, 'ok'); await klaar(nr, m2);
    } catch (e) { toast(e.message, 'error'); } finally { knop.disabled = false; }
  };
  const start = (nr, el) => { const w = el.closest('span'); bewaar(nr, $('[data-ink]', w), $('[data-ink-ok]', w)); };
  root.addEventListener('click', (e) => { const b = e.target.closest('[data-ink-ok]'); if (b) start(b.dataset.inkOk, b); });
  root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset?.ink) { e.preventDefault(); start(e.target.dataset.ink, e.target); } });
}

// ---------- Website ----------
let lijstCache = null;
async function b2bProducten() {
  if (lijstCache) return lijstCache;
  const alle = [];
  for (let page = 1; page < 20; page++) {
    const r = await fetch(`${SITE}/products.json?limit=250&page=${page}`);
    if (!r.ok) break;
    const { products } = await r.json();
    if (!products.length) break;
    alle.push(...products);
  }
  lijstCache = alle.filter((p) => (p.tags || []).some((t) => t.toLowerCase() === 'b2b'))
    .map((p) => ({ handle: p.handle, title: p.title, collectie: collectieUitTags(p.tags) }));
  return lijstCache;
}
function collectieUitTags(tags = []) {
  return tags.find((t) => !/^(b2b|koreman exclusive carpets)$/i.test(t)) || '';
}
async function productGegevens(handle) {
  const r = await fetch(productUrl(handle));
  if (!r.ok) throw new Error('Product niet gevonden op de website');
  const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
  const s = doc.querySelector('#stape-product-data') || [...doc.querySelectorAll('script[type="application/json"]')].find((x) => x.textContent.includes('"metafields"'));
  if (!s) throw new Error('Geen productgegevens gevonden op de website');
  const j = JSON.parse(s.textContent);
  const mf = j.metafields?.custom || {};
  const col = (j.collections || []).map((c) => c.title).find((t) => /^B2B .+ Collectie$/i.test(t));
  // De eerste (hoofd)foto op de website is de rechte foto van het tapijt (bovenaanzicht)
  let hoofdfoto = '';
  try { const pj = await (await fetch(`${productUrl(handle)}.js`)).json(); hoofdfoto = pj.featured_image || pj.images?.[0] || ''; } catch { /* geen foto */ }
  return {
    handle: j.handle || handle,
    title: j.title || '',
    collectie: col ? col.replace(/^B2B\s+/i, '').replace(/\s+Collectie$/i, '') : collectieUitTags(j.tags),
    compositie: mf.compositie || '',
    maakwijze: mf.maakwijze || '',
    knoopdichtheid: mf.knoopdichtheid || '',
    prijs_m2: mf.prijs_m2 || '',
    prijs_m2_maatwerk: mf.prijs_m2_maatwerk || '',
    foto: (() => { const f = hoofdfoto || j.featured_image || j.images?.[0] || ''; const u = typeof f === 'string' ? f : (f.src || ''); return u ? (u.startsWith('//') ? `https:${u}` : u) : ''; })(),
  };
}
// Zoek een passend B2B-product bij de artikelnaam (bv. "Umber Design 40x30" -> "Umber")
async function raadProduct(a) {
  const lijst = await b2bProducten();
  const tekst = ` ${[a.naam, a.designs?.naam, a.omschrijving].filter(Boolean).join(' ').toLowerCase()} `;
  const treffers = lijst.filter((p) => p.title && new RegExp(`[^a-z]${p.title.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^a-z]`).test(tekst));
  treffers.sort((x, y) => y.title.length - x.title.length);
  return treffers[0] || null;
}

// ---------- Vertalingen naar het Engels (zoals op de stalenkaarten) ----------
const VERTAAL = [
  [/hand?ge?knoopt/i, 'Handknotted'], [/handgeweven/i, 'Handwoven'], [/handgetuft|handtufted/i, 'Handtufted'],
  [/himalaya[- ]?wol/i, 'Himalayan Wool'], [/nieuw[- ]zeelandse wol/i, 'New Zealand Wool'], [/hoogland ?wol/i, 'Highland Wool'], [/natuurzijde|echte zijde/i, 'Natural Silk'],
  [/bamboe ?zijde/i, 'Bamboo Silk'], [/sari ?zijde/i, 'Sari Silk'], [/ghazni wol/i, 'Ghazni Wool'], [/tibetaanse wol/i, 'Tibetan Wool'], [/scheerwol/i, 'Virgin Wool'],
  [/\bzijde\b/i, 'Silk'], [/\bwol\b/i, 'Wool'], [/linnen/i, 'Linen'], [/katoen/i, 'Cotton'], [/brandnetel/i, 'Nettle'], [/hennep/i, 'Hemp'],
  [/kasjmier/i, 'Cashmere'], [/\bleer\b/i, 'Leather'], [/acryl\b/i, 'Acrylic'], [/micro polyester/i, 'Micro Polyester'], [/platgeweven/i, 'Flatweave'],
  [/\s*&\s*/g, ' / '], [/\bja\b/i, 'Yes'],
];
export const naarEngels = (t) => VERTAAL.reduce((s, [rx, en]) => s.replace(rx, en), String(t || '')).trim();
// Knoopdichtheid van de website; een klein getal (bv. 14) is de tuftkwaliteit van een handgetuft tapijt
const knoop = (t) => { const m = String(t || '').match(/([\d.\s]+)/); if (!m) return t || ''; const n = Number(m[1].replace(/[.\s]/g, '')); if (!n) return t; if (n < 100) return `Handtufted ${n}/${n}`; return `${n.toLocaleString('nl-NL')} / m²`; };
const eigenM2 = (n) => (n != null && Number(n) > 0 ? `€ ${Number(n).toLocaleString('nl-NL', { maximumFractionDigits: 2 })} / m²` : '');
const m2prijs = (t) => { const m = String(t || '').match(/[\d.,]+/); return m ? `€ ${m[0]} / m²` : ''; };

// ---------- QR-code ----------
async function qrLib() {
  if (window.qrcode) return window.qrcode;
  await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
  return window.qrcode;
}
function qrSvg(qrcode, tekst) {
  if (!tekst || !qrcode) return '';
  const q = qrcode(0, 'M'); q.addData(tekst); q.make();
  const n = q.getModuleCount(); let p = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) p += `M${c},${r}h1v1h-1z`;
  return `<svg class="qr" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg"><path d="${p}" fill="#000"/></svg>`;
}

// ---------- Code 128 (B) ----------
const C128 = ['212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213', '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132', '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211', '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313', '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331', '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111', '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214', '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111', '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141', '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141', '114131', '311141', '411131', '211412', '211214', '211232', '2331112'];
function barcodeSvg(tekst) {
  const codes = [104]; for (const ch of String(tekst)) { const v = ch.charCodeAt(0) - 32; codes.push(v >= 0 && v < 95 ? v : 0); }
  let som = 104; for (let i = 1; i < codes.length; i++) som += codes[i] * i; codes.push(som % 103, 106);
  let x = 0; let rects = '';
  for (const c of codes) [...C128[c]].forEach((w, i) => { if (i % 2 === 0) rects += `<rect x="${x}" y="0" width="${w}" height="40"/>`; x += Number(w); });
  return `<svg class="bc" viewBox="0 0 ${x} 40" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">${rects}</svg>`;
}

// ---------- De kaart ----------
// Ontwerp "Exclusief tapijtlabel": staande kaart, foto bovenaan, standaard 105 x 148,5 mm
// (precies 4 op een A4, paginavullend). Onderaan: QR-code | logo | artikelnummer, streepjescode en inkoopcode (604...).
// Alle maten in eenheden van 1/100 van de kaartbreedte (--u); posities vanaf de onderkant.
export const SK_CSS = `
.sk{--w:105mm;--h:148.5mm;--u:calc(var(--w) / 100);position:relative;width:var(--w);height:var(--h);background:#f8f6f1;overflow:hidden;color:#1d1d1b;font-family:Georgia,"Times New Roman",serif;font-feature-settings:normal}
.sk .gat{position:absolute;width:calc(var(--u)*2.6);height:calc(var(--u)*2.6);border-radius:50%;border:calc(var(--u)*.35) solid #9a9a9a;background:#fff;transform:translate(-50%,-50%)}
.sk .foto{position:absolute;left:calc(var(--u)*9.5);right:calc(var(--u)*9.5);top:calc(var(--u)*3);bottom:calc(var(--u)*62.5);background:#ece8df center/cover no-repeat;display:flex;align-items:center;justify-content:center;color:#a39d91;font-family:Arial,sans-serif;font-size:calc(var(--u)*3);overflow:hidden}
.sk .foto .in{position:absolute;inset:0;background:center/cover no-repeat}
.sk .titel{position:absolute;left:calc(var(--u)*6);right:calc(var(--u)*6);bottom:calc(var(--u)*53);text-align:center;font-size:calc(var(--u)*6.4);line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sk .rijen{position:absolute;left:calc(var(--u)*7.5);right:calc(var(--u)*7.5);bottom:calc(var(--u)*20);border-top:calc(var(--u)*.25) solid #a08a68}
.sk .r{display:grid;grid-template-columns:calc(var(--u)*40) 1fr;align-items:center;height:calc(var(--u)*4.35);padding-left:calc(var(--u)*2.5);border-bottom:calc(var(--u)*.25) solid #a08a68;font-size:calc(var(--u)*3.2);white-space:nowrap;overflow:hidden}
.sk .r b{font-weight:700;font-size:calc(var(--u)*3.4)}
.sk .qr{position:absolute;left:calc(var(--u)*9.5);bottom:calc(var(--u)*5);width:calc(var(--u)*12.5);height:calc(var(--u)*12.5)}
.sk .streep{position:absolute;bottom:calc(var(--u)*5.5);height:calc(var(--u)*11.5);border-left:calc(var(--u)*.3) solid #b08d57}
.sk .midden{position:absolute;left:calc(var(--u)*27);right:calc(var(--u)*30.5);bottom:calc(var(--u)*4.8);display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:calc(var(--u)*13);font-family:Arial,Helvetica,sans-serif;white-space:nowrap}
.sk .midden .logo{width:calc(var(--u)*27);height:auto;display:block}
.sk .site{font-size:calc(var(--u)*2.5);color:#1d1d1b;margin-top:calc(var(--u)*.8)}
.sk .code{position:absolute;right:calc(var(--u)*8.5);bottom:calc(var(--u)*5);width:calc(var(--u)*17.5);text-align:center;font-family:Arial,Helvetica,sans-serif;font-size:calc(var(--u)*2.7);line-height:1.15}
.sk .code .bc{display:block;width:100%;height:calc(var(--u)*4.2);margin:calc(var(--u)*.6) 0}
.sk .inkoop{font-size:calc(var(--u)*3.3);font-weight:700;color:#000;white-space:nowrap}.sk .inkoop.lang{font-size:calc(var(--u)*2.7)}`;
// Geldige uitsnede {z: zoom 1-6, x en y: positie in procenten, r: draaiing in graden}; zonder zoom, verschuiving of draaiing is er geen uitsnede
export const uitsnedeOk = (u) => { if (!u) return null; const z = Math.min(6, Math.max(1, Number(u.z) || 1)); const x = Math.min(100, Math.max(0, Number(u.x ?? 50))); const y = Math.min(100, Math.max(0, Number(u.y ?? 50)));
  let r = Number(u.r) || 0; r = ((((r + 180) % 360) + 360) % 360) - 180;   // draaiing in graden, -180 tot 180
  return z === 1 && x === 50 && y === 50 && r === 0 ? null : { z: Math.round(z * 100) / 100, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, r: Math.round(r * 10) / 10 }; };
export function staalkaart(k, logoUrl, qr) {
  const rij = (l, v) => (!v || v === WEG ? '' : `<div class="r"><b>${l}</b><span>${esc(v)}</span></div>`);
  const gat = (x, y) => `<span class="gat" style="left:calc(var(--u)*${x});top:${y}"></span>`;
  // uitsnede: ingezoomd op het staal zelf, zodat de achtergrond (vloer) buiten beeld valt
  const u = uitsnedeOk(k.uitsnede); const url = String(k.foto || '').replace(/'/g, '%27');
  const foto = !k.foto ? '<div class="foto">Geen foto</div>'
    : u ? `<div class="foto"><div class="in" style="background-image:url('${url}');background-position:${u.x}% ${u.y}%;transform-origin:${u.x}% ${u.y}%;transform:rotate(${u.r}deg) scale(${u.z})"></div></div>`
      : `<div class="foto" style="background-image:url('${url}')"></div>`;
  return `<div class="sk">${foto}${gat(4.2, 'calc(var(--u)*4.2)')}${gat(95.8, 'calc(var(--u)*4.2)')}${gat(4.2, 'calc(100% - var(--u)*4.2)')}${gat(95.8, 'calc(100% - var(--u)*4.2)')}
    <div class="titel">${esc(k.titel)}</div>
    <div class="rijen">${rij('Collection:', k.collectie)}${rij('Color:', k.kleur)}${rij('Material:', k.materiaal)}${rij('Method:', k.methode)}${rij('Knot density:', k.knoop)}${rij('Price:', k.prijs)}${rij('Custom sizes:', k.maatwerk)}</div>
    ${k.handle ? qrSvg(qr, productUrl(k.handle)) : ''}<span class="streep" style="left:calc(var(--u)*25)"></span><span class="streep" style="left:calc(var(--u)*71)"></span>
    <div class="midden"><img class="logo" src="${logoUrl}" alt="Koreman Exclusive Carpets"><div class="site">koremanmaastricht.nl</div></div>
    ${k.nr || k.inkoop ? `<div class="code">${k.nr ? `${esc(k.nr)}${barcodeSvg(k.nr)}` : ''}${k.inkoop ? `<div class="inkoop${k.inkoop.length > 10 ? ' lang' : ''}">${esc(k.inkoop)}</div>` : ''}</div>` : ''}</div>`;
}

// ---------- Code op de kaart: leverancier en inkoopprijs verstopt (bv. 1-60424) ----------
// Wordt automatisch gevuld en is zelf aan te passen. Wat je zelf invult wordt per artikel onthouden en geldt voor alle kaarten van dat artikel.
export const codeVeldHtml = (p) => `<label>Code op de kaart<input id="${p}-code" placeholder="wordt opgehaald…" autocomplete="off"></label>
  <label>Inkoopprijs in de code<select id="${p}-basis"><option value="m2">Prijs per m²</option><option value="stuk">Stukprijs (hele tapijt)</option></select></label>
  <p id="${p}-codeinfo" class="small muted" style="margin:-4px 0 10px"></p>`;
export function codeVeldInit(form, a, p, opWijzig) {
  const inp = $(`#${p}-code`, form); const basis = $(`#${p}-basis`, form); const info = $(`#${p}-codeinfo`, form);
  const sleutel = `kaart-code-${a.artikelnummer ?? a.id}`;
  const bewaard = () => { try { return localStorage.getItem(sleutel) || ''; } catch { return ''; } };
  let eigen = bewaard();
  try { if (localStorage.getItem('pk-basis') === 'stuk') basis.value = 'stuk'; } catch { /* geen opslag */ }
  const bron = { m2: null, stuk: null, lev: '' };
  const auto = (b = basis.value) => { const x = bron[b]; const prijs = b === 'stuk' ? x?.stuk : x?.m2; return { code: kaartCode(bron.lev, prijs), prijs, x }; };
  const uitleg = () => {
    const au = auto();
    info.innerHTML = eigen ? `Zelf ingevuld. <a href="#" data-code-auto="${p}">Automatische code terugzetten</a>${au.code ? ` (${esc(au.code)})` : ''}`
      : au.code ? `Automatisch: ${bron.lev ? `leverancier ${esc(bron.lev)}, ` : ''}inkoop € ${Math.round(au.prijs)} ${basis.value === 'stuk' ? 'per stuk' : 'per m²'} (${esc(au.x.bron)}). Je kunt de code zelf aanpassen.`
        : 'De inkoopprijs is niet bekend. Vul zelf een code in, of vul de inkoopprijs in bij het artikel.';
  };
  const zet = () => { const au = auto(); inp.value = eigen || au.code; inp.placeholder = au.code ? '' : 'geen inkoopprijs bekend'; uitleg(); opWijzig?.(); };
  const meld = () => form.dispatchEvent(new CustomEvent('kaartcode', { detail: p }));
  const onthoudEigen = (w) => { eigen = w; try { if (w) localStorage.setItem(sleutel, w); else localStorage.removeItem(sleutel); } catch { /* geen opslag */ } };
  inp.addEventListener('input', (e) => { if (!e.isTrusted) return; onthoudEigen(inp.value.trim()); uitleg(); opWijzig?.(); meld(); });
  inp.addEventListener('blur', () => { if (!inp.value.trim()) zet(); });           // leeggemaakt: de automatische code komt terug
  info.addEventListener('click', (e) => { if (!e.target.closest('[data-code-auto]')) return; e.preventDefault(); onthoudEigen(''); zet(); meld(); });
  basis.addEventListener('change', () => { try { localStorage.setItem('pk-basis', basis.value); } catch { /* geen opslag */ } onthoudEigen(''); zet(); meld(); });
  // hetzelfde veld op een ander tabblad is aangepast: hier meenemen
  form.addEventListener('kaartcode', (e) => { if (e.detail === p) return; eigen = bewaard(); try { basis.value = localStorage.getItem('pk-basis') === 'stuk' ? 'stuk' : 'm2'; } catch { /* geen opslag */ } zet(); });
  // altijd de prijzen zoals ze nu bij het artikel staan (ook als je ze net hebt ingevuld terwijl dit venster al open stond)
  const vers = async () => { if (!a.id) return; const { data } = await sb.from('artikelen').select('inkoopprijs, inkoopprijs_m2, lengte_cm, breedte_cm, leverancier_id').eq('id', a.id).maybeSingle();
    if (data) { if (data.leverancier_id !== a.leverancier_id) delete a.leveranciers; Object.assign(a, data); } };
  const ververs = () => vers().catch(() => {}).then(() => Promise.all([inkoopInfo(a), inkoopStuk(a), levNummer(a)])).then(([m2, stuk, lev]) => { bron.m2 = m2; bron.stuk = stuk; bron.lev = lev; zet(); return bron; });
  form.addEventListener('inkoop-bekend', () => { ververs().catch(() => {}); });   // prijs zojuist ingevuld in dit venster: alle kaarten bijwerken
  return { ververs, lev: () => bron.lev,
    lees: () => { const w = kaartWaarde(inp); return w === WEG ? '' : String(w || '').trim(); },
    // wijkt de code af van de standaard (leverancier + m²-prijs)? Dan mag het vel hem niet automatisch overschrijven
    afwijkend() { return this.lees() !== auto('m2').code; },
    bekend: () => !!auto().code };
}

// Foto voor de kaart: dezelfde foto als in het voorraadsysteem (artikel, anders design); alleen zonder eigen foto die van de website.
// De link naar de app-foto verloopt na een uur, dus die wordt vlak voor het tonen/printen opgehaald.
export async function fotosOphalen(kaarten) {
  const { mediaUrl } = await import('./ui.js?v=20270102150645');
  await Promise.all(kaarten.map(async (k) => {
    k.foto = '';
    if (k.fotoPad) { try { k.foto = (await mediaUrl(k.fotoPad)) || ''; } catch { k.foto = ''; } }
    if (!k.foto) k.foto = k.fotoWeb || '';
  }));
  return kaarten;
}

// ---------- Tabblad in het kaartenvenster ----------
export function staalPaneHtml() {
  const veld = (id, label, extra = '') => `<label>${label}<input id="${id}" ${extra}></label>`;
  return `<div class="kt-pane" data-pane="sk" hidden>
      <div class="kt-prev"><div class="schaal" id="sk-prev"></div><div id="sk-snij" class="sk-snij" hidden><b>Foto bijsnijden</b><span class="muted">Sleep de foto om te verschuiven</span>
          <label>Inzoomen<input type="range" id="sk-zoom" min="1" max="5" step="0.02" value="1"></label><button type="button" class="btn small" id="sk-snij-terug">Hele foto</button>
          <label>Draaien<input type="range" id="sk-draai" min="-45" max="45" step="0.5" value="0"></label>
          <span class="sk-kwart"><button type="button" class="btn small" id="sk-links" title="Kwartslag naar links"><i data-lucide="rotate-ccw"></i></button><button type="button" class="btn small" id="sk-rechts" title="Kwartslag naar rechts"><i data-lucide="rotate-cw"></i></button></span></div>
        <p class="small muted" id="sk-status" style="margin:8px 0 0"></p><p class="small" id="sk-inkoopinfo" style="margin:6px 0 0"></p></div>
      <div class="kt-form">
        <label>Product op de website (B2B)<input id="sk-zoek" list="sk-lijst" placeholder="Typ een naam, bv. Umber" autocomplete="off"></label>
        <datalist id="sk-lijst"></datalist>
        ${veld('sk-titel', 'Titel')}${veld('sk-collectie', 'Collection')}${veld('sk-kleur', 'Color', 'placeholder="bv. 4M17"')}${veld('sk-materiaal', 'Material')}<label>Method${keuzeSelect('sk-methode', METHODES_EN)}</label>
        <label>Knot density${keuzeSelect('sk-knoop', KNOOP_EN)}</label>${veld('sk-prijs', 'Price')}${veld('sk-maatwerk', 'Custom sizes')}
        ${codeVeldHtml('sk')}
        <div class="kt-row"><label style="flex:1">Breedte (mm)<input id="sk-w" type="number" min="50" max="300" step="0.5"></label><label style="flex:1">Hoogte (mm)<input id="sk-h" type="number" min="50" max="300" step="0.5"></label><label style="width:70px">Aantal<input id="sk-n" type="number" min="1" value="1"></label></div>
        <button type="button" class="btn primary" id="sk-print" style="width:100%"><i data-lucide="printer"></i> Print alleen deze kaart</button>
        <div style="border-top:1px solid var(--line);margin-top:12px;padding-top:10px">
          <b style="font-size:13px">Meerdere stalen op één A4-vel</b>
          <p class="small muted" style="margin:2px 0 8px">Zet deze kaart op het vel, open het volgende artikel en doe hetzelfde. Bij 105 × 148,5 mm passen er precies 4 op een A4 (paginavullend).</p>
          <div class="kt-row"><button type="button" class="btn" id="sk-op-vel" style="flex:1"><i data-lucide="plus"></i> Zet op vel</button>
            <button type="button" class="btn primary" id="sk-print-vel" style="flex:1"><i data-lucide="printer"></i> Print vel</button></div>
          <div id="sk-vel" class="small" style="margin-top:8px"></div>
        </div>
      </div></div>`;
}

export function staalPaneInit(form, a, logoUrl, onthoud, printHtml) {
  volgGebruiker(form);
  const v = (id) => kaartWaarde($('#' + id, form));
  const zet = (id, val) => zetWaarde($('#' + id, form), val);
  materiaalKeuze($('#sk-materiaal', form), { opties: MATERIALEN_EN, scheiding: ' / ' });
  naVinkjes(form, ['sk-collectie', 'sk-kleur', 'sk-materiaal', 'sk-methode', 'sk-knoop', 'sk-prijs', 'sk-maatwerk', 'sk-code'], `sk-${a.artikelnummer ?? a.id}`);
  let handle = a.website_handle || a.designs?.website_handle || '';
  const fotoPad = artFoto(a) || ''; let fotoWeb = ''; let fotoNu = '';
  let qr = null; let lijst = [];
  const skCode = codeVeldInit(form, a, 'sk', () => { if (!$('[data-pane=sk]', form).hidden) toon(); });
  const haalInkoop = () => skCode.ververs().then(() => {
    const el = $('#sk-inkoopinfo', form);
    if (el) el.innerHTML = skCode.bekend() || skCode.lees() ? '' : `<b>Geen inkoopcode op de kaart:</b> de inkoopprijs is niet bekend. Vul hem hier in.${inkoopVeld(a.artikelnummer)}`;
  }).catch(() => {});
  haalInkoop(); form.addEventListener('inkoop-bekend', haalInkoop);
  zet('sk-w', onthoud.get('sk3-w', '105')); zet('sk-h', onthoud.get('sk3-h', '148.5'));
  zet('sk-titel', a.naam || '');
  zet('sk-kleur', a.kleurcode || kleurenTekst(a.kleuren));
  zet('sk-materiaal', naarEngels(a.materiaal)); zet('sk-methode', naarEngels(a.techniek));
  // Bij een staal gaan de prijzen die je zelf op het artikel hebt ingevuld vóór de prijzen van de website
  const staal = a.soort === 'staal';
  if (a.verkoopprijs_m2) zet('sk-prijs', eigenM2(a.verkoopprijs_m2));
  if (staal && a.custom_prijs_m2) zet('sk-maatwerk', eigenM2(a.custom_prijs_m2));
  const status = (t) => { $('#sk-status', form).innerHTML = t; };
  const lees = () => ({ handle, fotoPad, fotoWeb, foto: fotoNu || fotoWeb, nr: String(a.artikelnummer ?? ''), uitsnede: uitsnedeOk(snede), lev: skCode.lev(), inkoop: skCode.lees(), codeZelf: skCode.afwijkend(), titel: v('sk-titel'), collectie: v('sk-collectie'), kleur: v('sk-kleur'), materiaal: v('sk-materiaal'), methode: v('sk-methode'), knoop: v('sk-knoop'), prijs: v('sk-prijs'), maatwerk: v('sk-maatwerk'), w: Number(v('sk-w')) || 105, h: Number(v('sk-h')) || 148.5, n: Math.max(1, parseInt(v('sk-n'), 10) || 1) });
  // ---- foto bijsnijden: inzoomen met de schuif, verschuiven door te slepen; wordt bij het artikel bewaard ----
  let snede = { z: 1, x: 50, y: 50, r: 0, ...(uitsnedeOk(a.foto_uitsnede) || {}) }; let natuur = null; let snijTimer = null;
  const snijEl = $('#sk-snij', form); const zoomEl = $('#sk-zoom', form); zoomEl.value = snede.z;
  const bewaarSnede = () => { clearTimeout(snijTimer); snijTimer = setTimeout(async () => { const u = uitsnedeOk(snede); a.foto_uitsnede = u;
    if (a.id) { const { error } = await sb.from('artikelen').update({ foto_uitsnede: u }).eq('id', a.id); if (error) toast('De uitsnede kon niet worden bewaard', 'error'); } }, 500); };
  const zetSnede = (opnieuw = true) => { const el = $('#sk-prev .foto .in', form);
    if (!el || opnieuw) { toon(); return; }
    el.style.backgroundPosition = `${snede.x}% ${snede.y}%`; el.style.transformOrigin = `${snede.x}% ${snede.y}%`; el.style.transform = `rotate(${snede.r || 0}deg) scale(${snede.z})`; };
  zoomEl.addEventListener('input', () => { snede.z = Number(zoomEl.value) || 1; zetSnede(!$('#sk-prev .foto .in', form)); bewaarSnede(); });
  // draaien: de schuif voor de fijne stand (recht leggen), de knoppen voor een kwartslag
  const draaiEl = $('#sk-draai', form); const kwart = () => Math.round((snede.r || 0) / 90) * 90;
  draaiEl.value = (snede.r || 0) - kwart();
  draaiEl.addEventListener('input', () => { snede.r = kwart() + (Number(draaiEl.value) || 0); zetSnede(!$('#sk-prev .foto .in', form)); bewaarSnede(); });
  const kwartslag = (d) => { let r = (snede.r || 0) + d; r = ((((r + 180) % 360) + 360) % 360) - 180; snede.r = r; toon(); bewaarSnede(); };
  $('#sk-links', form).onclick = () => kwartslag(-90); $('#sk-rechts', form).onclick = () => kwartslag(90);
  $('#sk-snij-terug', form).onclick = () => { snede = { z: 1, x: 50, y: 50, r: 0 }; zoomEl.value = 1; draaiEl.value = 0; toon(); bewaarSnede(); };
  const prev = $('#sk-prev', form);
  prev.addEventListener('pointerdown', (e) => {
    const vak = e.target.closest('.foto'); if (!vak || !natuur || e.button) return;
    e.preventDefault(); prev.setPointerCapture(e.pointerId);
    const f = vak.getBoundingClientRect().width / vak.offsetWidth || 1;   // schaal van het voorbeeld op het scherm
    const bw = vak.offsetWidth; const bh = vak.offsetHeight; const dek = Math.max(bw / natuur.w, bh / natuur.h); const iw = natuur.w * dek; const ih = natuur.h * dek;
    const start = { x: e.clientX, y: e.clientY, px: snede.x, py: snede.y };
    const ruimteX = bw - snede.z * iw; const ruimteY = bh - snede.z * ih;   // negatief: zoveel kan de foto schuiven
    // gedraaide foto: verschuiven in x en y hangen samen, dus samen oplossen (2x2)
    const hoek = ((snede.r || 0) * Math.PI) / 180; const co = Math.cos(hoek); const si = Math.sin(hoek);
    const A = [bw / 100 - (snede.z * iw / 100) * co, (snede.z * ih / 100) * si, -(snede.z * iw / 100) * si, bh / 100 - (snede.z * ih / 100) * co]; const det = A[0] * A[3] - A[1] * A[2];
    const beweeg = (ev) => {
      const dx = (ev.clientX - start.x) / f; const dy = (ev.clientY - start.y) / f;
      if (Math.abs(snede.r || 0) > 0.01) { if (Math.abs(det) < 1e-6) return;
        snede.x = Math.min(100, Math.max(0, start.px + (A[3] * dx - A[1] * dy) / det)); snede.y = Math.min(100, Math.max(0, start.py + (-A[2] * dx + A[0] * dy) / det));
      } else {
        if (ruimteX < -0.5) snede.x = Math.min(100, Math.max(0, start.px + dx * 100 / ruimteX));
        if (ruimteY < -0.5) snede.y = Math.min(100, Math.max(0, start.py + dy * 100 / ruimteY)); }
      if (!$('#sk-prev .foto .in', form)) toon(); else zetSnede(false);
    };
    const klaar = () => { prev.removeEventListener('pointermove', beweeg); prev.removeEventListener('pointerup', klaar); prev.removeEventListener('pointercancel', klaar); bewaarSnede(); };
    prev.addEventListener('pointermove', beweeg); prev.addEventListener('pointerup', klaar); prev.addEventListener('pointercancel', klaar);
  });
  const meetFoto = (url) => { natuur = null; snijEl.hidden = !url; if (!url) return; const im = new Image(); im.onload = () => { natuur = { w: im.naturalWidth, h: im.naturalHeight }; }; im.src = url; };
  const kaartHtml = (k) => staalkaart(k, logoUrl, qr).replace('class="sk"', `class="sk" style="--w:${k.w}mm;--h:${k.h}mm"`);
  let gemeten = null;
  const toon = () => {
    const k0 = lees(); if (k0.foto !== gemeten) { gemeten = k0.foto; meetFoto(k0.foto); }
    const el = $('#sk-prev', form); el.style.transform = 'none'; el.innerHTML = kaartHtml(k0);
    const kaart = el.firstElementChild; const k = Math.min(280, $('[data-pane=sk] .kt-prev', form).clientWidth - 24) / kaart.offsetWidth;
    el.style.transform = `scale(${k})`; el.style.height = `${kaart.offsetHeight * k}px`;
  };
  const laad = async (h, overschrijf = true) => {
    status('Gegevens ophalen van de website…');
    try {
      const p = await productGegevens(h);
      handle = p.handle; fotoWeb = p.foto || fotoWeb;
      if (overschrijf || !v('sk-titel')) zet('sk-titel', /design/i.test(p.title) ? p.title : `${p.title} Design`);
      zet('sk-collectie', p.collectie);
      if (p.compositie) zet('sk-materiaal', naarEngels(p.compositie));
      if (p.maakwijze) zet('sk-methode', naarEngels(p.maakwijze));
      zet('sk-knoop', knoop(p.knoopdichtheid));
      if (p.prijs_m2 && !(staal && a.verkoopprijs_m2)) zet('sk-prijs', m2prijs(p.prijs_m2));
      if (!(staal && a.custom_prijs_m2)) zet('sk-maatwerk', m2prijs(p.prijs_m2_maatwerk));
      zet('sk-zoek', p.title);
      const opgeslagen = handle === (a.website_handle || '');
      status(`QR-code linkt naar <a href="${esc(productUrl(handle))}" target="_blank" rel="noopener">${esc(productUrl(handle).replace('https://www.', ''))}</a>${opgeslagen ? '' : ' · <b>koppeling wordt bij printen opgeslagen</b>'}`);
    } catch (e) { status(`<span style="color:var(--red-fg)">${esc(e.message)}</span> – vul de gegevens zelf in.`); }
    toon();
  };
  (async () => {
    try { qr = await qrLib(); } catch { status('QR-code kon niet geladen worden (geen internet?).'); }
    if (fotoPad) { try { fotoNu = (await fotosOphalen([{ fotoPad }]))[0].foto; } catch { /* geen foto */ } }
    try {
      lijst = await b2bProducten();
      $('#sk-lijst', form).innerHTML = lijst.map((p) => `<option value="${esc(p.title)}">${esc(p.collectie)}</option>`).join('');
    } catch { /* website niet bereikbaar */ }
    if (handle) await laad(handle, false);
    else {
      const gok = await raadProduct(a).catch(() => null);
      if (gok) await laad(gok.handle, false);
      else { status('Nog niet gekoppeld: kies hierboven het product op de website, dan komt de QR-code erop.'); toon(); }
    }
  })();
  $('#sk-zoek', form).addEventListener('change', () => {
    const t = v('sk-zoek').trim().toLowerCase();
    const p = lijst.find((x) => x.title.toLowerCase() === t) || lijst.find((x) => x.title.toLowerCase().includes(t));
    if (p) laad(p.handle); else status('Geen B2B-product met die naam gevonden.');
  });
  form.addEventListener('input', (e) => { if (e.target.id?.startsWith('sk-') && e.target.id !== 'sk-zoek') toon(); });
  // ---- vel met meerdere kaarten (bewaard in deze browser tot je print of leegmaakt) ----
  const velLees = () => { try { return JSON.parse(localStorage.getItem('kaart-sk-vel') || '[]'); } catch { return []; } };
  const velZet = (l) => { try { localStorage.setItem('kaart-sk-vel', JSON.stringify(l)); } catch { /* geen opslag */ } };
  const perVel = (w, h) => Math.max(1, Math.floor(210.01 / w)) * Math.max(1, Math.floor(297.01 / h));
  const toonVel = () => {
    const l = velLees(); const k = lees(); const n = perVel(k.w, k.h);
    $('#sk-print-vel', form).innerHTML = `<i data-lucide="printer"></i> Print vel (${l.length})`;
    $('#sk-vel', form).innerHTML = l.length ? `<div class="muted">${l.length} kaart${l.length === 1 ? '' : 'en'} klaar${l.length > n ? ` (${Math.ceil(l.length / n)} vellen)` : ` – nog ${n - l.length} plek${n - l.length === 1 ? '' : 'ken'} vrij`}:</div>`
      + l.map((x, i) => `<div style="display:flex;gap:6px;align-items:center">${esc(x.nr)} ${esc(x.titel)}<span class="spacer" style="flex:1"></span><button type="button" class="btn small" data-vel-weg="${i}">Weg</button></div>`).join('')
      + '<button type="button" class="btn small" id="sk-vel-leeg" style="margin-top:6px">Vel leegmaken</button>' : '<span class="muted">Nog geen kaarten op het vel.</span>';
    window.lucide?.createIcons();
  };
  const bewaarKoppeling = async () => {
    if (handle && handle !== (a.website_handle || '')) {
      check(await sb.from('artikelen').update({ website_handle: handle }).eq('id', a.id));
      a.website_handle = handle; toast('Koppeling met de website opgeslagen', 'ok');
    }
  };
  $('#sk-op-vel', form).onclick = async () => {
    const k = lees(); onthoud.set('sk3-w', String(k.w)); onthoud.set('sk3-h', String(k.h));
    await bewaarKoppeling();
    const l = velLees(); l.push(k); velZet(l); toonVel(); toast(`Op het vel gezet (${l.length})`, 'ok');
  };
  form.addEventListener('click', (e) => {
    const weg = e.target.closest('[data-vel-weg]');
    if (weg) { const l = velLees(); l.splice(Number(weg.dataset.velWeg), 1); velZet(l); toonVel(); }
    if (e.target.closest('#sk-vel-leeg')) { velZet([]); toonVel(); }
  });
  $('#sk-print-vel', form).onclick = async () => {
    const l = velLees().flatMap((k) => Array(Math.max(1, Number(k.n) || 1)).fill(k)); if (!l.length) { toast('Zet eerst kaarten op het vel', 'error'); return; }
    const { w, h } = lees(); const cols = Math.max(1, Math.floor(210.01 / w)); const rows = Math.max(1, Math.floor(297.01 / h)); const n = cols * rows;
    await fotosOphalen(l);
    const oud = [...new Set(l.filter((k) => k.inkoop && k.lev === undefined).map((k) => k.nr))];
    if (oud.length) {
      const { data } = await sb.from('artikelen').select('artikelnummer, leverancier_id, leveranciers(nummer, naam, kaart_afkorting)').in('artikelnummer', oud);
      for (const r of data || []) { const n = await levNummer(r); l.forEach((k) => { if (k.nr === String(r.artikelnummer) && k.lev === undefined) { k.lev = n; k.inkoop = [n, k.inkoop].filter(Boolean).join('-'); } }); }
    }
    const vellen = []; for (let i = 0; i < l.length; i += n) vellen.push(l.slice(i, i + n));
    const css = `${SK_CSS}.blad{width:210mm;height:297mm;display:grid;grid-template-columns:repeat(${cols},${w}mm);grid-auto-rows:${h}mm;justify-content:center;align-content:center}
      .blad .sk{outline:.2mm dashed #b5b5b5;outline-offset:0}`;
    printHtml(vellen.map((vel) => `<div class="vel blad">${vel.map((k) => kaartHtml({ ...k, w, h })).join('')}</div>`).join(''), css, '210mm 297mm');
  };
  toonVel();
  $('#sk-print', form).onclick = async () => {
    const k = lees();
    onthoud.set('sk3-w', String(k.w)); onthoud.set('sk3-h', String(k.h));
    await bewaarKoppeling();
    printHtml(Array(k.n).fill(`<div class="vel">${kaartHtml(k)}</div>`).join(''), SK_CSS, `${k.w}mm ${k.h}mm`);
  };
  return toon;
}

// =====================================================================
// Stalenvel vanuit de artikellijst: meerdere stalen kiezen en op A4 printen
// (zelfde vel als "Zet op vel" in het artikel – dat blijft in deze browser bewaard)
// =====================================================================
const velLeesG = () => { try { return JSON.parse(localStorage.getItem('kaart-sk-vel') || '[]'); } catch { return []; } };
const velZetG = (l) => { try { localStorage.setItem('kaart-sk-vel', JSON.stringify(l)); } catch { /* geen opslag */ } };
const maatG = () => { let w = 105; let h = 148.5; try { w = Number(localStorage.getItem('kaart-sk3-w')) || 105; h = Number(localStorage.getItem('kaart-sk3-h')) || 148.5; } catch { /* */ } return { w, h }; };

// Maak de kaartgegevens voor één artikel: website-gegevens waar mogelijk, anders uit het artikel
async function kaartVoorArtikel(a) {
  const lev = await levNummer(a);
  let handle = a.website_handle || a.designs?.website_handle || '';
  let geraden = false;
  if (!handle) { const g = await raadProduct(a).catch(() => null); if (g) { handle = g.handle; geraden = true; } }
  const k = {
    handle, fotoPad: artFoto(a) || '', fotoWeb: '', nr: String(a.artikelnummer ?? ''), lev, inkoop: kaartCode(lev, await inkoopPerM2(a)), titel: a.naam || '', collectie: '', kleur: a.kleurcode || '',
    materiaal: naarEngels(a.materiaal), methode: naarEngels(a.techniek), knoop: '',
    prijs: eigenM2(a.verkoopprijs_m2), maatwerk: a.soort === 'staal' ? eigenM2(a.custom_prijs_m2) : '',
  };
  if (handle) {
    try {
      const p = await productGegevens(handle);
      k.handle = p.handle; k.fotoWeb = p.foto || ''; k.titel = /design/i.test(p.title) ? p.title : `${p.title} Design`; k.collectie = p.collectie;
      if (p.compositie) k.materiaal = naarEngels(p.compositie);
      if (p.maakwijze) k.methode = naarEngels(p.maakwijze);
      k.knoop = knoop(p.knoopdichtheid);
      const staal = a.soort === 'staal';
      if (p.prijs_m2 && !(staal && k.prijs)) k.prijs = m2prijs(p.prijs_m2);
      if (!(staal && k.maatwerk)) k.maatwerk = m2prijs(p.prijs_m2_maatwerk);
      if (geraden || k.handle !== a.website_handle) await sb.from('artikelen').update({ website_handle: k.handle }).eq('id', a.id);
    } catch { k.handle = ''; }
  }
  return k;
}

// Twee soorten: met foto (4 per A4, hieronder) en zonder foto (6 per A4, staalkaart-tekst.js). De laatst gebruikte gaat open.
export async function stalenVelModal(ids = []) {
  const { soortKaart, tekstVelModal } = await import('./staalkaart-tekst.js?v=20270102150645');
  return soortKaart() === 'tekst' ? tekstVelModal(ids, fotoVelModal) : fotoVelModal(ids);
}
async function fotoVelModal(ids = []) {
  const { soortKnoppen, onthoudSoort, tekstVelModal } = await import('./staalkaart-tekst.js?v=20270102150645');
  const nieuw = new Set(); let gestopt = false;
  const { modal: mdl, artikelPicker } = await import('./ui.js?v=20270102150645');
  const { printHtml } = await import('./kaarten.js?v=20270102150645');
  const logoUrl = new URL('img/logo-koreman-transparant.png', document.baseURI).href;
  let qr = null; qrLib().then((q) => { qr = q; }).catch(() => {});
  await mdl({
    title: 'Staalkaarten printen',
    wide: true,
    body: `<style>${SK_CSS}.sv-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin-top:12px}
        .sv-item{border:1px solid var(--line);border-radius:10px;padding:6px;background:var(--canvas);position:relative}
        .sv-item .schaal{transform-origin:top left}.sv-item .wrap{overflow:hidden;background:#fff}
        .sv-item .onder{display:flex;gap:6px;align-items:center;font-size:12px;margin-top:4px}</style>
      ${soortKnoppen('foto')}
      <div class="kt-row" style="display:flex;gap:8px;align-items:end">
        <label class="field" style="flex:1;margin:0">Staal toevoegen (zoek op artikelnummer of naam)<input id="sv-zoek" placeholder="Typ om te zoeken…" autocomplete="off"></label>
        <label class="field" style="width:110px;margin:0">Breedte (mm)<input id="sv-w" type="number" min="50" max="210" step="0.5"></label>
        <label class="field" style="width:110px;margin:0">Hoogte (mm)<input id="sv-h" type="number" min="50" max="297" step="0.5"></label>
      </div>
      <p class="small muted" id="sv-info" style="margin:8px 0 0"></p>
      <div class="sv-grid" id="sv-grid"></div>
      <div style="display:flex;gap:8px;margin-top:14px"><button type="button" class="btn" id="sv-leeg">Vel leegmaken</button><span style="flex:1"></span>
        <button type="button" class="btn primary" id="sv-print"><i data-lucide="printer"></i> Print vel</button></div>`,
    onOpen: (form) => {
      $('.actions [data-cancel]', form).textContent = 'Sluiten';
      const { w, h } = maatG(); $('#sv-w', form).value = w; $('#sv-h', form).value = h;
      const maat = () => ({ w: Number($('#sv-w', form).value) || 105, h: Number($('#sv-h', form).value) || 148.5 });
      const perVel = () => { const m = maat(); return Math.max(1, Math.floor(210.01 / m.w)) * Math.max(1, Math.floor(297.01 / m.h)); };
      const fc = new Map();
      const metFoto = (k) => ({ ...k, foto: (k.fotoPad && fc.get(k.fotoPad)) || k.fotoWeb || '' });
      const zorgFotos = async () => {
        const nodig = [...new Set(velLeesG().map((k) => k.fotoPad).filter((p2) => p2 && !fc.has(p2)))];
        if (nodig.length) (await fotosOphalen(nodig.map((p2) => ({ fotoPad: p2 })))).forEach((x, i) => fc.set(nodig[i], x.foto));
      };
      const toon = () => {
        const l = velLeesG(); const n = perVel(); const tot = l.reduce((s2, k) => s2 + (Number(k.n) || 1), 0);
        $('#sv-info', form).innerHTML = l.length
          ? `${l.length} ${l.length === 1 ? 'staal' : 'stalen'}, samen ${tot} kaart${tot === 1 ? '' : 'en'} · ${n} per A4 · ${Math.ceil(tot / n)} vel${Math.ceil(tot / n) === 1 ? '' : 'len'}. Kaarten zonder QR-code zijn (nog) niet gekoppeld aan de website – open dan het artikel en kies het product bij "Staalkaart met foto (B2B)".`
          : 'Nog geen stalen gekozen. Zoek hierboven een staal en klik erop.';
        $('#sv-print', form).innerHTML = `<i data-lucide="printer"></i> Print (${tot} kaart${tot === 1 ? '' : 'en'})`;
        $('#sv-grid', form).innerHTML = l.map((k, i) => `<div class="sv-item"><div class="wrap"><div class="schaal">${staalkaart(metFoto(k), logoUrl, qr).replace('class="sk"', 'class="sk" style="--w:105mm;--h:148.5mm"')}</div></div>
          <div class="onder"><b>${esc(k.nr)}</b><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(k.titel)}</span>${k.handle ? '' : '<span class="badge orange">geen QR</span>'}</div>${k.inkoop ? '' : `<div class="onder" style="flex-wrap:wrap"><span class="badge orange">geen inkoopcode</span>${inkoopVeld(k.nr)}</div>`}
          <div class="onder"><label style="display:flex;gap:4px;align-items:center;margin:0">Aantal <input type="number" min="1" max="99" value="${Number(k.n) || 1}" data-n="${i}" style="width:56px;padding:2px 6px"></label><span style="flex:1"></span><button type="button" class="btn small" data-weg="${i}">Weg</button></div></div>`).join('');
        form.querySelectorAll('.sv-item').forEach((it) => { const s = $('.schaal', it); const kaart = s.firstElementChild; const f = (it.clientWidth - 12) / kaart.offsetWidth; s.style.transform = `scale(${f})`; $('.wrap', it).style.height = `${kaart.offsetHeight * f}px`; });
        window.lucide?.createIcons();
      };
      artikelPicker($('#sv-zoek', form), async (r) => {
        $('#sv-info', form).textContent = `Gegevens van ${r.artikelnummer} ophalen…`;
        const a = check(await sb.from('artikelen').select('*, designs(naam, website_handle, hoofdfoto_pad), leveranciers(nummer, naam, kaart_afkorting)').eq('id', r.id).single());
        const k = await kaartVoorArtikel(a); k.n = 1;
        const l = velLeesG(); l.push(k); velZetG(l); await zorgFotos(); toon();
      });
      volgInkoopVeld(form, (nr, m2) => { velZetG(velLeesG().map((k) => (k.nr === nr ? { ...k, inkoop: kaartCode(k.lev, m2) } : k))); toon(); });
      // Kaarten die al op het vel stonden bijwerken: foto uit het voorraadsysteem en inkoopcode uit de inkooporder
      (async () => {
        const nrs = [...new Set(velLeesG().map((k) => k.nr).filter(Boolean))]; if (!nrs.length) return;
        const { data } = await sb.from('artikelen').select('id, artikelnummer, foto_pad, foto_uitsnede, lengte_cm, breedte_cm, inkoopprijs, inkoopprijs_m2, leverancier_id, leveranciers(nummer, naam, kaart_afkorting), designs(hoofdfoto_pad)').in('artikelnummer', nrs);
        const per = new Map();
        for (const a of data || []) { const lev = await levNummer(a); per.set(String(a.artikelnummer), { fotoPad: artFoto(a) || '', uitsnede: uitsnedeOk(a.foto_uitsnede), lev, inkoop: kaartCode(lev, await inkoopPerM2(a)) }); }
        const l = velLeesG().map((k) => { if (!per.has(k.nr)) return k; const n = per.get(k.nr); return k.codeZelf ? { ...k, fotoPad: n.fotoPad, uitsnede: n.uitsnede } : { ...k, ...n }; }); velZetG(l);   // een zelf aangepaste code blijft staan
        await zorgFotos(); toon();
      })().catch(() => {});
      form.addEventListener('change', (e) => { const i = e.target.dataset?.n; if (i === undefined) return; const l = velLeesG(); if (!l[i]) return; l[i].n = Math.max(1, parseInt(e.target.value, 10) || 1); velZetG(l); toon(); });
      form.addEventListener('input', (e) => { if (e.target.id === 'sv-w' || e.target.id === 'sv-h') { const m = maat(); try { localStorage.setItem('kaart-sk3-w', m.w); localStorage.setItem('kaart-sk3-h', m.h); } catch { /* */ } toon(); } });
      form.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault(); });
      form.addEventListener('click', (e) => {
        const weg = e.target.closest('[data-weg]'); if (weg) { const l = velLeesG(); l.splice(Number(weg.dataset.weg), 1); velZetG(l); toon(); }
        if (e.target.closest('#sv-leeg')) { velZetG([]); toon(); }
        if (e.target.closest('[data-soortkaart=tekst]')) {
          // andere soort: de zojuist aangevinkte stalen verhuizen mee en blijven hier niet achter
          gestopt = true; velZetG(velLeesG().filter((k) => !nieuw.has(k.nr)));
          onthoudSoort('tekst'); $('.actions [data-cancel]', form).click(); tekstVelModal(ids, fotoVelModal);
        }
      });
      $('#sv-print', form).onclick = async () => {
        const l = velLeesG().flatMap((k) => Array(Math.max(1, Number(k.n) || 1)).fill(k)); if (!l.length) { toast('Kies eerst stalen', 'error'); return; }
        const { w, h } = maat(); const cols = Math.max(1, Math.floor(210.01 / w)); const rows = Math.max(1, Math.floor(297.01 / h)); const n = cols * rows;
        await zorgFotos();
        const vellen = []; for (let i = 0; i < l.length; i += n) vellen.push(l.slice(i, i + n));
        const css = `${SK_CSS}.blad{width:210mm;height:297mm;display:grid;grid-template-columns:repeat(${cols},${w}mm);grid-auto-rows:${h}mm;justify-content:center;align-content:center}.blad .sk{outline:.2mm dashed #b5b5b5}`;
        printHtml(vellen.map((vel) => `<div class="vel blad">${vel.map((k) => staalkaart(metFoto(k), logoUrl, qr).replace('class="sk"', `class="sk" style="--w:${w}mm;--h:${h}mm"`)).join('')}</div>`).join(''), css, '210mm 297mm');
      };
      qrLib().then((q) => { qr = q; toon(); }).catch(toon);
      zorgFotos().then(toon).catch(() => {});
      toon();
      // geselecteerde artikelen uit de lijst op het vel zetten
      if (ids.length) (async () => {
        const l0 = velLeesG(); const al = new Set(l0.map((k) => k.nr));
        const arts = check(await sb.from('artikelen').select('*, designs(naam, website_handle, hoofdfoto_pad), leveranciers(nummer, naam, kaart_afkorting)').in('id', ids));
        let i = 0;
        for (const a of arts) {
          if (gestopt) return;
          i++; if (al.has(String(a.artikelnummer))) continue;
          $('#sv-info', form).textContent = `Gegevens ophalen ${i} van ${arts.length}: ${a.artikelnummer} ${a.naam}…`;
          const k = await kaartVoorArtikel(a); if (gestopt) return; k.n = 1; const l = velLeesG(); l.push(k); velZetG(l); al.add(k.nr); nieuw.add(k.nr);
        }
        await zorgFotos(); toon();
      })();
    },
  });
}
