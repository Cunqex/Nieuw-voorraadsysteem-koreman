// Marketing: concurrenten bepalen en (later) analyse, aanbevelingen en activiteitenplan.
// De cijfers komen uit Semrush en zijn schattingen; Claude schrijft ze in de tabellen marketing_*.
import { sb, check, esc, num, $, $$, toast, setTitle, confirmBox } from '../ui.js?v=20261202161243';

const STATUS = {
  voorgesteld: ['Voorgesteld', 'blue'],
  bevestigd: ['Bevestigd', 'green'],
  afgewezen: ['Afgewezen', 'red'],
};
const badge = (s) => { const [t, c] = STATUS[s] || [s, '']; return `<span class="badge ${c}">${esc(t)}</span>`; };

export async function render(c) {
  setTitle('Marketing - Concurrenten');
  const rows = check(await sb.from('marketing_concurrenten').select('*').order('voorstel', { ascending: false }).order('rang', { nullsFirst: false }).order('verkeer_nl', { ascending: false, nullsFirst: false }));
  const top = rows.filter((r) => r.voorstel === 'top10');
  const res = rows.filter((r) => r.voorstel === 'reserve');
  const bevestigd = rows.filter((r) => r.status === 'bevestigd').length;

  const rij = (r) => `<div class="mk-rij${r.status === 'afgewezen' ? ' mk-af' : ''}" data-id="${r.id}">
      <div class="mk-kop">
        <div class="mk-naam">${r.rang ? `${r.rang}. ` : ''}${esc(r.naam)}
          ${r.genoemd_door_koreman ? '<span class="badge orange" title="Door Koreman zelf genoemd">eigen keuze</span>' : ''} ${badge(r.status)}</div>
        <div class="muted">${r.website ? esc(r.website) : 'website onbekend'} · ${esc(r.markten || '')} · ${esc(r.type_bedrijf || '')}</div>
      </div>
      <div class="mk-cijfers">
        <span><b>${num(r.verkeer_nl)}</b> bezoekers/mnd</span>
        <span><b>${num(r.zoekwoorden_nl)}</b> zoekwoorden</span>
        <span><b>${num(r.overlap_nl)}</b> overlap</span>
        <span>Adverteert: <b>${esc(r.adverteert || '–')}</b></span>
      </div>
      ${r.reden || r.opmerking ? `<div class="muted">${esc([r.reden, r.opmerking].filter(Boolean).join(' · '))}</div>` : ''}
      <div class="mk-knoppen">
        <button class="btn small ok" data-act="bevestigd"><i data-lucide="check"></i> Bevestigen</button>
        <button class="btn small" data-act="afgewezen"><i data-lucide="x"></i> Afwijzen</button>
        ${r.voorstel === 'reserve' ? '<button class="btn small" data-act="naar-top"><i data-lucide="arrow-up"></i> Naar top 10</button>' : '<button class="btn small" data-act="naar-reserve"><i data-lucide="arrow-down"></i> Naar reserve</button>'}
      </div></div>`;
  const tabel = (lijst) => `<div class="card mk-lijst">${lijst.map(rij).join('') || '<p class="muted">Geen concurrenten.</p>'}</div>`;

  c.innerHTML = `
    <div class="page-head"><h1>Marketing · Concurrenten</h1><span class="spacer"></span>
      <button class="btn primary" id="alles-ok"><i data-lucide="check-check"></i> Top 10 bevestigen</button></div>
    <div class="help">Dit is het voorstel voor onze 10 belangrijkste online concurrenten. Bevestig of wijs af per concurrent, of schuif er een van de reservelijst naar de top 10.
      Zodra de top 10 bevestigd is, start Claude de analyse.<br>
      <b>Let op:</b> bezoekers, zoekwoorden en advertenties zijn <b>schattingen van Semrush</b> (2 december 2026), geen exacte cijfers.
      "Overlap" is het aantal zoekwoorden waarop zowel Koreman als de concurrent in Google staat. Het soort bedrijf is een eerste inschatting.</div>
    <div class="stats">
      <div class="stat"><div class="num">644</div><div class="lbl">Koreman: bezoekers/mnd via Google (NL, schatting)</div></div>
      <div class="stat"><div class="num">837</div><div class="lbl">Koreman: zoekwoorden in Google (NL)</div></div>
      <div class="stat"><div class="num">${bevestigd} / 10</div><div class="lbl">Concurrenten bevestigd</div></div>
    </div>
    <h2 class="mk-sectie">Voorstel top 10 (${top.length})</h2>${tabel(top)}
    <h2 class="mk-sectie">Reservelijst (${res.length})</h2>${tabel(res)}`;
  window.lucide?.createIcons();

  const zet = async (id, velden) => {
    check(await sb.from('marketing_concurrenten').update({ ...velden, bijgewerkt_op: new Date().toISOString() }).eq('id', id).select('id'));
  };
  $$('button[data-act]', c).forEach((b) => {
    b.onclick = async () => {
      const id = Number(b.closest('[data-id]').dataset.id);
      const act = b.dataset.act;
      if (act === 'naar-top') await zet(id, { voorstel: 'top10' });
      else if (act === 'naar-reserve') await zet(id, { voorstel: 'reserve', rang: null });
      else await zet(id, { status: act });
      render(c);
    };
  });
  $('#alles-ok', c).onclick = async () => {
    const open = top.filter((r) => r.status === 'voorgesteld');
    if (!open.length) { toast('Alle concurrenten in de top 10 zijn al bevestigd of afgewezen.'); return; }
    if (!(await confirmBox(`De ${open.length} voorgestelde concurrenten in de top 10 bevestigen?`, 'Bevestigen'))) return;
    for (const r of open) await zet(r.id, { status: 'bevestigd' });
    toast('Top 10 bevestigd. Claude kan nu met de analyse beginnen.', 'ok');
    render(c);
  };
}
