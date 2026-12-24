// Te doen (#/marketing/aanbevelingen): losse acties van het dagelijkse marketingteam, met daaronder de aanbevelingen.
// Een losse actie blijft staan tot iemand hem afhandelt, ook als het team de volgende dag een nieuw bericht schrijft.
import { sb, esc, datum, $, $$, toast, modal } from '../ui.js?v=20261224140417';
import { renderAanbevelingen, veilig } from './marketing.js?v=20261224140417';

const BESLUIT = { gedaan: ['Gedaan', 'green'], niet_doen: ['Niet doen', 'red'] };
export const besluitBadge = (b) => (BESLUIT[b.besluit] ? `<span class="badge ${BESLUIT[b.besluit][1]}">${BESLUIT[b.besluit][0]}</span>` : '');
export const besluitTekst = (b) => (b.besluit ? `${besluitBadge(b)} <span class="muted small">${[b.besluit_op && datum(b.besluit_op), b.besluit_door].filter(Boolean).map(esc).join(' · ')}</span>${b.besluit_opmerking ? `<div>${esc(b.besluit_opmerking)}</div>` : ''}` : '');
export const besluitKnoppen = (b) => (b.besluit
  ? `<button type="button" class="btn small" data-besluit="" data-bev="${b.id}"><i data-lucide="undo-2"></i> Terug naar open</button>`
  : `<button type="button" class="btn small ok" data-besluit="gedaan" data-bev="${b.id}"><i data-lucide="check"></i> Gedaan</button>
     <button type="button" class="btn small" data-besluit="niet_doen" data-bev="${b.id}"><i data-lucide="x"></i> Niet doen</button>`);

// Acties zonder eigen aanbevelingskaart. Komt een actie vaker terug, dan telt alleen de nieuwste.
async function losseActies() {
  const rijen = await veilig(sb.from('marketing_bevindingen').select('*').not('rang', 'is', null).is('aanbeveling_id', null).order('id', { ascending: false }));
  const gezien = new Set();
  return rijen.filter((b) => { if (!b.incident_sleutel) return true; if (gezien.has(b.incident_sleutel)) return false; gezien.add(b.incident_sleutel); return true; });
}
export const openActies = async () => (await losseActies()).filter((b) => !b.besluit);

// Vraagt om een korte opmerking en bewaart het besluit. Geeft true terug als het gelukt is.
export async function besluitNemen(b, besluit) {
  let opmerking = null;
  if (besluit) {
    const uit = await modal({ title: besluit === 'gedaan' ? 'Actie afgehandeld' : 'Deze actie niet doen', submitLabel: 'Opslaan',
      body: `<p>${esc(b.actie || b.titel)}</p><label class="field"><span>${besluit === 'gedaan' ? 'Wat kwam eruit?' : 'Waarom niet?'} <span class="muted small">(optioneel; het marketingteam leest dit de volgende dag)</span></span><textarea name="opmerking" rows="3"></textarea></label>`,
      onSubmit: (v) => ({ opmerking: v.opmerking || null }) });
    if (!uit) return false;
    opmerking = uit.opmerking;
  }
  const { data: sess } = await sb.auth.getSession();
  const res = await sb.from('marketing_bevindingen').update(besluit
    ? { besluit, besluit_op: new Date().toISOString(), besluit_door: sess?.session?.user?.email || null, besluit_opmerking: opmerking }
    : { besluit: null, besluit_op: null, besluit_door: null, besluit_opmerking: null }).eq('id', b.id).select('id');
  if (res.error || !res.data?.length) { toast(`Opslaan lukte niet${res.error ? `: ${res.error.message}` : ''}.`, 'error'); return false; }
  toast(besluit ? 'Opgeslagen.' : 'De actie staat weer open.', 'ok');
  return true;
}

export async function renderTeDoen(c, params, query = {}) {
  c.innerHTML = '<div id="td-acties"></div><div id="td-aanb"></div>';
  const vak = $('#td-acties', c);
  const kaart = (b) => `<div class="card mk-aanb" data-actie="${b.id}">
    <div class="mk-aanb-kop"><div class="mk-aanb-titel"><b>${esc(b.titel)}</b></div><div class="mk-badges">${besluitBadge(b)}${b.eigenaar ? `<span class="badge">${esc(b.eigenaar)}</span>` : ''}<span class="muted small">${datum(b.op)}</span></div></div>
    <p class="mk-wat">${esc(b.actie || '')}</p>
    ${b.besluit_opmerking ? `<p class="small"><b>Uw opmerking:</b> ${esc(b.besluit_opmerking)}</p>` : ''}
    <details class="mk-klap mk-aanb-meer"><summary>Waarom deze actie</summary><div class="mk-aanb-uitleg"><p>${esc(b.waarneming || '')}</p>${b.oordeel_reden ? `<p><span class="mk-lbl">De controleur</span>${esc(b.oordeel_reden)}</p>` : ''}${b.evaluatiedatum ? `<p class="muted small">Beoordelen op ${datum(b.evaluatiedatum)}</p>` : ''}</div></details>
    <div class="mk-knoppen">${besluitKnoppen(b)}</div></div>`;
  const teken = async () => {
    const alle = await losseActies(); const open = alle.filter((b) => !b.besluit); const klaar = alle.filter((b) => b.besluit);
    vak.innerHTML = alle.length ? `<h2 class="mk-sectie">Zelf te doen <span class="badge">${open.length}</span></h2>
      ${open.map(kaart).join('') || '<p class="mk-klaar-regel"><i data-lucide="check-circle"></i> Alle losse acties zijn afgehandeld.</p>'}
      ${klaar.length ? `<details class="mk-klap mk-rest"><summary>Afgehandeld <span class="badge">${klaar.length}</span></summary>${klaar.map(kaart).join('')}</details>` : ''}
      <h2 class="mk-sectie">Aanbevelingen</h2>` : '';
    $$('[data-besluit]', vak).forEach((k) => { k.onclick = async () => { if (await besluitNemen(alle.find((b) => b.id === Number(k.dataset.bev)), k.dataset.besluit)) teken(); }; });
  };
  // Vanuit een andere pagina naar één kaart: dan alleen die kaart
  await Promise.all([query.id ? null : teken(), renderAanbevelingen($('#td-aanb', c), params, query)]);
}
