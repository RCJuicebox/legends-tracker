import { itemKey, itemStats, wornTotals, SHIELD_NAME, type InvItem, type ItemStats } from './inventory'
import { shownStats } from './shownItems'
import type { CharacterSheet, InventoryView, ItemInfo } from '../shared/types'

// What the worn gear adds up to, for the Gear and Stats pages and the Gear tools.

/**
 * An item's stats at its +N, amplified when it holds an Amplification Exaltation, if the wiki has it;
 * as the game showed them for an item no source has (shownItems.ts).
 */
export function statsFor(items: Record<string, ItemInfo>, item: Pick<InvItem, 'name' | 'augs'>): ItemStats | null {
  const shown = shownStats(item.name)
  if (shown) return shown
  const info = items[itemKey(item.name)]
  return info?.found ? itemStats(info.statsblock, item) : null
}

export type WornSummary = ReturnType<typeof wornSummary>

/** What the worn gear adds up to, with the player's typed-in AC where they gave one. */
export function wornSummary(view: InventoryView, sheet: CharacterSheet | null) {
  const worn = view.inventory?.worn ?? []
  const totals = wornTotals(
    worn,
    (it) => statsFor(view.items, it),
    (it) => sheet?.acOverrides[itemKey(it.name)]
  )
  const secondary = worn.find((it) => it.location === 'Secondary')
  const shieldByName = !!secondary && SHIELD_NAME.test(secondary.name)
  const shield = sheet?.shield ?? shieldByName
  const shieldAC = shield && secondary ? (sheet?.acOverrides[itemKey(secondary.name)] ?? statsFor(view.items, secondary)?.ac ?? 0) : 0
  return { totals, secondary, shield, shieldByName, shieldAC }
}
