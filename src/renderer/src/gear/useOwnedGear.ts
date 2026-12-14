import { useMemo } from 'react'
import { statsFor } from '../../../core/wornGear'
import { isModifierFocus, itemKey, itemStats, storedEquipment, type InvItem } from '../../../core/inventory'
import { ANY_SLOT, canWear, isLore, restrictions, type Wearer } from '../../../core/gearFinder'
import { ownedPieces, type Exaltation } from '../../../core/gearOptimizer'
import { itemEffects, type OwnEffects } from '../../../core/itemEffects'
import type { CatalogItem } from '../../../core/wikiItem'
import type { Inventory, InventoryView } from '../../../shared/types'
import type { usePet } from './usePet'

// What the character owns, the pet's gear, the gear looted since the export and the pieces kept in the
// Collections included: item names
// for the finder's "owned" marks, the pieces the optimiser arranges, and the exaltations kept in Storage.

export function useOwnedGear({
  view,
  inv,
  looted,
  collection,
  pet,
  byKey,
  fociOf,
  effectsOfItem,
  wearer
}: {
  view: InventoryView
  /** The export with what was looted since (withLootSince). */
  inv: Inventory
  /** Gear kept on looting since the export. */
  looted: InvItem[]
  /** Pieces kept in the Collections, one item a copy at its +N. */
  collection: InvItem[]
  pet: ReturnType<typeof usePet>
  byKey: Map<string, CatalogItem>
  fociOf: (item: InvItem) => { name: string; via: string }[]
  effectsOfItem: (name: string) => OwnEffects | undefined
  wearer: Wearer
}) {
  // What the pet wears is the character's too: the log's list names each piece (not its exaltations).
  const petGear = pet.data?.gear
  const petItems = useMemo<InvItem[]>(() => (petGear?.items ?? []).map((g) => ({ location: 'Pet', name: g.name, id: 0, count: 1, augs: [] })), [petGear])
  const owned = useMemo(
    () =>
      new Set(
        [...inv.worn, ...inv.bags, ...inv.bank, ...inv.sharedBank, ...storedEquipment(inv), ...petItems, ...looted, ...collection].flatMap((i) => [
          itemKey(i.name),
          ...i.augs.map((a) => itemKey(a.name))
        ])
      ),
    [inv, petItems, looted, collection]
  )

  const pieces = useMemo(
    () =>
      ownedPieces(
        inv,
        (item) => {
          const c = byKey.get(itemKey(item.name))
          const stats = statsFor(view.items, item) ?? (c ? itemStats(c.statsblock, item) : null)
          if (!c && !stats) return null
          const fx = itemEffects(item, effectsOfItem)
          return {
            r: c ? restrictions(c.statsblock) : null,
            stats,
            foci: fociOf(item).map((f) => f.name),
            worn: fx.worn.map((f) => f.name),
            procs: fx.procs.map((f) => f.name),
            procRate: fx.procs[0]?.rate || undefined,
            lore: c ? isLore(c.statsblock) : true
          }
        },
        petItems,
        looted,
        collection
      ),
    [inv, byKey, view.items, fociOf, petItems, looted, collection, effectsOfItem]
  )
  // Exaltations kept in Storage › Exaltations that bring a focus and the character may use, with what
  // the item each was made from allows: the slot kind it goes in, and its classes, race and level.
  const storedExaltations = useMemo<Exaltation[]>(
    () =>
      inv.keyRing.flatMap((k): Exaltation[] => {
        if (k.kind !== 'Augmentation') return []
        const c = byKey.get(itemKey(k.name))
        const fx = effectsOfItem(k.name)
        if (!c || !(c.focus || fx?.worn || fx?.proc)) return []
        const item = { location: 'Storage', name: k.name, id: k.id, count: 1, augs: [] }
        return [{ item, from: 'storage', focus: c.focus, worn: fx?.worn ?? '', proc: fx?.proc ?? '', procRate: fx?.procRate || undefined, r: restrictions(c.statsblock) }]
      }),
    [inv, byKey, effectsOfItem]
  )
  // Any owned item's focus can be made into an exaltation, the item kept (Dan, 2026-12-10): each one's own
  // focus, as an exaltation of its slot kind and classes, after those already in Storage (the same focus
  // for the same kind is tried once, the first found). A modifier the wiki files as a focus (an instrument
  // modifier) stays with its item, as skill modifiers do: they do not come out as exaltations.
  const itemExaltations = useMemo<Exaltation[]>(() => {
    const seen = new Set<string>()
    return pieces.flatMap((p): Exaltation[] => {
      const c = byKey.get(itemKey(p.item.name))
      if (!c?.focus || isModifierFocus(c.focus) || !p.r || seen.has(p.key)) return []
      seen.add(p.key)
      return [{ item: p.item, from: p.from, focus: c.focus, r: p.r, fromItem: true }]
    })
  }, [pieces, byKey])
  const exaltations = useMemo(() => [...storedExaltations, ...itemExaltations].filter((e) => canWear(e.r, wearer, ANY_SLOT)), [storedExaltations, itemExaltations, wearer])

  return { owned, pieces, storedExaltations, exaltations }
}
