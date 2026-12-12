// Ondertapijt niet vergeten: herkennen welke orders met ondertapijt geleverd worden,
// een duidelijke melding op de order, en een vraag bij het leveren en bij de pakbon.
import { sb, check, esc, datum, modal } from './ui.js?v=20261212123631';

const OT_RE = /onder[\s-]?tapijt|anti[\s-]?slip|underlay/i;

// Is deze regel zelf ondertapijt? (artikelnaam of omschrijving)
export const isOndertapijt = (r) => OT_RE.test(r?.artikelen?.naam || '') || OT_RE.test(r?.omschrijving || '');

// Wat speelt er bij deze order: is ondertapijt nodig, en is het al klaargezet of meegeleverd?
export function otStatus(so, regels = []) {
  const ot = regels.filter(isOndertapijt);
  const open = ot.filter((r) => !r.geleverd);
  const nodig = !!so.ondertapijt_mee || ot.length > 0;
  const klaar = !!so.ondertapijt_klaar_op || (ot.length > 0 && !open.length);
  return { nodig, klaar, ot, open, letop: nodig && !klaar && !['geannuleerd', 'offerte'].includes(so.status) };
}

// Korte omschrijving van het ondertapijt op de order, bv. "Luxerton ondertapijt (2 st.)"
export function otTekst(st) {
  if (!st.ot.length) return 'ondertapijt';
  return st.ot.map((r) => { const t = (r.omschrijving || r.artikelen?.naam || 'Ondertapijt').split('\n')[0].trim();
    return Number(r.aantal) > 1 ? `${t} (${Number(r.aantal)} st.)` : t; }).join(', ');
}

async function wie() {
  const { data } = await sb.auth.getUser();
  const e = data?.user?.email || '';
  const n = e.split('@')[0].split(/[._-]/)[0];
  return n ? n.charAt(0).toUpperCase() + n.slice(1) : null;
}

// Vastleggen dat het ondertapijt klaarstaat (of weer terugdraaien)
export async function zetOtKlaar(soId, klaar = true) {
  check(await sb.from('verkooporders').update(klaar
    ? { ondertapijt_klaar_op: new Date().toISOString(), ondertapijt_klaar_door: await wie() }
    : { ondertapijt_klaar_op: null, ondertapijt_klaar_door: null }).eq('id', soId));
}

// Groot meldingsblok bovenaan de verkooporder
export function otBlokHtml(so, st) {
  if (!st.nodig || so.status === 'geannuleerd') return '';
  if (st.klaar) {
    const door = so.ondertapijt_klaar_op ? `${so.ondertapijt_klaar_door ? esc(so.ondertapijt_klaar_door) + ' · ' : ''}${datum(so.ondertapijt_klaar_op)}` : 'meegeleverd';
    return `<div class="ot-klaar"><i data-lucide="check-circle-2"></i><span><b>Ondertapijt</b> staat klaar · ${door}</span>
      ${so.ondertapijt_klaar_op ? '<button class="btn-link small" id="ot-terug">ongedaan maken</button>' : ''}</div>`;
  }
  if (!st.letop) return `<div class="ot-klaar ot-info"><i data-lucide="layers"></i><span>Deze order gaat met <b>${esc(otTekst(st))}</b>.</span></div>`;
  return `<div class="ot-letop" role="alert">
    <span class="ot-ic"><i data-lucide="layers"></i></span>
    <div class="ot-tekst"><b>Let op: ondertapijt meeleveren!</b>
      <span>Bij deze order hoort <b>${esc(otTekst(st))}</b>. Zet het klaar bij het tapijt, zodat het niet vergeten wordt.</span></div>
    <button class="btn primary" id="ot-ok"><i data-lucide="check"></i> Oké, ondertapijt staat klaar</button>
  </div>`;
}

// Vraag bij leveren of pakbon. Geeft 'mee', 'later' of null (annuleren).
export function vraagOndertapijt(st, extra = '') {
  return modal({
    title: 'Let op: ondertapijt!', submitLabel: 'Ja, het ondertapijt gaat mee',
    body: `<div class="ot-vraag"><span class="ot-ic"><i data-lucide="layers"></i></span>
        <p>Bij deze order hoort <b>${esc(otTekst(st))}</b>. Gaat het ondertapijt mee met deze levering?</p></div>
      ${extra ? `<p class="small muted" style="margin-top:12px">${esc(extra)}</p>` : ''}
      <button type="button" class="btn small" id="ot-later" style="margin-top:14px">Nee, het ondertapijt komt later</button>`,
    onOpen: (form) => {
      window.lucide?.createIcons();
      form.querySelector('#ot-later').onclick = () => { form.dataset.keuze = 'later'; form.requestSubmit(); };
    },
    onSubmit: (_v, form) => form.dataset.keuze || 'mee',
  });
}

// Open orders waar het ondertapijt nog klaargezet moet worden (voor het dashboard en de inkooporder)
export async function otMeldingen(alleenOrder = null) {
  let q = sb.from('verkooporders').select('id, verkoopnummer, status, ondertapijt_mee, ondertapijt_klaar_op, klanten(naam), verkooporder_regels(id, omschrijving, aantal, geleverd, artikelen(naam, soort)), inkooporders(status)')
    .in('status', ['bevestigd', 'geleverd', 'gefactureerd', 'betaald']).is('ondertapijt_klaar_op', null);
  if (alleenOrder) q = q.eq('id', alleenOrder);
  const { data, error } = await q.limit(500);
  if (error) return [];
  return (data || []).map((so) => {
    const regels = so.verkooporder_regels || [];
    const st = otStatus(so, regels);
    const tapijtOpen = regels.some((r) => !isOndertapijt(r) && r.artikelen?.soort !== 'dienst' && !r.geleverd);
    const binnen = (so.inkooporders || []).some((p) => p.status === 'ontvangen');
    return { ...so, _st: st, _binnen: binnen, _relevant: st.letop && (tapijtOpen || st.open.length > 0 || (so.ondertapijt_mee && !st.ot.length)) };
  }).filter((so) => so._relevant).sort((a, b) => (b._binnen - a._binnen) || (b.verkoopnummer - a.verkoopnummer));
}

export function otMeldingenHtml(lijst) {
  if (!lijst.length) return '';
  return `<div class="prod-meld ot-meld"><div class="prod-meld-kop"><i data-lucide="layers"></i> <b>${lijst.length === 1 ? '1 order gaat met ondertapijt' : `${lijst.length} orders gaan met ondertapijt`}</b>
    <span class="small muted">Zet het klaar bij het tapijt en klik op de order op "Oké"</span></div>
    ${lijst.map((s) => `<a href="#/verkoop/${s.id}" class="${s._binnen ? 'laat' : ''}"><span><b>Order ${s.verkoopnummer}</b> ${esc(s.klanten?.naam || '')}</span>
      <span>${esc(otTekst(s._st))}${s._binnen ? ' · <b>tapijt is binnen</b>' : ''}</span></a>`).join('')}</div>`;
}
