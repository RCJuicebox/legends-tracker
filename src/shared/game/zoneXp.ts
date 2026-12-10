// Zone experience modifiers (ZEM) as classic EverQuest had them: PQDI's EQMac-era table
// (https://www.pqdi.cc/zem, database 2026-10-25), Classic and Kunark tabs, the instanced copies left out.
// Legends does not publish its own: Zone XP works them out from the log and shows these beside them as
// what the zone paid before Legends touched it. 1.00 is a normal zone. Names as the game prints them
// where PQDI's differ ("Mines of Droga" is the Temple of Droga); zoneKey() matches them to the log's.

export type ZoneXpEra = 'Classic' | 'Kunark'

const CLASSIC: [string, number][] = [
  ["Ak'Anon", 1],
  ['Befallen', 1.2],
  ['Blackburrow', 1.2],
  ['Butcherblock Mountains', 1],
  ['Castle of Mistmoore', 1.2],
  ['Crushbone', 1.2],
  ["Dagnor's Cauldron", 1],
  ['East Commonlands', 1],
  ['East Freeport', 1],
  ['Eastern Plains of Karana', 1],
  ["Erud's Crossing", 1.2],
  ['Erudin', 1],
  ['Erudin Palace', 1],
  ['Everfrost Peaks', 1],
  ['Gorge of King Xorbb', 1.2],
  ['Greater Faydark', 1],
  ['Grobb', 1],
  ['Guk', 1.2],
  ['Halas', 1],
  ['High Keep', 1],
  ['Highpass Hold', 1],
  ['Innothule Swamp', 1],
  ['Kedge Keep', 1.2],
  ['Kerra Isle', 1.2],
  ['Kithicor Forest', 1.2],
  ['Lair of the Splitpaw', 1.2],
  ['Lake Rathetear', 1.3],
  ['Lavastorm Mountains', 1],
  ['Lesser Faydark', 1],
  ['Lost Temple of Cazic-Thule', 1.2],
  ['Misty Thicket', 1],
  ["Nagafen's Lair", 1.2],
  ['Najena', 1.2],
  ['Nektulos Forest', 1],
  ['Neriak - 3rd Gate', 1],
  ['Neriak - Commons', 1],
  ['Neriak - Foreign Quarter', 1],
  ['North Freeport', 1],
  ['North Kaladim', 1],
  ['North Qeynos', 1],
  ['Northern Desert of Ro', 1],
  ['Northern Felwithe', 1],
  ['Northern Plains of Karana', 1],
  ['Oasis of Marr', 1],
  ['Ocean of Tears', 1.2],
  ['Oggok', 1],
  ['Paineel', 1],
  ['Permafrost Caverns', 1.2],
  ['Plane of Fear', 1],
  ['Plane of Hate', 1],
  ['Plane of Sky', 1],
  ['Qeynos Aqueduct System', 1.2],
  ['Qeynos Hills', 1.2],
  ['Rathe Mountains', 1],
  ['Rivervale', 1],
  ['Ruins of Old Guk', 1.2],
  ['Runnyeye', 1.2],
  ["Solusek's Eye", 1.2],
  ['South Kaladim', 1],
  ['South Qeynos', 1],
  ['Southern Desert of Ro', 1],
  ['Southern Felwithe', 1],
  ['Southern Plains of Karana', 1],
  ['Steamfont Mountains', 1],
  ['Sunset Home', 1],
  ['Surefall Glade', 1],
  ['Temple of Solusek Ro', 0.01],
  ['The Arena', 1],
  ['The Estate of Unrest', 1.2],
  ['The Feerrott', 1],
  ['Toxxulia Forest', 1],
  ['West Commonlands', 1],
  ['West Freeport', 1],
  ['Western Plains of Karana', 1.2]
]

const KUNARK: [string, number][] = [
  ['Cabilis East', 1],
  ['Cabilis West', 1],
  ['Chardok', 1.2],
  ['Field of Bone', 1],
  ['Firiona Vie', 1],
  ['Frontier Mountains', 1],
  ['Kaesora', 1.2],
  ["Karnor's Castle", 1.2],
  ["Kurn's Tower", 1.2],
  ['Lake of Ill Omen', 1],
  ['Temple of Droga', 1.2],
  ['Mines of Nurga', 1.2],
  ['Ruins of Old Sebilis', 1.2],
  ['Skyfire Mountains', 1],
  ['Swamp of No Hope', 1],
  ['The Burning Wood', 1],
  ['The City of Mist', 1],
  ['The Crypt of Dalnir', 1.2],
  ['The Dreadlands', 1],
  ['The Emerald Jungle', 1],
  ['The Hole', 1.2],
  ['The Howling Stones', 1],
  ['The Overthere', 1],
  ['Timorous Deep', 1],
  ["Trakanon's Teeth", 1],
  ["Veeshan's Peak", 1],
  ['Veksar', 1.25],
  ["Warslik's Woods", 1]
]

/** A zone's classic modifier and the expansion it came with. */
export interface ZoneXpRef {
  name: string
  zem: number
  era: ZoneXpEra
}

export const ZONE_XP_REF: readonly ZoneXpRef[] = [
  ...CLASSIC.map(([name, zem]): ZoneXpRef => ({ name, zem, era: 'Classic' })),
  ...KUNARK.map(([name, zem]): ZoneXpRef => ({ name, zem, era: 'Kunark' }))
]

/**
 * When Legends changed zone modifiers, and which zones: kills in those zones before it are a zone of
 * their own ("before"), kills elsewhere count on both sides. 2026-12-10's patch notes: "Adjusted zone
 * experience modifiers across Kunark zones." The servers were down that morning (the log is quiet from
 * 01:09 to 08:37 Eastern): 10:00 UTC is inside the gap.
 */
export const ZONE_XP_PATCHES: readonly { at: number; label: string; changed: (era: ZoneXpEra | null) => boolean }[] = [
  // Every zone but Classic's: a zone Legends added (New Sebilis Expedition) may have been changed too.
  { at: Date.UTC(2026, 11, 10, 10), label: '10 December 2026', changed: (era) => era !== 'Classic' }
]
