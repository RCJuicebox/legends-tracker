import { useEffect, useMemo } from 'react'
import { api } from '../api'
import { useInvoke, useModule } from '../hooks'
import { Tip } from './ui'
import { dropDetail, dropRateText, mobKey, type DropSource, type FactionKill, type MobFacts } from '../../../core/community'
import { num, signed } from '../../../core/format'

// Other players' figures (the Community data module, from SEQO's community file) beside a page's own:
// the one place outside the module's channels that calls them, and only while the module is on.

/** Where other players saw each of these items drop, the surest place first; null while the module is off or before the answer. */
export function useCommunityDrops(items: readonly string[], limit = 4): Record<string, DropSource[]> | null {
  const on = useModule('community')
  const list = useMemo(() => [...new Set(items)].sort(), [items])
  const q = useInvoke(on && list.length ? 'community:drops' : null, [list, limit])
  const { reload } = q
  useEffect(() => (on ? api.on('state:community', () => reload()) : undefined), [on, reload])
  return on ? q.data : null
}

/** "Players saw it drop from Lady Vox, The Permafrost Caverns: 30% of 432 kills", with the other places behind "+2 more". */
export function DropsFrom({ sources, zone = true }: { sources: readonly DropSource[] | undefined; zone?: boolean }) {
  if (!sources?.length) return null
  const [best, ...rest] = sources
  const where = best.rate === null ? `${best.zone}'s reward chests` : zone ? `${best.mob}, ${best.zone}` : best.mob
  return (
    <span className={`community-drops small${best.few ? ' faint' : ''}`}>
      <Tip text={`From other players' logs (SEQO): ${dropDetail(best)}`}>
        <span aria-hidden="true">🌐 </span>
        {where}: {dropRateText(best)}
      </Tip>
      {rest.length > 0 && (
        <Tip
          className="faint"
          text={rest.map((s) => `${s.rate === null ? `${s.zone} reward chests` : `${s.mob}, ${s.zone}`}: ${dropRateText(s)} (${s.players} players)`).join(' · ')}
        >
          {' '}
          +{rest.length} more
        </Tip>
      )}
    </span>
  )
}

/** What other players saw of each mob ("mob" or "mob|zone"), by the name asked; null while the module is off or before the answer. */
export function useCommunityMobs(mobs: readonly string[]): Map<string, MobFacts> | null {
  const on = useModule('community')
  const list = useMemo(() => [...new Set(mobs)].sort(), [mobs])
  const q = useInvoke(on && list.length ? 'community:mobs' : null, [list])
  const { reload } = q
  useEffect(() => (on ? api.on('state:community', () => reload()) : undefined), [on, reload])
  return useMemo(() => {
    if (!on || !q.data) return null
    const out = new Map<string, MobFacts>()
    // By name as well as place: until a new list is answered, the last answer is the old list's.
    q.data.forEach((m, i) => m && mobKey(m.mob) === mobKey(list[i]?.split('|')[0] ?? '') && out.set(list[i], m))
    return out
  }, [on, q.data, list])
}

/** Every mob other players killed and what dropped, while `want` and the module is on. */
export function useCommunityLoot(want: boolean) {
  const on = useModule('community') && want
  const q = useInvoke(on ? 'community:loot' : null)
  const { reload } = q
  useEffect(() => (on ? api.on('state:community', () => reload()) : undefined), [on, reload])
  return q
}

/** The kills other players saw move a faction: what raises it, then what lowers it; nothing while the module is off or none were seen. */
export function FactionKillsSeen({ faction }: { faction: string }) {
  const on = useModule('community')
  const q = useInvoke(on ? 'community:faction' : null, [faction])
  if (!on || !q.data?.length) return null
  const up = q.data.filter((k) => k.change > 0).slice(0, 8)
  const down = q.data.filter((k) => k.change < 0).slice(0, 5)
  const line = (k: FactionKill) => (
    <li key={`${k.zone}|${k.mob}`}>
      <span className={`mono ${k.change > 0 ? 'ok-text' : 'bad-text'}`}>{signed(k.change, 0)}</span> a kill of <b>{k.mob}</b> <span className="faint">({k.zone})</span>{' '}
      <span className="faint small">
        over {num(k.kills)} kill{k.kills === 1 ? '' : 's'}
      </span>
    </li>
  )
  return (
    <div>
      <b>What moves it in other players’ logs</b> <span className="faint">(SEQO, the commonest change a kill made)</span>
      <ul className="faction-sources">
        {up.map(line)}
        {down.map(line)}
      </ul>
    </div>
  )
}
