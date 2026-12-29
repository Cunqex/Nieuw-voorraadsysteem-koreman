// Verstuurt een document (pdf) per mail vanuit het Microsoft 365-postvak van Koreman, via Microsoft Graph.
// Alleen voor ingelogde gebruikers van het voorraadsysteem: de sessie wordt hier zelf gecontroleerd,
// zodat de openbare sleutel van de app alleen niet genoeg is om mail te versturen.
// Secrets bij Supabase: MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET, MAIL_AFZENDER (het adres waar de mail vandaan komt).
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS } });
const adres = (s: string) => /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(s);
const lijst = (s: unknown) => String(s ?? '').split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  // wie vraagt dit? Alleen een echte, ingelogde gebruiker
  const auth = req.headers.get('Authorization') ?? '';
  const wie = await fetch(`${Deno.env.get('SUPABASE_URL')}/auth/v1/user`, { headers: { Authorization: auth, apikey: Deno.env.get('SUPABASE_ANON_KEY') ?? '' } });
  if (!wie.ok) return json(401, { fout: 'Niet ingelogd' });
  const gebruiker = await wie.json().catch(() => null);
  if (!gebruiker?.id) return json(401, { fout: 'Niet ingelogd' });

  const tenant = Deno.env.get('MS_TENANT_ID'); const client = Deno.env.get('MS_CLIENT_ID');
  const geheim = Deno.env.get('MS_CLIENT_SECRET'); const afzender = Deno.env.get('MAIL_AFZENDER');
  const klaar = !!(tenant && client && geheim && afzender);
  let body: { actie?: string; inkooporder_id?: number; aan?: string; cc?: string; onderwerp?: string; tekst?: string; bijlage?: { naam?: string; data?: string }; bijlagen?: { naam?: string; data?: string }[] };
  try { body = await req.json(); } catch { return json(400, { fout: 'Geen geldige aanvraag' }); }
  if (body.actie === 'status') return json(200, { klaar, afzender: klaar ? afzender : null });
  if (!klaar) return json(200, { fout: 'niet_ingesteld' });

  // ---- actie 'ophalen': mails van de leverancier van één inkooporder uit het postvak lezen ----
  // Het adres komt uit de inkooporder zelf (niet uit de aanvraag), zodat hier alleen mail van leveranciers gelezen kan worden.
  if (body.actie === 'ophalen') {
    const id = Number(body.inkooporder_id); if (!Number.isInteger(id) || id <= 0) return json(200, { fout: 'Geen inkooporder opgegeven' });
    const pr = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/inkooporders?id=eq.${id}&select=ordernummer,referentie,orderdatum,aangemaakt_op,leveranciers(email)`,
      { headers: { Authorization: auth, apikey: Deno.env.get('SUPABASE_ANON_KEY') ?? '' } });
    const po = (await pr.json().catch(() => []))?.[0];
    if (!pr.ok || !po) return json(200, { fout: 'Inkooporder niet gevonden' });
    const adressen = lijst(po.leveranciers?.email).filter(adres).slice(0, 4).map((x) => x.toLowerCase());
    if (!adressen.length) return json(200, { fout: 'geen_adres' });
    const vanaf = new Date(new Date(po.orderdatum || po.aangemaakt_op || Date.now()).getTime() - 24 * 3600 * 1000).toISOString();
    const t2 = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: client!, client_secret: geheim!, scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials' }),
    });
    const t2j = await t2.json().catch(() => ({}));
    if (!t2.ok || !t2j.access_token) return json(200, { fout: `Aanmelden bij Microsoft lukt niet: ${t2j.error_description?.split('\n')[0] ?? t2j.error ?? t2.status}` });
    const filter = `receivedDateTime ge ${vanaf} and (${adressen.map((x) => `from/emailAddress/address eq '${x.replace(/'/g, "''")}'`).join(' or ')})`;
    const url = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(afzender!)}/messages?$filter=${encodeURIComponent(filter)}&$orderby=${encodeURIComponent('receivedDateTime desc')}&$top=40&$select=id,subject,receivedDateTime,bodyPreview,webLink,from`;
    const g = await fetch(url, { headers: { Authorization: `Bearer ${t2j.access_token}` } });
    const gj = await g.json().catch(() => ({}));
    if (g.status === 403 || g.status === 401) return json(200, { fout: 'geen_leesrecht', detail: gj?.error?.message ?? '' });
    if (!g.ok) return json(200, { fout: `Microsoft geeft een fout bij het lezen (${g.status}): ${gj?.error?.message ?? ''}` });
    const nr = String(po.ordernummer ?? ''); const ref = String(po.referentie ?? '').toLowerCase();
    const mails = (gj.value ?? []).map((m: Record<string, any>) => {
      const tekst = `${m.subject ?? ''} ${m.bodyPreview ?? ''}`.toLowerCase();
      return { bericht_id: m.id, van: m.from?.emailAddress?.address ?? '', onderwerp: (m.subject ?? '').slice(0, 300), ontvangen_op: m.receivedDateTime,
        voorbeeld: (m.bodyPreview ?? '').slice(0, 400), link: m.webLink ?? null,
        over_deze_po: (!!nr && new RegExp(`(^|\\D)${nr}(\\D|$)`).test(tekst)) || (!!ref && tekst.includes(ref)) };
    });
    return json(200, { ok: true, adressen, vanaf, mails });
  }

  const aan = lijst(body.aan); const cc = lijst(body.cc);
  if (!aan.length || ![...aan, ...cc].every(adres)) return json(200, { fout: 'Het e-mailadres van de ontvanger klopt niet' });
  if (aan.length + cc.length > 10) return json(200, { fout: 'Te veel ontvangers' });
  if (!body.onderwerp?.trim() || !body.tekst?.trim()) return json(200, { fout: 'Onderwerp en bericht mogen niet leeg zijn' });
  const bijlagen = [...(body.bijlagen ?? []), ...(body.bijlage ? [body.bijlage] : [])].filter((x) => x?.data).slice(0, 5);
  if (bijlagen.reduce((t, x) => t + (x.data?.length ?? 0), 0) > 3_900_000) return json(200, { fout: 'De bijlagen zijn samen te groot om te mailen' });

  const tok = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: client!, client_secret: geheim!, scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials' }),
  });
  const tj = await tok.json().catch(() => ({}));
  if (!tok.ok || !tj.access_token) return json(200, { fout: `Aanmelden bij Microsoft lukt niet: ${tj.error_description?.split('\n')[0] ?? tj.error ?? tok.status}` });

  const r = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(afzender!)}/sendMail`, {
    method: 'POST', headers: { Authorization: `Bearer ${tj.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        subject: body.onderwerp.trim().slice(0, 250),
        body: { contentType: 'Text', content: body.tekst },
        toRecipients: aan.map((a) => ({ emailAddress: { address: a } })),
        ccRecipients: cc.map((a) => ({ emailAddress: { address: a } })),
        attachments: bijlagen.map((b) => ({ '@odata.type': '#microsoft.graph.fileAttachment', name: (b.naam || 'document.pdf').slice(0, 120), contentType: 'application/pdf', contentBytes: b.data })),
      },
      saveToSentItems: true,
    }),
  });
  if (r.status === 202 || r.ok) return json(200, { ok: true, afzender, door: gebruiker.email ?? null });
  const fj = await r.json().catch(() => ({}));
  return json(200, { fout: `Microsoft weigert de mail (${r.status}): ${fj?.error?.message ?? ''}` });
});
