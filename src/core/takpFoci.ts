// Focus effects eqlwiki's item pages do not name, taken from TAKP's item database (takpFoci.json,
// built by scripts/takp-foci.mjs). The wiki's pages for eras Legends has not opened are pre-Legends
// copies: of its 881 Kunark items four name a focus, though EverQuest gave many old items one in June
// 2002 (the Supple Scale Armband's Extended Range III). TAKP keeps the game as it stood in 2003.
//
// How far TAKP speaks for Legends, checked 2026-12-08 against the wiki's catalog: of the 44 items in
// the eras in play that TAKP lists a focus for, the wiki names the same focus on all 44; over every
// item with an era or none, 87 of 90 (two robes Legends changed, one the wiki leaves blank). Legends
// has also given foci to items that had none (some thirty Classic ones), which TAKP cannot foretell.
// So the wiki's word always stands, and TAKP's fills only an empty one, marked as not confirmed.
//
// Items are matched by name, and a later expansion reused some: the Planes of Power's Karana's Tear
// (Haste of Druzzil) is not the old quest earring the wiki has. So the table holds only the foci of
// gear up to Velious (ranks I to III and the summoned ones), none of Luclin's or the Planes of Power's.

import data from '../shared/game/takpFoci.json'
import { itemKey } from './inventory'
import type { CatalogItem } from './wikiItem'

/** TAKP writes "Selo`s" where the wiki may write "Selo's": one key for both. */
const key = (title: string) => itemKey(title.replace(/`/g, "'"))

const TAKP_FOCI = new Map(Object.entries(data.foci).map(([item, focus]) => [key(item), focus]))

/** The item with TAKP's focus when its own page names none (`focusFrom: 'takp'`); the same item otherwise. */
export function withTakpFocus(item: CatalogItem): CatalogItem {
  if (item.focus) return item
  const focus = TAKP_FOCI.get(key(item.title))
  return focus ? { ...item, focus, focusFrom: 'takp' } : item
}

/** What to say of a focus that is TAKP's word, not the wiki's. */
export const TAKP_FOCUS_NOTE = "From The Al'Kabor Project's item data (EverQuest as it was in 2003): eqlwiki's page names no focus, so this is not confirmed on Legends yet"
