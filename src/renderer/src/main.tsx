import { memo, useCallback, useMemo, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { StateProvider, useLive, useSettled } from './state'
import { Ago, Disclosure, Icon, type IconName } from './components/ui'
import { GoContext, TAB_KEY, type Go } from './nav'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Jobs } from './components/Jobs'
import { WhatsNewDialog } from './components/WhatsNew'
import { CharacterSwitch } from './components/CharacterSwitch'
import { pingGearWorker } from './gear/gearRunner'
// Named apart, so the page list's own test does not take this import for a page.
import { pingPlanWorker as pingPlan } from '../../features/factions/planRunner'
import { act, showToast, Toasts } from './toast'
import { useUpdate } from './update'
import { recall, remember, useRemembered } from './remember'
import { useUnsaved } from './unsaved'
import { Dashboard } from './pages/Dashboard'
import { Spells } from './pages/Spells'
import { Motes } from './pages/Motes'
import { Triggers } from './pages/Triggers'
import { Settings } from './pages/Settings'
import { Achievements } from './pages/Achievements'
import { Gear } from './pages/Gear'
import { Stats } from './pages/Stats'
import { Loot } from './pages/Loot'
import { Respawns } from './pages/Respawns'
import { Tradeskills } from './pages/Tradeskills'
import { Buffs } from './pages/Buffs'
import { DamageMeter } from './pages/DamageMeter'
import { FEATURE_PAGES, type FeaturePageId } from '../../features'
import { NAV_GROUPS, pageShown, pagesOff, type NavGroup } from '../../shared/modules'
import { FEATURE_ELEMENTS } from '../../features/pages'
import { who } from '../../core/format'
import { characterKey } from '../../core/validate'

/**
 * The pages that are not feature modules, in sidebar order, grouped by the question each answers
 * (NAV_GROUPS): Play, what runs beside the game; Character, what the character is made of and where
 * the motes go; Goals, what is being worked towards; Cues, what the app watches for and says. Settings
 * has no group: it sits at the sidebar's foot. What is set once and seldom opened again (the overlays,
 * audio, the log files, the data sources) is a tab of Settings, not a page.
 */
const SHELL_PAGES = [
  { id: 'dashboard', group: 'Play', label: 'Live', icon: 'dashboard', el: Dashboard },
  { id: 'meter', group: 'Play', label: 'Damage Meter', icon: 'meter', el: DamageMeter },
  // Read mid-session ("what just dropped?"), beside the meter it shares New session with (LT-494).
  { id: 'loot', group: 'Play', label: 'Loot', icon: 'loot', el: Loot },
  { id: 'respawns', group: 'Play', label: 'Respawns', icon: 'respawn', el: Respawns },
  // First of its group: its Character card (classes, race, deity) feeds every other page.
  { id: 'stats', group: 'Character', label: 'Stats', icon: 'stats', el: Stats },
  { id: 'gear', group: 'Character', label: 'Gear', icon: 'bag', el: Gear },
  // Counted as you play, spent on the gear beside it: one page, since it is one stock.
  { id: 'motes', group: 'Character', label: 'Motes', icon: 'motes', el: Motes },
  { id: 'tradeskills', group: 'Character', label: 'Tradeskills', icon: 'flask', el: Tradeskills },
  // The planners (features/index.ts) go in after this.
  { id: 'achievements', group: 'Goals', label: 'Achievements', icon: 'trophy', el: Achievements },
  { id: 'spells', group: 'Cues', label: 'Spell Timers', icon: 'spells', el: Spells },
  { id: 'buffs', group: 'Cues', label: 'Buffs', icon: 'sparkle', el: Buffs },
  { id: 'triggers', group: 'Cues', label: 'Triggers', icon: 'triggers', el: Triggers },
  { id: 'settings', group: null, label: 'Settings', icon: 'settings', el: Settings }
] as const

export type PageId = (typeof SHELL_PAGES)[number]['id'] | FeaturePageId

type PageComponent = ComponentType<{ go: Go }>

interface PageEntry {
  id: PageId
  /** Null: at the sidebar's foot, in no group. */
  group: NavGroup | null
  label: string
  icon: IconName
  el: PageComponent
}

/** Every page, in sidebar order: each feature's page goes in after the page its entry names. */
const PAGES: readonly PageEntry[] = (() => {
  const pages: PageEntry[] = [...SHELL_PAGES]
  for (const f of FEATURE_PAGES) {
    const at = pages.findIndex((p) => p.id === f.after)
    pages.splice(at < 0 ? pages.length : at + 1, 0, { ...f, el: FEATURE_ELEMENTS[f.id] })
  }
  return pages
})()

/** Where a page that others open on a given tab keeps its tab, if it is one. */
const tabKey = (page: PageId): string | undefined => (TAB_KEY as Partial<Record<PageId, string>>)[page]

/** Pages that are now a tab of another, and Gear's first name: the page each is on, and its tab there. */
const MOVED = new Map<string, readonly [page: PageId, tab?: string]>([
  ['inventory', ['gear']],
  ['upgrades', ['motes', 'merge']],
  ['overlays', ['settings', 'overlays']],
  ['audio', ['settings', 'audio']],
  ['logs', ['settings', 'logs']],
  ['sources', ['settings', 'sources']]
])

/** A window last left on a page that has since moved opens where that page is now. */
function carryPage(): void {
  // Motes' two crawl tabs are the Crawls page now (LT-760): Crawl route its first zone, Crawl XP its Runs and XP.
  const motes = recall<string>(TAB_KEY.motes, '')
  if (motes === 'crawl' || motes === 'xp') {
    remember(TAB_KEY.motes, 'runs')
    if (recall<string>('page', '') === 'motes') remember('page', 'crawl')
    if (motes === 'xp') remember('crawl.tab', 'xp')
  }
  const [page, tab] = MOVED.get(recall<string>('page', '')) ?? []
  if (!page) return
  const key = tabKey(page)
  if (key && tab) remember(key, tab)
  remember('page', page)
}

/** How many timers run, beside Live in the sidebar. */
function TimerCount() {
  const n = useLive((l) => l.timers.filter((t) => !t.note).length)
  return n > 0 ? <span className="count">{n}</span> : null
}

/** A page, or a folded group holding one, has edits that are not saved yet. */
function UnsavedMark() {
  return (
    <span className="unsaved-mark" title="Changes not saved yet">
      ●<span className="sr-only"> (changes not saved)</span>
    </span>
  )
}

/** Who is being watched, where, and when the log last spoke. */
function WatchFoot() {
  const s = useLive((l) => l.status)
  const logFile = useSettled((x) => x.settings.logFile)
  // Not watching, the log that would be: not "No character" while one is followed (LT-569).
  const followed = logFile ? who(characterKey(logFile)) : ''
  return (
    <div className="sidebar-foot">
      <div className="row tight">
        <span className={`status-dot${s.watching ? ' live' : ''}`} />
        <span className="who">{s.character || followed || 'No character'}</span>
      </div>
      <div>{s.zone || 'Zone unknown'}</div>
      {/* Ticks by itself: status comes only with a line, so a quiet log would freeze it (LT-450). */}
      <div className="faint">
        {s.watching ? (
          s.lastLineAt ? (
            <>
              Last line <Ago t={s.lastLineAt} />
            </>
          ) : (
            'Watching; no line yet'
          )
        ) : (
          'Not watching'
        )}
      </div>
    </div>
  )
}

/** The open page, rendered again only when it asks to be, not whenever the shell is. */
const PageHost = memo(function PageHost({ Page, go }: { Page: PageComponent; go: Go }) {
  return <Page go={go} />
})

function Shell() {
  const muted = useSettled((s) => s.settings.audio.muted)
  const arranging = useSettled((s) => s.arranging)
  // A module that is off has no page in the sidebar, and a window left on one opens on Live (Settings › Modules).
  const modules = useSettled((s) => s.settings.modules)
  const pages = useMemo(() => PAGES.filter((p) => pageShown(p.id, modules)), [modules])
  // The pages switched off, behind one quiet row at the list's end: found without taking a row each.
  const more = useMemo(() => pagesOff(modules), [modules])
  // Opens where it was left, including across restarts.
  const [saved, setPage] = useRemembered<string>('page', 'dashboard')
  const page = (pages.some((p) => p.id === saved) ? saved : 'dashboard') as PageId
  const Page = pages.find((p) => p.id === page)!.el
  const go = useCallback<Go>(
    (to, tab) => {
      // A link to a page whose module is off leads to where it is switched on, and says so.
      if (!pageShown(to, modules)) {
        remember(TAB_KEY.settings, 'modules')
        setPage('settings')
        showToast(`${PAGES.find((p) => p.id === to)?.label ?? 'That page'} is switched off. It is turned on here.`)
        return
      }
      const key = tabKey(to)
      if (key && tab) remember(key, tab)
      setPage(to)
    },
    [setPage, modules]
  )
  // A group folds on its name; none starts folded. A folded group still shows the page that is open, if it is one of its own.
  const [folded, setFolded] = useRemembered<string[]>('nav.folded', [])
  const update = useUpdate()
  const unsaved = useUnsaved()
  // One sidebar entry. A folded group's are kept in the page, hidden, but the open one (LT-689).
  const item = (p: PageEntry, hidden = false) => (
    <button
      key={p.id}
      hidden={hidden}
      className={`nav-item${page === p.id ? ' active' : ''}`}
      aria-current={page === p.id ? 'page' : undefined}
      title={p.label}
      onClick={() => setPage(p.id)}
    >
      <Icon name={p.icon} />
      <span className="nav-label">{p.label}</span>
      {p.id === 'dashboard' && <TimerCount />}
      {unsaved.has(p.id) && <UnsavedMark />}
    </button>
  )
  return (
    <div className="shell">
      <div className="titlebar">
        <span className="brand">
          Legends <b>Tracker</b>
        </span>
        <CharacterSwitch />
        {muted && <span className="chip warn">Muted</span>}
        {arranging && <span className="chip warn">Arranging overlays</span>}
        {update.status?.state === 'ready' && (
          <button className="btn small primary" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties} onClick={() => void act('update:install')}>
            Update ready ({update.status.version}): restart
          </button>
        )}
      </div>
      <nav className="sidebar" aria-label="Pages">
        {NAV_GROUPS.map((group) => {
          const own = pages.filter((p) => p.group === group)
          const shut = folded.includes(group)
          return [
            <Disclosure key={`g-${group}`} className="nav-group" open={!shut} onToggle={() => setFolded(shut ? folded.filter((g) => g !== group) : [...folded, group])}>
              <span className="nav-label">{group}</span>
              {/* What a fold holds, for a screen reader: "Cues, 3 pages" (LT-689). */}
              <span className="sr-only">, {own.length} pages</span>
              {/* Edits waiting on a page that is folded away still show. */}
              {shut && own.some((p) => p.id !== page && unsaved.has(p.id)) && <UnsavedMark />}
            </Disclosure>,
            ...own.map((p) => item(p, shut && p.id !== page))
          ]
        })}
        {more.length > 0 && (
          <button
            className="nav-item nav-more"
            title={`Switched off: ${more.map((m) => m.label).join(', ')}. Turn pages on and off under Settings › Modules.`}
            onClick={() => go('settings', 'modules')}
          >
            <Icon name="plus" />
            <span className="nav-label">More pages</span>
            <span className="count">{more.length}</span>
          </button>
        )}
        {/* Settings, then who is watched, end the sidebar and stay in view while the list scrolls. */}
        <div className="sidebar-end">
          {pages.filter((p) => !p.group).map((p) => item(p))}
          <WatchFoot />
        </div>
      </nav>
      <main className="main">
        <Jobs />
        <ErrorBoundary key={page} what={`The ${pages.find((p) => p.id === page)!.label} page`}>
          <GoContext.Provider value={go}>
            <PageHost Page={Page} go={go} />
          </GoContext.Provider>
        </ErrorBoundary>
      </main>
      <Toasts />
      <WhatsNewDialog />
    </div>
  )
}

carryPage()
// The smoke test (scripts/smoke.mjs) asks the page's two workers whether they are up (LT-630): a
// packaged build lays them out as an installed copy does, which the source run never shows.
declare global {
  interface Window {
    ltSmoke?: { pingWorkers(): Promise<{ gear: boolean; plan: boolean }> }
  }
}
window.ltSmoke = {
  pingWorkers: async () => ({ gear: await pingGearWorker().catch(() => false), plan: await pingPlan().catch(() => false) })
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary what="Legends Tracker">
    <StateProvider>
      <Shell />
    </StateProvider>
  </ErrorBoundary>
)
