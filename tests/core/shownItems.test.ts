import { describe, expect, it } from 'vitest'
import { isShownItem, shownStats, withShownItems } from '../../src/core/shownItems'
import { statsFor } from '../../src/core/wornGear'
import { isLore, restrictions } from '../../src/core/gearFinder'
import type { CatalogItem } from '../../src/core/wikiItem'

// Items no source has, as the game's item window showed them: not scaled by merge level.

describe('items known only as the game shows them', () => {
  it("reads Blood's Unity +11 with its amplification, heroic stats as points", () => {
    const s = shownStats("Blood's Unity +11")!
    expect(s).toMatchObject({ damage: 25, delay: 20 })
    expect(s.stats).toEqual({ STR: 34, STA: 34, INT: 34, WIS: 34, AGI: 34, DEX: 34, CHA: 34 })
    expect(s.saves).toMatchObject({ MAGIC: 34, FIRE: 34, COLD: 34, DISEASE: 34, POISON: 34, VOID: 43 })
    expect(isShownItem("Blood's Unity")).toBe(true)
    expect(shownStats('Plain Ring +3')).toBeNull()
  })

  it('takes them as shown, whatever the item cache says', () => {
    // Already amplified as shown: not amplified again for its Slot11 exaltation.
    const amp = [{ location: 'Primary-Slot11', name: "Blood's Unity (Exaltation)", id: 1, count: 1, augs: [] }]
    expect(statsFor({}, { name: "Blood's Unity +11", augs: amp })?.damage).toBe(25)
    expect(statsFor({}, { name: 'Plain Ring', augs: [] })).toBeNull()
  })

  it('adds them to the catalog once, for where they go and who wears them', () => {
    const ring: CatalogItem = { title: 'Plain Ring', statsblock: 'Slot: FINGER<br>', icon: 0, focus: '', era: 'Classic', zones: [], mobs: [], quest: false, crafted: false }
    const items = withShownItems([ring])
    expect(items.map((i) => i.title)).toEqual(['Plain Ring', "Blood's Unity"])
    expect(withShownItems(items)).toBe(items)
    const bu = items[1]
    expect(restrictions(bu.statsblock)).toMatchObject({ slots: ['PRIMARY'], classes: ['SHD'] })
    expect(isLore(bu.statsblock)).toBe(true)
  })
})
