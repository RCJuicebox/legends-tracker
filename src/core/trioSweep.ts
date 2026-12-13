import { CLASS_TABLE } from '../shared/game/classes'
import { ANY_SLOT, canWear, handWeights, isTwoHanded, score, type HandWeights, type Restrictions, type Wearer, type Weights } from './gearFinder'
import { DOUBLE_ATTACK, DUAL_WIELD, doubleAttackChance, dualWieldChance, handSwings, TRIPLE_ATTACK, tripleAttackChance, TRIPLE_CLASSES } from './combatModel'
import { optimizeGear, type Piece, type Plan } from './gearOptimizer'
import { scaledStats, type ItemStats } from './inventory'
import { optionsOf, type GearInput } from './gearWork'
import { optimizePetGear, petMelee, PET_ROLE_PRESETS, petWeights, type PetPiece, type PetProfile } from './pets'
import type { ClassFactors } from './statValue'

// Every trio (Gear › What can go, Dan 2026-12-07: "get rid of items that aren't bis for any trio"): the
// optimiser's best use of what the character owns, worked out for every three-class trio under each
// role preset. A piece or a Storage exaltation that none of those sets wears is not best in slot for
// any trio, and can go. The trios are judged at the level cap, with the character's race, stats and
// melee (for worn effects and procs) and AC as if under the soft cap, every piece as if merged to +10
// (SWEEP_MERGE). Each hand's weapon counts as
// often as it swings for that trio (trioHands): counted alike, a pair of one-handers outscored a
// Berserker's two-hander (Dan, 2026-12-07: Cudgel of the Fool marked to go).
//
// Focus effects are not in those searches: a focus is worth what it does to the spells a trio casts,
// and the app knows the casting of only the trio played. Instead the best focus owned in each line is
// kept for each class that may wear it, so a caster's best and a warrior's best both stay.

/** The role presets each trio can be judged under (statValue.ts's ROLE_PRESETS), and Custom: the weights the player set on Gear's optimiser. */
export const SWEEP_ROLES = ['Balanced', 'Tank', 'Melee', 'Caster', 'Custom'] as const
export type SweepRole = (typeof SWEEP_ROLES)[number]

/** The roles judged until the player picks (Dan, 2026-12-12, asked for the choice): every preset, Custom off. */
export const DEFAULT_SWEEP_ROLES: readonly SweepRole[] = ['Balanced', 'Tank', 'Melee', 'Caster']

/** The roles picked, in SWEEP_ROLES' order: what is not a role dropped, the defaults when none is left. */
export function sweepRolesOf(v: unknown): SweepRole[] {
  const picked = Array.isArray(v) ? SWEEP_ROLES.filter((r) => v.includes(r)) : []
  return picked.length ? picked : [...DEFAULT_SWEEP_ROLES]
}

/** The level trios are judged at. */
export const SWEEP_LEVEL = 50

/**
 * The merge level every piece is also judged at (Dan, 2026-12-07: "as if every weapon was either the
 * same mote level or always +10"): motes take any item up, so an unmerged Fangol is weighed as the +10
 * it can become, not lost to a Monsoon +5 that is merged and it is not. Every search runs twice, at +10
 * and as merged now, and a piece either set wears stays (Dan, "do the cautious version"): a +8 that
 * loses to an unmerged piece at +10 is not thrown away with its motes.
 */
export const SWEEP_MERGE = 10

/** The reasons' words for each pass. */
export const SWEEP_PASSES = { full: `at +${SWEEP_MERGE}`, now: 'as merged now' } as const

/** Pieces with their stats at SWEEP_MERGE, from their base stats; a piece whose base is unknown keeps its own. */
export function atSweepMerge<P extends { item: { name: string }; stats: ItemStats | null }>(pieces: P[], baseOf: (name: string) => ItemStats | null): P[] {
  return pieces.map((p) => {
    const base = p.stats ? baseOf(p.item.name) : null
    return base ? { ...p, stats: scaledStats(base, SWEEP_MERGE) } : p
  })
}

/** Every trio of three different classes, by class id, each in class-number order: 560 of them. */
export function allTrios(): string[][] {
  const ids = CLASS_TABLE.map((c) => c.id as string)
  const out: string[][] = []
  for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) for (let c = b + 1; c < ids.length; c++) out.push([ids[a], ids[b], ids[c]])
  return out
}

/** One search of the sweep: a trio under a role, with that role's weights at that trio's numbers. */
export interface SweepJob {
  trio: string[]
  role: SweepRole
  weights: Weights
  /** How much each hand's weapon counts for this trio (trioHands); the input's when absent. */
  hands?: HandWeights | null
  /** Which merge levels the search judged at, for its reasons: "at +10" or "as merged now". */
  merge?: string
}

/** A class's caps at SWEEP_LEVEL in the skills that decide how often each hand swings. */
export interface SwingCaps {
  dualWield: number
  doubleAttack: number
  tripleAttack: number
}

/**
 * How much each hand's weapon counts for a trio at SWEEP_LEVEL, as Gear's own hands from the log: the
 * main hand every round with its double and triple attacks, the offhand when dual wield comes up, each
 * skill at the best cap among the trio's classes. A trio that cannot dual wield counts the main hand
 * only. `scale` raises both (Gear's "Weapons: best ratio first").
 */
export function trioHands(trio: string[], caps: Record<string, SwingCaps>, ambidexterity = 0, scale = 1): HandWeights {
  const best = (k: keyof SwingCaps) => Math.max(0, ...trio.map((c) => caps[c]?.[k] ?? 0))
  const da = best('doubleAttack')
  const double = doubleAttackChance(da, SWEEP_LEVEL)
  const triple = trio.some((c) => TRIPLE_CLASSES.includes(c)) ? tripleAttackChance(best('tripleAttack')) : 0
  const dual = dualWieldChance(best('dualWield'), SWEEP_LEVEL, ambidexterity)
  const h = handWeights(handSwings({ double, triple, dual, doubleSkill: da }))
  return { main: h.main * scale, off: h.off * scale }
}

/** SwingCaps from a class's skill caps (the stats:caps channel's skills). */
export function swingCapsOf(skills: { id: number; cap: number }[]): SwingCaps {
  const cap = (id: number) => skills.find((s) => s.id === id)?.cap ?? 0
  return { dualWield: cap(DUAL_WIELD), doubleAttack: cap(DOUBLE_ATTACK), tripleAttack: cap(TRIPLE_ATTACK) }
}

/** What one search's set wears: places in the input's pieces (hosts) and exaltations. */
export interface SweepUse {
  pieces: number[]
  exaltations: number[]
}

/** The pieces and exaltations a plan wears, as places in `input`'s lists. */
export function usedIn(plan: Plan, input: Pick<GearInput, 'pieces' | 'exaltations'>): SweepUse {
  const pieces = new Set<number>()
  const exaltations = new Set<number>()
  for (const p of plan.after) {
    if (!p) continue
    const i = input.pieces.indexOf(p.host ?? p)
    if (i >= 0) pieces.add(i)
    if (p.exalt) {
      const e = input.exaltations.indexOf(p.exalt)
      if (e >= 0) exaltations.add(e)
    }
  }
  return { pieces: [...pieces], exaltations: [...exaltations] }
}

/** The searches of `jobs`, one after another: `input` with each job's trio and weights. */
export function runSweepJobs(input: GearInput, jobs: SweepJob[]): SweepUse[] {
  return jobs.map((j) => {
    const wearer: Wearer = { classes: j.trio, race: input.wearer.race, level: SWEEP_LEVEL }
    const job: GearInput = { ...input, wearer, weights: j.weights, hands: j.hands === undefined ? input.hands : j.hands, locks: [] }
    return usedIn(optimizeGear(optionsOf(job)), job)
  })
}

/** Why an item stays. */
export interface Kept {
  why: string
}

/** A focus an owned item or Storage exaltation carries, with what the focus is. */
export interface FocusCarrier {
  name: string
  focus: string
  line: string
  /** The line's name as Gear shows it ("Casting speed · beneficial"). */
  label: string
  eff: number
  r: Restrictions | null
}

const CLASS_NAME = Object.fromEntries(CLASS_TABLE.map((c) => [c.id as string, c.name as string]))
const CLASS_CODE = Object.fromEntries(CLASS_TABLE.map((c) => [c.id as string, c.code as string]))

/** "War/Clr/Shm". */
export const trioName = (trio: string[]): string =>
  trio
    .map((c) => {
      const code = CLASS_CODE[c] ?? c
      return code.slice(0, 1) + code.slice(1).toLowerCase()
    })
    .join('/')

/**
 * The best focus owned in each line for each class that may wear it: every carrier with that best
 * (ties all stay), named by the first class it is best for.
 */
export function bestFocusCarriers(carriers: FocusCarrier[]): Map<string, Kept> {
  const out = new Map<string, Kept>()
  const lines = new Map<string, FocusCarrier[]>()
  for (const c of carriers) if (c.eff > 0) lines.set(c.line, [...(lines.get(c.line) ?? []), c])
  for (const list of lines.values()) {
    for (const cls of CLASS_TABLE) {
      const who: Wearer = { classes: [cls.id], race: '', level: SWEEP_LEVEL }
      const mine = list.filter((c) => !c.r || canWear(c.r, who, ANY_SLOT))
      const best = Math.max(0, ...mine.map((c) => c.eff))
      for (const c of mine) if (c.eff === best && !out.has(c.name)) out.set(c.name, { why: `the best ${c.label} focus you own for a ${CLASS_NAME[cls.id]} (${c.focus})` })
    }
  }
  return out
}

// ---- pets ----
//
// A pet's best set keeps what it wears too (Dan, 2026-12-07: "All pets are warriors ... Use the mage pet
// as the example which has all 10 slots available"). The pet optimiser (pets.ts) is run for the mage's
// newest pet of each element with 10 slots, under each pet role, and its best weapons are kept besides
// (top 3 one-handers and a two-hander); what the character's pet wears now is kept too. A pet wears what its own
// classes or its owner's could: here the pet's (Warrior and a second class, by its summon page: Greater
// Conjuration: Earth is a Ranger too) and the Magician's, not the other two of the owner's trio.

/** How many items the sweep's pet holds (Dan's figure for the mage pet). */
export const PET_SWEEP_SLOTS = 10
/** The class whose pets the sweep dresses. */
export const PET_SWEEP_OWNER = 'mag'

/** A pet to dress: its wiki profile and its classes' stat factors at its level. */
export interface PetSweepPet {
  profile: PetProfile
  factors: Record<string, ClassFactors>
}

/** Pages tried a kind of pet before it is left out: its newest summon, then the one before. */
const PET_TRIES = 2

/**
 * The pets to dress: per kind ("Greater Conjuration: Earth" is an Earth pet; a spell with no colon is its
 * own kind), the newest spells first, PET_TRIES of them, to take the first whose wiki page reads. A
 * Magician's four elements come out as four pets, each a Warrior with a second class of its own.
 */
export function petSweepSpells(spells: { spell: string; level: number }[]): string[][] {
  const kinds = new Map<string, { spell: string; level: number }[]>()
  for (const s of spells) {
    const kind = s.spell.includes(': ') ? s.spell.slice(s.spell.lastIndexOf(': ') + 2) : s.spell
    kinds.set(kind, [...(kinds.get(kind) ?? []), s])
  }
  return [...kinds.values()].map((list) =>
    [...list]
      .sort((a, b) => b.level - a.level)
      .slice(0, PET_TRIES)
      .map((s) => s.spell)
  )
}

/**
 * Fists to measure weapons against: many pets swing harder with a middling weapon (Dan, 2026-12-07:
 * "many pets use weapons like Dagas because it's a decent ratio War weapon") where a mage's own fists
 * beat it. Modest, not empty: against nothing every weapon's gain is so large its stats stop counting,
 * and Dagas (AC 20, HP 100) is kept for its stats as much as its ratio.
 */
const MODEST_FISTS = { damage: 8, delay: 30, bonus: 0, dualWield: 0 }
/** Weapons kept per pet and role: "keep top 3 one handers and a 2 hander" (Dan, 2026-12-07). */
const KEEP_ONE_HANDERS = 3
const KEEP_TWO_HANDERS = 1

/**
 * The weapons a pet would hold, best first, each worth its main-hand swing against MODEST_FISTS (Gear ›
 * Pet's ratio rule) plus its stats and haste by the pet's weights.
 */
export function petWeaponRanking(pieces: PetPiece[], wearer: Wearer, weights: Weights, level: number, twoHanded: boolean): PetPiece[] {
  const stat = { ...weights, haste: 0, ratio: 0, rangedRatio: 0 }
  const bare = petMelee(MODEST_FISTS, level, null, null)
  const worth = (p: PetPiece) => {
    const w = { damage: p.stats.damage ?? 0, delay: p.stats.delay ?? 0, twoHanded }
    return weights.ratio * 100 * (petMelee(MODEST_FISTS, level, w, null) / bare - 1) + score(p.stats, stat) + weights.haste * (p.stats.haste ?? 0)
  }
  const seen = new Set<string>()
  return pieces
    .filter((p) => !p.noPet && p.stats.damage && p.stats.delay && isTwoHanded(p.r) === twoHanded && canWear(p.r, wearer, 'Primary'))
    .map((p) => ({ p, v: worth(p) }))
    .sort((x, y) => y.v - x.v)
    .map((x) => x.p)
    .filter((p) => !seen.has(p.item.name) && !!seen.add(p.item.name))
}

/**
 * What the pets' best sets wear, by item name, with why; and how many searches that took. Cautious by
 * design: each pet is dressed under each pet role, its best weapons are kept besides (KEEP_ONE_HANDERS
 * and KEEP_TWO_HANDERS), and it may wear anything up to the level cap (its own level would leave out what
 * it may grow into).
 */
export function petSweepKeeps(pieces: PetPiece[], pets: PetSweepPet[]): { keep: Map<string, Kept>; searches: number } {
  const keep = new Map<string, Kept>()
  const add = (name: string, why: string) => !keep.has(name) && keep.set(name, { why })
  let searches = 0
  for (const { profile, factors } of pets) {
    const wearer: Wearer = { classes: [...new Set([...profile.classes, PET_SWEEP_OWNER])], race: '', level: SWEEP_LEVEL }
    for (const [role, preset] of Object.entries(PET_ROLE_PRESETS)) {
      const weights = petWeights(preset, profile, factors)
      const plan = optimizePetGear({ pieces, current: [], capacity: PET_SWEEP_SLOTS, wearer, weights, melee: profile.melee, level: profile.level })
      searches++
      for (const c of plan.chosen) add(c.piece.item.name, `the ${profile.spell} pet's best set wears it (${role})`)
      const ones = petWeaponRanking(pieces, wearer, weights, profile.level, false).slice(0, KEEP_ONE_HANDERS)
      const twos = petWeaponRanking(pieces, wearer, weights, profile.level, true).slice(0, KEEP_TWO_HANDERS)
      searches += 2
      ones.forEach((p, i) => add(p.item.name, `one of the ${profile.spell} pet's best ${KEEP_ONE_HANDERS} one-handers (${role}, #${i + 1})`))
      for (const p of twos) add(p.item.name, `the ${profile.spell} pet's best two-hander (${role})`)
    }
  }
  return { keep, searches }
}

/** What the character's pet wears now (the log's `/pet inventory check`): kept, whatever the searches say. */
export function onPetKeeps(names: string[]): Map<string, Kept> {
  return new Map(names.map((n) => [n, { why: 'your pet wears it now' }]))
}

/** The sweep's verdict on everything it judged, by item name; kept per character with the export it judged. */
export interface SweepResult {
  version: 1
  /** When it ran. */
  at: number
  /** The owned pieces and exaltations it was given, to tell when the inventory changed since. */
  fingerprint: string
  searches: number
  /** Names of every piece and exaltation judged. */
  judged: string[]
  /** Names that stay, and why: the first trio and role whose set wears them, a pet's, or a best focus. */
  keep: Record<string, string>
  /** How many trio-and-role combinations' best sets wear each name, in either pass (none: not worn by any); missing from a check run before 2026-12-12. */
  combos?: Record<string, number>
  /** How many trios wear each name, under any role. */
  trios?: Record<string, number>
  /** The trio-and-role combinations searched (each in both passes). */
  combosTotal?: number
  /** The roles judged; missing from a check run before the choice (every preset but Custom). */
  roles?: SweepRole[]
  /** The pets dressed, by summoning spell (none when their pages could not be read). */
  pets?: string[]
}

/** The pieces' and exaltations' names, sorted: what a sweep judges. */
export function sweepFingerprint(input: Pick<GearInput, 'pieces' | 'exaltations'>): string {
  // The merge level judged at goes in too, so a check made before pieces were judged at +10 shows as stale.
  return [`merge:${SWEEP_MERGE}+now`, ...[...input.pieces.map((p) => `${p.from}:${p.item.name}`), ...input.exaltations.map((e) => `exalt:${e.item.name}`)].sort()].join('|')
}

/** The sweep's verdicts from each job's use, in the jobs' order, then the other keepers (the pets', the best foci) in turn. */
export function sweepResult(
  input: Pick<GearInput, 'pieces' | 'exaltations'>,
  jobs: SweepJob[],
  uses: SweepUse[],
  keepers: Map<string, Kept>[],
  at: number,
  moreSearches = 0
): SweepResult {
  const keep: Record<string, string> = {}
  // Per name, the trio-and-role combinations and the trios whose sets wear it: a combination counts once, whichever pass wears it.
  const combosOf = new Map<string, Set<string>>()
  const triosOf = new Map<string, Set<string>>()
  const worn = (name: string, trio: string, combo: string) => {
    combosOf.set(name, (combosOf.get(name) ?? new Set()).add(combo))
    triosOf.set(name, (triosOf.get(name) ?? new Set()).add(trio))
  }
  uses.forEach((u, k) => {
    const why = `${trioName(jobs[k].trio)}'s best set wears it (${[jobs[k].role, jobs[k].merge].filter(Boolean).join(', ')})`
    const trio = jobs[k].trio.join(',')
    const combo = `${trio}|${jobs[k].role}`
    for (const i of u.pieces) {
      keep[input.pieces[i].item.name] ??= why
      worn(input.pieces[i].item.name, trio, combo)
    }
    for (const i of u.exaltations) {
      keep[input.exaltations[i].item.name] ??= why
      worn(input.exaltations[i].item.name, trio, combo)
    }
  })
  for (const m of keepers) for (const [name, k] of m) keep[name] ??= k.why
  const judged = [...new Set([...input.pieces.map((p) => p.item.name), ...input.exaltations.map((e) => e.item.name)])].sort()
  const count = (m: Map<string, Set<string>>) => Object.fromEntries([...m].map(([name, set]) => [name, set.size]))
  const combosTotal = new Set(jobs.map((j) => `${j.trio.join(',')}|${j.role}`)).size
  return {
    version: 1,
    at,
    fingerprint: sweepFingerprint(input),
    searches: jobs.length + moreSearches,
    judged,
    keep,
    combos: count(combosOf),
    trios: count(triosOf),
    combosTotal,
    roles: SWEEP_ROLES.filter((r) => jobs.some((j) => j.role === r))
  }
}

/** A row of Gear › What stays: a kept item, how many combinations and trios wear it, and why it stays. */
export interface StayRow {
  name: string
  combos: number
  trios: number
  why: string
}

/** Every kept item of `owned`, most-worn first (by combinations, then trios, then name); one row a name. */
export function stayRows(sweep: SweepResult, owned: Iterable<string>): StayRow[] {
  const rows = new Map<string, StayRow>()
  for (const name of owned) {
    const why = sweep.keep[name]
    if (why === undefined || rows.has(name)) continue
    rows.set(name, { name, combos: sweep.combos?.[name] ?? 0, trios: sweep.trios?.[name] ?? 0, why })
  }
  return [...rows.values()].sort((a, b) => b.combos - a.combos || b.trios - a.trios || a.name.localeCompare(b.name))
}

/** What an epic, class spell or gear quest takes or gives stays (Dan, 2026-12-07: "exclude items that are used in Epic quests"); `usesOf` names the quests. */
export function epicKeeps(names: Iterable<string>, usesOf: (name: string) => readonly string[]): Map<string, Kept> {
  const out = new Map<string, Kept>()
  for (const name of names) {
    const uses = usesOf(name)
    if (uses.length) out.set(name, { why: `${uses[0]}${uses.length > 1 ? ` and ${uses.length - 1} more` : ''} takes it` })
  }
  return out
}

/** One copy of something that can go: its name and the slot it is in, where the box has slots. */
export interface GoRow {
  name: string
  /** "Slot 3"; "In the slot itself" for a piece not in a bag; empty where the place has no slots (Storage, the pet). */
  slot: string
}

/** A bag (or bank slot) of copies, or a whole place that has no bags. */
export interface GoBox {
  /** "Bag 3", "Bank slot 12"; empty for a place with no bags. */
  label: string
  rows: GoRow[]
}

/** One kind of place: its name, what to do there, and its boxes. */
export interface GoSection {
  label: string
  hint: string
  count: number
  boxes: GoBox[]
}

const GO_PLACES: { label: string; hint: string; from: string; box: string | null }[] = [
  { label: 'Bags', hint: 'in your inventory, bag by bag', from: 'bags', box: 'Bag' },
  { label: 'Bank', hint: 'at a banker, bank slot by bank slot', from: 'bank', box: 'Bank slot' },
  { label: 'Shared bank', hint: 'at a banker, shared slot by slot', from: 'sharedBank', box: 'Shared bank slot' },
  { label: 'Storage', hint: 'Inventory window › Storage › Equipment, A to Z as the game lists it', from: 'storage', box: null },
  { label: 'On your pet', hint: 'as /pet inventory check last saw it', from: 'pet', box: null },
  { label: 'Looted since the export', hint: 'not placed yet: /outputfile inventory places it', from: 'looted', box: null },
  { label: 'In your collections', hint: 'Collections window, page by page', from: 'collection', box: null }
]

/** A location's bag (or bank slot) and slot: "General 3-Slot5" -> [3, 5]; [3, 0] for a piece in the slot itself. */
function bagAndSlot(location: string): [number, number] {
  const [top, slot] = location.split('-')
  return [Number(/(\d+)$/.exec(top)?.[1] ?? 0), Number(/^Slot(\d+)$/.exec(slot ?? '')?.[1] ?? 0)]
}

/**
 * What can go, a row a copy, by where it is (Dan, 2026-12-07: "sorting it by its location", then
 * "make the sections more definitive in where the gear is located"): a section a kind of place; in
 * bags and the bank a box a bag, its rows in slot order; Storage and the pet A to Z, as the game lists them.
 */
export function goByPlace(copies: { name: string; from: string; location: string }[]): GoSection[] {
  const out: GoSection[] = []
  const places = [...GO_PLACES, { label: 'Elsewhere', hint: '', from: '', box: null }]
  for (const pl of places) {
    const mine = copies.filter((c) => (pl.from ? c.from === pl.from : !GO_PLACES.some((g) => g.from === c.from)))
    if (!mine.length) continue
    let boxes: GoBox[]
    if (pl.box) {
      const byBag = new Map<number, { name: string; slot: number }[]>()
      for (const c of mine) {
        const [bag, slot] = bagAndSlot(c.location)
        byBag.set(bag, [...(byBag.get(bag) ?? []), { name: c.name, slot }])
      }
      boxes = [...byBag]
        .sort((x, y) => x[0] - y[0])
        .map(([bag, rows]) => ({
          label: `${pl.box} ${bag}`,
          rows: rows.sort((x, y) => x.slot - y.slot || x.name.localeCompare(y.name)).map((r) => ({ name: r.name, slot: r.slot ? `Slot ${r.slot}` : 'In the slot itself' }))
        }))
    } else {
      boxes = [{ label: '', rows: mine.map((c) => ({ name: c.name, slot: '' })).sort((x, y) => x.name.localeCompare(y.name)) }]
    }
    out.push({ label: pl.label, hint: pl.hint, count: mine.length, boxes })
  }
  return out
}

/**
 * A stats block's skill modifiers, by skill: "Skill Mod: Baking 5%" (eqlegendstools), "Skill Mod: Fishing +5%"
 * and "Skill Mod: [[Pick Lock]] +10%" (eqlwiki) -> { Baking: 5, Fishing: 5, "Pick Lock": 10 }.
 */
export function skillModsOf(statsblock: string): Record<string, number> {
  const out: Record<string, number> = {}
  for (const m of statsblock.matchAll(/Skill Mod:\s*(?:\[\[)?([A-Za-z' ]+?)(?:\]\])?\s*\+?(\d+)\s*%/gi)) out[m[1].trim()] = Math.max(out[m[1].trim()] ?? 0, Number(m[2]))
  return out
}

/** A stats block's bard instrument modifiers, by kind: "Wind Resonance: 12", older "Stringed Instrument: 9" -> { Wind: 12, String: 9 }. */
export function instrumentModsOf(statsblock: string): Record<string, number> {
  const out: Record<string, number> = {}
  for (const m of statsblock.matchAll(/\b(Wind|Stringed|String|Brass|Percussion|Singing)\s+(?:Resonance|Instruments?):\s*\+?(\d+)/gi)) {
    const raw = m[1].toLowerCase()
    const kind = raw === 'stringed' ? 'String' : raw[0].toUpperCase() + raw.slice(1)
    out[kind] = Math.max(out[kind] ?? 0, Number(m[2]))
  }
  return out
}

/**
 * The best skill modifier owned for each skill (a tradeskill's, fishing's, pick lock's) and the best
 * bard instrument modifier for each kind of instrument, ties all kept (Dan, 2026-12-07: "Keep items with
 * the highest tradeskill modifier ... Keep items with the highest modifiers for bards").
 */
export function modifierKeeps(items: { name: string; statsblock: string }[]): Map<string, Kept> {
  const out = new Map<string, Kept>()
  const best = (read: (sb: string) => Record<string, number>, why: (kind: string, v: number) => string) => {
    const top = new Map<string, number>()
    const of = items.map((it) => ({ name: it.name, mods: read(it.statsblock) }))
    for (const it of of) for (const [k, v] of Object.entries(it.mods)) top.set(k, Math.max(top.get(k) ?? 0, v))
    for (const it of of) for (const [k, v] of Object.entries(it.mods)) if (v > 0 && v === top.get(k) && !out.has(it.name)) out.set(it.name, { why: why(k, v) })
  }
  best(skillModsOf, (k, v) => `the best ${k} modifier you own (+${v}%)`)
  best(instrumentModsOf, (k, v) => `the best ${k} instrument modifier you own (${v})`)
  return out
}

/**
 * Each trio's best ranged or throwing weapon by its ratio, in each pass (as merged now, at +10), ties all
 * kept (Dan, 2026-12-07: "Keep the best throwing or ranged weapon for each trio"): the role presets weigh
 * the Range slot little, so a trio's best set may leave it to stats. A bow shoots arrows: its damage is
 * counted with the best arrow owned that the trio can use (Dan: "For bows just use my best arrow"), and
 * that arrow stays with it; with none owned, the bow alone.
 */
export function rangedKeeps(passes: { pieces: Pick<Piece, 'item' | 'r' | 'stats'>[]; label: string }[], trios: string[][], race: string): Map<string, Kept> {
  const out = new Map<string, Kept>()
  const isBow = (p: Pick<Piece, 'r'>) => /archery/i.test(p.r?.skill ?? '')
  for (const pass of passes) {
    const ranged = pass.pieces.filter((p) => p.r && p.stats && p.stats.damage > 0 && p.stats.delay > 0)
    const arrows = pass.pieces.filter((p) => p.r && p.stats && p.stats.damage > 0 && isBow(p) && !p.r.slots.includes('RANGE') && p.r.slots.includes('AMMO'))
    for (const trio of trios) {
      const wearer: Wearer = { classes: trio, race, level: SWEEP_LEVEL }
      const arrow = arrows.filter((p) => canWear(p.r!, wearer, 'Ammo')).sort((x, y) => y.stats!.damage - x.stats!.damage)[0]
      const mine = ranged.filter((p) => canWear(p.r!, wearer, 'Range'))
      const ratio = (p: (typeof mine)[number]) => (p.stats!.damage + (isBow(p) && arrow ? arrow.stats!.damage : 0)) / p.stats!.delay
      const top = Math.max(0, ...mine.map(ratio))
      const why = `${trioName(trio)}'s best ranged weapon (${pass.label})`
      for (const p of mine) {
        if (!(top > 0 && ratio(p) >= top - 1e-9)) continue
        if (!out.has(p.item.name)) out.set(p.item.name, { why })
        if (isBow(p) && arrow && !out.has(arrow.item.name)) out.set(arrow.item.name, { why: `the best arrow for ${why}` })
      }
    }
  }
  return out
}

/** Why a piece stays that the player chose to keep (Gear › What can go's "Keep"). */
export const CHOSEN_WHY = 'you chose to keep it'

/** The sweep with what the player chose to keep kept too: off the can-go list, here and in the game. */
export function withChosen(sweep: SweepResult, chosen: readonly string[]): SweepResult {
  if (!chosen.length) return sweep
  const keep = { ...sweep.keep }
  for (const name of chosen) keep[name] ??= CHOSEN_WHY
  return { ...sweep, keep }
}

/**
 * The sweep with what the game's Collections take kept too (Dan, 2026-12-07: "exclude things that are part
 * of the new Collections feature"). Applied as the list is shown, so a check run before needs no rerun;
 * `placesOf` gives an item's places ("Book › Chapter › Page"), none when no page takes it.
 */
export function withCollections(sweep: SweepResult, placesOf: (name: string) => readonly string[]): SweepResult {
  let keep: Record<string, string> | null = null
  for (const name of sweep.judged) {
    if (sweep.keep[name]) continue
    const places = placesOf(name)
    if (!places.length) continue
    keep ??= { ...sweep.keep }
    keep[name] = `the Collections take it (${places[0]}${places.length > 1 ? ` and ${places.length - 1} more` : ''})`
  }
  return keep ? { ...sweep, keep } : sweep
}

/** A remembered sweep, if it is one. */
export function readSweep(v: unknown): SweepResult | null {
  if (!v || typeof v !== 'object') return null
  const s = v as Partial<SweepResult>
  return s.version === 1 && typeof s.at === 'number' && typeof s.fingerprint === 'string' && Array.isArray(s.judged) && s.keep && typeof s.keep === 'object'
    ? (s as SweepResult)
    : null
}
