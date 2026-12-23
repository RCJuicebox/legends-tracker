import { describe, expect, it } from 'vitest'
import { PLAN_CLASSES, planRanks, planSpells, spellPlan, targetRank } from '../../src/core/spellPlan'
import { CLASS_TABLE } from '../../src/shared/game/classes'
import { LEVEL_CAP, levelToCast } from '../../src/shared/game/levels'

describe('the spell plan', () => {
  it('takes every spell of every class to a rank that casts at the level cap', () => {
    for (const { id } of CLASS_TABLE) for (const p of planSpells([id], {})) expect(levelToCast(p.level, p.target), `${id} ${p.name}`).toBeLessThanOrEqual(LEVEL_CAP)
  })

  it('has spells for every class but the four with only disciplines', () => {
    expect(CLASS_TABLE.map((c) => c.id).filter((id) => !PLAN_CLASSES.has(id))).toEqual(['war', 'mnk', 'rog', 'ber'])
    for (const id of PLAN_CLASSES) expect(planSpells([id], {}).length, id).toBeGreaterThan(0)
  })

  it('reads the highest rank of each spell, old apostrophes or none', () => {
    expect(planRanks(['Bane of Nife X', 'Bane of Nife XI', 'Slugs Healing V', "Kragg's Salve V", 'Celerity', 'Drain Life X'])).toEqual({
      'Bane of Nife': 11,
      "Slug's Healing": 5,
      "Kragg's Salve": 5
    })
  })

  it('aims for the rank that is no weaker than the old spell where it is', () => {
    // Half as strong again, 6% a rank: rank 10 of the old (1.6) needs rank 2 of the new (1.5 × 1.12).
    expect(targetRank(52, 1.5, 6, 0)).toBe(0)
    expect(targetRank(52, 1.5, 6, 10)).toBe(2)
    // Casting it comes first, and nothing is asked past rank 10.
    expect(targetRank(59, 1.5, 6, 10)).toBe(8)
    expect(targetRank(52, 1, 6, 11)).toBe(10)
    // Ranks add nothing to what it does: only the level counts.
    expect(targetRank(57, 0, 0, 10)).toBe(4)
  })

  it('lists the classes asked for, a spell they share once', () => {
    const wizMag = planSpells(['wiz', 'mag'], {})
    expect(new Set(wizMag.map((p) => p.cls))).toEqual(new Set(['wiz', 'mag']))
    expect(wizMag.filter((p) => p.name === 'Shield of the Magi')).toHaveLength(1)
    // A druid gets Regrowth at 54, a shaman at 52.
    expect(planSpells(['dru', 'shm'], {}).filter((p) => p.name === 'Regrowth')).toMatchObject([{ cls: 'shm', level: 52 }])
    expect(planSpells(['mnk'], {})).toEqual([])
  })

  it('costs the whole Shaman and Shadow Knight plan from rank 0', () => {
    expect(spellPlan(['shd', 'mnk', 'shm'], {}, false)).toMatchObject({ xp: 4852, motes: 306, fragments: 157, voidTouched: 0 })
    expect(spellPlan(['shd', 'mnk', 'shm'], {}, true)).toMatchObject({ motes: 162, fragments: 85, voidTouched: 6 })
  })

  it('counts nothing for a spell at or past its rank, and only what is left of the others', () => {
    const plan = spellPlan(
      ['shd', 'shm'],
      { 'Bane of Nife': 11, 'Pox of Bertoxxulous': 11, 'Deliriously Nimble': 6, Regrowth: 5, "Kragg's Salve": 5, 'Drain Soul': 8, 'Spirit of the Howler': 6 },
      true
    )
    expect(plan).toMatchObject({ xp: 1911, motes: 121, fragments: 63, voidTouched: 6 })
    const row = (name: string) => plan.rows.find((r) => r.spell.name === name)
    expect(row('Bane of Nife')).toMatchObject({ done: true, rank: 11, xp: 0, voidTouched: 0 })
    expect(row('Drain Soul')).toMatchObject({ done: false, xp: 0, voidTouched: 2 })
    expect(row('Spirit of the Howler')).toMatchObject({ xp: 192, motes: 12, voidTouched: 2 })
  })
})
