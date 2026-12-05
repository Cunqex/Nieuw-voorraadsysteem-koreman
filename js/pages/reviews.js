// Reviews: twee weken na levering kun je de klant een mail sturen met de vraag om een Google-review.
// Er gaat niets vanzelf weg: per order kies je Versturen (met voorbeeld) of Overslaan.
import { sb, check, esc, $, setTitle, alles, datum, toast, modal, formFields, on, money } from '../ui.js?v=20261205152844';
import { sjabloon, vul } from '../mailsjablonen.js?v=20261205152844';

const DAGEN = 14;          // zo lang na levering wachten
const TERUG = 120;         // orders die langer geleden geleverd zijn tonen we niet meer
const dagenGeleden = (d) => Math.floor((Date.now() - new Date(String(d).slice(0, 10) + 'T12:00:00')) / 864e5);
const isoTerug = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };

export async function lijst() {
  const [orders, verz] = await Promise.all([
    alles(() => sb.from('verkooporders').select('id, orderbev_nummer, factuurnummer, geleverd_op, status, taal, klant_referentie, klant_id, klanten(naam, contactpersoon, email)')
      .not('geleverd_op', 'is', null).gte('geleverd_op', isoTerug(TERUG)).neq('status', 'geannuleerd').order('geleverd_op', { ascending: false })),
    alles(() => sb.from('review_verzoeken').select('verkooporder_id, status, aan, datum, verkooporders(klant_id)').order('datum')),
  ]);
  const V = new Map(verz.map((v) => [v.verkooporder_id, v]));
  const alGevraagd = new Map(); verz.filter((v) => v.status === 'verstuurd').forEach((v) => { if (v.verkooporders?.klant_id) alGevraagd.set(v.verkooporders.klant_id, v.datum); });
  return orders.map((o) => { const v = V.get(o.id); const n = dagenGeleden(o.geleverd_op);
    return { ...o, dagen: n, verzoek: v || null, eerder: !v && alGevraagd.get(o.klant_id) || null, groep: v ? v.status : n >= DAGEN ? 'klaar' : 'wacht' }; });
}
export const aantalKlaar = async () => (await lijst().catch(() => [])).filter((o) => o.groep === 'klaar').length;

export async function render(c) {
  setTitle('Reviews');
  c.innerHTML = `
    <div class="page-head"><h1>Reviews</h1></div>
    <div class="help">Twee weken nadat een order op geleverd is gezet, komt de klant hier te staan. Jij beslist per klant: <b>Bekijk en verstuur</b> stuurt een mail met de vraag om een Google-review, <b>Overslaan</b> als je deze klant geen verzoek wilt sturen. Er gaat niets vanzelf weg.</div>
    <div id="rv-waarschuwing"></div>
    <div class="toolbar"><div class="segmented" id="groepen"></div></div>
    <div id="inhoud"><p class="muted">Gegevens laden…</p></div>`;
  const inst = check(await sb.from('instellingen').select('bedrijfsnaam, review_link').eq('id', 1).single());
  if (!inst.review_link) $('#rv-waarschuwing', c).innerHTML = '<div class="warnbox" style="margin-bottom:16px"><div><b>De link naar jullie Google-reviews is nog niet ingevuld.</b> Vul hem in bij <a href="#/instellingen">Instellingen</a>, onder Bedrijfsgegevens. Zonder link kun je geen verzoek versturen.</div></div>';
  let rijen = []; let groep = 'klaar';
  const NAAM = { klaar: 'Klaar om te versturen', wacht: 'Nog geen 2 weken', verstuurd: 'Verstuurd', overgeslagen: 'Overgeslagen' };
  const teken = () => {
    const tel = (g) => rijen.filter((r) => r.groep === g).length;
    $('#groepen', c).innerHTML = Object.entries(NAAM).map(([k, l]) => `<button type="button" class="btn ${k === groep ? 'primary' : ''}" data-g="${k}">${l} (${tel(k)})</button>`).join('');
    const l = rijen.filter((r) => r.groep === groep);
    $('#inhoud', c).innerHTML = `<div class="card">${l.length ? `<div class="table-wrap"><table class="list"><thead><tr><th>Klant</th><th>Order</th><th>Geleverd</th><th>${groep === 'verstuurd' || groep === 'overgeslagen' ? 'Wanneer' : 'E-mailadres'}</th><th></th></tr></thead><tbody>
      ${l.map((r) => `<tr><td><b>${esc(r.klanten?.naam || '')}</b>${r.eerder ? `<div class="small" style="color:#9a5b00">Kreeg al een verzoek op ${datum(r.eerder)}</div>` : ''}</td>
        <td><a href="#/verkoop/${r.id}">${r.orderbev_nummer ? `Order ${r.orderbev_nummer}` : 'Order'}</a>${r.klant_referentie ? `<div class="small muted">${esc(r.klant_referentie)}</div>` : ''}</td>
        <td style="white-space:nowrap">${datum(r.geleverd_op)}<div class="small muted">${r.dagen} dagen geleden</div></td>
        <td>${r.verzoek ? `${datum(r.verzoek.datum)}${r.verzoek.aan ? `<div class="small muted">${esc(r.verzoek.aan)}</div>` : ''}` : r.klanten?.email ? esc(r.klanten.email) : '<span class="badge red">Geen e-mailadres</span>'}</td>
        <td style="text-align:right;white-space:nowrap">${groep === 'klaar' || groep === 'wacht' ? `<button class="btn small primary" data-stuur="${r.id}"><i data-lucide="send"></i> Bekijk en verstuur</button> <button class="btn small" data-skip="${r.id}">Overslaan</button>`
          : groep === 'overgeslagen' ? `<button class="btn small" data-terug="${r.id}">Terugzetten</button>` : ''}</td></tr>`).join('')}
      </tbody></table></div>` : `<p class="empty">${groep === 'klaar' ? 'Er staat niemand klaar. Klanten verschijnen hier twee weken na de levering.' : 'Niets in deze lijst.'}</p>`}</div>`;
    c.querySelectorAll('#groepen .btn').forEach((b) => { b.onclick = () => { groep = b.dataset.g; teken(); }; });
    window.lucide?.createIcons();
  };
  const laad = async () => { rijen = await lijst(); teken(); };
  on(c, 'click', '[data-skip]', async (_e, el) => { check(await sb.from('review_verzoeken').upsert({ verkooporder_id: Number(el.dataset.skip), status: 'overgeslagen', aan: null })); toast('Overgeslagen', 'ok'); laad(); });
  on(c, 'click', '[data-terug]', async (_e, el) => { check(await sb.from('review_verzoeken').delete().eq('verkooporder_id', Number(el.dataset.terug))); laad(); });
  on(c, 'click', '[data-stuur]', async (_e, el) => {
    const r = rijen.find((x) => x.id === Number(el.dataset.stuur)); const kl = r.klanten || {};
    if (!inst.review_link) { toast('Vul eerst de link naar de Google-reviews in bij Instellingen', 'error'); return; }
    const { data: st } = await sb.functions.invoke('mail-versturen', { body: { actie: 'status' } }).catch(() => ({ data: null }));
    if (!st?.klaar) { toast('Mailen is nog niet ingesteld (zie Instellingen)', 'error'); return; }
    const taal = r.taal === 'en' ? 'en' : 'nl'; const sj = await sjabloon('review', taal);
    const v = { aanhef: kl.contactpersoon || kl.naam || (taal === 'en' ? 'Sir / Madam' : 'heer/mevrouw'), nummer: r.orderbev_nummer || '', ordernummer: r.orderbev_nummer || '', referentie: r.klant_referentie || '',
      bedrijf: inst.bedrijfsnaam || 'Koreman', reviewlink: inst.review_link, bedrag: '', iban: '' };
    const uit = await modal({ title: `Reviewverzoek aan ${kl.naam || 'klant'}`, submitLabel: 'Verzenden', wide: true,
      body: `<p class="small muted" style="margin-bottom:12px">De mail gaat weg vanaf <b>${esc(st.afzender)}</b>, zonder bijlage.${r.eerder ? ` Let op: deze klant kreeg al een verzoek op ${datum(r.eerder)}.` : ''}</p>
        ${formFields([{ name: 'aan', label: 'Aan', required: true, full: true }, { name: 'onderwerp', label: 'Onderwerp', required: true, full: true }, { name: 'tekst', label: 'Bericht', type: 'textarea', required: true }],
          { aan: kl.email || '', onderwerp: vul(sj.onderwerp, v), tekst: vul(sj.tekst, v) })}`,
      onOpen: (form) => { form.elements.tekst.style.minHeight = '260px'; },
      onSubmit: async (f, form) => {
        const knop = form.querySelector('button[type=submit]'); knop.disabled = true;
        const { data: res, error } = await sb.functions.invoke('mail-versturen', { body: { aan: f.aan, onderwerp: f.onderwerp, tekst: f.tekst } });
        if (error || !res?.ok) { toast(res?.fout || 'Het verzenden is mislukt', 'error'); knop.disabled = false; return false; }
        await sb.from('review_verzoeken').upsert({ verkooporder_id: r.id, status: 'verstuurd', aan: f.aan, datum: new Date().toISOString() });
        await sb.from('mail_log').insert({ document: 'Reviewverzoek', verkooporder_id: r.id, aan: f.aan, onderwerp: f.onderwerp, door: res.door || null });
        return { aan: f.aan };
      } });
    if (uit) { toast(`Verstuurd naar ${uit.aan}`, 'ok'); laad(); }
  });
  void money;
  await laad();
}
