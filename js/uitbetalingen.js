// Bank controleren: uitbetalingen van betaalproviders en creditcard-afrekeningen.
//
// Uitbetaling (Mollie, Shopify/Stripe, Rabo Smart Pay, PayPal): de klant betaalt bv. € 899 in de webshop, op de bank komt
// € 898,62 binnen. Die bankregel wordt gekoppeld aan de klantbetaling(en); het verschil wordt als transactiekosten geboekt.
// Zo is ontvangen (bruto) min kosten precies wat er op de bank staat, en blijft niets ongezien.
//
// Creditcard-afrekening: één afschrijving per maand op de bank (bv. € 700) voor losse creditcarduitgaven (4× tanken bij Shell).
// De losse uitgaven staan als bonnetjes (betaald met creditcard) in het kasboek; de afschrijving wordt daaraan gekoppeld en
// telt dus niet nog een keer als kosten.
import { sb, check, esc, money, modal, toast, datum } from './ui.js?v=20261216154530';

const r2 = (x) => Math.round(Number(x) * 100) / 100;
const dagVerschil = (a, b) => (new Date(a) - new Date(b)) / 86400000;
const plusDagen = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };

// ---------- herkennen ----------
export function aanbiederVan(r) {
  if (!(Number(r.bedrag) > 0)) return null;
  const t = `${r.naam || ''} ${r.omschrijving || ''}`;
  if (/mollie/i.test(t)) return { naam: 'Mollie', soort: 'online' };
  if (/stripe|shopify/i.test(t)) return { naam: 'Shopify (Stripe)', soort: 'online' };
  if (/paypal/i.test(t)) return { naam: 'PayPal', soort: 'online' };
  if (/smart ?pay|sepay|ccv|worldline|adyen/i.test(t)) return { naam: /smart ?pay/i.test(t) ? 'Rabo Smart Pay' : 'Pinautomaat', soort: 'pin' };
  return null;
}
export const isCreditcard = (r) => Number(r.bedrag) < 0 && /creditcard|credit card|rabo ?card|international card services|\bics\b|american express|\bamex\b|mastercard|\bvisa\b/i.test(`${r.naam || ''} ${r.omschrijving || ''}`);
// Rabo Smart Pay zet de dag van de pintransacties in de omschrijving: "Transacties van: 2026-11-17"
const transactieDag = (r) => (String(r.omschrijving || '').match(/transacties van:?\s*(\d{4}-\d{2}-\d{2})/i) || [])[1] || null;

// ---------- gegevens ----------
export async function laadKoppelGegevens() {
  const sinds = '2026-01-01';
  const [vb, posten, ib] = await Promise.all([
    sb.from('verkoop_betalingen').select('id, datum, bedrag, betaalwijze, uitbetaling_id, omschrijving, verkooporders(id, verkoopnummer, factuurnummer, klant_referentie, klanten(naam))')
      .is('uitbetaling_id', null).gte('datum', sinds).order('datum').limit(5000),
    sb.from('kasboek_posten').select('id, datum, bedrag, categorie, tegenpartij, omschrijving, betaalwijze, afrekening_regel_id').eq('betaalwijze', 'creditcard').eq('richting', 'uit').order('datum').limit(5000),
    sb.from('inkoop_betalingen').select('id, datum, bedrag_eur, betaalwijze, afrekening_regel_id, inkooporders(ordernummer, leveranciers(naam))').eq('betaalwijze', 'creditcard').order('datum').limit(5000),
  ]);
  const betalingen = check(vb).map((b) => { const o = b.verkooporders || {};
    return { id: b.id, dag: b.datum, bedrag: Number(b.bedrag), bw: b.betaalwijze || '', tekst: `Order ${o.verkoopnummer ?? ''}${o.klanten?.naam ? ` · ${o.klanten.naam}` : ''}${/^Website/.test(o.klant_referentie || '') ? ` · ${o.klant_referentie}` : ''}` }; });
  const cc = [
    ...check(posten).map((p) => ({ ref: `post:${p.id}`, id: p.id, tabel: 'kasboek_posten', dag: p.datum, bedrag: Number(p.bedrag), afr: p.afrekening_regel_id, tekst: `${p.tegenpartij || p.categorie}${p.omschrijving ? ` · ${p.omschrijving}` : ''}` })),
    ...check(ib).map((b) => ({ ref: `ib:${b.id}`, id: b.id, tabel: 'inkoop_betalingen', dag: b.datum, bedrag: Number(b.bedrag_eur), afr: b.afrekening_regel_id, tekst: `PO ${b.inkooporders?.ordernummer ?? ''} · ${b.inkooporders?.leveranciers?.naam || ''}` })),
  ].sort((a, b) => a.dag.localeCompare(b.dag));
  return { betalingen, cc };
}

// Kandidaten voor een uitbetaling: klantbetalingen die nog niet uitbetaald zijn, van vóór de bankdatum
const kandidatenUit = (r, a, betalingen, ruim = false) => {
  const dag = transactieDag(r);
  return betalingen.filter((b) => {
    if (a.soort === 'online' ? !['online', ''].includes(b.bw) : !['pin', ''].includes(b.bw)) return false;
    const d = dagVerschil(r.datum, b.dag);
    if (ruim) return d >= -1 && d <= 60;
    if (dag && !ruim) return b.dag === dag;
    return a.soort === 'online' ? d >= 0 && d <= 21 && b.bw === 'online' : d >= 0 && d <= 4;
  });
};

// Voorstel: de combinatie betalingen waarvan de som net iets boven het uitbetaalde bedrag ligt (het verschil = kosten)
export function voorstelUitbetaling(r, betalingen, bezet = new Set()) {
  const a = aanbiederVan(r); if (!a) return null;
  const B = Number(r.bedrag);
  const kand = kandidatenUit(r, a, betalingen).filter((b) => !bezet.has(b.id)).sort((x, y) => y.dag.localeCompare(x.dag)).slice(0, 16);
  const tol = (S) => (a.soort === 'online' ? Math.max(1.5, S * 0.035) : Math.max(0.5, S * 0.03));
  let best = null;
  const n = kand.length;
  for (let mask = 1; mask < (1 << n); mask++) {
    let S = 0; for (let i = 0; i < n; i++) if (mask & (1 << i)) S += kand[i].bedrag;
    const k = S - B;
    if (k < -0.005 || k > tol(S)) continue;
    if (!best || k < best.k - 0.005) best = { mask, k };
  }
  if (!best) return { soort: 'uit', aanbieder: a, betalingen: [], kosten: null };
  const gekozen = kand.filter((_, i) => best.mask & (1 << i)).sort((x, y) => x.dag.localeCompare(y.dag));
  return { soort: 'uit', aanbieder: a, betalingen: gekozen, kosten: r2(best.k) };
}
export const uitTekst = (v) => (v.betalingen.length
  ? `${v.aanbieder.naam}: ${v.betalingen.length === 1 ? v.betalingen[0].tekst : `${v.betalingen.length} betalingen`} · ${v.kosten > 0.004 ? `${money(v.kosten)} transactiekosten` : 'geen kosten'}`
  : `${v.aanbieder.naam}: geen passende klantbetaling gevonden`);

// Koppelen: uitbetaling vastleggen, kosten boeken, betalingen markeren als uitbetaald
export async function koppelUitbetaling(r, a, gekozen) {
  const bruto = r2(gekozen.reduce((t, b) => t + b.bedrag, 0)); const netto = r2(r.bedrag); const kosten = r2(bruto - netto);
  let postId = null;
  if (kosten > 0.004) {
    const [p] = check(await sb.from('kasboek_posten').insert({ datum: r.datum, richting: 'uit', bedrag: kosten, btw_pct: 0, btw_bedrag: 0, categorie: 'Transactiekosten',
      tegenpartij: a.naam, omschrijving: `Ingehouden op uitbetaling van ${money(netto)} (${gekozen.length} betaling${gekozen.length === 1 ? '' : 'en'})`, betaalwijze: a.soort, bron: 'uitbetaling' }).select('id'));
    postId = p.id;
  }
  const [u] = check(await sb.from('uitbetalingen').insert({ bank_regel_id: r.id, aanbieder: a.naam, datum: r.datum, bruto, kosten, netto, post_id: postId }).select('id'));
  for (const b of gekozen) check(await sb.from('verkoop_betalingen').update({ uitbetaling_id: u.id, ...(b.bw ? {} : { betaalwijze: a.soort }) }).eq('id', b.id));
  const tekst = `${a.naam}: ${gekozen.length === 1 ? gekozen[0].tekst : `${gekozen.length} betalingen`} · ${kosten > 0.004 ? `${money(kosten)} transactiekosten` : 'geen kosten'}`;
  check(await sb.from('bank_regels').update({ status: 'gekoppeld', koppel_ref: `uit:${u.id}`, koppel_tekst: tekst, post_id: postId }).eq('id', r.id));
}

// Zelf kiezen welke klantbetalingen in deze uitbetaling zitten
export async function kiesUitbetaling(r, betalingen) {
  const a = aanbiederVan(r) || { naam: 'Betaalprovider', soort: 'online' };
  const voor = new Set((voorstelUitbetaling(r, betalingen)?.betalingen || []).map((b) => b.id));
  const kand = kandidatenUit(r, a, betalingen, true).sort((x, y) => y.dag.localeCompare(x.dag));
  const B = Number(r.bedrag);
  const gekozen = await modal({
    title: `Uitbetaling ${a.naam} van ${money(B)}`, submitLabel: 'Koppelen', wide: true,
    body: `<p class="small muted" style="margin:0 0 12px">Vink de klantbetalingen aan die in deze uitbetaling zitten. Het verschil met het bedrag op de bank wordt als transactiekosten geboekt.</p>
      ${kand.length ? `<div class="uit-lijst">${kand.map((b) => `<label class="uit-keuze"><input type="checkbox" value="${b.id}" ${voor.has(b.id) ? 'checked' : ''}>
        <span class="uit-dag">${datum(b.dag)}</span><span class="uit-tekst">${esc(b.tekst)}${b.bw ? '' : ' <span class="small muted">(betaalwijze nog leeg)</span>'}</span><b class="uit-bedrag">${money(b.bedrag)}</b></label>`).join('')}</div>`
        : '<p class="empty">Er staan geen klantbetalingen in het kasboek die nog niet uitbetaald zijn. Boek eerst de betaling bij de order, of boek deze regel als inkomst.</p>'}
      <div class="uit-som" id="uit-som"></div>`,
    onOpen: (form) => {
      const reken = () => { const S = [...form.querySelectorAll('input[type=checkbox]:checked')].reduce((t, i) => t + (kand.find((b) => b.id === Number(i.value))?.bedrag || 0), 0); const k = r2(S - B);
        form.querySelector('#uit-som').innerHTML = `Gekozen <b>${money(S)}</b> · op de bank <b>${money(B)}</b> · ${k < -0.004 ? `<span class="neg">${money(-k)} te weinig gekozen</span>` : `transactiekosten <b>${money(k)}</b>`}`; };
      form.addEventListener('change', reken); reken();
    },
    onSubmit: (_v, form) => {
      const ids = [...form.querySelectorAll('input[type=checkbox]:checked')].map((i) => Number(i.value));
      const lijst = kand.filter((b) => ids.includes(b.id)); const S = lijst.reduce((t, b) => t + b.bedrag, 0);
      if (!lijst.length) { toast('Kies minstens één betaling', 'error'); return false; }
      if (S < B - 0.005) { toast('De gekozen betalingen zijn samen minder dan wat er op de bank binnenkwam. Mist er een betaling bij een order?', 'error'); return false; }
      if (S - B > Math.max(5, S * 0.06)) { toast(`Het verschil (${money(S - B)}) is te groot voor transactiekosten. Kijk of de juiste betalingen zijn aangevinkt.`, 'error'); return false; }
      return lijst;
    },
  });
  if (!gekozen) return false;
  await koppelUitbetaling(r, a, gekozen);
  return true;
}

// ---------- creditcard ----------
const kandidatenCc = (r, cc, ruim = false) => cc.filter((x) => !x.afr && dagVerschil(r.datum, x.dag) >= (ruim ? -5 : 0) && dagVerschil(r.datum, x.dag) <= (ruim ? 90 : 45));
export function voorstelCreditcard(r, cc, bezet = new Set()) {
  const items = kandidatenCc(r, cc).filter((x) => !bezet.has(x.ref));
  const som = r2(items.reduce((t, x) => t + x.bedrag, 0)); const B = r2(-Number(r.bedrag));
  return { soort: 'cc', items, som, verschil: r2(B - som), klopt: items.length > 0 && Math.abs(B - som) < 0.005 };
}
export const ccTekst = (v) => (v.items.length
  ? `Creditcard-afrekening: ${v.items.length} uitgave${v.items.length === 1 ? '' : 'n'} (${money(v.som)})${Math.abs(v.verschil) < 0.005 ? '' : v.verschil > 0 ? ` · nog ${money(v.verschil)} zonder bon` : ` · ${money(-v.verschil)} te veel`}`
  : 'Creditcard-afrekening: nog geen creditcarduitgaven in het kasboek');

export async function koppelCreditcard(r, items, tekst) {
  for (const x of items) check(await sb.from(x.tabel).update({ afrekening_regel_id: r.id }).eq('id', x.id));
  check(await sb.from('bank_regels').update({ status: 'gekoppeld', koppel_ref: `cc:${r.id}`, koppel_tekst: tekst }).eq('id', r.id));
}

// Zelf kiezen welke creditcarduitgaven bij deze afschrijving horen; het verschil kan als kosten (bon ontbreekt) geboekt worden
export async function kiesCreditcard(r, cc, postFormulier) {
  const B = r2(-Number(r.bedrag));
  const voor = new Set(voorstelCreditcard(r, cc).items.map((x) => x.ref));
  const kand = kandidatenCc(r, cc, true).sort((x, y) => x.dag.localeCompare(y.dag));
  const keuze = await modal({
    title: `Creditcard-afschrijving van ${money(B)}`, submitLabel: 'Koppelen', wide: true,
    body: `<p class="small muted" style="margin:0 0 12px">Vink de creditcarduitgaven aan die op deze afschrijving staan (zie het creditcardoverzicht van die maand). Ze staan al los als kosten in het kasboek; de afschrijving telt dus niet nog een keer mee.</p>
      ${kand.length ? `<div class="uit-lijst">${kand.map((x) => `<label class="uit-keuze"><input type="checkbox" value="${x.ref}" ${voor.has(x.ref) ? 'checked' : ''}>
        <span class="uit-dag">${datum(x.dag)}</span><span class="uit-tekst">${esc(x.tekst)}</span><b class="uit-bedrag">${money(x.bedrag)}</b></label>`).join('')}</div>`
        : '<p class="empty">Er staan nog geen losse creditcarduitgaven in het kasboek. Voeg de bonnetjes toe (betaald met creditcard), of boek hieronder het hele bedrag als kosten.</p>'}
      <div class="uit-som" id="cc-som"></div>
      <label class="check" style="margin-top:12px"><input type="checkbox" id="cc-rest" checked> Het verschil boeken als kosten (bonnetje ontbreekt)</label>`,
    onOpen: (form) => {
      const reken = () => { const S = [...form.querySelectorAll('.uit-lijst input:checked')].reduce((t, i) => t + (kand.find((x) => x.ref === i.value)?.bedrag || 0), 0); const v = r2(B - S);
        form.querySelector('#cc-som').innerHTML = `Gekozen <b>${money(S)}</b> · afgeschreven <b>${money(B)}</b> · ${Math.abs(v) < 0.005 ? '<span class="pos">klopt precies</span>' : v > 0 ? `<span class="neg">nog ${money(v)} zonder bon</span>` : `<span class="neg">${money(-v)} te veel gekozen</span>`}`;
        form.querySelector('#cc-rest').closest('label').style.display = v > 0.004 ? '' : 'none'; };
      form.addEventListener('change', reken); reken();
    },
    onSubmit: (_v, form) => {
      const refs = [...form.querySelectorAll('.uit-lijst input:checked')].map((i) => i.value);
      const lijst = kand.filter((x) => refs.includes(x.ref)); const S = r2(lijst.reduce((t, x) => t + x.bedrag, 0)); const v = r2(B - S);
      if (v < -0.004) { toast('De gekozen uitgaven zijn samen meer dan de afschrijving', 'error'); return false; }
      const rest = form.querySelector('#cc-rest').checked;
      if (v > 0.004 && !rest) { toast(`Er is nog ${money(v)} niet verklaard. Voeg eerst de ontbrekende bonnetjes toe, of vink aan dat het verschil als kosten geboekt wordt.`, 'error'); return false; }
      return { lijst, verschil: v };
    },
  });
  if (!keuze) return false;
  if (keuze.verschil > 0.004) {
    const v = await postFormulier({ titel: 'Rest van de creditcard-afschrijving boeken', melding: `${money(keuze.verschil)} van deze afschrijving heeft nog geen bonnetje. Vul in wat je weet (bv. Shell, tanken).`,
      post: { datum: r.datum, richting: 'uit', bedrag: keuze.verschil, tegenpartij: '', omschrijving: 'Creditcard: bon ontbreekt', categorie: 'Overig', betaalwijze: 'creditcard', btw_pct: 21 } });
    if (!v) return false;
    const [p] = check(await sb.from('kasboek_posten').insert({ ...v, betaalwijze: 'creditcard', bron: 'bank', afrekening_regel_id: r.id }).select('id'));
    keuze.lijst.push({ ref: `post:${p.id}`, id: p.id, tabel: 'kasboek_posten', bedrag: Number(v.bedrag) });
  }
  const n = keuze.lijst.length;
  await koppelCreditcard(r, keuze.lijst, `Creditcard-afrekening: ${n} uitgave${n === 1 ? '' : 'n'} · staan los in het kasboek`);
  return true;
}

// ---------- terugzetten ----------
export async function ontkoppel(r) {
  const ref = r.koppel_ref || '';
  if (ref.startsWith('uit:')) {
    const id = Number(ref.slice(4));
    const u = check(await sb.from('uitbetalingen').select('post_id').eq('id', id).maybeSingle());
    check(await sb.from('uitbetalingen').delete().eq('id', id));   // de betalingen worden vanzelf weer 'nog niet uitbetaald'
    if (u?.post_id) check(await sb.from('kasboek_posten').delete().eq('id', u.post_id));
    return { post_id: null };
  }
  if (ref.startsWith('cc:')) {
    check(await sb.from('kasboek_posten').update({ afrekening_regel_id: null }).eq('afrekening_regel_id', r.id));
    check(await sb.from('inkoop_betalingen').update({ afrekening_regel_id: null }).eq('afrekening_regel_id', r.id));
  }
  return {};
}
