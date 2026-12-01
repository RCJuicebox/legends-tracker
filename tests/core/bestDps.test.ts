import { describe, expect, it } from 'vitest'
import { CombatMeter } from '../../src/core/combatMeter'
import { parseLogLine } from '../../src/core/logLine'
import { bestFightOf, fightDps, sanitizeBestDps, trioKey, trioStandings, withFight, type BestFight } from '../../src/core/bestDps'
import { at } from '../helpers'

const played = { classLevels: { Monk: 50, 'Shadow Knight': 50, Shaman: 48 }, race: 'Iksar' }

/** A fight of yours from `from` to `to` (log stamps), your pet hitting too. */
function fight(lines: string) {
  const m = new CombatMeter({ fightGapSec: 10, newSessionOnZone: true })
  m.setSelf('Kelwyn')
  for (const raw of lines.trim().split('\n')) m.handle(parseLogLine(raw.trim())!)
  return m.fights[0]
}

const LONG = `
  [Thu Sep 24 20:00:00 2026] You have entered The Plane of Fear 4 (Refined).
  [Thu Sep 24 20:00:05 2026] You punch a fetid fiend for 1000 points of damage.
  [Thu Sep 24 20:00:05 2026] Jobarab told you, 'Attacking a fetid fiend Master.'
  [Thu Sep 24 20:00:06 2026] Jobarab slashes a fetid fiend for 500 points of damage.
  [Thu Sep 24 20:00:15 2026] You punch a fetid fiend for 1000 points of damage.
  [Thu Sep 24 20:00:24 2026] You punch a fetid fiend for 1000 points of damage.
  [Thu Sep 24 20:00:24 2026] Aldric slashes a fetid fiend for 900 points of damage.
  [Thu Sep 24 20:00:24 2026] You have slain a fetid fiend!`

const f = (at: number, dps: number, pets = 0): BestFight => ({ at, sec: 30, name: 'a mob', zone: 'Kedge Keep', you: dps * 30, pets: pets * 30, level: 50, race: 'Iksar' })

describe('Best DPS', () => {
  it('names a trio the way /who does, in class-number order', () => {
    expect(trioKey(played.classLevels)).toBe('SHD/MNK/SHM')
    expect(trioKey({})).toBe('')
  })

  it('keeps a long fight of yours: your damage and your pets, not the group', () => {
    const seg = fight(LONG)
    const kept = bestFightOf(seg, played)!
    expect(kept).toMatchObject({ sec: 20, you: 3000, pets: 500, level: 48, race: 'Iksar', zone: 'The Plane of Fear 4 (Refined)' })
    expect(fightDps(kept, true)).toBe(175)
    expect(fightDps(kept, false)).toBe(150)
  })

  it('leaves out a fight under 20 seconds, and an open one', () => {
    const short = fight(LONG.replace('20:00:24 2026] You punch', '20:00:16 2026] You punch').replace(/20:00:24/g, '20:00:17'))
    expect(bestFightOf(short, played)).toBeNull()
    expect(bestFightOf({ ...fight(LONG), open: true }, played)).toBeNull()
  })

  it('averages the ten best fights, from three on', () => {
    const list = [900, 500, 100, 100, 100, 100, 100, 100, 100, 100, 1].map((d, i) => f(i, d))
    const [t] = trioStandings({ 'SHD/MNK/SHM': list }, true)
    // 900 + 500 + eight of 100: the eleventh (1) is not among the ten.
    expect(t).toMatchObject({ figure: 220, counted: 10, peak: 900, fights: 11 })
    expect(t.top).toHaveLength(10)
    // Three fights give a figure: their average.
    expect(trioStandings({ X: [f(1, 300), f(2, 200), f(3, 100)] }, true)[0]).toMatchObject({ figure: 200, counted: 3 })
    // Two do not.
    expect(trioStandings({ X: [f(1, 300), f(2, 200)] }, true)[0]).toMatchObject({ figure: null, peak: 300 })
  })

  it('ranks with your pets or without', () => {
    const list = [f(1, 100, 300), f(2, 200, 0), f(3, 150, 0)]
    expect(trioStandings({ X: list }, true)[0].top.map((x) => x.at)).toEqual([1, 2, 3])
    expect(trioStandings({ X: list }, false)[0].top.map((x) => x.at)).toEqual([2, 3, 1])
  })

  it('replaces a fight kept again, and keeps the best by either measure', () => {
    expect(withFight([f(1, 100)], f(1, 120))).toEqual([f(1, 120)])
    let list: BestFight[] = []
    for (let i = 0; i < 60; i++) list = withFight(list, f(i, i))
    // One great with its pet, poor alone: kept for the with-pets ranking.
    list = withFight(list, f(100, 1, 500))
    expect(list.length).toBeLessThanOrEqual(80)
    expect(list.some((x) => x.at === 100)).toBe(true)
    expect(list.some((x) => x.at === 59)).toBe(true)
    expect(list.some((x) => x.at === 0)).toBe(false)
  })

  it('reads back only what is shaped as fights', () => {
    const good = f(at('Thu Sep 24 20:00:00 2026'), 100)
    expect(sanitizeBestDps({ Kelwyn_test: { 'SHD/MNK/SHM': [good, { at: 'x' }], 'not a trio': [good] }, bad: 3 })).toEqual({ Kelwyn_test: { 'SHD/MNK/SHM': [good] } })
    expect(sanitizeBestDps([])).toEqual({})
  })
})
