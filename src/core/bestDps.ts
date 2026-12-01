// Damage Meter › Best DPS: your all-time high damage per second, by class trio. Each fight of yours
// that lasted long enough is kept under its trio only when the log proves that trio beyond doubt
// (core/trioProof.ts): the game prints nothing when a loadout is switched.
// The figure for a trio is the average of its ten best fights: with every fight at least 20 seconds
// long, one lucky burst moves it little (on one player's log, leaving out the two best changed a trio's
// figure by 2 to 4%).

import { SELF } from './combatLines'
import { durationMs } from './combatMeter'
import { CLASS_TABLE, classIdOf } from '../shared/game/classes'
import type { Segment } from '../shared/combat'
import type { PlayingNow } from './trioProof'

/** A fight shorter than this says too little of a trio's damage: a mob that dropped in a few swings. */
export const MIN_FIGHT_SEC = 20
/** The best fights the figure averages. */
export const RANKED = 10
/** Fewer fights than this give no figure, only the peak. */
export const MIN_FIGHTS = 3
/** Fights kept a trio, by each measure (with and without your pets): only the best are ever shown. */
const KEPT = 40

/** One fight of yours, kept under the trio played. */
export interface BestFight {
  /** When it began: also what tells one fight from another. */
  at: number
  /** How long it lasted, in seconds (first blow to last, as the meter counts it). */
  sec: number
  name: string
  zone: string
  /** Damage you dealt yourself. */
  you: number
  /** Damage your pets dealt (charmed ones too). */
  pets: number
  /** The lowest of the trio's levels then, as /who prints it; 0 when the record had none. */
  level: number
  race: string
}

/** best-dps.json: by character key, then trio ("SHD/MNK/SHM"), its fights. */
export type BestDpsFile = Record<string, Record<string, BestFight[]>>

/** Damage Meter › Best DPS as the page gets it: the character's fights by trio, what the log proves is played now, and the verdicts so far. */
export interface BestDpsView {
  character: string
  playing: PlayingNow
  verdicts: { confirmed: number; unproven: number; contradicted: number; waiting: number }
  /** The character's logs read for past fights: when last (0 for never), and whether a read is under way. */
  past: { readAt: number; reading: boolean }
  trios: Record<string, BestFight[]>
}

/** What the character record says is being played. */
export interface Played {
  /** Class names ("Shadow Knight") to their levels, as the record keeps them. */
  classLevels: Partial<Record<string, number>>
  race?: string
}

/** A trio's classes as /who writes them, in class-number order: "SHD/MNK/SHM". '' when the record has none. */
export function trioKey(classLevels: Played['classLevels']): string {
  const ids = new Set(Object.keys(classLevels).map((n) => classIdOf(n)))
  return CLASS_TABLE.filter((c) => ids.has(c.id))
    .map((c) => c.code)
    .join('/')
}

/** A finished fight as one to keep, or null: not yours, too short, or you dealt nothing in it. */
export function bestFightOf(seg: Segment, played: Played): BestFight | null {
  if (seg.kind !== 'fight' || seg.open || !seg.mine) return null
  const sec = durationMs(seg) / 1000
  if (sec < MIN_FIGHT_SEC) return null
  let you = 0
  let pets = 0
  for (const e of Object.values(seg.entities)) {
    if (e.kind === 'you') you += e.out.total
    else if (e.kind === 'pet' && e.owner === SELF) pets += e.out.total
  }
  if (you <= 0) return null
  const levels = Object.values(played.classLevels).filter((l): l is number => typeof l === 'number')
  return { at: seg.startedAt, sec, name: seg.name, zone: seg.zone, you, pets, level: levels.length ? Math.min(...levels) : 0, race: played.race ?? '' }
}

/** A fight's damage per second, with your pets' damage or without. */
export const fightDps = (f: BestFight, withPets: boolean): number => (withPets ? f.you + f.pets : f.you) / f.sec

/**
 * A trio's fights with one more: a fight already kept (the same start) is replaced, and only the best
 * KEPT by each measure stay.
 */
export function withFight(list: readonly BestFight[], f: BestFight): BestFight[] {
  const all = [...list.filter((x) => x.at !== f.at), f]
  if (all.length <= KEPT) return all.sort((a, b) => a.at - b.at)
  const keep = new Set<BestFight>()
  for (const pets of [true, false]) for (const x of [...all].sort((a, b) => fightDps(b, pets) - fightDps(a, pets)).slice(0, KEPT)) keep.add(x)
  return all.filter((x) => keep.has(x)).sort((a, b) => a.at - b.at)
}

/** A trio's standing: its best fights in order, and the figure taken from them. */
export interface TrioBest {
  trio: string
  /** Best first, at most RANKED. */
  top: BestFight[]
  /** The average of the best RANKED fights; null until a trio has MIN_FIGHTS. */
  figure: number | null
  /** How many fights the figure averages. */
  counted: number
  /** The best single fight's rate. */
  peak: number
  /** Fights kept in all. */
  fights: number
  /** The newest fight's start. */
  lastAt: number
}

/** Each trio's standing, the best figure first (trios still short of three fights after, by peak). */
export function trioStandings(trios: Record<string, readonly BestFight[]>, withPets: boolean): TrioBest[] {
  const out: TrioBest[] = []
  for (const [trio, list] of Object.entries(trios)) {
    if (!list.length) continue
    const top = [...list].sort((a, b) => fightDps(b, withPets) - fightDps(a, withPets)).slice(0, RANKED)
    const figure = top.length >= MIN_FIGHTS ? top.reduce((s, f) => s + fightDps(f, withPets), 0) / top.length : null
    out.push({ trio, top, figure, counted: top.length, peak: fightDps(top[0], withPets), fights: list.length, lastAt: Math.max(...list.map((f) => f.at)) })
  }
  return out.sort((a, b) => (b.figure ?? -1) - (a.figure ?? -1) || b.peak - a.peak)
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const text = (v: unknown, max = 80): string => (typeof v === 'string' ? v.slice(0, max) : '')

/** best-dps.json as read: only fights shaped as one, under keys shaped as a character's and a trio's. */
export function sanitizeBestDps(v: unknown): BestDpsFile {
  const out: BestDpsFile = {}
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out
  for (const [character, trios] of Object.entries(v as Record<string, unknown>)) {
    if (!trios || typeof trios !== 'object' || Array.isArray(trios)) continue
    const kept: Record<string, BestFight[]> = {}
    for (const [trio, list] of Object.entries(trios as Record<string, unknown>)) {
      if (!/^[A-Z]{3}(?:\/[A-Z]{3}){0,2}$/.test(trio) || !Array.isArray(list)) continue
      const fights = list.flatMap((f): BestFight[] => {
        const x = f as Partial<BestFight> | null
        if (!x || !finite(x.at) || !finite(x.sec) || x.sec <= 0 || !finite(x.you) || !finite(x.pets)) return []
        return [{ at: x.at, sec: x.sec, name: text(x.name), zone: text(x.zone), you: x.you, pets: x.pets, level: finite(x.level) ? x.level : 0, race: text(x.race, 30) }]
      })
      if (fights.length) kept[trio] = fights
    }
    out[character] = kept
  }
  return out
}
