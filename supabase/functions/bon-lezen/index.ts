// Leest een foto of pdf van een bonnetje met Claude en geeft de gegevens terug (datum, winkel, bedrag, btw, soort kosten).
// Alleen voor ingelogde gebruikers van de voorraad-app (verify_jwt staat aan).
// De sleutel staat als secret bij Supabase: ANTHROPIC_API_KEY. Optioneel: BON_MODEL.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS } });
const MODELLEN = [Deno.env.get('BON_MODEL'), 'claude-sonnet-5-5', 'claude-sonnet-4-5', 'claude-haiku-4-5'].filter(Boolean) as string[];

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const sleutel = Deno.env.get('ANTHROPIC_API_KEY');
  let body: { actie?: string; data?: string; type?: string; categorieen?: string[] };
  try { body = await req.json(); } catch { return json(400, { fout: 'Geen geldige aanvraag' }); }
  if (body.actie === 'status') return json(200, { sleutel: !!sleutel });
  if (!sleutel) return json(200, { fout: 'geen_sleutel' });
  if (!body.data || !body.type) return json(400, { fout: 'Geen bestand ontvangen' });
  if (body.data.length > 7_000_000) return json(200, { fout: 'Het bestand is te groot' });

  const cats = (body.categorieen ?? []).slice(0, 40).join(', ');
  const vraag = `Dit is een bonnetje, kassabon of factuur van een Nederlands bedrijf (tapijtwinkel). Lees het en geef ALLEEN een JSON-object terug, zonder uitleg, met deze velden:
{"is_bon": true of false, "datum": "JJJJ-MM-DD of null", "tegenpartij": "naam van de winkel, het tankstation of restaurant", "bedrag": totaalbedrag inclusief btw als getal, "btw_bedrag": totaal btw-bedrag als getal (0 als er geen btw op staat), "btw_pct": 21, 9, 0 of null als er meerdere tarieven of geen tarief op staat, "categorie": een van: ${cats}, "omschrijving": "korte omschrijving in het Nederlands van wat er gekocht is, hooguit 60 tekens", "betaalwijze": "pin", "creditcard", "contant" of "bank", "zeker": true als alles goed leesbaar was, anders false, "opmerking": "wat je niet goed kon lezen, of leeg"}
Gebruik een punt als decimaalteken. Verzin niets: wat niet op de bon staat wordt null.`;
  const bestand = body.type === 'application/pdf'
    ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: body.data } }
    : { type: 'image', source: { type: 'base64', media_type: body.type, data: body.data } };

  let laatste = '';
  for (const model of MODELLEN) {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': sleutel, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: 600, messages: [{ role: 'user', content: [bestand, { type: 'text', text: vraag }] }] }),
    });
    if (r.status === 404) { laatste = `model ${model} niet gevonden`; continue; }
    const uit = await r.json().catch(() => ({}));
    if (!r.ok) return json(200, { fout: r.status === 401 ? 'De Claude-sleutel wordt niet geaccepteerd' : `Claude gaf een fout (${r.status}): ${uit?.error?.message ?? ''}` });
    const tekst: string = (uit.content ?? []).filter((c: { type: string }) => c.type === 'text').map((c: { text: string }) => c.text).join('');
    const m = tekst.match(/\{[\s\S]*\}/);
    if (!m) return json(200, { fout: 'Het bonnetje kon niet gelezen worden' });
    try { return json(200, { bon: JSON.parse(m[0]) }); } catch { return json(200, { fout: 'Het bonnetje kon niet gelezen worden' }); }
  }
  return json(200, { fout: `Geen bruikbaar Claude-model (${laatste})` });
});
