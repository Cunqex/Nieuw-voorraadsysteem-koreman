// Kasboek, de extra tabbladen: bonnetjes en kosten, bankafschrift controleren en het totaaloverzicht voor de accountant.
import { sb, check, esc, money, $, setTitle, alles, vandaag, datum, toast, modal, confirmBox, formFields, mediaUrl, on } from '../ui.js?v=20261212134822';
import { iso } from './rapportage.js?v=20261212134822';

export const CATEGORIEEN = ['Brandstof', 'Auto en parkeren', 'Eten en representatie', 'Bedrijfsuitje en personeel', 'Reizen en verblijf', 'Kantoor en benodigdheden',
  'Huur en gebouw', 'Energie', 'Telefoon en internet', 'Software en abonnementen', 'Marketing en beurzen', 'Verzekeringen', 'Bankkosten', 'Belastingen', 'Onderhoud en reparatie', 'Overig'];
const BETAAL = { bank: 'Bank', pin: 'Pin', creditcard: 'Creditcard', contant: 'Contant' };
const MAAND = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
const r2 = (x) => Math.round(Number(x) * 100) / 100;
const getal = (v) => { if (v === null || v === undefined || v === '') return null; const n = Number(String(v).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
const nl = (n) => Number(n).toFixed(2).replace('.', ',');
const csvCel = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

export const tabs = (actief) => `<div class="segmented rap-tabs">${[['', 'Orders'], ['/kosten', 'Bonnetjes en kosten'], ['/bank', 'Bank controleren'], ['/totaal', 'Totaaloverzicht']]
  .map(([p, l]) => `<a class="btn ${p === actief ? 'primary' : ''}" href="#/kasboek${p}">${l}</a>`).join('')}</div>`;

export function periodes() {
  const nu = new Date(); const j = nu.getFullYear(); const m = nu.getMonth(); const kw = Math.floor(m / 3);
  return {
    maand: ['Deze maand', iso(new Date(j, m, 1)), vandaag()],
    vorige: ['Vorige maand', iso(new Date(j, m - 1, 1)), iso(new Date(j, m, 0))],
    kwartaal: ['Dit kwartaal', iso(new Date(j, kw * 3, 1)), vandaag()],
    vorigkw: ['Vorig kwartaal', iso(new Date(j, kw * 3 - 3, 1)), iso(new Date(j, kw * 3, 0))],
    jaar: ['Dit jaar', `${j}-01-01`, vandaag()],
    vorigjaar: ['Vorig jaar', `${j - 1}-01-01`, `${j - 1}-12-31`],
    alles: ['Alles', '', ''],
  };
}
const periodeBalk = (P) => `<div class="toolbar kb-balk">
  <div class="segmented" id="periodes">${Object.entries(P).map(([k, [l]]) => `<button type="button" class="btn" data-p="${k}">${l}</button>`).join('')}</div>
  <label class="vw-datum">Van <input type="date" id="van"></label><label class="vw-datum">t/m <input type="date" id="tot"></label></div>`;
function koppelPeriode(c, P, start, teken) {
  const kies = (k) => { const [, van, tot] = P[k]; $('#van', c).value = van; $('#tot', c).value = tot;
    c.querySelectorAll('#periodes .btn').forEach((b) => b.classList.toggle('primary', b.dataset.p === k)); teken(); };
  c.querySelectorAll('#periodes .btn').forEach((b) => { b.onclick = () => kies(b.dataset.p); });
  ['#van', '#tot'].forEach((s) => { $(s, c).onchange = () => { c.querySelectorAll('#periodes .btn').forEach((b) => b.classList.remove('primary')); teken(); }; });
  kies(start);
}
const inPeriode = (c) => { const van = $('#van', c).value; const tot = $('#tot', c).value; return (d) => (!van || d >= van) && (!tot || d <= tot); };

// ---------- bonnetje: bestand klaarmaken, bewaren en laten lezen ----------
async function bestandKlaar(file) {
  if (file.type === 'application/pdf') {
    const buf = new Uint8Array(await file.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return { blob: file, type: 'application/pdf', data: btoa(s), naam: file.name };
  }
  // foto verkleinen: sneller, goedkoper en ruim scherp genoeg om te lezen
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(file));
  const f = Math.min(1, 1600 / Math.max(img.width, img.height));
  const cv = document.createElement('canvas'); cv.width = Math.round(img.width * f); cv.height = Math.round(img.height * f);
  cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
  const blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.85));
  const url = cv.toDataURL('image/jpeg', 0.85);
  return { blob, type: 'image/jpeg', data: url.slice(url.indexOf(',') + 1), naam: file.name.replace(/\.[^.]+$/, '') + '.jpg', voorbeeld: url };
}
async function bewaarBon(b) {
  const pad = `bonnen/${vandaag().slice(0, 7)}/${Date.now()}-${b.naam.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  check(await sb.storage.from('media').upload(pad, b.blob, { contentType: b.type, upsert: false }));
  return pad;
}
async function leesBon(b) {
  const { data, error } = await sb.functions.invoke('bon-lezen', { body: { data: b.data, type: b.type, categorieen: CATEGORIEEN } });
  if (error) return { fout: 'De leesfunctie is niet bereikbaar' };
  return data || { fout: 'Geen antwoord' };
}

// ---------- formulier voor een post (nieuw of wijzigen) ----------
export async function postFormulier({ post = {}, titel, voorbeeld, melding } = {}) {
  const v = { datum: vandaag(), richting: 'uit', btw_pct: '21', categorie: 'Overig', betaalwijze: 'pin', ...post };
  if (v.btw_pct === null || v.btw_pct === undefined) v.btw_pct = ''; else v.btw_pct = String(Number(v.btw_pct));
  if (v.bedrag !== undefined && v.bedrag !== null) v.bedrag = nl(v.bedrag);
  if (v.btw_bedrag !== undefined && v.btw_bedrag !== null) v.btw_bedrag = nl(v.btw_bedrag);
  let handBtw = !!post.id || (post.btw_bedrag !== undefined && post.btw_bedrag !== null);
  return modal({
    title: titel || (post.id ? 'Post wijzigen' : 'Kosten of inkomsten toevoegen'), wide: !!voorbeeld,
    body: `${melding ? `<div class="help" style="margin-bottom:12px">${esc(melding)}</div>` : ''}
      <div class="${voorbeeld ? 'bon-split' : ''}">${voorbeeld ? `<div class="bon-voorbeeld">${voorbeeld}</div>` : ''}<div>
      ${formFields([
        { name: 'richting', label: 'Soort', type: 'select', options: { uit: 'Uitgave (kosten)', in: 'Inkomst' } },
        { name: 'datum', label: 'Datum', type: 'date', required: true },
        { name: 'tegenpartij', label: 'Waar / van wie', placeholder: 'bv. Shell, restaurant, leverancier' },
        { name: 'factuurnummer', label: 'Factuurnummer', placeholder: 'alleen bij een factuur' },
        { name: 'categorie', label: 'Soort kosten', type: 'select', options: [...new Set([...CATEGORIEEN, v.categorie])].map((x) => [x, x]) },
        { name: 'bedrag', label: 'Bedrag inclusief btw', required: true, placeholder: '0,00' },
        { name: 'btw_pct', label: 'Btw', type: 'select', options: { 21: '21%', 9: '9%', 0: '0% / geen btw', '': 'Gemengd, zelf invullen' } },
        { name: 'btw_bedrag', label: 'Btw-bedrag', placeholder: '0,00', hint: 'Wordt uitgerekend; aanpassen kan' },
        { name: 'betaalwijze', label: 'Betaald met', type: 'select', options: BETAAL },
        { name: 'omschrijving', label: 'Omschrijving', full: true },
      ], v)}</div></div>`,
    onOpen: (form) => {
      const bed = form.elements.bedrag; const pct = form.elements.btw_pct; const btw = form.elements.btw_bedrag;
      const reken = () => { if (handBtw && pct.value === '') return; const b = getal(bed.value); if (b === null || pct.value === '') return; btw.value = nl(r2(b * Number(pct.value) / (100 + Number(pct.value)))); };
      bed.addEventListener('input', () => { if (!handBtw) reken(); });
      pct.addEventListener('change', () => { handBtw = false; reken(); });
      btw.addEventListener('input', () => { handBtw = true; });
      if (!handBtw) reken();
    },
    onSubmit: async (f) => {
      const bedrag = getal(f.bedrag); if (bedrag === null || bedrag < 0) { toast('Vul een geldig bedrag in', 'error'); return false; }
      const btw = getal(f.btw_bedrag) ?? 0; if (btw > bedrag) { toast('De btw kan niet hoger zijn dan het bedrag', 'error'); return false; }
      return { datum: f.datum, richting: f.richting, bedrag: r2(bedrag), btw_pct: f.btw_pct === null ? null : Number(f.btw_pct), btw_bedrag: r2(btw),
        categorie: f.categorie || 'Overig', tegenpartij: f.tegenpartij, factuurnummer: f.factuurnummer || null, omschrijving: f.omschrijving, betaalwijze: f.betaalwijze };
    },
  });
}

// ====================== Bonnetjes en kosten ======================
export async function renderKosten(c) {
  setTitle('Kasboek');
  const P = periodes();
  c.innerHTML = `
    <div class="page-head"><h1>Kasboek</h1><span class="spacer"></span>
      <button class="btn" id="zelf"><i data-lucide="plus"></i> Zelf toevoegen</button>
      <button class="btn primary" id="bon"><i data-lucide="upload"></i> Bon of factuur uploaden</button>
      <input type="file" id="bestand" accept="image/*,application/pdf" multiple hidden></div>
    ${tabs('/kosten')}
    <div class="bon-drop" id="drop"><i data-lucide="receipt"></i><div><b>Sleep hier een bonnetje of factuur naartoe (foto of pdf)</b>
      <span class="muted">of klik op Bon of factuur uploaden. Datum, leverancier, factuurnummer, bedrag en btw worden gelezen en ingevuld; jij controleert en slaat op. Meerdere tegelijk kan ook.</span></div></div>
    <div id="ai-status"></div>
    ${periodeBalk(P)}
    <div id="kpis"></div>
    <div class="toolbar"><select id="cat"><option value="">Alle soorten kosten</option></select><input type="search" id="q" placeholder="Zoek op winkel, factuurnummer of omschrijving…"></div>
    <div id="inhoud"><p class="muted">Gegevens laden…</p></div>`;
  let posten = []; let bank = new Map();
  const laad = async () => {
    posten = await alles(() => sb.from('kasboek_posten').select('*').order('datum', { ascending: false }).order('id', { ascending: false }));
    const br = await alles(() => sb.from('bank_regels').select('id, post_id').not('post_id', 'is', null).order('id'));
    bank = new Map(br.map((b) => [b.post_id, b.id]));
    const cats = [...new Set(posten.map((p) => p.categorie))].sort(); const sel = $('#cat', c); const was = sel.value;
    sel.innerHTML = '<option value="">Alle soorten kosten</option>' + cats.map((x) => `<option ${x === was ? 'selected' : ''}>${esc(x)}</option>`).join('');
  };
  const teken = () => {
    const ok = inPeriode(c); const q = $('#q', c).value.trim().toLowerCase(); const cat = $('#cat', c).value;
    const per = posten.filter((p) => ok(p.datum));
    const uit = per.filter((p) => p.richting === 'uit'); const inn = per.filter((p) => p.richting === 'in');
    const som = (l, k = 'bedrag') => l.reduce((t, p) => t + Number(p[k]), 0);
    $('#kpis', c).innerHTML = `<div class="rap-kpis">
      <div class="rap-kpi uit"><span class="rap-lbl">Kosten inclusief btw</span><b class="rap-num">${money(som(uit))}</b><span class="rap-uitleg">${uit.length} posten in deze periode</span></div>
      <div class="rap-kpi"><span class="rap-lbl">Waarvan btw</span><b class="rap-num">${money(som(uit, 'btw_bedrag'))}</b><span class="rap-uitleg">zonder btw: ${money(som(uit) - som(uit, 'btw_bedrag'))}</span></div>
      <div class="rap-kpi ink"><span class="rap-lbl">Overige inkomsten</span><b class="rap-num">${money(som(inn))}</b><span class="rap-uitleg">${inn.length} posten, los van verkooporders</span></div>
      <div class="rap-kpi"><span class="rap-lbl">Zonder bon of factuur</span><b class="rap-num">${per.filter((p) => !p.bon_pad).length}</b><span class="rap-uitleg">posten zonder foto of pdf erbij</span></div></div>`;
    const lijst = per.filter((p) => (!cat || p.categorie === cat) && (!q || `${p.tegenpartij || ''} ${p.factuurnummer || ''} ${p.omschrijving || ''} ${p.categorie}`.toLowerCase().includes(q)));
    $('#inhoud', c).innerHTML = `<div class="card"><h2>Posten <span class="muted small" style="font-weight:400">· ${lijst.length}</span></h2>
      ${lijst.length ? `<div class="table-wrap"><table class="list kb-tabel"><thead><tr><th>Datum</th><th>Waar / van wie</th><th>Soort kosten</th><th class="num">Zonder btw</th><th class="num">Btw</th><th class="num">Bedrag</th><th></th></tr></thead><tbody>
      ${lijst.slice(0, 400).map((p) => `<tr><td style="white-space:nowrap">${datum(p.datum)}</td>
        <td>${esc(p.tegenpartij || '')}${p.factuurnummer ? ` <span class="small muted">· factuur ${esc(p.factuurnummer)}</span>` : ''}${p.omschrijving ? `<div class="small muted">${esc(p.omschrijving)}</div>` : ''}</td>
        <td>${esc(p.categorie)}<div class="small muted">${BETAAL[p.betaalwijze] || ''}${bank.has(p.id) ? ' · op de bank gezien' : ''}</div></td>
        <td class="num">${money(p.bedrag - p.btw_bedrag)}</td><td class="num">${money(p.btw_bedrag)}${p.btw_pct !== null ? `<div class="small muted">${Number(p.btw_pct)}%</div>` : ''}</td>
        <td class="num ${p.richting === 'in' ? 'kb-in' : 'kb-uit'}">${p.richting === 'in' ? '' : '− '}${money(p.bedrag)}</td>
        <td class="kb-acties">${p.bon_pad ? `<button class="btn small" data-bon="${p.id}" title="Bonnetje bekijken" aria-label="Bonnetje bekijken"><i data-lucide="receipt"></i></button>` : ''}
          <button class="btn small" data-wijzig="${p.id}" title="Wijzigen" aria-label="Wijzigen"><i data-lucide="pencil"></i></button>
          <button class="btn small danger" data-weg="${p.id}" title="Verwijderen" aria-label="Verwijderen"><i data-lucide="trash-2"></i></button></td></tr>`).join('')}
      </tbody></table></div>` : '<p class="empty">Nog geen posten in deze periode. Upload een bonnetje of voeg er zelf een toe.</p>'}</div>`;
    window.lucide?.createIcons();
  };
  const herlaad = async () => { await laad(); teken(); };

  // één bonnetje verwerken: lezen, laten controleren, opslaan
  const verwerk = async (file, nr, totaal) => {
    const st = $('#ai-status', c); const tel = totaal > 1 ? ` (${nr} van ${totaal})` : '';
    if (!/^image\/|application\/pdf/.test(file.type)) { toast(`${file.name}: alleen foto's en pdf's`, 'error'); return; }
    st.innerHTML = `<div class="help bon-bezig"><span class="spin"></span> ${esc(file.name)} lezen${tel}…</div>`;
    let b; try { b = await bestandKlaar(file); } catch { st.innerHTML = ''; toast(`${file.name} kan niet geopend worden`, 'error'); return; }
    const uit = await leesBon(b); st.innerHTML = '';
    const bon = uit.bon || {};
    const melding = uit.fout === 'geen_sleutel' ? 'Automatisch lezen staat nog niet aan (de Claude-sleutel ontbreekt). Vul de gegevens zelf in; de foto wordt wel bewaard.'
      : uit.fout ? `${uit.fout}. Vul de gegevens zelf in; de foto wordt wel bewaard.`
      : bon.is_bon === false ? 'Dit lijkt geen bon of factuur te zijn. Controleer de gegevens goed.'
      : bon.zeker === false ? `Niet alles was goed leesbaar${bon.opmerking ? `: ${bon.opmerking}` : ''}. Controleer de gegevens.` : `Gelezen van ${bon.soort === 'factuur' ? 'de factuur' : 'het bonnetje'}. Controleer of het klopt en sla op.${bon.opmerking && bon.zeker !== false ? ` Let op: ${bon.opmerking}` : ''}`;
    const post = uit.bon ? { datum: /^\d{4}-\d{2}-\d{2}$/.test(bon.datum || '') ? bon.datum : vandaag(), tegenpartij: bon.tegenpartij || '', factuurnummer: bon.factuurnummer ? String(bon.factuurnummer) : '', bedrag: getal(bon.bedrag) ?? undefined,
      btw_bedrag: getal(bon.btw_bedrag) ?? undefined, btw_pct: [21, 9, 0].includes(Number(bon.btw_pct)) && bon.btw_pct !== null ? Number(bon.btw_pct) : (getal(bon.btw_bedrag) ? null : 21),
      categorie: CATEGORIEEN.includes(bon.categorie) ? bon.categorie : 'Overig', omschrijving: bon.omschrijving || '', betaalwijze: BETAAL[bon.betaalwijze] ? bon.betaalwijze : bon.soort === 'factuur' ? 'bank' : 'pin' } : {};
    const pdfUrl = b.voorbeeld ? null : URL.createObjectURL(b.blob);
    const voorbeeld = b.voorbeeld ? `<img src="${b.voorbeeld}" alt="Bonnetje">` : `<iframe class="bon-pdfview" src="${pdfUrl}#view=FitH" title="${esc(file.name)}"></iframe>`;
    const v = await postFormulier({ post, titel: `${bon.soort === 'factuur' ? 'Factuur' : b.type === 'application/pdf' ? 'Document' : 'Bonnetje'} controleren${tel}`, voorbeeld, melding });
    if (pdfUrl) setTimeout(() => URL.revokeObjectURL(pdfUrl), 1000);
    if (!v) return;
    const pad = await bewaarBon(b);
    check(await sb.from('kasboek_posten').insert({ ...v, bon_pad: pad, bron: uit.bon ? 'bon' : 'handmatig' }));
    toast('Bonnetje opgeslagen', 'ok');
  };
  const verwerkAlle = async (files) => { const l = [...files]; for (let i = 0; i < l.length; i++) await verwerk(l[i], i + 1, l.length); await herlaad(); };
  $('#bon', c).onclick = () => $('#bestand', c).click();
  $('#bestand', c).onchange = async (e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) await verwerkAlle(f); };
  const drop = $('#drop', c);
  drop.onclick = () => $('#bestand', c).click();
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', (e) => { if (e.dataTransfer?.files?.length) verwerkAlle(e.dataTransfer.files); });
  $('#zelf', c).onclick = async () => { const v = await postFormulier({}); if (!v) return; check(await sb.from('kasboek_posten').insert({ ...v, bron: 'handmatig' })); toast('Post toegevoegd', 'ok'); herlaad(); };
  on(c, 'click', '[data-wijzig]', async (_e, el) => { const p = posten.find((x) => x.id === Number(el.dataset.wijzig)); const v = await postFormulier({ post: p }); if (!v) return;
    check(await sb.from('kasboek_posten').update(v).eq('id', p.id)); toast('Opgeslagen', 'ok'); herlaad(); });
  on(c, 'click', '[data-weg]', async (_e, el) => { const p = posten.find((x) => x.id === Number(el.dataset.weg));
    if (!await confirmBox(`Deze post van ${money(p.bedrag)} (${p.tegenpartij || p.categorie}) verwijderen?`, 'Verwijderen')) return;
    check(await sb.from('bank_regels').update({ status: 'open', koppel_ref: null, koppel_tekst: null }).eq('post_id', p.id));
    check(await sb.from('kasboek_posten').delete().eq('id', p.id)); if (p.bon_pad) await sb.storage.from('media').remove([p.bon_pad]); toast('Verwijderd', 'ok'); herlaad(); });
  on(c, 'click', '[data-bon]', async (_e, el) => { const p = posten.find((x) => x.id === Number(el.dataset.bon)); const u = await mediaUrl(p.bon_pad); if (u) window.open(u, '_blank', 'noopener'); else toast('Het bonnetje is niet gevonden', 'error'); });
  $('#q', c).oninput = teken; $('#cat', c).onchange = teken;
  sb.functions.invoke('bon-lezen', { body: { actie: 'status' } }).then(({ data }) => { if (data && data.sleutel === false && $('#ai-status', c)) $('#ai-status', c).innerHTML = '<div class="help" style="margin-bottom:16px">Automatisch lezen van bonnetjes staat nog niet aan: de Claude-sleutel moet nog in Supabase gezet worden. Tot die tijd kun je een bonnetje uploaden en de gegevens zelf invullen.</div>'; }).catch(() => {});
  await laad();
  koppelPeriode(c, P, 'jaar', teken);
}

// ====================== Bank controleren ======================
// Rabobank-export (CSV uit internetbankieren): kolommen op naam, zodat een extra of verschoven kolom niet uitmaakt
function leesCsv(tekst) {
  const rijen = []; let rij = []; let cel = ''; let q = false;
  for (let i = 0; i < tekst.length; i++) { const ch = tekst[i];
    if (q) { if (ch === '"') { if (tekst[i + 1] === '"') { cel += '"'; i++; } else q = false; } else cel += ch; }
    else if (ch === '"') q = true; else if (ch === ',' || ch === ';') { rij.push(cel); cel = ''; }
    else if (ch === '\n') { rij.push(cel); rijen.push(rij); rij = []; cel = ''; } else if (ch !== '\r') cel += ch; }
  if (cel !== '' || rij.length) { rij.push(cel); rijen.push(rij); }
  return rijen.filter((r) => r.some((x) => x.trim() !== ''));
}
export function leesRabo(tekst) {
  const rijen = leesCsv(tekst.replace(/^﻿/, '')); if (rijen.length < 2) throw new Error('Het bestand is leeg');
  const kop = rijen[0].map((k) => k.trim().toLowerCase());
  const kol = (...namen) => { for (const n of namen) { const i = kop.findIndex((k) => k === n || k.startsWith(n)); if (i >= 0) return i; } return -1; };
  const K = { rek: kol('iban/bban', 'rekening'), vnr: kol('volgnr'), dat: kol('datum'), bed: kol('bedrag'), saldo: kol('saldo na trn', 'saldo'), tegen: kol('tegenrekening iban/bban', 'tegenrekening'), naam: kol('naam tegenpartij', 'naam') };
  if (K.dat < 0 || K.bed < 0) throw new Error('Dit lijkt geen export van de Rabobank te zijn (de kolommen Datum en Bedrag ontbreken)');
  const oms = kop.map((k, i) => (k.startsWith('omschrijving') ? i : -1)).filter((i) => i >= 0);
  return rijen.slice(1).map((r, n) => {
    let d = (r[K.dat] || '').trim(); const m = d.match(/^(\d{2})-(\d{2})-(\d{4})$/); if (m) d = `${m[3]}-${m[2]}-${m[1]}`;
    const bedrag = getal((r[K.bed] || '').replace('+', '').replace(/\.(?=\d{3}(\D|$))/g, ''));
    const tekstOms = oms.map((i) => (r[i] || '').trim()).filter(Boolean).join(' ').replace(/\s+/g, ' ');
    const rek = (K.rek >= 0 ? r[K.rek] : '').trim() || 'rekening';
    return { rekening: rek, volgnr: (K.vnr >= 0 && r[K.vnr].trim()) ? r[K.vnr].trim().replace(/^0+(?=\d)/, '') : `${d}-${bedrag}-${n}`, datum: d, bedrag, saldo: K.saldo >= 0 ? getal((r[K.saldo] || '').replace('+', '')) : null,
      tegenrekening: K.tegen >= 0 ? r[K.tegen].trim() || null : null, naam: K.naam >= 0 ? r[K.naam].trim() || null : null, omschrijving: tekstOms || null };
  }).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.datum) && x.bedrag !== null);
}
const dagen = (a, b) => Math.abs((new Date(a) - new Date(b)) / 86400000);
// eerste gok voor de soort kosten, op de naam en omschrijving van de bankregel
const GOK = [[/shell|esso|bp |total|tango|tinq|texaco|tank|q8|fastned|laadpaal/i, 'Brandstof'], [/q-?park|parkeer|parking|anwb|garage|apk/i, 'Auto en parkeren'],
  [/restaurant|brasserie|cafe|café|lunch|diner|thuisbezorgd|bistro|hotel.*rest/i, 'Eten en representatie'], [/hotel|booking|ns |klm|ryanair|transavia|taxi|uber/i, 'Reizen en verblijf'],
  [/kpn|ziggo|vodafone|odido|t-mobile/i, 'Telefoon en internet'], [/essent|eneco|vattenfall|engie|luminus|greenchoice|wml|waterleiding/i, 'Energie'],
  [/verzekering|interpolis|achmea|nationale.nederlanden|allianz/i, 'Verzekeringen'], [/belastingdienst/i, 'Belastingen'], [/kosten.*rabo|rabo.*kosten|rente|betaalpakket/i, 'Bankkosten'],
  [/google|meta |facebook|linkedin|shopify|microsoft|adobe|apple|anthropic|supabase/i, 'Software en abonnementen'], [/huur/i, 'Huur en gebouw']];
const gokCat = (t) => (GOK.find(([re]) => re.test(t)) || [null, 'Overig'])[1];

// ---- Bankbestand inlezen en ontvangen bedragen automatisch bij de juiste verkooporder boeken ----
// Een bijschrijving wordt geboekt als in de naam/omschrijving een factuurnummer of ordernummer staat dat bij precies één open order past.
// De betaling krijgt 'controleren' (paarse markering) tot iemand hem heeft nagekeken. Bij twijfel wordt er niets geboekt.
export async function bankInlezen(file) {
  const buf = await file.arrayBuffer(); let tekst;
  try { tekst = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { tekst = new TextDecoder('windows-1252').decode(buf); }
  const nieuw = leesRabo(tekst);
  if (!nieuw.length) throw new Error('Geen transacties gevonden in dit bestand');
  const telVoor = (await sb.from('bank_regels').select('id', { count: 'exact', head: true })).count || 0;
  for (let i = 0; i < nieuw.length; i += 500) check(await sb.from('bank_regels').upsert(nieuw.slice(i, i + 500), { onConflict: 'rekening,volgnr', ignoreDuplicates: true }));
  const telNa = (await sb.from('bank_regels').select('id', { count: 'exact', head: true })).count || 0;
  const geboekt = await bankBoekVerkoop();
  return { gelezen: nieuw.length, erbij: telNa - telVoor, geboekt };
}
export async function bankBoekVerkoop() {
  const open = (await alles(() => sb.from('bank_regels').select('*').eq('status', 'open').gt('bedrag', 0).order('datum').order('id')));
  if (!open.length) return [];
  const [orders, tot, facturen, bet] = await Promise.all([
    alles(() => sb.from('verkooporders').select('id, orderbev_nummer, offertenummer, status, klanten(naam)').not('status', 'in', '(geannuleerd)').order('id')),
    alles(() => sb.from('v_verkooporder_totalen').select('verkooporder_id, totaal, betaald').order('verkooporder_id')),
    alles(() => sb.from('verkoop_facturen').select('verkooporder_id, factuurnummer, soort, bedrag, vervallen_op').order('factuurnummer')),
    alles(() => sb.from('verkoop_betalingen').select('id, verkooporder_id, datum, bedrag, bank_regel_id').order('id')),
  ]);
  const T = new Map(tot.map((t) => [t.verkooporder_id, { totaal: Number(t.totaal), betaald: Number(t.betaald) }]));
  const O = new Map(orders.map((o) => [o.id, o]));
  const opFactuur = new Map(facturen.map((f) => [String(f.factuurnummer), f]));
  const opOrder = new Map(orders.filter((o) => o.orderbev_nummer).map((o) => [String(o.orderbev_nummer), o]));
  const uit = [];
  for (const r of open) {
    const tekst = `${r.omschrijving || ''} ${r.naam || ''}`; const bedrag = Number(r.bedrag);
    // nummers met een woord ervoor (factuur 9007, order 9004) zijn zeker; losse nummers zijn een gok
    const kand = new Map(); // order-id -> {zeker, via}
    const voeg = (oid, via, zeker) => { if (!O.has(oid)) return; const k = kand.get(oid); if (!k || (zeker && !k.zeker)) kand.set(oid, { via, zeker }); };
    for (const m of tekst.matchAll(/\b(factuur|fact\.?|faktuur|invoice|inv\.?)\s*[-:.#]?\s*(?:nr\.?|nummer|no\.?)?\s*[-:.#]?\s*(\d{4,6})\b/gi)) { const f = opFactuur.get(m[2]); if (f) voeg(f.verkooporder_id, `factuur ${m[2]}`, true); }
    for (const m of tekst.matchAll(/\b(orderbevestiging|order|ob|bestelling)\s*[-:.#]?\s*(?:nr\.?|nummer|no\.?)?\s*[-:.#]?\s*(\d{4,6})\b/gi)) { const o = opOrder.get(m[2]); if (o) voeg(o.id, `order ${m[2]}`, true); }
    if (!kand.size) for (const m of tekst.matchAll(/(?<![\d.,])(\d{4,6})(?![\d.,])/g)) {
      const f = opFactuur.get(m[1]); if (f) voeg(f.verkooporder_id, `factuur ${m[1]}`, false);
      const o = opOrder.get(m[1]); if (o) voeg(o.id, `order ${m[1]}`, false);
    }
    // alleen orders waar dit bedrag nog op past
    let over = [...kand.entries()].filter(([oid]) => { const t = T.get(oid); return t && bedrag <= t.totaal - t.betaald + 0.005; });
    if (over.some(([, k]) => k.zeker)) over = over.filter(([, k]) => k.zeker);
    if (over.length > 1) { // meerdere mogelijk: alleen kiezen als het bedrag bij precies één precies klopt (open bedrag, of een factuurbedrag)
      const precies = over.filter(([oid]) => { const t = T.get(oid); return Math.abs(t.totaal - t.betaald - bedrag) < 0.005 || facturen.some((f) => f.verkooporder_id === oid && f.bedrag !== null && !f.vervallen_op && Math.abs(Number(f.bedrag) - bedrag) < 0.005); });
      over = precies.length === 1 ? precies : [];
    }
    if (over.length !== 1) continue;
    const [oid, k] = over[0]; const t = T.get(oid); const o = O.get(oid);
    // een los nummer zonder woord ervoor: alleen boeken als ook het bedrag precies klopt
    if (!k.zeker && !(Math.abs(t.totaal - t.betaald - bedrag) < 0.005 || facturen.some((f) => f.verkooporder_id === oid && f.bedrag !== null && !f.vervallen_op && Math.abs(Number(f.bedrag) - bedrag) < 0.005))) continue;
    // staat deze betaling er al (met de hand ingevoerd)? Dan alleen koppelen, niet dubbel boeken
    const al = bet.find((b) => b.verkooporder_id === oid && !b.bank_regel_id && Math.abs(Number(b.bedrag) - bedrag) < 0.005 && dagen(b.datum, r.datum) <= 45);
    const naam = `${o.orderbev_nummer ? `Order ${o.orderbev_nummer}` : 'Verkooporder'} · ${o.klanten?.naam || ''}`;
    if (al) {
      check(await sb.from('verkoop_betalingen').update({ bank_regel_id: r.id }).eq('id', al.id)); al.bank_regel_id = r.id;
      check(await sb.from('bank_regels').update({ status: 'gekoppeld', koppel_ref: `vb:${al.id}`, koppel_tekst: naam }).eq('id', r.id));
      continue;
    }
    const soort = t.betaald < 0.005 && bedrag < t.totaal - 0.005 ? 'aanbetaling' : 'restbetaling';
    const [vb] = check(await sb.from('verkoop_betalingen').insert({ verkooporder_id: oid, datum: r.datum, bedrag, soort, betaalwijze: 'bank', controleren: true, bank_regel_id: r.id,
      omschrijving: `Van bankafschrift (${k.via}): ${(r.naam || '').slice(0, 60)}` }).select('id'));
    check(await sb.from('bank_regels').update({ status: 'gekoppeld', koppel_ref: `vb:${vb.id}`, koppel_tekst: `${naam} · nog nakijken` }).eq('id', r.id));
    t.betaald += bedrag; bet.push({ id: vb.id, verkooporder_id: oid, datum: r.datum, bedrag, bank_regel_id: r.id });
    uit.push({ order: oid, nr: o.orderbev_nummer, klant: o.klanten?.naam || '', bedrag, soort, via: k.via });
  }
  return uit;
}
export const bankMelding = (u) => `${u.erbij} nieuwe bankregels ingelezen${u.gelezen - u.erbij ? `, ${u.gelezen - u.erbij} stonden er al in` : ''}.${u.geboekt.length ? ` ${u.geboekt.length} betaling${u.geboekt.length === 1 ? ' is' : 'en zijn'} bij een verkooporder geboekt: kijk ${u.geboekt.length === 1 ? 'die' : 'ze'} na (paars).` : ''}`;

export async function renderBank(c) {
  setTitle('Kasboek');
  c.innerHTML = `
    <div class="page-head"><h1>Kasboek</h1><span class="spacer"></span>
      <button class="btn primary" id="upload"><i data-lucide="upload"></i> Bankafschrift inlezen</button><input type="file" id="bestand" accept=".csv,text/csv" hidden></div>
    ${tabs('/bank')}
    <div class="help" style="margin-bottom:16px">Download in Rabo Internetbankieren de transacties als <b>CSV</b>-bestand en lees dat hier in. Elke regel wordt vergeleken met wat al in het kasboek staat. Wat klopt keur je goed; wat ontbreekt boek je met één klik als kosten. Een regel die je al eens hebt ingelezen komt er niet dubbel in.</div>
    <div id="kpis"></div>
    <div class="toolbar"><div class="segmented" id="filter"><button type="button" class="btn primary" data-f="open">Nog te controleren</button><button type="button" class="btn" data-f="gekoppeld">Klopt</button><button type="button" class="btn" data-f="genegeerd">Overgeslagen</button><button type="button" class="btn" data-f="">Alles</button></div>
      <input type="search" id="q" placeholder="Zoek op naam of omschrijving…"><span class="spacer"></span><button class="btn" id="alles-ok" hidden><i data-lucide="check-check"></i> Alle voorstellen goedkeuren</button></div>
    <div id="inhoud"><p class="muted">Gegevens laden…</p></div>`;
  let regels = []; let kand = []; let filter = 'open'; let voorstel = new Map();
  const laad = async () => {
    const [br, posten, vb, ib, ik] = await Promise.all([
      alles(() => sb.from('bank_regels').select('*').order('datum', { ascending: false }).order('id', { ascending: false })),
      alles(() => sb.from('kasboek_posten').select('id, datum, richting, bedrag, tegenpartij, categorie, factuurnummer').order('id')),
      alles(() => sb.from('verkoop_betalingen').select('id, datum, bedrag, verkooporders(orderbev_nummer, factuurnummer, klanten(naam))').gte('datum', '2026-01-01').order('id')),
      alles(() => sb.from('inkoop_betalingen').select('id, datum, bedrag_eur, inkooporders(ordernummer, leveranciers(naam))').gte('datum', '2026-01-01').order('id')),
      alles(() => sb.from('inkoop_kosten').select('id, datum, bedrag_eur, soort, inkooporders(ordernummer, leveranciers(naam))').gte('datum', '2026-01-01').order('id')),
    ]);
    regels = br;
    kand = [
      ...posten.map((p) => ({ ref: `post:${p.id}`, post: p.id, fnr: (p.factuurnummer || '').trim(), dag: p.datum, bedrag: (p.richting === 'in' ? 1 : -1) * Number(p.bedrag), tekst: `${p.categorie}${p.tegenpartij ? ` · ${p.tegenpartij}` : ''}`, naam: p.tegenpartij || '' })),
      ...vb.map((b) => ({ ref: `vb:${b.id}`, dag: b.datum, bedrag: Number(b.bedrag), tekst: `${b.verkooporders?.factuurnummer ? `Factuur ${b.verkooporders.factuurnummer}` : `Order ${b.verkooporders?.orderbev_nummer ?? ''}`} · ${b.verkooporders?.klanten?.naam || ''}`, naam: b.verkooporders?.klanten?.naam || '' })),
      ...ib.map((b) => ({ ref: `ib:${b.id}`, dag: b.datum, bedrag: -Number(b.bedrag_eur), tekst: `PO ${b.inkooporders?.ordernummer ?? ''} · ${b.inkooporders?.leveranciers?.naam || ''}`, naam: b.inkooporders?.leveranciers?.naam || '' })),
      ...ik.map((b) => ({ ref: `ik:${b.id}`, dag: b.datum, bedrag: -Number(b.bedrag_eur), tekst: `PO ${b.inkooporders?.ordernummer ?? ''} · ${b.soort}`, naam: b.inkooporders?.leveranciers?.naam || '' })),
    ];
    // voorstel per open regel: zelfde bedrag, datum dichtbij, nog niet aan een andere regel gekoppeld
    const bezet = new Set(regels.filter((r) => r.koppel_ref).map((r) => r.koppel_ref)); voorstel = new Map();
    regels.filter((r) => r.status === 'open').sort((a, b) => a.datum.localeCompare(b.datum)).forEach((r) => {
      const tk = `${r.naam || ''} ${r.omschrijving || ''}`.toLowerCase();   // een factuur wordt vaak pas later betaald: met het factuurnummer in de omschrijving tot 120 dagen
      const best = kand.filter((k) => !bezet.has(k.ref) && Math.abs(k.bedrag - Number(r.bedrag)) < 0.005 && dagen(k.dag, r.datum) <= (k.ref.startsWith('post') ? (k.fnr && k.fnr.length >= 3 && tk.includes(k.fnr.toLowerCase()) ? 120 : 10) : 45))
        .sort((x, y) => dagen(x.dag, r.datum) - dagen(y.dag, r.datum))[0];
      if (best) { voorstel.set(r.id, best); bezet.add(best.ref); }
    });
  };
  const teken = () => {
    const q = $('#q', c).value.trim().toLowerCase(); const open = regels.filter((r) => r.status === 'open');
    $('#kpis', c).innerHTML = regels.length ? `<div class="rap-kpis">
      <div class="rap-kpi ${open.length ? 'uit' : 'plus'}"><span class="rap-lbl">Nog te controleren</span><b class="rap-num">${open.length}</b><span class="rap-uitleg">${voorstel.size} met een voorstel, ${open.length - voorstel.size} onbekend</span></div>
      <div class="rap-kpi plus"><span class="rap-lbl">Klopt</span><b class="rap-num">${regels.filter((r) => r.status === 'gekoppeld').length}</b><span class="rap-uitleg">gekoppeld aan het kasboek</span></div>
      <div class="rap-kpi"><span class="rap-lbl">Overgeslagen</span><b class="rap-num">${regels.filter((r) => r.status === 'genegeerd').length}</b><span class="rap-uitleg">privé of tussen eigen rekeningen</span></div>
      <div class="rap-kpi"><span class="rap-lbl">Ingelezen t/m</span><b class="rap-num">${datum(regels[0].datum)}</b><span class="rap-uitleg">${regels.length} bankregels vanaf ${datum(regels[regels.length - 1].datum)}</span></div></div>` : '';
    $('#alles-ok', c).style.display = filter === 'open' && voorstel.size > 1 ? '' : 'none';
    const lijst = regels.filter((r) => (!filter || r.status === filter) && (!q || `${r.naam || ''} ${r.omschrijving || ''}`.toLowerCase().includes(q)));
    $('#inhoud', c).innerHTML = `<div class="card">${lijst.length ? `<div class="table-wrap"><table class="list kb-tabel smal bank-tabel"><thead><tr><th>Datum</th><th>Naam en omschrijving</th><th class="num">Bedrag</th><th>In het kasboek</th><th></th></tr></thead><tbody>
      ${lijst.slice(0, 300).map((r) => { const v = voorstel.get(r.id);
        return `<tr><td style="white-space:nowrap">${datum(r.datum)}</td><td class="cel-oms"><b>${esc(r.naam || '')}</b><div class="small muted bank-oms" title="${esc(r.omschrijving || '')}">${esc(r.omschrijving || '')}</div></td>
        <td class="num ${r.bedrag >= 0 ? 'kb-in' : 'kb-uit'}" style="white-space:nowrap">${money(r.bedrag)}</td>
        <td class="cel-status">${r.status === 'gekoppeld' ? `${/nog nakijken$/.test(r.koppel_tekst || '') ? '<span class="badge paars">Automatisch geboekt</span>' : '<span class="badge green">Klopt</span>'} <span class="small">${esc(r.koppel_tekst || '')}</span>` : r.status === 'genegeerd' ? `<span class="badge">Overgeslagen</span> <span class="small muted">${esc(r.koppel_tekst || '')}</span>`
          : v ? `<span class="badge orange">Voorstel</span> <span class="small">${esc(v.tekst)} · ${datum(v.dag)}</span>` : '<span class="badge red">Staat er niet in</span>'}</td>
        <td class="kb-acties"><div class="acties-rij">${r.status === 'open' ? `${v ? `<button class="btn small primary" data-ok="${r.id}"><i data-lucide="check"></i> Klopt</button>` : ''}
          <button class="btn small" data-boek="${r.id}">${r.bedrag < 0 ? 'Boek als kosten' : 'Boek als inkomst'}</button><button class="btn small" data-skip="${r.id}">Overslaan</button>`
          : `<button class="btn small" data-terug="${r.id}">Terugzetten</button>`}</div></td></tr>`; }).join('')}
      </tbody></table></div>${lijst.length > 300 ? `<p class="small muted" style="margin-top:12px">De eerste 300 van ${lijst.length} regels. Gebruik het zoekveld om te verfijnen.</p>` : ''}`
      : `<p class="empty">${regels.length ? (filter === 'open' ? 'Alles is gecontroleerd.' : 'Geen regels.') : 'Nog geen bankafschrift ingelezen.'}</p>`}</div>`;
    window.lucide?.createIcons();
  };
  const herlaad = async () => { await laad(); teken(); };
  const zet = async (id, velden) => { check(await sb.from('bank_regels').update(velden).eq('id', id)); };
  $('#upload', c).onclick = () => $('#bestand', c).click();
  $('#bestand', c).onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    let u; try { u = await bankInlezen(f); } catch (err) { toast(err.message || 'Het bestand kon niet gelezen worden', 'error'); return; }
    await herlaad(); toast(bankMelding(u), 'ok');
  };
  on(c, 'click', '[data-ok]', async (_e, el) => { const id = Number(el.dataset.ok); const v = voorstel.get(id); if (!v) return;
    await zet(id, { status: 'gekoppeld', koppel_ref: v.ref, koppel_tekst: v.tekst, post_id: v.post || null }); herlaad(); });
  $('#alles-ok', c).onclick = async () => { if (!await confirmBox(`${voorstel.size} voorstellen goedkeuren? Het bedrag is bij allemaal precies gelijk; kijk de lijst eerst even na.`, 'Goedkeuren')) return;
    for (const [id, v] of voorstel) await zet(id, { status: 'gekoppeld', koppel_ref: v.ref, koppel_tekst: v.tekst, post_id: v.post || null }); toast('Goedgekeurd', 'ok'); herlaad(); };
  on(c, 'click', '[data-boek]', async (_e, el) => { const r = regels.find((x) => x.id === Number(el.dataset.boek)); const uit = r.bedrag < 0;
    const v = await postFormulier({ titel: uit ? 'Boeken als kosten' : 'Boeken als inkomst', melding: `Van het bankafschrift: ${r.naam || ''} ${r.omschrijving || ''}`.slice(0, 220),
      post: { datum: r.datum, richting: uit ? 'uit' : 'in', bedrag: Math.abs(r.bedrag), tegenpartij: r.naam || '', omschrijving: (r.omschrijving || '').slice(0, 120), categorie: gokCat(`${r.naam || ''} ${r.omschrijving || ''}`), betaalwijze: 'bank', btw_pct: 21 } });
    if (!v) return;
    const [p] = check(await sb.from('kasboek_posten').insert({ ...v, bron: 'bank' }).select('id'));
    await zet(r.id, { status: 'gekoppeld', koppel_ref: `post:${p.id}`, koppel_tekst: `${v.categorie}${v.tegenpartij ? ` · ${v.tegenpartij}` : ''}`, post_id: p.id }); toast('Geboekt', 'ok'); herlaad(); });
  on(c, 'click', '[data-skip]', async (_e, el) => { const id = Number(el.dataset.skip);
    const v = await modal({ title: 'Regel overslaan', submitLabel: 'Overslaan', body: formFields([{ name: 'reden', label: 'Waarom hoort dit niet in het kasboek?', type: 'select', options: [['Privé', 'Privé'], ['Tussen eigen rekeningen', 'Tussen eigen rekeningen'], ['Staat al op een andere manier in het kasboek', 'Staat er al op een andere manier in'], ['Anders', 'Anders']] }]), onSubmit: (f) => f });
    if (!v) return; await zet(id, { status: 'genegeerd', koppel_tekst: v.reden }); herlaad(); });
  on(c, 'click', '[data-terug]', async (_e, el) => { const rid = Number(el.dataset.terug);
    const auto = check(await sb.from('verkoop_betalingen').select('id, controleren').eq('bank_regel_id', rid));
    if (auto.some((b) => b.controleren)) { if (!await confirmBox('Deze regel is automatisch als betaling bij een verkooporder geboekt. Terugzetten haalt die betaling daar ook weg.', 'Terugzetten')) return; check(await sb.from('verkoop_betalingen').delete().eq('bank_regel_id', rid).eq('controleren', true)); }
    await zet(rid, { status: 'open', koppel_ref: null, koppel_tekst: null, post_id: null }); herlaad(); });
  c.querySelectorAll('#filter .btn').forEach((b) => { b.onclick = () => { filter = b.dataset.f; c.querySelectorAll('#filter .btn').forEach((x) => x.classList.toggle('primary', x === b)); teken(); }; });
  $('#q', c).oninput = teken;
  await herlaad();
}

// ====================== Totaaloverzicht ======================
export async function renderTotaal(c) {
  setTitle('Kasboek');
  const P = periodes();
  c.innerHTML = `
    <div class="page-head"><h1>Kasboek</h1><span class="spacer"></span><button class="btn primary" id="excel"><i data-lucide="download"></i> Excel voor de accountant</button></div>
    ${tabs('/totaal')}
    <p class="muted" style="margin:0 0 16px">Alles bij elkaar: betalingen van verkoop- en inkooporders plus alle losse kosten en inkomsten, met de btw apart.</p>
    ${periodeBalk(P)}
    <div id="inhoud"><p class="muted">Gegevens laden…</p></div>`;
  const [vb, ib, ik, posten, bankOpen] = await Promise.all([
    alles(() => sb.from('verkoop_betalingen').select('id, datum, bedrag, omschrijving, verkooporders(orderbev_nummer, factuurnummer, btw_regeling, klanten(naam))').order('id')),
    alles(() => sb.from('inkoop_betalingen').select('id, datum, bedrag_eur, omschrijving, inkooporders(ordernummer, leveranciers(naam))').order('id')),
    alles(() => sb.from('inkoop_kosten').select('id, datum, soort, bedrag_eur, omschrijving, inkooporders(ordernummer, leveranciers(naam))').order('id')),
    alles(() => sb.from('kasboek_posten').select('*').order('id')),
    sb.from('bank_regels').select('id', { count: 'exact', head: true }).eq('status', 'open'),
  ]);
  const regels = [
    ...vb.map((b) => { const o = b.verkooporders || {}; const btw = o.btw_regeling === 'nl21' ? r2(Number(b.bedrag) * 21 / 121) : 0;
      return { dag: b.datum, in: true, cat: 'Verkoop tapijten (verkooporders)', bedrag: Number(b.bedrag), btw, pct: o.btw_regeling === 'nl21' ? 21 : 0, wie: o.klanten?.naam || '', oms: o.factuurnummer ? `Factuur ${o.factuurnummer}` : `Order ${o.orderbev_nummer ?? ''}`, bon: '' }; }),
    ...ib.map((b) => ({ dag: b.datum, in: false, cat: 'Inkoop tapijten (inkooporders)', bedrag: Number(b.bedrag_eur), btw: 0, pct: null, wie: b.inkooporders?.leveranciers?.naam || '', oms: `PO ${b.inkooporders?.ordernummer ?? ''}`, bon: '' })),
    ...ik.map((b) => ({ dag: b.datum, in: false, cat: 'Vracht en invoerkosten (inkooporders)', bedrag: Number(b.bedrag_eur), btw: 0, pct: null, wie: b.inkooporders?.leveranciers?.naam || '', oms: `PO ${b.inkooporders?.ordernummer ?? ''} · ${b.soort}`, bon: '' })),
    ...posten.map((p) => ({ dag: p.datum, in: p.richting === 'in', cat: p.categorie, bedrag: Number(p.bedrag), btw: Number(p.btw_bedrag), pct: p.btw_pct === null ? null : Number(p.btw_pct), wie: p.tegenpartij || '', oms: [p.factuurnummer ? `Factuur ${p.factuurnummer}` : '', p.omschrijving || ''].filter(Boolean).join(' · '), bon: p.bon_pad ? 'ja' : 'nee' })),
  ].map((r) => ({ ...r, dag: String(r.dag).slice(0, 10) })).sort((a, b) => a.dag.localeCompare(b.dag));
  let per = []; let groepen = [];
  const teken = () => {
    const ok = inPeriode(c); per = regels.filter((r) => ok(r.dag));
    const g = new Map(); per.forEach((r) => { const k = `${r.in ? 'in' : 'uit'}|${r.cat}`; const x = g.get(k) || { in: r.in, cat: r.cat, n: 0, bedrag: 0, btw: 0 }; x.n++; x.bedrag += r.bedrag; x.btw += r.btw; g.set(k, x); });
    groepen = [...g.values()].sort((a, b) => (a.in === b.in ? b.bedrag - a.bedrag : a.in ? -1 : 1));
    const som = (inn, k) => groepen.filter((x) => x.in === inn).reduce((t, x) => t + x[k], 0);
    const inn = som(true, 'bedrag'); const uit = som(false, 'bedrag'); const btwIn = som(true, 'btw'); const btwUit = som(false, 'btw');
    const rij = (x) => `<tr><td>${esc(x.cat)}</td><td class="num">${x.n}</td><td class="num">${money(x.bedrag - x.btw)}</td><td class="num">${money(x.btw)}</td><td class="num"><b>${money(x.bedrag)}</b></td></tr>`;
    const tot = (l, inK) => `<tr class="kb-tot"><td>${l}</td><td></td><td class="num">${money(som(inK, 'bedrag') - som(inK, 'btw'))}</td><td class="num">${money(som(inK, 'btw'))}</td><td class="num">${money(som(inK, 'bedrag'))}</td></tr>`;
    const mnd = new Map(); per.forEach((r) => { const k = r.dag.slice(0, 7); const x = mnd.get(k) || { in: 0, uit: 0 }; if (r.in) x.in += r.bedrag; else x.uit += r.bedrag; mnd.set(k, x); });
    const maanden = [...mnd.entries()].sort((a, b) => b[0].localeCompare(a[0]));
    $('#inhoud', c).innerHTML = `
      ${bankOpen.count ? `<div class="help" style="margin-bottom:16px">Er staan nog ${bankOpen.count} bankregels open die niet gecontroleerd zijn. <a href="#/kasboek/bank">Eerst controleren</a>, dan is dit overzicht compleet.</div>` : ''}
      <div class="rap-kpis">
        <div class="rap-kpi ink"><span class="rap-lbl">Totaal ontvangen</span><b class="rap-num">${money(inn)}</b><span class="rap-uitleg">zonder btw: ${money(inn - btwIn)}</span></div>
        <div class="rap-kpi uit"><span class="rap-lbl">Totaal uitgegeven</span><b class="rap-num">${money(uit)}</b><span class="rap-uitleg">zonder btw: ${money(uit - btwUit)}</span></div>
        <div class="rap-kpi ${inn - uit < 0 ? 'min' : 'plus'}"><span class="rap-lbl">Balans</span><b class="rap-num">${money(inn - uit)}</b><span class="rap-uitleg">ontvangen min uitgegeven</span></div>
        <div class="rap-kpi"><span class="rap-lbl">Btw per saldo</span><b class="rap-num">${money(btwIn - btwUit)}</b><span class="rap-uitleg">${money(btwIn)} ontvangen · ${money(btwUit)} betaald op kosten</span></div></div>
      <div class="card"><h2>Per soort</h2>${groepen.length ? `<div class="table-wrap"><table class="list"><thead><tr><th>Soort</th><th class="num">Aantal</th><th class="num">Zonder btw</th><th class="num">Btw</th><th class="num">Inclusief btw</th></tr></thead><tbody>
        <tr class="kb-kop"><td colspan="5">Ontvangen</td></tr>${groepen.filter((x) => x.in).map(rij).join('')}${tot('Totaal ontvangen', true)}
        <tr class="kb-kop"><td colspan="5">Uitgegeven</td></tr>${groepen.filter((x) => !x.in).map(rij).join('')}${tot('Totaal uitgegeven', false)}
        </tbody></table></div>
        <p class="small muted" style="margin-top:12px">Bij verkooporders is de btw teruggerekend uit het betaalde bedrag (21% bij Nederlandse orders, anders 0%). Bij inkooporders staat geen btw: die is in het systeem niet apart vastgelegd.</p>` : '<p class="empty">Niets in deze periode.</p>'}</div>
      ${maanden.length > 1 ? `<div class="card"><h2>Per maand</h2><div class="table-wrap"><table class="list"><thead><tr><th>Maand</th><th class="num">Ontvangen</th><th class="num">Uitgegeven</th><th class="num">Balans</th></tr></thead><tbody>
        ${maanden.slice(0, 36).map(([k, x]) => `<tr><td>${MAAND[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}</td><td class="num">${money(x.in)}</td><td class="num">${money(x.uit)}</td><td class="num"><b class="${x.in - x.uit < 0 ? 'neg' : ''}">${money(x.in - x.uit)}</b></td></tr>`).join('')}</tbody></table></div></div>` : ''}`;
  };
  $('#excel', c).onclick = async () => {
    const van = $('#van', c).value || 'begin'; const tot = $('#tot', c).value || vandaag(); const naam = `kasboek-koreman-${van}-tot-${tot}`;
    const kopR = ['Datum', 'Ontvangen/Uitgegeven', 'Soort', 'Naam', 'Omschrijving', 'Zonder btw', 'Btw', 'Btw %', 'Inclusief btw', 'Bon/factuur'];
    const alle = per.map((r) => [r.dag, r.in ? 'Ontvangen' : 'Uitgegeven', r.cat, r.wie, r.oms, r2(r.bedrag - r.btw), r2(r.btw), r.pct ?? '', r2(r.bedrag), r.bon]);
    const ovz = [['Kasboek Koreman Exclusive Carpets'], [`Periode: ${van} t/m ${tot}`], [], ['Ontvangen/Uitgegeven', 'Soort', 'Aantal', 'Zonder btw', 'Btw', 'Inclusief btw'],
      ...groepen.map((x) => [x.in ? 'Ontvangen' : 'Uitgegeven', x.cat, x.n, r2(x.bedrag - x.btw), r2(x.btw), r2(x.bedrag)])];
    try {
      const X = await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs');
      const wb = X.utils.book_new(); const s1 = X.utils.aoa_to_sheet(ovz); s1['!cols'] = [{ wch: 22 }, { wch: 38 }, { wch: 8 }, { wch: 14 }, { wch: 12 }, { wch: 14 }];
      const s2 = X.utils.aoa_to_sheet([kopR, ...alle]); s2['!cols'] = [{ wch: 11 }, { wch: 12 }, { wch: 34 }, { wch: 28 }, { wch: 40 }, { wch: 12 }, { wch: 10 }, { wch: 7 }, { wch: 13 }, { wch: 9 }];
      X.utils.book_append_sheet(wb, s1, 'Overzicht'); X.utils.book_append_sheet(wb, s2, 'Alle regels'); X.writeFile(wb, `${naam}.xlsx`);
    } catch {
      const blob = new Blob(['﻿' + [kopR, ...alle].map((x) => x.map((v) => csvCel(typeof v === 'number' ? nl(v) : v)).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${naam}.csv`; a.click();
    }
  };
  koppelPeriode(c, P, 'jaar', teken);
}
