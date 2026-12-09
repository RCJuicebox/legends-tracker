// Items no item source has (neither eqlwiki nor eqlegendstools), as the game's item window shows them.
// Their stats are taken as read off the window at the merge level it showed, exaltations and all, and
// are not scaled by merge level: they stand for that copy, until a source has the item's base stats.
//
// Heroic stats (the window's yellow "+3") count as that many points of the stat: LT has no heroic
// stats of its own. "Dmg Bon" and "Accuracy" are left out, as everywhere else in the gear tools.

import { itemKey, parseStatsBlock, type ItemStats } from './inventory'
import type { CatalogItem } from './wikiItem'

interface ShownItem {
  title: string
  /** The merge level the window showed. */
  level: number
  /** The stats block as shown, in the wiki's form. */
  statsblock: string
  source: string
}

export const SHOWN_ITEMS: ShownItem[] = [
  {
    // With its Amplification Exaltation (export Slot11): Base Dmg 23 → 25, the seven stats 31 with
    // +3 heroic each, five saves 31 → 34, Void 41 → 43. What amplification does in general is not
    // settled (Void's +2 does not fit the others' +10%); this is this copy as shown.
    title: "Blood's Unity",
    level: 11,
    statsblock:
      'Lore Equipped, No Trade<br>\nSlot: PRIMARY<br>\nSkill: 1H Slashing  Atk Delay: 20<br>\nDMG: 25<br>\n' +
      'STR: +34  STA: +34  INT: +34  WIS: +34  AGI: +34  DEX: +34  CHA: +34<br>\n' +
      'SV MAGIC: +34  SV FIRE: +34  SV COLD: +34  SV DISEASE: +34  SV POISON: +34  SV VOID: +43<br>\n' +
      'WT: 0.1  Size: MEDIUM<br>\nClass: SHD<br>\nRace: ALL<br>',
    source: "in game, Blood's Unity +11 with Blood's Unity (Exaltation) amplifying it (2026-12-08)"
  }
]

const byKey = new Map(SHOWN_ITEMS.map((s) => [itemKey(s.title), s]))

/** An item's stats as the game showed them, when it is one of SHOWN_ITEMS; null otherwise. */
export function shownStats(name: string): ItemStats | null {
  const s = byKey.get(itemKey(name))
  return s ? parseStatsBlock(s.statsblock) : null
}

/** Whether an item's stats are as shown in game, not scaled from a base. */
export function isShownItem(name: string): boolean {
  return byKey.has(itemKey(name))
}

/** The catalog with the shown items it lacks put in, so the gear tools know where they go and who wears them. */
export function withShownItems(items: CatalogItem[]): CatalogItem[] {
  const have = new Set(items.map((it) => itemKey(it.title)))
  const add = SHOWN_ITEMS.filter((s) => !have.has(itemKey(s.title))).map((s): CatalogItem => ({
    title: s.title,
    statsblock: s.statsblock,
    icon: 0,
    focus: '',
    era: '',
    zones: [],
    mobs: [],
    quest: false,
    crafted: false
  }))
  return add.length ? [...items, ...add] : items
}
