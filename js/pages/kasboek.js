// Kasboek: elke betaling die in het systeem genoteerd is, op de dag van de betaling.
// Ontvangen = betalingen van klanten op verkooporders. Betaald = betalingen aan leveranciers op inkooporders
// (het werkelijk afgeschreven bedrag in euro) plus vracht, invoerrechten en andere bijkomende kosten.
import { sb, esc, money, $, setTitle, alles, vandaag, datum, betaalwijzeKort } from '../ui.js?v=20261222164841';
import { iso } from './rapportage.js?v=20261222164841';
import { laadVoorraadStand, voorraadTotaal } from '../voorraadstand.js?v=20261222164841';
import { tabs } from './boekhouding.js?v=20261222164841';

const MAAND = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
const KOSTEN = { vracht: 'Vracht', invoerrechten: 'Invoerrechten', inklaring: 'Inklaring', verzekering: 'Verzekering', overig: 'Overige kosten' };
const BET = { aanbetaling: 'Aanbetaling', restbetaling: 'Restbetaling', overig: 'Betaling' };
const csvCel = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

export async function render(c) {
  setTitle('Kasboek');
  const nu = new Date(); const j = nu.getFullYear(); const m = nu.getMonth();
  const PERIODES = {
    maand: ['Deze maand', iso(new Date(j, m, 1)), vandaag()],
    vorige: ['Vorige maand', iso(new Date(j, m - 1, 1)), iso(new Date(j, m, 0))],
    drie: ['Afgelopen 3 maanden', iso(new Date(j, m - 3, nu.getDate() + 1)), vandaag()],
    jaar: ['Dit jaar', `${j}-01-01`, vandaag()],
    vorigjaar: ['Vorig jaar', `${j - 1}-01-01`, `${j - 1}-12-31`],
    alles: ['Alles', '', ''],
  };
  c.innerHTML = `
    <div class="page-head"><h1>Kasboek</h1><span class="spacer"></span>
      <button class="btn" id="csv"><i data-lucide="download"></i> Download lijst</button></div>
    ${tabs('')}
    <p class="muted" style="margin:0 0 16px">Alle betalingen die bij verkoop- en inkooporders genoteerd zijn, op de dag dat het geld binnenkwam of wegging.</p>
    <div class="toolbar kb-balk">
      <div class="segmented" id="periodes">${Object.entries(PERIODES).map(([k, [l]]) => `<button type="button" class="btn" data-p="${k}">${l}</button>`).join('')}</div>
      <label class="vw-datum">Van <input type="date" id="van"></label>
      <label class="vw-datum">t/m <input type="date" id="tot"></label>
    </div>
    <div class="help" style="margin-bottom:16px">Inkooporders van voor het nieuwe systeem staan als betaald geboekt op de besteldatum, omdat de echte betaaldatum niet bekend is. Nieuwe betalingen komen erin op de datum die je bij de order invult.</div>
    <div id="kpis"><p class="muted">Gegevens laden…</p></div>
    <div class="toolbar">
      <div class="segmented" id="soorten">
        <button type="button" class="btn primary" data-s="">Alles</button>
        <button type="button" class="btn" data-s="in">Ontvangen (verkoop)</button>
        <button type="button" class="btn" data-s="uit">Betaald (inkoop)</button>
      </div>
      <select id="hoe" aria-label="Hoe betaald"><option value="">Alle betaalwijzen</option><option value="bank">Bank</option><option value="pin">Pin</option><option value="contant">Contant</option><option value="creditcard">Creditcard</option><option value="online">Online (webshop)</option><option value="-">Niet ingevuld</option></select>
      <input type="search" id="q" placeholder="Zoek op klant, leverancier of ordernummer…">
    </div>
    <div id="inhoud"></div>`;

  const [vb, ib, ik, vs] = await Promise.all([
    alles(() => sb.from('verkoop_betalingen').select('id, datum, bedrag, soort, betaalwijze, omschrijving, verkooporders(id, verkoopnummer, orderbev_nummer, factuurnummer, offertenummer, klanten(naam))').order('id')),
    alles(() => sb.from('inkoop_betalingen').select('id, datum, bedrag, bedrag_eur, betaalwijze, omschrijving, inkooporders(id, ordernummer, valuta, leveranciers(naam))').order('id')),
    alles(() => sb.from('inkoop_kosten').select('id, datum, soort, bedrag_eur, omschrijving, inkooporders(id, ordernummer, leveranciers(naam))').order('id')),
    laadVoorraadStand(),
  ]);
  const regels = [
    ...vb.map((b) => { const o = b.verkooporders || {}; const nr = o.factuurnummer ? `Factuur ${o.factuurnummer}` : o.verkoopnummer ? `Order ${o.verkoopnummer}` : o.offertenummer ? `Offerte ${o.offertenummer}` : 'Verkooporder';
      return { dag: b.datum, in: true, bedrag: Number(b.bedrag), wat: BET[b.soort] || 'Betaling', hoe: b.betaalwijze || '', oms: b.omschrijving || '', nr, link: o.id ? `#/verkoop/${o.id}` : '', wie: o.klanten?.naam || '' }; }),
    ...ib.map((b) => { const o = b.inkooporders || {};
      return { dag: b.datum, in: false, bedrag: Number(b.bedrag_eur), wat: 'Betaling leverancier', hoe: b.betaalwijze || '', oms: [o.valuta && o.valuta !== 'EUR' ? money(b.bedrag, o.valuta) : '', b.omschrijving || ''].filter(Boolean).join(' · '), nr: `PO ${o.ordernummer ?? ''}`, link: o.id ? `#/inkoop/${o.id}` : '', wie: o.leveranciers?.naam || '' }; }),
    ...ik.map((k) => { const o = k.inkooporders || {};
      return { dag: k.datum, in: false, bedrag: Number(k.bedrag_eur), wat: KOSTEN[k.soort] || 'Kosten', oms: k.omschrijving || '', nr: `PO ${o.ordernummer ?? ''}`, link: o.id ? `#/inkoop/${o.id}` : '', wie: o.leveranciers?.naam || '' }; }),
  ].map((r) => ({ ...r, dag: String(r.dag).slice(0, 10) })).sort((a, b) => b.dag.localeCompare(a.dag));

  let soort = ''; let toon = 100; let zichtbaar = [];
  const som = (l, inn) => l.filter((r) => r.in === inn).reduce((t, r) => t + r.bedrag, 0);
  const teken = () => {
    const van = $('#van', c).value; const tot = $('#tot', c).value;
    const q = $('#q', c).value.trim().toLowerCase();
    const periode = regels.filter((r) => (!van || r.dag >= van) && (!tot || r.dag <= tot));
    const inn = som(periode, true); const uit = som(periode, false); const saldo = inn - uit;
    const totNu = regels.filter((r) => !tot || r.dag <= tot);
    const stand = som(totNu, true) - som(totNu, false);
    const tekst = van || tot ? `${van ? datum(van) : 'begin'} t/m ${tot ? datum(tot) : 'vandaag'}` : 'alles wat genoteerd is';
    const vDag = tot && tot < vandaag() ? tot : vandaag(); const vt = voorraadTotaal(vs.stand(vDag));
    $('#kpis', c).innerHTML = `<div class="rap-kpis kb-kpis5">
      <div class="rap-kpi ink"><span class="rap-lbl">Ontvangen van klanten</span><b class="rap-num">${money(inn)}</b><span class="rap-uitleg">${periode.filter((r) => r.in).length} betalingen · ${tekst}</span></div>
      <div class="rap-kpi uit"><span class="rap-lbl">Betaald voor inkoop</span><b class="rap-num">${money(uit)}</b><span class="rap-uitleg">${periode.filter((r) => !r.in).length} betalingen, inclusief vracht en invoerrechten</span></div>
      <div class="rap-kpi ${saldo < 0 ? 'min' : 'plus'}"><span class="rap-lbl">Balans van deze periode</span><b class="rap-num">${money(saldo)}</b><span class="rap-uitleg">ontvangen min betaald</span></div>
      <div class="rap-kpi ${stand < 0 ? 'min' : 'plus'}"><span class="rap-lbl">Balans totaal ${tot && tot < vandaag() ? `t/m ${datum(tot)}` : 'tot nu'}</span><b class="rap-num">${money(stand)}</b><span class="rap-uitleg">alles ontvangen min alles betaald sinds het begin</span></div>
      <div class="rap-kpi vrd"><span class="rap-lbl">Voorraad tegen inkoopwaarde</span><b class="rap-num">${money(vt.waarde)}</b><span class="rap-uitleg">${Math.round(vt.stuks)} stuks op voorraad op ${datum(vDag)} · <a href="#/rapportage/voorraad">per artikel</a></span></div>
    </div>`;

    const hoe = $('#hoe', c).value;
    zichtbaar = periode.filter((r) => (!soort || (soort === 'in') === r.in) && (!hoe || (hoe === '-' ? !r.hoe : r.hoe === hoe)) && (!q || `${r.wie} ${r.nr} ${r.oms} ${r.wat}`.toLowerCase().includes(q)));
    // per maand
    const perMaand = new Map();
    periode.forEach((r) => { const k = r.dag.slice(0, 7); const x = perMaand.get(k) || { in: 0, uit: 0 }; if (r.in) x.in += r.bedrag; else x.uit += r.bedrag; perMaand.set(k, x); });
    const maanden = [...perMaand.entries()].sort((a, b) => b[0].localeCompare(a[0]));
    const rijen = zichtbaar.slice(0, toon);
    const BW = [['bank', 'Bank'], ['pin', 'Pin'], ['creditcard', 'Creditcard'], ['contant', 'Contant (kas)'], ['online', 'Online (webshop)'], ['', 'Niet ingevuld']].map(([k, n]) => { const l = periode.filter((r) => (r.hoe || '') === k);
      return { k, n, aantal: l.length, in: som(l, true), uit: som(l, false) }; }).filter((b) => b.aantal || b.k);
    $('#inhoud', c).innerHTML = `
      <div class="card"><h2>Per betaalwijze</h2><div class="table-wrap"><table class="list kb-rub"><thead><tr><th>Betaalwijze</th><th class="num">Aantal</th><th class="num">Ontvangen</th><th class="num">Betaald</th><th class="num">Saldo</th></tr></thead><tbody>
        ${BW.map((b) => `<tr class="${b.aantal ? 'click' : 'kb-leeg'}" ${b.aantal ? `data-bw="${b.k || '-'}"` : ''}><td><span class="kb-bw kb-bw-${b.k || 'leeg'}"></span>${b.n}</td><td class="num">${b.aantal || '–'}</td><td class="num">${money(b.in)}</td><td class="num">${money(b.uit)}</td><td class="num"><b class="${b.in - b.uit < 0 ? 'neg' : ''}">${money(b.in - b.uit)}</b></td></tr>`).join('')}
        </tbody></table></div><p class="small muted" style="margin-top:10px">Klik op een betaalwijze om alleen die betalingen te zien.</p></div>
      ${maanden.length > 1 ? `<div class="card"><h2>Per maand</h2><div class="table-wrap"><table class="list"><thead><tr><th>Maand</th><th class="num">Ontvangen</th><th class="num">Betaald</th><th class="num">Balans</th></tr></thead><tbody>
        ${maanden.slice(0, 24).map(([k, x]) => `<tr><td>${MAAND[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}</td><td class="num">${money(x.in)}</td><td class="num">${money(x.uit)}</td><td class="num"><b class="${x.in - x.uit < 0 ? 'neg' : ''}">${money(x.in - x.uit)}</b></td></tr>`).join('')}
        </tbody></table></div></div>` : ''}
      <div class="card"><h2>Betalingen <span class="muted small" style="font-weight:400">· ${zichtbaar.length}${soort || q || hoe ? ` · samen ${money(som(zichtbaar, true) - som(zichtbaar, false))}` : ''}</span></h2>
      ${rijen.length ? `<div class="table-wrap"><table class="list kb-tabel"><thead><tr><th>Datum</th><th>Order</th><th>Klant of leverancier</th><th>Soort</th><th>Hoe betaald</th><th class="num">Ontvangen</th><th class="num">Betaald</th></tr></thead><tbody>
        ${rijen.map((r) => `<tr><td style="white-space:nowrap">${datum(r.dag)}</td><td style="white-space:nowrap">${r.link ? `<a href="${r.link}">${esc(r.nr)}</a>` : esc(r.nr)}</td><td>${esc(r.wie)}</td>
          <td>${esc(r.wat)}${r.oms ? `<div class="small muted">${esc(r.oms)}</div>` : ''}</td>
          <td>${betaalwijzeKort(r.hoe)}</td>
          <td class="num kb-in">${r.in ? money(r.bedrag) : ''}</td><td class="num kb-uit">${r.in ? '' : money(r.bedrag)}</td></tr>`).join('')}
        </tbody></table></div>
        ${zichtbaar.length > toon ? `<button type="button" class="db-meer" id="meer">Toon meer (nog ${zichtbaar.length - toon})</button>` : ''}`
      : '<p class="empty">Geen betalingen in deze periode.</p>'}</div>`;
    const meer = $('#meer', c); if (meer) meer.onclick = () => { toon += 200; teken(); };
    c.querySelectorAll('[data-bw]').forEach((tr) => { tr.onclick = () => { $('#hoe', c).value = tr.dataset.bw; toon = 100; teken(); $('#hoe', c).scrollIntoView({ behavior: 'smooth', block: 'center' }); }; });
    window.lucide?.createIcons();
  };
  const kies = (k) => {
    const [, van, tot] = PERIODES[k]; $('#van', c).value = van; $('#tot', c).value = tot;
    c.querySelectorAll('#periodes .btn').forEach((b) => b.classList.toggle('primary', b.dataset.p === k)); toon = 100; teken();
  };
  c.querySelectorAll('#periodes .btn').forEach((b) => { b.onclick = () => kies(b.dataset.p); });
  ['#van', '#tot'].forEach((s) => { $(s, c).onchange = () => { c.querySelectorAll('#periodes .btn').forEach((b) => b.classList.remove('primary')); toon = 100; teken(); }; });
  c.querySelectorAll('#soorten .btn').forEach((b) => { b.onclick = () => { soort = b.dataset.s; c.querySelectorAll('#soorten .btn').forEach((x) => x.classList.toggle('primary', x === b)); toon = 100; teken(); }; });
  $('#q', c).oninput = () => { toon = 100; teken(); };
  $('#hoe', c).onchange = () => { toon = 100; teken(); };
  $('#csv', c).onclick = () => {
    const uitv = [['Datum', 'Order', 'Klant of leverancier', 'Soort', 'Hoe betaald', 'Omschrijving', 'Ontvangen', 'Betaald'],
      ...zichtbaar.map((r) => [datum(r.dag), r.nr, r.wie, r.wat, betaalwijzeKort(r.hoe), r.oms, r.in ? r.bedrag.toFixed(2).replace('.', ',') : '', r.in ? '' : r.bedrag.toFixed(2).replace('.', ',')])];
    const blob = new Blob(['﻿' + uitv.map((x) => x.map(csvCel).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `kasboek-${$('#van', c).value || 'begin'}-tot-${$('#tot', c).value || vandaag()}.csv`; a.click();
  };
  kies('maand');
}
