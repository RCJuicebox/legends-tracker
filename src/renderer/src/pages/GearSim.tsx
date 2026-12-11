import { Fragment, useMemo, useState } from 'react'
import { api } from '../api'
import { useItemInfo } from '../hooks'
import { useRemembered } from '../remember'
import { showError } from '../toast'
import { FilterBox, Info, Segmented, Switch, Tip } from '../components/ui'
import { num, num1, signed } from '../../../core/format'
import { isAmplified, itemKey, mergeLevel, parseStatsBlock, slotLabel, storedEquipment, type InvItem, type ItemStats } from '../../../core/inventory'
import { isShownItem } from '../../../core/shownItems'
import { MAX_LEVEL, TOP_LEVEL, VOID_TOUCHED_XP, plan } from '../../../core/moteCalc'
import { MOTE_RANKS } from '../../../core/motes'
import { DELTA_ORDER, addBills, addDeltas, deltaLabel, ladderRows, mergeBillBetween, mergeLadder, statDelta, voidWeeks, type MergeBill } from '../../../core/mergeSim'
import { ROLE_PRESETS } from '../../../core/statValue'
import { score, weightsForSlot } from '../../../core/gearFinder'
import type { CharacterSheet, InventoryView } from '../../../shared/types'
import type { WornSummary } from '../../../core/wornGear'
import { useCharacterWeights } from '../gear/useCharacterWeights'
import { useCatalog } from '../gear/useCatalog'
import { useStock } from './MotePlanner'
import { ItemIcon } from './gearBits'
import { MergePips, MergePlus } from './GearParts'
import type { Go } from '../nav'

// Gear › +11 simulator: one item at every merge level, or the whole worn set brought up to one level.

const LEVELS = Array.from({ length: TOP_LEVEL + 1 }, (_, n) => n)
const levelOptions = (min = 0) => LEVELS.map((n) => ({ value: n, label: `+${n}`, disabled: n < min }))
/** A rank as the Motes page's chips name it: "Major", "Potential". */
const rankName = (i: number) => MOTE_RANKS[i].name || 'Potential'

const HOW =
  'Stats at each level follow the merge formulas the wiki’s item level slider uses: values of 10 or less gain a point a level, larger ones a tenth of their base a level, ' +
  'weapon damage a tenth rounded down, haste and regen a point, weight 9% less; an item with two or more stats or resists gains a point of Void a level. ' +
  'An Amplification Exaltation adds a tenth more on top, rounded down (how it rounds is not settled). ' +
  `Cost: the level from +N takes 2^N item xp, counted here in the cheapest mote that works (rank N+1). The +10 bar takes 1,024 xp of Void-Touched Potential (${num(VOID_TOUCHED_XP)} each), ` +
  'then a Void Fragment of the Beyond makes the item +11.'

type SimMode = 'item' | 'set'

/** One item picked to simulate: owned (with where it is) or any item off the wiki. */
interface Picked {
  name: string
  location?: string
  augs?: InvItem['augs']
}

export function GearSim({ view, sheet, summary, go }: { view: InventoryView; sheet: CharacterSheet | null; summary: WornSummary; go?: Go }) {
  const [mode, setMode] = useRemembered<SimMode>('gear.sim.mode', 'item')
  const c = useCharacterWeights(view, sheet)
  const stock = useStock().data
  return (
    <div className="stack gap-12">
      <div className="card stack gap-12">
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <b>Simulate</b>
          <Segmented
            label="Simulate"
            value={mode}
            onChange={setMode}
            options={[
              ['item', 'One item', 'One item at every level from +0 to +11'],
              ['set', 'Whole set', 'Everything you wear brought up to one level']
            ]}
          />
          <Info label="How the simulator works" text={HOW} />
          <span className="grow" />
          <b>Weigh stats for</b>
          <Segmented
            label="Weigh stats for"
            value={c.controls.preset}
            onChange={c.controls.setPreset}
            options={[...Object.keys(ROLE_PRESETS), 'Custom'].map((name) => [name, name] as const)}
          />
        </div>
      </div>
      {mode === 'item' ? (
        <ItemSim view={view} weights={c.weights} hands={c.hands} stock={stock} go={go} />
      ) : (
        <SetSim view={view} summary={summary} weights={c.weights} hands={c.hands} />
      )}
    </div>
  )
}

type Weights = ReturnType<typeof useCharacterWeights>['weights']
type Hands = ReturnType<typeof useCharacterWeights>['hands']
type Stock = ReturnType<typeof useStock>['data']

/** Every piece of equipment owned: worn first, then bags, bank and Storage. */
function ownedGear(view: InventoryView): InvItem[] {
  const inv = view.inventory
  if (!inv) return []
  const seen = new Set<string>()
  const out: InvItem[] = []
  for (const it of [...inv.worn, ...inv.bags, ...inv.bank, ...inv.sharedBank, ...storedEquipment(inv)]) {
    if (seen.has(it.name)) continue
    seen.add(it.name)
    out.push(it)
  }
  return out
}

function ItemSim({ view, weights, hands, stock, go }: { view: InventoryView; weights: Weights; hands: Hands; stock: Stock; go?: Go }) {
  const worn = useMemo(() => view.inventory?.worn ?? [], [view.inventory])
  const owned = useMemo(() => ownedGear(view), [view])
  const [saved, setSaved] = useRemembered<Picked | null>(`gear.sim.item.${view.character}`, null)
  // Until one is picked, the first item worn.
  const picked = useMemo<Picked | null>(() => saved ?? (worn[0] ? { name: worn[0].name, location: worn[0].location, augs: worn[0].augs } : null), [saved, worn])
  const [q, setQ] = useState('')
  const catalog = useCatalog().state?.file?.items
  const info = useItemInfo(useMemo(() => (picked && !view.items[itemKey(picked.name)] ? [picked.name] : []), [picked, view.items])).info

  const current = picked ? mergeLevel(picked.name) : 0
  const [range, setRange] = useState<{ key: string; from: number; to: number } | null>(null)
  const key = picked?.name ?? ''
  const from = range?.key === key ? range.from : current
  const to = range?.key === key ? range.to : TOP_LEVEL
  const setFrom = (n: number) => setRange({ key, from: n, to: Math.max(n, to) })
  const setTo = (n: number) => setRange({ key, from: Math.min(from, n), to: n })
  const [ampSaved, setAmp] = useState<{ key: string; on: boolean } | null>(null)
  const amplified = ampSaved?.key === key ? ampSaved.on : isAmplified(picked ? { augs: picked.augs ?? [] } : null)

  const query = q.trim().toLowerCase()
  const matches = useMemo(() => {
    if (!query) return []
    const mine = owned.filter((it) => it.name.toLowerCase().includes(query)).map((it): Picked => ({ name: it.name, location: it.location, augs: it.augs }))
    const have = new Set(mine.map((p) => itemKey(p.name)))
    const wiki = (catalog ?? [])
      .filter((ci) => ci.title.toLowerCase().includes(query) && !have.has(itemKey(ci.title)))
      .slice(0, 15)
      .map((ci): Picked => ({ name: ci.title }))
    return [...mine.slice(0, 15), ...wiki]
  }, [query, owned, catalog])

  const pageInfo = picked ? (view.items[itemKey(picked.name)] ?? info[itemKey(picked.name)]) : undefined
  const block = pageInfo?.found ? pageInfo.statsblock : null
  const base = useMemo<ItemStats | null>(() => (block === null ? null : parseStatsBlock(block)), [block])
  const ladder = useMemo(() => (base ? mergeLadder(base, amplified) : null), [base, amplified])
  const rows = useMemo(() => (ladder ? ladderRows(ladder) : []), [ladder])
  const bill = mergeBillBetween(from, to)
  const delta = ladder ? statDelta(ladder[from], ladder[to]) : {}
  const slot = picked?.location?.split('-')[0] ?? ''
  const w = weightsForSlot(weights, slot, hands)
  const gain = ladder ? score(ladder[to], w) - score(ladder[from], w) : 0
  const isWorn = !!picked && worn.some((it) => it.name === picked.name)
  // What the motes and fragments on hand cover, from where the item is now; the +10 bar is Void items.
  const covers = useMemo(() => {
    if (!stock || !picked?.location || from >= Math.min(to, MAX_LEVEL)) return null
    const fragments = stock.fragmentsOnItems === false ? undefined : stock.fragments
    const inBar = stock.item?.name === picked.name && stock.item.lvl === from ? stock.item.xp : 0
    return plan({ name: picked.name, lvl: from, xp: inBar, to: Math.min(to, MAX_LEVEL) }, stock.counts, fragments)
  }, [stock, picked, from, to])

  const toPlanner = async () => {
    if (!picked) return
    try {
      await api.invoke('stock:item', { name: picked.name, lvl: from, xp: 0, to })
    } catch (e) {
      showError('Could not set up the planner', e)
      return
    }
    go?.('motes', 'planner')
  }

  return (
    <>
      <div className="card stack gap-12">
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <b>Item</b>
          {picked ? (
            <span className="row tight">
              <ItemIcon icon={pageInfo?.icon} size={28} />
              <span style={{ fontWeight: 600 }}>{picked.name.replace(/\s*\+\d+$/, '')}</span>
              {current > 0 && <MergePlus level={current} />}
              <span className="small muted">{picked.location ? slotLabel(picked.location) : 'not owned'}</span>
            </span>
          ) : (
            <span className="muted">none picked</span>
          )}
          <span className="grow" />
          <FilterBox label="Find an item" placeholder="Find an item you own, or any on the wiki…" value={q} onChange={setQ} width={300} />
        </div>
        {query ? (
          <div className="lt-list" style={{ maxHeight: 260 }}>
            {matches.map((p) => (
              <button
                key={`${p.location ?? 'wiki'}|${p.name}`}
                className="lt-row sim-pick"
                onClick={() => {
                  setSaved(p)
                  setQ('')
                }}
              >
                <span className="lt-row-name">{p.name}</span>
                <span className="muted small">{p.location ? slotLabel(p.location) : 'on the wiki'}</span>
                <span />
              </button>
            ))}
            {!matches.length && (
              <div className="empty">
                Nothing called “{q}”{catalog ? '' : ' among your gear (the wiki’s item catalog is not downloaded: the Upgrade finder tab fetches it)'}.
              </div>
            )}
          </div>
        ) : (
          <div className="row tight" style={{ flexWrap: 'wrap', gap: 6 }}>
            {worn.map((it, i) => (
              <button
                key={`${it.location}#${i}`}
                className={`btn small${picked?.name === it.name ? ' on' : ' ghost'}`}
                aria-pressed={picked?.name === it.name}
                title={`${slotLabel(it.location)}: ${it.name}`}
                onClick={() => setSaved({ name: it.name, location: it.location, augs: it.augs })}
              >
                {it.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {!picked ? null : !base || !ladder ? (
        <div className="card empty">
          {isShownItem(picked.name)
            ? `${picked.name} is on neither eqlwiki nor eqlegendstools: its stats are only known as the game showed them at this level, so there is nothing to scale.`
            : pageInfo && !pageInfo.found
              ? `The wiki has no page for ${picked.name}, so its base stats are not known.`
              : 'Reading its page from the wiki…'}
        </div>
      ) : (
        <>
          <div className="card stack gap-12">
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <b>From</b>
              <Segmented label="From level" value={from} onChange={setFrom} options={levelOptions()} />
              <b>to</b>
              <Segmented label="To level" value={to} onChange={setTo} options={levelOptions(from)} />
              <span className="grow" />
              <label className="row tight" title="An exaltation in the item's Amplification slot: a tenth more on damage, AC, stats, pools and saves">
                <Switch on={amplified} onChange={(on) => setAmp({ key, on })} />
                Amplification Exaltation
              </label>
            </div>
            <div className="table-scroll">
              <table className="table sim-ladder">
                <thead>
                  <tr>
                    <th>Stat</th>
                    {LEVELS.map((n) => (
                      <th key={n} className={`num${n === from ? ' sim-from' : ''}${n === to ? ' sim-to' : ''}${n === current && picked.location ? ' sim-now' : ''}`}>
                        +{n}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.key}>
                      <td className="nowrap">{r.label}</td>
                      {r.values.map((v, n) => (
                        <td key={n} className={`mono num${n === from ? ' sim-from' : ''}${n === to ? ' sim-to' : ''}${n > from && n <= to ? ' sim-in' : ''}`}>
                          {r.decimals ? v.toFixed(r.decimals) : num(v)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="faint small m-0">
              The from and to columns are marked{picked.location && current ? `; +${current} is where it is now` : ''}. Base stats from{' '}
              {pageInfo?.url ? 'eqlegendstools.com' : 'eqlwiki.com'}.
            </p>
          </div>

          <div className="sim-cols">
            <div className="card stack gap-8">
              <h2 className="m-0">
                +{from} → +{to} adds
              </h2>
              {from === to ? (
                <span className="muted">Nothing: pick a higher level to go to.</span>
              ) : (
                <>
                  <DeltaList d={delta} />
                  <span className="small muted">
                    Worth {num1(Math.round(gain * 10) / 10)} in the weighed score{slot ? ` for its slot (${slotLabel(slot)})` : ''}
                    {isWorn ? ', all of it on top of what you wear now.' : '.'}
                  </span>
                </>
              )}
            </div>
            <div className="card stack gap-8">
              <h2 className="m-0">What it takes</h2>
              <BillSteps bill={bill} />
              <BillTotal bill={bill} />
              {covers && (
                <span className="small">
                  {covers.covered ? (
                    <span className="chip ok">
                      Your motes and fragments take it to +{covers.reached}
                      {covers.reached < Math.min(to, MAX_LEVEL) ? '' : to > MAX_LEVEL ? ', then Void items' : ''}
                    </span>
                  ) : (
                    <span className="chip warn">
                      Your motes and fragments do not cover +{from} → +{from + 1} yet
                    </span>
                  )}
                </span>
              )}
              {picked.location && from < to && (
                <div>
                  <button className="btn" onClick={() => void toPlanner()} title="Put this item in the Merge planner, from and to these levels">
                    Plan it in the Merge planner
                  </button>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </>
  )
}

function DeltaList({ d }: { d: Record<string, number> }) {
  const keys = DELTA_ORDER.filter((k) => d[k])
  if (!keys.length) return <span className="faint">No stat changes.</span>
  return (
    <div className="sim-deltas">
      {keys.map((k) => (
        <span key={k} className={`chip small ${(k === 'weight' ? d[k] < 0 : d[k] > 0) ? 'ok' : 'warn'}`}>
          {deltaLabel(k)} {signed(d[k])}
        </span>
      ))}
    </div>
  )
}

function BillSteps({ bill }: { bill: MergeBill }) {
  if (!bill.steps.length) return <span className="muted">Nothing.</span>
  return (
    <div className="sim-steps">
      {bill.steps.map((s) => (
        <Fragment key={s.from}>
          <span className="mono nowrap">
            +{s.from} → +{s.to}
          </span>
          <span className="mono num">{num(s.xp)} xp</span>
          <span className="small">
            {s.voidFragment ? (
              <>{s.voidTouched} Void-Touched Potential + 1 Void Fragment of the Beyond</>
            ) : (
              <>
                {num(s.motes)} × {rankName(s.mote)}
              </>
            )}
          </span>
        </Fragment>
      ))}
    </div>
  )
}

function BillTotal({ bill }: { bill: MergeBill }) {
  const weeks = voidWeeks(bill.voidTouched, bill.voidFragments)
  return (
    <div className="stack gap-4 small">
      {bill.motes.length > 0 && (
        <span>
          <b>Motes:</b> {bill.motes.map((m) => `${num(m.count)} ${rankName(m.mote)}`).join(', ')} ({num(bill.xp)} item xp,{' '}
          <Tip text="What they would take to make by combining, counted in Infinitesimal motes">{num(bill.worth)} Infinitesimal&rsquo;s worth</Tip>)
        </span>
      )}
      {bill.voidFragments > 0 && (
        <span>
          <b>Void:</b> {bill.voidTouched} Void-Touched Potential and {bill.voidFragments} Void Fragment{bill.voidFragments === 1 ? '' : 's'} of the Beyond, about {weeks} week
          {weeks === 1 ? '' : 's'} of voidling weeklies (they give 3 Void-Touched and 2 Void Fragments a week)
        </span>
      )}
    </div>
  )
}

const TOTAL_ROWS: [string, string][] = [
  ['ac', 'AC'],
  ['HP', 'HP'],
  ['MANA', 'Mana'],
  ['END', 'Endurance'],
  ['STR', 'STR'],
  ['STA', 'STA'],
  ['AGI', 'AGI'],
  ['DEX', 'DEX'],
  ['WIS', 'WIS'],
  ['INT', 'INT'],
  ['CHA', 'CHA'],
  ['saves', 'Resists (all)'],
  ['hpRegen', 'HP regen'],
  ['manaRegen', 'Mana regen'],
  ['weight', 'Weight']
]

function SetSim({ view, summary, weights, hands }: { view: InventoryView; summary: WornSummary; weights: Weights; hands: Hands }) {
  const [target, setTarget] = useRemembered<number>('gear.sim.target', TOP_LEVEL)
  const worn = useMemo(() => view.inventory?.worn ?? [], [view.inventory])
  const sim = useMemo(() => {
    const items = worn.map((it) => {
      const now = mergeLevel(it.name)
      const info = view.items[itemKey(it.name)]
      const known = !!info?.found && !isShownItem(it.name)
      const at = Math.max(now, target)
      if (!known) return { it, now, at: now, known, delta: {}, gain: 0, bill: mergeBillBetween(now, now) }
      const ladder = mergeLadder(parseStatsBlock(info.statsblock), isAmplified(it))
      const w = weightsForSlot(weights, it.location, hands)
      const delta = statDelta(ladder[now], ladder[at])
      // Ammo's AC is left out of the totals, as the sheet leaves it out.
      if (it.location.split('-')[0] === 'Ammo') delete delta.ac
      return { it, now, at, known, delta, gain: score(ladder[at], w) - score(ladder[now], w), bill: mergeBillBetween(now, at) }
    })
    return { items, delta: addDeltas(items.map((x) => x.delta)), bill: addBills(items.map((x) => x.bill)) }
  }, [worn, view.items, target, weights, hands])

  const t = summary.totals
  const nowOf = (k: string): number =>
    k === 'ac'
      ? t.ac
      : k === 'saves'
        ? Object.values(t.saves).reduce((a, b) => a + b, 0)
        : k in t.pools
          ? t.pools[k]
          : k in t.stats
            ? t.stats[k]
            : k === 'hpRegen'
              ? t.hpRegen
              : k === 'manaRegen'
                ? t.manaRegen
                : k === 'weight'
                  ? t.weight
                  : 0
  const deltaOf = (k: string): number =>
    k === 'saves'
      ? Object.entries(sim.delta)
          .filter(([d]) => d.startsWith('SV_'))
          .reduce((a, [, v]) => a + v, 0)
      : (sim.delta[k] ?? 0)
  const moving = sim.items.filter((x) => x.at > x.now).sort((a, b) => b.gain - a.gain)
  const unknown = sim.items.filter((x) => !x.known)

  return (
    <>
      <div className="card stack gap-12">
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <b>Bring everything up to</b>
          <Segmented label="Level to bring everything to" value={target} onChange={setTarget} options={levelOptions()} />
        </div>
        <p className="muted small m-0">
          Every worn item below +{target} taken up to it; anything at or above it stays as it is. {moving.length} of {worn.length} items move.
          {unknown.length > 0 &&
            ` ${unknown.length} ${unknown.length === 1 ? 'is' : 'are'} not on the wiki and stay${unknown.length === 1 ? 's' : ''} as worn: ${unknown.map((x) => x.it.name).join(', ')}.`}
        </p>
      </div>
      <div className="sim-cols">
        <div className="card">
          <h2 className="m-0 mb-12">What your gear adds up to</h2>
          <table className="table">
            <thead>
              <tr>
                <th />
                <th className="num">Now</th>
                <th className="num">At +{target}</th>
                <th className="num">Change</th>
              </tr>
            </thead>
            <tbody>
              {TOTAL_ROWS.map(([k, label]) => {
                const now = nowOf(k)
                const d = deltaOf(k)
                if (!now && !d) return null
                return (
                  <tr key={k}>
                    <td>{label}</td>
                    <td className="mono num">{k === 'weight' ? now.toFixed(1) : num(now)}</td>
                    <td className="mono num">{k === 'weight' ? (now + d).toFixed(1) : num(now + d)}</td>
                    <td className={`mono num ${d ? ((k === 'weight' ? d < 0 : d > 0) ? 'ok-text' : 'warn-text') : 'faint'}`}>{d ? signed(d) : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <p className="faint small mt-8 m-0">Haste does not stack, so it is left out; the best worn haste rises a point a level on its item.</p>
        </div>
        <div className="card stack gap-8">
          <h2 className="m-0">What it takes</h2>
          {sim.bill.steps.length ? <BillTotal bill={sim.bill} /> : <span className="muted">Nothing: everything is at +{target} or above.</span>}
        </div>
      </div>
      {moving.length > 0 && (
        <div className="card table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Step</th>
                <th>What it adds</th>
                <th className="num" title="In the finder's score, with the role's weights">
                  Gain
                </th>
                <th>Motes</th>
                <th className="num" title="Gain per 1,000 Infinitesimal motes' worth; the Void step from +10 is not in it">
                  Gain / 1,000
                </th>
              </tr>
            </thead>
            <tbody>
              {moving.map((x, i) => (
                <tr key={`${x.it.location}#${i}`}>
                  <td style={{ minWidth: 200 }}>
                    <div style={{ fontWeight: 600 }}>{x.it.name.replace(/\s*\+\d+$/, '')}</div>
                    <div className="small muted">{slotLabel(x.it.location)}</div>
                  </td>
                  <td className="nowrap">
                    <span className="mono">
                      +{x.now} → +{x.at}
                    </span>
                    <div>
                      <MergePips level={x.at} />
                    </div>
                  </td>
                  <td className="small" style={{ maxWidth: 340 }}>
                    <DeltaList d={x.delta} />
                  </td>
                  <td className="mono num">{num1(Math.round(x.gain * 10) / 10)}</td>
                  <td className="small">
                    {x.bill.motes.map((m) => `${num(m.count)} ${rankName(m.mote)}`).join(', ')}
                    {x.bill.voidFragments > 0 && <div className="faint">+ {x.bill.voidTouched} Void-Touched, 1 Void Fragment</div>}
                  </td>
                  <td className="mono num">{x.bill.worth ? num1(Math.round((x.gain / x.bill.worth) * 10000) / 10) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
