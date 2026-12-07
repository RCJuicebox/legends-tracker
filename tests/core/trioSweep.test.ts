import { describe, expect, it } from 'vitest'
import { restrictions } from '../../src/core/gearFinder'
import { parseStatsBlock } from '../../src/core/inventory'
import { PRESETS } from '../helpers'
import type { Exaltation, Piece, PieceSource } from '../../src/core/gearOptimizer'
import type { GearInput } from '../../src/core/gearWork'
import { allTrios, bestFocusCarriers, readSweep, runSweepJobs, sweepFingerprint, sweepResult, trioName, type SweepJob } from '../../src/core/trioSweep'

const block = (slot: string, classes: string) => `Slot: ${slot}<br>\nClass: ${classes}<br>\nRace: ALL<br>`
const piece = (name: string, slot: string, classes: string, hp: number, from: PieceSource = 'bags'): Piece => ({
  item: { location: from === 'worn' ? 'Waist' : 'General1', name, id: 0, count: 1, augs: [] },
  from,
  key: name.toLowerCase(),
  r: restrictions(block(slot, classes)),
  stats: parseStatsBlock(`${block(slot, classes)}HP: ${hp}<br>`),
  foci: [],
  lore: false
})
const weights: SweepJob['weights'] = { ...Object.fromEntries(Object.keys(PRESETS.Tank).map((k) => [k, 0])), hp: 1 } as SweepJob['weights']

describe('allTrios', () => {
  it('is every three of the sixteen classes, once', () => {
    const trios = allTrios()
    expect(trios).toHaveLength(560)
    expect(new Set(trios.map((t) => t.join())).size).toBe(560)
    expect(trios[0]).toEqual(['war', 'clr', 'pal'])
  })
  it('names a trio by its class codes', () => expect(trioName(['war', 'clr', 'shm'])).toBe('War/Clr/Shm'))
})

describe('runSweepJobs and sweepResult', () => {
  const warBelt = piece('Warrior Belt', 'WAIST', 'WAR', 50)
  const wizBelt = piece('Wizard Belt', 'WAIST', 'WIZ', 40)
  const weakBelt = piece('Weak Belt', 'WAIST', 'ALL', 10)
  // Legends' two Any slots take anything: two strong charms fill them, so a belt only goes round the waist.
  const charms = [piece('Charm A', 'CHARM', 'ALL', 100), piece('Charm B', 'CHARM', 'ALL', 100)]
  const input: GearInput = {
    pieces: [warBelt, wizBelt, weakBelt, ...charms],
    exaltations: [] as Exaltation[],
    wearer: { classes: ['war'], race: '', level: 50 },
    weights,
    twoHanders: true,
    hands: null,
    worth: null,
    effects: null
  }
  const jobs: SweepJob[] = [
    { trio: ['war', 'clr', 'pal'], role: 'Tank', weights },
    { trio: ['wiz', 'mag', 'enc'], role: 'Caster', weights },
    { trio: ['clr', 'dru', 'shm'], role: 'Balanced', weights }
  ]
  it('keeps what some trio wears, and leaves what none does to go', () => {
    const uses = runSweepJobs(input, jobs)
    const r = sweepResult(input, jobs, uses, new Map(), 5)
    expect(r.keep).toEqual({
      'Charm A': "War/Clr/Pal's best set wears it (Tank)",
      'Charm B': "War/Clr/Pal's best set wears it (Tank)",
      'Warrior Belt': "War/Clr/Pal's best set wears it (Tank)",
      'Wizard Belt': "Wiz/Mag/Enc's best set wears it (Caster)",
      'Weak Belt': "Clr/Dru/Shm's best set wears it (Balanced)"
    })
    const r2 = sweepResult(input, jobs.slice(0, 2), uses.slice(0, 2), new Map(), 5)
    expect(r2.keep['Weak Belt']).toBeUndefined()
    expect(r2.judged).toEqual(['Charm A', 'Charm B', 'Warrior Belt', 'Weak Belt', 'Wizard Belt'])
    expect(r2.fingerprint).toBe(sweepFingerprint(input))
    expect(readSweep(JSON.parse(JSON.stringify(r2)))).toEqual(r2)
    expect(readSweep({ version: 2 })).toBeNull()
  })
})

describe('bestFocusCarriers', () => {
  it("keeps each class's best of a line, ties all, and nothing for no strength", () => {
    const r = (classes: string) => restrictions(block('WAIST', classes))
    const kept = bestFocusCarriers([
      { name: 'War Best', focus: 'Haste III', line: 'haste', label: 'Casting speed', eff: 30, r: r('WAR') },
      { name: 'Any Good', focus: 'Haste II', line: 'haste', label: 'Casting speed', eff: 20, r: r('ALL') },
      { name: 'Any Good Too', focus: 'Haste II', line: 'haste', label: 'Casting speed', eff: 20, r: r('ALL') },
      { name: 'Any Weak', focus: 'Haste I', line: 'haste', label: 'Casting speed', eff: 10, r: r('ALL') },
      { name: 'Nothing', focus: 'Null', line: 'other', label: 'Other', eff: 0, r: r('ALL') }
    ])
    expect([...kept.keys()].sort()).toEqual(['Any Good', 'Any Good Too', 'War Best'])
    expect(kept.get('War Best')?.why).toBe('the best Casting speed focus you own for a Warrior (Haste III)')
  })
})
