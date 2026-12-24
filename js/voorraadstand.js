// Voorraad tegen inkoopwaarde op een gekozen dag. Zelfde rekenwijze als Rapportage > Voorraadwaarde:
// aantal op voorraad (alle voorraadmutaties t/m die dag) × gemiddelde inkoopprijs per stuk in euro.
// Vracht en invoerrechten tellen niet mee.
import { sb, alles } from './ui.js?v=20261224120426';

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const r2 = (x) => Math.round(x * 100) / 100;

let cache = null;
export async function laadVoorraadStand() {
  if (cache) return cache;
  const [mut, kost, arts] = await Promise.all([
    alles(() => sb.from('voorraad_mutaties').select('id, artikel_id, aantal, soort, inkoopregel_id, waarde_eur_stuk, datum').order('id')),
    alles(() => sb.from('v_inkoopregel_kostprijs').select('inkoopregel_id, kostprijs_eur_stuk, is_schatting').order('inkoopregel_id')),
    alles(() => sb.from('artikelen').select('id, artikelnummer, naam, soort, lengte_cm, breedte_cm, leveranciers(naam, land)').order('id')),
  ]);
  const kostVan = new Map(kost.map((k) => [k.inkoopregel_id, k]));
  const art = new Map(arts.map((a) => [a.id, a]));
  const regels = mut.map((m) => { const k = m.inkoopregel_id ? kostVan.get(m.inkoopregel_id) : null;
    return { a: m.artikel_id, n: Number(m.aantal), dag: iso(new Date(m.datum)), in: Number(m.aantal) > 0 && ['ontvangst', 'beginvoorraad', 'correctie'].includes(m.soort),
      prijs: k?.kostprijs_eur_stuk ?? m.waarde_eur_stuk, schatting: !!k?.is_schatting }; })
    .sort((x, y) => x.dag.localeCompare(y.dag));
  // Stand op een dag: per artikel aantal, gemiddelde inkoopprijs en waarde (alleen wat echt op voorraad ligt)
  const stand = (dag) => {
    const m = new Map();
    for (const r of regels) {
      if (dag && r.dag > dag) break;
      let s = m.get(r.a); if (!s) { s = { aantal: 0, inAantal: 0, inWaarde: 0, schatting: false }; m.set(r.a, s); }
      s.aantal += r.n;
      if (r.in) { s.inAantal += r.n; if (r.prijs !== null && r.prijs !== undefined) s.inWaarde += r.n * Number(r.prijs); if (r.schatting) s.schatting = true; }
    }
    const rijen = [];
    m.forEach((s, id) => {
      if (s.aantal < 0.005) return;
      const prijs = s.inAantal && s.inWaarde ? r2(s.inWaarde / s.inAantal) : null;
      rijen.push({ id, a: art.get(id) || {}, aantal: Math.round(s.aantal * 100) / 100, prijs, waarde: prijs === null ? 0 : r2(s.aantal * prijs), schatting: s.schatting });
    });
    return rijen.sort((x, y) => String(x.a.artikelnummer || '').localeCompare(String(y.a.artikelnummer || ''), 'nl', { numeric: true }));
  };
  cache = { stand };
  setTimeout(() => { cache = null; }, 60000);   // na een minuut opnieuw ophalen
  return cache;
}

export const voorraadTotaal = (rijen) => ({
  stuks: rijen.reduce((t, r) => t + r.aantal, 0),
  waarde: r2(rijen.reduce((t, r) => t + r.waarde, 0)),
  zonderPrijs: rijen.filter((r) => r.prijs === null).length,
});
