import { describe, expect, it } from 'vitest'
import { COLLECTION_ITEMS, parseCollections } from '../../src/core/collections'

// Rows as the 2026-12-01 client ships them (Resources/Collection*.txt, CRLF).
const files = {
  books: '#ID^TITLE^ACHIEVEMENT_ID^FEATURE_ID^\r\n1^EverQuest^^2158259^\r\n2^Rulers of Kunark^^2158260^\r\n',
  chapters: '#ID^BOOK_ID^TITLE^ART_INDEX^ACHIEVEMENT_ID^\r\n1^1^The Planes of Hate and Fear^1^20001001^\r\n5^2^Class Epic Weapons^0^20001005^\r\n',
  pages: '#ID^CHAPTER_ID^TITLE^ART_INDEX^ACHIEVEMENT_ID^\r\n2^1^Apothic Armor^0^^\r\n55^5^Monk^12^^\r\n64^5^Beastlord^6^^\r\n',
  itemPages: '#ID^COLLECTION_ITEM_SLOT_ID^COLLECTION_PAGE_ID^LAYOUT_INDEX^ACHIEVEMENT_ID^\r\n1^0^2^0^^\r\n2^164^55^0^^\r\n3^300^64^0^^\r\n4^301^64^1^^\r\n',
  items:
    "#SLOT_ID^ITEM_ID^SOURCE_GEOMETRY_ID^ITEM_NAME^SLOT_MASK^\r\n0^1239^76^Apothic Crown^4^\r\n164^27715^^Wu's Fist of Mastery^24576^\r\n300^1^^Claw of the Savage Spirit^8192^\r\n301^1^^Claw of the Savage Spirit^8192^\r\n9^2^^Loose Item^4^\r\n"
}

describe('parseCollections', () => {
  it('names each item by key with its book, chapter and page', () => {
    const places = parseCollections(files)
    expect(places.get('apothic crown')).toEqual(['EverQuest › The Planes of Hate and Fear › Apothic Armor'])
    expect(places.get('wus fist of mastery')).toEqual(['Rulers of Kunark › Class Epic Weapons › Monk'])
  })

  it('an item in two slots of one page is one place; an item on no page still counts', () => {
    const places = parseCollections(files)
    expect(places.get('claw of the savage spirit')).toEqual(['Rulers of Kunark › Class Epic Weapons › Beastlord'])
    expect(places.get('loose item')).toEqual(['Collections'])
  })

  it('reads nothing from missing files', () => expect(COLLECTION_ITEMS.parse(['', '', '', '', '']).size).toBe(0))
})
