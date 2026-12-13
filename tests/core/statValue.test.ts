import { describe, expect, it } from 'vitest'
import { atCaps, conversions, derivedMelee, meleeSlopes, offenseModDamagePct, rawWeights, ROLE_PRESETS, statSlope } from '../../src/core/statValue'
import { isTwoHanded, restrictions, score, statValues } from '../../src/core/gearFinder'
import { hitChance } from '../../src/core/combatModel'
import { parseStatsBlock } from '../../src/core/inventory'

// Shadowknight / Monk / Shaman at 50, as basedata.txt has them.
const factors = { shd: { hp: 4.8, mana: 4.5, end: 3.25 }, mnk: { hp: 4.25, mana: 0, end: 4.5 }, shm: { hp: 4.25, mana: 4.5, end: 3.25 } }
const base = { classes: ['shd', 'mnk', 'shm'], factors, hpBonusPct: 12, evasionPct: 12 }

describe('what a point of a stat is worth', () => {
  it('turns STA into HP with the two best hp factors, halved past 255', () => {
    const under = conversions({ ...base, stats: { STR: 234, STA: 250, AGI: 180, DEX: 162, WIS: 238, INT: 223 } })
    expect(under.hpPerSta).toBeCloseTo((4.8 + 4.25) * 1.12, 5)
    const over = conversions({ ...base, stats: { STR: 234, STA: 265, AGI: 180, DEX: 162, WIS: 238, INT: 223 } })
    expect(over.hpPerSta).toBeCloseTo(((4.8 + 4.25) * 1.12) / 2, 5)
  })

  it('gives each caster its own stat, and slows past 200', () => {
    expect([statSlope(90), statSlope(150), statSlope(238)]).toEqual([1, 2.5, 1.25])
    const c = conversions({ ...base, stats: { STR: 234, STA: 265, AGI: 180, DEX: 162, WIS: 238, INT: 150 } })
    expect(c.manaPerWis).toBeCloseTo(4.5 * 1.25, 5) // shaman
    expect(c.manaPerInt).toBeCloseTo(4.5 * 2.5, 5) // shadowknight, under 200
    expect(c.endPer.STR).toBeCloseTo(((4.5 + 3.25) / 4) * 1.25, 5)
  })

  it('makes a tank value STA for the HP it buys', () => {
    const c = conversions({ ...base, stats: { STR: 234, STA: 250, AGI: 180, DEX: 162, WIS: 238, INT: 223 } })
    const w = rawWeights(ROLE_PRESETS.Tank, c)
    expect(w.sta).toBeGreaterThan(10 * w.hp)
    expect(w.cha).toBe(0)
  })
})

describe('skill mods', () => {
  const stats = { STR: 234, STA: 250, AGI: 180, DEX: 162, WIS: 238, INT: 223 }
  const skills = { offense: 210, dodge: 200, accuracy: 516, avoidance: 502, targetAvoidance: 467 }

  it('values Offense skill mod as the hits the Accuracy it adds lands', () => {
    // 1% of a 210 Offense skill is 2.1 skill, 2.541 Accuracy: the hit chance's rise is the damage's.
    const now = hitChance(516, 467)
    const after = 1 - 467 / (2 * (516 + 2.541))
    expect(offenseModDamagePct(skills)).toBeCloseTo(((after - now) / now) * 100, 2)
    expect(offenseModDamagePct({ ...skills, offense: 0 })).toBe(0)
  })

  it("takes Offense and Dodge at the trio's caps, Accuracy moving with Offense", () => {
    // 210 now, 252 the cap: 42 more skill is 50.82 more Accuracy. Dodge 200 now, 240 the cap.
    const at = atCaps(skills, { offense: 252, dodge: 240 })
    expect([at.offense, at.dodge]).toEqual([252, 240])
    expect(at.accuracy).toBeCloseTo(516 + 42 * 1.21, 5)
    // 1% is 2.52 skill now, on a higher Accuracy whose next hits are worth less: a little lower here.
    const acc = 516 + 42 * 1.21
    const now = 1 - 467 / (2 * acc)
    expect(offenseModDamagePct(at)).toBeCloseTo(((1 - 467 / (2 * (acc + 2.52 * 1.21)) - now) / now) * 100, 2)
    // A cap not known: that skill as it is.
    expect(atCaps(skills, { offense: 0, dodge: 0 })).toBe(skills)
    expect(atCaps(skills, { offense: 0, dodge: 240 })).toEqual({ ...skills, dodge: 240 })
  })

  it('values Dodge skill mod as the avoidance that takes as many swings off', () => {
    // 1% of 200 Dodge is 2 skill, 2/45 % of swings dodged; at about half the swings landing, that many of 502 avoidance.
    const c = conversions({ ...base, stats, skills })
    expect(c.avoidancePerDodgeMod).toBeCloseTo((2 / 45 / 100) * 502, 5)
    expect(conversions({ ...base, stats, skills: { ...skills, dodge: 0 } }).avoidancePerDodgeMod).toBe(0)
  })

  it('weighs them by the role: weapon damage for Offense, avoidance for Dodge, nothing without the skills', () => {
    const c = conversions({ ...base, stats, skills })
    const w = rawWeights(ROLE_PRESETS.Balanced, c)
    expect(w.offenseMod).toBeCloseTo(ROLE_PRESETS.Balanced.ratio * offenseModDamagePct(skills), 5)
    expect(w.dodgeMod).toBeCloseTo(ROLE_PRESETS.Balanced.avoidance * c.avoidancePerDodgeMod, 5)
    expect(rawWeights(ROLE_PRESETS.Caster, c).offenseMod).toBe(0)
    const none = rawWeights(ROLE_PRESETS.Balanced, conversions({ ...base, stats }))
    expect([none.offenseMod, none.dodgeMod]).toEqual([0, 0])
  })

  it("counts an item's skill mod in its score (Pawbusting Gloves)", () => {
    const gloves = parseStatsBlock('Slot: HANDS<br>Skill Mod: Offense +5%<br>AC: 11<br>STR: +10  DEX: +10<br>')
    expect(gloves.skillMods).toEqual({ Offense: 5 })
    expect(statValues(gloves).offenseMod).toBe(5)
    const w = rawWeights(ROLE_PRESETS.Balanced, conversions({ ...base, stats, skills }))
    const without = parseStatsBlock('Slot: HANDS<br>AC: 11<br>STR: +10  DEX: +10<br>')
    expect(score(gloves, w) - score(without, w)).toBeCloseTo(5 * w.offenseMod, 5)
  })
})

describe('weapons', () => {
  it('knows a two-hander by its skill', () => {
    expect(isTwoHanded(restrictions('Slot: PRIMARY<br>\nSkill: 2H Slashing  Atk Delay: 40<br>'))).toBe(true)
    expect(isTwoHanded(restrictions('Slot: PRIMARY SECONDARY<br>\nSkill: Hand to Hand  Atk Delay: 22<br>'))).toBe(false)
  })
})

describe('the Melee role at your numbers (LT-738)', () => {
  it('needs more Offense for 1% as Offense climbs, none below the table, and more haste as haste climbs', () => {
    const low = meleeSlopes({ monk: true, offense: 150, hastePct: 0 })
    const high = meleeSlopes({ monk: true, offense: 300, hastePct: 70 })
    expect(low.offense).toBeGreaterThan(0)
    expect(high.offense!).toBeGreaterThan(low.offense!)
    expect(meleeSlopes({ monk: false, offense: 90, hastePct: 0 }).offense).toBeNull()
    expect(low.haste).toBe(1)
    expect(high.haste).toBeCloseTo(1.7)
  })

  it("values Offense and haste in the weapon damage role's unit", () => {
    const r = derivedMelee(ROLE_PRESETS.Melee, { offense: 6, haste: 1.5 })
    expect(r.offense).toBeCloseTo(ROLE_PRESETS.Melee.ratio / 6)
    expect(r.haste).toBeCloseTo(ROLE_PRESETS.Melee.ratio / 1.5)
    expect(derivedMelee(ROLE_PRESETS.Melee, { offense: null, haste: 1 }).offense).toBe(ROLE_PRESETS.Melee.offense)
  })
})
