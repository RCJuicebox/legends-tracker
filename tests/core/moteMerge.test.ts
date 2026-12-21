import { describe, expect, it } from 'vitest'
import { combineScans, mergeRebuilt, type CharacterScan } from '../../src/core/moteMerge'
import type { MoteCounts, MoteSession, MoteState } from '../../src/core/motes'

const scan = (logPath: string, daily: Record<string, MoteCounts>, dailyFragments?: Record<string, MoteCounts>): CharacterScan => ({
  logPath,
  stem: logPath,
  state: { active: null, sessions: [], daily, ...(dailyFragments ? { dailyFragments } : {}) },
  lastTime: 0,
  end: 0
})

describe('a rebuild of the mote history', () => {
  it("adds every character's fragments up by day, beside the motes", () => {
    const rebuilt = combineScans(
      {
        characters: [scan('a.txt', { '2026-11-12': { major: 1 } }, { '2026-11-12': { superior: 1 } }), scan('b.txt', {}, { '2026-11-12': { superior: 2, minor: 1 } })],
        days: ['2026-11-12']
      },
      'a.txt',
      false
    )
    expect(rebuilt.daily).toEqual({ '2026-11-12': { major: 1 } })
    expect(rebuilt.dailyFragments).toEqual({ '2026-11-12': { superior: 3, minor: 1 } })
  })

  it("takes the logs' fragment counts for the days they cover and keeps the others", () => {
    const current: MoteState = { active: null, sessions: [], daily: {}, dailyFragments: { '2026-11-11': { major: 4 }, '2026-11-12': { major: 9 } } }
    const merged = mergeRebuilt(current, { sessions: [], daily: {}, dailyFragments: { '2026-11-12': { major: 1 } }, days: ['2026-11-12'], active: null })
    expect(merged.dailyFragments).toEqual({ '2026-11-11': { major: 4 }, '2026-11-12': { major: 1 } })
    // A history from before fragments were counted by day is read again once; after a rebuild it is not.
    expect(merged.fragmentsByDay).toBe(true)
  })

  it('keeps the manual session running and takes the rebuilt instance run beside it', () => {
    const run = (id: string, kind: MoteSession['kind'], name: string): MoteSession => ({
      id,
      kind,
      name,
      startedAt: 1,
      endedAt: null,
      outcome: 'active',
      motes: {},
      outsideSince: null,
      outsideMs: 0
    })
    const manual = run('m', 'manual', 'Manual session')
    const crawl = run('c', 'instance', 'Befallen 4 (Refined)')
    const merged = mergeRebuilt({ active: null, manual, sessions: [], daily: {} }, { sessions: [], daily: {}, dailyFragments: {}, days: [], active: crawl })
    expect(merged.manual?.id).toBe('m')
    expect(merged.active?.id).toBe('c')
  })
})
