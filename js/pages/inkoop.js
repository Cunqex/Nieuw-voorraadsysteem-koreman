import {
  sb, check, esc, money, num, datum, $, on, toast, modal, confirmBox, formFields, readForm,
  PO_STATUS, badge, artikelPicker, artikelKiezer, loadImages, setTitle, withTotals, vandaag, isImage, refresh, klantOpt, levOpt, comboHtml, alles, klantKiezerHtml, klantKiezerInit, klantKiezerWaarde , bewaakFormulier, kleurenTekst, artFoto, BETAALWIJZEN, betaalwijzeKeuze , zoekterm } from '../ui.js?v=20261229161220';
import { metRegels, ikKaart, prodMeldingen, prodMeldingenHtml } from '../orderkaart.js?v=20261229161220';
import { otMeldingen, otTekst, zetOtKlaar } from '../ondertapijt.js?v=20261229161220';
import { orderIdsViaRegels, leesMaat } from '../zoeken.js?v=20261229161220';
import { openArtikelPopup } from './artikelen.js?v=20261229161220';

// =============================== LIJST ===============================
export async function renderList(c, _p, query) {
  setTitle('Inkooporders');
  const levs = check(await sb.from('leveranciers').select('id, naam, nummer, land, valuta').order('naam'));
  c.innerHTML = `
    <div class="page-head"><h1>Inkooporders</h1><span class="spacer"></span>
      <button class="btn primary" id="nieuw"><i data-lucide="plus"></i> Nieuwe inkooporder</button></div>
    <div class="toolbar">
      <input type="hidden" id="q" data-globaal="Zoek in inkooporders: PO-nummer, artikel, maat (bv. 240x170), leverancier of referentie…" value="${esc(zoekterm())}">
      <select id="status"><option value="open">Alle open</option><option value="" ${query.q ? 'selected' : ''}>Alles</option>
        ${Object.entries(PO_STATUS).map(([k, [l]]) => `<option value="${k}" ${query.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      ${comboHtml({ name: 'lev', id: 'lev', options: levs.map(levOpt), empty: 'Alle leveranciers' })}
    </div>
    <div id="prod-meld"></div>
    <div id="tbl"></div>`;
  prodMeldingen().then((l) => { const el = $('#prod-meld', c); if (el) { el.innerHTML = prodMeldingenHtml(l); window.lucide?.createIcons(); } });

  let lijstRows = [], toon = 24;
  const teken = async () => {
    const rows = lijstRows.slice(0, toon);
    await Promise.all([withTotals(rows.filter((r) => !r._t), 'v_inkooporder_totalen', 'inkooporder_id'), metRegels(rows, 'inkooporder_regels', 'inkooporder_id')]);
    $('#tbl', c).innerHTML = rows.length ? `<p class="ord-samen">${lijstRows.length} inkooporder${lijstRows.length === 1 ? '' : 's'}</p>
      <div class="art-grid ord-grid">${rows.map(ikKaart).join('')}</div>
      ${lijstRows.length > toon ? `<button type="button" class="db-meer" id="meer">Toon meer (nog ${lijstRows.length - toon})</button>` : ''}`
      : '<div class="card"><p class="empty">Geen inkooporders gevonden.</p></div>';
    loadImages($('#tbl', c));
    const m = $('#meer', c); if (m) m.onclick = () => { toon += 24; teken(); };
  };
  const load = async () => {
    const st = $('#status', c).value;
    const s = $('#q', c).value.trim().replace(/[%,()"*\\]/g, '');
    // zoeken: PO-nummer, referentie, leverancier, en ook de artikelen en omschrijvingen op de regels
    let treffers = null;
    if (s) {
      const zonderNul = s.replace(/^0+(?=\d)/, '');
      const [arts, regs, levs] = await Promise.all([
        sb.from('artikelen').select('id').or(`artikelnummer.eq.${s},artikelnummer.eq.${zonderNul},artikelnummer.eq.0${zonderNul},naam.ilike.*${s}*`).limit(300),
        sb.from('inkooporder_regels').select('inkooporder_id').ilike('omschrijving', `%${s}%`).limit(500),
        sb.from('leveranciers').select('id').ilike('naam', `%${s}%`).limit(50),
      ]);
      const artIds = (arts.data || []).map((a) => a.id);
      const viaArt = artIds.length ? ((await sb.from('inkooporder_regels').select('inkooporder_id').in('artikel_id', artIds.slice(0, 300)).limit(500)).data || []) : [];
      const viaMaat = leesMaat(s) ? [...(await orderIdsViaRegels(s)).ik].map((id) => ({ inkooporder_id: id })) : [];   // maat, bv. 240x170
      const poIds = [...new Set([...(regs.data || []), ...viaArt, ...viaMaat].map((r) => r.inkooporder_id))].slice(0, 400);
      treffers = [/^\d+$/.test(s) ? `ordernummer.eq.${Number(s)}` : '', `referentie.ilike.*${s}*`,
        poIds.length ? `id.in.(${poIds.join(',')})` : '', (levs.data || []).length ? `leverancier_id.in.(${levs.data.map((l) => l.id).join(',')})` : ''].filter(Boolean).join(',');
    }
    const rows = await alles(() => {
      let q = sb.from('inkooporders').select('id, ordernummer, status, orderdatum, leverdatum, productie_verwacht_op, productie_klaar_op, voor_wie, referentie, valuta, leveranciers(naam), klanten(naam), verkooporders(id, orderbev_nummer, offertenummer, klanten(naam))').order('orderdatum', { ascending: false }).order('ordernummer', { ascending: false });
      if (st === 'open') q = q.not('status', 'in', '(ontvangen,geannuleerd)'); else if (st) q = q.eq('status', st);
      if ($('#lev input', c).value) q = q.eq('leverancier_id', $('#lev input', c).value);
      if (treffers) q = q.or(treffers);
      return q;
    });
    lijstRows = rows; toon = 24;
    await teken();
  };
  const nieuw = async () => {
    const klanten = check(await sb.from('klanten').select('id, naam, nummer, postcode_plaats').eq('actief', true).order('naam'));
    const id = await modal({
      title: 'Nieuwe inkooporder',
      body: formFields([
        { name: 'leverancier_id', label: 'Leverancier *', type: 'combo', required: true, placeholder: 'Kies…', options: levs.map(levOpt), default: query.leverancier },
        { name: 'voor_wie', label: 'Voor wie?', type: 'select', options: { voorraad: 'Eigen voorraad', klant: 'In opdracht van klant / architect' } },
        { name: 'klant_id', label: 'Klant / architect (intern, niet op PO)', type: 'combo', empty: '– geen –', options: klanten.map(klantOpt) },
        { name: 'referentie', label: 'Referentie op PO (bv. projectcode)', hint: 'De leverancier ziet alleen deze referentie, nooit de klantnaam' },
      ]),
      submitLabel: 'Aanmaken',
      onOpen: (form) => klantVeld(form),
      onSubmit: async (v) => {
        if (v.voor_wie !== 'klant') v.klant_id = null;
        const lev = levs.find((l) => String(l.id) === v.leverancier_id);
        const inst = check(await sb.from('instellingen').select('afleveradres_inkoop').eq('id', 1).single());
        return check(await sb.from('inkooporders').insert({
          ...v, leverancier_id: Number(v.leverancier_id), klant_id: v.klant_id ? Number(v.klant_id) : null,
          valuta: lev.valuta, afleveradres: inst.afleveradres_inkoop,
        }).select('id').single()).id;
      },
    });
    if (id) location.hash = '#/inkoop/' + id;
  };
  $('#nieuw', c).onclick = nieuw;
  let t; $('#q', c).addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 250); });
  ['#status', '#lev'].forEach((s) => $(s, c).addEventListener('change', load));
  await load();
  if (query.nieuw) { history.replaceState(null, '', '#/inkoop'); nieuw(); }
}

const LP_URL = 'https://cunqex.github.io/koreman-leveranciersportaal/';
const STAPPEN = ['concept', 'verstuurd', 'bevestigd', 'in_productie', 'verzonden', 'ontvangen'];

// Toon het klantveld alleen als de order in opdracht van een klant is
function klantVeld(form) {
  const veld = form.querySelector('[name=klant_id]')?.closest('.field');
  if (!veld) return;
  const sync = () => { veld.style.display = form.voor_wie.value === 'klant' ? '' : 'none'; };
  form.voor_wie.addEventListener('change', sync);
  sync();
}

// =============================== DETAIL ===============================
export async function renderDetail(c, [id]) {
  const reload = refresh;
  const po = check(await sb.from('inkooporders').select('*, leveranciers(*), klanten(id, naam), verkooporders(id, orderbev_nummer, offertenummer, klant_id)').eq('id', id).single());
  setTitle(`Inkooporder ${po.ordernummer}`);
  const [levs, klanten, regels, betalingen, kosten, updates] = await Promise.all([
    sb.from('leveranciers').select('id, naam, nummer, land, valuta').order('naam'),
    sb.from('klanten').select('id, naam, nummer, postcode_plaats').order('naam'),
    sb.from('inkooporder_regels').select('*, artikelen(id, artikelnummer, naam, design_id, foto_pad, designs(hoofdfoto_pad, design_code_lev))').eq('inkooporder_id', id).order('volgorde').order('id'),
    sb.from('inkoop_betalingen').select('*').eq('inkooporder_id', id).order('datum'),
    sb.from('inkoop_kosten').select('*').eq('inkooporder_id', id).order('datum'),
    sb.from('inkooporder_updates').select('*').eq('inkooporder_id', id).order('datum', { ascending: false }).order('id', { ascending: false }),
  ]).then((r) => r.map(check));

  // leveranciersportaal: heeft deze leverancier een login, is dit concept doorgezet, en welke CAD's zijn er geüpload
  const stil = (q) => q.then((r) => (r.error ? null : r.data));
  const [lpAccounts, lpDoor, lpCads, lpGeenCad] = await Promise.all([
    stil(sb.from('lp_accounts').select('id, naam').eq('leverancier_id', po.leverancier_id).eq('actief', true)),
    stil(sb.from('lp_doorgezet').select('*').eq('inkooporder_id', id)),
    regels.length ? stil(sb.from('lp_fotos').select('*').eq('soort', 'cad').in('inkoopregel_id', regels.map((r) => r.id)).order('op', { ascending: false })) : [],
    regels.length ? stil(sb.from('lp_geen_cad').select('inkoopregel_id').in('inkoopregel_id', regels.map((r) => r.id))) : [],
  ]);
  const geenCad = lpGeenCad === null ? null : new Set(lpGeenCad.map((g) => g.inkoopregel_id));   // null = keuze nog niet in de database
  const lpKan = lpDoor !== null && (lpAccounts || []).length > 0;   // lpDoor null = koppeling nog niet in de database
  const doorgezet = (lpDoor || [])[0];
  const cads = lpCads || [];
  const CAD_STATUS = { pending: ['Wacht op jouw goedkeuring', 'orange'], approved: ['Goedgekeurd', 'green'], rejected: ['Afgekeurd', 'red'] };

  // beschikbare foto's per design
  const designIds = [...new Set(regels.map((r) => r.artikelen?.design_id).filter(Boolean))];
  const files = designIds.length ? check(await sb.from('design_bestanden').select('design_id, pad, bestandsnaam, soort').in('design_id', designIds)) : [];
  // foto van de regel; niets gekozen → foto van het artikel of het design; '' = bewust geen foto
  const regelFoto = (r) => (r.foto_pad === '' ? '' : r.foto_pad || artFoto(r.artikelen) || '');
  const fotoOpties = (r) => {
    const opts = [];
    if (r.artikelen?.foto_pad) opts.push([r.artikelen.foto_pad, 'Foto artikel']);
    if (r.artikelen?.designs?.hoofdfoto_pad && r.artikelen.designs.hoofdfoto_pad !== r.artikelen.foto_pad) opts.push([r.artikelen.designs.hoofdfoto_pad, 'Foto design']);
    files.filter((f) => f.design_id === r.artikelen?.design_id && isImage(f.pad) && !opts.some((o) => o[0] === f.pad)).forEach((f) => opts.push([f.pad, `${f.soort}: ${f.bestandsnaam}`]));
    if (r.foto_pad && !opts.some((o) => o[0] === r.foto_pad)) opts.push([r.foto_pad, 'Huidige foto']);
    return opts;
  };

  // aanbetaling gekoppelde verkooporder
  let aanbetaald = null;
  if (po.verkooporder_id) {
    const b = check(await sb.from('verkoop_betalingen').select('bedrag').eq('verkooporder_id', po.verkooporder_id));
    aanbetaald = b.reduce((s, x) => s + Number(x.bedrag), 0);
  }
  const cur = po.valuta;
  const totaal = regels.reduce((s, r) => s + r.aantal * r.prijs, 0);
  const betaald = betalingen.reduce((s, b) => s + Number(b.bedrag), 0);
  const betaaldEur = betalingen.reduce((s, b) => s + Number(b.bedrag_eur), 0);

  // ---- tijdlijn: wat is wanneer gebeurd ----
  const ontvangen = (await sb.from('inkooporder_mails').select('*').eq('inkooporder_id', po.id).order('ontvangen_op', { ascending: false })).data || [];
  const mails = (await sb.from('mail_log').select('document, aan, onderwerp, door, verstuurd_op').eq('inkooporder_id', po.id).order('verstuurd_op')).data || [];
  const tijdlijn = [];
  const gebeurd = (d, tekst, icoon = 'circle') => { if (d) tijdlijn.push({ d: String(d).slice(0, 10), tekst, icoon }); };
  gebeurd(po.aangemaakt_op, po.bron === 'ione' ? 'Overgenomen uit IOne' : 'Inkooporder aangemaakt', 'plus');
  gebeurd(po.verstuurd_op, 'Besteld: verstuurd naar leverancier', 'send');
  gebeurd(po.bevestigd_op, 'Bevestigd door leverancier', 'check');
  let loopBet = 0; let volBet = false;
  [...betalingen].sort((x, y) => String(x.datum).localeCompare(String(y.datum))).forEach((b) => {
    loopBet += Number(b.bedrag);
    gebeurd(b.datum, `Betaald aan leverancier: ${money(b.bedrag, po.valuta)}`, 'banknote');
    if (!volBet && totaal > 0 && loopBet >= totaal - 0.005) { volBet = true; gebeurd(b.datum, 'Volledig betaald', 'badge-check'); }
  });
  const dag10 = (d) => (d ? String(d).slice(0, 10) : '');
  const prodVerwacht = dag10(po.productie_verwacht_op);   // wanneer het volgens de leverancier klaar is
  const prodKlaar = dag10(po.productie_klaar_op);         // wanneer het echt klaar gemeld is
  const dagenTot = (d) => Math.round((new Date(d + 'T00:00:00') - new Date(vandaag() + 'T00:00:00')) / 86400000);
  if (prodVerwacht && !prodKlaar) gebeurd(prodVerwacht, 'Verwacht klaar uit productie', 'hourglass');
  gebeurd(prodKlaar, 'Klaar uit productie', 'factory');
  gebeurd(po.verzonden_op, 'Verzonden door leverancier', 'truck');
  updates.forEach((u) => gebeurd(u.datum, u.tekst, u.soort === 'productie' ? 'timer' : 'message-square'));
  gebeurd(po.ontvangen_op, 'Alles ontvangen', 'package-check');
  mails.forEach((m) => gebeurd(m.verstuurd_op, `${m.document} gemaild naar ${m.aan}`, 'mail'));
  tijdlijn.sort((x, y) => x.d.localeCompare(y.d));
  const kostenEur = kosten.reduce((s, k) => s + Number(k.bedrag_eur), 0);
  const stapDatum = (k) => ({
    verstuurd: datum(dag10(po.verstuurd_op)), bevestigd: datum(po.bevestigd_op),
    in_productie: prodKlaar ? `klaar ${datum(prodKlaar)}` : prodVerwacht ? `verwacht ${datum(prodVerwacht)}` : '',
    verzonden: datum(po.verzonden_op), ontvangen: datum(po.ontvangen_op),
  })[k] || '';
  // productie: hoe staat het ervoor
  const prodNog = prodVerwacht && !prodKlaar ? dagenTot(prodVerwacht) : null;
  const prodTekst = prodKlaar ? `Klaar gemeld op ${datum(prodKlaar)}`
    : !prodVerwacht ? 'Nog geen productietijd vastgelegd.'
    : prodNog > 1 ? `Verwacht klaar op ${datum(prodVerwacht)}: nog ${prodNog} dagen` : prodNog === 1 ? `Verwacht klaar op ${datum(prodVerwacht)}: morgen`
    : prodNog === 0 ? 'Hoort vandaag klaar te zijn' : `Had op ${datum(prodVerwacht)} klaar moeten zijn: ${-prodNog} ${prodNog === -1 ? 'dag' : 'dagen'} over tijd`;
  const prodKleur = prodKlaar ? 'upd-ok' : prodNog === null ? 'muted' : prodNog < 0 ? 'upd-laat' : prodNog <= 7 ? 'upd-wacht' : 'muted';
  const isConcept = po.status === 'concept';
  const geenAanbetaling = po.verkooporder_id && !aanbetaald;

  c.innerHTML = `
    <div class="page-head"><a class="btn small" href="#/inkoop"><i data-lucide="arrow-left"></i> Inkooporders</a>
      <h1>Inkooporder ${po.ordernummer}</h1>${badge(PO_STATUS, po.status)}<span class="spacer"></span>
      ${po.verkooporder_id ? `<a class="btn" href="#/verkoop/${po.verkooporder_id}"><i data-lucide="receipt"></i> Verkooporder ${po.verkooporders?.orderbev_nummer || po.verkooporders?.offertenummer || ''}</a>`
        : po.status !== 'geannuleerd' ? '<button class="btn" id="maakso"><i data-lucide="file-plus"></i> Verkooporder maken</button>' : ''}
      <a class="btn" href="#/doc/po/${po.id}" target="_blank"><i data-lucide="file-text"></i> Document / PDF</a>
      ${po.status === 'concept' && lpKan && !doorgezet ? '<button class="btn" id="lp-door" title="De leverancier ziet deze conceptorder in het portaal en kan de CAD uploaden. De order is daarmee nog niet geplaatst."><i data-lucide="share-2"></i> Doorzetten naar leveranciersportaal</button>' : ''}
      <button class="btn primary" id="mail"><i data-lucide="send"></i> Mailen naar leverancier</button>
    </div>
    <div id="ot-po"></div>
    ${doorgezet && po.status === 'concept' ? `<div class="help">Doorgezet naar het <a href="${LP_URL}" target="_blank" rel="noopener">leveranciersportaal</a> op ${datum(doorgezet.op)}. ${esc(po.leveranciers?.naam || 'De leverancier')} ziet deze order als <b>nog niet geplaatst</b> en kan per regel de CAD uploaden. Een CAD is niet verplicht: je kunt de order altijd zoals gewoon op Verstuurd zetten. <button class="btn small" id="lp-terug" style="margin-left:8px">Terughalen uit portaal</button>
      ${geenCad ? `<div class="lp-cadnodig"><b>CAD nodig van de leverancier?</b> Vink uit als je voor een regel geen CAD nodig hebt of hem zelf al hebt.
        ${regels.map((r) => `<label><input type="checkbox" data-cadnodig="${r.id}" ${geenCad.has(r.id) ? '' : 'checked'}> ${esc(r.artikelen?.naam || (r.omschrijving || '').split('\n')[0] || 'Regel')}${cads.some((f) => f.inkoopregel_id === r.id) ? ' <span class="small">(CAD geüpload)</span>' : ''}</label>`).join('')}</div>` : ''}</div>` : ''}
    ${cads.length ? `<div class="card"><h2>CAD's van de leverancier<span class="spacer"></span><a class="btn small" href="${LP_URL}" target="_blank" rel="noopener"><i data-lucide="external-link"></i> Open portaal</a></h2>
      <div class="lp-cads">${cads.map((f) => { const r = regels.find((x) => x.id === f.inkoopregel_id); const [lbl, kleur] = CAD_STATUS[f.cad_status] || CAD_STATUS.pending; return `<div class="lp-cad">
        <img data-path="${esc(f.pad)}" alt="CAD" data-lpcad-open="${esc(f.pad)}" title="Klik om groot te openen">
        <div class="lp-cad-info"><b>${esc(r?.artikelen?.naam || (r?.omschrijving || '').split('\n')[0] || 'Regel')}</b>
          <span class="small muted">Geüpload ${datum(f.op)}${f.bijschrift ? ' · ' + esc(f.bijschrift) : ''}</span>
          <span><span class="badge ${kleur}">${lbl}</span></span>
          ${f.cad_opmerking ? `<span class="small">Jouw opmerking: ${esc(f.cad_opmerking)}</span>` : ''}
          <span class="btn-row">${f.cad_status !== 'approved' ? `<button class="btn small primary" data-cadok="${f.id}" data-regel="${f.inkoopregel_id}"><i data-lucide="check"></i> Goedkeuren</button>` : ''}
            ${f.cad_status !== 'rejected' ? `<button class="btn small" data-cadnee="${f.id}" data-regel="${f.inkoopregel_id}">Afkeuren</button>` : ''}</span>
        </div></div>`; }).join('')}</div>
      <p class="small muted" style="margin-top:12px">De leverancier ziet je goedkeuring of afkeuring (met je opmerking) direct in het portaal.</p></div>` : ''}
    ${geenAanbetaling ? `<div class="warnbox">Deze inkooporder hoort bij <a href="#/verkoop/${po.verkooporder_id}">verkooporder ${po.verkooporders?.orderbev_nummer || ''}</a>, maar daar is <b>nog geen aanbetaling</b> ontvangen. Verstuur pas na ontvangst van de aanbetaling.</div>` : ''}
    ${po.verkooporder_id && aanbetaald ? `<div class="help">Gekoppeld aan <a href="#/verkoop/${po.verkooporder_id}">verkooporder ${po.verkooporders?.orderbev_nummer || ''}</a> · aanbetaling ontvangen: ${money(aanbetaald)}</div>` : ''}

    <div class="card"><h2>Status<span class="spacer"></span>
        ${po.status !== 'geannuleerd' ? '<button class="btn small danger" data-status="geannuleerd">Annuleren</button>' : '<span class="badge red">Geannuleerd</span>'}
        ${isConcept && !betalingen.length ? '<button class="btn small danger" id="del"><i data-lucide="trash-2"></i> Verwijderen</button>' : ''}</h2>
      <div class="stepper">${STAPPEN.map((k, i) => { const nu = STAPPEN.indexOf(po.status); const cls = nu < 0 ? 'todo' : i < nu ? 'done' : i === nu ? 'cur' : 'todo';
        return `<button class="stp ${cls}" data-status="${k}" title="Zet status op: ${PO_STATUS[k][0]}"><span class="stp-dot">${cls === 'done' ? '<i data-lucide="check"></i>' : i + 1}</span><span class="stp-lbl">${PO_STATUS[k][0]}</span>${stapDatum(k) ? `<span class="stp-sub">${stapDatum(k)}</span>` : ''}</button>`; }).join('')}</div>
      <p class="small muted" style="margin-top:12px">Klik op een stap om de status te wijzigen. De datum wordt vastgelegd in de tijdlijn.</p>
    </div>

    <div class="card"><h2>Regels</h2>
      <div class="lines">
      ${regels.length ? regels.map((r) => { const opts = fotoOpties(r); const rest = r.aantal - r.aantal_ontvangen; return `<div class="line" data-regel="${r.id}">
        <div class="line-foto">${regelFoto(r) ? `<img data-path="${esc(regelFoto(r))}" alt="" ${r.artikelen ? `data-artpop="${r.artikelen.id}" title="Artikel bekijken en aanpassen"` : ''}>` : '<span class="line-nofoto"><i data-lucide="image-off"></i></span>'}
          ${opts.length ? `<select data-f="foto_pad" title="Foto op de inkooporder"><option value="">Geen foto</option>${opts.map(([p, l]) => `<option value="${esc(p)}" ${p === regelFoto(r) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>` : ''}</div>
        <div class="line-main">
          <div class="line-kop">${r.artikelen ? `<a href="#/artikel/${r.artikelen.id}" class="line-nr" data-artpop="${r.artikelen.id}" title="Artikel bekijken en aanpassen">${r.artikelen.artikelnummer}</a><span class="line-naam" data-artpop="${r.artikelen.id}">${esc(r.artikelen.naam)}</span>${r.artikelen.designs?.design_code_lev ? `<span class="badge blue">Design ${esc(r.artikelen.designs.design_code_lev)}</span>` : ''}` : '<span class="line-naam muted">Vrije regel</span>'}</div>
          <label class="line-lbl">Omschrijving op de inkooporder (Engels)<textarea data-f="omschrijving" rows="2">${esc(r.omschrijving || '')}</textarea></label>
          ${r.notitie ? `<p class="line-notitie" title="Interne notitie, staat niet op de inkooporder"><i data-lucide="sticky-note"></i> ${esc(r.notitie)}</p>` : ''}
        </div>
        <div class="line-nums">
          <label class="line-lbl">Aantal<input type="number" step="any" data-f="aantal" value="${r.aantal}"></label>
          <label class="line-lbl">Prijs (${cur})<input type="number" step="0.01" data-f="prijs" value="${r.prijs}"></label>
          <div class="line-lbl">Totaal<b class="line-tot">${money(r.aantal * r.prijs, cur)}</b></div>
        </div>
        <div class="line-side">
          ${rest <= 0 ? '<span class="badge green">Ontvangen</span>' : r.aantal_ontvangen > 0 ? `<span class="badge orange">${num(r.aantal_ontvangen)} van ${num(r.aantal)} ontvangen</span>` : '<span class="badge">Nog niet ontvangen</span>'}
          ${rest > 0 && po.status !== 'geannuleerd' ? `<button class="btn small ok-soft" data-ontvang="${r.id}" data-rest="${rest}"><i data-lucide="package-check"></i> Ontvangst boeken</button>` : ''}
          ${r.aantal_ontvangen > 0 ? '' : `<button class="line-del" data-delregel="${r.id}" title="Regel verwijderen" aria-label="Regel verwijderen"><i data-lucide="trash-2"></i></button>`}
        </div></div>`; }).join('') : '<p class="empty">Nog geen regels. Zoek hieronder een artikel om toe te voegen.</p>'}
      </div>
      <div class="add-line">
        <div class="search"><i data-lucide="search"></i><input id="zoek" placeholder="Artikel toevoegen: klik om te zoeken en te kiezen…" autocomplete="off"></div>
        <button class="btn" id="vrij"><i data-lucide="plus"></i> Vrije regel</button>
      </div>
      <div class="totals"><div class="strong"><span>Totaal</span><span>${money(totaal, cur)}</span></div></div>
    </div>

    <div class="cols-2">
    <div class="card"><h2>Betalingen aan leverancier<span class="spacer"></span><button class="btn small primary" id="betaling"><i data-lucide="plus"></i> Betaling</button></h2>
      ${betalingen.length ? `<div class="table-wrap"><table class="list smal"><thead><tr><th>Datum en omschrijving</th><th>Hoe betaald</th><th class="num">Bedrag (${cur})</th>${cur === 'USD' ? '<th class="num">Afgeschreven (€)</th><th class="num">Koers</th>' : ''}<th></th></tr></thead><tbody>
      ${betalingen.map((b) => `<tr><td class="cel-oms" title="${esc(b.omschrijving || '')}">${datum(b.datum)}${b.omschrijving ? `<div class="small muted">${esc(b.omschrijving)}</div>` : ''}</td><td>${betaalwijzeKeuze(b.id, b.betaalwijze)}</td><td class="num">${money(b.bedrag, cur)}</td>
        ${cur === 'USD' ? `<td class="num">${money(b.bedrag_eur)}</td><td class="num">${(b.bedrag_eur / b.bedrag).toFixed(4)}</td>` : ''}
        <td class="cel-acties"><button class="btn small danger" data-delbet="${b.id}" title="Betaling verwijderen" aria-label="Betaling verwijderen"><i data-lucide="trash-2"></i></button></td></tr>`).join('')}
      </tbody></table></div>` : '<p class="muted">Nog niets betaald.</p>'}
      <div class="kv" style="margin-top:12px">
        <div><span>Ordertotaal</span><b>${money(totaal, cur)}</b></div>
        <div><span>Betaald</span><b>${money(betaald, cur)}${cur === 'USD' ? ` (= ${money(betaaldEur)})` : ''}</b></div>
        <div><span>Nog te betalen</span><b>${money(totaal - betaald, cur)}</b></div>
      </div>
      ${cur === 'USD' ? '<p class="small muted">De voorraadwaarde wordt berekend met het werkelijk afgeschreven eurobedrag.</p>' : ''}
    </div>

    <div class="card"><h2>Bijkomende kosten (vracht, invoerrechten…)<span class="spacer"></span><button class="btn small" id="kost"><i data-lucide="plus"></i> Kosten</button></h2>
      <p class="small muted">Alleen ter registratie – telt <b>niet</b> mee in de voorraadwaarde.</p>
      ${kosten.length ? `<div class="table-wrap"><table class="list smal"><thead><tr><th>Datum en omschrijving</th><th>Soort</th><th class="num">Bedrag (€)</th><th></th></tr></thead><tbody>
      ${kosten.map((k) => `<tr><td class="cel-oms" title="${esc(k.omschrijving || '')}">${datum(k.datum)}${k.omschrijving ? `<div class="small muted">${esc(k.omschrijving)}</div>` : ''}</td><td>${esc(k.soort)}</td><td class="num">${money(k.bedrag_eur)}</td><td class="cel-acties"><button class="btn small danger" data-delkost="${k.id}" title="Kosten verwijderen" aria-label="Kosten verwijderen"><i data-lucide="trash-2"></i></button></td></tr>`).join('')}
      </tbody></table></div>` : ''}
      ${kosten.length ? `<div class="totals"><div class="strong"><span>Totaal kosten</span><span>${money(kostenEur)}</span></div></div>` : ''}
    </div>
    </div>

    <div class="card" id="upd-kaart"><h2>Verloop van de bestelling</h2>
      <p class="small muted" style="margin-bottom:12px">Wanneer is er besteld, bevestigd, verzonden en ontvangen, en wanneer is het klaar uit de productie. Alleen voor intern gebruik; dit staat niet op de PO.</p>
      <div class="verloop">
        <label class="upd-veld"><span><i data-lucide="send"></i> Besteld bij leverancier</span><input type="date" data-veld="verstuurd_op" data-lbl="Besteldatum" value="${esc(dag10(po.verstuurd_op))}"></label>
        <label class="upd-veld"><span><i data-lucide="check"></i> Bevestigd door leverancier</span><input type="date" data-veld="bevestigd_op" data-lbl="Bevestigd op" value="${esc(dag10(po.bevestigd_op))}"></label>
        <label class="upd-veld"><span><i data-lucide="truck"></i> Verzonden door leverancier</span><input type="date" data-veld="verzonden_op" data-lbl="Verzenddatum" value="${esc(dag10(po.verzonden_op))}"></label>
        <label class="upd-veld"><span><i data-lucide="package-check"></i> Ontvangen</span><input type="date" data-veld="ontvangen_op" data-lbl="Ontvangen op" value="${esc(dag10(po.ontvangen_op))}"></label>
      </div>

      <div class="prod-blok">
        <div class="prod-kop">
          <div class="prod-titel"><span class="kb-l"><i data-lucide="factory"></i> Productie</span><b class="${prodKleur}">${esc(prodTekst)}</b></div>
          <span class="spacer"></span>
          ${prodKlaar ? '<button type="button" class="btn small" id="prod-nietklaar">Toch nog niet klaar</button>' : `
          <button type="button" class="btn" id="prod-status" title="Zet een mail klaar met de inkooporder en foto's als bijlage"><i data-lucide="mail"></i> Status opvragen</button>
          <button type="button" class="btn primary" id="prod-klaar"><i data-lucide="check"></i> Het is klaar</button>`}
        </div>
        ${prodKlaar ? '' : `
        <div class="prod-rij">
          <label class="prod-datum"><span>Verwacht klaar op</span><input type="date" id="prod-verwacht" value="${esc(prodVerwacht)}" aria-label="Verwacht klaar op"></label>
          <details class="prod-reken"><summary>Uitrekenen met een aantal dagen</summary>
            <form id="prod-tijd" class="prod-rij">
              <span>Klaar over</span>
              <input type="number" name="dagen" min="0" step="1" required aria-label="Aantal dagen" placeholder="30" style="width:76px">
              <span>dagen vanaf</span>
              <input type="date" name="vanaf" value="${vandaag()}" required aria-label="Gerekend vanaf">
              <button class="btn small">Overnemen</button>
            </form>
          </details>
          <span class="small muted prod-hint">Je krijgt een week van tevoren een melding.</span>
        </div>`}
      </div>

      <h3 class="upd-h3">Updates</h3>
      <form id="upd-nieuw" class="upd-nieuw">
        <input type="date" name="datum" value="${vandaag()}" aria-label="Datum van de update" required>
        <input name="tekst" placeholder="Nieuwe update, bv. Wordt deze week gewassen, of Trackingnummer 123" aria-label="Update" autocomplete="off" required>
        <button class="btn"><i data-lucide="plus"></i> Update toevoegen</button>
      </form>
      ${updates.length ? `<table class="list" style="margin-top:12px"><tbody>${updates.map((u) => `<tr><td class="muted" style="white-space:nowrap;width:1%">${datum(u.datum)}</td><td>${esc(u.tekst)}</td>
        <td style="width:1%"><button class="btn small danger" data-delupd="${u.id}" aria-label="Update verwijderen" title="Verwijderen"><i data-lucide="trash-2"></i></button></td></tr>`).join('')}</tbody></table>` : '<p class="small muted" style="margin-top:12px">Nog geen updates.</p>'}
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:18px"><h3 class="upd-h3" style="margin:0">Mails met de leverancier</h3><span class="spacer"></span>
        <button type="button" class="btn" id="mails-ophalen"><i data-lucide="refresh-cw"></i> Updates ophalen</button></div>
      ${(() => { const alle = [...ontvangen.map((m) => ({ d: m.ontvangen_op, in: true, m })), ...mails.map((m) => ({ d: m.verstuurd_op, in: false, m }))].sort((x, y) => String(y.d).localeCompare(String(x.d)));
        return alle.length ? `<table class="list" style="margin-top:8px"><tbody>${alle.map((x) => x.in
          ? `<tr><td class="muted" style="white-space:nowrap;width:1%">${datum(x.d)}</td><td><span class="badge ${x.m.over_deze_po ? 'green' : ''}">${x.m.over_deze_po ? 'Ontvangen · over deze bestelling' : 'Ontvangen'}</span> <b>${esc(x.m.onderwerp || '(geen onderwerp)')}</b>
              <div class="small muted">van ${esc(x.m.van || '')}</div>${x.m.voorbeeld ? `<div class="small" style="margin-top:3px">${esc(x.m.voorbeeld)}${x.m.voorbeeld.length >= 250 ? '…' : ''}</div>` : ''}</td>
              <td style="width:1%;white-space:nowrap">${x.m.link ? `<a class="btn small" href="${esc(x.m.link)}" target="_blank" rel="noopener">Openen in Outlook</a>` : ''}</td></tr>`
          : `<tr><td class="muted" style="white-space:nowrap;width:1%">${datum(x.d)}</td><td><span class="badge blue">Verstuurd</span> <b>${esc(x.m.onderwerp || x.m.document)}</b><div class="small muted">aan ${esc(x.m.aan)}${x.m.door ? ` · door ${esc(x.m.door)}` : ''}</div></td><td></td></tr>`).join('')}</tbody></table>`
          : '<p class="small muted" style="margin-top:8px">Nog geen mails. Klik op Updates ophalen om het postvak te doorzoeken op mails van deze leverancier.</p>'; })()}
      <p class="small muted" style="margin-top:8px">Updates ophalen zoekt in het postvak naar mails van het e-mailadres van deze leverancier, vanaf de besteldatum. Mails waarin het PO-nummer of jullie referentie staat, zijn groen gemarkeerd.</p>
    </div>

    <div class="card"><h2>Tijdlijn</h2>
      ${tijdlijn.length ? `<ol class="tijdlijn">${tijdlijn.map((t) => `<li><span class="tl-ic"><i data-lucide="${t.icoon}"></i></span><span class="tl-d">${datum(t.d)}</span><span>${esc(t.tekst)}</span></li>`).join('')}</ol>` : '<p class="muted">Nog niets vastgelegd.</p>'}
      <p class="small muted" style="margin-top:12px">Datums worden automatisch ingevuld als je de status wijzigt. Aanpassen kan hierboven bij Verloop van de bestelling.</p>
    </div>

    <form class="card" id="kop"><h2>Gegevens</h2>
      ${formFields([
        { name: 'leverancier_id', label: 'Leverancier', type: 'combo', options: levs.map(levOpt) },
        { name: 'orderdatum', label: 'Orderdatum', type: 'date' },
        { name: 'leverdatum', label: 'Leverdatum (op PO, Engels)' },
        { name: 'voor_wie', label: 'Voor wie?', type: 'select', options: { voorraad: 'Eigen voorraad', klant: 'In opdracht van klant / architect' } },
        { name: 'klant_id', label: 'Klant / architect (alleen intern)', type: 'combo', empty: '– geen –', options: klanten.map(klantOpt) },
        { name: 'referentie', label: 'Referentie (staat op PO)', hint: 'Leverancier ziet nooit de klantnaam' },
        { name: 'valuta', label: 'Valuta', type: 'select', options: { EUR: 'Euro (€)', USD: 'Dollar ($)' } },
        ...(cur === 'USD' ? [{ name: 'koers_schatting', label: 'Schattingskoers (€ per $1)', type: 'number', step: '0.000001', hint: 'Alleen voor voorraadwaarde tot er betaald is' }] : []),
        { name: 'afleveradres', label: 'Afleveradres (op PO)', type: 'textarea' },
        { name: 'opmerking_lev', label: 'Opmerking voor leverancier (op PO, Engels)', type: 'textarea' },
        { name: 'notities_intern', label: 'Interne notities (niet op PO)', type: 'textarea' },
      ], po)}
      <div class="btn-row" style="margin-top:12px"><button class="btn primary">Opslaan</button>
        ${cur === 'USD' ? '<button class="btn" type="button" id="ecb">ECB-dagkoers ophalen</button>' : ''}</div>
    </form>`;
  loadImages(c);
  klantVeld($('#kop', c));

  // ---- kop opslaan ----
  $('#kop', c).onsubmit = async (e) => {
    e.preventDefault();
    const v = readForm(e.target);
    v.leverancier_id = Number(v.leverancier_id);
    v.klant_id = v.voor_wie === 'klant' && v.klant_id ? Number(v.klant_id) : null;
    check(await sb.from('inkooporders').update(v).eq('id', po.id));
    toast('Opgeslagen', 'ok'); reload();
  };
  bewaakFormulier($('#kop', c), c);
  $('#ecb', c)?.addEventListener('click', async () => {
    try {
      const r = await fetch('https://api.frankfurter.app/latest?from=USD&to=EUR').then((x) => x.json());
      $('#kop', c).koers_schatting.value = r.rates.EUR;
      toast(`ECB-koers ${r.date}: €${r.rates.EUR} per $1 – klik Opslaan`);
    } catch { toast('Koers ophalen mislukt', 'error'); }
  });

  // ---- verloop, productie en updates ----
  const zetPo = async (velden, melding) => { check(await sb.from('inkooporders').update(velden).eq('id', po.id)); if (melding) toast(melding, 'ok'); };
  const logboek = (tekst, soort = 'productie') => sb.from('inkooporder_updates').insert({ inkooporder_id: po.id, datum: vandaag(), tekst, soort }).then(check);
  on(c, 'change', '#upd-kaart [data-veld]', async (_e, el) => {
    await zetPo({ [el.dataset.veld]: el.value || null }, el.value ? `${el.dataset.lbl} opgeslagen` : `${el.dataset.lbl} leeggemaakt`); reload();
  });
  // nieuwe verwachting vastleggen; elke wijziging komt in de tijdlijn
  const zetVerwacht = async (nieuw, hoe) => {
    if (nieuw === prodVerwacht) return;
    await zetPo({ productie_verwacht_op: nieuw || null });
    if (!nieuw) await logboek(`Verwachte datum klaar uit productie weggehaald (was ${datum(prodVerwacht)})`);
    else await logboek(`${prodVerwacht ? 'Productietijd aangepast' : 'Productietijd vastgelegd'}${hoe ? `: ${hoe}` : ''}. Verwacht klaar op ${datum(nieuw)}${prodVerwacht ? ` (was ${datum(prodVerwacht)})` : ''}`);
    toast(nieuw ? `Verwacht klaar op ${datum(nieuw)}` : 'Verwachting weggehaald', 'ok'); reload();
  };
  $('#prod-tijd', c)?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = readForm(e.target); const n = Math.round(Number(v.dagen));
    if (!(n >= 0) || !v.vanaf) return;
    const d = new Date(v.vanaf + 'T12:00:00'); d.setDate(d.getDate() + n);
    e.target.reset();
    await zetVerwacht(d.toISOString().slice(0, 10), `${n} ${n === 1 ? 'dag' : 'dagen'} vanaf ${datum(v.vanaf)}`);
  });
  $('#prod-verwacht', c)?.addEventListener('change', (e) => zetVerwacht(e.target.value, ''));
  $('#mails-ophalen', c)?.addEventListener('click', async (e) => {
    const knop = e.currentTarget; const oud = knop.innerHTML; knop.disabled = true; knop.textContent = 'Postvak doorzoeken…';
    const klaar = () => { knop.disabled = false; knop.innerHTML = oud; window.lucide?.createIcons?.(); };
    const { data: r, error } = await sb.functions.invoke('mail-versturen', { body: { actie: 'ophalen', inkooporder_id: po.id } }).catch((err) => ({ error: err }));
    if (error || !r) { klaar(); toast('De mailfunctie is niet bereikbaar', 'error'); return; }
    if (r.fout === 'niet_ingesteld') { klaar(); toast('Mailen is nog niet ingesteld. Kijk bij Instellingen onder E-mail versturen.', 'error'); return; }
    if (r.fout === 'geen_adres') { klaar(); toast('Bij deze leverancier is geen e-mailadres ingevuld. Vul dat in bij Leveranciers.', 'error'); return; }
    if (r.fout === 'geen_leesrecht') { klaar(); toast('Het systeem mag de mailbox nog niet lezen. In Microsoft moet eerst de toestemming Mail.Read worden aangezet.', 'error'); return; }
    if (r.fout) { klaar(); toast(r.fout, 'error'); return; }
    const al = new Set(ontvangen.map((m) => m.bericht_id)); const nieuw = (r.mails || []).filter((m) => !al.has(m.bericht_id));
    if (r.mails?.length) check(await sb.from('inkooporder_mails').upsert(r.mails.map((m) => ({ ...m, inkooporder_id: po.id })), { onConflict: 'inkooporder_id,bericht_id' }));
    toast(nieuw.length ? `${nieuw.length} nieuwe mail${nieuw.length === 1 ? '' : 's'} van de leverancier gevonden` : r.mails?.length ? 'Geen nieuwe mails sinds de vorige keer' : 'Geen mails van deze leverancier gevonden sinds de besteldatum', nieuw.length ? 'ok' : undefined);
    reload();
  });
  $('#prod-status', c)?.addEventListener('click', () => { window.open(`#/doc/po/${po.id}?mail=status`, '_blank'); });
  $('#prod-klaar', c)?.addEventListener('click', async () => {
    await zetPo({ productie_klaar_op: vandaag(), ...(['verstuurd', 'bevestigd'].includes(po.status) ? { status: 'in_productie' } : {}) }, 'Klaar uit productie vastgelegd'); reload();
  });
  $('#prod-nietklaar', c)?.addEventListener('click', async () => { await zetPo({ productie_klaar_op: null }, 'Teruggezet: nog niet klaar'); reload(); });
  $('#upd-nieuw', c).onsubmit = async (e) => {
    e.preventDefault();
    const v = readForm(e.target); const tekst = String(v.tekst || '').trim();
    if (!tekst) return;
    check(await sb.from('inkooporder_updates').insert({ inkooporder_id: po.id, datum: v.datum || vandaag(), tekst, soort: 'notitie' }));
    e.target.reset();   // leeg vóór het verversen, anders blijft de tekst in het veld staan
    toast('Update toegevoegd', 'ok'); reload();
  };
  on(c, 'click', '[data-delupd]', async (_e, b) => {
    if (!await confirmBox('Deze update verwijderen?', 'Verwijderen')) return;
    check(await sb.from('inkooporder_updates').delete().eq('id', b.dataset.delupd)); reload();
  });

  // ---- leveranciersportaal: doorzetten en CAD's beoordelen ----
  $('#lp-door', c)?.addEventListener('click', async () => {
    if (!regels.length) return toast('Voeg eerst een regel toe aan de inkooporder', 'error');
    if (!await confirmBox(`Conceptorder ${po.ordernummer} doorzetten naar het leveranciersportaal? ${po.leveranciers?.naam || 'De leverancier'} ziet de regels (met prijs) en kan de CAD uploaden. Daarna kun je per regel aangeven of je een CAD nodig hebt. De order is daarmee nog niet geplaatst.`, 'Doorzetten')) return;
    check(await sb.from('lp_doorgezet').insert({ inkooporder_id: po.id }));
    await logboek('Doorgezet naar het leveranciersportaal', 'notitie');
    toast('Doorgezet naar het leveranciersportaal', 'ok'); reload();
  });
  $('#lp-terug', c)?.addEventListener('click', async () => {
    if (!await confirmBox('Deze conceptorder terughalen uit het leveranciersportaal? De leverancier ziet hem dan niet meer. Geüploade CAD\'s blijven bewaard.', 'Terughalen')) return;
    check(await sb.from('lp_doorgezet').delete().eq('inkooporder_id', po.id));
    await logboek('Teruggehaald uit het leveranciersportaal', 'notitie');
    toast('Teruggehaald uit het portaal', 'ok'); reload();
  });
  on(c, 'change', '[data-cadnodig]', async (_e, b) => {
    const regelId = Number(b.dataset.cadnodig);
    check(b.checked ? await sb.from('lp_geen_cad').delete().eq('inkoopregel_id', regelId) : await sb.from('lp_geen_cad').upsert({ inkoopregel_id: regelId }));
    toast(b.checked ? 'Leverancier ziet: CAD gevraagd' : 'Leverancier ziet: geen CAD nodig', 'ok');
  });
  const beoordeelCad = async (b, approve) => {
    let note;
    if (!approve) { note = prompt('Wat moet er anders? (Engels, de leverancier leest dit in het portaal)'); if (note === null) return; }
    check(await sb.rpc('lp_cad', { p_token: '', p_actie: 'reviewCad', p: { itemId: b.dataset.regel, photoId: approve ? b.dataset.cadok : b.dataset.cadnee, approve, note: note || undefined } }));
    toast(approve ? 'CAD goedgekeurd' : 'CAD afgekeurd', 'ok'); reload();
  };
  on(c, 'click', '[data-cadok]', (_e, b) => beoordeelCad(b, true));
  on(c, 'click', '[data-cadnee]', (_e, b) => beoordeelCad(b, false));
  on(c, 'click', '[data-lpcad-open]', (_e, b) => { if (b.src) window.open(b.src, '_blank', 'noopener'); });

  // ---- status ----
  const zetStatus = async (status) => {
    if (status === 'verstuurd' && geenAanbetaling && !await confirmBox('Er is nog geen aanbetaling ontvangen op de gekoppelde verkooporder. Toch als verstuurd markeren?', 'Toch versturen')) return;
    const upd = { status };
    if (status === 'verstuurd' && !po.verstuurd_op) upd.verstuurd_op = new Date().toISOString();
    check(await sb.from('inkooporders').update(upd).eq('id', po.id));
    toast('Status bijgewerkt', 'ok'); reload();
  };
  on(c, 'click', '[data-status]', (_e, b) => zetStatus(b.dataset.status));
  $('#del', c)?.addEventListener('click', async () => {
    if (!await confirmBox(`Inkooporder ${po.ordernummer} verwijderen?`, 'Verwijderen')) return;
    check(await sb.from('verkooporder_regels').update({ inkoopregel_id: null }).in('inkoopregel_id', regels.map((r) => r.id).concat([0])));
    check(await sb.from('inkooporders').delete().eq('id', po.id));
    location.hash = '#/inkoop';
  });

  // ---- verkooporder maken vanuit deze inkooporder ----
  $('#maakso', c)?.addEventListener('click', async () => {
    if (!regels.length) { toast('Voeg eerst regels toe aan de inkooporder', 'error'); return; }
    const actief = check(await sb.from('klanten').select('id, naam, nummer, postcode_plaats').eq('actief', true).order('naam'));
    const soId = await modal({
      title: 'Verkooporder maken van deze inkooporder',
      body: `<p>De ${regels.length} regel${regels.length === 1 ? '' : 's'} worden overgenomen op een nieuwe verkooporder en aan deze inkooporder gekoppeld.
        De verkoopprijs komt van het artikel; je kunt hem daarna aanpassen.</p>` + klantKiezerHtml(actief, po.klant_id) + '<p class="small muted">De leverancier ziet de klantnaam niet; die staat nooit op de inkooporder.</p>',
      submitLabel: 'Verkooporder maken',
      onOpen: klantKiezerInit,
      onSubmit: async (v, form) => { const k = await klantKiezerWaarde(v, form, actief); return check(await sb.rpc('maak_verkooporder_voor_inkoop', { p_po: po.id, p_klant: k.id })); },
    });
    if (soId) { toast('Verkooporder aangemaakt', 'ok'); location.hash = '#/verkoop/' + soId; }
  });

  // ---- mailen ----
  $('#mail', c).onclick = async () => {
    if (geenAanbetaling && !await confirmBox('Er is nog geen aanbetaling ontvangen op de gekoppelde verkooporder. Toch mailen?', 'Toch mailen')) return;
    // opent de inkooporder met direct het mailvenster: je ziet de mail eerst en verstuurt pas als je op Verzenden klikt
    window.open(`#/doc/po/${po.id}?mail=1`, '_blank');
  };

  // ---- regels ----
  artikelKiezer($('#zoek', c), async (a) => {
    const kl = kleurenTekst(a.kleuren);
    const oms = [a.naam, a.omschrijving, a.designs?.design_code_lev ? 'Design: ' + a.designs.design_code_lev : null, kl ? 'Kleuren: ' + kl : null].filter(Boolean).join('\n');
    check(await sb.from('inkooporder_regels').insert({
      inkooporder_id: po.id, artikel_id: a.id, omschrijving: oms, aantal: 1, prijs: a.inkoopprijs || 0,
      foto_pad: null, volgorde: regels.length, // geen eigen keuze: de regel volgt de foto van het artikel, ook als die later verandert
    }));
    reload();
  });
  $('#vrij', c).onclick = async () => {
    check(await sb.from('inkooporder_regels').insert({ inkooporder_id: po.id, omschrijving: '', aantal: 1, prijs: 0, volgorde: regels.length }));
    reload();
  };
  on(c, 'change', '[data-regel] [data-f]', async (_e, el) => {
    const rid = el.closest('[data-regel]').dataset.regel;
    const f = el.dataset.f;
    let val = el.value;
    if (f === 'aantal' || f === 'prijs') val = Number(val);
    if (f === 'foto_pad' && !val) val = ''; // '' = bewust geen foto op deze regel
    check(await sb.from('inkooporder_regels').update({ [f]: val }).eq('id', rid));
    if (f !== 'omschrijving') reload(); else toast('Opgeslagen', 'ok');
  });
  // Artikel in een zijpaneel bekijken en aanpassen
  on(c, 'click', '[data-artpop]', (e, b) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    openArtikelPopup(b.dataset.artpop, { naSluiten: reload });
  });
  on(c, 'click', '[data-delregel]', async (_e, b) => {
    if (!await confirmBox('Regel verwijderen?', 'Verwijderen')) return;
    check(await sb.from('verkooporder_regels').update({ inkoopregel_id: null }).eq('inkoopregel_id', b.dataset.delregel));
    check(await sb.from('inkooporder_regels').delete().eq('id', b.dataset.delregel));
    reload();
  });
  on(c, 'click', '[data-ontvang]', async (_e, b) => {
    const rest = Number(b.dataset.rest);
    const ok = await modal({
      title: 'Ontvangst boeken',
      body: `<p>Hoeveel stuks zijn binnengekomen? Ze worden bij de voorraad opgeteld.</p>` +
        formFields([{ name: 'aantal', label: `Aantal (max ${num(rest)})`, type: 'number', default: rest, required: true }]),
      submitLabel: 'Ontvangst boeken',
      onSubmit: async (v) => { check(await sb.rpc('ontvang_inkoopregel', { p_regel: Number(b.dataset.ontvang), p_aantal: v.aantal })); },
    });
    if (ok) {
      toast('Ontvangst geboekt, voorraad bijgewerkt', 'ok');
      // tapijt is binnen: gaat de verkooporder met ondertapijt? Dan nu meteen melden
      const [ot] = po.verkooporder_id ? await otMeldingen(po.verkooporder_id) : [];
      if (ot && await modal({ title: 'Tapijt binnen: let op ondertapijt!', submitLabel: 'Oké, ondertapijt staat klaar',
        body: `<div class="ot-vraag"><span class="ot-ic"><i data-lucide="layers"></i></span><p><b>Order ${ot.verkoopnummer}</b> (${esc(ot.klanten?.naam || '')}) gaat met <b>${esc(otTekst(ot._st))}</b>. Zet het ondertapijt bij het tapijt.</p></div>`,
        onOpen: () => window.lucide?.createIcons(), onSubmit: () => true })) { await zetOtKlaar(ot.id); toast('Genoteerd: ondertapijt staat klaar', 'ok'); }
      reload();
    }
  });
  // melding bovenaan als de gekoppelde verkooporder met ondertapijt gaat
  if (po.verkooporder_id && po.status !== 'geannuleerd') otMeldingen(po.verkooporder_id).then(([ot]) => {
    const el = $('#ot-po', c); if (!ot || !el) return;
    el.innerHTML = `<div class="warnbox ot-warn"><i data-lucide="layers"></i> <span><b>Let op: ondertapijt.</b> <a href="#/verkoop/${ot.id}">Order ${ot.verkoopnummer}</a> gaat met ${esc(otTekst(ot._st))}. Zet het klaar zodra het tapijt binnen is.</span></div>`;
    window.lucide?.createIcons();
  });

  // ---- betalingen ----
  $('#betaling', c).onclick = async () => {
    const ok = await modal({
      title: 'Betaling aan leverancier',
      body: formFields([
        { name: 'datum', label: 'Datum', type: 'date', default: vandaag() },
        { name: 'bedrag', label: `Bedrag (${cur})`, type: 'number', step: '0.01', required: true, default: (totaal - betaald).toFixed(2) },
        ...(cur === 'USD' ? [{ name: 'bedrag_eur', label: 'Werkelijk afgeschreven in euro (€)', type: 'number', step: '0.01', required: true, hint: 'Zie je bankafschrift – dit telt voor de voorraadwaarde' }] : []),
        { name: 'betaalwijze', label: 'Hoe betaald', type: 'select', options: BETAALWIJZEN, default: 'bank' },
        { name: 'omschrijving', label: 'Omschrijving', placeholder: 'bv. aanbetaling 50% / restbetaling' },
      ]),
      onSubmit: async (v) => {
        if (cur === 'EUR') v.bedrag_eur = v.bedrag;
        check(await sb.from('inkoop_betalingen').insert({ ...v, inkooporder_id: po.id }));
      },
    });
    if (ok) { toast('Betaling vastgelegd', 'ok'); reload(); }
  };
  on(c, 'change', '[data-bw]', async (_e, el) => { check(await sb.from('inkoop_betalingen').update({ betaalwijze: el.value || null }).eq('id', el.dataset.bw)); toast('Opgeslagen', 'ok'); });
  on(c, 'click', '[data-delbet]', async (_e, b) => {
    if (!await confirmBox('Betaling verwijderen?', 'Verwijderen')) return;
    check(await sb.from('inkoop_betalingen').delete().eq('id', b.dataset.delbet)); reload();
  });
  $('#kost', c).onclick = async () => {
    const ok = await modal({
      title: 'Bijkomende kosten',
      body: formFields([
        { name: 'datum', label: 'Datum', type: 'date', default: vandaag() },
        { name: 'soort', label: 'Soort', type: 'select', options: { vracht: 'Vracht', invoerrechten: 'Invoerrechten', inklaring: 'Inklaring', verzekering: 'Verzekering', overig: 'Overig' } },
        { name: 'bedrag_eur', label: 'Bedrag (€)', type: 'number', step: '0.01', required: true },
        { name: 'omschrijving', label: 'Omschrijving' },
      ]),
      onSubmit: async (v) => { check(await sb.from('inkoop_kosten').insert({ ...v, inkooporder_id: po.id })); },
    });
    if (ok) reload();
  };
  on(c, 'click', '[data-delkost]', async (_e, b) => {
    check(await sb.from('inkoop_kosten').delete().eq('id', b.dataset.delkost)); reload();
  });
}
