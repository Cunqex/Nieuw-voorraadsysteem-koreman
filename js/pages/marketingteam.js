// Marketingteam (#/marketing/team): hebben alle 14 agents gedraaid, wat adviseren ze en wat leverden eerdere acties op?
// Hier is alleen een actie af te handelen; de rest is lezen. De agents schrijven zelf in de tabellen marketing_runs, _agent_runs, _bevindingen, _controles enz.
import { sb, esc, num, datum, $, $$, setTitle } from '../ui.js?v=20261224140417';
import { besluitBadge, besluitKnoppen, besluitNemen, besluitTekst } from './marketingacties.js?v=20261224140417';
import { laadNagekeken, nagekekenOpDag, nietMeerNodig } from './marketingnagekeken.js?v=20261224140417';
import { kop, leeg, markdown, popBlok, toonPop, veilig } from './marketing.js?v=20261224140417';

const RUN = { bezig: ['Bezig', 'blue'], klaar: ['Alles gedraaid', 'green'], gedeeltelijk: ['Gedeeltelijk gedraaid', 'orange'], mislukt: ['Mislukt', 'red'], uitgevallen: ['Niet gedraaid', 'red'] };
const AGENT = { wacht: ['Nog niet gestart', ''], bezig: ['Bezig', 'blue'], klaar: ['Gedraaid', 'green'], gedeeltelijk: ['Gedraaid, deels beperkt', 'orange'], mislukt: ['Mislukt', 'red'], uitgevallen: ['Uitgevallen', 'red'] };
const CONTROLE = { uitgevoerd: ['Gedaan', 'green'], geen_afwijking: ['Geen afwijking', 'green'], beperkt: ['Beperkt', 'orange'], mislukt: ['Mislukt', 'red'], geblokkeerd: ['Geblokkeerd', 'red'], niet_van_toepassing: ['Niet van toepassing', ''] };
const EFFECT = { te_vroeg: ['Te vroeg om te zeggen', ''], voorlopig: ['Voorlopige uitslag', 'blue'], bewezen: ['Bewezen', 'green'], geen_effect: ['Geen effect', 'orange'], negatief: ['Kostte geld', 'red'], onbeslist: ['Onbeslist', 'orange'], niet_meetbaar: ['Niet te meten', ''] };
const EFFECT_SOORT = { besparing: 'Besparing', verschuiving: 'Verschuiving van budget', investering: 'Test of investering', extra_bijdrage: 'Extra opbrengst', meting: 'Betere meting' };
const OORDEEL = { akkoord: ['Controleur: akkoord', 'green'], aanpassen: ['Controleur: aangepast', 'orange'], tegenhouden: ['Controleur: tegengehouden', 'red'] };
const ERNST = { kritiek: ['Kritiek', 'red'], hoog: ['Belangrijk', 'orange'], normaal: ['Normaal', 'blue'], laag: ['Klein', ''] };
const DELEN = ['vandaag', 'agents', 'controles', 'opbrengst', 'meldingen'];   // tabbladen staan in marketingindeling.js
const GOED = ['uitgevoerd', 'geen_afwijking', 'niet_van_toepassing'];
const GEDRAAID = ['klaar', 'gedeeltelijk'];

const badge = (map, k) => { const [t, c] = map[k] || [k || '–', '']; return `<span class="badge ${c}">${esc(t)}</span>`; };
const klok = (t) => (t ? new Date(t).toLocaleTimeString('nl-NL', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit' }) : '');
const euro = (n) => `${Number(n) < 0 ? '−' : ''}€ ${num(Math.abs(Math.round(Number(n))))}`;
const euroCent = (n) => `€ ${Number(n).toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const vandaagNL = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' });
const isLeeg = (v) => v === null || v === undefined || v === '';

export async function renderTeam(c, _p, query = {}) {
  setTitle('Marketing - Marketingteam');
  const [agents, runs, controles, incidenten, effecten, aanb] = await Promise.all([
    veilig(sb.from('marketing_agents').select('*').eq('actief', true).order('id')),
    veilig(sb.from('marketing_runs').select('id, datum, soort').order('datum', { ascending: false }).order('id', { ascending: false }).limit(1000)),
    veilig(sb.from('marketing_controles').select('*').eq('actief', true).order('id')),
    veilig(sb.from('marketing_incidenten').select('*').order('laatste_op', { ascending: false })),
    veilig(sb.from('marketing_effecten').select('*').order('telt_mee', { ascending: false }).order('uitgevoerd_op', { ascending: false }).order('id')),
    veilig(sb.from('marketing_aanbevelingen').select('id, titel, status, impact, uitvoer_status, prioriteit').order('prioriteit')),
  ]);
  if (!agents.length || !runs.length) {
    c.innerHTML = `${kop('Marketing · Marketingteam')}${leeg('Het marketingteam heeft nog niet gedraaid. Na de eerste keer ziet u hier per agent wat er is gedaan.', 'users')}`;
    return;
  }
  const gekozen = runs.find((r) => String(r.id) === String(query.run)) || runs[0];
  const run = (await veilig(sb.from('marketing_runs').select('*').eq('id', gekozen.id)))[0] || gekozen;
  const [ar, bev, uitslagen, bronnen, geheugen] = await Promise.all([
    veilig(sb.from('marketing_agent_runs').select('id, run_id, agent_id, status, poging, gestart_op, klaar_op, samenvatting, tokens, fout').in('run_id', runs.slice(0, 14).map((r) => r.id).concat(run.id))),
    veilig(sb.from('marketing_bevindingen').select('*').eq('run_id', run.id).order('id')),
    veilig(sb.from('marketing_controle_uitslagen').select('*').eq('run_id', run.id)),
    veilig(sb.from('marketing_brondata').select('id, bron, rapport, status, reden, rijen, laatste_complete_datum, opgehaald_op').eq('run_id', run.id).order('id')),
    veilig(sb.from('marketing_agent_geheugen').select('*').order('sleutel')),
  ]);
  const [nagekeken, dagBlok] = await Promise.all([laadNagekeken(), nagekekenOpDag(run.id)]);
  const deel = DELEN.includes(query.deel) ? query.deel : 'vandaag';
  const link = (d, r = run.id) => `#/marketing/team?deel=${d}${r === runs[0].id ? '' : `&run=${r}`}`;
  const naam = new Map(agents.map((a) => [a.id, a.naam]));
  const nu = new Map(ar.filter((x) => x.run_id === run.id).map((x) => [x.agent_id, x]));
  const uit = new Map(uitslagen.map((u) => [u.controle_id, u]));
  const gedraaid = agents.filter((a) => GEDRAAID.includes(nu.get(a.id)?.status)).length;
  const bruikbaar = controles.filter((k) => GOED.includes(uit.get(k.id)?.status)).length;
  const openAanb = aanb.filter((a) => a.status === 'open' && !nietMeerNodig(nagekeken.get(`aanbeveling:${a.id}`)));
  const openInc = incidenten.filter((i) => i.status === 'open');
  const geteld = effecten.filter((e) => e.telt_mee && !isLeeg(e.gerealiseerd_eur));
  const totaal = geteld.reduce((t, e) => t + Number(e.gerealiseerd_eur), 0);

  // Is er vandaag wel gedraaid? Alleen melden zodra de dagelijkse planning loopt en het na 08.15 uur is.
  const laatsteDag = runs.find((r) => r.soort === 'dag');
  const teLaat = laatsteDag && laatsteDag.datum < vandaagNL() && klok(new Date()) > '08:15';
  const kleur = run.status === 'klaar' ? 'goed' : run.status === 'bezig' ? '' : run.status === 'gedeeltelijk' ? 'let' : 'slecht';

  const actieKaart = (b) => `<button type="button" class="wr-kaart ${b.ernst === 'kritiek' ? 'wr-i-slecht' : 'wr-i-let'}" data-meer="bev:${b.id}" aria-haspopup="dialog">
      <div class="wr-kaart-kop"><span class="small muted">Actie ${num(b.rang)}</span>${besluitBadge(b)}<i data-lucide="maximize-2" class="wr-kaart-open"></i></div>
      <h4>${esc(b.actie || b.titel)}</h4>
      <div class="wr-kaart-voet">${b.eigenaar ? `<span class="wr-kaart-aantal"><i data-lucide="user"></i> ${esc(b.eigenaar)}</span>` : ''}${b.evaluatiedatum ? `<span class="small muted">beoordelen op ${datum(b.evaluatiedatum)}</span>` : ''}</div></button>`;
  const bevRij = (b) => `<button type="button" class="mk-log-rij mt-rij" data-meer="bev:${b.id}" aria-haspopup="dialog">
      <span class="mk-log-tekst"><b>${esc(b.titel)}</b><span>${esc(b.waarneming)}</span>${b.oordeel && b.oordeel !== 'akkoord' && b.oordeel_reden ? `<span class="mt-reden"><b>Controleur:</b> ${esc(b.oordeel_reden)}</span>` : ''}</span>
      <span class="mk-log-stand">${badge(ERNST, b.ernst)}${b.oordeel ? badge(OORDEEL, b.oordeel) : ''}</span><i data-lucide="chevron-right"></i></button>`;

  const inhoud = {
    vandaag: () => {
      const acties = bev.filter((b) => b.rang).sort((a, b) => a.rang - b.rang);
      const overig = bev.filter((b) => !b.rang && b.oordeel !== 'tegenhouden');
      return `${run.rapport_md ? `<article class="card mk-rapport">${markdown(run.rapport_md)}</article>` : leeg('Voor deze dag is er geen bericht geschreven.', 'file-x')}
        ${dagBlok}
        <h2 class="mk-sectie">Acties <span class="badge">${num(acties.length)}</span></h2>
        ${acties.length ? `<div class="wr-kaarten">${acties.map(actieKaart).join('')}</div>` : '<p class="muted">Vandaag geen nieuwe acties. Niets veranderen is dan de beste keuze.</p>'}
        ${run.bijlage_md ? `<details class="card mk-klap mt-ruimte"><summary><b>Uitgebreide bijlage</b></summary><div class="mk-rapport">${markdown(run.bijlage_md)}</div></details>` : ''}
        ${overig.length ? `<details class="card mk-klap mt-ruimte"><summary><b>Alles wat de agents verder zagen</b> <span class="badge">${num(overig.length)}</span></summary><p class="muted small">Staat er "aangepast", lees dan ook wat de controleur erbij schreef.</p><div class="mk-log">${overig.map(bevRij).join('')}</div></details>` : ''}`;
    },
    agents: () => `<p class="muted">Elke agent werkt apart, met een eigen opdracht, geheugen en controles. Klik op een agent voor alles wat hij deed.</p>
      <div class="wr-kaarten">${agents.map((a) => {
        const r = nu.get(a.id); const eigen = controles.filter((k) => k.agent_id === a.id); const ok = eigen.filter((k) => GOED.includes(uit.get(k.id)?.status)).length;
        const st = r?.status || 'uitgevallen';
        return `<button type="button" class="wr-kaart ${st === 'klaar' ? 'wr-i-goed' : st === 'gedeeltelijk' ? 'wr-i-let' : ['mislukt', 'uitgevallen'].includes(st) ? 'wr-i-slecht' : ''}" data-meer="agent:${a.id}" aria-haspopup="dialog">
          <div class="wr-kaart-kop">${badge(AGENT, st)}<i data-lucide="maximize-2" class="wr-kaart-open"></i></div>
          <h4>${esc(a.id)} · ${esc(a.naam)}</h4><p class="mt-tekst">${esc(r?.samenvatting || r?.fout || a.rol)}</p>
          <div class="wr-kaart-voet"><span class="small muted">${num(ok)} van ${num(eigen.length)} controles gelukt · ${num(bev.filter((b) => b.agent_id === a.id).length)} bevindingen</span></div></button>`;
      }).join('')}</div>`,
    controles: () => `<p class="muted">${num(bruikbaar)} van de ${num(controles.length)} controles zijn bruikbaar. Bij de andere staat waarom, zodat u weet wat buiten beeld blijft.</p>
      ${agents.map((a) => { const l = controles.filter((k) => k.agent_id === a.id); return l.length ? `<div class="card"><h2>${esc(a.id)} · ${esc(a.naam)}</h2><div class="mk-log">${l.map((k) => { const u = uit.get(k.id); return `
        <div class="mk-log-rij mt-rij mt-vast"><span class="mk-log-tekst"><b>${esc(k.naam)}</b><span>${esc(u?.bewijs || k.vraag)}</span></span>
        <span class="mk-log-stand">${u ? badge(CONTROLE, u.status) : '<span class="badge red">Niets ontvangen</span>'}<span class="muted small">${u?.hergebruikt_van ? `van ${datum(u.hergebruikt_van)}, ` : ''}${esc(k.frequentie)}</span></span></div>`; }).join('')}</div></div>` : ''; }).join('')}`,
    opbrengst: () => {
      const hand = effecten.filter((e) => e.telt_mee); const rest = effecten.filter((e) => !e.telt_mee);
      const kaart = (e) => `<button type="button" class="wr-kaart ${e.status === 'bewezen' ? 'wr-i-goed' : e.status === 'negatief' ? 'wr-i-slecht' : ''}" data-meer="eff:${e.id}" aria-haspopup="dialog">
        <div class="wr-kaart-kop">${badge(EFFECT, e.status)}<i data-lucide="maximize-2" class="wr-kaart-open"></i></div>
        <h4>${esc(e.naam)}</h4>
        <p class="mt-groot">${isLeeg(e.gerealiseerd_eur) ? '–' : euro(e.gerealiseerd_eur)}<span class="small muted"> ${isLeeg(e.gerealiseerd_eur) ? `na ${num(e.min_dagen)} dagen bekend, nu dag ${num(e.dagen_na || 0)}` : `tot nu · ${euro(e.effect_eur_per_maand)} per maand`}</span></p>
        <div class="wr-kaart-voet"><span class="small muted">${esc(EFFECT_SOORT[e.soort])}${e.evaluatiedatum ? ` · beoordelen op ${datum(e.evaluatiedatum)}` : ''}</span></div></button>`;
      const tel = (s) => aanb.filter((a) => a.status === s).length;
      return `<div class="help">Een bedrag verschijnt pas na genoeg dagen. Het is het verschil tussen de gemiddelde kosten per dag vóór en na de wijziging. Minder kosten is alleen winst als er niet minder aanvragen komen; dat beoordeelt het team op de genoemde datum.</div>
        <h2 class="mk-sectie">Telt mee in het totaal</h2><div class="wr-kaarten">${hand.map(kaart).join('') || '<p class="muted">Nog niets.</p>'}</div>
        <h2 class="mk-sectie">Uitsplitsing en tests</h2><p class="muted small">Deze tellen niet op bij het totaal, anders zou hetzelfde geld dubbel tellen.</p><div class="wr-kaarten">${rest.map(kaart).join('')}</div>
        <p class="muted small">Van alle aanbevelingen zijn er ${num(tel('uitgevoerd'))} uitgevoerd, ${num(tel('goedgekeurd'))} goedgekeurd, ${num(tel('afgewezen'))} afgewezen en ${num(openAanb.length)} nog open. <a href="#/marketing/aanbevelingen">Naar de open aanbevelingen</a>.</p>`;
    },
    meldingen: () => {
      const inc = (i) => `<div class="mk-log-rij mt-rij mt-vast"><span class="mk-log-tekst"><b>${esc(i.titel)}</b><span>${esc(i.uitleg || '')}</span></span><span class="mk-log-stand">${i.status === 'open' ? badge(ERNST, i.ernst) : '<span class="badge green">Hersteld</span>'}<span class="muted small">sinds ${datum(i.eerste_op)}${i.hersteld_op ? `, hersteld ${datum(i.hersteld_op)}` : ''}</span></span></div>`;
      const BR = { groen: ['Goed', 'green'], beperkt: ['Beperkt', 'orange'], geblokkeerd: ['Geblokkeerd', 'red'], mislukt: ['Mislukt', 'red'] };
      const her = incidenten.filter((i) => i.status !== 'open');
      return `<div class="card"><h2>Open meldingen <span class="badge">${num(openInc.length)}</span></h2>${openInc.length ? `<div class="mk-log">${openInc.map(inc).join('')}</div>` : '<p class="muted">Geen open meldingen.</p>'}</div>
        ${her.length ? `<details class="card mk-klap"><summary><b>Hersteld</b> <span class="badge">${num(her.length)}</span></summary><div class="mk-log">${her.map(inc).join('')}</div></details>` : ''}
        <div class="card"><h2>Bronnen van deze dag</h2>${bronnen.length ? `<div class="mk-log">${bronnen.map((b) => `<div class="mk-log-rij mt-rij mt-vast"><span class="mk-log-tekst"><b>${esc(b.bron.replace(/_/g, ' '))}: ${esc(b.rapport.replace(/_/g, ' '))}</b><span>${esc(b.reden || `${num(b.rijen)} regels opgehaald`)}</span></span><span class="mk-log-stand">${badge(BR, b.status)}${b.laatste_complete_datum ? `<span class="muted small">t/m ${datum(b.laatste_complete_datum)}</span>` : ''}</span></div>`).join('')}</div>` : '<p class="muted">Geen gegevens opgehaald.</p>'}</div>`;
    },
  };

  // Opbrengst hoort bij Te doen en gaat over alle dagen samen: daar geen dagkeuze en geen stand van de dag
  if (deel === 'opbrengst') c.innerHTML = `<div class="stats mk-stats"><div class="stat"><div class="num">${geteld.length ? euro(totaal) : 'Te vroeg'}</div><div class="lbl">opbrengst van eerdere acties, tot nu</div></div></div>${inhoud.opbrengst()}`;
  else c.innerHTML = `
    ${kop('Marketing · Marketingteam', `<select id="mt-run" aria-label="Kies een dag">${runs.map((r) => `<option value="${r.id}"${r.id === run.id ? ' selected' : ''}>${datum(r.datum)}${r.soort === 'proef' ? ' (proef)' : ''}</option>`).join('')}</select>`)}
    ${teLaat ? '<div class="card mt-stand wr-i-slecht"><b>Vandaag heeft het marketingteam nog niet gedraaid.</b><span class="muted">Hieronder staat het laatste bericht. De cijfers zijn dus niet van vandaag.</span></div>' : ''}
    <div class="card mt-stand ${kleur ? `wr-i-${kleur}` : ''}">
      <div class="mk-badges">${badge(RUN, run.status)}${run.soort === 'proef' ? '<span class="badge">Proef</span>' : ''}<span class="muted small">${datum(run.datum)}, ${klok(run.gestart_op)}${run.klaar_op ? ` tot ${klok(run.klaar_op)}` : ''}${run.peildatum ? ` · cijfers t/m ${datum(run.peildatum)}` : ''}</span></div>
      <b class="mt-conclusie">${esc(run.conclusie || 'Nog geen conclusie.')}</b>
      ${run.bewaking_uitslag ? `<span class="muted small">Controle achteraf (${klok(run.bewaking_op)}): ${esc(run.bewaking_uitslag)}</span>` : ''}</div>
    <div class="stats mk-stats">
      <a class="stat" href="${link('agents')}"><div class="num">${num(gedraaid)} van ${num(agents.length)}</div><div class="lbl">agents hebben gedraaid</div></a>
      <a class="stat" href="${link('controles')}"><div class="num">${num(bruikbaar)} van ${num(controles.length)}</div><div class="lbl">controles bruikbaar</div></a>
      <a class="stat" href="#/marketing/aanbevelingen"><div class="num">${num(openAanb.length)}</div><div class="lbl">aanbevelingen staan open</div></a>
      <a class="stat" href="${link('opbrengst')}"><div class="num">${geteld.length ? euro(totaal) : 'Te vroeg'}</div><div class="lbl">opbrengst van eerdere acties, tot nu</div></a>
    </div>
    ${inhoud[deel]()}`;

  const kies = $('#mt-run', c);
  if (kies) kies.onchange = (e) => { location.hash = `#/marketing/team?deel=${deel}&run=${e.target.value}`; };

  const pops = {
    bev: (id) => { const b = bev.find((x) => String(x.id) === id); return b && [`Agent ${b.agent_id} · ${naam.get(b.agent_id) || ''}`, bevPop(b)]; },
    eff: (id) => { const e = effecten.find((x) => String(x.id) === id); return e && ['Opbrengst', effPop(e)]; },
    agent: (id) => { const a = agents.find((x) => x.id === id); return a && [`Agent ${a.id}`, agentPop(a)]; },
  };
  $$('[data-meer]', c).forEach((b) => { b.onclick = () => open(b.dataset.meer); });
  function open(sleutel) {
    const [soort, id] = sleutel.split(':'); const p = pops[soort]?.(id);
    if (p) toonPop(p[1], { kop: p[0], klik: async (e, sluit) => {
      const m = e.target.closest('[data-meer]'); if (m) { open(m.dataset.meer); return; }
      const k = e.target.closest('[data-besluit]'); if (!k) return;
      sluit();
      if (await besluitNemen(bev.find((b) => b.id === Number(k.dataset.bev)), k.dataset.besluit)) renderTeam(c, _p, query);
    } });
  }

  function bevPop(b) {
    const w = (v) => `${num(v, 2)}${b.eenheid ? ` ${esc(b.eenheid)}` : ''}`;
    const bron = (Array.isArray(b.bron_en_filters) ? b.bron_en_filters : [b.bron_en_filters]).filter(Boolean).map((x) => `<li>${esc(typeof x === 'string' ? x : JSON.stringify(x))}</li>`).join('');
    return `<div class="mk-pop-kop"><h3>${esc(b.titel)}</h3><div class="mk-badges">${badge(ERNST, b.ernst)}${b.oordeel ? badge(OORDEEL, b.oordeel) : ''}</div></div>
      ${popBlok('Wat er is gezien', esc(b.waarneming))}
      ${popBlok('Cijfer', isLeeg(b.waarde) ? '' : `<b>${w(b.waarde)}</b>${isLeeg(b.referentiewaarde) ? '' : ` tegen ${w(b.referentiewaarde)}`}${b.aantallen ? `<div class="muted small">${esc(b.aantallen)}</div>` : ''}`)}
      ${popBlok('Actie', esc(b.actie || ''))}${popBlok('Wie en wanneer', [b.eigenaar, b.meetpunt && `gemeten met: ${b.meetpunt}`, b.evaluatiedatum && `beoordelen op ${datum(b.evaluatiedatum)}`].filter(Boolean).map(esc).join(' · '))}
      ${popBlok('Verwacht effect', isLeeg(b.effect_eur_per_maand) ? '' : `${euro(b.effect_eur_per_maand)} per maand`)}
      ${popBlok('Verklaring', esc(b.verklaring || ''))}${popBlok('Andere verklaring', esc(b.alternatieve_verklaring || ''))}${popBlok('Hoe zeker', esc(b.onzekerheid || ''))}${popBlok('Risico', esc(b.risico || ''))}
      ${popBlok('Oordeel van de controleur', esc(b.oordeel_reden || ''))}
      ${popBlok('Berekening', esc(b.berekening || ''))}${popBlok('Bron', `${bron ? `<ul class="mk-pop-lijst">${bron}</ul>` : ''}<div class="muted small">${[b.periode, b.vergelijking, b.campagne_of_url].filter(Boolean).map(esc).join(' · ')}</div>`)}
      ${b.aanbeveling_id ? popBlok('Kaart', `<a href="#/marketing/aanbevelingen?id=${b.aanbeveling_id}">Aanbeveling ${b.aanbeveling_id}: ${esc(aanb.find((a) => a.id === b.aanbeveling_id)?.titel || '')}</a>`) : ''}
      ${b.rang && !b.aanbeveling_id ? popBlok('Afhandelen', `${besluitTekst(b)}<div class="mk-knoppen">${besluitKnoppen(b)}</div>`) : ''}`;
  }
  function effPop(e) {
    const ref = [...(e.wijziging_nrs || []).map((n) => `wijziging ${n}`), ...(e.aanbeveling_ids || []).map((n) => `aanbeveling ${n}`)].join(', ');
    return `<div class="mk-pop-kop"><h3>${esc(e.naam)}</h3><div class="mk-badges">${badge(EFFECT, e.status)}<span class="badge">${esc(EFFECT_SOORT[e.soort])}</span></div></div>
      ${popBlok('Uitgevoerd op', datum(e.uitgevoerd_op))}
      ${popBlok('Gemiddelde kosten per dag', isLeeg(e.voor_per_dag) ? '' : `Vóór: <b>${euroCent(e.voor_per_dag)}</b> (${datum(e.voor_van)} t/m ${datum(e.voor_tot)})<br>Na: ${isLeeg(e.na_per_dag) ? 'nog geen hele dag gemeten' : `<b>${euroCent(e.na_per_dag)}</b> (${num(e.dagen_na)} dagen)`}`)}
      ${popBlok('Opbrengst', isLeeg(e.gerealiseerd_eur) ? `Nog te vroeg. Na ${num(e.min_dagen)} hele dagen staat hier een bedrag; nu zijn het er ${num(e.dagen_na || 0)}.` : `${euro(e.gerealiseerd_eur)} tot nu, dat is ${euro(e.effect_eur_per_maand)} per maand. (vóór − na) × dagen.`)}
      ${popBlok('Doel', esc(e.doel || ''))}${popBlok('Beoordelen op', e.evaluatiedatum ? datum(e.evaluatiedatum) : '')}${popBlok('Terugdraaien als', esc(e.terugdraaien || ''))}${popBlok('Uitleg', esc(e.uitleg || ''))}
      ${popBlok('Hoort bij', ref ? `<a href="#/marketing/oordeel?deel=logboek">${esc(ref)}</a>` : '')}`;
  }
  function agentPop(a) {
    const r = nu.get(a.id); const l = bev.filter((b) => b.agent_id === a.id); const g = geheugen.filter((x) => x.agent_id === a.id);
    const vorige = runs.slice(0, 14).map((x) => [x, ar.find((y) => y.run_id === x.id && y.agent_id === a.id)]).filter(([, y]) => y);
    return `<div class="mk-pop-kop"><h3>${esc(a.naam)}</h3><div class="mk-badges">${badge(AGENT, r?.status || 'uitgevallen')}<span class="muted small">${r?.klaar_op ? `klaar om ${klok(r.klaar_op)}` : ''}${r?.poging > 1 ? ` · poging ${r.poging}` : ''}</span></div></div>
      ${popBlok('Verantwoordelijk voor', esc(a.rol))}${popBlok('Verslag', esc(r?.samenvatting || r?.fout || 'Nog niets ingeleverd.'))}
      ${popBlok('Bevindingen', l.length ? `<div class="mk-log">${l.map(bevRij).join('')}</div>` : 'Geen bijzonderheden.')}
      ${popBlok('Controles', `<ul class="mk-pop-lijst">${controles.filter((k) => k.agent_id === a.id).map((k) => `<li>${esc(k.naam)}: ${uit.get(k.id) ? esc((CONTROLE[uit.get(k.id).status] || [uit.get(k.id).status])[0].toLowerCase()) : 'niets ontvangen'}</li>`).join('')}</ul>`)}
      ${popBlok('Geheugen', g.length ? `<ul class="mk-pop-lijst">${g.map((x) => `<li>${esc(x.inhoud)} <span class="muted small">(${datum(x.bijgewerkt_op)})</span></li>`).join('')}</ul>` : 'Nog leeg.')}
      ${popBlok('Gebruikt', esc(a.invoer || ''))}
      ${popBlok('Vorige keren', vorige.map(([x, y]) => `<div>${datum(x.datum)}${x.soort === 'proef' ? ' (proef)' : ''}: ${esc((AGENT[y.status] || [y.status])[0].toLowerCase())}</div>`).join(''))}
      <details class="small mk-klap"><summary>Volledige opdracht van deze agent</summary><div class="mk-uitvoer-plan">${esc(a.instructie)}</div></details>`;
  }
}
