import { describe, expect, it } from 'vitest'
import { withTakpFocus } from '../../src/core/takpFoci'
import type { CatalogItem } from '../../src/core/wikiItem'
import data from '../../src/shared/game/takpFoci.json'

// A focus the wiki's page does not name, filled in from TAKP's item data and marked as TAKP's.

const item = (title: string, focus = ''): CatalogItem => ({
  title,
  statsblock: 'Slot: WRIST<br>',
  icon: 0,
  focus,
  era: 'Kunark',
  zones: [],
  mobs: [],
  quest: false,
  crafted: false
})

describe('withTakpFocus', () => {
  it('fills an item whose page names no focus, and says whose word it is', () => {
    const armband = withTakpFocus(item('Supple Scale Armband'))
    expect(armband.focus).toBe('Extended Range III')
    expect(armband.focusFrom).toBe('takp')
  })

  it("leaves the wiki's focus alone, even where TAKP lists another", () => {
    // Legends changed this robe: TAKP has Reanimation Efficiency I on it.
    const robe = item('Flowing Black Robe', 'Reanimation Efficiency II')
    expect(data.foci['Flowing Black Robe']).not.toBe(robe.focus)
    expect(withTakpFocus(robe)).toBe(robe)
  })

  it('leaves an item TAKP lists no focus for as it is', () => {
    const plain = item('Rusty Dagger')
    expect(withTakpFocus(plain)).toBe(plain)
  })

  it('gives an old item no focus of a later one that shares its name', () => {
    // The Planes of Power's Karana's Tear carries Haste of Druzzil; the wiki's is an old quest earring.
    const tear = item("Karana's Tear")
    expect(withTakpFocus(tear)).toBe(tear)
    expect(Object.values(data.foci).filter((f) => / IV$| of (?:Druzzil|Solusek|Mithaniel|Xegony|Ro|E`ci)$/.test(f))).toEqual([])
  })

  it('matches a name whatever its apostrophe or its merge level', () => {
    const [title, focus] = Object.entries(data.foci).find(([t]) => t.includes('`')) ?? ['', '']
    expect(title).not.toBe('')
    expect(withTakpFocus(item(title.replace(/`/g, "'"))).focus).toBe(focus)
    expect(withTakpFocus(item('Supple Scale Armband +3')).focus).toBe('Extended Range III')
  })
})

describe('takpFoci.json', () => {
  it('names where it was read and a focus for every item', () => {
    expect(data.source).toMatch(/^TAKP AllaClone, https:\/\/allaclone\.takproject\.net\/, read \d{4}-\d\d-\d\d$/)
    const rows = Object.entries(data.foci)
    expect(rows.length).toBeGreaterThan(150)
    for (const [title, focus] of rows) expect(`${title}: ${focus}`).toMatch(/^\S.*: \S/)
  })
})
