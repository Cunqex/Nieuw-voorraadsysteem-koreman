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
  let body: { actie?: string; aan?: string; cc?: string; onderwerp?: string; tekst?: string; bijlage?: { naam?: string; data?: string }; bijlagen?: { naam?: string; data?: string }[] };
  try { body = await req.json(); } catch { return json(400, { fout: 'Geen geldige aanvraag' }); }
  if (body.actie === 'status') return json(200, { klaar, afzender: klaar ? afzender : null });
  if (!klaar) return json(200, { fout: 'niet_ingesteld' });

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
