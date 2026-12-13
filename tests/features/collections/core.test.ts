import { describe, expect, it } from 'vitest'
import { COLLECTION_BOOKS, parseCollectionBooks, slotsOfMask } from '../../../src/core/collections'
import {
  collectionGear,
  collectionViews,
  emptyCollectionTally,
  filterViews,
  heldInExport,
  isPieceKey,
  joinCollectionTallies,
  lootCue,
  noteStorage,
  readCollectionLine,
  sanitizeCollectionCharacter,
  withLooted,
  type CollectionState,
  type CollectionTally
} from '../../../src/features/collections/core'

// Rows as the 2026-12-01 client ships them (Resources/Collection*.txt, CRLF): two pages called Monk, one
// in each book, and the Beastlord's page taking two of one item.
const files = {
  books: '#ID^TITLE^ACHIEVEMENT_ID^FEATURE_ID^\r\n1^EverQuest^^2158259^\r\n2^Rulers of Kunark^^2158260^\r\n3^Empty Book^^^\r\n',
  chapters:
    '#ID^BOOK_ID^TITLE^ART_INDEX^ACHIEVEMENT_ID^\r\n1^1^The Planes of Hate and Fear^1^20001001^\r\n2^1^The Plane of Sky^2^20001002^\r\n5^2^Class Epic Weapons^0^20001005^\r\n',
  pages: '#ID^CHAPTER_ID^TITLE^ART_INDEX^ACHIEVEMENT_ID^\r\n2^1^Apothic Armor^0^^\r\n25^2^Monk^0^^\r\n55^5^Monk^12^^\r\n64^5^Beastlord^6^^\r\n99^5^No Slots^0^^\r\n',
  itemPages:
    '#ID^COLLECTION_ITEM_SLOT_ID^COLLECTION_PAGE_ID^LAYOUT_INDEX^ACHIEVEMENT_ID^\r\n1^1^2^1^^\r\n2^0^2^0^^\r\n3^50^25^0^^\r\n4^164^55^0^^\r\n5^300^64^0^^\r\n6^301^64^1^^\r\n',
  items:
    "#SLOT_ID^ITEM_ID^SOURCE_GEOMETRY_ID^ITEM_NAME^SLOT_MASK^\r\n0^1239^76^Apothic Crown^4^\r\n1^1240^72^Apothic Robe^131072^\r\n50^5^^Celestial Fists^8192^\r\n164^27715^^Wu's Fist of Mastery^24576^\r\n300^1^^Claw of the Savage Spirit^8192^\r\n301^1^^Claw of the Savage Spirit^8192^\r\n"
}
const books = parseCollectionBooks(files)

// The 2026-12-08 patch gave books and pages their own achievements, named in AchievementsClient.txt (a
// page's need not be its title: the epic page Monk is "Collections: Monk Epic").
const patched = {
  ...files,
  books: '#ID^TITLE^ACHIEVEMENT_ID^FEATURE_ID^\r\n1^EverQuest^20001006^2158259^\r\n2^Rulers of Kunark^20001007^2158260^\r\n',
  pages: '#ID^CHAPTER_ID^TITLE^ART_INDEX^ACHIEVEMENT_ID^\r\n2^1^Apothic Armor^0^20001102^\r\n25^2^Monk^0^^\r\n55^5^Monk^12^20001155^\r\n64^5^Beastlord^6^20001164^\r\n',
  achievements: [
    '20001001^Collections: The Planes of Hate and Fear^Complete every page of The Planes of Hate and Fear in the EverQuest Collections book.^0^25^0^0^',
    '20001002^Collections: The Plane of Sky^…^0^25^0^0^',
    '20001005^Collections: Class Epic Weapons^…^0^25^0^0^',
    '20001006^Collections: EverQuest^Complete every chapter of the EverQuest Collections book.^0^50^0^0^',
    '20001007^Collections: Rulers of Kunark^…^0^50^0^0^',
    '20001102^Collections: Apothic Armor^Collect every piece of Apothic Armor in the EverQuest Collections book.^0^10^0^0^',
    '20001155^Collections: Monk Epic^Collect the Monk epic weapon in the Rulers of Kunark Collections book.^0^10^0^0^',
    '20001164^Collections: Beastlord Epic^…^0^10^0^0^'
  ].join('\r\n')
}
const patchedBooks = parseCollectionBooks(patched)
const at = (h: number) => Date.UTC(2026, 11, 7, h)

const state = (over: Partial<CollectionState> = {}): CollectionState => ({
  character: 'Kelwyn_neriak',
  books,
  marks: {},
  levels: {},
  storage: {},
  log: emptyCollectionTally(),
  held: {},
  exported: null,
  achievements: null,
  ...over
})
const piece = (v: ReturnType<typeof collectionViews>, name: string, page?: string) =>
  v.books.flatMap((b) => b.chapters.flatMap((c) => c.pages.filter((p) => !page || p.id === page).flatMap((p) => p.pieces))).filter((x) => x.name === name)

describe('the Collections books', () => {
  it('reads books, chapters and pages in order, each page’s pieces as it lays them out', () => {
    expect(books.map((b) => b.title)).toEqual(['EverQuest', 'Rulers of Kunark'])
    expect(books[0].chapters.map((c) => [c.title, c.achievement])).toEqual([
      ['The Planes of Hate and Fear', 'Collections: The Planes of Hate and Fear'],
      ['The Plane of Sky', 'Collections: The Plane of Sky']
    ])
    expect(books[0].chapters[0].pages[0].pieces.map((x) => x.name)).toEqual(['Apothic Crown', 'Apothic Robe'])
    expect(books[1].chapters[0].pages.map((p) => p.title)).toEqual(['Monk', 'Beastlord'])
  })

  it('names the slot a mask is worn in', () => {
    expect(slotsOfMask(4)).toBe('Head')
    expect(slotsOfMask(24576)).toBe('Primary / Secondary')
    expect(slotsOfMask(512 | 1024)).toBe('Wrist')
    expect(slotsOfMask(0)).toBe('')
  })

  it('names each book’s, chapter’s and page’s achievement as the client’s achievement list does', () => {
    expect(patchedBooks.map((b) => b.achievement)).toEqual(['Collections: EverQuest', 'Collections: Rulers of Kunark'])
    expect(patchedBooks[0].chapters[0].pages[0].achievement).toBe('Collections: Apothic Armor')
    expect(patchedBooks[0].chapters[1].pages[0].achievement).toBe('')
    expect(patchedBooks[1].chapters[0].pages.map((p) => p.achievement)).toEqual(['Collections: Monk Epic', 'Collections: Beastlord Epic'])
    // Without the list a chapter and a book still get the game's own naming; a page, whose name may differ, gets none.
    const bare = parseCollectionBooks({ ...patched, achievements: '' })
    expect(bare.map((b) => b.achievement)).toEqual(['Collections: EverQuest', 'Collections: Rulers of Kunark'])
    expect(bare[1].chapters[0].achievement).toBe('Collections: Class Epic Weapons')
    expect(bare[1].chapters[0].pages[0].achievement).toBe('')
    // The 2026-12-01 files: no book or page achievements.
    expect(books.map((b) => b.achievement)).toEqual(['', ''])
    expect(books[0].chapters[0].pages[0].achievement).toBe('')
  })

  it('reads nothing from missing files', () => expect(COLLECTION_BOOKS.parse(['', '', '', '', '', ''])).toEqual([]))
})

describe('the log’s Collections lines', () => {
  const read = (lines: [number, string][]): CollectionTally => {
    const t = emptyCollectionTally()
    for (const [time, text] of lines) readCollectionLine({ time, text } as never, t)
    return t
  }

  it('counts pages, chapters, books and items by title', () => {
    const t = read([
      [at(1), 'You have completed the collection page Apothic Armor.'],
      [at(2), 'You have completed the collection page Monk.'],
      [at(3), 'You have completed the collection page Monk.'],
      [at(4), 'You have completed the collection chapter The Plane of Sky.'],
      [at(5), 'You have completed the collection book EverQuest.'],
      [at(6), "You have already finished collecting Wu's Fist of Mastery."],
      [at(7), 'You have collected Apothic Robe!'],
      [at(8), 'You have looted a Rusty Dagger.']
    ])
    expect(t.pages).toEqual({ 'apothic armor': [at(1)], monk: [at(2), at(3)] })
    expect(t.chapters).toEqual({ 'the plane of sky': at(4) })
    expect(t.books).toEqual({ everquest: at(5) })
    expect(t.items).toEqual({ 'wus fist of mastery': at(6), 'apothic robe': at(7) })
  })

  it('reads the pieces auto-loot put straight into the collections, and their +N there', () => {
    const t = read([
      [at(1), 'You looted an Apothic Crown +2 from Reward Chest and stored it in your collections'],
      [at(2), "You looted an Apothic Crown +4 from a spite golem's corpse and merged it in your collections to create an Apothic Crown +5"],
      [at(3), "You looted a Celestial Fists from Hangnail's corpse and stored it in your collections"],
      // Kept in the bags, or a groupmate's: not in the collections.
      [at(4), "--You have looted an Apothic Robe from a spite golem's corpse.--"],
      [at(5), 'You looted an Apothic Robe +1 from Reward Chest to create an Apothic Robe +3']
    ])
    expect(t.stored).toEqual({ 'apothic crown': { name: 'Apothic Crown +5', at: at(2) }, 'celestial fists': { name: 'Celestial Fists', at: at(3) } })
    // An older stretch does not undo a newer one's.
    const older = read([[at(0), 'You looted an Apothic Crown from Reward Chest and stored it in your collections']])
    expect(joinCollectionTallies([older, t]).stored['apothic crown']).toEqual({ name: 'Apothic Crown +5', at: at(2) })
    expect(joinCollectionTallies([t, older]).stored['apothic crown']).toEqual({ name: 'Apothic Crown +5', at: at(2) })
  })

  it('joins stretches, the latest time for each and every page time once', () => {
    const a = read([[at(1), 'You have completed the collection page Monk.']])
    const b = read([
      [at(1), 'You have completed the collection page Monk.'],
      [at(2), 'You have completed the collection page Monk.']
    ])
    expect(joinCollectionTallies([a, b]).pages).toEqual({ monk: [at(1), at(2)] })
  })
})

describe('the views', () => {
  it('marks pieces collected from the book, chapter, achievement, page and item, widest first', () => {
    let v = collectionViews(state({ log: { ...emptyCollectionTally(), books: { 'rulers of kunark': at(1) } } }))
    expect(piece(v, "Wu's Fist of Mastery")[0]).toMatchObject({ status: 'collected', by: 'book', at: at(1) })
    v = collectionViews(state({ achievements: { file: 'x', modified: 0, done: ['Collections: The Planes of Hate and Fear'] } }))
    expect(piece(v, 'Apothic Crown')[0]).toMatchObject({ status: 'collected', by: 'achievement' })
    expect(v.books[0].chapters[0].achievementDone).toBe(true)
    v = collectionViews(state({ log: { ...emptyCollectionTally(), pages: { 'apothic armor': [at(2)] }, items: { 'celestial fists': at(3) } } }))
    expect(piece(v, 'Apothic Robe')[0]).toMatchObject({ status: 'collected', by: 'page', at: at(2) })
    expect(piece(v, 'Celestial Fists')[0]).toMatchObject({ status: 'collected', by: 'item', at: at(3) })
    expect(v.collected).toBe(3)
    expect(v.total).toBe(6)
  })

  it('marks a page collected by its own achievement, and every page of a book by the book’s', () => {
    const done = (names: string[]) => ({ file: 'x', modified: 0, done: names })
    let v = collectionViews(state({ books: patchedBooks, achievements: done(['Collections: Monk Epic']) }))
    expect(piece(v, "Wu's Fist of Mastery")[0]).toMatchObject({ status: 'collected', by: 'achievement', achievement: 'Collections: Monk Epic' })
    expect(piece(v, 'Claw of the Savage Spirit').map((x) => x.status)).toEqual(['missing', 'missing'])
    expect(v.books[1].chapters[0].pages[0]).toMatchObject({ achievement: 'Collections: Monk Epic', achievementDone: true })
    expect(v.books[1].chapters[0].achievementDone).toBe(false)
    // The page known done by its achievement printed its own Monk line: one line is its, and a second the Sky's.
    v = collectionViews(state({ books: patchedBooks, achievements: done(['Collections: Monk Epic']), log: { ...emptyCollectionTally(), pages: { monk: [at(2)] } } }))
    expect(piece(v, 'Celestial Fists')[0].status).toBe('missing')
    expect(v.unplaced).toEqual([])
    v = collectionViews(state({ books: patchedBooks, achievements: done(['Collections: Monk Epic']), log: { ...emptyCollectionTally(), pages: { monk: [at(1), at(2)] } } }))
    expect(piece(v, 'Celestial Fists')[0]).toMatchObject({ status: 'collected', by: 'page', at: at(2) })
    // A book's achievement: every piece in it, named by the book's; a log line still wins, with its date.
    v = collectionViews(state({ books: patchedBooks, achievements: done(['Collections: Rulers of Kunark', 'Collections: Monk Epic']) }))
    expect(piece(v, 'Claw of the Savage Spirit')[0]).toMatchObject({ by: 'achievement', achievement: 'Collections: Rulers of Kunark' })
    expect(v.books[1]).toMatchObject({ achievementDone: true, collected: 3 })
    expect(v.books[0].achievementDone).toBe(false)
    v = collectionViews(
      state({ books: patchedBooks, achievements: done(['Collections: Apothic Armor']), log: { ...emptyCollectionTally(), chapters: { 'the planes of hate and fear': at(4) } } })
    )
    expect(piece(v, 'Apothic Crown')[0]).toMatchObject({ by: 'chapter', at: at(4) })
    expect(piece(v, 'Apothic Crown')[0].achievement).toBeUndefined()
  })

  it('places a shared page title only when it is said as often as such pages are open', () => {
    let v = collectionViews(state({ log: { ...emptyCollectionTally(), pages: { monk: [at(2)] } } }))
    expect(piece(v, 'Celestial Fists')[0].status).toBe('missing')
    expect(v.unplaced).toEqual([{ title: 'Monk', at: at(2), chapters: ['The Plane of Sky', 'Class Epic Weapons'] }])
    // The Sky chapter is done by its achievement: the one Monk line is the Kunark one's.
    v = collectionViews(
      state({ log: { ...emptyCollectionTally(), pages: { monk: [at(1), at(2)] } }, achievements: { file: 'x', modified: 0, done: ['Collections: The Plane of Sky'] } })
    )
    expect(piece(v, "Wu's Fist of Mastery")[0]).toMatchObject({ status: 'collected', by: 'page' })
    expect(v.unplaced).toEqual([])
    v = collectionViews(state({ log: { ...emptyCollectionTally(), pages: { monk: [at(1), at(2)] } } }))
    expect(piece(v, "Wu's Fist of Mastery")[0].status).toBe('collected')
    expect(piece(v, 'Celestial Fists')[0].status).toBe('collected')
  })

  it('counts a page whose pieces are all collected by their own lines as known when placing its title', () => {
    // The Kunark Monk page's one piece was said collected: the one Monk line is its own, and the Sky's stays open.
    const v = collectionViews(state({ log: { ...emptyCollectionTally(), pages: { monk: [at(2)] }, items: { 'wus fist of mastery': at(1) } } }))
    expect(piece(v, 'Celestial Fists')[0].status).toBe('missing')
    expect(v.unplaced).toEqual([])
    // Ticked done by hand does the same; and two lines with one known leave the other for the Sky's page.
    const w = collectionViews(state({ marks: { '55:164': true }, log: { ...emptyCollectionTally(), pages: { monk: [at(2), at(3)] } } }))
    expect(piece(w, 'Celestial Fists')[0]).toMatchObject({ status: 'collected', by: 'page' })
  })

  it('lets the player’s tick win either way', () => {
    const v = collectionViews(state({ marks: { '2:0': true, '64:300': false }, log: { ...emptyCollectionTally(), items: { 'claw of the savage spirit': at(1) } } }))
    expect(piece(v, 'Apothic Crown')[0]).toMatchObject({ status: 'collected', by: 'hand', marked: true })
    expect(piece(v, 'Claw of the Savage Spirit').map((x) => [x.status, x.marked])).toEqual([
      ['missing', true],
      ['collected', false]
    ])
  })

  it('gives each copy in hand to one open slot', () => {
    const held = { 'claw of the savage spirit': { count: 1, where: ['Bag 1, slot 2'] } }
    let v = collectionViews(state({ held }))
    expect(piece(v, 'Claw of the Savage Spirit').map((x) => x.status)).toEqual(['ready', 'missing'])
    expect(piece(v, 'Claw of the Savage Spirit')[1].held).toBe(1)
    expect(v.ready).toBe(1)
    v = collectionViews(state({ held, marks: { '64:300': true } }))
    expect(piece(v, 'Claw of the Savage Spirit').map((x) => x.status)).toEqual(['collected', 'ready'])
  })

  it('says where a looted piece goes, or nothing once every page has it', () => {
    const v = collectionViews(state())
    expect(lootCue(v, 'Claw of the Savage Spirit', 0)).toBe('Collections: Claw of the Savage Spirit goes on Class Epic Weapons › Beastlord.')
    expect(lootCue(v, 'Apothic Crown', 2)).toBe('Collections: Apothic Crown goes on The Planes of Hate and Fear › Apothic Armor. You already held 2.')
    expect(lootCue(collectionViews(state({ marks: { '2:0': true } })), 'Apothic Crown', 0)).toBeNull()
    expect(lootCue(v, 'Rusty Dagger', 0)).toBeNull()
  })

  it('filters to the pieces in hand, those to find, or a search', () => {
    const v = collectionViews(state({ held: { 'apothic robe': { count: 1, where: ['Bank 2'] } } }))
    const names = (bs: ReturnType<typeof filterViews>) => bs.flatMap((b) => b.chapters.flatMap((c) => c.pages.flatMap((p) => p.pieces.map((x) => x.name))))
    expect(names(filterViews(v.books, 'ready', ''))).toEqual(['Apothic Robe'])
    expect(names(filterViews(v.books, 'missing', 'monk'))).toEqual(['Celestial Fists', "Wu's Fist of Mastery"])
    expect(filterViews(v.books, 'ready', 'claw')).toEqual([])
  })
})

describe('what is in the collections', () => {
  const log = { ...emptyCollectionTally(), stored: { 'apothic crown': { name: 'Apothic Crown +5', at: at(2) } } }

  it('counts a piece auto-loot put in as collected, at the +N the log gave it', () => {
    const v = collectionViews(state({ log }))
    expect(piece(v, 'Apothic Crown')[0]).toMatchObject({ status: 'collected', by: 'stored', at: at(2), plus: 5, plusBy: 'log' })
    expect(piece(v, 'Apothic Robe')[0]).toMatchObject({ status: 'missing' })
    expect(piece(v, 'Apothic Robe')[0].plus).toBeUndefined()
  })

  it('takes the newer of the log’s +N and the player’s, and +0 when neither says', () => {
    const marks = { '2:1': true }
    expect(piece(collectionViews(state({ log, marks, levels: { '2:0': { plus: 7, at: at(3) } } })), 'Apothic Crown')[0]).toMatchObject({ plus: 7, plusBy: 'hand' })
    expect(piece(collectionViews(state({ log, marks, levels: { '2:0': { plus: 7, at: at(1) } } })), 'Apothic Crown')[0]).toMatchObject({ plus: 5, plusBy: 'log' })
    expect(piece(collectionViews(state({ log, marks })), 'Apothic Robe')[0]).toMatchObject({ plus: 0, plusBy: 'assumed' })
    expect(piece(collectionViews(state({ log, marks, levels: { '2:1': { plus: 3, at: 1 } } })), 'Apothic Robe')[0]).toMatchObject({ plus: 3, plusBy: 'hand' })
    // Unticked by the player: not in the collections, whatever the log says.
    expect(piece(collectionViews(state({ log, marks: { '2:0': false } })), 'Apothic Crown')[0]).toMatchObject({ status: 'missing' })
  })

  it('lists every piece collected as a copy at its +N, for the Gear pages', () => {
    const v = collectionViews(state({ log, marks: { '2:1': true, '64:300': true, '64:301': true }, levels: { '64:301': { plus: 2, at: 1 } } }))
    expect(collectionGear(v)).toEqual([
      { name: 'Apothic Crown +5', place: 'EverQuest › The Planes of Hate and Fear › Apothic Armor', plusBy: 'log' },
      { name: 'Apothic Robe', place: 'EverQuest › The Planes of Hate and Fear › Apothic Armor', plusBy: 'assumed' },
      { name: 'Claw of the Savage Spirit', place: 'Rulers of Kunark › Class Epic Weapons › Beastlord', plusBy: 'assumed' },
      { name: 'Claw of the Savage Spirit +2', place: 'Rulers of Kunark › Class Epic Weapons › Beastlord', plusBy: 'hand' }
    ])
  })
})

describe('what is in hand', () => {
  const inv = {
    worn: [{ location: 'Primary', name: "Wu's Fist of Mastery +7", id: 1, count: 1, augs: [] }],
    bags: [{ location: 'General 3-Slot4', name: 'Apothic Crown', id: 1, count: 1, augs: [] }],
    bank: [{ location: 'Bank2', name: 'Apothic Crown', id: 1, count: 1, augs: [] }],
    sharedBank: [],
    depot: [],
    keyRing: [{ kind: 'Equipment', name: 'Claw of the Savage Spirit', id: 1 }]
  }
  const wanted = new Set(['apothic crown', 'wus fist of mastery', 'claw of the savage spirit'])

  it('counts the export’s pieces, merged ones too, and where each is', () => {
    expect(heldInExport(inv, wanted)).toEqual({
      'wus fist of mastery': { count: 1, where: ['Worn (Primary)'] },
      'apothic crown': { count: 2, where: ['Bag 3, slot 4', 'Bank 2'] }
    })
  })

  it('adds what was looted since the export', () => {
    const held = withLooted(
      heldInExport(inv, wanted),
      [
        { name: 'Claw of the Savage Spirit', count: 1 },
        { name: 'Rusty Dagger', count: 1 }
      ],
      wanted
    )
    expect(held['claw of the savage spirit']).toEqual({ count: 1, where: ['looted since the export'] })
    expect(held['rusty dagger']).toBeUndefined()
  })
})

describe('what the player keeps', () => {
  it('keeps slot keys and yes or no alone', () => {
    expect(sanitizeCollectionCharacter({ marks: { '2:0': true, '64:300': false, '../x': true, '2:1': 'yes' } })).toEqual({
      marks: { '2:0': true, '64:300': false },
      levels: {},
      storage: {}
    })
    expect(sanitizeCollectionCharacter(null)).toEqual({ marks: {}, levels: {}, storage: {} })
    // A +N from 0 to 11, with when it was set.
    expect(
      sanitizeCollectionCharacter({
        levels: { '2:0': { plus: 4, at: 5 }, '2:1': { plus: 12, at: 5 }, '64:300': { plus: 2 }, x: { plus: 1, at: 1 }, '55:164': { plus: 1.5, at: 1 } }
      })
    ).toEqual({ marks: {}, levels: { '2:0': { plus: 4, at: 5 } }, storage: {} })
    // Storage copies under their own item's key.
    expect(
      sanitizeCollectionCharacter({
        storage: {
          'apothic crown': { copies: [{ name: 'Apothic Crown +3', inStorage: false }, { name: 'Apothic Robe', inStorage: true }, { name: 'Apothic Crown' }], elsewhere: 1, at: 9 },
          'Apothic Robe': { copies: [{ name: 'Apothic Robe', inStorage: true }], elsewhere: 0, at: 9 },
          'claw of the savage spirit': { copies: [], elsewhere: 0, at: 9 }
        }
      }).storage
    ).toEqual({ 'apothic crown': { copies: [{ name: 'Apothic Crown +3', inStorage: false }], elsewhere: 1, at: 9 } })
    expect(isPieceKey('2:0')).toBe(true)
    expect(isPieceKey('2')).toBe(false)
  })
})

describe('what sits in Storage', () => {
  const wanted = new Set(['apothic crown', 'apothic robe', 'claw of the savage spirit'])
  const inv = (stored: string[], bags: string[] = []) => ({
    worn: [],
    bags: bags.map((name, i) => ({ location: `General 1-Slot${i + 1}`, name, id: 1, count: 1, augs: [] })),
    bank: [],
    sharedBank: [],
    depot: [],
    keyRing: [...stored.map((name) => ({ kind: 'Equipment', name, id: 1 })), { kind: 'Activated', name: 'Apothic Robe', id: 2 }]
  })

  it('keeps each export’s Storage pieces, and takes one gone from Storage as added', () => {
    const first = noteStorage({}, inv(['Apothic Crown +4', 'Claw of the Savage Spirit', 'Rusty Dagger']), wanted, at(1))!
    expect(first).toEqual({
      'apothic crown': { copies: [{ name: 'Apothic Crown +4', inStorage: true }], elsewhere: 0, at: at(1) },
      'claw of the savage spirit': { copies: [{ name: 'Claw of the Savage Spirit', inStorage: true }], elsewhere: 0, at: at(1) }
    })
    // The same export again, or an older one: nothing changes.
    expect(noteStorage(first, inv([]), wanted, at(1))).toBeNull()
    // Added to the collections: gone from Storage, and not in the bags either.
    const second = noteStorage(first, inv(['Claw of the Savage Spirit']), wanted, at(2))!
    expect(second['apothic crown']).toEqual({ copies: [{ name: 'Apothic Crown +4', inStorage: false }], elsewhere: 0, at: at(2) })
    expect(second['claw of the savage spirit'].copies).toEqual([{ name: 'Claw of the Savage Spirit', inStorage: true }])
    // Taken out to the bags instead: not added, forgotten.
    expect(noteStorage(first, inv([], ['Claw of the Savage Spirit']), wanted, at(2))!['claw of the savage spirit']).toBeUndefined()
    // A second claw put in Storage later: both kept, the gone crown still added.
    const third = noteStorage(second, inv(['Claw of the Savage Spirit', 'Claw of the Savage Spirit']), wanted, at(3))!
    expect(third['claw of the savage spirit'].copies).toHaveLength(2)
    expect(third['apothic crown'].copies).toEqual([{ name: 'Apothic Crown +4', inStorage: false }])
  })

  it('counts a Storage copy as collected, in book order, and leaves one still there to the export’s gear', () => {
    const storage = noteStorage(noteStorage({}, inv(['Apothic Crown +4', 'Claw of the Savage Spirit']), wanted, at(1))!, inv(['Claw of the Savage Spirit']), wanted, at(2))!
    const v = collectionViews(state({ storage }))
    expect(piece(v, 'Apothic Crown')[0]).toMatchObject({ status: 'collected', by: 'storage', at: at(2), plus: 4, plusBy: 'storage' })
    expect(piece(v, 'Apothic Crown')[0].inStorage).toBeUndefined()
    // One claw, two slots: the first takes it, the second is still to find (not in hand: it is collected).
    expect(piece(v, 'Claw of the Savage Spirit').map((x) => [x.status, x.inStorage])).toEqual([
      ['collected', true],
      ['missing', undefined]
    ])
    // Gear: the crown gone in is a copy in the collections; the claw still in Storage is the export's.
    expect(collectionGear(v).map((c) => c.name)).toEqual(['Apothic Crown +4'])
    // Another say first: the copy goes to the next open slot; the player's untick keeps it out.
    expect(piece(collectionViews(state({ storage, marks: { '64:300': true } })), 'Claw of the Savage Spirit').map((x) => x.by)).toEqual(['hand', 'storage'])
    expect(piece(collectionViews(state({ storage, marks: { '2:0': false } })), 'Apothic Crown')[0].status).toBe('missing')
    // A +N set by hand later wins.
    expect(piece(collectionViews(state({ storage, levels: { '2:0': { plus: 6, at: at(3) } } })), 'Apothic Crown')[0]).toMatchObject({ plus: 6, plusBy: 'hand' })
  })
})
