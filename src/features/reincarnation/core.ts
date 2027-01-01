import { CLASSES, CLASS_TABLE, classIdOf, type ClassId } from '../../shared/game/classes'
import { PLAYABLE_RACES } from '../../shared/game/races'
import type { Inventory } from '../../shared/character'

// Goals › Reincarnation (an optional module): the 2026-11-10 patch's Reincarnation AAs, one line per
// class and per race, three ranks each, and a plan made from the player's priority list: the trios and
// races to reincarnate as, and the trios to level as between them. A reincarnation takes a Token of Reincarnation and a three-class loadout at the level cap; it
// sets the race and the three classes back to level 1 and gives one rank in each of their four AAs.
// Rank 3 of a class AA adds an activated ability (all of them share one timer). Class Completionist
// rises a rank each time every class AA reaches the next rank; Race Completionist (new with Rulers of
// Kunark, 2026-12-08) does the same for the race AAs.
//
// What each AA does is the client's own wording at rank 1 (dbstr_us.txt 26000–26202, read 2026-11-11
// from the test character's /alternateadv list), put shortly; the patch notes say only that ranks 2 and
// 3 are "escalating", so their numbers are not known until someone holds them.

/** Every Reincarnation AA has three ranks. */
export const REINC_RANKS = 3

/** The stances a class has that a trio's planner cares about (eqlwiki's Stances & Invocations, 2026-11-11). */
export type Stance = 'defensive' | 'evasive'
/** The stat a class's mana comes from (the Stats page's rule: WIS for the priests and WIS hybrids, INT for the rest with mana). */
export type ManaStat = 'WIS' | 'INT'

export interface ReincClass {
  id: ClassId
  name: string
  code: string
  /** What the passive does, and its size at rank 1. */
  passive: string
  first: string
  /** The activated ability rank 3 adds. */
  active: { name: string; does: string }
  stances: readonly Stance[]
  /** Null for a class with no mana (Warrior, Monk, Rogue, Berserker). */
  mana: ManaStat | null
}

type ClassFacts = Omit<ReincClass, 'id' | 'name' | 'code'>

const CLASS_FACTS: Record<ClassId, ClassFacts> = {
  war: {
    passive: 'Less melee damage taken',
    first: '2%',
    active: { name: 'Thrash', does: 'Four main-hand rounds on everything within 40 feet.' },
    stances: ['defensive'],
    mana: null
  },
  clr: {
    passive: 'Healing spells cost less mana',
    first: '2%',
    active: { name: 'Divine Wrath', does: 'Your next cleric or paladin nuke hits 50% harder and casts 50% faster.' },
    stances: [],
    mana: 'WIS'
  },
  pal: {
    passive: 'Instant heals on you heal more',
    first: '3%',
    active: { name: 'Healing Touch', does: 'Heals a friend, or an enemy’s target, for half their health at once.' },
    stances: ['defensive'],
    mana: 'WIS'
  },
  rng: {
    passive: 'Better chance to hit',
    first: '3%',
    active: { name: 'Perfect Technique', does: 'Doubles your chance to hit and strikes through every defence.' },
    stances: ['evasive'],
    mana: 'WIS'
  },
  shd: {
    passive: 'Instant lifetaps you cast hit harder',
    first: '3%',
    active: { name: 'Drain Touch', does: 'Spends half your current health and deals that much as damage.' },
    stances: ['defensive'],
    mana: 'INT'
  },
  dru: {
    passive: 'Every spell casts faster',
    first: '2%',
    active: { name: 'Nature’s Revenge', does: 'Doubles the damage of the thorn damage shields on you.' },
    stances: [],
    mana: 'WIS'
  },
  mnk: {
    passive: 'Better chance to dodge',
    first: '2%',
    active: { name: 'Perfect Self', does: 'Cures you of everything and heals half your health.' },
    stances: ['evasive'],
    mana: null
  },
  brd: {
    passive: 'Faster movement',
    first: '3%',
    active: { name: 'Fading Memories', does: 'Escapes combat with NPCs up to 5 levels above you, and turns you invisible.' },
    stances: ['evasive'],
    mana: 'INT'
  },
  rog: {
    passive: 'Activated skills hit harder (Backstab, Kick, Bash and the rest)',
    first: '3%',
    active: { name: 'Preparation', does: 'Restores a fifth of your health and endurance.' },
    stances: ['evasive'],
    mana: null
  },
  shm: {
    passive: 'Beneficial spells without a heal cost less mana',
    first: '3%',
    active: { name: 'Judgement', does: 'Sets off every DoT you have on the target at once, when that would kill it.' },
    stances: [],
    mana: 'WIS'
  },
  nec: {
    passive: 'DoTs cost less mana',
    first: '2%',
    active: { name: 'Defiled Rune', does: 'For 30 seconds your spells cost health instead of mana.' },
    stances: [],
    mana: 'INT'
  },
  wiz: {
    passive: 'Nukes cost less mana',
    first: '2%',
    active: { name: 'Rune of Twincast', does: 'Your next two nukes twincast.' },
    stances: [],
    mana: 'INT'
  },
  mag: {
    passive: 'Your pet hits harder',
    first: '3%',
    active: { name: 'Summoner’s Rune', does: 'Restores your pet fully and cures it.' },
    stances: [],
    mana: 'INT'
  },
  enc: {
    passive: 'Detrimental spells that do no damage cost less mana',
    first: '3%',
    active: { name: 'Rune of Acceleration', does: 'Your next two spells cast at once (within 2 minutes).' },
    stances: [],
    mana: 'INT'
  },
  bst: {
    passive: 'Your pet attacks faster',
    first: '3%',
    active: { name: 'Bestial Fury', does: 'Your pet procs twice as often for 30 seconds.' },
    stances: ['evasive'],
    mana: 'WIS'
  },
  ber: {
    passive: 'Endurance costs less',
    first: '3%',
    active: { name: 'Blood Scar', does: 'A Blood Rune of two-thirds of your missing health, over your cap.' },
    stances: [],
    mana: null
  }
}

/** The sixteen class AAs, in the order class pickers list them (melee, priests, casters). */
export const REINC_CLASSES: readonly ReincClass[] = CLASSES.map(([id, name]) => ({
  id,
  name,
  code: CLASS_TABLE.find((c) => c.id === id)!.code,
  ...CLASS_FACTS[id]
}))

export interface ReincRace {
  race: string
  passive: string
  first: string
}

const RACE_FACTS: Record<Exclude<(typeof PLAYABLE_RACES)[number], 'Drakkin'>, [string, string]> = {
  Human: ['Higher base stat caps', '+5'],
  Barbarian: ['Less cold damage taken', '3%'],
  Erudite: ['Mana regeneration', '+2'],
  'Wood Elf': ['Longer reach for spells and ranged attacks', '+10'],
  'High Elf': ['Less magic damage taken', '3%'],
  'Dark Elf': ['Less fire damage taken', '3%'],
  'Half Elf': ['Higher base stat caps and every resist', '+3'],
  Dwarf: ['Resists fear more often', '10%'],
  Troll: ['HP regeneration', '+3'],
  Ogre: ['Resists stuns more often', '10%'],
  Halfling: ['Snares slow you less', '15%'],
  Gnome: ['Resists charm and mez more often', '10%'],
  Iksar: ['HP regeneration and base AC', '+2 regen, +5 AC'],
  Kerran: ['Endurance regeneration and Safe Fall', '+2 regen, +10 Safe Fall'],
  Froglok: ['Jump higher, and HP regeneration', '10% jump, +1 regen'],
  // The client's text leaves its number out ("by #1%").
  'Half Dark Elf': ['Longer range for tracking and map awareness', '?%']
}

/**
 * The playable races' AAs but Drakkin's: the game's text for it is blank (2026-11-11), a rank does nothing
 * anyone can see, and the player leaves it out (2026-11-15). The client also has a placeholder
 * ("Race 18") for a race no one can play.
 */
export const REINC_RACES: readonly ReincRace[] = PLAYABLE_RACES.filter((r): r is keyof typeof RACE_FACTS => r !== 'Drakkin').map((race) => ({
  race,
  passive: RACE_FACTS[race][0],
  first: RACE_FACTS[race][1]
}))

// The game called it "Reincarnation: Completionist" until Rulers of Kunark (2026-12-08).
export const COMPLETIONIST = {
  name: 'Reincarnation: Class Completionist',
  passive: 'Melee damage, a rank each time every class AA reaches the next rank',
  first: '1%',
  active: 'Improved Ranger Gate'
} as const

/** New with Rulers of Kunark (2026-12-08, AA 26203): "completing all Race Reincarnations". No activated ability named. */
export const RACE_COMPLETIONIST = {
  name: 'Reincarnation: Race Completionist',
  passive: 'Maximum hit points, a rank each time every race AA reaches the next rank',
  first: '1%'
} as const

/** A line's key: `class:shd`, `race:Wood Elf`. */
export type ReincKey = `class:${ClassId}` | `race:${string}`
export const classKey = (id: ClassId): ReincKey => `class:${id}`
export const raceKey = (race: string): ReincKey => `race:${race}`

const CLASS_AA = /^Class Reincarnation: (.+)$/
const RACE_AA = /^Race Reincarnation: (.+)$/

/** The line an AA's name is, or null for any other AA (Completionist is counted, not read). */
export function reincKeyOf(aaName: string): ReincKey | null {
  const cls = CLASS_AA.exec(aaName.trim())
  if (cls) {
    const id = classIdOf(cls[1])
    return id ? classKey(id) : null
  }
  const named = RACE_AA.exec(aaName.trim())?.[1].trim().toLowerCase()
  const race = named ? REINC_RACES.find((r) => r.race.toLowerCase() === named) : undefined
  return race ? raceKey(race.race) : null
}

/** Every line's key: the classes, then the races. */
export const REINC_KEYS: readonly ReincKey[] = [...REINC_CLASSES.map((c) => classKey(c.id)), ...REINC_RACES.map((r) => raceKey(r.race))]

// ---- What the player keeps ----

/** One line of the priority list: this class or race, up to this rank. A line can be on the list twice (Monk to 1 early, to 3 later). */
export interface PriorityEntry {
  key: ReincKey
  rank: number
}

/** A rank the player set by hand, and when: a rank the log sees later wins over it. */
export interface HandRank {
  rank: number
  at: number
}

/** A reincarnation the player said they made (the log's are read from it, not kept). */
export interface ReincDone {
  at: number
  classes: ClassId[]
  race: string
  by: 'log' | 'hand'
}

/** Whether a class was at the level cap, when, and who said so: the player, or /who for the classes being played. */
export interface LevelSeen {
  capped: boolean
  /** Below the cap: at level 1 (or not far from it), not part way. Older files leave it out. */
  one?: boolean
  at: number
  by: 'hand' | 'who'
}

/** A race at the level cap or not, and when the player said so (Levelled on the plan). */
export interface RaceSeen {
  capped: boolean
  /** Below the cap: at level 1, not part way. */
  one?: boolean
  at: number
}

export interface ReincCharacter {
  hand: Partial<Record<ReincKey, HandRank>>
  /** The order the player wants ranks in; the plan is made from it. */
  priority: PriorityEntry[]
  /** Each class at the cap or not, as the player last said (Setup, or Levelled on the plan). A reincarnation after it sets the class back to level 1. */
  levels: Partial<Record<ClassId, LevelSeen>>
  /** Each race at the cap or not, as the player last said (Levelled on the plan). A reincarnation as it after that sets it back to level 1. */
  races: Partial<Record<string, RaceSeen>>
  /** The class every levelling trio keeps; '' for none. */
  anchor: ClassId | ''
  /** The player's main classes: levelled first after a reincarnation sets one to level 1. */
  mains: ClassId[]
  done: ReincDone[]
}

/** The most main classes: a trio. */
export const MAX_MAINS = 3

export const emptyReincCharacter = (): ReincCharacter => ({ hand: {}, priority: [], levels: {}, races: {}, anchor: '', mains: [], done: [] })

const isClassId = (v: unknown): v is ClassId => typeof v === 'string' && CLASS_TABLE.some((c) => c.id === v)
const isRace = (v: unknown): v is string => typeof v === 'string' && REINC_RACES.some((r) => r.race === v)
const isKey = (v: unknown): v is ReincKey => typeof v === 'string' && (REINC_KEYS as readonly string[]).includes(v)
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0

/** The longest priority list kept: every line three times over. */
export const MAX_PRIORITY = 3 * 32

/** A trio's classes, if they are three different classes. */
function trioOf(v: unknown): ClassId[] | null {
  if (!Array.isArray(v) || v.length !== 3 || !v.every(isClassId) || new Set(v).size !== 3) return null
  return [...v]
}

/** A priority list as the page sends it: null when a line is not one or the list is too long. */
export function sanitizePriority(v: unknown): PriorityEntry[] | null {
  if (!Array.isArray(v) || v.length > MAX_PRIORITY) return null
  const out: PriorityEntry[] = []
  for (const e of v) {
    const x = (e ?? {}) as Record<string, unknown>
    if (!isKey(x.key) || !Number.isInteger(x.rank) || (x.rank as number) < 1 || (x.rank as number) > REINC_RANKS) return null
    out.push({ key: x.key, rank: x.rank as number })
  }
  return out
}

/**
 * The priority list an older file's trios stand for (the planner kept trios before 2026-11-15): each
 * class and race where it first comes, up to the number of trios it is in. Those were ranks to add, so
 * this is right for lines planned from rank 0, which every line in them was.
 */
function priorityFromTrios(plans: unknown[]): PriorityEntry[] {
  const out: PriorityEntry[] = []
  for (const p of plans) {
    const x = (p ?? {}) as Record<string, unknown>
    const classes = trioOf(x.classes)
    if (!classes) continue
    const keys: ReincKey[] = [...classes.map(classKey), ...(isRace(x.race) ? [raceKey(x.race)] : [])]
    for (const k of keys) {
      const had = out.find((e) => e.key === k)
      if (had) had.rank = Math.min(REINC_RANKS, had.rank + 1)
      else out.push({ key: k, rank: 1 })
    }
  }
  return out.slice(0, MAX_PRIORITY)
}

/** A kept level's `one`, where it has one: only below the cap. */
const oneOf = (x: Record<string, unknown>): { one?: boolean } => (x.capped === false && typeof x.one === 'boolean' ? { one: x.one } : {})

/** What the file holds for a character, with anything it cannot use left out. */
export function sanitizeReincCharacter(v: unknown): ReincCharacter {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const hand: ReincCharacter['hand'] = {}
  if (o.hand && typeof o.hand === 'object')
    for (const [k, h] of Object.entries(o.hand as Record<string, unknown>)) {
      const r = h as Partial<HandRank> | null
      if (isKey(k) && r && Number.isInteger(r.rank) && r.rank! >= 0 && r.rank! <= REINC_RANKS && isTime(r.at)) hand[k] = { rank: r.rank!, at: r.at }
    }
  const priority = Array.isArray(o.priority) ? o.priority.flatMap((e) => sanitizePriority([e]) ?? []) : Array.isArray(o.plans) ? priorityFromTrios(o.plans) : []
  const levels: ReincCharacter['levels'] = {}
  if (o.levels && typeof o.levels === 'object')
    for (const [k, l] of Object.entries(o.levels as Record<string, unknown>)) {
      const x = (l ?? {}) as Record<string, unknown>
      if (isClassId(k) && typeof x.capped === 'boolean' && isTime(x.at) && (x.by === 'hand' || x.by === 'who')) levels[k] = { capped: x.capped, ...oneOf(x), at: x.at, by: x.by }
    }
  const races: ReincCharacter['races'] = {}
  if (o.races && typeof o.races === 'object')
    for (const [k, l] of Object.entries(o.races as Record<string, unknown>)) {
      const x = (l ?? {}) as Record<string, unknown>
      if (isRace(k) && typeof x.capped === 'boolean' && isTime(x.at)) races[k] = { capped: x.capped, ...oneOf(x), at: x.at }
    }
  const done = Array.isArray(o.done)
    ? o.done.flatMap((d): ReincDone[] => {
        const x = (d ?? {}) as Record<string, unknown>
        const classes = trioOf(x.classes)
        return classes && isTime(x.at) && (x.race === '' || isRace(x.race)) ? [{ at: x.at, classes, race: x.race as string, by: 'hand' }] : []
      })
    : []
  const mains = Array.isArray(o.mains) ? [...new Set(o.mains.filter(isClassId))].slice(0, MAX_MAINS) : []
  return { hand, priority: priority.slice(0, MAX_PRIORITY), levels, races, anchor: isClassId(o.anchor) ? o.anchor : '', mains, done }
}

// ---- Ranks ----

/** One rank the log saw given: the AA's name, the rank, when. */
export interface RankEvent {
  name: string
  rank: number
  at: number
}

/** What the log last said of each line: its rank and when. Refunds are not a thing for these AAs. */
export function loggedRanks(events: readonly RankEvent[]): Partial<Record<ReincKey, HandRank>> {
  const out: Partial<Record<ReincKey, HandRank>> = {}
  for (const e of events) {
    const k = reincKeyOf(e.name)
    if (!k) continue
    const had = out[k]
    if (!had || e.at >= had.at) out[k] = { rank: Math.min(REINC_RANKS, Math.max(0, e.rank)), at: e.at }
  }
  return out
}

export interface LineRank {
  rank: number
  /** Where the rank comes from: the log, the player, or nothing yet (rank 0). */
  from: 'log' | 'hand' | 'none'
  /** What the log says, for the page to show beside a rank set by hand. */
  logged: number
}

/** A line's rank: the newer of what the log saw and what the player set. */
export function rankOf(logged: HandRank | undefined, hand: HandRank | undefined): LineRank {
  const l = logged?.rank ?? 0
  if (hand && (!logged || hand.at >= logged.at)) return { rank: hand.rank, from: 'hand', logged: l }
  return logged ? { rank: l, from: 'log', logged: l } : { rank: 0, from: 'none', logged: 0 }
}

/** Class Completionist's rank: how many ranks every class AA has reached. */
export const completionistRank = (ranks: Partial<Record<ReincKey, LineRank>>): number => Math.min(...REINC_CLASSES.map((c) => ranks[classKey(c.id)]?.rank ?? 0))

/**
 * Race Completionist's rank: how many ranks every race AA has reached. Taken over the races the page
 * lists, so without Drakkin's; whether the game wants Drakkin too is not known.
 */
export const raceCompletionistRank = (ranks: Partial<Record<ReincKey, LineRank>>): number => Math.min(...REINC_RACES.map((r) => ranks[raceKey(r.race)]?.rank ?? 0))

/** Rank events of the four AAs one reincarnation gives come together; further apart than this, they are two. */
const ONE_REINCARNATION_MS = 2 * 60_000

/**
 * The reincarnations the log saw: rank events of class and race AAs close together, each run one
 * reincarnation with the classes and race in it. A run with no class in it (a race AA alone) is left out.
 */
export function loggedReincarnations(events: readonly RankEvent[]): ReincDone[] {
  const runs: ReincDone[] = []
  let last = -Infinity
  for (const e of [...events].sort((a, b) => a.at - b.at)) {
    const k = reincKeyOf(e.name)
    if (!k) continue
    if (e.at - last > ONE_REINCARNATION_MS) runs.push({ at: e.at, classes: [], race: '', by: 'log' })
    last = e.at
    const run = runs[runs.length - 1]
    if (k.startsWith('class:')) {
      const id = k.slice(6) as ClassId
      if (!run.classes.includes(id)) run.classes.push(id)
    } else run.race = k.slice(5)
  }
  return runs.filter((r) => r.classes.length > 0)
}

const sameTrio = (a: readonly ClassId[], b: readonly ClassId[]) => a.length === b.length && a.every((c) => b.includes(c))

/** Whether the log saw this trio reincarnated within a day of `at`: then a reincarnation the player says they made at `at` is that one. */
export function logSawIt(logged: readonly ReincDone[], classes: readonly ClassId[], at: number): boolean {
  const DAY = 24 * 3600_000
  return logged.some((l) => sameTrio(l.classes, classes) && Math.abs(l.at - at) < DAY)
}

/** The history to show: the log's reincarnations and the player's, newest first; one the player said and the log also saw (within a day) once. */
export function reincHistory(logged: readonly ReincDone[], said: readonly ReincDone[]): ReincDone[] {
  const fromHand = said.filter((h) => !logSawIt(logged, h.classes, h.at))
  return [...logged, ...fromHand].sort((a, b) => b.at - a.at)
}

/**
 * The hand ranks a reincarnation the player says they made sets: one more in each of its lines than
 * they have now, unless the log already saw it (2026-12-01: Reincarnated clicked seconds after the
 * game wrote the ranks put each line a rank too high, Gnome 3 for 2), when the log's ranks stand.
 */
export function doneRanks(keys: readonly ReincKey[], ranks: Partial<Record<ReincKey, Pick<LineRank, 'rank'>>>, logSaw: boolean, at: number): Partial<Record<ReincKey, HandRank>> {
  if (logSaw) return {}
  return Object.fromEntries(keys.map((k) => [k, { rank: Math.min(REINC_RANKS, (ranks[k]?.rank ?? 0) + 1), at }]))
}

/** Reincarnations left before every class has all three ranks: three a reincarnation, so a third of what is left, rounded up. */
export function reincarnationsLeft(ranks: Partial<Record<ReincKey, LineRank>>): { classes: number; races: number } {
  const left = (keys: ReincKey[]) => keys.reduce((n, k) => n + REINC_RANKS - (ranks[k]?.rank ?? 0), 0)
  return { classes: Math.ceil(left(REINC_CLASSES.map((c) => classKey(c.id))) / 3), races: left(REINC_RACES.map((r) => raceKey(r.race))) }
}

// ---- The XP penalty ----

/**
 * Levelling reincarnated classes and race takes more XP: 10% for each time one was reincarnated (past
 * rank 3 too, the player says: a reincarnation at rank 3 gains nothing but still counts), at the level
 * cap and below (50 when it was measured), and only while you play them. Measured 2026-11-15 from one character's log (the same mob at
 * the same level, kill for kill, before and after): a trio and race's first reincarnation cost 10% and
 * its second 20%, not the 40% and 80% that adding the four lines would give. Counting the most-
 * reincarnated of the classes and race you play fits both. That is this module's reading; a loadout
 * whose lines differ would tell it apart from an average, say.
 */
export const XP_PENALTY_PER_RANK = 10
/**
 * When the level cap went from 50 to 55: Rulers of Kunark, live 2026-12-08 at 11:00 Pacific. A class or
 * race said to be at the cap before then was at 50, so below the cap now (the player's call, 2026-12-08).
 * Reincarnation follows the cap (LEVEL_CAP), and so do the levels its XP penalty is on.
 */
export const CAP_RAISED_AT = Date.UTC(2026, 11, 8, 19)

// ---- Class levels ----

/** A class at the level cap or not, and what says so; null when nothing has. */
export interface ClassLevel {
  capped: boolean | null
  /** Below the cap and at level 1, where a reincarnation set it, not part way (at 50 from before Kunark). */
  one: boolean
  from: 'hand' | 'who' | 'reincarnated' | 'none'
}

/**
 * Each class at the cap or not: the newer of what was last seen and a reincarnation of it (which sets it
 * to level 1). Nothing said since the cap went up (CAP_RAISED_AT) leaves a class below it: at 50 if it was
 * said to be at the cap before then, or was never reincarnated; at level 1 if it was reincarnated and not
 * levelled since, or said to be below the old cap. The plan never levels the two together.
 */
export function classLevels(seen: ReincCharacter['levels'], reincs: readonly Pick<ReincDone, 'at' | 'classes'>[]): Record<ClassId, ClassLevel> {
  const out = {} as Record<ClassId, ClassLevel>
  for (const c of REINC_CLASSES) {
    const s = seen[c.id]
    const last = Math.max(-1, ...reincs.filter((r) => r.classes.includes(c.id)).map((r) => r.at))
    const newest = s && s.at >= last
    const old = !!s && s.at < CAP_RAISED_AT
    if (newest && s.capped && !old) out[c.id] = { capped: true, one: false, from: s.by }
    else if (newest && !s.capped) out[c.id] = { capped: false, one: s.one ?? old, from: s.by }
    else if (!newest && last >= 0) out[c.id] = { capped: false, one: true, from: 'reincarnated' }
    else out[c.id] = { capped: false, one: false, from: 'none' }
  }
  return out
}

/** A class or race at the level cap, below it (at 50 from before Kunark, or part way), or at level 1 from a reincarnation. */
export type RaceLevel = 'capped' | 'below' | 'one'
export const isRaceLevel = (v: unknown): v is RaceLevel => v === 'capped' || v === 'below' || v === 'one'

/**
 * A race's level: what the player last said (Levelled on the plan, or the chips on Setup), unless a
 * reincarnation as it came after, which sets it to level 1. Nothing said since the cap went up
 * (CAP_RAISED_AT) leaves it below, as the classes are; a reincarnation from before then was levelled
 * since, as far as anyone knows, so it is below too, not at level 1.
 */
export function raceLevel(race: string, said: ReincCharacter['races'], reincs: readonly Pick<ReincDone, 'at' | 'race'>[]): RaceLevel {
  const s = said[race]
  const last = Math.max(-1, ...reincs.filter((r) => r.race === race).map((r) => r.at))
  if (s && s.at >= last && s.at >= CAP_RAISED_AT) return s.capped ? 'capped' : s.one ? 'one' : 'below'
  return last >= CAP_RAISED_AT ? 'one' : 'below'
}

/** Whether a race is at the level cap (raceLevel). */
export const raceAtCap = (race: string, said: ReincCharacter['races'], reincs: readonly Pick<ReincDone, 'at' | 'race'>[]): boolean => raceLevel(race, said, reincs) === 'capped'

// ---- The plan ----

/** A reincarnation the plan makes: three classes and a race, and which of them the rankings did not ask for. */
export interface PlannedReinc {
  classes: ClassId[]
  /** '' when no race is known: the one played then gains the rank. */
  race: string
  /** Classes and race taken to make up the reincarnation: their ranks are done, it needs them for the races. */
  extra: ReincKey[]
  /** How many times each of its lines has been reincarnated, this one counted. */
  times: Partial<Record<ReincKey, number>>
}

/** A trio to level as: its classes, which of them are below the cap and level, and the XP penalty while it does. */
export interface LevelRun {
  classes: ClassId[]
  /** The classes below the cap, levelled by this trio. */
  levels: ClassId[]
  /** Which of those level from 1: the anchor aside, all of them or none. */
  fromOne: ClassId[]
  /** Slots left for any class reincarnated no more often than the trio's lines, when no class that needs levelling fits. */
  open: number
  race: string
  /** Whether the race is below the cap and levels too. */
  raceLevels: boolean
  /** Whether it levels from 1 (a reincarnation set it there), not from part way. */
  raceFromOne: boolean
  /** With the race. */
  penalty: number
  /** The classes' alone: lower when the race has been reincarnated more often than they have. */
  classPenalty: number
}

/** The levelling before a reincarnation (or after the last one, when `reinc` is null), then it. */
export interface PlanStage {
  runs: LevelRun[]
  reinc: PlannedReinc | null
}

export interface PlanInput {
  /** Reincarnations so far, by line: its rank, or more for a line reincarnated past rank 3. */
  times: Partial<Record<ReincKey, number>>
  priority: readonly PriorityEntry[]
  /** Below the cap: false. At it, or not known (taken as at it: the player's classes are levelled), anything else. */
  capped: Partial<Record<ClassId, boolean | null>>
  /** The classes below the cap that are at level 1, the rest being part way (at 50): never levelled in one trio. Left out, all of them. */
  fromOne?: readonly ClassId[]
  /** The class every levelling trio keeps; '' for none. */
  anchor: ClassId | ''
  /** The player's main classes: one below the cap is levelled before any other, and none is left at level 1 until the next reincarnation. */
  mains?: readonly ClassId[]
  /** The race played now, and whether it is at the cap (without `races`, every other race is taken as at it). */
  race: string
  raceCapped: boolean
  /**
   * Every race's level (a race left out is below the cap). With it, the plan levels races too: each
   * levelling trio plays a race below the cap, the one a reincarnation set to level 1 first, then the one
   * the next reincarnation needs, then the next in the player's order (the player, 2026-12-14).
   */
  races?: Partial<Record<string, RaceLevel>>
  /** The race of the last reincarnation made: it goes on to rank 3 before another race starts. */
  lastRace?: string
  /** When each class was last reincarnated (ms): of the classes below the cap now, the oldest has waited longest. */
  waitingSince?: Partial<Record<ClassId, number>>
}

/**
 * Classes waiting at level 1 (the anchor aside) before a reincarnation that call for a second levelling
 * session first: one trio after each reincarnation levels two of its three, so they pile up.
 */
export const CATCH_UP_WAITING = 3

/** The most reincarnations a plan runs to: every race three times over. */
const MAX_REINCS = 48

const isClassKey = (k: ReincKey): k is `class:${ClassId}` => k.startsWith('class:')
const classOfKey = (k: `class:${ClassId}`) => k.slice(6) as ClassId
const CLASS_ORDER = REINC_CLASSES.map((c) => c.id)
const hasStance = (c: ClassId, s: Stance) => reincClass(c).stances.includes(s)

/** The player's order of every class and of every race: those on the list first, in its order, then the rest in the game's order. */
export function rankedLines(priority: readonly PriorityEntry[]): { classes: ClassId[]; races: string[] } {
  const classes: ClassId[] = []
  const races: string[] = []
  for (const e of priority) {
    if (isClassKey(e.key)) {
      if (!classes.includes(classOfKey(e.key))) classes.push(classOfKey(e.key))
    } else if (!races.includes(e.key.slice(5))) races.push(e.key.slice(5))
  }
  for (const c of CLASS_ORDER) if (!classes.includes(c)) classes.push(c)
  for (const r of REINC_RACES) if (!races.includes(r.race)) races.push(r.race)
  return { classes, races }
}

/** When each class was last reincarnated, from the history (any order). */
export function lastReincarnated(history: readonly Pick<ReincDone, 'at' | 'classes'>[]): Partial<Record<ClassId, number>> {
  const out: Partial<Record<ClassId, number>> = {}
  for (const h of history) for (const c of h.classes) out[c] = Math.max(out[c] ?? -Infinity, h.at)
  return out
}

/** Reincarnations so far, by line: the rank, or how many the history shows when more (a line reincarnated at rank 3 gains nothing but still counts). */
export function reincTimes(ranks: Partial<Record<ReincKey, { rank: number }>>, history: readonly Pick<ReincDone, 'classes' | 'race'>[]): Partial<Record<ReincKey, number>> {
  const seen: Partial<Record<ReincKey, number>> = {}
  for (const h of history) for (const k of [...h.classes.map(classKey), ...(h.race ? [raceKey(h.race)] : [])]) seen[k] = (seen[k] ?? 0) + 1
  const out: Partial<Record<ReincKey, number>> = {}
  for (const k of REINC_KEYS) out[k] = Math.max(ranks[k]?.rank ?? 0, seen[k] ?? 0)
  return out
}

/** Every way to take `k` of `from`, in order. */
function combos<T>(from: readonly T[], k: number): T[][] {
  if (k === 0) return [[]]
  return from.flatMap((x, i) => combos(from.slice(i + 1), k - 1).map((rest) => [x, ...rest]))
}

/**
 * The whole plan, as the player plays it: every class and race starts at the cap (but those /who, a
 * reincarnation or the player says are below it). A reincarnation takes three classes at the cap and
 * a race at the cap, and sets all four to level 1. Then one levelling trio, as that race: the anchor
 * class (the player's choice, in every levelling trio) and two classes at level 1, which brings the
 * race and those two back to the cap; the third waits at level 1 for a later trio. When too few
 * classes are at the cap for the next reincarnation, another levelling trio comes first, as the race
 * played then.
 *
 * Classes go round (the player, 2026-11-18: with the anchor at rank 3 every levelling trio costs its
 * 30% anyway, so no class is taken further than the rest): each reincarnation takes the three classes
 * at the cap reincarnated fewest times, the player's order breaking ties, so every class gets rank 1
 * before any gets rank 2, and rank 2 before rank 3. Races don't (the player, the same day): the race of
 * the last reincarnation goes again until it is at rank 3, then the next in the player's order still
 * below it. The anchor takes its turn only while one more leaves it below the most-reincarnated class (the
 * player's rule). With every race at rank 3 the reincarnations end; races take three times as many
 * reincarnations as classes, so classes are reincarnated past rank 3 on the way, still in turn. Last,
 * levelling trios (as the last race) bring every class still below the cap back to it.
 *
 * A levelling trio's two places go first to a stance, evasive or defensive, from one class, not two
 * (the second adds nothing and leaves the next trio without one), and from a class that adds no XP
 * penalty to the anchor's and race's (the player, 2026-11-30: stance matters while levelling, not for
 * reincarnating, so a class with one may level before a class that waited longer). Then they go to the
 * classes that have waited at level 1 longest, those below it before the plan by when they were
 * reincarnated (the player, 2026-12-01: oldest first, after the main classes) (the player's
 * example: reincarnate Monk, Ranger and Berserker as Ogre, level Ranger and Berserker; reincarnate
 * Necromancer, Shaman and Paladin as Gnome, level Monk and Shaman; reincarnate Druid, Warrior and
 * Magician as Kerran, level Necromancer and Paladin). Between classes that have waited as long, the
 * pair that: has the most classes still below rank 3, carries the least XP penalty (10% for each
 * reincarnation of the most-reincarnated of the trio and race), has evasive stance rather than
 * defensive, has been reincarnated least, and comes highest in the player's order.
 *
 * With the player's race levels (`races`), races at 50 level too (the player, 2026-12-14): every levelling
 * trio plays a race below the cap (pickRace), a reincarnation waits for its race to reach the cap, and the
 * plan ends when every race is at it as well as every class.
 *
 * A trio never levels a class at level 1 beside one at 50 (the player, 2026-12-16: levelling from 1 is
 * wasted on a class at 50 already). The race a reincarnation set to level 1 levels with classes at level 1;
 * a race at 50 with the classes at 50, until none is left. Two classes that can go together come before
 * one alone, and a main class below the cap decides unless the race is at level 1.
 *
 * A trio that would still have no stance brings a class with one that is at the cap (adding no penalty) in
 * place of the class that has waited least, never of a main (the player, 2026-12-02). Once the last
 * reincarnation is made, two classes level together without one instead (the player, 2026-12-31).
 *
 * When three or more classes wait at level 1 before a reincarnation, a second levelling trio comes
 * first, one at most (the player, 2026-12-01: a double levelling session to catch up). Only when it levels
 * two classes with a stance in the trio (the player, 2026-12-31): one that would level a class alone waits,
 * as the next reincarnation sets a class with a stance to level 1 to go with it. (When that reincarnation
 * needs its race or a third class levelled, a trio comes first whoever is waiting.)
 *
 * The player's main classes come before all of that (the player, 2026-11-30: a main class can't wait at
 * level 1 for a reincarnation or two): a levelling trio takes every main below the cap it has room for,
 * and while one is still below the cap another levelling trio comes before the next reincarnation.
 */
export function makePlan(input: PlanInput): PlanStage[] {
  const order = rankedLines(input.priority)
  const times: Partial<Record<ReincKey, number>> = {}
  for (const k of REINC_KEYS) times[k] = input.times[k] ?? 0
  const tc = (c: ClassId) => times[classKey(c)]!
  const tr = (r: string) => (r ? times[raceKey(r)]! : 0)
  const atCap: Partial<Record<ClassId, boolean>> = {}
  /** The classes below the cap at level 1; the others below it are part way. */
  const atOne = new Set<ClassId>()
  for (const c of CLASS_ORDER) {
    atCap[c] = input.capped[c] !== false
    if (!atCap[c] && (!input.fromOne || input.fromOne.includes(c))) atOne.add(c)
  }
  // Races: each one's level when the player's are known, else the one played and every other at the cap.
  const tracked = !!input.races
  const raceLvl: Partial<Record<string, RaceLevel>> = {}
  for (const r of REINC_RACES) raceLvl[r.race] = tracked ? (input.races![r.race] ?? 'below') : 'capped'
  if (input.race && (!tracked || !raceLvl[input.race])) raceLvl[input.race] = input.raceCapped ? 'capped' : tracked ? 'below' : 'one'
  const raceCapped = (r: string) => raceLvl[r] === 'capped'
  let race = input.race
  let lastRace = input.lastRace ?? ''
  const anchor = input.anchor
  const pos = (c: ClassId) => order.classes.indexOf(c)
  const needs = (c: ClassId) => tc(c) < REINC_RANKS
  /** When each class below the cap went to level 1: the number of the reincarnation, -1 for before the plan. */
  const since: Partial<Record<ClassId, number>> = {}
  // Below the cap already: in the order they were reincarnated (the player, 2026-12-01), oldest first, all
  // before the plan's own; one reincarnation's classes waited as long, and a class with no time the longest.
  const when = (c: ClassId) => input.waitingSince?.[c] ?? -Infinity
  const ages = [...new Set(CLASS_ORDER.filter((c) => !atCap[c]).map(when))].sort((a, b) => a - b)
  for (const c of CLASS_ORDER) if (!atCap[c]) since[c] = ages.indexOf(when(c)) - ages.length
  const mains = (input.mains ?? []).filter((c) => c !== anchor)
  const isMain = (c: ClassId) => mains.includes(c)
  const mainWaiting = () => mains.some((c) => !atCap[c])
  const stanceOf = (cs: readonly ClassId[]) => (cs.some((c) => hasStance(c, 'evasive')) ? 2 : cs.some((c) => hasStance(c, 'defensive')) ? 1 : 0)

  /** The class at the cap to bring along for what it has: not in the trio, adding no penalty, reincarnated least. */
  const carryFor = (trio: readonly ClassId[], floor: number, has: (c: ClassId) => boolean): ClassId | undefined =>
    order.classes.filter((c) => !trio.includes(c) && atCap[c] && tc(c) <= floor && has(c)).sort((a, b) => tc(a) - tc(b))[0]

  /**
   * The classes a trio as `as` may level together, all at level 1 or all part way: as the anchor when it
   * levels too, at level 1 with a race at level 1, as the first main below the cap, part way with a race
   * part way; else both, for the score to choose. A single class gives way to two that can go together.
   */
  const together = (as: string, below: readonly ClassId[]): ClassId[][] => {
    const ones = below.filter((c) => atOne.has(c))
    const part = below.filter((c) => !atOne.has(c))
    if (!ones.length || !part.length) return [[...below]]
    if (anchor && !atCap[anchor]) return [atOne.has(anchor) ? ones : part]
    if (as && raceLvl[as] === 'one') return [ones]
    const main = mains.find((c) => !atCap[c])
    if (main) return [atOne.has(main) ? ones : part]
    if (as && !raceCapped(as)) return [part]
    const places = anchor ? 2 : 3
    const fits = Math.max(Math.min(places, ones.length), Math.min(places, part.length))
    return [ones, part].filter((g) => Math.min(places, g.length) === fits)
  }

  const unfinished = () => order.classes.some(needs) || order.races.some((r) => tr(r) < REINC_RANKS)

  /** One levelling trio as `as`: the anchor and the best classes below the cap. Nothing is levelled until `play`. */
  const levelRun = (as: string): LevelRun => {
    const fixed: ClassId[] = anchor ? [anchor] : []
    const below = order.classes.filter((c) => !fixed.includes(c) && !atCap[c])
    const raceT = tr(as)
    const penalty = (cs: readonly ClassId[]) => Math.max(raceT, ...cs.map(tc))
    const score = (pick: ClassId[]): number[] => {
      const trio = [...fixed, ...pick]
      const waited = pick.map((c) => since[c] ?? -1)
      // The stance a class brings counts only when it adds no XP penalty to what the anchor, race and mains carry.
      const floor = penalty([...fixed, ...pick.filter(isMain)])
      return [
        -pick.filter(isMain).length,
        // Stance matters while levelling, not for reincarnating (the player, 2026-11-30): it beats waiting longest.
        // Any stance, evasive or defensive: preferring evasive here would keep the defensive classes waiting.
        -Math.min(1, stanceOf(trio.filter((c) => fixed.includes(c) || isMain(c) || tc(c) <= floor))),
        // A second class with a stance adds nothing to the trio, and the trio after may lack one (the player, 2026-11-30).
        Math.max(0, trio.filter((c) => hasStance(c, 'evasive') || hasStance(c, 'defensive')).length - 1),
        waited.length ? Math.max(...waited) : -1,
        waited.reduce((n, w) => n + w, 0),
        -pick.filter(needs).length,
        penalty(trio),
        Math.max(0, ...pick.map(tc)),
        -stanceOf(trio),
        pick.reduce((n, c) => n + tc(c), 0),
        pick.reduce((n, c) => n + pos(c), 0)
      ]
    }
    const better = (a: number[], b: number[]) => {
      const i = a.findIndex((x, j) => x !== b[j])
      return i >= 0 && a[i] < b[i]
    }
    let pick: ClassId[] = []
    let best: number[] | null = null
    for (const group of together(as, below))
      for (const c of combos(group, Math.min(3 - fixed.length, group.length))) {
        const s = score(c)
        if (!best || better(s, best)) [pick, best] = [c, s]
      }
    const classes = [...fixed, ...pick]
    // A place nothing below the cap fills: a class at it with the stance the trio lacks, adding no penalty.
    const floor = penalty(classes)
    for (const s of ['evasive', 'defensive'] as const) {
      if (classes.length >= 3 || stanceOf(classes) >= (s === 'evasive' ? 2 : 1)) continue
      const carry = carryFor(classes, floor, (c) => hasStance(c, s))
      if (carry) classes.push(carry)
    }
    // Still no stance: the class that has waited least (never a main) gives its place to one at the cap (the player,
    // 2026-12-02). Not after the last reincarnation, where that only makes more trios (the player, 2026-12-31).
    if (stanceOf(classes) === 0 && unfinished() && pick.some((c) => !isMain(c))) {
      const carry = carryFor(classes, floor, (c) => stanceOf([c]) > 0)
      const out = pick.filter((c) => !isMain(c)).sort((a, b) => since[b]! - since[a]! || pos(b) - pos(a))[0]
      if (carry && pick.length > 1) classes[classes.indexOf(out)] = carry
    }
    const levels = classes.filter((c) => !atCap[c])
    const fromOne = levels.filter((c) => atOne.has(c))
    const raceLevels = !!as && !raceCapped(as)
    const raceFromOne = !!as && raceLvl[as] === 'one'
    const classPenalty = XP_PENALTY_PER_RANK * Math.max(0, ...classes.map(tc))
    return { classes, levels, fromOne, open: 3 - classes.length, race: as, raceLevels, raceFromOne, penalty: Math.max(classPenalty, XP_PENALTY_PER_RANK * raceT), classPenalty }
  }

  /** Plays a levelling trio: its classes and race are at the cap after it, and its race is the one played. */
  const play = (run: LevelRun): LevelRun => {
    for (const c of run.classes) {
      atCap[c] = true
      atOne.delete(c)
    }
    race = run.race
    if (race) raceLvl[race] = 'capped'
    return run
  }

  /**
   * The race the next reincarnation takes, at the cap or not: the last one's until it is at rank 3, then
   * the first in the player's order still below rank 3, else the one reincarnated least. Without the
   * player's race levels, only races at the cap are taken (but the last one's, which is waited for).
   */
  const nextRace = (): string => {
    const going = lastRace && tr(lastRace) < REINC_RANKS ? lastRace : ''
    if (going) return going
    const pool = tracked ? order.races : order.races.filter(raceCapped)
    return pool.find((x) => tr(x) < REINC_RANKS) || [...pool].sort((a, b) => tr(a) - tr(b))[0] || ''
  }

  /**
   * The race a levelling trio plays (the player, 2026-12-14: level the races at 50 too): the one a
   * reincarnation just set to level 1, then the one the next reincarnation needs, then the one played
   * now while it is below the cap, then the next below it in the player's order, those adding no XP
   * penalty over the anchor's first and those still to be reincarnated before those done. Without the
   * player's race levels, the race played now.
   */
  const pickRace = (): string => {
    if (!tracked) return race
    if (race && raceLvl[race] === 'one') return race
    const need = nextRace()
    if (need && !raceCapped(need)) return need
    if (race && !raceCapped(race)) return race
    const floor = anchor ? tc(anchor) : 0
    const below = order.races.filter((x) => !raceCapped(x))
    const key = (x: string) => [raceLvl[x] === 'one' ? 0 : 1, tr(x) > floor ? tr(x) : 0, tr(x) >= REINC_RANKS ? 1 : 0, order.races.indexOf(x)]
    const first = (a: string, b: string) => {
      const [ka, kb] = [key(a), key(b)]
      const i = ka.findIndex((x, j) => x !== kb[j])
      return i < 0 ? 0 : ka[i] - kb[i]
    }
    return below.sort(first)[0] ?? race
  }

  /** One levelling trio as the race pickRace chooses, which is played from then on. */
  const levelAs = (): LevelRun => play(levelRun(pickRace()))

  /** The next reincarnation from the classes and races at the cap; null when too few are. */
  const nextReinc = (): PlannedReinc | null => {
    const most = Math.max(0, ...CLASS_ORDER.filter((c) => c !== anchor).map(tc))
    const allowed = (c: ClassId) => c !== anchor || tc(c) < most
    const ok = (c: ClassId) => atCap[c] && allowed(c)
    const classes = order.classes
      .filter(ok)
      .sort((a, b) => tc(a) - tc(b) || pos(a) - pos(b))
      .slice(0, 3)
    const extra: ReincKey[] = classes.filter((c) => !needs(c)).map(classKey)
    const r = nextRace()
    if (classes.length < 3 || !r || !raceCapped(r)) return null
    if (tr(r) >= REINC_RANKS) extra.push(raceKey(r))
    return { classes, race: r, extra, times: {} }
  }

  const stages: PlanStage[] = []
  /** Levelling trios until no main class is below the cap (two at most: a trio holds at least one). */
  const levelMains = (into: LevelRun[]) => {
    for (let n = 0; mainWaiting() && n < MAX_MAINS; n++) into.push(levelAs())
    return into
  }
  // Levelling under way now (the race played is below the cap, or a main class is): finished first.
  let runs: LevelRun[] = levelMains(race && !raceCapped(race) ? [levelAs()] : [])
  const waiting = () => CLASS_ORDER.filter((c) => c !== anchor && !atCap[c]).length
  while (stages.length < MAX_REINCS && unfinished()) {
    // Too many classes at level 1: one more levelling session before the reincarnation, never a third in a row (the player, 2026-12-01).
    // One that would level a single class waits for the reincarnation to bring it a partner (the player, 2026-12-31).
    if (runs.length < 2 && waiting() >= CATCH_UP_WAITING) {
      const run = levelRun(pickRace())
      if (run.levels.filter((c) => c !== anchor).length >= 2) runs.push(play(run))
    }
    let reinc = nextReinc()
    for (let n = 0; !reinc && n < CLASS_ORDER.length; n++) {
      runs.push(levelAs())
      reinc = nextReinc()
    }
    if (!reinc) break
    const keys = [...reinc.classes.map(classKey), raceKey(reinc.race)]
    for (const k of keys) times[k]! += 1
    reinc.times = Object.fromEntries(keys.map((k) => [k, times[k]]))
    for (const c of reinc.classes) {
      ;[atCap[c], since[c]] = [false, stages.length]
      atOne.add(c)
    }
    raceLvl[reinc.race] = 'one'
    race = lastRace = reinc.race
    stages.push({ runs, reinc })
    runs = levelMains([levelAs()])
  }
  // Then every class back to the cap, and every race too when their levels are known: the plan ends with all
  // of them at the cap, the anchor in each trio still.
  const racesBelow = () => tracked && REINC_RACES.some((r) => !raceCapped(r.race))
  for (let n = 0; (CLASS_ORDER.some((c) => !atCap[c]) || racesBelow()) && n < CLASS_ORDER.length + REINC_RACES.length; n++) runs.push(levelAs())
  if (runs.length) stages.push({ runs, reinc: null })
  return stages
}

// ---- A trio's notes ----

export interface TrioNotes {
  evasive: ClassId[]
  defensive: ClassId[]
  wis: ClassId[]
  int: ClassId[]
  /** Casters on both stats: each class's mana comes from its own, so neither gets all the trio's gear. */
  mixed: boolean
}

export const reincClass = (id: ClassId): ReincClass => REINC_CLASSES.find((c) => c.id === id)!

/** What a trio has of the things a planner weighs: the stances, and which stat its mana comes from. */
export function trioNotes(classes: readonly ClassId[]): TrioNotes {
  const cs = classes.map(reincClass)
  const wis = cs.filter((c) => c.mana === 'WIS').map((c) => c.id)
  const int = cs.filter((c) => c.mana === 'INT').map((c) => c.id)
  return {
    evasive: cs.filter((c) => c.stances.includes('evasive')).map((c) => c.id),
    defensive: cs.filter((c) => c.stances.includes('defensive')).map((c) => c.id),
    wis,
    int,
    mixed: wis.length > 0 && int.length > 0
  }
}

// ---- What the page shows ----

export interface ReincState {
  character: string
  /** Every line's rank, by key. */
  ranks: Partial<Record<ReincKey, LineRank>>
  completionist: number
  raceCompletionist: number
  /** The order the player wants ranks in. */
  priority: PriorityEntry[]
  /** Each class at the level cap or not, as far as anything says. */
  levels: Record<ClassId, ClassLevel>
  /** The race being played (the last reincarnation's, else the record's) and whether it is at the cap. */
  race: { name: string; capped: boolean }
  /** Every race's level, as far as anything says. */
  races: Record<string, RaceLevel>
  /** The class every levelling trio keeps; '' for none. */
  anchor: ClassId | ''
  /** The player's main classes, levelled first. */
  mains: ClassId[]
  /** Reincarnations made, newest first. */
  history: ReincDone[]
  /** Tokens of Reincarnation in the inventory export; null without one. */
  tokens: { count: number; modified: number } | null
  /** The first line of the oldest log read. */
  logFrom: number
}

/** The token's name, as the inventory export lists it. */
const TOKEN = 'token of reincarnation'

/** Tokens of Reincarnation in an inventory export: bags, bank, shared bank, depot and Storage. */
export function tokenCount(inv: Pick<Inventory, 'bags' | 'bank' | 'sharedBank' | 'depot' | 'keyRing'>): number {
  let n = 0
  for (const it of [...inv.bags, ...inv.bank, ...inv.sharedBank, ...inv.depot]) if (it.name.trim().toLowerCase() === TOKEN) n += it.count || 1
  for (const k of inv.keyRing) if (k.name.trim().toLowerCase() === TOKEN) n++
  return n
}
