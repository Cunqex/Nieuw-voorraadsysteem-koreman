// Kasboek > Totaaloverzicht: alles bij elkaar voor de boekhouder.
// Verkoop en inkoop per rubriek (Nederland, binnen de EU, buiten de EU), per betaalwijze (bank, pin, creditcard, contant),
// de voorraad tegen inkoopwaarde en een overzichtelijke Excel met een tabblad per onderdeel.
import { sb, esc, money, $, setTitle, alles, vandaag, datum, SOORT_ARTIKEL } from '../ui.js?v=20261230130342';
import { tabs, periodes, periodeBalk, koppelPeriode, inPeriode, CATEGORIEEN } from './boekhouding.js?v=20261230130342';
import { openGrootboek } from '../grootboek.js?v=20261230130342';
import { laadVoorraadStand, voorraadTotaal } from '../voorraadstand.js?v=20261230130342';

const MAAND = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
const r2 = (x) => Math.round(Number(x) * 100) / 100;

// ---------- land: Nederland, binnen de EU of buiten de EU ----------
const schoon = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
const NL = ['nederland', 'netherlands', 'the netherlands', 'holland', 'nl', 'nld', 'niederlande', 'pays bas'];
const EU = ['belgie', 'belgium', 'belgique', 'belgien', 'be', 'duitsland', 'germany', 'deutschland', 'de', 'frankrijk', 'france', 'fr', 'luxemburg', 'luxembourg', 'lu',
  'spanje', 'spain', 'espana', 'es', 'italie', 'italy', 'italia', 'it', 'oostenrijk', 'austria', 'osterreich', 'at', 'portugal', 'pt', 'ierland', 'ireland', 'ie',
  'denemarken', 'denmark', 'danmark', 'dk', 'zweden', 'sweden', 'sverige', 'se', 'finland', 'fi', 'polen', 'poland', 'polska', 'pl', 'tsjechie', 'czech republic', 'czechia', 'cz',
  'slowakije', 'slovakia', 'sk', 'slovenie', 'slovenia', 'si', 'kroatie', 'croatia', 'hr', 'hongarije', 'hungary', 'hu', 'roemenie', 'romania', 'ro', 'bulgarije', 'bulgaria', 'bg',
  'griekenland', 'greece', 'gr', 'el', 'cyprus', 'cy', 'malta', 'mt', 'estland', 'estonia', 'ee', 'letland', 'latvia', 'lv', 'litouwen', 'lithuania', 'lt'];
export function landZone(land) {
  const l = schoon(land);
  if (!l) return 'onbekend';
  if (NL.includes(l)) return 'nl';
  if (EU.includes(l)) return 'eu';
  return 'buiten';
}

// ---------- rubrieken ----------
export const RUB_VERKOOP = {
  vk_nl: 'Verkoop Nederland (21% btw)',
  vk_eu_part: 'Verkoop binnen EU aan particulieren (21% NL-btw)',
  vk_eu_ond: 'Verkoop binnen EU aan ondernemers (0%, btw verlegd / ICP)',
  vk_buiten: 'Verkoop buiten EU, export (0%)',
  vk_buiten21: 'Verkoop buiten EU met 21% btw (bv. afgehaald in de showroom)',
};
export const RUB_INKOOP = {
  ik_nl: 'Inkoop Nederland',
  ik_eu: 'Inkoop binnen EU (verwerving)',
  ik_buiten: 'Inkoop buiten EU (import)',
  ik_onbekend: 'Inkoop, land leverancier onbekend',
  ik_kosten: 'Vracht, invoerrechten en inklaring',
};
const verkoopRubriek = (o) => {
  const z = landZone(o.klanten?.land);
  if (o.btw_regeling === 'eu_verlegd') return 'vk_eu_ond';
  if (o.btw_regeling === 'export0') return 'vk_buiten';
  if (z === 'eu') return 'vk_eu_part';
  if (z === 'buiten') return 'vk_buiten21';
  return 'vk_nl';   // Nederland, of geen land ingevuld (dan gaan we uit van Nederland)
};
const inkoopRubriek = (land) => ({ nl: 'ik_nl', eu: 'ik_eu', buiten: 'ik_buiten' }[landZone(land)] || 'ik_onbekend');

export const BETAALWIJZE = { bank: 'Bank', pin: 'Pin', creditcard: 'Creditcard', contant: 'Contant (kas)', online: 'Online (webshop: Shopify / Mollie / Stripe)', '': 'Niet ingevuld' };
const KOSTEN = { vracht: 'Vracht', invoerrechten: 'Invoerrechten', inklaring: 'Inklaring', verzekering: 'Verzekering', overig: 'Overige kosten' };
const BET = { aanbetaling: 'Aanbetaling', restbetaling: 'Restbetaling', overig: 'Betaling' };
const SOORT_KLANT = { particulier: 'Particulier', zakelijk: 'Zakelijk', architect: 'Architect', agent: 'Agent' };

// Alle geldbewegingen als één lijst
async function laadRegels() {
  const [vb, ib, ik, posten, bankOpen, uitb] = await Promise.all([
    alles(() => sb.from('verkoop_betalingen').select('id, datum, bedrag, soort, betaalwijze, omschrijving, uitbetaling_id, verkooporders(id, verkoopnummer, orderbev_nummer, factuurnummer, btw_regeling, klanten(id, naam, soort, land, btw_nummer))').order('id')),
    alles(() => sb.from('inkoop_betalingen').select('id, datum, bedrag, bedrag_eur, betaalwijze, omschrijving, afrekening_regel_id, inkooporders(id, ordernummer, valuta, leveranciers(id, naam, land))').order('id')),
    alles(() => sb.from('inkoop_kosten').select('id, datum, soort, bedrag_eur, omschrijving, inkooporders(id, ordernummer, leveranciers(naam, land))').order('id')),
    alles(() => sb.from('kasboek_posten').select('*').order('id')),
    sb.from('bank_regels').select('id', { count: 'exact', head: true }).eq('status', 'open'),
    alles(() => sb.from('uitbetalingen').select('*').order('datum')),
  ]);
  const regels = [
    ...vb.map((b) => { const o = b.verkooporders || {}; const k = o.klanten || {}; const nl21 = (o.btw_regeling || 'nl21') === 'nl21';
      return { bron: 'verkoop', in: true, dag: b.datum, rub: verkoopRubriek(o), bedrag: Number(b.bedrag), btw: nl21 ? r2(Number(b.bedrag) * 21 / 121) : 0, pct: nl21 ? 21 : 0,
        hoe: b.betaalwijze || '', wie: k.naam || '', land: k.land || '', landLeeg: !k.land, klantSoort: SOORT_KLANT[k.soort] || '', btwNr: k.btw_nummer || '',
        factuur: o.factuurnummer || '', order: o.verkoopnummer ?? o.orderbev_nummer ?? '', wat: BET[b.soort] || 'Betaling', oms: b.omschrijving || '',
        link: o.id ? `#/verkoop/${o.id}` : '', uitbetaling: b.uitbetaling_id }; }),
    ...ib.map((b) => { const o = b.inkooporders || {}; const l = o.leveranciers || {};
      return { bron: 'inkoop', in: false, dag: b.datum, rub: inkoopRubriek(l.land), bedrag: Number(b.bedrag_eur ?? b.bedrag), btw: 0, pct: null,
        hoe: b.betaalwijze || '', wie: l.naam || '', land: l.land || '', landLeeg: !l.land, valuta: o.valuta || 'EUR', bedragValuta: Number(b.bedrag),
        order: o.ordernummer ?? '', wat: 'Betaling leverancier', oms: b.omschrijving || '', link: o.id ? `#/inkoop/${o.id}` : '', afgerekend: !!b.afrekening_regel_id }; }),
    ...ik.map((k) => { const o = k.inkooporders || {}; const l = o.leveranciers || {};
      return { bron: 'kosten', in: false, dag: k.datum, rub: 'ik_kosten', bedrag: Number(k.bedrag_eur), btw: 0, pct: null, hoe: '', wie: l.naam || '', land: l.land || '',
        order: o.ordernummer ?? '', wat: KOSTEN[k.soort] || 'Kosten', oms: k.omschrijving || '', link: o.id ? `#/inkoop/${o.id}` : '' }; }),
    ...posten.map((p) => ({ bron: 'post', in: p.richting === 'in', dag: p.datum, rub: `post:${p.richting === 'in' ? 'in' : 'uit'}:${p.categorie}`, cat: p.categorie,
      bedrag: Number(p.bedrag), btw: Number(p.btw_bedrag), pct: p.btw_pct === null ? null : Number(p.btw_pct), hoe: p.betaalwijze || '', wie: p.tegenpartij || '',
      factuur: p.factuurnummer || '', wat: p.categorie, oms: p.omschrijving || '', bon: p.bon_pad ? 'ja' : 'nee', link: '#/kasboek/kosten', afgerekend: !!p.afrekening_regel_id })),
  ].map((r) => ({ ...r, dag: String(r.dag).slice(0, 10) })).sort((a, b) => a.dag.localeCompare(b.dag));
  return { regels, bankOpen: bankOpen.count || 0, uitbetalingen: uitb };
}

const optel = (lijst) => lijst.reduce((t, r) => ({ n: t.n + 1, bedrag: t.bedrag + r.bedrag, btw: t.btw + r.btw }), { n: 0, bedrag: 0, btw: 0 });

// Alle cijfers van een periode
function bereken(per) {
  const verkoop = Object.keys(RUB_VERKOOP).map((k) => ({ k, naam: RUB_VERKOOP[k], ...optel(per.filter((r) => r.bron === 'verkoop' && r.rub === k)) }));
  const inkoop = Object.keys(RUB_INKOOP).map((k) => ({ k, naam: RUB_INKOOP[k], ...optel(per.filter((r) => (r.bron === 'inkoop' || r.bron === 'kosten') && r.rub === k)) }))
    .filter((x) => x.k !== 'ik_onbekend' || x.n);
  const cats = [...new Set(per.filter((r) => r.bron === 'post').map((r) => `${r.in ? 'in' : 'uit'}|${r.cat}`))];
  const volg = (c) => { const i = CATEGORIEEN.indexOf(c); return i < 0 ? 99 : i; };
  const overig = cats.map((s) => { const [richting, cat] = [s.slice(0, s.indexOf('|')), s.slice(s.indexOf('|') + 1)];
    return { in: richting === 'in', naam: cat, ...optel(per.filter((r) => r.bron === 'post' && (r.in ? 'in' : 'uit') === richting && r.cat === cat)) }; })
    .sort((a, b) => (a.in === b.in ? volg(a.naam) - volg(b.naam) : a.in ? -1 : 1));
  const betaal = Object.keys(BETAALWIJZE).map((k) => { const l = per.filter((r) => (r.hoe || '') === k);
    return { k, naam: BETAALWIJZE[k], n: l.length, in: l.filter((r) => r.in).reduce((t, r) => t + r.bedrag, 0), uit: l.filter((r) => !r.in).reduce((t, r) => t + r.bedrag, 0) }; })
    .filter((x) => x.n || x.k !== '');
  const mnd = new Map(); per.forEach((r) => { const k = r.dag.slice(0, 7); const x = mnd.get(k) || { in: 0, uit: 0, btwIn: 0, btwUit: 0 };
    if (r.in) { x.in += r.bedrag; x.btwIn += r.btw; } else { x.uit += r.bedrag; x.btwUit += r.btw; } mnd.set(k, x); });
  const som = (inn, k) => per.filter((r) => r.in === inn).reduce((t, r) => t + r[k], 0);
  return { verkoop, inkoop, overig, betaal, maanden: [...mnd.entries()].sort((a, b) => a[0].localeCompare(b[0])),
    inn: som(true, 'bedrag'), uit: som(false, 'bedrag'), btwIn: som(true, 'btw'), btwUit: som(false, 'btw') };
}

export async function render(c) {
  setTitle('Kasboek');
  const P = periodes();
  c.innerHTML = `
    <div class="page-head"><h1>Kasboek</h1><span class="spacer"></span><button class="btn" id="grootboek"><i data-lucide="book-open"></i> Grootboek per kwartaal</button><button class="btn primary" id="excel"><i data-lucide="file-spreadsheet"></i> Excel voor de boekhouder</button></div>
    ${tabs('/totaal')}
    <p class="muted" style="margin:0 0 16px">Alles bij elkaar: verkoop en inkoop per rubriek, per betaalwijze, alle losse kosten en de voorraad tegen inkoopwaarde.</p>
    ${periodeBalk(P)}
    <div id="inhoud"><p class="muted">Gegevens laden…</p></div>`;
  const [{ regels, bankOpen, uitbetalingen }, vs] = await Promise.all([laadRegels(), laadVoorraadStand()]);
  let per = []; let cijfers = null; let voorraad = []; let einde = vandaag(); let uitPer = [];

  const teken = () => {
    const ok = inPeriode(c); per = regels.filter((r) => ok(r.dag));
    einde = $('#tot', c).value && $('#tot', c).value < vandaag() ? $('#tot', c).value : vandaag();
    voorraad = vs.stand(einde); const vt = voorraadTotaal(voorraad);
    const x = cijfers = bereken(per);
    const zonderLandK = new Set(per.filter((r) => r.bron === 'verkoop' && r.landLeeg).map((r) => r.wie)).size;
    const zonderLandL = new Set(per.filter((r) => r.bron === 'inkoop' && r.landLeeg).map((r) => r.wie)).size;
    const zonderHoe = per.filter((r) => !r.hoe && r.bron !== 'kosten').length;
    const meld = [
      bankOpen && `Er staan nog ${bankOpen} bankregels open die niet gecontroleerd zijn. <a href="#/kasboek/bank">Eerst controleren</a>, dan is dit overzicht compleet.`,
      zonderHoe && `Bij ${zonderHoe} betaling${zonderHoe === 1 ? '' : 'en'} is niet ingevuld hoe er betaald is (bank, pin, creditcard of contant). Die staan onder "Niet ingevuld".`,
      zonderLandK && `${zonderLandK} klant${zonderLandK === 1 ? ' heeft' : 'en hebben'} geen land ingevuld; die zijn als Nederland meegeteld.`,
      zonderLandL && `${zonderLandL} leverancier${zonderLandL === 1 ? ' heeft' : 's hebben'} geen land ingevuld. Vul het in bij de leverancier, dan komt de inkoop in de juiste rubriek.`,
    ].filter(Boolean);
    // uitbetalingen van betaalproviders en wat online betaald is maar nog niet op de bank staat
    uitPer = uitbetalingen.filter((u) => ok(u.datum));
    const perAanb = Object.entries(uitPer.reduce((m, u) => { const y = m[u.aanbieder] || { n: 0, bruto: 0, kosten: 0, netto: 0 }; y.n++; y.bruto += Number(u.bruto); y.kosten += Number(u.kosten); y.netto += Number(u.netto); m[u.aanbieder] = y; return m; }, {}));
    const nogNiet = regels.filter((r) => r.bron === 'verkoop' && r.hoe === 'online' && !r.uitbetaling).sort((a, b) => a.dag.localeCompare(b.dag));
    const oud = nogNiet.filter((r) => (new Date(vandaag()) - new Date(r.dag)) / 86400000 > 14);
    const cc = per.filter((r) => !r.in && r.hoe === 'creditcard'); const ccAf = cc.filter((r) => r.afgerekend);
    const vkTot = optel(per.filter((r) => r.bron === 'verkoop'));
    const ikTot = optel(per.filter((r) => r.bron === 'inkoop' || r.bron === 'kosten'));
    const rij = (r, metBtw = true) => `<tr class="${r.n ? '' : 'kb-leeg'}"><td>${esc(r.naam)}</td><td class="num">${r.n || '–'}</td>${metBtw ? `<td class="num">${money(r.bedrag - r.btw)}</td><td class="num">${money(r.btw)}</td>` : ''}<td class="num"><b>${money(r.bedrag)}</b></td></tr>`;
    const totRij = (l, t, metBtw = true) => `<tr class="kb-tot"><td>${l}</td><td class="num">${t.n}</td>${metBtw ? `<td class="num">${money(t.bedrag - t.btw)}</td><td class="num">${money(t.btw)}</td>` : ''}<td class="num">${money(t.bedrag)}</td></tr>`;
    const perSoort = Object.entries(voorraad.reduce((m, r) => { const s = r.a.soort || 'overig'; const y = m[s] || { stuks: 0, waarde: 0, n: 0 }; y.stuks += r.aantal; y.waarde += r.waarde; y.n++; m[s] = y; return m; }, {}))
      .sort((a, b) => b[1].waarde - a[1].waarde);
    $('#inhoud', c).innerHTML = `
      ${meld.map((m) => `<div class="help" style="margin-bottom:12px">${m}</div>`).join('')}
      <div class="rap-kpis kb-kpis5">
        <div class="rap-kpi ink"><span class="rap-lbl">Totaal ontvangen</span><b class="rap-num">${money(x.inn)}</b><span class="rap-uitleg">zonder btw: ${money(x.inn - x.btwIn)}</span></div>
        <div class="rap-kpi uit"><span class="rap-lbl">Totaal uitgegeven</span><b class="rap-num">${money(x.uit)}</b><span class="rap-uitleg">zonder btw: ${money(x.uit - x.btwUit)}</span></div>
        <div class="rap-kpi ${x.inn - x.uit < 0 ? 'min' : 'plus'}"><span class="rap-lbl">Balans</span><b class="rap-num">${money(x.inn - x.uit)}</b><span class="rap-uitleg">ontvangen min uitgegeven</span></div>
        <div class="rap-kpi"><span class="rap-lbl">Btw per saldo</span><b class="rap-num">${money(x.btwIn - x.btwUit)}</b><span class="rap-uitleg">${money(x.btwIn)} ontvangen · ${money(x.btwUit)} betaald op kosten</span></div>
        <div class="rap-kpi vrd"><span class="rap-lbl">Voorraad tegen inkoopwaarde</span><b class="rap-num">${money(vt.waarde)}</b><span class="rap-uitleg">${Math.round(vt.stuks)} stuks op ${datum(einde)}</span></div>
      </div>

      <div class="card"><h2>Verkoop per rubriek</h2><div class="table-wrap"><table class="list kb-rub"><thead><tr><th>Rubriek</th><th class="num">Aantal</th><th class="num">Zonder btw</th><th class="num">Btw</th><th class="num">Inclusief btw</th></tr></thead><tbody>
          ${x.verkoop.map((r) => rij(r)).join('')}${totRij('Totaal verkoop', vkTot)}</tbody></table></div>
          <p class="small muted" style="margin-top:10px">Ontvangen betalingen van klanten. De btw is teruggerekend uit het betaalde bedrag. De rubriek volgt uit de btw-regeling van de order en het land van de klant.</p></div>
      <div class="kb-twee">
        <div class="card"><h2>Inkoop per rubriek</h2><div class="table-wrap"><table class="list kb-rub"><thead><tr><th>Rubriek</th><th class="num">Aantal</th><th class="num">Betaald (EUR)</th></tr></thead><tbody>
          ${x.inkoop.map((r) => rij(r, false)).join('')}${totRij('Totaal inkoop', ikTot, false)}</tbody></table></div>
          <p class="small muted" style="margin-top:10px">Betaald aan leveranciers, in euro zoals afgeschreven. De rubriek volgt uit het land van de leverancier. Btw op inkoop is in het systeem niet apart vastgelegd.</p></div>
        <div class="card"><h2>Voorraad tegen inkoopwaarde <span class="muted small" style="font-weight:400">· stand op ${datum(einde)}</span></h2>
          <div class="table-wrap"><table class="list kb-rub"><thead><tr><th>Soort</th><th class="num">Artikelen</th><th class="num">Stuks</th><th class="num">Inkoopwaarde</th></tr></thead><tbody>
          ${perSoort.map(([s, y]) => `<tr><td>${esc(SOORT_ARTIKEL[s] || s)}</td><td class="num">${y.n}</td><td class="num">${Math.round(y.stuks)}</td><td class="num"><b>${money(y.waarde)}</b></td></tr>`).join('')}
          <tr class="kb-tot"><td>Totaal op voorraad</td><td class="num">${voorraad.length}</td><td class="num">${Math.round(vt.stuks)}</td><td class="num">${money(vt.waarde)}</td></tr></tbody></table></div>
          <p class="small muted" style="margin-top:10px">Aantal op voorraad × gemiddelde inkoopprijs, zonder vracht en invoerrechten.${vt.zonderPrijs ? ` <b>${vt.zonderPrijs} artikel${vt.zonderPrijs === 1 ? ' heeft' : 'en hebben'} nog geen inkoopprijs</b> en tellen voor € 0 mee.` : ''} <a href="#/rapportage/voorraad">Bekijk per artikel</a></p></div>
      </div>

        <div class="card"><h2>Per betaalwijze</h2><div class="table-wrap"><table class="list kb-rub"><thead><tr><th>Betaalwijze</th><th class="num">Aantal</th><th class="num">Ontvangen</th><th class="num">Uitgegeven</th><th class="num">Saldo</th></tr></thead><tbody>
          ${x.betaal.map((b) => `<tr class="${b.n ? '' : 'kb-leeg'}"><td><span class="kb-bw kb-bw-${b.k || 'leeg'}"></span>${esc(b.naam)}</td><td class="num">${b.n || '–'}</td><td class="num">${money(b.in)}</td><td class="num">${money(b.uit)}</td><td class="num"><b class="${b.in - b.uit < 0 ? 'neg' : ''}">${money(b.in - b.uit)}</b></td></tr>`).join('')}
          <tr class="kb-tot"><td>Totaal</td><td class="num">${per.length}</td><td class="num">${money(x.inn)}</td><td class="num">${money(x.uit)}</td><td class="num">${money(x.inn - x.uit)}</td></tr></tbody></table></div>
          <p class="small muted" style="margin-top:10px">Vracht en invoerrechten bij inkooporders hebben geen betaalwijze en staan onder "Niet ingevuld".</p></div>

        <div class="card"><h2>Webshop en pin: uitbetalingen</h2>
          ${perAanb.length ? `<div class="table-wrap"><table class="list kb-rub"><thead><tr><th>Van</th><th class="num">Uitbetalingen</th><th class="num">Betaald door klanten</th><th class="num">Transactiekosten</th><th class="num">Op de bank</th></tr></thead><tbody>
            ${perAanb.map(([a, y]) => `<tr><td>${esc(a)}</td><td class="num">${y.n}</td><td class="num">${money(y.bruto)}</td><td class="num">${money(y.kosten)}</td><td class="num"><b>${money(y.netto)}</b></td></tr>`).join('')}
            </tbody></table></div>` : '<p class="muted small">Nog geen uitbetalingen gekoppeld in deze periode. Dat doe je bij <a href="#/kasboek/bank">Bank controleren</a>: een bijschrijving van Mollie, Stripe of Rabo Smart Pay koppel je aan de klantbetalingen, het verschil wordt als transactiekosten geboekt.</p>'}
          ${nogNiet.length ? `<div class="${oud.length ? 'warnbox' : 'help'}" style="margin-top:12px"><b>${nogNiet.length} online betaling${nogNiet.length === 1 ? '' : 'en'} (${money(nogNiet.reduce((t, r) => t + r.bedrag, 0))}) nog niet op de bank gezien.</b>
            ${oud.length ? `${oud.length} daarvan ${oud.length === 1 ? 'is' : 'zijn'} ouder dan 14 dagen: kijk of het bankafschrift is ingelezen.` : 'Die komen meestal binnen een paar dagen binnen.'}
            <div class="small" style="margin-top:6px">${nogNiet.slice(0, 8).map((r) => `<a href="${r.link}">Order ${esc(String(r.order))}</a> ${datum(r.dag)} ${money(r.bedrag)}`).join(' · ')}${nogNiet.length > 8 ? ' …' : ''}</div></div>` : '<p class="small muted" style="margin-top:10px">Alle online betalingen staan ook op de bank.</p>'}</div>
        <div class="card"><h2>Creditcard</h2>
          <div class="table-wrap"><table class="list kb-rub"><tbody>
            <tr><td>Uitgegeven met de creditcard</td><td class="num">${cc.length}</td><td class="num"><b>${money(cc.reduce((t, r) => t + r.bedrag, 0))}</b></td></tr>
            <tr><td>Daarvan verrekend met een afschrijving van de bank</td><td class="num">${ccAf.length}</td><td class="num">${money(ccAf.reduce((t, r) => t + r.bedrag, 0))}</td></tr>
            <tr class="${cc.length - ccAf.length ? '' : 'kb-leeg'}"><td>Nog niet afgeschreven</td><td class="num">${cc.length - ccAf.length}</td><td class="num">${money(cc.filter((r) => !r.afgerekend).reduce((t, r) => t + r.bedrag, 0))}</td></tr>
          </tbody></table></div>
          <p class="small muted" style="margin-top:10px">Elke creditcarduitgave staat los als kosten (bonnetje, betaald met creditcard). De maandelijkse afschrijving van de creditcard op de bank koppel je bij <a href="#/kasboek/bank">Bank controleren</a> aan die uitgaven; zo telt niets dubbel en zie je meteen welke bonnetjes nog ontbreken.</p></div>

      ${x.overig.length ? `<div class="card"><h2>Overige kosten en inkomsten</h2><div class="table-wrap"><table class="list kb-rub"><thead><tr><th>Categorie</th><th class="num">Aantal</th><th class="num">Zonder btw</th><th class="num">Btw</th><th class="num">Inclusief btw</th></tr></thead><tbody>
        ${x.overig.some((r) => r.in) ? `<tr class="kb-kop"><td colspan="5">Ontvangen</td></tr>${x.overig.filter((r) => r.in).map((r) => rij(r)).join('')}` : ''}
        ${x.overig.some((r) => !r.in) ? `<tr class="kb-kop"><td colspan="5">Uitgegeven</td></tr>${x.overig.filter((r) => !r.in).map((r) => rij(r)).join('')}` : ''}
        </tbody></table></div><p class="small muted" style="margin-top:10px">Bonnetjes en losse posten uit het tabblad <a href="#/kasboek/kosten">Bonnetjes en kosten</a>.</p></div>` : ''}

      ${x.maanden.length > 1 ? `<div class="card"><h2>Per maand</h2><div class="table-wrap"><table class="list"><thead><tr><th>Maand</th><th class="num">Ontvangen</th><th class="num">Uitgegeven</th><th class="num">Balans</th></tr></thead><tbody>
        ${[...x.maanden].reverse().slice(0, 36).map(([k, m]) => `<tr><td>${MAAND[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}</td><td class="num">${money(m.in)}</td><td class="num">${money(m.uit)}</td><td class="num"><b class="${m.in - m.uit < 0 ? 'neg' : ''}">${money(m.in - m.uit)}</b></td></tr>`).join('')}</tbody></table></div></div>` : ''}`;
    window.lucide?.createIcons();
  };

  $('#excel', c).onclick = async (e) => {
    const knop = e.currentTarget; knop.disabled = true; const oud = knop.innerHTML; knop.innerHTML = 'Excel maken…';
    try { await maakExcel({ per, cijfers, voorraad, einde, uitPer, van: $('#van', c).value, tot: $('#tot', c).value }); }
    finally { knop.disabled = false; knop.innerHTML = oud; window.lucide?.createIcons(); }
  };
  $('#grootboek', c).onclick = () => openGrootboek({ regels, laadExcelJS, categorieen: CATEGORIEEN });
  koppelPeriode(c, P, 'jaar', teken);
  if (/[?&]grootboek=1/.test(location.hash)) $('#grootboek', c).click();   // vanaf de herinnering op het dashboard
}

// ---------- Excel ----------
async function laadExcelJS() {
  if (window.ExcelJS) return window.ExcelJS;
  await new Promise((ok, fout) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js'; s.onload = ok; s.onerror = fout; document.head.appendChild(s); });
  return window.ExcelJS;
}
const NAVY = 'FF1F2A44'; const LICHT = 'FFEEF1F7'; const GROEN = 'FFE8F5EC'; const ROOD = 'FFFCEBEA'; const GRIJS = 'FF6B7280';
const EUR = '€ #,##0.00;[Red]-€ #,##0.00';
const dagNL = (d) => (d ? d.split('-').reverse().join('-') : '');
const alsDatum = (d) => { if (!d) return null; const [j, m, dd] = d.split('-').map(Number); return new Date(Date.UTC(j, m - 1, dd)); };

export async function maakExcel({ per, cijfers: x, voorraad, einde, uitPer = [], van, tot }) {
  const ExcelJS = await laadExcelJS();
  const wb = new ExcelJS.Workbook(); wb.creator = 'Koreman Voorraad App'; wb.created = new Date();
  const periodeTekst = `${van ? dagNL(van) : 'begin'} t/m ${tot ? dagNL(tot) : dagNL(vandaag())}`;

  // hulpjes
  const kop = (ws, rij) => { const r = ws.getRow(rij); r.font = { bold: true, color: { argb: 'FFFFFFFF' } }; r.alignment = { vertical: 'middle', wrapText: true }; r.height = 22;
    r.eachCell((cel) => { cel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } }; }); };
  const titel = (ws, t, sub, breed) => {
    ws.mergeCells(1, 1, 1, breed); const a = ws.getCell(1, 1); a.value = t; a.font = { bold: true, size: 16, color: { argb: NAVY } };
    ws.mergeCells(2, 1, 2, breed); const b = ws.getCell(2, 1); b.value = sub; b.font = { color: { argb: GRIJS } };
    ws.getRow(1).height = 24;
  };
  // tabel met kop, rijen, totaalrij met SOM-formules en euro-opmaak
  const tabel = (ws, { start, kolommen, rijen, totaal = true, saldoKol = null }) => {
    ws.getRow(start).values = kolommen.map((k) => k.t); kop(ws, start);
    rijen.forEach((v, i) => { const r = ws.getRow(start + 1 + i); r.values = v;
      if (i % 2) r.eachCell({ includeEmpty: true }, (cel, n) => { if (n <= kolommen.length) cel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8F9FB' } }; }); });
    kolommen.forEach((k, i) => { const col = ws.getColumn(i + 1); if (k.w) col.width = Math.max(col.width || 0, k.w);
      for (let n = start + 1; n <= start + rijen.length + 1; n++) { const cel = ws.getCell(n, i + 1); if (k.eur) cel.numFmt = EUR; if (k.datum) cel.numFmt = 'dd-mm-yyyy'; } });
    const eind = start + rijen.length;
    if (saldoKol) for (let n = start + 1; n <= eind; n++) { const [inK, uitK, sK] = saldoKol; const L = (k) => ws.getColumn(k).letter;
      ws.getCell(n, sK).value = { formula: n === start + 1 ? `${L(inK)}${n}-${L(uitK)}${n}` : `${L(sK)}${n - 1}+${L(inK)}${n}-${L(uitK)}${n}` }; ws.getCell(n, sK).numFmt = EUR; }
    if (totaal && rijen.length) {
      const t = ws.getRow(eind + 1); t.getCell(1).value = 'Totaal';
      kolommen.forEach((k, i) => { if (k.som) { const L = ws.getColumn(i + 1).letter; t.getCell(i + 1).value = { formula: `SUM(${L}${start + 1}:${L}${eind})` }; t.getCell(i + 1).numFmt = k.eur ? EUR : '0'; } });
      t.font = { bold: true }; t.eachCell({ includeEmpty: true }, (cel, n) => { if (n <= kolommen.length) { cel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LICHT } }; cel.border = { top: { style: 'thin', color: { argb: NAVY } } }; } });
      return eind + 1;
    }
    return eind;
  };

  // 1. Overzicht
  const ov = wb.addWorksheet('Overzicht', { views: [{ showGridLines: false }], properties: { tabColor: { argb: NAVY } } });
  titel(ov, 'Kasboek Koreman Exclusive Carpets', `Periode: ${periodeTekst} · gemaakt op ${dagNL(vandaag())}`, 6);
  ov.columns = [{ width: 62 }, { width: 10 }, { width: 17 }, { width: 17 }, { width: 17 }, { width: 17 }];
  let rij = 4;
  const sectie = (t) => { const c = ov.getCell(rij, 1); c.value = t; c.font = { bold: true, size: 13, color: { argb: NAVY } }; rij += 1; };
  const kerncijfer = (l, v, kleur) => { ov.getCell(rij, 1).value = l; const c = ov.getCell(rij, 3); c.value = r2(v); c.numFmt = EUR; c.font = { bold: true };
    if (kleur) [1, 2, 3].forEach((k) => { ov.getCell(rij, k).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: kleur } }; }); rij += 1; };
  sectie('Kerncijfers');
  kerncijfer('Totaal ontvangen (inclusief btw)', x.inn, GROEN);
  kerncijfer('Totaal uitgegeven (inclusief btw)', x.uit, ROOD);
  kerncijfer('Balans (ontvangen min uitgegeven)', x.inn - x.uit);
  kerncijfer('Btw ontvangen op verkoop en inkomsten', x.btwIn);
  kerncijfer('Btw betaald op kosten', x.btwUit);
  kerncijfer('Btw per saldo', x.btwIn - x.btwUit);
  const vt = voorraadTotaal(voorraad);
  kerncijfer(`Voorraad tegen inkoopwaarde op ${dagNL(einde)}`, vt.waarde, LICHT);
  rij += 1;
  sectie('Verkoop per rubriek (ontvangen betalingen)');
  rij = tabel(ov, { start: rij, kolommen: [{ t: 'Rubriek' }, { t: 'Aantal', som: true }, { t: 'Zonder btw', eur: true, som: true }, { t: 'Btw', eur: true, som: true }, { t: 'Inclusief btw', eur: true, som: true }],
    rijen: x.verkoop.map((r) => [r.naam, r.n, r2(r.bedrag - r.btw), r2(r.btw), r2(r.bedrag)]) }) + 2;
  sectie('Inkoop per rubriek (betaald, in euro)');
  rij = tabel(ov, { start: rij, kolommen: [{ t: 'Rubriek' }, { t: 'Aantal', som: true }, { t: 'Betaald (EUR)', eur: true, som: true }],
    rijen: x.inkoop.map((r) => [r.naam, r.n, r2(r.bedrag)]) }) + 2;
  if (x.overig.length) {
    sectie('Overige kosten en inkomsten (bonnetjes en losse posten)');
    rij = tabel(ov, { start: rij, kolommen: [{ t: 'Categorie' }, { t: 'Aantal', som: false }, { t: 'Ontvangen/Uitgegeven' }, { t: 'Zonder btw', eur: true }, { t: 'Btw', eur: true }, { t: 'Inclusief btw', eur: true }],
      rijen: x.overig.map((r) => [r.naam, r.n, r.in ? 'Ontvangen' : 'Uitgegeven', r2(r.bedrag - r.btw), r2(r.btw), r2(r.bedrag)]), totaal: false }) + 2;
  }
  sectie('Per betaalwijze');
  rij = tabel(ov, { start: rij, kolommen: [{ t: 'Betaalwijze' }, { t: 'Aantal', som: true }, { t: 'Ontvangen', eur: true, som: true }, { t: 'Uitgegeven', eur: true, som: true }, { t: 'Saldo', eur: true, som: true }],
    rijen: x.betaal.map((b) => [b.naam, b.n, r2(b.in), r2(b.uit), r2(b.in - b.uit)]) }) + 2;
  if (x.maanden.length) {
    sectie('Per maand');
    rij = tabel(ov, { start: rij, kolommen: [{ t: 'Maand' }, { t: '' }, { t: 'Ontvangen', eur: true, som: true }, { t: 'Uitgegeven', eur: true, som: true }, { t: 'Balans', eur: true, som: true }, { t: 'Btw ontvangen', eur: true, som: true }],
      rijen: x.maanden.map(([k, m]) => [`${MAAND[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}`, '', r2(m.in), r2(m.uit), r2(m.in - m.uit), r2(m.btwIn)]) }) + 2;
  }
  const uitleg = ['Toelichting',
    '• Ontvangen en betaald = op de dag dat het geld binnenkwam of wegging (kasstelsel).',
    '• Btw bij verkoop is teruggerekend uit het betaalde bedrag: 21% bij orders met Nederlandse btw, 0% bij btw verlegd (EU-ondernemer) en export.',
    '• De verkooprubriek volgt uit de btw-regeling van de order en het land van de klant; de inkooprubriek uit het land van de leverancier.',
    '• Inkoopbedragen zijn het werkelijk afgeschreven bedrag in euro. Btw op inkoop is niet apart vastgelegd.',
    '• Voorraad = aantal op voorraad × gemiddelde inkoopprijs, zonder vracht en invoerrechten.',
    '• Webshop: de klantbetaling telt als ontvangen (online); wat Mollie/Stripe inhoudt staat als transactiekosten. Samen is dat precies de uitbetaling op de bank (tabblad Uitbetalingen).',
    '• Creditcard: elke uitgave staat los als kosten; de maandelijkse afschrijving op de bank is daaraan gekoppeld en telt niet nog een keer mee.',
    '• Elk onderdeel staat uitgewerkt op een eigen tabblad: Verkoop, Inkoop, Kosten en overig, per betaalwijze, Uitbetalingen, Voorraad en Alle regels.'];
  uitleg.forEach((t, i) => { const c = ov.getCell(rij + i, 1); c.value = t; c.font = i ? { color: { argb: GRIJS } } : { bold: true, color: { argb: NAVY } }; ov.mergeCells(rij + i, 1, rij + i, 6); c.alignment = { wrapText: true }; });

  // 2. Verkoop
  const vk = per.filter((r) => r.bron === 'verkoop');
  const wsV = wb.addWorksheet('Verkoop', { views: [{ state: 'frozen', ySplit: 4 }], properties: { tabColor: { argb: 'FF16A34A' } } });
  titel(wsV, 'Verkoop: ontvangen betalingen van klanten', `Periode: ${periodeTekst}`, 14);
  tabel(wsV, { start: 4, kolommen: [{ t: 'Datum', w: 12, datum: true }, { t: 'Factuur', w: 10 }, { t: 'Order', w: 9 }, { t: 'Klant', w: 30 }, { t: 'Soort klant', w: 12 }, { t: 'Land', w: 14 },
    { t: 'Btw-nummer', w: 17 }, { t: 'Rubriek', w: 44 }, { t: 'Betaalwijze', w: 14 }, { t: 'Soort betaling', w: 14 }, { t: 'Zonder btw', w: 14, eur: true, som: true }, { t: 'Btw', w: 12, eur: true, som: true }, { t: 'Btw %', w: 7 }, { t: 'Inclusief btw', w: 15, eur: true, som: true }],
  rijen: vk.map((r) => [alsDatum(r.dag), r.factuur, r.order, r.wie, r.klantSoort, r.land || 'Nederland (niet ingevuld)', r.btwNr, RUB_VERKOOP[r.rub], BETAALWIJZE[r.hoe] || BETAALWIJZE[''], r.wat, r2(r.bedrag - r.btw), r2(r.btw), r.pct, r2(r.bedrag)]) });
  wsV.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: 14 } };

  // 3. Inkoop
  const ik = per.filter((r) => r.bron === 'inkoop' || r.bron === 'kosten');
  const wsI = wb.addWorksheet('Inkoop', { views: [{ state: 'frozen', ySplit: 4 }], properties: { tabColor: { argb: 'FFDC2626' } } });
  titel(wsI, 'Inkoop: betalingen aan leveranciers en bijkomende kosten', `Periode: ${periodeTekst}`, 10);
  tabel(wsI, { start: 4, kolommen: [{ t: 'Datum', w: 12, datum: true }, { t: 'Inkooporder', w: 12 }, { t: 'Leverancier', w: 30 }, { t: 'Land', w: 14 }, { t: 'Rubriek', w: 36 }, { t: 'Soort', w: 20 },
    { t: 'Betaalwijze', w: 14 }, { t: 'Valuta', w: 8 }, { t: 'Bedrag in valuta', w: 16 }, { t: 'Betaald (EUR)', w: 15, eur: true, som: true }],
  rijen: ik.map((r) => [alsDatum(r.dag), r.order ? `PO ${r.order}` : '', r.wie, r.land, RUB_INKOOP[r.rub], r.wat, BETAALWIJZE[r.hoe] || BETAALWIJZE[''], r.valuta || 'EUR', r.bron === 'inkoop' ? r2(r.bedragValuta) : r2(r.bedrag), r2(r.bedrag)]) });
  wsI.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: 10 } };

  // 4. Kosten en overig
  const po = per.filter((r) => r.bron === 'post');
  if (po.length) {
    const wsK = wb.addWorksheet('Kosten en overig', { views: [{ state: 'frozen', ySplit: 4 }], properties: { tabColor: { argb: 'FFF59E0B' } } });
    titel(wsK, 'Bonnetjes, kosten en losse inkomsten', `Periode: ${periodeTekst}`, 12);
    tabel(wsK, { start: 4, kolommen: [{ t: 'Datum', w: 12, datum: true }, { t: 'Ontvangen/Uitgegeven', w: 14 }, { t: 'Categorie', w: 26 }, { t: 'Tegenpartij', w: 26 }, { t: 'Omschrijving', w: 36 }, { t: 'Factuur', w: 12 },
      { t: 'Betaalwijze', w: 14 }, { t: 'Zonder btw', w: 14, eur: true }, { t: 'Btw', w: 12, eur: true }, { t: 'Btw %', w: 7 }, { t: 'Inclusief btw', w: 15, eur: true }, { t: 'Bon', w: 6 }],
    rijen: po.map((r) => [alsDatum(r.dag), r.in ? 'Ontvangen' : 'Uitgegeven', r.cat, r.wie, r.oms, r.factuur, BETAALWIJZE[r.hoe] || BETAALWIJZE[''], r2(r.bedrag - r.btw), r2(r.btw), r.pct ?? '', r2(r.bedrag), r.bon]), totaal: false });
    wsK.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: 12 } };
  }

  // 5. Een tabblad per betaalwijze, met lopend saldo
  const naamVan = (r) => (r.bron === 'verkoop' ? RUB_VERKOOP[r.rub] : r.bron === 'post' ? r.cat : RUB_INKOOP[r.rub]);
  const ordVan = (r) => (r.bron === 'verkoop' ? (r.factuur ? `Factuur ${r.factuur}` : `Order ${r.order}`) : r.bron === 'post' ? r.factuur : `PO ${r.order}`);
  for (const [k, n] of Object.entries({ bank: 'Bank', pin: 'Pin', creditcard: 'Creditcard', contant: 'Kas (contant)', online: 'Online (webshop)', '': 'Betaalwijze onbekend' })) {
    const l = per.filter((r) => (r.hoe || '') === k); if (!l.length) continue;
    const ws = wb.addWorksheet(n, { views: [{ state: 'frozen', ySplit: 4 }], properties: { tabColor: { argb: 'FF64748B' } } });
    titel(ws, `${n}: alle ontvangsten en uitgaven`, `Periode: ${periodeTekst}${k === '' ? ' · hier is niet ingevuld hoe er betaald is' : ''}`, 8);
    tabel(ws, { start: 4, kolommen: [{ t: 'Datum', w: 12, datum: true }, { t: 'Order / factuur', w: 15 }, { t: 'Naam', w: 30 }, { t: 'Rubriek', w: 44 }, { t: 'Omschrijving', w: 30 },
      { t: 'Ontvangen', w: 14, eur: true, som: true }, { t: 'Uitgegeven', w: 14, eur: true, som: true }, { t: 'Saldo', w: 15, eur: true }],
    rijen: l.map((r) => [alsDatum(r.dag), ordVan(r), r.wie, naamVan(r), [r.bron === 'post' ? '' : r.wat, r.oms].filter(Boolean).join(' · '), r.in ? r2(r.bedrag) : null, r.in ? null : r2(r.bedrag), null]), saldoKol: [6, 7, 8] });
    ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: 8 } };
  }

  // 5b. Uitbetalingen van betaalproviders
  if (uitPer.length) {
    const wsU = wb.addWorksheet('Uitbetalingen', { views: [{ state: 'frozen', ySplit: 4 }], properties: { tabColor: { argb: 'FF0891B2' } } });
    titel(wsU, 'Uitbetalingen van Mollie, Stripe (Shopify) en Rabo Smart Pay', 'Betaald door klanten min ingehouden transactiekosten = bijgeschreven op de bank', 6);
    tabel(wsU, { start: 4, kolommen: [{ t: 'Datum op de bank', w: 15, datum: true }, { t: 'Van', w: 22 }, { t: 'Betaald door klanten', w: 20, eur: true, som: true }, { t: 'Transactiekosten', w: 17, eur: true, som: true }, { t: 'Op de bank', w: 15, eur: true, som: true }, { t: 'Klantbetalingen', w: 60 }],
      rijen: uitPer.map((u) => [alsDatum(u.datum), u.aanbieder, Number(u.bruto), Number(u.kosten), Number(u.netto), per.filter((r) => r.uitbetaling === u.id).map((r) => `Order ${r.order} ${money(r.bedrag)}`).join(', ')]) });
  }

  // 6. Voorraad
  const wsR = wb.addWorksheet('Voorraad', { views: [{ state: 'frozen', ySplit: 4 }], properties: { tabColor: { argb: 'FF7C3AED' } } });
  titel(wsR, `Voorraad tegen inkoopwaarde op ${dagNL(einde)}`, 'Aantal op voorraad × gemiddelde inkoopprijs per stuk, zonder vracht en invoerrechten', 9);
  tabel(wsR, { start: 4, kolommen: [{ t: 'Artikelnummer', w: 14 }, { t: 'Naam', w: 40 }, { t: 'Soort', w: 22 }, { t: 'Maat', w: 13 }, { t: 'Leverancier', w: 26 }, { t: 'Aantal', w: 9, som: true },
    { t: 'Inkoopprijs per stuk', w: 18, eur: true }, { t: 'Inkoopwaarde', w: 16, eur: true, som: true }, { t: 'Let op', w: 30 }],
  rijen: voorraad.map((r) => [r.a.artikelnummer || '', r.a.naam || '', SOORT_ARTIKEL[r.a.soort] || r.a.soort || '', r.a.lengte_cm && r.a.breedte_cm ? `${Number(r.a.lengte_cm)} × ${Number(r.a.breedte_cm)}` : '',
    r.a.leveranciers?.naam || '', r.aantal, r.prijs, r.waarde, r.prijs === null ? 'Geen inkoopprijs bekend' : r.schatting ? 'Inkoopprijs deels geschat' : '']) });
  wsR.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: 9 } };

  // 7. Alle regels
  const wsA = wb.addWorksheet('Alle regels', { views: [{ state: 'frozen', ySplit: 4 }] });
  titel(wsA, 'Alle geldbewegingen', `Periode: ${periodeTekst}`, 11);
  tabel(wsA, { start: 4, kolommen: [{ t: 'Datum', w: 12, datum: true }, { t: 'Ontvangen/Uitgegeven', w: 14 }, { t: 'Rubriek', w: 44 }, { t: 'Order / factuur', w: 15 }, { t: 'Naam', w: 30 }, { t: 'Land', w: 14 },
    { t: 'Betaalwijze', w: 14 }, { t: 'Omschrijving', w: 30 }, { t: 'Zonder btw', w: 14, eur: true }, { t: 'Btw', w: 12, eur: true }, { t: 'Inclusief btw', w: 15, eur: true }],
  rijen: per.map((r) => [alsDatum(r.dag), r.in ? 'Ontvangen' : 'Uitgegeven', naamVan(r), ordVan(r), r.wie, r.land, BETAALWIJZE[r.hoe] || BETAALWIJZE[''], [r.bron === 'post' ? '' : r.wat, r.oms].filter(Boolean).join(' · '), r2(r.bedrag - r.btw), r2(r.btw), r2(r.bedrag)]), totaal: false });
  wsA.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: 11 } };

  const buf = await wb.xlsx.writeBuffer();
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = `kasboek-koreman-${van || 'begin'}-tot-${tot || vandaag()}.xlsx`; a.click();
}
