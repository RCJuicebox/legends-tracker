import type { FeatureDeps } from '../main/appFeature'
import type { ModuleId } from '../shared/modules'
import { Factions } from './factions/main'
import { SlayerPlanner } from './slayer/main'
import { HunterPlanner } from './hunter/main'
import { SkyTracker } from './sky/main'
import { EpicTracker } from './epics/main'
import { ReincarnationTracker } from './reincarnation/main'
import { CrawlGuide } from './crawl/main'
import { CollectionsTracker } from './collections/main'
import { WorldMap } from './worldmap/main'

// The feature modules' main sides, built one way (LT-632): each class's static create takes the same
// FeatureDeps, and each one's log-history counts are spread into the LogHistory's from here. A new
// feature is a line in each, and its field on AppContext.

/** Every feature module's log-history consumers, by name. */
export const FEATURE_CONSUMERS = {
  ...Factions.consumers,
  ...SlayerPlanner.consumers,
  ...SkyTracker.consumers,
  ...EpicTracker.consumers,
  ...CrawlGuide.consumers,
  ...CollectionsTracker.consumers
}

/**
 * The counts that belong to optional modules alone, each with the modules that read it: with all of
 * them off, the log history leaves it uncounted, and it reads what it missed when one is on again.
 * The faction ledger and the kills are not here: Achievements, Slayer and Respawns read them whatever is off.
 */
export const CONSUMER_MODULES: Readonly<Record<string, readonly ModuleId[]>> = Object.fromEntries([
  // Loot › By mob's All time: the app's own count, not a feature's.
  ['mobDrops', ['loot']] as const,
  ...Object.keys(SkyTracker.consumers).map((k) => [k, ['sky']] as const),
  ...Object.keys(EpicTracker.consumers).map((k) => [k, ['epics', 'spellquests']] as const),
  ...Object.keys(CrawlGuide.consumers).map((k) => [k, ['crawl']] as const),
  ...Object.keys(CollectionsTracker.consumers).map((k) => [k, ['collections']] as const)
])

/** Every feature module, built. */
export function createFeatures(d: FeatureDeps) {
  return {
    factions: Factions.create(d),
    slayer: SlayerPlanner.create(d),
    hunter: HunterPlanner.create(d),
    sky: SkyTracker.create(d),
    epics: EpicTracker.create(d),
    reincarnation: ReincarnationTracker.create(d),
    crawl: CrawlGuide.create(d),
    collections: CollectionsTracker.create(d),
    worldmap: WorldMap.create()
  }
}
