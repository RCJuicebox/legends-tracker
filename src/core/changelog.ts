// CHANGELOG.md, read for the What's new window shown after an update: the sections of the versions
// newer than the one last seen, up to the one running.

export interface ChangelogSection {
  version: string
  /** As the heading gives it ("2026-12-07"), or '' when it has none. */
  date: string
  /** The section's body, markdown as written. */
  notes: string
}

const HEADING = /^## (\d+\.\d+\.\d+)(?:\s+\(([^)]*)\))?\s*$/

/** Every released version's section, newest first as the file has them; Unreleased is left out. */
export function changelogSections(md: string): ChangelogSection[] {
  const out: ChangelogSection[] = []
  let cur: { version: string; date: string; lines: string[] } | null = null
  const close = (): void => {
    if (cur) out.push({ version: cur.version, date: cur.date, notes: cur.lines.join('\n').trim() })
    cur = null
  }
  for (const line of md.split(/\r?\n/)) {
    if (line.startsWith('## ')) {
      close()
      const m = HEADING.exec(line)
      if (m) cur = { version: m[1], date: m[2] ?? '', lines: [] }
    } else cur?.lines.push(line)
  }
  close()
  return out.filter((s) => s.notes)
}

/** Below zero when `a` is older than `b`, above when newer; versions not in x.y.z form count as 0.0.0. */
export function compareVersions(a: string, b: string): number {
  const parts = (v: string): number[] => (/^\d+\.\d+\.\d+/.test(v) ? v.split(/[.-]/, 3).map(Number) : [0, 0, 0])
  const [x, y] = [parts(a), parts(b)]
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]
  return 0
}

export interface WhatsNew {
  /** The version running. */
  version: string
  /** Newest first, at most `max`. */
  sections: ChangelogSection[]
  /** Versions between the one last seen and these, not shown. */
  more: number
}

/**
 * What changed after `seen`, up to and including `running`: null when nothing did (or the changelog
 * has no section for any of those versions). Only the newest `max` are given; the rest are counted.
 */
export function whatsNewSince(md: string, seen: string, running: string, max = 5): WhatsNew | null {
  const newer = changelogSections(md).filter((s) => compareVersions(s.version, seen) > 0 && compareVersions(s.version, running) <= 0)
  newer.sort((a, b) => compareVersions(b.version, a.version))
  if (!newer.length) return null
  return { version: running, sections: newer.slice(0, max), more: Math.max(0, newer.length - max) }
}

/** The newest released version before `running`, or '' when there is none: where an update from an unknown version starts. */
export function versionBefore(md: string, running: string): string {
  const older = changelogSections(md)
    .map((s) => s.version)
    .filter((v) => compareVersions(v, running) < 0)
    .sort((a, b) => compareVersions(b, a))
  return older[0] ?? ''
}
