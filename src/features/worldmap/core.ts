import { BLOCK, CELLS, CONTINENT_NAMES, HOPS, NOT_WAYS, ONE_WAY, blockRect, cellRect, layOut, pairKey, type Point } from './board'

// The World Map (Play › World Map, an optional module): every zone in play as a block, every zone line
// and translocator hop as a line, and every druid and wizard port (and the two port potions) on the
// zone it lands in. What is in play, which zone leads to which and where a port lands are read from the
// game's own files, so a patch that opens a zone or moves a port shows here without a new build:
//   Resources\ZoneNames.txt   id^name^flag^…          a zone is in play when its flag is not 0
//   maps\<short>[_1.._3].txt  P x, y, z, r, g, b, size, label    a label "to_<Zone_Name>" marks a zone line
//   spells_us.txt             field 3 the zone a teleport lands in; its effects (SPA 83, 88, 104, then 146) the spot
// A map's x and y are a /loc's two numbers negated and swapped: /loc is north-south first.
// Where a block sits is laid out by hand (board.ts). The Translocator NPCs are not in any file the game
// ships: their spots and routes are from eqlwiki, the player's log and the map labels (2026-12-08).

/** Zone id → the client's short name (its file names). Classic ids; Legends' own are 28, 99, 900 and 902. */
export const ZONE_SHORT: Readonly<Record<number, string>> = {
  1: 'qeynos',
  2: 'qeynos2',
  3: 'qrg',
  4: 'qeytoqrg',
  5: 'highpass',
  6: 'highkeep',
  8: 'freportn',
  9: 'freportw',
  10: 'freporte',
  11: 'runnyeye',
  12: 'qey2hh1',
  13: 'northkarana',
  14: 'southkarana',
  15: 'eastkarana',
  16: 'beholder',
  17: 'blackburrow',
  18: 'paw',
  19: 'rivervale',
  20: 'kithicor',
  21: 'commons',
  22: 'ecommons',
  23: 'erudnint',
  24: 'erudnext',
  25: 'nektulos',
  27: 'lavastorm',
  28: 'nektropos',
  29: 'halas',
  30: 'everfrost',
  31: 'soldunga',
  32: 'soldungb',
  33: 'misty',
  34: 'nro',
  35: 'sro',
  36: 'befallen',
  37: 'oasis',
  38: 'tox',
  39: 'hole',
  40: 'neriaka',
  41: 'neriakb',
  42: 'neriakc',
  44: 'najena',
  45: 'qcat',
  46: 'innothule',
  47: 'feerrott',
  48: 'cazicthule',
  49: 'oggok',
  50: 'rathemtn',
  51: 'lakerathe',
  52: 'grobb',
  54: 'gfaydark',
  55: 'akanon',
  56: 'steamfont',
  57: 'lfaydark',
  58: 'crushbone',
  59: 'mistmoore',
  60: 'kaladima',
  61: 'felwithea',
  62: 'felwitheb',
  63: 'unrest',
  64: 'kedge',
  65: 'guktop',
  66: 'gukbottom',
  67: 'kaladimb',
  68: 'butcher',
  69: 'oot',
  70: 'cauldron',
  71: 'airplane',
  72: 'fearplane',
  73: 'permafrost',
  74: 'kerraridge',
  75: 'paineel',
  76: 'hateplane',
  78: 'fieldofbone',
  79: 'warslikswood',
  80: 'soltemple',
  81: 'droga',
  82: 'cabwest',
  83: 'swampofnohope',
  84: 'firiona',
  85: 'lakeofillomen',
  86: 'dreadlands',
  87: 'burningwood',
  88: 'kaesora',
  89: 'sebilis',
  90: 'citymist',
  91: 'skyfire',
  92: 'frontiermtns',
  93: 'overthere',
  94: 'emeraldjungle',
  95: 'trakanon',
  96: 'timorous',
  97: 'kurn',
  98: 'erudsxing',
  99: 'newsebexp',
  100: 'stonebrunt',
  101: 'warrens',
  102: 'karnor',
  103: 'chardok',
  104: 'dalnir',
  105: 'charasis',
  106: 'cabeast',
  107: 'nurga',
  108: 'veeshan',
  109: 'veksar',
  900: 'lakenerius',
  902: 'nektrunder'
}

/** In play by the zone list, with no map and no zone line to place it by (2026-12-08): the Rujarkian Hills. A second id of a zone on the board (888, Permafrost Keep) is told by its name. */
const NO_PLACE: ReadonlySet<number> = new Set([901])

/** Every short name whose map the page's main side reads. */
export const MAP_ZONES: readonly string[] = Object.values(ZONE_SHORT)

/** What a zone-line label calls a zone, where it is not the zone's name in the zone list. */
const ALIAS: Readonly<Record<string, string>> = {
  qeynosaquaductsystem: 'qcat',
  feerott: 'feerrott',
  toxulliaforest: 'tox',
  eastcabilis: 'cabeast',
  westerncabilis: 'cabwest',
  westcabilis: 'cabwest',
  castlenektropos: 'nektropos',
  neriakcommons: 'neriakb',
  northerndesertofro: 'nro',
  southerndesertofro: 'sro',
  lakeofillomen: 'lakeofillomen',
  swampofnohope: 'swampofnohope',
  warslikswoods: 'warslikswood',
  fieldofbone: 'fieldofbone',
  skyfiremountains: 'skyfire',
  greaterfaydark: 'gfaydark',
  howlingstones: 'charasis',
  timorousdeep: 'timorous',
  frontiermountains: 'frontiermtns',
  butcherblockmountains: 'butcher',
  butcherblock: 'butcher',
  steamfontmountains: 'steamfont',
  lesserfaydark: 'lfaydark',
  nagafenslair: 'soldungb',
  soluseseye: 'soldunga',
  soluseksseye: 'soldunga',
  soluseye: 'soldunga',
  westcommonlands: 'commons',
  oasisofmarr: 'oasis',
  rathemountains: 'rathemtn',
  lavastormmountains: 'lavastorm',
  stonebruntmountains: 'stonebrunt',
  eastkarana: 'eastkarana',
  kerraridge: 'kerraridge',
  qeynos: 'qeynos',
  freeport: 'freporte',
  firionavie: 'firiona',
  erudin: 'erudnext',
  ruinsofoldpaineel: 'hole',
  liberatedcitadelofrunnyeye: 'runnyeye'
}

export type Continent = 'antonica' | 'faydwer' | 'odus' | 'kunark' | 'seas'
export type BlockKind = 'outdoor' | 'sea' | 'city' | 'dungeon' | 'plane'
export type PortClass = 'druid' | 'wizard' | 'potion'

/** The open zones of each continent: the rest are a city, a plane or a dungeon entered from one of them. */
const OUTDOORS: Readonly<Record<Continent, readonly string[]>> = {
  antonica: [
    'qeynos',
    'qeynos2',
    'qeytoqrg',
    'qrg',
    'qey2hh1',
    'northkarana',
    'southkarana',
    'eastkarana',
    'beholder',
    'highpass',
    'kithicor',
    'rivervale',
    'misty',
    'commons',
    'ecommons',
    'freportw',
    'freportn',
    'freporte',
    'nektulos',
    'lavastorm',
    'lakenerius',
    'nro',
    'oasis',
    'sro',
    'innothule',
    'feerrott',
    'rathemtn',
    'lakerathe',
    'everfrost',
    'halas'
  ],
  faydwer: ['butcher', 'gfaydark', 'lfaydark', 'steamfont', 'cauldron'],
  odus: ['tox', 'erudnext', 'paineel', 'kerraridge', 'stonebrunt'],
  kunark: [
    'fieldofbone',
    'warslikswood',
    'swampofnohope',
    'firiona',
    'lakeofillomen',
    'dreadlands',
    'burningwood',
    'skyfire',
    'frontiermtns',
    'overthere',
    'emeraldjungle',
    'trakanon',
    'cabeast',
    'cabwest'
  ],
  seas: ['oot', 'erudsxing', 'timorous']
}
const CONTINENT_OF = new Map(Object.entries(OUTDOORS).flatMap(([c, zs]) => zs.map((z) => [z, c as Continent] as const)))
const CITIES = new Set(['neriaka', 'neriakb', 'neriakc', 'grobb', 'oggok', 'akanon', 'kaladima', 'kaladimb', 'felwithea', 'felwitheb', 'erudnint', 'highkeep'])
const PLANES = new Set(['airplane', 'fearplane', 'hateplane'])
/** A name too long for its block. */
const BLOCK_NAMES: Readonly<Record<string, string>> = { runnyeye: 'Citadel of Runnyeye' }

const kindOf = (z: string): BlockKind => (CONTINENT_OF.get(z) === 'seas' ? 'sea' : CONTINENT_OF.has(z) ? 'outdoor' : CITIES.has(z) ? 'city' : PLANES.has(z) ? 'plane' : 'dungeon')

export interface MapBlock {
  /** The zone's short name. */
  id: string
  /** Its name on the block, and whole. */
  name: string
  full: string
  kind: BlockKind
  /** The continent it is on, or is entered from. */
  cont: Continent
  x: number
  y: number
  w: number
  h: number
}

export interface MapLine {
  a: string
  b: string
  /** A zone line walked across, or a translocator's hop. */
  kind: 'walk' | 'tl'
  /** Not on Legends' own map labels. */
  unsure: boolean
  pts: Point[]
}

/** The end of a way too far to draw: a tag beside `zone` naming the zone it leads to. */
export interface MapTag {
  zone: string
  to: string
  toName: string
  x: number
  y: number
  w: number
  h: number
  pts: Point[]
}

export interface Translocator {
  id: string
  /** "Translocator Fithop"; "Translocator" alone while its name has not been seen in Legends. */
  name: string
  /** The name without its title; '' for one not seen. */
  short: string
  zone: string
  zoneName: string
  /** Where it stands, as /loc gives it. */
  loc: Point
  to: { id: string; name: string; land: Point | null; unsure: boolean }[]
  /** How its spot is known. */
  by: string
  seen: boolean
  note: string
}

export interface PortSpell {
  /** What to look for: the spell, or the potion that casts it. */
  name: string
  spell: string
  /** Its family in a word: Ring, Circle, Gate… */
  short: string
  /** The level its class learns it at; 0 for a potion. */
  level: number
  who: string
  mana: number
  /** A character of the player's has cast it, by their logs. */
  cast: boolean
}

/** The ports of one class that land at one spot of a zone. */
export interface MapPort {
  zone: string
  zoneName: string
  cont: Continent
  cls: PortClass
  loc: Point
  spells: PortSpell[]
}

export interface WorldMapData {
  w: number
  h: number
  blocks: MapBlock[]
  lines: MapLine[]
  tags: MapTag[]
  /** The continents' names, where each is written. */
  names: { name: string; x: number; y: number }[]
  npcs: Translocator[]
  ports: MapPort[]
  /** Where each zone's lines lead. */
  exits: Record<string, { id: string; name: string }[]>
  /** One-way portals out of a dungeon: listed, not drawn. */
  oneWay: { a: string; b: string; name: string }[]
  /** Zones the game's list has in play that have no block yet (a patch opened them). */
  unplaced: string[]
  /** Lines that could not be drawn cleanly; none as the board stands. */
  problems: string[]
}

/** What the map is made from: the zone list's text, each zone's map files' text joined (by short name), and the spell file's. */
export interface WorldFiles {
  zoneNames: string
  maps: Readonly<Record<string, string>>
  spells: string
}

/** A name reduced for matching a label to a zone: bracketed notes, "the", spacing and punctuation dropped. */
function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\(.*?\)/g, '')
    .trim()
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]/g, '')
}

const clean = (name: string) => name.replace(/^The /, '')

/** The zone list: each id's name, and whether it is in play. */
export function parseZoneNames(text: string): Map<number, { name: string; live: boolean }> {
  const out = new Map<number, { name: string; live: boolean }>()
  for (const line of text.split('\n')) {
    const c = line.replace(/\r$/, '').split('^')
    if (c.length >= 4 && /^\d+$/.test(c[0])) out.set(Number(c[0]), { name: c[1], live: c[2] !== '0' })
  }
  return out
}

interface Label {
  x: number
  y: number
  text: string
}

/** A map file's labels: "P x, y, z, r, g, b, size, text". */
function parseLabels(text: string): Label[] {
  const out: Label[] = []
  for (const raw of text.split('\n')) {
    const row = raw.trim()
    if (!row.startsWith('P ')) continue
    const v = row.slice(2).split(',')
    const x = Number(v[0])
    const y = Number(v[1])
    if (v.length < 8 || !Number.isFinite(x) || !Number.isFinite(y)) continue
    out.push({
      x,
      y,
      text: v
        .slice(7)
        .map((p) => p.trim())
        .join(',')
        .trim()
    })
  }
  return out
}

interface Exit {
  to: string
  x: number
  y: number
  label: string
}

/** The zones a zone-line label names: "to_West_Karana", "portal_to_Erudin_Palace", "to_Butcherblock/Freeport (boat_or_translocator)". */
function labelTargets(label: string, byName: ReadonlyMap<string, string>): string[] {
  const m = /^(?:portal_|translocator_)?(?:back_)?to_(.*)/.exec(label)
  if (!m) return []
  const out: string[] = []
  for (const part of m[1].replace(/\(.*?\)/g, '').split(/\/|_or_/)) {
    const k = norm(part)
    const t = ALIAS[k] ?? byName.get(k)
    if (t) out.push(t)
  }
  return out
}

/** The Translocator NPCs. A spot is the game's own map label for the zone named (it sits on the NPC), or the fixed /loc where no label has it. */
interface NpcDef {
  id: string
  name: string
  zone: string
  /** The zone whose label in this zone's map marks the NPC. */
  label?: string
  /** Its /loc: read elsewhere, or the label's as of 2026-12-08 for when the map lacks it. */
  loc: Point
  to: string[]
  by: string
  seen: boolean
  note: string
}
const WIKI = 'eqlwiki’s NPC page'
const LABEL = 'the game’s own map label, which sits on the NPC'
const UNNAMED = 'Its name has not been seen in Legends yet.'
const NPCS: readonly NpcDef[] = [
  { id: 'fithop', name: 'Translocator Fithop', zone: 'butcher', loc: [1350, 3264], to: ['oot'], by: WIKI, seen: true, note: '' },
  { id: 'narrik', name: 'Translocator Narrik', zone: 'oot', loc: [264, -9202], to: ['freporte', 'butcher'], by: WIKI, seen: true, note: '' },
  { id: 'setikan', name: 'Translocator Setikan', zone: 'freporte', loc: [-25, -1032], to: ['oot', 'qeynos'], by: WIKI, seen: true, note: '' },
  {
    id: 'sedina',
    name: 'Translocator Sedina',
    zone: 'qeynos',
    label: 'erudsxing',
    loc: [11, 221],
    to: ['erudsxing', 'freporte'],
    by: LABEL,
    seen: true,
    note: 'Named on eqlwiki’s Translocators page.'
  },
  { id: 'jempar', name: 'Translocator Jempar', zone: 'erudsxing', label: 'erudnext', loc: [-1773, 666], to: ['erudnext', 'qeynos'], by: LABEL, seen: true, note: '' },
  { id: 'eniela', name: 'Translocator Eniela', zone: 'erudnext', label: 'erudsxing', loc: [107, -354], to: ['erudsxing'], by: LABEL, seen: true, note: '' },
  {
    id: 'timse',
    name: 'Translocator',
    zone: 'timorous',
    label: 'butcher',
    loc: [-4543, -3257],
    to: ['butcher', 'fieldofbone'],
    by: LABEL,
    seen: false,
    note: `${UNNAMED} Live calls this one Translocator Deela.`
  },
  {
    id: 'timnw',
    name: 'Translocator',
    zone: 'timorous',
    label: 'oasis',
    loc: [5853, 3631],
    to: ['oasis', 'fieldofbone', 'overthere'],
    by: LABEL,
    seen: false,
    note: `${UNNAMED} Live calls this one Translocator Jorbin.`
  },
  {
    id: 'fob',
    name: 'Translocator',
    zone: 'fieldofbone',
    label: 'timorous',
    loc: [2271, 1746],
    to: ['timorous'],
    by: LABEL,
    seen: false,
    note: `${UNNAMED} Only Legends has one here.`
  },
  {
    id: 'ot',
    name: 'Translocator',
    zone: 'overthere',
    label: 'timorous',
    loc: [3449, 2732],
    to: ['timorous'],
    by: 'the game’s old boat dock label',
    seen: false,
    note: `${UNNAMED} Live calls this one Translocator Breya.`
  },
  {
    id: 'gethia',
    name: 'Translocator',
    zone: 'butcher',
    loc: [855, 3167],
    to: ['timorous'],
    by: 'Brewall’s map of Live; no Legends source yet',
    seen: false,
    note: `${UNNAMED} Live calls this one Translocator Gethia. Timorous Deep sets you down beside this spot.`
  },
  {
    id: 'tradil',
    name: 'Translocator',
    zone: 'oasis',
    loc: [882, -813],
    to: ['timorous'],
    by: 'where the translocator spell “Portal to South Ro” lands; the NPC stands near it',
    seen: false,
    note: `${UNNAMED} Oasis’s map has no label for it.`
  }
]

/** The translocators' own spells ("Portal to Butcher"…): where each sets you down. */
const TRANSLOCATOR_SPELLS = { from: 2279, to: 2292 } as const
/** The potions that cast a port, by the spell: the item is what the player looks for. */
const POTIONS: Readonly<Record<number, string>> = { 1264: 'Potion of the Frost', 1265: 'Potion of the Swamp' }
/** The spell file's fields read here (spells.ts has the rest): the teleport's zone, mana, target type, and the druid's and wizard's levels. */
const F = { id: 0, name: 1, zone: 3, mana: 14, target: 30, druid: 41, wizard: 47 } as const
/** A class learns no port above this in the file's Legends levels; 255 is "cannot cast". */
const PORT_LEVEL_MAX = 60
/** The effects that move the caster: Teleport, Gate to a spot, Translocate; SPA 146 carries the second number of the spot. */
const TELEPORTS = new Set([83, 88, 104])
const SPOT = new Set([83, 88, 104, 146])
const EFFECT_LIST = /^\d+\|-?\d+\|/
/** Who a port takes, by the spell file's target type. */
const WHO: Readonly<Record<number, string>> = { 6: 'Self', 5: 'One player', 3: 'Group', 41: 'Group' }
/** Two landings of one class within this many units are one spot. */
const SPOT_GRID = 80

/** A row's effects as [spa, base], from its effect list (the row's last field, or the first that looks like one). */
function effectsOf(cells: readonly string[]): [number, number][] {
  const last = cells[cells.length - 1]
  const field = EFFECT_LIST.test(last) ? last : cells.find((c, i) => i > F.wizard + 4 && EFFECT_LIST.test(c))
  if (!field) return []
  const out: [number, number][] = []
  for (const part of field.split('$')) {
    const e = part.split('|')
    if (e.length >= 3) out.push([Number(e[1]) || 0, Number(e[2]) || 0])
  }
  return out
}

/** A port's family in a word, from its name. */
function family(name: string): string {
  if (name.startsWith('Ring of')) return 'Ring'
  if (name.startsWith('Circle of')) return 'Circle'
  if (name.startsWith('Zephyr')) return 'Zephyr'
  if (name.startsWith('Succor')) return 'Succor'
  if (name.startsWith('Wind of')) return 'Wind'
  if (name.endsWith(' Gate')) return 'Gate'
  if (name.endsWith(' Portal')) return 'Portal'
  if (name.startsWith('Translocate')) return 'Translocate'
  if (name.startsWith('Evacuate')) return 'Evacuate'
  if (name.endsWith('Relocation')) return 'Relocation'
  return 'Alter Plane'
}

interface SpellRow {
  id: number
  name: string
  zone: string
  druid: number
  wizard: number
  target: number
  mana: number
  /** The spot it lands at, as /loc gives it; null when the row has no spot. */
  loc: Point | null
}

/** Every row of the spell file that moves the caster to one of these zones. */
function teleportRows(spells: string, zones: ReadonlySet<string>): SpellRow[] {
  const out: SpellRow[] = []
  for (const raw of spells.split('\n')) {
    if (raw.charCodeAt(0) === 35) continue
    // Most rows name no zone: only those that name one of ours are read whole.
    const head = raw.split('^', F.zone + 1)
    if (head.length <= F.zone || !zones.has(head[F.zone])) continue
    const cells = raw.replace(/\r$/, '').split('^')
    if (cells.length < 80) continue
    const effects = effectsOf(cells)
    if (!effects.some(([spa]) => TELEPORTS.has(spa))) continue
    const spot = effects.filter(([spa]) => SPOT.has(spa)).map(([, base]) => base)
    out.push({
      id: Number(cells[F.id]),
      name: cells[F.name],
      zone: cells[F.zone],
      druid: Number(cells[F.druid]),
      wizard: Number(cells[F.wizard]),
      target: Number(cells[F.target]),
      mana: Number(cells[F.mana]) || 0,
      loc: spot.length >= 2 ? [spot[0], spot[1]] : null
    })
  }
  return out
}

/** The world as the page draws it, with no port marked as cast (`withCasts` does that for a character). */
export function buildWorldMap(files: WorldFiles): WorldMapData {
  const names = parseZoneNames(files.zoneNames)
  const zones = new Map<string, { name: string; live: boolean }>()
  for (const [id, short] of Object.entries(ZONE_SHORT)) zones.set(short, names.get(Number(id)) ?? { name: short, live: false })
  const nameOf = (z: string) => clean(zones.get(z)?.name ?? z)
  const byName = new Map([...zones].map(([short, z]) => [norm(z.name), short]))

  // Each zone's labelled ways out.
  const exits = new Map<string, Exit[]>()
  for (const short of zones.keys()) {
    const list: Exit[] = []
    for (const l of parseLabels(files.maps[short] ?? '')) for (const to of labelTargets(l.text, byName)) if (to !== short) list.push({ to, x: l.x, y: l.y, label: l.text })
    exits.set(short, list)
  }

  // On the board: every zone in play that has a block. With no zone list read, nothing is.
  const onBoard = Object.keys(CELLS).filter((z) => zones.get(z)?.live)
  const on = new Set(onBoard)
  const known = new Set(Object.keys(ZONE_SHORT).map(Number))
  const placed = new Set(onBoard.map(nameOf))
  const unplaced = [
    ...[...zones].filter(([short, z]) => z.live && !(short in CELLS)).map(([, z]) => clean(z.name)),
    ...[...names].filter(([id, z]) => z.live && !known.has(id) && !NO_PLACE.has(id)).map(([, z]) => clean(z.name))
  ].filter((name, i, all) => !placed.has(name) && all.indexOf(name) === i)

  // The labelled ways between two zones on the board, each pair once. Timorous Deep's are its translocators' (HOPS).
  const skip = new Set([...NOT_WAYS, ...ONE_WAY].map(([a, b]) => pairKey(a, b)))
  const seen = new Set<string>()
  const ways: [string, string][] = []
  for (const a of onBoard)
    for (const e of exits.get(a) ?? []) {
      const k = pairKey(a, e.to)
      if (!on.has(e.to) || seen.has(k) || skip.has(k) || a === 'timorous' || e.to === 'timorous') continue
      seen.add(k)
      ways.push([a, e.to])
    }
  const laid = layOut(onBoard, ways)

  // Everything is shifted so the board starts at a margin.
  const MARGIN = { x: 40, y: 34 }
  const rects = onBoard.map(blockRect)
  const xs = [...laid.lines.flatMap((l) => l.pts.map((p) => p[0])), ...rects.flatMap((r) => [r[0], r[2]])]
  const ys = [...laid.lines.flatMap((l) => l.pts.map((p) => p[1])), ...rects.flatMap((r) => [r[1], r[3]])]
  const x0 = xs.length ? Math.min(...xs) : 0
  const y0 = ys.length ? Math.min(...ys) : 0
  const sx = (x: number) => Math.round((x - x0 + MARGIN.x) * 10) / 10
  const sy = (y: number) => Math.round((y - y0 + MARGIN.y) * 10) / 10
  const shift = (pts: readonly Point[]): Point[] => pts.map(([x, y]) => [sx(x), sy(y)])

  /** The continent a zone hangs off: its own, or the one it is walked into from. */
  const rootContinent = (z: string): Continent => {
    const been = new Set([z])
    let frontier = [z]
    while (frontier.length) {
      const next: string[] = []
      for (const a of frontier) {
        const c = CONTINENT_OF.get(a)
        if (c && c !== 'seas') return c
        for (const l of laid.lines) {
          if (l.kind !== 'walk' || (l.a !== a && l.b !== a)) continue
          const o = l.a === a ? l.b : l.a
          if (!been.has(o)) {
            been.add(o)
            next.push(o)
          }
        }
      }
      frontier = next
    }
    return CONTINENT_OF.get(z) ?? 'seas'
  }

  const blocks: MapBlock[] = onBoard.map((z) => {
    const r = blockRect(z)
    return { id: z, name: BLOCK_NAMES[z] ?? nameOf(z), full: nameOf(z), kind: kindOf(z), cont: rootContinent(z), x: sx(r[0]), y: sy(r[1]), w: r[2] - r[0], h: r[3] - r[1] }
  })
  const contOf = new Map(blocks.map((b) => [b.id, b.cont]))
  const lines: MapLine[] = laid.lines.map((l) => ({ a: l.a, b: l.b, kind: l.kind, unsure: l.unsure, pts: shift(l.pts) }))
  const tags: MapTag[] = laid.tags.map((t) => {
    const r = cellRect(t.cell)
    return { zone: t.zone, to: t.to, toName: nameOf(t.to), x: sx(r[0]), y: sy(r[1]), w: BLOCK.w, h: BLOCK.h, pts: shift(t.pts) }
  })

  const rows = teleportRows(files.spells, on)

  // Where each translocator's spell sets you down. "Portal to South Ro" lands on Oasis's dock.
  const landing = new Map<string, Point[]>()
  for (const r of rows) {
    if (r.id < TRANSLOCATOR_SPELLS.from || r.id > TRANSLOCATOR_SPELLS.to || !r.loc) continue
    const zone = r.zone === 'sro' ? 'oasis' : r.zone
    landing.set(zone, [...(landing.get(zone) ?? []), r.loc])
  }
  const unsure = new Set(HOPS.filter((h) => h.unsure).map((h) => pairKey(h.a, h.b)))
  const stands = NPCS.filter((n) => on.has(n.zone)).map((n) => {
    // The label that names a translocator first, where a zone has two for one place.
    const marks = (exits.get(n.zone) ?? []).filter((e) => e.to === n.label).sort((a, b) => Number(!/translocator/i.test(a.label)) - Number(!/translocator/i.test(b.label)))
    const loc: Point = n.label && marks.length ? [Math.round(-marks[0].y), Math.round(-marks[0].x)] : n.loc
    return { ...n, loc }
  })
  /** Where `n` sets you down in `d`: of Timorous Deep's two landings, the one beside the translocator that sends you back. */
  const arrival = (n: NpcDef, d: string): Point | null => {
    const locs = landing.get(d) ?? []
    if (d !== 'timorous') return locs[0] ?? null
    const back = stands.filter((m) => m.zone === d && m.to.includes(n.zone))
    if (back.length !== 1 || !locs.length) return null
    const far = (l: Point) => (l[0] - back[0].loc[0]) ** 2 + (l[1] - back[0].loc[1]) ** 2
    return locs.reduce((m, l) => (far(l) < far(m) ? l : m))
  }
  const npcs: Translocator[] = stands.map((n) => ({
    id: n.id,
    name: n.name,
    short: n.name.replace('Translocator', '').trim(),
    zone: n.zone,
    zoneName: nameOf(n.zone),
    loc: n.loc,
    to: n.to.filter((d) => on.has(d)).map((d) => ({ id: d, name: nameOf(d), land: arrival(n, d), unsure: unsure.has(pairKey(n.zone, d)) })),
    by: n.by,
    seen: n.seen,
    note: n.note
  }))

  // Ports: every spell that lands in a zone on the board, for a druid or a wizard, and the two potions.
  const ports = new Map<string, MapPort>()
  for (const r of rows) {
    if (!r.loc) continue
    const potion = POTIONS[r.id]
    const cls: PortClass | null = potion ? 'potion' : r.druid <= PORT_LEVEL_MAX ? 'druid' : r.wizard <= PORT_LEVEL_MAX ? 'wizard' : null
    if (!cls) continue
    const level = cls === 'potion' ? 0 : cls === 'druid' ? r.druid : r.wizard
    const k = `${r.zone}|${cls}|${Math.round(r.loc[1] / SPOT_GRID)}|${Math.round(r.loc[0] / SPOT_GRID)}`
    let p = ports.get(k)
    if (!p) ports.set(k, (p = { zone: r.zone, zoneName: nameOf(r.zone), cont: contOf.get(r.zone) ?? 'seas', cls, loc: r.loc, spells: [] }))
    p.spells.push({ name: potion ?? r.name, spell: r.name, short: potion ?? family(r.name), level, who: WHO[r.target] ?? 'Self', mana: r.mana, cast: false })
  }
  const sorted = [...ports.values()].sort((a, b) => (a.zoneName < b.zoneName ? -1 : a.zoneName > b.zoneName ? 1 : a.cls < b.cls ? -1 : a.cls > b.cls ? 1 : 0))
  for (const p of sorted) p.spells.sort((a, b) => a.level - b.level)

  const leads = new Map<string, string[]>()
  for (const l of lines) {
    leads.set(l.a, [...(leads.get(l.a) ?? []), l.b])
    leads.set(l.b, [...(leads.get(l.b) ?? []), l.a])
  }
  const exitsOut: WorldMapData['exits'] = {}
  for (const z of onBoard) exitsOut[z] = [...new Set(leads.get(z) ?? [])].map((t) => ({ id: t, name: nameOf(t) }))

  const right = xs.length ? Math.max(...xs) : 0
  const bottom = ys.length ? Math.max(...ys) : 0
  return {
    w: Math.round(right - x0 + 2 * MARGIN.x),
    h: Math.round(bottom - y0 + 2 * MARGIN.y),
    blocks,
    lines,
    tags,
    names: Object.entries(CONTINENT_NAMES).map(([name, at]) => ({ name, x: sx(cellRect([at[0], at[1]])[0]), y: sy(cellRect([at[0], at[1]])[1]) })),
    npcs,
    ports: sorted,
    exits: exitsOut,
    oneWay: ONE_WAY.filter(([a, b]) => on.has(a) && on.has(b)).map(([a, b]) => ({ a, b, name: nameOf(b) })),
    unplaced,
    problems: laid.problems
  }
}

/** A cast's name without its rank: "Ring of Karana II" is Ring of Karana. */
const unranked = (name: string) => name.replace(/ [IVXLC]+$/, '')

/** The map with every port a character has cast marked, by the names their log gave (ranked or not). */
export function withCasts(map: WorldMapData, cast: Iterable<string>): WorldMapData {
  const names = new Set<string>()
  for (const n of cast) {
    names.add(n)
    names.add(unranked(n))
  }
  if (!names.size) return map
  return { ...map, ports: map.ports.map((p) => ({ ...p, spells: p.spells.map((s) => (names.has(s.spell) ? { ...s, cast: true } : s)) })) }
}

/** The zones a block's lines lead to, the selected zone's translocators and ports: the page's questions of the data. */
export const portsIn = (map: WorldMapData, zone: string, cls?: PortClass): MapPort[] => map.ports.filter((p) => p.zone === zone && (!cls || p.cls === cls))
export const npcsIn = (map: WorldMapData, zone: string): Translocator[] => map.npcs.filter((n) => n.zone === zone)

/** A line as an SVG path, its corners rounded. */
export function pathOf(points: readonly Point[], r = 9): string {
  let d = `M${points[0][0]} ${points[0][1]}`
  for (let i = 1; i < points.length - 1; i++) {
    const [px, py] = points[i - 1]
    const [cx, cy] = points[i]
    const [nx, ny] = points[i + 1]
    if ((cx - px) * (ny - cy) === (cy - py) * (nx - cx)) {
      d += `L${cx} ${cy}`
      continue
    }
    const l1 = Math.hypot(cx - px, cy - py)
    const l2 = Math.hypot(nx - cx, ny - cy)
    const rr = Math.min(r, l1 / 2, l2 / 2)
    d += `L${(cx - ((cx - px) / l1) * rr).toFixed(1)} ${(cy - ((cy - py) / l1) * rr).toFixed(1)}Q${cx} ${cy} ${(cx + ((nx - cx) / l2) * rr).toFixed(1)} ${(cy + ((ny - cy) / l2) * rr).toFixed(1)}`
  }
  const e = points[points.length - 1]
  return `${d}L${e[0]} ${e[1]}`
}
