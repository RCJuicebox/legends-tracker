import { displayName, nameKey } from './combatRoster'
import { baseName } from './inventory'
import type { LogLine } from './logLine'
import { parseLootLine, type MobDrops } from './loot'
import { ourSide, slayerLine } from './slayer'

// What each mob dropped over all of a character's log, for Loot › By mob's All time: kills and drops
// both counted from the lines themselves, since the meter keeps only its last fights. A kill is what
// Respawns › Kill counts takes for one; a drop is anyone's loot line from a mob's corpse. Reward
// chests are no mob's and are left out.

/** One stretch of log's kills and drops, by mob lower-cased. */
export interface MobDropTallies {
  /** When the first kill or drop was; 0 before any. */
  since: number
  mobs: Record<string, { name: string; kills: number; items: Record<string, number> }>
}

/** Every mob's drops over the log, and how far back that goes. */
export interface AllMobDrops {
  /** When the first kill or drop counted was; 0 with none. */
  since: number
  mobs: MobDrops[]
}

export const emptyMobDrops = (): MobDropTallies => ({ since: 0, mobs: {} })

function tallyOf(into: MobDropTallies, mob: string, at: number) {
  into.since ||= at
  const name = mob.replace(/^\*+/, '')
  return (into.mobs[nameKey(name)] ??= { name: displayName(name), kills: 0, items: {} })
}

export function readMobDropLine(line: LogLine, into: MobDropTallies): void {
  const { text } = line
  if (text.includes("'s corpse")) {
    const loot = parseLootLine(text)
    if (loot?.kind !== 'loot') return
    const { items } = tallyOf(into, loot.source, line.time)
    const item = baseName(loot.item)
    items[item] = (items[item] ?? 0) + loot.count
    return
  }
  if (!text.startsWith('You have slain ') && !text.includes(' has been slain by ')) return
  const x = slayerLine(text)
  if (x && 'kill' in x && ourSide(x.kill.by)) tallyOf(into, x.kill.mob, line.time).kills++
}

/**
 * Every stretch's counts as one: the most killed first. A mob looted whose death the log did not see
 * keeps its drops, with no kills to rate them by (`perKill` 0).
 */
export function joinMobDrops(stretches: readonly MobDropTallies[]): AllMobDrops {
  const all = emptyMobDrops()
  for (const s of stretches) {
    if (s.since && (!all.since || s.since < all.since)) all.since = s.since
    for (const [k, m] of Object.entries(s.mobs)) {
      const had = (all.mobs[k] ??= { name: m.name, kills: 0, items: {} })
      had.kills += m.kills
      for (const [item, n] of Object.entries(m.items)) had.items[item] = (had.items[item] ?? 0) + n
    }
  }
  return {
    since: all.since,
    mobs: Object.values(all.mobs)
      .map(({ name, kills, items }) => ({
        mob: name,
        kills,
        items: Object.entries(items)
          .map(([item, n]) => ({ item, n, perKill: kills ? n / kills : 0 }))
          .sort((a, b) => b.n - a.n || a.item.localeCompare(b.item)),
        speed: null
      }))
      .sort((a, b) => b.kills - a.kills || a.mob.localeCompare(b.mob))
  }
}
