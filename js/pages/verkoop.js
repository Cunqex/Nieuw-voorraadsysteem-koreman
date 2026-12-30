import {
  sb, check, esc, money, num, datum, $, on, toast, modal, confirmBox, formFields, readForm,
  SO_STATUS, PO_STATUS, BTW, SOORT_ARTIKEL, badge, artikelPicker, artikelKiezer, setTitle, withTotals, vandaag, refresh, klantOpt, loadImages, alles, klantKiezerHtml, klantKiezerInit, klantKiezerWaarde, soRegelTotaal,
 bewaakFormulier, artFoto, zoekterm, BETAALWIJZEN, betaalwijzeKeuze, herkomstOpties } from '../ui.js?v=20261230130342';
import { metRegels, vkKaart } from '../orderkaart.js?v=20261230130342';
import { bankInlezen, bankMelding } from './boekhouding.js?v=20261230130342';
import { otStatus, otBlokHtml, vraagOndertapijt, zetOtKlaar, isOndertapijt } from '../ondertapijt.js?v=20261230130342';
import { orderIdsViaRegels } from '../zoeken.js?v=20261230130342';
import { openArtikelPopup } from './artikelen.js?v=20261230130342';

// Openstaand = wat er GEFACTUREERD is en nog niet betaald. Een offerte of orderbevestiging telt pas mee zodra er een factuur is.
const OPEN_STATUS = ['bevestigd', 'geleverd', 'gefactureerd'];
const openBedrag = (r) => (OPEN_STATUS.includes(r.status) ? Math.max(0, Math.round(((Number(r._gefact) || 0) - (Number(r._t?.betaald) || 0)) * 100) / 100) : 0);
const restBedrag = (r) => (OPEN_STATUS.includes(r.status) ? Math.max(0, Math.round(((Number(r._t?.totaal) || 0) - (Number(r._t?.betaald) || 0)) * 100) / 100) : 0);
const nogNietGefact = (r) => Math.max(0, Math.round((restBedrag(r) - openBedrag(r)) * 100) / 100);
async function openstaandeOrders(klantId) {
  const rows = await alles(() => {
    let q = sb.from('verkooporders').select('id, verkoopnummer, klant_id, status, orderdatum, offertenummer, orderbev_nummer, factuurnummer, klanten(naam)').in('status', OPEN_STATUS);
    if (klantId) q = q.eq('klant_id', klantId);
    return q;
  });
  await withTotals(rows, 'v_verkooporder_totalen', 'verkooporder_id');
  // per order: hoeveel is er gefactureerd (vervallen facturen tellen niet). Eindfactuur = het hele orderbedrag; alleen aanbetalingsfacturen = die bedragen.
  const fact = new Map();
  for (let i = 0; i < rows.length; i += 200) {
    check(await sb.from('verkoop_facturen').select('verkooporder_id, soort, bedrag').is('vervallen_op', null).in('verkooporder_id', rows.slice(i, i + 200).map((r) => r.id)))
      .forEach((f) => { const x = fact.get(f.verkooporder_id) || { deel: 0, eind: false }; if (f.soort === 'deel') x.deel += Number(f.bedrag) || 0; else x.eind = true; fact.set(f.verkooporder_id, x); });
  }
  rows.forEach((r) => { const x = fact.get(r.id); const tot = Number(r._t?.totaal) || 0;
    r._gefact = x ? (x.eind ? tot : Math.min(tot, x.deel)) : (r.factuurnummer ? tot : 0); });
  // alle orders die nog niet helemaal betaald zijn blijven in beeld; alleen het gefactureerde deel telt als 'nog te betalen'
  return rows.filter((r) => restBedrag(r) > 0.005);
}

const nrLabel = (s) => `Order ${s.verkoopnummer}`;
const docNrs = (s) => [s.offertenummer && `Offerte ${s.offertenummer}`, s.orderbev_nummer && `Orderbevestiging ${s.orderbev_nummer}`, s.factuurnummer && `Factuur ${s.factuurnummer}`].filter(Boolean).join(' · ');

// =============================== LIJST ===============================
export async function renderList(c, _p, query) {
  setTitle('Verkooporders');
  c.innerHTML = `
    <div class="page-head"><h1>Verkooporders</h1><span class="spacer"></span>
      <button class="btn" id="bank-knop" title="Lees een export van de bank in; betalingen worden bij de juiste order geboekt"><i data-lucide="landmark"></i> Bankafschrift inlezen</button><input type="file" id="bank-bestand" accept=".csv,text/csv" hidden>
      <button class="btn primary" id="nieuw"><i data-lucide="plus"></i> Nieuwe verkooporder</button></div>
    <div class="help">Een verkooporder doorloopt: <b>offerte</b> → <b>orderbevestiging</b> (ter goedkeuring, nog geen betaling) → <b>factuur aanbetaling</b> → <b>levering</b> → <b>eindfactuur</b> voor de rest.
      Artikelen die besteld moeten worden, krijgen bij het bevestigen automatisch een concept-inkooporder voor de leverancier.</div>
    <div class="toolbar">
      <div class="seg" style="display:flex;gap:4px"><button class="btn small" data-modus="orders">Orders</button><button class="btn small" data-modus="klanten"><i data-lucide="wallet"></i> Openstaand per klant</button></div>
      <input type="hidden" id="q" data-globaal="Zoek in verkooporders: nummer, klant, referentie, tapijt of maat (bv. 240x170)…" value="${esc(zoekterm())}">
      <select id="status"><option value="open">Alle open</option><option value="volbetaald">Volledig betaald, nog niet afgerond</option><option value="" ${query.q ? 'selected' : ''}>Alles</option>
        ${Object.entries(SO_STATUS).map(([k, [l]]) => `<option value="${k}">${l}</option>`).join('')}</select>
    </div>
    <div id="klantfilter"></div>
    <div id="bank-meld"></div>
    <div id="tbl"></div>`;
  if (query.status && SO_STATUS[query.status]) $('#status', c).value = query.status;
  let modus = query.modus === 'klanten' ? 'klanten' : 'orders';
  const klantFilter = query.klant_id ? Number(query.klant_id) : null;
  // bij de orders van één klant staat het filter standaard op Alles, maar je kunt het gewoon gebruiken
  if (klantFilter && !(query.status && SO_STATUS[query.status])) $('#status', c).value = '';
  // terug vanaf een order: zelfde lijst als waar je vandaan kwam (zelfde klant, filter en weergave)
  try { const t = JSON.parse(sessionStorage.getItem('vk-terug') || 'null');
    if (sessionStorage.getItem('vk-herstel') && t && t.hash === location.hash) { modus = t.modus === 'klanten' ? 'klanten' : 'orders'; if ([...$('#status', c).options].some((o) => o.value === t.status)) $('#status', c).value = t.status; }
    sessionStorage.removeItem('vk-herstel'); } catch { /* geen opslag */ }
  const onthoud = () => { try { sessionStorage.setItem('vk-terug', JSON.stringify({ hash: location.hash, modus, status: $('#status', c).value })); } catch { /* geen opslag */ } };
  const zetModus = () => {
    c.querySelectorAll('[data-modus]').forEach((b) => b.classList.toggle('primary', b.dataset.modus === modus));
    $('#status', c).hidden = modus === 'klanten';
  };
  // ---- weergave: per klant hoeveel er nog openstaat ----
  const loadKlanten = async () => {
    const rows = await openstaandeOrders();
    const per = new Map();
    rows.forEach((r) => {
      const k = per.get(r.klant_id) || { id: r.klant_id, naam: r.klanten?.naam || '(onbekend)', orders: 0, open: 0, later: 0, oudste: r.orderdatum };
      k.orders += 1; k.open += openBedrag(r); k.later += nogNietGefact(r); if (r.orderdatum && (!k.oudste || r.orderdatum < k.oudste)) k.oudste = r.orderdatum;
      per.set(r.klant_id, k);
    });
    const s = $('#q', c).value.trim().toLowerCase();
    const lijst = [...per.values()].filter((k) => !s || k.naam.toLowerCase().includes(s)).sort((a2, b2) => (b2.open - a2.open) || (b2.later - a2.later));
    const tot = lijst.reduce((x, k) => x + k.open, 0); const totLater = lijst.reduce((x, k) => x + k.later, 0);
    $('#tbl', c).innerHTML = lijst.length ? `<p class="ord-samen"><b>${money(tot)}</b> nog te betalen (gefactureerd) · ${money(totLater)} in lopende orders, nog niet gefactureerd · ${lijst.length} klant${lijst.length === 1 ? '' : 'en'}</p>
      <div class="art-grid ord-grid">${lijst.map((k) => `<a class="art-card ord-card klant-card" href="#/verkoop?klant_id=${k.id}"><div class="art-body">
        <div class="ord-top"><span class="art-nr">${k.orders} open order${k.orders === 1 ? '' : 's'}</span><i data-lucide="wallet" class="ord-ic"></i></div>
        <div class="art-naam">${esc(k.naam)}</div>
        <div class="art-meta">Oudste order ${datum(k.oudste)}</div>
        <div class="art-foot ord-foot"><div><span class="art-prijs ${k.open > 0.005 ? 'open-bedrag' : ''}">${money(k.open)}</span><small class="muted">nog te betalen${k.later > 0.005 ? ` · ${money(k.later)} nog niet gefactureerd` : ''}</small></div></div>
      </div></a>`).join('')}</div>`
      : '<div class="card"><p class="empty">Er staat bij geen enkele klant nog iets open.</p></div>';
  };
  const load = async () => {
    onthoud();
    if (modus === 'klanten') return loadKlanten();
    const st = $('#status', c).value;
    let rows = await alles(() => {
      let q = sb.from('verkooporders').select('id, verkoopnummer, klant_id, offertenummer, orderbev_nummer, factuurnummer, status, orderdatum, klant_referentie, bron, ondertapijt_mee, ondertapijt_klaar_op, klanten(naam)').order('orderdatum', { ascending: false }).order('id', { ascending: false });
      if (klantFilter) q = q.eq('klant_id', klantFilter);
      if (st === 'open' || st === 'volbetaald') q = q.not('status', 'in', '(betaald,geannuleerd)'); else if (st) q = q.eq('status', st);
      return q;
    });
    // Volledig betaald = niet meer open (ook als de order nog niet als afgerond is gemarkeerd)
    if (st === 'open' || st === 'volbetaald') {
      const vol = new Set();
      for (let i = 0; i < rows.length; i += 200) {
        const t = check(await sb.from('v_verkooporder_totalen').select('verkooporder_id, totaal, betaald').in('verkooporder_id', rows.slice(i, i + 200).map((r) => r.id)));
        t.forEach((x) => { if (Number(x.totaal) > 0 && Number(x.betaald) >= Number(x.totaal) - 0.005) vol.add(x.verkooporder_id); });
      }
      rows = rows.filter((r) => (st === 'open' ? !vol.has(r.id) : vol.has(r.id)));
    }
    const s = $('#q', c).value.trim().toLowerCase();
    // een getal: nummers die ermee BEGINNEN (357 → 3570–3579); tekst: klant of referentie die het bevat
    if (s && /^\d+$/.test(s)) rows = rows.filter((r) => [r.verkoopnummer, r.offertenummer, r.orderbev_nummer, r.factuurnummer].some((x) => x != null && String(x).startsWith(s)));
    else if (s) { const viaRegels = (await orderIdsViaRegels(s)).vk;   // ook op artikelnaam, -nummer of maat (bv. 240x170) van de regels
      rows = rows.filter((r) => viaRegels.has(r.id) || `${r.verkoopnummer} ${r.offertenummer} ${r.orderbev_nummer} ${r.factuurnummer} ${r.klanten?.naam} ${r.klant_referentie}`.toLowerCase().includes(s)); }
    // welke orders hebben een betaling van de bank die nog nagekeken moet worden (paars)
    const tc = check(await sb.from('verkoop_betalingen').select('verkooporder_id, bedrag').eq('controleren', true));
    const tcSet = new Set(tc.map((b) => b.verkooporder_id)); rows.forEach((r) => { r._controleren = tcSet.has(r.id); });
    const kop = $('#bank-meld', c); if (kop) kop.innerHTML = tc.length ? `<div class="bank-meld"><i data-lucide="landmark"></i><span><b>${tc.length} betaling${tc.length === 1 ? '' : 'en'} van het bankafschrift ${tc.length === 1 ? 'is' : 'zijn'} automatisch geboekt</b> (samen ${money(tc.reduce((t, b) => t + Number(b.bedrag), 0))}). Open de paarse orders en kijk na of het klopt.</span></div>` : '';
    // op verkoopnummer: nieuwste order bovenaan (paarse orders met een bankbetaling om na te kijken eerst)
    rows.sort((a, b) => (b._controleren ? 1 : 0) - (a._controleren ? 1 : 0) || Number(b.verkoopnummer) - Number(a.verkoopnummer));
    lijstRows = rows; toon = 24;
    await teken();
  };
  let lijstRows = [], toon = 24;
  const teken = async () => {
    const rows = lijstRows.slice(0, toon);
    await Promise.all([withTotals(rows.filter((r) => !r._t), 'v_verkooporder_totalen', 'verkooporder_id'), metRegels(rows, 'verkooporder_regels', 'verkooporder_id')]);
    $('#tbl', c).innerHTML = rows.length ? `<p class="ord-samen">${lijstRows.length} order${lijstRows.length === 1 ? '' : 's'}</p>
      <div class="art-grid ord-grid">${rows.map(vkKaart).join('')}</div>
      ${lijstRows.length > toon ? `<button type="button" class="db-meer" id="meer">Toon meer (nog ${lijstRows.length - toon})</button>` : ''}`
      : '<div class="card"><p class="empty">Geen verkooporders gevonden.</p></div>';
    loadImages($('#tbl', c));
    const m = $('#meer', c); if (m) m.onclick = () => { toon += 24; teken(); };
  };
  const nieuw = async () => {
    const klanten = check(await sb.from('klanten').select('id, naam, nummer, postcode_plaats, taal, btw_regeling, soort').eq('actief', true).order('naam'));
    const id = await modal({
      title: 'Nieuwe verkooporder',
      body: klantKiezerHtml(klanten, query.klant) + formFields([
        { name: 'klant_referentie', label: 'Referentie klant (optioneel)', placeholder: 'bv. LVM-06032026-KEEMAN', full: true },
        { name: 'herkomst', label: 'Hoe is de klant bij ons gekomen?', type: 'select', options: herkomstOpties(), empty: 'Weet ik niet / later invullen', full: true, hint: 'Alleen voor intern gebruik, komt niet op de documenten' },
      ]),
      submitLabel: 'Aanmaken',
      onOpen: klantKiezerInit,
      onSubmit: async (v, form) => {
        const k = await klantKiezerWaarde(v, form, klanten);
        const pct = k.soort === 'particulier' ? 100 : 50;
        return check(await sb.from('verkooporders').insert({
          klant_id: k.id, klant_referentie: v.klant_referentie, herkomst: v.herkomst || null, taal: k.taal, btw_regeling: k.btw_regeling, aanbetaling_pct: pct,
        }).select('id').single()).id;
      },
    });
    if (id) location.hash = '#/verkoop/' + id;
  };
  $('#nieuw', c).onclick = nieuw;
  // ---- bankafschrift: betalingen automatisch bij de juiste order boeken ----
  $('#bank-knop', c).onclick = () => $('#bank-bestand', c).click();
  $('#bank-bestand', c).onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    toast('Bankafschrift inlezen…');
    let u; try { u = await bankInlezen(f); } catch (err) { toast(err.message || 'Het bestand kon niet gelezen worden', 'error'); return; }
    toast(bankMelding(u), 'ok'); await load();
  };
  c.querySelectorAll('[data-modus]').forEach((b) => { b.onclick = () => { modus = b.dataset.modus; zetModus(); load(); }; });
  if (klantFilter) {
    const open = await openstaandeOrders(klantFilter);
    const kn = check(await sb.from('klanten').select('naam').eq('id', klantFilter).single()).naam;
    const som = open.reduce((x, r) => x + openBedrag(r), 0); const later = open.reduce((x, r) => x + nogNietGefact(r), 0);
    $('#klantfilter', c).innerHTML = `<div class="card" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><div>Orders van <b>${esc(kn)}</b> · nog te betalen: <b class="open-bedrag">${money(som)}</b>${later > 0.005 ? ` · ${money(later)} nog niet gefactureerd` : ''}${open.length ? ` · ${open.length} open order${open.length === 1 ? '' : 's'}` : ''}</div><span class="spacer"></span><a class="btn small" href="#/klant/${klantFilter}">Klantkaart</a><a class="btn small" href="#/verkoop">Alle klanten</a></div>`;
  }
  zetModus();
  let t; $('#q', c).addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 250); });
  $('#status', c).addEventListener('change', load);
  await load();
  if (query.nieuw) { history.replaceState(null, '', '#/verkoop'); nieuw(); }
}

// =============================== DETAIL ===============================
export async function renderDetail(c, [id]) {
  const reload = refresh;
  const so = check(await sb.from('verkooporders').select('*, klanten(*)').eq('id', id).single());
  setTitle(nrLabel(so));
  // de terugknop gaat naar de lijst waar je vandaan kwam (bv. de orders van één klant), niet altijd naar het begin
  const terug = (() => { try { const t = JSON.parse(sessionStorage.getItem('vk-terug') || 'null');
    if (t && /^#\/verkoop(\?|$)/.test(t.hash || '')) return { hash: t.hash, klant: /[?&]klant_id=/.test(t.hash) }; } catch { /* geen opslag */ } return { hash: '#/verkoop', klant: false }; })();
  const [klanten, regels, betalingen, pos, alleFacturen, pakbonnen] = await Promise.all([
    sb.from('klanten').select('id, naam, nummer, postcode_plaats').order('naam'),
    sb.from('verkooporder_regels').select('*, artikelen(id, artikelnummer, naam, soort, leverancier_id, foto_pad, lengte_cm, breedte_cm, kleurcode, leveranciers(naam), designs(hoofdfoto_pad, design_code_lev)), inkooporder_regels(id, inkooporders(id, ordernummer, status))').eq('verkooporder_id', id).order('volgorde').order('id'),
    sb.from('verkoop_betalingen').select('*').eq('verkooporder_id', id).order('datum'),
    sb.from('inkooporders').select('id, ordernummer, status, aangemaakt_op, verstuurd_op, ontvangen_op, leveranciers(naam)').eq('verkooporder_id', id),
    sb.from('verkoop_facturen').select('*').eq('verkooporder_id', id).order('factuurnummer'),
    sb.from('pakbonnen').select('*').eq('verkooporder_id', id).order('volgnummer'),
  ]).then((r) => r.map(check));
  // vervallen facturen (vervangen na een prijswijziging) tellen nergens meer mee, maar blijven zichtbaar
  const facturen = alleFacturen.filter((f) => !f.vervallen_op);
  const vervallen = alleFacturen.filter((f) => f.vervallen_op);
  const pbNr = (pb) => `${so.verkoopnummer}-${pb.volgnummer}`;
  const artIds = regels.map((r) => r.artikel_id).filter(Boolean);
  const vrd = artIds.length ? check(await sb.from('v_voorraad').select('artikel_id, in_showroom, voorraad_totaal').in('artikel_id', artIds)) : [];
  const vmap = new Map(vrd.map((v) => [v.artikel_id, v]));

  const som = regels.reduce((s, r) => s + soRegelTotaal(r), 0);
  const r2 = (x) => Math.round(x * 100) / 100;
  const nl21 = so.btw_regeling === 'nl21';
  const incl = so.prijzen_incl_btw; // orders uit IOne: regelprijzen zijn inclusief btw
  const metBtw = nl21 && !incl;      // prijzen staan excl. btw en er komt 21% bij: dan ook een veld incl. btw tonen
  const totaal = r2(nl21 && !incl ? som * 1.21 : som);
  const netto = r2(nl21 && incl ? som / 1.21 : som);
  const btw = r2(totaal - netto);
  const betaald = betalingen.reduce((s, b) => s + Number(b.bedrag), 0);
  const aanbetaling = Math.round(totaal * so.aanbetaling_pct) / 100;
  // facturen: deelfactuur (aanbetaling) en eindfactuur (de rest). Betalingen vullen de oudste factuur eerst.
  const deelFact = facturen.filter((f) => f.soort === 'deel');
  const eindFact = facturen.find((f) => f.soort !== 'deel') || null;
  const deelSom = deelFact.reduce((x, f) => x + Number(f.bedrag), 0);
  { let pot = betaald; facturen.forEach((f) => { f.te = f.soort === 'deel' ? Number(f.bedrag) : r2(totaal - deelSom); f.voldaan = r2(Math.max(0, Math.min(pot, f.te))); pot = r2(pot - f.voldaan); }); }
  const gefactureerd = r2(facturen.reduce((x, f) => x + f.te, 0));
  const metDeel = Number(so.aanbetaling_pct) > 0 && Number(so.aanbetaling_pct) < 100;
  const factLink = (f) => `#/doc/so/${so.id}/factuur?taal=${so.taal}&f=${f.id}`;
  const factNaam = (f) => (f.soort === 'deel' ? `Factuur ${f.factuurnummer} (aanbetaling ${num(f.pct)}%)` : deelFact.length ? `Factuur ${f.factuurnummer} (eindfactuur)` : `Factuur ${f.factuurnummer}`);
  const nogBestellen = regels.filter((r) => r.bestellen && !r.inkoopregel_id);
  const kanBestellen = regels.filter((r) => r.artikelen && r.artikelen.soort !== 'dienst' && !r.inkoopregel_id && !r.geleverd);
  const zonderLev = nogBestellen.filter((r) => !r.artikelen?.leverancier_id);
  const allesGeleverd = regels.length && regels.every((r) => r.geleverd);
  const fysiekeRegels = regels.filter((r) => r.artikelen && r.artikelen.soort !== 'dienst');
  const nGeleverd = fysiekeRegels.filter((r) => r.geleverd).length;
  const geannuleerdSO = so.status === 'geannuleerd';
  const kanLeveren = !geannuleerdSO && so.status !== 'offerte' && fysiekeRegels.length > 1;
  const ots = otStatus(so, regels);   // ondertapijt: hoort het erbij en staat het al klaar?
  const st = so.status;
  const taal = so.taal;
  const docLink = (soort) => `#/doc/so/${so.id}/${soort}?taal=${taal}`;

  // ---- voortgang: welke stap is klaar, welke is nu aan de beurt ----
  const volBetaald = totaal > 0 && betaald >= totaal;
  const stappen = [
    { k: 'offerte', attr: 'data-doc="offerte"', lbl: 'Offerte', klaar: !!so.offertenummer, over: !so.offertenummer && (!!so.orderbev_nummer || !!so.factuurnummer),
      sub: so.offertenummer ? `${so.offertenummer}${so.offerte_datum ? ' · ' + datum(so.offerte_datum) : ''}` : so.orderbev_nummer || so.factuurnummer ? 'Overgeslagen' : '' },
    { k: 'bevestig', attr: 'id="bevestig"', lbl: 'Orderbevestiging', klaar: !!so.orderbev_nummer, over: !so.orderbev_nummer && !!so.factuurnummer, // bv. op de website al betaald: direct de factuur
      sub: so.orderbev_nummer ? `${so.orderbev_nummer}${so.orderbev_datum ? ' · ' + datum(so.orderbev_datum) : ''}` : so.factuurnummer ? 'Overgeslagen' : '' },
    ...(metDeel || deelFact.length ? [{ k: 'deel', attr: 'id="deelfactuur"', lbl: 'Factuur aanbetaling', klaar: deelFact.length > 0,
      // geen deelfactuur nodig als de eindfactuur er al is, of als de aanbetaling al op de oude manier (op de orderbevestiging) betaald is
      over: !deelFact.length && (!!eindFact || (betaald > 0 && betaald >= aanbetaling - 0.005)),
      sub: deelFact.length ? `${deelFact.map((f) => f.factuurnummer).join(', ')} · ${datum(deelFact[0].datum)}` : eindFact || betaald > 0 ? 'Overgeslagen' : '' }] : []),
    { k: 'betaling', attr: 'id="betaling"', lbl: 'Betaling', klaar: volBetaald,
      sub: betaald ? `${money(betaald)} ontvangen` : '' },
    { k: 'lever', attr: `id="lever" ${allesGeleverd ? 'disabled' : ''}`, lbl: 'Levering', klaar: !!allesGeleverd, sub: allesGeleverd ? 'Geleverd' : nGeleverd ? `${nGeleverd} van ${fysiekeRegels.length} geleverd` : '' },
    { k: 'factuur', attr: 'data-doc="factuur"', lbl: deelFact.length || metDeel ? 'Eindfactuur' : 'Factuur', klaar: !!so.factuurnummer,
      sub: so.factuurnummer ? `${so.factuurnummer}${so.factuur_datum ? ' · ' + datum(so.factuur_datum) : ''}` : '' },
  ];
  const geannuleerd = st === 'geannuleerd';
  // Aanbetaling binnen? Dan eerst leveren en factureren; de restbetaling komt daarna.
  const aanbetaald = (betaald > 0 || Number(so.aanbetaling_pct) === 0) && betaald >= aanbetaling - 0.005;
  // Betaling is pas aan de beurt als er een factuur open staat; is alles wat gefactureerd is betaald, dan eerst leveren en de eindfactuur maken.
  const factOpen = r2(gefactureerd - Math.min(betaald, gefactureerd));
  const wachtOpBetaling = facturen.length ? factOpen > 0.005 : (!aanbetaald && !stappen.some((x) => x.k === 'deel' && !x.klaar && !x.over));
  let nu = geannuleerd ? null : stappen.find((x) => !x.klaar && !x.over && !(x.k === 'betaling' && !wachtOpBetaling && !so.factuurnummer));
  if (!nu && !geannuleerd && !volBetaald) nu = stappen.find((x) => x.k === 'betaling');
  const VOLGENDE = {
    offerte: ['Offerte maken', 'Maak de offerte voor de klant. Is de klant al akkoord? Dan kun je de order ook direct bevestigen.'],
    bevestig: ['Order bevestigen', `De klant is akkoord. Je krijgt een orderbevestiging${nogBestellen.length ? ` en er wordt automatisch een concept-inkooporder gemaakt voor ${nogBestellen.length} te bestellen regel${nogBestellen.length === 1 ? '' : 's'}` : ''}.`],
    deel: ['Factuur aanbetaling maken', `De klant heeft de orderbevestiging goedgekeurd. Er komt een factuur voor ${num(so.aanbetaling_pct)}% van het orderbedrag (${money(aanbetaling)}) met een eigen factuurnummer.`],
    betaling: ['Betaling registreren', facturen.length && factOpen > 0.005 ? `Op de factuur staat nog ${money(factOpen)} open. Leg de betaling vast zodra die binnen is.` : betaald ? `Er staat nog ${money(totaal - betaald)} open.` : so.aanbetaling_pct > 0 ? `Leg de aanbetaling van ${money(aanbetaling)} (${num(so.aanbetaling_pct)}%) vast zodra die binnen is.` : `Leg de betaling van ${money(totaal)} vast zodra die binnen is.`],
    lever: ['Leveren', 'Het tapijt gaat naar de klant; de voorraad wordt afgeboekt.'],
    factuur: [deelFact.length ? 'Eindfactuur maken' : 'Factuur maken', deelFact.length ? `Er komt een factuur voor het resterende bedrag van ${money(totaal - deelSom)}, met een eigen factuurnummer en een verwijzing naar de factuur van de aanbetaling.` : 'Er wordt een definitief factuurnummer toegekend.'],
  };
  // ---- documenten die al bestaan: altijd te openen ----
  const documenten = [
    so.offertenummer && ['offerte', `Offerte ${so.offertenummer}`],
    so.orderbev_nummer && ['orderbevestiging', `Orderbevestiging ${so.orderbev_nummer}`],
    ...facturen.map((f) => ['factuur', factNaam(f), factLink(f)]),
    ...vervallen.map((f) => ['factuur', `Factuur ${f.factuurnummer} (vervallen)`, factLink(f), true]),
    ...pakbonnen.map((pb) => ['pakbon', `Pakbon ${pbNr(pb)}`, `#/doc/so/${so.id}/pakbon?taal=${so.taal || 'nl'}&p=${pb.id}`]),
  ].filter(Boolean);

  // ---- tijdlijn: wat is wanneer gebeurd ----
  const mails = (await sb.from('mail_log').select('document, aan, verstuurd_op').eq('verkooporder_id', so.id).order('verstuurd_op')).data || [];
  const tijdlijn = [];
  const gebeurd = (d, tekst, icoon = 'circle') => { if (d) tijdlijn.push({ d: String(d).slice(0, 10), tekst, icoon }); };
  gebeurd(so.aangemaakt_op, so.bron === 'ione' ? 'Overgenomen uit IOne' : so.bron === 'website' ? `Doorgezet vanaf de website (order ${so.website_order || ''})` : so.bron === 'portaal' ? 'Aangemaakt vanuit het Koreman Portaal' : 'Order aangemaakt', 'plus');
  gebeurd(so.offerte_datum, `Offerte ${so.offertenummer ?? ''} gemaakt`, 'file-text');
  gebeurd(so.orderbev_datum, `Order bevestigd (orderbevestiging ${so.orderbev_nummer ?? ''})`, 'check');
  let loop = 0; let volOp = null;
  betalingen.forEach((b) => {
    loop += Number(b.bedrag);
    gebeurd(b.datum, `${b.soort === 'aanbetaling' ? 'Aanbetaling' : b.soort === 'restbetaling' ? 'Restbetaling' : 'Betaling'} ontvangen: ${money(b.bedrag)}`, 'banknote');
    if (!volOp && totaal > 0 && loop >= totaal - 0.005) { volOp = b.datum; gebeurd(b.datum, 'Volledig betaald', 'badge-check'); }
  });
  pos.forEach((p) => {
    gebeurd(p.aangemaakt_op, `Inkooporder ${p.ordernummer} aangemaakt`, 'shopping-cart');
    gebeurd(p.verstuurd_op, `Inkooporder ${p.ordernummer} verstuurd naar leverancier`, 'send');
    gebeurd(p.ontvangen_op, `Inkooporder ${p.ordernummer} ontvangen`, 'package-check');
  });
  gebeurd(so.geleverd_op, 'Geleverd aan klant', 'truck');
  regels.filter((r) => r.geleverd_op && (!so.geleverd_op || r.geleverd_op < so.geleverd_op)).forEach((r) => gebeurd(r.geleverd_op, `Geleverd: ${r.artikelen?.artikelnummer || ''} ${r.artikelen?.naam || r.omschrijving || ''}`.trim(), 'truck'));
  pakbonnen.forEach((pb) => gebeurd(pb.aangemaakt_op, `Pakbon ${pbNr(pb)} gemaakt (${pb.regel_ids.length} artikel${pb.regel_ids.length === 1 ? '' : 'en'})`, 'clipboard-check'));
  facturen.forEach((f) => gebeurd(f.datum, `${factNaam(f)} gemaakt: ${money(f.te)}`, 'receipt'));
  vervallen.forEach((f) => gebeurd(f.vervallen_op, `Factuur ${f.factuurnummer} vervallen, vervangen door ${f.vervangen_door}`, 'file-x'));
  if (!facturen.length) gebeurd(so.factuur_datum, `Factuur ${so.factuurnummer ?? ''} gemaakt`, 'receipt');
  gebeurd(so.betaald_op, 'Order afgerond (als betaald gemarkeerd)', 'badge-check');
  mails.forEach((m) => gebeurd(m.verstuurd_op, `${m.document} gemaild naar ${m.aan}`, 'mail'));
  tijdlijn.sort((x, y) => x.d.localeCompare(y.d));

  const kId = { offerte: '[data-doc=offerte]', bevestig: '#bevestig', deel: '#deelfactuur', betaling: '#betaling', lever: '#lever', factuur: '[data-doc=factuur]' };
  const k = so.klanten || {};

  c.innerHTML = `
    <div class="page-head"><a class="btn small" id="vk-terug" href="${esc(terug.hash)}"><i data-lucide="arrow-left"></i> ${terug.klant ? 'Terug naar de klant' : 'Verkooporders'}</a>
      <h1>${esc(nrLabel(so))}</h1>${badge(SO_STATUS, st)}${docNrs(so) ? `<span class="small muted kop-docnrs">${esc(docNrs(so))}</span>` : ''}<span class="spacer"></span>
      ${!geannuleerd ? (pos.length
        ? pos.map((p) => `<a class="btn small" href="#/inkoop/${p.id}"><i data-lucide="shopping-cart"></i> Inkooporder ${p.ordernummer}</a>`).join('') + (kanBestellen.length ? '<button class="btn small" id="po-knop"><i data-lucide="plus"></i> Bijbestellen</button>' : '')
        : '<button class="btn small" id="po-knop"><i data-lucide="shopping-cart"></i> Inkooporder</button>') : ''}
      ${!geannuleerd && regels.some((r) => r.artikelen && r.artikelen.soort !== 'dienst') ? '<button class="btn small" id="pakbon-knop" title="Pakbon maken om te laten tekenen bij afgifte"><i data-lucide="clipboard-check"></i> Pakbon</button>' : ''}
      ${!geannuleerd ? '<button class="btn danger small" id="annuleer">Annuleren</button>' : ''}
      ${geannuleerd || (!so.offertenummer && !so.orderbev_nummer && !so.factuurnummer) ? '<button class="btn danger small" id="del"><i data-lucide="trash-2"></i> Verwijderen</button>' : ''}
    </div>

    <div class="so-kop">
      <div class="so-klant">
        <span class="kb-l">Klant</span>
        <b class="so-naam">${esc(k.naam || '')}</b>
        <span class="muted small">${esc([k.postcode_plaats, so.klant_referentie ? 'ref. ' + so.klant_referentie : ''].filter(Boolean).join(' · ')) || `Klantnr. ${k.nummer ?? ''}`}</span>
        <a class="small" id="klant-open" href="#/verkoop?klant_id=${so.klant_id}" style="margin-top:4px"></a>
      </div>
      <div><span class="kb-l">Totaal incl. btw</span><b class="so-bedrag">${money(totaal)}</b></div>
      <div><span class="kb-l">Betaald</span><b class="so-bedrag ${betaald ? 'ok' : ''}">${money(betaald)}</b></div>
      <div><span class="kb-l">Nog te voldoen</span><b class="so-bedrag ${totaal - betaald > 0.005 ? 'open' : 'ok'}">${money(totaal - betaald)}</b></div>
    </div>

    ${otBlokHtml(so, ots)}

    <div class="card"><h2>Voortgang</h2>
      <div class="stepper">${stappen.map((x, i) => { const cls = x.klaar ? 'done' : nu === x ? 'cur' : 'todo';
        return `<button class="stp ${cls}" ${x.attr} title="${x.klaar && x.k !== 'betaling' && x.k !== 'lever' ? 'Document bekijken' : esc(VOLGENDE[x.k][0])}"><span class="stp-dot">${x.klaar ? '<i data-lucide="check"></i>' : i + 1}</span><span class="stp-lbl">${x.lbl}</span>${x.sub ? `<span class="stp-sub">${esc(x.sub)}</span>` : ''}</button>`; }).join('')}</div>
      ${geannuleerd ? '<div class="volgende"><div><b>Deze order is geannuleerd.</b></div></div>'
        : nu ? `<div class="volgende"><div><span class="kb-l">Volgende stap</span><b>${VOLGENDE[nu.k][0]}</b><span class="small muted">${esc(VOLGENDE[nu.k][1])}</span></div>
            <span class="spacer"></span>
            ${nu.k === 'offerte' ? '<button class="btn" data-klik="#bevestig">Direct bevestigen</button>' : ''}
            <button class="btn primary" data-klik="${kId[nu.k]}">${VOLGENDE[nu.k][0]} <i data-lucide="arrow-right"></i></button></div>`
        : st === 'gefactureerd' ? '<div class="volgende"><div><span class="kb-l">Volgende stap</span><b>Order afronden</b><span class="small muted">Alles is betaald en gefactureerd.</span></div><span class="spacer"></span><button class="btn primary" id="betaald">Markeer als betaald</button></div>'
        : '<div class="volgende klaar"><div><b>Deze order is afgerond.</b><span class="small muted">Klik op een stap om het document nog eens te openen.</span></div></div>'}
      <div class="docs-rij"><span class="kb-l">Documenten</span>
        ${documenten.length ? documenten.map(([soort, lbl, link, weg]) => `<a class="btn small${weg ? ' doc-vervallen' : ''}" href="${link || docLink(soort)}" target="_blank"><i data-lucide="${weg ? 'file-x' : 'file-text'}"></i> ${esc(lbl)}</a>`).join('')
          : '<span class="small muted">Nog geen documenten. Maak eerst een offerte of bevestig de order.</span>'}
        ${documenten.length ? `<span class="small muted">in het ${taal === 'en' ? 'Engels' : 'Nederlands'}</span>` : ''}
        ${pos.map((p) => `<a class="btn small" href="#/inkoop/${p.id}"><i data-lucide="shopping-cart"></i> Inkooporder ${p.ordernummer}</a>`).join('')}
      </div>
      ${nogBestellen.length && (so.orderbev_nummer || so.factuurnummer) ? `<div class="warnbox">${nogBestellen.length} regel(s) moeten nog besteld worden. <button class="btn small" id="maakpo">Inkooporder(s) aanmaken</button></div>` : ''}
      ${zonderLev.length ? `<div class="warnbox">Let op: ${zonderLev.length} te bestellen artikel(en) hebben geen leverancier. Vul die in bij het artikel, anders kan er geen inkooporder gemaakt worden.</div>` : ''}
    </div>

    <div class="card"><h2>Regels</h2>
      <div class="lines">
      ${regels.length ? regels.map((r) => { const v = vmap.get(r.artikel_id); const po = r.inkooporder_regels?.inkooporders; const a = r.artikelen; const fysiek = a && a.soort !== 'dienst';
        const foto = artFoto(a); return `<div class="line" data-regel="${r.id}">
        <div class="line-foto" ${a ? `data-artpop="${a.id}" title="Artikel bekijken en aanpassen"` : ''}>${foto ? `<img data-path="${esc(foto)}" alt="">` : '<span class="line-nofoto"><i data-lucide="image-off"></i></span>'}</div>
        <div class="line-main">
          <div class="line-kop">${a ? `<a href="#/artikel/${a.id}" class="line-nr" data-artpop="${a.id}" title="Artikel bekijken en aanpassen">${a.artikelnummer}</a><span class="line-naam" data-artpop="${a.id}">${esc(a.naam)}</span><span class="badge">${esc(SOORT_ARTIKEL[a.soort])}</span>` : '<span class="line-naam muted">Vrije regel</span>'}</div>
          <label class="line-lbl">Omschrijving op documenten<textarea data-f="omschrijving" rows="2">${esc(r.omschrijving || '')}</textarea></label>
          ${r.notitie ? `<p class="line-notitie"><i data-lucide="sticky-note"></i> ${esc(r.notitie)}</p>` : ''}
        </div>
        <div class="line-nums">
          <label class="line-lbl">Aantal<input type="number" step="any" data-f="aantal" value="${r.aantal}"></label>
          <label class="line-lbl">Prijs ${incl ? 'incl.' : 'excl.'} btw<input type="number" step="0.01" data-f="prijs" value="${r2(Number(r.prijs))}"></label>
          ${metBtw ? `<label class="line-lbl">Prijs incl. btw<input type="number" step="0.01" data-prijsincl value="${r2(Number(r.prijs) * 1.21).toFixed(2)}"></label>` : ''}
          <div class="line-lbl">Korting<span class="line-korting"><input type="number" step="0.01" min="0" data-korting value="${Number(r.korting_bedrag) ? (metBtw ? r2(Number(r.korting_bedrag) * 1.21) : r.korting_bedrag) : r.korting_pct}" aria-label="Korting">
            <select data-kortingsoort aria-label="Korting in procenten of euro's"><option value="pct">%</option><option value="eur" ${Number(r.korting_bedrag) ? 'selected' : ''}>€</option></select></span>${metBtw ? '<span class="line-hint">€ is incl. btw</span>' : ''}</div>
          <div class="line-lbl">Totaal<b class="line-tot">${money(metBtw ? r2(soRegelTotaal(r) * 1.21) : soRegelTotaal(r))}</b>${metBtw ? `<span class="line-hint">${money(r2(soRegelTotaal(r)))} excl. btw</span>` : ''}</div>
        </div>
        <div class="line-side">
          ${isOndertapijt(r) ? '<span class="badge orange"><i data-lucide="layers"></i> Ondertapijt</span>' : ''}
          ${r.geleverd ? `<span class="badge green">Geleverd${r.geleverd_op ? ' ' + datum(r.geleverd_op) : ''}</span>` : fysiek ? `<span class="badge ${Number(v?.in_showroom ?? 0) >= r.aantal ? 'green' : ''}">${num(v?.in_showroom ?? 0)} in showroom</span>` : ''}
          ${fysiek && !r.geleverd && kanLeveren ? `<button class="btn small ok-soft" data-leverregel="${r.id}" title="Alleen dit tapijt als geleverd aan de klant markeren"><i data-lucide="truck"></i> Leveren</button>` : ''}
          ${fysiek && r.geleverd && r.geleverd_op && !geannuleerdSO ? `<button class="btn small" data-terugregel="${r.id}" title="Levering van dit tapijt ongedaan maken"><i data-lucide="undo-2"></i> Ongedaan</button>` : ''}
          ${po ? `<a class="badge blue" href="#/inkoop/${po.id}">Inkooporder ${po.ordernummer} · ${esc(PO_STATUS[po.status][0])}</a>`
            : fysiek && !r.geleverd ? `<label class="check small"><input type="checkbox" data-f="bestellen" ${r.bestellen ? 'checked' : ''}> Bestellen bij leverancier</label>` : ''}
          ${r.geleverd || r.inkoopregel_id ? '' : `<button class="line-del" data-delregel="${r.id}" title="Regel verwijderen" aria-label="Regel verwijderen"><i data-lucide="trash-2"></i></button>`}
        </div></div>`; }).join('') : '<p class="empty">Nog geen regels. Zoek hieronder een artikel om toe te voegen.</p>'}
      </div>
      <div class="add-line">
        <div class="search"><i data-lucide="search"></i><input id="zoek" placeholder="Artikel toevoegen: klik om te zoeken en te kiezen…" autocomplete="off"></div>
        <button class="btn" id="vrij"><i data-lucide="plus"></i> Vrije regel</button>
      </div>
      ${!ots.ot.length && !geannuleerdSO ? `<label class="check small ot-mee"><input type="checkbox" id="ot-mee" ${so.ondertapijt_mee ? 'checked' : ''}> Deze order gaat met ondertapijt <span class="muted">(zonder aparte regel, bv. gratis erbij)</span></label>` : ''}
      <div class="regel-voet">
        <p class="small muted">${incl ? 'Deze order komt uit IOne: de regelprijzen zijn inclusief btw.' : 'De prijs komt van het artikel. Je kunt hem per regel aanpassen, zonder of met btw: het andere veld rekent mee. Een korting in euro typ je inclusief btw.'} "Bestellen bij leverancier" staat automatisch aan voor maatwerk en als er te weinig in de showroom ligt.</p>
        <div class="totals">
          <div><span>Netto</span><span>${money(netto)}</span></div>
          <div><span>${esc(BTW[so.btw_regeling])}</span><span>${money(btw)}</span></div>
          <div class="strong"><span>Totaal</span><span>${money(totaal)}</span></div>
          ${so.aanbetaling_pct > 0 && so.aanbetaling_pct < 100 ? `<div><span>Waarvan aanbetaling ${num(so.aanbetaling_pct)}%</span><span>${money(aanbetaling)}</span></div>` : ''}
        </div>
      </div>
    </div>

    <div class="cols-2">
    <div class="card"><h2>Klant<span class="spacer"></span><button class="btn small" id="klantwissel"><i data-lucide="repeat"></i> Andere klant</button><button class="btn small" id="klantbewerk"><i data-lucide="pencil"></i> Wijzigen</button></h2>
      <dl class="kv">
        <dt>Naam</dt><dd><a href="#/klant/${so.klant_id}"><b>${esc(k.naam || '')}</b></a> <span class="muted small">· klantnr. ${k.nummer ?? ''}</span></dd>
        <dt>E-mail</dt><dd>${k.email ? `<a href="mailto:${esc(k.email)}">${esc(k.email)}</a>` : '<span class="muted">Niet ingevuld</span>'}</dd>
        <dt>Telefoon</dt><dd>${esc([k.telefoon, k.mobiel].filter(Boolean).join(' / ')) || '<span class="muted">Niet ingevuld</span>'}</dd>
        <dt>Adres</dt><dd>${esc([k.adres, k.postcode_plaats, k.land].filter(Boolean).join(', ')) || '<span class="muted">Niet ingevuld</span>'}</dd>
      </dl>
    </div>

    <div class="card"><h2>Tijdlijn</h2>
      ${tijdlijn.length ? `<ol class="tijdlijn">${tijdlijn.map((t) => `<li><span class="tl-ic"><i data-lucide="${t.icoon}"></i></span><span class="tl-d">${datum(t.d)}</span><span>${esc(t.tekst)}</span></li>`).join('')}</ol>` : '<p class="muted">Nog niets vastgelegd.</p>'}
      <p class="small muted" style="margin-top:12px">Datums worden automatisch ingevuld. Klopt er een niet, of wil je er een toevoegen? Pas hem aan bij Ordergegevens.</p>
    </div>
    </div>

    ${betalingen.some((b) => b.controleren) ? `<div class="bank-meld"><i data-lucide="landmark"></i><span><b>Automatisch geboekt vanaf het bankafschrift.</b> Kijk bij Betalingen van klant na of het bedrag bij deze order hoort en klik op Klopt. Hoort het er niet bij, verwijder de betaling dan.</span></div>` : ''}
    ${alleFacturen.length ? `<div class="card"><h2>Facturen</h2>
      ${facturen.filter((f) => f.orderbedrag != null && Math.abs(Number(f.orderbedrag) - totaal) > 0.009).map((f) => { const nieuw = f.soort === 'deel' ? r2((Number(f.pct) / 100) * totaal) : null;
        return `<div class="fact-afwijk"><i data-lucide="alert-triangle"></i>
        <span>Het orderbedrag is veranderd nadat factuur <b>${f.factuurnummer}</b> gemaakt is (toen ${money(f.orderbedrag)}, nu ${money(totaal)}).${nieuw != null ? ` De aanbetaling van ${num(f.pct)}% wordt dan <b>${money(nieuw)}</b> in plaats van ${money(f.bedrag)}.` : ''} Maak een nieuwe factuur; ${f.factuurnummer} blijft zichtbaar maar vervalt.</span>
        <button class="btn small primary" data-factvervang="${f.id}"><i data-lucide="file-plus-2"></i> Nieuwe factuur maken</button></div>`; }).join('')}
      <div class="table-wrap"><table class="list smal"><thead><tr><th>Factuur</th><th>Soort</th><th class="num">Bedrag</th><th class="num">Betaald</th><th class="num">Open</th><th></th></tr></thead><tbody>
      ${vervallen.map((f) => `<tr class="fact-vervallen"><td class="cel-datum"><b>${f.factuurnummer}</b><div class="small muted">${datum(f.datum)}</div></td><td>${f.soort === 'deel' ? `Aanbetaling ${num(f.pct)}%` : 'Factuur'}<div class="small"><span class="badge red">Vervallen</span> vervangen door ${f.vervangen_door}</div></td>
        <td class="num"><s>${money(f.soort === 'deel' ? f.bedrag : f.orderbedrag)}</s></td><td class="num">–</td><td class="num">–</td>
        <td class="cel-acties"><a class="btn small" href="${factLink(f)}" target="_blank"><i data-lucide="file-text"></i> Openen</a></td></tr>`).join('')}
      ${facturen.map((f) => `<tr><td class="cel-datum"><b>${f.factuurnummer}</b><div class="small muted">${datum(f.datum)}</div></td><td>${f.soort === 'deel' ? `Aanbetaling ${num(f.pct)}%` : deelFact.length ? 'Eindfactuur (rest)' : 'Factuur'}</td>
        <td class="num">${money(f.te)}</td><td class="num">${money(f.voldaan)}</td><td class="num">${f.te - f.voldaan > 0.005 ? `<b class="open-bedrag">${money(f.te - f.voldaan)}</b>` : '<span class="badge green">Betaald</span>'}</td>
        <td class="cel-acties"><a class="btn small" href="${factLink(f)}" target="_blank"><i data-lucide="file-text"></i> Openen</a></td></tr>`).join('')}
      </tbody></table></div>
      <p class="small muted" style="margin-top:10px">Alle facturen horen bij order ${so.verkoopnummer}${so.klant_referentie ? ` (referentie ${esc(so.klant_referentie)})` : ''}. Een betaling telt eerst voor de oudste factuur.</p></div>` : ''}
    <div class="card"><h2>Betalingen van klant<span class="spacer"></span>${geannuleerd ? '' : '<button class="btn small primary" data-klik="#betaling"><i data-lucide="plus"></i> Betaling</button>'}</h2>
      ${betalingen.length ? `<div class="table-wrap"><table class="list smal"><thead><tr><th>Datum en omschrijving</th><th>Soort</th><th>Hoe betaald</th><th class="num">Bedrag</th><th></th></tr></thead><tbody>
      ${betalingen.map((b) => `<tr class="${b.controleren ? 'bet-controle' : ''}"><td class="cel-oms" title="${esc(b.omschrijving || '')}">${datum(b.datum)}${b.omschrijving ? `<div class="small muted">${esc(b.omschrijving)}</div>` : ''}</td><td>${esc(b.soort)}</td><td>${betaalwijzeKeuze(b.id, b.betaalwijze)}</td><td class="num">${money(b.bedrag)}</td><td class="cel-acties bet-acties">${b.controleren ? `<button class="btn small paars" data-betok="${b.id}"><i data-lucide="check"></i> Klopt</button>` : ''}<button class="line-del" data-delbet="${b.id}" title="Betaling verwijderen" aria-label="Betaling verwijderen"><i data-lucide="trash-2"></i></button></td></tr>`).join('')}
      </tbody></table></div>` : '<p class="muted">Nog niets ontvangen.</p>'}
      <div class="totals" style="margin-top:12px">
        <div><span>Betaald</span><span>${money(betaald)}</span></div>
        <div class="strong"><span>Nog te voldoen</span><span>${money(totaal - betaald)}</span></div>
      </div>
    </div>

    <form class="card" id="kop"><h2>Ordergegevens</h2>
      ${formFields([
        { name: 'klant_referentie', label: 'Referentie klant' },
        { name: 'herkomst', label: 'Hoe is de klant bij ons gekomen?', type: 'select', options: herkomstOpties(so.herkomst), empty: 'Nog niet ingevuld', hint: 'Alleen intern, niet op de documenten' },
        { name: 'orderdatum', label: 'Orderdatum', type: 'date' },
        { name: 'taal', label: 'Taal documenten', type: 'select', options: { nl: 'Nederlands', en: 'Engels' } },
        { name: 'btw_regeling', label: 'Btw', type: 'select', options: BTW },
        { name: 'aanbetaling_pct', label: 'Aanbetaling (%)', type: 'number', hint: 'bv. 50 of 100; 0 = geen aanbetaling' },
        { name: 'levermethode', label: 'Levermethode', placeholder: 'bv. Afhalen / Bezorgen / Verzenden' },
        { name: 'betaalvoorwaarden', label: 'Betaalvoorwaarden (op document)', placeholder: 'bv. 50% bij bestelling, 50% na levering', full: true },
      ], so)}
      <h3 class="sub">Datums</h3>
      ${formFields([
        { name: 'offerte_datum', label: 'Offerte gemaakt', type: 'date' },
        { name: 'orderbev_datum', label: 'Order bevestigd', type: 'date' },
        { name: 'geleverd_op', label: 'Geleverd', type: 'date' },
        { name: 'factuur_datum', label: 'Factuur gemaakt', type: 'date' },
        { name: 'betaald_op', label: 'Afgerond / betaald gezet', type: 'date' },
      ], so)}
      <div class="g3">${formFields([
        { name: 'afleveradres', label: 'Afleveradres', type: 'textarea', narrow: true, hint: 'Alleen als het afwijkt van het klantadres' },
        { name: 'opmerking', label: 'Opmerking', type: 'textarea', narrow: true, hint: 'Komt op de documenten' },
        { name: 'notities_intern', label: 'Interne notities', type: 'textarea', narrow: true, hint: 'Ziet de klant niet' },
      ], so)}</div>
      <div class="btn-row" style="margin-top:16px"><button class="btn primary">Opslaan</button></div>
    </form>

    ${pos.length ? `<div class="card"><h2>Gekoppelde inkooporders</h2><table class="list"><tbody>
      ${pos.map((p) => `<tr class="click" onclick="location.hash='#/inkoop/${p.id}'"><td><b>${p.ordernummer}</b></td><td>${esc(p.leveranciers?.naam)}</td><td>${badge(PO_STATUS, p.status)}</td></tr>`).join('')}
    </tbody></table></div>` : ''}`;

  loadImages(c);
  // Hoeveel moet deze klant in totaal nog betalen (alle open orders)?
  if (so.klant_id) openstaandeOrders(so.klant_id).then((open) => {
    const el = $('#klant-open', c); if (!el) return;
    const som = open.reduce((x, r) => x + openBedrag(r), 0);
    const later = open.reduce((x, r) => x + nogNietGefact(r), 0);
    el.innerHTML = som > 0.005 ? `Klant moet in totaal nog <b class="open-bedrag">${money(som)}</b> betalen${later > 0.005 ? ` · ${money(later)} nog niet gefactureerd` : ''} (${open.length} open order${open.length === 1 ? '' : 's'}) ›`
      : later > 0.005 ? `Nog niets gefactureerd · ${money(later)} in lopende orders (${open.length} open order${open.length === 1 ? '' : 's'}) ›` : 'Klant heeft verder niets openstaan';
  }).catch(() => {});

  // ---- documenten ----
  const openDoc = async (soort) => {
    if (!regels.length) { toast('Voeg eerst regels toe', 'error'); return; }
    check(await sb.rpc('ken_nummer_toe', { p_order: so.id, p_soort: soort }));
    window.open(docLink(soort), '_blank');
    reload();
  };
  on(c, 'click', '[data-doc]', async (_e, b) => {
    const soort = b.dataset.doc;
    if (soort === 'factuur') {
      if (eindFact) { window.open(factLink(eindFact), '_blank'); return; }
      if (!await confirmBox(deelFact.length ? `Eindfactuur maken voor het resterende bedrag van ${money(totaal - deelSom)}? Er wordt een definitief factuurnummer toegekend; dat kan niet meer ongedaan gemaakt worden.`
        : 'Factuur maken? Er wordt een definitief factuurnummer toegekend; dat kan niet meer ongedaan gemaakt worden.', deelFact.length ? 'Eindfactuur maken' : 'Factuur maken')) return;
    }
    openDoc(soort);
  });
  $('#deelfactuur', c)?.addEventListener('click', async () => {
    if (deelFact.length) { window.open(factLink(deelFact[0]), '_blank'); return; }
    if (eindFact) return;
    if (!regels.length) { toast('Voeg eerst regels toe', 'error'); return; }
    if (!await confirmBox(`${so.orderbev_nummer ? '' : 'Let op: deze order heeft nog geen orderbevestiging. '}Factuur maken voor de aanbetaling van ${num(so.aanbetaling_pct)}% (${money(aanbetaling)})? Er wordt een definitief factuurnummer toegekend; dat kan niet meer ongedaan gemaakt worden.`, 'Factuur maken')) return;
    check(await sb.rpc('maak_factuur', { p_order: so.id, p_soort: 'deel', p_pct: Number(so.aanbetaling_pct) }));
    const f = check(await sb.from('verkoop_facturen').select('id').eq('verkooporder_id', so.id).eq('soort', 'deel').order('factuurnummer', { ascending: false }).limit(1));
    window.open(f[0] ? `#/doc/so/${so.id}/factuur?taal=${so.taal}&f=${f[0].id}` : docLink('factuur'), '_blank');
    reload();
  });
  $('#bevestig', c).onclick = async () => {
    if (so.orderbev_nummer) { window.open(docLink('orderbevestiging'), '_blank'); return; }
    if (!regels.length) { toast('Voeg eerst regels toe', 'error'); return; }
    const bestel = regels.filter((r) => r.bestellen && !r.inkoopregel_id);
    if (!await confirmBox(`Order bevestigen? Er wordt een orderbevestigingsnummer toegekend${bestel.length ? ` en er worden concept-inkooporders gemaakt voor ${bestel.length} te bestellen regel(s)` : ''}.`, 'Bevestigen')) return;
    check(await sb.rpc('ken_nummer_toe', { p_order: so.id, p_soort: 'orderbevestiging' }));
    if (bestel.length) {
      const n = check(await sb.rpc('maak_inkooporders_voor_verkoop', { p_order: so.id }));
      if (n) toast(`${n} concept-inkooporder(s) aangemaakt. Versturen kan na ontvangst van de aanbetaling.`, 'ok');
    }
    window.open(docLink('orderbevestiging'), '_blank');
    reload();
  };
  // ---- knop Inkooporder: kies welke regels je bij de leverancier bestelt en maak de inkooporder ----
  // factuur vervangen nadat het orderbedrag veranderde: nieuw factuurnummer, de oude vervalt
  on(c, 'click', '[data-factvervang]', async (e, b) => {
    const f = facturen.find((x) => String(x.id) === b.dataset.factvervang); if (!f) return;
    if (!await confirmBox(`Nieuwe factuur maken met het huidige orderbedrag? Factuur ${f.factuurnummer} blijft zichtbaar maar vervalt. Stuur de klant daarna de nieuwe factuur.`, 'Nieuwe factuur maken')) return;
    const n = check(await sb.rpc('vervang_factuur', { p_factuur: f.id }));
    toast(`Factuur ${n} gemaakt; ${f.factuurnummer} is vervallen`, 'ok');
    const nieuw = check(await sb.from('verkoop_facturen').select('id').eq('factuurnummer', n).single());
    window.open(factLink(nieuw), '_blank');
    reload();
  });
  // ---- Pakbon: tapijten kiezen, eventueel meteen leveren, en de pakbon openen ----
  $('#pakbon-knop', c)?.addEventListener('click', async () => {
    const kies = regels.filter((r) => r.artikelen && r.artikelen.soort !== 'dienst');
    const opPakbon = new Set(pakbonnen.flatMap((pb) => pb.regel_ids.map(String)));
    // voorselectie: vandaag geleverd en nog niet op een pakbon; anders alles wat nog niet geleverd is
    const vandaagGeleverd = kies.filter((r) => r.geleverd_op === vandaag() && !opPakbon.has(String(r.id)));
    const voor = new Set((vandaagGeleverd.length ? vandaagGeleverd : kies.filter((r) => !r.geleverd)).map((r) => r.id));
    if (ots.letop && voor.size) ots.open.forEach((r) => voor.add(r.id));   // ondertapijt hoort erbij: alvast aanvinken
    const regelHtml = (r) => {
      const a = r.artikelen; const foto = artFoto(a);
      const st = r.geleverd ? `<span class="badge green">Geleverd${r.geleverd_op ? ' ' + datum(r.geleverd_op) : ''}</span>` : '<span class="badge">Nog niet geleverd</span>';
      const al = pakbonnen.filter((pb) => pb.regel_ids.map(String).includes(String(r.id))).map((pb) => `pakbon ${pbNr(pb)}`).join(', ');
      const maatTxt = a.lengte_cm && a.breedte_cm ? `${Number(a.lengte_cm)} × ${Number(a.breedte_cm)} cm` : '';
      const oms = (r.omschrijving || '').trim();
      return `<label class="pb-keuze">
        <input type="checkbox" name="r${r.id}" ${voor.has(r.id) ? 'checked' : ''}>
        <span class="pb-foto">${foto ? `<img data-path="${esc(foto)}" alt="">` : '<i data-lucide="image-off"></i>'}</span>
        <span class="pb-tekst">
          <span class="pb-kop"><b>${esc(a.artikelnummer)}</b> ${esc(a.naam)}</span>
          ${oms && oms !== a.naam ? `<span class="pb-oms">${esc(oms)}</span>` : ''}
          <span class="pb-info">${[maatTxt, a.kleurcode && `kleur ${esc(a.kleurcode)}`, `${num(r.aantal)} st.`].filter(Boolean).join(' · ')}</span>
          <span class="pb-status">${st}${al ? `<span class="small muted">Staat al op ${esc(al)}</span>` : ''}</span>
        </span>
        <span class="pb-vink" aria-hidden="true"><i data-lucide="check"></i></span>
      </label>`;
    };
    const uit = await modal({
      title: 'Pakbon maken', submitLabel: 'Pakbon maken', wide: true,
      body: `${ots.letop ? `<div class="warnbox ot-warn"><i data-lucide="layers"></i> <span><b>Let op: bij deze order hoort ondertapijt.</b> ${ots.open.length ? 'Laat het aangevinkt als het meegaat.' : 'Geef het mee met het tapijt.'}</span></div>` : ''}<p class="small muted" style="margin-bottom:12px">Kies welke tapijten op de pakbon komen. De klant tekent de pakbon bij afgifte; zo is vastgelegd wat er is meegegeven.</p>
        <div class="pb-balk"><span class="small muted" id="pb-telling"></span><span class="spacer"></span><button type="button" class="btn small" id="pb-alles">Alles</button><button type="button" class="btn small" id="pb-niets">Niets</button></div>
        <div class="pb-lijst">${kies.map(regelHtml).join('')}</div>
        <div style="margin-top:18px">${formFields([
          { name: 'datum', label: 'Leverdatum', type: 'date', required: true },
          { name: 'levermethode', label: 'Levermethode', placeholder: 'bv. Afhalen / Bezorgen / Verzenden' },
          { name: 'opmerking', label: 'Opmerking op de pakbon', type: 'textarea', full: true, placeholder: 'optioneel, bv. "Tapijt 2 volgt in week 52"' },
          { name: 'met_prijzen', label: 'Prijzen op de pakbon zetten', type: 'checkbox', full: true },
          { name: 'leveren', label: 'Gekozen tapijten die nog niet geleverd zijn meteen als geleverd markeren (gaan van de voorraad af)', type: 'checkbox', full: true },
        ], { datum: vandaag(), levermethode: so.levermethode || '', met_prijzen: false, leveren: true })}</div>`,
      onOpen: (form) => {
        loadImages(form); if (window.lucide) window.lucide.createIcons();
        const tel = () => { const n = kies.filter((r) => form.elements[`r${r.id}`]?.checked).length; form.querySelector('#pb-telling').textContent = `${n} van ${kies.length} gekozen`; };
        form.addEventListener('change', tel); tel();
        const zet = (aan) => { kies.forEach((r) => { form.elements[`r${r.id}`].checked = aan; }); tel(); };
        form.querySelector('#pb-alles').onclick = () => zet(true); form.querySelector('#pb-niets').onclick = () => zet(false);
      },
      onSubmit: (v, form) => {
        const ids = kies.filter((r) => form.elements[`r${r.id}`]?.checked).map((r) => r.id);
        if (!ids.length) { toast('Kies minstens één tapijt', 'error'); return false; }
        return { ...v, ids };
      },
    });
    if (!uit) return;
    if (ots.letop && uit.ids.some((id) => !ots.ot.some((o) => o.id === id))) {   // er gaat tapijt mee: is het ondertapijt erbij?
      const allesMee = ots.open.length && ots.open.every((o) => uit.ids.includes(o.id));
      const k = allesMee ? 'mee' : await vraagOndertapijt(ots); if (!k) return;
      if (k === 'mee') { ots.open.forEach((o) => { if (!uit.ids.includes(o.id)) uit.ids.push(o.id); }); await zetOtKlaar(so.id); }
    }
    if (uit.leveren) {
      const nog = kies.filter((r) => uit.ids.includes(r.id) && !r.geleverd);
      for (const r of nog) check(await sb.rpc('lever_verkoopregel', { p_regel: r.id }));
    }
    const volg = (pakbonnen.reduce((m, pb) => Math.max(m, pb.volgnummer), 0)) + 1;
    const pb = check(await sb.from('pakbonnen').insert({ verkooporder_id: so.id, volgnummer: volg, datum: uit.datum || vandaag(), levermethode: uit.levermethode || null,
      regel_ids: uit.ids, met_prijzen: !!uit.met_prijzen, opmerking: uit.opmerking || null }).select('id').single());
    toast(`Pakbon ${so.verkoopnummer}-${volg} gemaakt`, 'ok');
    window.open(`#/doc/so/${so.id}/pakbon?taal=${so.taal || 'nl'}&p=${pb.id}`, '_blank');
    reload();
  });
  $('#po-knop', c)?.addEventListener('click', async () => {
    const kan = regels.filter((r) => r.artikelen && r.artikelen.soort !== 'dienst' && !r.inkoopregel_id && !r.geleverd);
    if (!kan.length) {
      if (pos.length === 1) { location.hash = `#/inkoop/${pos[0].id}`; return; }
      toast(pos.length ? 'Alle regels staan al op een inkooporder. Je vindt ze onderaan bij Gekoppelde inkooporders.' : 'Er zijn geen artikelen op deze order om te bestellen', pos.length ? 'ok' : 'error'); return;
    }
    const gemarkeerd = kan.some((r) => r.bestellen);
    const gekozen = await modal({
      title: 'Inkooporder maken', submitLabel: 'Inkooporder maken',
      body: `<p class="small muted" style="margin-bottom:12px">Kies wat je bij de leverancier bestelt. Per leverancier komt er één concept-inkooporder; die kun je daarna nakijken en versturen. De naam van de klant staat er niet op, alleen jullie eigen referentie.</p>
        ${kan.map((r) => { const lev = r.artikelen.leveranciers?.naam; return `<label class="check po-keuze"><input type="checkbox" name="r${r.id}" ${lev && (r.bestellen || !gemarkeerd) ? 'checked' : ''} ${lev ? '' : 'disabled'}>
          <span><b>${esc(r.artikelen.artikelnummer)}</b> ${esc(r.artikelen.naam)} · ${num(r.aantal)} st.<span class="small muted">${lev ? esc(lev) : 'Geen leverancier bij dit artikel: vul die eerst in bij het artikel'}</span></span></label>`; }).join('')}`,
      onSubmit: (_v, form) => { const ids = kan.filter((r) => form.elements[`r${r.id}`]?.checked).map((r) => r.id); if (!ids.length) { toast('Kies minstens één regel', 'error'); return false; } return ids; },
    });
    if (!gekozen) return;
    const uit = kan.filter((r) => !gekozen.includes(r.id) && r.bestellen).map((r) => r.id);
    check(await sb.from('verkooporder_regels').update({ bestellen: true }).in('id', gekozen));
    if (uit.length) check(await sb.from('verkooporder_regels').update({ bestellen: false }).in('id', uit));
    const n = check(await sb.rpc('maak_inkooporders_voor_verkoop', { p_order: so.id }));
    if (!n) { toast('Er is geen inkooporder gemaakt', 'error'); reload(); return; }
    const nieuw = check(await sb.from('inkooporders').select('id, ordernummer').eq('verkooporder_id', so.id).order('id', { ascending: false }).limit(n));
    toast(n === 1 ? `Inkooporder ${nieuw[0]?.ordernummer ?? ''} gemaakt. Kijk hem na en verstuur hem naar de leverancier.` : `${n} inkooporders gemaakt (één per leverancier). Je vindt ze onderaan bij Gekoppelde inkooporders.`, 'ok');
    if (n === 1 && nieuw[0]) location.hash = `#/inkoop/${nieuw[0].id}`; else reload();
  });
  $('#maakpo', c)?.addEventListener('click', async () => {
    const n = check(await sb.rpc('maak_inkooporders_voor_verkoop', { p_order: so.id }));
    toast(n ? `${n} concept-inkooporder(s) aangemaakt` : 'Geen inkooporders aangemaakt (leverancier ontbreekt?)', n ? 'ok' : 'error');
    reload();
  });
  $('#lever', c).onclick = async () => {
    const tekort = regels.filter((r) => !r.geleverd && r.artikelen && r.artikelen.soort !== 'dienst' && Number(vmap.get(r.artikel_id)?.voorraad_totaal || 0) < r.aantal);
    const msg = tekort.length
      ? `Let op: voor ${tekort.length} regel(s) is er niet genoeg voorraad (is de inkooporder al ontvangen?). Toch leveren? De voorraad wordt dan negatief.`
      : nGeleverd ? `De overige ${fysiekeRegels.length - nGeleverd} tapijt(en) ook als geleverd markeren? Ze worden van de voorraad afgeboekt.` : 'Order als geleverd markeren? De artikelen worden van de voorraad afgeboekt.';
    if (ots.letop) {   // ondertapijt hoort erbij en is nog niet klaargezet: eerst vragen
      const k = await vraagOndertapijt(ots, msg); if (!k) return;
      if (k === 'later' && ots.open.length) {   // alles leveren behalve het ondertapijt
        for (const r of regels.filter((x) => !x.geleverd && x.artikelen && x.artikelen.soort !== 'dienst' && !isOndertapijt(x))) check(await sb.rpc('lever_verkoopregel', { p_regel: r.id }));
        toast('Geleverd zonder ondertapijt. De melding blijft staan tot het ondertapijt mee is.', 'ok'); reload(); return;
      }
      if (k === 'mee') await zetOtKlaar(so.id);
    } else if (!await confirmBox(msg, 'Leveren')) return;
    check(await sb.rpc('lever_verkooporder', { p_order: so.id }));
    check(await sb.from('verkooporders').update({ geleverd_op: vandaag() }).eq('id', so.id).is('geleverd_op', null));
    toast('Geleverd, voorraad bijgewerkt', 'ok'); reload();
  };
  // Per tapijt leveren (deellevering) en een levering ongedaan maken
  on(c, 'click', '[data-leverregel]', async (e, b) => {
    const r = regels.find((x) => String(x.id) === b.dataset.leverregel); if (!r) return;
    const vr = vmap.get(r.artikel_id); const tekort = Number(vr?.voorraad_totaal || 0) < r.aantal;
    const naam = `${r.artikelen.artikelnummer} ${r.artikelen.naam}`;
    if (ots.letop && !isOndertapijt(r)) {   // er hoort ondertapijt bij: vragen of het meegaat
      const k = await vraagOndertapijt(ots, tekort ? `${naam} staat niet (genoeg) op voorraad; de voorraad wordt dan negatief.` : `${naam} wordt van de voorraad afgeboekt.`); if (!k) return;
      check(await sb.rpc('lever_verkoopregel', { p_regel: r.id }));
      if (k === 'mee') { for (const o of ots.open) check(await sb.rpc('lever_verkoopregel', { p_regel: o.id })); await zetOtKlaar(so.id); }
      toast(k === 'mee' ? 'Geleverd, met ondertapijt' : 'Geleverd. De melding voor het ondertapijt blijft staan.', 'ok'); reload(); return;
    }
    if (!await confirmBox(tekort ? `${naam} staat niet (genoeg) op voorraad. Is de inkooporder al ontvangen? Toch als geleverd markeren? De voorraad wordt dan negatief.`
      : `${naam} als geleverd aan de klant markeren? Het tapijt wordt van de voorraad afgeboekt.`, 'Leveren')) return;
    check(await sb.rpc('lever_verkoopregel', { p_regel: r.id }));
    const rest = fysiekeRegels.filter((x) => !x.geleverd && x.id !== r.id).length;
    toast(rest ? `Geleverd. Nog ${rest} tapijt${rest === 1 ? '' : 'en'} te leveren.` : 'Geleverd. Alle tapijten van deze order zijn nu geleverd.', 'ok'); reload();
  });
  on(c, 'click', '[data-terugregel]', async (e, b) => {
    const r = regels.find((x) => String(x.id) === b.dataset.terugregel); if (!r) return;
    if (!await confirmBox(`Levering van ${r.artikelen.artikelnummer} ${r.artikelen.naam} ongedaan maken? Het tapijt komt weer op de voorraad.`, 'Ongedaan maken')) return;
    check(await sb.rpc('lever_verkoopregel_terug', { p_regel: r.id }));
    toast('Levering ongedaan gemaakt', 'ok'); reload();
  });
  // Ondertapijt: bevestigen dat het klaarstaat, terugdraaien, of handmatig aanzetten
  $('#ot-ok', c)?.addEventListener('click', async () => { await zetOtKlaar(so.id); toast('Genoteerd: ondertapijt staat klaar', 'ok'); reload(); });
  $('#ot-terug', c)?.addEventListener('click', async () => { await zetOtKlaar(so.id, false); reload(); });
  $('#ot-mee', c)?.addEventListener('change', async (e) => {
    check(await sb.from('verkooporders').update({ ondertapijt_mee: e.target.checked }).eq('id', so.id));
    toast(e.target.checked ? 'Ondertapijt staat nu op deze order' : 'Ondertapijt van deze order gehaald', 'ok'); reload();
  });
  // Artikel in een zijpaneel bekijken en aanpassen
  on(c, 'click', '[data-artpop]', (e, b) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return; // nieuw tabblad mag gewoon
    e.preventDefault();
    openArtikelPopup(b.dataset.artpop, { naSluiten: reload });
  });
  $('#vk-terug', c)?.addEventListener('click', () => { try { sessionStorage.setItem('vk-herstel', '1'); } catch { /* geen opslag */ } });
  $('#betaald', c)?.addEventListener('click', async () => {
    if (betaald < totaal && !await confirmBox(`Er is ${money(betaald)} van ${money(totaal)} ontvangen. Toch als betaald markeren?`, 'Markeren')) return;
    check(await sb.from('verkooporders').update({ status: 'betaald' }).eq('id', so.id)); reload();
  });
  $('#annuleer', c)?.addEventListener('click', async () => {
    if (!await confirmBox('Verkooporder annuleren?', 'Annuleren')) return;
    check(await sb.from('verkooporders').update({ status: 'geannuleerd' }).eq('id', so.id)); reload();
  });
  $('#del', c)?.addEventListener('click', async () => {
    const extra = [betalingen.length ? `${betalingen.length} geboekte betaling(en)` : '', so.factuurnummer ? `factuur ${so.factuurnummer}` : ''].filter(Boolean).join(' en ');
    const vraag = geannuleerd
      ? `Deze geannuleerde order definitief verwijderen?${extra ? ` Ook ${extra} verdwijnt daarmee.` : ''} Dit kan niet ongedaan worden gemaakt.`
      : 'Deze concept-verkooporder verwijderen?';
    if (!await confirmBox(vraag, 'Verwijderen')) return;
    check(await sb.from('verkooporders').delete().eq('id', so.id)); location.hash = '#/verkoop';
  });

  // ---- betaling ----
  $('#betaling', c).onclick = async () => {
    const ok = await modal({
      title: 'Betaling van klant',
      body: formFields([
        { name: 'datum', label: 'Datum ontvangen', type: 'date', default: vandaag() },
        { name: 'soort', label: 'Soort', type: 'select', options: { aanbetaling: 'Aanbetaling', restbetaling: 'Restbetaling', overig: 'Overig' }, default: betaald ? 'restbetaling' : 'aanbetaling' },
        { name: 'bedrag', label: 'Bedrag (€)', type: 'number', step: '0.01', required: true, default: (betaald ? totaal - betaald : aanbetaling).toFixed(2) },
        { name: 'betaalwijze', label: 'Hoe betaald', type: 'select', options: BETAALWIJZEN, default: 'bank' },
        { name: 'omschrijving', label: 'Omschrijving' },
      ]),
      onSubmit: async (v) => { check(await sb.from('verkoop_betalingen').insert({ ...v, verkooporder_id: so.id })); },
    });
    if (ok) {
      toast(pos.some((p) => p.status === 'concept') ? 'Betaling vastgelegd. De concept-inkooporder kan nu verstuurd worden.' : 'Betaling vastgelegd', 'ok');
      reload();
    }
  };
  on(c, 'change', '[data-bw]', async (_e, el) => { check(await sb.from('verkoop_betalingen').update({ betaalwijze: el.value || null }).eq('id', el.dataset.bw)); toast('Opgeslagen', 'ok'); });
  on(c, 'click', '[data-betok]', async (_e, el) => {
    const b = betalingen.find((x) => x.id === Number(el.dataset.betok));
    check(await sb.from('verkoop_betalingen').update({ controleren: false }).eq('id', b.id));
    if (b.bank_regel_id) await sb.from('bank_regels').update({ koppel_tekst: `${so.orderbev_nummer ? `Order ${so.orderbev_nummer}` : 'Verkooporder'} · ${k.naam || ''}` }).eq('id', b.bank_regel_id);
    toast('Nagekeken', 'ok'); reload();
  });
  on(c, 'click', '[data-delbet]', async (_e, b) => {
    if (!await confirmBox('Betaling verwijderen?', 'Verwijderen')) return;
    check(await sb.from('verkoop_betalingen').delete().eq('id', b.dataset.delbet)); reload();
  });

  // ---- knoppen die een stap uit de voortgang starten ----
  c.addEventListener('click', (e) => { const b = e.target.closest('[data-klik]'); if (b) $(b.dataset.klik, c)?.click(); });

  // ---- andere klant kiezen (bestaand of nieuw intypen) ----
  $('#klantwissel', c).onclick = async () => {
    const actief = klanten;
    const ok = await modal({
      title: 'Andere klant voor deze order',
      body: klantKiezerHtml(actief, so.klant_id),
      submitLabel: 'Klant wijzigen',
      onOpen: klantKiezerInit,
      onSubmit: async (v, form) => { const nk = await klantKiezerWaarde(v, form, actief); check(await sb.from('verkooporders').update({ klant_id: nk.id }).eq('id', so.id)); },
    });
    if (ok) { toast('Klant gewijzigd', 'ok'); reload(); }
  };

  // ---- klantgegevens direct op de order aanpassen ----
  $('#klantbewerk', c).onclick = async () => {
    const ok = await modal({
      title: 'Klantgegevens wijzigen',
      body: formFields([
        { name: 'naam', label: 'Naam *', required: true, full: true },
        { name: 'email', label: 'E-mailadres', type: 'email' },
        { name: 'telefoon', label: 'Telefoonnummer' },
        { name: 'adres', label: 'Adres' },
        { name: 'postcode_plaats', label: 'Postcode en plaats' },
        { name: 'land', label: 'Land' },
        { name: 'btw_nummer', label: 'Btw-nummer' },
      ], so.klanten) + '<p class="small muted" style="margin-top:8px">Je past hiermee de klant zelf aan; de wijziging geldt ook voor zijn andere orders.</p>',
      onSubmit: async (v) => { check(await sb.from('klanten').update(v).eq('id', so.klant_id)); },
    });
    if (ok) { toast('Klantgegevens opgeslagen', 'ok'); reload(); }
  };

  // ---- kop ----
  $('#kop', c).onsubmit = async (e) => {
    e.preventDefault();
    const v = readForm(e.target);
    v.aanbetaling_pct = v.aanbetaling_pct ?? 0;
    v.herkomst = v.herkomst || null;
    check(await sb.from('verkooporders').update(v).eq('id', so.id));
    toast('Opgeslagen', 'ok'); reload();
  };
  bewaakFormulier($('#kop', c), c);

  // ---- regels ----
  artikelKiezer($('#zoek', c), async (a) => {
    const v = check(await sb.from('v_voorraad').select('in_showroom').eq('artikel_id', a.id).maybeSingle());
    const bestellen = a.soort === 'maatwerk' || ((a.soort === 'voorraad') && Number(v?.in_showroom || 0) < 1);
    const prijsExcl = a.verkoopprijs ? (incl ? Number(a.verkoopprijs) : Math.round(Number(a.verkoopprijs)) / 1.21) : 0;
    check(await sb.from('verkooporder_regels').insert({
      verkooporder_id: so.id, artikel_id: a.id, omschrijving: [a.naam, a.omschrijving].filter(Boolean).join('\n'),
      aantal: 1, prijs: prijsExcl, bestellen, volgorde: regels.length,
    }));
    if (bestellen) toast(a.soort === 'maatwerk' ? 'Maatwerk: wordt besteld bij de leverancier' : 'Niet op voorraad in showroom: "Bestellen" staat aan');
    reload();
  });
  $('#vrij', c).onclick = async () => {
    check(await sb.from('verkooporder_regels').insert({ verkooporder_id: so.id, omschrijving: '', aantal: 1, prijs: 0, volgorde: regels.length }));
    reload();
  };
  on(c, 'change', '[data-regel] [data-f]', async (_e, el) => {
    const rid = el.closest('[data-regel]').dataset.regel;
    const f = el.dataset.f;
    let val = el.type === 'checkbox' ? el.checked : el.value;
    if (['aantal', 'prijs', 'korting_pct'].includes(f)) val = Number(val);
    if (f === 'prijs' && !metBtw) val = Math.round(val);   // klantprijs: op hele euro's afronden
    check(await sb.from('verkooporder_regels').update({ [f]: val }).eq('id', rid));
    if (f !== 'omschrijving') reload(); else toast('Opgeslagen', 'ok');
  });
  // Prijs inclusief btw intypen: het systeem rekent zelf terug naar de prijs zonder btw
  on(c, 'change', '[data-regel] [data-prijsincl]', async (_e, el) => {
    const v = Number(el.value); if (!(v >= 0)) return;
    // afronden op hele euro's (2499,10 wordt 2499); zonder btw precies opslaan, zodat er geen cent bij komt
    check(await sb.from('verkooporder_regels').update({ prijs: Math.round(v) / 1.21 }).eq('id', el.closest('[data-regel]').dataset.regel)); reload();
  });
  // Korting: één veld, in procenten of in euro's
  on(c, 'change', '[data-regel] [data-korting], [data-regel] [data-kortingsoort]', async (_e, el) => {
    const regel = el.closest('[data-regel]');
    const w = Math.max(0, Number($('[data-korting]', regel).value) || 0);
    const eur = $('[data-kortingsoort]', regel).value === 'eur';
    if (el.matches('[data-kortingsoort]') && !w) return; // alleen % of € gekozen, nog geen bedrag: niets op te slaan
    if (!eur && w > 100) { toast('Een korting in procenten kan niet hoger zijn dan 100', 'error'); return; }
    // een korting in euro's typ je inclusief btw (zoals de klant hem ziet); opgeslagen wordt het bedrag zonder btw
    check(await sb.from('verkooporder_regels').update({ korting_pct: eur ? 0 : w, korting_bedrag: eur ? (metBtw ? w / 1.21 : w) : 0 }).eq('id', regel.dataset.regel));
    reload();
  });
  on(c, 'click', '[data-delregel]', async (_e, b) => {
    if (!await confirmBox('Regel verwijderen?', 'Verwijderen')) return;
    check(await sb.from('verkooporder_regels').delete().eq('id', b.dataset.delregel)); reload();
  });
}
