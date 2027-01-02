import {
  sb, check, esc, money, num, datum, $, on, toast, modal, confirmBox, formFields, readForm,
  SOORT_KLANT, BTW, badge, PO_STATUS, SO_STATUS, setTitle, withTotals, alles, vandaag, refresh, loadImages, artFoto } from '../ui.js?v=20270102150645';

const KLANT_FIELDS = [
  { name: 'aanhef', label: 'Aanhef', placeholder: 'bv. Familie, De heer, Mevrouw' },
  { name: 'naam', label: 'Naam / bedrijfsnaam *', required: true },
  { name: 'soort', label: 'Soort', type: 'select', options: SOORT_KLANT },
  { name: 'contactpersoon', label: 'Contactpersoon' },
  { name: 'email', label: 'E-mail', type: 'email' },
  { name: 'telefoon', label: 'Telefoon' },
  { name: 'mobiel', label: 'Mobiel' },
  { name: 'adres', label: 'Adres' },
  { name: 'postcode_plaats', label: 'Postcode en plaats' },
  { name: 'land', label: 'Land' },
  { name: 'btw_nummer', label: 'Btw-nummer' },
  { name: 'taal', label: 'Taal documenten', type: 'select', options: { nl: 'Nederlands', en: 'Engels' } },
  { name: 'btw_regeling', label: 'Standaard btw', type: 'select', options: BTW },
  { name: 'actief', label: 'Actief', type: 'checkbox', default: true },
  { name: 'notities', label: 'Notities', type: 'textarea' },
];
const LEV_FIELDS = [
  { name: 'naam', label: 'Naam *', required: true },
  { name: 'kaart_afkorting', label: 'Afkorting op de kaarten (3 letters)', placeholder: 'bv. RAJ (komt vóór het leveranciersnummer: RAJ1016-60404)', hint: 'Leeg = de eerste drie letters van de naam' },
  { name: 'valuta', label: 'Valuta (inkoop)', type: 'select', options: { EUR: 'Euro (€)', USD: 'Dollar ($)' } },
  { name: 'contactpersoon', label: 'Contactpersoon' },
  { name: 'email', label: 'E-mail', type: 'email' },
  { name: 'telefoon', label: 'Telefoon' },
  { name: 'land', label: 'Land' },
  { name: 'adres', label: 'Adres', type: 'textarea' },
  { name: 'actief', label: 'Actief', type: 'checkbox', default: true },
  { name: 'notities', label: 'Notities', type: 'textarea' },
];

const KLEUREN = ['#7C5CFC', '#3B82F6', '#0E9F6E', '#F59E0B', '#EF4444', '#DB2777', '#0891B2', '#65A30D', '#9333EA', '#EA580C', '#475569', '#B45309'];
function kleur(naam) {
  let h = 0;
  for (const ch of String(naam || '')) h = (h * 31 + ch.codePointAt(0)) % 9973;
  return KLEUREN[h % KLEUREN.length];
}

const cfg = {
  klanten: { titel: 'Klanten', enkel: 'klant', fields: KLANT_FIELDS, route: 'klant' },
  leveranciers: { titel: 'Leveranciers', enkel: 'leverancier', fields: LEV_FIELDS, route: 'leverancier' },
};

export async function bewerkRelatie(table, rec = {}) {
  const k = cfg[table];
  return modal({
    title: rec.id ? `${k.enkel[0].toUpperCase() + k.enkel.slice(1)} bewerken` : `Nieuwe ${k.enkel}`,
    body: formFields(k.fields, rec),
    onSubmit: async (v) => {
      if (rec.id) { check(await sb.from(table).update(v).eq('id', rec.id)); return rec.id; }
      return check(await sb.from(table).insert(v).select('id').single()).id;
    },
  });
}

export async function renderList(c, table) {
  const k = cfg[table];
  setTitle(k.titel);
  c.innerHTML = `
    <div class="page-head"><h1>${k.titel}</h1><span class="spacer"></span>
      <button class="btn primary" id="nieuw"><i data-lucide="plus"></i> Nieuwe ${k.enkel}</button></div>
    <div class="toolbar">
      <input type="search" id="q" placeholder="Zoeken…">
      ${table === 'klanten' ? `<select id="soort"><option value="">Alle soorten</option>${Object.entries(SOORT_KLANT).map(([a, b]) => `<option value="${a}">${b}</option>`).join('')}</select>` : ''}
      <span class="spacer"></span>
      <div class="segmented" id="view">
        <button class="btn small" data-view="kaart" title="Kaartjes"><i data-lucide="layout-grid"></i></button>
        <button class="btn small" data-view="lijst" title="Lijst"><i data-lucide="list"></i></button>
      </div>
    </div>
    <div class="rel-grid" id="kaarten"></div>
    <div class="card flush" id="tbl-card"><div class="table-wrap" id="tbl"></div></div>`;
  let view = 'kaart';
  try { view = localStorage.getItem('relatie-weergave') || 'kaart'; } catch { /* geen opslag */ }
  const zetView = () => c.querySelectorAll('#view [data-view]').forEach((b) => b.classList.toggle('primary', b.dataset.view === view));
  zetView();
  on(c, 'click', '#view [data-view]', (_e, b) => {
    view = b.dataset.view;
    try { localStorage.setItem('relatie-weergave', view); } catch { /* geen opslag */ }
    zetView(); load();
  });
  const load = async () => {
    const q = $('#q', c).value.trim().replace(/[%,()]/g, '');
    const rows = await alles(() => {
      let query = sb.from(table).select('*').order('naam').order('id');
      if (q) query = query.or(`naam.ilike.%${q}%,contactpersoon.ilike.%${q}%,email.ilike.%${q}%`);
      if ($('#soort', c)?.value) query = query.eq('soort', $('#soort', c).value);
      return query;
    });
    const el = $('#tbl', c);
    $('#tbl-card', c).style.display = view === 'kaart' ? 'none' : '';
    $('#kaarten', c).style.display = view === 'kaart' ? '' : 'none';
    if (!rows.length) { el.innerHTML = '<p class="empty">Niets gevonden.</p>'; $('#tbl-card', c).style.display = ''; $('#kaarten', c).innerHTML = ''; return; }
    if (view === 'kaart') {
      $('#kaarten', c).innerHTML = rows.map((r) => {
        const adres = [(r.adres || '').replace(/\n/g, ', '), r.postcode_plaats, table === 'klanten' && /^nederland$/i.test(r.land || '') ? '' : r.land].filter(Boolean).join(', ');
        const sub = table === 'klanten' ? SOORT_KLANT[r.soort] : r.valuta;
        return `<a class="rel-card" data-id="${r.id}" href="#/${k.route}/${r.id}">
          <span class="rel-av" style="background:${kleur(r.naam)}">${esc((r.naam || '?').trim()[0].toUpperCase())}</span>
          <span class="rel-body">
            <span class="rel-naam">${esc(r.naam)}${r.actief ? '' : ' <span class="badge">inactief</span>'}</span>
            <span class="rel-meta">${r.nummer} · ${esc(sub)}</span>
            ${adres ? `<span class="rel-line">${esc(adres)}</span>` : ''}
            ${r.telefoon || r.mobiel ? `<span class="rel-line">${esc(r.telefoon || r.mobiel)}</span>` : ''}
            ${r.email ? `<span class="rel-line rel-mail">${esc(r.email)}</span>` : ''}
          </span></a>`;
      }).join('');
      return;
    }
    el.innerHTML = `<table class="list"><thead><tr><th>Nr.</th><th>Naam</th>${table === 'klanten' ? '<th>Soort</th><th>Plaats</th>' : '<th>Valuta</th><th>Land</th>'}<th>Contact</th><th>E-mail</th><th>Telefoon</th></tr></thead><tbody>
      ${rows.map((r) => `<tr class="click" data-id="${r.id}"><td>${r.nummer}</td><td><b>${esc(r.naam)}</b>${r.actief ? '' : ' <span class="badge">inactief</span>'}</td>
        ${table === 'klanten' ? `<td>${esc(SOORT_KLANT[r.soort])}</td><td>${esc(r.postcode_plaats || '')}</td>` : `<td>${r.valuta}</td><td>${esc(r.land || '')}</td>`}
        <td>${esc(r.contactpersoon || '')}</td><td>${esc(r.email || '')}</td><td>${esc(r.telefoon || r.mobiel || '')}</td></tr>`).join('')}
    </tbody></table>`;
  };
  on(c, 'click', 'tr[data-id]', (_e, tr) => { location.hash = `#/${k.route}/${tr.dataset.id}`; });
  $('#nieuw', c).onclick = async () => { const id = await bewerkRelatie(table); if (id) location.hash = `#/${k.route}/${id}`; };
  let t; $('#q', c).addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 250); });
  $('#soort', c)?.addEventListener('change', load);
  await load();
}

function kopHtml(r, table, extraKv) {
  const k = cfg[table];
  return `<div class="page-head"><a class="btn small" href="#/${table}"><i data-lucide="arrow-left"></i> ${k.titel}</a><h1>${esc(r.naam)}</h1><span class="spacer"></span>
    <button class="btn" id="edit">Bewerken</button><button class="btn danger" id="del">Verwijderen</button></div>
    <div class="card"><div class="kv">
      <div><span>Nummer</span><b>${r.nummer}</b></div>${extraKv}
      <div><span>Contactpersoon</span><b>${esc(r.contactpersoon || '–')}</b></div>
      <div><span>E-mail</span><b>${r.email ? `<a href="mailto:${esc(r.email)}">${esc(r.email)}</a>` : '–'}</b></div>
      <div><span>Telefoon</span><b>${esc(r.telefoon || r.mobiel || '–')}</b></div>
      <div><span>Adres</span><b>${esc([r.adres, r.postcode_plaats, r.land].filter(Boolean).join('\n') || '–')}</b></div>
      ${r.notities ? `<div style="grid-column:1/-1"><span>Notities</span><b>${esc(r.notities)}</b></div>` : ''}
    </div></div>`;
}
function bindKop(c, table, r, reload) {
  $('#edit', c).onclick = async () => { if (await bewerkRelatie(table, r)) { toast('Opgeslagen', 'ok'); reload(); } };
  $('#del', c).onclick = async () => {
    if (!await confirmBox('Verwijderen? Lukt alleen als er nog geen orders aan gekoppeld zijn. Anders: zet op inactief.', 'Verwijderen')) return;
    const { error } = await sb.from(table).delete().eq('id', r.id);
    if (error) return toast('Kan niet verwijderen: er zijn orders gekoppeld. Zet op inactief.', 'error');
    location.hash = '#/' + table;
  };
}

export async function renderKlant(c, [id]) {
  const r = check(await sb.from('klanten').select('*').eq('id', id).single());
  setTitle(r.naam);
  const [sos, pos, uit] = await Promise.all([
    sb.from('verkooporders').select('id, verkoopnummer, offertenummer, orderbev_nummer, factuurnummer, status, orderdatum').eq('klant_id', id).order('orderdatum', { ascending: false }),
    sb.from('inkooporders').select('id, ordernummer, status, orderdatum, referentie, leveranciers(naam)').eq('klant_id', id).order('orderdatum', { ascending: false }),
    sb.from('uitleningen').select('*, artikelen(artikelnummer, naam)').eq('klant_id', id).order('datum_uit', { ascending: false }),
  ]).then((x) => x.map(check));
  await withTotals(sos, 'v_verkooporder_totalen', 'verkooporder_id');
  c.innerHTML = kopHtml(r, 'klanten', `<div><span>Soort</span><b>${esc(SOORT_KLANT[r.soort])}</b></div>
      <div><span>Btw-nummer</span><b>${esc(r.btw_nummer || '–')}</b></div>
      <div><span>Taal / btw</span><b>${r.taal === 'en' ? 'Engels' : 'Nederlands'} · ${esc(BTW[r.btw_regeling])}</b></div>`) + `
    <div class="card"><h2>Verkooporders<span class="spacer"></span><a class="btn small primary" href="#/verkoop?nieuw=1&klant=${r.id}"><i data-lucide="plus"></i> Verkooporder</a></h2>
      ${sos.length ? `<table class="list"><thead><tr><th>Nr.</th><th>Datum</th><th>Status</th><th class="num">Totaal</th><th class="num">Betaald</th></tr></thead><tbody>
      ${sos.map((s) => `<tr class="click" onclick="location.hash='#/verkoop/${s.id}'"><td><b>${s.verkoopnummer}</b> <span class="small muted">${[s.orderbev_nummer && 'OB ' + s.orderbev_nummer, s.factuurnummer && 'F ' + s.factuurnummer].filter(Boolean).join(' · ')}</span></td><td>${datum(s.orderdatum)}</td><td>${badge(SO_STATUS, s.status)}</td><td class="num">${money(s._t.totaal)}</td><td class="num">${money(s._t.betaald)}</td></tr>`).join('')}
      </tbody></table>` : '<p class="muted">Nog geen verkooporders.</p>'}</div>
    <div class="card"><h2>Inkooporders in opdracht van deze klant</h2>
      ${pos.length ? `<table class="list"><thead><tr><th>Nr.</th><th>Leverancier</th><th>Referentie</th><th>Datum</th><th>Status</th></tr></thead><tbody>
      ${pos.map((p) => `<tr class="click" onclick="location.hash='#/inkoop/${p.id}'"><td>${p.ordernummer}</td><td>${esc(p.leveranciers?.naam)}</td><td>${esc(p.referentie || '')}</td><td>${datum(p.orderdatum)}</td><td>${badge(PO_STATUS, p.status)}</td></tr>`).join('')}
      </tbody></table>` : '<p class="muted">Geen.</p>'}</div>
    <div class="card"><h2>Uitgeleend / op zicht</h2>
      ${uit.length ? `<table class="list"><thead><tr><th>Artikel</th><th class="num">Aantal</th><th>Uit</th><th>Verwacht terug</th><th>Terug</th><th></th></tr></thead><tbody>
      ${uit.map((u) => `<tr><td>${u.artikelen.artikelnummer} ${esc(u.artikelen.naam)}</td><td class="num">${num(u.aantal)}</td><td>${datum(u.datum_uit)}</td><td>${datum(u.verwacht_terug)}</td><td>${u.datum_terug ? datum(u.datum_terug) : '<span class="badge orange">nog uit</span>'}</td>
        <td>${u.datum_terug ? '' : `<button class="btn small" data-terug="${u.id}">Terug</button>`}</td></tr>`).join('')}
      </tbody></table>` : '<p class="muted">Niets uitgeleend.</p>'}</div>`;
  bindKop(c, 'klanten', r, refresh);
  on(c, 'click', '[data-terug]', async (_e, b) => {
    check(await sb.from('uitleningen').update({ datum_terug: vandaag() }).eq('id', b.dataset.terug));
    toast('Teruggeboekt', 'ok'); refresh();
  });
}

export async function renderLeverancier(c, [id]) {
  const r = check(await sb.from('leveranciers').select('*').eq('id', id).single());
  setTitle(r.naam);
  const [pos, designs, eigen] = await Promise.all([
    alles(() => sb.from('inkooporders').select('id, ordernummer, status, orderdatum, valuta, bron').eq('leverancier_id', id).order('orderdatum', { ascending: false }).order('id')),
    sb.from('designs').select('id, naam, design_code_lev').eq('leverancier_id', id).order('naam').then(check),
    alles(() => sb.from('artikelen').select('id').eq('leverancier_id', id).order('id')),
  ]);
  await withTotals(pos, 'v_inkooporder_totalen', 'inkooporder_id');
  const perDeel = async (ids, fn) => { const uit = []; for (let i = 0; i < ids.length; i += 150) uit.push(...check(await fn(ids.slice(i, i + 150)))); return uit; };
  const actief = pos.filter((p) => p.status !== 'geannuleerd');
  const regels = await perDeel(actief.map((p) => p.id), (d) => sb.from('inkooporder_regels').select('id, inkooporder_id, artikel_id, omschrijving, aantal, prijs, foto_pad').in('inkooporder_id', d));
  const kost = new Map((await perDeel(regels.map((x) => x.id), (d) => sb.from('v_inkoopregel_kostprijs').select('inkoopregel_id, kostprijs_eur_stuk').in('inkoopregel_id', d))).map((k) => [k.inkoopregel_id, k.kostprijs_eur_stuk]));
  const artIds = [...new Set([...eigen.map((a) => a.id), ...regels.map((x) => x.artikel_id).filter(Boolean)])];
  const [arts, vrd] = await Promise.all([
    perDeel(artIds, (d) => sb.from('artikelen').select('id, artikelnummer, naam, soort, lengte_cm, breedte_cm, materiaal, foto_pad, actief, designs(hoofdfoto_pad)').in('id', d)),
    perDeel(artIds, (d) => sb.from('v_voorraad').select('artikel_id, voorraad_totaal, voorraadwaarde_eur').in('artikel_id', d)),
  ]);
  const vrdVan = new Map(vrd.map((v) => [v.artikel_id, v])); const poVan = new Map(pos.map((p) => [p.id, p]));
  const eur = (x) => { const po = poVan.get(x.inkooporder_id); const k = kost.get(x.id); return Number(x.aantal) * Number(k ?? (po.valuta === 'EUR' ? x.prijs : 0)); };

  // per artikel: wat is er besteld
  const perArt = new Map(arts.map((a) => [a.id, { a, aantal: 0, bedrag: 0, orders: new Set(), laatst: null, foto: artFoto(a) || null }]));
  const los = [];
  regels.forEach((x) => {
    const po = poVan.get(x.inkooporder_id); const g = x.artikel_id && perArt.get(x.artikel_id);
    if (!g) { los.push({ x, po }); return; }
    g.aantal += Number(x.aantal); g.bedrag += eur(x); g.orders.add(po.id);
    if (!g.laatst || po.orderdatum > g.laatst) g.laatst = po.orderdatum;
    if (!g.foto && x.foto_pad) g.foto = x.foto_pad;
  });
  const producten = [...perArt.values()];
  const totaalBesteld = regels.reduce((t, x) => t + eur(x), 0);
  const opVoorraad = producten.reduce((t, g) => t + Number(vrdVan.get(g.a.id)?.voorraad_totaal || 0), 0);
  const voorraadWaarde = producten.reduce((t, g) => t + Number(vrdVan.get(g.a.id)?.voorraadwaarde_eur || 0), 0);
  const datums = actief.map((p) => p.orderdatum).filter(Boolean).sort();
  const perJaar = new Map(); regels.forEach((x) => { const j = poVan.get(x.inkooporder_id).orderdatum?.slice(0, 4); if (j) perJaar.set(j, (perJaar.get(j) || 0) + eur(x)); });
  const jaren = [...perJaar.keys()].sort(); const maxJ = Math.max(1, ...perJaar.values());
  const kortBedrag = (n) => (n >= 10000 ? `${Math.round(n / 1000).toLocaleString('nl-NL')}k` : n >= 1000 ? `${(n / 1000).toLocaleString('nl-NL', { maximumFractionDigits: 1 })}k` : Math.round(n).toLocaleString('nl-NL'));
  const n0 = (x) => Number(x).toLocaleString('nl-NL', { maximumFractionDigits: 2 });
  const maat = (a) => (a.lengte_cm && a.breedte_cm ? `${Number(a.lengte_cm)} × ${Number(a.breedte_cm)} cm` : '');
  const kpi = (lbl, w, sub) => `<div class="rap-kpi"><span class="rap-lbl">${lbl}</span><b class="rap-num">${w}</b><span class="rap-sub muted">${sub}</span></div>`;

  c.innerHTML = kopHtml(r, 'leveranciers', `<div><span>Valuta</span><b>${r.valuta}</b></div>`) + `
    <div class="rap-kpis">
      ${kpi('Totaal besteld', money(totaalBesteld), `${actief.length} inkooporder${actief.length === 1 ? '' : 's'}${datums.length ? ` · ${datum(datums[0])} t/m ${datum(datums[datums.length - 1])}` : ''}`)}
      ${kpi('Verschillende artikelen', n0(producten.length), `${n0(regels.reduce((t, x) => t + Number(x.aantal), 0))} stuks besteld`)}
      ${kpi('Nu op voorraad', n0(opVoorraad), `stuks van deze leverancier`)}
      ${kpi('Voorraadwaarde nu', money(voorraadWaarde), 'inkoopwaarde van wat er nog ligt')}
    </div>
    ${jaren.length > 1 ? `<div class="card"><h2>Besteld per jaar</h2><div class="jaren">${jaren.map((j) => `<div class="jaar"><span class="jaar-bedrag">${kortBedrag(perJaar.get(j))}</span><i style="height:${Math.max(2, (perJaar.get(j) / maxJ) * 120).toFixed(0)}px" title="${j}: ${money(perJaar.get(j))}"></i><span class="jaar-lbl">${j}</span></div>`).join('')}</div></div>` : ''}

    <div class="card"><h2>Wat je bij ${esc(r.naam)} hebt besteld<span class="spacer"></span><span class="muted small" style="font-weight:400" id="lev-aantal"></span></h2>
      <div class="toolbar" style="margin-bottom:12px">
        <div class="search"><i data-lucide="search"></i><input id="lev-q" placeholder="Zoek op artikelnummer of naam…"></div>
        <select id="lev-sort" aria-label="Volgorde"><option value="laatst">Laatst besteld eerst</option><option value="bedrag">Hoogste bedrag eerst</option><option value="aantal">Meeste stuks eerst</option><option value="voorraad">Meeste op voorraad eerst</option></select>
        <label class="check"><input type="checkbox" id="lev-vrd"> Alleen wat nog op voorraad ligt</label>
      </div>
      <div class="lev-grid" id="lev-grid"></div>
      <div class="meer" id="lev-meer" hidden><button class="btn"></button></div>
    </div>
    ${los.length ? `<div class="card"><h2>Besteld zonder artikel<span class="spacer"></span><span class="muted small" style="font-weight:400">${los.length} regel${los.length === 1 ? '' : 's'} die niet aan een artikel gekoppeld zijn</span></h2>
      <div class="table-wrap"><table class="list"><thead><tr><th>Order</th><th>Datum</th><th>Omschrijving</th><th class="num">Aantal</th><th class="num">Bedrag</th></tr></thead><tbody>
      ${los.slice(0, 40).map(({ x, po }) => `<tr class="click" data-href="#/inkoop/${po.id}"><td><b>${po.ordernummer}</b></td><td>${datum(po.orderdatum)}</td><td>${esc((x.omschrijving || '').split('\n')[0])}</td><td class="num">${n0(x.aantal)}</td><td class="num">${money(eur(x))}</td></tr>`).join('')}
      </tbody></table></div>${los.length > 40 ? `<p class="small muted" style="margin-top:8px">De eerste 40 van ${los.length}.</p>` : ''}</div>` : ''}
    <div class="card"><h2>Inkooporders<span class="spacer"></span><a class="btn small primary" href="#/inkoop?nieuw=1&leverancier=${r.id}"><i data-lucide="plus"></i> Inkooporder</a></h2>
      ${pos.length ? `<div class="table-wrap"><table class="list"><thead><tr><th>Nr.</th><th>Datum</th><th>Status</th><th class="num">Totaal</th><th class="num">Betaald</th></tr></thead><tbody>
      ${pos.map((p) => `<tr class="click" data-href="#/inkoop/${p.id}"><td><b>${p.ordernummer}</b></td><td>${datum(p.orderdatum)}</td><td>${badge(PO_STATUS, p.status)}</td><td class="num">${money(p._t.totaal, p.valuta)}</td><td class="num">${p.bron === 'ione' ? '<span class="muted">onbekend</span>' : money(p._t.betaald, p.valuta)}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="muted">Nog geen inkooporders.</p>'}</div>
    <div class="card"><h2>Designs</h2>${designs.length ? designs.map((d) => `<a class="badge blue" style="margin:2px" href="#/design/${d.id}">${esc(d.naam)} ${esc(d.design_code_lev || '')}</a>`).join('') : '<p class="muted">Geen.</p>'}</div>`;
  bindKop(c, 'leveranciers', r, refresh);

  let toon = 24;
  const teken = () => {
    const q = $('#lev-q', c).value.trim().toLowerCase(); const sort = $('#lev-sort', c).value; const alleenVrd = $('#lev-vrd', c).checked;
    const vr = (g) => Number(vrdVan.get(g.a.id)?.voorraad_totaal || 0);
    let lijst = producten.filter((g) => (!q || `${g.a.artikelnummer} ${g.a.naam}`.toLowerCase().includes(q)) && (!alleenVrd || vr(g) > 0));
    const sleutel = { laatst: (g) => g.laatst || '', bedrag: (g) => g.bedrag, aantal: (g) => g.aantal, voorraad: vr }[sort];
    lijst = lijst.sort((x, y) => (sleutel(y) > sleutel(x) ? 1 : sleutel(y) < sleutel(x) ? -1 : String(y.a.artikelnummer).localeCompare(String(x.a.artikelnummer))));
    $('#lev-aantal', c).textContent = `${lijst.length} artikel${lijst.length === 1 ? '' : 'en'}`;
    $('#lev-grid', c).innerHTML = lijst.length ? lijst.slice(0, toon).map((g) => { const v = vr(g);
      return `<a class="lev-kaart" href="#/artikel/${g.a.id}">
        <span class="lev-foto">${g.foto ? `<img data-path="${esc(g.foto)}" alt="">` : '<i data-lucide="image-off"></i>'}</span>
        <span class="lev-tekst"><span class="kies-nr">${esc(g.a.artikelnummer)}${g.a.actief === false ? ' · inactief' : ''}</span><b>${esc(g.a.naam)}</b>
          <span class="small muted">${esc([maat(g.a), g.a.materiaal].filter(Boolean).join(' · ')) || '&nbsp;'}</span>
          <span class="lev-cijfers">${g.aantal ? `<span><b>${n0(g.aantal)}×</b> besteld</span><span><b>${money(g.bedrag)}</b></span><span>laatst ${datum(g.laatst)}</span>` : '<span class="muted">Niet via een inkooporder besteld</span>'}</span>
          <span><span class="badge ${v > 0 ? 'green' : ''}">${v > 0 ? `${n0(v)} op voorraad` : 'Niet op voorraad'}</span></span></span></a>`; }).join('')
      : '<p class="empty">Geen artikelen gevonden.</p>';
    $('#lev-meer', c).hidden = lijst.length <= toon; $('#lev-meer button', c).textContent = `Toon meer (${Math.min(toon, lijst.length)} van ${lijst.length})`;
    loadImages($('#lev-grid', c));
  };
  let t; $('#lev-q', c).addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { toon = 24; teken(); }, 200); });
  ['#lev-sort', '#lev-vrd'].forEach((sel) => $(sel, c).addEventListener('change', () => { toon = 24; teken(); }));
  $('#lev-meer button', c).onclick = () => { toon += 48; teken(); };
  c.addEventListener('click', (e) => { const tr = e.target.closest('tr.click[data-href]'); if (tr) location.hash = tr.dataset.href; });
  teken();
}
