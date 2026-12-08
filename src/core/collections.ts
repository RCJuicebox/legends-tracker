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
