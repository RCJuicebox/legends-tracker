import { handle } from './handle'
import type { AppContext } from '../context'
import type { DropSource, MobFacts } from '../../core/community'

// The Community data module's channels: what other players' logs saw (SEQO's community file), for the
// pages that show it beside your own. Each call is a reason to look whether the kept copy is a day old.

/** The most names one call may ask after. */
const MAX_NAMES = 600

export function registerCommunityIpc(ctx: AppContext): void {
  const index = () => {
    void ctx.community.refreshIfDue()
    return ctx.community.index()
  }
  handle('community:status', () => {
    void ctx.community.refreshIfDue()
    return ctx.community.status()
  })
  handle('community:drops', async (items, limit) => {
    const ix = await index()
    const out: Record<string, DropSource[]> = {}
    if (!ix) return out
    const n = Math.max(1, Math.min(20, Math.floor(limit)))
    for (const item of items.slice(0, MAX_NAMES)) {
      const found = ix.drops(item.slice(0, 120), n)
      if (found.length) out[item] = found
    }
    return out
  })
  handle('community:mobs', async (mobs) => {
    const ix = await index()
    return mobs.slice(0, MAX_NAMES).map((m): MobFacts | null => {
      const [mob, zone] = m.slice(0, 200).split('|')
      return ix?.mob(mob, zone || undefined) ?? null
    })
  })
  handle('community:loot', async () => (await index())?.loot() ?? { built: 0, players: 0, mobs: [] })
  handle('community:faction', async (faction) => (await index())?.factionKills(faction.slice(0, 120)) ?? [])
}
