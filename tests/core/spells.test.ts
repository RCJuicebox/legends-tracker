import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SpellBook } from '../../src/core/spells'
import { HIGHEST_SPELL_LEVEL, LEVEL_CAP } from '../../src/shared/game/levels'
import { fixtureBook } from '../helpers'

const NL = String.fromCharCode(10)

describe('SpellBook.search', () => {
  it('sorts every match before cutting to the limit', () => {
    // In file order Superior Healing and Plague come first; alphabetically they do not.
    expect(
      fixtureBook()
        .search('e', 2, true)
        .map((s) => s.name)
    ).toEqual(['Allure', 'Elixir of Clarity VI'])
  })
})

describe('SpellBook.parse', () => {
  it('reads a blank cast time as 0, not NaN', () => {
    const dir = join(__dirname, '..', 'fixtures')
    const puma = readFileSync(join(dir, 'spells_us.txt'), 'latin1')
      .split('\n')
      .find((l) => l.includes('^Spirit of the Puma^'))!
    const f = puma.replace(/\r$/, '').split('^')
    f[8] = ''
    const book = SpellBook.parse(f.join('^'), readFileSync(join(dir, 'spells_us_str.txt'), 'latin1'))
    expect(book.named('Spirit of the Puma')!.castMs).toBe(0)
  })

  const dir = join(__dirname, '..', 'fixtures')
  const spells = () => readFileSync(join(dir, 'spells_us.txt'), 'latin1')
  const strings = () => readFileSync(join(dir, 'spells_us_str.txt'), 'latin1')
  const summary = (b: SpellBook) => [...b.all()].map((s) => [s.id, s.name, s.classLevels.join(','), s.effects.map((e) => `${e.slot}:${e.spa}:${e.base}`).join(' ')])

  it('reads the same with CRLF or LF lines, and skips comments and blank lines', () => {
    const lf = spells().replace(/\r\n/g, '\n')
    const crlf = '# a comment^1^2\r\n\r\n' + lf.replace(/\n/g, '\r\n')
    expect(summary(SpellBook.parse(crlf, strings()))).toEqual(summary(SpellBook.parse(lf, strings())))
  })

  it('reads the 2026-10-12 layout, a column put in at 57: the effects, the icon and the category as before', () => {
    const plain = SpellBook.parse(spells(), strings())
    const patched = spells()
      .split('\n')
      .map((l) => {
        const f = l.replace(/\r$/, '').split('^')
        return f.length > 100 ? [...f.slice(0, 57), '0', ...f.slice(57)].join('^') : l
      })
      .join('\n')
    const book = SpellBook.parse(patched, strings())
    const full = (b: SpellBook) => [...b.all()].map((s) => [s.id, s.icon, s.category, s.effects.length])
    expect(full(book)).toEqual(full(plain))
    // A damage-over-time spell is a DoT, not a debuff (its bar violet, not amber).
    expect(book.named('Envenomed Bolt')!.category).toBe('dot')
  })

  it('reads the 2026-11-16 layout, sixteen more columns put in just before the effects: everything as before', () => {
    const plain = SpellBook.parse(spells(), strings())
    const patched = spells()
      .split('\n')
      .map((l) => {
        const f = l.replace(/\r$/, '').split('^')
        if (f.length <= 100) return l
        const at57 = [...f.slice(0, 57), '0', ...f.slice(57)]
        // The new columns' values in the 2026-11-16 client: zeros, or a colour's four (60^140^255^110).
        const added = ['60', '140', '255', '110', ...Array<string>(12).fill('0')]
        return [...at57.slice(0, 173), ...added, ...at57.slice(173)].join('^')
      })
      .join('\n')
    const book = SpellBook.parse(patched, strings())
    expect(book.layout).toEqual({ effects: 189, icon: 76 })
    const full = (b: SpellBook) =>
      [...b.all()].map((s) => [s.id, s.icon, s.category, s.formula, s.cap, s.castMs, s.effects.map((e) => `${e.slot}:${e.spa}:${e.base}:${e.max}`).join(' ')])
    expect(full(book)).toEqual(full(plain))
    expect(book.named('Spirit of the Puma')!.category).toBe('buff')
    expect(book.named('Envenomed Bolt')!.category).toBe('dot')
  })

  it('reads the 2026-12-01 layout, one more column just before the effects: everything as before', () => {
    const plain = SpellBook.parse(spells(), strings())
    const patched = spells()
      .split('\n')
      .map((l) => {
        const f = l.replace(/\r$/, '').split('^')
        if (f.length <= 100) return l
        const at57 = [...f.slice(0, 57), '0', ...f.slice(57)]
        return [...at57.slice(0, 173), '60', '140', '255', '110', ...Array<string>(13).fill('0'), ...at57.slice(173)].join('^')
      })
      .join('\n')
    const book = SpellBook.parse(patched, strings())
    expect(book.layout).toEqual({ effects: 190, icon: 76 })
    const full = (b: SpellBook) =>
      [...b.all()].map((s) => [s.id, s.icon, s.category, s.classLevels.join(','), s.effects.map((e) => `${e.slot}:${e.spa}:${e.base}:${e.max}`).join(' ')])
    expect(full(book)).toEqual(full(plain))
  })

  it('reads the 2026-12-16 layout, another column just before the effects: everything as before', () => {
    const plain = SpellBook.parse(spells(), strings())
    const patched = spells()
      .split('\n')
      .map((l) => {
        const f = l.replace(/\r$/, '').split('^')
        if (f.length <= 100) return l
        const at57 = [...f.slice(0, 57), '0', ...f.slice(57)]
        return [...at57.slice(0, 173), '60', '140', '255', '110', ...Array<string>(13).fill('0'), '13', ...at57.slice(173)].join('^')
      })
      .join('\n')
    const book = SpellBook.parse(patched, strings())
    expect(book.layout).toEqual({ effects: 191, icon: 76 })
    const full = (b: SpellBook) =>
      [...b.all()].map((s) => [s.id, s.icon, s.category, s.classLevels.join(','), s.effects.map((e) => `${e.slot}:${e.spa}:${e.base}:${e.max}`).join(' ')])
    expect(full(book)).toEqual(full(plain))
  })

  it('refuses a layout whose effects stand where no known client keeps them, rather than misread it', () => {
    const moved = spells()
      .split('\n')
      .map((l) => {
        const f = l.replace(/\r$/, '').split('^')
        return f.length > 100 ? [...f.slice(0, 57), '0', '0', '0', ...f.slice(57)].join('^') : l
      })
      .join('\n')
    expect(() => SpellBook.parse(moved, strings())).toThrow(/effects in field 175/)
  })

  it('still finds the effects when a client adds fields after them', () => {
    const plain = SpellBook.parse(spells(), strings())
    const longer = spells()
      .split('\n')
      .map((l) => (l.replace(/\r$/, '').split('^').length > 100 ? l.replace(/\r$/, '') + '^extra^0' : l))
      .join('\n')
    const book = SpellBook.parse(longer, strings())
    expect(summary(book)).toEqual(summary(plain))
    expect(book.named('Spirit of the Puma')!.effects.length).toBeGreaterThan(0)
  })

  it('leaves out a spell no class gets by the level cap, and keeps an NPC or item spell', () => {
    // Puma as spells: one a class gets at the cap, one only at the top rank's reach (60 at cap 55: rank 11
    // takes five levels off), two past it, one with every class at 255.
    const puma = spells()
      .split(NL)
      .find((l) => l.includes('^Spirit of the Puma^'))!
      .replace(/\r$/, '')
      .split('^')
    const as = (id: number, name: string, levels: (i: number) => number) =>
      puma.map((v, i) => (i === 0 ? String(id) : i === 1 ? name : i >= 36 && i < 52 ? String(levels(i - 36)) : v)).join('^')
    const text = [
      as(90001, 'At the Cap', (c) => (c === 3 ? LEVEL_CAP : 255)),
      as(90006, 'At a Top Rank', (c) => (c === 3 ? HIGHEST_SPELL_LEVEL : 255)),
      as(90002, 'Past the Cap', (c) => (c === 3 ? HIGHEST_SPELL_LEVEL + 1 : c === 5 ? 65 : 255)),
      as(90003, 'Past the Cap Too', (c) => (c === 3 ? HIGHEST_SPELL_LEVEL + 1 : c === 5 ? 65 : 255)),
      as(90004, 'An Item Effect', () => 255),
      // An ability granted outside the spell book: 254 for the class, no level.
      as(90005, 'An Ability', (c) => (c === 3 ? 254 : 255))
    ].join(NL)
    const book = SpellBook.parse(text, strings())
    expect([...book.all()].map((s) => s.name)).toEqual(['At the Cap', 'At a Top Rank', 'An Item Effect', 'An Ability'])
    expect(HIGHEST_SPELL_LEVEL).toBe(60)
    expect(book.get(90002)).toBeUndefined()
  })

  it('times Harm Touch X from its own ability row, not an NPC’s Harm Touch at rank ten', () => {
    // Rows 88 (the shadowknight's Harm Touch, an ability: 254), 13540 (Harm Touch X, 254, six ticks) and
    // 17042 (an NPC's Harm Touch, every class 255, six ticks). Dropping the ability rows (LT-215) sent
    // "Harm Touch X" to the NPC row at rank 10, nine ticks with the DoT tier bonus: 54 s for a 36 s spell.
    const book = fixtureBook()
    expect(book.resolve('Harm Touch X')).toMatchObject({ spell: { id: 13540, formula: 6, cap: 6 }, rank: 0 })
    // The name alone is the class's ability, over the NPC's row of the same name.
    expect(book.resolve('Harm Touch')?.spell.id).toBe(88)
    expect(book.get(17042)?.name).toBe('Harm Touch')
  })

  it('gives the highest rank seen of each spell, by its own name', () => {
    const ranks = fixtureBook().ranksOf(['Envenomed Bolt III', 'Envenomed Bolt X', 'Envenomed Bolt VII', 'Superior Healing', 'Not A Spell IV'])
    expect([...ranks]).toEqual([['Envenomed Bolt', 10]])
  })

  it('holds identical class levels and effects once', () => {
    const book = SpellBook.parse(spells(), strings())
    const all = [...book.all()]
    const levels = new Set(all.map((s) => s.classLevels))
    expect(levels.size).toBe(new Set(all.map((s) => s.classLevels.join(','))).size)
  })
})

describe('what the spell file says about reach and resists', () => {
  it('reads the resist type, the range and the area range', () => {
    const bolt = fixtureBook().named('Envenomed Bolt')!
    expect(bolt).toMatchObject({ resist: 'poison', range: 200, aeRange: 0 })
    expect(fixtureBook().named('Plague')!.resist).toBe('disease')
  })
})

describe('a spell file laid out differently', () => {
  it('is refused rather than read from the wrong columns', () => {
    const rows = readFileSync(join(__dirname, '..', 'fixtures', 'spells_us.txt'), 'latin1')
      .split(NL)
      .filter((l) => l.split('^').length > 100)
    const shifted = Array.from({ length: 12 }, () => rows)
      .flat()
      .map((l) => 'x^' + l)
      .join(NL)
    expect(() => SpellBook.parse(shifted, readFileSync(join(__dirname, '..', 'fixtures', 'spells_us_str.txt'), 'latin1'))).toThrow(/does not read as expected/)
  })
})
