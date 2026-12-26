import { useEffect, useState } from 'react'
import { duration, num1, round, timeOfDay, when } from '../../../core/format'
import { api, clock } from '../api'
import { useInvoke, useVisibleInterval } from '../hooks'
import { act } from '../toast'
import { useNow } from '../components/TimerBars'
import { ConfirmButton, FilterBox, Icon, Info, Pending, ShowingSome, type Sort, sortRows, SortTh, Tip } from '../components/ui'
import { useRemembered } from '../remember'
import {
  FRAGMENT_RANKS,
  MOTE_RANKS,
  farmPlaces,
  fragmentSpellXp,
  haulValue,
  localDay,
  moteWorth,
  pausedHours,
  sessionHours,
  sumDays,
  timeOnDay,
  totalMotes,
  type FarmPlace,
  type MoteCounts,
  type MoteSession
} from '../../../core/motes'
import type { MoteScan, MoteView } from '../../../shared/ipc'

type Scan = MoteScan
type View = MoteView

/**
 * The mote history. While it is being rebuilt from the logs only the progress is pushed; the whole
 * state follows once the rebuild is done.
 */
function useMotesQuery() {
  const q = useInvoke('motes:get')
  const setData = q.setData
  useEffect(() => {
    const offs = [
      api.on('state:motes', (v: View) => setData(v)),
      api.on('state:moteScan', (p: Scan) => setData((v) => (v ? { ...v, scanning: p.scanning, scanProgress: p.scanProgress } : v)))
    ]
    return () => offs.forEach((off) => off())
  }, [setData])
  return q
}

export function useMotes(): View | null {
  return useMotesQuery().data
}

const VALUE_HINT =
  'Counted in Infinitesimal motes. Two of a rank combine into one of the next, so each rank is worth double the one below: Minor 2, Lesser 4, Potential 8, Major 16, Greater 32, Superior 64, Grand 128. ' +
  'A Fragment of Potential counts for what it gives a spell, twice its rank’s mote: Infinitesimal 2, Potential 16, Superior 128.'

/** Motes and fragments together: the count a run shows, as its rank chips do. */
function looted(motes: MoteCounts, fragments: MoteCounts | undefined): number {
  return totalMotes(motes) + totalMotes(fragments ?? {})
}

/** "2 motes and 1 fragment, " when the count holds fragments, or nothing. */
function split(motes: string | number, fragments: string | number): string {
  return Number(fragments) ? `${motes} motes and ${fragments} fragment${Number(fragments) === 1 ? '' : 's'}, ` : ''
}

export function perHour(n: number, hours: number): string {
  return hours >= 1 / 60 ? num1(round(n / hours, 1)) : '—'
}

function RankChips({ counts, fragments = {} }: { counts: MoteCounts; fragments?: MoteCounts }) {
  const ranks = MOTE_RANKS.filter((r) => counts[r.key])
  const frags = FRAGMENT_RANKS.filter((r) => fragments[r.key])
  if (!ranks.length && !frags.length) return <span className="faint">none yet</span>
  return (
    <span className="row tight">
      {frags.map((r) => (
        <span
          key={`f-${r.key}`}
          className="chip buff"
          title={`Fragments: ${fragmentSpellXp(FRAGMENT_RANKS.indexOf(r))} xp each on a spell, ${r.xp}${r.checked ? '' : ' (a guess)'} on an item`}
        >
          {fragments[r.key]} {r.name || 'Potential'} fragment{fragments[r.key] === 1 ? '' : 's'}
        </span>
      ))}
      {ranks.map((r) => (
        <span
          key={r.key}
          className="chip"
          title={`Worth ${moteWorth(MOTE_RANKS.indexOf(r))} Infinitesimal each`}
          aria-label={`${counts[r.key]} ${r.name || 'Potential'}, worth ${moteWorth(MOTE_RANKS.indexOf(r))} Infinitesimal each`}
        >
          {counts[r.key]} {r.name || 'Potential'}
        </span>
      ))}
    </span>
  )
}

function PauseControl({ s, now }: { s: MoteSession; now: number }) {
  const [since, setSince] = useState('')
  const [bad, setBad] = useState(false)
  useEffect(() => setSince(s.pausedSince ? timeOfDay(s.pausedSince, true) : ''), [s.pausedSince])
  // A time it cannot read is said, not swallowed (LT-695).
  const apply = () => {
    const t = timeOnDay(s.startedAt, since)
    setBad(t === null)
    if (t !== null) void act('motes:pause', t)
  }
  if (!s.pausedSince) {
    return (
      <div className="row">
        <button className="btn" onClick={() => void act('motes:pause')}>
          <Icon name="stop" /> Pause
        </button>
        <span className="faint small">Stepped away already? Pause, then set the time you left.</span>
      </div>
    )
  }
  return (
    <div className="notice row">
      <b>Paused</b>
      <span>since</span>
      <input
        value={since}
        aria-label="Paused since (hh:mm:ss)"
        aria-invalid={bad || undefined}
        aria-describedby={bad ? 'pause-time-bad' : undefined}
        onChange={(e) => {
          setSince(e.target.value)
          setBad(false)
        }}
        onBlur={apply}
        onKeyDown={(e) => e.key === 'Enter' && apply()}
        style={{ width: 96 }}
        className="mono"
      />
      {bad ? (
        <span id="pause-time-bad" className="small bad-text" role="alert">
          Type a time like 13:05:00 or 1:05:00 PM
        </span>
      ) : (
        <span className="muted">({clock((now - s.pausedSince) / 1000)} so far; not counted)</span>
      )}
      <span className="grow" />
      <button className="btn primary" onClick={() => void act('motes:resume')}>
        <Icon name="play" /> Resume
      </button>
    </div>
  )
}

/** Worth a check once a minute: today's totals roll over at midnight. Completed runs do not move. */
const TOTALS_TICK_MS = 60_000

/** Motes › Runs: every mote looted, by day and by run, and the run being timed now. */
export function MoteRuns() {
  const q = useMotesQuery()
  const view = q.data
  const now = useNow(TOTALS_TICK_MS)
  if (!view) return <Pending what="your motes" error={q.error} retry={q.reload} />
  // The run you are timing comes first; an instance run goes on beside it.
  const a = view.manual ?? view.active
  const beside = view.manual ? view.active : null
  const today = view.daily[localDay(now)] ?? {}
  const todayFragments = view.dailyFragments?.[localDay(now)] ?? {}
  const crawls = view.sessions.filter((s) => s.kind === 'crawl' && s.outcome === 'completed')
  const crawlHours = crawls.reduce((n, s) => n + sessionHours(s, now), 0)
  const crawlMotes = crawls.reduce((n, s) => n + totalMotes(s.motes), 0)
  const crawlFragments = crawls.reduce((n, s) => n + totalMotes(s.fragments ?? {}), 0)
  const crawlValue = crawls.reduce((n, s) => n + haulValue(s.motes, s.fragments), 0)
  const allTime = sumDays(view.daily)
  const allFragments = sumDays(view.dailyFragments)
  const scanPct = Math.round((view.scanProgress ?? 0) * 100)

  return (
    <>
      <div className="page-head">
        <div>
          <p>
            Every mote you loot, counted from the log. Every instance run is timed from when you enter; the log cannot tell a Dungeon Crawl from a normal instance, so a run becomes
            a crawl when the game says it is complete (reward chest included). Only the instance owner gets that line, so click a run's type to mark it a crawl yourself. Time a run
            yourself for anything else; instance runs are still timed beside it. (A run times motes; the damage meter's sessions are its own.)
          </p>
        </div>
        <div className="actions">
          {a ? (
            <button className="btn" onClick={() => void act('motes:stop')}>
              <Icon name="stop" /> Stop {a.kind === 'manual' ? 'timing' : 'run'}
            </button>
          ) : (
            <button className="btn primary" onClick={() => void act('motes:start')}>
              <Icon name="play" /> Start timing a run
            </button>
          )}
          <button className="btn" disabled={!!view.scanning} onClick={() => void act('motes:rescan')}>
            {view.scanning ? 'Reading the logs…' : 'Read the logs again'}
          </button>
        </div>
      </div>

      {view.scanning && (
        <div className="notice stack gap-8 mb-16">
          <div className="row">
            <span className="grow" role="status">
              {view.scanning}
            </span>
            <b>{scanPct}%</b>
          </div>
          <div className="bar teal" role="progressbar" aria-label="Rebuilding from logs" aria-valuemin={0} aria-valuemax={100} aria-valuenow={scanPct}>
            <div style={{ width: `${scanPct}%` }} />
          </div>
        </div>
      )}

      <div className="grid two mb-16" style={{ alignItems: 'start' }}>
        <ActiveSession a={a} beside={beside} />

        <div className="card">
          <h2>
            Totals <Info label="What value means" text={VALUE_HINT} />
          </h2>
          <div className="grid three mb-12">
            <div className="stat">
              <span className="label">Today</span>
              <span className="value">{looted(today, todayFragments)}</span>
              <span className="sub" title={VALUE_HINT}>
                {split(totalMotes(today), totalMotes(todayFragments))}worth {haulValue(today, todayFragments)} Infinitesimal motes
              </span>
            </div>
            <div className="stat">
              <span className="label">Completed crawls</span>
              <span className="value">{crawls.length}</span>
              <span className="sub">{duration(crawlHours * 3600)} in all</span>
            </div>
            <div className="stat">
              <span className="label">Crawl average</span>
              <span className="value">{perHour(crawlMotes + crawlFragments, crawlHours)}/h</span>
              <span className="sub" title={VALUE_HINT}>
                {crawlFragments ? `${perHour(crawlMotes, crawlHours)} motes and ${perHour(crawlFragments, crawlHours)} fragments, ` : ''}worth {perHour(crawlValue, crawlHours)}{' '}
                Infinitesimal motes an hour
              </span>
            </div>
          </div>
          <div className="small muted mb-8">Today</div>
          <RankChips counts={today} fragments={todayFragments} />
          <div className="small muted" style={{ margin: '12px 0 6px' }}>
            Everything in your logs
          </div>
          <RankChips counts={allTime} fragments={allFragments} />
        </div>
      </div>

      <VoidWeekCard now={now} />

      <ByPlace sessions={view.sessions} now={now} />

      <SessionTable sessions={view.sessions} now={now} />
    </>
  )
}

/** How often the Void card asks again: the log is read from where it left off, so this costs little. */
const VOID_POLL_MS = 20_000

/**
 * This week's Void rewards (src/core/voidWeekly.ts): a box for each the weekly tasks give, ticked as the
 * log sees one handed over, cleared at the weekly reset, as Plan › Slayer does a raid lockout's kills.
 */
function VoidWeekCard({ now }: { now: number }) {
  const q = useInvoke('motes:void')
  useVisibleInterval(q.reload, VOID_POLL_MS)
  const week = q.data
  // Past the reset with the last answer still shown: ask again rather than show last week's ticks.
  const stale = !!week && now >= week.end
  const reload = q.reload
  useEffect(() => {
    if (stale) reload()
  }, [stale, reload])
  if (!week || stale) return null
  return (
    <div className="card mb-16">
      <h2>
        This week’s Void rewards{' '}
        <Info
          label="About the Void rewards"
          text="A voidling’s weekly tasks, one a raid boss: each Potential of the Void task gives a Void-Touched Potential (three a week; three buy a Token of Reincarnation from a voidling), each Fragment of the Void task a Void Fragment of the Beyond (two a week) and, since December 15, a Void-Touched Potential as well. Ticked from your log as each is handed over (a Fragment task’s are ticked at its last step: the game never says it gave them; past an item’s weekly limit a task no longer gives that item, so a third Fragment task gives a Potential alone); the boxes clear at the weekly reset, Tuesday 11:00 Eastern."
        />
      </h2>
      <ul className="void-week">
        {week.items.map((it) => {
          const done = it.got.length
          const boxes = Math.max(it.perWeek, done)
          return (
            <li key={it.name}>
              <span className="void-name">{it.name}</span>
              <span className={`sl-pips${done >= it.perWeek ? ' full' : ''}`}>
                {Array.from({ length: boxes }, (_, i) => {
                  const g = it.got[i]
                  return g ? (
                    <Tip key={i} className="sl-pip on" text={`${g.from ? `${g.from}: ` : ''}${when(g.at, now)}`}>
                      ✓
                    </Tip>
                  ) : (
                    <span key={i} className="sl-pip" />
                  )
                })}
              </span>
              <span className="mono small">
                {done} of {it.perWeek}
              </span>
              <span className="small faint">{it.got.flatMap((g) => (g.from ? [g.from] : [])).join(', ')}</span>
            </li>
          )
        })}
      </ul>
      <div className="small muted">
        Resets {when(week.end, now)} (in {duration((week.end - now) / 1000)})
      </div>
    </div>
  )
}

type PlaceKey = 'where' | 'last' | 'runs' | 'time' | 'perHour' | 'value' | 'top'

/** Places drawn before "Show all". */
const PLACES_SHOWN = 12

/** Each place's runs together (FEAT-035): what it drops an hour, so you know where to farm what you are short of. */
function ByPlace({ sessions, now }: { sessions: MoteSession[]; now: number }) {
  const [sort, setSort] = useRemembered<Sort<PlaceKey>>('motes.places.sort', { key: 'value', dir: -1 })
  const [all, setAll] = useState(false)
  const top = (p: FarmPlace) => MOTE_RANKS.map((r) => ({ r, n: p.motes[r.key] ?? 0 })).sort((a, b) => b.n - a.n)[0]
  const places = sortRows(
    farmPlaces(sessions, now).filter((p) => p.hours > 0),
    sort,
    {
      where: (p) => p.name,
      last: (p) => p.lastAt,
      runs: (p) => p.runs,
      time: (p) => p.hours,
      perHour: (p) => looted(p.motes, p.fragments) / p.hours,
      value: (p) => haulValue(p.motes, p.fragments) / p.hours,
      top: (p) => (top(p)?.n ?? 0) / p.hours
    }
  )
  if (places.length < 2) return null
  const th = (k: PlaceKey, label: string, title?: string) => (
    <SortTh k={k} sort={sort} onSort={setSort} title={title}>
      {label}
    </SortTh>
  )
  return (
    <div className="card mb-16">
      <h2>
        By place <Info label="What value means" text={VALUE_HINT} />
      </h2>
      <div className="table-scroll">
        <table className="table small">
          <thead>
            <tr>
              {th('where', 'Place')}
              {th('last', 'Last run')}
              {th('runs', 'Runs')}
              {th('time', 'Time')}
              {th('perHour', 'Motes an hour')}
              {th('value', 'Value an hour', VALUE_HINT)}
              {th('top', 'Most dropped')}
            </tr>
          </thead>
          <tbody>
            {places.slice(0, all ? places.length : PLACES_SHOWN).map((p) => {
              const t = top(p)
              return (
                <tr key={p.name}>
                  <td>{p.name}</td>
                  <td className="nowrap small">{when(p.lastAt, now)}</td>
                  <td className="mono">{p.runs}</td>
                  <td className="mono nowrap">{duration(p.hours * 3600)}</td>
                  <td className="mono">{perHour(looted(p.motes, p.fragments), p.hours)}</td>
                  <td className="mono">{perHour(haulValue(p.motes, p.fragments), p.hours)}</td>
                  <td className="nowrap">{t && t.n > 0 ? `${t.r.name || 'Potential'} ${perHour(t.n, p.hours)}/h` : '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <ShowingSome shown={all ? places.length : Math.min(places.length, PLACES_SHOWN)} total={places.length} onAll={() => setAll(true)} />
    </div>
  )
}

/** The run in progress: the only part of the page that ticks every second. */
function ActiveSession({ a, beside }: { a: MoteSession | null | undefined; beside: MoteSession | null }) {
  const now = useNow(1000, !!a)
  return (
    <div className="card">
      <h2>
        {a ? (a.kind === 'manual' ? 'Timing a run' : 'Instance run in progress') : 'No run being timed'}
        <span className="spacer" />
        {a && <span className={`chip ${a.outsideSince ? 'warn' : 'ok'}`}>{a.kind === 'manual' ? 'manual' : a.outsideSince ? 'outside the instance' : 'in the instance'}</span>}
      </h2>
      {a ? (
        <div className="stack gap-12">
          <div>
            <div style={{ fontWeight: 650, fontSize: 16 }}>{a.name}</div>
            {a.kind === 'instance' && <div className="faint small">Becomes a dungeon crawl when the game says you completed it.</div>}
          </div>
          <div className="grid three">
            <div className="stat">
              <span className="label">Active time</span>
              <span className="value">{clock(sessionHours(a, now) * 3600)}</span>
              {pausedHours(a, now) > 0 && <span className="sub">{clock(pausedHours(a, now) * 3600)} paused</span>}
            </div>
            <div className="stat">
              <span className="label">Motes</span>
              <span className="value">{looted(a.motes, a.fragments)}</span>
              <span className="sub" title={VALUE_HINT}>
                {split(totalMotes(a.motes), totalMotes(a.fragments ?? {}))}worth {haulValue(a.motes, a.fragments)} Infinitesimal motes
              </span>
            </div>
            <div className="stat">
              <span className="label">Per hour</span>
              <span className="value">{perHour(looted(a.motes, a.fragments), sessionHours(a, now))}</span>
              <span className="sub" title={VALUE_HINT}>
                worth {perHour(haulValue(a.motes, a.fragments), sessionHours(a, now))} Infinitesimal motes an hour
              </span>
            </div>
          </div>
          <RankChips counts={a.motes} fragments={a.fragments} />
          {beside && (
            <div className="small muted">
              Instance run beside it: <b>{beside.name}</b> · {looted(beside.motes, beside.fragments)} motes in {clock(sessionHours(beside, now) * 3600)}
              {beside.outsideSince ? ' (outside the instance)' : ''}. It is timed and kept on its own, as By place counts it.
            </div>
          )}
          <PauseControl s={a} now={now} />
        </div>
      ) : (
        <div className="empty">Enter a dungeon crawl, or start timing a run yourself.</div>
      )}
    </div>
  )
}

type SessionKey = 'when' | 'where' | 'type' | 'time' | 'motes' | 'perHour' | 'value'

/** Sessions drawn before "Show all". */
const SESSIONS_SHOWN = 100

function SessionTable({ sessions, now }: { sessions: MoteSession[]; now: number }) {
  const [sort, setSort] = useRemembered<Sort<SessionKey>>('motes.sessions.sort', { key: 'when', dir: -1 })
  const [filter, setFilter] = useState('')
  const [all, setAll] = useState(false)
  const hours = (s: MoteSession) => sessionHours(s, now)
  const words = filter.trim().toLowerCase()
  const found = words ? sessions.filter((s) => s.name.toLowerCase().includes(words)) : sessions
  const rows = sortRows(found, sort, {
    when: (s) => s.startedAt,
    where: (s) => s.name,
    type: (s) => s.kind,
    time: hours,
    motes: (s) => looted(s.motes, s.fragments),
    perHour: (s) => looted(s.motes, s.fragments) / Math.max(hours(s), 1 / 60),
    value: (s) => haulValue(s.motes, s.fragments) / Math.max(hours(s), 1 / 60)
  })
  return (
    <div className="card">
      <h2>
        Sessions <span className="chip">{sessions.length}</span>
      </h2>
      {sessions.length > 0 && <FilterBox placeholder="Find a zone…" label="Find sessions by zone" value={filter} onChange={setFilter} width={220} className="mb-8" />}
      {sessions.length === 0 ? (
        <div className="empty">None yet.</div>
      ) : !rows.length ? (
        <div className="empty">No session in a zone matching “{filter.trim()}”.</div>
      ) : (
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <SortTh k="when" sort={sort} onSort={setSort}>
                  When
                </SortTh>
                <SortTh k="where" sort={sort} onSort={setSort}>
                  Where
                </SortTh>
                <SortTh k="type" sort={sort} onSort={setSort}>
                  Type
                </SortTh>
                <SortTh k="time" sort={sort} onSort={setSort}>
                  Time
                </SortTh>
                <SortTh k="motes" sort={sort} onSort={setSort}>
                  Motes
                </SortTh>
                <SortTh k="perHour" sort={sort} onSort={setSort}>
                  Per hour
                </SortTh>
                <SortTh k="value" sort={sort} onSort={setSort} title={VALUE_HINT}>
                  Value / hour (Infinitesimal)
                </SortTh>
                <th />
              </tr>
            </thead>
            <tbody>
              {(all ? rows : rows.slice(0, SESSIONS_SHOWN)).map((s) => {
                const h = sessionHours(s, now)
                return (
                  <tr key={s.id}>
                    <td className="nowrap small">{when(s.startedAt)}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{s.name}</div>
                      <div className="small">
                        <RankChips counts={s.motes} fragments={s.fragments} />
                      </div>
                    </td>
                    <td>
                      {s.kind === 'manual' ? (
                        <span className="chip">manual</span>
                      ) : (
                        <button
                          className={`chip chip-btn ${s.kind === 'crawl' ? 'ok' : ''}`}
                          onClick={() => void act('motes:setKind', s.id, s.kind === 'crawl' ? 'instance' : 'crawl')}
                          title={
                            s.kind === 'crawl'
                              ? `${s.byHand ? 'Marked a crawl by you' : 'The game said this crawl was completed'}. Click to make it a normal instance.`
                              : 'Click to mark this run as a dungeon crawl: the game only tells the instance owner when one is completed.'
                          }
                        >
                          {s.kind === 'crawl' ? 'dungeon crawl' : 'normal'}
                          {s.byHand && <span className="faint"> ✎</span>}
                        </button>
                      )}
                    </td>
                    <td
                      className="mono nowrap"
                      title={[s.pausedMs ? `${clock(s.pausedMs / 1000)} paused, not counted` : '', s.outsideMs ? `${clock(s.outsideMs / 1000)} outside the instance` : '']
                        .filter(Boolean)
                        .join('; ')}
                    >
                      {clock(h * 3600)}
                    </td>
                    <td className="mono">{looted(s.motes, s.fragments)}</td>
                    <td className="mono">{perHour(looted(s.motes, s.fragments), h)}</td>
                    <td className="mono">{perHour(haulValue(s.motes, s.fragments), h)}</td>
                    <td>
                      <ConfirmButton
                        className="btn ghost small x-btn"
                        title="Remove from the list"
                        label={`Remove ${s.name} from the list`}
                        question="Remove it?"
                        onConfirm={() => void act('motes:forget', s.id)}
                      >
                        ×
                      </ConfirmButton>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <ShowingSome shown={all ? rows.length : Math.min(rows.length, SESSIONS_SHOWN)} total={rows.length} onAll={() => setAll(true)} />
        </div>
      )}
    </div>
  )
}
