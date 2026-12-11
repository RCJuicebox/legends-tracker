import type { IconName } from '../shared/icons'
import type { NavGroup } from '../shared/modules'

// The feature modules. Each folder here keeps one feature whole: its logic (core.ts), its
// main-process side (main.ts: the log-history consumer, what the page asks for) and its page
// (page.tsx). This list is what the shell needs to put each page in the sidebar. It is data only, so
// the renderer reads it without pulling in either process's code. Which of them are optional modules,
// and what each module switches, is src/shared/modules.ts: a page whose id is a module's `page` leaves
// the sidebar while that module is off.

export interface FeaturePage {
  /** The page's id, as the sidebar and `go` name it. */
  readonly id: string
  readonly group: NavGroup
  readonly label: string
  readonly icon: IconName
  /** The page it comes after in the sidebar. */
  readonly after: string
}

export const FEATURE_PAGES = [
  // Run beside the game, as Respawns is: the route, spoken stops and overlay during a run, and the XP after it.
  { id: 'crawl', group: 'Play', label: 'Crawls', icon: 'route', after: 'respawns' },
  // A reference beside the game: where a zone line, a translocator or a port takes you.
  { id: 'worldmap', group: 'Play', label: 'World Map', icon: 'map', after: 'crawl' },
  { id: 'factions', group: 'Goals', label: 'Factions', icon: 'flag', after: 'achievements' },
  { id: 'slayer', group: 'Goals', label: 'Slayer', icon: 'sword', after: 'factions' },
  { id: 'hunter', group: 'Goals', label: 'Hunter', icon: 'crosshair', after: 'slayer' },
  { id: 'sky', group: 'Goals', label: 'Plane of Sky', icon: 'cloud', after: 'hunter' },
  { id: 'epics', group: 'Goals', label: 'Epics', icon: 'scroll', after: 'sky' },
  // Spell and gear quests; the id is still the Spell Quests page's, so its switch and choices carry over.
  { id: 'spellquests', group: 'Goals', label: 'Quests', icon: 'book', after: 'epics' },
  { id: 'reincarnation', group: 'Goals', label: 'Reincarnation', icon: 'reincarnate', after: 'spellquests' },
  { id: 'collections', group: 'Goals', label: 'Collections', icon: 'collections', after: 'reincarnation' }
] as const satisfies readonly FeaturePage[]

export type FeaturePageId = (typeof FEATURE_PAGES)[number]['id']
