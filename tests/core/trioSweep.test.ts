import { describe, expect, it } from 'vitest'
import { restrictions } from '../../src/core/gearFinder'
import { parseStatsBlock } from '../../src/core/inventory'
import { PRESETS } from '../helpers'
import type { Exaltation, Piece, PieceSource } from '../../src/core/gearOptimizer'
import type { GearInput } from '../../src/core/gearWork'
import {
  allTrios,
  bestFocusCarriers,
  onPetKeeps,
  petSweepKeeps,
  petSweepSpells,
  PET_SWEEP_SLOTS,
  readSweep,
  runSweepJobs,
  sweepFingerprint,
  sweepResult,
  trioName,
  type SweepJob
} from '../../src/core/trioSweep'
import type { PetPiece, PetProfile } from '../../src/core/pets'
import type { ItemStats } from '../../src/core/inventory'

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
    const r = sweepResult(input, jobs, uses, [new Map()], 5)
    expect(r.keep).toEqual({
      'Charm A': "War/Clr/Pal's best set wears it (Tank)",
      'Charm B': "War/Clr/Pal's best set wears it (Tank)",
      'Warrior Belt': "War/Clr/Pal's best set wears it (Tank)",
      'Wizard Belt': "Wiz/Mag/Enc's best set wears it (Caster)",
      'Weak Belt': "Clr/Dru/Shm's best set wears it (Balanced)"
    })
    const r2 = sweepResult(input, jobs.slice(0, 2), uses.slice(0, 2), [new Map()], 5)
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

describe('petSweepSpells', () => {
  it('tries the newest pet of each element, then the one before; a spell with no colon is its own kind', () => {
    const spells = [
      { spell: 'Elementalkin: Water', level: 2 },
      { spell: 'Conjuration: Water', level: 41 },
      { spell: 'Greater Conjuration: Water', level: 49 },
      { spell: 'Greater Conjuration: Earth', level: 46 },
      { spell: 'Conjuration: Earth', level: 44 },
      { spell: 'Manifest Elements', level: 50 }
    ]
    expect(petSweepSpells(spells)).toEqual([['Greater Conjuration: Water', 'Conjuration: Water'], ['Greater Conjuration: Earth', 'Conjuration: Earth'], ['Manifest Elements']])
  })
})

describe('petSweepKeeps', () => {
  const petPiece = (name: string, lines: string[]): PetPiece => {
    const sb = lines.join('<br>')
    return {
      item: { location: 'General1', name, id: 0, count: 1, augs: [] },
      from: 'bags',
      key: name.toLowerCase(),
      r: restrictions(sb),
      stats: parseStatsBlock(sb) as ItemStats,
      lore: false,
      noPet: false
    }
  }
  const profile: PetProfile = {
    spell: 'Test Earth',
    classes: ['war'],
    level: 49,
    hp: 3000,
    stats: { STR: 150, STA: 150, AGI: 100, DEX: 100, WIS: 50, INT: 50 },
    casts: false,
    melee: { damage: 20, delay: 30, bonus: 10, dualWield: 0.5 },
    unsure: []
  }
  const factors = { war: { hp: 20, mana: 0, end: 15 } }

  it("keeps what the mage pet's best sets wear: a warrior's or a magician's, the better-ratio weapons", () => {
    const fast = petPiece('Fast Blade', ['Slot: PRIMARY SECONDARY', 'Skill: 1H Slashing Atk Delay: 20', 'DMG: 16', 'Class: WAR'])
    const slow = petPiece('Slow Club', ['Slot: PRIMARY SECONDARY', 'Skill: 1H Blunt Atk Delay: 40', 'DMG: 20', 'Class: WAR'])
    const fast2 = petPiece('Fast Blade II', ['Slot: PRIMARY SECONDARY', 'Skill: 1H Slashing Atk Delay: 20', 'DMG: 15', 'Class: WAR'])
    const robe = petPiece('Mage Robe', ['Slot: CHEST', 'AC: 20', 'HP: 50', 'Class: MAG'])
    const clrHelm = petPiece('Cleric Helm', ['Slot: HEAD', 'AC: 40', 'HP: 80', 'Class: CLR'])
    const rings = Array.from({ length: 12 }, (_, i) => petPiece(`Ring ${i}`, ['Slot: FINGERS', `HP: ${100 - i}`, 'Class: ALL']))
    const { keep, searches } = petSweepKeeps([fast, slow, fast2, robe, clrHelm, ...rings], [{ profile, factors }])
    expect(searches).toBe(9)
    expect(keep.get('Fast Blade')?.why).toMatch(/^the Test Earth pet's best set wears it \(/)
    expect(keep.has('Fast Blade II')).toBe(true)
    expect(keep.has('Slow Club')).toBe(false)
    expect(keep.has('Mage Robe')).toBe(true)
    expect(keep.has('Cleric Helm')).toBe(false)
    // Two ring slots: only the two best rings.
    expect(rings.filter((r) => keep.has(r.item.name)).map((r) => r.item.name)).toEqual(['Ring 0', 'Ring 1'])
    expect(PET_SWEEP_SLOTS).toBe(10)
  })

  it("keeps the best weapons any pet would hold, though the mage pet's own fists beat them", () => {
    const strong: PetProfile = { ...profile, melee: { damage: 30, delay: 20, bonus: 20, dualWield: 0.7 } }
    const dagas = petPiece('Dagas', ['Slot: PRIMARY SECONDARY', 'Skill: 1H Slashing Atk Delay: 21', 'DMG: 11', 'Class: WAR'])
    const dagas2 = petPiece('Dagas II', ['Slot: PRIMARY SECONDARY', 'Skill: 1H Slashing Atk Delay: 21', 'DMG: 10', 'Class: WAR'])
    const worse = petPiece('Rusty Blade', ['Slot: PRIMARY SECONDARY', 'Skill: 1H Slashing Atk Delay: 30', 'DMG: 6', 'Class: WAR'])
    const great = petPiece('Big Sword', ['Slot: PRIMARY', 'Skill: 2H Slashing Atk Delay: 40', 'DMG: 30', 'Class: WAR'])
    const { keep } = petSweepKeeps([dagas, dagas2, worse, great], [{ profile: strong, factors }])
    expect(keep.get('Dagas')?.why).toMatch(/, weapons\)$/)
    expect(keep.has('Dagas II')).toBe(true)
    expect(keep.get('Big Sword')?.why).toMatch(/, two-handed\)$/)
    expect(keep.has('Rusty Blade')).toBe(false)
  })

  it('keeps what the pet wears now', () => expect(onPetKeeps(['Belt of the Four Winds +4']).get('Belt of the Four Winds +4')?.why).toBe('your pet wears it now'))
})
