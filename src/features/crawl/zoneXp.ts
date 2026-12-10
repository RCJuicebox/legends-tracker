import { baseZone, zoneKey, zoneTier } from '../../core/zones'
import { ZONE_XP_PATCHES, ZONE_XP_REF, type ZoneXpRef } from '../../shared/game/zoneXp'
import { TIER_STEP, type XpTally, type ZoneKill } from './xp'

// Crawls › Zone XP: what each zone multiplies a kill's experience by (its ZEM), worked out from the log.
//
// A kill's share of a level is set by the player's level, the mob's level, the reincarnation penalty,
// the difficulty and the zone; nothing else (rares pay as any mob of their level, measured 2026-11-23).
// So two kills of the same mob level at the same player level, between the same reincarnations, differ
// only by difficulty (known: +10% a step) and zone. Every such pair across two zones is a measured
// ratio of their modifiers, with no formula for the kill's value needed at all.
//
// Fitted as log(percent) = cell + zone, a cell being (reincarnation, player level, mob level), by
// alternating weighted means. Zones joined by shared cells form a group whose ratios are known; the log
// cannot say what any zone is on its own (one factor common to every kill is invisible), so a group
// is put on a scale by zones taken as 1.00: the anchor. Groups with no anchor zone show ratios only.

/** A kill the log shows bigger than this was capped (low levels pay at most ~9% a kill): it says nothing of the zone. */
const CAPPED_PCT = 8.9
/** The shown percent is rounded to 0.001: its error as a standard deviation (uniform ±0.0005). */
const ROUNDING_SD = 0.0005 / Math.sqrt(3)
/** Noise beyond rounding taken on every kill, relative: keeps a handful of exact kills from claiming more than they show. */
const FLOOR_SD = 0.01

/** Which zones are taken as 1.00. */
export type ZoneXpAnchor = 'classic' | 'open'

export const ZONE_XP_ANCHORS: Record<ZoneXpAnchor, string> = {
  classic: 'Classic zones that were 1.00',
  open: 'Every open zone that was 1.00'
}

/** How a kill's zone was played: out in the world, or which kind of instance. */
export type ZoneXpKind = 'open' | 'solo' | 'group' | 'instance'

/** One zone (as played: open, a solo or group instance, a crawl instance), before or after a patch. */
export interface ZoneXpRow {
  id: string
  zone: string
  kind: ZoneXpKind
  /** The patch these kills came before ("10 December 2026"): what the zone paid then. */
  before?: string
  /** The player's own /con'd kills in it. */
  kills: number
  /** Those sharing a player level and mob level with another zone's kills: the ones that measure it. */
  used: number
  /** The modifier, when its group has an anchor zone. */
  zem: number | null
  /** Otherwise the ratio to the most-measured zone of its group, when it has one. */
  rel: { to: string; x: number } | null
  /** About two standard errors, as a share of the value (0.03 = ±3%); null with too little to say. */
  spread: number | null
  /** Taken as 1.00. */
  anchor: boolean
  /** Classic EverQuest's modifier for it (PQDI), when known. */
  ref: ZoneXpRef | null
  /** The newest kills' player level and the mob levels killed at it: what a kill elsewhere needs to match. */
  latest: { level: number; trio: string; mobs: number[] } | null
}

export interface ZoneXpData {
  rows: ZoneXpRow[]
  anchor: ZoneXpAnchor
  /** The player's level and trio now, as the last /who (and levels gained since) said; null trio when a /who is needed. */
  level: number | null
  trio: string | null
  /** Mob levels killed (and /con'd) as the player is now in zones on the anchor's scale: kill one of these anywhere and that zone is measured. */
  bridges: number[]
  /** Kills since the last /who, counted for now. */
  open: number
  /** Kills left out: no /who said the trio, or the next one showed a switch. */
  left: number
  /** The patches the rows are split by. */
  patches: string[]
}

const REF = new Map(ZONE_XP_REF.map((r) => [zoneKey(r.name), r]))

export const zoneXpRef = (zone: string): ZoneXpRef | null => REF.get(zoneKey(zone)) ?? null

export function zoneXpKind(zone: string, inside: boolean): ZoneXpKind {
  if (/ - Solo\b/.test(zone)) return 'solo'
  if (/ - Group\b/.test(zone)) return 'group'
  return inside || zoneTier(zone) !== null ? 'instance' : 'open'
}

interface Obs {
  row: string
  cell: string
  y: number
  w: number
}

/** One kill, placed: its row, its cell, the player's level and reincarnation. */
interface Placed {
  at: number
  row: string
  zone: string
  kind: ZoneXpKind
  before?: string
  level: number
  trio: string
  epoch: number
  mob: number
  y: number
  w: number
}

/** Who the player was playing as, from the last /who: a kill's cell holds it. */
interface Playing {
  epoch: number
  trio: string | null
  level: number | null
}

/** What placeKills found: the kills placed, and how many it could not trust. */
export interface PlacedKills {
  kills: Placed[]
  /** Kills after the last /who: counted for now, until a /who says the trio and level held. */
  open: number
  /** Kills left out: no /who said the trio yet, or the next /who (or a level gained) showed it had changed. */
  left: number
  /** Who the player is playing as now, as far as the log says. */
  now: Playing
}

type Event = [at: number, order: number, run: () => void]

/**
 * The kills Zone XP counts, from every stretch's tally: each placed by who the player was playing as
 * (reincarnations, trio and level), one of each (both PCs' logs hold the same lines).
 *
 * The game prints nothing when a trio is switched, and each trio has its own level and penalty, so a
 * kill is of the trio the last /who showed. Kills between two /who's are kept only when the second
 * shows the same trio at the level the first one (and the levels gained since) left it at; otherwise
 * the switch came somewhere between and they are left out. A level gained that does not follow on
 * from the level held means the same. Kills after the last /who count for now.
 */
export function placeKills(tallies: XpTally[], name: string): PlacedKills {
  const now: Playing = { epoch: 0, trio: null, level: null }
  let pending: Placed[] = []
  const kills: Placed[] = []
  let left = 0
  const drop = () => {
    left += pending.length
    pending = []
  }
  const keep = () => {
    kills.push(...pending)
    pending = []
  }
  const events: Event[] = []
  const gains = new Set<string>()
  for (const t of tallies) {
    for (const at of t.reinc ?? [])
      events.push([
        at,
        0,
        () => {
          keep()
          now.epoch++
          now.trio = null
          now.level = 1
        }
      ])
    for (const [at, who, level, trio] of t.who ?? [])
      if (who === name)
        events.push([
          at,
          1,
          () => {
            if (now.trio !== trio || now.level !== level) drop()
            else keep()
            now.trio = trio
            now.level = level
          }
        ])
    for (const [at, level, gained] of t.levels)
      if (gained) {
        gains.add(`${Math.floor(at / 1000)}`)
        events.push([
          at,
          2,
          () => {
            // Both PCs' logs hold the same level line.
            if (now.level === level) return
            if (now.level === null || level !== now.level + 1) {
              drop()
              now.trio = null
            }
            now.level = level
          }
        ])
      }
  }
  const seen = new Set<string>()
  for (const [time, zone, inside, mob, pct] of tallies.flatMap((t): ZoneKill[] => t.zk ?? [])) {
    const id = `${time}|${zone}|${mob}|${pct}`
    if (seen.has(id) || !(pct > 0) || pct >= CAPPED_PCT) continue
    seen.add(id)
    events.push([
      time,
      3,
      () => {
        // The kill that gains a level may be split across the two (its line comes before or after the level's).
        const s = Math.floor(time / 1000)
        if (gains.has(`${s}`) || gains.has(`${s - 1}`) || gains.has(`${s + 1}`)) return
        if (!now.trio || now.level === null) {
          left++
          return
        }
        const kind = zoneXpKind(zone, !!inside)
        const base = baseZone(zone)
        const ref = zoneXpRef(base)
        const before = ZONE_XP_PATCHES.find((p) => time < p.at && p.changed(ref?.era ?? null))?.label
        const tier = zoneTier(zone) ?? 0
        const sd = Math.hypot(ROUNDING_SD / pct, FLOOR_SD)
        pending.push({
          at: time,
          row: `${zoneKey(base)}|${kind}|${before ?? ''}`,
          zone: base,
          kind,
          ...(before ? { before } : {}),
          level: now.level,
          trio: now.trio,
          epoch: now.epoch,
          mob,
          y: Math.log(pct / (1 + TIER_STEP * tier)),
          w: 1 / (sd * sd)
        })
      }
    ])
  }
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  for (const [, , run] of events) run()
  const open = pending.length
  keep()
  return { kills, open, left, now: { ...now } }
}

/** A kill this many of its standard deviations off the fit is not of its cell (4: 4% at the floor). */
const OFF_FIT = 4

/** The kills whose cell holds more than one row: only those measure one zone against another. */
function shared(obs: Obs[]): Obs[] {
  const rows = new Map<string, Set<string>>()
  for (const o of obs) rows.set(o.cell, (rows.get(o.cell) ?? new Set<string>()).add(o.row))
  return obs.filter((o) => rows.get(o.cell)!.size > 1)
}

/** log(percent) = cell + row, by alternating weighted means: cells from the rows' values, rows from the cells', until they settle. */
function fit(obs: Obs[], rowIds: string[]): { z: Map<string, number>; c: Map<string, number> } {
  const z = new Map<string, number>(rowIds.map((r) => [r, 0]))
  const c = new Map<string, number>()
  for (let i = 0; i < 2000; i++) {
    const cs = new Map<string, [number, number]>()
    for (const o of obs) {
      const a = cs.get(o.cell) ?? [0, 0]
      a[0] += o.w * (o.y - z.get(o.row)!)
      a[1] += o.w
      cs.set(o.cell, a)
    }
    for (const [k, [s, w]] of cs) c.set(k, s / w)
    const zs = new Map<string, [number, number]>()
    for (const o of obs) {
      const a = zs.get(o.row) ?? [0, 0]
      a[0] += o.w * (o.y - c.get(o.cell)!)
      a[1] += o.w
      zs.set(o.row, a)
    }
    let moved = 0
    for (const [k, [s, w]] of zs) {
      moved = Math.max(moved, Math.abs(s / w - z.get(k)!))
      z.set(k, s / w)
    }
    if (moved < 1e-10) break
  }
  return { z, c }
}

/** Union-find over rows: the groups whose ratios the shared cells tie together. */
function groups(rows: string[], obs: Obs[]): Map<string, string> {
  const parent = new Map(rows.map((r) => [r, r]))
  const find = (r: string): string => {
    let x = r
    while (parent.get(x) !== x) x = parent.get(x)!
    parent.set(r, x)
    return x
  }
  const first = new Map<string, string>()
  for (const o of obs) {
    const f = first.get(o.cell)
    if (f === undefined) first.set(o.cell, o.row)
    else parent.set(find(o.row), find(f))
  }
  return new Map(rows.map((r) => [r, find(r)]))
}

/**
 * Each row's modifier from the placed kills: fitted on the kills whose cell holds more than one row,
 * each group of tied rows put on the anchor's scale (its anchor rows' weighted mean is 1.00) or, with
 * no anchor in it, shown against its most-measured row.
 */
export function estimateZoneXp(placed: PlacedKills, anchor: ZoneXpAnchor): ZoneXpData {
  const { kills, now } = placed
  const isAnchor = (p: { zone: string; kind: ZoneXpKind; before?: string }) => {
    const ref = zoneXpRef(p.zone)
    if (!ref || ref.zem !== 1 || p.kind !== 'open' || p.before) return false
    return anchor === 'open' || ref.era === 'Classic'
  }
  const cellOf = (k: Placed) => `${k.epoch}:${k.trio}:${k.level}:${k.mob}`
  const meta = new Map<string, Placed>()
  for (const k of kills) meta.set(k.row, k)
  const rowIds = [...meta.keys()]

  // Fitted, then refitted without the kill furthest off the fit while one is far off (a /con of one mob
  // paired with the kill of another of its name, a misread level): the kills of one cell and zone agree
  // to the rounding, so a kill 4% or more off is not of that cell. One at a time, since one such kill
  // pulls its zone's others off with it.
  let obs: Obs[] = shared(kills.map((k) => ({ row: k.row, cell: cellOf(k), y: k.y, w: k.w })))
  let { z, c } = fit(obs, rowIds)
  for (let round = 0; round < 20; round++) {
    let worst = -1
    let off = OFF_FIT
    obs.forEach((o, i) => {
      const d = Math.abs(o.y - c.get(o.cell)! - z.get(o.row)!) * Math.sqrt(o.w)
      if (d >= off) {
        off = d
        worst = i
      }
    })
    if (worst < 0) break
    obs = shared(obs.filter((_, i) => i !== worst))
    ;({ z, c } = fit(obs, rowIds))
  }

  const group = groups(rowIds, obs)
  const weight = new Map<string, number>()
  const used = new Map<string, number>()
  let rss = 0
  for (const o of obs) {
    weight.set(o.row, (weight.get(o.row) ?? 0) + o.w)
    used.set(o.row, (used.get(o.row) ?? 0) + 1)
    const r = o.y - c.get(o.cell)! - z.get(o.row)!
    rss += o.w * r * r
  }
  // The residual spread against what the weights expect (1): over 1 means the kills scatter more than rounding and the floor allow.
  const groupCount = new Set([...group.entries()].filter(([r]) => used.has(r)).map(([, g]) => g)).size
  const dof = obs.length - new Set(obs.map((o) => o.cell)).size - used.size + groupCount
  const scale = dof > 0 ? Math.max(1, rss / dof) : 1

  // Each group's zero: its anchor rows' weighted mean, else its most-measured row.
  const zero = new Map<string, { v: number; anchored: boolean; to: string }>()
  for (const g of new Set(group.values())) {
    const members = rowIds.filter((r) => group.get(r) === g && used.has(r))
    const anchors = members.filter((r) => isAnchor(meta.get(r)!))
    if (anchors.length) {
      const w = anchors.reduce((s, r) => s + weight.get(r)!, 0)
      zero.set(g, { v: anchors.reduce((s, r) => s + weight.get(r)! * z.get(r)!, 0) / w, anchored: true, to: '' })
    } else if (members.length) {
      const top = members.reduce((a, b) => (weight.get(b)! > weight.get(a)! ? b : a))
      zero.set(g, { v: z.get(top)!, anchored: false, to: label(meta.get(top)!) })
    }
  }

  // Who the player was the last time each row was played, and the mob levels killed as that.
  const latest = new Map<string, { level: number; trio: string; epoch: number; mobs: Set<number> }>()
  for (const k of [...kills].sort((a, b) => a.at - b.at)) {
    const l = latest.get(k.row)
    if (l && l.epoch === k.epoch && l.trio === k.trio && l.level === k.level) l.mobs.add(k.mob)
    else latest.set(k.row, { level: k.level, trio: k.trio, epoch: k.epoch, mobs: new Set([k.mob]) })
  }

  const rows: ZoneXpRow[] = rowIds.map((id) => {
    const m = meta.get(id)!
    const zr = zero.get(group.get(id)!)
    const n = used.get(id) ?? 0
    const v = n && zr ? Math.exp(z.get(id)! - zr.v) : null
    const l = latest.get(id)
    return {
      id,
      zone: m.zone,
      kind: m.kind,
      ...(m.before ? { before: m.before } : {}),
      kills: kills.filter((k) => k.row === id).length,
      used: n,
      zem: v !== null && zr?.anchored ? v : null,
      rel: v !== null && zr && !zr.anchored && zr.to !== label(m) ? { to: zr.to, x: v } : null,
      // A row and what it is set against each carry error: about √2 of one row's alone.
      spread: n ? 2 * Math.sqrt((2 * scale) / weight.get(id)!) : null,
      anchor: isAnchor(m),
      ref: zoneXpRef(m.zone),
      latest: l ? { level: l.level, trio: l.trio, mobs: [...l.mobs].sort((a, b) => a - b) } : null
    }
  })
  rows.sort(
    (a, b) => (b.zem !== null ? 1 : 0) - (a.zem !== null ? 1 : 0) || a.zone.localeCompare(b.zone) || a.kind.localeCompare(b.kind) || (a.before ? 1 : 0) - (b.before ? 1 : 0)
  )

  // The mob levels that tie a zone to the anchor's scale now: killed as the player is now, in a zone on that scale.
  const onScale = new Set(rows.filter((r) => r.zem !== null || r.anchor).map((r) => r.id))
  const bridges = [...new Set(kills.filter((k) => k.epoch === now.epoch && k.trio === now.trio && k.level === now.level && onScale.has(k.row)).map((k) => k.mob))].sort(
    (a, b) => a - b
  )

  return { rows, anchor, level: now.level, trio: now.trio, bridges, open: placed.open, left: placed.left, patches: ZONE_XP_PATCHES.map((p) => p.label) }
}

/** A row as the page names it. */
export function label(r: { zone: string; kind: ZoneXpKind; before?: string }): string {
  const kind = r.kind === 'open' ? '' : r.kind === 'instance' ? ' (instance)' : r.kind === 'solo' ? ' – Solo' : ' – Group'
  return `${r.zone}${kind}${r.before ? ` (before ${r.before})` : ''}`
}
