// Kuratert kunnskap om destinasjoner: klima, "eksotisk-faktor" og grupper.
// SAS-dataene gir bare by/land/koordinater – alt som gjør søket "solsøkende" bor her.
// Klimatall er omtrentlige normaler (snitt maks-temp °C og soltimer per dag), godt nok til å rangere.

const M = (s) => s.trim().split(/\s+/).map(Number);

// code: [region, exotic 1–5, maks-temp jan–des, soltimer jan–des, kort beskrivelse]
const RAW = {
  LPA: ['Kanariøyene', 4, '22 22 23 23 24 26 27 28 28 26 24 22', '6 6 7 8 9 9 9 9 8 7 6 6', 'Gran Canaria – sanddyner i Maspalomas og vårvær hele vinteren.'],
  TFS: ['Kanariøyene', 4, '22 22 23 24 25 27 29 29 28 27 25 23', '7 7 8 9 10 11 11 11 9 8 7 6', 'Tenerife Sør – sol, Teide og vulkanstrender.'],
  ACE: ['Kanariøyene', 4, '21 22 24 24 26 27 29 29 29 27 24 22', '7 7 8 9 10 10 11 10 9 8 7 6', 'Lanzarote – månelandskap og vulkaner.'],
  FUE: ['Kanariøyene', 4, '21 22 23 23 24 26 27 28 27 26 24 22', '7 7 8 9 10 10 11 10 9 8 7 6', 'Fuerteventura – endeløse strender og vind.'],
  SPC: ['Kanariøyene', 5, '21 21 22 22 23 25 26 27 27 26 24 22', '5 5 6 7 8 8 9 8 7 6 5 5', 'La Palma – frodig og vill.'],
  FNC: ['Madeira', 5, '19 19 20 20 21 23 25 26 26 24 22 20', '5 6 6 7 7 7 8 8 7 6 5 5', 'Madeira – levadaturer, blomster og evig vår.'],
  AGA: ['Marokko', 5, '21 22 23 23 24 25 27 27 27 26 24 21', '8 8 9 10 10 10 9 9 9 8 8 7', 'Agadir – Atlanterhavsstrand i Marokko.'],
  RAK: ['Marokko', 5, '19 21 23 26 29 34 38 37 33 28 23 20', '7 8 8 9 10 11 11 10 9 8 7 7', 'Marrakech – souker, riads og Atlasfjellene.'],
  LCA: ['Kypros', 4, '17 17 19 23 27 31 33 33 31 28 23 19', '6 7 8 9 11 12 12 12 10 9 7 6', 'Larnaca – Kypros, varmest i Middelhavet om vinteren.'],
  PFO: ['Kypros', 4, '17 17 19 22 25 28 30 31 29 27 23 19', '6 7 8 9 11 12 12 12 10 9 7 6', 'Pafos – Kypros vestkyst.'],
  MLA: ['Malta', 4, '16 16 18 20 24 28 31 32 29 26 21 18', '5 6 7 8 10 11 12 11 9 7 6 5', 'Malta – Valletta, historie og klart vann.'],
  HER: ['Hellas', 4, '16 16 17 20 24 27 29 29 27 24 21 17', '4 5 6 8 10 12 12 12 10 7 5 4', 'Heraklion – Kreta øst.'],
  CHQ: ['Hellas', 4, '16 16 17 20 24 28 30 30 27 24 21 17', '4 5 6 8 10 12 12 12 10 7 5 4', 'Chania – Kreta vest, venetiansk havn.'],
  RHO: ['Hellas', 4, '16 16 18 21 25 29 31 32 29 25 21 17', '5 6 7 9 11 13 13 12 10 8 6 5', 'Rhodos – middelalderby og strender.'],
  JTR: ['Hellas', 5, '14 14 16 19 23 27 29 29 26 22 18 15', '4 5 6 8 10 12 13 12 10 7 5 4', 'Santorini – kalderaen og hvite hus.'],
  ZTH: ['Hellas', 4, '14 15 17 20 25 29 32 32 28 24 19 16', '4 5 6 8 10 12 12 12 9 7 5 4', 'Zakynthos – Navagio-stranden.'],
  CFU: ['Hellas', 4, '14 15 17 20 25 29 32 32 28 24 19 15', '4 5 6 8 10 11 12 11 9 6 4 4', 'Korfu – grønn og venetiansk.'],
  ATH: ['Hellas', 3, '13 14 17 20 25 30 33 33 29 24 19 15', '4 5 6 8 10 11 12 11 9 7 5 4', 'Athen – Akropolis og Egeerhavet.'],
  SKG: ['Hellas', 3, '9 11 14 19 24 29 32 32 27 21 15 11', '3 4 5 7 9 11 12 11 8 6 4 3', 'Thessaloniki.'],
  AYT: ['Tyrkia', 4, '15 15 18 21 26 31 34 34 31 27 21 17', '5 6 7 9 11 12 13 12 10 8 6 5', 'Antalya – den tyrkiske riviera.'],
  DLM: ['Tyrkia', 4, '15 16 18 21 26 31 34 34 30 25 20 16', '5 6 7 9 11 12 13 12 10 8 6 5', 'Dalaman – Fethiye og Göcek.'],
  GZP: ['Tyrkia', 4, '16 16 18 21 25 30 33 33 30 26 21 17', '5 6 7 9 11 12 13 12 10 8 6 5', 'Gazipaşa – Alanya-kysten.'],
  AGP: ['Spania', 3, '17 18 20 22 25 29 31 31 28 24 20 18', '6 6 7 8 10 11 11 10 8 7 6 5', 'Málaga – Costa del Sol og Andalucía.'],
  ALC: ['Spania', 2, '17 18 20 22 25 29 31 32 29 25 20 18', '6 7 7 8 10 11 11 10 8 7 6 5', 'Alicante – Costa Blanca.'],
  SVQ: ['Spania', 3, '16 18 22 23 27 32 36 36 32 26 20 16', '6 7 7 9 10 12 12 11 9 7 6 5', 'Sevilla – flamenco og appelsintrær.'],
  VLC: ['Spania', 3, '16 17 19 21 24 28 30 31 28 24 20 17', '5 6 7 8 9 10 11 10 8 7 5 5', 'Valencia – paella og by-strand.'],
  PMI: ['Spania', 2, '15 15 17 19 23 27 30 31 27 23 19 16', '5 6 7 8 10 10 11 10 8 7 5 5', 'Palma de Mallorca.'],
  IBZ: ['Spania', 3, '16 16 18 20 23 27 30 31 28 24 20 17', '5 6 7 8 10 11 11 10 8 7 5 5', 'Ibiza.'],
  MAH: ['Spania', 3, '14 14 16 18 22 26 29 30 27 23 18 15', '5 5 6 7 9 10 11 10 8 6 5 4', 'Menorca.'],
  BCN: ['Spania', 2, '14 15 16 18 22 25 28 28 25 22 17 14', '5 6 6 7 8 9 10 9 7 6 5 4', 'Barcelona.'],
  MAD: ['Spania', 2, '10 12 16 18 22 28 32 31 26 19 13 10', '5 6 7 8 9 11 12 11 8 6 5 4', 'Madrid.'],
  BIO: ['Spania', 3, '13 14 17 18 21 24 26 26 25 22 16 14', '3 4 5 5 6 6 7 7 6 5 3 3', 'Bilbao – Baskerland.'],
  FAO: ['Portugal', 3, '16 17 19 20 23 27 29 29 27 23 19 17', '5 6 7 9 10 12 12 11 9 7 6 5', 'Faro – Algarve-kysten.'],
  LIS: ['Portugal', 3, '15 16 19 20 22 26 28 28 27 23 18 15', '5 6 7 9 10 11 12 11 9 7 5 5', 'Lisboa – fado og pastel de nata.'],
  OPO: ['Portugal', 3, '14 15 17 18 20 23 25 26 24 21 17 14', '4 5 6 8 9 10 11 10 8 6 5 4', 'Porto – portvin og Douro.'],
  CTA: ['Italia', 4, '15 15 17 20 24 28 32 32 29 25 20 16', '5 6 7 8 9 11 12 11 9 7 5 5', 'Catania – Sicilia og Etna.'],
  PMO: ['Italia', 4, '15 15 17 19 23 27 29 30 28 24 20 16', '5 5 6 7 9 10 11 10 8 6 5 4', 'Palermo – Sicilia.'],
  CAG: ['Italia', 4, '14 15 17 19 23 28 31 31 28 24 19 16', '5 5 6 7 9 10 11 10 8 6 5 4', 'Cagliari – Sardinia sør.'],
  OLB: ['Italia', 4, '13 14 16 19 23 27 30 31 27 23 18 15', '4 5 6 7 9 10 11 10 8 6 4 4', 'Olbia – Sardinia, Costa Smeralda.'],
  NAP: ['Italia', 3, '13 13 16 19 23 27 30 31 27 23 18 14', '4 4 5 6 8 9 10 9 7 6 4 3', 'Napoli – Amalfikysten og Pompeii.'],
  BRI: ['Italia', 3, '12 13 15 18 23 27 30 30 26 22 17 14', '4 5 6 7 9 10 11 10 8 6 4 3', 'Bari – Puglia.'],
  FCO: ['Italia', 2, '12 13 15 18 23 27 30 31 27 22 17 13', '4 5 6 7 9 10 11 10 8 6 4 3', 'Roma.'],
  NCE: ['Frankrike', 3, '13 13 15 17 21 24 27 28 24 21 16 14', '5 6 7 8 9 11 12 10 8 7 5 5', 'Nice – Côte d\'Azur.'],
  MRS: ['Frankrike', 2, '12 13 16 19 23 27 30 30 26 21 15 12', '5 6 7 8 9 11 12 10 8 6 5 4', 'Marseille – Provence.'],
  SPU: ['Kroatia', 3, '11 12 14 18 23 27 30 30 26 21 16 12', '4 5 6 7 9 10 12 11 8 6 4 4', 'Split – Dalmatia.'],
  DBV: ['Kroatia', 3, '12 13 15 18 22 26 29 29 26 22 17 14', '4 5 6 7 9 10 12 11 8 6 4 4', 'Dubrovnik – bymurene.'],
  TIV: ['Montenegro', 4, '12 13 15 18 23 27 30 30 26 22 17 13', '4 4 5 7 9 10 11 10 8 6 4 3', 'Tivat – Kotorbukta.'],
  TIA: ['Albania', 4, '12 14 17 20 25 29 32 32 28 23 17 13', '4 4 5 7 9 10 12 11 9 6 4 3', 'Tirana – Albania, Europas hemmelighet.'],
  VAR: ['Bulgaria', 3, '6 8 11 16 22 27 29 29 25 19 13 8', '2 3 4 6 8 10 11 10 8 5 3 2', 'Varna – Svartehavet.'],
  // Eksotisk, men kaldt – for eventyrlystne (rangeres lavt på "sol").
  LYR: ['Svalbard', 5, '-13 -13 -13 -9 -2 4 7 6 1 -4 -8 -11', '0 0 2 6 9 9 8 5 3 1 0 0', 'Longyearbyen – nordlys, isbjørnland og midnattssol.'],
  FAE: ['Færøyene', 5, '6 6 6 8 9 11 13 13 11 9 7 6', '1 2 3 4 5 5 4 4 3 2 1 1', 'Færøyene – dramatiske klipper.'],
  KEF: ['Island', 4, '3 3 4 6 10 12 14 14 11 7 4 3', '1 2 4 5 6 6 6 5 4 3 1 0', 'Island – geysirer, isbreer og nordlys.'],
  GOH: ['Grønland', 5, '-4 -5 -5 -1 4 8 11 10 6 1 -2 -4', '1 3 5 7 8 8 8 7 5 3 1 0', 'Nuuk – Grønland.'],
};

export const DESTINATION_META = Object.fromEntries(
  Object.entries(RAW).map(([code, [region, exotic, t, s, blurb]]) => [
    code,
    { region, exotic, temp: M(t), sun: M(s), blurb },
  ]),
);

// Ferdige grupper for raske valg. Bare destinasjoner SAS faktisk flyr fra valgte avreiser vises.
export const DESTINATION_GROUPS = [
  { id: 'kanariøyene', label: 'Kanariøyene', codes: ['LPA', 'TFS', 'ACE', 'FUE', 'SPC'] },
  { id: 'madeira', label: 'Madeira & Portugal', codes: ['FNC', 'FAO', 'LIS', 'OPO'] },
  { id: 'vintersol', label: 'Vintersol (≥19° i januar–mars)', dynamic: 'winterSun' },
  { id: 'kypros-malta-kreta', label: 'Kypros, Malta & Kreta', codes: ['LCA', 'PFO', 'MLA', 'HER', 'CHQ'] },
  { id: 'sor-spania', label: 'Sør-Spania', codes: ['AGP', 'ALC', 'SVQ', 'VLC'] },
  { id: 'eksotisk', label: 'Mest eksotisk', dynamic: 'exotic' },
  { id: 'varmt-i-perioden', label: 'Varmt i perioden (≥20°)', dynamic: 'warmInPeriod' },
  { id: 'europa', label: 'Alt i Europa', dynamic: 'europe' },
];

// Land (slik SAS skriver dem på norsk) som regnes som Europa for Amex Classic.
const EUROPE = new Set([
  'Albania', 'Belgia', 'Bosnia-Hercegovina', 'Bulgaria', 'Danmark', 'Estland', 'Faroe Islands', 'Færøyene',
  'Finland', 'Frankrike', 'Hellas', 'Irland', 'Island', 'Italia', 'Kroatia', 'Kypros', 'Latvia', 'Litauen',
  'Luxembourg', 'Malta', 'Montenegro', 'Nederland', 'Nord-Makedonia', 'Norge', 'Polen', 'Portugal', 'Romania',
  'Serbia', 'Slovakia', 'Slovenia', 'Spania', 'Storbritannia', 'Sveits', 'Sverige', 'Tsjekkisk Republikk',
  'Tsjekkia', 'Tyskland', 'Ungarn', 'Østerrike',
]);
const UNCERTAIN = new Set(['Tyrkia', 'Grønland', 'Georgia', 'Israel']);

/** 'yes' | 'check' | 'no' – om destinasjonen sannsynligvis dekkes av Amex Classic ("bonusreise i Europa"). */
export function europeStatus(countryName) {
  if (EUROPE.has(countryName)) return 'yes';
  if (UNCERTAIN.has(countryName)) return 'check';
  return 'no';
}

export function climateFor(code, monthIndex) {
  const m = DESTINATION_META[code];
  if (!m) return null;
  return { temp: m.temp[monthIndex], sun: m.sun[monthIndex] };
}

/** 0–1: hvor "sol og varme" et opphold i gitt måned er. Ukjente destinasjoner får en nøktern 0.2. */
export function sunScore(code, monthIndex) {
  const c = climateFor(code, monthIndex);
  if (!c) return 0.2;
  const t = Math.min(1, Math.max(0, (c.temp - 12) / 14)); // 12° → 0, 26° → 1
  const s = Math.min(1, Math.max(0, (c.sun - 3) / 7)); // 3 t → 0, 10 t → 1
  return 0.65 * t + 0.35 * s;
}

/** 0–1 ut fra kuratert eksotisk-faktor. Ukjente (typisk storbyer) = 0.15. */
export function exoticScore(code) {
  const m = DESTINATION_META[code];
  return m ? (m.exotic - 1) / 4 : 0.15;
}

/** Utvid en gruppe til konkrete koder gitt katalogen (SAS-destinasjoner) og perioden. */
export function expandGroup(group, catalog, { months = [] } = {}) {
  const inCatalog = new Set(catalog.map((d) => d.code));
  if (group.codes) return group.codes.filter((c) => inCatalog.has(c));
  const byCode = Object.fromEntries(catalog.map((d) => [d.code, d]));
  const all = catalog.map((d) => d.code);
  switch (group.dynamic) {
    case 'winterSun':
      return all.filter((c) => {
        const m = DESTINATION_META[c];
        return m && Math.min(m.temp[0], m.temp[1], m.temp[2]) >= 19 && europeStatus(byCode[c].country) !== 'no';
      });
    case 'exotic':
      return all.filter((c) => (DESTINATION_META[c]?.exotic ?? 0) >= 4 && europeStatus(byCode[c].country) !== 'no');
    case 'warmInPeriod': {
      const ms = months.length ? months : [new Date().getMonth()];
      return all.filter((c) => {
        const m = DESTINATION_META[c];
        return m && Math.min(...ms.map((i) => m.temp[i])) >= 20 && europeStatus(byCode[c].country) !== 'no';
      });
    }
    case 'europe':
      return all.filter((c) => europeStatus(byCode[c].country) === 'yes' && byCode[c].country !== 'Norge');
    default:
      return [];
  }
}

// Avreiseflyplasser: hjemme i Norge, nordiske SAS-hubber og europeiske storflyplasser.
// NB (des. 2026): fra europeiske flyplasser utenfor Norden selger SAS bonusreiser nesten bare til
// Skandinavia (og videre til USA/Asia), ikke til solsteder. UI-et viser derfor hvor mange av de valgte
// destinasjonene hver avreise faktisk betjener.
export const ORIGIN_GROUPS = { Norge: 'Norge', Norden: 'Nordiske hubber', Europa: 'Europeiske hubber' };
export const ORIGINS = [
  { code: 'OSL', name: 'Oslo Gardermoen', group: 'Norge', home: true },
  { code: 'BGO', name: 'Bergen', group: 'Norge' },
  { code: 'TRD', name: 'Trondheim', group: 'Norge' },
  { code: 'SVG', name: 'Stavanger', group: 'Norge' },
  { code: 'KRS', name: 'Kristiansand', group: 'Norge' },
  { code: 'AES', name: 'Ålesund', group: 'Norge' },
  { code: 'TOS', name: 'Tromsø', group: 'Norge' },
  { code: 'BOO', name: 'Bodø', group: 'Norge' },
  { code: 'CPH', name: 'København', group: 'Norden' },
  { code: 'ARN', name: 'Stockholm Arlanda', group: 'Norden' },
  { code: 'GOT', name: 'Göteborg', group: 'Norden' },
  { code: 'BLL', name: 'Billund', group: 'Norden' },
  { code: 'HEL', name: 'Helsingfors', group: 'Norden' },
  { code: 'KEF', name: 'Reykjavik', group: 'Norden' },
  { code: 'AMS', name: 'Amsterdam', group: 'Europa' },
  { code: 'CDG', name: 'Paris CDG', group: 'Europa' },
  { code: 'LHR', name: 'London Heathrow', group: 'Europa' },
  { code: 'FRA', name: 'Frankfurt', group: 'Europa' },
  { code: 'MUC', name: 'München', group: 'Europa' },
  { code: 'ZRH', name: 'Zürich', group: 'Europa' },
  { code: 'BRU', name: 'Brussel', group: 'Europa' },
  { code: 'BER', name: 'Berlin', group: 'Europa' },
  { code: 'HAM', name: 'Hamburg', group: 'Europa' },
  { code: 'VIE', name: 'Wien', group: 'Europa' },
];
