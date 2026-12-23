import { useMemo } from 'react'
import { CharacterPicker } from '../components/CharacterPicker'
import { usePickedCharacter } from '../character'
import { useLive, useSettled } from '../state'
import { roman } from '../api'
import { useInvoke } from '../hooks'
import { useRemembered } from '../remember'
import { Info, Pending, Segmented, SettingsLink, SpellIcon, Switch, ToggleChip } from '../components/ui'
import { num } from '../../../core/format'
import { stockXp } from '../../../core/spellMotes'
import { PLAN_CLASSES, spellPlan } from '../../../core/spellPlan'
import { CLASSES, classCode, classIdOf, type ClassId } from '../../../shared/game/classes'
import { LEVEL_CAP, levelToCast } from '../../../shared/game/levels'
import { useStock } from './MotePlanner'

// Motes › Spell plan: which newer spells to rank up in place of the ones you have, and what is left to pay.

const HOW =
  'The Shaman and Shadow Knight lists were checked by hand on 2026-12-23, best first. The other classes come from the spell file by rule: each spell from 51 to 60 with the best older one that does the same job, cheapest first. ' +
  `Every two ranks cast a spell one level sooner, so a level 60 spell needs rank 10 at ${LEVEL_CAP}. A target is the rank where the new spell can be cast at ${LEVEL_CAP} and is no weaker than the old one, which for the classes done by rule follows the rank yours is at. ` +
  'Two spells may not stack as you expect, so read them before you spend. Your ranks are the highest your logs saw you cast or upgrade; xp already put towards the next rank is not in the log, so it is not taken off. ' +
  'A Void-Touched Potential gives a spell one whole rank whatever its xp, so it is worth most on ranks 9 and 10. Check the upgrade preview in game before you spend.'

/** No pick made: follow the character's own classes. */
const FOLLOW: ClassId[] = []

export function MotePlan() {
  const played = useSettled((s) => s.characterKey)
  const [picked, setPicked] = usePickedCharacter()
  const installDir = useSettled((s) => s.settings.installDir)
  const logsQ = useInvoke('logs:list', [], [installDir])
  const available = useMemo(() => [...new Set([...(logsQ.data ?? []).map((l) => l.character), ...(played ? [played] : [])])], [logsQ.data, played])
  const characterKey = picked && available.some((a) => a.toLowerCase() === picked.toLowerCase()) ? picked : played
  const spellsLoaded = useLive((l) => l.status.spellsLoaded)
  const [top, setTop] = useRemembered<'void' | 'motes'>('spellplan.top', 'void')
  const [showDone, setShowDone] = useRemembered<boolean>('spellplan.done', true)
  const q = useInvoke('motes:spellPlan', [characterKey], [characterKey, spellsLoaded])
  const stock = useStock().data
  const ranks = q.data?.ranks
  // The classes picked by hand, kept per character; none picked follows the trio /who last gave.
  const [chosen, setChosen] = useRemembered<ClassId[]>(`spellplan.classes.${characterKey || 'none'}`, FOLLOW)
  const mine = useMemo(() => (q.data?.mine ?? []).flatMap((m) => classIdOf(m.name) ?? []), [q.data])
  const classes = chosen.length ? chosen : mine
  const plan = useMemo(() => (ranks ? spellPlan(classes, ranks, top === 'void') : null), [classes, ranks, top])

  if (!spellsLoaded)
    return (
      <div className="card empty">
        The spell file is not loaded yet: check the game folder on <SettingsLink tab="logs">Settings › Game and logs</SettingsLink>.
      </div>
    )
  if (!q.data || !plan) return <Pending what="your spell ranks" error={q.error} retry={q.reload} />

  const icons = q.data.icons
  const doneCount = plan.rows.filter((r) => r.done).length
  const have = stock ? stockXp(stock.counts, stock.fragments) : null

  return (
    <div className="stack gap-12">
      <div className="row mb-4" style={{ flexWrap: 'wrap' }}>
        <span className="small muted grow">Ranks of the character picked here, from its log and archives.</span>
        <CharacterPicker character={characterKey} available={available} onPick={setPicked} />
        <button className="btn ghost small" onClick={() => q.reload()}>
          Read again
        </button>
      </div>
      <div className="card stack gap-12">
        <div className="row">
          <b>Pay ranks 9 and 10 with</b>
          <Segmented
            label="Pay ranks 9 and 10 with"
            value={top}
            onChange={setTop}
            options={[
              ['void', 'Void-Touched', 'One Void-Touched Potential a rank'],
              ['motes', 'Motes', 'Motes or fragments, like the ranks below']
            ]}
          />
          <Info label="How the plan was made" text={HOW} />
          <span className="grow" />
          <label className="row tight">
            <Switch on={showDone} onChange={(v) => setShowDone(v)} />
            Show done ({doneCount})
          </label>
        </div>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <b>Classes</b>
          {CLASSES.filter(([id]) => PLAN_CLASSES.has(id)).map(([id, name]) => (
            <ToggleChip key={id} on={classes.includes(id)} onChange={(on) => setChosen(on ? [...classes, id] : classes.filter((c) => c !== id))} title={name}>
              {classCode(id)}
            </ToggleChip>
          ))}
          {chosen.length > 0 && mine.length > 0 && (
            <button className="btn ghost small" onClick={() => setChosen(FOLLOW)} title="Follow the classes /who last gave">
              My classes
            </button>
          )}
        </div>
        {!plan.rows.length ? (
          <div className="empty">
            {classes.some((c) => PLAN_CLASSES.has(c))
              ? 'Nothing to show.'
              : 'Pick a class above. Warriors, monks, rogues and berserkers have disciplines, which this plan leaves out.'}
          </div>
        ) : (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th className="num">#</th>
                  <th />
                  <th>Spell</th>
                  <th className="num" title="The level the class gets it at, and the level it casts at from the target rank">
                    Level
                  </th>
                  <th className="num">Rank now</th>
                  <th className="num">Target</th>
                  <th className="num" title="Spell xp left to pay with motes or fragments">
                    XP left
                  </th>
                  <th className="num" title="That xp in Major motes">
                    Major motes
                  </th>
                  <th className="num" title="Or that xp in Major fragments">
                    or fragments
                  </th>
                  {top === 'void' && <th className="num">Void-Touched</th>}
                  <th>Replaces</th>
                </tr>
              </thead>
              <tbody>
                {plan.rows.map((r, i) =>
                  r.done && !showDone ? null : (
                    <tr key={r.spell.name} className={r.done ? 'faint' : ''}>
                      <td className="mono num">{i + 1}</td>
                      <td>{icons[r.spell.name] !== undefined && <SpellIcon icon={icons[r.spell.name]} />}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>
                          {r.spell.name} <span className="chip">{classCode(r.spell.cls)}</span>
                        </div>
                        {r.spell.note && !r.done && <div className="faint small">{r.spell.note}</div>}
                      </td>
                      <td className="mono num nowrap">
                        {r.spell.level} ({levelToCast(r.spell.level, r.spell.target)})
                      </td>
                      <td className="mono num">{r.rank}</td>
                      <td className="mono num">{r.spell.target}</td>
                      {r.done ? (
                        <td className="num" colSpan={top === 'void' ? 4 : 3}>
                          <span className="chip ok">{r.spell.target ? 'done' : 'no rank needed'}</span>
                        </td>
                      ) : (
                        <>
                          <td className="mono num">{r.xp ? num(r.xp) : '—'}</td>
                          <td className="mono num">{r.motes ? num(r.motes) : '—'}</td>
                          <td className="mono num">{r.fragments ? num(r.fragments) : '—'}</td>
                          {top === 'void' && <td className="mono num">{r.voidTouched || '—'}</td>}
                        </>
                      )}
                      <td className="nowrap">
                        {r.spell.replaces}
                        {r.oldRank > 0 && <span className="muted"> {roman(r.oldRank)}</span>}
                      </td>
                    </tr>
                  )
                )}
              </tbody>
              <tfoot>
                <tr style={{ fontWeight: 600 }}>
                  <td colSpan={6}>Total left</td>
                  <td className="mono num">{num(plan.xp)}</td>
                  <td className="mono num">{num(plan.motes)}</td>
                  <td className="mono num">{num(plan.fragments)}</td>
                  {top === 'void' && <td className="mono num">{num(plan.voidTouched)}</td>}
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        {have !== null && plan.rows.length > 0 && (
          <p className="muted small m-0">
            Your motes and fragments on hand are worth {num(have)} xp on spells: {have >= plan.xp ? 'enough for all of it' : `${num(plan.xp - have)} xp short of all of it`}
            {plan.voidTouched > 0 && ', Void-Touched Potential apart'}.
          </p>
        )}
      </div>
    </div>
  )
}
