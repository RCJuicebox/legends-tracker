import { app } from 'electron'
import changelog from '../../CHANGELOG.md?raw'
import { compareVersions, versionBefore, whatsNewSince, type WhatsNew } from '../core/changelog'
import type { Store } from './store'
import { log } from './log'

// The What's new window after an update: CHANGELOG.md is built into the app, so it shows offline and
// covers every version skipped since the last one seen. `seenVersion` in the settings says which.

/**
 * Sets the version last seen when it has none: the one running on a fresh install (nothing to show), and
 * the one before it after an update from a build older than the window (its own notes show once).
 */
export function fillSeenVersion(store: Store): void {
  const s = store.settings.get()
  if (s.seenVersion) return
  const running = app.getVersion()
  const seen = store.settingsFresh ? running : versionBefore(changelog, running) || running
  store.settings.set({ ...s, seenVersion: seen })
  log.info(`What's new: last seen version set to ${seen}`)
}

/** What changed since the version last seen, or null when nothing did. */
export function whatsNew(store: Store): WhatsNew | null {
  const seen = store.settings.get().seenVersion
  if (!seen) return null
  return whatsNewSince(changelog, seen, app.getVersion())
}

/** The version running, as seen: its window does not show again (a newer version's will). */
export function seenNow(seenVersion: string): string {
  const running = app.getVersion()
  return compareVersions(running, seenVersion) > 0 ? running : seenVersion
}
