// The World Map's board: every zone a block on a grid, every way between two zones a line that crosses
// no block and no other line. Which zones exist and which lead to which come from the game's files
// (core.ts); where a block sits is set by hand here, roughly where the zone lies in the world, so that
// zones that touch are neighbours. A line is drawn straight where nothing is in the way, and otherwise
// stepped through empty cells; no two stepped lines share a cell, so translocator routes never run on
// top of each other (Dan, 2026-12-08: blocks and lines, no line over a zone, dashed lines never stacked).

export type Point = readonly [number, number]
type Cell = readonly [number, number]
type Rect = readonly [number, number, number, number]

/** A block's size, and the grid's pitch. */
export const BLOCK = { w: 96, h: 34 } as const
const PITCH = { x: 114, y: 56 } as const

/** Where each zone's block sits, by the client's short name: column, row and, for a sea, how many cells wide. */
export const CELLS: Readonly<Record<string, readonly [number, number] | readonly [number, number, number]>> = {
  // Antonica
  soldungb: [8, 0],
  soldunga: [9, 0],
  najena: [10, 0],
  permafrost: [1, 1],
  everfrost: [2, 1],
  halas: [3, 1],
  runnyeye: [5, 1],
  misty: [6, 1],
  neriakc: [7, 1],
  neriakb: [8, 1],
  lavastorm: [9, 1],
  soltemple: [10, 1],
  nektropos: [11, 1],
  qrg: [1, 2],
  blackburrow: [2, 2],
  beholder: [5, 2],
  highkeep: [6, 2],
  rivervale: [7, 2],
  neriaka: [8, 2],
  nektulos: [9, 2],
  lakenerius: [10, 2],
  qcat: [0, 3],
  qeynos2: [1, 3],
  qeytoqrg: [2, 3],
  qey2hh1: [3, 3],
  northkarana: [4, 3],
  eastkarana: [5, 3],
  highpass: [6, 3],
  kithicor: [7, 3],
  commons: [8, 3],
  ecommons: [9, 3],
  freportw: [10, 3],
  freportn: [11, 3],
  airplane: [12, 3],
  qeynos: [1, 4],
  paw: [4, 4],
  southkarana: [5, 4],
  befallen: [8, 4],
  nro: [9, 4],
  freporte: [11, 4],
  lakerathe: [6, 5],
  newsebexp: [8, 5],
  oasis: [9, 5],
  rathemtn: [7, 6],
  hateplane: [8, 6],
  sro: [9, 6],
  fearplane: [7, 7],
  feerrott: [8, 7],
  innothule: [9, 7],
  oggok: [7, 8],
  cazicthule: [8, 8],
  grobb: [9, 8],
  guktop: [10, 8],
  gukbottom: [11, 8],
  // The seas
  oot: [12, 4, 2],
  erudsxing: [1, 5],
  timorous: [13, 8, 4],
  // Odus
  erudnint: [0, 6],
  erudnext: [1, 6],
  kerraridge: [0, 7],
  tox: [1, 7],
  hole: [0, 8],
  paineel: [1, 8],
  warrens: [2, 8],
  stonebrunt: [3, 8],
  // Faydwer
  kaladimb: [14, 2],
  felwitheb: [16, 2],
  kaladima: [14, 3],
  crushbone: [15, 3],
  felwithea: [16, 3],
  butcher: [14, 4],
  gfaydark: [15, 4],
  mistmoore: [16, 4],
  cauldron: [15, 5],
  lfaydark: [16, 5],
  steamfont: [17, 5],
  unrest: [15, 6],
  kedge: [16, 6],
  akanon: [17, 6],
  // Kunark
  chardok: [10, 10],
  veeshan: [12, 10],
  charasis: [14, 10],
  karnor: [10, 11],
  burningwood: [11, 11],
  skyfire: [12, 11],
  overthere: [13, 11],
  kurn: [14, 11],
  kaesora: [16, 11],
  dreadlands: [11, 12],
  frontiermtns: [12, 12],
  dalnir: [13, 12],
  warslikswood: [14, 12],
  fieldofbone: [15, 12],
  emeraldjungle: [16, 12],
  citymist: [17, 12],
  nurga: [11, 13],
  droga: [12, 13],
  lakeofillomen: [13, 13],
  cabwest: [14, 13],
  cabeast: [15, 13],
  swampofnohope: [16, 13],
  trakanon: [17, 13],
  firiona: [13, 14],
  veksar: [14, 14],
  sebilis: [17, 14]
}

/** Where a continent's name is written: the cell its left end starts in, in parts of a cell. */
export const CONTINENT_NAMES: Readonly<Record<string, Point>> = { Antonica: [4.0, 0.25], Odus: [2.1, 6.25], Faydwer: [15.0, 1.25], Kunark: [16.0, 10.25] }

/** A way too far to draw without crossing the map: each end gets a tag naming the other. Zone: the tag's cell, and the other end. */
export const TAGS: Readonly<Record<string, { cell: Cell; to: string }>> = { qeynos: { cell: [0, 4], to: 'freporte' }, freporte: { cell: [11, 5], to: 'qeynos' } }

/** The translocator hops drawn as lines, the last not on Legends' own map labels (the old boat dock's, and Live's route). */
export const HOPS: readonly { a: string; b: string; unsure: boolean }[] = [
  { a: 'butcher', b: 'oot', unsure: false },
  { a: 'oot', b: 'freporte', unsure: false },
  { a: 'qeynos', b: 'erudsxing', unsure: false },
  { a: 'erudsxing', b: 'erudnext', unsure: false },
  { a: 'timorous', b: 'butcher', unsure: false },
  { a: 'timorous', b: 'overthere', unsure: true },
  { a: 'timorous', b: 'fieldofbone', unsure: false },
  { a: 'timorous', b: 'oasis', unsure: false }
]

/** One way out of a dungeon by portal: listed on the zone's card, not drawn. */
export const ONE_WAY: readonly (readonly [string, string])[] = [
  ['hole', 'erudnint'],
  ['hole', 'neriakc'],
  ['veeshan', 'freporte']
]

/** Labelled ways that are not zone lines to draw: a second door, a label naming the city's other half, the old boat list. */
export const NOT_WAYS: readonly (readonly [string, string])[] = [
  ['gukbottom', 'innothule'],
  ['cabeast', 'warslikswood'],
  ['butcher', 'freporte']
]

export interface BoardLine {
  a: string
  b: string
  kind: 'walk' | 'tl'
  unsure: boolean
  pts: Point[]
  /** Straight between the two blocks, or stepped around others. */
  how: 'straight' | 'stepped'
}

export interface BoardTag {
  zone: string
  to: string
  cell: Cell
  pts: Point[]
}

const key = (c: Cell) => `${c[0]},${c[1]}`
/** Two zones as one key, whichever way round. */
export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

/** The cells a zone's block covers. */
function span(z: string): Cell[] {
  const c = CELLS[z]
  return Array.from({ length: c[2] ?? 1 }, (_, i): Cell => [c[0] + i, c[1]])
}

/** A cell's rectangle on the board, before the board is shifted to its margin. */
export const cellRect = (c: Cell): Rect => [c[0] * PITCH.x, c[1] * PITCH.y, c[0] * PITCH.x + BLOCK.w, c[1] * PITCH.y + BLOCK.h]
const centre = (c: Cell): Point => [c[0] * PITCH.x + BLOCK.w / 2, c[1] * PITCH.y + BLOCK.h / 2]

/** A zone's block on the board, before the board is shifted to its margin. */
export function blockRect(z: string): Rect {
  const cs = span(z)
  const last = cs[cs.length - 1]
  return [cs[0][0] * PITCH.x, cs[0][1] * PITCH.y, last[0] * PITCH.x + BLOCK.w, cs[0][1] * PITCH.y + BLOCK.h]
}

/** Whether the segment p–q passes through rectangle r, grown a little (Liang–Barsky). */
function hits(p: Point, q: Point, r: Rect, grow = 3): boolean {
  const [x0, y0, x1, y1] = [r[0] - grow, r[1] - grow, r[2] + grow, r[3] + grow]
  const dx = q[0] - p[0]
  const dy = q[1] - p[1]
  let t0 = 0
  let t1 = 1
  for (const [d, lo, hi] of [
    [dx, x0 - p[0], x1 - p[0]],
    [dy, y0 - p[1], y1 - p[1]]
  ]) {
    if (Math.abs(d) < 1e-9) {
      if (lo > 0 || hi < 0) return false
      continue
    }
    let a = lo / d
    let b = hi / d
    if (a > b) [a, b] = [b, a]
    t0 = Math.max(t0, a)
    t1 = Math.min(t1, b)
    if (t0 > t1) return false
  }
  return true
}

/** The point where the segment from p (inside r) towards q leaves rectangle r. */
function clip(p: Point, q: Point, r: Rect): Point {
  const dx = q[0] - p[0]
  const dy = q[1] - p[1]
  let t = 1
  if (dx > 0) t = Math.min(t, (r[2] - p[0]) / dx)
  if (dx < 0) t = Math.min(t, (r[0] - p[0]) / dx)
  if (dy > 0) t = Math.min(t, (r[3] - p[1]) / dy)
  if (dy < 0) t = Math.min(t, (r[1] - p[1]) / dy)
  return [p[0] + dx * t, p[1] + dy * t]
}

/** The straight line between two blocks, edge to edge; null when they do not face each other squarely and only that will do. */
function straight(a: string, b: string, squareOnly = false): [Point, Point] | null {
  const ra = blockRect(a)
  const rb = blockRect(b)
  let lo = Math.max(ra[1], rb[1])
  let hi = Math.min(ra[3], rb[3])
  if (hi - lo > 4) {
    // Side by side.
    const y = (lo + hi) / 2
    return ra[2] <= rb[0]
      ? [
          [ra[2], y],
          [rb[0], y]
        ]
      : [
          [ra[0], y],
          [rb[2], y]
        ]
  }
  lo = Math.max(ra[0], rb[0])
  hi = Math.min(ra[2], rb[2])
  if (hi - lo > 4) {
    // One above the other.
    const x = (lo + hi) / 2
    return ra[3] <= rb[1]
      ? [
          [x, ra[3]],
          [x, rb[1]]
        ]
      : [
          [x, ra[1]],
          [x, rb[3]]
        ]
  }
  if (squareOnly) return null
  const ca: Point = [(ra[0] + ra[2]) / 2, (ra[1] + ra[3]) / 2]
  const cb: Point = [(rb[0] + rb[2]) / 2, (rb[1] + rb[3]) / 2]
  return [clip(ca, cb, ra), clip(cb, ca, rb)]
}

const DIRS: readonly Cell[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
]
const stateKey = (c: Cell, d: Cell) => `${c[0]},${c[1]}|${d[0]},${d[1]}`

/** The middle of a block cell's side that faces a neighbouring cell. */
function edge(block: Cell, towards: Cell): Point {
  const [cx, cy] = centre(block)
  return [cx + ((towards[0] - block[0]) * BLOCK.w) / 2, cy + ((towards[1] - block[1]) * BLOCK.h) / 2]
}

class Board {
  /** The cell each block covers, by cell. */
  private readonly owner = new Map<string, string>()
  /** Cells a tag or a line already uses. */
  private readonly taken = new Set<string>()
  private readonly lo: Cell
  private readonly hi: Cell

  constructor(private readonly zones: readonly string[]) {
    for (const z of zones) for (const c of span(z)) this.owner.set(key(c), z)
    for (const t of Object.values(TAGS)) this.taken.add(key(t.cell))
    const cells = zones.flatMap(span)
    this.lo = [Math.min(...cells.map((c) => c[0])) - 1, Math.min(...cells.map((c) => c[1])) - 1]
    this.hi = [Math.max(...cells.map((c) => c[0])) + 1, Math.max(...cells.map((c) => c[1])) + 1]
  }

  /** Whether a straight line between two blocks passes no other block and no cell already in use. */
  clear(a: string, b: string, seg: readonly [Point, Point]): boolean {
    if (this.zones.some((z) => z !== a && z !== b && hits(seg[0], seg[1], blockRect(z)))) return false
    for (const k of this.taken) {
      const [c, r] = k.split(',').map(Number)
      if (hits(seg[0], seg[1], cellRect([c, r]), 1)) return false
    }
    return true
  }

  /** Marks the empty cells a straight line passes through, so nothing is stepped across it. */
  claim(seg: readonly [Point, Point]): void {
    for (let c = this.lo[0]; c <= this.hi[0]; c++)
      for (let r = this.lo[1]; r <= this.hi[1]; r++) if (!this.owner.has(key([c, r])) && hits(seg[0], seg[1], cellRect([c, r]), 1)) this.taken.add(key([c, r]))
  }

  private free(c: Cell): boolean {
    return this.lo[0] <= c[0] && c[0] <= this.hi[0] && this.lo[1] <= c[1] && c[1] <= this.hi[1] && !this.owner.has(key(c)) && !this.taken.has(key(c))
  }

  /** A stepped line from block a to block b through free cells: the fewest cells, then the fewest corners; null when there is no way. */
  step(a: string, b: string): Point[] | null {
    type State = { cost: number; at: Cell; d: Cell }
    // Each way of arriving beside b: the cell, the direction of the last step into b, and b's cell there.
    const goal = new Map<string, Cell>()
    for (const bc of span(b))
      for (const d of DIRS) {
        const n: Cell = [bc[0] - d[0], bc[1] - d[1]]
        if (this.free(n)) goal.set(stateKey(n, d), bc)
      }
    const open: State[] = []
    const best = new Map<string, number>()
    const prev = new Map<string, { at: Cell; d: Cell } | { start: Cell }>()
    for (const ac of span(a))
      for (const d of DIRS) {
        const n: Cell = [ac[0] + d[0], ac[1] + d[1]]
        if (!this.free(n)) continue
        best.set(stateKey(n, d), 1)
        prev.set(stateKey(n, d), { start: ac })
        open.push({ cost: 1, at: n, d })
      }
    // The cheapest next, ties by cell then direction, so the same board always gives the same lines.
    const before = (x: State, y: State) =>
      x.cost !== y.cost
        ? x.cost < y.cost
        : x.at[0] !== y.at[0]
          ? x.at[0] < y.at[0]
          : x.at[1] !== y.at[1]
            ? x.at[1] < y.at[1]
            : x.d[0] !== y.d[0]
              ? x.d[0] < y.d[0]
              : x.d[1] < y.d[1]
    while (open.length) {
      let i = 0
      for (let j = 1; j < open.length; j++) if (before(open[j], open[i])) i = j
      const { cost, at, d } = open.splice(i, 1)[0]
      if (cost > (best.get(stateKey(at, d)) ?? Infinity)) continue
      const gd = goal.has(stateKey(at, d)) ? d : DIRS.find((g) => goal.has(stateKey(at, g)))
      if (gd) {
        const cells: Cell[] = []
        let k = stateKey(at, d)
        let cell = at
        for (;;) {
          cells.push(cell)
          const p = prev.get(k)!
          if ('start' in p) {
            cells.reverse()
            const pts = [edge(p.start, cells[0]), ...cells.map(centre), edge(goal.get(stateKey(at, gd))!, at)]
            for (const c of cells) this.taken.add(key(c))
            return pts
          }
          k = stateKey(p.at, p.d)
          cell = p.at
        }
      }
      for (const nd of DIRS) {
        const n: Cell = [at[0] + nd[0], at[1] + nd[1]]
        if (!this.free(n) || (nd[0] === -d[0] && nd[1] === -d[1])) continue
        const nc = cost + 1 + (nd[0] !== d[0] || nd[1] !== d[1] ? 0.7 : 0)
        const nk = stateKey(n, nd)
        if (nc < (best.get(nk) ?? Infinity)) {
          best.set(nk, nc)
          prev.set(nk, { at, d })
          open.push({ cost: nc, at: n, d: nd })
        }
      }
    }
    return null
  }

  /** The short line from a zone's block to its tag. */
  tagStub(z: string): Point[] {
    const { cell } = TAGS[z]
    const dist = (c: Cell) => Math.abs(c[0] - cell[0]) + Math.abs(c[1] - cell[1])
    const zc = span(z).reduce((m, c) => (dist(c) < dist(m) ? c : m))
    return [edge(zc, cell), edge(cell, zc)]
  }
}

/** The pairs of lines that cross, each as the two lines' ends; lines that share a zone meet there and do not count. */
function crossings(lines: readonly BoardLine[]): [string, string, string, string][] {
  const ccw = (a: Point, b: Point, c: Point) => (c[1] - a[1]) * (b[0] - a[0]) - (b[1] - a[1]) * (c[0] - a[0])
  const segs = lines.flatMap((l) => l.pts.slice(1).map((q, i) => ({ l, p: l.pts[i], q })))
  const out: [string, string, string, string][] = []
  for (let i = 0; i < segs.length; i++)
    for (let j = i + 1; j < segs.length; j++) {
      const { l: la, p: p1, q: p2 } = segs[i]
      const { l: lb, p: p3, q: p4 } = segs[j]
      if (la === lb || la.a === lb.a || la.a === lb.b || la.b === lb.a || la.b === lb.b) continue
      if (ccw(p1, p2, p3) * ccw(p1, p2, p4) < 0 && ccw(p3, p4, p1) * ccw(p3, p4, p2) < 0) out.push([la.a, la.b, lb.a, lb.b])
    }
  return out
}

/**
 * The board's lines: the zone lines to draw solid (`ways`, each pair once) and the translocator hops,
 * between the zones that are on the board. `problems` says what could not be drawn cleanly: a way with
 * no room left for it, or two lines that cross.
 */
export function layOut(zones: readonly string[], ways: readonly (readonly [string, string])[]): { lines: BoardLine[]; tags: BoardTag[]; problems: string[] } {
  const on = new Set(zones.filter((z) => z in CELLS))
  const board = new Board([...on])
  const lines: BoardLine[] = []
  const problems: string[] = []
  const tags = Object.entries(TAGS).filter(([z, t]) => on.has(z) && on.has(t.to))
  const hops = HOPS.filter((h) => on.has(h.a) && on.has(h.b))
  const notSolid = new Set([...hops.map((h) => pairKey(h.a, h.b)), ...tags.map(([z, t]) => pairKey(z, t.to))])
  // Straight lines first: they claim the empty cells they pass through.
  const todo: { a: string; b: string; kind: 'walk' | 'tl'; unsure: boolean }[] = []
  for (const { a, b, unsure } of hops) {
    const seg = straight(a, b, true)
    if (seg && board.clear(a, b, seg)) {
      board.claim(seg)
      lines.push({ a, b, kind: 'tl', unsure, pts: [...seg], how: 'straight' })
    } else todo.push({ a, b, kind: 'tl', unsure })
  }
  for (const [a, b] of ways) {
    if (!on.has(a) || !on.has(b) || notSolid.has(pairKey(a, b))) continue
    const seg = straight(a, b)!
    if (board.clear(a, b, seg)) {
      board.claim(seg)
      lines.push({ a, b, kind: 'walk', unsure: false, pts: [...seg], how: 'straight' })
    } else todo.push({ a, b, kind: 'walk', unsure: false })
  }
  for (const { a, b, kind, unsure } of todo) {
    const pts = board.step(a, b)
    if (pts) lines.push({ a, b, kind, unsure, pts, how: 'stepped' })
    else problems.push(`no room to draw ${a} to ${b}`)
  }
  for (const x of crossings(lines)) problems.push(`lines cross: ${x[0]} to ${x[1]} and ${x[2]} to ${x[3]}`)
  return { lines, tags: tags.map(([zone, t]) => ({ zone, to: t.to, cell: t.cell, pts: board.tagStub(zone) })), problems }
}
