// Start direct een Claude-taak die een goedgekeurde marketingaanbeveling uitvoert.
// Wordt door de voorraad-app aangeroepen na een klik op "Goedkeuren en uitvoeren" (verify_jwt staat aan: alleen ingelogde gebruikers).
// Secrets (eenmalig door de eigenaar ingevuld bij Supabase):
//   ROUTINE_FIRE_URL   = https://api.anthropic.com/v1/claude_code/routines/<id>/fire
//   ROUTINE_FIRE_TOKEN = de API-sleutel van die Claude-taak (sk-ant-oat01-...)
// Ontbreken ze, dan doet deze functie niets: de geplande Claude-taak pakt de aanbeveling dan alsnog op.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const url = Deno.env.get('ROUTINE_FIRE_URL');
  const token = Deno.env.get('ROUTINE_FIRE_TOKEN');
  let body: { id?: number; actie?: string };
  try { body = await req.json(); } catch { return json(400, { fout: 'Geen geldige aanvraag' }); }
  if (body.actie === 'status') return json(200, { direct: !!(url && token) });
  const id = Number(body.id);
  if (!Number.isInteger(id) || id <= 0) return json(400, { fout: 'Geen aanbeveling opgegeven' });

  // Controleer met de rechten van de ingelogde gebruiker dat de aanbeveling echt goedgekeurd is en wacht.
  const sbUrl = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const r = await fetch(`${sbUrl}/rest/v1/marketing_aanbevelingen?id=eq.${id}&select=id,titel,status,uitvoering,uitvoer_status`, {
    headers: { apikey: anon, Authorization: req.headers.get('Authorization') ?? '' },
  });
  const rijen = r.ok ? await r.json() : [];
  const a = rijen[0];
  if (!a) return json(404, { fout: 'Aanbeveling niet gevonden' });
  if (a.status !== 'goedgekeurd' || !['automatisch', 'deels'].includes(a.uitvoering) || a.uitvoer_status !== 'wacht') {
    return json(200, { gestart: false, reden: 'niet_klaar_voor_uitvoeren' });
  }
  if (!url || !token) return json(200, { gestart: false, reden: 'geen_sleutel' });

  const f = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: `Aanbeveling ${id} is net goedgekeurd: "${String(a.titel).slice(0, 200)}". Voer die nu uit volgens je vaste instructies (alleen aanbevelingen met status goedgekeurd en uitvoer_status wacht).` }),
  });
  if (!f.ok) return json(200, { gestart: false, reden: `start_mislukt_${f.status}` });
  return json(200, { gestart: true });
});
