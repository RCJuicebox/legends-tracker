import { describe, expect, it } from 'vitest'
import { readVoidLine, voidWeek, voidWeekEnd, voidWeekStart, type VoidLog } from '../../src/core/voidWeekly'

const at = (iso: string) => Date.parse(iso)

/** Lines as the log has them, with their times. */
function read(lines: [string, string][]): VoidLog {
  const into: VoidLog = { gifts: [] }
  for (const [time, text] of lines) readVoidLine(into, text, at(time))
  return into
}

describe('the Void weekly rewards', () => {
  it('counts each one handed over, with the boss whose task gave it', () => {
    const log = read([
      ['2026-12-09T15:59:12Z', "You have been assigned the task 'Potential of the Void - Faydedar - Weekly'."],
      ['2026-12-09T16:00:26Z', "Your task 'Potential of the Void - Faydedar - Weekly' has been updated."],
      ['2026-12-09T16:00:26Z', 'You have been given: Void-Touched Potential'],
      ['2026-12-09T16:05:00Z', "Your task 'Fragment of the Void - Guardians of the Peak - Weekly' has been updated."],
      ['2026-12-09T16:05:00Z', 'You have been given: Void Fragment of the Beyond'],
      ['2026-12-09T16:06:00Z', 'You have been given: Dungeon Crawlers Reincarnation Token'],
      ['2026-12-09T16:07:00Z', "Someone tells the guild, 'Void Fragment of the Beyond'"]
    ])
    expect(log.gifts).toEqual([
      { item: 'Void-Touched Potential', at: at('2026-12-09T16:00:26Z'), from: 'Faydedar' },
      { item: 'Void Fragment of the Beyond', at: at('2026-12-09T16:05:00Z'), from: 'Guardians of the Peak' }
    ])
  })

  it('names no boss when the task update is not just before, or is another kind', () => {
    const log = read([
      ['2026-12-09T15:00:00Z', "Your task 'Potential of the Void - Innoruuk - Weekly' has been updated."],
      ['2026-12-09T16:00:00Z', 'You have been given: Void-Touched Potential'],
      ['2026-12-09T16:10:00Z', "Your task 'Potential of the Void - Lady Vox - Weekly' has been updated."],
      ['2026-12-09T16:10:00Z', 'You have been given: Void Fragment of the Beyond'],
      ['2026-12-09T16:20:00Z', '--You have looted a Void Fragment of the Beyond from Reward Chest.--']
    ])
    expect(log.gifts.map((g) => g.from)).toEqual([undefined, undefined, undefined])
    expect(log.gifts.map((g) => g.item)).toEqual(['Void-Touched Potential', 'Void Fragment of the Beyond', 'Void Fragment of the Beyond'])
  })

  it('starts the week on Tuesday at 11:00 Eastern, standard or daylight time', () => {
    // Wednesday Dec 9, 14:00 EST: the week began Tuesday Dec 8, 11:00 EST.
    expect(voidWeekStart(at('2026-12-09T19:00:00Z'))).toBe(at('2026-12-08T16:00:00Z'))
    // Tuesday Dec 8 at 10:59 EST is still the week before.
    expect(voidWeekStart(at('2026-12-08T15:59:00Z'))).toBe(at('2026-12-01T16:00:00Z'))
    expect(voidWeekStart(at('2026-12-08T16:00:00Z'))).toBe(at('2026-12-08T16:00:00Z'))
    // Across the clock change (Nov 1): Tuesday Nov 3, 10:00 EST is in the week from Oct 27, 11:00 EDT.
    expect(voidWeekStart(at('2026-11-03T15:00:00Z'))).toBe(at('2026-10-27T15:00:00Z'))
    expect(voidWeekEnd(at('2026-10-27T15:00:00Z'))).toBe(at('2026-11-03T16:00:00Z'))
  })

  it("shows this week's alone, as the log's weeks had them: three at most", () => {
    const gifts = [
      '2026-10-06T16:05:32Z',
      '2026-10-06T16:13:09Z',
      '2026-10-06T16:24:34Z',
      '2026-10-13T19:36:42Z',
      '2026-10-14T14:31:15Z',
      '2026-10-14T15:03:53Z',
      '2026-10-20T15:21:20Z'
    ].map((t) => ({ item: 'Void-Touched Potential', at: at(t) }))
    const week = voidWeek(gifts, at('2026-10-15T12:00:00Z'))
    expect(week.start).toBe(at('2026-10-13T15:00:00Z'))
    expect(week.items[0]).toMatchObject({ name: 'Void-Touched Potential', perWeek: 3 })
    expect(week.items[0].got).toHaveLength(3)
    expect(week.items[1]).toEqual({ name: 'Void Fragment of the Beyond', perWeek: 2, got: [] })
  })
})
