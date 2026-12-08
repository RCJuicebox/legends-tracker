import type { GameTable } from './gameTables'
import { itemKey } from './inventory'

// The game's Collections (the 2026-12-01 patch: EQUI_CollectionsWnd, Resources/Collection*.txt): books of
// chapters of pages, each page a set of items to put in it ("EverQuest › The Plane of Sky › Druid",
// "Rulers of Kunark › Class Epic Weapons › Monk"). Gear › What can go keeps whatever a page takes
// (Dan, 2026-12-07: "exclude things that are part of the new Collections feature").

/** Where each item goes in the Collections, by item key: "Book › Chapter › Page", every place it goes. */
export type CollectionPlaces = Map<string, string[]>

/** The five Collection files, read together. */
export const COLLECTION_ITEMS: GameTable<CollectionPlaces> = {
  files: ['CollectionBooks.txt', 'CollectionChapters.txt', 'CollectionPages.txt', 'CollectionItemPages.txt', 'CollectionItems.txt'],
  parse: ([books, chapters, pages, itemPages, items]) => parseCollections({ books, chapters, pages, itemPages, items })
}

/** A file's rows past its "#" header, split on "^". */
const rowsOf = (text: string): string[][] =>
  text
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => l.split('^'))

/**
 * Each item's places. CollectionItems: SLOT_ID^ITEM_ID^GEOMETRY^ITEM_NAME^SLOT_MASK; CollectionItemPages:
 * ID^SLOT_ID^PAGE_ID^LAYOUT^ACHIEVEMENT; Pages: ID^CHAPTER_ID^TITLE; Chapters: ID^BOOK_ID^TITLE; Books: ID^TITLE.
 * An item on no page still counts (its place is just "Collections").
 */
export function parseCollections(t: { books: string; chapters: string; pages: string; itemPages: string; items: string }): CollectionPlaces {
  const books = new Map(rowsOf(t.books).map((r) => [r[0], r[1] ?? '']))
  const chapters = new Map(rowsOf(t.chapters).map((r) => [r[0], { book: r[1], title: r[2] ?? '' }]))
  const pages = new Map(rowsOf(t.pages).map((r) => [r[0], { chapter: r[1], title: r[2] ?? '' }]))
  const pagesOfSlot = new Map<string, string[]>()
  for (const r of rowsOf(t.itemPages)) pagesOfSlot.set(r[1], [...(pagesOfSlot.get(r[1]) ?? []), r[2]])
  const out: CollectionPlaces = new Map()
  for (const r of rowsOf(t.items)) {
    const name = r[3]?.trim()
    if (!name) continue
    const places = (pagesOfSlot.get(r[0]) ?? []).map((id) => {
      const page = pages.get(id)
      const chapter = page && chapters.get(page.chapter)
      return [chapter && books.get(chapter.book), chapter?.title, page?.title].filter(Boolean).join(' › ')
    })
    const key = itemKey(name)
    const all = [...(out.get(key) ?? []), ...(places.length ? places : ['Collections'])]
    out.set(key, [...new Set(all)])
  }
  return out
}

/** One slot of a page: the item it takes, and where the item is worn (the game's slot mask). */
export interface CollectionPiece {
  /** The slot's id in CollectionItems.txt: a page's two Claws of the Savage Spirit are two slots. */
  slot: number
  itemId: number
  name: string
  slotMask: number
}

export interface CollectionPage {
  id: string
  title: string
  /** The achievement it completes ("Collections: Apothic Armor", "Collections: Bard Epic"), by name as the achievements export lists it; '' for none. */
  achievement: string
  /** In the order the page lays them out. */
  pieces: CollectionPiece[]
}

export interface CollectionChapter {
  id: string
  title: string
  /** The achievement it completes ("Collections: The Plane of Sky"), by name as the achievements export lists it; '' for none. */
  achievement: string
  pages: CollectionPage[]
}

export interface CollectionBook {
  id: string
  title: string
  /** The achievement it completes ("Collections: EverQuest"); '' for none. */
  achievement: string
  chapters: CollectionChapter[]
}

/**
 * The Collections as the Collections window shows them: books of chapters of pages, each in the files'
 * order. A book, chapter or page with an ACHIEVEMENT_ID (books and pages since the 2026-12-08 patch) is
 * named by AchievementsClient.txt, as the achievements export names it: a page's need not be its title
 * ("Bard" is "Collections: Bard Epic"). Without that file a chapter or book falls back to "Collections: "
 * and its title, as the game names every one of those, and a page to none. A page with no slot, or a slot
 * on no page, is left out.
 */
export function parseCollectionBooks(t: { books: string; chapters: string; pages: string; itemPages: string; items: string; achievements?: string }): CollectionBook[] {
  const named = new Map(rowsOf(t.achievements ?? '').map((r) => [r[0], r[1]?.trim() ?? '']))
  const achievementOf = (id: string | undefined, fallback: string) => (id?.trim() ? named.get(id.trim()) || fallback : '')
  const items = new Map(rowsOf(t.items).map((r) => [r[0], { slot: Number(r[0]), itemId: Number(r[1]) || 0, name: r[3]?.trim() ?? '', slotMask: Number(r[4]) || 0 }]))
  const slotsOf = new Map<string, { piece: CollectionPiece; at: number }[]>()
  for (const r of rowsOf(t.itemPages)) {
    const piece = items.get(r[1])
    if (!piece?.name) continue
    slotsOf.set(r[2], [...(slotsOf.get(r[2]) ?? []), { piece, at: Number(r[3]) || 0 }])
  }
  const pagesOf = new Map<string, CollectionPage[]>()
  for (const r of rowsOf(t.pages)) {
    const slots = slotsOf.get(r[0])
    if (!slots?.length) continue
    const pieces = [...slots].sort((a, b) => a.at - b.at).map((s) => s.piece)
    pagesOf.set(r[1], [...(pagesOf.get(r[1]) ?? []), { id: r[0], title: r[2] ?? '', achievement: achievementOf(r[4], ''), pieces }])
  }
  const chaptersOf = new Map<string, CollectionChapter[]>()
  for (const r of rowsOf(t.chapters)) {
    const pages = pagesOf.get(r[0])
    if (!pages?.length) continue
    const title = r[2] ?? ''
    chaptersOf.set(r[1], [...(chaptersOf.get(r[1]) ?? []), { id: r[0], title, achievement: achievementOf(r[4], `Collections: ${title}`), pages }])
  }
  return rowsOf(t.books).flatMap((r) => {
    const chapters = chaptersOf.get(r[0])
    return chapters?.length ? [{ id: r[0], title: r[1] ?? '', achievement: achievementOf(r[2], `Collections: ${r[1] ?? ''}`), chapters }] : []
  })
}

/** The Collections' books, for Goals › Collections, with their achievements' names. */
export const COLLECTION_BOOKS: GameTable<CollectionBook[]> = {
  files: [...COLLECTION_ITEMS.files, 'Achievements/AchievementsClient.txt'],
  parse: ([books, chapters, pages, itemPages, items, achievements]) => parseCollectionBooks({ books, chapters, pages, itemPages, items, achievements })
}

/** The worn slots a slot mask's bits name, in the game's order (bit 0 the charm slot … bit 22 ammo). */
const SLOT_BITS = [
  'Charm',
  'Ear',
  'Head',
  'Face',
  'Ear',
  'Neck',
  'Shoulders',
  'Arms',
  'Back',
  'Wrist',
  'Wrist',
  'Range',
  'Hands',
  'Primary',
  'Secondary',
  'Finger',
  'Finger',
  'Chest',
  'Legs',
  'Feet',
  'Waist',
  'Power source',
  'Ammo'
]

/** Where a piece is worn, from its slot mask: "Head", "Primary / Secondary"; '' for none. */
export function slotsOfMask(mask: number): string {
  const names = SLOT_BITS.filter((_, bit) => mask & (1 << bit))
  return [...new Set(names)].join(' / ')
}
