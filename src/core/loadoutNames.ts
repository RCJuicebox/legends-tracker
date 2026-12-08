// Loadout names (Settings › Game UI): the game keeps no name for a loadout, so Legends Tracker writes them into a
// UI skin, over the Inventory window's Loadouts tab. The client fills the loadout list's first four columns
// by position (#, Race, Primary Class, Secondary Classes), so a fifth, "Use", stays empty, and a fixed label
// sits over each of its rows, by row number: a loadout deleted or added in the middle moves the others.
//
// The skin's own folder is never edited. A copy of it, `<skin>_LT`, holds the patched window (the game's
// launcher puts its stock skins back; someone else's skin may be rebuilt over). A skin whose
// legends-tracker.json says `loadoutNames` (src/core/skinBuild.ts) draws the names itself instead.
//
// The list draws in Arial 12 (fitted to in-game screenshots to the pixel, 2026-11-30), and its widest
// entries are "Half Dark Elf" (69 pixels), "Shadow-Knight" (85) and "Shadow-Knight, Necromancer" (165), so
// the columns below leave room for each. The columns can still be dragged (no XML locks them; the game
// does not save their widths), and the labels do not follow. A window too narrow for them and a usable
// Use column is made wider, its right-hand pieces moved along with it.

import { isSkinName } from './skinBuild'

/** Settings › Game UI's Loadout names: the names kept, the skin they go to, and the skins there are. */
export interface LoadoutNamesView {
  names: Record<string, string>
  /** The skin chosen: the one last written to, else the character's. */
  skin: string
  /** The skin the character plays with now (a copy's own name when it plays one). */
  playing: string
  /** Skins the names can go to: one that draws them itself, or one a copy can be made of (and its copy, if made). */
  skins: { skin: string; draws: boolean; copy: string }[]
  rows: number
  max: number
}

/** Where saved names went: a skin that draws them (its rebuild still to run), or the copy made. */
export interface LoadoutNamesSaved {
  skin: string
  draws: boolean
  /** The skin to /loadskin. */
  target: string
  /** How much wider the copy's Inventory window was made. */
  widened: number
}

/** The copy's folder name: the skin it was made from, then this. */
export const NAMES_SKIN_SUFFIX = '_LT'
/** The file in a copy's folder that says what it was made from. */
export const NAMES_COPY_FILE = 'legends-tracker-copy.json'
/** Rows labelled: the stock list shows six before its scrollbar. */
export const LOADOUT_ROWS = 6
/** Characters a name may have: about what the Use column holds. */
export const NAME_MAX = 18
/** The Inventory window's file. */
export const INVENTORY_FILE = 'EQUI_InventoryWindow.xml'

const COLUMNS: readonly [string, number][] = [
  ['#', 20],
  ['Race', 76],
  ['Primary Class', 92],
  ['Secondary Classes', 174]
]
/** The Use column's heading width: wide, as the list clips it. */
const USE_HEADING = 400
/** The narrowest Use column worth having (about 17 characters). */
const USE_MIN = 110
// The list's border, its scrollbar, a row's height, where the first row's text sits below the list's top
// and a label's text below its own; the window's and page's frames together. Measured in game.
const BORDER = 2
const SCROLLBAR = 12
const ROW_PITCH = 15
const FIRST_ROW_TEXT = 25
const LABEL_TEXT_TOP = 2
const FRAMES = 11
const INK = { r: 242, g: 178, b: 51 }

/** The copy made from a skin. */
export const namesSkinOf = (source: string): string => `${source}${NAMES_SKIN_SUFFIX}`

/** A skin a copy can be made from: a skin folder's name that is not itself a copy. */
export const isNamesSource = (skin: string): boolean => isSkinName(skin) && isSkinName(namesSkinOf(skin)) && !skin.endsWith(NAMES_SKIN_SUFFIX)

/** Names held to the rows labelled: plain text, cut to NAME_MAX; blank ones left out. */
export function cleanLoadoutNames(v: unknown, rows = LOADOUT_ROWS, max = NAME_MAX): Record<string, string> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {}
  const out: Record<string, string> = {}
  for (const [k, name] of Object.entries(v as Record<string, unknown>)) {
    const row = /^[1-9]\d?$/.test(k) ? Number(k) : 0
    if (row < 1 || row > rows || typeof name !== 'string') continue
    const text = [...name]
      .filter((c) => c.charCodeAt(0) >= 32)
      .join('')
      .trim()
      .slice(0, max)
      .trim()
    if (text) out[String(row)] = text
  }
  return out
}

/** What patching a window came to: its new text and how much wider it was made, or why it could not be. */
export type PatchResult = { text: string; widened: number; problem?: undefined } | { problem: string; text?: undefined }

interface Block {
  start: number
  end: number
  body: string
}

/** An item's block: `<Tag item="name"> … </Tag>`, at any indentation. */
function findBlock(text: string, item: string, tag = '\\w+'): Block | null {
  const re = new RegExp(`<(${tag})\\s+item\\s*=\\s*"${item.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"\\s*>[\\s\\S]*?</\\1>`)
  const m = re.exec(text)
  return m ? { start: m.index, end: m.index + m[0].length, body: m[0] } : null
}

/** An item's own value for a tag (comments and its column and Pieces lists aside), or null. */
function value(body: string, tag: string): string | null {
  const plain = body.replace(/<!--[\s\S]*?-->/g, '').replace(/<Columns>[\s\S]*?<\/Columns>/g, '')
  const m = new RegExp(`<${tag}>\\s*([^<]*?)\\s*</${tag}>`).exec(plain)
  return m ? m[1] : null
}

const num = (body: string, tag: string): number | null => {
  const v = value(body, tag)
  return v !== null && /^-?\d+$/.test(v) ? Number(v) : null
}
const flag = (body: string, tag: string): boolean => (value(body, tag) ?? '').toLowerCase() === 'true'

/** A number tag set in an item's block (in place, comments left alone), or added before its closing line. */
function setNumber(body: string, tag: string, n: number): string {
  let done = false
  const out = body.replace(new RegExp(`<!--[\\s\\S]*?-->|<${tag}>\\s*-?\\d+\\s*</${tag}>`, 'g'), (m) => {
    if (done || m.startsWith('<!--')) return m
    done = true
    return `<${tag}>${n}</${tag}>`
  })
  return done ? out : body.replace(/(\n[ \t]*<\/\w+>[ \t]*)$/, `\n\t\t<${tag}>${n}</${tag}>$1`)
}

/** Location X (or Y) changed in an item's block. */
function setLocation(body: string, axis: 'X' | 'Y', n: number): string {
  return body.replace(/<Location>[\s\S]*?<\/Location>/, (loc) => loc.replace(new RegExp(`<${axis}>\\s*-?\\d+\\s*</${axis}>`), `<${axis}>${n}</${axis}>`))
}

const escapeXml = (s: string): string => [...s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')].map((c) => (c.charCodeAt(0) < 128 ? c : '?')).join('')

/** The pieces a window or page lists, by item name (`Screen:Name` → Name), comments aside. */
const piecesOf = (body: string): string[] => [...body.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<Pieces>\s*([^<]+?)\s*<\/Pieces>/g)].map((m) => m[1].split(':').pop() ?? '')

/**
 * The Inventory window file with the loadout list's columns made room for, a Use column added and a
 * label over each named row; the window made wider when it is too narrow for them. `names` by row
 * ('1', '2', …). Patches the skin's own file each time, never one already patched.
 */
export function patchInventoryWindow(text: string, names: Record<string, string>): PatchResult {
  if (text.includes('LT_IWP_LoadoutName') || text.includes('<Heading>Use</Heading>')) return { problem: 'This window already has loadout names.' }
  const list = findBlock(text, 'IWP_LoadoutList', 'Listbox')
  if (!list) return { problem: 'This skin’s Inventory window has no loadout list.' }
  const b = list.body
  const anchored = flag(b, 'AutoStretch')
  const fromLeft = anchored ? flag(b, 'LeftAnchorToLeft') : true
  const left = anchored ? num(b, 'LeftAnchorOffset') : num(b, 'X')
  const top = anchored && flag(b, 'TopAnchorToTop') ? num(b, 'TopAnchorOffset') : anchored ? null : num(b, 'Y')
  const toRight = anchored && !flag(b, 'RightAnchorToLeft')
  const right = anchored ? num(b, 'RightAnchorOffset') : null
  const width = anchored ? null : num(b, 'CX')
  if (!fromLeft || left === null || top === null || (anchored && right === null) || (!anchored && width === null) || (anchored && !toRight))
    return { problem: 'The loadout list is placed in a way Legends Tracker does not follow.' }

  // How wide the list is inside: from the window when it stretches with it.
  const win = findBlock(text, 'InventoryWindow', 'Screen')
  const tabs = findBlock(text, 'IW_Subwindows', 'TabBox')
  const winW = win ? num(win.body, 'CX') : null
  const tabsRight = tabs && flag(tabs.body, 'AutoStretch') && !flag(tabs.body, 'RightAnchorToLeft') ? num(tabs.body, 'RightAnchorOffset') : null
  const inner = anchored ? (winW !== null && tabsRight !== null ? winW - tabsRight - FRAMES - left - right! - 2 * BORDER : null) : width! - 2 * BORDER
  const need = COLUMNS.reduce((s, [, w]) => s + w, 0) + USE_MIN + SCROLLBAR
  const widened = inner !== null && inner < need ? Math.ceil((need - inner) / 10) * 10 : 0

  let out = text
  // The columns, then the labels before the list and in its page's pieces after it.
  const columns = [...COLUMNS, ['Use', USE_HEADING] as [string, number]]
    .map(([h, w]) => `<Columns>\n\t\t\t<Width>${w}</Width>\n\t\t\t<Heading>${h}</Heading>\n\t\t</Columns>`)
    .join('\n\t\t')
  let listBody = b.replace(/<Columns>[\s\S]*<\/Columns>/, columns)
  if (!anchored && widened) listBody = listBody.replace(/<CX>\s*\d+\s*<\/CX>/, `<CX>${width! + widened}</CX>`)
  const x = left + BORDER + COLUMNS.reduce((s, [, w]) => s + w, 0) + 2
  const rows = Object.keys(names)
    .map(Number)
    .filter((n) => n >= 1 && n <= LOADOUT_ROWS)
    .sort((a, c) => a - c)
  const labels = rows.map((n) => {
    const y = top + FIRST_ROW_TEXT + (n - 1) * ROW_PITCH - LABEL_TEXT_TOP
    const item = `LT_IWP_LoadoutName${n}`
    const rightEdge = anchored
      ? `\t\t<RightAnchorToLeft>false</RightAnchorToLeft>\n\t\t<RightAnchorOffset>${right! + BORDER + SCROLLBAR}</RightAnchorOffset>\n`
      : `\t\t<RightAnchorToLeft>true</RightAnchorToLeft>\n\t\t<RightAnchorOffset>${left + width! + widened - BORDER - SCROLLBAR}</RightAnchorOffset>\n`
    return (
      `\t<Label item="${item}">\n\t\t<ScreenID>${item}</ScreenID>\n\t\t<RelativePosition>true</RelativePosition>\n` +
      `\t\t<AutoStretch>true</AutoStretch>\n\t\t<LeftAnchorToLeft>true</LeftAnchorToLeft>\n\t\t<LeftAnchorOffset>${x}</LeftAnchorOffset>\n` +
      rightEdge +
      `\t\t<TopAnchorToTop>true</TopAnchorToTop>\n\t\t<TopAnchorOffset>${y}</TopAnchorOffset>\n` +
      `\t\t<BottomAnchorToTop>true</BottomAnchorToTop>\n\t\t<BottomAnchorOffset>${y + ROW_PITCH}</BottomAnchorOffset>\n` +
      `\t\t<Text>${escapeXml(names[String(n)])}</Text>\n` +
      `\t\t<TextColor>\n\t\t\t<R>${INK.r}</R>\n\t\t\t<G>${INK.g}</G>\n\t\t\t<B>${INK.b}</B>\n\t\t</TextColor>\n\t\t<NoWrap>true</NoWrap>\n\t</Label>\n`
    )
  })
  // The labels go in at the start of the list's line, ahead of its indentation.
  const lineStart = out.lastIndexOf('\n', list.start) + 1
  out = out.slice(0, lineStart) + labels.join('') + out.slice(lineStart, list.start) + listBody + out.slice(list.end)
  if (rows.length) {
    const pieceRe = /(<Pieces>\s*IWP_LoadoutList\s*<\/Pieces>)([^\n]*\n)/
    const m = pieceRe.exec(out)
    if (!m) return { problem: 'No page lists the loadout list.' }
    const indent = /([ \t]*)$/.exec(out.slice(0, m.index))?.[1] ?? '\t\t'
    out = out.replace(pieceRe, `$1$2${rows.map((n) => `${indent}<Pieces>LT_IWP_LoadoutName${n}</Pieces>\n`).join('')}`)
  }

  if (widened && win && winW !== null && tabsRight !== null) out = widenWindow(out, winW, tabsRight, widened)
  else if (widened && anchored) return { problem: 'The Inventory window is too narrow for the names, and Legends Tracker cannot tell how to widen it.' }
  return { text: out, widened }
}

/**
 * The window `by` pixels wider: its size, and its pieces right of the tab box (the stock skins' 3D
 * character, bag slots and buttons) moved along with its right edge. Pieces anchored to the right move
 * by themselves; the rest, placed from the left, are moved here.
 */
function widenWindow(text: string, winW: number, tabsRight: number, by: number): string {
  const win = findBlock(text, 'InventoryWindow', 'Screen')!
  const edge = winW - tabsRight - 12 // krome's bag slots start 8 short of the tab box's edge
  let out =
    text.slice(0, win.start) + win.body.replace(/(<Size>\s*<CX>)\s*(\d+)\s*(<\/CX>)/, (_, a: string, n: string, c: string) => `${a}${Number(n) + by}${c}`) + text.slice(win.end)
  for (const name of piecesOf(win.body)) {
    const p = findBlock(out, name)
    if (!p) continue
    let body = p.body
    if (flag(body, 'AutoStretch')) {
      const l = num(body, 'LeftAnchorOffset')
      if (flag(body, 'LeftAnchorToLeft') && flag(body, 'RightAnchorToLeft') && l !== null && l >= edge) {
        body = setNumber(body, 'LeftAnchorOffset', l + by)
        const r = num(body, 'RightAnchorOffset')
        if (r !== null) body = setNumber(body, 'RightAnchorOffset', r + by)
      }
    } else {
      const xAt = /<Location>\s*<X>\s*(-?\d+)\s*<\/X>/.exec(body.replace(/<!--[\s\S]*?-->/g, ''))
      if (xAt && Number(xAt[1]) >= edge) body = setLocation(body, 'X', Number(xAt[1]) + by)
    }
    if (body !== p.body) out = out.slice(0, p.start) + body + out.slice(p.end)
  }
  return out
}
