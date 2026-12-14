// The upgrade finder (Gear › Upgrade finder; merges are on the Motes page): for each worn slot, the catalog items this character could wear there, scored
// with the player's own stat weights against what they wear now.

import { itemKey, mergeLevel, parseStatsBlock, scaledStats, type InvItem, type ItemStats } from './inventory'
import type { CatalogItem } from './wikiItem'
import type { EffectValue } from './gearOptimizer'
import { offHandProcShare, procOf, procRateFactor, procRateOf, wornEffectOf } from './itemEffects'
import { classCode } from '../shared/game/classes'

/** Worn locations as the inventory export names them → the words a stats block's "Slot:" line uses. */
const SLOT_WORDS: Record<string, string[]> = {
  Ear: ['EAR'],
  Head: ['HEAD'],
  Face: ['FACE'],
  Neck: ['NECK'],
  Shoulders: ['SHOULDERS', 'SHOULDER'],
  Arms: ['ARMS'],
  Back: ['BACK'],
  Wrist: ['WRIST'],
  Range: ['RANGE'],
  Hands: ['HANDS'],
  Primary: ['PRIMARY'],
  Secondary: ['SECONDARY'],
  Fingers: ['FINGER', 'FINGERS'],
  Chest: ['CHEST'],
  Legs: ['LEGS'],
  Feet: ['FEET'],
  Waist: ['WAIST'],
  Ammo: ['AMMO'],
  'Any Slot': ['CHARM']
}

/** Legends' two Any slots take any piece of gear: a shield, a necklace, a charm. */
export const ANY_SLOT = 'Any Slot'
const EVERY_SLOT_WORD = [...new Set(Object.values(SLOT_WORDS).flat())]

/** Lore: one to a character, so one already worn cannot be worn again elsewhere. */
export const isLore = (statsblock: string) => /\bLORE\b/i.test(statsblock)

export const OTHER_ERA = 'Other'
export const OTHER_OUT_ERA = 'Other OOE'
/**
 * Groups out of era on EverQuest Legends: hidden unless the player turns them on. Kunark went live on
 * 2026-12-08, so it is no longer one of them.
 */
export const DEFAULT_HIDDEN_ERAS = ['Velious', 'Luclin', OTHER_OUT_ERA]
/** The order the era chips appear in. */
export const ERA_ORDER = ['Classic', OTHER_ERA, 'Kunark', 'Velious', 'Luclin', OTHER_OUT_ERA]

/**
 * Which eras eqlwiki counts as in era for EverQuest Legends, as its Template:PageEra switch lists them
 * (key: the tag lowercased, spaces out), with what is known to be live ahead of that list. The catalog
 * download reads the live list; a tag is in when either says so (inEra). Anything not listed is out.
 */
const DEFAULT_ERA_STATUS: Record<string, 'in' | 'out'> = {
  classic: 'in',
  fear: 'in',
  hate: 'in',
  hole: 'in',
  sky: 'in',
  stonebrunt: 'in',
  temple: 'in',
  warrens: 'in',
  paineel: 'in',
  // Not on the wiki's list yet: the tag eqlegendstools.com's Nektropos Castle items take (toolsItem.ts).
  nektropos: 'in',
  // Live since 2026-12-08, when the wiki's list changed too. Chardok's own tag and the epics stayed out
  // on the wiki's list; they are live with Kunark all the same (the player's word, 2026-12-08).
  kunark: 'in',
  chardok: 'in',
  epics: 'in',
  epicquests: 'in',
  velious: 'out',
  luclin: 'out',
  chardokrevamp: 'out',
  holevp: 'out',
  warrensfearhaterevamp: 'out',
  fearhaterevamp: 'out',
  unknown: 'out'
}

/** Reads the in/out list out of Template:PageEra's source ("| kunark = out"). */
export function parseEraStatus(templateSource: string): Record<string, 'in' | 'out'> {
  const out: Record<string, 'in' | 'out'> = {}
  // Only the switch's own lines read "| name = in" or "| name = out"; its documentation uses "# name".
  for (const m of templateSource.matchAll(/^\s*\|\s*([a-z0-9]+)\s*=\s*(in|out)\s*$/gim)) out[m[1].toLowerCase()] = m[2].toLowerCase() as 'in' | 'out'
  return out
}

/**
 * Whether a tag is in era: by the wiki's list as the catalog last read it, or by the copy above. An
 * era that has opened does not close, so a list read before Kunark opened does not put it out again.
 */
function inEra(key: string, status: Record<string, 'in' | 'out'>): boolean {
  return status[key] === 'in' || DEFAULT_ERA_STATUS[key] === 'in'
}

/** Tags that belong to a named expansion. Chardok's own tag and the epics are Kunark's, and live with it. */
const EXPANSION_OF_TAG: Record<string, string> = {
  kunark: 'Kunark',
  chardok: 'Kunark',
  epics: 'Kunark',
  epicquests: 'Kunark',
  velious: 'Velious',
  chardokrevamp: 'Velious',
  luclin: 'Luclin'
}

/**
 * The era group a wiki tag falls in. In era: its expansion's own group when it is an expansion's tag
 * (Kunark, so its gear can still be hidden on its own), else Classic (Legends' live classic content).
 * Out of era: its expansion's group while that expansion is out too, else Other OOE (no expansion, or
 * one that has opened without it).
 */
export function normalizeEra(tag: string, status: Record<string, 'in' | 'out'> = DEFAULT_ERA_STATUS): string {
  const key = tag.trim().toLowerCase().replace(/\s+/g, '')
  if (!key) return ''
  const expansion = EXPANSION_OF_TAG[key]
  if (inEra(key, status)) return expansion ?? 'Classic'
  return expansion && !inEra(expansion.toLowerCase(), status) ? expansion : OTHER_OUT_ERA
}

/**
 * Zones Legends opened with an expansion they did not come in: Veksar is the Legacy of Ykesha's, and
 * live with Kunark. What drops there counts with that group, whatever era its page carries.
 */
const EARLY_ZONES: Record<string, string> = { Veksar: 'Kunark' }

/** Earliest first, so an item from several zones counts in the one easiest to reach. */
function eraRank(era: string): number {
  const i = ERA_ORDER.indexOf(era)
  return i < 0 ? ERA_ORDER.length : i
}

/**
 * Each zone's era, learned from the catalog itself: the era most of the tagged items dropping there
 * carry, when at least three in five agree.
 */
export function zoneEras(catalog: CatalogItem[], status?: Record<string, 'in' | 'out'>): Map<string, string> {
  const votes = new Map<string, Map<string, number>>()
  for (const item of catalog) {
    const era = normalizeEra(item.era, status)
    if (!era) continue
    for (const z of item.zones) {
      const m = votes.get(z) ?? new Map<string, number>()
      m.set(era, (m.get(era) ?? 0) + 1)
      votes.set(z, m)
    }
  }
  const out = new Map<string, string>()
  for (const [zone, m] of votes) {
    const total = [...m.values()].reduce((a, b) => a + b, 0)
    const [era, n] = [...m].sort((a, b) => b[1] - a[1])[0]
    if (n / total >= 0.6) out.set(zone, era)
  }
  return out
}

/**
 * An item's era group: a zone opened early that it drops in (EARLY_ZONES), when that is sooner than its
 * tag; its own tag; for an untagged crafted item, the latest group its recipe's
 * ingredients need (it is made only once all can be had); else the earliest group among the zones it
 * drops in (it can be had in the earliest of them). Other when none says.
 */
export function eraOf(item: CatalogItem, zones: Map<string, string>, status?: Record<string, 'in' | 'out'>): { era: string; inferred: boolean; by?: 'zone' | 'recipe' } {
  const own = normalizeEra(item.era, status)
  const early = item.zones.map((z) => EARLY_ZONES[z]).find(Boolean)
  if (early && (!own || eraRank(early) < eraRank(own))) return { era: early, inferred: true, by: 'zone' }
  if (own) return { era: own, inferred: false }
  // Crafted: made only once every ingredient can be had, so the latest era among them.
  const made = (item.craftEras ?? []).map((t) => normalizeEra(t, status)).filter(Boolean)
  const byRecipe = made.length ? made.sort((a, b) => eraRank(b) - eraRank(a))[0] : ''
  // Dropped: had in the earliest zone it drops in.
  const eras = item.zones.map((z) => zones.get(z)).filter((e): e is string => !!e)
  const byZone = eras.length ? eras.sort((a, b) => eraRank(a) - eraRank(b))[0] : ''
  // Both: whichever way comes first.
  if (byRecipe && (!byZone || eraRank(byRecipe) < eraRank(byZone))) return { era: byRecipe, inferred: true, by: 'recipe' }
  if (byZone) return { era: byZone, inferred: true, by: 'zone' }
  return { era: OTHER_ERA, inferred: false }
}

export interface Restrictions {
  slots: string[]
  /** A weapon's skill as its stats block names it ("2H Slashing", "Hand to Hand"); '' for anything else. */
  skill: string
  /** Class codes, or ['ALL']. */
  classes: string[]
  /** Race codes, or ['ALL']. */
  races: string[]
  reqLevel: number
}

// Some pages list with commas ("Class: WAR, PAL, SHD", the Kunark pages): read as spaces, or the
// list stopped at the first comma and only its first class could wear the item.
const RE_WORDS = {
  Slot: /\bSlot:\s*([A-Z0-9 ,]+)/i,
  Class: /\bClass:\s*([A-Z0-9 ,]+)/i,
  Race: /\bRace:\s*([A-Z0-9 ,]+)/i
}

export function restrictions(block: string): Restrictions {
  const text = block.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
  const words = (label: keyof typeof RE_WORDS) =>
    (RE_WORDS[label].exec(text)?.[1] ?? '')
      .trim()
      .toUpperCase()
      .split(/[\s,]+/)
      .filter(Boolean)
  return {
    slots: words('Slot'),
    skill: /\bSkill:\s*([0-9A-Za-z ]+?)(?:\s{2,}|\s*Atk Delay|\s*$|\n)/m.exec(text)?.[1].trim() ?? '',
    classes: words('Class'),
    races: words('Race'),
    reqLevel: Number(/Required level of (\d+)/i.exec(text)?.[1] ?? 0)
  }
}

export interface Wearer {
  /** Tracker class ids: 'shd', 'mnk', … */
  classes: string[]
  /** 'IKS' and the like; '' when not known, which skips the race check. */
  race: string
  level: number
}

export function canWear(r: Restrictions, who: Wearer, slot: string): boolean {
  const words = slot === ANY_SLOT ? EVERY_SLOT_WORD : (SLOT_WORDS[slot] ?? [])
  if (!r.slots.some((s) => words.includes(s))) return false
  if (!r.classes.includes('ALL') && !who.classes.some((c) => r.classes.includes(classCode(c)))) return false
  if (who.race && r.races.length && !r.races.includes('ALL') && !r.races.includes(who.race)) return false
  return !(r.reqLevel && r.reqLevel > who.level)
}

/**
 * An item with an exaltation in it, as it may then be worn: an exaltation carries its item's classes
 * and slots (Dan, 2026-12-14: the Staff of the Plaguecaller's is CLR DRU SHM, Primary Secondary), and
 * the item it goes in keeps only the slots and classes both allow ("Yes but it becomes primary only",
 * of a Primary-only exaltation in a Primary/Secondary weapon). So the staff's focus may go in a Pulsating
 * Gem (Neck Primary Secondary), but the gem is then held, never worn at the neck. Null when they share
 * no slot or no class: it cannot go in.
 */
export function exaltedRestrictions(host: Restrictions, exalt: Restrictions): Restrictions | null {
  const slots = host.slots.filter((s) => exalt.slots.includes(s))
  const both = (a: string[], b: string[]) => (a.includes('ALL') ? b : b.includes('ALL') ? a : a.filter((x) => b.includes(x)))
  const classes = both(host.classes, exalt.classes)
  if (!slots.length || !classes.length) return null
  return {
    ...host,
    slots,
    classes,
    races: both(host.races.length ? host.races : ['ALL'], exalt.races.length ? exalt.races : ['ALL']),
    reqLevel: Math.max(host.reqLevel, exalt.reqLevel)
  }
}

/**
 * Whether an exaltation made from an item (`from`) goes in another (`into`) to any use: they share a
 * slot, and the character may wear the two together (exaltedRestrictions), in `slot` when given.
 */
export function exaltationFits(from: Restrictions, into: Restrictions, who: Wearer, slot = ANY_SLOT): boolean {
  const r = exaltedRestrictions(into, from)
  return !!r && canWear(r, who, slot)
}

/** Two-handed: it takes the secondary hand too. */
export const isTwoHanded = (r: Restrictions) => /^2H\b/i.test(r.skill)

/** A bow, or an arrow (in the Ammo slot): an Archery item. */
export const isArchery = (r: Restrictions | null | undefined) => /archery/i.test(r?.skill ?? '')

/**
 * The weights as a slot reads them. A weapon's damage and delay count in the hands (weapon ratio) and
 * in the Range slot (ranged ratio, weighed apart so a melee's range slot can go to stats); anywhere
 * else they are no reason to wear it. Both weights are per 1% more damage from that slot, as the pet
 * planner has them; a weapon's ratio (damage ÷ delay, near 1) moves that by about 1% each 0.01, so a
 * whole point of ratio is worth 100 times the weight.
 */
export function weightsForSlot(w: Weights, slot: string, hands?: HandWeights | null): Weights {
  const hand = slot === 'Primary' ? (hands?.main ?? 1) : slot === 'Secondary' ? (hands?.off ?? 1) : 0
  const { shieldAc, ...rest } = w
  // A shield's AC counts as a shield's only in the secondary hand (LT-737).
  return { ...rest, ratio: w.ratio * 100 * hand, rangedRatio: slot === 'Range' ? w.rangedRatio * 100 : 0, ...(slot === 'Secondary' && shieldAc !== undefined ? { shieldAc } : {}) }
}

/**
 * The ratio of a weapon worn on the hands (Celestial Fists): a Hands item, never held, with damage
 * and delay. 0 for anything else.
 */
export function handsWeaponRatio(r: Restrictions | null | undefined, s: ItemStats | null | undefined): number {
  if (!r || !s || !(s.damage > 0 && s.delay > 0)) return 0
  if (!r.slots.includes('HANDS') || r.slots.includes('PRIMARY') || r.slots.includes('SECONDARY')) return 0
  return Math.round((s.damage / s.delay) * 100) / 100
}

/** What a hands weapon's ratio is worth at most: worn with both hands empty, it strikes in both. */
export function fistsValue(ratio: number, w: Weights, hands?: HandWeights | null): number {
  return ratio * (weightsForSlot(w, 'Primary', hands).ratio + weightsForSlot(w, 'Secondary', hands).ratio)
}

/**
 * How much each hand's weapon counts, from how often it swings: the main hand every round (with its
 * double and triple attacks), the offhand only when dual wield comes up. Scaled so the two average
 * 1, as when both count alike: a hand that swings more is worth more ratio, and procs more.
 */
export interface HandWeights {
  main: number
  off: number
}

export function handWeights(swings: { main: number; off: number }): HandWeights {
  const both = swings.main + swings.off
  return both > 0 ? { main: (2 * swings.main) / both, off: (2 * swings.off) / both } : { main: 1, off: 1 }
}

export type WeightKey =
  | 'ac'
  | 'hp'
  | 'mana'
  | 'end'
  | 'str'
  | 'sta'
  | 'agi'
  | 'dex'
  | 'wis'
  | 'int'
  | 'cha'
  | 'resists'
  | 'haste'
  | 'attack'
  | 'hpRegen'
  | 'manaRegen'
  | 'endRegen'
  | 'ratio'
  | 'rangedRatio'
  | 'offenseMod'
  | 'dodgeMod'

/** What a point of each item stat is worth; `shieldAc`, set for the secondary hand, is a shield's AC (LT-737). */
export type Weights = Record<WeightKey, number> & { shieldAc?: number }

export const WEIGHT_LABELS: Record<WeightKey, string> = {
  ac: 'AC',
  hp: 'HP',
  mana: 'Mana',
  end: 'Endurance',
  str: 'Strength',
  sta: 'Stamina',
  agi: 'Agility',
  dex: 'Dexterity',
  wis: 'Wisdom',
  int: 'Intelligence',
  cha: 'Charisma',
  resists: 'Resists',
  haste: 'Haste %',
  attack: 'Attack',
  hpRegen: 'HP regen',
  manaRegen: 'Mana regen',
  endRegen: 'End regen',
  ratio: 'Weapon ratio',
  rangedRatio: 'Ranged ratio',
  offenseMod: 'Offense skill %',
  dodgeMod: 'Dodge skill %'
}

/** An item's stats as the weights read them. */
export function statValues(s: ItemStats): Record<WeightKey, number> {
  const resists = Object.values(s.saves).reduce<number>((a, b) => a + (b ?? 0), 0)
  const ratio = s.damage && s.delay ? Math.round((s.damage / s.delay) * 100) / 100 : 0
  return {
    ac: s.ac,
    hp: s.pools.HP ?? 0,
    mana: s.pools.MANA ?? 0,
    end: s.pools.END ?? 0,
    str: s.stats.STR ?? 0,
    sta: s.stats.STA ?? 0,
    agi: s.stats.AGI ?? 0,
    dex: s.stats.DEX ?? 0,
    wis: s.stats.WIS ?? 0,
    int: s.stats.INT ?? 0,
    cha: s.stats.CHA ?? 0,
    resists,
    haste: s.haste,
    attack: s.attack,
    hpRegen: s.hpRegen,
    manaRegen: s.manaRegen,
    endRegen: s.endRegen,
    ratio,
    rangedRatio: ratio,
    // Skill mods as the % they add to the skill (a "(N Max)" on one is not held to).
    offenseMod: s.skillMods?.Offense ?? 0,
    dodgeMod: s.skillMods?.Dodge ?? 0
  }
}

export function score(s: ItemStats, w: Weights): number {
  const v = statValues(s)
  // In the secondary hand an item with AC and no damage is a shield, whose AC lifts the cap too (LT-737).
  const ac = w.shieldAc !== undefined && !s.damage ? w.shieldAc : w.ac
  return (Object.keys(w) as (WeightKey | 'shieldAc')[]).reduce((sum, k) => (k === 'shieldAc' ? sum : sum + v[k] * (k === 'ac' ? ac : w[k])), 0)
}

/**
 * Worn mana and endurance regen stop at 15 each, however many items carry them (Dan, 2026-12-11): a
 * set is worth its regen up to the cap and nothing past it, so items are scored without regen and the
 * set's regen is counted once (as haste is).
 */
export const WORN_REGEN_CAP = 15

/** Weights with the set-wide stats (haste, capped regen) left out, for scoring items one by one. */
export const itemOnlyWeights = <W extends Weights>(w: W): W => ({ ...w, haste: 0, manaRegen: 0, endRegen: 0 })

/** Worn mana and endurance regen added up, as the cap reads them. */
export interface RegenSum {
  mana: number
  end: number
}

export const regenSum = (stats: readonly (ItemStats | null | undefined)[]): RegenSum => {
  let mana = 0
  let end = 0
  for (const s of stats) {
    if (!s) continue
    mana += s.manaRegen
    end += s.endRegen
  }
  return { mana, end }
}

/** What a set's worn regen is worth: each kind up to the cap. */
export const regenWorth = (r: RegenSum, w: Weights): number => Math.min(WORN_REGEN_CAP, r.mana) * w.manaRegen + Math.min(WORN_REGEN_CAP, r.end) * w.endRegen

/** What an item's regen adds to a set already wearing `r`, up to the cap. */
export const regenGain = (r: RegenSum, s: ItemStats | null | undefined, w: Weights): number =>
  s ? regenWorth({ mana: r.mana + s.manaRegen, end: r.end + s.endRegen }, w) - regenWorth(r, w) : 0

interface Candidate {
  item: CatalogItem
  stats: ItemStats
  score: number
  delta: number
  /** Stat changes against the item it would replace, biggest first. */
  diffs: { key: WeightKey; label: string; delta: number }[]
  owned: boolean
  era: string
  /** The era came from the zones it drops in, not a tag on its page. */
  eraInferred: boolean
  /** What the era was worked out from, when inferred: the zones it drops in, or its recipe's ingredients. */
  eraBy?: 'zone' | 'recipe'
  /** Its focus effect, and what swapping it in does to the worth of the foci worn (in score points). */
  focus: { name: string; gain: number } | null
  /**
   * The foci of the item it replaces that cannot move into it as exaltations (another class's or
   * slot's), and what losing them costs (score points); absent when they move or are worth nothing.
   */
  focusLost?: { names: string[]; loss: number }
  /** Its worn effect and proc, and what swapping it in does to the worth of those worn (in score points). */
  effects?: { worn: string; proc: string; gain: number }
  /**
   * Judged in the round (see finderRound.ts): what the whole set gains with it, where it lands, and
   * what else moves. Filled in by the finder page, not here.
   */
  round?: { delta: number; placed: string | null; moves: { slot: string; out: string | null; in: string | null }[] }
}

export interface SlotResult {
  slot: string
  /** The worn item this would replace: the weaker one where the slot comes in pairs. */
  current: { item: InvItem; score: number; stats: ItemStats | null; effectLoss?: number } | null
  candidates: Candidate[]
  /**
   * In Secondary and Range for a Ranger whose bow, with the best arrow owned, beats the main hand by
   * ratio: the bow's ratio and the main hand's. Secondary then suggests no weapons, Range only bows
   * at least as good (Dan, 2026-12-07: bow and shield out-damage dual wielding).
   */
  archer?: { ratio: number; melee: number }
}

/** What an item carries: its worn effects, its procs, and its proc's rate bonus in percent. */
interface FinderItemEffects {
  worn: string[]
  procs: string[]
  procRate?: number
}

/** Worn effects and procs in the finder: what a worn item carries (with its exaltations) and what they are worth. */
interface FinderEffects {
  of: (item: InvItem) => FinderItemEffects
  value: EffectValue
}

/** Focus effects in the finder: what a worn item carries (with its exaltations) and what a set of foci is worth. */
interface FinderFocus {
  worn: (item: InvItem) => string[]
  value: (names: string[]) => number
  /**
   * What a worn item's foci come from, each as its item may be worn (an exaltation's, the item it was
   * made from): they move into what replaces it as exaltations only where they fit (exaltationFits).
   * One not known is taken to fit; absent, every focus moves.
   */
  sources?: (item: InvItem) => Restrictions[]
}

export interface FinderOptions {
  worn: InvItem[]
  /** Stats for a worn item at its merge level, from the wiki. */
  statsOf: (item: InvItem) => ItemStats | null
  catalog: CatalogItem[]
  wearer: Wearer
  weights: Weights
  /** 'drop': candidates as they drop (+0). 'level': at the merge level of what they replace. */
  compare: 'drop' | 'level'
  /** Era groups to leave out, as normalizeEra() names them. */
  hiddenEras: string[]
  /** The wiki's in/out list; the built-in copy when absent. */
  eraStatus?: Record<string, 'in' | 'out'>
  /** Suggest two-handed weapons for Primary; off when the secondary hand is in use. */
  twoHanders?: boolean
  /** itemKeys of everything the character owns anywhere. */
  owned: Set<string>
  /**
   * The stats of the best copy the character owns (at its merge level), by itemKey; null when none
   * is known. An owned candidate is judged as that copy, whatever `compare` says: it is the one they
   * would put on, and the one the optimiser weighs.
   */
  ownedStats?: (key: string) => ItemStats | null
  focus?: FinderFocus
  effects?: FinderEffects
  /** How much each hand's weapon counts; alike when absent. */
  hands?: HandWeights | null
  perSlot?: number
  /**
   * Keep candidates whose stats beat the worn item even when the focus lost with it makes the swap
   * a loss slot by slot: judged in the round, the displaced item may keep its focus in another slot.
   */
  keepStatWinners?: boolean
}

interface ParsedItem {
  item: CatalogItem
  r: Restrictions
  base: ItemStats
  /** Its worn effect and combat proc; '' for none. */
  worn: string
  proc: string
  procRate: number
  era: string
  inferred: boolean
  by?: 'zone' | 'recipe'
}

/** Parsed catalogs, by the catalog array itself: the finder runs again on every slider move. */
const parsedCatalogs = new WeakMap<CatalogItem[], { status: FinderOptions['eraStatus']; items: ParsedItem[] }>()

/**
 * Every catalog item's restrictions, base stats and era, parsed once per catalog (eras again when the
 * era list changes). Candidates at +0 share these stats objects, so they are read-only.
 */
function parseCatalog(catalog: CatalogItem[], eraStatus: FinderOptions['eraStatus']): ParsedItem[] {
  const hit = parsedCatalogs.get(catalog)
  if (hit && hit.status === eraStatus) return hit.items
  const zones = zoneEras(catalog, eraStatus)
  const items = hit
    ? hit.items.map((p) => ({ ...p, ...eraOf(p.item, zones, eraStatus) }))
    : catalog.map((item) => ({
        item,
        r: restrictions(item.statsblock),
        base: parseStatsBlock(item.statsblock),
        worn: wornEffectOf(item.statsblock),
        proc: procOf(item.statsblock),
        procRate: procRateOf(item.statsblock),
        ...eraOf(item, zones, eraStatus)
      }))
  parsedCatalogs.set(catalog, { status: eraStatus, items })
  return items
}

/** Per worn slot, the best candidates that beat what is worn there, by the chosen weights. */
export function findUpgrades(o: FinderOptions): SlotResult[] {
  const perSlot = o.perSlot ?? 6
  const hidden = new Set(o.hiddenEras)
  const parsed = parseCatalog(o.catalog, o.eraStatus)
  const slots = [...new Set(o.worn.map((w) => w.location))]
  for (const s of Object.keys(SLOT_WORDS)) if (!slots.includes(s)) slots.push(s)
  const wornAnywhere = new Set(o.worn.map((w) => itemKey(w.name)))
  // The foci worn now, item by item, and what they are worth together.
  const wornFoci = o.worn.map((w) => o.focus?.worn(w) ?? [])
  const focusNow = o.focus ? o.focus.value(wornFoci.flat()) : 0
  const focusWithout = (item: InvItem | undefined, add: string[] = []) => (o.focus ? o.focus.value([...wornFoci.filter((_, i) => o.worn[i] !== item).flat(), ...add]) : 0)
  // Haste does not add up: only the best worn counts. Items are scored without it, and haste is
  // counted as what the best worn one gives, so a second haste item is worth only what it adds.
  const wornHaste = o.worn.map((w) => o.statsOf(w)?.haste ?? 0)
  const hasteNow = Math.max(0, ...wornHaste)
  const hasteWithout = (item?: InvItem) => Math.max(0, ...wornHaste.filter((_, i) => o.worn[i] !== item))
  // Worn mana and endurance regen stop at the cap: an item's regen is worth what it adds to the rest's.
  const wornStats = o.worn.map((w) => o.statsOf(w))
  const regenNow = regenSum(wornStats)
  const regenWithout = (item?: InvItem) => regenSum(wornStats.filter((_, i) => o.worn[i] !== item))
  // Worn effects count once wherever worn; procs count on weapons in the hands.
  const HANDS = ['Primary', 'Secondary']
  // An offhand proc fires as often as measured against the main hand's, by the main hand's delay.
  const primary = o.worn.find((w) => w.location === 'Primary')
  // A Ranger fighting with the bow swings no offhand: a weapon there counts nothing as a weapon.
  const archer = archerOf(o, parsed, primary)
  const offShare = archer ? 0 : offHandProcShare(primary ? o.statsOf(primary)?.delay : undefined)
  const procShare = (slot: string) => (slot === 'Secondary' ? offShare : 1)
  const wornFx = o.worn.map((w) => o.effects?.of(w) ?? { worn: [], procs: [] })
  // A weapon worn on the hands (Celestial Fists) strikes in each hand left empty; a weapon or shield
  // held takes its hand (gearOptimizer's isHandsWeapon). Worn, it is worth its ratio in the empty
  // hands; a piece taken into an empty hand takes that hand's blows from it.
  const mainEmpty = !primary
  const primaryR = primary ? parsed.find((p) => itemKey(p.item.title) === itemKey(primary.name))?.r : undefined
  const offEmpty = !o.worn.some((w) => w.location === 'Secondary') && !(primaryR && isTwoHanded(primaryR))
  const handRatio = (slot: string) => weightsForSlot(o.weights, slot, o.hands).ratio
  const fistsIn = (ratio: number, main: boolean, off: boolean) => (archer ? 0 : ratio * ((main ? handRatio('Primary') : 0) + (off ? handRatio('Secondary') : 0)))
  const fistsRatioOf = (item: InvItem | undefined): number => {
    if (!item || item.location !== 'Hands') return 0
    const key = itemKey(item.name)
    return handsWeaponRatio(parsed.find((p) => itemKey(p.item.title) === key)?.r, o.statsOf(item))
  }
  const wornFists = fistsRatioOf(o.worn.find((w) => w.location === 'Hands'))
  const fistsWorn = (item: InvItem): number => fistsIn(fistsRatioOf(item), mainEmpty, offEmpty)
  const procsOf = (procs: string[], slot: string, rate: number | undefined) =>
    o.effects ? procs.reduce((t, n) => t + o.effects!.value.proc(n) * procShare(slot) * procRateFactor(rate), 0) : 0
  const effectsWith = (item: InvItem | undefined, add: FinderItemEffects | null, slot: string): number => {
    const fx = o.effects
    if (!fx) return 0
    const names = new Set<string>()
    let t = 0
    o.worn.forEach((w, i) => {
      if (w === item) return
      for (const n of wornFx[i].worn) names.add(n)
      if (HANDS.includes(w.location)) t += procsOf(wornFx[i].procs, w.location, wornFx[i].procRate)
    })
    if (add) {
      for (const n of add.worn) names.add(n)
      if (HANDS.includes(slot)) t += procsOf(add.procs, slot, add.procRate)
    }
    return t + (names.size ? fx.value.worn([...names].sort()) : 0)
  }
  const effectsNow = effectsWith(undefined, null, '')
  return slots.map((slot) => {
    const forSlot = weightsForSlot(o.weights, slot, archer && slot === 'Secondary' ? { main: o.hands?.main ?? 1, off: 0 } : o.hands)
    // The bow is an archer's weapon: its ratio counts in Range as a main hand's does.
    const shown = archer && slot === 'Range' ? { ...forSlot, rangedRatio: Math.max(forSlot.rangedRatio, weightsForSlot(o.weights, 'Primary', o.hands).ratio) } : forSlot
    const weights: Weights = itemOnlyWeights(shown)
    const worn = o.worn.filter((w) => w.location === slot)
    const scored = worn.map((item) => {
      const stats = o.statsOf(item)
      const hasteLoss = (hasteNow - hasteWithout(item)) * o.weights.haste
      const regenLoss = regenWorth(regenNow, o.weights) - regenWorth(regenWithout(item), o.weights)
      const effectLoss = effectsNow - effectsWith(item, null, slot)
      return { item, stats, score: (stats ? score(stats, weights) : 0) + hasteLoss + regenLoss + fistsWorn(item), effectLoss }
    })
    // The one to replace is the one worth least, its worn effects and procs counted. Not its focus: any
    // item's focus can be made into an exaltation, the item kept, and put in what replaces it (Dan,
    // 2026-12-10), so a focus is lost with an item only where its exaltation will not fit what replaces it
    // (below, candidate by candidate). Its skill modifiers are: they are no focus and
    // do not come out as exaltations (Dan, 2026-12-14), so they count in its stats score, lost with it.
    const current = scored.sort((a, b) => a.score + a.effectLoss - (b.score + b.effectLoss))[0] ?? null
    const level = current ? mergeLevel(current.item.name) : 0
    const wornKeys = new Set(worn.map((w) => itemKey(w.name)))
    const currentValues = current?.stats ? statValues(current.stats) : null
    const hasteLeft = hasteWithout(current?.item)
    const regenLeft = regenWithout(current?.item)
    const candidates: Candidate[] = []
    for (const p of parsed) {
      if (hidden.has(p.era)) continue
      // Summoned items are conjured and vanish; they are not gear to chase.
      if (/^Summoned:/i.test(p.item.title)) continue
      if (!canWear(p.r, o.wearer, slot)) continue
      if (slot === 'Primary' && !o.twoHanders && isTwoHanded(p.r)) continue
      const key = itemKey(p.item.title)
      if (wornKeys.has(key) || (wornAnywhere.has(key) && isLore(p.item.statsblock))) continue
      const mine = o.owned.has(key) ? o.ownedStats?.(key) : null
      const stats = mine ?? (o.compare === 'level' && level ? scaledStats(p.base, level) : p.base)
      if (archer && slot === 'Secondary' && stats.damage > 0) continue
      if (archer && slot === 'Range' && !(isArchery(p.r) && archer.ratioOf(stats) >= archer.ratio - 1e-9)) continue
      const hasteChange = Math.max(hasteLeft, stats.haste) - hasteNow
      // In Hands: fists put on strike in the empty hands. In an empty hand: a piece taken up takes that
      // hand from the fists worn (a two-hander takes both).
      const handsSwing =
        slot === 'Hands'
          ? fistsIn(handsWeaponRatio(p.r, stats), mainEmpty, offEmpty)
          : slot === 'Primary' && mainEmpty
            ? -fistsIn(wornFists, true, offEmpty && isTwoHanded(p.r))
            : slot === 'Secondary' && offEmpty
              ? -fistsIn(wornFists, false, true)
              : 0
      const sc = score(stats, weights) + (Math.max(hasteLeft, stats.haste) - hasteLeft) * o.weights.haste + regenGain(regenLeft, stats, o.weights) + handsSwing
      // Its own focus in place of the worn one's, or the worn one's moved into it as an exaltation: the
      // better. One that cannot go in it (another class's, another slot's) is lost with the worn item.
      const moves = !current || !o.focus?.sources || o.focus.sources(current.item).every((r) => exaltationFits(r, p.r, o.wearer, slot))
      const ownFocus = o.focus ? focusWithout(current?.item, p.item.focus ? [p.item.focus] : []) - focusNow : 0
      const focusGain = !o.focus ? 0 : moves ? (p.item.focus ? Math.max(0, ownFocus) : 0) : ownFocus
      const lostNames = !moves && current ? (o.focus?.worn(current.item) ?? []) : []
      const loss = lostNames.length ? focusNow - focusWithout(current?.item) : 0
      const worn = o.effects ? p.worn : ''
      const proc = o.effects ? p.proc : ''
      const effectGain = o.effects ? effectsWith(current?.item, { worn: worn ? [worn] : [], procs: proc ? [proc] : [], procRate: p.procRate }, slot) - effectsNow : 0
      const statDelta = sc - (current?.score ?? 0)
      const delta = statDelta + focusGain + effectGain
      if (delta <= 0 && !(o.keepStatWinners && statDelta > 0)) continue
      const values = statValues(stats)
      // Haste and capped regen show what the set gains, not what the two items differ by.
      const capped = (now: number, left: number, add: number) => Math.min(WORN_REGEN_CAP, left + add) - Math.min(WORN_REGEN_CAP, now)
      const setChange: Partial<Record<WeightKey, number>> = {
        haste: hasteChange,
        manaRegen: capped(regenNow.mana, regenLeft.mana, stats.manaRegen),
        endRegen: capped(regenNow.end, regenLeft.end, stats.endRegen)
      }
      const diffs = (Object.keys(values) as WeightKey[])
        .map((k) => ({ key: k, label: WEIGHT_LABELS[k], delta: Math.round((setChange[k] ?? values[k] - (currentValues?.[k] ?? 0)) * 100) / 100 }))
        .filter((d) => d.delta !== 0 && shown[d.key] !== 0)
        .sort((a, b) => Math.abs(b.delta * shown[b.key]) - Math.abs(a.delta * shown[a.key]))
      candidates.push({
        item: p.item,
        stats,
        score: sc,
        delta,
        diffs,
        owned: o.owned.has(key),
        era: p.era,
        eraInferred: p.inferred,
        eraBy: p.by,
        focus: p.item.focus ? { name: p.item.focus, gain: focusGain } : null,
        ...(loss > 0 ? { focusLost: { names: lostNames, loss } } : {}),
        ...(worn || proc || effectGain ? { effects: { worn, proc, gain: effectGain } } : {})
      })
    }
    candidates.sort((a, b) => b.delta - a.delta)
    return {
      slot,
      current: current ? { item: current.item, score: current.score, stats: current.stats, effectLoss: current.effectLoss } : null,
      candidates: candidates.slice(0, perSlot),
      ...(archer && (slot === 'Secondary' || slot === 'Range') ? { archer: { ratio: round2(archer.ratio), melee: round2(archer.melee) } } : {})
    }
  })
}

const round2 = (n: number) => Math.round(n * 100) / 100

/**
 * A Ranger who fights with the bow: the bow worn in Range, its ratio counted with the best arrow owned
 * that the wearer can use, at least the main hand's. Null for a wearer with no Ranger or no bow worn,
 * or when the main hand is better. `ratioOf` gives a bow's ratio with that arrow.
 */
function archerOf(o: FinderOptions, parsed: ParsedItem[], primary: InvItem | undefined): { ratio: number; melee: number; ratioOf: (s: ItemStats) => number } | null {
  if (!o.wearer.classes.includes('rng')) return null
  const bow = o.worn.find((w) => w.location === 'Range')
  const bowStats = bow ? o.statsOf(bow) : null
  const bowKey = bow ? itemKey(bow.name) : ''
  if (!bowStats || !parsed.some((p) => isArchery(p.r) && itemKey(p.item.title) === bowKey)) return null
  let arrow = 0
  for (const p of parsed) {
    if (!isArchery(p.r) || !p.r.slots.includes('AMMO') || p.r.slots.includes('RANGE') || !canWear(p.r, o.wearer, 'Ammo')) continue
    const key = itemKey(p.item.title)
    if (!o.owned.has(key)) continue
    arrow = Math.max(arrow, (o.ownedStats?.(key) ?? p.base).damage)
  }
  const ratioOf = (s: ItemStats) => (s.damage > 0 && s.delay > 0 ? (s.damage + arrow) / s.delay : 0)
  const mainStats = primary ? o.statsOf(primary) : null
  const melee = mainStats && mainStats.damage > 0 && mainStats.delay > 0 ? mainStats.damage / mainStats.delay : 0
  const ratio = ratioOf(bowStats)
  return ratio > 0 && ratio >= melee ? { ratio, melee, ratioOf } : null
}
