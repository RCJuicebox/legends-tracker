import { CharacterPicker } from '../components/CharacterPicker'
import { usePickedCharacter } from '../character'
import { useMemo } from 'react'
import { useLive, useSettled } from '../state'
import { roman } from '../api'
import { useInvoke } from '../hooks'
import type { Go } from '../nav'
import { useRemembered } from '../remember'
import { CategoryChip, DAY_WINDOWS, Info, NumberInput, Pending, Segmented, SettingsLink, SpellIcon, Switch } from '../components/ui'
import { num, num1, pct } from '../../../core/format'
import { useStock } from './MotePlanner'
import { classCode, classIdOf } from '../../../shared/game/classes'
import { MOTE_RANKS } from '../../../core/motes'
import {
  DEFAULT_SPELL_WEIGHTS,
  RANK_BONUS,
  SECTIONS,
  UNIVERSAL,
  UTILITY_BONUS,
  WEIGHT_LABELS,
  castableByMine,
  spellUpgradeOptions,
  stockXp,
  type SectionKey,
  type SpellUpgradeOption,
  type SpellWeights
} from '../../../core/spellMotes'

// Motes › Spell upgrades: which of the spells you cast to put motes into next.

const short = (i: number) => MOTE_RANKS[i].name || 'Potential'
/** "Shadow Knight" → "SHD", the way /who abbreviates classes. */
const whoCode = (name: string) => {
  const id = classIdOf(name)
  return id ? classCode(id) : name.slice(0, 3)
}

const HOW =
  'Every spell and song you cast in the window, with what its next rank would give each cast, from the EQL spell upgrade (mote) guide: the per-rank ' +
  'table for its category, plus −2% recovery and reuse for every spell. A point is one cast made one percent better, weighed as set above, so a rank’s ' +
  'worth is casts × points per cast. A spell at rank N needs 2^N xp for the next rank, and on a spell a mote’s xp doubles with each rank ' +
  '(Infinitesimal 1, Minor 2, Lesser 4, Potential 8, Major 16 … Infinite 512, its combine value), whatever the spell’s rank: there is no tier limit as on items. ' +
  'Worth per xp is what to sort by. Pay with lists motes from your stock for the step, lowest rank first, then Fragments of Potential (twice their rank’s mote on a spell: Infinitesimal 2 … Ascendant 512); xp over carries on into the next rank.'

/** The guide's per-rank line for a section. */
function sectionNote(key: SectionKey, tierPct: Record<string, number>): string {
  if (key === 'pet') return `Each rank adds a pet level (up to your level less one), with the cast and mana reductions of the spell's own category.`
  if (key === 'transport' || key === 'utility')
    return `Each rank: −${UTILITY_BONUS.cast}% cast time, −${UTILITY_BONUS.mana}% mana (${UTILITY_BONUS.caveat}). ${key === 'transport' ? 'Gates, ports, rings, circles and succors.' : 'Binds, cures, summoned items, resurrections and the like: spells with nothing to heal, hurt or lengthen.'}`
  const cat = key === 'cc' ? 'charm' : key
  const b = RANK_BONUS[cat as keyof typeof RANK_BONUS]
  const parts = [`−${b.cast}% cast time`, `−${b.mana}% mana`]
  const dur = tierPct[cat] ?? 0
  if (dur) parts.push(`+${dur}% duration`)
  if (b.power) parts.push(`+${b.power}% ${b.powerNote}`)
  if (b.level) parts.push('the highest level it works on rises')
  return `Each rank: ${parts.join(', ')}${b.caveat ? ` (${b.caveat})` : ''}.`
}

function Parts({ o }: { o: SpellUpgradeOption }) {
  return (
    <span className="small">
      {o.parts.map((p, i) => (
        <span key={p.key} className="nowrap" title={`${p.points} point${p.points === 1 ? '' : 's'} per cast`}>
          {i > 0 && ', '}
          {p.label}
        </span>
      ))}
    </span>
  )
}

function PayWith({ o }: { o: SpellUpgradeOption }) {
  if (o.maxed) return <span className="chip">rank X: done</span>
  const s = o.spend
  const list = s.motes.map((m) => `${m.n} ${short(m.m)}${m.fragment ? ' fragment' + (m.n === 1 ? '' : 's') : ''}`).join(' + ')
  const title = s.short
    ? `${s.short} xp short of ${o.need}`
    : `${s.xp} xp from motes and fragments worth ${num(s.worth)} Infinitesimal${s.over ? `; ${s.over} xp over, carried on` : ''}`
  return (
    <>
      <span className={`chip ${s.short ? 'warn' : 'ok'}`} title={title}>
        {list || 'no motes'}
        {s.short > 0 && ` · ${s.short} xp short`}
      </span>
      {!s.short && <div className="faint">worth {num(s.worth)}</div>}
    </>
  )
}

export function MoteSpells({ go }: { go?: Go }) {
  const played = useSettled((s) => s.characterKey)
  // Whose casts: the character picked on the Gear and Best merge tabs, when it has a log; else the one being played (LT-683).
  const [picked, setPicked] = usePickedCharacter()
  const installDir = useSettled((s) => s.settings.installDir)
  const logsQ = useInvoke('logs:list', [], [installDir])
  const available = useMemo(() => [...new Set([...(logsQ.data ?? []).map((l) => l.character), ...(played ? [played] : [])])], [logsQ.data, played])
  const characterKey = picked && available.some((a) => a.toLowerCase() === picked.toLowerCase()) ? picked : played
  const tracking = useSettled((s) => s.settings.tracking)
  const spellsLoaded = useLive((l) => l.status.spellsLoaded)
  const [days, setDays] = useRemembered<number>('spellmotes.days', 14)
  const [section, setSection] = useRemembered<SectionKey | 'all'>('spellmotes.section', 'all')
  const [sortBy, setSortBy] = useRemembered<'rate' | 'worth' | 'casts'>('spellmotes.sort', 'rate')
  const [onlyAffordable, setOnlyAffordable] = useRemembered<boolean>('spellmotes.affordable', false)
  const [showMaxed, setShowMaxed] = useRemembered<boolean>('spellmotes.maxed', false)
  const [showIgnored, setShowIgnored] = useRemembered<boolean>('spellmotes.showIgnored', false)
  // Spells the player will never put motes into, by name, kept per character.
  const [ignored, setIgnored] = useRemembered<string[]>(`spellmotes.ignored.${characterKey || 'none'}`, [])
  const ignore = (name: string, on: boolean) => setIgnored(on ? [...new Set([...ignored, name])] : ignored.filter((n) => n !== name))
  const [whose, setWhose] = useRemembered<'mine' | 'all'>('spellmotes.whose', 'mine')
  const [weights, setWeights] = useRemembered<SpellWeights>('spellmotes.weights', DEFAULT_SPELL_WEIGHTS)
  const [unfolded, setUnfolded] = useRemembered<boolean>('spellmotes.settings', false)
  const tierPct = tracking.tierDurationPct
  const q = useInvoke('motes:spellCasts', [characterKey, days], [characterKey, days, spellsLoaded])
  const stockQ = useStock()
  const stock = stockQ.data?.counts
  const fragments = stockQ.data?.fragments

  const data = q.data
  const mine = useMemo(() => data?.mine ?? [], [data])
  const options = useMemo(() => {
    // Legends characters change classes: "your classes" is what /who last said, so a spell from a class you left is left out.
    const rows = whose === 'mine' && mine.length ? (data?.rows ?? []).filter((r) => castableByMine(r, mine)) : (data?.rows ?? [])
    const all = spellUpgradeOptions({ rows, tierPct, weights, stock, fragments })
    if (sortBy === 'worth') return [...all].sort((a, b) => Number(a.maxed) - Number(b.maxed) || b.worth - a.worth || a.need - b.need)
    if (sortBy === 'casts') return [...all].sort((a, b) => Number(a.maxed) - Number(b.maxed) || b.row.casts - a.row.casts)
    return all
  }, [data, tierPct, weights, stock, fragments, sortBy, whose, mine])

  // Main answers null without the spell file, which reads the same here as no answer yet: the
  // watch status says which it is (LT-343).
  if (!spellsLoaded)
    return (
      <div className="card empty">
        The spell file is not loaded yet: check the game folder on <SettingsLink tab="logs">Settings › Game and logs</SettingsLink>.
      </div>
    )
  if (!q.data) return q.error ? <Pending what="your casts" error={q.error} retry={q.reload} /> : <Pending what="your casts" />

  // The section chips count what the checkboxes leave, so a chip's number is its table's.
  const isIgnored = (o: SpellUpgradeOption) => ignored.includes(o.row.name)
  const kept = options.filter((o) => (showMaxed || !o.maxed) && (!onlyAffordable || o.affordable) && (showIgnored || !isIgnored(o)))
  const counts = new Map<SectionKey, number>()
  for (const o of kept) counts.set(o.section, (counts.get(o.section) ?? 0) + 1)
  const sections = SECTIONS.filter((s) => counts.get(s.key))
  const shown = kept.filter((o) => section === 'all' || o.section === section)
  const maxed = options.filter((o) => o.maxed).length
  const ignoredCount = options.filter(isIgnored).length
  const xp = stock ? stockXp(stock, fragments) : 0
  const w = q.data.window
  const unknown = q.data.unknown

  return (
    <div className="stack gap-12">
      <div className="row mb-4" style={{ flexWrap: 'wrap' }}>
        <span className="small muted grow">The casts of the character picked here, from its log and archives.</span>
        <CharacterPicker character={characterKey} available={available} onPick={setPicked} />
      </div>
      <div className="card stack gap-12">
        <div className="row">
          <b>Judged on what you cast</b>
          <Segmented label="Judged on what you cast" value={days} onChange={setDays} options={DAY_WINDOWS} />
          <Info label="How spell upgrades are judged" text={HOW} />
          <span className="grow" />
          <b>Order by</b>
          <Segmented
            label="Order by"
            value={sortBy}
            onChange={setSortBy}
            options={[
              ['rate', 'Worth per xp', 'The most gained per xp spent'],
              ['worth', 'Worth', 'The biggest gain, whatever it costs'],
              ['casts', 'Casts', 'Most cast first']
            ]}
          />
        </div>
        {/* The weights, the notes and whose spells are set once and read past on every visit: one line
            until asked for, as the upgrade finder's settings are (LT-479). */}
        {!unfolded && (
          <div className="row small">
            <span className="muted grow">
              {w && w.total > 0 ? `${num(w.total)} casts from ${w.from} to ${w.to}` : 'No casts in this window'} · spells of{' '}
              {whose === 'mine' && mine.length ? 'your trio' : 'every class you have cast as'} · weights{' '}
              {(Object.keys(WEIGHT_LABELS) as (keyof SpellWeights)[]).map((k) => `${WEIGHT_LABELS[k].toLowerCase()} ${weights[k]}`).join(', ')}
            </span>
            <button className="btn ghost small" aria-expanded={false} onClick={() => setUnfolded(true)}>
              Change…
            </button>
          </div>
        )}
        {unfolded && (
          <>
            <div className="row small">
              <b>A cast is worth more when it gets</b>
              {(Object.keys(WEIGHT_LABELS) as (keyof SpellWeights)[]).map((k) => (
                <label
                  key={k}
                  className="row tight"
                  title={
                    k === 'level'
                      ? 'A pet level, or a level on the highest target a charm or mez takes, counts as this many percent'
                      : `Points per percent of ${WEIGHT_LABELS[k].toLowerCase()}`
                  }
                >
                  <span className="muted">{WEIGHT_LABELS[k]}</span>
                  <NumberInput value={weights[k]} min={0} step={0.25} width={58} label={`${WEIGHT_LABELS[k]} weight`} onChange={(v) => setWeights({ ...weights, [k]: v ?? 0 })} />
                </label>
              ))}
              <button className="btn ghost small" onClick={() => setWeights(DEFAULT_SPELL_WEIGHTS)}>
                Defaults
              </button>
            </div>
            <p className="muted small m-0">
              {w && w.total > 0
                ? `${num(w.total)} casts from ${w.from} to ${w.to}, ${options.length} spell${options.length === 1 ? '' : 's'}${maxed ? `, ${maxed} at rank X already` : ''}${ignoredCount ? `, ${ignoredCount} ignored` : ''}.`
                : 'No casts in your log for this window.'}{' '}
              {stock ? `Your motes and fragments are worth ${num(xp)} xp on spells.` : 'Motes on hand are not loaded yet, so nothing is marked affordable.'} On a spell every mote
              gives its combine value in xp (a Superior 64), where on an item it gives a few xp, below its own rank only. A fragment gives twice its rank's mote. Every rank also
              takes −{UNIVERSAL.recovery}% recovery, −{UNIVERSAL.reuse}% reuse and −{UNIVERSAL.resist} off the resist modifier of resistable spells. The duration a rank adds is{' '}
              {go ? (
                <button className="link-button inline" onClick={() => go('spells', 'durations')}>
                  Spell Timers' Rank bonuses
                </button>
              ) : (
                "Spell Timers' Rank bonuses"
              )}
              , which the timers go by too.
              {unknown.length > 0 &&
                ` Not spell-book spells (clickies, potions, abilities), so left out: ${unknown
                  .slice(0, 5)
                  .map((u) => `${u.name} (${u.casts})`)
                  .join(', ')}${unknown.length > 5 ? '…' : ''}.`}
            </p>
            <div className="row">
              <b>Spells of</b>
              <Segmented
                label="Spells of"
                value={whose}
                onChange={setWhose}
                title={
                  mine.length
                    ? `Your trio: ${mine.map((m) => `${m.name} ${m.level}`).join(', ')}. A spell counts when one of them has it at their level.`
                    : 'Your classes are not known yet: type /who in game, or set your classes and levels on the Stats page'
                }
                options={[
                  { value: 'mine', label: <>Your trio{mine.length > 0 && <small>{mine.map((m) => whoCode(m.name)).join('/')}</small>}</>, disabled: !mine.length },
                  ['all', 'Every class you have cast as']
                ]}
              />
              <span className="muted small">
                {whose === 'mine' && mine.length
                  ? 'Only spells one of your classes has at its level now: a spell a Necromancer gets at 39 is not the Shadow Knight’s until 49.'
                  : 'Everything cast in the window, whatever class you were.'}
              </span>
              <span className="grow" />
              <button className="btn ghost small" aria-expanded onClick={() => setUnfolded(false)}>
                Fold
              </button>
            </div>
          </>
        )}
        <div className="row">
          <Segmented<SectionKey | 'all'>
            label="Section"
            value={section}
            onChange={setSection}
            options={[
              [
                'all',
                <>
                  All <small>{kept.length}</small>
                </>
              ],
              ...sections.map(
                (s) =>
                  [
                    s.key,
                    <>
                      {s.label} <small>{counts.get(s.key)}</small>
                    </>
                  ] as const
              )
            ]}
          />
          <span className="grow" />
          <label className="row tight">
            <Switch on={onlyAffordable} onChange={(v) => setOnlyAffordable(v)} />
            Only what your motes cover
          </label>
          <label className="row tight">
            <Switch on={showMaxed} onChange={(v) => setShowMaxed(v)} />
            Show rank X spells
          </label>
          {ignoredCount > 0 && (
            <label className="row tight">
              <Switch on={showIgnored} onChange={(v) => setShowIgnored(v)} />
              Show ignored ({ignoredCount})
            </label>
          )}
        </div>
      </div>

      {!shown.length ? (
        <div className="card empty">{options.length ? 'Nothing to show with these filters.' : 'No spells cast in this window. Cast something, or widen the window.'}</div>
      ) : (
        SECTIONS.filter((s) => shown.some((o) => o.section === s.key)).map((s) => (
          <div key={s.key} className="card">
            <h2>
              {s.label} <span className="chip">{shown.filter((o) => o.section === s.key).length}</span>
            </h2>
            <p className="muted small mt-0">{sectionNote(s.key, tierPct)}</p>
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th />
                    <th>Spell</th>
                    <th className="num">Casts</th>
                    <th>Rank</th>
                    <th>Next rank gives</th>
                    <th className="num" title="Points per cast × casts in the window">
                      Worth
                    </th>
                    <th className="num" title="XP the next rank needs: 2^rank">
                      XP
                    </th>
                    <th className="num" title="Worth per xp: the value of the upgrade">
                      Per xp
                    </th>
                    <th title="Motes from your stock for it, lowest rank first">Pay with</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {shown
                    .filter((o) => o.section === s.key)
                    .map((o) => (
                      <tr key={o.row.name} className={o.maxed || isIgnored(o) || (!o.affordable && stock) ? 'faint' : ''}>
                        <td>
                          <SpellIcon icon={o.row.icon} />
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>
                            {o.row.name}
                            {o.row.rank > 0 && <span className="muted"> {roman(o.row.rank)}</span>}
                          </div>
                          <div className="row tight small">
                            <CategoryChip category={o.row.category} />
                            {o.row.song && <span className="chip">song</span>}
                            {o.row.pet && <span className="chip">pet</span>}
                            <span className="faint">{o.row.classes}</span>
                          </div>
                        </td>
                        <td className="mono num" title={`${pct(o.share, 1)} of your casts`}>
                          {num(o.row.casts)}
                          <div className="faint small">{pct(o.share, 1)}</div>
                          {o.row.resistable && o.row.resisted > 0 && (
                            <div className="faint small" title="Casts a target resisted outright in this window: what the resist modifier a rank takes off works on">
                              {pct(o.row.resisted / Math.max(1, o.row.casts))} resisted
                            </div>
                          )}
                        </td>
                        <td className="mono nowrap" title="The rank it is at: the highest your log saw you cast, or buy with motes">
                          {o.maxed ? 'X' : `${o.rank} → ${o.next}`}
                          {o.maxed ? (
                            <div className="chip">at rank X</div>
                          ) : isIgnored(o) ? (
                            <div className="chip">ignored</div>
                          ) : !o.affordable && stock ? (
                            <div className="chip">can’t afford</div>
                          ) : null}
                        </td>
                        <td>
                          {o.maxed ? (
                            <span className="faint">—</span>
                          ) : (
                            <>
                              <Parts o={o} />
                              <div className="faint small">{num1(o.benefit)} points per cast</div>
                            </>
                          )}
                        </td>
                        <td className="mono num">{o.maxed ? '—' : num(o.worth)}</td>
                        <td className="mono num">{o.maxed ? '—' : num(o.need)}</td>
                        <td className="mono num">{o.maxed ? '—' : num1(o.rate)}</td>
                        <td className="small">
                          <PayWith o={o} />
                        </td>
                        <td>
                          {o.maxed ? null : isIgnored(o) ? (
                            <button className="btn ghost small" onClick={() => ignore(o.row.name, false)} title="Put it back in the list">
                              Restore
                            </button>
                          ) : (
                            <button className="btn ghost small" onClick={() => ignore(o.row.name, true)} title="Leave this spell out: you will not put motes into it">
                              Ignore
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        ))
      )}
    </div>
  )
}
