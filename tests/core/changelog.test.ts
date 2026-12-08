import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { changelogSections, compareVersions, versionBefore, whatsNewSince } from '../../src/core/changelog'

const MD = `# Changelog

Intro.

## Unreleased

- **Not out yet.** Still being made.

## 2.3.0 (2026-12-07)

- **Third.** Line one
  carried on.

### A heading

- **Third, again.**

## 2.2.0 (2026-12-01)

- **Second.**

## 2.1.0

- **First.**

## 2.0.5 (2026-11-01)
`

describe('changelog', () => {
  it('reads each released section, newest first, without Unreleased or empty ones', () => {
    const s = changelogSections(MD)
    expect(s.map((x) => [x.version, x.date])).toEqual([
      ['2.3.0', '2026-12-07'],
      ['2.2.0', '2026-12-01'],
      ['2.1.0', '']
    ])
    expect(s[0].notes).toContain('### A heading')
    expect(s[0].notes.startsWith('- **Third.**')).toBe(true)
  })

  it('compares versions by number, not text', () => {
    expect(compareVersions('2.10.0', '2.9.9')).toBeGreaterThan(0)
    expect(compareVersions('2.3.0', '2.3.0')).toBe(0)
    expect(compareVersions('1.0.0', 'nonsense')).toBeGreaterThan(0)
  })

  it('gives every version after the one seen, up to the one running', () => {
    expect(whatsNewSince(MD, '2.1.0', '2.3.0')?.sections.map((s) => s.version)).toEqual(['2.3.0', '2.2.0'])
    // A version running that is older than the newest section (a source copy before the bump) stops there.
    expect(whatsNewSince(MD, '2.1.0', '2.2.0')?.sections.map((s) => s.version)).toEqual(['2.2.0'])
    expect(whatsNewSince(MD, '2.3.0', '2.3.0')).toBeNull()
    expect(whatsNewSince(MD, '9.0.0', '2.3.0')).toBeNull()
  })

  it('shows the newest few and counts the rest', () => {
    const n = whatsNewSince(MD, '1.0.0', '2.3.0', 2)
    expect(n?.sections.map((s) => s.version)).toEqual(['2.3.0', '2.2.0'])
    expect(n?.more).toBe(1)
  })

  it('finds the version before the one running', () => {
    expect(versionBefore(MD, '2.3.0')).toBe('2.2.0')
    expect(versionBefore(MD, '2.4.0')).toBe('2.3.0')
    expect(versionBefore(MD, '2.1.0')).toBe('')
  })

  it("reads the app's own changelog: every released version has notes", () => {
    const md = readFileSync(new URL('../../CHANGELOG.md', import.meta.url), 'utf8')
    const s = changelogSections(md)
    expect(s.length).toBeGreaterThan(30)
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string }
    expect(s.some((x) => x.version === pkg.version)).toBe(true)
  })
})
