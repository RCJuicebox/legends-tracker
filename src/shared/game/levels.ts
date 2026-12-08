/** Legends' level cap: 55 with Rulers of Kunark (50 before it). Raise it with the game's. */
export const LEVEL_CAP = 55

/**
 * The highest rank the level rule below is known for. Rank 11 (Rulers of Kunark: a Kunark raid
 * ingredient takes a spell past 10) is said to do something of its own, not known yet (Dan, 2026-12-08),
 * so it is counted as rank 10 here until it is.
 */
const KNOWN_RANK = 10

/**
 * The highest class level of a spell anyone in Legends can cast: the cap plus what rank 10 takes off
 * (60 at cap 55). The spell file carries live EverQuest's later spells too, up to level 130; nobody can
 * cast those.
 */
export const HIGHEST_SPELL_LEVEL = LEVEL_CAP + rankLevelDrop(KNOWN_RANK)

/**
 * How many levels a spell's rank takes off the level it needs (12-08-2026 patch): one for every two
 * ranks, so rank 10 is cast five levels early. It counts for casting, memorizing, loadouts,
 * disciplines and combat abilities alike; the Spell window shows it as "SHD(55) (50)". A rank past 10
 * counts as 10 (KNOWN_RANK).
 */
export function rankLevelDrop(rank: number): number {
  return rank > 0 ? Math.floor(Math.min(rank, KNOWN_RANK) / 2) : 0
}

/** The level a class needs to cast a spell it gets at `classLevel`, at this rank. */
export function levelToCast(classLevel: number, rank: number): number {
  return Math.max(1, classLevel - rankLevelDrop(rank))
}

/**
 * How many levels under you a mob cons green, by your level: [your level up to, levels under]. The
 * classic server's own table (TAKP, EQMacEmu Mob::GetLevelCon); Legends cons the same: since Juicebox
 * reached 50, "You could probably win this fight" came for levels 1 to 32 and the next con from 33.
 */
const GREEN_UNDER: [number, number][] = [
  [7, 4],
  [8, 5],
  [12, 6],
  [16, 7],
  [20, 8],
  [24, 9],
  [28, 10],
  [30, 11],
  [32, 12],
  [36, 13],
  [40, 14],
  [44, 16],
  [48, 17],
  [52, 18],
  [54, 19],
  [56, 20],
  [60, 21],
  [61, 19],
  [62, 17]
]

/** The highest level of mob that cons green (or lower) to a character of this level: 32 for a level 50. */
export function greenConMax(level: number): number {
  return level - (GREEN_UNDER.find(([upTo]) => level <= upTo)?.[1] ?? 16)
}
