import { displayName } from './combatRoster'
import { num, num1, pct } from './format'
import { itemKey } from './inventory'
import type { MobDrops } from './loot'
import { isNpcPet } from './slayer'
import { zoneKey } from './zones'

// What other players' logs have seen, as SEQO's community file adds it up (https://github.com/RealMaeel/seqo,
// MIT; the file is rebuilt every hour from the logs of the SEQO players who share): every mob's kills,
// what dropped from them, how long between one player's kills of it, its faction hits and its /con
// level; every quest NPC's hand-ins and the faction they give; the tasks and what they hand out; the
// Dungeon Crawls finished. The numbers are rough. A drop is seen only by whoever looted it, so group
// kills lower a drop rate, yet some rows count more drops than kills; the "respawn" is the usual gap
// between one player's kills, which in an instance measures how fast they clear, not a respawn; the
// difficulty tiers are counted together. So every figure here goes out with its kills and players,
// and one seen by few is marked as such.

export const COMMUNITY_URL = 'https://seqo-community.seqo-community.workers.dev/v1/data.json'

/** Fewer kills or players than these, and a figure is marked as resting on few. */
const FEW_KILLS = 20
const FEW_PLAYERS = 3

// ---- the file as SEQO publishes it (schema 1) ----

export interface CommunityMob {
  zone: string
  mob: string
  players: number
  kills: number
  /** Kills by difficulty tier, "0"–"4". */
  tiers?: Record<string, number>
  /** The usual gap in seconds between one player's kills of it, over `n` gaps. */
  respawn?: { s: number; n: number }
  drops?: Record<string, { n: number; players: number }>
  /** Faction change per kill (the commonest), over `n` kills. */
  factions?: Record<string, { v: number; n: number }>
  level?: number
  maxHit?: number
  avgHit?: number
  spells?: string[]
}

export interface CommunityNpc {
  zone: string
  npc: string
  /** What was handed in together, how often, by how many players. */
  turnins?: { items: [string, number][]; n: number; players: number }[]
  /** Faction change per hand-in to it. */
  factions?: Record<string, { v: number; n: number }>
  dialog?: string[]
}

export interface CommunityTask {
  zones: string[]
  given?: Record<string, number>
  players: number
}

export interface CommunityRaw {
  schema: number
  built: string
  installs: number
  records: number
  mobs: Record<string, CommunityMob>
  npcs: Record<string, CommunityNpc>
  tasks: Record<string, CommunityTask>
  crawls: Record<string, { n: number; players: number }>
}

/** What is kept of the file: the same, less the NPCs' words (most of its size, and nothing here reads them). */
export interface CommunityKept {
  built: number
  installs: number
  records: number
  mobs: CommunityMob[]
  npcs: CommunityNpc[]
  tasks: Record<string, CommunityTask>
  crawls: Record<string, { n: number; players: number }>
}

/** The file as downloaded, checked and cut down to what is kept; throws on a file in another shape. */
export function keepCommunity(raw: unknown): CommunityKept {
  const r = raw as Partial<CommunityRaw> | null
  if (!r || typeof r !== 'object' || r.schema !== 1 || !r.mobs || typeof r.mobs !== 'object')
    throw new Error(`SEQO's community file is in a shape this version does not read (schema ${String(r?.schema)})`)
  const built = Date.parse(r.built ?? '')
  const mobs = Object.values(r.mobs).filter((m): m is CommunityMob => !!m && typeof m.zone === 'string' && typeof m.mob === 'string')
  const npcs = Object.values(r.npcs ?? {})
    .filter((n): n is CommunityNpc => !!n && typeof n.zone === 'string' && typeof n.npc === 'string')
    .map(({ dialog: _dialog, ...n }) => n)
  return {
    built: Number.isFinite(built) ? built : 0,
    installs: Number(r.installs) || 0,
    records: Number(r.records) || 0,
    mobs,
    npcs,
    tasks: r.tasks ?? {},
    crawls: r.crawls ?? {}
  }
}

// ---- looking things up ----

/** One place an item was seen dropping, with the kills it was seen over. */
export interface DropSource {
  zone: string
  mob: string
  /** How many dropped. */
  n: number
  /** Kills of that mob seen; 0 for a Dungeon Crawl's reward chest, which is opened, not killed. */
  kills: number
  /** Players who saw it drop. */
  players: number
  /** Drops per kill (may pass 1); null for a reward chest. */
  rate: number | null
  /** Whether it rests on few kills or players. */
  few: boolean
}

export interface MobFacts {
  zone: string
  mob: string
  kills: number
  players: number
  tiers: Record<string, number>
  respawnSec: number | null
  respawnGaps: number
  level: number | null
  maxHit: number | null
  factions: { faction: string; change: number; kills: number }[]
  /** What it drops, the commonest first. */
  drops: (DropSource & { item: string })[]
  few: boolean
}

/** A mob in a zone as other players saw it: their kills and what dropped, as Loot › By mob draws the player's own. */
export interface CommunityMobDrops extends MobDrops {
  zone: string
  players: number
  few: boolean
}

/** Loot › By mob's Community: when the file was built (0 with none here yet), how many players share, and every mob. */
export interface CommunityLoot {
  built: number
  players: number
  mobs: CommunityMobDrops[]
}

/** A mob seen moving a faction by its kill. */
export interface FactionKill {
  zone: string
  mob: string
  /** The commonest change a kill made. */
  change: number
  /** Kills it was seen over. */
  kills: number
  players: number
}

export interface TurnIn {
  zone: string
  npc: string
  items: [string, number][]
  n: number
  players: number
}

/** A mob's name as one key, whatever its case or quote marks ("A fungus drone", "Kavruul`s"). */
export const mobKey = (name: string) => itemKey(name)

const placeKey = (zone: string, mob: string) => `${zoneKey(zone)}|${mobKey(mob)}`

/** Opened, not killed: a Dungeon Crawl's reward chest, and the plain "Chest" of other rewards. */
const CHEST = /^(?:reward )?chest$/i

function dropOf(m: CommunityMob, d: { n: number; players: number }): DropSource {
  const chest = CHEST.test(m.mob)
  const kills = chest ? 0 : m.kills || 0
  return {
    zone: m.zone,
    mob: m.mob,
    n: d.n,
    kills,
    players: d.players,
    rate: chest || !kills ? null : d.n / kills,
    few: chest ? d.players < FEW_PLAYERS : kills < FEW_KILLS || d.players < FEW_PLAYERS
  }
}

/**
 * The best place first: a rate over many kills before one over few, then the higher rate, then more
 * seen; reward chests (no kills to count over) after the mobs.
 */
export function bySureRate(a: DropSource, b: DropSource): number {
  return Number(a.rate === null) - Number(b.rate === null) || Number(a.few) - Number(b.few) || (b.rate ?? 0) - (a.rate ?? 0) || b.n - a.n || a.mob.localeCompare(b.mob)
}

/** The one seen more often: which of two rows' respawn gaps or faction hits stands. */
const seenMore = <T extends { n: number }>(a: T | undefined, b: T | undefined): T | undefined => (!a || (b && b.n > a.n) ? b : a)
const higher = (a: number | undefined, b: number | undefined): number | undefined => (a === undefined ? b : b === undefined ? a : Math.max(a, b))

/**
 * One row for each mob in a zone. The file has many of them twice, "A froglok" from the lines that start
 * with it and "a froglok" from the rest, and the corpse's line is always of the rest: 8,190 of its kills
 * on one row, and every drop on the other (2026-12-16; 2,009 of 8,507 rows had a twin). Kills and drops
 * add up; players are the larger row's, since the two may be the same people.
 */
function oneRowEach(mobs: readonly CommunityMob[]): CommunityMob[] {
  const out = new Map<string, CommunityMob>()
  for (const m of mobs) {
    const k = placeKey(m.zone, m.mob)
    const had = out.get(k)
    if (!had) {
      out.set(k, m)
      continue
    }
    const tiers = { ...had.tiers }
    for (const [t, n] of Object.entries(m.tiers ?? {})) tiers[t] = (tiers[t] ?? 0) + n
    const drops = { ...had.drops }
    for (const [item, d] of Object.entries(m.drops ?? {})) drops[item] = { n: (drops[item]?.n ?? 0) + d.n, players: Math.max(drops[item]?.players ?? 0, d.players) }
    const factions = { ...had.factions }
    for (const [name, f] of Object.entries(m.factions ?? {})) {
      const g = factions[name]
      factions[name] = g?.v === f.v ? { v: f.v, n: g.n + f.n } : seenMore(g, f)!
    }
    out.set(k, {
      ...m,
      ...had,
      kills: (had.kills || 0) + (m.kills || 0),
      players: Math.max(had.players || 0, m.players || 0),
      tiers,
      drops,
      factions,
      respawn: seenMore(had.respawn, m.respawn),
      level: higher(had.level, m.level),
      maxHit: higher(had.maxHit, m.maxHit)
    })
  }
  return [...out.values()]
}

/** The kept file, indexed by item, by mob and by what is handed in. */
export class CommunityIndex {
  private readonly byItem = new Map<string, DropSource[]>()
  private readonly byPlace = new Map<string, CommunityMob>()
  /** A mob's name alone, for a log that names no zone: every zone it was seen in. */
  private readonly byMob = new Map<string, CommunityMob[]>()
  private readonly byHandIn = new Map<string, TurnIn[]>()

  private readonly mobs: readonly CommunityMob[]

  constructor(private readonly kept: CommunityKept) {
    this.mobs = oneRowEach(kept.mobs)
    for (const m of this.mobs) {
      this.byPlace.set(placeKey(m.zone, m.mob), m)
      const k = mobKey(m.mob)
      const list = this.byMob.get(k)
      if (list) list.push(m)
      else this.byMob.set(k, [m])
      for (const [item, d] of Object.entries(m.drops ?? {})) {
        const ik = itemKey(item)
        const at = this.byItem.get(ik)
        const src = dropOf(m, d)
        if (at) at.push(src)
        else this.byItem.set(ik, [src])
      }
    }
    for (const list of this.byItem.values()) list.sort(bySureRate)
    for (const npc of kept.npcs)
      for (const t of npc.turnins ?? []) {
        const turnIn: TurnIn = { zone: npc.zone, npc: npc.npc, items: t.items, n: t.n, players: t.players }
        for (const [item] of t.items) {
          const ik = itemKey(item)
          const at = this.byHandIn.get(ik)
          if (at) at.push(turnIn)
          else this.byHandIn.set(ik, [turnIn])
        }
      }
    for (const list of this.byHandIn.values()) list.sort((a, b) => b.n - a.n)
  }

  /** Where an item was seen dropping, the best place first. */
  drops(item: string, limit = Infinity): DropSource[] {
    return (this.byItem.get(itemKey(item)) ?? []).slice(0, limit)
  }

  /** A mob in a zone (any instance of it); with no zone, the zone where it was killed most. */
  mob(mob: string, zone?: string): MobFacts | null {
    const m = zone
      ? this.byPlace.get(placeKey(zone, mob))
      : (this.byMob.get(mobKey(mob)) ?? []).reduce<CommunityMob | undefined>((a, b) => (!a || b.kills > a.kills ? b : a), undefined)
    return m ? facts(m) : null
  }

  /**
   * Every mob seen killed or looted, zone by zone, the most killed first: other players' counts alone,
   * never added to the player's own, which are in the file already when they share their logs. Reward
   * chests and mobs' pets are left out, as from the player's own.
   */
  loot(): CommunityLoot {
    const mobs = this.mobs.flatMap((m): CommunityMobDrops[] => {
      const kills = m.kills || 0
      const items = Object.entries(m.drops ?? {}).map(([item, d]) => ({ item, n: d.n, perKill: kills ? d.n / kills : 0 }))
      if (CHEST.test(m.mob) || isNpcPet(m.mob) || (!kills && !items.length)) return []
      const players = m.players || 0
      return [
        {
          mob: displayName(m.mob),
          zone: m.zone,
          kills,
          players,
          few: kills < FEW_KILLS || players < FEW_PLAYERS,
          items: items.sort((a, b) => b.n - a.n || a.item.localeCompare(b.item)),
          speed: null
        }
      ]
    })
    mobs.sort((a, b) => b.kills - a.kills || a.mob.localeCompare(b.mob) || a.zone.localeCompare(b.zone))
    return { built: this.kept.built, players: this.kept.installs, mobs }
  }

  /** NPCs players handed this item to, and with what. */
  handIns(item: string): TurnIn[] {
    return this.byHandIn.get(itemKey(item)) ?? []
  }

  /** Every mob seen giving or taking a faction by its kill, the biggest change first. */
  factionKills(faction: string): FactionKill[] {
    const out: FactionKill[] = []
    for (const m of this.mobs) {
      const f = m.factions?.[faction]
      if (f) out.push({ zone: m.zone, mob: m.mob, change: f.v, kills: f.n, players: m.players })
    }
    return out.sort((a, b) => Math.abs(b.change) - Math.abs(a.change) || b.kills - a.kills)
  }
}

function facts(m: CommunityMob): MobFacts {
  return {
    zone: m.zone,
    mob: m.mob,
    kills: m.kills || 0,
    players: m.players || 0,
    tiers: m.tiers ?? {},
    respawnSec: m.respawn?.s ?? null,
    respawnGaps: m.respawn?.n ?? 0,
    level: m.level ?? null,
    maxHit: m.maxHit ?? null,
    factions: Object.entries(m.factions ?? {})
      .map(([faction, f]) => ({ faction, change: f.v, kills: f.n }))
      .sort((a, b) => Math.abs(b.change) - Math.abs(a.change)),
    drops: Object.entries(m.drops ?? {})
      .map(([item, d]) => ({ ...dropOf(m, d), item }))
      .sort((a, b) => b.n - a.n),
    few: (m.kills || 0) < FEW_KILLS || (m.players || 0) < FEW_PLAYERS
  }
}

/** How often it drops, in a few words: "30% of 432 kills", "1.1 a kill over 29 kills", "3 from reward chests". */
export function dropRateText(s: DropSource): string {
  if (s.rate === null) return `${num(s.n)} from reward chests`
  const rate = s.rate >= 1 ? `${num1(Math.round(s.rate * 10) / 10)} a kill over` : `${pct(s.rate, s.rate < 0.1 ? 1 : 0)} of`
  return `${rate} ${num(s.kills)} kill${s.kills === 1 ? '' : 's'}`
}

/** The whole of it, for a hover: what dropped over how many kills, seen by how many players, and whether that is few. */
export function dropDetail(s: DropSource): string {
  const seen = s.rate === null ? `${num(s.n)} seen in ${s.zone}'s reward chests` : `${num(s.n)} dropped from ${s.mob} over ${num(s.kills)} kills in ${s.zone}`
  return `${seen}, by ${num(s.players)} player${s.players === 1 ? '' : 's'}${s.few ? ': few kills or players, so a rough figure' : ''}`
}

/** The zone to hunt an item in by other players' drops: the surest place's, unless that rests on few kills or players. */
export function surestZone(sources: readonly DropSource[] | undefined): string | undefined {
  const best = sources?.[0]
  return best && !best.few ? best.zone : undefined
}
