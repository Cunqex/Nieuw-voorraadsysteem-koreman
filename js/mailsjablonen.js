// E-mailsjablonen: standaardteksten per soort document en taal. Een eigen tekst (Instellingen > E-mailsjablonen) gaat voor.
// In onderwerp en tekst kun je deze velden gebruiken; ze worden bij het mailen ingevuld:
import { sb } from './ui.js?v=20261229131116';

export const VELDEN = [
  ['{aanhef}', 'naam van de contactpersoon of klant'], ['{nummer}', 'nummer van het document'], ['{ordernummer}', 'nummer van de order'],
  ['{referentie}', 'referentie van de klant (of onze referentie bij een inkooporder)'], ['{bedrag}', 'bedrag dat nog open staat'],
  ['{iban}', 'ons rekeningnummer'], ['{bedrijf}', 'onze bedrijfsnaam'], ['{reviewlink}', 'link naar Google-reviews (alleen in het reviewverzoek)'], ['{datum}', 'datum waarop de bestelling klaar hoort te zijn (alleen in de statusvraag)'],
];
export const SOORTEN = {
  po: ['Inkooporder aan leverancier', ['en']],
  po_status: ['Statusvraag aan leverancier (hoe staat het met de bestelling)', ['en']],
  offerte: ['Offerte', ['nl', 'en']],
  orderbevestiging: ['Orderbevestiging', ['nl', 'en']],
  factuur_deel: ['Factuur aanbetaling (deelfactuur)', ['nl', 'en']],
  factuur_eind: ['Eindfactuur', ['nl', 'en']],
  factuur: ['Factuur (in één keer)', ['nl', 'en']],
  review: ['Reviewverzoek na levering', ['nl', 'en']],
};
const groetNl = '\n\nMet vriendelijke groet,\n{bedrijf}'; const groetEn = '\n\nKind regards,\n{bedrijf}';
export const STANDAARD = {
  po: { en: ['Purchase order {nummer} - {bedrijf}', `Dear {aanhef},\n\nPlease find attached our purchase order {nummer} (our reference: {referentie}).\n\nCould you please confirm the order and let us know the expected production time?${groetEn}`] },
  po_status: { en: ['Status update purchase order {nummer} - {bedrijf}', `Dear {aanhef},\n\nCould you please give us an update on our purchase order {nummer} (our reference: {referentie})?\n\nAccording to our planning the order should be ready around {datum}. Please let us know the current status and when you expect to ship.\n\nThe purchase order with photos is attached for your reference.${groetEn}`] },
  offerte: {
    nl: ['Offerte {nummer} - {bedrijf}', `Geachte {aanhef},\n\nHartelijk dank voor uw interesse. In de bijlage vindt u onze offerte {nummer}, samen met onze algemene voorwaarden.\n\nHeeft u vragen of wilt u iets aanpassen? Dan horen wij het graag.${groetNl}`],
    en: ['Quotation {nummer} - {bedrijf}', `Dear {aanhef},\n\nThank you for your interest. Please find attached our quotation {nummer}, together with our general terms and conditions.\n\nIf you have any questions or would like to change anything, please let us know.${groetEn}`] },
  orderbevestiging: {
    nl: ['Orderbevestiging {nummer} - {bedrijf}', `Geachte {aanhef},\n\nHartelijk dank voor uw bestelling. In de bijlage vindt u de orderbevestiging {nummer}, samen met onze algemene voorwaarden.\n\nWilt u de orderbevestiging controleren en ons per mail laten weten of u akkoord bent? Na uw akkoord ontvangt u de factuur voor de aanbetaling.${groetNl}`],
    en: ['Order confirmation {nummer} - {bedrijf}', `Dear {aanhef},\n\nThank you for your order. Please find attached the order confirmation {nummer}, together with our general terms and conditions.\n\nCould you check the order confirmation and let us know by email that you agree? After your approval you will receive the invoice for the down payment.${groetEn}`] },
  factuur_deel: {
    nl: ['Factuur {nummer} (aanbetaling order {ordernummer}) - {bedrijf}', `Geachte {aanhef},\n\nHartelijk dank voor uw akkoord op order {ordernummer}. In de bijlage vindt u factuur {nummer} voor de aanbetaling, samen met onze algemene voorwaarden.\n\nWilt u het bedrag van {bedrag} overmaken op {iban} onder vermelding van factuur {nummer}? Na ontvangst van de aanbetaling nemen wij uw order in productie.${groetNl}`],
    en: ['Invoice {nummer} (down payment order {ordernummer}) - {bedrijf}', `Dear {aanhef},\n\nThank you for approving order {ordernummer}. Please find attached invoice {nummer} for the down payment, together with our general terms and conditions.\n\nPlease transfer the amount of {bedrag} to {iban}, stating invoice {nummer}. After receipt of the down payment we will start production of your order.${groetEn}`] },
  factuur_eind: {
    nl: ['Factuur {nummer} (order {ordernummer}) - {bedrijf}', `Geachte {aanhef},\n\nUw order {ordernummer} is klaar. In de bijlage vindt u factuur {nummer} voor het resterende bedrag, samen met onze algemene voorwaarden.\n\nWilt u het bedrag van {bedrag} overmaken op {iban} onder vermelding van factuur {nummer}?${groetNl}`],
    en: ['Invoice {nummer} (order {ordernummer}) - {bedrijf}', `Dear {aanhef},\n\nYour order {ordernummer} is ready. Please find attached invoice {nummer} for the remaining amount, together with our general terms and conditions.\n\nPlease transfer the amount of {bedrag} to {iban}, stating invoice {nummer}.${groetEn}`] },
  factuur: {
    nl: ['Factuur {nummer} - {bedrijf}', `Geachte {aanhef},\n\nIn de bijlage vindt u factuur {nummer} bij order {ordernummer}, samen met onze algemene voorwaarden.\n\nWilt u het bedrag van {bedrag} overmaken op {iban} onder vermelding van factuur {nummer}?${groetNl}`],
    en: ['Invoice {nummer} - {bedrijf}', `Dear {aanhef},\n\nPlease find attached invoice {nummer} for order {ordernummer}, together with our general terms and conditions.\n\nPlease transfer the amount of {bedrag} to {iban}, stating invoice {nummer}.${groetEn}`] },
  review: {
    nl: ['Wat vond u van Koreman?', `Geachte {aanhef},\n\nEen paar weken geleden hebben wij uw tapijt geleverd. Wij hopen dat u er veel plezier van heeft.\n\nWij horen graag wat u van onze service vond. Zou u een korte review op Google willen achterlaten? Dat kost een minuut en helpt ons enorm:\n{reviewlink}\n\nIs er iets niet naar wens, laat het ons dan gerust weten, dan lossen wij het voor u op.${groetNl}`],
    en: ['How was your experience with Koreman?', `Dear {aanhef},\n\nA few weeks ago we delivered your carpet. We hope you are enjoying it.\n\nWe would love to hear what you thought of our service. Would you be willing to leave a short review on Google? It takes a minute and helps us a great deal:\n{reviewlink}\n\nIf anything is not to your satisfaction, please let us know and we will put it right.${groetEn}`] },
};
let eigen = null;
export const wisSjablonen = () => { eigen = null; };
async function laad() {
  if (!eigen) { const { data } = await sb.from('mail_sjablonen').select('*'); eigen = new Map((data || []).map((r) => [`${r.soort}|${r.taal}`, r])); }
  return eigen;
}
// geeft { onderwerp, tekst, eigen } voor een soort en taal (valt terug op Nederlands, daarna Engels)
export async function sjabloon(soort, taal) {
  const m = await laad(); const talen = SOORTEN[soort]?.[1] || ['nl']; const t = talen.includes(taal) ? taal : talen[0];
  const e = m.get(`${soort}|${t}`); if (e) return { onderwerp: e.onderwerp, tekst: e.tekst, eigen: true, taal: t };
  const [onderwerp, tekst] = STANDAARD[soort][t]; return { onderwerp, tekst, eigen: false, taal: t };
}
// velden invullen; een lege {referentie} of {ordernummer} haalt ook de haakjes of het tussenstukje eromheen weg
export function vul(tekst, v) {
  let s = tekst;
  if (!v.datum) s = s.replace(/[^.\n]*\{datum\}[^.\n]*\.\s?/g, '');   // geen verwachte datum bekend: die zin weglaten
  if (!v.referentie) s = s.replace(/ ?\((?:uw|your|our|onze) (?:referentie|reference): \{referentie\}\)/gi, '');
  if (!v.ordernummer) s = s.replace(/ (?:bij|voor|for|op) order \{ordernummer\}/gi, '').replace(/ ?\((?:aanbetaling |down payment )?order \{ordernummer\}\)/gi, '');
  return s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k] ?? '') : m));
}
export const AV_BESTAND = 'bestanden/algemene-voorwaarden.pdf';
export async function avBijlage() {   // de algemene voorwaarden als bijlage (base64)
  const r = await fetch(AV_BESTAND); if (!r.ok) throw new Error('De algemene voorwaarden zijn niet gevonden');
  const b = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return { naam: 'Algemene voorwaarden Koreman Exclusive Carpets.pdf', data: btoa(s) };
}
