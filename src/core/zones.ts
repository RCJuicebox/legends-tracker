import { CITY_ZONES, ZONE_ALIASES } from '../shared/game/factions'

// One zone as one place, whatever the log, the wiki or an achievement calls it. Used by the faction
// plan, Slayer, Hunter and the tracked achievements alike.

// "Befallen 1 (Awakened)", "The Plane of Fear 4 (Refined)", and the instances with no tier: "The
// Permafrost Caverns - Solo", "Nagafen's Lair - Group 2" (LT-543).
const INSTANCE = /^(.+?)(?: - (?:Solo|Group))?(?: \d+)? \((?:Refined|Awakened|Adaptive|Fused)\)$|^(.+?) - (?:Solo|Group)(?: \d+)?$/

/** A zone's name without the instance it is one of. */
export function baseZone(zone: string): string {
  const m = INSTANCE.exec(zone)
  return m ? (m[1] ?? m[2]) : zone
}

/** A zone's difficulty tier: 4 for "The Plane of Fear 4 (Refined)", 0 for an instance with none ("Nagafen's Lair - Solo"), null out in the world. */
export function zoneTier(zone: string): number | null {
  const m = INSTANCE.exec(zone)
  if (!m) return null
  const n = / (\d+) \((?:Refined|Awakened|Adaptive|Fused)\)$/.exec(zone)
  return n ? Number(n[1]) : 0
}

/** A zone reduced for "same place": the instance, "The", spacing and punctuation dropped. */
export function zoneKey(zone: string): string {
  const k = baseZone(zone)
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]/g, '')
  return ZONE_ALIASES[k] ?? k
}

/** The cities, where killing the people brings the guards down on you. */
const CITIES = new Set(CITY_ZONES.map(zoneKey))

/** Whether a zone is a city: never a faction or Slayer camp. */
export const isCity = (zone: string) => CITIES.has(zoneKey(zone))
