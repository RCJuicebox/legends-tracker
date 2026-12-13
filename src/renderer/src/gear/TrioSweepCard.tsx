import { useMemo, useRef, useState } from 'react'
import { act, showError } from '../toast'
import { useInvoke } from '../hooks'
import { remember, useRemembered } from '../remember'
import { CLASS_TABLE } from '../../../shared/game/classes'
import { num } from '../../../core/format'
import { DODGE, OFFENSE } from '../../../core/combatModel'
import { itemKey, parseStatsBlock } from '../../../core/inventory'
import { isShownItem } from '../../../core/shownItems'
import { isMergeSpare, storageMarksOf } from '../../../core/storageMarks'
import {
  allTrios,
  atSweepMerge,
  bestFocusCarriers,
  goByPlace,
  modifierKeeps,
  rangedKeeps,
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
  DEFAULT_SWEEP_ROLES,
  sweepRolesOf,
  swingCapsOf,
  trioHands,
  withChosen,
  withCollections,
  type FocusCarrier,
  type SwingCaps,
  type PetSweepPet,
  type SweepJob,
  type SweepRole
} from '../../../core/trioSweep'
import { PET_ROLE_PRESETS, type PetPiece } from '../../../core/pets'
import type { GearInput } from '../../../core/gearWork'
import type { GearModel } from './useGearModel'
import { runSweep } from './sweepRunner'
import { epicUsesOf } from '../../../features/epics/core'
import { Disclosure, ToggleChip } from '../components/ui'
import { SkinBuildOutcome, useSkinBuild } from '../components/SkinBuild'

// Gear › What can go (its own tab since 2026-12-07; under the optimiser before): what is best in slot for no trio (core/trioSweep.ts), so it can go. The sweep's verdicts
// are kept per character for Gear's "Where everything is", and a skin that draws them (storageMarks in its
// legends-tracker.json) lists what can go from Storage beside its lists (core/storageMarks.ts).

/** Remembered under `${SWEEP_KEY}.${character}`. */
export const SWEEP_KEY = 'gear.trioSweep'
/** What the player chose to keep off the can-go list, by item name: remembered under `${CHOSEN_KEY}.${character}`. */
export const CHOSEN_KEY = 'gear.trioSweep.chosen'
/** The roles the check judges each trio under. */
const ROLES_KEY = 'gear.trioSweep.roles'

/** What each role's chip says it weighs. */
const ROLE_TITLES: Record<SweepRole, string> = {
  Balanced: 'A bit of everything',
  Tank: 'HP, AC, avoidance and resists first',
  Melee: 'Offense, haste and weapon ratio first',
  Caster: 'Mana and mana regen first',
  Custom: 'The weights you set on the Gear optimiser (Weigh stats for: Custom)'
}

/** Where the game's Collections take an item, by name: none when no page does (or before the game folder is read). */
export function useCollections(): (name: string) => readonly string[] {
  const q = useInvoke('gear:collections')
  return useMemo(() => {
    const places = q.data ?? {}
    return (name: string) => places[itemKey(name)] ?? []
  }, [q.data])
}

export function TrioSweepCard({ m }: { m: GearModel }) {
  const character = m.view.character
  const [saved] = useRemembered<unknown>(`${SWEEP_KEY}.${character}`, null)
  const [chosen, setChosen] = useRemembered<string[]>(`${CHOSEN_KEY}.${character}`, [])
  const [savedRoles, setRoles] = useRemembered<string[]>(ROLES_KEY, [])
  const roles = useMemo(() => sweepRolesOf(savedRoles), [savedRoles])
  const toggleRole = (r: SweepRole, on: boolean) => {
    const next = on ? [...roles, r] : roles.filter((x) => x !== r)
    // One role at least: the last one stays on.
    if (next.length) setRoles(sweepRolesOf(next))
  }
  const checked = useMemo(() => readSweep(saved), [saved])
  const collections = useCollections()
  // Kept for the Collections as the list is shown, so a check run before the patch needs no rerun.
  const sweep = useMemo(() => (checked ? withCollections(withChosen(checked, chosen), collections) : null), [checked, chosen, collections])
  const [chosenOpen, setChosenOpen] = useState(false)
  const builds = useInvoke('skins:builds')
  const skins = (builds.data ?? []).filter((b) => b.storageMarks)
  const rebuild = useSkinBuild(character)
  const [marking, setMarking] = useState(false)
  const [running, setRunning] = useState<{ done: number; total: number } | null>(null)
  const [open, setOpen] = useState(true)
  const cancel = useRef(false)
  // Every piece owned, whoever may use it; the trio is each search's own. Storage exaltations are left out,
  // neither judged nor put into pieces (Dan, 2026-12-07: "They require too much judgement": the check had
  // Gnoll Hide Lariat's stun proc go with no reason he could see).
  // Each search runs twice: as merged now, and each piece as if merged to +10 (SWEEP_MERGE), from its wiki stats.
  const byKey = useMemo(() => new Map(m.catalog.map((it) => [itemKey(it.title), it])), [m.catalog])
  const fullPieces = useMemo(
    () =>
      atSweepMerge(m.pieces, (name) => {
        // An item known only as the game showed it has no base to merge from: it keeps its own.
        const c = isShownItem(name) ? undefined : byKey.get(itemKey(name))
        return c ? parseStatsBlock(c.statsblock) : null
      }),
    [m.pieces, byKey]
  )
  const input = useMemo<GearInput>(
    () => ({ pieces: m.pieces, exaltations: [], wearer: m.wearer, weights: m.weights, twoHanders: true, hands: null, worth: null, effects: m.effects.inputs }),
    [m.pieces, m.wearer, m.weights, m.effects.inputs]
  )
  const fullInput = useMemo<GearInput>(() => ({ ...input, pieces: fullPieces }), [input, fullPieces])
  const stale = !!checked && checked.fingerprint !== sweepFingerprint(input)
  const ranRoles = checked?.roles ?? DEFAULT_SWEEP_ROLES
  const rolesChanged = !!checked && ranRoles.join() !== roles.join()
  // What can go: owned pieces (worn aside) the sweep judged and nothing keeps.
  // A row a copy, grouped by where it is (goByPlace); `go` counts the items.
  const groups = useMemo(() => {
    if (!sweep) return []
    const judged = new Set(sweep.judged)
    const worn = m.pieces.filter((p) => p.from === 'worn').map((p) => p.item.name)
    const copies = m.pieces
      .filter((p) => p.from !== 'worn' && sweep.keep[p.item.name] === undefined && judged.has(p.item.name) && !isMergeSpare(p.item.name, worn))
      .map((p) => ({ name: p.item.name, from: p.from, location: p.item.location }))
    return goByPlace(copies)
  }, [sweep, m.pieces])
  const go = useMemo(() => [...new Set(groups.flatMap((g) => g.boxes.flatMap((b) => b.rows.map((r) => r.name))))], [groups])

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
    // Each class's Offense and Dodge caps: a trio's skill mods are weighed at the best of its three.
    const offense: Record<string, number> = {}
    const dodge: Record<string, number> = {}
    for (const c of CLASS_TABLE) {
      const own = await act('stats:caps', [c.id], SWEEP_LEVEL)
      if (!own) return
      swing[c.id] = swingCapsOf(own.skills)
      offense[c.id] = own.skills.find((k) => k.id === OFFENSE)?.cap ?? 0
      dodge[c.id] = own.skills.find((k) => k.id === DODGE)?.cap ?? 0
    }
    const scale = (m.weaponHands?.main ?? 1) / (m.hands?.main ?? 1)
    const base: SweepJob[] = allTrios().flatMap((trio) => {
      const hands = trioHands(trio, swing, m.hands?.ambidexterity ?? 0, scale)
      return roles.map((role) => ({
        trio,
        role,
        weights: m.weightsFor(trio, role, caps.factors, { offense: Math.max(0, ...trio.map((c) => offense[c] ?? 0)), dodge: Math.max(0, ...trio.map((c) => dodge[c] ?? 0)) }),
        hands
      }))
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
      // The best focus of each line for each class, from what the items carry (their exaltations' too),
      // read for every class: the page's own focus report is the trio played's.
      const owned: { name: string; focus: string; r: FocusCarrier['r'] }[] = m.pieces.flatMap((p) => m.fociOf(p.item).map((f) => ({ name: p.item.name, focus: f.name, r: p.r })))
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
          epicKeeps(
            m.pieces.map((p) => p.item.name),
            epicUsesOf
          ),
          modifierKeeps(
            m.pieces.flatMap((p) => {
              const c = byKey.get(itemKey(p.item.name))
              return c ? [{ name: p.item.name, statsblock: c.statsblock }] : []
            })
          ),
          rangedKeeps(
            [
              { pieces: fullPieces, label: SWEEP_PASSES.full },
              { pieces: m.pieces, label: SWEEP_PASSES.now }
            ],
            allTrios(),
            m.wearer.race
          ),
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
        <h2 className="m-0">Best in slot for any trio</h2>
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
        roles picked below ({roles.join(', ')}), at level {SWEEP_LEVEL}, each piece as merged now and again as if merged to +{SWEEP_MERGE} (motes take anything there), with your
        race and stats and your melee for worn effects and procs, each hand's weapon counted as often as it swings for that trio's classes (the offhand only when they dual wield).
        A piece none of those sets wears can go (Storage exaltations are left out: what to keep of those is your call), unless a pet&apos;s best set wears it or it is the best
        focus you own in its line for some class (focus effects are worth what they do to a trio&apos;s spells, which only the trio you play shows). The pets are a Magician&apos;s
        newest of each element, each a Warrior with a second class of its own, that may wear what their classes or a Magician could, with {PET_SWEEP_SLOTS} slots, under each pet
        role ({Object.keys(PET_ROLE_PRESETS).join(', ')}): Gear › Pet&apos;s rules, weapons by their ratio. To be safe each pet&apos;s top 3 one-handers and best two-hander stay
        too, ranked by damage and stats against modest fists, and the pets may wear gear up to level {SWEEP_LEVEL}. What an epic, class spell or gear quest takes (Goals ›
        Epics&apos; and Quests&apos; lists) stays, as do the best tradeskill (or other skill) modifier you own for each skill, the best bard instrument modifier for each kind of
        instrument, and each trio&apos;s best ranged or throwing weapon by its ratio (a bow with your best arrow), and so does what your pet wears now (
        <span className="mono">/pet inventory check</span>). A spare of something you wear stays too, to merge it up. Gear&apos;s &ldquo;Where everything is&rdquo; marks each item;
        a recipe you starred still keeps what it takes.
      </span>
      <div className="row wrap gap-8">
        <span className="small muted">Weigh stats for:</span>
        {SWEEP_ROLES.map((r) => (
          <ToggleChip key={r} on={roles.includes(r)} title={ROLE_TITLES[r]} onChange={(on) => toggleRole(r, on)}>
            {r}
          </ToggleChip>
        ))}
      </div>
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
          {!stale && rolesChanged && <span className="notice info">The roles picked have changed since this ran ({ranRoles.join(', ')}): check again to judge by them.</span>}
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
              {open &&
                groups.map((g) => (
                  <section key={g.label} className="lt-go-section">
                    <div className="lt-go-head">
                      <h3>{g.label}</h3>
                      <span className="small muted">
                        {num(g.count)} {g.count === 1 ? 'piece' : 'pieces'} · {g.hint}
                      </span>
                    </div>
                    <div className={g.boxes.length > 1 || g.boxes[0].label ? 'lt-go-boxes' : 'lt-go-flat'}>
                      {g.boxes.map((b) => (
                        <div key={b.label || g.label} className={b.label ? 'lt-go-box' : 'lt-go-cols'}>
                          {b.label && <div className="lt-go-box-head">{b.label}</div>}
                          {b.rows.map((r, i) => (
                            <div key={`${r.name}|${r.slot}|${i}`} className={`lt-go-row${r.slot ? '' : ' noslot'}`}>
                              {r.slot && <span className="muted small">{r.slot}</span>}
                              <span className="lt-row-name" title={r.name}>
                                {r.name}
                              </span>
                              <button className="btn small ghost" title="Keep it: off this list" onClick={() => choose(r.name, true)}>
                                Keep
                              </button>
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  </section>
                ))}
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
