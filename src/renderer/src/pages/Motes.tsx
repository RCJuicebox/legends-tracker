import { useMemo } from 'react'
import { useRemembered } from '../remember'
import { useModule } from '../hooks'
import { Tabs } from '../components/ui'
import { TAB_KEY, type Go, type MotesTab } from '../nav'
import { Gear } from './Gear'
import { MoteRuns } from './MoteRuns'
import { MotePlanner } from './MotePlanner'
import { MoteSpells } from './MoteSpells'
import { MoteNext } from './MoteNext'
import { CrawlRoutePage } from '../../../features/crawl/page'
import { CrawlXpPage } from '../../../features/crawl/xpPage'

// Motes, coming and going: what was looted and on which run, the way round a Dungeon Crawl's rares
// and the experience each run brought (src/features/crawl), then where the motes go: the gear merge
// that gains most for them, the planner for one item, and the spells worth ranking up. One page,
// since all of it is one stock.

const TABS: [MotesTab, string][] = [
  ['runs', 'Runs'],
  ['crawl', 'Crawl route'],
  ['xp', 'Crawl XP'],
  ['merge', 'Best merge'],
  ['planner', 'Merge planner'],
  ['spells', 'Spell upgrades'],
  ['next', 'Best upgrade']
]

const INTRO: Record<Exclude<MotesTab, 'runs' | 'crawl' | 'xp'>, string> = {
  merge: 'Which of the gear you wear gains most for the motes its next merge takes, by your stat weights.',
  planner: 'Which motes an item needs to reach the level you want, and how to get them from your stock.',
  spells: "Which of the spells and songs you cast to put motes into next: the most gained per xp, by the guide's categories.",
  next: 'Best merge and Spell upgrades in one list, buffs included: the most gained per mote first, where that can be said.'
}

/** The tabs that are Dungeon crawls' own (an optional module): gone while it is off. */
const CRAWL_TABS: readonly MotesTab[] = ['crawl', 'xp']

export function Motes({ go }: { go?: Go }) {
  const [saved, setTab] = useRemembered<MotesTab>(TAB_KEY.motes, 'runs')
  const crawls = useModule('crawl')
  const tabs = useMemo(() => (crawls ? TABS : TABS.filter(([id]) => !CRAWL_TABS.includes(id))), [crawls])
  const tab = tabs.some(([id]) => id === saved) ? saved : 'runs'
  return (
    <>
      <div className="page-head">
        <h1>Motes</h1>
      </div>
      <Tabs className="mb-16" label="Motes view" value={tab} onChange={setTab} tabs={tabs} />
      {/* The panel's own heading, for heading navigation from "Motes" (LT-707). */}
      <h2 className="sr-only">{tabs.find(([id]) => id === tab)?.[1]}</h2>
      {tab === 'runs' ? (
        <MoteRuns />
      ) : tab === 'crawl' ? (
        <CrawlRoutePage />
      ) : tab === 'xp' ? (
        <CrawlXpPage />
      ) : (
        <>
          <div className="page-head">
            <p>
              {INTRO[tab]} Your motes on hand are kept in the{' '}
              {tab === 'planner' ? (
                'Merge planner'
              ) : (
                <button className="link-button inline" onClick={() => setTab('planner')}>
                  Merge planner
                </button>
              )}
              : typed in, read from the screen, or added as you loot them.
            </p>
          </div>
          {tab === 'merge' ? (
            <Gear only="merge" go={go} onPlan={() => setTab('planner')} />
          ) : tab === 'planner' ? (
            <MotePlanner />
          ) : tab === 'next' ? (
            <MoteNext />
          ) : (
            <MoteSpells go={go} />
          )}
        </>
      )}
    </>
  )
}
