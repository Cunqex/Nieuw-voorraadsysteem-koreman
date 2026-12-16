// Foto's voor het Koreman Leveranciersportaal (github.com/Cunqex/koreman-leveranciersportaal).
// Alle andere gegevens gaan via de databasefuncties lp_login / lp_api; dit doet alleen de foto's in de privé-bucket 'media':
//   POST  ?regel=<inkoopregel-id>  body = afbeelding (jpeg/png/webp, max 8 MB)  -> { pad }   (daarna lp_api 'addPhotos')
//   GET   ?pad=<pad>                                                          -> de afbeelding
// Inloggen: een leverancier stuurt zijn portaal-token mee (header x-lp-token of ?t=), een Koreman-medewerker zijn
// gewone Supabase-login (Authorization: Bearer ... of ?jwt=). De rechten controleren lp_foto_map / lp_foto_mag.
// Deploy met verify_jwt = false (leveranciers hebben geen Supabase-login).
import { createClient } from 'jsr:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-lp-token',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS } });
const URL_ = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const beheer = () => createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const SOORTEN: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

// Client die de database aanroept als de gebruiker (medewerker) of als anon (leverancier, met token)
function alsGebruiker(jwt: string | null) {
  return createClient(URL_, ANON, { global: { headers: jwt ? { Authorization: `Bearer ${jwt}` } : {} } });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const u = new URL(req.url);
  const token = req.headers.get('x-lp-token') ?? u.searchParams.get('t') ?? null;
  const auth = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const jwt = u.searchParams.get('jwt') ?? (auth && auth !== ANON && auth.split('.').length === 3 && !token ? auth : null);
  if (!token && !jwt) return json(401, { fout: 'Not logged in' });
  const sb = alsGebruiker(token ? null : jwt);

  try {
    if (req.method === 'GET') {
      const pad = u.searchParams.get('pad') ?? '';
      if (!pad || pad.includes('..')) return json(400, { fout: 'Missing path' });
      const { data: mag, error } = await sb.rpc('lp_foto_mag', { p_token: token, p_pad: pad });
      if (error) return json(401, { fout: error.message.replace(/^LP(_SESSIE)?: /, '') });
      if (!mag) return json(403, { fout: 'No access' });
      const { data: bestand, error: fout } = await beheer().storage.from('media').download(pad);
      if (fout || !bestand) return json(404, { fout: 'Photo not found' });
      return new Response(bestand, {
        headers: { ...CORS, 'Content-Type': bestand.type || 'image/jpeg', 'Cache-Control': 'private, max-age=86400' },
      });
    }

    if (req.method === 'POST') {
      const regel = Number(u.searchParams.get('regel'));
      if (!Number.isInteger(regel) || regel <= 0) return json(400, { fout: 'Missing item' });
      const soort = (req.headers.get('content-type') ?? '').split(';')[0].trim();
      const ext = SOORTEN[soort];
      if (!ext) return json(415, { fout: 'Only JPEG, PNG or WebP photos' });
      const inhoud = new Uint8Array(await req.arrayBuffer());
      if (inhoud.byteLength > 8 * 1024 * 1024) return json(413, { fout: 'Photo is too large (max 8 MB)' });
      const { data: map, error } = await sb.rpc('lp_foto_map', { p_token: token, p_regel: regel });
      if (error) return json(403, { fout: error.message.replace(/^LP(_SESSIE)?: /, '') });
      const pad = `${map}${crypto.randomUUID()}.${ext}`;
      const { error: fout } = await beheer().storage.from('media').upload(pad, inhoud, { contentType: soort, upsert: false });
      if (fout) return json(500, { fout: `Upload failed: ${fout.message}` });
      return json(200, { pad });
    }
    return json(405, { fout: 'Method not allowed' });
  } catch (e) {
    return json(500, { fout: (e as Error).message });
  }
});
