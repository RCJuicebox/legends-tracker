import { itemKey, mergeLevel } from './inventory'

// What players ask and offer for items in chat: "WTS Blood Fire +4 2k" in General, /auction, /shout or
// /ooc, read out of the log and its archives, so the Loot page can say what an item goes for. The
// offer reading is SEQO's (prices.js, https://github.com/RealMaeel/seqo, MIT, by Maeel), put into
// TypeScript: how people say it (WTS, WTB, selling, buying, for sale, S> and B>), prices however
// written (2k, 2.5k, 1,500pp, 800 pp), several items before one price, "each", quantities ("x5",
// "3 Golden Hilts"), and what is left alone: a bundle's price, a price before its item, an aside in
// brackets, a bare small number, an everyday "sell" or "buy" mid-sentence.

export type OfferSide = 'sell' | 'buy'

export interface ChatOffer {
  side: OfferSide
  /** The item as written, its +N kept. */
  item: string
  /** The item's key, its +N kept: a +4 goes for more than a +0. */
  key: string
  /** Platinum for one. */
  pp: number
  qty: number
}

/** An offer seen in the log: when, and who made it (to count one seller's repeats once). */
export interface SeenOffer extends ChatOffer {
  at: number
  from: string
}

/** Who said it and what, for a line in one of the channels people trade in; null for any other line. */
export function chatMessage(text: string): { from: string; message: string } | null {
  if (!text.includes(", '")) return null
  const m = /^([A-Z][a-z]+) (?:tells General:\d+|auctions|shouts|says out of character|tells [A-Za-z]+:\d+), '(.*)'$/.exec(text)
  return m ? { from: m[1], message: m[2] } : null
}

const PRICE_RE = /(?:^|[\s(@:=\-–])(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(kpp|kp|k|pp|p|plat(?:inum)?)?(?=$|[\s,.;)!/|]|ea\b|each\b)/gi
const SIDE_RE = /(?:\b(wts|wtb|wtt|selling|sell|buying|buy|for sale|(?:want(?:ing)?|looking) to (?:sell|buy)|fs)\b|(?:^|\s)([sb])>)/gi
/** Everyday words that open an offer only as a message's first word, and never as "sell me" or "buy one". */
const WEAK = /^(sell|buy|fs|(?:want(?:ing)?|looking) to (?:sell|buy))$/
const NOISE =
  /\b(wts|wtb|wtt|selling|sell|buying|buy|for sale|want to|lf|fs|pst|obo|or best offer|only|each|ea|price|cheap|now|have|got|new|plus|also|paying|per|tell me|msg me|send tell|offers?)\b|=\)|:\)/gi
const QTY = /\bx\s?(\d{1,5})\b|\b(\d{1,5})\s?x\b|(?<=[a-z])x(\d{1,4})\b/i
const LEAD = /^\s*(one more|\d+ more|\d{1,4}|one|two|three|another)\s+(?=[a-z])/i
const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, another: 1, 'one more': 1 }

function toPP(n: string, unit = ''): number {
  const v = parseFloat(n.replace(/,/g, ''))
  if (Number.isNaN(v)) return 0
  return Math.round(/^k/i.test(unit) ? v * 1000 : v)
}

function cleanItem(s: string): string {
  let t = ` ${s} `
  t = t.replace(/[<>=~*`"]+(?![a-z])|\(.*?\)|\[|\]|-{1,2}>|<-{1,2}/g, ' ')
  t = t.replace(NOISE, ' ').replace(/\b(for|and|or|the|a|an|to|in|of the jewelry)\s*$/i, ' ')
  t = t.replace(/^\s*(for|and|or|my|a|an|some)\b/i, ' ')
  t = t.replace(/[\s:;,.!?/\\|&-]+$/g, '').replace(/^[\s:;,.!?/\\|&>-]+/g, '')
  return t.replace(/\s+/g, ' ').trim()
}

const looksLikeItem = (t: string) =>
  t.length >= 3 &&
  t.length <= 60 &&
  /[a-z]{3}/i.test(t) &&
  t.split(' ').length <= 9 &&
  !/\?|https?:|\b(anyone|who|where|need|lfg|guild|group|unlock quest)\b/i.test(t) &&
  // A set's or a blanket price is no one item's: "Full Set Darkforge Breastplate", "all your fruit".
  !/^(full set|set of|all)\b/i.test(t)

/** An item's price key: its name as the tracker keys items, with its +N. */
export function priceKey(item: string): string {
  const plus = mergeLevel(item)
  return plus ? `${itemKey(item)} +${plus}` : itemKey(item)
}

/** Every priced offer in a chat message, one per item; a message with none gives none. */
export function parseOffers(message: string): ChatOffer[] {
  const marks: { i: number; end: number; side: OfferSide | 'trade' }[] = []
  SIDE_RE.lastIndex = 0
  for (let m = SIDE_RE.exec(message); m; m = SIDE_RE.exec(message)) {
    const w = (m[1] || m[2] || '').toLowerCase()
    if (WEAK.test(w) && (message.slice(0, m.index).trim() || /^\s*(me|you|it|them|one|em)\b/i.test(message.slice(m.index + m[0].length)))) continue
    marks.push({ i: m.index, end: m.index + m[0].length, side: /^(wtb|buy|buying|b)$|to buy$/.test(w) ? 'buy' : w === 'wtt' ? 'trade' : 'sell' })
  }
  const out: ChatOffer[] = []
  marks.forEach((mark, k) => {
    if (mark.side === 'trade') return
    const side = mark.side
    // Asides never carry the asking price or the item: "(can provide +7)", "(1k a piece…".
    const chunk = message
      .slice(mark.end, k + 1 < marks.length ? marks[k + 1].i : message.length)
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\([^)]*$/, ' ')
    const prices: { start: number; end: number; pp: number }[] = []
    PRICE_RE.lastIndex = 0
    for (let m = PRICE_RE.exec(chunk); m; m = PRICE_RE.exec(chunk)) {
      const start = m.index + (m[0].length - m[0].replace(/^[\s(@:=\-–]/, '').length)
      const before = chunk.slice(Math.max(0, start - 1), start)
      // "+4" is a merge level, "x5" a quantity, "24 x Bone Chips" a count; a bare small number no price.
      if (before === '+' || before === 'x' || before === 'X') continue
      if (/^\s*x\b/i.test(chunk.slice(m.index + m[0].length))) continue
      if (!m[2] && toPP(m[1]) < 100) continue
      prices.push({ start, end: m.index + m[0].length, pp: toPP(m[1], m[2]) })
    }
    let from = 0
    for (const p of prices) {
      const seg = chunk.slice(from, p.start)
      const each = /^\s*(each|ea)\b/i.test(chunk.slice(p.end, p.end + 8)) || /\beach\b/i.test(seg)
      from = p.end
      if (!p.pp || p.pp > 10_000_000) continue
      // Several items before one price: "Gem of Invigoration // Golden Hilt 2k Each".
      const items: { name: string; qty: number }[] = []
      for (const part of seg
        .split(/\s*(?:\/\/|,|;|\||\s\/\s|\s\+\s|\s&\s|\s-\s|\band\b)\s*/i)
        .map((x) => x.trim())
        .filter(Boolean)) {
        let qty = 1
        const q = QTY.exec(part)
        if (q) qty = Number(q[1] || q[2] || q[3])
        let rest = part.replace(QTY, ' ')
        const lead = LEAD.exec(rest)
        if (lead) {
          const w = lead[1].toLowerCase()
          if (qty === 1) qty = WORDS[w] ?? (parseInt(w, 10) || 1)
          rest = rest.slice(lead[0].length)
        }
        const name = cleanItem(rest)
        if (looksLikeItem(name)) items.push({ name, qty })
      }
      // A bundle's price says nothing about each item in it.
      if (!items.length || (items.length > 1 && !each)) continue
      for (const it of items) out.push({ side, item: it.name, key: priceKey(it.name), pp: it.qty > 1 && !each ? Math.round(p.pp / it.qty) : p.pp, qty: it.qty })
    }
  })
  return out
}

/** How long one seller's same offer counts once: an ad said every few minutes is one offer. */
const REPEAT_MS = 6 * 3600_000

const repeatKey = (o: SeenOffer) => `${o.from}|${o.key}|${o.side}|${o.pp}`

/** Whether `o` repeats an offer in `list` (oldest first) from the six hours before it. */
export function isRepeat(list: readonly SeenOffer[], o: SeenOffer): boolean {
  const k = repeatKey(o)
  for (let i = list.length - 1; i >= 0 && o.at - list[i].at < REPEAT_MS; i--) if (list[i].at <= o.at && repeatKey(list[i]) === k) return true
  return false
}

/** Offers with one seller's repeats of the same item, side and price within six hours counted once; oldest first. */
export function withoutRepeats(offers: readonly SeenOffer[]): SeenOffer[] {
  const last = new Map<string, number>()
  const out: SeenOffer[] = []
  for (const o of [...offers].sort((a, b) => a.at - b.at)) {
    const k = repeatKey(o)
    const had = last.get(k)
    if (had !== undefined && o.at - had < REPEAT_MS) continue
    last.set(k, o.at)
    out.push(o)
  }
  return out
}

export interface PriceSide {
  /** Offers counted (repeats once). */
  n: number
  median: number
  low: number
  high: number
  /** Different players who made them. */
  players: number
  /** The newest offer. */
  lastAt: number
  lastPp: number
}

export interface ItemPrice {
  key: string
  /** The newest way it was written. */
  item: string
  sell: PriceSide | null
  buy: PriceSide | null
}

function side(list: readonly SeenOffer[]): PriceSide | null {
  if (!list.length) return null
  const v = list.map((o) => o.pp).sort((a, b) => a - b)
  const mid = v.length >> 1
  const last = list[list.length - 1]
  return {
    n: v.length,
    median: Math.round(v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2),
    low: v[0],
    high: v[v.length - 1],
    players: new Set(list.map((o) => o.from)).size,
    lastAt: last.at,
    lastPp: last.pp
  }
}

/** Each item's asking and buying prices since `since`, the most offered first; an "s" on the end is the same item ("Golden Hilts"). */
export function itemPrices(offers: readonly SeenOffer[], since = 0): ItemPrice[] {
  const groups = new Map<string, SeenOffer[]>()
  for (const o of withoutRepeats(offers)) {
    if (o.at < since) continue
    const list = groups.get(o.key)
    if (list) list.push(o)
    else groups.set(o.key, [o])
  }
  for (const k of [...groups.keys()]) {
    const one = k.replace(/s( \+\d+)?$/, '$1')
    const many = groups.get(k)
    if (one !== k && groups.has(one) && many) {
      groups.get(one)!.push(...many)
      groups.get(one)!.sort((a, b) => a.at - b.at)
      groups.delete(k)
    }
  }
  return [...groups]
    .map(([key, list]) => ({ key, item: list[list.length - 1].item, sell: side(list.filter((o) => o.side === 'sell')), buy: side(list.filter((o) => o.side === 'buy')) }))
    .sort((a, b) => (b.sell?.n ?? 0) + (b.buy?.n ?? 0) - (a.sell?.n ?? 0) - (a.buy?.n ?? 0) || a.item.localeCompare(b.item))
}

/** A price in platinum as chat says it: 2k, 2.5k, 800. */
export function ppText(pp: number): string {
  return pp >= 1000 ? `${Number((pp / 1000).toFixed(pp >= 100_000 ? 0 : 1))}k` : `${pp}`
}
