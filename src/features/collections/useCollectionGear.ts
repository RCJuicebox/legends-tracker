import { useMemo } from 'react'
import { useInvoke, useModule } from '../../renderer/src/hooks'
import type { InvItem } from '../../core/inventory'
import { collectionGear, collectionViews } from './core'

/** Where a copy in the collections is, as the Gear pages' items carry it. */
const COLLECTION_LOCATION = 'Collection'

const NONE: InvItem[] = []

/**
 * The pieces a character keeps in the game's Collections, one item a copy at its +N, for the Gear
 * pages to count as owned (the inventory export never lists them). None while the Collections module
 * is off, or before its state comes.
 */
export function useCollectionGear(character: string | null | undefined): InvItem[] {
  const on = useModule('collections')
  const q = useInvoke(on && character ? 'collections:state' : null, [character ?? ''])
  const s = on ? q.data : null
  return useMemo(
    () => (s && s.character === character ? collectionGear(collectionViews(s)).map((c) => ({ location: COLLECTION_LOCATION, name: c.name, id: 0, count: 1, augs: [] })) : NONE),
    [s, character]
  )
}
