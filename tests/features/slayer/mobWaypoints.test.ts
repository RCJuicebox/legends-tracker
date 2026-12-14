import { describe, expect, it } from 'vitest'
import { mobWaypointKey, mobWaypoints } from '../../../src/features/slayer/main'

// Gear › Upgrades puts a drop's /waypoint beside its mob's name: where the spawn tables give that mob
// one spot alone in the zone the item drops in.

describe('the waypoints of the mobs a drop names', () => {
  it('gives a named of one spot its /waypoint, under its zone and name', () => {
    const w = mobWaypoints([{ zone: 'Chardok', mob: 'Arch Inspector Nibi`zi' }])
    expect(w[mobWaypointKey('Chardok', 'Arch Inspector Nibi`zi')]).toMatch(/^\/waypoint -?\d+, -?\d+$/)
  })

  it('gives none to a mob of many spots, nor to one the zone has no spawn of', () => {
    const w = mobWaypoints([
      { zone: 'Najena', mob: 'a goblin magician' },
      { zone: 'Chardok', mob: 'Lady Vox' },
      { zone: 'No Such Zone', mob: 'Arch Inspector Nibi`zi' }
    ])
    expect(w).toEqual({})
  })
})
