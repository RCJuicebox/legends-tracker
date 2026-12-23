// Motes › Spell plan: the newer spells to rank up in place of ones you already have, for the classes
// picked, with what each still takes from the rank it is at.
//
// Shaman and Shadow Knight were checked by hand on 2026-12-23 (CHECKED): values from the spell file at
// level 55, ranks from the guide's per-rank table (shared/game/guide.ts), stacking by the client's
// rules (stacking.ts), in the order that gains most first. The other classes' pairs come from the spell
// file by rule (spellPairs.ts), and each target follows the rank your old spell is at.

import { MOTE_RANKS } from './motes'
import { spellMoteXp } from './spellMotes'
import { SPELL_PAIRS } from './spellPairs'
import { LEVEL_CAP, levelToCast } from '../shared/game/levels'
import type { ClassId } from '../shared/game/classes'

export interface PlanSpell {
  name: string
  /** The class and the level it gets the spell at. */
  cls: ClassId
  level: number
  /** The spell it takes the place of. */
  replaces: string
  /** The rank to take it to. */
  target: number
  /** What to know before spending, if anything. */
  note?: string
}

const CHECKED: readonly PlanSpell[] = [
  { name: 'Celerity', cls: 'shm', level: 56, replaces: 'Alacrity', target: 2 },
  { name: 'Bane of Nife', cls: 'shm', level: 56, replaces: 'Envenomed Bolt', target: 2 },
  { name: 'Cripple', cls: 'shm', level: 53, replaces: 'Incapacitate', target: 4 },
  { name: 'Riotous Health', cls: 'shm', level: 54, replaces: 'Stamina', target: 4 },
  { name: 'Deliriously Nimble', cls: 'shm', level: 53, replaces: 'Agility', target: 4 },
  { name: 'Shroud of the Spirits', cls: 'shm', level: 54, replaces: 'Guardian', target: 4 },
  { name: 'Regrowth', cls: 'shm', level: 52, replaces: 'Chloroplast', target: 4 },
  { name: "Kragg's Salve", cls: 'shm', level: 50, replaces: 'Superior Healing', target: 5 },
  { name: 'Mortal Deftness', cls: 'shm', level: 58, replaces: 'Dexterity', target: 6 },
  { name: "Sloth's Healing", cls: 'shm', level: 58, replaces: "Slug's Healing", target: 6, note: 'Sold by shaman spell vendors.' },
  { name: 'Talisman of Kragg', cls: 'shm', level: 55, replaces: 'Harnessing of Spirit', target: 8, note: 'Gives no STR or DEX, so keep their own buffs up.' },
  { name: 'Pox of Bertoxxulous', cls: 'shm', level: 59, replaces: 'Plague', target: 8 },
  { name: 'Drain Soul', cls: 'shd', level: 60, replaces: 'Drain Spirit', target: 10 },
  { name: 'Voice of the Berserker', cls: 'shm', level: 59, replaces: 'Rage', target: 8 },
  { name: 'Cascading Darkness', cls: 'shd', level: 59, replaces: 'Dooming Darkness', target: 8 },
  { name: "Turgur's Insects", cls: 'shm', level: 51, replaces: "Togor's Insects", target: 8, note: 'The slow does not grow with rank: ranks are for fewer resists.' },
  { name: 'Avatar', cls: 'shm', level: 60, replaces: 'Voice of the Berserker', target: 10, note: 'Overwrites Voice of the Berserker and Rage: recast yours when it fades.' },
  { name: 'Spirit of the Howler', cls: 'shm', level: 55, replaces: 'Frenzied Spirit', target: 10, note: 'Rank 6 hit no harder than a rank 10 Frenzied Spirit.' },
  { name: 'Malosini', cls: 'shm', level: 57, replaces: 'Malosi', target: 8, note: 'Only matches a rank 8 Malosi’s resists: it casts faster and lasts longer.' },
  { name: 'Maniacal Strength', cls: 'shm', level: 57, replaces: 'Strength', target: 4 }
]

const TOP_RANK = 10
const UNSOURCED = 'eqlwiki does not say where it comes from.'

/** The classes the plan has spells for: the others have disciplines, which nothing here pairs. */
export const PLAN_CLASSES: ReadonlySet<ClassId> = new Set([...CHECKED.map((p) => p.cls), ...(Object.keys(SPELL_PAIRS) as ClassId[])])

/** The lowest rank a class casts a spell of this level from at the level cap. */
function castRank(level: number): number {
  let rank = 0
  while (rank < TOP_RANK && levelToCast(level, rank) > LEVEL_CAP) rank++
  return rank
}

/** The lowest rank that casts at the cap and is no weaker than the old spell at the rank it is at. */
export function targetRank(level: number, ratio: number, perRank: number, oldRank: number): number {
  let rank = castRank(level)
  if (!perRank) return rank
  const strength = (n: number) => 1 + (perRank / 100) * n
  while (rank < TOP_RANK && ratio * strength(rank) < strength(oldRank)) rank++
  return rank
}

/**
 * The plan's spells for some classes: the checked ones first, in their order, then the rest with the
 * cheapest first. A spell two of the classes get is listed once, for the one that gets it sooner.
 */
export function planSpells(classes: readonly ClassId[], ranks: Readonly<Record<string, number>>): PlanSpell[] {
  const checked = CHECKED.filter((p) => classes.includes(p.cls))
  const paired = classes
    .flatMap((cls) =>
      (SPELL_PAIRS[cls] ?? []).map(([name, level, replaces, ratio, perRank, sourced]): PlanSpell => ({
        name,
        cls,
        level,
        replaces,
        target: targetRank(level, ratio, perRank, ranks[replaces] ?? 0),
        ...(sourced === false ? { note: UNSOURCED } : {})
      }))
    )
    .sort((a, b) => a.target - b.target || a.level - b.level || a.name.localeCompare(b.name))
  const all = [...checked, ...paired]
  return all.filter((p, i) => !all.some((o, j) => o.name === p.name && (o.level < p.level || (o.level === p.level && j < i))))
}

/** The last rank paid with motes when Void-Touched Potential pays for the rest: ranks 9 and 10. */
const LAST_MOTE_RANK = 8

const MAJOR = MOTE_RANKS.findIndex((r) => r.key === 'major')
const MAJOR_XP = spellMoteXp(MAJOR)

const ROMAN: Readonly<Record<string, number>> = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11 }
/** A name without its apostrophes: the 2026-12-14 patch turned "Slugs Healing" into "Slug's Healing". */
const plain = (name: string) => name.replace(/['`’]/g, '').toLowerCase()

/** Every spell the plan names, new and old. */
export const PLAN_NAMES: readonly string[] = [
  ...new Set([...CHECKED.flatMap((p) => [p.name, p.replaces]), ...Object.values(SPELL_PAIRS).flatMap((rows) => rows.flatMap((r) => [r[0], r[2]]))])
]

/** The highest rank of each spell the plan names, among ranked names as the log gives them ("Bane of Nife XI"). */
export function planRanks(rankedNames: Iterable<string>): Record<string, number> {
  const byPlain = new Map(PLAN_NAMES.map((n) => [plain(n), n]))
  const out: Record<string, number> = {}
  for (const ranked of rankedNames) {
    const m = /^(.+) ([IVX]+)$/.exec(ranked)
    const name = m && byPlain.get(plain(m[1]))
    const rank = m ? (ROMAN[m[2]] ?? 0) : 0
    if (name && rank > (out[name] ?? 0)) out[name] = rank
  }
  return out
}

export interface PlanRow {
  spell: PlanSpell
  rank: number
  oldRank: number
  /** At its target already; with a target of 0, any rank will do. */
  done: boolean
  /** Spell xp still to pay with motes or fragments, from the start of the rank it is at. */
  xp: number
  /** That xp in Major motes, or in Major fragments, rounded up. */
  motes: number
  fragments: number
  /** Void-Touched Potential for the ranks past 8: one rank each. */
  voidTouched: number
}

export interface SpellPlan {
  rows: PlanRow[]
  xp: number
  motes: number
  fragments: number
  voidTouched: number
}

/** XP from rank 0 to a rank: rank N to N+1 takes 2^N. */
const xpTo = (rank: number) => 2 ** rank - 1

/** The plan for some classes from the ranks you have, ranks 9 and 10 paid with Void-Touched Potential or with motes like the rest. */
export function spellPlan(classes: readonly ClassId[], ranks: Readonly<Record<string, number>>, withVoid: boolean): SpellPlan {
  const rows = planSpells(classes, ranks).map((spell): PlanRow => {
    const rank = ranks[spell.name] ?? 0
    const upTo = withVoid ? Math.min(spell.target, LAST_MOTE_RANK) : spell.target
    const xp = Math.max(0, xpTo(upTo) - xpTo(rank))
    return {
      spell,
      rank,
      oldRank: ranks[spell.replaces] ?? 0,
      done: rank >= spell.target,
      xp,
      motes: Math.ceil(xp / MAJOR_XP),
      fragments: Math.ceil(xp / (2 * MAJOR_XP)),
      voidTouched: withVoid ? Math.max(0, spell.target - Math.max(rank, LAST_MOTE_RANK)) : 0
    }
  })
  const sum = (f: (r: PlanRow) => number) => rows.reduce((n, r) => n + f(r), 0)
  return { rows, xp: sum((r) => r.xp), motes: sum((r) => r.motes), fragments: sum((r) => r.fragments), voidTouched: sum((r) => r.voidTouched) }
}
