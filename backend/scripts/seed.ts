// Seeds the `onepiece_universe` database with a rich, cross-referenced
// dataset based on the One Piece universe. Idempotent: drops the database
// on each run.
//
// Usage:
//   npm run seed         seeds at mongodb://localhost:27017
//   npm run seed:reset   drops the database without reseeding
//   MONGO_URI=mongodb://other:27017 npm run seed   override target
//
// The dataset is wired to demonstrate every MongoNavigator surface:
//   - Crews ↔ characters (captainId, crewId) for relationship-graph fanout
//   - Characters ↔ devil_fruits, islands, factions, arcs for layered refs
//   - Bounties as a long-tailed history collection (1000+ docs)
//   - Mixed BSON types (Long for big bounties, dates, ObjectIds everywhere)

import { MongoClient, ObjectId, Long } from 'mongodb';
import { faker } from '@faker-js/faker';

const URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017';
const DB = 'onepiece_universe';
const RESET_ONLY = process.argv.includes('--reset-only');

faker.seed(42); // deterministic output between runs

// ─── Deterministic ObjectId from the seeded faker stream ─────────────
const oid = (): ObjectId =>
  new ObjectId(faker.string.hexadecimal({ length: 24, casing: 'lower', prefix: '' }));

// ─── Canonical entities ──────────────────────────────────────────────
// Pre-allocate every ObjectId so cross-references are clean and order-
// independent. Names below are the canonical One Piece entity names; IDs
// are stable between runs because faker is seeded.

const FACTION = {
  marines: oid(),
  revolutionary: oid(),
  worldGov: oid(),
  shichibukai: oid(),
  yonko: oid(),
  cipherPol: oid(),
};

const CREW = {
  strawHat: oid(),
  redHair: oid(),
  whitebeard: oid(),
  blackbeard: oid(),
  heart: oid(),
  kid: oid(),
  bigMom: oid(),
  beast: oid(),
  donquixote: oid(),
  roger: oid(),
  kuja: oid(),
  buggy: oid(),
};

const SHIP = {
  thousandSunny: oid(),
  goingMerry: oid(),
  redForce: oid(),
  mobyDick: oid(),
  saberOfXebec: oid(),
  polarTang: oid(),
  victoriaPunk: oid(),
  queenMama: oid(),
  oroJackson: oid(),
};

const ISLAND = {
  fooshaVillage: oid(),
  shellsTown: oid(),
  orangeTown: oid(),
  syrupVillage: oid(),
  baratie: oid(),
  cocoyasi: oid(),
  loguetown: oid(),
  reverseMountain: oid(),
  whiskyPeak: oid(),
  littleGarden: oid(),
  drum: oid(),
  alabasta: oid(),
  jaya: oid(),
  skypiea: oid(),
  longRing: oid(),
  water7: oid(),
  enies: oid(),
  thrillerBark: oid(),
  sabaody: oid(),
  amazonLily: oid(),
  impelDown: oid(),
  marineford: oid(),
  fishmanIsland: oid(),
  punkHazard: oid(),
  dressrosa: oid(),
  zou: oid(),
  wholeCake: oid(),
  wano: oid(),
  egghead: oid(),
  raftel: oid(),
  ohara: oid(),
};

const DF = {
  gomuGomu: oid(),
  meraMera: oid(),
  hieHie: oid(),
  yamiYami: oid(),
  guraGura: oid(),
  opeOpe: oid(),
  mochiMochi: oid(),
  toriToriPhoenix: oid(),
  sunaSuna: oid(),
  pikaPika: oid(),
  maguMagu: oid(),
  hanaHana: oid(),
  baraBara: oid(),
  meroMero: oid(),
  itoIto: oid(),
  goroGoro: oid(),
  yomiYomi: oid(),
  hitoHito: oid(),
  uoUoSeiryu: oid(),
  hitoHitoDaibutsu: oid(),
  ryuRyuPteranodon: oid(),
  ryuRyuBrachio: oid(),
  toriToriFalcon: oid(),
  inuInuOkami: oid(),
  mushiMushiHornet: oid(),
};

const CHAR = {
  // Straw Hat Pirates
  luffy: oid(), zoro: oid(), nami: oid(), usopp: oid(), sanji: oid(),
  chopper: oid(), robin: oid(), franky: oid(), brook: oid(), jinbe: oid(),
  // Red Hair Pirates
  shanks: oid(), benn: oid(), luckyRoux: oid(), yasopp: oid(),
  // Whitebeard Pirates
  whitebeard: oid(), marco: oid(), ace: oid(), jozu: oid(), vista: oid(),
  // Blackbeard Pirates
  blackbeard: oid(), burgess: oid(), shiryu: oid(), vanAugur: oid(),
  // Heart Pirates
  law: oid(), bepo: oid(), penguin: oid(),
  // Kid Pirates
  kid: oid(), killer: oid(), heat: oid(),
  // Big Mom Pirates
  bigMom: oid(), katakuri: oid(), smoothie: oid(),
  // Beast Pirates
  kaido: oid(), king: oid(), queen: oid(),
  // Donquixote Pirates
  doflamingo: oid(), trebol: oid(),
  // Roger Pirates
  roger: oid(), rayleigh: oid(), oden: oid(),
  // Marines / WG
  garp: oid(), sengoku: oid(), akainu: oid(), aokiji: oid(), kizaru: oid(),
  fujitora: oid(), smoker: oid(), tashigi: oid(), coby: oid(), helmeppo: oid(),
  // Revolutionary Army
  dragon: oid(), sabo: oid(),
  // Warlords & misc
  crocodile: oid(), mihawk: oid(), hancock: oid(), buggy: oid(),
};

// Stable arrays for iteration order — Object.values(CHAR) is fine but the
// named structure keeps cross-refs readable.
const ALL_CANONICAL_CHARS = Object.values(CHAR);

// ─── Helpers ─────────────────────────────────────────────────────────

const pick = <T>(arr: readonly T[]): T => arr[faker.number.int({ min: 0, max: arr.length - 1 })]!;
const pickN = <T>(arr: readonly T[], n: number): T[] => faker.helpers.arrayElements(arr as T[], { min: n, max: n });
const maybe = <T>(value: T, prob = 0.5): T | null => (faker.datatype.boolean({ probability: prob }) ? value : null);

const HAKI_TYPES = ['Observation', 'Armament', 'Conqueror'] as const;
const ROLES = [
  'Captain', 'First Mate', 'Vice Captain', 'Navigator', 'Sniper',
  'Cook', 'Doctor', 'Shipwright', 'Musician', 'Helmsman',
  'Swordsman', 'Officer', 'Commander', 'Apprentice', 'Scientist',
] as const;
const STATUSES = ['alive', 'deceased', 'imprisoned', 'unknown', 'retired'] as const;
const ALIGNMENTS = ['pirate', 'marine', 'revolutionary', 'civilian', 'bounty hunter'] as const;
const SEAS = ['East Blue', 'West Blue', 'North Blue', 'South Blue', 'Grand Line', 'New World', 'Calm Belt'] as const;
const GOV_TYPES = ['World Government Member', 'Independent', 'Kingdom', 'Pirate Territory', 'Marine Outpost', 'Hidden'] as const;
const CLIMATES = ['Tropical', 'Arctic', 'Desert', 'Temperate', 'Volcanic', 'Sky', 'Underwater'] as const;

// ─── Main ────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const client = new MongoClient(URI);
  await client.connect();
  console.log(`[seed] connected to ${URI}`);

  try {
    const db = client.db(DB);
    await db.dropDatabase().catch(() => {});
    console.log(`[seed] ${DB}: dropped`);

    if (RESET_ONLY) {
      console.log('[seed] reset-only mode — skipping seed');
      return;
    }

    await seedFactions(db);
    await seedIslands(db);
    await seedDevilFruits(db);
    await seedShips(db);
    await seedCrews(db);
    await seedCharacters(db);
    const arcOrder = await seedArcs(db);
    await seedBattles(db, arcOrder);
    await seedBounties(db, arcOrder);

    console.log('[seed] done');
  } finally {
    await client.close();
  }
}

// ─── factions ───────────────────────────────────────────────────────

async function seedFactions(db: import('mongodb').Db): Promise<void> {
  const docs = [
    {
      _id: FACTION.marines,
      name: 'Marines',
      type: 'Military',
      leader: 'Fleet Admiral Akainu',
      headquarters: 'Marineford → New Marineford',
      alignment: 'world-government',
      activeMembers: 1_500_000,
      createdAt: new Date('2010-01-01T00:00:00Z'),
    },
    {
      _id: FACTION.revolutionary,
      name: 'Revolutionary Army',
      type: 'Resistance',
      leader: 'Monkey D. Dragon',
      headquarters: 'Baltigo (destroyed) → unknown',
      alignment: 'anti-world-government',
      activeMembers: 100_000,
      createdAt: new Date('1992-05-05T00:00:00Z'),
    },
    {
      _id: FACTION.worldGov,
      name: 'World Government',
      type: 'Government',
      leader: 'Five Elders / Imu',
      headquarters: 'Mary Geoise (Pangaea Castle)',
      alignment: 'world-government',
      activeMembers: null,
      createdAt: new Date('1500-01-01T00:00:00Z'),
    },
    {
      _id: FACTION.shichibukai,
      name: 'Seven Warlords of the Sea',
      type: 'Privateer Pact',
      leader: 'Disbanded',
      headquarters: 'N/A',
      alignment: 'world-government',
      activeMembers: 0,
      disbanded: true,
      createdAt: new Date('1980-01-01T00:00:00Z'),
    },
    {
      _id: FACTION.yonko,
      name: 'Yonko',
      type: 'Pirate Emperors',
      leader: 'N/A — independent',
      headquarters: 'Various',
      alignment: 'pirate',
      activeMembers: 4,
      createdAt: new Date('2005-01-01T00:00:00Z'),
    },
    {
      _id: FACTION.cipherPol,
      name: 'Cipher Pol',
      type: 'Intelligence',
      leader: 'World Government',
      headquarters: 'Various (CP0 at Mary Geoise)',
      alignment: 'world-government',
      activeMembers: 1000,
      createdAt: new Date('1700-01-01T00:00:00Z'),
    },
  ];

  await db.collection('factions').insertMany(docs);
  console.log(`[seed] factions: ${docs.length}`);
}

// ─── islands ────────────────────────────────────────────────────────

async function seedIslands(db: import('mongodb').Db): Promise<void> {
  // Canonical islands first — these are referenced by arcs and characters.
  const canonical: Array<{ id: ObjectId; name: string; sea: string; importance: number; governmentType: string }> = [
    { id: ISLAND.fooshaVillage, name: 'Foosha Village', sea: 'East Blue', importance: 9, governmentType: 'Independent' },
    { id: ISLAND.shellsTown, name: 'Shells Town', sea: 'East Blue', importance: 5, governmentType: 'Marine Outpost' },
    { id: ISLAND.orangeTown, name: 'Orange Town', sea: 'East Blue', importance: 4, governmentType: 'Independent' },
    { id: ISLAND.syrupVillage, name: 'Syrup Village', sea: 'East Blue', importance: 4, governmentType: 'Independent' },
    { id: ISLAND.baratie, name: 'Baratie', sea: 'East Blue', importance: 6, governmentType: 'Independent' },
    { id: ISLAND.cocoyasi, name: 'Cocoyasi Village', sea: 'East Blue', importance: 5, governmentType: 'Independent' },
    { id: ISLAND.loguetown, name: 'Loguetown', sea: 'East Blue', importance: 8, governmentType: 'Marine Outpost' },
    { id: ISLAND.reverseMountain, name: 'Reverse Mountain', sea: 'Grand Line', importance: 7, governmentType: 'Independent' },
    { id: ISLAND.whiskyPeak, name: 'Whisky Peak', sea: 'Grand Line', importance: 4, governmentType: 'Independent' },
    { id: ISLAND.littleGarden, name: 'Little Garden', sea: 'Grand Line', importance: 5, governmentType: 'Independent' },
    { id: ISLAND.drum, name: 'Drum Island', sea: 'Grand Line', importance: 6, governmentType: 'Kingdom' },
    { id: ISLAND.alabasta, name: 'Alabasta', sea: 'Grand Line', importance: 9, governmentType: 'Kingdom' },
    { id: ISLAND.jaya, name: 'Jaya', sea: 'Grand Line', importance: 5, governmentType: 'Independent' },
    { id: ISLAND.skypiea, name: 'Skypiea', sea: 'Grand Line', importance: 6, governmentType: 'Kingdom' },
    { id: ISLAND.longRing, name: 'Long Ring Long Land', sea: 'Grand Line', importance: 4, governmentType: 'Independent' },
    { id: ISLAND.water7, name: 'Water 7', sea: 'Grand Line', importance: 8, governmentType: 'Independent' },
    { id: ISLAND.enies, name: 'Enies Lobby', sea: 'Grand Line', importance: 9, governmentType: 'World Government Member' },
    { id: ISLAND.thrillerBark, name: 'Thriller Bark', sea: 'Grand Line', importance: 6, governmentType: 'Pirate Territory' },
    { id: ISLAND.sabaody, name: 'Sabaody Archipelago', sea: 'Grand Line', importance: 9, governmentType: 'World Government Member' },
    { id: ISLAND.amazonLily, name: 'Amazon Lily', sea: 'Calm Belt', importance: 7, governmentType: 'Kingdom' },
    { id: ISLAND.impelDown, name: 'Impel Down', sea: 'Calm Belt', importance: 10, governmentType: 'World Government Member' },
    { id: ISLAND.marineford, name: 'Marineford', sea: 'Grand Line', importance: 10, governmentType: 'Marine Outpost' },
    { id: ISLAND.fishmanIsland, name: 'Fish-Man Island', sea: 'Grand Line', importance: 8, governmentType: 'Kingdom' },
    { id: ISLAND.punkHazard, name: 'Punk Hazard', sea: 'New World', importance: 7, governmentType: 'Independent' },
    { id: ISLAND.dressrosa, name: 'Dressrosa', sea: 'New World', importance: 9, governmentType: 'Kingdom' },
    { id: ISLAND.zou, name: 'Zou', sea: 'New World', importance: 8, governmentType: 'Kingdom' },
    { id: ISLAND.wholeCake, name: 'Whole Cake Island', sea: 'New World', importance: 9, governmentType: 'Pirate Territory' },
    { id: ISLAND.wano, name: 'Wano Country', sea: 'New World', importance: 10, governmentType: 'Kingdom' },
    { id: ISLAND.egghead, name: 'Egghead', sea: 'New World', importance: 9, governmentType: 'Independent' },
    { id: ISLAND.raftel, name: 'Laugh Tale (Raftel)', sea: 'New World', importance: 10, governmentType: 'Hidden' },
    { id: ISLAND.ohara, name: 'Ohara', sea: 'West Blue', importance: 7, governmentType: 'Independent' },
  ];

  const canonicalDocs = canonical.map((c) => ({
    _id: c.id,
    name: c.name,
    sea: c.sea,
    population: faker.number.int({ min: 500, max: 200_000 }),
    governmentType: c.governmentType,
    importance: c.importance,
    hasLog: c.sea !== 'East Blue',
    climate: pick(CLIMATES),
    createdAt: faker.date.between({ from: '2000-01-01', to: '2024-01-01' }),
  }));

  // 25 generated islands to bulk to 55+.
  const generated = Array.from({ length: 25 }, () => ({
    _id: oid(),
    name: `${faker.location.city()} Island`,
    sea: pick(SEAS),
    population: faker.number.int({ min: 100, max: 50_000 }),
    governmentType: pick(GOV_TYPES),
    importance: faker.number.int({ min: 1, max: 6 }),
    hasLog: faker.datatype.boolean({ probability: 0.7 }),
    climate: pick(CLIMATES),
    createdAt: faker.date.between({ from: '2000-01-01', to: '2024-01-01' }),
  }));

  const all = [...canonicalDocs, ...generated];
  await db.collection('islands').insertMany(all);
  console.log(`[seed] islands: ${all.length}`);
}

// ─── devil_fruits ───────────────────────────────────────────────────

async function seedDevilFruits(db: import('mongodb').Db): Promise<void> {
  const canonical: Array<{
    id: ObjectId; name: string; type: string; user: ObjectId | null;
    desc: string; category: string; awakened: boolean;
  }> = [
    { id: DF.gomuGomu, name: 'Hito Hito no Mi, Model: Nika (Gomu Gomu no Mi)', type: 'Mythical Zoan', user: CHAR.luffy, desc: 'Grants the body the properties of rubber; awakened form embodies the Sun God Nika.', category: 'Transformation', awakened: true },
    { id: DF.meraMera, name: 'Mera Mera no Mi', type: 'Logia', user: CHAR.sabo, desc: 'Allows the user to create, control, and transform into fire.', category: 'Elemental', awakened: false },
    { id: DF.hieHie, name: 'Hie Hie no Mi', type: 'Logia', user: CHAR.aokiji, desc: 'Allows the user to create, control, and transform into ice.', category: 'Elemental', awakened: false },
    { id: DF.yamiYami, name: 'Yami Yami no Mi', type: 'Logia', user: CHAR.blackbeard, desc: 'Generates and controls darkness with absolute gravitational pull.', category: 'Elemental', awakened: false },
    { id: DF.guraGura, name: 'Gura Gura no Mi', type: 'Paramecia', user: CHAR.blackbeard, desc: 'Generates devastating shockwaves; called the strongest Paramecia.', category: 'Offensive', awakened: false },
    { id: DF.opeOpe, name: 'Ope Ope no Mi', type: 'Paramecia', user: CHAR.law, desc: 'Creates a spherical "Room" inside which the user can manipulate anything.', category: 'Spatial', awakened: true },
    { id: DF.mochiMochi, name: 'Mochi Mochi no Mi', type: 'Special Paramecia', user: CHAR.katakuri, desc: 'Grants mochi-body properties with Logia-like intangibility.', category: 'Transformation', awakened: true },
    { id: DF.toriToriPhoenix, name: 'Tori Tori no Mi, Model: Phoenix', type: 'Mythical Zoan', user: CHAR.marco, desc: 'Transforms the user into a phoenix that heals via blue regenerative flames.', category: 'Regeneration', awakened: false },
    { id: DF.sunaSuna, name: 'Suna Suna no Mi', type: 'Logia', user: CHAR.crocodile, desc: 'Allows the user to create, control, and transform into sand; absorbs moisture.', category: 'Elemental', awakened: false },
    { id: DF.pikaPika, name: 'Pika Pika no Mi', type: 'Logia', user: CHAR.kizaru, desc: 'Allows the user to create, control, and transform into light.', category: 'Elemental', awakened: false },
    { id: DF.maguMagu, name: 'Magu Magu no Mi', type: 'Logia', user: CHAR.akainu, desc: 'Allows the user to create, control, and transform into magma.', category: 'Elemental', awakened: false },
    { id: DF.hanaHana, name: 'Hana Hana no Mi', type: 'Paramecia', user: CHAR.robin, desc: 'Sprouts copies of body parts from any surface.', category: 'Reproduction', awakened: false },
    { id: DF.baraBara, name: 'Bara Bara no Mi', type: 'Paramecia', user: CHAR.buggy, desc: 'Splits the body into pieces that float independently; immune to slashing.', category: 'Defensive', awakened: false },
    { id: DF.meroMero, name: 'Mero Mero no Mi', type: 'Paramecia', user: CHAR.hancock, desc: 'Petrifies those who feel emotion (lust) toward the user.', category: 'Status', awakened: false },
    { id: DF.itoIto, name: 'Ito Ito no Mi', type: 'Paramecia', user: CHAR.doflamingo, desc: 'Generates and manipulates strings with bladelike sharpness; awakened, sews into the environment.', category: 'Offensive', awakened: true },
    { id: DF.goroGoro, name: 'Goro Goro no Mi', type: 'Logia', user: null, desc: 'Allows the user to create, control, and transform into lightning.', category: 'Elemental', awakened: false },
    { id: DF.yomiYomi, name: 'Yomi Yomi no Mi', type: 'Paramecia', user: CHAR.brook, desc: 'Returns the soul to the body after death; allows soul-based abilities.', category: 'Soul', awakened: false },
    { id: DF.hitoHito, name: 'Hito Hito no Mi', type: 'Zoan', user: CHAR.chopper, desc: 'Grants animals human intelligence and a hybrid form.', category: 'Transformation', awakened: false },
    { id: DF.uoUoSeiryu, name: 'Uo Uo no Mi, Model: Seiryu', type: 'Mythical Zoan', user: CHAR.kaido, desc: 'Transforms the user into an azure dragon.', category: 'Transformation', awakened: false },
    { id: DF.hitoHitoDaibutsu, name: 'Hito Hito no Mi, Model: Daibutsu', type: 'Mythical Zoan', user: CHAR.sengoku, desc: 'Transforms the user into a giant golden Buddha emitting shockwaves.', category: 'Transformation', awakened: false },
    { id: DF.ryuRyuPteranodon, name: 'Ryu Ryu no Mi, Model: Pteranodon', type: 'Ancient Zoan', user: CHAR.king, desc: 'Transforms the user into a pteranodon.', category: 'Transformation', awakened: false },
    { id: DF.ryuRyuBrachio, name: 'Ryu Ryu no Mi, Model: Brachiosaurus', type: 'Ancient Zoan', user: CHAR.queen, desc: 'Transforms the user into a brachiosaurus.', category: 'Transformation', awakened: false },
    { id: DF.toriToriFalcon, name: 'Tori Tori no Mi, Model: Falcon', type: 'Zoan', user: null, desc: 'Transforms the user into a falcon.', category: 'Transformation', awakened: false },
    { id: DF.inuInuOkami, name: 'Inu Inu no Mi, Model: Okami', type: 'Zoan', user: null, desc: 'Transforms the user into a wolf.', category: 'Transformation', awakened: false },
    { id: DF.mushiMushiHornet, name: 'Mushi Mushi no Mi, Model: Hornet', type: 'Zoan', user: null, desc: 'Transforms the user into a hornet.', category: 'Transformation', awakened: false },
  ];

  const canonicalDocs = canonical.map((c) => ({
    _id: c.id,
    name: c.name,
    type: c.type,
    currentUserId: c.user,
    description: c.desc,
    powerCategory: c.category,
    awakening: c.awakened,
    createdAt: faker.date.between({ from: '2000-01-01', to: '2024-01-01' }),
  }));

  // 18 generated devil fruits to reach 40+.
  const FRUIT_TYPES = ['Paramecia', 'Logia', 'Zoan', 'Mythical Zoan', 'Ancient Zoan'] as const;
  const POWER_CATEGORIES = ['Elemental', 'Transformation', 'Offensive', 'Defensive', 'Spatial', 'Status', 'Reproduction', 'Soul'] as const;
  const generated = Array.from({ length: 18 }, () => {
    const a = faker.word.adjective();
    const b = faker.word.adjective();
    return {
      _id: oid(),
      name: `${a.charAt(0).toUpperCase() + a.slice(1)} ${b.charAt(0).toUpperCase() + b.slice(1)} no Mi`,
      type: pick(FRUIT_TYPES),
      currentUserId: null as ObjectId | null,
      description: faker.lorem.sentence(),
      powerCategory: pick(POWER_CATEGORIES),
      awakening: faker.datatype.boolean({ probability: 0.1 }),
      createdAt: faker.date.between({ from: '2000-01-01', to: '2024-01-01' }),
    };
  });

  const all = [...canonicalDocs, ...generated];
  await db.collection('devil_fruits').insertMany(all);
  console.log(`[seed] devil_fruits: ${all.length}`);
}

// ─── ships ──────────────────────────────────────────────────────────

async function seedShips(db: import('mongodb').Db): Promise<void> {
  const docs = [
    { _id: SHIP.thousandSunny, name: 'Thousand Sunny', crewId: CREW.strawHat, type: 'Brig sloop', shipwright: 'Franky', status: 'active', capacity: 10 },
    { _id: SHIP.goingMerry, name: 'Going Merry', crewId: CREW.strawHat, type: 'Caravel', shipwright: 'Merry', status: 'destroyed', capacity: 6 },
    { _id: SHIP.redForce, name: 'Red Force', crewId: CREW.redHair, type: 'Galleon', shipwright: 'Unknown', status: 'active', capacity: 30 },
    { _id: SHIP.mobyDick, name: 'Moby Dick', crewId: CREW.whitebeard, type: 'Caravel-Galleon (Whale-shaped)', shipwright: 'Unknown', status: 'destroyed', capacity: 1500 },
    { _id: SHIP.saberOfXebec, name: 'Saber of Xebec', crewId: CREW.blackbeard, type: 'Galleon', shipwright: 'Unknown', status: 'active', capacity: 50 },
    { _id: SHIP.polarTang, name: 'Polar Tang', crewId: CREW.heart, type: 'Submarine', shipwright: 'Unknown', status: 'active', capacity: 21 },
    { _id: SHIP.victoriaPunk, name: 'Victoria Punk', crewId: CREW.kid, type: 'Galleon', shipwright: 'Unknown', status: 'active', capacity: 30 },
    { _id: SHIP.queenMama, name: 'Queen Mama Chanter', crewId: CREW.bigMom, type: 'Galleon (massive)', shipwright: 'Unknown', status: 'active', capacity: 1000 },
    { _id: SHIP.oroJackson, name: 'Oro Jackson', crewId: CREW.roger, type: 'Caravel', shipwright: 'Tom', status: 'retired', capacity: 12 },
  ];
  await db.collection('ships').insertMany(docs);
  console.log(`[seed] ships: ${docs.length}`);
}

// ─── crews ──────────────────────────────────────────────────────────

async function seedCrews(db: import('mongodb').Db): Promise<void> {
  const docs = [
    { _id: CREW.strawHat, name: 'Straw Hat Pirates', captainId: CHAR.luffy, shipId: SHIP.thousandSunny, bountyTotal: Long.fromString('8816001000'), territory: 'Worldwide (free)', alignment: 'pirate', formed: new Date('2022-04-01'), createdAt: new Date('2024-01-01') },
    { _id: CREW.redHair, name: 'Red Hair Pirates', captainId: CHAR.shanks, shipId: SHIP.redForce, bountyTotal: Long.fromString('4048900000'), territory: 'New World', alignment: 'pirate', formed: new Date('2010-01-01'), createdAt: new Date('2024-01-01') },
    { _id: CREW.whitebeard, name: 'Whitebeard Pirates', captainId: CHAR.whitebeard, shipId: SHIP.mobyDick, bountyTotal: Long.fromString('5046000000'), territory: 'Former New World (disbanded)', alignment: 'pirate', formed: new Date('1980-01-01'), createdAt: new Date('2024-01-01') },
    { _id: CREW.blackbeard, name: 'Blackbeard Pirates', captainId: CHAR.blackbeard, shipId: SHIP.saberOfXebec, bountyTotal: Long.fromString('5996000000'), territory: 'New World (Hachinosu)', alignment: 'pirate', formed: new Date('2020-01-01'), createdAt: new Date('2024-01-01') },
    { _id: CREW.heart, name: 'Heart Pirates', captainId: CHAR.law, shipId: SHIP.polarTang, bountyTotal: Long.fromString('3000000000'), territory: 'New World', alignment: 'pirate', formed: new Date('2020-01-01'), createdAt: new Date('2024-01-01') },
    { _id: CREW.kid, name: 'Kid Pirates', captainId: CHAR.kid, shipId: SHIP.victoriaPunk, bountyTotal: Long.fromString('3000000000'), territory: 'New World', alignment: 'pirate', formed: new Date('2021-01-01'), createdAt: new Date('2024-01-01') },
    { _id: CREW.bigMom, name: 'Big Mom Pirates', captainId: CHAR.bigMom, shipId: SHIP.queenMama, bountyTotal: Long.fromString('6488000000'), territory: 'New World (Totto Land)', alignment: 'pirate', formed: new Date('1990-01-01'), createdAt: new Date('2024-01-01') },
    { _id: CREW.beast, name: 'Beasts Pirates', captainId: CHAR.kaido, shipId: null, bountyTotal: Long.fromString('7000000000'), territory: 'Wano (former)', alignment: 'pirate', formed: new Date('1995-01-01'), createdAt: new Date('2024-01-01') },
    { _id: CREW.donquixote, name: 'Donquixote Pirates', captainId: CHAR.doflamingo, shipId: null, bountyTotal: Long.fromString('340000000'), territory: 'Dressrosa (disbanded)', alignment: 'pirate', formed: new Date('1995-01-01'), createdAt: new Date('2024-01-01') },
    { _id: CREW.roger, name: 'Roger Pirates', captainId: CHAR.roger, shipId: SHIP.oroJackson, bountyTotal: Long.fromString('5564800000'), territory: 'Grand Line (disbanded)', alignment: 'pirate', formed: new Date('1970-01-01'), createdAt: new Date('2024-01-01') },
    { _id: CREW.kuja, name: 'Kuja Pirates', captainId: CHAR.hancock, shipId: null, bountyTotal: Long.fromString('80000000'), territory: 'Amazon Lily', alignment: 'pirate', formed: new Date('2010-01-01'), createdAt: new Date('2024-01-01') },
    { _id: CREW.buggy, name: 'Buggy Pirates (Cross Guild)', captainId: CHAR.buggy, shipId: null, bountyTotal: Long.fromString('3189000000'), territory: 'Various', alignment: 'pirate', formed: new Date('2005-01-01'), createdAt: new Date('2024-01-01') },
  ];
  await db.collection('crews').insertMany(docs);
  console.log(`[seed] crews: ${docs.length}`);
}

// ─── characters ─────────────────────────────────────────────────────

async function seedCharacters(db: import('mongodb').Db): Promise<void> {
  // Canonical roster with rich cross-refs.
  const canonical: Array<{
    id: ObjectId; name: string; crewId: ObjectId | null; factionId?: ObjectId | null;
    role: string; bounty: number | bigint; devilFruitId: ObjectId | null;
    islandOfOriginId: ObjectId; status: typeof STATUSES[number]; age: number;
    hakiTypes: string[]; affiliations: string[];
  }> = [
    // Straw Hat Pirates
    { id: CHAR.luffy, name: 'Monkey D. Luffy', crewId: CREW.strawHat, role: 'Captain', bounty: 3_000_000_000, devilFruitId: DF.gomuGomu, islandOfOriginId: ISLAND.fooshaVillage, status: 'alive', age: 19, hakiTypes: ['Observation', 'Armament', 'Conqueror'], affiliations: ['Straw Hat Grand Fleet'] },
    { id: CHAR.zoro, name: 'Roronoa Zoro', crewId: CREW.strawHat, role: 'First Mate / Swordsman', bounty: 1_111_000_000, devilFruitId: null, islandOfOriginId: ISLAND.shellsTown, status: 'alive', age: 21, hakiTypes: ['Observation', 'Armament', 'Conqueror'], affiliations: [] },
    { id: CHAR.nami, name: 'Nami', crewId: CREW.strawHat, role: 'Navigator', bounty: 366_000_000, devilFruitId: null, islandOfOriginId: ISLAND.cocoyasi, status: 'alive', age: 20, hakiTypes: [], affiliations: [] },
    { id: CHAR.usopp, name: 'Usopp', crewId: CREW.strawHat, role: 'Sniper', bounty: 500_000_000, devilFruitId: null, islandOfOriginId: ISLAND.syrupVillage, status: 'alive', age: 19, hakiTypes: ['Observation'], affiliations: ['Sogeking persona'] },
    { id: CHAR.sanji, name: 'Vinsmoke Sanji', crewId: CREW.strawHat, role: 'Cook', bounty: 1_032_000_000, devilFruitId: null, islandOfOriginId: ISLAND.baratie, status: 'alive', age: 21, hakiTypes: ['Observation', 'Armament'], affiliations: ['Vinsmoke Family', 'Germa 66'] },
    { id: CHAR.chopper, name: 'Tony Tony Chopper', crewId: CREW.strawHat, role: 'Doctor', bounty: 1_000, devilFruitId: DF.hitoHito, islandOfOriginId: ISLAND.drum, status: 'alive', age: 17, hakiTypes: [], affiliations: [] },
    { id: CHAR.robin, name: 'Nico Robin', crewId: CREW.strawHat, role: 'Archaeologist', bounty: 930_000_000, devilFruitId: DF.hanaHana, islandOfOriginId: ISLAND.ohara, status: 'alive', age: 30, hakiTypes: [], affiliations: ['Revolutionary Army (former)'] },
    { id: CHAR.franky, name: 'Franky (Cutty Flam)', crewId: CREW.strawHat, role: 'Shipwright', bounty: 394_000_000, devilFruitId: null, islandOfOriginId: ISLAND.water7, status: 'alive', age: 36, hakiTypes: [], affiliations: ['Galley-La Company (former)'] },
    { id: CHAR.brook, name: 'Brook', crewId: CREW.strawHat, role: 'Musician', bounty: 383_000_000, devilFruitId: DF.yomiYomi, islandOfOriginId: ISLAND.thrillerBark, status: 'alive', age: 90, hakiTypes: [], affiliations: ['Rumbar Pirates (former)'] },
    { id: CHAR.jinbe, name: 'Jinbe', crewId: CREW.strawHat, role: 'Helmsman', bounty: 1_100_000_000, devilFruitId: null, islandOfOriginId: ISLAND.fishmanIsland, status: 'alive', age: 46, hakiTypes: ['Armament'], affiliations: ['Sun Pirates (former)', 'Seven Warlords (former)'] },
    // Red Hair Pirates
    { id: CHAR.shanks, name: 'Red-Haired Shanks', crewId: CREW.redHair, role: 'Captain / Yonko', bounty: 4_048_900_000, devilFruitId: null, islandOfOriginId: ISLAND.loguetown, status: 'alive', age: 39, hakiTypes: ['Observation', 'Armament', 'Conqueror'], affiliations: ['Roger Pirates (former)', 'Yonko'] },
    { id: CHAR.benn, name: 'Benn Beckman', crewId: CREW.redHair, role: 'First Mate', bounty: 2_000_000_000, devilFruitId: null, islandOfOriginId: ISLAND.loguetown, status: 'alive', age: 50, hakiTypes: ['Observation', 'Armament'], affiliations: [] },
    { id: CHAR.luckyRoux, name: 'Lucky Roux', crewId: CREW.redHair, role: 'Officer', bounty: 1_080_000_000, devilFruitId: null, islandOfOriginId: ISLAND.loguetown, status: 'alive', age: 39, hakiTypes: [], affiliations: [] },
    { id: CHAR.yasopp, name: 'Yasopp', crewId: CREW.redHair, role: 'Sniper', bounty: 1_500_000_000, devilFruitId: null, islandOfOriginId: ISLAND.syrupVillage, status: 'alive', age: 47, hakiTypes: ['Observation'], affiliations: [] },
    // Whitebeard Pirates
    { id: CHAR.whitebeard, name: 'Edward Newgate (Whitebeard)', crewId: CREW.whitebeard, role: 'Captain / Former Yonko', bounty: 5_046_000_000, devilFruitId: null, islandOfOriginId: ISLAND.sabaody, status: 'deceased', age: 72, hakiTypes: ['Observation', 'Armament', 'Conqueror'], affiliations: ['Former Yonko', 'Rocks Pirates (former)'] },
    { id: CHAR.marco, name: 'Marco the Phoenix', crewId: CREW.whitebeard, role: 'First Division Commander', bounty: 1_374_000_000, devilFruitId: DF.toriToriPhoenix, islandOfOriginId: ISLAND.sabaody, status: 'alive', age: 45, hakiTypes: ['Observation', 'Armament'], affiliations: [] },
    { id: CHAR.ace, name: 'Portgas D. Ace', crewId: CREW.whitebeard, role: 'Second Division Commander', bounty: 550_000_000, devilFruitId: null, islandOfOriginId: ISLAND.fooshaVillage, status: 'deceased', age: 20, hakiTypes: ['Observation', 'Armament', 'Conqueror'], affiliations: ['Spade Pirates (former)'] },
    { id: CHAR.jozu, name: 'Jozu', crewId: CREW.whitebeard, role: 'Third Division Commander', bounty: 685_000_000, devilFruitId: null, islandOfOriginId: ISLAND.sabaody, status: 'alive', age: 44, hakiTypes: ['Armament'], affiliations: [] },
    { id: CHAR.vista, name: 'Flower Sword Vista', crewId: CREW.whitebeard, role: 'Fifth Division Commander', bounty: 410_000_000, devilFruitId: null, islandOfOriginId: ISLAND.sabaody, status: 'alive', age: 47, hakiTypes: ['Armament'], affiliations: [] },
    // Blackbeard Pirates
    { id: CHAR.blackbeard, name: 'Marshall D. Teach (Blackbeard)', crewId: CREW.blackbeard, role: 'Captain / Yonko', bounty: 3_996_000_000, devilFruitId: DF.yamiYami, islandOfOriginId: ISLAND.jaya, status: 'alive', age: 40, hakiTypes: ['Armament'], affiliations: ['Whitebeard Pirates (former)', 'Yonko'] },
    { id: CHAR.burgess, name: 'Jesus Burgess', crewId: CREW.blackbeard, role: 'First Ship Captain', bounty: 200_000_000, devilFruitId: null, islandOfOriginId: ISLAND.jaya, status: 'alive', age: 36, hakiTypes: ['Armament'], affiliations: [] },
    { id: CHAR.shiryu, name: 'Shiryu of the Rain', crewId: CREW.blackbeard, role: 'Second Ship Captain', bounty: null as unknown as number, devilFruitId: null, islandOfOriginId: ISLAND.impelDown, status: 'alive', age: 47, hakiTypes: ['Armament'], affiliations: ['Impel Down (former Head Jailer)'] },
    { id: CHAR.vanAugur, name: 'Van Augur', crewId: CREW.blackbeard, role: 'Third Ship Captain', bounty: 64_000_000, devilFruitId: null, islandOfOriginId: ISLAND.jaya, status: 'alive', age: 36, hakiTypes: ['Observation'], affiliations: [] },
    // Heart Pirates
    { id: CHAR.law, name: 'Trafalgar D. Water Law', crewId: CREW.heart, role: 'Captain', bounty: 3_000_000_000, devilFruitId: DF.opeOpe, islandOfOriginId: ISLAND.dressrosa, status: 'alive', age: 26, hakiTypes: ['Observation', 'Armament'], affiliations: ['Donquixote Pirates (former)', 'Worst Generation'] },
    { id: CHAR.bepo, name: 'Bepo', crewId: CREW.heart, role: 'Navigator', bounty: 500, devilFruitId: null, islandOfOriginId: ISLAND.zou, status: 'alive', age: 27, hakiTypes: [], affiliations: ['Mink Tribe'] },
    { id: CHAR.penguin, name: 'Penguin', crewId: CREW.heart, role: 'Crew Member', bounty: 1_000_000, devilFruitId: null, islandOfOriginId: ISLAND.sabaody, status: 'alive', age: 28, hakiTypes: [], affiliations: [] },
    // Kid Pirates
    { id: CHAR.kid, name: 'Eustass "Captain" Kid', crewId: CREW.kid, role: 'Captain', bounty: 3_000_000_000, devilFruitId: null, islandOfOriginId: ISLAND.sabaody, status: 'alive', age: 23, hakiTypes: ['Armament', 'Conqueror'], affiliations: ['Worst Generation'] },
    { id: CHAR.killer, name: 'Killer', crewId: CREW.kid, role: 'First Mate', bounty: 200_000_000, devilFruitId: null, islandOfOriginId: ISLAND.sabaody, status: 'alive', age: 24, hakiTypes: ['Armament'], affiliations: [] },
    { id: CHAR.heat, name: 'Heat', crewId: CREW.kid, role: 'Crew Member', bounty: 73_000_000, devilFruitId: null, islandOfOriginId: ISLAND.sabaody, status: 'alive', age: 25, hakiTypes: [], affiliations: [] },
    // Big Mom Pirates
    { id: CHAR.bigMom, name: 'Charlotte Linlin (Big Mom)', crewId: CREW.bigMom, role: 'Captain / Former Yonko', bounty: 4_388_000_000, devilFruitId: null, islandOfOriginId: ISLAND.wholeCake, status: 'alive', age: 68, hakiTypes: ['Observation', 'Armament', 'Conqueror'], affiliations: ['Former Yonko', 'Rocks Pirates (former)'] },
    { id: CHAR.katakuri, name: 'Charlotte Katakuri', crewId: CREW.bigMom, role: 'Sweet Commander', bounty: 1_057_000_000, devilFruitId: DF.mochiMochi, islandOfOriginId: ISLAND.wholeCake, status: 'alive', age: 48, hakiTypes: ['Observation', 'Armament', 'Conqueror'], affiliations: [] },
    { id: CHAR.smoothie, name: 'Charlotte Smoothie', crewId: CREW.bigMom, role: 'Sweet Commander', bounty: 932_000_000, devilFruitId: null, islandOfOriginId: ISLAND.wholeCake, status: 'alive', age: 35, hakiTypes: ['Armament'], affiliations: [] },
    // Beasts Pirates
    { id: CHAR.kaido, name: 'Kaido of the Beasts', crewId: CREW.beast, role: 'Captain / Former Yonko', bounty: 4_611_100_000, devilFruitId: DF.uoUoSeiryu, islandOfOriginId: ISLAND.wano, status: 'imprisoned', age: 59, hakiTypes: ['Observation', 'Armament', 'Conqueror'], affiliations: ['Former Yonko', 'Rocks Pirates (former)'] },
    { id: CHAR.king, name: 'King the Wildfire', crewId: CREW.beast, role: 'All-Star', bounty: 1_390_000_000, devilFruitId: DF.ryuRyuPteranodon, islandOfOriginId: ISLAND.punkHazard, status: 'alive', age: 47, hakiTypes: ['Armament'], affiliations: ['Lunarian Tribe'] },
    { id: CHAR.queen, name: 'Queen the Plague', crewId: CREW.beast, role: 'All-Star', bounty: 1_320_000_000, devilFruitId: DF.ryuRyuBrachio, islandOfOriginId: ISLAND.punkHazard, status: 'alive', age: 53, hakiTypes: ['Armament'], affiliations: ['MADS (former)'] },
    // Donquixote
    { id: CHAR.doflamingo, name: 'Donquixote Doflamingo', crewId: CREW.donquixote, role: 'Captain / Former Warlord', bounty: 340_000_000, devilFruitId: DF.itoIto, islandOfOriginId: ISLAND.marineford, status: 'imprisoned', age: 41, hakiTypes: ['Observation', 'Armament', 'Conqueror'], affiliations: ['Seven Warlords (former)', 'Celestial Dragons (former)'] },
    { id: CHAR.trebol, name: 'Trebol', crewId: CREW.donquixote, role: 'Elite Officer', bounty: null as unknown as number, devilFruitId: null, islandOfOriginId: ISLAND.dressrosa, status: 'imprisoned', age: 64, hakiTypes: ['Armament'], affiliations: [] },
    // Roger Pirates
    { id: CHAR.roger, name: 'Gol D. Roger', crewId: CREW.roger, role: 'Pirate King (Captain)', bounty: 5_564_800_000, devilFruitId: null, islandOfOriginId: ISLAND.loguetown, status: 'deceased', age: 53, hakiTypes: ['Observation', 'Armament', 'Conqueror'], affiliations: ['Former Pirate King'] },
    { id: CHAR.rayleigh, name: 'Silvers Rayleigh', crewId: CREW.roger, role: 'First Mate (former) — Dark King', bounty: null as unknown as number, devilFruitId: null, islandOfOriginId: ISLAND.shellsTown, status: 'alive', age: 78, hakiTypes: ['Observation', 'Armament', 'Conqueror'], affiliations: ['Roger Pirates (disbanded)'] },
    { id: CHAR.oden, name: 'Kozuki Oden', crewId: CREW.roger, role: 'Sword instructor / Daimyo of Kuri', bounty: null as unknown as number, devilFruitId: null, islandOfOriginId: ISLAND.wano, status: 'deceased', age: 39, hakiTypes: ['Observation', 'Armament', 'Conqueror'], affiliations: ['Whitebeard Pirates (former)', 'Kozuki Clan'] },
    // Marines / WG
    { id: CHAR.garp, name: 'Monkey D. Garp', crewId: null, factionId: FACTION.marines, role: 'Vice Admiral (retired)', bounty: 0, devilFruitId: null, islandOfOriginId: ISLAND.fooshaVillage, status: 'alive', age: 78, hakiTypes: ['Observation', 'Armament', 'Conqueror'], affiliations: ['Marines (retired)'] },
    { id: CHAR.sengoku, name: 'Sengoku the Buddha', crewId: null, factionId: FACTION.marines, role: 'Former Fleet Admiral', bounty: 0, devilFruitId: DF.hitoHitoDaibutsu, islandOfOriginId: ISLAND.marineford, status: 'alive', age: 79, hakiTypes: ['Armament'], affiliations: ['Marines (retired)'] },
    { id: CHAR.akainu, name: 'Sakazuki (Akainu)', crewId: null, factionId: FACTION.marines, role: 'Fleet Admiral', bounty: 0, devilFruitId: DF.maguMagu, islandOfOriginId: ISLAND.marineford, status: 'alive', age: 57, hakiTypes: ['Armament', 'Observation'], affiliations: ['Marines'] },
    { id: CHAR.aokiji, name: 'Kuzan (Aokiji)', crewId: CREW.blackbeard, factionId: FACTION.marines, role: 'Former Admiral', bounty: null as unknown as number, devilFruitId: DF.hieHie, islandOfOriginId: ISLAND.marineford, status: 'alive', age: 51, hakiTypes: ['Armament', 'Observation'], affiliations: ['Marines (former)', 'Blackbeard Pirates'] },
    { id: CHAR.kizaru, name: 'Borsalino (Kizaru)', crewId: null, factionId: FACTION.marines, role: 'Admiral', bounty: 0, devilFruitId: DF.pikaPika, islandOfOriginId: ISLAND.marineford, status: 'alive', age: 59, hakiTypes: ['Armament', 'Observation'], affiliations: ['Marines'] },
    { id: CHAR.fujitora, name: 'Issho (Fujitora)', crewId: null, factionId: FACTION.marines, role: 'Admiral', bounty: 0, devilFruitId: null, islandOfOriginId: ISLAND.dressrosa, status: 'alive', age: 56, hakiTypes: ['Armament', 'Observation'], affiliations: ['Marines'] },
    { id: CHAR.smoker, name: 'Smoker the White Hunter', crewId: null, factionId: FACTION.marines, role: 'Vice Admiral', bounty: 0, devilFruitId: null, islandOfOriginId: ISLAND.loguetown, status: 'alive', age: 36, hakiTypes: [], affiliations: ['Marines'] },
    { id: CHAR.tashigi, name: 'Tashigi', crewId: null, factionId: FACTION.marines, role: 'Captain', bounty: 0, devilFruitId: null, islandOfOriginId: ISLAND.loguetown, status: 'alive', age: 23, hakiTypes: [], affiliations: ['Marines'] },
    { id: CHAR.coby, name: 'Koby', crewId: null, factionId: FACTION.marines, role: 'Captain (SWORD)', bounty: 0, devilFruitId: null, islandOfOriginId: ISLAND.shellsTown, status: 'alive', age: 18, hakiTypes: ['Observation'], affiliations: ['Marines', 'SWORD'] },
    { id: CHAR.helmeppo, name: 'Helmeppo', crewId: null, factionId: FACTION.marines, role: 'Lieutenant', bounty: 0, devilFruitId: null, islandOfOriginId: ISLAND.shellsTown, status: 'alive', age: 18, hakiTypes: [], affiliations: ['Marines'] },
    // Revolutionary Army
    { id: CHAR.dragon, name: 'Monkey D. Dragon', crewId: null, factionId: FACTION.revolutionary, role: 'Supreme Commander', bounty: 0, devilFruitId: null, islandOfOriginId: ISLAND.fooshaVillage, status: 'alive', age: 55, hakiTypes: ['Conqueror'], affiliations: ['Revolutionary Army'] },
    { id: CHAR.sabo, name: 'Sabo', crewId: null, factionId: FACTION.revolutionary, role: 'Chief of Staff', bounty: 602_000_000, devilFruitId: DF.meraMera, islandOfOriginId: ISLAND.fooshaVillage, status: 'alive', age: 22, hakiTypes: ['Armament', 'Conqueror'], affiliations: ['Revolutionary Army', 'Goa Kingdom (former)'] },
    // Warlords & misc
    { id: CHAR.crocodile, name: 'Sir Crocodile', crewId: CREW.buggy, role: 'Co-Leader (Cross Guild)', bounty: 1_965_000_000, devilFruitId: DF.sunaSuna, islandOfOriginId: ISLAND.alabasta, status: 'alive', age: 46, hakiTypes: ['Observation'], affiliations: ['Seven Warlords (former)', 'Cross Guild'] },
    { id: CHAR.mihawk, name: 'Dracule Mihawk', crewId: CREW.buggy, role: 'Co-Leader (Cross Guild)', bounty: 3_590_000_000, devilFruitId: null, islandOfOriginId: ISLAND.thrillerBark, status: 'alive', age: 43, hakiTypes: ['Observation', 'Armament'], affiliations: ['Seven Warlords (former)', 'Cross Guild', 'Worlds Strongest Swordsman'] },
    { id: CHAR.hancock, name: 'Boa Hancock', crewId: CREW.kuja, role: 'Captain / Empress', bounty: 1_659_000_000, devilFruitId: DF.meroMero, islandOfOriginId: ISLAND.amazonLily, status: 'alive', age: 31, hakiTypes: ['Observation', 'Armament', 'Conqueror'], affiliations: ['Seven Warlords (former)'] },
    { id: CHAR.buggy, name: 'Buggy the Clown', crewId: CREW.buggy, role: 'Captain / Yonko (figurehead)', bounty: 3_189_000_000, devilFruitId: DF.baraBara, islandOfOriginId: ISLAND.loguetown, status: 'alive', age: 39, hakiTypes: [], affiliations: ['Roger Pirates (former)', 'Seven Warlords (former)', 'Yonko (Cross Guild figurehead)'] },
  ];

  const canonicalDocs = canonical.map((c) => ({
    _id: c.id,
    name: c.name,
    crewId: c.crewId,
    factionId: c.factionId ?? null,
    role: c.role,
    // Some characters have no bounty (marines, deceased, unknown) — null is intentional.
    bounty: typeof c.bounty === 'number' && c.bounty > 0 ? Long.fromString(String(c.bounty)) : (c.bounty === 0 ? null : null),
    devilFruitId: c.devilFruitId,
    islandOfOriginId: c.islandOfOriginId,
    status: c.status,
    age: c.age,
    hakiTypes: c.hakiTypes,
    affiliations: c.affiliations,
    firstAppearanceArc: null, // back-filled after arcs are seeded; left null for now
    createdAt: faker.date.between({ from: '2010-01-01', to: '2024-01-01' }),
  }));

  // 160 generated supporting characters distributed across crews + factions.
  const islandsArray = Object.values(ISLAND);
  const crewsArray = Object.values(CREW);
  const factionsArray = [FACTION.marines, FACTION.cipherPol, null, null];
  const generated = Array.from({ length: 160 }, () => {
    const isPirate = faker.datatype.boolean({ probability: 0.55 });
    const crewId = isPirate ? pick(crewsArray) : null;
    const factionId = isPirate ? null : pick(factionsArray);
    return {
      _id: oid(),
      name: faker.person.fullName(),
      crewId,
      factionId,
      role: pick(ROLES),
      bounty: isPirate && faker.datatype.boolean({ probability: 0.7 })
        ? Long.fromString(String(faker.number.int({ min: 1_000_000, max: 800_000_000 })))
        : null,
      devilFruitId: maybe(oid(), 0.08) ? null : null, // most don't have one
      islandOfOriginId: pick(islandsArray),
      status: pick(STATUSES),
      age: faker.number.int({ min: 15, max: 75 }),
      hakiTypes: faker.helpers.arrayElements(HAKI_TYPES as readonly string[], { min: 0, max: 2 }),
      affiliations: faker.helpers.maybe(() => [pick(ALIGNMENTS)], { probability: 0.3 }) ?? [],
      firstAppearanceArc: null,
      createdAt: faker.date.between({ from: '2010-01-01', to: '2024-01-01' }),
    };
  });

  const all = [...canonicalDocs, ...generated];
  await db.collection('characters').insertMany(all);
  console.log(`[seed] characters: ${all.length}`);
}

// ─── arcs ───────────────────────────────────────────────────────────

async function seedArcs(db: import('mongodb').Db): Promise<ObjectId[]> {
  const arcs: Array<{ name: string; saga: string; islandId: ObjectId; villainId: ObjectId | null; episodeCount: number }> = [
    { name: 'Romance Dawn', saga: 'East Blue', islandId: ISLAND.fooshaVillage, villainId: null, episodeCount: 3 },
    { name: 'Orange Town', saga: 'East Blue', islandId: ISLAND.orangeTown, villainId: CHAR.buggy, episodeCount: 5 },
    { name: 'Syrup Village', saga: 'East Blue', islandId: ISLAND.syrupVillage, villainId: null, episodeCount: 9 },
    { name: 'Baratie', saga: 'East Blue', islandId: ISLAND.baratie, villainId: null, episodeCount: 12 },
    { name: 'Arlong Park', saga: 'East Blue', islandId: ISLAND.cocoyasi, villainId: null, episodeCount: 14 },
    { name: 'Loguetown', saga: 'East Blue', islandId: ISLAND.loguetown, villainId: null, episodeCount: 5 },
    { name: 'Reverse Mountain', saga: 'Alabasta', islandId: ISLAND.reverseMountain, villainId: null, episodeCount: 2 },
    { name: 'Whisky Peak', saga: 'Alabasta', islandId: ISLAND.whiskyPeak, villainId: null, episodeCount: 4 },
    { name: 'Little Garden', saga: 'Alabasta', islandId: ISLAND.littleGarden, villainId: null, episodeCount: 8 },
    { name: 'Drum Island', saga: 'Alabasta', islandId: ISLAND.drum, villainId: null, episodeCount: 11 },
    { name: 'Alabasta', saga: 'Alabasta', islandId: ISLAND.alabasta, villainId: CHAR.crocodile, episodeCount: 38 },
    { name: 'Jaya', saga: 'Sky Island', islandId: ISLAND.jaya, villainId: CHAR.blackbeard, episodeCount: 9 },
    { name: 'Skypiea', saga: 'Sky Island', islandId: ISLAND.skypiea, villainId: null, episodeCount: 36 },
    { name: 'Long Ring Long Land', saga: 'Water 7', islandId: ISLAND.longRing, villainId: null, episodeCount: 12 },
    { name: 'Water 7', saga: 'Water 7', islandId: ISLAND.water7, villainId: null, episodeCount: 28 },
    { name: 'Enies Lobby', saga: 'Water 7', islandId: ISLAND.enies, villainId: null, episodeCount: 36 },
    { name: 'Thriller Bark', saga: 'Thriller Bark', islandId: ISLAND.thrillerBark, villainId: null, episodeCount: 45 },
    { name: 'Sabaody Archipelago', saga: 'Summit War', islandId: ISLAND.sabaody, villainId: null, episodeCount: 17 },
    { name: 'Amazon Lily', saga: 'Summit War', islandId: ISLAND.amazonLily, villainId: null, episodeCount: 8 },
    { name: 'Impel Down', saga: 'Summit War', islandId: ISLAND.impelDown, villainId: null, episodeCount: 23 },
    { name: 'Marineford', saga: 'Summit War', islandId: ISLAND.marineford, villainId: CHAR.akainu, episodeCount: 32 },
    { name: 'Post-War', saga: 'Summit War', islandId: ISLAND.marineford, villainId: null, episodeCount: 11 },
    { name: 'Return to Sabaody', saga: 'Fish-Man Island', islandId: ISLAND.sabaody, villainId: null, episodeCount: 6 },
    { name: 'Fish-Man Island', saga: 'Fish-Man Island', islandId: ISLAND.fishmanIsland, villainId: null, episodeCount: 51 },
    { name: 'Punk Hazard', saga: 'Dressrosa', islandId: ISLAND.punkHazard, villainId: null, episodeCount: 47 },
    { name: 'Dressrosa', saga: 'Dressrosa', islandId: ISLAND.dressrosa, villainId: CHAR.doflamingo, episodeCount: 118 },
    { name: 'Zou', saga: 'Whole Cake Island', islandId: ISLAND.zou, villainId: null, episodeCount: 24 },
    { name: 'Whole Cake Island', saga: 'Whole Cake Island', islandId: ISLAND.wholeCake, villainId: CHAR.bigMom, episodeCount: 95 },
    { name: 'Reverie', saga: 'Wano Country', islandId: ISLAND.alabasta, villainId: null, episodeCount: 10 },
    { name: 'Wano Country', saga: 'Wano Country', islandId: ISLAND.wano, villainId: CHAR.kaido, episodeCount: 195 },
    { name: 'Egghead', saga: 'Final Saga', islandId: ISLAND.egghead, villainId: null, episodeCount: 60 },
  ];

  const docs = arcs.map((a, i) => ({
    _id: oid(),
    name: a.name,
    saga: a.saga,
    islandId: a.islandId,
    mainVillainId: a.villainId,
    episodeCount: a.episodeCount,
    chronologyOrder: i + 1,
    status: i < arcs.length - 1 ? 'completed' : 'ongoing',
    createdAt: faker.date.between({ from: '1999-10-20', to: '2024-01-01' }),
  }));

  await db.collection('arcs').insertMany(docs);
  console.log(`[seed] arcs: ${docs.length}`);
  return docs.map((d) => d._id);
}

// ─── battles ────────────────────────────────────────────────────────

async function seedBattles(db: import('mongodb').Db, arcIds: ObjectId[]): Promise<void> {
  // Canonical major battles for the relationship-graph and "investigate"
  // demos.
  const named: Array<{ name: string; participants: ObjectId[]; winners: ObjectId[]; losers: ObjectId[]; islandId: ObjectId; arcIdx: number }> = [
    { name: 'Luffy vs Buggy', participants: [CHAR.luffy, CHAR.buggy], winners: [CHAR.luffy], losers: [CHAR.buggy], islandId: ISLAND.orangeTown, arcIdx: 1 },
    { name: 'Luffy vs Arlong', participants: [CHAR.luffy, CHAR.zoro, CHAR.sanji, CHAR.usopp], winners: [CHAR.luffy], losers: [], islandId: ISLAND.cocoyasi, arcIdx: 4 },
    { name: 'Luffy vs Crocodile', participants: [CHAR.luffy, CHAR.crocodile, CHAR.robin], winners: [CHAR.luffy], losers: [CHAR.crocodile], islandId: ISLAND.alabasta, arcIdx: 10 },
    { name: 'Luffy vs Lucci', participants: [CHAR.luffy], winners: [CHAR.luffy], losers: [], islandId: ISLAND.enies, arcIdx: 15 },
    { name: 'Marineford War', participants: [CHAR.luffy, CHAR.ace, CHAR.whitebeard, CHAR.marco, CHAR.akainu, CHAR.aokiji, CHAR.kizaru, CHAR.sengoku, CHAR.garp, CHAR.blackbeard, CHAR.crocodile, CHAR.hancock, CHAR.mihawk, CHAR.doflamingo, CHAR.law, CHAR.buggy, CHAR.jinbe], winners: [CHAR.akainu, CHAR.blackbeard], losers: [CHAR.ace, CHAR.whitebeard], islandId: ISLAND.marineford, arcIdx: 20 },
    { name: 'Luffy vs Doflamingo', participants: [CHAR.luffy, CHAR.doflamingo, CHAR.law], winners: [CHAR.luffy], losers: [CHAR.doflamingo], islandId: ISLAND.dressrosa, arcIdx: 25 },
    { name: 'Luffy vs Katakuri', participants: [CHAR.luffy, CHAR.katakuri], winners: [CHAR.luffy], losers: [CHAR.katakuri], islandId: ISLAND.wholeCake, arcIdx: 27 },
    { name: 'Onigashima Raid', participants: [CHAR.luffy, CHAR.zoro, CHAR.sanji, CHAR.nami, CHAR.usopp, CHAR.chopper, CHAR.robin, CHAR.franky, CHAR.brook, CHAR.jinbe, CHAR.law, CHAR.kid, CHAR.killer, CHAR.kaido, CHAR.king, CHAR.queen, CHAR.bigMom], winners: [CHAR.luffy, CHAR.law, CHAR.kid], losers: [CHAR.kaido, CHAR.bigMom, CHAR.king, CHAR.queen], islandId: ISLAND.wano, arcIdx: 29 },
    { name: 'Roger vs Whitebeard (Edd War)', participants: [CHAR.roger, CHAR.whitebeard, CHAR.rayleigh], winners: [], losers: [], islandId: ISLAND.raftel, arcIdx: 0 },
    { name: "Ace's Capture", participants: [CHAR.ace, CHAR.blackbeard], winners: [CHAR.blackbeard], losers: [CHAR.ace], islandId: ISLAND.jaya, arcIdx: 11 },
  ];

  const namedDocs = named.map((n) => ({
    _id: oid(),
    name: n.name,
    participants: n.participants,
    winnerIds: n.winners,
    loserIds: n.losers,
    locationId: n.islandId,
    arcId: arcIds[n.arcIdx]!,
    date: faker.date.between({ from: '2010-01-01', to: '2024-01-01' }),
    intensity: faker.number.int({ min: 6, max: 10 }),
  }));

  // 95 generated lower-stakes battles spread across arcs.
  const charsArr = ALL_CANONICAL_CHARS;
  const islandsArr = Object.values(ISLAND);
  const generated = Array.from({ length: 95 }, () => {
    const participants = pickN(charsArr, faker.number.int({ min: 2, max: 5 }));
    const winnerCount = faker.number.int({ min: 1, max: Math.max(1, Math.floor(participants.length / 2)) });
    const winners = participants.slice(0, winnerCount);
    const losers = participants.slice(winnerCount);
    return {
      _id: oid(),
      name: `Skirmish at ${faker.location.city()}`,
      participants,
      winnerIds: winners,
      loserIds: losers,
      locationId: pick(islandsArr),
      arcId: pick(arcIds),
      date: faker.date.between({ from: '2010-01-01', to: '2024-01-01' }),
      intensity: faker.number.int({ min: 1, max: 8 }),
    };
  });

  const all = [...namedDocs, ...generated];
  await db.collection('battles').insertMany(all);
  console.log(`[seed] battles: ${all.length}`);
}

// ─── bounties ───────────────────────────────────────────────────────

async function seedBounties(db: import('mongodb').Db, arcIds: ObjectId[]): Promise<void> {
  // For each canonical character with a current bounty, generate 5–8
  // history entries showing the bounty growing over the chronology. Then
  // pad with random history entries for generated characters to reach
  // 1000+ total docs.

  const REASONS = [
    'Defeated a Marine Vice Admiral',
    'Survived Marineford',
    'Destroyed a World Government facility',
    'Defeated a Yonko commander',
    'Liberated a kingdom from a Warlord',
    'Conquered an island',
    'Successful jailbreak from Impel Down',
    'Confirmed alliance with Revolutionary Army',
    'Plundered a marine convoy',
    'Initial bounty assessment',
    'Sank three Marine warships',
    'Defeated a Sweet Commander',
    'Confirmed Conqueror\'s Haki',
    'Bounty re-evaluation after Reverie',
    'Defeated an Admiral and escaped',
  ];

  const allBounties: Array<{
    _id: ObjectId; characterId: ObjectId; previousBounty: Long | null;
    newBounty: Long; reason: string; arcId: ObjectId; updatedAt: Date;
  }> = [];

  // Bounty progression for canonical Straw Hats + key characters with
  // canonical bounty trajectories.
  const trajectories: Array<{ charId: ObjectId; values: number[] }> = [
    { charId: CHAR.luffy, values: [30_000_000, 100_000_000, 300_000_000, 400_000_000, 500_000_000, 1_500_000_000, 3_000_000_000] },
    { charId: CHAR.zoro, values: [60_000_000, 120_000_000, 320_000_000, 320_000_000, 1_111_000_000] },
    { charId: CHAR.nami, values: [16_000_000, 16_000_000, 66_000_000, 366_000_000] },
    { charId: CHAR.usopp, values: [30_000_000, 30_000_000, 200_000_000, 500_000_000] },
    { charId: CHAR.sanji, values: [77_000_000, 77_000_000, 177_000_000, 330_000_000, 1_032_000_000] },
    { charId: CHAR.chopper, values: [50, 100, 1000] },
    { charId: CHAR.robin, values: [79_000_000, 80_000_000, 130_000_000, 930_000_000] },
    { charId: CHAR.franky, values: [44_000_000, 44_000_000, 94_000_000, 394_000_000] },
    { charId: CHAR.brook, values: [33_000_000, 33_000_000, 83_000_000, 383_000_000] },
    { charId: CHAR.jinbe, values: [76_000_000, 250_000_000, 400_000_000, 438_000_000, 1_100_000_000] },
    { charId: CHAR.law, values: [200_000_000, 440_000_000, 500_000_000, 3_000_000_000] },
    { charId: CHAR.kid, values: [315_000_000, 470_000_000, 3_000_000_000] },
    { charId: CHAR.ace, values: [550_000_000] },
    { charId: CHAR.blackbeard, values: [2_247_600_000, 3_996_000_000] },
    { charId: CHAR.shanks, values: [4_048_900_000] },
    { charId: CHAR.bigMom, values: [4_388_000_000] },
    { charId: CHAR.kaido, values: [4_611_100_000] },
    { charId: CHAR.doflamingo, values: [340_000_000] },
    { charId: CHAR.crocodile, values: [81_000_000, 1_965_000_000] },
    { charId: CHAR.hancock, values: [80_000_000, 1_659_000_000] },
    { charId: CHAR.mihawk, values: [3_590_000_000] },
    { charId: CHAR.buggy, values: [15_000_000, 3_189_000_000] },
    { charId: CHAR.sabo, values: [602_000_000] },
    { charId: CHAR.marco, values: [1_374_000_000] },
    { charId: CHAR.katakuri, values: [1_057_000_000] },
    { charId: CHAR.king, values: [1_390_000_000] },
    { charId: CHAR.queen, values: [1_320_000_000] },
    { charId: CHAR.killer, values: [200_000_000] },
    { charId: CHAR.roger, values: [5_564_800_000] },
    { charId: CHAR.whitebeard, values: [5_046_000_000] },
  ];

  for (const t of trajectories) {
    let previous: Long | null = null;
    for (let i = 0; i < t.values.length; i++) {
      const v = t.values[i]!;
      const newB = Long.fromString(String(v));
      allBounties.push({
        _id: oid(),
        characterId: t.charId,
        previousBounty: previous,
        newBounty: newB,
        reason: i === 0 ? 'Initial bounty assessment' : pick(REASONS),
        arcId: arcIds[Math.min(i * 4 + 1, arcIds.length - 1)]!,
        updatedAt: faker.date.between({ from: '2010-01-01', to: '2024-01-01' }),
      });
      previous = newB;
    }
  }

  // Pad to >1000 with random history entries for generated characters.
  // We don't track the actual generated character IDs (we'd need to thread
  // them through — keep the script simple), so we draw from the canonical
  // pool for cross-ref richness.
  const pad = 1000 - allBounties.length;
  for (let i = 0; i < pad; i++) {
    const charId = pick(ALL_CANONICAL_CHARS);
    const prev = faker.number.int({ min: 1_000_000, max: 500_000_000 });
    const next = prev + faker.number.int({ min: 1_000_000, max: 500_000_000 });
    allBounties.push({
      _id: oid(),
      characterId: charId,
      previousBounty: Long.fromString(String(prev)),
      newBounty: Long.fromString(String(next)),
      reason: pick(REASONS),
      arcId: pick(arcIds),
      updatedAt: faker.date.between({ from: '2010-01-01', to: '2024-01-01' }),
    });
  }

  await db.collection('bounties').insertMany(allBounties);
  console.log(`[seed] bounties: ${allBounties.length}`);
}

main().catch((err) => {
  console.error('[seed] failed:', err);
  process.exit(1);
});
