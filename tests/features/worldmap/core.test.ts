import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildWorldMap, npcsIn, parseZoneNames, pathOf, portsIn, withCasts, type WorldFiles, type WorldMapData } from '../../../src/features/worldmap/core'
import { layOut } from '../../../src/features/worldmap/board'

// The World Map built from the game's own files as they stood on 2026-12-08: the zone list's rows, every
// zone-line label of every zone's map, and the spell file's rows for the druid and wizard ports, the two
// port potions and the translocators' spells (tests/fixtures/worldmap.json).

const files = JSON.parse(readFileSync(join(__dirname, '../../fixtures/worldmap.json'), 'utf8')) as WorldFiles
const map = buildWorldMap(files)
const block = (m: WorldMapData, id: string) => m.blocks.find((b) => b.id === id)
const line = (m: WorldMapData, a: string, b: string) => m.lines.find((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a))

/** Whether the segment p–q passes through a rectangle, shrunk a little so a line may touch the block it ends at. */
function through(p: readonly [number, number], q: readonly [number, number], r: { x: number; y: number; w: number; h: number }): boolean {
  for (let i = 1; i < 40; i++) {
    const x = p[0] + ((q[0] - p[0]) * i) / 40
    const y = p[1] + ((q[1] - p[1]) * i) / 40
    if (x > r.x + 1 && x < r.x + r.w - 1 && y > r.y + 1 && y < r.y + r.h - 1) return true
  }
  return false
}

describe('the zones', () => {
  it('reads the zone list: a name, and in play when its flag is not 0', () => {
    const names = parseZoneNames("84^Tomar's Terrorfields^12^60\r\n902^Nektropos Undercrofts^0^0\r\n# a note\r\nnot^a^row^here\r\n")
    expect([...names]).toEqual([
      [84, { name: "Tomar's Terrorfields", live: true }],
      [902, { name: 'Nektropos Undercrofts', live: false }]
    ])
  })

  it('every zone in play is a block, named as Legends names it', () => {
    expect(map.blocks).toHaveLength(105)
    expect(map.unplaced).toEqual([])
    expect(block(map, 'firiona')).toMatchObject({ name: "Tomar's Terrorfields", kind: 'outdoor', cont: 'kunark' })
    // A name too long for its block is shortened on it, and whole on its card.
    expect(block(map, 'runnyeye')).toMatchObject({ name: 'Citadel of Runnyeye', full: 'Liberated Citadel of Runnyeye', kind: 'dungeon', cont: 'antonica' })
    expect(block(map, 'oot')).toMatchObject({ kind: 'sea', cont: 'seas' })
    expect(block(map, 'neriakc')).toMatchObject({ kind: 'city', cont: 'antonica' })
    // A dungeon is on the continent it is walked into from, however deep: Nagafen's Lair through Lavastorm.
    expect(block(map, 'soldungb')).toMatchObject({ cont: 'antonica' })
    expect(block(map, 'sebilis')).toMatchObject({ kind: 'dungeon', cont: 'kunark' })
    expect(block(map, 'airplane')).toMatchObject({ kind: 'plane' })
    // Not in play: Nektropos Undercrofts has a map and no block.
    expect(block(map, 'nektrunder')).toBeUndefined()
  })

  it('a zone the list takes out of play leaves the board with its lines, and a new one is named as not placed yet', () => {
    const fewer = buildWorldMap({ ...files, zoneNames: files.zoneNames.replace('36^Befallen^12', '36^Befallen^0') + '\n950^The Overgrown Hollow^12^60' })
    expect(block(fewer, 'befallen')).toBeUndefined()
    expect(fewer.lines.some((l) => l.a === 'befallen' || l.b === 'befallen')).toBe(false)
    expect(fewer.exits['commons'].map((e) => e.id)).not.toContain('befallen')
    expect(fewer.unplaced).toEqual(['Overgrown Hollow'])
    expect(fewer.problems).toEqual([])
  })

  it('with no zone list there is no board', () => {
    const none = buildWorldMap({ zoneNames: '', maps: {}, spells: '' })
    expect(none.blocks).toEqual([])
    expect(none.lines).toEqual([])
    expect(none.ports).toEqual([])
  })
})

describe('the lines', () => {
  it('every labelled way between two zones is one line, and none could not be drawn', () => {
    expect(map.lines).toHaveLength(121)
    expect(map.problems).toEqual([])
    expect(line(map, 'qeynos2', 'qeytoqrg')).toMatchObject({ kind: 'walk', unsure: false })
    // Legends' own: the click from North Ro to the New Sebilis Expedition, and Oasis to the Plane of Hate.
    expect(line(map, 'nro', 'newsebexp')?.kind).toBe('walk')
    expect(map.exits['oasis'].map((e) => e.name)).toEqual(['Northern Desert of Ro', 'Southern Desert of Ro', 'Plane of Hate', 'Timorous Deep'])
    // A second door and the old boat list are not zone lines to draw.
    expect(line(map, 'gukbottom', 'innothule')).toBeUndefined()
    expect(line(map, 'butcher', 'freporte')).toBeUndefined()
  })

  it('no line passes over a block that is not one of its ends', () => {
    const over: string[] = []
    for (const l of map.lines)
      for (let i = 1; i < l.pts.length; i++)
        for (const b of map.blocks) if (b.id !== l.a && b.id !== l.b && through(l.pts[i - 1], l.pts[i], b)) over.push(`${l.a}-${l.b} over ${b.id}`)
    expect(over).toEqual([])
  })

  it('a translocator’s hop is a dashed line on a path of its own', () => {
    const hops = map.lines.filter((l) => l.kind === 'tl')
    expect(hops.map((l) => `${l.a}-${l.b}`)).toEqual([
      'butcher-oot',
      'oot-freporte',
      'qeynos-erudsxing',
      'erudsxing-erudnext',
      'timorous-butcher',
      'timorous-overthere',
      'timorous-fieldofbone',
      'timorous-oasis'
    ])
    // Only the Overthere's is not on Legends' own labels.
    expect(hops.filter((l) => l.unsure).map((l) => l.b)).toEqual(['overthere'])
    // Timorous Deep's four leave it apart: no two lines of the board share a point between their ends.
    const inner = map.lines.flatMap((l) => l.pts.slice(1, -1).map((p) => p.join(',')))
    expect(new Set(inner).size).toBe(inner.length)
    const ends = hops.filter((l) => l.a === 'timorous').map((l) => l.pts[0].join(','))
    expect(new Set(ends).size).toBe(4)
    // Three lines step around blocks; the rest run straight.
    expect(map.lines.filter((l) => l.pts.length > 2).map((l) => `${l.a}-${l.b}`)).toEqual(['timorous-oasis', 'dreadlands-firiona', 'swampofnohope-firiona'])
  })

  it('Qeynos to Freeport is too far to draw: each end has a tag naming the other', () => {
    expect(map.tags.map((t) => [t.zone, t.toName])).toEqual([
      ['qeynos', 'East Freeport'],
      ['freporte', 'South Qeynos']
    ])
    expect(line(map, 'qeynos', 'freporte')).toBeUndefined()
  })

  it('a one-way portal out of a dungeon is listed, not drawn', () => {
    expect(map.oneWay).toEqual([
      { a: 'hole', b: 'erudnint', name: 'Erudin Palace' },
      { a: 'hole', b: 'neriakc', name: 'Neriak - Third Gate' },
      { a: 'veeshan', b: 'freporte', name: 'East Freeport' }
    ])
    expect(line(map, 'hole', 'erudnint')).toBeUndefined()
  })

  it('a way with a block between its ends steps around it, and the board says when two lines cross', () => {
    // Three blocks in a row: the outer two have no straight way past the middle one.
    const three = layOut(['qeynos2', 'qeytoqrg', 'qey2hh1'], [['qeynos2', 'qey2hh1']])
    expect(three.lines).toEqual([expect.objectContaining({ a: 'qeynos2', b: 'qey2hh1', how: 'stepped' })])
    expect(three.problems).toEqual([])
    // Four blocks in a square, joined corner to corner both ways: nothing is between either pair, and the two lines cross.
    const square = layOut(
      ['commons', 'ecommons', 'befallen', 'nro'],
      [
        ['commons', 'nro'],
        ['ecommons', 'befallen']
      ]
    )
    expect(square.lines.map((l) => l.how)).toEqual(['straight', 'straight'])
    expect(square.problems).toEqual(['lines cross: commons to nro and ecommons to befallen'])
    // A zone with no block is left out, with its ways.
    expect(layOut(['commons', 'nowhere'], [['commons', 'nowhere']]).lines).toEqual([])
  })

  it('a line as a path: straight, or its corners rounded', () => {
    expect(
      pathOf([
        [0, 0],
        [10, 0]
      ])
    ).toBe('M0 0L10 0')
    expect(
      pathOf([
        [0, 0],
        [40, 0],
        [40, 40]
      ])
    ).toBe('M0 0L31.0 0.0Q40 0 40.0 9.0L40 40')
    // A point on a straight run is no corner.
    expect(
      pathOf([
        [0, 0],
        [20, 0],
        [40, 0]
      ])
    ).toBe('M0 0L20 0L40 0')
  })
})

describe('the ports', () => {
  it('every druid and wizard port is on the zone it lands in, with its /loc', () => {
    expect(map.ports).toHaveLength(32)
    expect(new Set(map.ports.map((p) => p.zone)).size).toBe(24)
    const [druid, wizard] = portsIn(map, 'northkarana')
    expect(druid).toMatchObject({ cls: 'druid', loc: [-2706, -1494], cont: 'antonica', zoneName: 'Northern Plains of Karana' })
    expect(druid.spells.map((s) => [s.short, s.level, s.who])).toEqual([
      ['Ring', 15, 'Self'],
      ['Circle', 25, 'Group'],
      ['Zephyr', 34, 'One player'],
      ['Succor', 46, 'Group']
    ])
    expect(wizard).toMatchObject({ cls: 'wizard', loc: [-3685, 1209] })
    expect(wizard.spells.map((s) => s.spell)).toEqual(['North Karana Gate', 'North Karana Portal', 'Evacuate: North Karana', 'Translocate: North Karana'])
    expect(portsIn(map, 'northkarana', 'wizard')).toEqual([wizard])
    expect(portsIn(map, 'hateplane')[0].spells[0]).toMatchObject({ spell: 'Alter Plane: Hate', short: 'Alter Plane', level: 46, mana: 300 })
  })

  it('the two port potions are named for the item, not the spell it casts', () => {
    expect(portsIn(map, 'everfrost', 'potion')).toEqual([
      expect.objectContaining({ loc: [115, 919], spells: [expect.objectContaining({ name: 'Potion of the Frost', spell: 'Frost Port', level: 0 })] })
    ])
    expect(portsIn(map, 'innothule', 'potion')[0]).toMatchObject({ loc: [1188, 544], spells: [expect.objectContaining({ name: 'Potion of the Swamp', spell: 'Swamp Port' })] })
  })

  it('marks what a character has cast, whatever rank the log named', () => {
    expect(map.ports.some((p) => p.spells.some((s) => s.cast))).toBe(false)
    expect(withCasts(map, [])).toBe(map)
    const cast = withCasts(map, ['Ring of North Karana II', 'Frost Port', 'Envenomed Bolt X'])
    const marked = cast.ports.flatMap((p) => p.spells.filter((s) => s.cast).map((s) => s.spell))
    expect(marked).toEqual(['Frost Port', 'Ring of North Karana'])
    // The map kept is not the one changed.
    expect(map.ports.some((p) => p.spells.some((s) => s.cast))).toBe(false)
  })
})

describe('the translocators', () => {
  it('each stands where its page or the map’s own label puts it, and names where it sends you', () => {
    expect(map.npcs.map((n) => [n.short, n.zoneName, n.loc, n.to.map((t) => t.id)])).toEqual([
      ['Fithop', 'Butcherblock Mountains', [1350, 3264], ['oot']],
      ['Narrik', 'Ocean of Tears', [264, -9202], ['freporte', 'butcher']],
      ['Setikan', 'East Freeport', [-25, -1032], ['oot', 'qeynos']],
      ['Sedina', 'South Qeynos', [11, 221], ['erudsxing', 'freporte']],
      ['Jempar', "Erud's Crossing", [-1773, 666], ['erudnext', 'qeynos']],
      ['Eniela', 'Erudin', [107, -354], ['erudsxing']],
      ['', 'Timorous Deep', [-4543, -3257], ['butcher', 'fieldofbone']],
      ['', 'Timorous Deep', [5853, 3631], ['oasis', 'fieldofbone', 'overthere']],
      ['', 'Field of Bone', [2271, 1746], ['timorous']],
      ['', 'Overthere', [3449, 2732], ['timorous']],
      ['', 'Butcherblock Mountains', [855, 3167], ['timorous']],
      ['', 'Oasis of Marr', [882, -813], ['timorous']]
    ])
    expect(npcsIn(map, 'timorous').map((n) => n.seen)).toEqual([false, false])
    expect(npcsIn(map, 'qeynos')[0]).toMatchObject({ name: 'Translocator Sedina', seen: true })
  })

  it('where each sets you down is the translocator spell’s landing', () => {
    const land = (id: string) => Object.fromEntries(map.npcs.find((n) => n.id === id)!.to.map((t) => [t.id, t.land]))
    expect(land('fithop')).toEqual({ oot: [459, -9000] })
    expect(land('narrik')).toEqual({ freporte: [-14, -977], butcher: [856, 3112] })
    // "Portal to South Ro" lands on Oasis's dock.
    expect(land('timnw')).toMatchObject({ oasis: [882, -813], fieldofbone: null })
    // Of Timorous Deep's two landings, each is the one beside the translocator that sends you back.
    expect(land('gethia')).toEqual({ timorous: [-4613, -3282] })
    expect(land('tradil')).toEqual({ timorous: [6015, 3483] })
    // Two of them send you from Field of Bone's side: which landing is not known.
    expect(land('fob')).toEqual({ timorous: null })
    expect(map.npcs.find((n) => n.id === 'ot')!.to[0].unsure).toBe(true)
  })

  it('a spot the map has no label for falls back to the one read on 2026-12-08', () => {
    const bare = buildWorldMap({ ...files, maps: { ...files.maps, qeynos: '' } })
    expect(npcsIn(bare, 'qeynos')[0].loc).toEqual([11, 221])
  })
})
