import { useMemo, useRef, useState } from 'react'
import { act, showError } from '../toast'
import { useInvoke } from '../hooks'
import { remember, useRemembered } from '../remember'
import { CLASS_TABLE } from '../../../shared/game/classes'
import { num } from '../../../core/format'
import { itemKey, parseStatsBlock, placeLabel } from '../../../core/inventory'
import { isMergeSpare, storageMarksOf } from '../../../core/storageMarks'
import {
  allTrios,
  atSweepMerge,
  bestFocusCarriers,
  epicKeeps,
  onPetKeeps,
  petSweepKeeps,
  petSweepSpells,
  PET_SWEEP_OWNER,
  PET_SWEEP_SLOTS,
  readSweep,
  sweepFingerprint,
  sweepResult,
  SWEEP_LEVEL,
  SWEEP_MERGE,
  SWEEP_PASSES,
  SWEEP_ROLES,
  swingCapsOf,
  trioHands,
  withChosen,
  type FocusCarrier,
  type SwingCaps,
  type PetSweepPet,
  type SweepJob
} from '../../../core/trioSweep'
import { PET_ROLE_PRESETS, type PetPiece } from '../../../core/pets'
import type { GearInput } from '../../../core/gearWork'
import type { GearModel } from './useGearModel'
import { runSweep } from './sweepRunner'
import { epicUsesOf } from '../../../features/epics/core'
import { Disclosure } from '../components/ui'
import { SkinBuildOutcome, useSkinBuild } from '../components/SkinBuild'

// Gear › Optimize: what is best in slot for no trio (core/trioSweep.ts), so it can go. The sweep's verdicts
// are kept per character for Gear's "Where everything is", and a skin that draws them (storageMarks in its
// legends-tracker.json) lists what can go from Storage beside its lists (core/storageMarks.ts).

/** Remembered under `${SWEEP_KEY}.${character}`. */
export const SWEEP_KEY = 'gear.trioSweep'
/** What the player chose to keep off the can-go list, by item name: remembered under `${CHOSEN_KEY}.${character}`. */
export const CHOSEN_KEY = 'gear.trioSweep.chosen'

export function TrioSweepCard({ m }: { m: GearModel }) {
  const character = m.view.character
  const [saved] = useRemembered<unknown>(`${SWEEP_KEY}.${character}`, null)
  const [chosen, setChosen] = useRemembered<string[]>(`${CHOSEN_KEY}.${character}`, [])
  const checked = useMemo(() => readSweep(saved), [saved])
  const sweep = useMemo(() => (checked ? withChosen(checked, chosen) : null), [checked, chosen])
  const [chosenOpen, setChosenOpen] = useState(false)
  const builds = useInvoke('skins:builds')
  const skins = (builds.data ?? []).filter((b) => b.storageMarks)
  const rebuild = useSkinBuild(character)
  const [marking, setMarking] = useState(false)
  const [running, setRunning] = useState<{ done: number; total: number } | null>(null)
  const [open, setOpen] = useState(false)
  const cancel = useRef(false)
  // Every piece owned and every Storage exaltation, whoever may use them; the trio is each search's own.
  // Each search runs twice: as merged now, and each piece as if merged to +10 (SWEEP_MERGE), from its wiki stats.
  const byKey = useMemo(() => new Map(m.catalog.map((it) => [itemKey(it.title), it])), [m.catalog])
  const fullPieces = useMemo(
    () =>
      atSweepMerge(m.pieces, (name) => {
        const c = byKey.get(itemKey(name))
        return c ? parseStatsBlock(c.statsblock) : null
      }),
    [m.pieces, byKey]
  )
  const input = useMemo<GearInput>(
    () => ({ pieces: m.pieces, exaltations: m.storedExaltations, wearer: m.wearer, weights: m.weights, twoHanders: true, hands: null, worth: null, effects: m.effects.inputs }),
    [m.pieces, m.storedExaltations, m.wearer, m.weights, m.effects.inputs]
  )
  const fullInput = useMemo<GearInput>(() => ({ ...input, pieces: fullPieces }), [input, fullPieces])
  const stale = !!checked && checked.fingerprint !== sweepFingerprint(input)
  // What can go: owned pieces (worn aside) and Storage exaltations the sweep judged and nothing keeps.
  const go = useMemo(() => {
    if (!sweep) return []
    const judged = new Set(sweep.judged)
    const worn = m.pieces.filter((p) => p.from === 'worn').map((p) => p.item.name)
    const out = new Map<string, { name: string; where: Set<string> }>()
    const add = (name: string, where: string) => {
      if (sweep.keep[name] !== undefined || !judged.has(name) || isMergeSpare(name, worn)) return
      const e = out.get(name) ?? { name, where: new Set<string>() }
      e.where.add(where)
      out.set(name, e)
    }
    for (const p of m.pieces) if (p.from !== 'worn') add(p.item.name, p.from === 'storage' ? 'Storage › Equipment' : p.from === 'pet' ? 'On your pet' : placeLabel(p.item.location))
    for (const e of m.storedExaltations) add(e.item.name, 'Storage › Exaltations')
    return [...out.values()].sort((a, b) => a.name.localeCompare(b.name))
  }, [sweep, m.pieces, m.storedExaltations])

  // The Magician's newest pet of each kind by SWEEP_LEVEL (core/trioSweep.ts's petSweepSpells), dressed
  // from what is owned but not worn: the pet cannot wear what you do. (Let it pick from worn gear and it
  // took the character's Cloak of Flames +10 for its 46% haste, so the 45% belt it really wears went.)
  // A kind whose newest wiki pages cannot be read is left out; the rest still run.
  const petKeeps = async (): Promise<ReturnType<typeof petSweepKeeps> & { names: string[] }> => {
    const none = { keep: new Map(), searches: 0, names: [] }
    const state = await act('pet:state', character, [PET_SWEEP_OWNER], SWEEP_LEVEL)
    const pets: PetSweepPet[] = []
    for (const kind of petSweepSpells(state?.spells ?? [])) {
      for (const spell of kind) {
        const p = await act('pet:profile', spell)
        if (!p?.profile) continue
        const caps = await act('stats:caps', p.profile.classes, p.profile.level)
        if (caps) pets.push({ profile: p.profile, factors: caps.factors })
        break
      }
    }
    if (!pets.length) return none
    const petPieces = (from: typeof m.pieces) =>
      from.flatMap((p): PetPiece[] => {
        if (!p.r || !p.stats || p.from === 'worn') return []
        const c = byKey.get(itemKey(p.item.name))
        return [{ item: p.item, from: p.from, key: p.key, r: p.r, stats: p.stats, lore: p.lore, noPet: !!c && /\bNO PET\b/i.test(c.statsblock) }]
      })
    // As the trios: at +10 and as merged now, either keeping.
    const full = petSweepKeeps(petPieces(fullPieces), pets)
    const now = petSweepKeeps(petPieces(m.pieces), pets)
    for (const [name, k] of now.keep) if (!full.keep.has(name)) full.keep.set(name, k)
    return { keep: full.keep, searches: full.searches + now.searches, names: pets.map((p) => p.profile.spell) }
  }

  const run = async () => {
    cancel.current = false
    const caps = await act(
      'stats:caps',
      CLASS_TABLE.map((c) => c.id),
      SWEEP_LEVEL
    )
    if (!caps) return
    // Each class's swing skills, for how much each hand's weapon counts per trio; Ambidexterity is the
    // character's own, and "best ratio first" as Gear's page has it.
    const swing: Record<string, SwingCaps> = {}
    for (const c of CLASS_TABLE) {
      const own = await act('stats:caps', [c.id], SWEEP_LEVEL)
      if (!own) return
      swing[c.id] = swingCapsOf(own.skills)
    }
    const scale = (m.weaponHands?.main ?? 1) / (m.hands?.main ?? 1)
    const base: SweepJob[] = allTrios().flatMap((trio) => {
      const hands = trioHands(trio, swing, m.hands?.ambidexterity ?? 0, scale)
      return SWEEP_ROLES.map((role) => ({ trio, role, weights: m.weightsFor(trio, role, caps.factors), hands }))
    })
    const fullJobs = base.map((j) => ({ ...j, merge: SWEEP_PASSES.full }))
    const nowJobs = base.map((j) => ({ ...j, merge: SWEEP_PASSES.now }))
    const total = fullJobs.length + nowJobs.length
    setRunning({ done: 0, total })
    try {
      const full = await runSweep(
        fullInput,
        fullJobs,
        (done) => setRunning({ done, total }),
        () => cancel.current
      )
      if (!full) return
      const now = await runSweep(
        input,
        nowJobs,
        (done) => setRunning({ done: fullJobs.length + done, total }),
        () => cancel.current
      )
      if (!now) return
      // The two passes' pieces are in the same order, so one input names both passes' uses.
      const jobs = [...fullJobs, ...nowJobs]
      const uses = [...full, ...now]
      // The best focus of each line for each class, from what the items carry (their exaltations' too) and
      // the Storage exaltations, read for every class: the page's own focus report is the trio played's.
      const owned: { name: string; focus: string; r: FocusCarrier['r'] }[] = [
        ...m.pieces.flatMap((p) => m.fociOf(p.item).map((f) => ({ name: p.item.name, focus: f.name, r: p.r }))),
        ...m.storedExaltations.flatMap((e) => (e.focus ? [{ name: e.item.name, focus: e.focus, r: e.r }] : []))
      ]
      const report = owned.length
        ? await act(
            'gear:foci',
            [...new Set(owned.map((o) => o.focus))],
            CLASS_TABLE.map((c) => c.id),
            SWEEP_LEVEL,
            character,
            14
          )
        : null
      if (owned.length && !report) return
      const label = (line: string, kind: string) => report?.lines.find((l) => l.key === line)?.label ?? kind
      const carriers = owned.flatMap((o): FocusCarrier[] => {
        const f = report?.foci[o.focus]
        // Stronger first, then reaching higher-level spells: what any trio's spells would get of it.
        return f ? [{ name: o.name, focus: o.focus, line: f.line, label: label(f.line, f.kind), eff: f.pct + f.maxLevel / 1000, r: o.r }] : []
      })
      const pets = await petKeeps()
      // Kept even when the card is gone by the time it finishes.
      const result = sweepResult(
        input,
        jobs,
        uses,
        [
          onPetKeeps((m.pet.data?.gear?.items ?? []).map((g) => g.name)),
          epicKeeps([...m.pieces.map((p) => p.item.name), ...m.storedExaltations.map((e) => e.item.name)], epicUsesOf),
          pets.keep,
          bestFocusCarriers(carriers)
        ],
        Date.now(),
        pets.searches
      )
      remember(`${SWEEP_KEY}.${character}`, { ...result, pets: pets.names })
    } catch (err) {
      showError('The trio check stopped', err)
    } finally {
      setRunning(null)
    }
  }
  const choose = (name: string, keep: boolean) => setChosen(keep ? [...new Set([...chosen, name])].sort() : chosen.filter((n) => n !== name))
  const mark = async (skin: string) => {
    if (!sweep || !m.view.inventory) return
    setMarking(true)
    const worn = m.pieces.filter((p) => p.from === 'worn').map((p) => p.item.name)
    const marks = storageMarksOf(sweep, m.view.inventory.keyRing, character.split('_')[0], worn)
    // act() says what went wrong itself; marks that were not written are not rebuilt.
    if (await act('skins:saveStorageMarks', skin, marks)) await rebuild.run(skin)
    setMarking(false)
  }
  const kept = sweep ? Object.keys(sweep.keep).length : 0
  return (
    <div className="card stack gap-8">
      <div className="row">
        <h2 style={{ margin: 0 }}>Best in slot for any trio</h2>
        <span className="grow" />
        {running ? (
          <button className="btn small ghost" onClick={() => (cancel.current = true)}>
            Stop
          </button>
        ) : (
          <button className="btn small primary" onClick={() => void run()}>
            {sweep ? 'Check again' : 'Check every trio'}
          </button>
        )}
      </div>
      <span className="faint small">
        What you own (worn aside) that no trio would wear: the best use of what you own is worked out for every trio of three classes ({num(allTrios().length)}) under each of the{' '}
        {SWEEP_ROLES.length} roles ({SWEEP_ROLES.join(', ')}), at level {SWEEP_LEVEL}, each piece as merged now and again as if merged to +{SWEEP_MERGE} (motes take anything
        there), with your race and stats and your melee for worn effects and procs, each hand's weapon counted as often as it swings for that trio's classes (the offhand only when
        they dual wield). A piece or a Storage exaltation none of those sets wears can go, unless a pet&apos;s best set wears it or it is the best focus you own in its line for
        some class (focus effects are worth what they do to a trio&apos;s spells, which only the trio you play shows). The pets are a Magician&apos;s newest of each element, each a
        Warrior with a second class of its own, that may wear what their classes or a Magician could, with {PET_SWEEP_SLOTS} slots, under each pet role (
        {Object.keys(PET_ROLE_PRESETS).join(', ')}): Gear › Pet&apos;s rules, weapons by their ratio. To be safe each pet&apos;s top 3 one-handers and best two-hander stay too,
        ranked by damage and stats against modest fists, and the pets may wear gear up to level {SWEEP_LEVEL}. What an epic or class spell quest takes (Goals › Epics&apos; lists)
        stays, and so does what your pet wears now (<span className="mono">/pet inventory check</span>). A spare of something you wear stays too, to merge it up. Gear&apos;s
        &ldquo;Where everything is&rdquo; marks each item; a recipe you starred still keeps what it takes.
      </span>
      {running && (
        <div className="stack gap-4">
          <span className="small">
            {num(running.done)} of {num(running.total)} searches
          </span>
          <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={running.total} aria-valuenow={running.done}>
            <i style={{ width: `${(100 * running.done) / running.total}%` }} />
          </div>
        </div>
      )}
      {sweep && !running && (
        <>
          {stale && <span className="notice warn">What you own has changed since this ran: check again before getting rid of anything.</span>}
          <span>
            <b>{num(go.length)}</b> can go; {num(kept)} kept, of {num(sweep.judged.length)} judged ({new Date(sweep.at).toLocaleString()}).
          </span>
          {sweep.pets && (
            <span className="small muted">
              {sweep.pets.length ? `Pets dressed: ${sweep.pets.join(', ')}.` : 'No pet was dressed: the Magician pets’ wiki pages could not be read.'}
            </span>
          )}
          {go.length > 0 && (
            <>
              <Disclosure open={open} onToggle={() => setOpen(!open)}>
                What can go
              </Disclosure>
              {open && (
                <div className="lt-list">
                  {go.map((g) => (
                    <div key={g.name} className="lt-row">
                      <span className="lt-row-name" title={g.name}>
                        {g.name}
                      </span>
                      <span className="muted small">{[...g.where].join(', ')}</span>
                      <button className="btn small ghost" title="Keep it: off this list and the game's" onClick={() => choose(g.name, true)}>
                        Keep
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
          {chosen.length > 0 && (
            <>
              <Disclosure open={chosenOpen} onToggle={() => setChosenOpen(!chosenOpen)}>
                Kept by you ({num(chosen.length)})
              </Disclosure>
              {chosenOpen && (
                <div className="lt-list">
                  {chosen.map((name) => (
                    <div key={name} className="lt-row">
                      <span className="lt-row-name" title={name}>
                        {name}
                      </span>
                      <span className="muted small">{checked?.keep[name] ?? (checked?.judged.includes(name) ? 'the check would let it go' : 'not owned now')}</span>
                      <button className="btn small ghost" onClick={() => choose(name, false)}>
                        Undo
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
          {skins.length > 0 && (
            <div className="row">
              <span className="small muted">List what can go beside the lists on the Inventory window&apos;s Storage tab (again after Keep or Undo):</span>
              {skins.map((b) => (
                <button key={b.skin} className="btn small" disabled={marking || !!rebuild.busy} onClick={() => void mark(b.skin)}>
                  {marking && rebuild.busy === b.skin ? 'Rebuilding…' : `Mark in ${b.skin}`}
                </button>
              ))}
            </div>
          )}
          <SkinBuildOutcome build={rebuild} character={character} />
        </>
      )}
    </div>
  )
}
