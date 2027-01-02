import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js?v=20270102150645';

export const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ---------- Formatters ----------
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function money(v, cur = 'EUR') {
  if (v === null || v === undefined || v === '') return '–';
  const n = Number(v);
  return (cur === 'USD' ? '$ ' : '€ ') + n.toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
export const num = (v, d = 0) => (v === null || v === undefined || v === '') ? '–' : Number(v).toLocaleString('nl-NL', { maximumFractionDigits: d === 0 ? 2 : d });
export function datum(v) {
  if (!v) return '–';
  const d = new Date(v);
  return d.toLocaleDateString('nl-NL', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
export const vandaag = () => new Date().toISOString().slice(0, 10);
// zoekterm uit de zoekbalk bovenin (lijsten van inkoop- en verkooporders filteren daarmee)
export const zoekterm = () => document.getElementById('global-q')?.value.trim() || '';
export const maat = (a) => (a?.breedte_cm && a?.lengte_cm) ? `${num(a.lengte_cm)} x ${num(a.breedte_cm)} cm` : '';
export const m2 = (a) => (a?.breedte_cm && a?.lengte_cm) ? (a.breedte_cm * a.lengte_cm) / 10000 : null;

// ---------- Labels ----------
// Totaal van een verkoopregel: aantal x prijs, min korting in procenten, min korting in euro's
export const soRegelTotaal = (r) => r.aantal * r.prijs * (1 - Number(r.korting_pct || 0) / 100) - Number(r.korting_bedrag || 0);
// Kleuren van een artikel als tekst: "ARS 1234, zandbeige"
// Hoe de klant bij ons terechtgekomen is (alleen intern)
export const HERKOMST = ['Google (organisch)', 'Google Ads', 'Meta Ads (Facebook / Instagram)', 'Instagram', 'Facebook', 'Webshop', 'Langs de showroom',
  'Bestaande klant', 'Via via / aanbeveling', 'Architect of interieurontwerper', 'Agent (La Vie Maison)', 'Beurs', 'Anders'];
export const herkomstOpties = (huidig) => [...new Set([...HERKOMST, ...(huidig ? [huidig] : [])])].map((x) => [x, x]);
// Hoe een betaling gedaan is
export const BETAALWIJZEN = { bank: 'Bank (overgemaakt)', pin: 'Pin', contant: 'Contant', creditcard: 'Creditcard', online: 'Online (webshop: Shopify / Mollie / Stripe)' };
export const betaalwijzeKort = (w) => ({ bank: 'Bank', pin: 'Pin', contant: 'Contant', creditcard: 'Creditcard', online: 'Online' }[w] || '');
export const betaalwijzeKeuze = (id, w) => `<select class="bw-keuze" data-bw="${id}" aria-label="Hoe betaald">${w ? '' : '<option value="">Kies…</option>'}${Object.entries(BETAALWIJZEN).map(([k, l]) => `<option value="${k}" ${k === w ? 'selected' : ''}>${l.replace(' (overgemaakt)', '')}</option>`).join('')}</select>`;
// Foto van een artikel: de eigen foto, anders die van het design. Een lege tekst ('') als eigen foto betekent: bewust geen foto tonen.
export const artFoto = (a) => (!a ? '' : a.foto_pad === '' ? '' : a.foto_pad || a.designs?.hoofdfoto_pad || '');
export const kleurNaam = (k) => (k?.soort === 'ars' ? `ARS ${k.naam}` : String(k?.naam ?? ''));
export const kleurenTekst = (lijst) => (Array.isArray(lijst) ? lijst.map(kleurNaam).filter(Boolean).join(', ') : '');
export const SOORT_ARTIKEL = { voorraad: 'Voorraadtapijt', maatwerk: 'Maatwerk op bestelling', staal: 'Staal', dienst: 'Dienst' };
export const SOORT_KLANT = { particulier: 'Particulier', zakelijk: 'Zakelijk', architect: 'Architect', agent: 'Agent' };
export const BTW = { nl21: '21% btw (Nederland)', eu_verlegd: '0% btw verlegd (EU zakelijk)', export0: '0% btw (export buiten EU)' };
export const PO_STATUS = {
  concept: ['Concept', ''], verstuurd: ['Verstuurd', 'blue'], bevestigd: ['Bevestigd door leverancier', 'blue'],
  in_productie: ['In productie', 'orange'], verzonden: ['Verzonden', 'orange'], ontvangen: ['Ontvangen', 'green'], geannuleerd: ['Geannuleerd', 'red'],
};
export const SO_STATUS = {
  offerte: ['Offerte', ''], bevestigd: ['Bevestigd', 'blue'], geleverd: ['Geleverd', 'orange'],
  gefactureerd: ['Gefactureerd', 'orange'], betaald: ['Betaald', 'green'], geannuleerd: ['Geannuleerd', 'red'],
};
export const badge = (map, key) => { const [t, c] = map[key] || [key, '']; return `<span class="badge ${c}">${esc(t)}</span>`; };

// ---------- DOM helpers ----------
export function $(sel, root = document) { return root.querySelector(sel); }
export function $$(sel, root = document) { return [...root.querySelectorAll(sel)]; }
// Gedelegeerde event-handler. Loopt een (async) actie nog, dan wordt een
// tweede klik genegeerd – zo kan een knop nooit dubbel afgaan.
export function on(root, event, selector, handler) {
  let busy = false;
  root.addEventListener(event, (e) => {
    const t = e.target.closest?.(selector);
    if (!t || !root.contains(t) || busy) return;
    const r = handler(e, t);
    if (r && typeof r.finally === 'function') { busy = true; r.finally(() => { busy = false; }); }
  });
}

// Huidige pagina opnieuw opbouwen (na opslaan/verwijderen). Scrollpositie blijft staan.
export function refresh() { window.dispatchEvent(new Event('app:refresh')); }

export function toast(msg, type = '') {
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.textContent = msg;
  $('#toast-root').appendChild(t);
  setTimeout(() => t.remove(), type === 'error' ? 7000 : 3500);
}

// Controleer Supabase-resultaat; gooit fout met nette melding
export function check({ data, error }) {
  if (error) {
    console.error(error);
    toast('Fout: ' + (error.message || error), 'error');
    throw error;
  }
  return data;
}

// ---------- Modal ----------
export function modal({ title, body, submitLabel = 'Opslaan', onSubmit, wide = false, onOpen, danger = false }) {
  return new Promise((resolve) => {
    const root = $('#modal-root');
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = `<form class="modal" style="${wide ? 'max-width:1000px' : ''}">
      <h2>${esc(title)}</h2>
      <div class="modal-body">${body}</div>
      <div class="actions">
        <button type="button" class="btn" data-cancel>Annuleren</button>
        ${onSubmit ? `<button type="submit" class="btn ${danger ? 'danger-solid' : 'primary'}">${esc(submitLabel)}</button>` : ''}
      </div></form>`;
    root.appendChild(bg);
    const form = $('form', bg);
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || root.lastElementChild !== bg) return;
      close(null);
    };
    document.addEventListener('keydown', onKey);
    const close = (v) => { document.removeEventListener('keydown', onKey); bg.remove(); resolve(v); };
    $('[data-cancel]', bg).onclick = () => close(null);
    bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(null); });
    form.onsubmit = async (e) => {
      e.preventDefault();
      const btn = $('button[type=submit]', form);
      btn.disabled = true;
      try {
        const res = await onSubmit(readForm(form), form);
        if (res !== false) close(res ?? true);
      } catch (err) { console.error(err); }
      btn.disabled = false;
    };
    onOpen?.(form);
    const first = $('input:not([type=hidden]):not(.combo-input),select,textarea,.combo-btn', $('.modal-body', form));
    (first || $('button[type=submit]', form))?.focus();
  });
}

export function confirmBox(text, label = 'Ja, doorgaan') {
  const danger = /verwijder|annuleer/i.test(label);
  return modal({ title: 'Weet je het zeker?', body: `<p>${esc(text)}</p>`, submitLabel: label, danger, onSubmit: () => true });
}

// ---------- Forms ----------
// fields: [{name, label, type:'text'|'number'|'textarea'|'select'|'checkbox'|'date', options:{v:label}|[[v,l]], full, hint, step, required}]
export function formFields(fields, values = {}) {
  return `<div class="form-grid">${fields.map((f) => {
    const v = values[f.name] ?? f.default ?? '';
    const req = f.required ? 'required' : '';
    const cls = f.full ? 'full' : '';
    const hint = f.hint ? `<span class="hint">${esc(f.hint)}</span>` : '';
    const lbl = f.info ? `<span class="lbl">${esc(f.label)} <i class="info" title="${esc(f.info)}">i</i></span>` : esc(f.label);
    if (f.type === 'checkbox') {
      return `<label class="check ${cls}"><input type="checkbox" name="${f.name}" ${v ? 'checked' : ''}> ${esc(f.label)}</label>`;
    }
    if (f.type === 'textarea') {
      return `<label class="${f.narrow ? '' : cls || 'full'}">${lbl}<textarea name="${f.name}" ${req}>${esc(v)}</textarea>${hint}</label>`;
    }
    if (f.type === 'combo') {
      return `<div class="field ${cls}"><span>${lbl}</span>${comboHtml({ name: f.name, options: f.options, value: v, placeholder: f.placeholder, empty: f.empty, required: f.required })}${hint}</div>`;
    }
    if (f.type === 'select') {
      const opts = Array.isArray(f.options) ? f.options : Object.entries(f.options);
      return `<label class="${cls}">${lbl}<select name="${f.name}" ${req}>
        ${f.empty !== undefined ? `<option value="">${esc(f.empty)}</option>` : ''}
        ${opts.map(([ov, ol]) => `<option value="${esc(ov)}" ${String(ov) === String(v) ? 'selected' : ''}>${esc(ol)}</option>`).join('')}
      </select>${hint}</label>`;
    }
    const step = f.type === 'number' ? `step="${f.step || 'any'}"` : '';
    return `<label class="${cls}">${lbl}<input type="${f.type || 'text'}" name="${f.name}" value="${esc(v)}" ${step} ${req} ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ''}>${hint}</label>`;
  }).join('')}</div>`;
}

// Leest form naar object; lege strings → null, numbers → Number, checkbox → bool
export function readForm(form) {
  const out = {};
  $$('input[name],select[name],textarea[name]', form).forEach((el) => {
    if (el.type === 'checkbox') out[el.name] = el.checked;
    else if (el.type === 'number') out[el.name] = el.value === '' ? null : Number(el.value);
    else if (el.type === 'file') return;
    else out[el.name] = el.value.trim() === '' ? null : el.value.trim();
  });
  return out;
}

// ---------- Storage (foto's / CAD's) ----------
// De link naar een foto blijft een week dezelfde en wordt in de browser onthouden. Daardoor haalt de browser een foto
// maar één keer op (uit zijn eigen cache) in plaats van bij elk bezoek opnieuw: dat scheelt veel dataverkeer bij Supabase.
const URL_GELDIG = 7 * 24 * 3600;            // seconden dat een link werkt
const URL_HERGEBRUIK = 6 * 24 * 3600 * 1000; // zo lang gebruiken we dezelfde link opnieuw
const URL_SLEUTEL = 'media-urls-v1';
const urlCache = new Map();
try { Object.entries(JSON.parse(localStorage.getItem(URL_SLEUTEL) || '{}')).forEach(([p, [url, exp]]) => { if (exp > Date.now()) urlCache.set(p, { url, exp }); }); } catch { /* geen opslag */ }
let urlTimer = null;
const bewaarUrls = () => { clearTimeout(urlTimer); urlTimer = setTimeout(() => {
  try { const o = {}; const nu = Date.now(); urlCache.forEach((v, p) => { if (v.exp > nu) o[p] = [v.url, v.exp]; }); localStorage.setItem(URL_SLEUTEL, JSON.stringify(o)); } catch { /* opslag vol: dan alleen in het geheugen */ }
}, 400); };
export function wisMediaUrls() { urlCache.clear(); try { localStorage.removeItem(URL_SLEUTEL); } catch { /* geen opslag */ } }
export async function mediaUrl(path) {
  if (!path) return null;
  const c = urlCache.get(path);
  if (c && c.exp > Date.now()) return c.url;
  const { data } = await sb.storage.from('media').createSignedUrl(path, URL_GELDIG);
  if (!data) return null;
  urlCache.set(path, { url: data.signedUrl, exp: Date.now() + URL_HERGEBRUIK }); bewaarUrls();
  return data.signedUrl;
}
// Vul alle <img data-path="..."> in een container (alle links in één verzoek)
export async function loadImages(root) {
  const imgs = $$('img[data-path]', root).filter((i) => i.dataset.path);
  const now = Date.now();
  const need = [...new Set(imgs.map((i) => i.dataset.path))].filter((p) => !(urlCache.get(p)?.exp > now));
  for (let i = 0; i < need.length; i += 100) {
    const { data } = await sb.storage.from('media').createSignedUrls(need.slice(i, i + 100), URL_GELDIG);
    (data || []).forEach((d) => { if (d.signedUrl) urlCache.set(d.path, { url: d.signedUrl, exp: now + URL_HERGEBRUIK }); });
  }
  if (need.length) bewaarUrls();
  imgs.forEach((img) => {
    const u = urlCache.get(img.dataset.path)?.url;
    // lukt een onthouden link niet meer (foto vervangen of verwijderd): één keer een verse link proberen
    img.onerror = () => {
      if (!img.dataset.opnieuw && urlCache.has(img.dataset.path)) { img.dataset.opnieuw = '1'; urlCache.delete(img.dataset.path); bewaarUrls();
        mediaUrl(img.dataset.path).then((v) => { if (v) img.src = v; else { img.removeAttribute('src'); img.classList.add('img-fout'); } }); return; }
      img.removeAttribute('src'); img.classList.add('img-fout'); };
    // foto's buiten beeld pas ophalen als je ernaartoe scrolt
    if (!img.hasAttribute('loading') && !location.hash.startsWith('#/doc') && !img.closest('.modal, .vel, .print')) img.loading = 'lazy'; // niet op documenten die geprint worden
    img.decoding = 'async';
    if (u) img.src = u; else img.classList.add('img-fout');
  });
}
export const isImage = (p) => /\.(jpe?g|png|gif|webp|avif|bmp)$/i.test(p || '');
// Foto verkleinen voor opslag: langste zijde hooguit `max` pixels, als jpg. Ruim scherp genoeg voor scherm, pdf en staalkaart (300 dpi).
// Geeft het origineel terug als het geen foto is, al klein is, of er niet kleiner van wordt.
export async function verkleinFoto(file, max = 2000, kwaliteit = 0.88) {
  if (!/^image\/(jpeg|png|webp|bmp)$/i.test(file.type || '')) return file;
  try {
    const img = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(file));
    const f = Math.min(1, max / Math.max(img.width, img.height));
    if (f === 1 && file.size < 500 * 1024) return file;
    const cv = document.createElement('canvas'); cv.width = Math.round(img.width * f); cv.height = Math.round(img.height * f);
    const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(img, 0, 0, cv.width, cv.height);
    const blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', kwaliteit));
    if (!blob || blob.size > file.size * 0.85) return file;
    return new File([blob], (file.name || 'foto').replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch { return file; }
}
export async function uploadFile(folder, file) {
  file = await verkleinFoto(file);
  const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `${folder}/${Date.now()}-${safe}`;
  check(await sb.storage.from('media').upload(path, file, { upsert: false, cacheControl: '31536000' }));
  return path;
}

// ---------- Artikel zoeken (autocomplete) ----------
export function artikelPicker(input, onPick, { filter } = {}) {
  const wrap = input.parentElement;
  wrap.classList.add('ac');
  let list = null; let timer;
  const close = () => { list?.remove(); list = null; };
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const q = input.value.trim();
      if (q.length < 1) return close();
      let query = sb.from('artikelen').select('id, artikelnummer, naam, omschrijving, soort, leverancier_id, inkoopprijs, verkoopprijs, breedte_cm, lengte_cm, foto_pad, kleuren, design_id, designs(hoofdfoto_pad, design_code_lev)').eq('actief', true).limit(15);
      if (/^\d+$/.test(q)) query = query.ilike('artikelnummer', `${q}%`).order('artikelnummer');
      else query = query.or(`naam.ilike.%${q.replace(/[%,()]/g, '')}%,omschrijving.ilike.%${q.replace(/[%,()]/g, '')}%`);
      if (filter) query = filter(query);
      const rows = check(await query);
      close();
      list = document.createElement('div');
      list.className = 'ac-list';
      list.innerHTML = rows.length ? rows.map((r, i) => `<div class="ac-item" data-i="${i}">
        <b>${r.artikelnummer}</b><span>${esc(r.naam)}</span><span class="muted small" style="margin-left:auto">${esc([maat(r), SOORT_ARTIKEL[r.soort]].filter(Boolean).join(' · '))}</span></div>`).join('')
        : '<div class="ac-item muted">Niets gevonden</div>';
      wrap.appendChild(list);
      list.addEventListener('mousedown', (e) => {
        const it = e.target.closest('[data-i]');
        if (!it) return;
        e.preventDefault();
        onPick(rows[Number(it.dataset.i)]);
        input.value = '';
        close();
      });
    }, 200);
  });
  input.addEventListener('blur', () => setTimeout(close, 150));
}

// Haal rijen uit een view op en hang ze als ._t aan de bijbehorende records
export async function withTotals(rows, view, key, select = '*') {
  if (!rows.length) return rows;
  const ids = rows.map((r) => r.id);
  const delen = [];
  for (let i = 0; i < ids.length; i += 200) delen.push(ids.slice(i, i + 200));
  const out = (await Promise.all(delen.map((d) => sb.from(view).select(select).in(key, d)))).flatMap(check);
  const map = new Map(out.map((t) => [t[key], t]));
  rows.forEach((r) => { r._t = map.get(r.id) || {}; });
  return rows;
}

// Haalt alle rijen op, ook als het er meer dan 1000 zijn. maak() geeft telkens een verse query.
export async function alles(maak, max = 20000) {
  const out = [];
  for (let van = 0; van < max; van += 1000) {
    const deel = check(await maak().range(van, van + 999));
    out.push(...deel);
    if (deel.length < 1000) break;
  }
  return out;
}

// ---------- Artikel kiezen in een venster: zoeken, foto's, nieuwste bovenaan ----------
// Koppelt het venster aan een zoekveld: klikken (of Enter) opent het venster.
export function artikelKiezer(input, onPick, { filter, titel = 'Artikel toevoegen' } = {}) {
  input.readOnly = true; input.style.cursor = 'pointer';
  const open = () => {
    if (document.querySelector('.kies-venster')) return;
    const root = $('#modal-root');
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal kies-venster" role="dialog" aria-label="${esc(titel)}">
      <h2>${esc(titel)}<button type="button" class="btn small" data-sluit style="float:right;margin-top:-4px">Sluiten</button></h2>
      <div class="kies-kop">
        <div class="search"><i data-lucide="search"></i><input id="kies-q" placeholder="Zoek op artikelnummer, naam of omschrijving…" autocomplete="off"></div>
        <select id="kies-soort" aria-label="Soort"><option value="">Alle soorten</option>${Object.entries(SOORT_ARTIKEL).map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</select>
        <label class="check"><input type="checkbox" id="kies-vrd"> Alleen op voorraad</label>
      </div>
      <p class="small muted kies-info" id="kies-info"></p>
      <div class="kies-lijst" id="kies-lijst"></div>
    </div>`;
    root.appendChild(bg);
    const sluit = () => { document.removeEventListener('keydown', onKey); bg.remove(); };
    const onKey = (e) => { if (e.key === 'Escape' && root.lastElementChild === bg) { e.preventDefault(); sluit(); } };
    document.addEventListener('keydown', onKey);
    $('[data-sluit]', bg).onclick = sluit;
    bg.addEventListener('mousedown', (e) => { if (e.target === bg) sluit(); });

    let rijen = []; let seq = 0; let toon = 40;
    const laad = async () => {
      const mine = ++seq;
      const q = $('#kies-q', bg).value.trim().replace(/[%,()]/g, '');
      const soort = $('#kies-soort', bg).value; const opVrd = $('#kies-vrd', bg).checked;
      let ids = null;
      if (opVrd) ids = (await alles(() => sb.from('v_voorraad').select('artikel_id').gt('voorraad_totaal', 0).order('artikel_id'))).map((v) => v.artikel_id);
      let query = sb.from('artikelen').select('id, artikelnummer, naam, omschrijving, soort, leverancier_id, inkoopprijs, verkoopprijs, breedte_cm, lengte_cm, materiaal, foto_pad, kleuren, design_id, designs(hoofdfoto_pad, design_code_lev), leveranciers(naam)', { count: 'exact' })
        .eq('actief', true).order('artikelnummer', { ascending: false }).order('id', { ascending: false }).limit(toon);
      if (q) query = /^\d+$/.test(q) ? query.or(`artikelnummer.ilike.${q}%,productnr_lev.ilike.%${q}%`) : query.or(`naam.ilike.%${q}%,omschrijving.ilike.%${q}%,productnr_lev.ilike.%${q}%`);
      if (soort) query = query.eq('soort', soort);
      if (ids) query = query.in('id', ids.length ? ids : [-1]);
      if (filter) query = filter(query);
      const res = await query;
      if (mine !== seq) return;
      rijen = check(res); const totaal = res.count ?? rijen.length;
      await withTotals(rijen, 'v_voorraad', 'artikel_id');
      if (mine !== seq) return;
      $('#kies-info', bg).textContent = rijen.length ? `${q || soort || opVrd ? `${totaal} gevonden` : `${totaal} artikelen`}, nieuwste bovenaan. Klik op een artikel om het toe te voegen.` : '';
      $('#kies-lijst', bg).innerHTML = rijen.length ? rijen.map((r, i) => {
        const foto = artFoto(r); const v = Number(r._t?.in_showroom ?? r._t?.voorraad_totaal ?? 0);
        return `<button type="button" class="kies-item" data-i="${i}">
          <span class="kies-foto">${foto ? `<img data-path="${esc(foto)}" alt="">` : '<i data-lucide="image-off"></i>'}</span>
          <span class="kies-tekst"><span class="kies-nr">${esc(r.artikelnummer)} · ${esc(SOORT_ARTIKEL[r.soort] || '')}</span><b>${esc(r.naam)}</b>
            <span class="small muted">${esc([maat(r), r.materiaal, r.leveranciers?.naam].filter(Boolean).join(' · '))}</span></span>
          <span class="kies-rechts"><b>${r.verkoopprijs ? money(r.verkoopprijs) : ''}</b><span class="badge ${v > 0 ? 'green' : ''}">${v > 0 ? `${num(v)} in showroom` : 'Niet op voorraad'}</span></span>
        </button>`; }).join('') + (totaal > rijen.length ? `<button type="button" class="btn kies-meer" data-meer>Toon meer (${rijen.length} van ${totaal})</button>` : '')
        : '<p class="empty">Niets gevonden. Probeer een ander nummer of een deel van de naam.</p>';
      loadImages($('#kies-lijst', bg));
    };
    let t;
    $('#kies-q', bg).addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { toon = 40; laad(); }, 220); });
    ['#kies-soort', '#kies-vrd'].forEach((s) => $(s, bg).addEventListener('change', () => { toon = 40; laad(); }));
    $('#kies-q', bg).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (rijen.length === 1) $('.kies-item', bg).click(); } });
    $('#kies-lijst', bg).addEventListener('click', (e) => {
      if (e.target.closest('[data-meer]')) { toon += 60; laad(); return; }
      const it = e.target.closest('.kies-item'); if (!it) return;
      const r = rijen[Number(it.dataset.i)];
      sluit(); onPick(r);
    });
    laad();
    setTimeout(() => $('#kies-q', bg).focus(), 30);
  };
  input.addEventListener('click', open);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
}

// Opties voor de zoekbare keuzelijsten
export const klantOpt = (k) => [k.id, k.naam, [k.nummer, k.postcode_plaats].filter(Boolean).join(' · ')];
export const levOpt = (l) => [l.id, l.naam, [l.nummer, l.land, l.valuta].filter(Boolean).join(' · ')];
export const designOpt = (d) => [d.id, d.naam, d.design_code_lev || ''];

// ---------- Kleine helpers ----------
export async function loadOptions(table, label = 'naam', extra = '') {
  const rows = check(await sb.from(table).select(`id, ${label}${extra ? ',' + extra : ''}`).eq('actief', true).order(label));
  return rows;
}
export function setTitle(t) { document.title = t ? `Voorraadsysteem - ${t}` : 'Voorraadsysteem'; }


// ===================== Zoekbare keuzelijst (combobox) =====================
// Vervangt de standaard <select> bij lange lijsten (klanten, leveranciers, designs).
// options: [[waarde, label, subtekst?], …]
const comboData = new Map();
let comboSeq = 0;
export function comboHtml({ name, options, value, placeholder = 'Kies…', empty, required, id }) {
  const key = 'c' + (++comboSeq);
  if (comboData.size > 400) comboData.delete(comboData.keys().next().value);
  const opts = options.map((o) => ({ v: String(o[0]), l: String(o[1] ?? ''), s: o[2] ? String(o[2]) : '' }));
  comboData.set(key, { opts, empty, placeholder });
  const cur = opts.find((o) => o.v === String(value ?? ''));
  return `<div class="combo" data-combo="${key}" ${id ? `id="${id}"` : ''}>
    <input class="combo-input" name="${name}" value="${esc(cur ? cur.v : '')}" ${required ? 'required' : ''} tabindex="-1" autocomplete="off" aria-hidden="true">
    <button type="button" class="combo-btn" aria-haspopup="listbox"><span class="combo-val ${cur ? '' : 'ph'}">${esc(cur ? cur.l : (empty ?? placeholder))}</span><i data-lucide="chevrons-up-down"></i></button>
  </div>`;
}
export function comboSet(combo, value) {
  const d = comboData.get(combo.dataset.combo);
  const o = d?.opts.find((x) => x.v === String(value ?? ''));
  $('.combo-input', combo).value = o ? o.v : '';
  const lbl = $('.combo-val', combo);
  lbl.textContent = o ? o.l : (d?.empty ?? d?.placeholder ?? '');
  lbl.classList.toggle('ph', !o);
}
function comboClose() { $$('.combo-pop').forEach((p) => p.remove()); $$('.combo.open').forEach((c) => c.classList.remove('open')); }
function comboRender(combo) {
  const d = comboData.get(combo.dataset.combo);
  const pop = $('.combo-pop', combo);
  if (!d || !pop) return;
  const q = $('.combo-q', pop).value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const cur = $('.combo-input', combo).value;
  const hits = d.opts.filter((o) => { const t = (o.l + ' ' + o.s).toLowerCase(); return q.every((w) => t.includes(w)); });
  const MAX = 60;
  let html = '';
  if (d.empty !== undefined && !q.length) html += `<div class="combo-opt muted" data-v="">${esc(d.empty)}</div>`;
  html += hits.slice(0, MAX).map((o) => `<div class="combo-opt ${o.v === cur ? 'sel' : ''}" data-v="${esc(o.v)}"><span>${esc(o.l)}</span>${o.s ? `<small>${esc(o.s)}</small>` : ''}</div>`).join('');
  if (!hits.length) html += '<div class="combo-none">Niets gevonden</div>';
  if (hits.length > MAX) html += `<div class="combo-none">Nog ${hits.length - MAX} meer – typ om te zoeken</div>`;
  const list = $('.combo-list', pop);
  list.innerHTML = html;
  (list.querySelector('.combo-opt.sel') || list.querySelector('.combo-opt'))?.classList.add('act');
  list.querySelector('.act')?.scrollIntoView({ block: 'nearest' });
}
function comboOpen(combo) {
  comboClose();
  const d = comboData.get(combo.dataset.combo);
  if (!d) return;
  combo.classList.add('open');
  const pop = document.createElement('div');
  pop.className = 'combo-pop';
  pop.innerHTML = `<div class="combo-search"><i data-lucide="search"></i><input class="combo-q" placeholder="Typ om te zoeken…" autocomplete="off"></div><div class="combo-list" role="listbox"></div>`;
  combo.appendChild(pop);
  const r = combo.getBoundingClientRect();
  if (r.bottom + 330 > window.innerHeight && r.top > 330) pop.classList.add('up');
  comboRender(combo);
  $('.combo-q', pop).focus();
}
function comboPick(combo, value) {
  comboSet(combo, value);
  comboClose();
  $('.combo-btn', combo).focus();
  $('.combo-input', combo).dispatchEvent(new Event('change', { bubbles: true }));
}
document.addEventListener('click', (e) => {
  const btn = e.target.closest?.('.combo-btn');
  if (!btn) return;
  const combo = btn.closest('.combo');
  if (combo.classList.contains('open')) comboClose(); else comboOpen(combo);
});
document.addEventListener('mousedown', (e) => {
  const opt = e.target.closest?.('.combo-opt');
  if (opt) { e.preventDefault(); comboPick(opt.closest('.combo'), opt.dataset.v); return; }
  if (!e.target.closest?.('.combo.open')) comboClose();
});
document.addEventListener('input', (e) => { if (e.target.classList?.contains('combo-q')) comboRender(e.target.closest('.combo')); });
document.addEventListener('keydown', (e) => {
  const q = e.target.classList?.contains('combo-q') ? e.target : null;
  if (!q) { if (e.key === 'Escape' && $('.combo-pop')) { e.preventDefault(); comboClose(); } return; }
  const combo = q.closest('.combo');
  const opts = $$('.combo-opt', combo);
  const i = opts.findIndex((o) => o.classList.contains('act'));
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const n = Math.max(0, Math.min(opts.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
    opts[i]?.classList.remove('act'); opts[n]?.classList.add('act'); opts[n]?.scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (opts[i]) comboPick(combo, opts[i].dataset.v);
  } else if (e.key === 'Escape') {
    e.preventDefault(); comboClose(); $('.combo-btn', combo).focus();
  } else if (e.key === 'Tab') comboClose();
});

// ---------- Klant kiezen óf direct intypen (in een modal) ----------
// Geeft HTML met een schakelaar "Bestaande klant" / "Nieuwe klant".
export function klantKiezerHtml(klanten, def) {
  const heeft = klanten.length > 0;
  return `<div class="klantkiezer" data-modus="${heeft ? 'bestaand' : 'nieuw'}">
    <div class="segmented" style="margin-bottom:12px">
      <button type="button" class="btn ${heeft ? 'primary' : ''}" data-kk="bestaand">Bestaande klant</button>
      <button type="button" class="btn ${heeft ? '' : 'primary'}" data-kk="nieuw"><i data-lucide="user-plus"></i> Nieuwe klant intypen</button>
    </div>
    <div data-kk-deel="bestaand" ${heeft ? '' : 'hidden'}>${formFields([
      { name: 'klant_id', label: 'Klant / architect', type: 'combo', required: heeft, placeholder: 'Zoek op naam, nummer of plaats…', options: klanten.map(klantOpt), default: def, full: true },
    ])}</div>
    <div data-kk-deel="nieuw" ${heeft ? 'hidden' : ''}>${formFields([
      { name: 'nk_naam', label: 'Naam *', required: !heeft, full: true, placeholder: 'Naam klant of bedrijf' },
      { name: 'nk_email', label: 'E-mailadres', type: 'email' },
      { name: 'nk_telefoon', label: 'Telefoonnummer' },
      { name: 'nk_adres', label: 'Adres', placeholder: 'Straat en huisnummer' },
      { name: 'nk_postcode_plaats', label: 'Postcode en plaats' },
      { name: 'nk_land', label: 'Land', default: 'Nederland' },
      { name: 'nk_soort', label: 'Soort', type: 'select', options: SOORT_KLANT },
    ])}<p class="small muted" style="margin-top:8px">Deze klant wordt meteen bewaard in je klantenlijst, zodat je hem de volgende keer kunt kiezen.</p></div>
  </div>`;
}
export function klantKiezerInit(form) {
  const kk = $('.klantkiezer', form);
  $$('[data-kk]', kk).forEach((b) => b.addEventListener('click', () => {
    const m = b.dataset.kk;
    kk.dataset.modus = m;
    $$('[data-kk]', kk).forEach((x) => x.classList.toggle('primary', x === b));
    $$('[data-kk-deel]', kk).forEach((d) => { d.hidden = d.dataset.kkDeel !== m; });
    $('[name=klant_id]', kk).required = m === 'bestaand';
    $('[name=nk_naam]', kk).required = m === 'nieuw';
    if (m === 'nieuw') $('[name=nk_naam]', kk).focus();
  }));
}
// Geeft de gekozen klant terug; maakt hem eerst aan als hij is ingetypt.
export async function klantKiezerWaarde(v, form, klanten) {
  if ($('.klantkiezer', form).dataset.modus === 'bestaand') return klanten.find((k) => String(k.id) === String(v.klant_id));
  const land = v.nk_land || 'Nederland';
  const nl = /^(nederland|nl|the netherlands|netherlands)$/i.test(land);
  return check(await sb.from('klanten').insert({
    naam: v.nk_naam, email: v.nk_email, telefoon: v.nk_telefoon, adres: v.nk_adres, postcode_plaats: v.nk_postcode_plaats,
    land, soort: v.nk_soort, taal: nl || /^(belgi|belgium)/i.test(land) ? 'nl' : 'en',
  }).select('id, naam, nummer, postcode_plaats, taal, btw_regeling, soort').single());
}

// ---------- Niet-opgeslagen wijzigingen ----------
// bewaakFormulier(form, root): toont "Opslaan" bovenin zodra er iets gewijzigd is en
// waarschuwt bij het verlaten van de pagina (zie app.js) zolang het niet is opgeslagen.
let bewaker = null;
export function zetBewaker(fn) { bewaker = fn; }
export function huidigeBewaker() { return bewaker; }
export function onopgeslagen() { try { return !!bewaker?.(); } catch { return false; } }
export function bewaakFormulier(form, root, { negeer = [], extra = () => '' } = {}) {
  if (!form) return null;
  const snap = () => { const v = readForm(form); negeer.forEach((k) => delete v[k]); return JSON.stringify(v) + '|' + extra(); };
  let basis = snap();
  if (!form.id) form.id = 'f' + Math.random().toString(36).slice(2, 8);
  const kop = root.querySelector('.page-head');
  if (kop) {
    const html = `<span class="onopg" hidden><i></i> Niet opgeslagen</span><button type="submit" form="${form.id}" class="btn primary onopg-knop" hidden><i data-lucide="save"></i> Opslaan</button>`;
    const sp = kop.querySelector('.spacer');
    if (sp) sp.insertAdjacentHTML('afterend', html); else kop.insertAdjacentHTML('beforeend', '<span class="spacer"></span>' + html);
  }
  const vuil = () => form.isConnected && snap() !== basis;
  const toon = () => { const d = vuil(); root.querySelectorAll('.onopg, .onopg-knop').forEach((e) => { e.hidden = !d; }); };
  ['input', 'change', 'click', 'keyup'].forEach((ev) => form.addEventListener(ev, () => setTimeout(toon, 0)));
  setTimeout(toon, 80); setTimeout(toon, 600);
  // Na een geslaagde opslag is alles weer "schoon"
  const orig = form.onsubmit;
  if (orig) {
    form.onsubmit = async (e) => {
      const voor = snap();
      await orig.call(form, e);
      // Opgeslagen: de velden gelden als schoon. Anders zet een verversing van de pagina wat je typte terug over de
      // opgeslagen waarde heen, en blijft 'Niet opgeslagen' staan als het systeem een veld bij het opslaan heeft aangepast.
      for (const el of form.elements) {
        if (el.tagName === 'SELECT') [...el.options].forEach((o) => { o.defaultSelected = o.selected; });
        else if (el.type !== 'file' && 'defaultValue' in el) el.defaultValue = el.value;
      }
      basis = voor; toon();
    };
  }
  zetBewaker(vuil);
  return { opgeslagen: () => { basis = snap(); toon(); }, toon };
}
