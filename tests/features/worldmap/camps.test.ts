import { describe, expect, it } from 'vitest'
import { CAMPS_MAX, campMarks, routeLength, routeWaypoints, sanitizeCamp, sanitizeCamps, saveCamp, type Camp } from '../../../src/features/worldmap/camps'

// The player's camps on the World Map: what a kept camp must have, the file read back, a camp saved in
// its place, and a route's length and turns as /waypoint takes them.

const camp = (over: Partial<Camp> = {}): Camp => ({
  id: 'c1',
  zone: 'chardok',
  name: 'Enslaved miners',
  loc: [514.44, -367.02, -284.92],
  mobs: ['an Enslaved Iksar Miner'],
  note: '',
  at: 1,
  ...over
})

describe('a camp', () => {
  it('keeps a zone, a name and a /loc, tidied', () => {
    expect(sanitizeCamp({ id: 'c1', zone: ' Chardok ', name: ' Enslaved miners ', loc: [514.444, -367.021, -284.92], mobs: ['a', 'a', '', 7], note: 'n', at: 5 })).toEqual({
      id: 'c1',
      zone: 'chardok',
      name: 'Enslaved miners',
      loc: [514.44, -367.02, -284.92],
      mobs: ['a'],
      note: 'n',
      at: 5
    })
  })

  it('is refused without a zone, a name or a whole /loc', () => {
    expect(sanitizeCamp(null)).toBeNull()
    expect(sanitizeCamp({ ...camp(), zone: '' })).toBeNull()
    expect(sanitizeCamp({ ...camp(), zone: '../x' })).toBeNull()
    expect(sanitizeCamp({ ...camp(), name: ' ' })).toBeNull()
    expect(sanitizeCamp({ ...camp(), loc: [1, 2] })).toBeNull()
    expect(sanitizeCamp({ ...camp(), loc: [1, 2, Number.NaN] })).toBeNull()
  })

  it('gets an id when it has none', () => {
    expect(sanitizeCamp({ ...camp(), id: undefined })?.id).toMatch(/^camp-/)
  })

  it('keeps a route of whole points only', () => {
    expect(sanitizeCamp({ ...camp(), route: { from: 'the zone-in', pts: [1.4, 2, 3, 4, 5, 6] } })?.route).toEqual({ from: 'the zone-in', pts: [1, 2, 3, 4, 5, 6] })
    expect(sanitizeCamp({ ...camp(), route: { pts: [1, 2, 3, 4] } })?.route).toBeUndefined()
    expect(sanitizeCamp({ ...camp(), route: { pts: [1, 2, 3] } })?.route).toBeUndefined()
  })
})

describe('the camps file', () => {
  it('keeps the camps that make sense, each id once', () => {
    expect(sanitizeCamps({ camps: [camp(), camp(), { nope: 1 }, camp({ id: 'c2' })] }).map((c) => c.id)).toEqual(['c1', 'c2'])
    expect(sanitizeCamps(null)).toEqual([])
    expect(sanitizeCamps({ camps: 'x' })).toEqual([])
  })

  it('keeps at most CAMPS_MAX', () => {
    expect(sanitizeCamps({ camps: Array.from({ length: CAMPS_MAX + 5 }, (_, i) => camp({ id: `c${i}` })) })).toHaveLength(CAMPS_MAX)
  })

  it('saves a camp in its place, or adds it', () => {
    const list = [camp(), camp({ id: 'c2' })]
    expect(saveCamp(list, camp({ name: 'New name' })).map((c) => c.name)).toEqual(['New name', 'Enslaved miners'])
    expect(saveCamp(list, camp({ id: 'c3' })).map((c) => c.id)).toEqual(['c1', 'c2', 'c3'])
    const full = Array.from({ length: CAMPS_MAX }, (_, i) => camp({ id: `c${i}` }))
    expect(saveCamp(full, camp({ id: 'new' }))).toHaveLength(CAMPS_MAX)
  })
})

describe('a route', () => {
  it('is as long as its pieces, heights counted', () => {
    expect(routeLength([0, 0, 0, 3, 4, 0, 3, 4, 12])).toBe(17)
    expect(routeLength([])).toBe(0)
  })

  it('turns into /waypoints: the map’s x and y negated and swapped', () => {
    expect(routeWaypoints([-851, -122, 102, 365, -510, -282])).toEqual([
      { y: 122, x: 851, z: 102 },
      { y: 510, x: -365, z: -282 }
    ])
  })
})

describe('a camp on the game’s map', () => {
  it('draws the way in gold, calls out a drop, and labels the camp', () => {
    const marks = campMarks([camp({ name: 'Enslaved miners, east', route: { from: '', pts: [0, 0, 100, 10, 0, 100, 20, 0, 60] } })])
    expect(marks).toEqual([
      'L 0.0000, 0.0000, 100.0000, 10.0000, 0.0000, 100.0000, 240, 190, 60',
      'L 10.0000, 0.0000, 100.0000, 20.0000, 0.0000, 60.0000, 240, 190, 60',
      'P 10.0000, 0.0000, 100.0000, 240, 190, 60, 2, down',
      'P 367.0200, -514.4400, -284.9200, 240, 190, 60, 3, Camp_Enslaved_miners_east'
    ])
  })

  it('is a label alone without a route, and nothing for no camp', () => {
    expect(campMarks([camp()])).toHaveLength(1)
    expect(campMarks([])).toEqual([])
  })

  it('keeps only a true onMap', () => {
    expect(sanitizeCamp({ ...camp(), onMap: true })?.onMap).toBe(true)
    expect(sanitizeCamp({ ...camp(), onMap: 'yes' })).not.toHaveProperty('onMap')
  })
})
