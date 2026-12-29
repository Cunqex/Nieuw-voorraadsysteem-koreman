import { sb, check, esc, $, toast, mediaUrl, BTW, soRegelTotaal, artFoto, modal, formFields } from './ui.js?v=20261229131116';
import { sjabloon, vul, avBijlage } from './mailsjablonen.js?v=20261229131116';

const T = {
  nl: {
    offerte: 'Offerte', orderbevestiging: 'Orderbevestiging', factuur: 'Factuur',
    nr: { offerte: 'Offertenr.', orderbevestiging: 'Orderbevestiging nr.', factuur: 'Factuurnr.' },
    datum: { offerte: 'Offertedatum', orderbevestiging: 'Datum', factuur: 'Factuurdatum' },
    klantnr: 'Klant nr.', obnr: 'Orderbevestiging nr.', levermethode: 'Levermethode', verkoper: 'Verkoper', ref: 'Uw referentie',
    adres: 'Factuuradres', aflever: 'Afleveradres', aantal: 'Aantal', oms: 'Omschrijving', stuks: 'Stuksprijs', regel: 'Regeltotaal',
    korting: 'korting', netto: 'Netto', btw: 'BTW', totaal: 'Totaal orderbedrag', aanbet: 'Aanbetaling te voldoen', aanbetaald: 'Aanbetaald', betaaldLbl: 'Betaald',
    open: 'Nog te voldoen', voorw: 'Betaalvoorwaarden', pagina: 'Pagina 1 van 1', btwnr: 'BTW nr.', kvk: 'KvK nr.',
    verlegd: 'BTW verlegd (intracommunautaire levering)', export: 'Export buiten de EU – 0% BTW',
    betaal: (iban, nr) => `Gelieve te betalen op ${iban} onder vermelding van ${nr}.`,
    geldig: 'Deze offerte is 30 dagen geldig.',
    ordernr: 'Ordernr.', deel: (pct) => `Deelfactuur: aanbetaling ${pct}% van het orderbedrag`, eerder: (nr, dat) => `Eerder gefactureerd: factuur ${nr} van ${dat}`,
    ditFactuur: 'Totaal van deze factuur', factBetaald: 'Betaald', geenFactuur: (pct) => (pct > 0 && pct < 100
      ? `Dit is een bevestiging van uw order en geen factuur. Na uw akkoord ontvangt u een factuur voor de aanbetaling van ${pct}%. De factuur voor het resterende bedrag volgt bij levering.`
      : 'Dit is een bevestiging van uw order en geen factuur. U ontvangt de factuur apart.'),
  },
  en: {
    offerte: 'Quotation', orderbevestiging: 'Order confirmation', factuur: 'Invoice',
    nr: { offerte: 'Quotation no.', orderbevestiging: 'Order confirmation no.', factuur: 'Invoice no.' },
    datum: { offerte: 'Quotation date', orderbevestiging: 'Date', factuur: 'Invoice date' },
    klantnr: 'Customer no.', obnr: 'Order confirmation no.', levermethode: 'Delivery method', verkoper: 'Sales person', ref: 'Your reference',
    adres: 'Invoice address', aflever: 'Delivery address', aantal: 'Qty', oms: 'Description', stuks: 'Unit price', regel: 'Total',
    korting: 'discount', netto: 'Net', btw: 'VAT', totaal: 'Total order amount', aanbet: 'Down payment due', aanbetaald: 'Paid in advance', betaaldLbl: 'Paid',
    open: 'Balance due', voorw: 'Payment terms', pagina: 'Page 1 of 1', btwnr: 'VAT no.', kvk: 'CoC no.',
    verlegd: 'VAT reverse charged (intra-Community supply)', export: 'Export outside the EU – 0% VAT',
    betaal: (iban, nr) => `Please transfer the amount to ${iban} stating ${nr}.`,
    geldig: 'This quotation is valid for 30 days.',
    ordernr: 'Order no.', deel: (pct) => `Partial invoice: ${pct}% down payment of the order amount`, eerder: (nr, dat) => `Previously invoiced: invoice ${nr} of ${dat}`,
    ditFactuur: 'Total of this invoice', factBetaald: 'Paid', geenFactuur: (pct) => (pct > 0 && pct < 100
      ? `This is a confirmation of your order, not an invoice. After your approval you will receive an invoice for the ${pct}% down payment. The invoice for the remaining amount follows upon delivery.`
      : 'This is a confirmation of your order, not an invoice. You will receive the invoice separately.'),
  },
};

const fmt = (v, cur = 'EUR') => (cur === 'USD' ? '$ ' : '€ ') + Number(v || 0).toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const d = (v) => (v ? new Date(v).toLocaleDateString('nl-NL', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');

function kop(i, taal = 'en') {
  const t = T[taal];
  return `<div class="d-head">
    <img class="d-logo" src="img/logo-koreman.jpg" alt="${esc(i.bedrijfsnaam)}">
    <div><b>${esc((i.bedrijfsnaam || '').split(' ')[0])}</b><br>${esc(i.adres)}<br>${esc(i.postcode_plaats)}<br>Tel: ${esc(i.telefoon || '')}</div>
    <div>${t.btwnr}: ${esc(i.btw_nummer || '')}<br>${t.kvk}: ${esc(i.kvk_nummer || '')}<br>IBAN: ${esc(i.iban || '')}<br>BIC: ${esc(i.bic || '')}<br>${esc(i.email || '')}<br>${esc(i.website || '')}</div>
  </div>`;
}
// bedrag zonder valutateken (regels) en adresblok met kopje, T / M / @
const getal = (v) => Number(v || 0).toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const teken = (cur) => (cur === 'USD' ? '$' : '€');
const meta = (rijen) => `<table class="d-kv">${rijen.filter(Boolean).map(([l, v], i) => `<tr><td>${l}</td><td>: ${i === 0 ? `<b>${v}</b>` : v}</td></tr>`).join('')}</table>`;
function adresblok(kopje, regels, contact) {
  const c = contact.filter(([, v]) => v);
  return `<div class="d-addr"><b>${kopje}</b>${regels.filter(Boolean).map((r) => `<div>${esc(r)}</div>`).join('')}
    ${c.length ? `<table class="d-contact">${c.map(([l, v]) => `<tr><td>${l}</td><td>${esc(v)}</td></tr>`).join('')}</table>` : ''}</div>`;
}
const totRij = (label, bedrag, cur, vet) => `<tr class="${vet ? 'strong' : ''}"><td>${label}</td><td>${teken(cur)}</td><td class="num">${getal(bedrag)}</td></tr>`;

async function loadHtml2pdf() {
  if (window.html2pdf) return window.html2pdf;
  await new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/html2pdf.js@0.10.2/dist/html2pdf.bundle.min.js';
    s.onload = res; s.onerror = rej;
    document.head.appendChild(s);
  });
  return window.html2pdf;
}

async function fillImages(root) {
  await Promise.all([...root.querySelectorAll('img[data-path]')].map(async (img) => {
    const url = await mediaUrl(img.dataset.path);
    if (!url) { img.remove(); return; }
    img.crossOrigin = 'anonymous';
    await new Promise((res) => { img.onload = res; img.onerror = () => { img.remove(); res(); }; img.src = url; });
  }));
}

// Paginering. Past een document op één A4, dan blijft het één pagina (zo nodig iets compacter of een klein beetje verkleind).
// Past het niet, dan wordt het netjes over meerdere pagina's verdeeld: op elke pagina het briefhoofd en de kolomkoppen,
// regels worden nooit doormidden geknipt, de totalen staan onderaan de laatste pagina en elke pagina krijgt "Pagina x van y".
const RUIMTE = 256 * 96 / 25.4;                          // hoogte in pixels die op één A4 past, op het scherm en bij afdrukken
function opPaginas(a4) {
  const inn = document.createElement('div'); inn.className = 'a4-in';
  while (a4.firstChild) inn.appendChild(a4.firstChild);
  a4.appendChild(inn);
  const hoogte = (x) => { x.style.flex = 'none'; const h = x.scrollHeight; x.style.flex = ''; return h; };
  if (hoogte(inn) <= RUIMTE) return;
  a4.classList.add('compact');
  const h = hoogte(inn); if (h <= RUIMTE) return;
  const s = RUIMTE / h;
  if (s >= 0.9) {                                        // scheelt weinig: een klein beetje verkleinen
    inn.style.flex = 'none'; inn.style.width = `${100 / s}%`; inn.style.minHeight = `${RUIMTE / s}px`; inn.style.transform = `scale(${s})`;
    a4.classList.add('past'); return;
  }
  // ---- verdelen over meerdere pagina's ----
  const tabel = inn.querySelector('table.d-lines'); const voet = inn.querySelector('.d-foot');
  if (!tabel || !voet) return;
  const kinderen = [...inn.children]; const ti = kinderen.indexOf(tabel);
  const voor = kinderen.slice(0, ti);                                              // briefhoofd, titel, nummers en adres
  const na = kinderen.slice(ti + 1).filter((x) => x !== voet);                     // opmerkingen, totalen, kleine lettertjes
  const hoofd = inn.querySelector('.d-head'); const titel = inn.querySelector('.d-title');
  const rijen = [...tabel.tBodies[0].rows]; const voetTekst = voet.textContent;
  const paginas = [];
  const nieuwe = (eerste) => {
    const p = eerste ? a4 : document.createElement('div'); if (!eerste) { p.className = a4.className; paginas.at(-1).after(p); }
    const i = eerste ? inn : document.createElement('div'); if (!eerste) { i.className = 'a4-in'; p.appendChild(i); }
    if (!eerste) { if (hoofd) i.appendChild(hoofd.cloneNode(true)); if (titel) { const t = titel.cloneNode(true); t.classList.add('d-vervolg'); i.appendChild(t); } }
    const t = eerste ? tabel : tabel.cloneNode(false); if (!eerste) { t.appendChild(tabel.tHead.cloneNode(true)); t.appendChild(document.createElement('tbody')); i.appendChild(t); }
    const v = document.createElement('div'); v.className = 'd-foot'; i.appendChild(v);
    p.classList.add('meer'); paginas.push(p); return { p, i, t, v };
  };
  // eerste pagina leegmaken tot en met de tabelkop
  rijen.forEach((r) => r.remove()); na.forEach((x) => x.remove()); voet.remove();
  let nu = nieuwe(true);
  const past = () => hoogte(nu.i) <= RUIMTE;
  for (const r of rijen) {
    nu.t.tBodies[0].appendChild(r);
    if (!past() && nu.t.tBodies[0].rows.length > 1) { r.remove(); nu = nieuwe(false); nu.t.tBodies[0].appendChild(r); }
  }
  let staart = [];                                        // wat er na de regels al op deze pagina staat (opmerkingen, totalen)
  for (const x of na) {
    nu.i.insertBefore(x, nu.v);
    if (past()) { staart.push(x); continue; }
    // past niet meer: opmerkingen en totalen samen naar een nieuwe pagina, met de laatste regel erbij zodat ze niet los staan
    x.remove(); staart.forEach((y) => y.remove());
    const vorige = nu; nu = nieuwe(false);
    const rs = vorige.t.tBodies[0].rows;
    if (rs.length > 1) nu.t.tBodies[0].appendChild(rs[rs.length - 1]); else nu.t.remove();
    [...staart, x].forEach((y) => nu.i.insertBefore(y, nu.v)); staart.push(x);
  }
  paginas.forEach((p, n) => {
    const v = p.querySelector('.d-foot'); let k = 0;
    v.textContent = voetTekst.replace(/\d+/g, () => (k++ === 0 ? n + 1 : paginas.length));
    if (!p.querySelector('.d-bottom, .d-teken')) v.style.marginTop = 'auto';                 // geen totalen op deze pagina: paginanummer onderaan
  });
}

export async function render(el, type, id, soort, query) {
  const inst = check(await sb.from('instellingen').select('*').eq('id', 1).single());
  let html; let bestandsnaam; let taal = query.taal || 'nl';
  el._so = null;
  let mail = null;   // gegevens voor 'Versturen per mail': ontvanger, onderwerp, tekst en bij welke order het hoort

  if (type === 'po') {
    taal = 'en';
    const po = check(await sb.from('inkooporders').select('*, leveranciers(*)').eq('id', id).single());
    const regels = check(await sb.from('inkooporder_regels').select('*, artikelen(foto_pad, designs(hoofdfoto_pad))').eq('inkooporder_id', id).order('volgorde').order('id'));
    // foto van de regel; niets gekozen → foto van het artikel of het design; '' = bewust geen foto
    regels.forEach((r) => { r.foto = r.foto_pad === '' ? null : r.foto_pad || artFoto(r.artikelen) || null; });
    const cur = po.valuta;
    const tot = regels.reduce((s, r) => s + r.aantal * r.prijs, 0);
    const l = po.leveranciers;
    bestandsnaam = `Purchase order ${po.ordernummer}.pdf`;
    { const lv = po.leveranciers || {}; // naar de leverancier: Engels, zonder de naam van de klant
      mail = { document: `Purchase order ${po.ordernummer}`, inkooporder_id: po.id, aan: lv.email || '', wie: lv.naam || 'de leverancier', po, soort: 'po', taal: 'en',
        v: { aanhef: lv.contactpersoon || 'Sir / Madam', nummer: po.ordernummer, referentie: po.referentie || '' } };
      // ?mail=status: de leverancier vragen hoe het met de bestelling staat (zelfde pdf met foto's als bijlage)
      if (query.mail === 'status') { mail.soort = 'po_status'; mail.document = `Statusvraag purchase order ${po.ordernummer}`;
        mail.v.datum = po.productie_verwacht_op ? new Date(po.productie_verwacht_op + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : ''; } }
    document.title = `Purchase order ${po.ordernummer}`;
    // LET OP: klantnaam staat bewust NIET op de inkooporder, alleen de referentie.
    const metFoto = regels.some((r) => r.foto);
    html = `<div class="a4">${kop(inst)}
      <h1 class="d-title">Purchase order</h1>
      <div class="d-meta">
        ${meta([
          ['Purchase order no.', po.ordernummer],
          ['Supplier no.', l.nummer],
          ['Order date', d(po.orderdatum)],
          ['Delivery date', esc(po.leverdatum || '')],
          po.referentie && ['Reference', `<b>${esc(po.referentie)}</b>`],
          ['Sales person', esc(inst.verkoper || '')],
        ])}
        ${adresblok('Supplier', [l.naam, l.contactpersoon && 'Attn. ' + l.contactpersoon, l.adres, l.postcode_plaats, l.land], [['T', l.telefoon], ['@', l.email]])}
      </div>
      <table class="d-lines"><thead><tr>${metFoto ? '<th class="d-fotokol"></th>' : ''}<th class="d-qty">Qty</th><th>Description</th><th class="num">Unit price${cur === 'USD' ? ' (USD)' : ''}</th><th class="num">Total price</th></tr></thead><tbody>
      ${regels.map((r) => `<tr>${metFoto ? `<td class="d-fotokol">${r.foto ? `<img class="d-img" data-path="${esc(r.foto)}" alt="">` : ''}</td>` : ''}
        <td class="d-qty">${Number(r.aantal)}</td><td><div class="d-desc">${esc(r.omschrijving || '')}</div></td>
        <td class="num">${getal(r.prijs)}</td><td class="num">${getal(r.aantal * r.prijs)}</td></tr>`).join('')}
      </tbody></table>
      ${po.opmerking_lev ? `<div class="d-note"><b>Remarks</b>\n${esc(po.opmerking_lev)}</div>` : ''}
      <div class="d-note">Please always mention our purchase order number${po.referentie ? ' and reference' : ''} on all correspondence, labels and invoices.</div>
      <div class="d-bottom">
        <div class="d-addr"><b>Delivery address</b><div class="d-pre">${esc(po.afleveradres || inst.afleveradres_inkoop || '')}</div></div>
        <table class="d-totals">${totRij('Total (excl. VAT)', tot, cur, true)}${totRij('VAT 0%', 0, cur)}${totRij('Total order amount', tot, cur, true)}</table>
      </div>
      <div class="d-foot">Page 1 of 1</div></div>`;
  } else if (type === 'rn') {
    taal = 'nl';
    const rn = check(await sb.from('reinigingen').select('*, klanten(*)').eq('id', id).single());
    const regels = check(await sb.from('reiniging_regels').select('*').eq('reiniging_id', id).order('volgorde').order('id'));
    const k = rn.klanten; const isFactuur = soort === 'factuur';
    const totaal = regels.reduce((s, r) => s + Number(r.prijs || 0) + Number(r.reparatie_prijs || 0), 0);
    const netto = Math.round((totaal / 1.21) * 100) / 100;
    const metFoto = regels.some((r) => r.foto_pad);
    if (isFactuur && !rn.factuurnummer) {
      el.innerHTML = `<div class="doc-bar"><b>Nog geen factuur</b><span style="flex:1"></span><button class="btn small" onclick="history.back()">Terug</button></div>
        <div class="a4"><h1 class="d-title">Factuur</h1><p>Voor deze reiniging is nog geen factuur gemaakt. Gebruik de knop "Factuur maken" bij de reiniging.</p></div>`;
      return;
    }
    document.title = isFactuur ? `Factuur ${rn.factuurnummer}` : `Afgiftebewijs reiniging ${rn.nummer}`;
    bestandsnaam = `${isFactuur ? 'Factuur-' + rn.factuurnummer : 'Reiniging-' + rn.nummer}.pdf`;
    { const kl = rn.klanten || {}; const wat = isFactuur ? `factuur ${rn.factuurnummer}` : `het afgiftebewijs van uw reiniging (nummer ${rn.nummer})`;
      mail = { document: isFactuur ? `Factuur ${rn.factuurnummer} (reiniging)` : `Afgiftebewijs reiniging ${rn.nummer}`, reiniging_id: rn.id, aan: kl.email || '', wie: kl.naam || 'de klant',
        onderwerp: `${isFactuur ? `Factuur ${rn.factuurnummer}` : `Afgiftebewijs reiniging ${rn.nummer}`} - ${inst.bedrijfsnaam || 'Koreman'}`,
        tekst: `Geachte ${kl.contactpersoon || kl.naam || 'heer/mevrouw'},\n\nIn de bijlage vindt u ${wat}.\n\nHeeft u vragen, dan horen wij het graag.\n\nMet vriendelijke groet,\n${inst.bedrijfsnaam || 'Koreman'}` }; }
    html = `<div class="a4">${kop(inst, 'nl')}
      <h1 class="d-title">${isFactuur ? 'Factuur' : 'Afgiftebewijs reiniging'}</h1>
      <div class="d-meta">
        ${meta([
          isFactuur ? ['Factuurnr.', rn.factuurnummer] : ['Reiniging nr.', rn.nummer],
          ['Klant nr.', k.nummer],
          isFactuur ? ['Factuurdatum', d(rn.factuur_datum)] : ['Binnengebracht', d(rn.datum_binnen)],
          isFactuur && ['Reiniging nr.', rn.nummer],
          !isFactuur && rn.verwacht_klaar && ['Verwacht klaar', d(rn.verwacht_klaar)],
          ['Verkoper', esc(inst.verkoper || '')],
        ])}
        ${adresblok(isFactuur ? 'Factuuradres' : 'Klant', [[k.aanhef, k.naam].filter(Boolean).join(' '), k.adres, k.postcode_plaats], [['T', k.telefoon], ['M', k.mobiel], ['@', k.email]])}
      </div>
      <table class="d-lines"><thead><tr>${metFoto ? '<th class="d-fotokol"></th>' : ''}<th>Tapijt</th><th>Behandeling</th><th class="num">Prijs</th></tr></thead><tbody>
      ${regels.map((r) => `<tr>${metFoto ? `<td class="d-fotokol">${r.foto_pad ? `<img class="d-img" data-path="${esc(r.foto_pad)}" alt="">` : ''}</td>` : ''}
        <td>${esc(r.omschrijving || '')}${r.lengte_cm && r.breedte_cm ? `<br>${Number(r.lengte_cm)} x ${Number(r.breedte_cm)} cm` : ''}</td>
        <td>${esc(r.behandeling || '')}${[r.scotchgard && 'Scotchgard', r.antimot && 'antimot'].filter(Boolean).length ? `<br>+ ${[r.scotchgard && 'Scotchgard', r.antimot && 'antimot'].filter(Boolean).join(' en ')}` : ''}</td><td class="num">${getal(r.prijs)}</td></tr>${r.reparatie || r.reparatie_prijs != null ? `<tr class="d-sub">${metFoto ? '<td class="d-fotokol"></td>' : ''}<td></td><td>Reparatie${r.reparatie && r.reparatie !== 'Reparatie' ? ': ' + esc(r.reparatie) : ''}</td><td class="num">${getal(r.reparatie_prijs || 0)}</td></tr>` : ''}`).join('')}
      </tbody></table>
      ${rn.opmerking ? `<div class="d-note">${esc(rn.opmerking)}</div>` : ''}
      ${isFactuur
        ? (rn.betaald_op ? `<div class="d-note">Voldaan op ${d(rn.betaald_op)}${rn.betaalwijze ? ' (' + esc(rn.betaalwijze) + ')' : ''}.</div>` : `<div class="d-note">Gelieve te betalen op ${esc(inst.iban || '')} onder vermelding van factuurnr. ${rn.factuurnummer}.</div>`)
        : '<div class="d-note">Bewaar dit bewijs en neem het mee als u het tapijt komt ophalen.</div>'}
      <div class="d-bottom">
        <table class="d-totals d-links"><tr><td>Netto:</td><td>€</td><td class="num">${getal(netto)}</td></tr><tr><td>BTW 21%</td><td>€</td><td class="num">${getal(totaal - netto)}</td></tr></table>
        <table class="d-totals">${totRij(isFactuur ? 'Totaal factuurbedrag' : 'Totaal incl. btw', totaal, 'EUR', true)}
          ${isFactuur && rn.betaald_op ? totRij(`Betaald ${d(rn.betaald_op)}:`, totaal, 'EUR') + totRij('Nog te voldoen', 0, 'EUR', true) : ''}</table>
      </div>
      ${isFactuur && inst.voorwaarden_nl ? `<div class="d-klein">${esc(inst.voorwaarden_nl)}</div>` : ''}
      <div class="d-foot">Pagina 1 van 1</div></div>`;
  } else if (soort === 'pakbon') {
    const P = {
      nl: { titel: 'Pakbon', nr: 'Pakbon nr.', ordernr: 'Ordernr.', klantnr: 'Klant nr.', datum: 'Leverdatum', methode: 'Levermethode', verkoper: 'Verkoper', ref: 'Uw referentie',
        aflever: 'Afleveradres', klant: 'Klant', aantal: 'Aantal', oms: 'Omschrijving', maat: 'Maat', stuks: 'Stuksprijs', regel: 'Regeltotaal', totaal: 'Totaal deze levering', korting: 'korting',
        deel: (n, m) => `Deellevering: ${n} van de ${m} artikelen van deze order. De overige artikelen worden later geleverd.`,
        verklaring: 'Ondergetekende verklaart de hierboven genoemde artikelen in goede staat en zonder zichtbare schade te hebben ontvangen.',
        ontv: 'Voor ontvangst', afg: 'Afgegeven door', naam: 'Naam', dat: 'Datum', handt: 'Handtekening', opm: 'Opmerkingen bij ontvangst', pagina: 'Pagina 1 van 1', stuk: 'stuks' },
      en: { titel: 'Delivery note', nr: 'Delivery note no.', ordernr: 'Order no.', klantnr: 'Customer no.', datum: 'Delivery date', methode: 'Delivery method', verkoper: 'Sales person', ref: 'Your reference',
        aflever: 'Delivery address', klant: 'Customer', aantal: 'Qty', oms: 'Description', maat: 'Size', stuks: 'Unit price', regel: 'Total', totaal: 'Total of this delivery', korting: 'discount',
        deel: (n, m) => `Partial delivery: ${n} of the ${m} items of this order. The remaining items will be delivered later.`,
        verklaring: 'The undersigned confirms having received the items listed above in good condition and without visible damage.',
        ontv: 'Received by', afg: 'Handed over by', naam: 'Name', dat: 'Date', handt: 'Signature', opm: 'Remarks on receipt', pagina: 'Page 1 of 1', stuk: 'pcs' },
    }[taal] ;
    const pb = check(await sb.from('pakbonnen').select('*').eq('id', query.p).single());
    const so = check(await sb.from('verkooporders').select('*, klanten(*)').eq('id', id).single());
    const alleRegels = check(await sb.from('verkooporder_regels').select('*, artikelen(artikelnummer, soort, foto_pad, lengte_cm, breedte_cm, vorm, designs(hoofdfoto_pad))').eq('verkooporder_id', id).order('volgorde').order('id'));
    const regels = alleRegels.filter((r) => pb.regel_ids.map(String).includes(String(r.id)));
    const fysiek = alleRegels.filter((r) => r.artikelen && r.artikelen.soort !== 'dienst');
    const k = so.klanten || {};
    regels.forEach((r) => { r.foto = artFoto(r.artikelen) || null; });
    const metFoto = regels.some((r) => r.foto);
    const ordernr = so.verkoopnummer;
    const nummer = `${ordernr}-${pb.volgnummer}`;
    const maatTxt = (a) => (a && a.lengte_cm && a.breedte_cm ? `${Number(a.lengte_cm)} x ${Number(a.breedte_cm)} cm${a.vorm && a.vorm !== 'Recht' ? ` (${esc(a.vorm.toLowerCase())})` : ''}` : '');
    // bedragen alleen als daarvoor gekozen is; zelfde rekenwijze als de orderbevestiging (IOne-orders: prijzen incl. btw)
    const btwPct = so.btw_regeling === 'nl21' ? 21 : 0;
    const incl = (v) => (btwPct && !so.prijzen_incl_btw ? v * 1.21 : v);
    const totaalLev = Math.round(regels.reduce((s2, r) => s2 + incl(soRegelTotaal(r)), 0) * 100) / 100;
    const deelTekst = fysiek.length > regels.length ? P.deel(regels.length, fysiek.length) : '';
    bestandsnaam = `${P.titel} ${nummer}.pdf`;
    document.title = `${P.titel} ${nummer}`;
    const aflever = so.afleveradres
      ? `<div class="d-addr"><b>${P.aflever}</b><div>${esc([k.aanhef, k.naam].filter(Boolean).join(' '))}</div><div class="d-pre">${esc(so.afleveradres)}</div>
          ${[['T', k.telefoon], ['M', k.mobiel]].filter(([, v]) => v).length ? `<table class="d-contact">${[['T', k.telefoon], ['M', k.mobiel]].filter(([, v]) => v).map(([l, v]) => `<tr><td>${l}</td><td>${esc(v)}</td></tr>`).join('')}</table>` : ''}</div>`
      : adresblok(P.aflever, [[k.aanhef, k.naam].filter(Boolean).join(' '), k.contactpersoon && (taal === 'en' ? 'Attn. ' : 't.a.v. ') + k.contactpersoon, k.adres, k.postcode_plaats, k.land && !/^nederland$/i.test(k.land) ? k.land : null], [['T', k.telefoon], ['M', k.mobiel], ['@', k.email]]);
    const vak = (kop, regelsTekst) => `<div class="d-teken-vak"><b>${kop}</b>${regelsTekst.map((l) => `<div class="d-teken-lijn"><span>${l}</span></div>`).join('')}</div>`;
    { const kl = so.klanten || {};
      mail = { document: `${P.titel} ${nummer}`, verkooporder_id: so.id, aan: kl.email || '', wie: kl.naam || 'de klant',
        onderwerp: `${P.titel} ${nummer} - ${inst.bedrijfsnaam || 'Koreman'}`,
        tekst: taal === 'en'
          ? `Dear ${kl.contactpersoon || kl.naam || 'Sir / Madam'},\n\nPlease find attached the delivery note ${nummer} for your order ${ordernr}.\n\nKind regards,\n${inst.bedrijfsnaam || 'Koreman'}`
          : `Geachte ${kl.contactpersoon || kl.naam || 'heer/mevrouw'},\n\nIn de bijlage vindt u pakbon ${nummer} van uw order ${ordernr}.\n\nMet vriendelijke groet,\n${inst.bedrijfsnaam || 'Koreman'}` }; }
    html = `<div class="a4 d-pakbon">${kop(inst, taal)}
      <h1 class="d-title">${P.titel}</h1>
      <div class="d-meta">
        ${meta([
          [P.nr, nummer],
          [P.ordernr, ordernr],
          [P.klantnr, k.nummer],
          [P.datum, d(pb.datum)],
          pb.levermethode && [P.methode, esc(pb.levermethode)],
          so.klant_referentie && [P.ref, esc(so.klant_referentie)],
          [P.verkoper, esc(inst.verkoper || '')],
        ])}
        ${aflever}
      </div>
      <table class="d-lines"><thead><tr>${metFoto ? '<th class="d-fotokol"></th>' : ''}<th class="d-qty">${P.aantal}</th><th>${P.oms}</th><th>${P.maat}</th>${pb.met_prijzen ? `<th class="num">${P.stuks}</th><th class="num">${P.regel}</th>` : ''}<th class="d-check"></th></tr></thead><tbody>
      ${regels.map((r) => `<tr>${metFoto ? `<td class="d-fotokol">${r.foto ? `<img class="d-img" data-path="${esc(r.foto)}" alt="">` : ''}</td>` : ''}<td class="d-qty">${Number(r.aantal)}</td>
        <td>${r.artikelen ? `<b>${esc(r.artikelen.artikelnummer)}</b><br>` : ''}<span class="d-desc">${esc(r.omschrijving || '')}</span></td>
        <td class="d-maat">${maatTxt(r.artikelen)}</td>
        ${pb.met_prijzen ? `<td class="num">${getal(incl(Number(r.prijs)))}</td><td class="num">${getal(incl(soRegelTotaal(r)))}</td>` : ''}
        <td class="d-check"><span class="d-vinkvak"></span></td></tr>`).join('')}
      </tbody></table>
      ${deelTekst ? `<div class="d-note">${esc(deelTekst)}</div>` : ''}
      ${pb.opmerking ? `<div class="d-note">${esc(pb.opmerking)}</div>` : ''}
      ${pb.met_prijzen ? `<table class="d-totals d-pb-tot">${totRij(P.totaal + (btwPct ? (taal === 'en' ? ' (incl. VAT)' : ' (incl. btw)') : ''), totaalLev, 'EUR', true)}</table>` : ''}
      <div class="d-teken-ruimte"></div>
      <div class="d-teken">
        <div class="d-verklaring">${P.verklaring}</div>
        <div class="d-teken-rij">${vak(P.ontv, [P.naam, P.dat, P.handt])}${vak(P.afg, [P.naam, P.handt])}</div>
        <div class="d-teken-vak d-teken-opm"><b>${P.opm}</b><div class="d-teken-lijn"></div></div>
      </div>
      <div class="d-foot">${P.pagina}</div></div>`;
  } else {
    const t = T[taal];
    const so = check(await sb.from('verkooporders').select('*, klanten(*)').eq('id', id).single());
    const regels = check(await sb.from('verkooporder_regels').select('*, artikelen(artikelnummer, foto_pad, designs(hoofdfoto_pad))').eq('verkooporder_id', id).order('volgorde').order('id'));
    const betalingen = check(await sb.from('verkoop_betalingen').select('*').eq('verkooporder_id', id).order('datum'));
    const k = so.klanten;
    regels.forEach((r) => { r.foto = artFoto(r.artikelen) || null; });
    const metFoto = regels.some((r) => r.foto);
    // facturen van deze order: een deelfactuur (aanbetaling) en/of de eindfactuur. ?f=<id> kiest welke; anders de eindfactuur of de laatste
    const alleF = soort === 'factuur' ? check(await sb.from('verkoop_facturen').select('*').eq('verkooporder_id', id).order('factuurnummer')) : [];
    const facturen = alleF.filter((f) => !f.vervallen_op);   // vervallen facturen tellen niet mee
    const fact = alleF.find((f) => String(f.id) === String(query.f)) || facturen.find((f) => f.soort !== 'deel') || facturen.at(-1) || null;
    const nummer = { offerte: so.offertenummer, orderbevestiging: so.orderbev_nummer, factuur: fact?.factuurnummer ?? so.factuurnummer }[soort];
    const docDatum = { offerte: so.offerte_datum, orderbevestiging: so.orderbev_datum, factuur: fact?.datum ?? so.factuur_datum }[soort] || so.orderdatum;
    const som = regels.reduce((s, r) => s + soRegelTotaal(r), 0);
    const btwPct = so.btw_regeling === 'nl21' ? 21 : 0;
    const r2 = (x) => Math.round(x * 100) / 100;
    // orders uit IOne: regelprijzen zijn inclusief btw
    const totaal = r2(btwPct && !so.prijzen_incl_btw ? som * 1.21 : som);
    const netto = r2(btwPct && so.prijzen_incl_btw ? som / 1.21 : som);
    const btw = r2(totaal - netto);
    const betaald = r2(betalingen.reduce((s, b) => s + Number(b.bedrag), 0));
    const aanbet = Math.round(totaal * so.aanbetaling_pct) / 100;
    const laatsteBet = betalingen.at(-1);
    // per factuur: het bedrag (eindfactuur = orderbedrag min de deelfacturen) en wat erop betaald is (betalingen vullen de oudste factuur eerst)
    const deelSom = facturen.filter((f) => f.soort === 'deel').reduce((s, f) => s + Number(f.bedrag), 0);
    let pot = betaald;
    facturen.forEach((f) => { f.te = f.soort === 'deel' ? Number(f.bedrag) : r2(totaal - deelSom); f.voldaan = r2(Math.max(0, Math.min(pot, f.te))); pot = r2(pot - f.voldaan); });
    if (fact && fact.vervallen_op) { fact.te = fact.soort === 'deel' ? Number(fact.bedrag) : Number(fact.orderbedrag ?? totaal); fact.voldaan = 0; }
    const isFact = soort === 'factuur' && !!fact;
    const fTe = isFact ? fact.te : totaal;                           // bedrag van dit document
    const fNetto = isFact ? r2(btwPct ? fTe / 1.21 : fTe) : netto;
    const fBtw = isFact ? r2(fTe - fNetto) : btw;
    const fOpen = isFact ? r2(fact.te - fact.voldaan) : r2(totaal - betaald);
    const eerdere = isFact && fact.soort !== 'deel' ? facturen.filter((f) => f.soort === 'deel') : [];
    if (!nummer) {
      el.innerHTML = `<div class="doc-bar"><b>Nog geen nummer</b><span style="flex:1"></span><button class="btn small" onclick="history.back()">Terug</button></div>
        <div class="a4"><h1 class="d-title">${t[soort]}</h1><p>Voor dit document is nog geen nummer toegekend. Maak het aan via de knoppen bij "Stappen" in de verkooporder.</p></div>`;
      return;
    }
    bestandsnaam = `${t[soort]} ${nummer}.pdf`;
    el._so = { so, soort, nummer, fact, fOpen: isFact ? fOpen : 0 };
    document.title = `${t[soort]} ${nummer}`;
    const btwNote = so.btw_regeling === 'eu_verlegd' ? `${t.verlegd}${k.btw_nummer ? ` – ${t.btwnr} ${esc(k.btw_nummer)}` : ''}` : so.btw_regeling === 'export0' ? t.export : '';

    const weg = isFact && fact.vervallen_op;
    html = `<div class="a4${weg ? ' d-vervallen' : ''}">${kop(inst, taal)}
      ${weg ? `<div class="d-stempel">${taal === 'en' ? 'VOID' : 'VERVALLEN'}</div><div class="d-vervallen-band">${taal === 'en' ? `This invoice is void and has been replaced by invoice ${fact.vervangen_door}.` : `Deze factuur is vervallen en vervangen door factuur ${fact.vervangen_door}.`}</div>` : ''}
      <h1 class="d-title">${t[soort]}</h1>
      <div class="d-meta">
        ${meta([
          [t.nr[soort], nummer],
          [t.klantnr, k.nummer],
          [t.datum[soort], d(docDatum)],
          [t.ordernr, so.verkoopnummer],
          so.levermethode && [t.levermethode, esc(so.levermethode)],
          so.klant_referentie && [t.ref, esc(so.klant_referentie)],
          [t.verkoper, esc(inst.verkoper || '')],
        ])}
        ${adresblok(t.adres, [[k.aanhef, k.naam].filter(Boolean).join(' '), k.contactpersoon && (taal === 'en' ? 'Attn. ' : 't.a.v. ') + k.contactpersoon, k.adres, k.postcode_plaats, k.land && !/^nederland$/i.test(k.land) ? k.land : null],
          [['T', k.telefoon], ['M', k.mobiel], ['@', k.email]])}
      </div>
      <table class="d-lines"><thead><tr>${metFoto ? '<th class="d-fotokol"></th>' : ''}<th class="d-qty">${t.aantal}</th><th>${t.oms}</th><th class="num">${t.stuks}</th><th class="num">${t.regel}</th></tr></thead><tbody>
      ${regels.map((r) => { const lt = soRegelTotaal(r); return `<tr>${metFoto ? `<td class="d-fotokol">${r.foto ? `<img class="d-img" data-path="${esc(r.foto)}" alt="">` : ''}</td>` : ''}<td class="d-qty">${Number(r.aantal)}</td>
        <td>${r.artikelen ? `${esc(r.artikelen.artikelnummer)}<br>` : ''}<span class="d-desc">${esc(r.omschrijving || '')}</span>${Number(r.korting_pct) ? `<br><i>${Number(r.korting_pct)}% ${t.korting}</i>` : ''}${Number(r.korting_bedrag) ? `<br><i>€ ${getal(r.korting_bedrag)} ${t.korting}</i>` : ''}</td>
        <td class="num">${getal(r.prijs)}</td><td class="num">${getal(lt)}</td></tr>`; }).join('')}
      </tbody></table>
      ${so.opmerking ? `<div class="d-note">${esc(so.opmerking)}</div>` : ''}
      ${so.afleveradres ? `<div class="d-note"><b>${t.aflever}</b>\n${esc(so.afleveradres)}</div>` : ''}
      ${so.betaalvoorwaarden ? `<div class="d-note"><b>${t.voorw}:</b> ${esc(so.betaalvoorwaarden)}</div>` : ''}
      ${soort === 'factuur' && fOpen > 0.005 && !weg ? `<div class="d-note">${esc(t.betaal(inst.iban, `${t.nr[soort]} ${nummer}`))}</div>` : ''}
      ${soort === 'orderbevestiging' ? `<div class="d-note">${esc(t.geenFactuur(Number(so.aanbetaling_pct)))}</div>` : ''}
      ${soort === 'offerte' ? `<div class="d-note">${t.geldig}</div>` : ''}
      ${btwNote ? `<div class="d-note">${btwNote}</div>` : ''}
      <div class="d-bottom">
        <table class="d-totals d-links"><tr><td>${t.netto}:</td><td>€</td><td class="num">${getal(fNetto)}</td></tr>
          <tr><td>${t.btw} ${btwPct}%</td><td>€</td><td class="num">${getal(fBtw)}</td></tr></table>
        <table class="d-totals">
          ${isFact && (fact.soort === 'deel' || eerdere.length) ? totRij(t.totaal, totaal, 'EUR') : ''}
          ${isFact && fact.soort === 'deel' ? totRij(t.deel(Number(fact.pct)), fTe, 'EUR', true) : ''}
          ${eerdere.map((f) => totRij(t.eerder(f.factuurnummer, d(f.datum)), -Number(f.bedrag), 'EUR')).join('')}
          ${isFact && eerdere.length ? totRij(t.ditFactuur, fTe, 'EUR', true) : ''}
          ${!isFact || (fact.soort !== 'deel' && !eerdere.length) ? totRij(t.totaal, totaal, 'EUR', true) : ''}
          ${isFact && fact.voldaan > 0.005 ? totRij(`${t.factBetaald}${laatsteBet ? ' ' + d(laatsteBet.datum) : ''}:`, fact.voldaan, 'EUR') + totRij(t.open, fOpen, 'EUR', true) : ''}
          ${soort === 'orderbevestiging' && betaald ? totRij(`${betaald >= totaal - 0.005 ? t.betaaldLbl : t.aanbetaald}${laatsteBet ? ' ' + d(laatsteBet.datum) : ''}:`, betaald, 'EUR') + totRij(t.open, totaal - betaald, 'EUR', true) : ''}
        </table>
      </div>
      ${(taal === 'en' ? inst.voorwaarden_en : inst.voorwaarden_nl) ? `<div class="d-klein">${esc(taal === 'en' ? inst.voorwaarden_en : inst.voorwaarden_nl)}</div>` : ''}
      <div class="d-foot">${t.pagina}</div></div>`;
  }

  if (type === 'so' && el._so) {
    const { so, soort, nummer, fact, fOpen } = el._so; const kl = so.klanten || {}; const en = taal === 'en';
    const deel = soort === 'factuur' && fact?.soort === 'deel';
    mail = { document: deel ? `Factuur ${nummer} (aanbetaling)` : soort === 'factuur' && fact?.soort === 'eind' ? `Factuur ${nummer} (eindfactuur)` : `${T.nl[soort]} ${nummer}`,
      verkooporder_id: so.id, aan: kl.email || '', wie: kl.naam || 'de klant', taal, voorwaarden: true,
      soort: soort !== 'factuur' ? soort : deel ? 'factuur_deel' : fact?.soort === 'eind' ? 'factuur_eind' : 'factuur',
      v: { aanhef: kl.contactpersoon || kl.naam || (en ? 'Sir / Madam' : 'heer/mevrouw'), nummer, ordernummer: so.orderbev_nummer || '', referentie: so.klant_referentie || '',
        bedrag: en ? `EUR ${fOpen.toFixed(2)}` : `€ ${fOpen.toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` } };
  }

  const taalKnoppen = type === 'so'
    ? ['nl', 'en'].map((tl) => `<a class="btn small" href="#/doc/so/${id}/${soort}?taal=${tl}${query.f ? `&f=${esc(query.f)}` : ''}${query.p ? `&p=${esc(query.p)}` : ''}">${tl.toUpperCase()}</a>`).join('')
    : '';
  el.innerHTML = `<div class="doc-bar">
      <b>${esc(document.title)}</b><span style="flex:1"></span>${taalKnoppen}
      ${mail ? '<button class="btn small primary" id="mailknop"><i data-lucide="send"></i> Versturen per mail</button>' : ''}
      <button class="btn small" id="pdf"><i data-lucide="download"></i> PDF downloaden</button>
      <button class="btn small" id="print"><i data-lucide="printer"></i> Afdrukken</button>
      <button class="btn small" id="sluit">Sluiten</button>
    </div><div class="a4-set">${html}</div>`;
  await fillImages(el);
  el.querySelectorAll('.a4').forEach(opPaginas);

  const pdf = async () => {
    try {
      toast('PDF maken…');
      const h2p = await loadHtml2pdf();
      const set = $('.a4-set', el); set.classList.add('pdf-bezig');
      try {
        await h2p().set({
          margin: 0, filename: bestandsnaam, image: { type: 'jpeg', quality: 0.92 }, pagebreak: { mode: ['css'] },
          html2canvas: { scale: 2, useCORS: true }, jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        }).from(set).save();
      } finally { set.classList.remove('pdf-bezig'); }
    } catch (e) { console.error(e); toast('PDF maken mislukt – gebruik Afdrukken → Opslaan als PDF', 'error'); }
  };
  // ---- versturen per mail: voorbeeld tonen, pdf maken en via het eigen Outlook-adres versturen ----
  const pdfVoorMail = async () => {
    const h2p = await loadHtml2pdf(); const set = $('.a4-set', el); set.classList.add('pdf-bezig');
    try {
      for (const [schaal, kw] of [[2, 0.9], [1.5, 0.82], [1.2, 0.72], [1, 0.6]]) {   // steeds iets lichter tot de pdf klein genoeg is om te mailen
        const uri = await h2p().set({ margin: 0, filename: bestandsnaam, image: { type: 'jpeg', quality: kw }, pagebreak: { mode: ['css'] },
          html2canvas: { scale: schaal, useCORS: true }, jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' } }).from(set).outputPdf('datauristring');
        const data = uri.slice(uri.indexOf('base64,') + 7);
        if (data.length < 3_400_000) return data;
      }
      throw new Error('De pdf is te groot om te mailen. Download hem en verstuur hem zelf.');
    } finally { set.classList.remove('pdf-bezig'); }
  };
  const mailen = async () => {
    const { data: st } = await sb.functions.invoke('mail-versturen', { body: { actie: 'status' } }).catch(() => ({ data: null }));
    if (!st) { toast('De mailfunctie is niet bereikbaar', 'error'); return; }
    if (!st.klaar) { toast('Mailen is nog niet ingesteld. Kijk bij Instellingen onder E-mail versturen wat er nog moet gebeuren.', 'error'); return; }
    const concept = mail.po?.status === 'concept' && mail.soort !== 'po_status';
    if (mail.soort) { // tekst uit het sjabloon (eigen tekst uit Instellingen gaat voor)
      const sj = await sjabloon(mail.soort, mail.taal); const v = { ...mail.v, iban: inst.iban || '', bedrijf: inst.bedrijfsnaam || 'Koreman' };
      mail.onderwerp = vul(sj.onderwerp, v); mail.tekst = vul(sj.tekst, v);
    }
    const uit = await modal({
      title: `${mail.document} mailen`, submitLabel: 'Verzenden', wide: true,
      body: `<p class="small muted" style="margin-bottom:12px">De mail gaat weg vanaf <b>${esc(st.afzender)}</b> met het document als pdf in de bijlage (${esc(bestandsnaam)}). Hij staat daarna in Outlook bij Verzonden items.</p>
        ${formFields([
          { name: 'aan', label: `Aan (${mail.wie})`, required: true, full: true, placeholder: 'naam@voorbeeld.nl', hint: mail.aan ? '' : 'Bij deze relatie is nog geen e-mailadres ingevuld' },
          { name: 'cc', label: 'Kopie aan (cc)', full: true, placeholder: 'optioneel; meerdere adressen met een komma ertussen' },
          { name: 'onderwerp', label: 'Onderwerp', required: true, full: true },
          { name: 'tekst', label: 'Bericht', type: 'textarea', required: true },
          ...(mail.voorwaarden ? [{ name: 'metav', label: 'Algemene voorwaarden meesturen (pdf)', type: 'checkbox', full: true }] : []),
          ...(concept ? [{ name: 'opverstuurd', label: 'Zet de inkooporder daarna op Verstuurd', type: 'checkbox', full: true }] : []),
        ], { aan: mail.aan, onderwerp: mail.onderwerp, tekst: mail.tekst, opverstuurd: true, metav: true })}`,
      onOpen: (form) => { const ta = form.elements.tekst; if (ta) ta.style.minHeight = '230px'; },
      onSubmit: async (v, form) => {
        const knop = form.querySelector('button[type=submit]'); const oud = knop?.innerHTML; if (knop) { knop.disabled = true; knop.textContent = 'Bezig met verzenden…'; }
        const terug = () => { if (knop) { knop.disabled = false; knop.innerHTML = oud; } return false; };
        let data; try { data = await pdfVoorMail(); } catch (e) { toast(e.message || 'PDF maken mislukt', 'error'); return terug(); }
        const bijlagen = [{ naam: bestandsnaam, data }];
        if (mail.voorwaarden && v.metav) { try { bijlagen.push(await avBijlage()); } catch (e) { toast(e.message, 'error'); return terug(); } }
        const { data: r, error } = await sb.functions.invoke('mail-versturen', { body: { aan: v.aan, cc: v.cc || '', onderwerp: v.onderwerp, tekst: v.tekst, bijlagen } });
        if (error || !r?.ok) { toast(r?.fout || 'Het verzenden is mislukt', 'error'); return terug(); }
        await sb.from('mail_log').insert({ document: mail.document, verkooporder_id: mail.verkooporder_id || null, inkooporder_id: mail.inkooporder_id || null, reiniging_id: mail.reiniging_id || null,
          aan: v.aan, cc: v.cc || null, onderwerp: v.onderwerp, door: r.door || null });
        if (mail.soort === 'po_status') await sb.from('inkooporder_updates').insert({ inkooporder_id: mail.inkooporder_id, datum: new Date().toISOString().slice(0, 10), tekst: `Status opgevraagd bij de leverancier per mail (${v.aan})`, soort: 'notitie' }).then(() => {}, () => {});
        if (concept && v.opverstuurd) await sb.from('inkooporders').update({ status: 'verstuurd' }).eq('id', mail.inkooporder_id);
        return { aan: v.aan };
      },
    });
    if (uit) toast(`Verstuurd naar ${uit.aan}`, 'ok');
  };
  if ($('#mailknop', el)) $('#mailknop', el).onclick = mailen;
  $('#pdf', el).onclick = pdf;
  $('#print', el).onclick = () => window.print();
  $('#sluit', el).onclick = () => { if (window.opener) window.close(); else history.back(); };
  if (query.pdf) pdf();
  if (query.mail && mail) mailen();
  void BTW;
}
