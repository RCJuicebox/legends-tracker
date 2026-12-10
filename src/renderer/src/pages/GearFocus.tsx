import { baseName } from '../../../core/inventory'
import { restrictions } from '../../../core/gearFinder'
import { focusValue, KIND_LABELS, KIND_ORDER, KIND_WORTH, type FocusInfo, type FocusLine } from '../../../core/itemFocus'
import { type FocusCandidate, type GearModel, type OwnedFocus } from '../gear/useGearModel'
import { DAY_WINDOWS, Info, Pending, Segmented, TypedNumber } from '../components/ui'
import { isoDays, num, pct as pctOf } from '../../../core/format'
import { itemPageUrl } from '../../../core/wikiItem'
import { TAKP_FOCUS_NOTE } from '../../../core/takpFoci'

/** A focus figure, given as a percentage already (10.5), to one place. */
export const pct = (n: number) => pctOf(n / 100, 1)
import { ItemIcon, source, whereText } from './gearBits'
import { showUndo } from '../toast'

// The Gear page's focus effects tab and its optimizer for what the character already owns.

/** "FINGER" → "finger"; an item that fits several slots lists them. */
const slotWords = (statsblock: string) =>
  restrictions(statsblock)
    .slots.map((s) => s.toLowerCase())
    .join(' ')

/** What a focus does on paper, then spell by spell on what the character casts. */
function strengthNote(info: FocusInfo): string {
  const cap = !info.maxLevel
    ? `${pct(info.pct)}, with no level cap`
    : info.decayPct
      ? `${pct(info.pct)} on spells up to level ${info.maxLevel}, ${info.decayPct}% less for each level past it`
      : `${pct(info.pct)} on spells up to level ${info.maxLevel}, and nothing past it`
  const on = Object.entries(info.on).map(([spell, eff]) => `${spell}: ${pct(eff)}`)
  return [cap, on.length ? 'On the spells you cast:' : 'No use on the spells you cast.', ...on].join('\n')
}

type Status = { label: string; tone: 'ok' | 'warn' | 'bad' | '' }

function status(have: OwnedFocus[], best: FocusCandidate | undefined, cap = Infinity): Status {
  // Anything past the rank called enough counts as that rank: wearing it is "enough", not "a lower rank".
  const worn = Math.min(cap, have.find((h) => h.from === 'worn')?.eff ?? 0)
  const owned = Math.min(cap, have[0]?.eff ?? 0)
  const top = Math.max(best?.eff ?? 0, owned)
  if (worn && worn >= top) return { label: cap < Infinity ? 'Wearing enough' : 'Wearing the best', tone: 'ok' }
  if (worn && owned > worn) return { label: 'You own a better one', tone: 'warn' }
  if (worn) return { label: 'Wearing a lower rank', tone: 'warn' }
  if (owned) return { label: 'Owned, not worn', tone: 'warn' }
  return { label: 'Missing', tone: 'bad' }
}

function ownedText(h: OwnedFocus): string {
  const where = whereText(h.from, h.item)
  return h.via ? `the ${baseName(h.via)} exaltation in ${h.item.name}, ${where}` : `${h.item.name}, ${where}`
}

export function FocusTab({ m }: { m: GearModel }) {
  if (!m.report) {
    return (
      <div className="card">
        <Pending what="focus effects" hint="If this stays, check the game folder on Settings › Game and logs: focus effects come from its spells_us.txt." />
      </div>
    )
  }
  const byKind = KIND_ORDER.map((k) => ({ kind: k, lines: m.lines.filter((l) => l.kind === k) })).filter((g) => g.lines.length)
  const wantedCount = m.lines.filter((l) => m.wanted.has(l.key)).length
  const r = m.report
  const top = r.uses.slice(0, 6).map((u) => `${u.name} ${u.casts}`)
  return (
    <div className="stack gap-12">
      <div className="card stack gap-8">
        <div className="row">
          <h2 className="m-0">Focus effects for your spells</h2>
          <span className="grow" />
          <button
            className="btn ghost small"
            onClick={() => {
              const off = m.lines.filter((l) => !m.wanted.has(l.key)).map((l) => l.key)
              m.setWanted(
                m.lines.map((l) => l.key),
                true
              )
              showUndo('Every focus wanted.', () => m.setWanted(off, false))
            }}
          >
            Want all
          </button>
          <button
            className="btn ghost small"
            onClick={() => {
              const on = m.lines.filter((l) => m.wanted.has(l.key)).map((l) => l.key)
              m.setWanted(
                m.lines.map((l) => l.key),
                false
              )
              showUndo('No focus wanted.', () => m.setWanted(on, true))
            }}
          >
            Want none
          </button>
          <button className="btn ghost small" onClick={m.resetWanted} title="Every focus but reagent use">
            Defaults
          </button>
        </div>
        <div className="row small">
          <b>Judged on what you cast</b>
          <Segmented label="Judged on what you cast" value={m.days} onChange={m.setDays} options={DAY_WINDOWS} />
          <span className="muted">
            {r.basis === 'casts' && r.window
              ? `${num(r.window.total)} casts from ${isoDays(r.window.from)} to ${isoDays(r.window.to)}: ${top.join(' · ')}${r.uses.length > 6 ? '…' : ''}`
              : 'No casts in your log for this window, so every spell your classes get counts alike.'}
          </span>
        </div>
        <p className="small muted m-0">
          A focus is worth what it does to the spells you actually cast, spell by spell: its strength on each (less on a spell above its level cap), times how often you cast that
          spell. Only the best focus of a kind works on a spell, as in game. Making every spell you cast 10% better counts as{' '}
          <TypedNumber step={25} value={m.points} style={{ width: 64 }} aria-label="Points for making every spell 10% better" onCommit={m.setPoints} /> points in the upgrade finder
          and the optimiser; spell range and reagents count a quarter as much. Tick the ones you want: {wantedCount} of {m.lines.length} are.
        </p>
      </div>

      {byKind.map((g) => (
        <div key={g.kind} className="card lt-focus">
          <div className="lt-subhead">{KIND_LABELS[g.kind]}</div>
          {g.lines.map((l) => (
            <FocusRow key={l.key} m={m} l={l} />
          ))}
        </div>
      ))}

      {m.idleLines.length > 0 && (
        <p className="small muted">
          Touch none of the spells you cast, so worth nothing to you now: {m.idleLines.map((l) => `${l.label} (${l.families.join(', ')})`).join(' · ')}.
        </p>
      )}
      <p className="faint small">
        What each focus does comes from the game's own spell file: its strength, its level cap and how fast it fades past it, and which spells it touches (beneficial or
        detrimental, instant or over time, pets, lifetaps, instruments). Foci that differ only in strength and level cap are ranks of one line; Extended Enhancement III and Tavee's
        Greater Diuturnity are the same focus. Casts come from your log and its archives ("You begin casting"); the percentages shown are a focus's strength averaged over the casts
        it touches (hover one for each spell). Which item carries which focus comes from eqlwiki.com; where its page names none (most gear of eras not open yet), from The Al'Kabor
        Project's item data, marked "TAKP, unconfirmed" until the wiki says.
      </p>
    </div>
  )
}

function FocusRow({ m, l }: { m: GearModel; l: FocusLine }) {
  const on = m.wanted.has(l.key)
  const all = m.available.get(l.key) ?? []
  const have = m.ownedFoci.get(l.key) ?? []
  const cap = m.capOf(l.key)
  const capped = cap < Infinity
  // With a rank called enough, the best to get is the best that is no stronger than it.
  const avail = capped ? all.filter((c) => c.eff <= cap + 1e-9) : all
  const best = avail[0]
  const topItems = best ? avail.filter((c) => c.eff >= best.eff) : []
  const st = status(have, best, cap)
  const info = (name: string) => m.report!.foci[name]
  // The ranks this line comes in, strongest first: what there is to get and what is owned.
  const ranks = [...new Map([...all.map((c) => [c.focus, c.eff] as const), ...have.map((h) => [h.focus, h.eff] as const)])].sort((a, b) => b[1] - a[1])
  // Worth on its own, wanted or not: what ticking it would bring.
  const worth = (name: string) => (m.worth ? focusValue({ ...m.worth, wanted: new Set([l.key]) }, [name]) : 0)
  const castWord = m.report!.basis === 'casts'
  return (
    <div className={`lt-focus-row${on ? '' : ' off'}`}>
      <label className="lt-focus-toggle" title={on ? 'Wanted: counts in the finder and the optimiser' : 'Not wanted'}>
        <input type="checkbox" checked={on} aria-label={`Want ${l.label}`} onChange={() => m.setWanted([l.key], !on)} />
      </label>
      <div className="lt-focus-line">
        <b>{l.label}</b>
        <div className="small muted">{l.families.join(' · ')}</div>
        <div className="faint small" title={l.examples.join('\n')}>
          {castWord ? `${pct(l.share * 100)} of your casts` : `${l.spells} of your spells`}: {l.examples.slice(0, 3).join(', ')}
          {l.spells > 3 ? '…' : ''}
        </div>
        {l.kind === 'reagent' && <div className="faint small">Legends' spell file lists no reagents, so this counts every spell as using one.</div>}
        {on && ranks.length > 1 && (
          <label
            className="row tight small"
            style={{ marginTop: 4 }}
            title="A rank that is enough for you: stronger ranks count for no more in the finder and the optimiser, so they stop chasing the best"
          >
            <span className="muted">Enough:</span>
            <select aria-label={`Enough for ${l.label}`} value={m.enough[l.key] ?? ''} onChange={(e) => m.setEnough(l.key, e.target.value || null)}>
              <option value="">The best there is</option>
              {ranks.map(([name, eff]) => (
                <option key={name} value={name}>
                  {name} ({pct(eff)})
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="lt-focus-col">
        <div className="lt-focus-cap">{capped ? 'Enough for you' : 'Best there is'}</div>
        {best ? (
          <>
            <div title={strengthNote(info(best.focus))}>
              <b>{best.focus}</b> <span className="muted">{pct(best.eff)}</span> <Info label={`What ${best.focus} does`} text={strengthNote(info(best.focus))} />{' '}
              <span className="faint small" title="What it is worth to you, in the finder's points, worn on its own">
                · worth {num(worth(best.focus))}
                {KIND_WORTH[l.kind] < 1 ? ' (counts a quarter)' : ''}
              </span>
            </div>
            {topItems.slice(0, 3).map((c) => (
              <div key={c.item.title} className="lt-focus-item" title={source(c.item)}>
                <ItemIcon icon={c.item.icon} size={20} />
                <a href={itemPageUrl(c.item)} target="_blank" rel="noreferrer">
                  {c.item.title}
                </a>
                <span className="faint">
                  {slotWords(c.item.statsblock)} · {c.era}
                </span>
                {c.item.focusFrom === 'takp' && (
                  <span className="chip pill warn" title={TAKP_FOCUS_NOTE}>
                    TAKP, unconfirmed
                  </span>
                )}
                {c.owned && <span className="chip pill gold">yours</span>}
              </div>
            ))}
            {topItems.length > 3 && <div className="faint small">and {topItems.length - 3} more</div>}
          </>
        ) : (
          <span className="faint small">None in the eras shown that works on your spells</span>
        )}
        {have[0] && have[0].eff > (best?.eff ?? 0) && best && !capped && (
          <div className="small muted">
            Your {baseName(have[0].via || have[0].item.name)} ({have[0].focus}) beats these: it is from an era not shown.
          </div>
        )}
        {capped && !avail.length && all.length > 0 && <span className="faint small">Nothing at that rank or below in the eras shown; stronger ranks still count as enough.</span>}
      </div>
      <div className="lt-focus-col">
        <div className="lt-focus-cap">
          You have <span className={`chip pill ${st.tone}`}>{st.label}</span>
        </div>
        {have.length ? (
          <>
            <div title={strengthNote(info(have[0].focus))}>
              <b>{have[0].focus}</b> <span className="muted">{pct(have[0].eff)}</span> <Info label={`What ${have[0].focus} does`} text={strengthNote(info(have[0].focus))} />{' '}
              <span className="faint small">· worth {num(worth(have[0].focus))}</span>
            </div>
            <div className="small muted">{ownedText(have[0])}</div>
            {have[0].from !== 'worn' && !have[0].via && (
              <div className="faint small">Make an exaltation of its focus and put it in a piece you wear of the same kind; {have[0].item.name} stays.</div>
            )}
            {have[0].from !== 'worn' && have.some((h) => h.from === 'worn') && (
              <div className="faint small">
                Worn: {have.find((h) => h.from === 'worn')!.focus} ({pct(have.find((h) => h.from === 'worn')!.eff)})
              </div>
            )}
          </>
        ) : (
          <span className="faint small">Nothing you own carries it</span>
        )}
      </div>
    </div>
  )
}
