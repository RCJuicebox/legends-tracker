// Gear › +11 simulator: what an item would be at any merge level from +0 to +11, what getting it
// there takes, and what a whole worn set would add up to with every piece brought up to one level.
//
// The stats follow the wiki's slider formulas (scaledStats), with an Amplification Exaltation's tenth
// on top when the item holds one. The cost follows the Merge planner's rules: the level from +k takes
// 2^k xp, paid cheapest by the mote of rank k+1 (moteForLevel); the +10 bar takes Void-Touched
// Potential instead (512 xp each), and a Void Fragment of the Beyond then makes the item +11.

import { amplifiedStats, scaledStats, STAT_KEYS, SAVE_KEYS, type ItemStats } from './inventory'
import { MAX_LEVEL, TOP_LEVEL, VOID_TOUCHED_XP, moteForLevel } from './moteCalc'
import { MOTE_RANKS, moteWorth } from './motes'
import { VOID_ITEMS } from './voidWeekly'

/** An item's stats at every merge level, +0 to +11. */
export function mergeLadder(base: ItemStats, amplified = false): ItemStats[] {
  return Array.from({ length: TOP_LEVEL + 1 }, (_, n) => {
    const s = scaledStats(base, n)
    return amplified ? amplifiedStats(s) : s
  })
}

/** One line of the stat table: a stat's value at each level. */
export interface LadderRow {
  key: string
  label: string
  values: number[]
  /** Shown to a tenth (weight, weapon ratio). */
  decimals?: number
  /** A stat where less is better (weight). */
  lowerBetter?: boolean
}

const POOLS = [
  ['HP', 'HP'],
  ['MANA', 'Mana'],
  ['END', 'Endurance']
] as const

const SAVE_LABELS: Record<(typeof SAVE_KEYS)[number], string> = {
  COLD: 'Save cold',
  DISEASE: 'Save disease',
  FIRE: 'Save fire',
  MAGIC: 'Save magic',
  POISON: 'Save poison',
  CORRUPTION: 'Save corruption',
  VOID: 'Save void'
}

/** The rows a ladder has: only the stats some level of the item carries, in the item window's order. */
export function ladderRows(ladder: ItemStats[]): LadderRow[] {
  const rows: LadderRow[] = []
  const add = (key: string, label: string, get: (s: ItemStats) => number, extra: Partial<LadderRow> = {}) => {
    const values = ladder.map(get)
    if (values.some((v) => v !== 0)) rows.push({ key, label, values, ...extra })
  }
  add('damage', 'Damage', (s) => s.damage)
  add('ratio', 'Ratio', (s) => (s.damage && s.delay ? Math.round((s.damage / s.delay) * 100) / 100 : 0), { decimals: 2 })
  add('ac', 'AC', (s) => s.ac)
  for (const [k, label] of POOLS) add(k, label, (s) => s.pools[k] ?? 0)
  for (const k of STAT_KEYS) add(k, k, (s) => s.stats[k] ?? 0)
  for (const k of SAVE_KEYS) add(`SV_${k}`, SAVE_LABELS[k], (s) => s.saves[k] ?? 0)
  add('haste', 'Haste %', (s) => s.haste)
  add('attack', 'Attack', (s) => s.attack)
  add('hpRegen', 'HP regen', (s) => s.hpRegen)
  add('manaRegen', 'Mana regen', (s) => s.manaRegen)
  add('endRegen', 'End regen', (s) => s.endRegen)
  add('weight', 'Weight', (s) => s.weight, { decimals: 1, lowerBetter: true })
  return rows
}

/** What one level's step takes. */
export interface StepCost {
  from: number
  to: number
  /** Item xp the step's bar holds. */
  xp: number
  /** The cheapest mote that works, as a rank index; -1 on the +10 step. */
  mote: number
  /** How many of it. */
  motes: number
  /** On the +10 step: the Void-Touched Potential that fills its bar, and the Void Fragment of the Beyond after. */
  voidTouched: number
  voidFragment: boolean
}

/** What going from +`from` to +`to` takes, all of it from motes of the cheapest rank, and the +10 step from Void items. */
export interface MergeBill {
  steps: StepCost[]
  /** Item xp from motes (the +10 bar is not in it). */
  xp: number
  /** The motes, highest rank first. */
  motes: { mote: number; count: number }[]
  /** Their combine worth, in Infinitesimal motes. */
  worth: number
  voidTouched: number
  voidFragments: number
}

/** The cheapest way from +`from` to +`to`, a level at a time; `xp` already in the first bar counts. */
export function mergeBillBetween(from: number, to: number, xp = 0): MergeBill {
  const steps: StepCost[] = []
  const by = new Map<number, number>()
  let moteXp = 0
  let voidTouched = 0
  let voidFragments = 0
  for (let k = Math.max(0, from); k < Math.min(to, TOP_LEVEL); k++) {
    const need = Math.max(0, 2 ** k - (k === from ? xp : 0))
    if (k >= MAX_LEVEL) {
      const vt = Math.ceil(need / VOID_TOUCHED_XP)
      steps.push({ from: k, to: k + 1, xp: need, mote: -1, motes: 0, voidTouched: vt, voidFragment: true })
      voidTouched += vt
      voidFragments++
      continue
    }
    const mote = moteForLevel(k)
    const motes = Math.ceil(need / MOTE_RANKS[mote].xp)
    steps.push({ from: k, to: k + 1, xp: need, mote, motes, voidTouched: 0, voidFragment: false })
    by.set(mote, (by.get(mote) ?? 0) + motes)
    moteXp += need
  }
  const motes = [...by].map(([mote, count]) => ({ mote, count })).sort((a, b) => b.mote - a.mote)
  return { steps, xp: moteXp, motes, worth: motes.reduce((n, m) => n + m.count * moteWorth(m.mote), 0), voidTouched, voidFragments }
}

/** Adds bills together: a whole set's cost. */
export function addBills(bills: MergeBill[]): MergeBill {
  const by = new Map<number, number>()
  for (const b of bills) for (const m of b.motes) by.set(m.mote, (by.get(m.mote) ?? 0) + m.count)
  const motes = [...by].map(([mote, count]) => ({ mote, count })).sort((a, b) => b.mote - a.mote)
  return {
    steps: bills.flatMap((b) => b.steps),
    xp: bills.reduce((n, b) => n + b.xp, 0),
    motes,
    worth: bills.reduce((n, b) => n + b.worth, 0),
    voidTouched: bills.reduce((n, b) => n + b.voidTouched, 0),
    voidFragments: bills.reduce((n, b) => n + b.voidFragments, 0)
  }
}

/**
 * Weeks of the voidlings' weekly tasks the Void items take: three Void-Touched Potential and two Void
 * Fragments of the Beyond a week, so the slower of the two decides.
 */
export function voidWeeks(voidTouched: number, voidFragments: number): number {
  const per = (name: string) => VOID_ITEMS.find((v) => v.name === name)?.perWeek ?? 1
  return Math.max(Math.ceil(voidTouched / per('Void-Touched Potential')), Math.ceil(voidFragments / per('Void Fragment of the Beyond')))
}

/** The difference between two stat sets: what a merge adds. Only stats that move. */
export function statDelta(from: ItemStats, to: ItemStats): Record<string, number> {
  const out: Record<string, number> = {}
  const put = (k: string, d: number) => {
    const r = Math.round(d * 10) / 10
    if (r) out[k] = r
  }
  put('ac', to.ac - from.ac)
  for (const [k] of POOLS) put(k, (to.pools[k] ?? 0) - (from.pools[k] ?? 0))
  for (const k of STAT_KEYS) put(k, (to.stats[k] ?? 0) - (from.stats[k] ?? 0))
  for (const k of SAVE_KEYS) put(`SV_${k}`, (to.saves[k] ?? 0) - (from.saves[k] ?? 0))
  put('haste', to.haste - from.haste)
  put('hpRegen', to.hpRegen - from.hpRegen)
  put('manaRegen', to.manaRegen - from.manaRegen)
  put('endRegen', to.endRegen - from.endRegen)
  put('attack', to.attack - from.attack)
  put('damage', to.damage - from.damage)
  put('weight', to.weight - from.weight)
  return out
}

/** Sums stat deltas. */
export function addDeltas(all: Record<string, number>[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const d of all) for (const [k, v] of Object.entries(d)) out[k] = Math.round(((out[k] ?? 0) + v) * 10) / 10
  return out
}

/** A delta key's name, as the stat table calls it. */
export function deltaLabel(key: string): string {
  if (key.startsWith('SV_')) return SAVE_LABELS[key.slice(3) as (typeof SAVE_KEYS)[number]] ?? key
  const named: Record<string, string> = {
    ac: 'AC',
    HP: 'HP',
    MANA: 'Mana',
    END: 'Endurance',
    haste: 'Haste %',
    hpRegen: 'HP regen',
    manaRegen: 'Mana regen',
    endRegen: 'End regen',
    attack: 'Attack',
    damage: 'Damage',
    weight: 'Weight'
  }
  return named[key] ?? key
}

/** The order deltas are listed in: the stat table's. */
export const DELTA_ORDER = ['damage', 'ac', 'HP', 'MANA', 'END', ...STAT_KEYS, ...SAVE_KEYS.map((k) => `SV_${k}`), 'haste', 'attack', 'hpRegen', 'manaRegen', 'endRegen', 'weight']
