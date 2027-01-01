import { useMemo, useState, type KeyboardEvent, type ReactNode } from 'react'
import { LEVEL_CAP } from '../../shared/game/levels'
import { CharacterPicker } from '../../renderer/src/components/CharacterPicker'
import { api } from '../../renderer/src/api'
import { useInvoke, useVisibleInterval } from '../../renderer/src/hooks'
import { Ago, ConfirmButton, Info, Pending, SettingsLink, Tabs, Tip } from '../../renderer/src/components/ui'
import { useRemembered } from '../../renderer/src/remember'
import { showToast } from '../../renderer/src/toast'
import { useCharacterChoice } from '../../renderer/src/character'
import { day, num, who } from '../../core/format'
import type { ClassId } from '../../shared/game/classes'
import {
  COMPLETIONIST,
  RACE_COMPLETIONIST,
  MAX_MAINS,
  REINC_CLASSES,
  REINC_RACES,
  REINC_RANKS,
  XP_PENALTY_PER_RANK,
  classKey,
  lastReincarnated,
  makePlan,
  reincTimes,
  rankedLines,
  raceKey,
  reincarnationsLeft,
  reincClass,
  trioNotes,
  type ClassLevel,
  type LevelRun,
  type LineRank,
  type PlanStage,
  type PlannedReinc,
  type PriorityEntry,
  type RaceLevel,
  type ReincClass,
  type ReincKey,
  type ReincState
} from './core'

// Goals › Reincarnation (an optional module, Settings › Modules): Progress, a bar of three ranks for
// every class and race AA, read from the log or set by hand; Setup, the player's priority list and
// levelling choices; Planner, the plan made from them: the reincarnations the list asks for, and before
// each the trios to level as, chosen for the least XP penalty (core.ts's makePlan).

type View = 'progress' | 'setup' | 'plan'

const HOW = (
  <>
    <div>
      <b>Reincarnating</b> takes a Token of Reincarnation and a three-class loadout at level {LEVEL_CAP}. It sets the race and the three classes back to level 1 and gives a rank in
      each one’s Reincarnation AA. Each AA has three ranks; a class’s third adds an activated ability (they all share one timer). Class Completionist goes up a rank each time every
      class AA reaches the next one, and Race Completionist each time every race AA does. The first reincarnation also turns the hard caps on the seven stats into soft caps (the
      2026-11-10 patch notes, and the game’s own window).
    </div>
    <div>
      <b>Ranks</b> are read from your log as the game writes them (“You have gained the ability …”, “You have improved …”), the same lines Stats › AAs reads. Click a bar’s parts to
      set a rank by hand; a rank the log sees later wins over yours.
    </div>
    <div>
      <b>What each AA does</b> is the game’s text at rank 1, shortened. The patch notes say ranks 2 and 3 are stronger but not by how much. Stances are eqlwiki’s Stances &amp;
      Invocations table; a class’s mana stat is the Stats page’s rule (WIS for priests, Paladin, Ranger and Beastlord; INT for the other classes with mana).
    </div>
    <div>
      <b>The plan</b> is made from your order of the classes and of the races (on Setup) each time the page draws, so a reincarnation your log shows (or you say you made) moves it
      on by itself. Since Kunark raised the cap to {LEVEL_CAP} (2026-12-08), every class and race counts as below it until you say otherwise (Levelled on the plan, or the chips on
      Setup). A reincarnation takes three classes and a race at {LEVEL_CAP} and sets all four to level 1; then one levelling trio, as that race: your chosen class (in every
      levelling trio) and two of the classes at level 1. Your main classes (on Setup) go first, and a main class never waits for the next reincarnation; then one class with a
      stance (evasive or defensive) if it adds no XP penalty; then the classes that have waited at level 1 longest, oldest reincarnation first. Between classes that waited as long:
      those still short of rank 3 first, then the least XP penalty, then evasive stance (else defensive). When none of them has a stance, a class at {LEVEL_CAP} that has one takes
      the place of the one that waited least (never a main’s). The third waits at level 1 for a later trio. When three or more classes wait at level 1, a second levelling trio
      comes before the next reincarnation to catch up (never a third), but only when it levels two of them with a stance: one that would level a class alone waits for the next
      reincarnation. After the last reincarnation, two classes level together without a stance. When too few classes are at {LEVEL_CAP} for the next reincarnation, another
      levelling trio comes first. A trio never levels a class from 1 beside one that is at 50 already: classes at level 1 go together, with the race just reincarnated when there is
      one, and classes at 50 go together. Every levelling trio plays a race below {LEVEL_CAP}, so races level along the way: the one a reincarnation just set to level 1, else the
      one the next reincarnation needs, else the next in your order (those adding no XP penalty first). After the last reincarnation, levelling trios bring every class and race
      back to {LEVEL_CAP}. A reincarnation sets its classes and race to level 1, and Levelled on a trio sets them back to {LEVEL_CAP}; the level chips on Setup correct a class or
      race by hand.
    </div>
    <div>
      <b>The XP penalty</b>: levels 1–{LEVEL_CAP} take {XP_PENALTY_PER_RANK}% more experience for each time a class or race was reincarnated, past rank 3 too, only while you play
      it. Measured from a log, the same mob at the same level kill for kill: a trio and race’s first reincarnation cost {XP_PENALTY_PER_RANK}% and the second{' '}
      {2 * XP_PENALTY_PER_RANK}%, not four times that, so the four lines do not add up: this page counts the most-reincarnated of the classes and race you play. That is why the
      plan spreads the extra reincarnations the races need over the classes reincarnated least, and lets your chosen class take a turn only while that leaves it below the
      most-reincarnated class.
    </div>
  </>
)

/** A loadout or plan's XP penalty as a chip, with what it means. */
function PenaltyTag({ pct, raceOpen }: { pct: number; raceOpen?: boolean }) {
  const text = pct
    ? `Levels 1–${LEVEL_CAP} take ${pct}% more experience: ${XP_PENALTY_PER_RANK}% for each time the most-reincarnated of these classes and race was reincarnated.${raceOpen ? ' The race is not chosen yet, so it could be more.' : ''}`
    : `No Reincarnation ranks among these${raceOpen ? ' classes yet (the race is not chosen)' : ' classes and race'}, so no XP penalty.`
  return (
    <Tip className={`chip pill rc-tag ${pct ? 'xp' : 'none'}`} text={text}>
      {pct ? `XP ${raceOpen ? '≥ ' : ''}+${pct}%` : raceOpen ? 'No class XP penalty' : 'No XP penalty'}
    </Tip>
  )
}

const STANCE_TIP = {
  evasive: 'Evasive stance: a 95% chance to evade attacks, paid for in endurance.',
  defensive: 'Defensive stance: half the melee damage and a fifth less spell damage, paid for in endurance.'
} as const

/** A class's notes as chips: its stances and its mana stat. */
function ClassTags({ c }: { c: ReincClass }) {
  return (
    <span className="rc-tags">
      {c.stances.map((s) => (
        <Tip key={s} className={`chip pill rc-tag ${s}`} text={STANCE_TIP[s]}>
          {s === 'evasive' ? 'Evasive' : 'Defensive'}
        </Tip>
      ))}
      {c.mana && (
        <Tip className={`chip pill rc-tag ${c.mana.toLowerCase()}`} text={`Its mana comes from ${c.mana === 'WIS' ? 'wisdom' : 'intelligence'}.`}>
          {c.mana}
        </Tip>
      )}
    </span>
  )
}

/** Three parts: done, planned, still open. Clicking part n sets the rank to n (or n − 1 when it already is n). */
function RankBar({ name, rank, planned, onRank }: { name: string; rank: LineRank; planned: number; onRank: (rank: number | null) => void }) {
  const parts = Array.from({ length: REINC_RANKS }, (_, i) => (i < rank.rank ? 'done' : i < rank.rank + planned ? 'planned' : 'open'))
  return (
    <span className="rc-bar" role="group" aria-label={`${name}: rank ${rank.rank} of ${REINC_RANKS}`}>
      {parts.map((p, i) => {
        const n = i + 1
        const next = rank.rank === n ? n - 1 : n
        return (
          <button
            key={i}
            className={`rc-part ${p}`}
            onClick={() => onRank(next)}
            aria-label={`Set ${name} to rank ${next}`}
            title={`Rank ${n}: ${p === 'done' ? 'done' : p === 'planned' ? 'planned' : 'not yet'}. Click to set rank ${next} by hand.`}
          />
        )
      })}
    </span>
  )
}

/** Where a rank comes from, when it is not plain: set by hand over the log's, with a way back. */
function RankFrom({ rank, onRank }: { rank: LineRank; onRank: (rank: number | null) => void }) {
  if (rank.from !== 'hand') return <span />
  return (
    <button className="link-button small faint" onClick={() => onRank(null)} title={`Set by hand. Your log says rank ${rank.logged}: click to go back to it.`}>
      by hand ↺
    </button>
  )
}

/** How many of the plan's reincarnations take each line. */
function plannedCounts(stages: readonly PlanStage[]): Partial<Record<ReincKey, number>> {
  const out: Partial<Record<ReincKey, number>> = {}
  for (const { reinc: p } of stages) {
    if (!p) continue
    for (const c of p.classes) out[classKey(c)] = (out[classKey(c)] ?? 0) + 1
    if (p.race) out[raceKey(p.race)] = (out[raceKey(p.race)] ?? 0) + 1
  }
  return out
}

const NO_RANK: LineRank = { rank: 0, from: 'none', logged: 0 }

function Completionist({ name, rank, children }: { name: string; rank: number; children: ReactNode }) {
  const short = name.replace('Reincarnation: ', '')
  return (
    <div className="card row">
      <b>{short}</b>
      <span className="rc-bar static" aria-label={`${short}: rank ${rank} of ${REINC_RANKS}`}>
        {Array.from({ length: REINC_RANKS }, (_, i) => (
          <span key={i} className={`rc-part ${i < rank ? 'done' : 'open'}`} />
        ))}
      </span>
      <span className="small faint">{children}</span>
    </div>
  )
}

function Progress({ s, stages, onRank }: { s: ReincState; stages: PlanStage[]; onRank: (key: ReincKey, rank: number | null) => void }) {
  const planned = useMemo(() => plannedCounts(stages), [stages])
  const left = (k: ReincKey) => Math.max(0, Math.min(planned[k] ?? 0, REINC_RANKS - (s.ranks[k]?.rank ?? 0)))
  return (
    <div className="stack gap-16">
      <Completionist name={COMPLETIONIST.name} rank={s.completionist}>
        {COMPLETIONIST.passive} ({COMPLETIONIST.first} at rank 1); it also brings {COMPLETIONIST.active}.
      </Completionist>
      <Completionist name={RACE_COMPLETIONIST.name} rank={s.raceCompletionist}>
        {RACE_COMPLETIONIST.passive} ({RACE_COMPLETIONIST.first} at rank 1). Counted without Drakkin, which the page leaves out.
      </Completionist>
      <div className="rc-cols">
        <div className="card">
          <h3>Classes</h3>
          <div className="rc-list">
            {REINC_CLASSES.map((c) => {
              const k = classKey(c.id)
              const r = s.ranks[k] ?? NO_RANK
              return (
                <div className="rc-row" key={c.id}>
                  <span className="rc-name">
                    <Tip text={`${c.passive}: ${c.first} at rank 1. Rank 3 adds ${c.active.name}: ${c.active.does}`}>{c.name}</Tip>
                  </span>
                  <ClassTags c={c} />
                  <RankBar name={c.name} rank={r} planned={left(k)} onRank={(n) => onRank(k, n)} />
                  <span className="rc-note small faint">
                    {c.passive} <span className="mono">({c.first})</span>
                    {r.rank >= REINC_RANKS ? ` · ${c.active.name}` : ''}
                  </span>
                  <RankFrom rank={r} onRank={(n) => onRank(k, n)} />
                </div>
              )
            })}
          </div>
        </div>
        <div className="card">
          <h3>Races</h3>
          <div className="rc-list races">
            {REINC_RACES.map((x) => {
              const k = raceKey(x.race)
              const r = s.ranks[k] ?? NO_RANK
              return (
                <div className="rc-row" key={x.race}>
                  <span className="rc-name">{x.race}</span>
                  <RankBar name={x.race} rank={r} planned={left(k)} onRank={(n) => onRank(k, n)} />
                  <span className="rc-note small faint">
                    {x.passive} <span className="mono">({x.first})</span>
                  </span>
                  <RankFrom rank={r} onRank={(n) => onRank(k, n)} />
                </div>
              )
            })}
          </div>
        </div>
      </div>
      <div className="small faint">
        <span className="rc-part done inline" /> done <span className="rc-part planned inline" /> planned <span className="rc-part open inline" /> not yet
      </div>
    </div>
  )
}

/** A line's name: the class's, or the race. */
const lineName = (k: ReincKey) => (k.startsWith('class:') ? reincClass(k.slice(6) as ClassId).name : k.slice(5))

/**
 * Every class (or every race) as numbered tiles, 1 first. Drag a tile to its place; for the keyboard,
 * focus a tile's number and move it with Ctrl+arrows.
 */
function RankList({
  title,
  hint,
  order,
  rankOf,
  tags,
  onChange
}: {
  title: string
  hint: ReactNode
  order: ReincKey[]
  rankOf: (k: ReincKey) => number
  tags?: (k: ReincKey) => ReactNode
  onChange: (order: ReincKey[]) => void
}) {
  const [drag, setDrag] = useState<ReincKey | null>(null)
  const [over, setOver] = useState<number | null>(null)

  /** Moves a tile to sit before the one now at `at` (the end when `at` is the length). */
  const place = (key: ReincKey, at: number) => {
    const from = order.indexOf(key)
    const rest = order.filter((k) => k !== key)
    const i = from < at ? at - 1 : at
    const next = [...rest.slice(0, i), key, ...rest.slice(i)]
    if (next.some((k, j) => k !== order[j])) onChange(next)
  }
  const end = () => {
    setDrag(null)
    setOver(null)
  }
  const keys = (i: number, key: ReincKey) => (e: KeyboardEvent) => {
    if (e.ctrlKey && (e.key === 'ArrowLeft' || e.key === 'ArrowUp') && i > 0) place(key, i - 1)
    else if (e.ctrlKey && (e.key === 'ArrowRight' || e.key === 'ArrowDown') && i < order.length - 1) place(key, i + 2)
    else return
    e.preventDefault()
  }

  return (
    <div className="card">
      <h3>{title}</h3>
      <div className="small faint mb-8">{hint}</div>
      <ol className="rc-tiles" aria-label={`${title}, first first`}>
        {order.map((k, i) => {
          const held = rankOf(k)
          return (
            <li
              key={k}
              className={`rc-tile${drag === k ? ' dragging' : ''}${over === i ? (drag && order.indexOf(drag) < i ? ' drop-after' : ' drop-before') : ''}${held >= REINC_RANKS ? ' done' : ''}`}
              draggable
              onDragStart={(ev) => {
                ev.dataTransfer.effectAllowed = 'move'
                ev.dataTransfer.setData('text/plain', k)
                setDrag(k)
              }}
              onDragEnd={end}
              onDragOver={(ev) => {
                if (!drag) return
                ev.preventDefault()
                if (over !== i) setOver(i)
              }}
              onDrop={(ev) => {
                ev.preventDefault()
                // Dropped on a tile further down, it goes after it; further up, before it.
                if (drag) place(drag, order.indexOf(drag) < i ? i + 1 : i)
                end()
              }}
              title="Drag to move it."
            >
              <button
                className="rc-tile-num mono"
                onKeyDown={keys(i, k)}
                aria-label={`${lineName(k)}, number ${i + 1} of ${order.length}: Ctrl+arrows move it`}
                title="Drag the tile to move it, or focus this and use Ctrl+arrows."
              >
                {i + 1}
              </button>
              <span className="rc-tile-body">
                <b>{lineName(k)}</b>
                <span className="small faint">
                  rank {held}
                  {held >= REINC_RANKS ? ', done' : ''}
                </span>
                {tags?.(k)}
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/** The two rankings, every class and every race; the plan builds the trios from them. */
function PriorityLists({ s, onPriority }: { s: ReincState; onPriority: (list: PriorityEntry[]) => void }) {
  const order = useMemo(() => rankedLines(s.priority), [s.priority])
  const classes = order.classes.map(classKey)
  const races = order.races.map(raceKey)
  const left = reincarnationsLeft(s.ranks)
  const rankOfLine = (k: ReincKey) => s.ranks[k]?.rank ?? 0
  const save = (keys: ReincKey[]) => onPriority(keys.map((key) => ({ key, rank: REINC_RANKS })))
  return (
    <div className="rc-cols">
      <RankList
        title="Classes"
        hint={
          <>
            Your order, 1 first. Each reincarnation takes your three highest classes still below rank 3, so they go from rank 0 to 3 together, then the next three. Every class at
            rank 3 takes {num(left.classes)} more {left.classes === 1 ? 'reincarnation' : 'reincarnations'}.
          </>
        }
        order={classes}
        rankOf={rankOfLine}
        tags={(k) => <ClassTags c={reincClass(k.slice(6) as ClassId)} />}
        onChange={(next) => save([...next, ...races])}
      />
      <RankList
        title="Races"
        hint={<>Your order, 1 first. Each reincarnation takes your highest race still below rank 3, so a race takes its three ranks in a row, then the next.</>}
        order={races}
        rankOf={rankOfLine}
        onChange={(next) => save([...classes, ...next])}
      />
    </div>
  )
}

const LEVEL_FROM: Record<ClassLevel['from'], string> = {
  who: 'your /who said so while you played it',
  hand: 'you said so, here or with Levelled on the plan',
  reincarnated: 'reincarnated since: back to level 1',
  none: `nothing said since the cap went to ${LEVEL_CAP}, so the plan takes it as at 50`
}

/** A class's level as the races' are said: at the cap, part way, or at level 1. */
const classLevelOf = (l: ClassLevel): RaceLevel => (l.capped !== false ? 'capped' : l.one ? 'one' : 'below')

const LEVEL_SAID: Record<RaceLevel, string> = { capped: `at ${LEVEL_CAP}`, below: `part way, below ${LEVEL_CAP}`, one: 'at level 1' }
/** What a click on a level chip says next, the way a class levels: 1, part way, the cap, then 1 again. */
const NEXT_LEVEL: Record<RaceLevel, RaceLevel> = { one: 'below', below: 'capped', capped: 'one' }

/** A class's or race's level as a chip; a click says the next one up. */
function LevelChip({ name, level, why, onLevel }: { name: string; level: RaceLevel; why?: string; onLevel: (level: RaceLevel) => void }) {
  return (
    <button
      className={`rc-chip${level === 'capped' ? ' on' : ''}`}
      onClick={() => onLevel(NEXT_LEVEL[level])}
      title={`${name}: ${LEVEL_SAID[level]}${why ? ` (${why})` : ''}. Click to say it is ${LEVEL_SAID[NEXT_LEVEL[level]]}.`}
    >
      {name} <span className="mono faint">{level === 'capped' ? LEVEL_CAP : level === 'one' ? '1' : `<${LEVEL_CAP}`}</span>
    </button>
  )
}

/** The levelling choices: the class every levelling trio keeps, the main classes levelled first, and which classes are at the cap. */
function Levelling({
  s,
  onAnchor,
  onMains,
  onClassLevel,
  onRaceLevel
}: {
  s: ReincState
  onAnchor: (id: ClassId | '') => void
  onMains: (ids: ClassId[]) => void
  onClassLevel: (id: ClassId, level: RaceLevel) => void
  onRaceLevel: (race: string, level: RaceLevel) => void
}) {
  const full = s.mains.length >= MAX_MAINS
  return (
    <div className="card">
      <h3>Levelling</h3>
      <div className="row">
        <label className="row tight">
          Every levelling trio keeps
          <select value={s.anchor} onChange={(e) => onAnchor(e.target.value as ClassId | '')} aria-label="Class every levelling trio keeps">
            <option value="">no class in particular</option>
            {REINC_CLASSES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="rc-pick-head small faint">Main classes, up to {MAX_MAINS}: one a reincarnation sets to level 1 is levelled first, before the next reincarnation</div>
      <div className="rc-pick">
        {REINC_CLASSES.map((c) => {
          const on = s.mains.includes(c.id)
          const isAnchor = c.id === s.anchor
          return (
            <button
              key={c.id}
              className={`rc-chip${on ? ' on' : ''}`}
              aria-pressed={on}
              disabled={!on && (full || isAnchor)}
              onClick={() => onMains(on ? s.mains.filter((x) => x !== c.id) : [...s.mains, c.id])}
              title={
                isAnchor && !on
                  ? `${c.name} is in every levelling trio already.`
                  : on
                    ? `${c.name} is a main class: click to make it wait its turn like the others.`
                    : full
                      ? `Up to ${MAX_MAINS} main classes: click one to take it off first.`
                      : `Click to level ${c.name} first after a reincarnation.`
              }
            >
              {c.name}
            </button>
          )
        })}
      </div>
      <div className="rc-pick-head small faint">
        Each class’s level: 1 (reincarnated), {'<'}
        {LEVEL_CAP} (part way: at 50 from before Kunark) or {LEVEL_CAP}. A levelling trio never mixes classes at 1 with classes part way. Click to change
      </div>
      <div className="rc-pick">
        {REINC_CLASSES.map((c) => {
          const l = s.levels[c.id]
          return <LevelChip key={c.id} name={c.name} level={classLevelOf(l)} why={LEVEL_FROM[l.from]} onLevel={(to) => onClassLevel(c.id, to)} />
        })}
      </div>
      <div className="rc-pick-head small faint">Each race’s level: every levelling trio plays one below {LEVEL_CAP}, so it levels too. Click to change</div>
      <div className="rc-pick">
        {REINC_RACES.map(({ race }) => (
          <LevelChip key={race} name={race} level={s.races[race] ?? 'below'} onLevel={(to) => onRaceLevel(race, to)} />
        ))}
      </div>
      <div className="small faint rc-gap">
        Your log never says which class or race a level went to, so the plan keeps what you tell it: a reincarnation sets its classes and race to level 1, and Levelled on the plan
        sets a trio and its race back to {LEVEL_CAP}. Click a class or race here to put it right.
      </div>
    </div>
  )
}

/** A trio's stance as one chip: evasive if it has it, else defensive, else none. */
function StanceTag({ classes }: { classes: readonly ClassId[] }) {
  const n = trioNotes(classes)
  const s = n.evasive.length ? 'evasive' : n.defensive.length ? 'defensive' : null
  return s ? (
    <Tip className={`chip pill rc-tag ${s}`} text={`${STANCE_TIP[s]} From ${(s === 'evasive' ? n.evasive : n.defensive).map((c) => reincClass(c).name).join(', ')}.`}>
      {s === 'evasive' ? 'Evasive' : 'Defensive'}
    </Tip>
  ) : (
    <Tip className="chip pill rc-tag none" text="No class with evasive or defensive stance fits without a higher XP penalty.">
      No stance
    </Tip>
  )
}

/** A levelling trio: the classes that level, those along at the cap, and the penalty. */
function RunStep({ r, onLevelled }: { r: LevelRun; onLevelled?: () => void }) {
  const floor = r.penalty / XP_PENALTY_PER_RANK
  return (
    <div className="rc-step">
      <span className="rc-kind level">Level</span>
      <span className="rc-plan-what">
        {r.classes.map((c) => {
          const levels = r.levels.includes(c)
          const one = r.fromOne.includes(c)
          return (
            <span
              key={c}
              className={levels ? '' : 'faint'}
              title={levels ? (one ? `Levels from 1 to ${LEVEL_CAP}` : `Below ${LEVEL_CAP}: levels the rest of the way`) : `At ${LEVEL_CAP} already: along for the trio`}
            >
              {levels ? <b>{reincClass(c).name}</b> : reincClass(c).name}
              {levels ? one ? <span className="faint"> (from 1)</span> : '' : ` (${LEVEL_CAP})`}
            </span>
          )
        })}
        {r.open > 0 && (
          <span className="faint">
            + {r.open === 1 ? 'any class' : `any ${r.open} classes`} reincarnated {floor} {floor === 1 ? 'time' : 'times'} or fewer
          </span>
        )}
        {r.race &&
          (r.raceLevels ? (
            <b title={`${r.race} levels too${r.raceFromOne ? ', from level 1' : ''}`}>
              as {r.race}, {r.raceFromOne ? 'from level 1' : `to ${LEVEL_CAP}`}
            </b>
          ) : (
            <span className="faint" title={`${r.race} is at ${LEVEL_CAP} already: no race below it is left to level`}>
              as {r.race}
            </span>
          ))}
      </span>
      <span className="rc-tags">
        <StanceTag classes={r.classes} />
        <PenaltyTag pct={r.penalty} raceOpen={!r.race} />
      </span>
      {r.penalty > r.classPenalty && (
        <span className="small warn-text rc-step-note">
          {r.race}’s rank makes it +{r.penalty}%: as a race at rank {r.classPenalty / XP_PENALTY_PER_RANK} or lower it would be +{r.classPenalty}%.
        </span>
      )}
      {onLevelled && (
        <ConfirmButton
          className="btn small"
          question={`Levelled this trio to ${LEVEL_CAP}? Its classes${r.raceLevels ? ' and race' : ''} are taken as at level ${LEVEL_CAP} until they are reincarnated.`}
          onConfirm={onLevelled}
        >
          Levelled
        </ConfirmButton>
      )}
    </div>
  )
}

/** A line's rank after a reincarnation, and how many times it has been, when that is more than its rank. */
function timesText(name: string, n: number): string {
  return `${name} → ${Math.min(REINC_RANKS, n)}${n > REINC_RANKS ? ` (${n}×)` : ''}`
}

/** A reincarnation in the plan: the trio and race, the ranks they reach, and, for the next one, a way to say it is made. */
function ReincStep({ r, n, onDone }: { r: PlannedReinc; n: number; onDone?: () => void }) {
  const made = (k: ReincKey) => r.extra.includes(k)
  const MADE_UP =
    'Its ranks are done or not next: it makes up the trio for the race. The plan takes the classes reincarnated least often (each time adds 10% to levelling it), and the class every levelling trio keeps only while that leaves it below the most-reincarnated class.'
  const times = (k: ReincKey) => r.times[k] ?? 0
  return (
    <div className="rc-step reinc">
      <span className="rc-kind reinc">Reincarnate {n}</span>
      <span className="rc-plan-what">
        {r.classes.map((c) =>
          made(classKey(c)) ? (
            <Tip key={c} className="faint" text={MADE_UP}>
              {timesText(reincClass(c).name, times(classKey(c)))}
            </Tip>
          ) : (
            <b key={c}>{timesText(reincClass(c).name, times(classKey(c)))}</b>
          )
        )}
        {made(raceKey(r.race)) ? (
          <Tip className="faint" text="Every race is at rank 3: the one reincarnated least often takes it.">
            {timesText(r.race, times(raceKey(r.race)))}
          </Tip>
        ) : (
          <span>{timesText(r.race, times(raceKey(r.race)))}</span>
        )}
      </span>
      <span className="rc-tags">
        <StanceTag classes={r.classes} />
      </span>
      {onDone && (
        <ConfirmButton className="btn small" question="Reincarnated as this? Each of its AAs goes up a rank, and its classes and race go back to level 1." onConfirm={onDone}>
          Reincarnated
        </ConfirmButton>
      )}
    </div>
  )
}

/** The plan: before each reincarnation the trios to level as, then it; after the last, the levelling left. */
function ThePlan({
  s,
  stages,
  onDone,
  onLevelled,
  onSetup
}: {
  s: ReincState
  stages: PlanStage[]
  onDone: (r: PlannedReinc) => void
  onLevelled: (r: LevelRun) => void
  onSetup: () => void
}) {
  const reincs = stages.filter((st) => st.reinc).length
  const runs = stages.reduce((n, st) => n + st.runs.length, 0)
  let n = 0
  return (
    <div className="card">
      <h3>The plan</h3>
      <div className="small mb-8">
        Made from your class and race order, levelling with {s.anchor ? reincClass(s.anchor).name : 'no class in particular'} in every trio.{' '}
        <button className="link-button" onClick={onSetup}>
          {s.priority.length ? 'Change it on Setup' : 'Set it on Setup (the game’s order until you do)'}
        </button>
      </div>
      {stages.length ? (
        <>
          <div className="small faint mb-8">
            {num(reincs)} {reincs === 1 ? 'reincarnation' : 'reincarnations'} until every class and race is at rank 3, and {num(runs)} levelling {runs === 1 ? 'trio' : 'trios'}.
            Classes go round: each reincarnation takes the classes reincarnated fewest times, so every one gets rank 1 before any gets rank 2. A race goes again until it is at rank
            3, then the next in your order. After each, one trio as its race levels two classes at level 1: your main classes before any, one class with a stance, then the longest
            wait. Classes at level 1 and classes at 50 never level in the same trio. A second trio follows when a main is still at level 1, or when three or more classes are and
            two of them can level with a stance. Each trio plays a race below {LEVEL_CAP} so it levels too: the one just reincarnated, else the next one needed, else the next in
            your order. <b>Bold</b> classes level; the others are at {LEVEL_CAP} already. Click Reincarnated and Levelled on the next step as you do them: the plan keeps each
            class’s and race’s level from those. Races take far more reincarnations than classes, so once every class is at rank 3 the plan goes on for the races, spreading the
            extra reincarnations over the classes evenly. After the last, levelling trios bring every class and race back to {LEVEL_CAP}.
          </div>
          <ol className="rc-stages">
            {stages.map((st, i) => {
              if (st.reinc) n++
              return (
                <li key={i} className="rc-stage">
                  <div className="rc-stage-head small faint">
                    {st.reinc
                      ? st.runs.length
                        ? n === 1
                          ? 'First'
                          : `After reincarnation ${n - 1}`
                        : `Reincarnation ${n}: everything it needs is at level ${LEVEL_CAP}`
                      : 'After the last reincarnation'}
                  </div>
                  {st.runs.map((r, j) => (
                    <RunStep key={j} r={r} onLevelled={i === 0 && j === 0 ? () => onLevelled(r) : undefined} />
                  ))}
                  {st.reinc && <ReincStep r={st.reinc} n={n} onDone={n === 1 ? () => onDone(st.reinc!) : undefined} />}
                </li>
              )
            })}
          </ol>
        </>
      ) : (
        <div className="empty">Nothing left to plan: every class and race is at rank 3, and no reincarnated class is below level {LEVEL_CAP}.</div>
      )}
    </div>
  )
}

/** Setup: the class and race order the plan is made from, and the levelling choices. */
function Setup({
  s,
  onPriority,
  onAnchor,
  onMains,
  onClassLevel,
  onRaceLevel
}: {
  s: ReincState
  onPriority: (list: PriorityEntry[]) => void
  onAnchor: (id: ClassId | '') => void
  onMains: (ids: ClassId[]) => void
  onClassLevel: (id: ClassId, level: RaceLevel) => void
  onRaceLevel: (race: string, level: RaceLevel) => void
}) {
  return (
    <div className="stack gap-16">
      <PriorityLists s={s} onPriority={onPriority} />
      <Levelling s={s} onAnchor={onAnchor} onMains={onMains} onClassLevel={onClassLevel} onRaceLevel={onRaceLevel} />
    </div>
  )
}

function Planner({
  s,
  stages,
  onDone,
  onLevelled,
  onSetup
}: {
  s: ReincState
  stages: PlanStage[]
  onDone: (r: PlannedReinc) => void
  onLevelled: (r: LevelRun) => void
  onSetup: () => void
}) {
  return (
    <div className="stack gap-16">
      <ThePlan s={s} stages={stages} onDone={onDone} onLevelled={onLevelled} onSetup={onSetup} />
      {s.history.length > 0 && (
        <div className="card">
          <h3>Reincarnations made</h3>
          <ul className="rc-history small">
            {s.history.map((h, i) => (
              <li key={i}>
                <span className="mono faint">{day(h.at)}</span> {h.classes.map((c) => reincClass(c).name).join(' · ')}
                {h.race ? `, ${h.race}` : ''}
                {h.by === 'hand' ? <span className="faint"> (you said)</span> : null}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/** The tokens held, and the plan's next step: the trio to level as now, or the reincarnation it is ready for. */
function Status({ s, next }: { s: ReincState; next: PlanStage | undefined }) {
  const run = next?.runs[0]
  const names = (cs: readonly ClassId[]) => cs.map((c) => reincClass(c).name).join(' · ')
  return (
    <div className="card row mb-16 rc-status">
      <span>
        {s.tokens ? (
          <>
            <b>{num(s.tokens.count)}</b> {s.tokens.count === 1 ? 'Token' : 'Tokens'} of Reincarnation{' '}
            <span className="small faint">
              (inventory export, <Ago t={s.tokens.modified} />)
            </span>
          </>
        ) : (
          <span className="faint">No inventory export to count tokens from (/outputfile inventory).</span>
        )}
      </span>
      {run ? (
        <span>
          Now: level {names(run.classes)}
          {run.race ? ` as ${run.race}` : ''}
          <span className="faint"> · Levelled on the plan once they are at {LEVEL_CAP}</span>
        </span>
      ) : next?.reinc ? (
        <span>
          Now: <span className="ok-text">ready to reincarnate</span> as {names(next.reinc.classes)}, {next.reinc.race}
        </span>
      ) : null}
      {run && <PenaltyTag pct={run.penalty} raceOpen={!run.race} />}
    </div>
  )
}

export function Reincarnation() {
  const chars = useCharacterChoice('inventory', { withLogs: true })
  const character = chars.character
  const q = useInvoke(character ? 'reincarnation:state' : null, [character])
  useVisibleInterval(q.reload, 60_000)
  const [view, setView] = useRemembered<View>('reinc.view', 'progress')
  const s = q.data
  const times = useMemo(() => (s ? reincTimes(s.ranks, s.history) : {}), [s])
  const stages = useMemo(
    () =>
      s
        ? makePlan({
            times,
            priority: s.priority,
            capped: Object.fromEntries(REINC_CLASSES.map((c) => [c.id, s.levels[c.id].capped])),
            fromOne: REINC_CLASSES.filter((c) => s.levels[c.id].one).map((c) => c.id),
            anchor: s.anchor,
            mains: s.mains,
            race: s.race.name,
            raceCapped: s.race.capped,
            races: s.races,
            lastRace: s.history[0]?.race ?? '',
            waitingSince: lastReincarnated(s.history)
          })
        : [],
    [s, times]
  )

  /** Calls one of the module's channels and shows the state it answers with. */
  const save = async (call: () => Promise<ReincState>) => {
    try {
      q.setData(await call())
    } catch (e) {
      showToast(`Could not save that: ${e instanceof Error ? e.message : String(e)}`, { tone: 'bad' })
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Reincarnation</h1>
          <div className="lead">
            Every class and race Reincarnation AA, three ranks each, and a plan made from your priority list: what to reincarnate as, and what to level as between.{' '}
            <Info label="How it is worked out" text={HOW} />
          </div>
        </div>
        <div className="actions">
          <CharacterPicker character={character} available={chars.available} onPick={chars.setCharacter} />
        </div>
      </div>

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
            label="Reincarnation view"
            value={view}
            onChange={setView}
            tabs={[
              ['progress', 'Progress'],
              ['setup', s.priority.length ? 'Setup' : 'Setup (start here)'],
              ['plan', 'Planner']
            ]}
          />
          <Status s={s} next={stages[0]} />
          {view === 'progress' ? (
            <Progress s={s} stages={stages} onRank={(key, rank) => void save(() => api.invoke('reincarnation:rank', character, key, rank))} />
          ) : view === 'setup' ? (
            <Setup
              s={s}
              onPriority={(list) => void save(() => api.invoke('reincarnation:priority', character, list))}
              onAnchor={(id) => void save(() => api.invoke('reincarnation:anchor', character, id))}
              onMains={(ids) => void save(() => api.invoke('reincarnation:mains', character, ids))}
              onClassLevel={(id, level) => void save(() => api.invoke('reincarnation:classLevel', character, id, level))}
              onRaceLevel={(race, level) => void save(() => api.invoke('reincarnation:raceLevel', character, race, level))}
            />
          ) : (
            <Planner
              s={s}
              stages={stages}
              onDone={(r) => void save(() => api.invoke('reincarnation:done', character, r.classes, r.race))}
              onLevelled={(r) => void save(() => api.invoke('reincarnation:levelled', character, r.classes, r.raceLevels ? r.race : ''))}
              onSetup={() => setView('setup')}
            />
          )}
        </>
      )}
    </>
  )
}
