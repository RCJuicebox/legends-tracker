import { itemKey } from './inventory'
import { fmtCoin, type LootEvent } from './loot'
import { discordEscape } from './discord'

// The Loot page's phone alert: a Discord message when you loot an item you named. The game's own
// auto-loot takes the item; the loot line it prints is the alert's cue, so nothing is read off the
// screen. (Reading the Advanced Loot window with OCR was tried first, 2026-12-07, and dropped.)

/**
 * The name as the player typed it, when the item looted is one of theirs: the same item at any +N,
 * case and apostrophes aside. Null when it is not.
 */
export function namedItem(item: string, names: string[]): string | null {
  const k = itemKey(item)
  if (!k) return null
  return names.find((n) => itemKey(n) === k) ?? null
}

/** What auto-loot did with it, said after the item: "kept", "sold for 4g", "stored in your Dragon Hoard". */
function outcome(e: LootEvent): string {
  switch (e.outcome) {
    case 'kept':
      return ''
    case 'sold':
      return ` and sold it for ${e.copper ? fmtCoin(e.copper) : 'nothing'}`
    case 'depot':
      return ' and stored it in your tradeskill depot'
    case 'currency':
      return ' and stored it in your currency'
    case 'hoard':
      return ' and stored it in your Dragon Hoard'
    case 'merged':
      return e.into ? ` to make ${discordEscape(e.into)}` : ''
    case 'collection':
      return e.into ? ` and merged it in your collections to make ${discordEscape(e.into)}` : ' and stored it in your collections'
  }
}

/** The message: "Tester looted **Batfang Headband** from a giant bat." */
export function lootAlertText(character: string, e: LootEvent): string {
  const who = character ? discordEscape(character) : 'You'
  const count = e.count > 1 ? `${e.count} × ` : ''
  const from = e.source ? ` from ${discordEscape(e.source)}` : ''
  return `${who} looted ${count}**${discordEscape(e.item)}**${from}${outcome(e)}.`.slice(0, 1900)
}
