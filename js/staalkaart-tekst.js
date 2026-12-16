// Staalkaart zonder foto: het witte kaartje met alleen tekst, 6 op een A4 (2 naast elkaar, 3 onder elkaar).
// Zelfde indeling als het Word-vel dat Koreman al gebruikte: logo, collectie, kleur, design, prijs per m²,
// maatwerkprijs per m², materiaal, kwaliteit en rechtsonder het nummer van de leverancier en de inkoopcode (1-60..4).
import { sb, check, esc, $, toast, kleurenTekst } from './ui.js?v=20261216113446';
import { WEG, volgGebruiker, kaartWaarde, naVinkjes, keuzeSelect, zetWaarde, materiaalKeuze, METHODES_EN, MATERIALEN_EN } from './keuzes.js?v=20261216113446';
import { naarEngels, inkoopInfo, inkoopcode, inkoopVeld, volgInkoopVeld } from './staalkaart.js?v=20261216113446';

const W = 95; const H = 88; // mm per kaart
const PER_VEL = 6;

export const ST_CSS = `
.st{position:relative;box-sizing:border-box;width:${W}mm;height:${H}mm;background:#fff;color:#1d1d1b;border:.25mm solid #222;padding:3mm 5mm;overflow:hidden;font-family:Cambria,Caladea,Georgia,serif;font-size:11pt;line-height:1.28;text-align:left}
.st .logo{display:block;height:15mm;width:auto;margin:0 auto 4mm}
.st .r{display:grid;grid-template-columns:25mm 4mm 1fr}
.st .r span:last-child{overflow-wrap:anywhere}
.st .wit{height:3.5mm}
.st .voet{position:absolute;left:3mm;right:3mm;bottom:7mm;text-align:center}
.st .voet b{display:block;font-size:13pt;line-height:1.2}
.st .site{font-family:Calibri,Carlito,Arial,sans-serif;font-size:9.5pt}
.st .code{position:absolute;right:2mm;bottom:1mm;font-family:Calibri,Carlito,Arial,sans-serif;font-size:11.5pt;font-weight:700}`;
const VEL_CSS = `${ST_CSS}.blad{width:210mm;height:297mm;display:grid;grid-template-columns:repeat(2,${W}mm);grid-auto-rows:${H}mm;justify-content:center;align-content:start;padding-top:10mm;box-sizing:border-box}
.blad .st{width:${W + 0.25}mm;height:${H + 0.25}mm}`;

const heeft = (v) => !!v && v !== WEG;
export function tekstkaart(k, logoUrl) {
  const rij = (l, v) => (heeft(v) ? `<div class="r"><span>${l}</span><span>:</span><span>${esc(v)}</span></div>` : '');
  return `<div class="st"><img class="logo" src="${logoUrl}" alt="Koreman Exclusive Carpets">
    ${rij('Collection', k.collectie)}${rij('Color', k.kleur)}${rij('Design', k.design)}<div class="wit"></div>
    ${rij('Price /M2', heeft(k.prijs) ? `${k.prijs} p.m2 (standard sizes)` : '')}${rij('Custom sizes', heeft(k.maatwerk) ? `${k.maatwerk} p.m2` : '')}${rij('Specification', k.materiaal)}${rij('Quality', k.kwaliteit)}
    <div class="voet">${heeft(k.collectie) ? `<b>${esc(k.collectie)}</b>` : ''}<span class="site">www.KoremanMaastricht.nl</span></div>
    ${heeft(k.code) ? `<div class="code">${esc(k.code)}</div>` : ''}</div>`;
}

// ---------- Gegevens ----------
const prijsTekst = (v) => { const n = Number(v); if (!(n > 0)) return ''; return Number.isInteger(n) ? `€ ${n.toLocaleString('nl-NL')},-` : `€ ${n.toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; };
const hoofdletter = (t) => (t ? t[0].toUpperCase() + t.slice(1) : '');
// "Handtufted Plain (kopie)" -> "Plain": de techniek staat al bij Quality
const designNaam = (naam) => String(naam || '').replace(/\s*\(kopie\)/gi, '').replace(/^(hand ?tufted|handgetuft|handwoven|handgeweven|handloom|hand ?knotted|handgeknoopt)\s+(?=\S)/i, '').trim();

// Collectie en design staan niet op het artikel; wat je zelf invult wordt per artikel onthouden in deze browser
const EIGEN = ['collectie', 'design'];
const ARTIKEL = '*, leveranciers(nummer, kaartnummer)';
const eigenLees = (nr) => { try { const e = JSON.parse(localStorage.getItem(`kaart-st-${nr}`) || '{}'); return Object.fromEntries(EIGEN.filter((v) => e[v]).map((v) => [v, e[v]])); } catch { return {}; } };
const eigenZet = (nr, veld, waarde) => { if (!nr || !EIGEN.includes(veld)) return; try { const e = eigenLees(nr); if (waarde) e[veld] = waarde; else delete e[veld]; localStorage.setItem(`kaart-st-${nr}`, JSON.stringify(e)); } catch { /* geen opslag */ } };

async function tekstVoorArtikel(a) {
  const kwaliteit = hoofdletter(naarEngels(a.techniek));
  const nr = String(a.artikelnummer ?? '');
  const ink = inkoopcode((await inkoopInfo(a)).m2);
  // Nummer van de leverancier: het kaartnummer bij de leverancier, anders het gewone leveranciersnummer
  let lev = a.leveranciers;
  if (a.leverancier_id && lev?.kaartnummer === undefined) lev = check(await sb.from('leveranciers').select('nummer, kaartnummer').eq('id', a.leverancier_id).single());
  const levNr = lev ? (lev.kaartnummer || lev.nummer) : '';
  return {
    nr, kwaliteit, collectie: kwaliteit ? `Koreman ${kwaliteit} collection` : 'Koreman collection',
    kleur: a.kleurcode || kleurenTekst(a.kleuren), design: designNaam(a.naam), prijs: prijsTekst(a.verkoopprijs_m2), maatwerk: prijsTekst(a.custom_prijs_m2),
    materiaal: naarEngels(a.materiaal), code: ink ? [levNr, ink].filter(Boolean).join('-') : '', n: 1, ...eigenLees(nr),
  };
}

// ---------- Het vel (bewaard in deze browser tot je het leegmaakt) ----------
const velLees = () => { try { return JSON.parse(localStorage.getItem('kaart-st-vel2') || '[]'); } catch { return []; } };
const velZet = (l) => { try { localStorage.setItem('kaart-st-vel2', JSON.stringify(l)); } catch { /* geen opslag */ } };
const velTotaal = (l) => l.reduce((s, k) => s + (Number(k.n) || 1), 0);
function printVel(lijst, logoUrl, printHtml) {
  const l = lijst.flatMap((k) => Array(Math.max(1, Number(k.n) || 1)).fill(k));
  const vellen = []; for (let i = 0; i < l.length; i += PER_VEL) vellen.push(l.slice(i, i + PER_VEL));
  printHtml(vellen.map((vel) => `<div class="vel blad">${vel.map((k) => tekstkaart(k, logoUrl)).join('')}</div>`).join(''), VEL_CSS, '210mm 297mm');
}

// ---------- Tabblad in het kaartenvenster van het artikel ----------
export function tekstPaneHtml() {
  const veld = (id, label, extra = '') => `<label>${label}<input id="${id}" ${extra}></label>`;
  return `<div class="kt-pane" data-pane="st" hidden>
      <div class="kt-prev"><div class="schaal" id="st-prev"></div></div>
      <div class="kt-form">
        ${veld('st-collectie', 'Collection')}${veld('st-kleur', 'Color', 'placeholder="bv. EN-02"')}${veld('st-design', 'Design', 'placeholder="bv. 35-Premium/ Plain"')}
        ${veld('st-prijs', 'Price /M2', 'placeholder="bv. € 249,-"')}${veld('st-maatwerk', 'Custom sizes', 'placeholder="bv. € 299,-"')}
        ${veld('st-materiaal', 'Specification')}<label>Quality${keuzeSelect('st-kwaliteit', METHODES_EN)}</label>${veld('st-code', 'Code (leverancier - inkoopcode)')}<div id="st-inkoop" class="small" style="margin:-2px 0 10px" hidden></div>
        <label>Aantal<input id="st-n" type="number" min="1" max="99" value="1"></label>
        <button type="button" class="btn primary" id="st-print" style="width:100%"><i data-lucide="printer"></i> Print alleen deze kaart</button>
        <div style="border-top:1px solid var(--line);margin-top:12px;padding-top:10px">
          <b style="font-size:13px">Meerdere stalen op één A4-vel</b>
          <p class="small muted" style="margin:2px 0 8px">Zet deze kaart op het vel, open het volgende artikel en doe hetzelfde. Er passen 6 kaarten op een A4.</p>
          <div class="kt-row"><button type="button" class="btn" id="st-op-vel" style="flex:1"><i data-lucide="plus"></i> Zet op vel</button>
            <button type="button" class="btn primary" id="st-print-vel" style="flex:1"><i data-lucide="printer"></i> Print vel</button></div>
          <div id="st-vel" class="small" style="margin-top:8px"></div>
        </div>
      </div></div>`;
}

export function tekstPaneInit(form, a, logoUrl, printHtml) {
  const el = (id) => $(`#st-${id}`, form);
  const VELDEN = ['collectie', 'kleur', 'design', 'prijs', 'maatwerk', 'materiaal', 'kwaliteit', 'code'];
  const nr = String(a.artikelnummer ?? '');
  volgGebruiker(form);
  materiaalKeuze(el('materiaal'), { opties: MATERIALEN_EN, scheiding: ' / ' });
  naVinkjes(form, VELDEN.map((v) => `st-${v}`), `st-${nr || a.id}`);
  const lees = () => ({ nr, ...Object.fromEntries(VELDEN.map((v) => [v, kaartWaarde(el(v))])), n: Math.max(1, parseInt(el('n').value, 10) || 1) });
  const toon = () => {
    const p = el('prev'); p.style.transform = 'none'; p.innerHTML = tekstkaart(lees(), logoUrl);
    const kaart = p.firstElementChild; if (!kaart.offsetWidth) return; // tabblad nog niet zichtbaar
    const f = Math.min(1.3, ($('[data-pane=st] .kt-prev', form).clientWidth - 26) / kaart.offsetWidth);
    p.style.transform = `scale(${f})`; p.style.height = `${kaart.offsetHeight * f}px`;
  };
  const toonVel = () => {
    const l = velLees(); const tot = velTotaal(l); const vrij = (PER_VEL - (tot % PER_VEL)) % PER_VEL;
    el('print-vel').innerHTML = `<i data-lucide="printer"></i> Print vel (${tot})`;
    el('vel').innerHTML = l.length ? `<div class="muted">${tot} kaart${tot === 1 ? '' : 'en'} klaar${vrij ? ` – nog ${vrij} plek${vrij === 1 ? '' : 'ken'} vrij` : ''}:</div>`
      + l.map((x, i) => `<div style="display:flex;gap:6px;align-items:center">${esc(x.nr)} ${esc(heeft(x.design) ? x.design : '')} ${esc(heeft(x.kleur) ? x.kleur : '')}${x.n > 1 ? ` ×${Number(x.n)}` : ''}<span style="flex:1"></span><button type="button" class="btn small" data-st-weg="${i}">Weg</button></div>`).join('')
      + '<button type="button" class="btn small" id="st-vel-leeg" style="margin-top:6px">Vel leegmaken</button>' : '<span class="muted">Nog geen kaarten op het vel.</span>';
    window.lucide?.createIcons();
  };
  const wijzig = (e) => {
    const id = e.target.id || ''; if (!id.startsWith('st-')) return;
    const veld = id.slice(3);
    if (e.isTrusted || e.target.dataset.gebruiker) { const w = kaartWaarde(e.target); if (w !== WEG && w !== '__zelf') eigenZet(nr, veld, w); }
    toon();
  };
  form.addEventListener('input', wijzig); form.addEventListener('change', wijzig);
  form.addEventListener('click', (e) => {
    const weg = e.target.closest('[data-st-weg]');
    if (weg) { const l = velLees(); l.splice(Number(weg.dataset.stWeg), 1); velZet(l); toonVel(); }
    if (e.target.closest('#st-vel-leeg')) { velZet([]); toonVel(); }
  });
  el('op-vel').onclick = () => { const l = velLees(); l.push(lees()); velZet(l); toonVel(); toast(`Op het vel gezet (${velTotaal(l)})`, 'ok'); };
  el('print').onclick = () => printVel([lees()], logoUrl, printHtml);
  el('print-vel').onclick = () => { const l = velLees(); if (!l.length) { toast('Zet eerst kaarten op het vel', 'error'); return; } printVel(l, logoUrl, printHtml); };
  const haalInkoop = () => tekstVoorArtikel(a).then((k) => {
    zetWaarde(el('code'), k.code);
    el('inkoop').hidden = !!k.code;
    el('inkoop').innerHTML = k.code ? '' : `<b>Geen code op de kaart:</b> de inkoopprijs is niet bekend. Vul hem hier in.${inkoopVeld(nr)}`;
    toon(); return k;
  });
  haalInkoop().then((k) => {
    VELDEN.forEach((v) => { if (v !== 'code' && !el(v).dataset.gebruiker) zetWaarde(el(v), k[v]); });
    toon();
  }).catch((e) => toast(e.message, 'error'));
  form.addEventListener('inkoop-bekend', () => haalInkoop().catch(() => {}));
  // Geldt voor beide staalkaart-tabbladen in dit venster. Het artikelformulier erachter loopt mee, zodat opslaan daar de prijs niet wist.
  volgInkoopVeld(form, (_nr, m2) => {
    a.inkoopprijs_m2 = m2;
    const veldM2 = document.querySelector('#f [name=inkoopprijs_m2]'); if (veldM2) veldM2.value = m2;
    form.dispatchEvent(new Event('inkoop-bekend'));
  });
  toonVel();
  return toon;
}

// ---------- Meerdere stalen vanuit de artikellijst ----------
export async function tekstVelModal(ids = [], naarFoto = null) {
  const { modal, artikelPicker } = await import('./ui.js?v=20261216113446');
  const { printHtml } = await import('./kaarten.js?v=20261216113446');
  const logoUrl = new URL('img/logo-koreman-transparant.png', document.baseURI).href;
  const nieuw = new Set(); let gestopt = false;
  await modal({
    title: 'Staalkaarten printen',
    wide: true,
    body: `<style>${ST_CSS}.st-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px;margin-top:12px}
        .st-item{border:1px solid var(--line);border-radius:10px;padding:6px;background:var(--canvas)}
        .st-item .schaal{transform-origin:top left}.st-item .wrap{overflow:hidden;background:#fff}
        .st-item .onder{display:flex;gap:6px;align-items:center;font-size:12px;margin-top:4px}.st-item .onder input{padding:2px 6px}</style>
      ${soortKnoppen('tekst')}
      <label class="field" style="margin:0">Staal toevoegen (zoek op artikelnummer of naam)<input id="tv-zoek" placeholder="Typ om te zoeken…" autocomplete="off"></label>
      <p class="small muted" id="tv-info" style="margin:8px 0 0"></p>
      <div class="st-grid" id="tv-grid"></div>
      <div style="display:flex;gap:8px;margin-top:14px"><button type="button" class="btn" id="tv-leeg">Vel leegmaken</button><span style="flex:1"></span>
        <button type="button" class="btn primary" id="tv-print"></button></div>`,
    onOpen: (form) => {
      const sluit = $('.actions [data-cancel]', form); sluit.textContent = 'Sluiten';
      const schaal = (it) => { const s = $('.schaal', it); const kaart = s.firstElementChild; const f = (it.clientWidth - 12) / kaart.offsetWidth; s.style.transform = `scale(${f})`; $('.wrap', it).style.height = `${kaart.offsetHeight * f}px`; };
      const info = () => {
        const l = velLees(); const tot = velTotaal(l); const vel = Math.ceil(tot / PER_VEL);
        $('#tv-info', form).textContent = l.length ? `${l.length} ${l.length === 1 ? 'staal' : 'stalen'}, samen ${tot} kaart${tot === 1 ? '' : 'en'} · 6 per A4 · ${vel} vel${vel === 1 ? '' : 'len'}. Collection en Design pas je onder de kaart aan; de rest komt van het artikel.`
          : 'Nog geen stalen gekozen. Zoek hierboven een staal en klik erop.';
        $('#tv-print', form).innerHTML = `<i data-lucide="printer"></i> Print (${tot} kaart${tot === 1 ? '' : 'en'})`;
        window.lucide?.createIcons();
      };
      const toon = () => {
        const val = (v) => esc(heeft(v) ? v : '');
        $('#tv-grid', form).innerHTML = velLees().map((k, i) => `<div class="st-item"><div class="wrap"><div class="schaal">${tekstkaart(k, logoUrl)}</div></div>
          <div class="onder" style="flex-wrap:wrap"><b>${esc(k.nr)}</b><span style="flex:1"></span>${k.prijs ? '' : '<span class="badge orange">geen prijs per m²</span>'}${k.maatwerk ? '' : '<span class="badge orange">geen maatwerkprijs</span>'}${k.code ? '' : `<span class="badge orange">geen inkoopcode</span>${inkoopVeld(k.nr)}`}</div>
          <div class="onder"><span style="width:62px">Collection</span><input data-i="${i}" data-v="collectie" value="${val(k.collectie)}" style="flex:1;min-width:0"></div>
          <div class="onder"><span style="width:62px">Design</span><input data-i="${i}" data-v="design" value="${val(k.design)}" style="flex:1;min-width:0"></div>
          <div class="onder"><span style="width:62px">Aantal</span><input type="number" min="1" max="99" data-i="${i}" data-v="n" value="${Number(k.n) || 1}" style="width:64px"><span style="flex:1"></span><button type="button" class="btn small" data-weg="${i}">Weg</button></div></div>`).join('');
        form.querySelectorAll('.st-item').forEach(schaal); info();
      };
      const voegToe = async (a) => { const k = await tekstVoorArtikel(a); if (gestopt) return; const l = velLees(); l.push(k); velZet(l); return k; };
      artikelPicker($('#tv-zoek', form), async (r) => {
        await voegToe(check(await sb.from('artikelen').select(ARTIKEL).eq('id', r.id).single())); toon();
      });
      form.addEventListener('input', (e) => {
        const { i, v } = e.target.dataset; if (i === undefined || !v) return;
        const l = velLees(); if (!l[i]) return;
        l[i][v] = v === 'n' ? Math.max(1, parseInt(e.target.value, 10) || 1) : e.target.value.trim(); velZet(l);
        if (v !== 'n') { eigenZet(l[i].nr, v, l[i][v]); const it = e.target.closest('.st-item'); $('.schaal', it).innerHTML = tekstkaart(l[i], logoUrl); }
        info();
      });
      form.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault(); });
      form.addEventListener('click', (e) => {
        const weg = e.target.closest('[data-weg]'); if (weg) { const l = velLees(); l.splice(Number(weg.dataset.weg), 1); velZet(l); toon(); }
        if (e.target.closest('#tv-leeg')) { velZet([]); toon(); }
        if (naarFoto && e.target.closest('[data-soortkaart=foto]')) {
          // andere soort: de zojuist aangevinkte stalen verhuizen mee en blijven hier niet achter
          gestopt = true; velZet(velLees().filter((k) => !nieuw.has(k.nr)));
          onthoudSoort('foto'); sluit.click(); naarFoto(ids);
        }
      });
      $('#tv-print', form).onclick = () => { const l = velLees(); if (!l.length) { toast('Kies eerst stalen', 'error'); return; } printVel(l, logoUrl, printHtml); };
      // inkoopcode (opnieuw) van het artikel halen voor kaarten op het vel
      const werkCodes = async (nrs) => {
        if (!nrs.length) return;
        const per = new Map();
        for (const a of check(await sb.from('artikelen').select(ARTIKEL).in('artikelnummer', nrs))) per.set(String(a.artikelnummer), (await tekstVoorArtikel(a)).code);
        velZet(velLees().map((k) => (per.get(k.nr) ? { ...k, code: per.get(k.nr) } : k))); toon();
      };
      volgInkoopVeld(form, (nr) => werkCodes([nr]));
      toon();
      werkCodes(velLees().filter((k) => !k.code).map((k) => k.nr)).catch(() => {});
      (async () => {
        // aangevinkte stalen uit de lijst die nog niet op het vel staan
        if (!ids.length) return;
        const al = new Set(velLees().map((k) => k.nr));
        for (const a of check(await sb.from('artikelen').select(ARTIKEL).in('id', ids))) { if (gestopt) return; if (!al.has(String(a.artikelnummer))) nieuw.add((await voegToe(a))?.nr); }
        if (!gestopt) toon();
      })().catch((e) => toast(e.message, 'error'));
    },
  });
}

// ---------- Keuze tussen de twee soorten staalkaarten ----------
export const soortKaart = () => { try { return localStorage.getItem('kaart-staalsoort') || 'foto'; } catch { return 'foto'; } };
export const onthoudSoort = (s) => { try { localStorage.setItem('kaart-staalsoort', s); } catch { /* geen opslag */ } };
export const soortKnoppen = (nu) => `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px">
  <button type="button" class="btn ${nu === 'foto' ? 'primary' : ''}" data-soortkaart="foto">Met foto en QR-code (4 per A4)</button>
  <button type="button" class="btn ${nu === 'tekst' ? 'primary' : ''}" data-soortkaart="tekst">Zonder foto (6 per A4)</button></div>`;
