import { describe, expect, it } from 'vitest'
import { parseLogLine } from '../../../src/core/logLine'
import { ARTES, arteReader, arteRoute, arteViews, emptyArteTally, joinArteTallies, withTypedZones, type ArteData, type ArteTally } from '../../../src/features/epics/artes'

/** The Artes as they were known on 2026-12-12: Triumvirate's first two kills alone, the rest to find. */
const EARLY: readonly ArteData[] = ARTES.map((a) =>
  a.name === 'Triumvirate' ? { ...a, countKnown: false, steps: a.steps.map((s, i) => (i < 2 ? s : { source: 'log' as const })) } : a
)

/** Reads log text (one "[time] text" a line) as a fresh stretch. */
function read(text: string): ArteTally {
  const into = emptyArteTally()
  const r = arteReader()
  for (const raw of text.trim().split('\n')) {
    const line = parseLogLine(raw.trim())
    if (line) r(line, into)
  }
  return into
}

const UNYIELDING = `
[Tue Dec 08 10:40:00 2026] You have been assigned the task 'Arte of the Unyielding'.
[Tue Dec 08 10:45:00 2026] You have entered The Warsliks Woods.
[Tue Dec 08 10:47:35 2026] Your task 'Arte of the Unyielding' has been updated.
[Tue Dec 08 10:47:35 2026] You receive 1 platinum from the corpse.
[Tue Dec 08 10:47:35 2026] You have slain Grachnist the Destroyer!
[Tue Dec 08 22:40:00 2026] You have entered The Temple of Droga.
[Tue Dec 08 22:49:26 2026] Your task 'Arte of the Unyielding' has been updated.
[Tue Dec 08 22:49:26 2026] Chief RokGus has been slain by Soandso!
`

describe('arte log reader', () => {
  it('takes each update with its zone and the kill said after it', () => {
    const t = read(UNYIELDING)
    expect(t.Unyielding?.assigned).toBeGreaterThan(0)
    expect(t.Unyielding?.updates.map((u) => [u.zone, u.mob])).toEqual([
      ['The Warsliks Woods', 'Grachnist the Destroyer'],
      ['The Temple of Droga', 'Chief RokGus']
    ])
  })

  it('names the zone without its instance, and leaves a kill said too late unnamed', () => {
    const t = read(`
      [Tue Dec 08 10:00:00 2026] You have entered Karnor's Castle - Solo 2 (Adaptive).
      [Tue Dec 08 10:00:01 2026] Your task 'Arte of the Summoner' has been updated.
      [Tue Dec 08 10:00:30 2026] You have slain a drolvarg warrior!
    `)
    expect(t.Summoner?.updates).toEqual([{ at: expect.any(Number), zone: "Karnor's Castle" }])
  })

  it('marks an Arte learned, and a new assignment starts it over across stretches', () => {
    const a = read(`${UNYIELDING}\n[Tue Dec 08 23:00:00 2026] You have learned the Unyielding Arte.`)
    expect(a.Unyielding?.learned).toBeGreaterThan(0)
    const b = read(`[Wed Dec 09 10:00:00 2026] You have been assigned the task 'Arte of the Unyielding'.`)
    expect(joinArteTallies([a, b]).Unyielding?.updates).toEqual([])
    const c = read(`[Wed Dec 09 10:00:00 2026] Your task 'Arte of the Unyielding' has been updated.`)
    expect(joinArteTallies([read(UNYIELDING), c]).Unyielding?.updates).toHaveLength(3)
  })
})

describe('arte views', () => {
  it('counts steps done, and fills a step not known here from the log', () => {
    const v = arteViews(
      {
        ...read(UNYIELDING),
        Triumvirate: {
          updates: [
            { at: 1, zone: 'The Field of Bone', mob: 'Kerosh Blackhand' },
            { at: 2, zone: 'The Crypt of Dalnir', mob: 'the Kly Overseer' },
            { at: 3, zone: 'Kaesora', mob: 'a scaled wolf' }
          ]
        }
      },
      EARLY
    )
    const u = v.find((x) => x.name === 'Unyielding')!
    expect([u.status, u.done, u.steps[1].done, u.steps[2].done]).toEqual(['in progress', 2, true, false])
    const t = v.find((x) => x.name === 'Triumvirate')!
    expect(t.steps[0]).toMatchObject({ mob: 'Kerosh Blackhand', source: 'log', done: true })
    expect(t.steps[2]).toMatchObject({ mob: 'a scaled wolf', zone: 'Kaesora', source: 'yours', done: true })
    expect(t.steps[3].mob).toBeUndefined()
    expect(v.find((x) => x.name === 'Summoner')!.status).toBe('not started')
  })

  it('learned is every step done', () => {
    const v = arteViews({ Summoner: { updates: [], learned: 5 } })
    expect(v[0]).toMatchObject({ status: 'learned', done: 6 })
  })
})

describe('arte route', () => {
  it('runs the fewest zone lines from Cabilis, sharing zones the Artes need, each in its own order', () => {
    const r = arteRoute(arteViews({}))
    expect(r.from).toBe('Cabilis')
    // 18 kills in 12 stops and 36 zone lines (the order of fewest stops ran 47).
    expect(r.stops.reduce((n, s) => n + s.steps.length, 0)).toBe(18)
    expect(r.stops).toHaveLength(12)
    expect(r.lines).toBe(36)
    expect(r.stops.reduce((n, s) => n + s.lines, 0)).toBe(36)
    // Droga, Karnor's and Sebilis do a kill of every Arte in one visit.
    const at = (zone: string) => r.stops.filter((s) => s.zone === zone).map((s) => s.steps.map((x) => `${x.arte} ${x.n}`))
    expect(at('The Temple of Droga')).toEqual([['Summoner 2', 'Triumvirate 3', 'Unyielding 2']])
    expect(at("Karnor's Castle")).toEqual([['Summoner 5', 'Triumvirate 4', 'Unyielding 4']])
    expect(r.stops.at(-1)!.zone).toBe('The Ruins of Sebilis')
    // The way there is named: Sebilis is through the Emerald Jungle and Trakanon's Teeth from the City of Mist.
    expect(r.stops.at(-1)).toMatchObject({ lines: 3, through: ['The Emerald Jungle', "Trakanon's Teeth"] })
    expect(r.blocked).toEqual([])
    for (const name of ['Summoner', 'Triumvirate', 'Unyielding'] as const) {
      const ns = r.stops.flatMap((s) => s.steps.filter((x) => x.arte === name).map((x) => x.n))
      expect(ns).toEqual([1, 2, 3, 4, 5, 6])
    }
  })

  it('takes a wizard or druid port where it is quicker, as one zone line', () => {
    const r = arteRoute(arteViews({}), undefined, 'Cabilis', true)
    // 25 against 36 walked, the same 12 stops.
    expect(r.lines).toBe(25)
    expect(r.stops).toHaveLength(12)
    // Dan: Kaesora "is really just Port to EJ": the Emerald Jungle, the Field of Bone, Kaesora.
    expect(r.stops.find((s) => s.zone === 'Kaesora')).toMatchObject({ port: 'The Emerald Jungle', lines: 3, through: ['The Field of Bone'] })
    // A zone next door is walked: a port is no quicker than one line.
    expect(r.stops[0]).toMatchObject({ zone: 'The Field of Bone', lines: 1 })
    expect(r.stops[0].port).toBeUndefined()
    for (const name of ['Summoner', 'Triumvirate', 'Unyielding'] as const) {
      const ns = r.stops.flatMap((s) => s.steps.filter((x) => x.arte === name).map((x) => x.n))
      expect(ns).toEqual([1, 2, 3, 4, 5, 6])
    }
  })

  it('begins where you stand', () => {
    const r = arteRoute(arteViews({}), ['Unyielding'], 'Howling Stones')
    // Unyielding alone, from Howling Stones: the Overthere to the Warsliks Woods is two lines.
    expect(r.stops[0]).toMatchObject({ zone: 'The Warsliks Woods', lines: 2, through: ['The Overthere'] })
    expect(r.from).toBe('Howling Stones')
  })

  it('stops an Arte at a step with no zone', () => {
    const r = arteRoute(arteViews({}, EARLY))
    // 6 + 6 + 2 kills in 14 − 3 shared = 11 visits.
    expect(r.stops.reduce((n, s) => n + s.steps.length, 0)).toBe(14)
    expect(r.stops).toHaveLength(11)
    expect(r.blocked).toEqual([{ arte: 'Triumvirate', n: 3 }])
  })

  it('starts each Arte where it has got to, skips learned ones, and takes typed zones', () => {
    const views = arteViews(
      {
        Unyielding: { updates: [], learned: 1 },
        Summoner: {
          updates: [
            { at: 1, zone: 'x' },
            { at: 2, zone: 'y' }
          ]
        }
      },
      EARLY
    )
    const typed = withTypedZones(views, { Triumvirate: { 3: 'Kaesora' } })
    const r = arteRoute(typed, ['Summoner', 'Triumvirate'])
    expect(r.stops.flatMap((s) => s.steps.filter((x) => x.arte === 'Summoner').map((x) => x.n))).toEqual([3, 4, 5, 6])
    // The Field of Bone and Dalnir first, so Kaesora is one visit for both.
    expect(r.stops.map((s) => s.zone).slice(0, 3)).toEqual(['The Field of Bone', 'The Crypt of Dalnir', 'Kaesora'])
    expect(r.stops.some((s) => s.steps.some((x) => x.arte === 'Unyielding'))).toBe(false)
    // Triumvirate 3 typed as Kaesora: Summoner 3 is Kaesora too, so one visit.
    const kae = r.stops.find((s) => s.zone === 'Kaesora')!
    expect(kae.steps.map((s) => `${s.arte} ${s.n}`).sort()).toEqual(['Summoner 3', 'Triumvirate 3'])
    expect(r.blocked).toEqual([{ arte: 'Triumvirate', n: 4 }])
  })
})
