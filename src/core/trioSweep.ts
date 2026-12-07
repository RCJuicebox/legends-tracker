import { CLASS_TABLE } from '../shared/game/classes'
import { ANY_SLOT, canWear, type Restrictions, type Wearer, type Weights } from './gearFinder'
import { optimizeGear, type Plan } from './gearOptimizer'
import { optionsOf, type GearInput } from './gearWork'

// Every trio (Gear › Optimize, Dan 2026-12-07: "get rid of items that aren't bis for any trio"): the
// optimiser's best use of what the character owns, worked out for every three-class trio under each
// role preset. A piece or a Storage exaltation that none of those sets wears is not best in slot for
// any trio, and can go. The trios are judged at the level cap, with the character's race, stats and
// melee (for worn effects and procs) and AC as if under the soft cap; both hands count alike.
//
// Focus effects are not in those searches: a focus is worth what it does to the spells a trio casts,
// and the app knows the casting of only the trio played. Instead the best focus owned in each line is
// kept for each class that may wear it, so a caster's best and a warrior's best both stay.

/** The role presets each trio is judged under (statValue.ts's ROLE_PRESETS, Custom aside). */
export const SWEEP_ROLES = ['Balanced', 'Tank', 'Melee', 'Caster'] as const
export type SweepRole = (typeof SWEEP_ROLES)[number]

/** The level trios are judged at. */
export const SWEEP_LEVEL = 50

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
    const job: GearInput = { ...input, wearer, weights: j.weights, locks: [] }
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
  /** Names that stay, and why: the first trio and role whose set wears them, or a best focus. */
  keep: Record<string, string>
}

/** The pieces' and exaltations' names, sorted: what a sweep judges. */
export function sweepFingerprint(input: Pick<GearInput, 'pieces' | 'exaltations'>): string {
  return [...input.pieces.map((p) => `${p.from}:${p.item.name}`), ...input.exaltations.map((e) => `exalt:${e.item.name}`)].sort().join('|')
}

/** The sweep's verdicts from each job's use, in the jobs' order, and the focus keepers. */
export function sweepResult(input: Pick<GearInput, 'pieces' | 'exaltations'>, jobs: SweepJob[], uses: SweepUse[], foci: Map<string, Kept>, at: number): SweepResult {
  const keep: Record<string, string> = {}
  uses.forEach((u, k) => {
    const why = `${trioName(jobs[k].trio)}'s best set wears it (${jobs[k].role})`
    for (const i of u.pieces) keep[input.pieces[i].item.name] ??= why
    for (const i of u.exaltations) keep[input.exaltations[i].item.name] ??= why
  })
  for (const [name, k] of foci) keep[name] ??= k.why
  const judged = [...new Set([...input.pieces.map((p) => p.item.name), ...input.exaltations.map((e) => e.item.name)])].sort()
  return { version: 1, at, fingerprint: sweepFingerprint(input), searches: jobs.length, judged, keep }
}

/** A remembered sweep, if it is one. */
export function readSweep(v: unknown): SweepResult | null {
  if (!v || typeof v !== 'object') return null
  const s = v as Partial<SweepResult>
  return s.version === 1 && typeof s.at === 'number' && typeof s.fingerprint === 'string' && Array.isArray(s.judged) && s.keep && typeof s.keep === 'object'
    ? (s as SweepResult)
    : null
}
