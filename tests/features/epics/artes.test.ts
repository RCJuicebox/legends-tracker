import { describe, expect, it } from 'vitest'
import { parseLogLine } from '../../../src/core/logLine'
import { arteReader, arteRoute, arteViews, emptyArteTally, joinArteTallies, withTypedZones, type ArteTally } from '../../../src/features/epics/artes'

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
    const v = arteViews({
      ...read(UNYIELDING),
      Triumvirate: {
        updates: [
          { at: 1, zone: 'The Field of Bone', mob: 'Kerosh Blackhand' },
          { at: 2, zone: 'The Crypt of Dalnir', mob: 'the Kly Overseer' },
          { at: 3, zone: 'Kaesora', mob: 'a scaled wolf' }
        ]
      }
    })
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
  it('shares a zone two Artes need next, and stops an Arte at a step with no zone', () => {
    const views = arteViews({})
    const r = arteRoute(views)
    // Unyielding and Summoner both have Droga second and Karnor's and Sebilis late: those are visited once.
    const zones = r.stops.map((s) => s.zone)
    expect(zones.filter((z) => z === 'The Temple of Droga')).toHaveLength(1)
    expect(zones.filter((z) => z === "Karnor's Castle")).toHaveLength(1)
    expect(zones.filter((z) => z === 'The Ruins of Sebilis')).toHaveLength(1)
    expect(r.stops.reduce((n, s) => n + s.steps.length, 0)).toBe(14)
    // 6 + 6 + 2 kills in 14 − 3 shared = 11 visits.
    expect(r.stops).toHaveLength(11)
    expect(r.blocked).toEqual([{ arte: 'Triumvirate', n: 3 }])
    // Each Arte keeps its own order.
    for (const name of ['Summoner', 'Unyielding'] as const) {
      const ns = r.stops.flatMap((s) => s.steps.filter((x) => x.arte === name).map((x) => x.n))
      expect(ns).toEqual([1, 2, 3, 4, 5, 6])
    }
  })

  it('starts each Arte where it has got to, skips learned ones, and takes typed zones', () => {
    const views = arteViews({
      Unyielding: { updates: [], learned: 1 },
      Summoner: {
        updates: [
          { at: 1, zone: 'x' },
          { at: 2, zone: 'y' }
        ]
      }
    })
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
