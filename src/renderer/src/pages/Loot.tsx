import { useMemo, useState } from 'react'
import { clock, day, num, pct, timeOfDay, when } from '../../../core/format'
import { useInvoke, useItemInfo, useLootView, useModule, useVisibleInterval } from '../hooks'
import { useRemembered } from '../remember'
import { useSettled } from '../state'
import { actDone } from '../toast'
import { wikiUrl } from '../../../core/format'
import { Ago, Disclosure, FilterBox, Icon, Info, Pending, Segmented, ShowingSome, Tabs, Tip, ToggleChip } from '../components/ui'
import { useCommunityLoot, useCommunityMobs } from '../components/Community'
import { dropDetail, type CommunityMobDrops, type MobFacts } from '../../../core/community'
import { describeItem, fmtCoin, itemWorth, lastSales, sessionWorth, type KillSpeed, type LootEntry, type LootOutcome, type MobDrops, type WorthFrom } from '../../../core/loot'
import { itemKey } from '../../../core/inventory'
import { priceKey, ppText, type ItemPrice, type PriceSide } from '../../../core/chatPrices'
import type { ItemInfo } from '../../../shared/types'
import { NotWatching } from '../components/NotWatching'
import { LootAlertCard } from '../components/LootAlertCard'

// What has dropped, session by session, with a line on what each item is for and a link to its
// page. The looking-up is the Gear page's: eqlwiki, cached a week.

const OUTCOMES: { key: LootOutcome; label: string; hint: string }[] = [
  { key: 'kept', label: 'Kept', hint: 'Put in your bags' },
  { key: 'merged', label: 'Merged', hint: 'Merged into an item you own, raising its +N' },
  { key: 'collection', label: 'Collection', hint: 'Stored in your collections, or merged into the copy there' },
  { key: 'sold', label: 'Sold', hint: 'Auto-loot sold it on the spot' },
  { key: 'depot', label: 'Depot', hint: 'Stored in your tradeskill depot' },
  { key: 'hoard', label: 'Hoard', hint: 'Stored in your Dragon Hoard' },
  { key: 'currency', label: 'Currency', hint: 'Motes and runes, stored as currency; the Motes page counts them' }
]

const ALLA = (name: string) => `https://everquest.allakhazam.com/search.html?q=${encodeURIComponent(name)}`

/** Items shown at most; older loot stays in the ledger. */
const SHOWN = 400
/** Opened sessions remembered at most; older ones fold again. */
const OPEN_KEPT = 50

const useLoot = useLootView

/** Where a row's price came from, as its chip says it (LT-744). */
const WORTH_FROM: Record<WorthFrom, string> = {
  sold: 'what auto-loot last sold one for',
  offer: 'what a merchant last offered you for one, your charisma and faction in',
  wiki: "the wiki's merchant value, before charisma and faction"
}

type LootTab = 'loot' | 'alert'
const TABS: readonly (readonly [LootTab, string])[] = [
  ['loot', 'Loot'],
  ['alert', 'Phone alert']
]

export function Loot() {
  const [saved, setTab] = useRemembered<LootTab>('loot.tab', 'loot')
  // The phone alert is an optional module: off, Loot has the one view and no tabs.
  const alerts = useModule('lootalerts')
  const tab = alerts ? saved : 'loot'
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Loot</h1>
          <p>
            {tab === 'alert'
              ? 'A Discord message to your phone when you loot an item you name here.'
              : 'Everything looted, newest first, by session: what each item is, from its page on eqlwiki, and a link there or to Allakhazam for the rest. The last hour of the log is read in when watching starts.'}
          </p>
        </div>
      </div>
      <NotWatching what={tab === 'alert' ? 'your loot' : 'new loot and sales'} />
      {alerts && <Tabs className="mb-16" label="Loot view" value={tab} onChange={setTab} tabs={TABS} />}
      {/* The panel's own heading, for heading navigation from "Loot". */}
      <h2 className="sr-only">{TABS.find(([id]) => id === tab)?.[1]}</h2>
      {tab === 'alert' ? <LootAlertCard /> : <LootRecord />}
    </>
  )
}

/** The Loot tab: everything looted, by session or by mob. */
function LootRecord() {
  const q = useLoot()
  const view = q.data
  const [filter, setFilter] = useState('')
  const [hidden, setHidden] = useRemembered<LootOutcome[]>('loot.hidden', ['currency'])
  // Sessions start folded; these are the ones opened. A filter opens every session it matches.
  const [opened, setOpened] = useRemembered<string[]>('loot.open', [])
  const filtering = filter.trim().length > 0
  const isOpen = (id: string) => filtering || opened.includes(id)
  const toggleOpen = (id: string) => setOpened(opened.includes(id) ? opened.filter((x) => x !== id) : [id, ...opened].slice(0, OPEN_KEPT))

  const entries = useMemo(() => {
    const f = filter.trim().toLowerCase()
    return (view?.entries ?? [])
      .filter((e) => !hidden.includes(e.outcome))
      .filter((e) => !f || e.item.toLowerCase().includes(f) || e.source.toLowerCase().includes(f) || e.looter.toLowerCase().includes(f))
      .slice(0, SHOWN)
  }, [view, hidden, filter])

  const groups = useMemo(() => {
    const out: { id: string; entries: LootEntry[] }[] = []
    for (const e of entries) {
      const last = out[out.length - 1]
      if (last && last.id === e.sessionId) last.entries.push(e)
      else out.push({ id: e.sessionId, entries: [e] })
    }
    return out
  }, [entries])

  // The wiki, for what the open sessions show.
  const shownNames = useMemo(() => [...new Set(groups.filter((g) => filtering || opened.includes(g.id)).flatMap((g) => g.entries.map((e) => e.base)))], [groups, filtering, opened])
  const { info, refresh } = useItemInfo(shownNames)
  const sessions = useMemo(() => new Map((view?.sessions ?? []).map((s) => [s.id, s])), [view])
  // What kept loot is worth: the last sale of its name, else a merchant's offer to you, else the wiki (LT-725, LT-744).
  const offersQ = useInvoke('loot:offers')
  // The drops a starred recipe on Tradeskills takes (FEAT-036).
  const wanted = useInvoke('trade:wanted').data ?? {}
  useVisibleInterval(offersQ.reload, 60_000)
  // What players ask and pay in chat, by price key (the +N kept).
  const chatQ = useInvoke('loot:chatPrices')
  useVisibleInterval(chatQ.reload, 5 * 60_000)
  const chat = useMemo(() => new Map((chatQ.data ?? []).map((p) => [p.key, p])), [chatQ.data])
  const sales = useMemo(() => lastSales(view?.entries ?? []), [view])
  const worthOf = (e: LootEntry) => itemWorth(e.base, { sales, offers: offersQ.data ?? {}, wikiValue: info[itemKey(e.base)]?.use?.value })

  const toggle = (k: LootOutcome) => setHidden(hidden.includes(k) ? hidden.filter((x) => x !== k) : [...hidden, k])
  const [by, setBy] = useRemembered<'sessions' | 'mobs' | 'prices'>('loot.by', 'sessions')
  // One status for the list, not one a row still on its way from eqlwiki (LT-684).
  const lookingUp = shownNames.filter((n) => !info[itemKey(n)]).length
  // Everything hidden by the outcome chips, nothing typed: said so, with a way back (LT-693).
  const allHidden = OUTCOMES.every((o) => hidden.includes(o.key))

  return (
    <>
      <div className="card row mb-16">
        <Segmented
          label="Show loot"
          value={by}
          onChange={setBy}
          options={[
            ['sessions', 'By session', 'Everything looted, newest first, session by session'],
            ['mobs', 'By mob', 'What each mob dropped and how often a kill, over recent fights or your whole log'],
            ['prices', 'Chat prices', 'What players asked and paid for items in General, /auction, /shout and /ooc, over your log and its archives']
          ]}
        />
        <FilterBox placeholder="Filter by item, mob or looter…" label="Filter loot" value={filter} onChange={setFilter} width={260} />
        <span className="row tight" role="group" aria-label="Outcomes shown">
          {OUTCOMES.map((o) => (
            <ToggleChip key={o.key} className={o.key} on={!hidden.includes(o.key)} title={o.hint} onChange={() => toggle(o.key)}>
              {o.label}
            </ToggleChip>
          ))}
        </span>
        <span className="spacer" />
        {view?.reading && <span className="chip warn">{view.reading}</span>}
        <span className="faint small" role="status">
          {lookingUp ? `Looking up ${num(lookingUp)} item${lookingUp === 1 ? '' : 's'} on eqlwiki…` : ''}
        </span>
        <span className="faint small">{view ? `${view.entries.length} item${view.entries.length === 1 ? '' : 's'} on record` : ''}</span>
        <button
          className="btn small"
          onClick={() => void actDone('New session started.', 'combat:newSession')}
          title="Close the current session and start a new one from now: loot from here on goes under it. Sessions are the damage meter's, so it starts one there too."
        >
          <Icon name="flag" /> New session
        </button>
      </div>

      {by === 'mobs' ? (
        <ByMob filter={filter} entries={view?.entries.length ?? 0} />
      ) : by === 'prices' ? (
        <ChatPrices filter={filter} prices={chatQ.data} error={chatQ.error} retry={chatQ.reload} />
      ) : !view ? (
        <Pending error={q.error} retry={q.reload} what="the loot" />
      ) : !groups.length ? (
        <div className="card empty">
          {!view.entries.length ? (
            'Nothing looted yet.'
          ) : allHidden && !filtering ? (
            <>
              Every outcome is hidden: turn one on above, or{' '}
              <button className="link-button inline" onClick={() => setHidden([])}>
                show all
              </button>
              .
            </>
          ) : (
            'Nothing matches the filter.'
          )}
        </div>
      ) : (
        groups.map((g) => {
          const s = sessions.get(g.id)
          const coin = view.coin[g.id]
          const first = g.entries[g.entries.length - 1]
          const last = g.entries[0]
          const open = isOpen(g.id)
          const name = s?.name || first.zone || 'Session'
          return (
            <div className={`card loot-session${open ? '' : ' folded'}`} key={`${g.id}-${first.id}`}>
              <div className="loot-session-head">
                <h2>
                  <Disclosure open={open} onToggle={() => toggleOpen(g.id)} title={filtering ? 'Open while filtering' : undefined} disabled={filtering}>
                    {name}
                  </Disclosure>
                </h2>
                <span className="faint small">
                  {when(first.at)}
                  {last.at - first.at > 60_000 ? ` – ${timeOfDay(last.at)}` : ''}
                </span>
                <span className="chip">
                  {g.entries.length} item{g.entries.length === 1 ? '' : 's'}
                </span>
                {coin && coin.corpse > 0 && (
                  <span className="chip as-is" title="Coin picked up from corpses">
                    {fmtCoin(coin.corpse)} looted
                  </span>
                )}
                {coin && coin.sales > 0 && (
                  <span className="chip as-is" title="Coin from items sold, by auto-loot or at a merchant">
                    {fmtCoin(coin.sales)} sold
                  </span>
                )}
                <WorthChip w={sessionWorth(g.entries, worthOf)} />
              </div>
              {open &&
                g.entries.map((e) => (
                  <Row
                    key={e.id}
                    e={e}
                    info={info[itemKey(e.base)]}
                    worth={worthOf(e)}
                    chat={chat.get(priceKey(e.plus ? `${e.base} +${e.plus}` : e.base))}
                    wanted={wanted[itemKey(e.base)]}
                    refresh={refresh}
                  />
                ))}
            </div>
          )
        })
      )}
    </>
  )
}

/** Mobs drawn before "Show all", and drops on a row before "+N more". */
const MOBS_SHOWN = 150
const DROPS_SHOWN = 6

/**
 * Drop rates per mob (FEAT-037): what dropped from each mob's corpses (anyone's loot) and how often a
 * kill, over the fights the meter keeps, or over the character's whole log and its archives. Community
 * is SEQO's players' counts by themselves, never added to the player's: one who shares is in them.
 */
function ByMob({ filter, entries }: { filter: string; entries: number }) {
  const [saved, setSpan] = useRemembered<'recent' | 'all' | 'community'>('loot.mobSpan', 'recent')
  const community = useModule('community')
  const span = saved === 'community' && !community ? 'all' : saved
  const all = span === 'all'
  const others = span === 'community'
  const characterKey = useSettled((s) => s.characterKey)
  const recentQ = useInvoke(span === 'recent' ? 'loot:byMob' : null, [], [entries])
  const allQ = useInvoke(all ? 'loot:byMobAll' : null, [], [characterKey])
  useVisibleInterval(allQ.reload, 60_000, all)
  const othersQ = useCommunityLoot(others)
  const q = others ? othersQ : all ? allQ : recentQ
  const mobs: readonly (MobDrops & Partial<CommunityMobDrops>)[] | null | undefined = others ? othersQ.data?.mobs : all ? allQ.data?.mobs : recentQ.data
  const f = filter.trim().toLowerCase()
  const rows = useMemo(
    () => (mobs ?? []).filter((m) => !f || m.mob.toLowerCase().includes(f) || m.zone?.toLowerCase().includes(f) || m.items.some((i) => i.item.toLowerCase().includes(f))),
    [mobs, f]
  )
  const [everyRow, setEveryRow] = useState(false)
  const shown = everyRow ? rows : rows.slice(0, MOBS_SHOWN)
  // Other players' kills of the same mobs (Community data), for their rate beside yours.
  const names = useMemo(() => (others ? [] : everyRow ? rows : rows.slice(0, MOBS_SHOWN)).map((m) => m.mob), [rows, everyRow, others])
  const beside = useCommunityMobs(names)
  const players = others ? null : beside
  return (
    <div className="card">
      <div className="row mb-8">
        <Segmented
          label="Count over"
          value={span}
          onChange={setSpan}
          options={[
            ['recent', 'Recent fights', 'The fights the damage meter keeps (its last 300), with how long each mob took to kill'],
            ['all', 'All time', 'Every kill and drop in your log and its archives, and the same character’s log on your other PCs'],
            ...(community ? ([['community', 'Community', 'What SEQO’s players killed and looted, from the logs they share, apart from your own counts']] as const) : [])
          ]}
        />
      </div>
      <p className="faint small m-0 mb-8">
        {others ? (
          <>
            What SEQO’s players saw in the logs they share{othersQ.data?.built ? ` (${num(othersQ.data.players)} players, as of ${when(othersQ.data.built)})` : ''}, zone by zone,
            on its own: none of it is added to your counts. If you share your logs with SEQO, your kills are among these. Only the looter’s log sees a drop, so group kills make the
            rates read low; mobs with few kills or players are greyed.
          </>
        ) : all ? (
          <>
            Your whole log and its archives{allQ.data && allQ.data.since > 0 ? `, since ${day(allQ.data.since)}` : ''}: every kill by you, your pet, your group or a player near
            enough for your log to see, and every drop from a corpse, whoever looted. A dash for kills is a mob looted whose death your log did not see. Time to kill is under
            Recent fights.
          </>
        ) : (
          <>
            Over the fights the damage meter keeps (its last 300): kills from the fights, drops from the corpses in the same time, whoever looted. Time to kill is the average,
            first blow to last, over the fights the mob had to itself, and the fastest; hover for each difficulty tier.
          </>
        )}
        {players && ' 🌐 is how often other players saw it drop (SEQO), over their kills of the mob.'}
      </p>
      {others && othersQ.data?.built === 0 ? (
        <div className="empty">SEQO’s file has not been downloaded yet. It comes on its own in a moment; Settings › Data and support says how it went.</div>
      ) : !mobs ? (
        <Pending error={q.error} retry={q.reload} what="the drops by mob" />
      ) : !rows.length ? (
        <div className="empty">
          {mobs.length
            ? 'Nothing matches the filter.'
            : others
              ? 'No kills in SEQO’s file.'
              : all
                ? 'No kills or drops in your logs yet.'
                : 'No mob has died in the fights the meter keeps yet.'}
        </div>
      ) : (
        <table className="table small">
          <thead>
            <tr>
              <th>Mob</th>
              <th>Kills</th>
              {span === 'recent' && <th>Time to kill</th>}
              <th>Drops</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((m) => (
              <tr key={`${m.mob}|${m.zone ?? ''}`} className={m.few ? 'faint' : undefined}>
                <td className="nowrap">
                  <b>{m.mob}</b>
                  {m.zone && <div className="faint small">{m.zone}</div>}
                </td>
                <td className="mono nowrap">
                  {m.kills ? `${num(m.kills)} kill${m.kills === 1 ? '' : 's'}` : <span className="faint">–</span>}
                  {m.players !== undefined && (
                    <div className="faint small">
                      {num(m.players)} player{m.players === 1 ? '' : 's'}
                    </div>
                  )}
                  {players?.get(m.mob) && <PlayersKills m={players.get(m.mob)!} />}
                </td>
                {span === 'recent' && <td className="mono nowrap">{m.speed ? <SpeedCell s={m.speed} /> : <span className="faint">–</span>}</td>}
                <td>
                  <MobItems m={m} players={players?.get(m.mob)} filter={f} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <ShowingSome shown={shown.length} total={rows.length} onAll={() => setEveryRow(true)} />
    </div>
  )
}

/** How often a kill drops one: "25%", "1.4 a kill", or "1 in 633" where a percentage would round to nothing. */
const perKillText = (r: number) => (r > 1 ? `${r.toFixed(1)} a kill` : r > 0 && r < 0.01 ? `1 in ${num(Math.round(1 / r))}` : pct(r))

/** What a mob dropped, the most first: the first few and any the filter names, the rest behind "+N more". */
function MobItems({ m, players, filter }: { m: MobDrops; players: MobFacts | undefined; filter: string }) {
  const [open, setOpen] = useState(false)
  if (!m.items.length) return <span className="faint">Nothing dropped</span>
  const few = m.items.filter((i, k) => k < DROPS_SHOWN || (filter && i.item.toLowerCase().includes(filter)))
  const rest = m.items.length - few.length
  return (
    <>
      {(open ? m.items : few).map((i, k) => {
        const theirs = players?.drops.find((d) => itemKey(d.item) === itemKey(i.item))
        return (
          <span key={i.item}>
            {k > 0 && ' · '}
            {i.item} ×{num(i.n)}
            {m.kills > 0 && <span className="faint"> ({perKillText(i.perKill)})</span>}
            {theirs?.rate != null && (
              <Tip className={theirs.few ? 'faint' : 'muted'} text={`Other players (SEQO): ${dropDetail(theirs)}`}>
                {' '}
                🌐 {perKillText(theirs.rate)}
              </Tip>
            )}
          </span>
        )
      })}
      {rest > 0 && (
        <>
          {' '}
          <button type="button" className="link-button inline" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Show fewer' : `+${num(rest)} more`}
          </button>
        </>
      )}
    </>
  )
}

/** What one side of chat said, for a hover: the middle price, the range, how many offers by how many players, and the newest. */
function sideText(verb: string, s: PriceSide): string {
  const range = s.low === s.high ? '' : `, ${ppText(s.low)}–${ppText(s.high)}`
  return `${verb} ${ppText(s.median)} pp in the middle${range}, over ${num(s.n)} offer${s.n === 1 ? '' : 's'} by ${num(s.players)} player${s.players === 1 ? '' : 's'}; the newest ${ppText(s.lastPp)} pp ${when(s.lastAt)}`
}

/** A loot row's chat price: what players ask for one, else what they offer to pay. */
function ChatChip({ p }: { p: ItemPrice }) {
  const s = p.sell ?? p.buy!
  const text = [p.sell && sideText('Asked', p.sell), p.buy && sideText('Wanted for', p.buy)].filter(Boolean).join('. ')
  return (
    <Tip className="chip as-is" text={`In chat (General, /auction, /shout, /ooc): ${text}. Asking prices, not sales.`}>
      chat {p.sell ? 'asks' : 'pays'} {ppText(s.median)} pp
    </Tip>
  )
}

/** Chat prices: each item players asked or paid for in chat, the most offered first. */
function ChatPrices({ filter, prices, error, retry }: { filter: string; prices: ItemPrice[] | null; error: string | undefined; retry: () => void }) {
  const f = filter.trim().toLowerCase()
  if (!prices) return <Pending error={error} retry={retry} what="the chat prices" />
  const rows = prices.filter((p) => !f || p.item.toLowerCase().includes(f))
  if (!rows.length)
    return (
      <div className="card empty">
        {prices.length
          ? 'Nothing matches the filter.'
          : 'No priced WTS or WTB in your log or its archives yet: they are read from General, /auction, /shout and /ooc, so a channel you leave is never heard.'}
      </div>
    )
  const cell = (s: PriceSide | null, verb: string) =>
    s ? (
      <Tip text={sideText(verb, s)}>
        <b>{ppText(s.median)}</b>
        {s.low !== s.high && <span className="faint"> ({`${ppText(s.low)}–${ppText(s.high)}`})</span>}
        <span className="faint"> ×{num(s.n)}</span>
      </Tip>
    ) : (
      <span className="faint">–</span>
    )
  return (
    <div className="card">
      <p className="faint small m-0 mb-8">
        What players asked (WTS) and offered to pay (WTB) in General, /auction, /shout and /ooc, in platinum for one: the middle price, the range and how many offers. One player's
        ad said again within six hours counts once. Asking prices, not what anything sold for. The reading of chat is SEQO's.
      </p>
      <table className="table small">
        <thead>
          <tr>
            <th>Item</th>
            <th>Asked</th>
            <th>Wanted for</th>
            <th>Last seen</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.key}>
              <td>
                <a href={wikiUrl(p.item.replace(/ \+\d+$/, ''))} target="_blank" rel="noreferrer" title="Open on eqlwiki">
                  {p.item}
                </a>
              </td>
              <td className="mono nowrap">{cell(p.sell, 'Asked')}</td>
              <td className="mono nowrap">{cell(p.buy, 'Wanted for')}</td>
              <td className="faint nowrap">{when(Math.max(p.sell?.lastAt ?? 0, p.buy?.lastAt ?? 0))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const tierName = (t: number | null) => (t === null ? 'Out in the world' : `D${t}`)

/** A mob's time to kill: the average and the fastest, each tier in the hover. */
function SpeedCell({ s }: { s: KillSpeed }) {
  const line = (x: { n: number; avgMs: number; bestMs: number }) =>
    `${clock(x.avgMs / 1000)} on average, fastest ${clock(x.bestMs / 1000)}, over ${num(x.n)} kill${x.n === 1 ? '' : 's'}`
  const text = s.tiers.length ? s.tiers.map((t) => `${tierName(t.tier)}: ${line(t)}`).join('; ') : `${line(s)}, first blow to last`
  return (
    <Tip text={text}>
      {clock(s.avgMs / 1000)} <span className="faint">best {clock(s.bestMs / 1000)}</span>
      {s.tiers.length > 1 && <span className="faint"> · {s.tiers.length} tiers</span>}
    </Tip>
  )
}

/** Other players' kills of a mob, under yours: how many, by how many players, and its /con level. */
function PlayersKills({ m }: { m: MobFacts }) {
  return (
    <div>
      <Tip
        className="faint small"
        text={`Other players (SEQO) saw ${num(m.kills)} kills of ${m.mob} in ${m.zone}, by ${num(m.players)} players${m.level ? `; /con level ${m.level}` : ''}${m.few ? ': few, so rough' : ''}`}
      >
        🌐 {num(m.kills)}
      </Tip>
    </div>
  )
}

/** What a session's kept loot would sell for, of the items a price is known for (LT-744). */
function WorthChip({ w }: { w: { copper: number; priced: number; items: number } }) {
  if (!w.copper) return null
  return (
    <span
      className="chip as-is"
      title={`What the items kept would sell for: ${w.priced} of ${w.items} priced, by the last sale of their name, a merchant's offer to you, or the wiki's merchant value for those looked up (open the session to look up the rest)`}
    >
      ≈ {fmtCoin(w.copper)} worth
    </span>
  )
}

function Row({
  e,
  info,
  worth,
  chat,
  wanted,
  refresh
}: {
  e: LootEntry
  info: ItemInfo | undefined
  worth: { copper: number; from: WorthFrom } | null
  chat: ItemPrice | undefined
  wanted: { product: string; count: number }[] | undefined
  refresh: (name: string) => Promise<void>
}) {
  const [refreshing, setRefreshing] = useState(false)
  const [iconOk, setIconOk] = useState(true)
  const d = describeItem(info)
  const title = info?.found ? info.title : e.base
  const o = OUTCOMES.find((x) => x.key === e.outcome)!
  return (
    <div className={`loot-row${e.outcome === 'sold' && !e.copper ? ' dim' : ''}`}>
      {info?.icon && iconOk ? <img className="loot-icon" src={`eqicon://item/${info.icon}`} alt="" onError={() => setIconOk(false)} /> : <span className="loot-icon blank" />}
      <div className="loot-name">
        <a href={wikiUrl(title)} target="_blank" rel="noreferrer" title="Open on eqlwiki">
          {e.count > 1 ? `${e.count} × ` : ''}
          {e.base}
        </a>
        {e.plus > 0 && <span className="chip pill gold">+{e.plus}</span>}
        <span className={`chip ${e.outcome}`} title={o.hint}>
          {o.label}
          {e.outcome === 'sold' && e.copper > 0 ? ` · ${fmtCoin(e.copper)}` : ''}
          {(e.outcome === 'merged' || e.outcome === 'collection') && e.into ? ` → ${e.into}` : ''}
        </span>
        {e.looter !== 'You' && <span className="chip">{e.looter}</span>}
        {wanted?.length ? (
          <span className="chip ok" title={`A starred recipe on Tradeskills takes it: ${wanted.map((w) => `${w.product} (${w.count} a batch)`).join(', ')}`}>
            needed by {wanted[0].product} ×{wanted[0].count}
            {wanted.length > 1 ? ` +${wanted.length - 1}` : ''}
          </span>
        ) : null}
        {worth && e.outcome !== 'sold' && e.outcome !== 'currency' && (
          <span className="chip as-is" title={`Sells for this: ${WORTH_FROM[worth.from]}`}>
            sells {fmtCoin(worth.copper)}
            {worth.from === 'wiki' ? ' (wiki)' : ''}
          </span>
        )}
        {chat && <ChatChip p={chat} />}
      </div>
      <div className="loot-side">
        <span>
          {e.source} · {timeOfDay(e.at)}
        </span>
        <span className="loot-links">
          <a href={wikiUrl(title)} target="_blank" rel="noreferrer" title="This item on eqlwiki, the EverQuest Legends wiki">
            <Icon name="link" /> eqlwiki
          </a>
          <a href={ALLA(e.base)} target="_blank" rel="noreferrer" title="Search Allakhazam's EverQuest database for this item">
            <Icon name="link" /> Allakhazam
          </a>
        </span>
      </div>
      <div className="loot-what">
        {!info ? (
          <span className="faint">Looking it up on eqlwiki…</span>
        ) : (
          <>
            {d.head && <b>{d.head}</b>}
            {d.body.map((line, i) => (
              <div key={i}>{line}</div>
            ))}
            {!d.head && !d.body.length && info.found && <span className="faint">The page says nothing about what it is for.</span>}
            {!info.found && (
              <span className="faint">
                Not on eqlwiki under this name; try Allakhazam.{' '}
                <Info label="About the lookup" text="Item names are matched to eqlwiki page titles, then searched for. A page with a different spelling can be missed." />
              </span>
            )}
            {info.fetchedAt ? (
              <div className="faint small">
                From eqlwiki, looked up <Ago t={info.fetchedAt} />.{' '}
                <button
                  className="link-button"
                  disabled={refreshing}
                  onClick={() => {
                    setRefreshing(true)
                    void refresh(e.base).finally(() => setRefreshing(false))
                  }}
                >
                  {refreshing ? 'Refreshing…' : 'Refresh'}
                </button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  )
}
