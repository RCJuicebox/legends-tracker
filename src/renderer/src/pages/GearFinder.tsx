import { useMemo, useState } from 'react'
import { useRemembered } from '../remember'

import { mergeLevel, slotLabel } from '../../../core/inventory'
import { mergeBill } from '../../../core/mergeValue'
import { MOTE_RANKS } from '../../../core/motes'
import { useStock } from './MotePlanner'
import { DEFAULT_HIDDEN_ERAS, OTHER_ERA, OTHER_OUT_ERA } from '../../../core/gearFinder'
import { ROLE_LABELS, ROLE_PRESETS, type RoleKey } from '../../../core/statValue'
import type { CharacterSheet, InventoryView } from '../../../shared/types'
import { className } from '../../../shared/game/classes'
import { Ago, ErrorText, GameCommand, Info, PageLink, Pending, Progress, Segmented, ToggleChip, TypedNumber, Switch } from '../components/ui'
import { num, pct, signed } from '../../../core/format'
import { itemPageUrl } from '../../../core/wikiItem'
import { TAKP_FOCUS_NOTE } from '../../../core/takpFoci'
import { useGearModel, type GearMode } from '../gear/useGearModel'
import { useCharacterWeights } from '../gear/useCharacterWeights'
import { ItemIcon, SourceLine, sourceMobs } from './gearBits'
import { useInvoke, useModule } from '../hooks'
import { DropsFrom, useCommunityDrops } from '../components/Community'
import { FocusTab } from './GearFocus'
import { OptimizeTab } from './GearOptimize'
import { TrioSweepCard } from '../gear/TrioSweepCard'
import { StayCard } from '../gear/StayCard'
import { PetTab } from './GearPet'
import { EffectsTab } from './GearEffects'
import { MergeTab } from './GearMerge'

export type { GearMode }

/** What each era button stands for, as its tooltip and in the "i" beside the row. */
function eraTip(era: string): string {
  return era === OTHER_ERA
    ? 'No era on the wiki page and no drop zone to tell by: quested, crafted and vendor items mostly'
    : era === OTHER_OUT_ERA
      ? 'Out of era on the wiki, in no expansion named here: FearHateRevamp, HoleVP, WarrensFearHateRevamp and Unknown Era pages'
      : era === 'Classic'
        ? "Everything the wiki counts as in era for EverQuest Legends: Classic, and Legends' live zones (Fear, Hate, Hole, Sky, Temple, Warrens, Paineel, Stonebrunt, Nektropos Castle)"
        : DEFAULT_HIDDEN_ERAS.includes(era)
          ? `${era}: out of era on EverQuest Legends`
          : `${era}: live on EverQuest Legends (Chardok, Veksar and the epics with it)`
}

export function GearFinder({ view, sheet, mode, onPlan }: { view: InventoryView; sheet: CharacterSheet | null; mode: GearMode; onPlan?: () => void }) {
  // The best merge reads only what is worn and the wiki's stats for it: none of the catalog, its
  // foci, effects or recipes is fetched or worked out for it (LT-388).
  if (mode === 'merge') return <MergeView view={view} sheet={sheet} onPlan={onPlan} />
  return <Finder view={view} sheet={sheet} mode={mode} />
}

function MergeView({ view, sheet, onPlan }: { view: InventoryView; sheet: CharacterSheet | null; onPlan?: () => void }) {
  const c = useCharacterWeights(view, sheet)
  return <MergeTab view={view} weights={c.weights} hands={c.hands} preset={c.controls.preset} setPreset={c.controls.setPreset} onPlan={onPlan} />
}

function Finder({ view, sheet, mode }: { view: InventoryView; sheet: CharacterSheet | null; mode: GearMode }) {
  const g = useGearModel(view, sheet, mode)
  const { catalog, model, results, stats, classes, level, role, conv, acState, acFactor, overCap, secondaryInUse, twoHanders, eraCounts, lines, wanted, points, setPoints } = g
  const {
    ratioFirst,
    setRatioFirst,
    preset,
    setPreset,
    setCustom,
    twoHandMode,
    setTwoHandMode,
    compare,
    setCompare,
    hiddenEras,
    setHiddenEras,
    slot,
    setSlot,
    capMode,
    setCapMode,
    judge,
    setJudge
  } = g.controls
  const [showWeights, setShowWeights] = useState(false)
  // Where other players saw each piece not owned drop (Community data): the wiki's word is often old or missing.
  const toGet = useMemo(() => (results ?? []).flatMap((r) => r.candidates.filter((c) => !c.owned).map((c) => c.item.title)), [results])
  const drops = useCommunityDrops(toGet, 3)
  // Each drop's mob with one spot alone in its zone gets that spot's /waypoint, beside its name: from
  // the Slayer module's spawn tables, so only while it is on.
  const spawnsOn = useModule('slayer')
  const asks = useMemo(() => {
    const all = (results ?? []).flatMap((r) => r.candidates.flatMap((c) => sourceMobs(c.item)))
    return [...new Map(all.map((a) => [`${a.zone}|${a.mob}`, a])).values()].sort((x, y) => `${x.zone}|${x.mob}`.localeCompare(`${y.zone}|${y.mob}`))
  }, [results])
  const waypoints = useInvoke(spawnsOn && asks.length ? 'slayer:waypoints' : null, [asks]).data
  // The settings under the first row fold to one line: they are set once and read past on every tab.
  const [unfolded, setUnfolded] = useRemembered<boolean>('gear.settings', false)
  const state = catalog.state
  const refresh = catalog.refresh

  if (!state) return <Pending what="the item catalog" error={catalog.error} retry={catalog.reload} />
  const p = state.progress

  if (!state.file || !model) {
    return (
      <div className="card stack gap-12 lt-finder-intro">
        <h2 className="m-0">Item catalog</h2>
        <p className="muted m-0">
          The upgrade finder, the focus effects and the optimiser read every piece of equipment on eqlwiki.com: what your classes, race and level can use, and what focus effects it
          carries. That needs the wiki's item catalog first: a few minutes to download the first time, less once a week after, kept on this PC.
        </p>
        {p.busy ? (
          <Progress done={p.pages} total={p.total || 11000} label="Item catalog download" />
        ) : (
          <div className="row">
            <button className="btn primary" onClick={() => void refresh()}>
              Download the item catalog
            </button>
            {p.error && <ErrorText>Could not download it: {p.error}</ErrorText>}
          </div>
        )}
      </div>
    )
  }

  if (mode === 'pet')
    return classes.length ? (
      <PetTab m={model} />
    ) : (
      <div className="card empty">
        Set your classes and level on the <PageLink page="stats">Stats page</PageLink>, and the pet tools will know what your pet can wear.
      </div>
    )

  // What can go weighs every trio by its own role presets: Gear's settings for the trio played are not its.
  if (mode === 'sweep' || mode === 'kept')
    return classes.length ? (
      mode === 'sweep' ? (
        <TrioSweepCard m={model} />
      ) : (
        <StayCard m={model} />
      )
    ) : (
      <div className="card empty">
        Set your classes and level on the <PageLink page="stats">Stats page</PageLink>, and the check will know your race and stats.
      </div>
    )

  const shown = (results ?? []).filter((r) => slot === 'all' || r.slot === slot)
  const withUpgrades = shown.filter((r) => r.candidates.length)
  const none = shown.filter((r) => !r.candidates.length && r.current)
  const scoring = mode !== 'focus'
  const lootedCount = model.looted.length

  return (
    <div className="stack gap-12">
      {(lootedCount > 0 || model.raisedByLoot > 0) && (
        <div className="notice info">
          {lootedCount > 0 &&
            `${lootedCount} piece${lootedCount === 1 ? '' : 's'} of gear you looted since the inventory export ${lootedCount === 1 ? 'counts' : 'count'} as yours`}
          {lootedCount > 0 && model.raisedByLoot > 0 && ', and '}
          {model.raisedByLoot > 0 &&
            `${model.raisedByLoot} item${model.raisedByLoot === 1 ? '' : 's'} ${model.raisedByLoot === 1 ? 'is' : 'are'} at the +N your log saw ${model.raisedByLoot === 1 ? 'it' : 'them'} merged to on looting`}
          . The log does not say what you sold or destroyed since: type <GameCommand cmd="/outputfile inventory" /> in game to set it straight.
        </div>
      )}
      <div className="card stack gap-12">
        {scoring && (
          <div className="row">
            <b>Weigh stats for</b>
            <Segmented label="Weigh stats for" value={preset} onChange={setPreset} options={[...Object.keys(ROLE_PRESETS), 'Custom'].map((name) => [name, name] as const)} />
            <label
              className="row tight small"
              title="In Primary and Secondary, a better weapon ratio wins over any stats, focus or effects: the weights only choose between weapons of about the same ratio. Change the other weights freely; the hands keep the best-ratio weapons. Worn effects, procs and merges are weighed as before."
            >
              <Switch on={ratioFirst} onChange={(v) => setRatioFirst(v)} />
              Weapons: best ratio first
            </label>
            <button
              className="btn ghost small"
              aria-expanded={showWeights && unfolded}
              onClick={() => {
                // The weights are among the settings that fold away: showing them unfolds them.
                setShowWeights(!(showWeights && unfolded))
                if (!(showWeights && unfolded)) setUnfolded(true)
              }}
            >
              {showWeights && unfolded ? 'Hide weights' : 'Show weights'}
            </button>
            <span className="grow" />
            {(mode === 'finder' || mode === 'optimize') && (
              <>
                <b>Compare</b>
                <Segmented
                  label="Compare"
                  value={compare}
                  onChange={setCompare}
                  options={[
                    ['drop', 'As they drop', 'Candidates as they drop, at +0, against your gear at its merge level'],
                    ['level', 'At your merge level', 'Candidates merged to the same level as the item they would replace']
                  ]}
                />
                <Info
                  label="About Compare"
                  text="As they drop: candidates at +0, against your gear at its merge level. At your merge level: candidates merged to the same level as the item they would replace. The Gear optimiser's All gear mode compares them the same way."
                />
              </>
            )}
            {mode === 'finder' && (
              <>
                <b>Judge</b>
                <Segmented
                  label="Judge"
                  value={judge}
                  onChange={setJudge}
                  options={[
                    ['round', 'In the round', 'Everything you own rearranged around the candidate: the item it pushes out may go to an Any slot, and foci go where they do most'],
                    ['slot', 'This slot only', 'One slot, one item out: quicker, and blind to where the displaced item could go']
                  ]}
                />
                <Info
                  label="About Judge"
                  text="In the round: each candidate is added to everything you own and the optimiser wears the lot as well as it can; the gain is what the whole set gains, so the item it pushes out may move to a free Any slot, each focus you own goes on the best piece of its kind as an exaltation, and a lore twin or a two-hander is caught. This slot only: the candidate against the one item it replaces; that item's focus is not lost, since it can be made into an exaltation and put in the candidate."
                />
              </>
            )}
          </div>
        )}
        {unfolded ? (
          <>
            <div className="row small">
              <span className="grow" />
              <button className="btn ghost small" aria-expanded onClick={() => setUnfolded(false)}>
                Fold these away
              </button>
            </div>
            {mode !== 'optimize' && (
              <div className="row gap-8">
                <b>Eras</b>
                <Info
                  label="About the eras"
                  text={
                    <>
                      <div>Each button shows or hides that era's items. Classic: {eraTip('Classic').replace(/^Everything/, 'everything')}.</div>
                      <div>
                        {OTHER_ERA}: {eraTip(OTHER_ERA)}.
                      </div>
                      <div>
                        {OTHER_OUT_ERA}: {eraTip(OTHER_OUT_ERA)}.
                      </div>
                      <div>Kunark is live (since 8 December 2026); Velious and Luclin are out of era on EverQuest Legends.</div>
                    </>
                  }
                />
                {eraCounts.map(([era, n]) => {
                  const on = !hiddenEras.includes(era)
                  return (
                    <ToggleChip
                      key={era}
                      className="accent"
                      on={on}
                      title={eraTip(era)}
                      onChange={() => setHiddenEras(on ? [...hiddenEras, era] : hiddenEras.filter((e) => e !== era))}
                    >
                      {era} <small>{num(n)}</small>
                    </ToggleChip>
                  )
                })}
                <button className="btn ghost small" onClick={() => setHiddenEras(DEFAULT_HIDDEN_ERAS)}>
                  Live eras only
                </button>
              </div>
            )}
            {scoring && (
              <>
                <div className="row small">
                  <b>AC soft cap</b>
                  <Segmented
                    label="AC soft cap"
                    value={capMode}
                    onChange={setCapMode}
                    options={[
                      ['auto', acState ? `Auto: ${acState.over ? 'over' : 'under'}` : 'Auto'],
                      ['over', 'Over'],
                      ['under', 'Under']
                    ]}
                  />
                  <span className="muted">
                    {overCap
                      ? `AC counts at ${pct(acFactor.gear)} of its weight, what one more point of gear AC is worth past the soft cap; a shield's at ${pct(acFactor.shield)}, since it lifts the cap too.`
                      : 'AC counts in full: you are under the soft cap.'}
                    {acState && capMode === 'auto' && ` Mitigation ${num(acState.mitigation)} against a soft cap of ${num(acState.cap)}, from ${acState.from}.`}
                  </span>
                </div>
                <div className="row small">
                  <b>Primary</b>
                  <Segmented
                    label="Primary"
                    value={twoHandMode}
                    onChange={setTwoHandMode}
                    options={[
                      ['auto', `Auto: ${secondaryInUse ? 'one-handed' : 'any'}`],
                      ['one', 'One-handed'],
                      ['any', 'Include two-handed']
                    ]}
                  />
                  <span className="muted">{twoHanders ? 'Two-handed weapons are suggested for Primary.' : 'Two-handed weapons are left out: your secondary hand is in use.'}</span>
                </div>
                <FocusPoints points={points} setPoints={setPoints} wanted={wanted.size} lines={lines.length} />
                <div className="small muted lt-worth">
                  <b>What a point is worth to you:</b> {conv.notes.join(' · ')}
                  {conv.offensePerStr ? ' · STR adds ⅔ Offense' : ''} · AGI adds {conv.avoidancePerAgi.toFixed(2)} avoidance · DEX only helps procs (it does not move crit on
                  Legends)
                  {g.hands ? (
                    <span
                      title={`Swings a round: ${g.hands.swings.main.toFixed(2)} main hand, ${g.hands.swings.off.toFixed(2)} off hand. Dual wield ${Math.round(g.hands.dual * 100)}% = (Dual Wield ${g.hands.dualWield} + level ${g.level}${g.hands.ambidexterity ? ` + Ambidexterity ${g.hands.ambidexterity}` : ''}) ÷ 375; the off hand doubles with Double Attack ${g.hands.doubleAttack}${g.hands.doubleAttack < 150 ? ' only from 150' : ''}. EQEmu's attack rounds, as on the Stats page, with your skills from the log.`}
                    >
                      {' '}
                      · the off hand swings {Math.round((g.hands.swings.off / g.hands.swings.main) * 100)}% as often as the main hand, so a weapon counts {g.hands.main.toFixed(2)}×
                      in Primary and {g.hands.off.toFixed(2)}× in Secondary
                    </span>
                  ) : (
                    ' · weapons count alike in both hands (no Dual Wield skill in your log yet)'
                  )}
                </div>
                {showWeights && (
                  <div className="lt-weights">
                    {(Object.keys(ROLE_LABELS) as RoleKey[]).map((k) => (
                      <label key={k} className="lt-weight">
                        <span>{ROLE_LABELS[k]}</span>
                        <TypedNumber
                          step={0.1}
                          value={role[k]}
                          title={
                            k === 'ac' && overCap
                              ? `Counts as ${Math.round(role.ac * acFactor.gear * 100) / 100} while over the soft cap (a shield's ${Math.round(role.ac * acFactor.shield * 100) / 100})`
                              : undefined
                          }
                          onCommit={(v) => {
                            setCustom({ ...role, [k]: v })
                            setPreset('Custom')
                          }}
                        />
                      </label>
                    ))}
                  </div>
                )}
              </>
            )}
          </>
        ) : (
          <div className="row small muted">
            <span>
              {[
                mode !== 'optimize' &&
                  `Eras: ${
                    eraCounts
                      .filter(([e]) => !hiddenEras.includes(e))
                      .map(([e]) => e)
                      .join(', ') || 'none'
                  }`,
                scoring && (overCap ? `AC at ${pct(acFactor.gear)} (a shield's ${pct(acFactor.shield)}), over the soft cap` : 'AC in full, under the soft cap'),
                scoring && (twoHanders ? 'two-handers in Primary' : 'one-handed Primary'),
                scoring && `a 10% focus on every spell worth ${num(points)} points, ${wanted.size} of ${lines.length} focus lines wanted`
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
            <button className="btn ghost small" aria-expanded={false} onClick={() => setUnfolded(true)}>
              Change…
            </button>
          </div>
        )}
        <div className="row small muted gap-16">
          <span>
            For{' '}
            <b>
              {classes.length ? classes.map(className).join(' / ') : 'no classes set'}, level {level}
              {stats.race === 'iksar' ? ', Iksar' : ''}
            </b>{' '}
            (from the Stats page)
          </span>
          {mode === 'finder' && (
            <select aria-label="Slot" value={slot} onChange={(e) => setSlot(e.target.value)}>
              <option value="all">Every slot</option>
              {(results ?? []).map((r) => (
                <option key={r.slot} value={r.slot}>
                  {slotLabel(r.slot)}
                </option>
              ))}
            </select>
          )}
          <span className="grow" />
          <span className="faint">
            {num(state.file.items.length)} pieces from eqlwiki, fetched <Ago t={state.file.fetchedAt} />
          </span>
          {p.busy ? (
            <Progress done={p.pages} total={p.total || 11000} label="Item catalog download" small />
          ) : (
            <button className="btn ghost small" onClick={() => void refresh()}>
              Refresh
            </button>
          )}
        </div>
      </div>

      {!classes.length ? (
        <div className="card empty">
          Set your classes and level on the <PageLink page="stats">Stats page</PageLink>, and these tools will know what you can wear.
        </div>
      ) : mode === 'focus' ? (
        <FocusTab m={model} />
      ) : mode === 'effects' || mode === 'procs' ? (
        <EffectsTab key={mode} m={model} kind={mode === 'effects' ? 'worn' : 'proc'} />
      ) : mode === 'optimize' ? (
        <OptimizeTab m={model} />
      ) : (
        <>
          <div className={`lt-finder${g.resultsStale ? ' stale' : ''}`} aria-busy={g.resultsStale}>
            {withUpgrades.map((r) => (
              <div key={r.slot} className="card lt-finder-slot">
                <div className="lt-finder-head">
                  <span className="lt-slot">{slotLabel(r.slot)}</span>
                  {r.archer && (
                    <span
                      className="chip pill"
                      title={`Ranger: your bow with your best arrow (ratio ${num(r.archer.ratio)}) beats your main hand (${num(r.archer.melee)}), so you fight with the bow. Bow and shield out-damage dual wielding: the offhand gets no weapons, and Range only bows at least as good`}
                    >
                      bow and shield
                    </span>
                  )}
                  {ratioFirst && (r.slot === 'Primary' || (r.slot === 'Secondary' && !r.archer)) && (
                    <span
                      className="chip pill"
                      title="Weapons go by ratio first: gains in the hands count weapon ratio 100 times over, so a better-ratio weapon always comes first"
                    >
                      ratio first
                    </span>
                  )}
                  {r.current ? (
                    <span className="small muted">
                      replaces <b>{r.current.item.name}</b> · score {num(r.current.score)}
                      {(r.current.effectLoss ?? 0) > 0 && (
                        <span title="What its worn effect and proc add to your melee, by your weights: a candidate without them has to make up for it">
                          {' '}
                          + {num(r.current.effectLoss!)} effects
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="small muted">empty slot</span>
                  )}
                </div>
                {r.candidates.map((c) => (
                  <div key={c.item.title} className="lt-cand">
                    <ItemIcon icon={c.item.icon} />
                    <div className="lt-cand-body">
                      <div className="row gap-8">
                        <a className="lt-cand-name" href={itemPageUrl(c.item)} target="_blank" rel="noreferrer">
                          {c.item.title}
                        </a>
                        {c.owned && <span className="chip pill gold">you have one</span>}
                        {!c.owned && compare === 'level' && r.current && mergeLevel(r.current.item.name) > 0 && <MergeBill level={mergeLevel(r.current.item.name)} />}
                        <span
                          className="chip pill"
                          title={
                            c.eraInferred
                              ? c.eraBy === 'recipe'
                                ? 'Worked out from what it is made of: the latest era among its ingredients; the wiki page has no era'
                                : 'Worked out from the zones it drops in; the wiki page has no era'
                              : undefined
                          }
                        >
                          {c.era}
                          {c.eraInferred ? ` · by ${c.eraBy ?? 'zone'}` : ''}
                        </span>
                        {c.focus && (
                          <span
                            className={`chip pill ${c.focus.gain > 0 ? 'will' : ''}`}
                            title={[
                              c.focus.gain > 0 ? `Adds ${num(c.focus.gain)} to your focus effects` : 'A focus you already have as good, or one you do not want',
                              ...(c.item.focusFrom === 'takp' ? [TAKP_FOCUS_NOTE] : [])
                            ].join('\n')}
                          >
                            {c.focus.name}
                            {c.item.focusFrom === 'takp' ? ' · TAKP, unconfirmed' : ''}
                          </span>
                        )}
                        {c.focusLost && (
                          <span
                            className="chip pill warn"
                            title={`An exaltation keeps its item's classes and slots, so ${r.current?.item.name ?? 'the worn item'}'s focus cannot go in this one: losing it costs ${num(c.focusLost.loss)}`}
                          >
                            loses {c.focusLost.names.join(', ')}
                          </span>
                        )}
                        {c.effects &&
                          [
                            ['worn', c.effects.worn],
                            ['proc', c.effects.proc]
                          ]
                            .filter(([, name]) => name)
                            .map(([kind, name]) => (
                              <span
                                key={kind}
                                className={`chip pill ${c.effects!.gain > 0 ? 'will' : ''}`}
                                title={`${kind === 'worn' ? 'Worn effect' : 'Proc (from a weapon in your hands)'}${c.effects!.gain ? `; with it the set's worn effects and procs change by ${num(c.effects!.gain)}` : ''}`}
                              >
                                {name}
                              </span>
                            ))}
                      </div>
                      <div className="lt-diffs">
                        {c.diffs.slice(0, 7).map((d) => (
                          <span key={d.key} className={d.delta > 0 ? 'ok-text' : 'bad-text'}>
                            {signed(d.delta, 2)} {d.label}
                          </span>
                        ))}
                      </div>
                      <div className="faint small">
                        <SourceLine item={c.item} waypoints={waypoints} />
                        {!c.owned && drops?.[c.item.title] && (
                          <>
                            {' · '}
                            <DropsFrom sources={drops[c.item.title]} />
                          </>
                        )}
                      </div>
                      {c.round && (c.round.placed !== r.slot || c.round.moves.length > 1) && (
                        <div className="small muted">
                          {c.round.placed && c.round.placed !== r.slot ? `Goes in ${slotLabel(c.round.placed)}. ` : ''}
                          {c.round.moves
                            .filter((m) => m.in !== c.item.title)
                            .map((m) => (m.in ? `${m.in} → ${slotLabel(m.slot)}` : `${m.out} → carried`))
                            .join(' · ')}
                        </div>
                      )}
                    </div>
                    <span
                      className="lt-gain"
                      title={
                        c.round
                          ? `What the whole set gains with it, everything rearranged (this slot alone: ${c.delta > 0 ? '+' : ''}${num(c.delta)})`
                          : 'How much higher it scores than what you wear, by your weights, focus effects included'
                      }
                    >
                      +{num(c.round ? c.round.delta : c.delta)} <span className="faint small">points</span>
                    </span>
                  </div>
                ))}
              </div>
            ))}
          </div>
          {!withUpgrades.length && <div className="card empty">Nothing on the wiki beats what you wear{slot !== 'all' ? ' there' : ''}, by these weights.</div>}
          {none.length > 0 && (
            <p className="small muted">
              Nothing beats what you wear in: <b>{none.map((r) => slotLabel(r.slot)).join(', ')}</b>.
            </p>
          )}
          <p className="faint small">
            Weights are on outcomes (HP, mana, AC, avoidance, Offense, haste…); a raw stat counts for what it buys you, worked out from your classes, level, current stats and AAs,
            the same formulas the Stats page checks against the game. Focus effects you want (Effects › Focus items) count only for what is new: any item&rsquo;s focus can be made
            into an exaltation, the item kept, and put in another piece of its kind, so replacing an item loses no focus, and a candidate gains for its focus only when it is better
            than what you have in that line. Worn effects and procs count as what they add to your melee and, for worn effects, the stats they give (Effects › Worn effects and
            Procs). Your two Any slots take any piece of gear. Scores only rank items against each other. The wiki holds base stats, so a candidate "as it drops" is at +0 while
            your gear counts at its merge level; switch to "At your merge level" to compare like with like. In era and out of era follow eqlwiki's own list; an item with no era on
            its page takes the era of the zones it drops in. Item data from eqlwiki.com.
          </p>
        </>
      )}
    </div>
  )
}

function FocusPoints({ points, setPoints, wanted, lines }: { points: number; setPoints: (n: number) => void; wanted: number; lines: number }) {
  return (
    <div className="row small">
      <b>Focus effects</b>
      <span className="muted">making every spell you cast 10% better is worth</span>
      <TypedNumber step={25} value={points} style={{ width: 72 }} aria-label="Points for making every spell 10% better" onCommit={setPoints} />
      <span className="muted">
        points; a focus counts for the spells it touches, by how often you cast them, and only when it beats the one you have in its line (a focus moves between items as an
        exaltation, so it is never lost with one). {wanted} of the {lines} that touch your spells are wanted (Effects › Focus items).
      </span>
    </div>
  )
}

/** What a +0 drop takes to reach the level it is compared at (LT-742): "+6 costs 9 Superior, 3 Greater … · you can make 4". */
function MergeBill({ level }: { level: number }) {
  const stock = useStock().data
  const bill = mergeBill(level, stock?.counts)
  if (!bill.motes.length) return null
  const text = bill.motes.map((m) => `${num(m.count)} ${MOTE_RANKS[m.mote].name || 'Potential'}`).join(', ')
  return (
    <span
      className="chip pill"
      title={`To merge a +0 one up to +${level}: ${text}${bill.canMake !== null ? `. Your motes make ${num(bill.canMake)} ${MOTE_RANKS[bill.top].name || 'Potential'}` : ''}`}
    >
      +{level} costs {bill.motes[0].count} {MOTE_RANKS[bill.top].name || 'Potential'}
      {bill.motes.length > 1 ? ' …' : ''}
      {bill.canMake !== null ? ` · you can make ${num(bill.canMake)}` : ''}
    </span>
  )
}
