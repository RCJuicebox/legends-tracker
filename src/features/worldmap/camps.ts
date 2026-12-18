// The player's own camps on Play › World Map: a spot in a zone they level or farm at, kept in
// camps.json. A camp is its zone (the short name its map files have, as a block's id), a name, the
// /loc it stands at and the mobs that come to it (their spawn spots are drawn round it); a route, where
// one was worked out from the zone's geometry, is the way from the zone-in as the game's maps draw it.

/** A /loc as the game prints it: y, x, z. */
export type Loc3 = [number, number, number]

export interface Camp {
  id: string
  /** The zone's short name: a World Map block's id ("chardok"). */
  zone: string
  name: string
  loc: Loc3
  /** The mobs that come to it, as the log names them: their spawn spots show on its map. */
  mobs: string[]
  /** What the player keeps with it: XP an hour, respawns, a level. */
  note: string
  /** The way here from the zone-in as map points (x, y, z flattened: a map's x is -/loc x), and where it starts. */
  route?: { from: string; pts: number[] }
  /** When it was marked. */
  at: number
  /** Drawn on the game's own map, in the LegendsTracker map set. */
  onMap?: true
}

/** The most camps kept, and the longest name, note, mob list and route. */
export const CAMPS_MAX = 200
const NAME_MAX = 80
const NOTE_MAX = 600
const MOBS_MAX = 30
const ROUTE_MAX = 3 * 400

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const fin = (v: unknown) => typeof v === 'number' && Number.isFinite(v)

/** One camp as read from disk or the page; null when it has no zone, name or /loc. */
export function sanitizeCamp(raw: unknown): Camp | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const zone = str(r['zone'], 40).toLowerCase()
  const name = str(r['name'], NAME_MAX)
  const loc = Array.isArray(r['loc']) && r['loc'].length === 3 && r['loc'].every(fin) ? (r['loc'].map((v: number) => Math.round(v * 100) / 100) as Loc3) : null
  if (!/^[a-z0-9_]+$/.test(zone) || !name || !loc) return null
  const mobs = Array.isArray(r['mobs'])
    ? r['mobs']
        .map((m) => str(m, 80))
        .filter(Boolean)
        .slice(0, MOBS_MAX)
    : []
  const rr = r['route'] as { from?: unknown; pts?: unknown } | undefined
  const pts =
    rr && Array.isArray(rr.pts) && rr.pts.length % 3 === 0 && rr.pts.length >= 6 && rr.pts.length <= ROUTE_MAX && rr.pts.every(fin) ? (rr.pts as number[]).map(Math.round) : null
  return {
    id: str(r['id'], 40) || `camp-${Math.random().toString(36).slice(2, 10)}`,
    zone,
    name,
    loc,
    mobs: [...new Set(mobs)],
    note: str(r['note'], NOTE_MAX),
    ...(pts ? { route: { from: str(rr?.from, 80), pts } } : {}),
    at: fin(r['at']) ? (r['at'] as number) : 0,
    ...(r['onMap'] === true ? { onMap: true as const } : {})
  }
}

/** The camps file as read: every camp that makes sense, ids kept apart, at most CAMPS_MAX. */
export function sanitizeCamps(raw: unknown): Camp[] {
  const list = raw && typeof raw === 'object' && Array.isArray((raw as { camps?: unknown }).camps) ? (raw as { camps: unknown[] }).camps : []
  const out: Camp[] = []
  const ids = new Set<string>()
  for (const c of list) {
    const camp = sanitizeCamp(c)
    if (!camp || ids.has(camp.id)) continue
    ids.add(camp.id)
    out.push(camp)
    if (out.length >= CAMPS_MAX) break
  }
  return out
}

/** A camp saved: put in its place when its id is kept already, else added at the end. */
export function saveCamp(camps: readonly Camp[], camp: Camp): Camp[] {
  const i = camps.findIndex((c) => c.id === camp.id)
  if (i >= 0) return camps.map((c, k) => (k === i ? camp : c))
  return camps.length >= CAMPS_MAX ? [...camps] : [...camps, camp]
}

/** How long a route runs, in the game's units, heights counted. */
export function routeLength(pts: readonly number[]): number {
  let d = 0
  for (let i = 3; i + 2 < pts.length; i += 3) d += Math.hypot(pts[i] - pts[i - 3], pts[i + 1] - pts[i - 2], pts[i + 2] - pts[i - 1])
  return Math.round(d)
}

/** A route's turns as /waypoint takes them (y, x): the map's x and y negated and swapped. */
export function routeWaypoints(pts: readonly number[]): { y: number; x: number; z: number }[] {
  const out: { y: number; x: number; z: number }[] = []
  for (let i = 0; i + 2 < pts.length; i += 3) out.push({ y: -pts[i + 1], x: -pts[i], z: pts[i + 2] })
  return out
}

/** The camp's colour on the game's map: the app's gold. */
const GOLD = '240, 190, 60'
/** A drop in the route this tall is called out on the game's map, where a height filter would hide the way on. */
const DROP = 24

/** A camp's name as a map label takes it: no spaces or commas, plain letters. */
const labelText = (s: string) =>
  s
    .replace(/[\s,]+/g, '_')
    .replace(/[^\x21-\x7e]/g, '')
    .slice(0, 60)

/**
 * The lines for a zone's camps on the game's map: the way from the zone-in in gold, "down" or "up" where it
 * leaves its height, and a label at each camp ("Camp_Enslaved_Iksar_Miners"). Map points: x is -/loc x.
 */
export function campMarks(camps: readonly Camp[]): string[] {
  const n = (v: number) => v.toFixed(4)
  const lines: string[] = []
  const labels: string[] = []
  for (const c of camps) {
    const pts = c.route?.pts ?? []
    for (let i = 3; i + 2 < pts.length; i += 3) {
      const [a, b] = [pts.slice(i - 3, i), pts.slice(i, i + 3)]
      lines.push(`L ${[...a, ...b].map(n).join(', ')}, ${GOLD}`)
      if (Math.abs(b[2] - a[2]) >= DROP) labels.push(`P ${a.map(n).join(', ')}, ${GOLD}, 2, ${b[2] < a[2] ? 'down' : 'up'}`)
    }
    labels.push(`P ${n(-c.loc[1])}, ${n(-c.loc[0])}, ${n(c.loc[2])}, ${GOLD}, 3, Camp_${labelText(c.name)}`)
  }
  return [...lines, ...labels]
}
