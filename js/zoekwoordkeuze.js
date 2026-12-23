// Bepaalt welke woorden uit het oordeel echt als nieuw zoekwoord voorgesteld mogen worden (#/marketing/oordeel).
// De aanbevelingen zijn vrije tekst: niet elk woord tussen aanhalingstekens is een nieuw zoekwoord.
// Woorden die al aanstaan of door een uitsluiting worden tegengehouden, vallen af met de reden erbij.

const norm = (w) => String(w || '').toLowerCase().replace(/[+"[\]]/g, ' ').replace(/\s+/g, ' ').trim();
const matchNorm = (m) => { const t = norm(m); return t === 'broad' ? 'breed' : t === 'phrase' ? 'woordgroep' : t; };
const bevat = (zin, deel) => ` ${zin} `.includes(` ${deel} `);
const sleutel = (campagne, woord) => `${campagne}|${norm(woord)}`;

// ---------- Tekst van de aanbeveling lezen ----------
const RIJ = '"[^"]+"(?:\\s*(?:,|/|\\+|&|en|of)\\s*"[^"]+")*';
const UITSLUIT_RES = [
  new RegExp(`(${RIJ})\\s*(?:ook\\s+)?(?:uitsluiten|uitgesloten|uit te sluiten)`, 'gi'),   // "ikea" en "sale" uitsluiten
  new RegExp(`(?:uitsluiten|uitgesloten|uit te sluiten)\\s*:?\\s*(${RIJ})`, 'gi'),          // uitsluiten: "ikea", "sale"
];
const tussenAanhaling = (t) => [...t.matchAll(/"([^"]+)"/g)].map((m) => m[1].trim());

// Woorden die volgens de tekst juist uitgesloten moeten worden
export function uitTeSluiten(tekst) {
  const t = String(tekst || '');
  return [...new Set(UITSLUIT_RES.flatMap((re) => [...t.matchAll(re)].flatMap((m) => tussenAanhaling(m[1]))).map(norm))];
}

// Woorden die de tekst als alternatief noemt (nog zonder controle op wat er al in het account staat)
export function alternatieven(tekst, eigenWoord = '') {
  const t = String(tekst || '');
  if (/^\s*(geen|alleen|niets|niet nodig)\b/i.test(t)) return [];
  const weg = uitTeSluiten(t);
  const uit = [];
  for (const m of t.matchAll(/"([^"]{3,60})"/g)) {
    const w = m[1].trim(); const n = norm(w);
    const erna = t.slice(m.index + m[0].length, m.index + m[0].length + 90).split('"')[0];
    if (/[()/]/.test(w) || n === norm(eigenWoord)) continue;
    if (t[m.index + m[0].length] === '-') continue;                              // deel van een woord: de "laten reinigen"-woorden
    if (/\bzie\s*$/i.test(t.slice(0, m.index))) continue;                       // verwijzing: (zie "Nieuwe zoekwoorden")
    if (weg.some((x) => bevat(n, x))) continue;                                 // "ikea", maar ook "perzisch tapijt ikea"
    if (/sta(at|an) er al|sta(at|an) al aan|uitsluiten|uitgesloten|uitsluitingswoord|zelfde reden|niet nodig|niet toevoegen/i.test(erna)) continue;
    if (!uit.some((x) => norm(x) === n)) uit.push(w);
  }
  return uit;
}

// Losse zoekwoorden uit een kort veld als 'a / b' of 'a (+ b, met uitsluitingen)'
export function losseWoorden(tekst) {
  return String(tekst || '').replace(/\([^)]*\)/g, ' ').split(/[/+;]/)
    .filter((d) => d.trim() && !/[[\]]|\bsta(at|an) er al\b/i.test(d))
    .map((d) => d.replace(/"/g, '').replace(/\s+/g, ' ').trim()).filter((d) => d.length >= 3);
}

// ---------- Wat staat er nu in het account? ----------
// Begint bij de volledige uitlezing (stand) en legt daar het wekelijkse oordeel en het logboek overheen, op volgorde van tijd.
export function accountStand({ kw = [], neg = [], oordeel = [], log = [] }) {
  const staat = new Map();   // campagne|woord -> 'aan' | 'gepauzeerd' (alleen zoektype exact)
  for (const k of kw) {
    if (matchNorm(k.match) !== 'exact') continue;
    const s = sleutel(k.campagne, k.zoekwoord);
    if (k.status === 'aan') staat.set(s, 'aan');
    else if (k.status === 'gepauzeerd' && !staat.has(s)) staat.set(s, 'gepauzeerd');
  }
  // Alles van vóór de uitlezing zit er al in: alleen latere gebeurtenissen leggen we eroverheen.
  const standOp = kw.map((k) => String(k.stand_op || '')).sort().pop() || '';
  const campagnes = [...new Set([...kw, ...oordeel].map((r) => r.campagne).filter(Boolean))];
  const later = [];
  for (const z of oordeel) {
    if (matchNorm(z.match) !== 'exact') continue;
    const st = /enabled/i.test(z.status || '') ? 'aan' : /^paused/i.test(z.status || '') ? 'gepauzeerd' : null;
    if (st) later.push({ op: z.bijgewerkt, campagne: z.campagne, woorden: [z.zoekwoord], st });
  }
  for (const w of log) {
    const d = w.details;
    if (!/^uitgevoerd/i.test(w.status || '') || !d || Array.isArray(d) || typeof d !== 'object') continue;
    const st = /\bENABLED\b/.test(d.nieuw) ? 'aan' : /\bPAUSED\b/.test(d.nieuw) ? 'gepauzeerd' : null;
    const woorden = [d.zoekwoord, ...[d.zoekwoorden, d.toegevoegd].flatMap((l) => (Array.isArray(l) ? l : [])).map((x) => (typeof x === 'string' ? x : x?.text))].filter(Boolean);
    const campagne = campagnes.find((c) => String(w.waar || '').startsWith(c));
    if (st && campagne) later.push({ op: w.uitgevoerd_op, campagne, woorden, st });
  }
  later.filter((x) => String(x.op || '').slice(0, 10) >= standOp)
    .sort((a, b) => new Date(a.op || 0) - new Date(b.op || 0))
    .forEach((x) => x.woorden.forEach((w) => staat.set(sleutel(x.campagne, w), x.st)));
  return { kw, neg: neg.filter((n) => n.niveau !== 'opmerking'), staat, campagnes };
}

// Houdt deze uitsluiting een exact zoekwoord tegen? (zelfde regels als Google: exact, woordgroep, breed)
export function houdtTegen(uitsluiting, woord) {
  const u = norm(uitsluiting.woord); const w = norm(woord);
  if (!u) return false;
  const m = matchNorm(uitsluiting.match);
  if (m === 'exact') return u === w;
  if (m === 'woordgroep') return bevat(w, u);
  return u.split(' ').every((x) => bevat(w, x));
}

// De groep waar een zoekwoord staat of stond (bij meerdere: die met de meeste kosten), zoals het uitvoerplan ook doet
export function groepVan(stand, campagne, woord) {
  return stand.kw.filter((k) => k.campagne === campagne && norm(k.zoekwoord) === norm(woord))
    .sort((a, b) => Number(b.kosten_90d || 0) - Number(a.kosten_90d || 0))[0]?.groep || null;
}

// Welke uitsluiting houdt dit woord tegen? Is de groep niet bekend, dan telt een groepsuitsluiting pas als elke lopende groep er een heeft.
function blokkade(stand, woord, camps, campagne, groep) {
  const raak = stand.neg.filter((x) => camps.includes(x.campagne) && houdtTegen(x, woord));
  const direct = raak.find((x) => x.niveau === 'campagne' || !campagne || (groep && x.groep === groep));
  if (direct || !campagne || groep) return direct;
  const groepen = [...new Set(stand.kw.filter((k) => k.campagne === campagne && k.status === 'aan').map((k) => k.groep))];
  return groepen.length && groepen.every((g) => raak.some((x) => x.groep === g)) ? raak[0] : undefined;
}

// Mag dit woord nieuw toegevoegd worden? Zonder campagne wordt het hele account bekeken.
export function keur(stand, woord, { campagne = null, groep = null } = {}) {
  const camps = campagne ? [campagne] : stand.campagnes;
  const staten = camps.map((c) => stand.staat.get(sleutel(c, woord)));
  if (staten.includes('aan')) return { woord, ok: false, reden: 'staat al aan' };
  const n = blokkade(stand, woord, camps, campagne, groep);
  if (n) return { woord, ok: false, uitgesloten: true, reden: `wordt niet aangeraden: het is uitgesloten${norm(n.woord) === norm(woord) ? '' : ` (door "${n.woord}")`}` };
  return { woord, ok: true, gepauzeerd: staten.includes('gepauzeerd') };
}

export function keurAlternatieven(stand, z) {
  const plek = { campagne: z.campagne, groep: groepVan(stand, z.campagne, z.zoekwoord) };
  return alternatieven(z.alternatief, z.zoekwoord).map((w) => keur(stand, w, plek));
}

// ---------- Uitsluitingen: wat staat er al? ----------
// De voorstellen noemen campagnes kort ("Afspraken + Reinigen"); hier de campagnes uit de uitlezing die daarbij horen.
export function uitsluitCampagnes(stand, tekst) {
  const t = norm(tekst);
  const alle = [...new Set([...stand.campagnes, ...stand.neg.map((n) => n.campagne)])];
  if (t.includes('alle zoekcampagnes')) return alle.filter((c) => !/shopping|performance max|deutschland/i.test(c));
  const DELEN = [['afspraken', /afspraken/i], ['reinigen', /reinigen/i], ['branding', /branding/i], ['shopping', /shopping/i], ['performance max', /performance max/i], ['deutschland', /deutschland/i]];
  return alle.filter((c) => DELEN.some(([kort, re]) => t.replace(/\(.*$/, '').includes(kort) && re.test(c)));
}

// "beste/goede tapijtreiniger" -> beide woorden voluit; "vlek/vlekken" -> elk apart
function varianten(woord) {
  const delen = woord.split('/').map((d) => d.trim()).filter(Boolean);
  const staart = delen[delen.length - 1].split(' ').slice(1).join(' ');
  return delen.map((d) => (staart && !d.includes(' ') ? `${d} ${staart}` : d));
}

// Per voorgesteld uitsluitingswoord: in welke campagnes ontbreekt het nog? ("[woord]" = exact, anders woordgroep)
export function keurUitsluitingen(stand, woorden, campagneTekst) {
  const camps = uitsluitCampagnes(stand, campagneTekst);
  const staatEr = (c, w, exact) => stand.neg.some((n) => n.campagne === c && n.niveau === 'campagne'
    && (exact || matchNorm(n.match) !== 'exact') && houdtTegen(n, w));
  return woorden.map((woord) => {
    const exact = /^\[.*\]$/.test(woord.trim());
    const ontbreekt = camps.filter((c) => !varianten(woord).every((w) => staatEr(c, w, exact)));
    return { woord, ok: !camps.length || ontbreekt.length > 0, ontbreekt };
  });
}

// ---------- Wanneer is iets gedaan? ----------
// Alle losse woorden die in een logboekregel genoemd worden: in de onderdelen en tussen aanhalingstekens in de omschrijving
function logWoorden(w) {
  const uit = [];
  const loop = (d) => { if (typeof d === 'string') uit.push(norm(d.replace(/\([^)]*\)/g, ' '))); else if (d && typeof d === 'object') Object.values(d).forEach(loop); };
  loop(w.details);
  return [...uit, ...tussenAanhaling(String(w.wat || '')).map(norm)];
}
// Laatste uitgevoerde wijziging waarin een van deze woorden voorkomt (of '' als het logboek er niets over zegt)
export function gedaanOp(log, woorden) {
  const zoek = new Set(woorden.map(norm));
  return log.filter((w) => /^uitgevoerd/i.test(w.status || '') && w.uitgevoerd_op && logWoorden(w).some((x) => zoek.has(x)))
    .map((w) => String(w.uitgevoerd_op)).sort().pop() || '';
}
