// Builds src/shared/game/takpFoci.json, the focus effect of each item TAKP's AllaClone lists one for
// (https://allaclone.takproject.net/, the same database scripts/takp-spawns.mjs reads): the Gear tools
// fill in an item whose eqlwiki page names no focus from it, marked as not confirmed on Legends.
// eqlwiki's pages for eras Legends has not opened are pre-Legends copies with no focus at all, while
// EverQuest gave many old items one in June 2002; TAKP keeps the game as it stood in 2003.
//
//   node scripts/takp-foci.mjs "<EverQuest Legends folder>"
//
// The focus spells are found in the game's own spells_us.txt (TAKP keeps EverQuest's spell ids): an
// item effect, cast by no class, that does what a focus does. Each one's page on TAKP lists the items
// that carry it. One page every 1.5 s, some 70 pages: about two minutes.

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const BASE = 'https://allaclone.takproject.net/'
const OUT = new URL('../src/shared/game/takpFoci.json', import.meta.url)
const UA = 'LegendsTracker-data-script (+https://github.com/RCJuicebox/legends-tracker)'
const DELAY_MS = 1500
/** What a focus does (src/core/itemFocus.ts, KIND_OF_SPA): damage, healing, haste, duration, range, reagents, mana, pet power. */
const FOCUS_SPAS = new Set([124, 125, 127, 128, 129, 131, 132, 167])
/**
 * Where the focus effects of gear up to Velious sit among EverQuest's spell ids: the summoned foci
 * (Jedah's, Tavee's …, 2214 on), ranks I to III of each line (2330-2374) and Velious' summoned ones
 * (3200-3204). Luclin's named foci (3101 on) and the Planes of Power's (3500 on, rank IV among them)
 * are left out: gear that late is far off, and some of it shares a name with an old item that has no
 * focus (the Planes of Power's Karana's Tear, with Haste of Druzzil, and an old quest earring of that name).
 */
const ID_RANGES = [
  [2200, 2400],
  [3200, 3204]
]

const game = process.argv[2]
if (!game) throw new Error('Give the EverQuest Legends folder: node scripts/takp-foci.mjs "<folder>"')

/** @type {Map<number, string>} */
const spells = new Map()
for (const line of readFileSync(join(game, 'spells_us.txt'), 'latin1').split(/\r?\n/)) {
  const f = line.split('^')
  const id = Number(f[0])
  if (!ID_RANGES.some(([lo, hi]) => id >= lo && id <= hi) || f.length < 60) continue
  // Fields 36-51 are the sixteen classes' levels: 254 and 255 mean no class casts it.
  if (f.slice(36, 52).some((l) => Number(l) > 0 && Number(l) < 254)) continue
  // The last field is the effect slots, `slot|spa|base|…` joined by `$`.
  const spas = f[f.length - 1].split('$').map((e) => Number(e.split('|')[1]))
  if (spas.some((spa) => FOCUS_SPAS.has(spa)) && !/^(?:no spell|NPC)/i.test(f[1])) spells.set(id, f[1])
}
console.log(`${spells.size} focus spells in the game's file`)

/** @param {number} ms */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
/** @param {string} path */
async function page(path) {
  await sleep(DELAY_MS)
  const res = await fetch(BASE + path, { headers: { 'User-Agent': UA } })
  if (!res.ok) throw new Error(`${path}: ${res.status}`)
  return res.text()
}
/** @param {string} s */
const decode = (s) =>
  s
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .trim()
/** @param {string} s */
const loose = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '')

/** @type {Record<string, string>} */
const foci = {}
for (const [id, name] of spells) {
  const html = await page(`spell.php?id=${id}`)
  // The page's own name for the spell: another name means TAKP's id is another spell, not this focus.
  const theirs = decode(/class="spell-details">\s*(?:<[^>]+>\s*)*([^<]+)</.exec(html)?.[1] ?? '')
  if (loose(theirs) !== loose(name)) {
    if (theirs) console.warn(`  ${id}: TAKP has "${theirs}" where the game has "${name}"`)
    continue
  }
  const at = html.indexOf('with this "focus" effect')
  if (at < 0) continue
  let n = 0
  for (const m of html.slice(at).matchAll(/item\.php\?id=\d+[^>]*>([^<]+)</g)) {
    const item = decode(m[1])
    if (foci[item] && foci[item] !== name) console.warn(`  ${item}: ${foci[item]} and ${name}`)
    foci[item] = name
    n++
  }
  console.log(`${name}: ${n} items`)
}

const sorted = Object.fromEntries(Object.entries(foci).sort(([a], [b]) => a.localeCompare(b)))
const date = new Date().toISOString().slice(0, 10)
writeFileSync(OUT, JSON.stringify({ source: `TAKP AllaClone, ${BASE}, read ${date}`, foci: sorted }, null, 1) + '\n')
console.log(`Wrote ${Object.keys(sorted).length} items to ${OUT.pathname}`)
