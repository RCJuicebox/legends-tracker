import { describe, expect, it } from 'vitest'
import { parseLogLine } from '../../src/core/logLine'
import { PROOF_MS, readMemorized, TrioProof } from '../../src/core/trioProof'
import { at, fixtureBook } from '../helpers'

// The fixture book's classes: Odium and Spirit of the Puma are a shaman's alone, Envenomed Bolt and
// Plague a shaman's or necromancer's, Harm Touch X a shadow knight's ability, Selo's a bard's, Allure an
// enchanter's. Mend is a monk's line.

const book = fixtureBook()

function proof(knows: string[] = []) {
  const p = new TrioProof(
    () => book,
    (s) => knows.includes(s)
  )
  p.setSelf('Kelwyn')
  const feed = (text: string) => {
    for (const raw of text.trim().split('\n')) p.line(parseLogLine(raw.trim())!)
  }
  return { p, feed }
}

/** Shadow knight, monk and shaman, each by something only it has. */
const SK_MNK_SHM = (min: string) => `
  [Thu Sep 24 20:${min}:00 2026] Beginning to memorize Odium...
  [Thu Sep 24 20:${min}:05 2026] You begin casting Harm Touch X.
  [Thu Sep 24 20:${min}:10 2026] You mend your wounds and heal some damage.`

const FIGHT = { start: at('Thu Sep 24 20:30:00 2026'), end: at('Thu Sep 24 20:31:00 2026') }

describe('TrioProof', () => {
  it('proves a trio when each of its classes shows by something only it has', () => {
    const { p, feed } = proof()
    feed(SK_MNK_SHM('10'))
    expect(p.playing(at('Thu Sep 24 20:11:00 2026'))).toMatchObject({ trio: 'SHD/MNK/SHM' })
  })

  it('confirms a fight proven both before and after it', () => {
    const { p, feed } = proof()
    feed(SK_MNK_SHM('20'))
    feed(`[Thu Sep 24 20:30:30 2026] You begin casting Odium X.`)
    feed(SK_MNK_SHM('40'))
    expect(p.judge(FIGHT.start, FIGHT.end)).toEqual({ state: 'confirmed', trio: 'SHD/MNK/SHM' })
  })

  it('leaves a fight out when only one side proves it: a switch to a trio sharing what was used could hide there', () => {
    const { p, feed } = proof(['Odium'])
    feed(SK_MNK_SHM('20'))
    // After the fight, only a shaman's spells: PAL/MNK/SHM fits as well as SHD/MNK/SHM.
    feed(`
      [Thu Sep 24 20:30:30 2026] You begin casting Odium X.
      [Thu Sep 24 20:40:00 2026] You begin casting Spirit of the Puma X.`)
    expect(p.judge(FIGHT.start, FIGHT.end)).toEqual({ state: 'unproven' })
  })

  it('says a fight near a switch is contradicted: signs no single trio fits', () => {
    const { p, feed } = proof()
    feed(SK_MNK_SHM('20'))
    feed(`[Thu Sep 24 20:35:00 2026] Beginning to memorize Allure...`)
    expect(p.judge(FIGHT.start, FIGHT.end)).toEqual({ state: 'contradicted' })
    expect(p.playing(at('Thu Sep 24 20:36:00 2026'))).toMatchObject({ trio: '', fitting: 0 })
  })

  it("takes no word from a cast of a spell never memorized (an item's click), but an ability's always", () => {
    const { p, feed } = proof()
    feed(SK_MNK_SHM('20'))
    feed(`[Thu Sep 24 20:25:00 2026] You begin singing Selo's Accelerating Chorus.`)
    expect(p.playing(at('Thu Sep 24 20:26:00 2026'))).toMatchObject({ trio: 'SHD/MNK/SHM' })
    // Memorized somewhere in the logs: then the cast is a bard's.
    const known = proof(["Selo's Accelerating Chorus"])
    known.feed(SK_MNK_SHM('20'))
    known.feed(`[Thu Sep 24 20:25:00 2026] You begin singing Selo's Accelerating Chorus.`)
    expect(known.p.playing(at('Thu Sep 24 20:26:00 2026'))).toMatchObject({ trio: '', fitting: 0 })
  })

  it('takes your own /who as proof of its trio, and nobody else’s', () => {
    const { p, feed } = proof()
    feed(`[Thu Sep 24 20:10:00 2026] [50 SHD/MNK/SHM] Dorran (Iksar) <Guild> ZONE: Kedge Keep (kedge)`)
    expect(p.playing(at('Thu Sep 24 20:11:00 2026')).trio).toBe('')
    feed(`[Thu Sep 24 20:10:30 2026] [50 SHD/MNK/SHM] Kelwyn (Iksar) <Guild> ZONE: Kedge Keep (kedge)`)
    expect(p.playing(at('Thu Sep 24 20:11:00 2026')).trio).toBe('SHD/MNK/SHM')
  })

  it('says what fits while not proven, and forgets signs older than the proof needs', () => {
    const { p, feed } = proof(['Odium'])
    feed(`[Thu Sep 24 20:10:00 2026] You begin casting Odium X.`)
    expect(p.playing(at('Thu Sep 24 20:11:00 2026'))).toMatchObject({ trio: '', fitting: 105, sure: 'SHM' })
    expect(p.playing(at('Thu Sep 24 20:10:00 2026') + PROOF_MS + 1000)).toMatchObject({ lastSignAt: 0 })
  })

  it("takes Reave as a shadow knight's and Cleave as a warrior's", () => {
    const { p, feed } = proof()
    feed(`
      [Thu Sep 24 20:10:00 2026] Beginning to memorize Odium...
      [Thu Sep 24 20:10:05 2026] You reave a skeletal patrol for 120 points of damage.
      [Thu Sep 24 20:10:06 2026] You cleave a skeletal patrol for 96 points of damage.`)
    expect(p.playing(at('Thu Sep 24 20:11:00 2026')).trio).toBe('WAR/SHD/SHM')
  })

  it("takes Smite as a paladin's", () => {
    const { p, feed } = proof()
    feed(`
      [Thu Sep 24 20:10:00 2026] Beginning to memorize Odium...
      [Thu Sep 24 20:10:05 2026] You smite a fire giant warrior for 88 points of damage.
      [Thu Sep 24 20:10:10 2026] You mend your wounds and heal some damage.`)
    expect(p.playing(at('Thu Sep 24 20:11:00 2026')).trio).toBe('PAL/MNK/SHM')
  })

  it('reads the spells a stretch of log memorized', () => {
    const into: string[] = []
    for (const t of ['Beginning to memorize Odium...', 'Beginning to memorize Odium...', 'You begin casting Odium X.'])
      readMemorized(parseLogLine(`[Thu Sep 24 20:10:00 2026] ${t}`)!, into)
    expect(into).toEqual(['Odium'])
  })
})
