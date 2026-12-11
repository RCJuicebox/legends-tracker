import { useMemo, useState, type ReactNode } from 'react'
import { CharacterPicker } from '../../renderer/src/components/CharacterPicker'
import { api } from '../../renderer/src/api'
import { useInvoke, useVisibleInterval } from '../../renderer/src/hooks'
import { Ago, FilterBox, GameCommand, Info, NumberInput, Pending, SettingsLink, Switch, Tabs, Tip } from '../../renderer/src/components/ui'
import { useActions, useSettled } from '../../renderer/src/state'
import { DEFAULT_ACHIEVEMENT_OPTIONS } from '../../shared/overlays'
import { useRemembered } from '../../renderer/src/remember'
import { showToast } from '../../renderer/src/toast'
import { num, who, wikiUrl } from '../../core/format'
import { itemKey } from '../../core/inventory'
import { heldOf } from '../../core/itemTally'
import { useCharacterChoice } from '../../renderer/src/character'
import { DropsFrom, useCommunityDrops } from '../../renderer/src/components/Community'
import { surestZone, type DropSource } from '../../core/community'
import { EPIC_CLASSES, EPIC_SOURCE, EPIC_URL, tickKey, type EpicList, type EpicState, type WalkView } from './core'
import {
  ANYWHERE,
  classViews,
  everyView,
  filterViews,
  itemRows,
  NO_FILTER,
  pickClasses,
  stepMatch,
  targets,
  type ClassView,
  type CountFrom,
  type EpicFilter,
  type HandInView,
  type StepView
} from './views'

// Goals › Epics (an optional module, Settings › Modules): what to keep for each class's epic quest, as
// the eqlwiki's checklist lists it, with what the character holds of each; Targets, where to hunt for
// what is missing; and Items, where a count is put right. Goals › Quests (spellPage.tsx, its own
// module) is the same page over the spell and gear quests, a tab each, from the same counts and ticks.

type View = 'checklist' | 'targets' | 'items'

const VIEWS: readonly View[] = ['checklist', 'targets', 'items']

/** What sets one checklist page apart from the other: its lists, its words, and how it opens. */
export interface ChecklistPageConfig {
  /** The kind of list it shows. */
  kind: EpicList['kind']
  /** What its remembered choices are kept under ("epics" keeps the names it always had). */
  id: string
  title: string
  /** What its own views are called, when it is a tab of a page (Goals › Quests' "Gear quests"); the title when not. */
  section?: string
  lead: string
  how: ReactNode
  credit: ReactNode
  /** The class pick it opens on: 'mine' (the character's classes) or 'all'. */
  cls: 'mine' | 'all'
  /** The classes its class pick offers; none for lists every class may do (gear quests), and no class pick. */
  classes: readonly string[]
  /** What it says when the classes picked have no list. */
  empty: (picked: string) => string
}

const WHAT_YOU_HOLD = (
  <div>
    <b>What you hold</b> is counted from your log (every copy you looted, kept or stored, less what you handed over or merged away), from your inventory export (
    <code>/outputfile inventory</code>: bags, bank, depot, worn and Storage), or the higher of the two for each item. Copies you had before your log began are put right on the
    Items tab. An item two of the lists shown take is wanted by both, so one of it reads 1/2.
  </div>
)

const TICK_OFF = (
  <div>
    <b>Tick a step off</b> yourself for what no file can see: a piece handed in, a reward quested on another PC, a step you will not do.
  </div>
)

const EPICS: ChecklistPageConfig = {
  kind: 'epic',
  id: 'epics',
  title: 'Epics',
  lead: 'What to keep for each class’s epic quest, and how much of it you hold; where to hunt for the rest.',
  how: (
    <>
      <div>
        <b>The checklist</b> is the eqlwiki’s “Epic Items To Keep” by Manlaan ({EPIC_SOURCE}): what each class’s epic quest takes that can be gathered now, pre-Kunark. A step with
        steps under it is a quest or a craft: its reward in hand covers what makes it, as does the finished epic. ⚠ marks what the wiki has not verified. SEQO reads the same page.
      </div>
      {WHAT_YOU_HOLD}
      {TICK_OFF}
    </>
  ),
  credit: (
    <>
      Checklist from <a href={EPIC_URL}>Epic Items To Keep</a> by Manlaan on eqlwiki.com, which also has each class’s Epic Quest walkthrough; SEQO (RealMaeel) reads the same page.
    </>
  ),
  cls: 'mine',
  classes: EPIC_CLASSES.map((c) => c.cls),
  empty: () => 'No class ticked.'
}

/** The words both checklist pages' How text says alike. */
export const checklistParts = { WHAT_YOU_HOLD, TICK_OFF }

export function Epics() {
  return <ChecklistPage config={EPICS} />
}

type Act = {
  tick: (key: string, on: boolean) => void
  have: (item: string, n: number) => void
}

/** Where other players saw each item drop (the Community data module), or null. */
type Drops = Record<string, DropSource[]> | null

/** The items of every step still to gather, for where other players saw them drop. */
function stillWanted(views: readonly ClassView[]): string[] {
  const out: string[] = []
  const walk = (v: StepView) => {
    if (v.done) return
    if (v.step.item) out.push(v.step.item)
    v.parts.forEach(walk)
  }
  for (const c of views) c.steps.forEach(walk)
  return out
}

/** A checklist page: a kind of list (epics, or spell quests), with the counts, ticks and corrections the Epics module keeps. */
export function ChecklistPage({ config: c, tabs }: { config: ChecklistPageConfig; tabs?: ReactNode }) {
  const chars = useCharacterChoice('inventory', { withLogs: true })
  const character = chars.character
  const q = useInvoke(character ? 'epics:state' : null, [character])
  useVisibleInterval(q.reload, 60_000)
  const [remembered, setView] = useRemembered<View>(`${c.id}.view`, 'checklist')
  // A tab this page no longer has (the Epics page's old Spell quests tab) opens the checklist.
  const view = VIEWS.includes(remembered) ? remembered : 'checklist'
  // The classes ticked are kept for each character; one never ticked opens on the page's own pick (`cls`).
  const [kept, setFilter] = useRemembered<Omit<EpicFilter, 'text'> & { ticked?: Record<string, string[]> }>(`${c.id}.filter`, { cls: c.cls, hideDone: false })
  const [text, setText] = useState('')
  const [from, setFrom] = useRemembered<CountFrom>(`${c.id}.from`, 'both')
  const s = q.data
  const f = useMemo<EpicFilter>(() => ({ ...NO_FILTER, ...kept, text }), [kept, text])

  /** Calls one of the module's channels and shows the state it answers with. */
  const save = async (call: () => Promise<EpicState>) => {
    try {
      q.setData(await call())
    } catch (e) {
      showToast(`Could not save that: ${e instanceof Error ? e.message : String(e)}`, { tone: 'bad' })
    }
  }
  const act: Act = {
    tick: (key, on) => void save(() => api.invoke('epics:tick', character, key, on)),
    have: (item, n) => void save(() => api.invoke('epics:have', character, item, n))
  }

  const mine = useMemo(() => s?.classes ?? [], [s])
  // Without an inventory export there is the log alone.
  const counted: CountFrom = s?.exported ? from : 'log'
  const ticked = useMemo(() => (character && kept.ticked?.[character]) || pickClasses(f, mine, c.kind).map((l) => l.cls), [character, kept.ticked, f, mine, c.kind])
  const tick = (classes: readonly string[]) => character && setFilter({ ...kept, ticked: { ...kept.ticked, [character]: c.classes.filter((x) => classes.includes(x)) } })
  const picked = useMemo(() => pickClasses({ cls: ticked }, mine, c.kind), [ticked, mine, c.kind])
  const views = useMemo(() => (s ? classViews(picked, s, counted) : []), [s, picked, counted])
  const wanted = useMemo(() => stillWanted(views), [views])
  const drops = useCommunityDrops(wanted)

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{c.title}</h1>
          <div className="lead">
            {c.lead} <Info label="How it is worked out" text={c.how} />
          </div>
        </div>
        <div className="actions">
          <CharacterPicker character={character} available={chars.available} onPick={chars.setCharacter} />
        </div>
      </div>
      {tabs}

      {!chars.ready ? (
        <Pending error={chars.error} retry={chars.reload} what="your characters" />
      ) : !character ? (
        <div className="card empty">
          No character yet. Choose the game folder on <SettingsLink tab="logs">Settings › Game and logs</SettingsLink>, then play with logging on (/log on).
        </div>
      ) : !s ? (
        <Pending error={q.error} retry={q.reload} doing={`Reading ${who(character)}’s log`} />
      ) : (
        <>
          <Tabs
            className="mb-16"
            label={`${c.section ?? c.title} view`}
            value={view}
            onChange={setView}
            tabs={[
              ['checklist', 'Checklist'],
              ['targets', 'Targets'],
              ['items', 'Items']
            ]}
          />
          <Sources s={s} from={from} onFrom={setFrom} />
          <InGame />
          {view !== 'items' && (c.classes.length > 0 || view === 'checklist') && (
            <div className="card stack gap-12 mb-16">
              {c.classes.length > 0 && (
                <div className="row" style={{ alignItems: 'flex-start' }}>
                  <fieldset className="epic-classes grow">
                    <legend className="sr-only">Classes</legend>
                    {c.classes.map((cls) => (
                      <label key={cls} className={`row tight small${mine.includes(cls) ? ' yours' : ''}`} title={mine.includes(cls) ? `${cls}: one of your classes` : undefined}>
                        <input type="checkbox" checked={ticked.includes(cls)} onChange={(e) => tick(e.target.checked ? [...ticked, cls] : ticked.filter((x) => x !== cls))} />
                        {cls}
                      </label>
                    ))}
                  </fieldset>
                  <div className="row tight">
                    {mine.length > 0 && (
                      <button className="btn ghost small" onClick={() => tick(mine)} title={`Tick ${mine.join(', ')} alone`}>
                        Yours
                      </button>
                    )}
                    <button className="btn ghost small" onClick={() => tick(c.classes)}>
                      All
                    </button>
                    <button className="btn ghost small" onClick={() => tick([])}>
                      None
                    </button>
                  </div>
                </div>
              )}
              {view === 'checklist' && (
                <div className="row">
                  <FilterBox placeholder="Find an item, mob, zone or quest…" label="Find an item, mob, zone or quest" value={text} onChange={setText} width={260} />
                  <label className="row tight small" title="What is left to gather: a step in hand, ticked off or covered is hidden">
                    <Switch on={f.hideDone} onChange={(v) => setFilter({ ...kept, hideDone: v })} />
                    Hide what is done
                  </label>
                </div>
              )}
            </div>
          )}
          {view === 'checklist' ? (
            <Checklist views={views} f={f} act={act} drops={drops} empty={ticked.length || !c.classes.length ? c.empty(ticked.join(' or ')) : 'No class ticked.'} />
          ) : view === 'targets' ? (
            <Targets views={views} drops={drops} />
          ) : (
            <Items s={s} kind={c.kind} filter={text} onText={setText} onHave={act.have} />
          )}
          <div className="faint small mb-16">{c.credit}</div>
        </>
      )}
    </>
  )
}

/** Where the counts come from, and how old the export is. */
function Sources({ s, from, onFrom }: { s: EpicState; from: CountFrom; onFrom: (v: CountFrom) => void }) {
  return (
    <div className="row small mb-16">
      <label className="row tight">
        Count items from
        <select value={s.exported ? from : 'log'} disabled={!s.exported} onChange={(e) => onFrom(e.target.value as CountFrom)}>
          <option value="both">Both (the higher of the two)</option>
          <option value="log">Your log</option>
          <option value="export">The inventory export</option>
        </select>
      </label>
      <span className="faint">
        {s.exported ? (
          <>
            {s.exported.file}, written <Ago t={s.exported.modified} />: <GameCommand cmd="/outputfile inventory" /> writes it again.
          </>
        ) : (
          <>
            No inventory export: <GameCommand cmd="/outputfile inventory" /> in game counts your bags and bank too.
          </>
        )}
      </span>
    </div>
  )
}

/**
 * What is said in game of the zone the player is in: the pieces still wanted there, on zoning in (the
 * alert overlay) and on the achievements overlay's "Wanted here" (the switch under Settings › Overlays,
 * here too). Both pages share them, as they share the drop cue.
 */
function InGame() {
  const q = useInvoke('epics:zoneAlert')
  const { patchSettings } = useActions()
  const achOverlay = useSettled((s) => s.settings.overlays.find((o) => o.kind === 'achievements'))
  const onOverlay = (achOverlay?.achievements ?? DEFAULT_ACHIEVEMENT_OPTIONS).epics ?? true
  const setOnOverlay = (on: boolean) =>
    void patchSettings((s) => ({
      ...s,
      overlays: s.overlays.map((o) => (o.kind === 'achievements' ? { ...o, achievements: { ...DEFAULT_ACHIEVEMENT_OPTIONS, ...o.achievements, epics: on } } : o))
    }))
  const setZoneAlert = async (on: boolean) => {
    try {
      q.setData(await api.invoke('epics:zoneAlert', on))
    } catch (e) {
      showToast(`Could not save that: ${e instanceof Error ? e.message : String(e)}`, { tone: 'bad' })
    }
  }
  return (
    <div className="row small mb-16">
      <span>In game:</span>
      <label
        className="row tight"
        title="When you zone into a zone where a piece your classes still need comes from, the alert overlay says which: “Epic pieces here: Ghoulbane (Shadow Knight)”. Zoning back in within 10 minutes says nothing again."
      >
        <Switch on={q.data ?? true} disabled={q.data === null} label="Say the pieces wanted when you zone in" onChange={(v) => void setZoneAlert(v)} />
        Say what is wanted when you zone in
      </label>
      {achOverlay && (
        <label
          className="row tight"
          title="“Wanted here” on the achievements overlay: the pieces still needed from the zone you are in, for every character (the switch under Settings › Overlays)"
        >
          <Switch on={onOverlay} onChange={setOnOverlay} />
          Wanted here on the overlay
        </label>
      )}
      {achOverlay && onOverlay && !achOverlay.visible && <span className="faint">the achievements overlay is hidden: show it on Settings › Overlays</span>}
    </div>
  )
}

/** Each list picked (a class's epic, or a spell quest): what finishes it, how far along its pieces are, and its steps as a tree. */
function Checklist({ views, f, act, drops, empty }: { views: readonly ClassView[]; f: EpicFilter; act: Act; drops: Drops; empty: string }) {
  if (!views.length) return <div className="card empty">{empty}</div>
  return (
    <div className="stack mb-16">
      {views.map((c) => {
        const shown = filterViews(c.steps, f)
        const pct = Math.round(c.near * 100)
        return (
          <div key={c.key} className="card epic-class">
            <h2>
              {c.spell ? (
                <>
                  <span>{c.spell.name}</span>
                  <span className="muted small">
                    {c.cls} level {c.spell.level} · <a href={wikiUrl(c.spell.page)}>{c.spell.page}</a>
                  </span>
                </>
              ) : c.gear ? (
                <>
                  <span>{c.gear.name}</span>
                  <span className="muted small">
                    {c.cls}
                    {c.walk && c.walk.length > 1 ? `, ${c.walk.length} quests in order` : ''}
                  </span>
                </>
              ) : (
                <>
                  <span>{c.cls}</span>
                  <span className="muted small">{c.epic.length ? c.epic.join(' and ') : 'epic not on the wiki yet'}</span>
                </>
              )}
              {c.finished && (
                <Tip className="chip ok" text={`${c.finished} is in your bags or bank: nothing more is needed`}>
                  Finished
                </Tip>
              )}
              <span className="spacer" />
              {c.pieces > 0 && (
                <span className="epic-bar-wrap" title={`${c.done} of ${c.pieces} ${c.walk ? 'steps' : 'pieces'} in hand, ticked off or covered`}>
                  <span className="small mono">
                    {num(c.done)}/{num(c.pieces)}
                  </span>
                  <span
                    className="epic-bar"
                    role="progressbar"
                    aria-label={`${c.spell?.name ?? c.gear?.name ?? c.cls}: ${c.done} of ${c.pieces} ${c.walk ? 'steps' : 'pieces'}`}
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <span style={{ width: `${pct}%` }} />
                  </span>
                </span>
              )}
            </h2>
            {c.walk ? (
              <Walkthrough c={c} walk={c.walk} f={f} act={act} drops={drops} />
            ) : !c.steps.length ? (
              <div className="faint small">The wiki has nothing confirmed to gather for this class yet.</div>
            ) : !shown.length ? (
              <div className="faint small">Nothing matches{f.hideDone ? ': every step is done' : ''}.</div>
            ) : (
              <ul className="epic-steps">
                {shown.map((v) => (
                  <StepRow key={v.name} v={v} act={act} drops={drops} />
                ))}
              </ul>
            )}
          </div>
        )
      })}
    </div>
  )
}

/**
 * A gear quest as its walkthrough: each quest of the chain in order, its steps numbered in the order
 * they are done, each saying what to do and what it gives. Done is what the checklist says: ticked, in
 * hand, or covered by what a later step gave.
 */
function Walkthrough({ c, walk, f, act, drops }: { c: ClassView; walk: readonly WalkView[]; f: EpicFilter; act: Act; drops: Drops }) {
  const by = new Map(everyView(c.steps).map((v) => [v.name, v]))
  return (
    <ol className="walk-parts">
      {walk.map((part, i) => {
        const steps = part.steps.flatMap((name) => by.get(name) ?? [])
        const done = steps.filter((v) => v.done).length
        const shown = steps.map((v, n) => ({ v, n: n + 1 })).filter(({ v }) => stepMatch(v.step, f.text) && !(f.hideDone && v.done))
        return (
          <li key={part.page} className={`walk-part${done === steps.length ? ' done' : ''}`}>
            <h3>
              <span>
                {walk.length > 1 ? `${i + 1}. ` : ''}
                <a href={wikiUrl(part.page)} title="Its eqlwiki page">
                  {part.page}
                </a>
              </span>
              <span className="muted small">level {part.level}+</span>
              <span className="spacer" />
              {done === steps.length ? (
                <span className="chip pill ok">Done</span>
              ) : (
                <span className="small mono" title={`${done} of ${steps.length} steps done`}>
                  {num(done)}/{num(steps.length)}
                </span>
              )}
            </h3>
            <div className="small muted walk-intro">{part.intro}</div>
            {shown.length ? (
              <ol className="walk-steps">
                {shown.map(({ v, n }) => (
                  <WalkRow key={v.name} v={v} n={n} act={act} drops={drops} />
                ))}
              </ol>
            ) : (
              <div className="faint small">{f.text ? 'Nothing matches.' : 'Every step is done.'}</div>
            )}
          </li>
        )
      })}
    </ol>
  )
}

/** A walkthrough step: its tick and number, what to do, where, and what it gives (with how many are held). */
function WalkRow({ v, n, act, drops }: { v: StepView; n: number; act: Act; drops: Drops }) {
  const st = v.step
  const h = v.handIns
  return (
    <li className={`walk-step${v.done ? ' done' : ''}`}>
      <input
        type="checkbox"
        checked={v.ticked}
        aria-label={`Tick off step ${n}: ${v.name}`}
        title={v.ticked ? 'Ticked off by you: untick it' : 'Tick it off yourself: a turn-in, a faction or a reward no file can see'}
        onChange={(e) => act.tick(tickKey(v.list, st), e.target.checked)}
      />
      <span className="walk-n mono">{n}</span>
      <div className="walk-body">
        <div>
          {st.unverified && (
            <Tip className="warn-text" text="The wiki is not sure of this step">
              ⚠{' '}
            </Tip>
          )}
          {st.how}
        </div>
        <div className="small muted">
          {[st.zone, st.note].filter(Boolean).join(' · ')}
          {st.item && !v.done && drops?.[st.item] && (
            <>
              {st.zone || st.note ? ' · ' : ''}
              <DropsFrom sources={drops[st.item]} />
            </>
          )}
        </div>
        {h && <HandInLine h={h} />}
      </div>
      <div className="walk-gives">
        {st.item && (
          <>
            <span className="muted small">gives </span>
            <a href={wikiUrl(st.item)} title="Its eqlwiki page">
              {st.item}
            </a>
            {!v.ticked && !v.covered && (
              <Tip className={`chip pill${v.have >= st.qty ? ' ok' : ''}`} text={`${num(v.have)} held`}>
                {num(Math.min(v.have, st.qty))}/{num(st.qty)}
              </Tip>
            )}
          </>
        )}
        {v.ticked ? (
          <span className="chip pill ok">Ticked off</span>
        ) : v.covered ? (
          <Tip className="chip pill ok" text={`${v.covered}: a later step took what this one gave`}>
            ✔ {v.covered}
          </Tip>
        ) : null}
      </div>
    </li>
  )
}

/**
 * A faction step's line: where the character stands with the faction (its factions export and the log
 * since, with its race, class and deity modifiers), about how many hand-ins are left to the con the step
 * wants, and whether what it holds covers them.
 */
function HandInLine({ h }: { h: HandInView }) {
  const target = h.reachWord
  const now = h.now
  const band = now?.band
  // Without a standing, what is held is set against the wiki's count from no faction.
  const goal = now ? now.left : h.fromNone
  return (
    <div className="small walk-handins">
      {now ? (
        <Tip
          text={`From ${now.file}, written ${new Date(now.written).toLocaleString()}, and what your log saw since${now.modified ? ', with your race, class and deity modifiers: what NPCs con' : ' (no race on the character’s record, so no modifiers)'}. Type /outputfile faction in game to bring it up to date.`}
        >
          <span className="muted">{h.faction} </span>
          <span className={`chip${band?.tone === 'plain' ? '' : ` ${band?.tone}`}`}>{band?.word}</span> <span className="mono">{num(now.con)}</span>
        </Tip>
      ) : (
        <span className="muted">
          Where you stand is not known: <GameCommand cmd="/outputfile faction" /> in game says.
        </span>
      )}
      {now &&
        (h.reached ? (
          <span className="muted"> · {target} reached</span>
        ) : (
          <span className="muted">
            {' '}
            · about {num(now.left)} hand-ins to {target}
          </span>
        ))}
      {!h.reached && (
        <>
          <span className="muted"> · you hold </span>
          {h.items.map((i, k) => (
            <span key={i.item}>
              {k > 0 ? ', ' : ''}
              <b className="mono">{num(i.have)}</b>{' '}
              <a href={wikiUrl(i.item)} title={`Its eqlwiki page; ${i.per === 1 ? 'one' : i.per} a hand-in`}>
                {i.item}
              </a>
            </span>
          ))}{' '}
          <Tip
            className={`chip pill${h.held >= goal ? ' ok' : h.held > 0 ? ' warn' : ''}`}
            text={
              now
                ? `${num(h.held)} hand-ins held, of about ${num(now.left)} still to go at +${h.gain} each (the wiki’s count)`
                : `${num(h.held)} hand-ins held; the wiki counts about ${num(h.fromNone)} from no faction`
            }
          >
            {h.held >= goal ? `${num(h.held)} hand-ins: enough` : now ? `${num(h.held)} of ~${num(now.left)} hand-ins` : `${num(h.held)} of ~${num(h.fromNone)} hand-ins`}
          </Tip>
        </>
      )}
    </div>
  )
}

/** A step: its tick, its name and count, how it comes, and its parts under it. */
function StepRow({ v, act, drops }: { v: StepView; act: Act; drops: Drops }) {
  const st = v.step
  const key = tickKey(v.list, st)
  const where = [st.how, st.zone].filter(Boolean).join(' · ')
  const count = st.item ? (v.need > 0 ? `${num(Math.min(v.have, v.need))}/${num(v.need)}` : v.done && !v.ticked ? `${num(v.have)}/${num(st.qty)}` : '') : ''
  return (
    <li className={`epic-step${v.done ? ' done' : ''}`}>
      <div className="epic-step-row" style={{ paddingLeft: v.depth * 22 }}>
        <input
          type="checkbox"
          checked={v.ticked}
          aria-label={`Tick off ${v.name}`}
          title={v.ticked ? 'Ticked off by you: untick it' : 'Tick it off yourself: a turn-in, a craft or a reward no file can see'}
          onChange={(e) => act.tick(key, e.target.checked)}
        />
        <span className="epic-step-name">
          {st.item ? (
            <>
              <a href={wikiUrl(st.item)} title="Its eqlwiki page">
                {st.item}
              </a>
              {st.label && <span className="muted"> ({st.label})</span>}
            </>
          ) : (
            <b>{st.quest}</b>
          )}
          {st.qty > 1 && <span className="muted"> ×{st.qty}</span>}
        </span>
        {count && (
          <Tip
            className={`chip pill${v.enough ? ' ok' : v.have > 0 ? ' warn' : ''}`}
            text={v.shared ? `${num(v.have)} held; ${num(v.need)} wanted between the classes shown` : `${num(v.have)} held of ${num(v.need || st.qty)} needed`}
          >
            {count}
            {v.shared ? ' shared' : ''}
          </Tip>
        )}
        {v.ticked ? (
          <span className="chip pill ok">Ticked off</span>
        ) : v.covered ? (
          <Tip className="chip pill ok" text={`${v.covered}: this only exists to make it`}>
            ✔ {v.covered}
          </Tip>
        ) : null}
        <span className="small muted epic-step-how">
          {st.unverified && (
            <Tip className="warn-text" text="The wiki marks this entry unverified">
              ⚠{' '}
            </Tip>
          )}
          {where}
          {st.note && <span className="faint"> · {st.note}</span>}
          {st.item && !v.done && drops?.[st.item] && (
            <>
              {where || st.note ? ' · ' : ''}
              <DropsFrom sources={drops[st.item]} />
            </>
          )}
        </span>
      </div>
      {v.parts.length > 0 && (
        <ul className="epic-steps">
          {v.parts.map((p) => (
            <StepRow key={p.name} v={p} act={act} drops={drops} />
          ))}
        </ul>
      )}
    </li>
  )
}

/** Where to hunt: each zone, and what it gives that the classes shown are missing. */
function Targets({ views, drops }: { views: readonly ClassView[]; drops: Drops }) {
  // A piece the wiki gives no zone goes where other players saw it drop most surely, if not on few kills.
  const list = useMemo(() => targets(views, (item) => surestZone(drops?.[item])), [views, drops])
  if (!list.length) return <div className="card empty">Nothing to hunt: every piece the classes shown take is in hand, ticked off or covered.</div>
  return (
    <div className="stack mb-16">
      {list.map((t) => (
        <div key={t.zone} className="card">
          <h2>
            {t.zone}
            <span className="spacer" />
            <span className="faint small">
              {t.rows.length} piece{t.rows.length === 1 ? '' : 's'}
            </span>
          </h2>
          {t.zone === ANYWHERE && (
            <div className="faint small mb-8">
              The wiki names no zone: bought, crafted, or from mobs found in many zones.{drops ? ' 🌐 says where other players saw it drop.' : ''}
            </div>
          )}
          <table className="table epic-target-table">
            <tbody>
              {t.rows.map((r) => (
                <tr key={r.name}>
                  <td>
                    <b>{r.name}</b>
                    {r.unverified && <span className="warn-text"> ⚠</span>}
                    {r.byPlayers && (
                      <Tip className="faint small" text="The wiki names no zone for it: placed where other players saw it drop">
                        {' '}
                        🌐
                      </Tip>
                    )}
                    {r.note && <span className="faint small"> · {r.note}</span>}
                  </td>
                  <td className="mono">
                    {num(r.have)}/{num(r.need)}
                  </td>
                  <td className="small">
                    {r.how}
                    {drops?.[r.name] && (
                      <div>
                        <DropsFrom sources={drops[r.name]} />
                      </div>
                    )}
                  </td>
                  <td className="small faint">{r.classes.join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  )
}

/** Every item the steps take, who takes it and how many are held: the place to put a count right. */
function Items({
  s,
  kind,
  filter,
  onText,
  onHave
}: {
  s: EpicState
  kind: EpicList['kind']
  filter: string
  onText: (v: string) => void
  onHave: (item: string, have: number) => void
}) {
  const rows = useMemo(() => {
    const words = filter.toLowerCase().split(/\s+/).filter(Boolean)
    return itemRows(kind).filter((r) => words.every((w) => [r.name, r.how, r.zone ?? '', ...r.classes].join(' ').toLowerCase().includes(w)))
  }, [filter, kind])
  return (
    <>
      <div className="card row mb-16">
        <FilterBox placeholder="Find an item, mob, zone or class…" label="Find an item, mob, zone or class" value={filter} onChange={onText} width={260} />
      </div>
      <div className="card mb-16">
        <p className="hint">
          Your log counts what you looted, handed over and merged since it began; the inventory export, what it saw in your bags, bank, depot, worn and Storage. Type what you hold
          where the log’s count is wrong: the log goes on counting from your number.
        </p>
        <table className="table">
          <thead>
            <tr>
              <th>Item</th>
              <th>Where</th>
              <th>Your log</th>
              <th>Export</th>
              <th>Taken by</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const k = itemKey(r.name)
              const fixed = s.adjust[k] !== undefined
              return (
                <tr key={k}>
                  <td>
                    <b>{r.name}</b>
                    {r.kind !== 'piece' && <span className="faint small"> · the {r.kind === 'gear' ? 'reward' : r.kind}</span>}
                  </td>
                  <td className="small">{[r.how, r.zone].filter(Boolean).join(' · ')}</td>
                  <td>
                    <span className="row tight">
                      <NumberInput value={heldOf(s, r.name)} min={0} max={9999} width={64} label={`${r.name} held`} onChange={(n) => n !== undefined && onHave(r.name, n)} />
                      {fixed && (
                        <Tip className="faint small" text={`Your log counts ${num(s.logged[k] ?? 0)}; you said otherwise. Type that number to go back to the log’s count.`}>
                          set by you
                        </Tip>
                      )}
                    </span>
                  </td>
                  <td className="mono">{s.exported ? num(s.exported.counts[k] ?? 0) : '—'}</td>
                  <td className="small">{r.classes.join(', ')}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}
