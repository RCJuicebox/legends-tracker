// What a point of each stat is worth to one character, and roles that weigh outcomes rather than
// raw stats. A role says how much it values HP, mana, AC, avoidance, offense, haste…; the character's
// own classes, level and current stats say how much of each outcome a point of STA, WIS, AGI… buys.
// The formulas are the ones the Stats page reproduces from the game (EQEmu's, checked in game):
//   HP per STA        the two best classes' hp factor, summed, × the base-HP AA bonus; STA over 255
//                     counts half
//   mana per WIS/INT  each casting class's mana factor × the stat's conversion slope (1 up to 100,
//                     2.5 to 200, 1.25 past 200), each class using its own stat
//   end per STR/STA/DEX/AGI  the two best endurance factors × the slope ÷ 4 (it averages the four)
//   offense per STR   ⅔ above 75
//   avoidance per AGI 8000/36000, raised by melee-avoidance AAs; and AC sum +1 per 20 AGI
//   Offense skill mod each % adds that share of the Offense skill, and Accuracy is (Offense skill +
//                     weapon skill + 17) × 1.21: worth the melee damage the hits it adds bring, against
//                     the target avoidance the Stats page holds (EQEmu's CheckHitChance)
//   Dodge skill mod   each % adds that share of the Dodge skill, and a dodge is (Dodge skill + 100) / 45 %
//                     of swings (EQEmu's AvoidDamage): in avoidance, what takes as many swings off, with
//                     the mob's accuracy taken as about your avoidance (hit about half the time)

import type { Weights } from './gearFinder'
import { damageBonusPct } from './combatModel'

/** Per class, from the game's Resources/basedata.txt at the character's level. */
export interface ClassFactors {
  hp: number
  mana: number
  end: number
}

/** Classes whose mana comes from wisdom; the other casters use intelligence. */
const WIS_CASTERS = ['clr', 'dru', 'shm', 'pal', 'rng', 'bst']

export interface CharacterStats {
  STR: number
  STA: number
  AGI: number
  DEX: number
  WIS: number
  INT: number
}

export interface Conversions {
  hpPerSta: number
  manaPerWis: number
  manaPerInt: number
  endPer: Record<'STR' | 'STA' | 'AGI' | 'DEX', number>
  offensePerStr: number
  avoidancePerAgi: number
  /** In gear-AC terms: AGI adds to the AC sum at 1/20, gear AC at 4/3. */
  acPerAgi: number
  /** Melee damage, %, each % of Offense skill mod adds through Accuracy; 0 without the skills to tell. */
  damagePctPerOffenseMod: number
  /** Avoidance each % of Dodge skill mod is worth; 0 without a Dodge skill. */
  avoidancePerDodgeMod: number
  /** Plain-language notes on what shaped the numbers, for the page to show. */
  notes: string[]
}

/** How much a stat's next point moves the game's stat conversion. */
export function statSlope(x: number): number {
  return x <= 100 ? 1 : x <= 200 ? 2.5 : 1.25
}

export function conversions(o: {
  classes: string[]
  factors: Record<string, ClassFactors>
  stats: CharacterStats
  /** Base-HP AAs (Natural Durability), %. */
  hpBonusPct: number
  /** Melee-avoidance AAs (SPA 172), %. */
  evasionPct: number
  /** What skill mods work on: the Offense and Dodge skills, Accuracy and your avoidance (the Stats window's), the target's avoidance. */
  skills?: SkillModInputs
}): Conversions {
  const f = o.classes.map((c) => ({ c, ...(o.factors[c] ?? { hp: 0, mana: 0, end: 0 }) }))
  const topTwo = (key: 'hp' | 'end') =>
    f
      .map((x) => x[key])
      .sort((a, b) => b - a)
      .slice(0, 2)
      .reduce((a, b) => a + b, 0)
  const notes: string[] = []
  const staHalf = o.stats.STA > 255
  const hpPerSta = topTwo('hp') * (1 + o.hpBonusPct / 100) * (staHalf ? 0.5 : 1)
  if (staHalf) notes.push(`STA is past 255, where each point counts half: ${hpPerSta.toFixed(1)} HP a point`)
  else notes.push(`${hpPerSta.toFixed(1)} HP per point of STA`)
  const wisCasters = f.filter((x) => x.mana > 0 && WIS_CASTERS.includes(x.c))
  const intCasters = f.filter((x) => x.mana > 0 && !WIS_CASTERS.includes(x.c))
  const manaPerWis = wisCasters.reduce((a, x) => a + x.mana, 0) * statSlope(o.stats.WIS)
  const manaPerInt = intCasters.reduce((a, x) => a + x.mana, 0) * statSlope(o.stats.INT)
  if (manaPerWis) notes.push(`${manaPerWis.toFixed(1)} mana per WIS${o.stats.WIS > 200 ? ' (past 200, half as much)' : ''}`)
  if (manaPerInt) notes.push(`${manaPerInt.toFixed(1)} mana per INT${o.stats.INT > 200 ? ' (past 200, half as much)' : ''}`)
  const endFactor = topTwo('end') / 4
  const endPer = {
    STR: endFactor * statSlope(o.stats.STR),
    STA: endFactor * statSlope(o.stats.STA),
    AGI: endFactor * statSlope(o.stats.AGI),
    DEX: endFactor * statSlope(o.stats.DEX)
  }
  const k = o.skills
  const damagePctPerOffenseMod = k ? offenseModDamagePct(k) : 0
  const avoidancePerDodgeMod = k && k.dodge > 0 && k.avoidance > 0 ? ((k.dodge / 100 / 45) * k.avoidance) / 100 : 0
  if (damagePctPerOffenseMod) notes.push(`+1% Offense skill mod ≈ ${damagePctPerOffenseMod.toFixed(2)}% more melee damage (Accuracy)`)
  if (avoidancePerDodgeMod) notes.push(`+1% Dodge skill mod ≈ ${avoidancePerDodgeMod.toFixed(2)} avoidance`)
  return {
    hpPerSta,
    manaPerWis,
    manaPerInt,
    endPer,
    offensePerStr: o.stats.STR >= 75 ? 2 / 3 : 0,
    avoidancePerAgi: (8000 / 36000) * (1 + o.evasionPct / 100),
    acPerAgi: 1 / 20 / (4 / 3),
    damagePctPerOffenseMod,
    avoidancePerDodgeMod,
    notes
  }
}

export interface SkillModInputs {
  offense: number
  dodge: number
  /** The Attack line's Accuracy. */
  accuracy: number
  /** Your own avoidance, the AC line's third number. */
  avoidance: number
  targetAvoidance: number
}

/**
 * The skill-mod inputs at the trio's caps (Dan, 2026-12-12): Offense and Dodge each at its cap when
 * known, Accuracy moving with Offense at 1.21 a point from what the Stats window read at the skill the
 * character has now.
 */
export function atCaps(k: SkillModInputs, caps: { offense: number; dodge: number }): SkillModInputs {
  const offense = caps.offense > 0 ? { offense: caps.offense, accuracy: k.accuracy + (caps.offense - k.offense) * 1.21 } : {}
  const dodge = caps.dodge > 0 ? { dodge: caps.dodge } : {}
  return caps.offense > 0 || caps.dodge > 0 ? { ...k, ...offense, ...dodge } : k
}

/**
 * Melee damage, %, that 1% of Offense skill mod adds: the Offense skill points it gives (1% of the skill)
 * raise Accuracy by 1.21 each, and damage goes as the hit chance, so it is the hit chance's own rise.
 */
export function offenseModDamagePct(k: Pick<SkillModInputs, 'offense' | 'accuracy' | 'targetAvoidance'>): number {
  if (!(k.offense > 0 && k.accuracy > 0 && k.targetAvoidance > 0)) return 0
  const added = (k.offense / 100) * 1.21
  // hitChance's closed form, unrounded (Accuracy here is a share of a point, not a roll) with its slope.
  const A = k.accuracy
  const D = k.targetAvoidance
  const now = A >= D ? 1 - D / (2 * A) : A / (2 * D)
  const slope = A >= D ? D / (2 * A * A) : 1 / (2 * D)
  return ((slope * added) / now) * 100
}

export type RoleKey =
  'hp' | 'mana' | 'end' | 'ac' | 'avoidance' | 'offense' | 'attack' | 'procs' | 'haste' | 'resists' | 'hpRegen' | 'manaRegen' | 'endRegen' | 'ratio' | 'rangedRatio'

export type RoleWeights = Record<RoleKey, number>

export const ROLE_LABELS: Record<RoleKey, string> = {
  hp: 'HP',
  mana: 'Mana',
  end: 'Endurance',
  ac: 'AC (gear)',
  avoidance: 'Avoidance',
  offense: 'Offense',
  attack: 'Attack (ATK)',
  procs: 'Procs (DEX)',
  haste: 'Haste %',
  resists: 'Resists',
  hpRegen: 'HP regen',
  manaRegen: 'Mana regen',
  endRegen: 'End regen',
  ratio: 'Weapon damage (1%)',
  rangedRatio: 'Ranged damage (1%)'
}

/**
 * What each role values, per unit of outcome. Tank is in HP-equivalents: 1 gear AC ≈ 8 HP (tanks
 * commonly count 7-12 under the cap; the soft-cap rule then quarters it). Regen (HP / mana / end) is
 * as Dan set it on 2026-12-11, in place of 15 to 30 ticks of each pool, which priced a 12-regen neck
 * above pieces with far more stats; worn mana and endurance regen also stop at 15 (WORN_REGEN_CAP).
 * Melee values Offense, haste and weapon ratio; Caster values mana and its regen.
 * Weapon ratio is worth per 1% more damage from the hands (0.01 of ratio), as the pet planner weighs
 * it: by EQEmu's d20 damage roll, 1% of damage is about 6 Offense at the Offense of a level-50 melee,
 * so each role's is 6 × its Offense weight. Ranged ratio (the Range slot's) is 0 in every role, so
 * that slot goes to stats. The Melee role's Offense and haste here are the fallback: with the character's
 * numbers known they are derived from its weapon damage weight (derivedMelee, LT-738); ATK stays as set,
 * since where ATK goes in the damage maths is not known.
 */
export const ROLE_PRESETS: Record<string, RoleWeights> = {
  Balanced: {
    hp: 0.6,
    mana: 0.4,
    end: 0.2,
    ac: 5,
    avoidance: 0.8,
    offense: 1,
    attack: 0.5,
    procs: 0.4,
    haste: 8,
    resists: 0.8,
    hpRegen: 4,
    manaRegen: 5,
    endRegen: 5,
    ratio: 6,
    rangedRatio: 0
  },
  Tank: {
    hp: 1,
    mana: 0.15,
    end: 0.1,
    ac: 8,
    avoidance: 1.5,
    offense: 0.5,
    attack: 0.3,
    procs: 0.2,
    haste: 6,
    resists: 1.2,
    hpRegen: 6,
    manaRegen: 4,
    endRegen: 4,
    ratio: 3,
    rangedRatio: 0
  },
  Melee: {
    hp: 0.25,
    mana: 0,
    end: 0.3,
    ac: 2,
    avoidance: 0.3,
    offense: 2,
    attack: 1,
    procs: 0.8,
    haste: 15,
    resists: 0.3,
    hpRegen: 2,
    manaRegen: 4,
    endRegen: 8,
    ratio: 12,
    rangedRatio: 0
  },
  Caster: {
    hp: 0.3,
    mana: 1,
    end: 0,
    ac: 1.5,
    avoidance: 0.2,
    offense: 0,
    attack: 0,
    procs: 0,
    haste: 0,
    resists: 0.6,
    hpRegen: 0,
    manaRegen: 10,
    endRegen: 2,
    ratio: 0,
    rangedRatio: 0
  }
}

/**
 * What 1% more melee damage takes at this character's numbers (LT-738): Offense points, from the
 * EQEmu damage table's slope at its Offense (null under 115, where the table never applies), and
 * haste %, since damage goes as 100 + haste. Weapon ratio needs 0.01 for 1% by definition.
 */
export function meleeSlopes(o: { monk: boolean; offense: number; hastePct: number }): { offense: number | null; haste: number } {
  const bonus = damageBonusPct(o.monk, o.offense)
  const slope = (damageBonusPct(o.monk, o.offense + 10) - damageBonusPct(o.monk, Math.max(0, o.offense - 10))) / 20
  const pctPerOffense = slope > 0 ? (slope / bonus) * 100 : 0
  return { offense: pctPerOffense > 0 ? 1 / pctPerOffense : null, haste: (100 + Math.max(0, o.hastePct)) / 100 }
}

/**
 * The Melee role at this character's numbers (LT-738): Offense and haste valued as the share of melee
 * damage they add, in the unit weapon damage is weighed in (`ratio`, per 1%), not as tuned constants.
 */
export function derivedMelee(role: RoleWeights, slopes: { offense: number | null; haste: number }): RoleWeights {
  return { ...role, ...(slopes.offense ? { offense: role.ratio / slopes.offense } : {}), haste: role.ratio / slopes.haste }
}

/** The role's weights turned into what a raw point of each item stat is worth to this character. */
export function rawWeights(role: RoleWeights, c: Conversions): Weights {
  return {
    ac: role.ac,
    hp: role.hp,
    mana: role.mana,
    end: role.end,
    str: role.offense * c.offensePerStr + role.end * c.endPer.STR,
    sta: role.hp * c.hpPerSta + role.end * c.endPer.STA,
    agi: role.avoidance * c.avoidancePerAgi + role.ac * c.acPerAgi + role.end * c.endPer.AGI,
    dex: role.procs + role.end * c.endPer.DEX,
    wis: role.mana * c.manaPerWis,
    int: role.mana * c.manaPerInt,
    cha: 0,
    resists: role.resists,
    haste: role.haste,
    attack: role.attack,
    hpRegen: role.hpRegen,
    manaRegen: role.manaRegen,
    endRegen: role.endRegen,
    ratio: role.ratio,
    rangedRatio: role.rangedRatio,
    // Melee damage in the unit weapon ratio weighs it (per 1%); dodges as avoidance.
    offenseMod: role.ratio * c.damagePctPerOffenseMod,
    dodgeMod: role.avoidance * c.avoidancePerDodgeMod
  }
}
