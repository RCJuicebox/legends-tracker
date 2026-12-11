import type { ComponentType } from 'react'
import type { Go } from '../renderer/src/nav'
import type { FeaturePageId } from '.'
import { Factions } from './factions/page'
import { Slayer } from './slayer/page'
import { Hunter } from './hunter/page'
import { Sky } from './sky/page'
import { Epics } from './epics/page'
import { Quests } from './epics/spellPage'
import { Reincarnation } from './reincarnation/page'
import { Collections } from './collections/page'
import { Crawls } from './crawl/page'
import { WorldMap } from './worldmap/page'

// Each feature module's page (src/features/<name>/page.tsx), by the id src/features/index.ts lists it
// under: the shell draws them from here, so a new feature's page is one line in each of the two (LT-632).
// Epics draws two pages, each its own module: Epics and Quests (its id is still spellquests).

export const FEATURE_ELEMENTS: Record<FeaturePageId, ComponentType<{ go: Go }>> = {
  crawl: Crawls,
  worldmap: WorldMap,
  factions: Factions,
  slayer: Slayer,
  hunter: Hunter,
  sky: Sky,
  epics: Epics,
  spellquests: Quests,
  reincarnation: Reincarnation,
  collections: Collections
}
