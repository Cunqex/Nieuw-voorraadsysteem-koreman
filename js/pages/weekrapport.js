// Visueel weekrapport (#/marketing/rapport bij soort 'week').
// Alle cijfers komen uit marketing_historie (per week, per metriek). De tekst van het rapport staat onderaan, inklapbaar.
// Oorzaken en acties worden afgeleid uit de cijfers zelf en gekoppeld aan open aanbevelingen en Google Ads-wijzigingen.
import { esc, num, money, datum } from '../ui.js?v=20261223140157';

// Kleuren voor reeksen (vaste volgorde, kleurenblind-veilige set): advertenties, gratis Google, direct.
const KL = { ads: '#2a78d6', org: '#eb6834', dir: '#1baf7a', nu: '#2a78d6', vorig: '#9ec5f4', vs: '#c6cadd' };

const dag = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
const kortDatum = (d, jaar) => new Date(d + 'T12:00:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', ...(jaar ? { year: 'numeric' } : {}) });
const wkLabel = (w) => new Date(w + 'T12:00:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });
const pct = (nu, was) => (was ? ((nu - was) / Math.abs(was)) * 100 : null);
const pctTxt = (p) => (p === null || !Number.isFinite(p) ? 'nieuw' : `${p > 0 ? '+' : ''}${p.toFixed(Math.abs(p) < 10 ? 1 : 0).replace('.', ',')}%`);
const eur = (v) => money(v);
const eur0 = (v) => '€ ' + num(Math.round(v));

// Laatst getekende inzichten, voor de pop-up
let laatste = { inz: [], ctx: null };

// ---------- Cijfers per week ----------
function bouwData(hist) {
  const wk = new Map();
  hist.forEach((h) => {
    const w = String(h.week).slice(0, 10);
    if (!wk.has(w)) wk.set(w, {});
    wk.get(w)[h.metriek] = { v: Number(h.waarde), d: h.detail || {} };
  });
  const weken = [...wk.keys()].sort();
  const get = (w, m) => wk.get(w)?.[m];
  const v = (w, m) => (get(w, m) ? get(w, m).v : null);
  const betrok = (w) => { const x = get(w, 'advertentiebezoek_nl_be_de'); return x && x.v ? (x.d.betrokken_sessies / x.v) * 100 : null; };
  const cpc = (w) => { const k = v(w, 'kosten'), c = v(w, 'klikken'); return k != null && c ? k / c : null; };
  return { weken, get, v, betrok, cpc };
}

// ---------- KPI-tegels ----------
// richting: 1 = hoger is beter, -1 = lager is beter, 0 = neutraal
function tegel({ titel, icoon, nu, was, gem, fmt = num, richting = 1, reeks = [], noot = '', grijs = false }) {
  const p = pct(nu, was);
  let toon = 'neutraal';
  if (!grijs && p !== null && Math.abs(p) >= 3 && richting) toon = (p > 0) === (richting > 0) ? 'goed' : 'slecht';
  const pijl = p === null ? '' : p > 0 ? '▲' : p < 0 ? '▼' : '■';
  const gemP = gem ? pct(nu, gem) : null;
  return `<div class="wr-tegel wr-${grijs ? 'grijs' : toon}">
    <div class="wr-t-kop"><i data-lucide="${icoon}"></i><span>${esc(titel)}</span></div>
    <div class="wr-t-waarde">${nu == null ? '–' : fmt(nu)}</div>
    ${grijs ? `<div class="wr-t-delta wr-d-grijs">${esc(noot)}</div>` : `<div class="wr-t-delta"><span class="wr-pijl">${pijl}</span> ${pctTxt(p)} <span class="muted">t.o.v. vorige week (${was == null ? '–' : fmt(was)})</span></div>`}
    ${!grijs && gemP !== null ? `<div class="wr-t-gem small muted">${pctTxt(gemP)} t.o.v. gemiddelde van 4 weken</div>` : ''}
    ${reeks.length > 1 ? sparkline(reeks, fmt) : ''}
    ${!grijs && noot ? `<div class="wr-t-noot small">${esc(noot)}</div>` : ''}
  </div>`;
}
function sparkline(reeks, fmt) {
  const p = reeks.filter((x) => x.y != null);
  if (p.length < 2) return '';
  const W = 160, H = 34, ys = p.map((x) => x.y);
  let lo = Math.min(...ys), hi = Math.max(...ys); if (lo === hi) { lo -= 1; hi += 1; }
  const X = (i) => 2 + (i * (W - 4)) / (p.length - 1), Y = (y) => 3 + (1 - (y - lo) / (hi - lo)) * (H - 6);
  const d = p.map((q, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(q.y).toFixed(1)}`).join(' ');
  const l = p.length - 1;
  return `<svg class="wr-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="${d}" vector-effect="non-scaling-stroke"/><circle cx="${X(l)}" cy="${Y(p[l].y)}" r="2.5"/></svg>
    <div class="wr-spark-as small muted"><span>${wkLabel(p[0].x)}</span><span>${p.length} weken</span></div>`;
}

const aanvrNoot = (x) => (!x ? '' : [x.d.formulier_bezoeken ? `${num(x.d.formulier_bezoeken)} bezoekers bekeken het formulier (${Math.round((x.v / x.d.formulier_bezoeken) * 100)}% verstuurde het)` : '', x.d.let_op ? `Let op: ${x.d.let_op}` : ''].filter(Boolean).join(' · '));

// ---------- Kolommen per week (meerdere reeksen naast elkaar) ----------
function kolommen(weken, reeksen, { nuWeek } = {}) {
  const W = 1200, H = 230, L = 34, R = 10, T = 18, B = 28;
  const hi = Math.max(1, ...reeksen.flatMap((r) => r.data.map((v) => v || 0)));
  const top = Math.ceil(hi / 2) * 2 || 2;
  const slot = (W - L - R) / weken.length, bw = Math.min(16, (slot - 10) / reeksen.length);
  const Y = (v) => T + (1 - v / top) * (H - T - B);
  const ticks = [0, top / 2, top];
  return `<div class="wr-grafiek"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Aanvragen per week">
    ${ticks.map((t) => `<line x1="${L}" x2="${W - R}" y1="${Y(t)}" y2="${Y(t)}" class="wr-grid"/><text x="${L - 8}" y="${Y(t) + 4}" class="wr-as-txt" text-anchor="end">${num(t)}</text>`).join('')}
    ${weken.map((w, i) => {
      const x0 = L + i * slot + (slot - bw * reeksen.length - 2 * (reeksen.length - 1)) / 2;
      return `${w === nuWeek ? `<rect x="${L + i * slot + 2}" y="${T}" width="${slot - 4}" height="${H - T - B}" class="wr-nu-band"/>` : ''}
        ${reeksen.map((r, j) => { const v = r.data[i]; if (v == null) return ''; const h = Math.max(v ? 2 : 0, (H - B) - Y(v)); const x = x0 + j * (bw + 2);
          return `<rect x="${x}" y="${(H - B) - h}" width="${bw}" height="${h}" rx="3" fill="${r.kleur}" data-tip="${esc(`<b>Week ${kortDatum(w)} t/m ${kortDatum(dag(w, 6), true)}</b><div><i style="background:${r.kleur}"></i>${esc(r.naam)}: <b>${num(v)}</b></div>${r.extra?.[i] ? `<div>${esc(r.extra[i])}</div>` : ''}`)}"/>${v ? `<text x="${x + bw / 2}" y="${(H - B) - h - 4}" class="wr-as-txt" text-anchor="middle">${num(v)}</text>` : ''}`; }).join('')}
        <text x="${L + i * slot + slot / 2}" y="${H - 8}" class="wr-as-txt" text-anchor="middle">${wkLabel(w)}</text>`;
    }).join('')}
  </svg></div>
  <div class="wr-legenda">${reeksen.map((r) => `<span><i style="background:${r.kleur}"></i>${esc(r.naam)}</span>`).join('')}<span class="muted">· lichte band = deze week</span></div>`;
}

// ---------- Lijngrafiek met meerdere reeksen, hover per week ----------
function lijnen(weken, reeksen, { fmt = num, nuWeek } = {}) {
  const W = 760, H = 240, L = 46, R = 14, T = 14, B = 28;
  const alle = reeksen.flatMap((r) => r.data).filter((v) => v != null);
  if (!alle.length) return '<p class="muted">Nog geen cijfers.</p>';
  const hi = Math.max(...alle) * 1.1 || 1;
  const X = (i) => L + (weken.length === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (weken.length - 1));
  const Y = (v) => T + (1 - v / hi) * (H - T - B);
  const stappen = 4, ticks = [...Array(stappen + 1)].map((_, i) => (hi / stappen) * i);
  const ni = weken.indexOf(nuWeek);
  return `<div class="wr-grafiek" data-hover>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Verloop per week">
      ${ticks.map((t) => `<line x1="${L}" x2="${W - R}" y1="${Y(t)}" y2="${Y(t)}" class="wr-grid"/><text x="${L - 8}" y="${Y(t) + 4}" class="wr-as-txt" text-anchor="end">${num(Math.round(t))}</text>`).join('')}
      ${ni >= 0 ? `<rect x="${X(ni) - 14}" y="${T}" width="28" height="${H - T - B}" class="wr-nu-band"/>` : ''}
      ${weken.map((w, i) => (i % Math.ceil(weken.length / 8) === 0 || i === weken.length - 1 ? `<text x="${X(i)}" y="${H - 8}" class="wr-as-txt" text-anchor="middle">${wkLabel(w)}</text>` : '')).join('')}
      ${reeksen.map((r) => {
        const d = r.data.map((v, i) => (v == null ? null : `${X(i).toFixed(1)},${Y(v).toFixed(1)}`)).filter(Boolean).map((p, i) => (i ? 'L' : 'M') + p).join(' ');
        return `<path d="${d}" fill="none" stroke="${r.kleur}" stroke-width="2" stroke-linejoin="round"/>
          ${r.data.map((v, i) => (v == null ? '' : `<circle cx="${X(i)}" cy="${Y(v)}" r="${i === ni ? 4.5 : 3}" fill="${r.kleur}" stroke="#fff" stroke-width="2"/>`)).join('')}`;
      }).join('')}
      ${weken.map((w, i) => `<rect x="${X(i) - (W - L - R) / Math.max(weken.length - 1, 1) / 2}" y="${T}" width="${(W - L - R) / Math.max(weken.length - 1, 1)}" height="${H - T - B}" fill="transparent" data-tip="${esc(`<b>Week ${kortDatum(w)} t/m ${kortDatum(dag(w, 6), true)}</b>` + reeksen.map((r) => `<div><i style="background:${r.kleur}"></i>${esc(r.naam)}: <b>${r.data[i] == null ? '–' : fmt(r.data[i])}</b></div>`).join(''))}" data-x="${X(i) / W}"/>`).join('')}
    </svg>
    <div class="wr-lijn" hidden></div>
  </div>
  <div class="wr-legenda">${reeksen.map((r) => `<span><i style="background:${r.kleur}"></i>${esc(r.naam)}</span>`).join('')}<span class="muted">· lichte band = deze week</span></div>`;
}

// ---------- Horizontale balken: deze week tegenover vorige week ----------
function balkenNuVorig(rijen, { fmt = eur0 } = {}) {
  const max = Math.max(1, ...rijen.flatMap((r) => [r.nu || 0, r.was || 0]));
  return `<div class="wr-balken">${rijen.map((r) => {
    const p = pct(r.nu, r.was);
    const cls = r.richting && p !== null && Math.abs(p) >= 5 ? ((p > 0) === (r.richting > 0) ? 'goed' : 'slecht') : 'neutraal';
    return `<div class="wr-balk-rij">
      <div class="wr-balk-naam">${esc(r.naam)}${r.sub ? `<div class="small muted">${esc(r.sub)}</div>` : ''}</div>
      <div class="wr-balk-paar">
        <div class="wr-balk" data-tip="${esc(`<b>${esc(r.naam)}</b><div>Deze week: <b>${fmt(r.nu || 0)}</b></div><div>Vorige week: <b>${fmt(r.was || 0)}</b></div>`)}"><span style="width:${((r.nu || 0) / max) * 68}%;background:${r.kleur || KL.nu}"></span><b>${fmt(r.nu || 0)}</b></div>
        <div class="wr-balk wr-balk-vorig"><span style="width:${((r.was || 0) / max) * 68}%;background:${r.kleurVorig || KL.vorig}"></span><em>${fmt(r.was || 0)}</em></div>
      </div>
      <div class="wr-balk-delta wr-${cls}">${p === null ? 'nieuw' : `${p > 0 ? '▲' : p < 0 ? '▼' : '■'} ${pctTxt(p)}`}</div>
    </div>`;
  }).join('')}</div>
  <div class="wr-legenda"><span><i style="background:${KL.nu}"></i>Deze week</span><span><i style="background:${KL.vorig}"></i>Vorige week</span></div>`;
}

// ---------- Inzichten: wat veranderde, waarom, wat te doen ----------
function inzichten(D, nu, vw, extra) {
  const uit = [];
  const v = (m, w = nu) => D.v(w, m);
  const det = (m, w = nu) => D.get(w, m)?.d || {};
  const add = (o) => uit.push(o);

  // Meting van afspraken
  const afsp = D.get(nu, 'afspraken');
  if (afsp && !afsp.v) {
    const ov = afsp.d.overige_conversies || {};
    const signalen = Object.entries(ov).filter(([, x]) => Number(x) > 0).map(([k, x]) => `${num(x)}× ${k}`).join(', ');
    add({ soort: 'slecht', prio: 0, titel: 'Showroomafspraken worden niet gemeten',
      wat: `Google Ads telde deze week 0 echte showroomafspraken${signalen ? `, terwijl er wel signalen waren: ${signalen}` : ''}.`,
      waarom: D.get(nu, 'aanvragen_showroom')
        ? `Op de website zelf zien we wel ${num(D.v(nu, 'aanvragen_showroom'))} showroomafspraken en ${num(D.v(nu, 'aanvragen_reiniging') || 0)} reinigingsaanvragen (bedankpagina's). Google Ads telt die nog niet mee, omdat de conversie nog niet op de bedankpagina's is ingesteld. Daardoor stuurt Google de advertenties blind.`
        : 'Sinds de overstap naar Shopify (juli 2026) komen de formulieren niet meer als conversie binnen. 0 betekent dus "niet gemeten", niet "geen afspraken". Daardoor stuurt Google de advertenties nu blind.',
      acties: [{ t: 'Warre: conversies in Google Ads en GA4 instellen op /pages/showroom-bedankt en /pages/reiniging-reparatie-bedankt' }, { a: 1 }, { a: 31 }, { w: '16' }] });
  }

  // Aanvragen via de website (bedankpagina's)
  for (const [m, naam, form] of [['aanvragen_showroom', 'Showroomafspraken via de website', 'showroomformulier'], ['aanvragen_reiniging', 'Reiniging- en reparatieaanvragen', 'reinigingsformulier']]) {
    const x = D.get(nu, m); if (!x) continue;
    const was = D.v(vw, m), p = pct(x.v, was), fb = x.d.formulier_bezoeken;
    const gem = D.weken.filter((w) => w < nu).slice(-4).map((w) => D.v(w, m)).filter((y) => y != null);
    const g4 = gem.length ? gem.reduce((s2, y) => s2 + y, 0) / gem.length : null;
    const conv = fb ? Math.round((x.v / fb) * 100) : null;
    if (x.d.let_op) {
      add({ soort: 'let', prio: 1, titel: `${naam}: ${num(x.v)} deze week, maar let op`, wat: `${num(x.v)} keer verstuurd (vorige week ${was == null ? '–' : num(was)}). ${x.d.let_op}.`,
        waarom: 'Als iemand het formulier test of de bedankpagina ververst, telt dat ook mee. Het echte aantal is waarschijnlijk lager; kijk in de mailbox hoeveel aanvragen er echt binnenkwamen.',
        acties: [{ t: 'Vergelijk met het aantal aanvragen in de mailbox' }] });
    } else if (fb && fb >= 8 && x.v === 0) {
      add({ soort: 'slecht', prio: 1, titel: `${num(fb)} bezoekers bekeken het ${form}, niemand verstuurde het`, wat: `Bezoekers openden het ${form}, maar niemand rondde het af.`,
        waarom: 'Mogelijke oorzaken: het formulier is te lang of onduidelijk, werkt niet goed op de telefoon, of mensen bellen of appen liever. Eén week met 0 kan ook toeval zijn bij zulke kleine aantallen.',
        acties: [{ t: `Test het ${form} zelf op je telefoon` }, { t: 'Zet een belknop en WhatsApp-knop naast het formulier' }] });
    } else if (p !== null && Math.abs(p) >= 25 && (x.v + (was || 0)) >= 3) {
      add({ soort: p > 0 ? 'goed' : 'slecht', prio: 2, titel: `${naam} ${pctTxt(p)}`,
        wat: `${num(x.v)} verstuurd, vorige week ${num(was)}${g4 != null ? `, gemiddeld ${String(Math.round(g4 * 10) / 10).replace('.', ',')} per week` : ''}.${conv != null ? ` ${conv}% van de ${num(fb)} formulierbezoeken werd verstuurd.` : ''}`,
        waarom: p > 0 ? 'Meer mensen vonden en gebruikten het formulier. Kijk welk kanaal (advertenties of gratis Google) deze week groeide.' : 'Minder bezoek aan het formulier of minder mensen die het afronden.',
        acties: [] });
    }
  }

  // Klikken en betrokkenheid
  const kl = v('klikken'), klW = v('klikken', vw), be = D.betrok(nu), beW = D.betrok(vw);
  const pKl = pct(kl, klW), dBe = be != null && beW != null ? be - beW : null;
  if (pKl !== null && pKl >= 15 && dBe !== null && dBe <= -5) {
    const yt = det('klikken').pmax_youtube_klikken;
    add({ soort: 'let', prio: 1, titel: `Meer klikken (${pctTxt(pKl)}), maar minder betrokken bezoekers (${Math.round(be)}% was ${Math.round(beW)}%)`,
      wat: `Er kwamen ${num(kl - klW)} klikken bij, terwijl het geld bijna gelijk bleef. Van het advertentiebezoek uit NL/BE/DE bleef een kleiner deel echt op de site.`,
      waarom: yt ? `${num(yt)} van de ${num(kl)} klikken (${Math.round((yt / kl) * 100)}%) kwamen via Performance Max op YouTube. Dat zijn goedkope klikken van mensen die vaak per ongeluk of uit nieuwsgierigheid klikken en snel weer weg zijn.` : 'Waarschijnlijk meer goedkope klikken uit brede campagnes (Performance Max/YouTube) die minder gericht zijn.',
      acties: [{ a: 2 }, { w: '11' }] });
  } else if (pKl !== null && Math.abs(pKl) >= 15) {
    add({ soort: pKl > 0 ? 'goed' : 'let', prio: 3, titel: `Klikken op advertenties ${pctTxt(pKl)}`,
      wat: `${num(kl)} klikken, vorige week ${num(klW)}.`,
      waarom: pKl > 0 ? 'Meer mensen zagen en klikten op de advertenties.' : 'Minder vertoningen of een lager bod; controleer of een campagne is gepauzeerd of het budget op is.',
      acties: [{ link: '#/marketing/oordeel', t: 'Bekijk Oordeel Google Ads' }] });
  }

  // Kosten per campagne
  const pc = det('kosten').per_campagne || {}, pcW = det('kosten', vw).per_campagne || {};
  const camp = Object.keys({ ...pc, ...pcW }).map((k) => ({ k, nu: Number(pc[k] || 0), was: Number(pcW[k] || 0) })).map((x) => ({ ...x, d: x.nu - x.was }));
  const grootste = [...camp].sort((a, b) => Math.abs(b.d) - Math.abs(a.d))[0];
  if (grootste && Math.abs(grootste.d) >= 10) {
    const p = pct(grootste.nu, grootste.was);
    add({ soort: 'neutraal', prio: 4, titel: `${grootste.k}: ${grootste.d > 0 ? 'meer' : 'minder'} uitgegeven (${pctTxt(p)})`,
      wat: `${eur(grootste.nu)} deze week tegen ${eur(grootste.was)} vorige week (${grootste.d > 0 ? '+' : '−'}${eur(Math.abs(grootste.d))}).`,
      waarom: grootste.d < 0 ? 'Zoekwoorden zijn gepauzeerd of uitgesloten, of er werd minder gezocht. Bij Branding betekent minder kosten vaak dat er minder op de naam Koreman is gezocht.' : 'Meer vertoningen of duurdere klikken. Kijk of de extra kosten ook extra afspraken of verkopen opleveren.',
      acties: [{ link: '#/marketing/oordeel?deel=logboek', t: 'Bekijk de wijzigingen in Google Ads' }] });
  }

  // Gratis Google-bezoek
  const og = v('organisch_bezoek_nl_be_de'), ogW = v('organisch_bezoek_nl_be_de', vw), pOg = pct(og, ogW);
  if (pOg !== null && Math.abs(pOg) >= 8) {
    add({ soort: pOg > 0 ? 'goed' : 'slecht', prio: 2, titel: `Gratis bezoek via Google (NL/BE/DE) ${pctTxt(pOg)}`,
      wat: `${num(og)} bezoeken, vorige week ${num(ogW)}.${det('organisch_bezoek_nl_be_de', vw).omzet ? ` Vorige week leverde dit kanaal ${eur0(det('organisch_bezoek_nl_be_de', vw).omzet)} op, deze week ${eur0(det('organisch_bezoek_nl_be_de').omzet || 0)}.` : ''}`,
      waarom: pOg < 0 ? 'Mogelijke oorzaken: minder zoekvraag in december (feestdagen), of pagina\'s die in Google zijn gezakt. Eén week zegt weinig; let op als het twee weken achter elkaar daalt.' : 'Pagina\'s worden beter gevonden of er werd meer gezocht op tapijt- en reinigingsonderwerpen.',
      acties: pOg < 0 ? [{ link: '#/marketing/zoekwoorden', t: 'Controleer de posities bij Zoekwoorden' }, { link: '#/marketing/aanbevelingen', t: 'Pak een SEO-aanbeveling op' }] : [{ link: '#/marketing/zoekwoorden', t: 'Bekijk welke zoekwoorden stegen' }] });
  }

  // Direct bezoek
  const di = v('direct_bezoek_nl_be_de'), diW = v('direct_bezoek_nl_be_de', vw), pDi = pct(di, diW);
  if (pDi !== null && Math.abs(pDi) >= 10) {
    add({ soort: pDi > 0 ? 'goed' : 'neutraal', prio: 5, titel: `Direct bezoek (adres zelf ingetypt) ${pctTxt(pDi)}`,
      wat: `${num(di)} bezoeken, vorige week ${num(diW)}.`,
      waarom: pDi > 0 ? 'Meer mensen kennen de naam en gaan rechtstreeks naar de site, bijvoorbeeld na een beurs, drukwerk, een bezoek aan de showroom of een aanbeveling.' : 'Minder terugkerende bezoekers of minder naamsbekendheidsmomenten deze week.',
      acties: [] });
  }

  // Webshop
  const wo = v('webshop_omzet'), woW = v('webshop_omzet', vw), wa = v('webshop_aankopen'), waW = v('webshop_aankopen', vw), pWo = pct(wo, woW);
  if (pWo !== null && Math.abs(pWo) >= 20) {
    const gem4 = D.weken.filter((w) => w <= nu).slice(-4).map((w) => D.v(w, 'webshop_omzet') || 0);
    add({ soort: pWo > 0 ? 'goed' : 'let', prio: 3, titel: `Webshopomzet ${pctTxt(pWo)}`,
      wat: `${num(wa)} aankopen voor ${eur0(wo)}, vorige week ${num(waW)} voor ${eur0(woW)}. Gemiddeld de laatste 4 weken: ${eur0(gem4.reduce((s, x) => s + x, 0) / gem4.length)} per week.`,
      waarom: 'De webshop heeft weinig aankopen per week. Eén groot tapijt meer of minder maakt al een groot verschil, dus kijk vooral naar het gemiddelde over meerdere weken.',
      acties: [] });
  }

  // Botverkeer uit de VS
  const vs = D.get(nu, 'actieve_gebruikers_vs');
  if (vs && vs.v > 200 && vs.d.gem_duur_sec != null && vs.d.gem_duur_sec < 5) {
    add({ soort: 'let', prio: 6, titel: `${num(vs.v)} "bezoekers" uit de VS blijven gemiddeld ${String(vs.d.gem_duur_sec).replace('.', ',')} seconde`,
      wat: `Ze tellen mee in het totaal van ${num(v('actieve_gebruikers_totaal'))} gebruikers.`,
      waarom: 'Zo kort bezoek is vrijwel zeker automatisch verkeer (bots). Daarom kijkt dit rapport alleen naar Nederland, België en Duitsland.',
      acties: [{ t: 'Laat in Google Analytics een filter op botverkeer zetten (Warketeer)' }] });
  }

  extra.forEach((x) => add(x));
  return uit.sort((a, b) => a.prio - b.prio);
}

// Eén actie omzetten naar soort, tekst, status en link (zelfde gegevens voor kaart, lijst en pop-up)
function actieInfo(x, ctx) {
  if (x.a) {
    const a = ctx.aanb.get(x.a);
    if (!a) return null;
    return { soort: 'a', titel: a.titel, label: `Aanbeveling ${x.a}`, status: a.status, kleur: a.status === 'uitgevoerd' ? 'green' : a.status === 'open' ? 'orange' : 'blue', href: '#/marketing/aanbevelingen', linkTxt: 'Naar Aanbevelingen' };
  }
  if (x.w) {
    const w = ctx.wijz.get(String(x.w));
    if (!w) return null;
    return { soort: 'w', titel: w.onderwerp, label: `Ads-wijziging ${w.nr}`, status: w.status, kleur: /uitgevoerd/.test(w.status) ? 'green' : /mislukt|handmatig/.test(w.status) ? 'red' : 'blue', href: '#/marketing/oordeel?deel=logboek', linkTxt: 'Naar het logboek' };
  }
  if (x.link) return { soort: 'link', titel: x.t, href: x.link, linkTxt: 'Openen' };
  return { soort: 't', titel: x.t };
}
const badgeVan = (i) => (i.label ? `<span class="badge ${i.kleur}">${esc(i.label)} · ${esc(i.status)}</span>` : '');

// Actiesoorten voor de actielijst (kolommen naast elkaar)
const SOORTEN = [
  ['t', 'Zelf doen of laten regelen', 'check-square'],
  ['a', 'Aanbevelingen: beslissen', 'lightbulb'],
  ['w', 'Google Ads-wijzigingen', 'megaphone'],
  ['link', 'Even bekijken', 'eye'],
];
const IC = { goed: 'trending-up', slecht: 'trending-down', let: 'alert-triangle', neutraal: 'info' };
const LB = { goed: 'Beter', slecht: 'Slechter', let: 'Let op', neutraal: 'Verschuiving' };
const labelHtml = (soort) => `<span class="wr-i-label"><i data-lucide="${IC[soort]}"></i> ${LB[soort]}</span>`;

// Kaart in het raster: kop, korte samenvatting en de status van de gekoppelde acties
function inzichtKaart(i, n, ctx) {
  const info = i.acties.map((a) => actieInfo(a, ctx)).filter(Boolean);
  const tel = new Map();
  info.forEach((x) => {
    const [t, k] = x.label ? [x.status, x.kleur] : x.soort === 'link' ? ['bekijken', ''] : ['te doen', ''];
    const key = `${k}|${t}`; tel.set(key, (tel.get(key) || 0) + 1);
  });
  const pills = [...tel].map(([key, c]) => { const [k, t] = key.split('|'); return `<span class="badge ${k}">${c}× ${esc(t)}</span>`; }).join('');
  return `<button type="button" class="wr-kaart wr-i-${i.soort}" data-inzicht="${n}" aria-haspopup="dialog">
    <div class="wr-kaart-kop">${labelHtml(i.soort)}<i data-lucide="maximize-2" class="wr-kaart-open"></i></div>
    <h4>${esc(i.titel)}</h4>
    <p class="wr-kaart-wat">${esc(i.wat)}</p>
    <div class="wr-kaart-voet">${info.length ? `<span class="wr-kaart-aantal"><i data-lucide="list-checks"></i> ${info.length} actie${info.length === 1 ? '' : 's'}</span>${pills}` : '<span class="wr-kaart-aantal muted">Geen actie nodig</span>'}</div>
  </button>`;
}

// Inhoud van de pop-up: alles over één onderwerp
function inzichtDetail(i, ctx) {
  const info = i.acties.map((a) => actieInfo(a, ctx)).filter(Boolean);
  const sIc = Object.fromEntries(SOORTEN.map(([k, , ic]) => [k, ic]));
  return `<div class="wr-pop-kop wr-i-${i.soort}">${labelHtml(i.soort)}<h3>${esc(i.titel)}</h3></div>
    <div class="wr-pop-blokken">
      <section class="wr-pop-blok"><div class="wr-i-sub"><i data-lucide="eye"></i> Wat zie je</div><p>${esc(i.wat)}</p></section>
      <section class="wr-pop-blok"><div class="wr-i-sub"><i data-lucide="search"></i> Waarschijnlijke oorzaak</div><p>${esc(i.waarom)}</p></section>
    </div>
    <div class="wr-i-sub wr-pop-actiekop"><i data-lucide="list-checks"></i> Wat kun je doen</div>
    ${info.length ? `<div class="wr-pop-acties">${info.map((x) => `<div class="wr-pop-actie">
        <i data-lucide="${sIc[x.soort]}"></i>
        <div class="wr-pop-actie-tekst"><div>${esc(x.titel)}</div>${badgeVan(x)}</div>
        ${x.href ? `<a class="btn small" href="${x.href}" data-sluit>${esc(x.linkTxt)} <i data-lucide="arrow-right"></i></a>` : ''}
      </div>`).join('')}</div>` : '<p class="muted">Geen actie nodig; alleen ter informatie.</p>'}`;
}

// Tekstsecties uit de markdown halen (## Kop)
function sectie(md, kop) {
  const m = String(md || '').split(/\n(?=## )/).find((s) => s.replace(/^## /, '').toLowerCase().startsWith(kop.toLowerCase()));
  return m ? m.replace(/^## [^\n]*\n?/, '').trim() : '';
}

// =====================================================================
export function renderWeekRapport(r, hist, aanbLijst, wijzLijst, markdown) {
  const D = bouwData(hist);
  const tot = String(r.aangemaakt_op).slice(0, 10);
  const nu = [...D.weken].reverse().find((w) => dag(w, 6) < tot) || D.weken[D.weken.length - 1];
  if (!nu) return `<article class="card mk-rapport">${markdown(r.inhoud_md)}</article>`;
  const vw = dag(nu, -7);
  const tot4 = D.weken.filter((w) => w < nu).slice(-4);
  const gem4 = (f) => { const xs = tot4.map(f).filter((x) => x != null); return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null; };
  const reeks = (f) => D.weken.filter((w) => w <= nu).slice(-10).map((w) => ({ x: w, y: f(w) }));
  const m = (k) => (w) => D.v(w, k);
  const ctx = { aanb: new Map(aanbLijst.map((a) => [a.id, a])), wijz: new Map(wijzLijst.map((w) => [String(w.nr), w])) };

  const afsp = D.get(nu, 'afspraken');
  const kpis = [
    tegel({ titel: 'Google Ads-kosten', icoon: 'wallet', nu: D.v(nu, 'kosten'), was: D.v(vw, 'kosten'), gem: gem4(m('kosten')), fmt: eur, richting: 0, reeks: reeks(m('kosten')) }),
    tegel({ titel: 'Klikken op advertenties', icoon: 'mouse-pointer-click', nu: D.v(nu, 'klikken'), was: D.v(vw, 'klikken'), gem: gem4(m('klikken')), richting: 1, reeks: reeks(m('klikken')) }),
    tegel({ titel: 'Kosten per klik', icoon: 'coins', nu: D.cpc(nu), was: D.cpc(vw), gem: gem4(D.cpc), fmt: eur, richting: -1, reeks: reeks(D.cpc), noot: D.betrok(nu) < D.betrok(vw) - 5 ? 'Goedkoper, maar de bezoekers zijn minder betrokken' : '' }),
    ...(D.get(nu, 'aanvragen_showroom') ? [
      tegel({ titel: 'Showroomafspraken (website)', icoon: 'calendar-check', nu: D.v(nu, 'aanvragen_showroom'), was: D.v(vw, 'aanvragen_showroom'), gem: gem4(m('aanvragen_showroom')), richting: 1, reeks: reeks(m('aanvragen_showroom')), noot: aanvrNoot(D.get(nu, 'aanvragen_showroom')) }),
      tegel({ titel: 'Reiniging- en reparatieaanvragen', icoon: 'sparkles', nu: D.v(nu, 'aanvragen_reiniging'), was: D.v(vw, 'aanvragen_reiniging'), gem: gem4(m('aanvragen_reiniging')), richting: 1, reeks: reeks(m('aanvragen_reiniging')), noot: aanvrNoot(D.get(nu, 'aanvragen_reiniging')) }),
    ] : [tegel({ titel: 'Afspraken via Google Ads', icoon: 'calendar-check', nu: afsp?.v ?? null, grijs: !!(afsp && !afsp.v), noot: 'Niet gemeten: de formuliermeting is kapot' })]),
    tegel({ titel: 'Advertentiebezoek NL/BE/DE', icoon: 'megaphone', nu: D.v(nu, 'advertentiebezoek_nl_be_de'), was: D.v(vw, 'advertentiebezoek_nl_be_de'), gem: gem4(m('advertentiebezoek_nl_be_de')), richting: 1, reeks: reeks(m('advertentiebezoek_nl_be_de')) }),
    tegel({ titel: 'Betrokken advertentiebezoek', icoon: 'eye', nu: D.betrok(nu), was: D.betrok(vw), gem: gem4(D.betrok), fmt: (x) => `${Math.round(x)}%`, richting: 1, reeks: reeks(D.betrok), noot: 'Deel van de bezoekers dat langer dan 10 seconden blijft of verder klikt' }),
    tegel({ titel: 'Gratis Google-bezoek NL/BE/DE', icoon: 'search', nu: D.v(nu, 'organisch_bezoek_nl_be_de'), was: D.v(vw, 'organisch_bezoek_nl_be_de'), gem: gem4(m('organisch_bezoek_nl_be_de')), richting: 1, reeks: reeks(m('organisch_bezoek_nl_be_de')) }),
    tegel({ titel: 'Webshopomzet', icoon: 'shopping-bag', nu: D.v(nu, 'webshop_omzet'), was: D.v(vw, 'webshop_omzet'), gem: gem4(m('webshop_omzet')), fmt: eur0, richting: 1, reeks: reeks(m('webshop_omzet')), noot: `${num(D.v(nu, 'webshop_aankopen') || 0)} aankopen (vorige week ${num(D.v(vw, 'webshop_aankopen') || 0)})` }),
  ];

  // Grafiek: bezoek per kanaal
  const tien = D.weken.filter((w) => w <= nu).slice(-10);
  const kanaal = lijnen(tien, [
    { naam: 'Advertenties', kleur: KL.ads, data: tien.map(m('advertentiebezoek_nl_be_de')) },
    { naam: 'Gratis via Google', kleur: KL.org, data: tien.map(m('organisch_bezoek_nl_be_de')) },
    { naam: 'Direct (adres ingetypt)', kleur: KL.dir, data: tien.map(m('direct_bezoek_nl_be_de')) },
  ], { nuWeek: nu });

  // Kosten per campagne
  const pc = D.get(nu, 'kosten')?.d.per_campagne || {}, pcW = D.get(vw, 'kosten')?.d.per_campagne || {};
  const ytK = D.get(nu, 'klikken')?.d.pmax_youtube_klikken;
  const campRijen = Object.keys({ ...pc, ...pcW }).map((k) => ({ naam: k, nu: Number(pc[k] || 0), was: Number(pcW[k] || 0), richting: 0,
    sub: k === 'Performance Max' && ytK ? `${num(ytK)} klikken via YouTube` : '' })).sort((a, b) => b.nu - a.nu);
  const totK = campRijen.reduce((s, x) => s + x.nu, 0);

  // Landen
  const land = [['nl', 'Nederland'], ['be', 'België'], ['de', 'Duitsland'], ['vs', 'Verenigde Staten']].map(([k, n]) => {
    const x = D.get(nu, 'actieve_gebruikers_' + k);
    const bot = k === 'vs';
    return { naam: n, nu: x?.v || 0, was: D.v(vw, 'actieve_gebruikers_' + k) || 0, richting: bot ? 0 : 1,
      sub: x?.d.gem_duur_sec != null ? `gem. ${String(Math.round(x.d.gem_duur_sec * 10) / 10).replace('.', ',')} sec per bezoek${bot ? ' · grotendeels bots' : ''}` : (bot ? 'grotendeels bots' : ''),
      kleur: bot ? KL.vs : KL.nu, kleurVorig: bot ? '#e3e5ef' : KL.vorig };
  });

  const inz = inzichten(D, nu, vw, []);
  const acties = [];
  const gezien = new Set();
  inz.forEach((i, n) => i.acties.forEach((a) => { const k = JSON.stringify(a); const info = actieInfo(a, ctx); if (info && !gezien.has(k)) { gezien.add(k); acties.push({ ...info, n, bij: i }); } }));
  laatste = { inz, ctx };
  const samenv = sectie(r.inhoud_md, 'Samenvatting');
  const ontbrak = sectie(r.inhoud_md, 'Wat ontbrak');
  const goed = inz.filter((i) => i.soort === 'goed').length, slecht = inz.filter((i) => i.soort === 'slecht' || i.soort === 'let').length;

  return `
  <div class="wr">
    <section class="card wr-kop">
      <div class="wr-kop-tekst">
        <div class="small muted">Weekrapport marketing</div>
        <h2 class="wr-titel">Week van ${kortDatum(nu)} t/m ${kortDatum(dag(nu, 6), true)}</h2>
        <div class="small muted">Vergeleken met ${kortDatum(vw)} t/m ${kortDatum(dag(vw, 6))} · cijfers uit Google Ads en Google Analytics</div>
      </div>
      <div class="wr-score"><span class="wr-score-goed"><i data-lucide="trending-up"></i> ${goed} beter</span><span class="wr-score-slecht"><i data-lucide="alert-triangle"></i> ${slecht} aandachtspunt${slecht === 1 ? '' : 'en'}</span></div>
      ${samenv ? `<div class="wr-samenvatting"><i data-lucide="sparkles"></i><div>${markdown(samenv)}</div></div>` : ''}
    </section>

    <h3 class="wr-sectie">In één oogopslag</h3>
    <div class="wr-tegels">${kpis.join('')}</div>

    <h3 class="wr-sectie">Verloop in grafieken</h3>
    ${D.get(nu, 'aanvragen_showroom') ? `<section class="card wr-aanvragen"><h2>Aanvragen via de website</h2>
      <p class="small muted wr-uitleg">Hoeveel verschillende mensen per dag het showroom- en het reinigingsformulier echt verstuurden (bezoek aan de bedankpagina). Iemand die test of twee keer verstuurt, telt één keer per dag. Het reinigingsformulier bestaat sinds 21 november.</p>
      <div class="wr-trechters">${[['aanvragen_showroom', 'Showroomafspraak', KL.ads], ['aanvragen_reiniging', 'Reiniging / reparatie', KL.org]].map(([k, n, kl]) => { const x = D.get(nu, k); if (!x) return ''; const fb = x.d.formulier_bezoeken || 0; const pr = fb ? Math.round((x.v / fb) * 100) : 0;
        return `<div class="wr-trechter"><div class="wr-tr-naam"><i style="background:${kl}"></i>${n} <span class="small muted">deze week</span></div>
          <div class="wr-tr-rij"><span>Bekeken</span><div class="wr-tr-balk"><span style="width:100%;background:${kl};opacity:.35"></span></div><b>${num(fb)}</b></div>
          <div class="wr-tr-rij"><span>Verstuurd</span><div class="wr-tr-balk"><span style="width:${fb ? Math.min(100, (x.v / fb) * 100) : 0}%;background:${kl}"></span></div><b>${num(x.v)}</b></div>
          <div class="small muted">${fb ? `${pr}% van de bezoekers aan het formulier verstuurde het` : 'Formulier niet bezocht'}${x.d.let_op ? ` · <span class="wr-let">${esc(x.d.let_op)}</span>` : ''}</div></div>`; }).join('')}</div>
      ${kolommen(tien, [
        { naam: 'Showroomafspraken', kleur: KL.ads, data: tien.map(m('aanvragen_showroom')), extra: tien.map((w) => { const x = D.get(w, 'aanvragen_showroom'); return x?.d.formulier_bezoeken ? `${x.d.formulier_bezoeken} bezoekers bekeken het formulier` : ''; }) },
        { naam: 'Reiniging / reparatie', kleur: KL.org, data: tien.map(m('aanvragen_reiniging')), extra: tien.map((w) => { const x = D.get(w, 'aanvragen_reiniging'); return x ? [x.d.formulier_bezoeken ? `${x.d.formulier_bezoeken} bezoekers bekeken het formulier` : '', x.d.let_op || ''].filter(Boolean).join(' · ') : ''; }) },
      ], { nuWeek: nu })}
    </section>` : ''}
    <div class="cols-2 wr-grafieken">
      <section class="card"><h2>Bezoek uit NL, BE en DE per kanaal</h2>
        <p class="small muted wr-uitleg">Waar komen de bezoekers vandaan? Laatste ${tien.length} weken. Ga met de muis over de grafiek voor de cijfers.</p>
        ${kanaal}
        <p class="small muted wr-uitleg">Onder de grafiek staat steeds de maandag waarop een week begint; de laatste week loopt dus t/m ${kortDatum(dag(nu, 6), true)}. De grafiek telt alleen bezoek uit Nederland, België en Duitsland.${D.v(nu, 'organisch_bezoek_alle_landen') ? ` Uit alle landen samen kwamen deze week ${num(D.v(nu, 'organisch_bezoek_alle_landen'))} bezoeken gratis via Google${D.v(vw, 'organisch_bezoek_alle_landen') ? ` (vorige week ${num(D.v(vw, 'organisch_bezoek_alle_landen'))})` : ''}.` : ''}</p>
      </section>
      <section class="card"><h2>Waar ging het advertentiegeld heen</h2>
        <p class="small muted wr-uitleg">Totaal deze week ${eur(totK)} · per campagne, deze week tegenover vorige week.</p>
        ${balkenNuVorig(campRijen, { fmt: eur })}
      </section>
    </div>
    <div class="cols-2 wr-grafieken">
      <section class="card"><h2>Bezoekers per land</h2>
        <p class="small muted wr-uitleg">Actieve gebruikers. De VS staat grijs: dat is grotendeels automatisch verkeer en telt niet mee in de conclusies.</p>
        ${balkenNuVorig(land, { fmt: num })}
      </section>
      <section class="card"><h2>Kwaliteit van het advertentiebezoek</h2>
        <p class="small muted wr-uitleg">Welk deel van de bezoekers via advertenties blijft echt kijken. Hoger is beter.</p>
        ${lijnen(tien, [{ naam: 'Betrokken advertentiebezoek (%)', kleur: KL.ads, data: tien.map((w) => (D.betrok(w) == null ? null : Math.round(D.betrok(w)))) }], { nuWeek: nu, fmt: (x) => `${x}%` })}
      </section>
    </div>

    <h3 class="wr-sectie">Wat veranderde, waarom, en wat je kunt doen <span class="small muted wr-sectie-hint">Klik op een kaart voor het hele verhaal</span></h3>
    ${inz.length ? `<div class="wr-kaarten">${inz.map((i, n) => inzichtKaart(i, n, ctx)).join('')}</div>` : '<div class="card"><p class="muted">Geen grote veranderingen deze week (alles binnen een paar procent).</p></div>'}

    <section class="card wr-actielijst"><h2><i data-lucide="list-checks"></i> Actielijst voor deze week <span class="badge">${acties.length}</span></h2>
      ${acties.length ? `<div class="wr-banen">${SOORTEN.map(([k, naam, ic]) => { const l = acties.filter((x) => x.soort === k); return l.length ? `<div class="wr-baan">
        <div class="wr-baan-kop"><i data-lucide="${ic}"></i> ${esc(naam)} <span class="wr-baan-tel">${l.length}</span></div>
        ${l.map((x) => `<button type="button" class="wr-taak wr-i-${x.bij.soort}" data-inzicht="${x.n}" aria-haspopup="dialog" title="Waarom: ${esc(x.bij.titel)}">
          <span class="wr-taak-titel">${esc(x.titel)}</span>
          ${badgeVan(x)}
          <span class="wr-taak-bij"><i class="wr-stip"></i>${esc(x.bij.titel)}</span>
        </button>`).join('')}
      </div>` : ''; }).join('')}</div>` : '<p class="muted">Geen acties nodig.</p>'}
      <p class="small muted wr-actie-noot">De kleur van het stipje hoort bij het onderwerp hierboven. Open aanbevelingen keur je goed of af bij <a href="#/marketing/aanbevelingen">Aanbevelingen</a>; Google Ads-wijzigingen staan bij <a href="#/marketing/oordeel">Oordeel Google Ads</a>.</p>
    </section>

    ${ontbrak ? `<section class="card wr-ontbrak"><h2><i data-lucide="circle-help"></i> Wat ontbrak deze week</h2>${markdown(ontbrak)}</section>` : ''}

    <details class="card wr-tekst"><summary>Volledige tekst van het rapport</summary>${markdown(r.inhoud_md)}</details>
    <div class="wr-tip" hidden></div>
  </div>`;
}

// Hover-tooltips en crosshair
export function koppelWeekRapport(el) {
  if (!el) return;
  el.addEventListener('click', (e) => {
    const k = e.target.closest('[data-inzicht]');
    if (k) openInzicht(Number(k.dataset.inzicht), k);
  });
  const tip = el.querySelector('.wr-tip');
  if (!tip) return;
  el.addEventListener('mousemove', (e) => {
    const t = e.target.closest('[data-tip]');
    const g = e.target.closest('[data-hover]');
    el.querySelectorAll('.wr-lijn').forEach((l) => { if (!g || !g.contains(l)) l.hidden = true; });
    if (!t) { tip.hidden = true; return; }
    tip.innerHTML = t.dataset.tip; tip.hidden = false;
    const r = tip.getBoundingClientRect();
    let x = e.clientX + 14, y = e.clientY + 14;
    if (x + r.width > innerWidth - 8) x = e.clientX - r.width - 14;
    if (y + r.height > innerHeight - 8) y = e.clientY - r.height - 14;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
    if (g && t.dataset.x) { const l = g.querySelector('.wr-lijn'); l.hidden = false; l.style.left = (Number(t.dataset.x) * 100) + '%'; }
  });
  el.addEventListener('mouseleave', () => { tip.hidden = true; el.querySelectorAll('.wr-lijn').forEach((l) => { l.hidden = true; }); });
}

// Pop-up met het volledige overzicht van één onderwerp; met vorige/volgende om door alles heen te bladeren
function openInzicht(start, bron) {
  const { inz, ctx } = laatste;
  if (!inz[start]) return;
  const root = document.getElementById('modal-root') || document.body;
  const bg = document.createElement('div');
  bg.className = 'modal-bg wr-pop-bg';
  bg.innerHTML = `<div class="modal wr-pop" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="wr-pop-titel">
    <div class="wr-pop-balk"><span id="wr-pop-titel" class="small muted"></span><button type="button" class="btn small wr-pop-x" data-sluit aria-label="Sluiten"><i data-lucide="x"></i></button></div>
    <div class="modal-body wr-pop-body"></div>
    <div class="actions wr-pop-nav">
      <button type="button" class="btn" data-stap="-1"><i data-lucide="chevron-left"></i> Vorige</button>
      <span class="spacer"></span>
      <button type="button" class="btn" data-stap="1">Volgende <i data-lucide="chevron-right"></i></button>
    </div></div>`;
  root.appendChild(bg);
  let n = start;
  const toon = () => {
    bg.querySelector('#wr-pop-titel').textContent = `Onderwerp ${n + 1} van ${inz.length}`;
    bg.querySelector('.wr-pop-body').innerHTML = inzichtDetail(inz[n], ctx);
    bg.querySelector('[data-stap="-1"]').disabled = n === 0;
    bg.querySelector('[data-stap="1"]').disabled = n === inz.length - 1;
  };
  const sluit = () => { document.removeEventListener('keydown', onKey); bg.remove(); document.body.classList.remove('wr-pop-open'); bron?.focus?.(); };
  const stap = (d) => { const m = n + d; if (m >= 0 && m < inz.length) { n = m; toon(); } };
  const onKey = (e) => {
    if (root.lastElementChild !== bg) return;
    if (e.key === 'Escape') { e.preventDefault(); sluit(); } else if (e.key === 'ArrowRight') stap(1); else if (e.key === 'ArrowLeft') stap(-1);
  };
  document.addEventListener('keydown', onKey);
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) sluit(); });
  bg.addEventListener('click', (e) => {
    const s = e.target.closest('[data-stap]'); if (s) { stap(Number(s.dataset.stap)); return; }
    if (e.target.closest('[data-sluit]')) sluit();
  });
  document.body.classList.add('wr-pop-open');
  toon();
  bg.querySelector('.wr-pop').focus();
}
