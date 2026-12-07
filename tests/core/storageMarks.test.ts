import { describe, expect, it } from 'vitest'
import { sanitizeStorageMarks, storageMarksOf } from '../../src/core/storageMarks'
import type { SweepResult } from '../../src/core/trioSweep'

const sweep: SweepResult = {
  version: 1,
  at: 0,
  fingerprint: '',
  searches: 2240,
  judged: ['Gladius', 'Painbringer +8', 'Gladius (Exaltation)', 'SoulFire (Exaltation)'],
  keep: { 'Painbringer +8': 'War/Clr/Shm (Tank)', 'SoulFire (Exaltation)': 'Mnk/Shd/Shm (Melee)' }
}

describe('storageMarksOf', () => {
  it('lists what can go from each Storage tab, copies counted, and leaves out what was not judged', () => {
    const keyRing = [
      { kind: 'Equipment', name: 'Painbringer +8', id: 1 },
      { kind: 'Equipment', name: 'Gladius', id: 2 },
      { kind: 'Equipment', name: 'Quest Thing', id: 3 },
      { kind: 'Equipment', name: 'Cloak of Flames +3', id: 7 },
      { kind: 'Augmentation', name: 'Gladius (Exaltation)', id: 4 },
      { kind: 'Augmentation', name: 'Gladius (Exaltation)', id: 4 },
      { kind: 'Augmentation', name: 'SoulFire (Exaltation)', id: 5 },
      { kind: 'Activated', name: 'Holy Steed', id: 6 }
    ]
    expect(storageMarksOf({ ...sweep, judged: [...sweep.judged, 'Cloak of Flames +3'] }, keyRing, 'Tester', ['Cloak of Flames +5'])).toEqual({
      version: 1,
      character: 'Tester',
      searches: 2240,
      tabs: {
        equipment: { total: 4, kept: 2, go: [{ name: 'Gladius', count: 1 }] },
        exaltations: { total: 3, kept: 1, go: [{ name: 'Gladius (Exaltation)', count: 2 }] }
      }
    })
  })
})

describe('sanitizeStorageMarks', () => {
  it('keeps plain names and counts, totals no lower than what is listed', () => {
    expect(
      sanitizeStorageMarks({
        character: 'Tester\u0007',
        searches: 2240,
        tabs: { equipment: { total: -1, kept: 2, go: [{ name: ' Gladius ', count: 2 }, { name: '' }, 'junk'] } }
      })
    ).toEqual({
      version: 1,
      character: 'Tester',
      searches: 2240,
      tabs: { equipment: { total: 4, kept: 2, go: [{ name: 'Gladius', count: 2 }] }, exaltations: { total: 0, kept: 0, go: [] } }
    })
  })

  it('refuses what is not an object', () => {
    expect(sanitizeStorageMarks(null)).toBeNull()
    expect(sanitizeStorageMarks([])).toBeNull()
  })
})
