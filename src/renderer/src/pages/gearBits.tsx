import { useState } from 'react'
import { slotLabel, type InvItem } from '../../../core/inventory'
import type { PieceSource } from '../../../core/gearOptimizer'
import type { CatalogItem } from '../../../core/wikiItem'
import { GameCommand } from '../components/ui'

// Small pieces the Gear tools share: item icons, where an item is.

const itemIconUrl = (icon?: number) => (icon && icon >= 500 ? `eqicon://item/${icon}` : '')

/** An item's icon from the game's own files, or an empty square when there is none. */
export function ItemIcon({ icon, size = 34 }: { icon?: number; size?: number }) {
  const [ok, setOk] = useState(true)
  const src = itemIconUrl(icon)
  if (!src || !ok) return <span className="lt-icon blank" style={{ width: size, height: size }} />
  return <img className="lt-icon" src={src} width={size} height={size} alt="" onError={() => setOk(false)} />
}

/** Where an item comes from, in a few words: the zone and who drops it, or quest / crafted. */
export function source(item: CatalogItem): string {
  const parts: string[] = []
  if (item.zones.length) parts.push(item.zones.slice(0, 2).join(', ') + (item.mobs.length ? ` · ${item.mobs.slice(0, 2).join(', ')}` : ''))
  else if (item.mobs.length) parts.push(item.mobs.slice(0, 2).join(', '))
  if (item.quest) parts.push('quest')
  if (item.crafted) parts.push('crafted')
  return parts.join(' · ') || 'source not listed'
}

/** The zone and mob pairs `source` names, to ask each mob's /waypoint for (Slayer's spawn tables). */
export const sourceMobs = (item: CatalogItem): { zone: string; mob: string }[] => item.zones.slice(0, 2).flatMap((zone) => item.mobs.slice(0, 2).map((mob) => ({ zone, mob })))

/**
 * `source`, with each mob's /waypoint right after its name where it pops at one spot alone in a zone
 * the item drops in (TAKP's spawn tables, Legends' own spots, ones you found), to copy into the game.
 */
export function SourceLine({ item, waypoints }: { item: CatalogItem; waypoints?: Record<string, string> | null }) {
  const zones = item.zones.slice(0, 2)
  const mobs = item.mobs.slice(0, 2)
  if (!waypoints || !mobs.length) return <>{source(item)}</>
  const wp = (mob: string) => zones.map((z) => waypoints[`${z}|${mob}`]).find(Boolean)
  const rest = [item.quest && 'quest', item.crafted && 'crafted'].filter(Boolean).join(' · ')
  return (
    <>
      {zones.length > 0 && `${zones.join(', ')} · `}
      {mobs.map((m, i) => {
        const at = wp(m)
        return (
          <span key={m}>
            {i > 0 && ', '}
            {m}
            {at && (
              <>
                {' '}
                <GameCommand cmd={at} />
              </>
            )}
          </span>
        )
      })}
      {rest && ` · ${rest}`}
    </>
  )
}

/** Where a piece the character owns is now. */
export function whereText(from: PieceSource, item: InvItem): string {
  if (from === 'worn') return `worn in ${slotLabel(item.location)}`
  if (from === 'bags') return `in your bags (${item.location.split('-')[0]})`
  if (from === 'bank') return 'in your bank'
  if (from === 'storage') return 'in Storage › Equipment'
  if (from === 'pet') return 'on your pet'
  if (from === 'looted') return 'looted since your inventory export'
  if (from === 'collection') return 'in your collections (take it out first)'
  if (from === 'catalog') return 'to get'
  return 'in the shared bank'
}
