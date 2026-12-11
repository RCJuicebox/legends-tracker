import { baseName, itemKey, mergeLevel, placeLabel, storedEquipment } from '../../core/inventory'
import { parseLootLine } from '../../core/loot'
import { SELF } from '../../core/combatLines'
import { slotsOfMask, type CollectionBook, type CollectionPage, type CollectionPiece } from '../../core/collections'
import type { LogLine } from '../../core/logLine'
import type { Inventory } from '../../shared/character'

// Goals › Collections (an optional module): the game's Collections (the 2026-12-01 patch), books of
// chapters of pages, each page a set of items to right-click into it, as Resources/Collection*.txt has
// them (src/core/collections.ts reads them). What the page shows for each piece: collected, in hand
// and ready to add, or still to find. No file the game writes lists the pieces added, so collected is
// pieced together from:
//   - the log's lines (eqstr_us.txt 15870–15872, 7689):
//       You have completed the collection page Apothic Armor.       every piece on that page
//       You have completed the collection chapter The Plane of Sky.  every page of it
//       You have completed the collection book EverQuest.            every chapter of it
//       You have already finished collecting Apothic Crown.          that item, wherever it goes
//     and, a guess no log has shown yet, "You have collected Apothic Crown!" (eqstr 537, an old string);
//   - since the 2026-12-08 patch, the loot lines of pieces auto-loot puts straight in (src/core/loot.ts):
//       You looted a Deepwater Vambraces +4 from Reward Chest and stored it in your collections
//       You looted an Elder Spiritist's Gauntlets from Hangnail's corpse and merged it in your collections to create an Elder Spiritist's Gauntlets +1
//     which also say the +N of the copy in the collections (pieces merge in there);
//   - the achievements export: each page, chapter and book is an achievement ("Collections: Apothic
//     Armor", "Collections: The Plane of Sky", "Collections: EverQuest"; pages and books since the
//     2026-12-08 patch);
//   - the player's own ticks, which win over all of these (a page title the log cannot place, or a piece
//     added before the log began).
// What is in hand comes from the inventory export and what the log saw looted since it.
//
// What is in the collections is gear too: the game lets a piece be taken out again ("Items can only be
// taken out of collection books you own.", eqstr 15880), and the inventory export never lists it. Every
// slot collected is one copy there, at the +N the log last gave it or the player set (the newer wins), +0
// when neither says (collectionGear); the Gear pages count those copies as owned.

// ---- The log ----

/** One stretch of log's Collections lines, kept as a LogHistory consumer's value (JSON). */
export interface CollectionTally {
  /** Items the log said were collected, by item key: when it last said so. */
  items: Record<string, number>
  /** Pages the log said were completed, by title key: when, each time (two pages can share a title: Monk is in two chapters). */
  pages: Record<string, number[]>
  /** Chapters and books the log said were completed, by title key: when. */
  chapters: Record<string, number>
  books: Record<string, number>
  /** Pieces looted straight into the collections, by the key of the item's name without its +N: the copy there as last said ("Deepwater Vambraces +4"), and when. */
  stored: Record<string, { name: string; at: number }>
}

export const emptyCollectionTally = (): CollectionTally => ({ items: {}, pages: {}, chapters: {}, books: {}, stored: {} })

const PAGE_DONE = /^You have completed the collection page (.+)\.$/
const CHAPTER_DONE = /^You have completed the collection chapter (.+)\.$/
const BOOK_DONE = /^You have completed the collection book (.+)\.$/
const ALREADY = /^You have already finished collecting (.+)\.$/
/** eqstr 537: not yet seen for a collection; read in case it is the line an item added prints. */
const COLLECTED = /^You have collected (.+)!$/

/** A title or an item as kept: the item key's rules, so "Wu's Fist" and "Wus Fist" are one. */
export const titleKey = (title: string): string => itemKey(title)

/** Reads one line into a stretch's tally. */
export function readCollectionLine(line: LogLine, into: CollectionTally): void {
  const text = line.text
  if (text.startsWith('You looted ')) {
    const e = parseLootLine(text)
    if (e?.kind !== 'loot' || e.looter !== SELF || e.outcome !== 'collection') return
    const name = e.into ?? e.item
    const k = itemKey(baseName(name))
    const had = (into.stored ??= {})[k]
    if (!had || had.at <= line.time) into.stored[k] = { name, at: line.time }
    return
  }
  if (!text.startsWith('You have ')) return
  let m: RegExpExecArray | null
  if ((m = PAGE_DONE.exec(text))) {
    const k = titleKey(m[1])
    const times = (into.pages[k] ??= [])
    if (!times.includes(line.time)) times.push(line.time)
  } else if ((m = CHAPTER_DONE.exec(text))) into.chapters[titleKey(m[1])] = line.time
  else if ((m = BOOK_DONE.exec(text))) into.books[titleKey(m[1])] = line.time
  else if ((m = ALREADY.exec(text) ?? COLLECTED.exec(text))) into.items[titleKey(m[1])] = line.time
}

/** Every stretch's tally as one, the stretches oldest first. */
export function joinCollectionTallies(stretches: readonly CollectionTally[]): CollectionTally {
  const out = emptyCollectionTally()
  const latest = (into: Record<string, number>, from: Record<string, number>) => {
    for (const [k, t] of Object.entries(from ?? {})) into[k] = Math.max(into[k] ?? 0, t)
  }
  for (const s of stretches) {
    latest(out.items, s.items)
    latest(out.chapters, s.chapters)
    latest(out.books, s.books)
    for (const [k, v] of Object.entries(s.stored ?? {})) if (!out.stored[k] || out.stored[k].at <= v.at) out.stored[k] = v
    for (const [k, times] of Object.entries(s.pages ?? {})) out.pages[k] = [...new Set([...(out.pages[k] ?? []), ...times])].sort((a, b) => a - b)
  }
  return out
}

// ---- What the player keeps ----

/** A slot of a page, as a tick is kept: the page's id and the slot's. */
export const pieceKey = (page: Pick<CollectionPage, 'id'>, piece: Pick<CollectionPiece, 'slot'>): string => `${page.id}:${piece.slot}`

const PIECE_KEY = /^\d{1,6}:\d{1,6}$/

/** Whether a tick's key is one a slot could have. */
export const isPieceKey = (key: unknown): key is string => typeof key === 'string' && PIECE_KEY.test(key)

/** The highest +N a piece can reach (a full +10 bar and a Void Fragment of the Beyond). */
export const MAX_COLLECTION_LEVEL = 11

/** A +N the player set for the copy in a slot, and when: a log line after it says better. */
export interface SetLevel {
  plus: number
  at: number
}

/** Whether a +N is one a piece can have. */
export const isCollectionLevel = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= MAX_COLLECTION_LEVEL

/** Per character: the slots the player says are collected (true) or not (false), whatever the log and the export say, and the +N they set for a copy there. */
export interface CollectionCharacter {
  marks: Record<string, boolean>
  levels: Record<string, SetLevel>
}

export const emptyCollectionCharacter = (): CollectionCharacter => ({ marks: {}, levels: {} })

/** A character's ticks and levels as read from the file: what is not a slot's key, a yes/no or a +N is dropped. */
export function sanitizeCollectionCharacter(v: unknown): CollectionCharacter {
  const marks: Record<string, boolean> = {}
  const levels: Record<string, SetLevel> = {}
  const o = v && typeof v === 'object' ? (v as { marks?: unknown; levels?: unknown }) : {}
  if (o.marks && typeof o.marks === 'object') for (const [k, on] of Object.entries(o.marks)) if (isPieceKey(k) && typeof on === 'boolean') marks[k] = on
  if (o.levels && typeof o.levels === 'object')
    for (const [k, l] of Object.entries(o.levels)) {
      const { plus, at } = (l && typeof l === 'object' ? l : {}) as { plus?: unknown; at?: unknown }
      if (isPieceKey(k) && isCollectionLevel(plus) && typeof at === 'number' && Number.isFinite(at)) levels[k] = { plus, at }
    }
  return { marks, levels }
}

// ---- What is in hand ----

/** Copies of an item held, and where. */
export interface Held {
  count: number
  /** "Bag 3, slot 4", "Bank 2", "Worn (Head)", "Storage", "looted since the export". */
  where: string[]
}

/** The pieces an inventory export holds, by item key: bags, bank, shared bank, depot, worn and Storage; not what is socketed in another item. */
export function heldInExport(inv: Pick<Inventory, 'worn' | 'bags' | 'bank' | 'sharedBank' | 'depot' | 'keyRing'>, wanted: ReadonlySet<string>): Record<string, Held> {
  const out: Record<string, Held> = {}
  const add = (name: string, n: number, where: string) => {
    const k = itemKey(name)
    if (!wanted.has(k) || n <= 0) return
    const h = (out[k] ??= { count: 0, where: [] })
    h.count += n
    if (!h.where.includes(where)) h.where.push(where)
  }
  for (const it of inv.worn) add(it.name, it.count || 1, `Worn (${placeLabel(it.location)})`)
  for (const it of [...inv.bags, ...inv.bank, ...inv.sharedBank]) add(it.name, it.count || 1, placeLabel(it.location))
  for (const it of inv.depot) add(it.name, it.count || 1, 'Depot')
  for (const it of storedEquipment(inv)) add(it.name, 1, 'Storage')
  for (const k of inv.keyRing) if (k.kind !== 'Equipment') add(k.name, 1, `Storage (${k.kind})`)
  return out
}

/** The export's pieces with what the log saw kept on looting since it. */
export function withLooted(held: Record<string, Held>, looted: readonly { name: string; count: number }[], wanted: ReadonlySet<string>): Record<string, Held> {
  const out = { ...held }
  for (const l of looted) {
    const k = itemKey(l.name)
    if (!wanted.has(k) || l.count <= 0) continue
    const h = out[k] ?? { count: 0, where: [] }
    out[k] = { count: h.count + l.count, where: h.where.includes('looted since the export') ? h.where : [...h.where, 'looted since the export'] }
  }
  return out
}

/** Every item key the books take. */
export const collectionKeys = (books: readonly CollectionBook[]): Set<string> =>
  new Set(books.flatMap((b) => b.chapters.flatMap((c) => c.pages.flatMap((p) => p.pieces.map((x) => itemKey(x.name))))))

// ---- The state and the views ----

/** What Goals › Collections is sent for a character. */
export interface CollectionState {
  character: string
  books: CollectionBook[]
  marks: Record<string, boolean>
  /** The +N set by hand per slot. */
  levels: Record<string, SetLevel>
  log: CollectionTally
  /** By item key. */
  held: Record<string, Held>
  /** The inventory export the counts came from; null without one. */
  exported: { file: string; modified: number } | null
  /** The Collections achievements the achievements export has done, by name; null without an export. */
  achievements: { file: string; modified: number; done: string[] } | null
}

export type PieceStatus = 'collected' | 'ready' | 'missing'

/** What says a piece is collected: the player's tick, the log (the item, its page, chapter or book), or its page's, chapter's or book's achievement. */
export type CollectedBy = 'hand' | 'item' | 'stored' | 'page' | 'chapter' | 'book' | 'achievement'

/** Where the +N of a copy in the collections comes from: the log's loot line, the player, or neither (+0). */
export type LevelBy = 'log' | 'hand' | 'assumed'

export interface PieceView {
  key: string
  name: string
  /** Where it is worn: "Head", "Primary / Secondary". */
  worn: string
  status: PieceStatus
  by?: CollectedBy
  /** When the log said so. */
  at?: number
  /** The achievement done that says so, when `by` is 'achievement'. */
  achievement?: string
  /** Whether the player's tick decides it (either way). */
  marked: boolean
  /** For a piece collected: the copy's +N in the collections, and what says so. */
  plus?: number
  plusBy?: LevelBy
  /** Copies held, and where; a copy goes to one slot only, the first that wants it. */
  held: number
  where: string[]
}

export interface PageView {
  id: string
  title: string
  /** The achievement it completes, and whether the achievements export has it done. */
  achievement: string
  achievementDone: boolean
  pieces: PieceView[]
  collected: number
  ready: number
}

export interface ChapterView {
  id: string
  title: string
  /** The achievement it completes, and whether the achievements export has it done. */
  achievement: string
  achievementDone: boolean
  pages: PageView[]
  collected: number
  ready: number
  total: number
}

export interface BookView {
  id: string
  title: string
  /** The achievement it completes, and whether the achievements export has it done. */
  achievement: string
  achievementDone: boolean
  chapters: ChapterView[]
  collected: number
  ready: number
  total: number
}

/** A page title the log said was completed that two pages share, when the log cannot say which. */
export interface Unplaced {
  title: string
  at: number
  /** The chapters whose page of that title is not known to be done. */
  chapters: string[]
}

export interface CollectionViews {
  books: BookView[]
  collected: number
  ready: number
  total: number
  unplaced: Unplaced[]
}

/**
 * Each piece's state. Evidence goes widest first: the log's book or chapter line, then the book's,
 * chapter's or page's achievement, then the log's page line, then an item; the player's tick wins over every one. A page completed by title is placed when its
 * title is its own, or when the log said it as many times as there are pages of that title still open
 * (one whose pieces are all collected already, by their own lines or ticks, had its line too);
 * otherwise it is listed as unplaced for the player to tick. A copy in hand goes to the first open slot
 * that takes it, in book order, so one Claw of the Savage Spirit fills one of the Beastlord's two.
 */
export function collectionViews(s: Pick<CollectionState, 'books' | 'marks' | 'log' | 'held' | 'achievements'> & Partial<Pick<CollectionState, 'levels'>>): CollectionViews {
  const stored = s.log.stored ?? {}
  const done = new Set(s.achievements?.done ?? [])
  const achieved = (name: string) => name !== '' && done.has(name)
  type Place = { book: CollectionBook; chapterTitle: string; page: CollectionPage; by?: CollectedBy; at?: number; achievement?: string }
  const places: Place[] = []
  for (const book of s.books) {
    const bookAt = s.log.books[titleKey(book.title)]
    for (const ch of book.chapters) {
      const chAt = s.log.chapters[titleKey(ch.title)]
      for (const page of ch.pages) {
        const p: Place = { book, chapterTitle: ch.title, page }
        const achievement = [book.achievement, ch.achievement, page.achievement].find(achieved)
        if (bookAt) Object.assign(p, { by: 'book', at: bookAt })
        else if (chAt) Object.assign(p, { by: 'chapter', at: chAt })
        else if (achievement) Object.assign(p, { by: 'achievement', achievement })
        places.push(p)
      }
    }
  }
  // Pages completed by title: placed where the title is unambiguous enough.
  const unplaced: Unplaced[] = []
  const byTitle = new Map<string, Place[]>()
  for (const p of places) byTitle.set(titleKey(p.page.title), [...(byTitle.get(titleKey(p.page.title)) ?? []), p])
  for (const [k, times] of Object.entries(s.log.pages)) {
    const all = byTitle.get(k) ?? []
    if (!all.length || !times.length) continue
    // Known done: by a wider line or the achievement, or every piece collected by its own line or a tick.
    const known = (p: Place) => !!p.by || p.page.pieces.every((x) => s.marks[pieceKey(p.page, x)] ?? !!s.log.items[itemKey(x.name)])
    const open = all.filter((p) => !known(p))
    // Each page already known done printed its own line too (when it was played with the log on).
    const spare = times.length - (all.length - open.length)
    if (!open.length || spare <= 0) continue
    const at = times[times.length - 1]
    if (spare >= open.length) for (const p of open) Object.assign(p, { by: 'page', at })
    else unplaced.push({ title: open[0].page.title, at, chapters: open.map((p) => p.chapterTitle) })
  }
  // Copies in hand, handed out in book order.
  const left = new Map(Object.entries(s.held).map(([k, h]) => [k, h.count]))
  const pageViews = new Map<Place, PageView>()
  for (const p of places) {
    const pieces = p.page.pieces.map((piece): PieceView => {
      const key = pieceKey(p.page, piece)
      const k = itemKey(piece.name)
      const itemAt = s.log.items[k]
      const put = stored[itemKey(baseName(piece.name))]
      const mark = s.marks[key]
      const by: CollectedBy | undefined = mark === true ? 'hand' : mark === false ? undefined : (p.by ?? (itemAt ? 'item' : put ? 'stored' : undefined))
      const at = by === 'item' ? itemAt : by === 'stored' ? put?.at : by && by !== 'hand' ? p.at : undefined
      // The copy's +N: the newer of the log's loot line and the player's own, else +0.
      const set = s.levels?.[key]
      const level: { plus: number; plusBy: LevelBy } | null = !by
        ? null
        : set && (!put || set.at >= put.at)
          ? { plus: set.plus, plusBy: 'hand' }
          : put
            ? { plus: mergeLevel(put.name), plusBy: 'log' }
            : { plus: 0, plusBy: 'assumed' }
      const achievement = by === 'achievement' ? p.achievement : undefined
      const h = s.held[k]
      let status: PieceStatus = by ? 'collected' : 'missing'
      if (!by && (left.get(k) ?? 0) > 0) {
        status = 'ready'
        left.set(k, (left.get(k) ?? 0) - 1)
      }
      return {
        key,
        name: piece.name,
        worn: slotsOfMask(piece.slotMask),
        status,
        ...(by ? { by } : {}),
        ...(at ? { at } : {}),
        ...(achievement ? { achievement } : {}),
        marked: mark !== undefined,
        ...(level ?? {}),
        held: h?.count ?? 0,
        where: h?.where ?? []
      }
    })
    pageViews.set(p, {
      id: p.page.id,
      title: p.page.title,
      achievement: p.page.achievement,
      achievementDone: achieved(p.page.achievement),
      pieces,
      collected: pieces.filter((x) => x.status === 'collected').length,
      ready: pieces.filter((x) => x.status === 'ready').length
    })
  }
  const sum = <T extends { collected: number; ready: number }>(xs: readonly T[], total: (x: T) => number) => ({
    collected: xs.reduce((a, x) => a + x.collected, 0),
    ready: xs.reduce((a, x) => a + x.ready, 0),
    total: xs.reduce((a, x) => a + total(x), 0)
  })
  let i = 0
  const books = s.books.map((book): BookView => {
    const chapters = book.chapters.map((ch): ChapterView => {
      const pages = ch.pages.map(() => pageViews.get(places[i++]) as PageView)
      return {
        id: ch.id,
        title: ch.title,
        achievement: ch.achievement,
        achievementDone: achieved(ch.achievement),
        pages,
        ...sum(pages, (p) => p.pieces.length)
      }
    })
    return { id: book.id, title: book.title, achievement: book.achievement, achievementDone: achieved(book.achievement), chapters, ...sum(chapters, (c) => c.total) }
  })
  return { books, ...sum(books, (b) => b.total), unplaced }
}

/** A copy kept in the collections, as the Gear pages count what is owned: the item's name with its +N. */
export interface CollectionCopy {
  name: string
  /** "Rulers of Kunark › Class Epic Weapons › Monk". */
  place: string
  plusBy: LevelBy
}

/** Every slot collected as a copy in the collections, book order, at its +N ("Deepwater Vambraces +4"). */
export function collectionGear(v: CollectionViews): CollectionCopy[] {
  return v.books.flatMap((b) =>
    b.chapters.flatMap((c) =>
      c.pages.flatMap((p) =>
        p.pieces
          .filter((x) => x.status === 'collected')
          .map((x) => ({
            name: x.plus ? `${baseName(x.name)} +${x.plus}` : baseName(x.name),
            place: `${b.title} › ${c.title} › ${p.title}`,
            plusBy: x.plusBy ?? 'assumed'
          }))
      )
    )
  )
}

/** Where a piece goes: "The Planes of Hate and Fear › Apothic Armor", each place still open, from the views. */
export function openPlacesOf(v: CollectionViews, name: string): string[] {
  const k = itemKey(name)
  return v.books.flatMap((b) =>
    b.chapters.flatMap((c) => c.pages.filter((p) => p.pieces.some((x) => itemKey(x.name) === k && x.status !== 'collected')).map((p) => `${c.title} › ${p.title}`))
  )
}

/**
 * What is said when the character loots a piece a page still wants (the Live page's feed and the alert
 * overlay), or null when every page that takes it has it. `held` is how many were in hand before this copy.
 */
export function lootCue(v: CollectionViews, name: string, heldBefore: number): string | null {
  const open = openPlacesOf(v, name)
  if (!open.length) return null
  const where = open.length > 2 ? `${open.slice(0, 2).join(', ')} and ${open.length - 2} more` : open.join(' and ')
  const more = heldBefore > 0 ? ` You already held ${heldBefore}.` : ''
  return `Collections: ${name} goes on ${where}.${more}`
}

/** What the page's filter keeps: every piece, those in hand to add, or those still to find. */
export type CollectionShow = 'all' | 'ready' | 'missing'

/** The pages with the pieces the filter and the search keep; a page with none is left out, and so is a chapter or book with no page. */
export function filterViews(books: readonly BookView[], show: CollectionShow, text: string): BookView[] {
  const words = text.trim().toLowerCase()
  const keep = (x: PieceView, page: PageView, ch: ChapterView) =>
    (show === 'all' || x.status === show) && (!words || [x.name, page.title, ch.title].some((t) => t.toLowerCase().includes(words)))
  return books.flatMap((b) => {
    const chapters = b.chapters.flatMap((c) => {
      const pages = c.pages.flatMap((p) => {
        const pieces = p.pieces.filter((x) => keep(x, p, c))
        return pieces.length ? [{ ...p, pieces }] : []
      })
      return pages.length ? [{ ...c, pages }] : []
    })
    return chapters.length ? [{ ...b, chapters }] : []
  })
}
