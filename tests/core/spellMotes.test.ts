import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  castableByMine,
  castRows,
  DEFAULT_SPELL_WEIGHTS,
  isAbility,
  rankGain,
  sectionOf,
  spellUpgradeOptions,
  spellMoteXp,
  spendOnSpell,
  stockXp,
  valueGainOf
} from '../../src/core/spellMotes'
import { SpellBook } from '../../src/core/spells'
import { DEFAULT_TIER_DURATION_PCT } from '../../src/shared/types'
import { fixtureBook } from '../helpers'

const character = { level: 50, classLevels: {}, focusSources: [] }

describe('paying for a spell rank with motes', () => {
  it('counts a mote at double the xp of the rank below on a spell, as the game previews show', () => {
    // Previews (2026-11-12): a Potential mote took a rank 0 spell to rank 3 1/8 (8 xp), a Major took rank 5 8/32 to 24/32 (16).
    expect(spellMoteXp(0)).toBe(1)
    expect(spellMoteXp(3)).toBe(8)
    expect(spellMoteXp(4)).toBe(16)
    expect(spellMoteXp(9)).toBe(512)
    expect(stockXp({ infinitesimal: 3, minor: 2, lesser: 1, superior: 2, infinite: 1 })).toBe(3 + 4 + 4 + 128 + 512)
  })

  it('spends the lowest ranks first', () => {
    // 8 xp: three Infinitesimal (3 xp), then Lesser at 4 xp each: two of them cover the last 5 with 3 over.
    const p = spendOnSpell(8, { infinitesimal: 3, lesser: 4, major: 10 })
    expect(p).toEqual({
      motes: [
        { m: 0, n: 3 },
        { m: 2, n: 2 }
      ],
      xp: 11,
      over: 3,
      worth: 3 + 8,
      short: 0
    })
  })

  it('spends fragments after the motes, at twice their rank’s mote (2^rank)', () => {
    // Ice Shock V previews (2026-11-12): fragments gave 2, 4, 8, 16, 32 and 128 xp.
    expect(stockXp({}, { infinitesimal: 1, minor: 1, lesser: 1, potential: 1, major: 1, superior: 1 })).toBe(2 + 4 + 8 + 16 + 32 + 128)
    expect(spendOnSpell(20, { infinitesimal: 2 }, { lesser: 1, potential: 2 })).toEqual({
      motes: [
        { m: 0, n: 2 },
        { m: 2, n: 1, fragment: true },
        { m: 3, n: 1, fragment: true }
      ],
      xp: 26,
      over: 6,
      worth: 2 + 8 + 16,
      short: 0
    })
  })

  it('says how far short the stock is', () => {
    expect(spendOnSpell(16, { minor: 3 })).toEqual({ motes: [{ m: 1, n: 3 }], xp: 6, over: 0, worth: 6, short: 10 })
    expect(spendOnSpell(4, {})).toEqual({ motes: [], xp: 0, over: 0, worth: 0, short: 4 })
  })
})

describe('what a rank gives', () => {
  const book = fixtureBook()

  it('reads the guide table by category and leaves out what the spell cannot gain', () => {
    const { rows } = castRows(book, { 'Envenomed Bolt X': 100, 'Superior Healing': 40, 'Spirit of the Puma IX': 5 }, character)
    const dot = rows.find((r) => r.name === 'Envenomed Bolt')!
    expect(dot).toMatchObject({ rank: 10, casts: 100, category: 'dot', mana: 409, song: false, pet: false, resistable: true, ticks: 6 })
    // DoT: +3% per tick, +5% duration, −2% mana, −4% cast, −2% recovery and −2% reuse (its recast is set).
    expect(rankGain(dot, DEFAULT_TIER_DURATION_PCT, DEFAULT_SPELL_WEIGHTS).map((p) => [p.key, p.pct, p.points])).toEqual([
      ['power', 3, 3],
      ['duration', 5, 5],
      ['mana', 2, 1],
      ['cast', 4, 2],
      ['reuse', 4, 1]
    ])
    // An instant heal has no duration to lengthen.
    const heal = rows.find((r) => r.name === 'Superior Healing')!
    expect(heal.ticks).toBe(0)
    expect(rankGain(heal, DEFAULT_TIER_DURATION_PCT, DEFAULT_SPELL_WEIGHTS).map((p) => p.key)).toEqual(['power', 'mana', 'cast', 'reuse'])
    // A buff gains duration at the timers' own rate, and its proc 3% a rank (a rank of the proc every two).
    const puma = rows.find((r) => r.name === 'Spirit of the Puma')!
    expect(puma).toMatchObject({ rank: 9, category: 'buff' })
    expect(rankGain(puma, DEFAULT_TIER_DURATION_PCT, DEFAULT_SPELL_WEIGHTS).map((p) => [p.key, p.pct])).toEqual([
      ['power', 3],
      ['duration', 10],
      ['mana', 4],
      ['cast', 4],
      ['reuse', 4]
    ])
  })

  it('grows each kind of buff effect at its own rate, as the spell windows show', () => {
    const stacking = SpellBook.parse(
      readFileSync(join(__dirname, '..', 'fixtures', 'stacking_spells_us.txt'), 'latin1'),
      readFileSync(join(__dirname, '..', 'fixtures', 'stacking_spells_us_str.txt'), 'latin1')
    )
    const { rows } = castRows(stacking, { 'Strength II': 1, 'Harnessing of Spirit I': 1, 'Infusion of Spirit IV': 1, Guardian: 1 }, character)
    const power = (name: string) =>
      rankGain(
        rows.find((r) => r.name === name)!,
        DEFAULT_TIER_DURATION_PCT,
        DEFAULT_SPELL_WEIGHTS
      ).find((p) => p.key === 'power')
    expect(power('Strength')).toMatchObject({ pct: 2, label: '+2% stats' })
    // Infusion pads its first slots with blank CHA 0 effects: still a stat buff, nothing more.
    expect(power('Infusion of Spirit')).toMatchObject({ pct: 2, label: '+2% stats' })
    // The best rate counts; the label names every kind.
    expect(power('Harnessing of Spirit')).toMatchObject({ pct: 10, label: '+10% max HP, +3% healing, +2% stats' })
    expect(power('Guardian')).toMatchObject({ pct: 2, label: '+2% AC' })
  })

  it('reads haste, attack, procs and stats with AC, and leaves movement and endurance regen alone', () => {
    // Alacrity, Spirit of Bih`Li (movement and attack), Rage (AC and three stats), Spirit of the Puma (a proc).
    expect(valueGainOf('buff', [{ spa: 11, base: 122 }])).toEqual({ pct: 2.5, note: '+2.5% haste' })
    expect(
      valueGainOf('buff', [
        { spa: 3, base: 55 },
        { spa: 2, base: 15 }
      ])
    ).toEqual({ pct: 3, note: '+3% attack' })
    expect(
      valueGainOf('buff', [
        { spa: 1, base: 35 },
        { spa: 6, base: 2 },
        { spa: 4, base: 2 },
        { spa: 5, base: 2 }
      ])
    ).toEqual({ pct: 2, note: '+2% stats and AC' })
    expect(valueGainOf('buff', [{ spa: 85, base: 6908 }])).toEqual({ pct: 3, note: '+3% proc damage' })
    // Chloroplast: HP regen grows, endurance regen (189) does not. Spirit of Wolf: nothing.
    expect(
      valueGainOf('buff', [
        { spa: 0, base: 6 },
        { spa: 189, base: 3 }
      ])
    ).toEqual({ pct: 3, note: '+3% healing' })
    expect(valueGainOf('buff', [{ spa: 3, base: 55 }])).toEqual({ pct: 0, note: '' })
  })

  it('grows what a debuff takes away, and not its slow', () => {
    // Malosi: −10 to −60 on each resist. Togor's Insects X still slows 60%.
    const malosi = [47, 50, 48, 46].map((spa) => ({ spa, base: -10 }))
    expect(valueGainOf('debuff', malosi)).toEqual({ pct: 2, note: '+2% resists' })
    expect(
      valueGainOf('debuff', [
        { spa: 6, base: -5 },
        { spa: 4, base: -5 },
        { spa: 1, base: -30 }
      ])
    ).toEqual({ pct: 2, note: '+2% stats and AC' })
    expect(
      valueGainOf('debuff', [
        { spa: 11, base: 90 },
        { spa: 35, base: 12 }
      ])
    ).toEqual({ pct: 0, note: '' })
    expect(valueGainOf('nuke', malosi).pct).toBe(0)
  })

  it('sums every rank of a spell into one row at its highest rank, and keeps clickies and unknown names apart', () => {
    // Elixir of Clarity VI is a potion (no class casts it); Harm Touch is not in the fixture file.
    const { rows, unknown } = castRows(book, { 'Odium IX': 3, 'Odium X': 7, Odium: 1, 'Elixir of Clarity VI': 2, 'Harm Touch': 1 }, character)
    expect(rows.map((r) => [r.name, r.rank, r.casts])).toEqual([['Odium', 10, 11]])
    expect(unknown).toEqual([
      { name: 'Elixir of Clarity VI', casts: 2 },
      { name: 'Harm Touch', casts: 1 }
    ])
  })

  it('takes a rank bought with motes as the rank now, though not cast since (LT-756)', () => {
    const { rows } = castRows(book, { 'Odium IX': 3 }, character, {}, ['Odium X', 'Not A Spell IV'])
    expect(rows.map((r) => [r.name, r.rank])).toEqual([['Odium', 10]])
  })

  it('tells an ability from a spell by its class levels', () => {
    const levels = (...set: [number, number][]) => Array.from({ length: 16 }, (_, i) => set.find(([c]) => c === i)?.[1] ?? 255)
    // Harm Touch X: Shadow Knight 254. Drain Spirit: Shadow Knight 49, Necromancer 39.
    expect(isAbility({ classLevels: levels([4, 254]) })).toBe(true)
    expect(isAbility({ classLevels: levels([4, 49], [10, 39]) })).toBe(false)
  })

  it('files pet summons, transport and heals that heal nothing under their own sections', () => {
    expect(sectionOf('heal', true)).toBe('pet')
    expect(sectionOf('mez', false)).toBe('cc')
    expect(sectionOf('nuke', false)).toBe('nuke')
    // Gate (SPA 26) is a beneficial instant in the file: a heal, until its effects are read. Bind Affinity (SPA 25) is misc.
    expect(sectionOf('heal', false, [{ spa: 26, base: 1 }])).toBe('transport')
    expect(sectionOf('nuke', false, [{ spa: 25, base: 1 }])).toBe('utility')
    // Cure Disease (SPA 35, negative counters) heals nothing; Superior Healing (SPA 0, positive) does.
    expect(sectionOf('heal', false, [{ spa: 35, base: -2 }])).toBe('utility')
    expect(sectionOf('heal', false, [{ spa: 0, base: 583 }])).toBe('heal')
    const { rows } = castRows(book, { 'Superior Healing': 1 }, character)
    expect(rows[0]).toMatchObject({ section: 'heal', classLevels: { Cleric: 30, Paladin: 46, Druid: 44, Shaman: 45 } })
  })

  it('counts a spell as yours only when one of your classes has it at their level', () => {
    // Envenomed Bolt: Shaman 49, Necromancer 50 in the fixture (Drain Spirit is Necromancer 39, Shadow Knight 49 in the real file).
    const { rows } = castRows(book, { 'Envenomed Bolt X': 1 }, character)
    expect(rows[0].classLevels).toEqual({ Shaman: 49, Necromancer: 50 })
    expect(castableByMine(rows[0], [{ name: 'Shaman', level: 50 }])).toBe(true)
    // Unranked, a Shaman needs 49 for it.
    expect(castableByMine({ ...rows[0], rank: 0 }, [{ name: 'Shaman', level: 48 }])).toBe(false)
    // 12-08-2026 patch: every two ranks take a level off, so rank X is cast five levels early (44), and the
    // class line reads the way the Spell window's does.
    expect(castableByMine(rows[0], [{ name: 'Shaman', level: 44 }])).toBe(true)
    expect(castableByMine(rows[0], [{ name: 'Shaman', level: 43 }])).toBe(false)
    expect(castableByMine({ ...rows[0], rank: 3 }, [{ name: 'Shaman', level: 48 }])).toBe(true)
    expect(castableByMine({ ...rows[0], rank: 3 }, [{ name: 'Shaman', level: 47 }])).toBe(false)
    expect(rows[0].classes).toBe('Shaman 49 (44), Necromancer 50 (45)')
    expect(castRows(book, { 'Envenomed Bolt': 1 }, character).rows[0].classes).toBe('Shaman 49, Necromancer 50')
    expect(
      castableByMine(rows[0], [
        { name: 'Shadow Knight', level: 50 },
        { name: 'Monk', level: 50 }
      ])
    ).toBe(false)
    expect(castableByMine(rows[0], [])).toBe(false)
  })

  it('gives transport and utility spells only the cast and mana cuts', () => {
    const gate = { ...castRows(book, { 'Superior Healing': 10 }, character).rows[0], name: 'Gate', section: 'transport' as const }
    const [o] = spellUpgradeOptions({ rows: [gate], tierPct: DEFAULT_TIER_DURATION_PCT })
    expect(o.parts.map((p) => [p.key, p.pct])).toEqual([
      ['mana', 2],
      ['cast', 4],
      ['reuse', 4]
    ])
    expect(o.section).toBe('transport')
  })
})

describe('the best spell to upgrade next', () => {
  const book = fixtureBook()

  it('ranks by worth per xp, costs the step at 2^rank, and puts maxed spells last', () => {
    const { rows } = castRows(book, { 'Envenomed Bolt X': 100, 'Superior Healing III': 40, 'Spirit of the Puma': 5 }, character)
    const opts = spellUpgradeOptions({ rows, tierPct: DEFAULT_TIER_DURATION_PCT, stock: { infinitesimal: 2, lesser: 3 } })
    expect(opts.map((o) => o.row.name)).toEqual(['Spirit of the Puma', 'Superior Healing', 'Envenomed Bolt'])
    // Puma at rank 0: 1 xp; 5 casts × (3 + 10 + 2 + 2 + 1) points.
    expect(opts[0]).toMatchObject({ rank: 0, next: 1, need: 1, benefit: 18, worth: 90, rate: 90, affordable: true, maxed: false, section: 'buff' })
    expect(opts[0].spend.motes).toEqual([{ m: 0, n: 1 }])
    // Superior Healing at III: 8 xp; 40 casts × (3 + 1 + 2 + 1). Two Infinitesimal (2 xp), then two Lesser at 4 xp each, 2 over.
    expect(opts[1]).toMatchObject({ rank: 3, next: 4, need: 8, benefit: 7, worth: 280, rate: 35, affordable: true, section: 'heal' })
    expect(opts[1].spend).toMatchObject({
      motes: [
        { m: 0, n: 2 },
        { m: 2, n: 2 }
      ],
      xp: 10,
      over: 2,
      short: 0
    })
    // Rank X: nothing to plan.
    expect(opts[2]).toMatchObject({ maxed: true, need: 0, rate: 0, affordable: false })
    expect(opts[2].worth).toBeGreaterThan(0)
  })

  it('weighs gains the way the player chooses', () => {
    const { rows } = castRows(book, { 'Superior Healing': 10 }, character)
    const manaOnly = { power: 0, duration: 0, mana: 1, cast: 0, reuse: 0, level: 0 }
    const [o] = spellUpgradeOptions({ rows, tierPct: DEFAULT_TIER_DURATION_PCT, weights: manaOnly })
    expect(o.parts.filter((p) => p.points > 0).map((p) => p.key)).toEqual(['mana'])
    expect(o).toMatchObject({ benefit: 2, worth: 20 })
  })
})
