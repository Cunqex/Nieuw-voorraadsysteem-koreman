import { sb, check, $, esc, toast, formFields, readForm, setTitle, bewaakFormulier, confirmBox, verkleinFoto } from '../ui.js?v=20261209114040';
import { SOORTEN, VELDEN, sjabloon, wisSjablonen } from '../mailsjablonen.js?v=20261209114040';

export async function render(c) {
  setTitle('Instellingen');
  const s = check(await sb.from('instellingen').select('*').eq('id', 1).single());
  c.innerHTML = `
    <div class="page-head"><h1>Instellingen</h1></div>
    <form id="f">
      <div class="card"><h2>Bedrijfsgegevens (staan op alle documenten)</h2>${formFields([
        { name: 'bedrijfsnaam', label: 'Bedrijfsnaam' }, { name: 'adres', label: 'Adres' },
        { name: 'postcode_plaats', label: 'Postcode en plaats' }, { name: 'land', label: 'Land' },
        { name: 'telefoon', label: 'Telefoon' }, { name: 'email', label: 'E-mail' }, { name: 'website', label: 'Website' },
        { name: 'btw_nummer', label: 'Btw-nummer' }, { name: 'kvk_nummer', label: 'KvK-nummer' },
        { name: 'iban', label: 'IBAN' }, { name: 'bic', label: 'BIC' }, { name: 'verkoper', label: 'Verkoper (standaard)' },
        { name: 'review_link', label: 'Link naar Google-reviews', placeholder: 'https://g.page/r/…/review', hint: 'Deze link komt in het reviewverzoek. Je vindt hem in je Google-bedrijfsprofiel bij Reviews vragen.' },
      ], s)}</div>
      <div class="card"><h2>Inkoop</h2>${formFields([
        { name: 'afleveradres_inkoop', label: 'Standaard afleveradres op inkooporders (Engels)', type: 'textarea' },
      ], s)}</div>
      <div class="card"><h2>Tekst onderaan offertes, orderbevestigingen en facturen</h2>${formFields([
        { name: 'voorwaarden_nl', label: 'Nederlands', type: 'textarea' },
        { name: 'voorwaarden_en', label: 'Engels', type: 'textarea' },
      ], s)}</div>
      <button class="btn primary">Opslaan</button>
    </form>
    <div class="card" style="margin-top:16px"><h2>Gegevens uit IOne</h2>
      <p class="small" style="margin-bottom:12px">Zet artikelen, voorraad, foto's en de orderhistorie uit IOne in deze app. Je kiest de bestanden, de app controleert ze eerst en laat zien wat er gaat gebeuren.</p>
      <a class="btn" href="#/importeren"><i data-lucide="upload"></i> IOne-bestanden importeren</a></div>
    <div class="card" id="mail-kaart"><h2>E-mail versturen</h2>
      <p class="small" style="margin-bottom:12px">Op elk document (inkooporder, offerte, orderbevestiging, factuur) staat de knop <b>Versturen per mail</b>. De mail gaat weg vanaf jullie eigen Outlook-adres, met het document als pdf in de bijlage.</p>
      <div id="mail-status" class="small muted">Controleren…</div></div>
    <div class="card" id="sj-kaart"><h2>E-mailsjablonen</h2>
      <p class="small" style="margin-bottom:12px">De standaardtekst van elke mail. Bij het versturen zie je de tekst altijd eerst en kun je hem voor die ene mail nog aanpassen.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px"><select id="sj-soort" aria-label="Soort mail"></select><select id="sj-taal" aria-label="Taal"></select><span id="sj-eigen" class="small muted" style="align-self:center"></span></div>
      <label class="full" style="display:block;margin-bottom:10px">Onderwerp<input id="sj-onderwerp" style="width:100%"></label>
      <label class="full" style="display:block">Bericht<textarea id="sj-tekst" style="width:100%;min-height:240px"></textarea></label>
      <p class="small muted" style="margin-top:8px">Deze velden worden vanzelf ingevuld: <span id="sj-velden"></span></p>
      <div class="btn-row" style="margin-top:12px"><button type="button" class="btn primary" id="sj-opslaan">Sjabloon opslaan</button><button type="button" class="btn" id="sj-standaard">Terug naar de standaardtekst</button></div></div>
    <div class="card" id="web-kaart"><h2>Website (Shopify)</h2>
      <p class="small" style="margin-bottom:12px">Een bestelling op koremanmaastricht.nl komt vanzelf als verkooporder in deze app. Wat niet op voorraad is, krijgt meteen een concept-inkooporder voor de leverancier.</p>
      <div id="web-status" class="small muted" style="margin-bottom:12px">Koppeling controleren…</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn" id="web-check"><i data-lucide="refresh-cw"></i> Opnieuw controleren</button>
        <button type="button" class="btn primary" id="web-koppel" hidden><i data-lucide="link"></i> Koppeling aanzetten</button></div>
      <div id="web-log" style="margin-top:16px"></div></div>
    <div class="card" id="opslag-kaart"><h2>Opslag van foto's</h2>
      <p class="small" style="margin-bottom:12px">Nieuwe foto's worden bij het uploaden vanzelf verkleind (langste zijde 2000 pixels). Dat is ruim scherp genoeg voor het scherm, pdf's en het printen van staalkaartjes. Met de knop hieronder verklein je ook de foto's die er al staan, zodat de opslag bij Supabase niet volloopt. CAD-bestanden en pdf's blijven zoals ze zijn.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><button type="button" class="btn" id="opslag-tel"><i data-lucide="hard-drive"></i> Bekijk hoeveel ruimte er gebruikt wordt</button>
        <button type="button" class="btn primary" id="opslag-start" style="display:none"><i data-lucide="minimize-2"></i> Grote foto's verkleinen</button>
        <button type="button" class="btn" id="opslag-stop" style="display:none">Stoppen</button></div>
      <div id="opslag-status" class="small" style="margin-top:12px"></div></div>
    <div class="card"><h2>Nummering</h2>
      <p class="small">Nieuwe artikelen, inkooporders, offertes, orderbevestigingen en facturen beginnen voorlopig bij <b>9000</b>.
      Wat uit IOne komt, houdt zijn eigen IOne-nummer.</p></div>`;
  $('#f', c).onsubmit = async (e) => {
    e.preventDefault();
    check(await sb.from('instellingen').update({ ...readForm(e.target), bijgewerkt_op: new Date().toISOString() }).eq('id', 1));
    toast('Opgeslagen', 'ok');
  };
  bewaakFormulier($('#f', c), c);

  // ---- Opslag: grote foto's verkleinen ----
  {
    const st = $('#opslag-status', c); const mb = (b) => `${(b / 1048576).toLocaleString('nl-NL', { maximumFractionDigits: 0 })} MB`;
    let bestanden = []; let stop = false;
    const loop = async (map) => { // alle bestanden in een map, ook in onderliggende mappen
      const uit = []; let van = 0;
      for (;;) {
        const { data, error } = await sb.storage.from('media').list(map, { limit: 1000, offset: van, sortBy: { column: 'name', order: 'asc' } });
        if (error || !data?.length) break;
        const mappen = data.filter((x) => !x.id); uit.push(...data.filter((x) => x.id).map((x) => ({ pad: `${map}/${x.name}`, size: Number(x.metadata?.size || 0), type: x.metadata?.mimetype || '' })));
        for (let i = 0; i < mappen.length; i += 8) (await Promise.all(mappen.slice(i, i + 8).map((m) => loop(`${map}/${m.name}`)))).forEach((l) => uit.push(...l));
        if (data.length < 1000) break; van += 1000;
        st.textContent = `Bestanden tellen… ${uit.length}`;
      }
      return uit;
    };
    const groot = () => bestanden.filter((b) => /^image\/(jpeg|png|webp|bmp)$/i.test(b.type) && b.size > 450 * 1024);
    const toon = () => { const g = groot(); const tot = bestanden.reduce((t, b) => t + b.size, 0);
      st.innerHTML = `<b>${bestanden.length}</b> bestanden, samen <b>${mb(tot)}</b>. Daarvan zijn <b>${g.length}</b> foto's groter dan nodig (samen ${mb(g.reduce((t, b) => t + b.size, 0))}).${g.length ? '' : ' Er valt niets meer te verkleinen.'}`;
      $('#opslag-start', c).style.display = g.length ? '' : 'none'; };
    $('#opslag-tel', c).onclick = async () => {
      st.textContent = 'Bestanden tellen…'; bestanden = [];
      const { data } = await sb.storage.from('media').list('', { limit: 1000 });
      for (const m of (data || []).filter((x) => !x.id)) bestanden.push(...await loop(m.name));
      toon();
    };
    $('#opslag-start', c).onclick = async () => {
      const g = groot();
      if (!await confirmBox(`${g.length} foto's verkleinen naar hooguit 2000 pixels? De grote originelen worden vervangen; dit is niet terug te draaien. Laat dit tabblad open tot het klaar is.`, 'Ja, verkleinen')) return;
      stop = false; $('#opslag-start', c).style.display = 'none'; $('#opslag-stop', c).style.display = '';
      let klaar = 0; let winst = 0; let mis = 0;
      const een = async (b) => {
        try {
          const { data: blob, error } = await sb.storage.from('media').download(b.pad); if (error || !blob) throw error;
          const klein = await verkleinFoto(new File([blob], b.pad.split('/').pop(), { type: b.type }));
          if (klein.size < b.size * 0.85) {
            const { error: e2 } = await sb.storage.from('media').upload(b.pad, klein, { upsert: true, contentType: 'image/jpeg', cacheControl: '3600' }); if (e2) throw e2;
            winst += b.size - klein.size; b.size = klein.size; b.type = 'image/jpeg';
          } else b.size = 0; // wordt er niet kleiner van: niet opnieuw proberen
        } catch { mis++; }
        klaar++; st.innerHTML = `Bezig: <b>${klaar}</b> van ${g.length} foto's, <b>${mb(winst)}</b> vrijgemaakt${mis ? `, ${mis} mislukt` : ''}…`;
      };
      const rij = [...g]; await Promise.all([0, 1, 2].map(async () => { while (rij.length && !stop) await een(rij.shift()); }));
      $('#opslag-stop', c).style.display = 'none';
      st.innerHTML = `${stop ? 'Gestopt' : 'Klaar'}: ${klaar} foto's verwerkt, <b>${mb(winst)}</b> vrijgemaakt${mis ? `, ${mis} mislukt (probeer die later opnieuw)` : ''}. Supabase werkt het gebruik binnen een uur bij.`;
      toast(stop ? 'Gestopt' : "Foto's verkleind", 'ok');
    };
    $('#opslag-stop', c).onclick = () => { stop = true; };
  }

  // ---- E-mailsjablonen ----
  {
    const so = $('#sj-soort', c); const ta = $('#sj-taal', c); const TAAL = { nl: 'Nederlands', en: 'Engels' };
    so.innerHTML = Object.entries(SOORTEN).map(([k, [l]]) => `<option value="${k}">${esc(l)}</option>`).join('');
    $('#sj-velden', c).innerHTML = VELDEN.map(([v, u]) => `<code title="${esc(u)}">${v}</code>`).join(' ');
    const toon = async () => { const sj = await sjabloon(so.value, ta.value); $('#sj-onderwerp', c).value = sj.onderwerp; $('#sj-tekst', c).value = sj.tekst;
      $('#sj-eigen', c).textContent = sj.eigen ? 'Eigen tekst' : 'Standaardtekst'; $('#sj-standaard', c).style.display = sj.eigen ? '' : 'none'; };
    const talen = () => { const l = SOORTEN[so.value][1]; ta.innerHTML = l.map((t) => `<option value="${t}">${TAAL[t]}</option>`).join(''); };
    so.onchange = () => { talen(); toon(); }; ta.onchange = toon;
    $('#sj-opslaan', c).onclick = async () => {
      const onderwerp = $('#sj-onderwerp', c).value.trim(); const tekst = $('#sj-tekst', c).value.trim();
      if (!onderwerp || !tekst) { toast('Onderwerp en bericht mogen niet leeg zijn', 'error'); return; }
      check(await sb.from('mail_sjablonen').upsert({ soort: so.value, taal: ta.value, onderwerp, tekst })); wisSjablonen(); toast('Sjabloon opgeslagen', 'ok'); toon();
    };
    $('#sj-standaard', c).onclick = async () => { check(await sb.from('mail_sjablonen').delete().eq('soort', so.value).eq('taal', ta.value)); wisSjablonen(); toast('Standaardtekst teruggezet', 'ok'); toon(); };
    talen(); toon();
  }

  // ---- E-mail versturen ----
  sb.functions.invoke('mail-versturen', { body: { actie: 'status' } }).then(({ data, error }) => {
    const el = $('#mail-status', c); if (!el) return;
    el.classList.remove('muted');
    el.innerHTML = error || !data ? '<span class="badge red">Niet bereikbaar</span> De mailfunctie reageert niet.'
      : data.klaar ? `<span class="badge green">Werkt</span> Mails worden verstuurd vanaf <b>${esc(data.afzender)}</b>.`
      : `<span class="badge orange">Nog instellen</span> Eenmalig te doen (door Benoit):
        <ol style="margin:8px 0 0 18px;line-height:1.7"><li>In Microsoft Entra (entra.microsoft.com) bij App-registraties een nieuwe app maken, bv. "Koreman voorraadsysteem mail".</li>
        <li>Bij API-machtigingen de toepassingsmachtiging <b>Mail.Send</b> (Microsoft Graph) toevoegen en beheerderstoestemming geven.</li>
        <li>Bij Certificaten en geheimen een clientgeheim maken.</li>
        <li>In Supabase bij Edge Functions, Secrets vier secrets zetten: <code>MS_TENANT_ID</code>, <code>MS_CLIENT_ID</code>, <code>MS_CLIENT_SECRET</code> en <code>MAIL_AFZENDER</code> (het adres waar de mails vandaan moeten komen).</li></ol>`;
  }).catch(() => {});

  // ---- Website (Shopify) ----
  const dag = (t) => new Date(t).toLocaleString('nl-NL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const webLog = async () => {
    const { data } = await sb.from('website_meldingen').select('id, ontvangen_op, website_order, gelukt, melding, verkooporder_id').order('ontvangen_op', { ascending: false }).limit(10);
    if (!$('#web-log', c)) return;
    $('#web-log', c).innerHTML = data?.length ? `<h3 style="font-size:13px;margin:0 0 6px">Laatst binnengekomen</h3><table class="list"><tbody>${data.map((m) => `<tr>
      <td class="muted small" style="white-space:nowrap">${esc(dag(m.ontvangen_op))}</td><td><b>${esc(m.website_order || '')}</b></td>
      <td><span class="badge ${m.gelukt ? 'green' : 'red'}">${m.gelukt ? 'Gelukt' : 'Mislukt'}</span></td>
      <td>${m.verkooporder_id ? `<a href="#/verkoop/${m.verkooporder_id}">${esc(m.melding || '')}</a>` : esc(m.melding || '')}</td></tr>`).join('')}</tbody></table>`
      : '<p class="small muted">Er is nog geen bestelling van de website binnengekomen.</p>';
  };
  const webStatus = async (actie) => {
    const el = $('#web-status', c); if (!el) return;
    el.className = 'small muted'; el.textContent = actie === 'koppel' ? 'Koppeling aanzetten…' : 'Koppeling controleren…';
    let r;
    try { const { data, error } = await sb.functions.invoke('website-order', { body: { actie } }); r = error ? { fout: error.message } : data; } catch (e) { r = { fout: e.message }; }
    if (!$('#web-status', c)) return;
    if (r?.fout) { el.className = 'warnbox'; el.textContent = r.fout; $('#web-koppel', c).hidden = true; return; }
    el.className = r.actief ? 'okbox' : 'warnbox';
    el.textContent = r.actief ? `Gekoppeld met ${r.winkel}. Nieuwe bestellingen komen vanzelf binnen.` : `Verbonden met ${r.winkel}, maar bestellingen worden nog niet doorgestuurd. Klik op "Koppeling aanzetten".`;
    $('#web-koppel', c).hidden = !!r.actief;
    if (actie === 'koppel' && r.actief) toast('Koppeling met de website staat aan', 'ok');
  };
  $('#web-check', c).onclick = () => { webStatus('status'); webLog(); };
  $('#web-koppel', c).onclick = () => webStatus('koppel');
  webStatus('status'); webLog();
}
