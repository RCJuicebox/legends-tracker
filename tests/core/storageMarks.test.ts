import { describe, expect, it } from 'vitest'
import { exaltedCopy, type Exaltation, type Piece, type PieceSource, type Plan } from '../../src/core/gearOptimizer'
import { restrictions } from '../../src/core/gearFinder'
import { sanitizeStorageMarks, storageMarksOf } from '../../src/core/storageMarks'

const r = restrictions('Slot: PRIMARY<br>\nClass: ALL<br>\nRace: ALL<br>')
const piece = (name: string, from: PieceSource): Piece => ({
  item: { location: from === 'storage' ? 'Storage' : 'Primary', name, id: 0, count: 1, augs: [] },
  from,
  key: name.toLowerCase(),
  r,
  stats: null,
  foci: [],
  lore: false
})
const exalt = (name: string, from: PieceSource = 'storage'): Exaltation => ({
  item: { location: 'Storage', name, id: 0, count: 1, augs: [] },
  from,
  focus: '',
  proc: 'Flux',
  r
})
const planOf = (slots: string[], after: (Piece | null)[]): Plan => ({
  slots,
  before: after.map(() => null),
  after,
  slotScoreBefore: [],
  slotScoreAfter: [],
  hasteBefore: 0,
  hasteAfter: 0,
  focusBefore: 0,
  focusAfter: 0,
  effectsBefore: 0,
  effectsAfter: 0,
  locked: []
})

describe('storageMarksOf', () => {
  it('lists the stored pieces the set wears and the stored exaltations it puts in any piece, slot by slot', () => {
    const stored = piece('Painbringer +8', 'storage')
    const worn = piece('Skycleaver', 'worn')
    const plan = planOf(
      ['Primary', 'Secondary', 'Range', 'Waist'],
      [exaltedCopy(stored, exalt('Fluxbladed Axe (Exaltation)'), 'proc'), exaltedCopy(worn, exalt('SoulFire (Exaltation)'), 'proc'), null, piece('Belt', 'bags')]
    )
    expect(storageMarksOf(plan, 'Tester', { equipment: 3, exaltations: 5 })).toEqual({
      version: 1,
      character: 'Tester',
      equipment: [{ name: 'Painbringer +8', slot: 'Primary' }],
      exaltations: [
        { name: 'Fluxbladed Axe (Exaltation)', slot: 'Primary', kind: 'proc' },
        { name: 'SoulFire (Exaltation)', slot: 'Secondary', kind: 'proc' }
      ],
      totals: { equipment: 3, exaltations: 5 }
    })
  })

  it('leaves out exaltations that are not kept in Storage', () => {
    const plan = planOf(['Primary'], [exaltedCopy(piece('Axe', 'bags'), exalt('Other (Exaltation)', 'bags'), 'proc')])
    expect(storageMarksOf(plan, 'Tester', { equipment: 0, exaltations: 0 }).exaltations).toEqual([])
  })
})

describe('sanitizeStorageMarks', () => {
  it('keeps plain names, known kinds and counts no lower than what is listed', () => {
    expect(
      sanitizeStorageMarks({
        character: 'Tester\u0007',
        equipment: [{ name: ' Painbringer +8 ', slot: 'Primary' }, { name: '', slot: 'Primary' }, 'junk'],
        exaltations: [
          { name: 'Fluxbladed Axe (Exaltation)', slot: 'Primary', kind: 'proc' },
          { name: 'Bad', slot: 'Primary', kind: 'click' }
        ],
        totals: { equipment: -1, exaltations: 24 }
      })
    ).toEqual({
      version: 1,
      character: 'Tester',
      equipment: [{ name: 'Painbringer +8', slot: 'Primary' }],
      exaltations: [{ name: 'Fluxbladed Axe (Exaltation)', slot: 'Primary', kind: 'proc' }],
      totals: { equipment: 1, exaltations: 24 }
    })
  })

  it('refuses what is not an object', () => {
    expect(sanitizeStorageMarks(null)).toBeNull()
    expect(sanitizeStorageMarks([])).toBeNull()
  })
})
