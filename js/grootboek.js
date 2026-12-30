// Kwartaaloverzicht voor de accountant, in de indeling van zijn grootboekrekeningen (lijst van Harrie Houben, december 2026).
// Elke geldbeweging uit het kasboek komt op één grootboekrekening; welke, staat in KOPPELING en is in het scherm aan te passen.
import { sb, check, $, esc, money, modal, toast, vandaag } from './ui.js?v=20261230150429';

// [nummer, korte naam, naam] precies zoals in het bestand van de accountant
export const REKENINGEN = [
  [100, "bedrijfsterrein", "Bedrijfsterrein"],
  [109, "cum. afschr.terrein", "Cum. afschr. terrein"],
  [110, "bedrijfsgeb", "Bedrijfsgebouw"],
  [111, "cum.afschr.bedrijfsg", "Cum.afschr. bedrijfsgebouw"],
  [130, "verbouwing", "Verbouwing"],
  [131, "cum.afschr.verbouw", "Cum.afschr.verbouwing"],
  [199, "tussenrek.gebouw ed", "ONROERENDE ZAKEN"],
  [200, "inventaris", "Inventaris algemeen"],
  [201, "cum.afschr.invent.", "Cum.afschr.inventaris algemeen"],
  [220, "kantoorinvent.", "Kantoorinventaris"],
  [221, "cum.afschr.kantoorin", "Cum.afschr.kantoorinventaris"],
  [299, "tussenrek. inventari", "INVENTARIS"],
  [300, "vervoermidd", "Vervoermiddelen"],
  [301, "cum.afschr.vervoermi", "Cum.afschr.vervoermidddelen"],
  [399, "tussenrek. Vervoermiddelen", "VERVOERMIDDELEN"],
  [705, "lease MB", "lease MB"],
  [799, "tussenrek.langlopend", "LANGLOPENDE SCHULDEN"],
  [4000, "brutoloon", "Lonen en salarissen"],
  [4015, "ziekengeld ontvangen", "Ontvangen ziekengeld"],
  [4030, "vakantiegeldverpl.", "Mutatie vakantiegeldverplichtingen"],
  [4050, "bedrijfsvereniging", "Sociale lasten bedrijfsvereniging"],
  [4059, "loonh spaarloon", "Loonheffing over spaarregelingen"],
  [4061, "pensioenprem.", "Pensioenpremies"],
  [4070, "kantinekst.", "Kantinekosten"],
  [4071, "reis/verblijf", "Reis- en verblijfkosten"],
  [4072, "bedrijfskleding", "Bedrijfskleding"],
  [4073, "reiskostenverg w-w", "Reiskostenvergoeding woon-werk"],
  [4074, "onkst.vergoed.", "Onkostenvergoeding"],
  [4075, "km-vergoeding pers.", "KM-vergoedingen personeel"],
  [4089, "cursuskosten", "Cursuskosten"],
  [4090, "overige pers.kst.", "Overige personeelskosten"],
  [4097, "pensioenverplich", "Dotatie pensioenverplichting"],
  [4098, "management koreman", "managementvergoeding koreman"],
  [4099, "tussenrek.personeel", "PERSONEELSKOSTEN"],
  [4101, "ziekteverzuim", "Ziekteverzuimverzekering"],
  [4102, "wao-eigen risicoverz", "WAO-eigen risicoverzekering"],
  [4110, "stagiaires kosten", "Kosten Stagiaires"],
  [4115, "uitzendkrachten", "Uitzendkrachten"],
  [4198, "afdrachtvermindering", "Afdrachtvermindering loonheffing"],
  [4199, "tussenrek.ov.pers.", "OVERIGE PERSONEELSKOSTEN"],
  [4200, "huur", "Huur onroerende zaken"],
  [4210, "ond.invent.", "Onderhoud inventaris"],
  [4215, "schoonmaak", "Schoonmaakkosten"],
  [4220, "energiekst", "Energiekosten"],
  [4230, "kleine aans", "Kleine aanschaffingen"],
  [4260, "onderhoud og", "Onderhoud onroerende zaken"],
  [4265, "assurantien og", "Assurantie onroerende zaken"],
  [4270, "belasting+heffing oz", "Belasting onroerende zaken"],
  [4290, "overige huisvestings", "Overige huisvestingskosten"],
  [4299, "tussenrek.huisvest.", "HUISVESTINGSKOSTEN"],
  [4300, "kleine aanschaffinge", "Kleine aanschaffingen"],
  [4330, "leasing machines", "Leasing Machines"],
  [4334, "containerkosten", "Containerkosten"],
  [4340, "huur mach.", "Huur machines"],
  [4399, "tussenrek.expl.kst.", "EXPLOITATIEKOSTEN"],
  [4400, "benzine", "Brandstof, olie ed"],
  [4405, "onderhoud auto", "Reparaties en onderhoud"],
  [4420, "verzek.auto", "Assuranties auto's"],
  [4430, "mrb", "Motorrijtuigenbelasting"],
  [4440, "lease", "Leasing"],
  [4460, "geclaimde autokosten", "Geclaimde autokosten"],
  [4470, "parkeerkst.", "Parkeerkosten"],
  [4480, "boetes", "Geldboeten"],
  [4490, "overige vervoerskst", "Overige vervoerskosten"],
  [4495, "privegebruik", "Privegebruik auto"],
  [4499, "tussenrek.vervoerkst", "VERVOERKOSTEN"],
  [4501, "repres", "Representatie"],
  [4505, "reclame", "Reclame en promotiekosten"],
  [4506, "website", "Kosten website"],
  [4510, "advertentie", "Advertenties"],
  [4513, "verpakking", "Verpakkingsmateriaal"],
  [4520, "transport", "Transportkosten"],
  [4530, "incasso", "Incassokosten"],
  [4531, "reis en verblijf", "Reis en verblijfskosten beursen"],
  [4535, "muziek", "Muziek"],
  [4540, "relatie", "Relatiegeschenken"],
  [4541, "bloemen zaak", "Bloemen zaak"],
  [4542, "reservering dub. deb", "Reservering dub. debiteuren"],
  [4550, "sponsoring", "Sponsoring"],
  [4555, "kosten creditcards", "Kosten creditcards"],
  [4560, "kosten betaalautom", "Kosten betaalautomaat"],
  [4579, "decoratie", "Decoratie"],
  [4580, "beurskosten", "Ov erige beurskosten"],
  [4581, "verzendkosten", "Verzendkosten"],
  [4590, "overige verkoopkos", "Overige verkoopkosten"],
  [4599, "tussenrek.verkoopkst", "VERKOOPKOSTEN"],
  [4600, "telefoon", "Communicatiekosten tel/internet ed"],
  [4601, "porti", "Portikosten"],
  [4602, "dtukwerk", "Drukwerk"],
  [4603, "kred.bep.", "Kredietbeperking krediteuren"],
  [4608, "drukwerk kantoor", "Drukwerk kantoor"],
  [4609, "automatiseringskoste", "Kosten automatisering"],
  [4610, "kantoorben", "Kantoorbenodigheden"],
  [4611, "contr.en heff.", "Contributies en heffingen"],
  [4615, "acc.kst.", "Accountantskosten"],
  [4616, "administratiekosten", "Administratiekosten"],
  [4617, "verzek algemeen", "Assuranties"],
  [4621, "advies", "Advieskosten"],
  [4624, "advocaat", "Advokaat- en proceskosten"],
  [4625, "verteer", "Verteerkosten"],
  [4630, "beveiligingskst", "Kosten beveiliging"],
  [4640, "kosten belastingen", "Kost. en verhoging belastingen"],
  [4662, "oprichtingskosten", "Oprichtingskosten"],
  [4685, "provisie", "Provisie"],
  [4690, "overige algemene kst", "Diverse algemene kosten"],
  [4699, "tussenrek.alg.kst.", "ALGEMENE KOSTEN"],
  [4700, "rente bank en kosten", "Rente debet/credit en bankkosten"],
  [4704, "rente rek.cour.dir.", "Rente rekening-courant directie"],
  [4720, "rente lijfrenteverpl", "Rente lijfrenteverplichting"],
  [4730, "rente rc holding", "Rente rek.courant holding"],
  [4731, "rente rc groepsmij2", "Rente rek.courant groepsmaatschappij 2"],
  [4735, "rente lease", "Rente lease"],
  [4750, "rente lening o/g 1", "Rente lening o/g 1"],
  [4756, "rente hypotheek o/g1", "Rente hypotheek o/g 1"],
  [4770, "boete bel dienst", "Boete bel dienst"],
  [4771, "dividenden btl", "Dividenden buitenland"],
  [4773, "gerealis. koersresul", "Gerealiseerde koersresulaten"],
  [4774, "mutaties waard.eff.", "Mutaties waardering effeceten"],
  [4775, "rente obligaties", "Rente obligaties"],
  [4790, "rente lening u/g 1", "Rente lening u/g 1"],
  [4798, "rente ontvangen", "Ontvangen rente"],
  [4799, "tussenrek.financ.kst", "FINANCIERINGSKOSTEN"],
  [4801, "afschrk.bedrijfsgeb.", "Afschrijving bedrijfsgebouw"],
  [4802, "afschrk.bedr.ged.", "Afschrijving pand bedrijfsgedeelte"],
  [4804, "afschrk.kantoorinv", "Afschrijving kantoorinventaris"],
  [4810, "afschrk.vervoermid", "Afschrijving vervoermiddelen"],
  [4820, "afschrk.inventaris", "Afschrijving inventaris algemeen"],
  [4830, "boekwinst", "Boekwinst"],
  [4899, "tussenrek.afschr.", "AFSCHRIJVINGEN"],
  [7101, "vrachtkosten", "vrachtkosten"],
  [7107, "privegebruik/recl 2", "Privegebruik/reclame"],
  [7120, "inkopen", "Inkopen"],
  [7121, "goederen eu 0%", "Goederen EU 0%"],
  [7122, "overige inkoop", "Overige inkoop binnen eu"],
  [7123, "inkopen buiten eu", "Inkopen buiten de eu"],
  [7124, "inkoop werk derden", "Inkoop werk derden"],
  [7126, "kredietbeperking", "Kredietbeperking inkoop"],
  [7199, "inkoopw. 2", "INKOOPWAARDE 2"],
  [8000, "omzet via bank", "Omzet  21%  op rekening (via bank)"],
  [8010, "omzet via cc", "Omzet 21% via credit card"],
  [8020, "omzet kas", "Omzet 21% contant"],
  [8050, "Omzet EU 0%", "Omzet 0% EU (ICL opgave)"],
  [8060, "Omzet 0% niet EU", "Omzet 0% niet EU"],
  [8099, "tussenrek.omzet", "OMZET"],
  [9001, "baten", "Diverse baten"],
  [9070, "bet.verschil", "Betalingsverschillen"],
  [9095, "ov.bijz.baten", "Overige bijzondere baten"],
  [9099, "tussenrek.baten", "BATEN"],
  [9195, "bijz.lasten", "Overige bijzondere lasten"],
  [9199, "tussenrek.lasten", "LASTEN"],
  [9300, "kredbep", "Kredietbeperking"],
  [9870, "belast.buitg.res", "Belasting buitengewoon resultaat"],
  [9880, "bel.gewone bedr", "Belasting gewone bedrijfsuitvoering"],
  [9890, "resultaat", "Resultaat (na Vpb)"],
  [9899, "resultaat na vpb", "RESULTAAT NA VPB"],
];
// Regels in hoofdletters op ..99 zijn tussentellingen van de groep erboven
const isTussen = (r) => r[0] % 100 === 99;
const naamVan = (nr) => REKENINGEN.find((r) => r[0] === Number(nr))?.[2] || '';

// Waar komt wat terecht? sleutel -> [omschrijving, standaard rekening]
const VASTE_BRONNEN = {
  'vk21:bank': ['Verkoop 21%, betaald per bank', 8000],
  'vk21:online': ['Verkoop 21%, betaald via de webshop (Mollie / Stripe)', 8000],
  'vk21:pin': ['Verkoop 21%, betaald met pin', 8010],
  'vk21:creditcard': ['Verkoop 21%, betaald met creditcard', 8010],
  'vk21:contant': ['Verkoop 21%, contant', 8020],
  'vk21:': ['Verkoop 21%, betaalwijze niet ingevuld', 8000],
  vk_eu0: ['Verkoop 0% binnen EU (ondernemer, btw verlegd)', 8050],
  vk_export0: ['Verkoop 0% buiten EU (export)', 8060],
  ik_nl: ['Inkoop tapijten Nederland', 7120],
  ik_eu: ['Inkoop tapijten binnen EU', 7121],
  ik_buiten: ['Inkoop tapijten buiten EU', 7123],
  ik_onbekend: ['Inkoop tapijten, land leverancier onbekend', 7120],
  'kost:vracht': ['Vracht bij inkooporders', 7101],
  'kost:invoerrechten': ['Invoerrechten', 7123],
  'kost:inklaring': ['Inklaring', 7101],
  'kost:verzekering': ['Transportverzekering bij inkoop', 7101],
  'kost:overig': ['Overige kosten bij inkooporders', 7101],
  'in:*': ['Overige ontvangsten (losse posten)', 9001],
};
const CAT_STANDAARD = { Brandstof: 4400, 'Auto en parkeren': 4490, 'Eten en representatie': 4501, 'Bedrijfsuitje en personeel': 4090, 'Reizen en verblijf': 4071,
  'Kantoor en benodigdheden': 4610, 'Huur en gebouw': 4200, Energie: 4220, 'Telefoon en internet': 4600, 'Software en abonnementen': 4609, 'Marketing en beurzen': 4505,
  Verzekeringen: 4617, Bankkosten: 4700, Transactiekosten: 4560, 'Inkoop tapijten': 7120, Belastingen: 4640, 'Onderhoud en reparatie': 4210, Overig: 4690 };
const bronnen = (cats) => ({ ...VASTE_BRONNEN, ...Object.fromEntries(cats.map((c) => [`uit:${c}`, [`Kosten: ${c}`, CAT_STANDAARD[c] ?? 4690]])) });

// Sleutel van een regel uit het kasboek (zelfde regels als het totaaloverzicht)
const KOST = { Vracht: 'vracht', Invoerrechten: 'invoerrechten', Inklaring: 'inklaring', Verzekering: 'verzekering' };
export function bronVan(r) {
  if (r.bron === 'verkoop') return r.rub === 'vk_eu_ond' ? 'vk_eu0' : r.rub === 'vk_buiten' ? 'vk_export0' : `vk21:${r.hoe || ''}`;
  if (r.bron === 'inkoop') return r.rub;
  if (r.bron === 'kosten') return `kost:${KOST[r.wat] || 'overig'}`;
  return r.in ? 'in:*' : `uit:${r.cat || 'Overig'}`;
}

// ---------- kwartalen ----------
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function kwartaal(jaar, q) { return { sleutel: `${jaar}-Q${q}`, naam: `${q}e kwartaal ${jaar}`, van: iso(new Date(jaar, (q - 1) * 3, 1)), tot: iso(new Date(jaar, q * 3, 0)) }; }
export function vorigKwartaal(nu = new Date()) { const q = Math.floor(nu.getMonth() / 3); return q === 0 ? kwartaal(nu.getFullYear() - 1, 4) : kwartaal(nu.getFullYear(), q); }
function kwartalen(n = 9) { const nu = new Date(); let j = nu.getFullYear(); let q = Math.floor(nu.getMonth() / 3) + 1; const l = [];
  for (let i = 0; i < n; i++) { l.push(kwartaal(j, q)); q -= 1; if (q === 0) { q = 4; j -= 1; } } return l; }

// ---------- rekenen ----------
const r2 = (x) => Math.round(Number(x) * 100) / 100;
export function bereken(regels, kw, koppeling, cats) {
  const B = bronnen(cats);
  const rekVan = (r) => { const k = bronVan(r); const nr = Number(koppeling[k] ?? B[k]?.[1] ?? (r.in ? 9001 : 4690)); return { k, nr }; };
  const per = regels.filter((r) => r.dag >= kw.van && r.dag <= kw.tot).map((r) => ({ ...r, ...rekVan(r) }));
  const tot = new Map();
  per.forEach((r) => { const t = tot.get(r.nr) || { n: 0, incl: 0, btw: 0 }; t.n += 1; t.incl += r.bedrag; t.btw += r.btw || 0; tot.set(r.nr, t); });
  tot.forEach((t) => { t.incl = r2(t.incl); t.btw = r2(t.btw); t.excl = r2(t.incl - t.btw); });
  const meld = [];
  const zonderHoe = per.filter((r) => r.bron === 'verkoop' && r.k === 'vk21:').length;
  if (zonderHoe) meld.push(`Bij ${zonderHoe} klantbetaling${zonderHoe === 1 ? '' : 'en'} is geen betaalwijze ingevuld; die staan op rekening ${koppeling['vk21:'] ?? 8000}.`);
  const onb = new Set(per.filter((r) => r.k === 'ik_onbekend').map((r) => r.wie)).size;
  if (onb) meld.push(`${onb} leverancier${onb === 1 ? ' heeft' : 's hebben'} geen land ingevuld; die inkoop staat op rekening ${koppeling.ik_onbekend ?? 7120}.`);
  const landK = new Set(per.filter((r) => r.bron === 'verkoop' && r.landLeeg).map((r) => r.wie)).size;
  if (landK) meld.push(`${landK} klant${landK === 1 ? ' heeft' : 'en hebben'} geen land ingevuld; die zijn als Nederland (21%) geteld.`);
  return { per, tot, meld };
}

// ---------- Excel in de indeling van de accountant ----------
const EUR = '#,##0.00;[Red]-#,##0.00';
const dagNL = (d) => (d ? d.split('-').reverse().join('-') : '');
const alsDatum = (d) => { const [j, m, dd] = d.split('-').map(Number); return new Date(Date.UTC(j, m - 1, dd)); };
const BW = { bank: 'Bank', pin: 'Pin', creditcard: 'Creditcard', contant: 'Contant', online: 'Online (webshop)', '': '' };
const SOORT = { verkoop: 'Verkoop', inkoop: 'Inkoop', kosten: 'Kosten bij inkoop', post: 'Bon / losse post' };
export async function maakExcel({ kw, uitkomst, bedrijf, laadExcelJS }) {
  const ExcelJS = await laadExcelJS();
  const wb = new ExcelJS.Workbook(); wb.creator = 'Koreman Voorraad App'; wb.created = new Date();
  const ws = wb.addWorksheet('Grootboek', { views: [{ state: 'frozen', ySplit: 7 }] });
  ws.columns = [{ width: 9 }, { width: 24 }, { width: 40 }, { width: 3 }, { width: 3 }, { width: 16 }, { width: 14 }, { width: 16 }];
  ws.getCell('B3').value = bedrijf; ws.getCell('B3').font = { bold: true, size: 13 };
  ws.getCell('B4').value = `${kw.naam}: ${dagNL(kw.van)} t/m ${dagNL(kw.tot)}`;
  ['exclusief btw', 'btw', 'inclusief btw'].forEach((t, i) => { const c = ws.getCell(6, 6 + i); c.value = t; c.font = { bold: true }; c.alignment = { horizontal: 'right' }; });
  let groep = { excl: 0, btw: 0, incl: 0, n: 0 };
  REKENINGEN.forEach((r, i) => {
    const rij = ws.getRow(8 + i); rij.getCell(1).value = r[0]; rij.getCell(2).value = r[1]; rij.getCell(3).value = r[2];
    if (isTussen(r)) {
      rij.font = { bold: true };
      if (groep.n) { rij.getCell(6).value = r2(groep.excl); rij.getCell(7).value = r2(groep.btw); rij.getCell(8).value = r2(groep.incl); }
      [1, 2, 3, 4, 5, 6, 7, 8].forEach((k) => { rij.getCell(k).border = { top: { style: 'thin' } }; });
      groep = { excl: 0, btw: 0, incl: 0, n: 0 };
    } else {
      const t = uitkomst.tot.get(r[0]);
      if (t) { rij.getCell(6).value = t.excl; rij.getCell(7).value = t.btw; rij.getCell(8).value = t.incl; groep.excl += t.excl; groep.btw += t.btw; groep.incl += t.incl; groep.n += 1; }
    }
    [6, 7, 8].forEach((k) => { rij.getCell(k).numFmt = EUR; });
  });

  // onderbouwing: elke regel met de rekening waar hij op staat
  const w2 = wb.addWorksheet('Onderbouwing', { views: [{ state: 'frozen', ySplit: 1 }] });
  w2.columns = [{ header: 'Rekening', width: 10 }, { header: 'Naam rekening', width: 32 }, { header: 'Datum', width: 12 }, { header: 'Soort', width: 16 }, { header: 'Klant / leverancier', width: 30 },
    { header: 'Omschrijving', width: 38 }, { header: 'Order', width: 10 }, { header: 'Factuur', width: 12 }, { header: 'Betaald met', width: 16 }, { header: 'Land', width: 14 },
    { header: 'Exclusief btw', width: 14 }, { header: 'Btw', width: 12 }, { header: 'Inclusief btw', width: 14 }];
  w2.getRow(1).font = { bold: true };
  [...uitkomst.per].sort((a, b) => a.nr - b.nr || a.dag.localeCompare(b.dag)).forEach((r) => {
    w2.addRow([r.nr, naamVan(r.nr), alsDatum(r.dag), SOORT[r.bron] || '', r.wie || '', [r.wat, r.oms].filter(Boolean).join(': '), r.order || '', r.factuur || '', BW[r.hoe || ''] ?? r.hoe, r.land || '',
      r2(r.bedrag - (r.btw || 0)), r2(r.btw || 0), r2(r.bedrag)]);
  });
  w2.getColumn(3).numFmt = 'dd-mm-yyyy'; [11, 12, 13].forEach((k) => { w2.getColumn(k).numFmt = EUR; });
  w2.autoFilter = { from: 'A1', to: 'M1' };

  // toelichting
  const w3 = wb.addWorksheet('Toelichting'); w3.columns = [{ width: 110 }];
  [`Kwartaaloverzicht ${kw.naam} uit het voorraadsysteem van ${bedrijf}, gemaakt op ${dagNL(vandaag())}.`, '',
    'Hoe de cijfers zijn opgebouwd:',
    '- Omzet (8000-8060): ontvangen betalingen van klanten in dit kwartaal, op de datum van betaling. De btw is teruggerekend uit het ontvangen bedrag (21/121).',
    '- De omzet 21% is verdeeld naar hoe de klant betaald heeft (bank, creditcard/pin, contant). 0% EU en 0% niet-EU volgen uit de btw-regeling van de order.',
    '- Inkoop (7120-7123): betalingen aan leveranciers in dit kwartaal, in euro zoals afgeschreven. De rekening volgt uit het land van de leverancier. Btw op inkoop is in het systeem niet apart vastgelegd.',
    '- Vracht, inklaring en invoerrechten bij inkooporders staan op 7101 en 7123.',
    '- Kosten (4xxx): bonnetjes en losse posten uit het kasboek, met de btw zoals op de bon.',
    '- Niet in het systeem en dus niet ingevuld: lonen, afschrijvingen, rente, privégebruik en andere memoriaalposten.',
    '- Het tabblad Onderbouwing bevat elke regel met de rekening waar hij op staat.',
    ...(uitkomst.meld.length ? ['', 'Let op:', ...uitkomst.meld.map((m) => `- ${m}`)] : [])].forEach((t) => { w3.addRow([t]).getCell(1).alignment = { wrapText: true, vertical: 'top' }; });
  w3.getRow(1).font = { bold: true };

  const buf = await wb.xlsx.writeBuffer();
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = `Grootboek ${bedrijf} ${kw.sleutel}.xlsx`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ---------- scherm ----------
export async function openGrootboek({ regels, laadExcelJS, categorieen }) {
  const inst = check(await sb.from('instellingen').select('bedrijfsnaam, grootboek_koppeling, grootboek_laatste').eq('id', 1).single());
  let koppeling = { ...(inst.grootboek_koppeling || {}) };
  const cats = [...new Set([...categorieen, ...regels.filter((r) => r.bron === 'post' && !r.in).map((r) => r.cat).filter(Boolean)])];
  const KW = kwartalen(); const start = vorigKwartaal().sleutel;
  const bedrijf = `${inst.bedrijfsnaam || 'Koreman'}`;
  let uitkomst = null; let kw = KW.find((k) => k.sleutel === start) || KW[0];
  const kiesbaar = REKENINGEN.filter((r) => !isTussen(r));
  return modal({
    title: 'Grootboek voor de accountant', wide: true, submitLabel: 'Excel downloaden',
    body: `<div class="gb-balk"><label>Kwartaal<select id="gb-kw">${KW.map((k) => `<option value="${k.sleutel}" ${k.sleutel === kw.sleutel ? 'selected' : ''}>${esc(k.naam)}${k.tot >= vandaag() ? ' (nog bezig)' : ''}${inst.grootboek_laatste === k.sleutel ? ' · al gedownload' : ''}</option>`).join('')}</select></label>
        <span class="spacer"></span><button type="button" class="btn" id="gb-koppel"><i data-lucide="settings-2"></i> Rekeningen aanpassen</button></div>
      <div id="gb-inhoud"></div>
      <div id="gb-koppeling" hidden></div>`,
    onOpen: (form) => {
      const B = () => bronnen(cats);
      const teken = () => {
        kw = KW.find((k) => k.sleutel === $('#gb-kw', form).value); uitkomst = bereken(regels, kw, koppeling, cats);
        const gevuld = REKENINGEN.filter((r) => uitkomst.tot.has(r[0]));
        const groep = (a, b) => gevuld.filter((r) => r[0] >= a && r[0] <= b).reduce((t, r) => t + uitkomst.tot.get(r[0]).excl, 0);
        $('#gb-inhoud', form).innerHTML = `
          ${uitkomst.meld.map((m) => `<div class="help" style="margin-bottom:8px">${esc(m)}</div>`).join('')}
          <div class="rap-kpis" style="margin:10px 0 14px">
            <div class="rap-kpi ink"><span class="rap-lbl">Omzet zonder btw</span><b class="rap-num">${money(groep(8000, 8098))}</b></div>
            <div class="rap-kpi uit"><span class="rap-lbl">Inkoop</span><b class="rap-num">${money(groep(7100, 7198))}</b></div>
            <div class="rap-kpi"><span class="rap-lbl">Kosten zonder btw</span><b class="rap-num">${money(groep(4000, 4898))}</b></div>
          </div>
          ${gevuld.length ? `<div class="table-wrap"><table class="list kb-rub"><thead><tr><th>Rekening</th><th>Naam</th><th class="num">Regels</th><th class="num">Exclusief btw</th><th class="num">Btw</th><th class="num">Inclusief btw</th></tr></thead><tbody>
            ${gevuld.map((r) => { const t = uitkomst.tot.get(r[0]); return `<tr><td><b>${r[0]}</b></td><td>${esc(r[2])}</td><td class="num">${t.n}</td><td class="num">${money(t.excl)}</td><td class="num">${money(t.btw)}</td><td class="num"><b>${money(t.incl)}</b></td></tr>`; }).join('')}
            </tbody></table></div>` : '<p class="muted">In dit kwartaal staat nog niets in het kasboek.</p>'}
          <p class="small muted" style="margin-top:10px">Het Excel-bestand heeft dezelfde indeling als de lijst van de accountant: alle rekeningen onder elkaar, met exclusief btw, btw en inclusief btw. Een tweede tabblad laat per regel zien waar het bedrag vandaan komt.</p>`;
      };
      $('#gb-kw', form).onchange = teken;
      $('#gb-koppel', form).onclick = () => {
        const el = $('#gb-koppeling', form); if (!el.hidden) { el.hidden = true; return; }
        el.hidden = false;
        el.innerHTML = `<div class="card" style="margin-top:14px"><h3 style="margin-top:0">Welke boeking komt op welke rekening</h3>
          <p class="small muted">Dit hoef je maar één keer goed te zetten; het wordt onthouden voor elk kwartaal.</p>
          <div class="gb-koppels">${Object.entries(B()).map(([k, [oms, std]]) => `<label><span>${esc(oms)}</span><select data-bron="${esc(k)}">${kiesbaar.map((r) => `<option value="${r[0]}" ${Number(koppeling[k] ?? std) === r[0] ? 'selected' : ''}>${r[0]} ${esc(r[2])}</option>`).join('')}</select></label>`).join('')}</div></div>`;
        el.querySelectorAll('select[data-bron]').forEach((s) => { s.onchange = async () => {
          koppeling = { ...koppeling, [s.dataset.bron]: Number(s.value) };
          const { error } = await sb.from('instellingen').update({ grootboek_koppeling: koppeling }).eq('id', 1);
          if (error) toast('Opslaan is niet gelukt', 'error'); else teken();
        }; });
      };
      teken(); window.lucide?.createIcons();
    },
    onSubmit: async () => {
      try { await maakExcel({ kw, uitkomst, bedrijf, laadExcelJS }); } catch (e) { console.error(e); toast('Het Excel-bestand maken is niet gelukt', 'error'); return false; }
      if (kw.tot < vandaag() && (!inst.grootboek_laatste || kw.sleutel > inst.grootboek_laatste)) { await sb.from('instellingen').update({ grootboek_laatste: kw.sleutel }).eq('id', 1); inst.grootboek_laatste = kw.sleutel; }
      toast('Excel voor de accountant is gedownload', 'ok');
      return false;   // venster open laten
    },
  });
}

// ---------- herinnering op het dashboard: de eerste 6 weken na een kwartaal, tot het is gedownload ----------
export async function grootboekMelding() {
  const kw = vorigKwartaal(); const dagenNa = (new Date(vandaag()) - new Date(kw.tot)) / 86400000;
  if (dagenNa > 45) return '';
  const { data } = await sb.from('instellingen').select('grootboek_laatste').eq('id', 1).single();
  if (data?.grootboek_laatste && data.grootboek_laatste >= kw.sleutel) return '';
  return `<div class="prod-meld"><div class="prod-meld-kop"><i data-lucide="file-spreadsheet"></i><b>Het ${esc(kw.naam)} is afgelopen</b><span class="muted small">Zet het overzicht klaar voor de accountant</span></div>
    <a href="#/kasboek/totaal?grootboek=1"><span>Grootboekoverzicht ${esc(kw.naam)}</span><span>Openen en downloaden</span></a></div>`;
}
