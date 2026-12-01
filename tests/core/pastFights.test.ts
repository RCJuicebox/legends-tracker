import { describe, expect, it } from 'vitest'
import { parseLogLine } from '../../src/core/logLine'
import { PastFights } from '../../src/core/pastFights'
import { fixtureBook } from '../helpers'

// A finished log read for Best DPS: the same meter and trio proof as live play. The fixture book's
// Odium is a shaman's, Harm Touch X a shadow knight's ability; Mend is a monk's line.

const book = fixtureBook()
const meter = { fightGapSec: 10, newSessionOnZone: true }

/** Proof of SHD/MNK/SHM at minute `m`. */
const signs = (m: string) => `
  [Thu Sep 24 20:${m}:00 2026] Beginning to memorize Odium...
  [Thu Sep 24 20:${m}:05 2026] You begin casting Harm Touch X.
  [Thu Sep 24 20:${m}:10 2026] You mend your wounds and heal some damage.`

/** A 30-second fight of yours from minute `m`: a punch every 5 seconds (under the 10 s that ends a fight), 7000 in all. */
const fight = (m: string) =>
  [0, 5, 10, 15, 20, 25, 29].map((s) => `[Thu Sep 24 20:${m}:${String(s).padStart(2, '0')} 2026] You punch a fetid fiend for 1000 points of damage.`).join('\n') +
  `\n[Thu Sep 24 20:${m}:29 2026] You have slain a fetid fiend!`

function read(text: string) {
  const past = new PastFights(
    'Kelwyn',
    () => book,
    () => false,
    meter
  )
  for (const raw of text.split('\n')) if (raw.trim()) past.line(parseLogLine(raw.trim())!)
  past.finish()
  return past
}

describe('PastFights', () => {
  it('keeps a fight proven before and after it, under its trio, with the level and race of a /who of that trio', () => {
    const past = read(`
      [Thu Sep 24 20:00:00 2026] [50 SHD/MNK/SHM] Kelwyn (Iksar) <Guild> ZONE: Kedge Keep (kedge)
      ${signs('10')}
      ${fight('25')}
      ${signs('40')}`)
    expect(past.tally).toEqual({ confirmed: 1, unproven: 0, contradicted: 0 })
    expect(past.found['SHD/MNK/SHM']).toEqual([expect.objectContaining({ sec: 30, you: 7000, level: 50, race: 'Iksar', name: 'A fetid fiend' })])
  })

  it('leaves out a fight the log does not prove, and judges the last one at the end of the log', () => {
    // Proven before only: the log ends with nothing after it.
    const past = read(`
      ${signs('10')}
      ${fight('25')}`)
    expect(past.tally).toEqual({ confirmed: 0, unproven: 1, contradicted: 0 })
    expect(past.found).toEqual({})
  })
})
