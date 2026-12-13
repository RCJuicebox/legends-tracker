import type { EpicStep, HandIns } from './core'

// Goals › Quests' gear quests: a quest chain that gives a piece of gear, kept as its walkthrough, each
// part (an eqlwiki quest page) a run of steps in the order they are done. Each step gives an item, or is
// a deed with no item (a faction to reach, a mob to spawn), and names what earlier steps it uses up.
// From the uses the chain is made into the same kind of tree as an epic's list (core.ts), the reward at
// the top, so it is counted, ticked and covered the same way: a reward in hand covers what made it. The
// page draws it as the walkthrough, part by part. Hand-kept from the pages (names, zones and /locs as
// they give them; a zone by the game's own name, so "Wanted here" finds it), read at the revisions
// below. The wiki tagged the Chardok quests "Chardok Revamp Era" (out of era) until 2026-12-10, when it
// retagged them Kunark Era; Dan holds them in era (2026-12-10).
//
// None for now. The one there was, the Spirit Wracked Cord chain (Di'Zok Signet of Service, Regal Band
// of Bathezid, Spirit Wracked Cord), came off on 2026-12-11: its quests are not in game, and the Cord
// drops from Grand Lorekeeper Kino Shai`din instead (Dan). The tests keep it, to walk a chain through.

/** One step of a part: what to do, and what it gives. */
export interface WalkStep {
  /** The item it gives; absent for a deed that gives none. */
  item?: string
  /** A deed's name, when it gives no item ("Ally with the Brood of Di`Zok"). */
  deed?: string
  /** What to do, said as an order. */
  how: string
  zone?: string
  note?: string
  /** The wiki is not sure of it. */
  unverified?: true
  /** A faction reached by hand-ins: the items handed in, held ones counted towards it. */
  handIns?: HandIns
  /** The steps it uses up, by their item or deed: what it covers once it is done. */
  uses?: readonly string[]
}

/** One part of a chain: an eqlwiki quest page and its steps in order. */
export interface WalkPart {
  page: string
  revision: number
  level: number
  /** Who starts it, where, and what it asks first. */
  intro: string
  steps: readonly WalkStep[]
}

/** A gear quest, as Goals › Quests keeps it. */
export interface GearQuestData {
  /** The gear it gives, as the item is named: what finishes it, the last part's last step. */
  reward: string
  parts: readonly WalkPart[]
}

/** A walk step's name: its item, or its deed. */
export const walkName = (s: WalkStep): string => s.item ?? s.deed ?? ''

/**
 * A chain made into a tree, the last step at the top: each step's parts are the steps it uses. Every
 * step must be used by exactly one later step, but the last, or it would not be counted.
 */
export function walkTree(parts: readonly WalkPart[]): EpicStep[] {
  const all = parts.flatMap((p) => p.steps)
  const by = new Map(all.map((s) => [walkName(s), s]))
  const make = (s: WalkStep): EpicStep => ({
    ...(s.item ? { item: s.item } : { quest: s.deed }),
    qty: 1,
    how: s.how,
    ...(s.zone ? { zone: s.zone } : {}),
    ...(s.note ? { note: s.note } : {}),
    ...(s.unverified ? { unverified: true as const } : {}),
    ...(s.handIns ? { handIns: s.handIns } : {}),
    parts: (s.uses ?? []).map((u) => {
      const used = by.get(u)
      if (!used) throw new Error(`gear quest step "${walkName(s)}" uses "${u}", which no step gives`)
      return make(used)
    })
  })
  const last = all.at(-1)
  return last ? [make(last)] : []
}

export const GEAR_QUEST_DATA: readonly GearQuestData[] = []
