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
    expect(log.gifts.filter((g) => !g.inferred)).toEqual([
      { item: 'Void-Touched Potential', at: at('2026-12-09T16:00:26Z'), from: 'Faydedar' },
      { item: 'Void Fragment of the Beyond', at: at('2026-12-09T16:05:00Z'), from: 'Guardians of the Peak' }
    ])
    // Had a fragment's gift line ever come, its task's update is not counted again.
    const week = voidWeek(log.gifts, at('2026-12-09T17:00:00Z'))
    expect(week.items[1].got).toEqual([{ at: at('2026-12-09T16:05:00Z'), from: 'Guardians of the Peak' }])
  })

  it("counts a Fragment task's last update as its fragment: the log never says it was given", () => {
    // Juicebox, 2026-12-10 (EST): Karnor's in one step, Veeshan's Peak in three; a +11 merge at 11:14.
    const log = read([
      ['2026-12-10T13:37:37Z', "You have been assigned the task 'Fragment of the Void - Drusella Sathir - Weekly'."],
      ['2026-12-10T13:47:26Z', "Your task 'Fragment of the Void - Drusella Sathir - Weekly' has been updated."],
      ['2026-12-10T15:29:09Z', "You have been assigned the task 'Fragment of the Void - Veeshans Guardians - Weekly'."],
      ['2026-12-10T15:54:30Z', "Your task 'Fragment of the Void - Veeshans Guardians - Weekly' has been updated."],
      ['2026-12-10T16:06:20Z', "Your task 'Fragment of the Void - Veeshans Guardians - Weekly' has been updated."],
      ['2026-12-10T16:13:22Z', "Your task 'Fragment of the Void - Veeshans Guardians - Weekly' has been updated."],
      ['2026-12-10T16:14:13Z', 'You have successfully merged two items together to create a new item: Celestial Fists +11']
    ])
    const week = voidWeek(log.gifts, at('2026-12-10T22:00:00Z'))
    expect(week.items[1].got).toEqual([
      { at: at('2026-12-10T13:47:26Z'), from: 'Drusella Sathir' },
      { at: at('2026-12-10T16:13:22Z'), from: 'Veeshans Guardians' }
    ])
    // Halfway through Veeshan's Peak the count shows its step so far, then moves to the last.
    expect(voidWeek(log.gifts, at('2026-12-10T16:00:00Z')).items[1].got).toHaveLength(2)
    // A Potential task's update alone gives nothing: its gift line does.
    expect(week.items[0].got).toEqual([])
  })

  it('stops at the weekly limit: a task finished past it gives nothing', () => {
    // Juicebox's week from Dec 8: three Fragment tasks finished, two +11 merges, none left over.
    const log = read([
      ['2026-12-09T00:54:24Z', "Your task 'Fragment of the Void - Guardians of the Peak - Weekly' has been updated."],
      ['2026-12-10T13:47:26Z', "Your task 'Fragment of the Void - Drusella Sathir - Weekly' has been updated."],
      ['2026-12-10T16:13:22Z', "Your task 'Fragment of the Void - Veeshans Guardians - Weekly' has been updated."]
    ])
    expect(voidWeek(log.gifts, at('2026-12-10T22:00:00Z')).items[1].got).toEqual([
      { at: at('2026-12-09T00:54:24Z'), from: 'Guardians of the Peak' },
      { at: at('2026-12-10T13:47:26Z'), from: 'Drusella Sathir' }
    ])
  })

  it('counts a Potential for each Fragment task too, from the week of Dec 15', () => {
    // Juicebox: two on Dec 15, then Drusella on Dec 25, who gave one of each with no line for either.
    const log = read([
      ['2026-12-16T03:14:08Z', "Your task 'Fragment of the Void - Guardians of the Peak - Weekly' has been updated."],
      ['2026-12-16T03:30:27Z', "Your task 'Fragment of the Void - Drusella Sathir - Weekly' has been updated."],
      ['2026-12-23T15:36:48Z', 'Void Fragment of the Beyond has been placed in your inventory!'],
      ['2026-12-26T01:12:52Z', "Your task 'Fragment of the Void - Drusella Sathir - Weekly' has been updated."]
    ])
    expect(voidWeek(log.gifts, at('2026-12-20T12:00:00Z')).items.map((i) => i.got.length)).toEqual([2, 2])
    const drusella = [{ at: at('2026-12-26T01:12:52Z'), from: 'Drusella Sathir' }]
    expect(voidWeek(log.gifts, at('2026-12-26T02:00:00Z')).items.map((i) => i.got)).toEqual([drusella, drusella])
  })

  it("gives a third Fragment task's Potential alone, and nothing for a fourth", () => {
    const boss = (time: string, name: string): [string, string] => [time, `Your task 'Fragment of the Void - ${name} - Weekly' has been updated.`]
    const log = read([
      boss('2026-12-23T01:00:00Z', 'Drusella Sathir'),
      boss('2026-12-23T02:00:00Z', 'Guardians of the Peak'),
      boss('2026-12-23T03:00:00Z', 'Veeshans Guardians'),
      boss('2026-12-23T04:00:00Z', 'Venril Sathir')
    ])
    const [potentials, fragments] = voidWeek(log.gifts, at('2026-12-24T00:00:00Z')).items
    expect(potentials.got.map((g) => g.from)).toEqual(['Drusella Sathir', 'Guardians of the Peak', 'Veeshans Guardians'])
    expect(fragments.got.map((g) => g.from)).toEqual(['Drusella Sathir', 'Guardians of the Peak'])
  })

  it('does not count a Potential twice when the log does say it was given', () => {
    const log = read([
      ['2026-12-26T01:12:52Z', "Your task 'Fragment of the Void - Drusella Sathir - Weekly' has been updated."],
      ['2026-12-26T01:12:52Z', 'You have been given: Void-Touched Potential']
    ])
    expect(voidWeek(log.gifts, at('2026-12-26T02:00:00Z')).items[0].got).toHaveLength(1)
  })

  it("starts a Fragment task's count afresh each week", () => {
    const log = read([
      ['2026-12-08T00:54:24Z', "Your task 'Fragment of the Void - Guardians of the Peak - Weekly' has been updated."],
      ['2026-12-09T00:54:24Z', "Your task 'Fragment of the Void - Guardians of the Peak - Weekly' has been updated."]
    ])
    expect(voidWeek(log.gifts, at('2026-12-08T12:00:00Z')).items[1].got).toHaveLength(1)
    expect(voidWeek(log.gifts, at('2026-12-09T12:00:00Z')).items[1].got).toEqual([{ at: at('2026-12-09T00:54:24Z'), from: 'Guardians of the Peak' }])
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
