import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
// @ts-expect-error: a plain JavaScript script, checked on its own (tsconfig.scripts.json)
import { releaseNotes } from '../scripts/release-notes.mjs'

// The release-notes gate (LT-645): a release goes out only with its version's section of the
// changelog, which becomes the GitHub Release's notes.

const notes = releaseNotes as (changelog: string, version: string) => string | null

const CHANGELOG = `# Changelog

Intro.

## Unreleased

- Not yet.

## 2.1.0 (2026-10-20)

- **A line.**

### Fixes

- Another.

## 2.0.0

- The last section.
`

describe('releaseNotes', () => {
  it('takes a dated section up to the next, its ### headings made ##', () => {
    expect(notes(CHANGELOG, '2.1.0')).toBe('- **A line.**\n\n## Fixes\n\n- Another.')
  })

  it('takes the last section to the end, and an undated heading', () => {
    expect(notes(CHANGELOG, '2.0.0')).toBe('- The last section.')
  })

  it('gives nothing for a version with no section, an empty one, or one that only starts the same', () => {
    expect(notes(CHANGELOG, '3.0.0')).toBeNull()
    expect(notes(CHANGELOG, '2.1')).toBeNull()
    expect(notes('## 1.0.0\n\n## 0.9.0\n- x', '1.0.0')).toBeNull()
  })

  it('reads a changelog with Windows line ends', () => {
    expect(notes(CHANGELOG.replace(/\n/g, '\r\n'), '2.1.0')).toBe('- **A line.**\n\n## Fixes\n\n- Another.')
  })

  it("finds the real changelog's sections", () => {
    const real = readFileSync(join(__dirname, '..', 'CHANGELOG.md'), 'utf8')
    expect(notes(real, '2.14.3')).toMatch(/^- \*\*/)
  })
})

// The Discord changelog post: a version's notes as webhook messages within Discord's limits.
// @ts-expect-error: a plain JavaScript script, checked on its own (tsconfig.scripts.json)
import { discordMessages, splitNotes } from '../scripts/discord-changelog.mjs'

type Embed = { title?: string; url?: string; description: string; footer?: { text: string } }
type Message = { embeds: Embed[]; allowed_mentions: { parse: string[] } }
const toDiscord = discordMessages as (notes: string, version: string) => Message[]
const split = splitNotes as (notes: string, max?: number) => string[]

describe('discordMessages', () => {
  it('makes a short section one message, titled, linked and ending with the download', () => {
    const [m, ...rest] = toDiscord('- **A line.**\n\n## Fixes\n\n- Another.', '2.1.0')
    expect(rest).toHaveLength(0)
    const e = m.embeds[0]
    expect(e.title).toBe('Legends Tracker 2.1.0')
    expect(e.url).toBe('https://github.com/RCJuicebox/legends-tracker/releases/tag/v2.1.0')
    expect(e.description).toMatch(/^- \*\*A line\.\*\*\n\n\*\*Fixes\*\*\n\n- Another\./)
    expect(e.description).toContain('Legends-Tracker-Setup-2.1.0.exe')
    expect(e.footer).toBeUndefined()
    expect(m.allowed_mentions.parse).toEqual([])
  })

  it('splits a long section between entries, every piece within an embed', () => {
    const entry = (n: number) => `- **Entry ${n}.** ${'word '.repeat(300).trim()}.`
    const msgs = toDiscord([1, 2, 3, 4, 5].map(entry).join('\n\n'), '3.0.0')
    expect(msgs.length).toBeGreaterThan(1)
    for (const m of msgs) expect(m.embeds[0].description.length).toBeLessThanOrEqual(4096)
    expect(msgs[0].embeds[0].title).toBeDefined()
    expect(msgs[1].embeds[0].title).toBeUndefined()
    expect(msgs.at(-1)?.embeds[0].footer?.text).toBe(`${msgs.length} of ${msgs.length}`)
    expect(msgs.map((m) => m.embeds[0].description).join('\n\n')).toContain('**Entry 5.**')
  })

  it('cuts one entry too long on its own between sentences', () => {
    const pieces = split('One sentence here. Two sentence here. Three sentence here.', 40)
    expect(pieces).toEqual(['One sentence here. Two sentence here.', 'Three sentence here.'])
  })

  it('posts the real changelog within the limits', () => {
    const real = readFileSync(join(__dirname, '..', 'CHANGELOG.md'), 'utf8')
    for (const m of toDiscord(notes(real, '2.34.0') ?? '', '2.34.0')) {
      expect(m.embeds[0].description.length).toBeLessThanOrEqual(4096)
    }
  })
})
