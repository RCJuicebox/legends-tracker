import { handle } from './handle'
import { log } from '../log'
import { checkGameFolder } from '../game'
import { newestAas, readAasFromLog } from '../../core/aaLog'
import { aaHistoryView, emptyAaTally } from '../../core/aaHistory'
import { readMotesFromScreen, readStatsFromScreen } from '../screenRead'
import { castableSpells, focusReport, focusSpec } from '../../core/itemFocus'
import { meleeProfile } from '../../core/meleeTally'
import { statsFromLog } from '../../core/statsFromLog'
import { craftEras, starredIngredients } from '../../core/tradeskills'
import { itemKey } from '../../core/inventory'
import { COLLECTION_ITEMS } from '../../core/collections'
import { petSpells, petSummonName } from '../../core/pets'
import type { EffectSpell } from '../../core/itemEffects'
import { assertCharacterKey, intArg, isCharacterKey, sanitizeSheet, stringsArg } from '../../core/validate'
import { characterLogFile } from '../storeCore'
import type { AppContext } from '../context'
import type { CatalogFile } from '../../shared/ipc'

// A character's files and what is looked up for them: achievements, inventory, the sheet, gear (catalog,
// focus, worn effects), the pet, tradeskills and the Stats page's tables, screen reads and AAs. Factions
// answers from its feature folder (src/features).

export function registerCharacterIpc(ctx: AppContext): void {
  const { store, engine } = ctx
  // Every ranked name the character has cast (casts.json), for the rank they have of each spell.
  const rankedNamesCast = (character: unknown): string[] => (isCharacterKey(character) ? Object.values(store.casts.get()[character] ?? {}).map((c) => c.rankedName) : [])
  /** A character's log, with its archives: where cast and melee history are read from. */
  const history = (character: string) => ctx.historyOf(character)
  /** A character's live log alone. */
  const liveLog = (character: string) => characterLogFile(character, ctx.characterKey(), store.settings.get().logFile, ctx.installDir())

  handle('achievements:load', (character) => ctx.achievementFiles.load(character))
  handle('achievements:progress', (character) => {
    assertCharacterKey(character)
    const where = ctx.historyOf(character)
    return ctx.achievementHistory.progress(character, where, ctx.factions?.daysMoved(where) ?? Promise.resolve({}))
  })
  handle('achievements:marks', async (character, marks) => {
    await ctx.achievementFiles.saveMarks(character, marks)
    // What the player tracks goes on the achievements overlay at once.
    ctx.liveAchievements.marksChanged(character)
  })

  // Which characters have a given export, and which one is being played.
  handle('character:exports', async () => {
    const check = await checkGameFolder(ctx.installDir())
    return { current: ctx.characterKey(), achievements: check.achievements, inventory: check.inventory, factions: check.factions }
  })
  handle('inventory:load', (character, refresh) => ctx.inventoryFiles.load(character, !!refresh))
  handle('inventory:lookup', (names, force) =>
    ctx.inventoryFiles.lookup(Array.isArray(names) ? names.filter((n): n is string => typeof n === 'string').slice(0, 500) : [], force === true)
  )
  handle('character:sheet', (character) => ctx.inventoryFiles.sheet(character))
  handle('character:saveSheet', (character, input) => {
    const sheet = sanitizeSheet(input)
    if (!sheet) throw new Error('The character sheet is not in the expected form.')
    return ctx.inventoryFiles.saveSheet(character, sheet)
  })

  // The upgrade finder's catalog: what is stored, and a download when asked (or when none is stored).
  // The page needs the items, not the revision table kept for the next refresh.
  // Gear the wiki has no page for yet comes from eqlegendstools.com (ToolsCatalog): added to what is
  // sent, which is dated by the later of the two, and read again from that site when a week old.
  const catalogState = async (file: CatalogFile | null) => ({
    file: file && { ...file, revs: undefined, items: await ctx.toolsCatalog.withWiki(file.items), fetchedAt: Math.max(file.fetchedAt, await ctx.toolsCatalog.stamp()) },
    stale: ctx.wikiCatalog.isStale(file),
    progress: ctx.wikiCatalog.progress
  })
  handle('gear:catalog', async (have) => {
    void ctx.toolsCatalog.refreshIfDue(async () => (await ctx.wikiCatalog.stored())?.items)
    // The page has this one already: ten megabytes not parsed, sent or compared again (LT-389).
    const stamp = typeof have === 'number' && have > 0 ? await ctx.wikiCatalog.stamp() : null
    if (stamp && Math.max(stamp.fetchedAt, await ctx.toolsCatalog.stamp()) === have)
      return { file: null, same: true as const, stale: ctx.wikiCatalog.isStale(stamp), progress: ctx.wikiCatalog.progress }
    return catalogState(await ctx.wikiCatalog.stored())
  })
  handle('gear:catalogRefresh', async () => catalogState(await ctx.wikiCatalog.refresh()))

  // Focus effects on gear, read from the game's spell file: each one's line and strength for these
  // classes at this level, and which of their spells each line improves. Judged on what the character
  // casts: their casts over the last `days` days of play, from the log and its archives.
  handle('gear:foci', async (rawNames, rawClasses, rawLevel, character, rawDays) => {
    const book = engine.book
    if (!book) return null
    const names = stringsArg(rawNames, 1000)
    const classes = stringsArg(rawClasses, 16, 40)
    const level = intArg(rawLevel, 1, 100, 50)
    const days = intArg(rawDays, 0, 3650, 14)
    const specs = [...new Set(names)]
      .map((n) => book.named(n))
      .flatMap((s) => (s ? [focusSpec(s)] : []))
      .filter((f) => f !== null)
    const recent = isCharacterKey(character) ? await ctx.castHistory.recent({ ...history(character), days }).catch(() => null) : null
    // "Envenomed Bolt X" is Envenomed Bolt at rank X: one spell, whatever the rank.
    const casts: Record<string, number> = {}
    for (const [name, n] of Object.entries(recent?.counts ?? {})) {
      const spell = book.resolve(name)?.spell.name
      if (spell) casts[spell] = (casts[spell] ?? 0) + n
    }
    const ranks = book.ranksOf([...Object.keys(recent?.counts ?? {}), ...rankedNamesCast(character)])
    const report = focusReport(specs, castableSpells(book.all(), classes, level, ranks), classes, level, casts)
    return { ...report, window: recent ? { total: recent.total, from: recent.from, to: recent.to } : null }
  })

  // What the game's Collections take, read from its Resources folder (Gear › What can go keeps them).
  handle('gear:collections', async () => Object.fromEntries(await ctx.gameTables.get(COLLECTION_ITEMS)))

  // Worn effects and procs: what their spells do, and the character's melee over the last `days` days
  // of play (0 for all of it) to weigh them against.
  handle('gear:effects', async (names, character, days) => {
    const book = engine.book
    const list = [...new Set(stringsArg(names, 1000))]
    const spells: Record<string, EffectSpell> = {}
    for (const n of list) {
      const s = book?.named(n)
      if (s) spells[n] = { name: s.name, effects: s.effects, formula: s.formula, cap: s.cap, beneficial: s.beneficial, targetType: s.targetType }
    }
    if (!isCharacterKey(character)) return { spells, profile: null, loaded: !!book }
    const recent = await ctx.meleeHistory.recent({ ...history(character), days: intArg(days, 0, 3650, 14) }).catch((e) => {
      log.warn('Could not read the melee history:', e)
      return null
    })
    return { spells, profile: recent ? meleeProfile(recent.counts, recent) : null, loaded: !!book }
  })

  handle('stats:fromLog', async (character, days) => {
    assertCharacterKey(character)
    const where = history(character)
    const [melee, skills, inv] = await Promise.all([
      ctx.meleeHistory.recent({ ...where, days: intArg(days, 0, 3650, 14) }).catch(() => null),
      ctx.skills.view(where).catch(() => ({})),
      ctx.inventoryFiles.exported(character)
    ])
    const worn = inv?.inventory.worn ?? []
    const items = worn.length ? await ctx.inventoryFiles.lookup(worn.map((it) => it.name)) : {}
    return statsFromLog({ profile: melee ? meleeProfile(melee.counts, melee) : null, skills, worn, items })
  })

  handle('stats:caps', async (rawClasses, rawLevel) => {
    const classes = stringsArg(rawClasses, 16, 40)
    const level = intArg(rawLevel, 1, 100, 50)
    return {
      skills: await ctx.gameTables.skillCaps(classes, level),
      ac: await ctx.gameTables.acCaps(classes, level),
      factors: await ctx.gameTables.classFactors(classes, level)
    }
  })
  // The picked character's own /alternateadv list, whichever character is being played: the newest,
  // when it is played on other PCs too.
  handle('stats:readAAs', async (character) => {
    assertCharacterKey(character)
    const warn = (m: string, e: unknown) => log.warn(m, e)
    const there = (history(character).elsewhere ?? []).map(async (o) => ((await ctx.logFolders.reachable(o.folder)) ? readAasFromLog(o.logPath, { warn }) : null))
    return newestAas(await Promise.all([readAasFromLog(liveLog(character), { warn }), ...there]))
  })
  // The AAs its log and archives saw bought, for Stats › AAs.
  handle('stats:aaHistory', async (character) => {
    assertCharacterKey(character)
    return { character, view: ctx.installDir() ? await ctx.aaHistory.view(history(character)) : aaHistoryView(emptyAaTally()) }
  })
  handle('stats:readScreen', () => readStatsFromScreen(ctx.windows))
  handle('stock:readScreen', () => readMotesFromScreen(ctx.windows))

  // Tradeskills: the wiki's recipes, what the character paid for things, and the favourites.
  handle('trade:recipes', async () => {
    const file = await ctx.recipeBook.stored()
    return { file, stale: ctx.recipeBook.isStale(file), progress: ctx.recipeBook.progress }
  })
  // Crafted items' eras for the Gear page: the era tags each untagged product's ingredients need. A
  // stale recipe book is not fetched again by itself, as the item catalog is not: both wait for a
  // Refresh, their Data Sources rows saying they are due (LT-622; it once downloaded itself unasked).
  handle('trade:craftEras', async () => {
    const file = await ctx.recipeBook.stored()
    return file?.eras ? craftEras(file.recipes, file.eras) : {}
  })
  handle('trade:refresh', async () => {
    const file = await ctx.recipeBook.refresh()
    return { file, stale: ctx.recipeBook.isStale(file), progress: ctx.recipeBook.progress }
  })
  handle('trade:purchases', async (character) => {
    assertCharacterKey(character)
    if (!ctx.installDir()) return {}
    return ctx.purchases.latest(history(character))
  })
  handle('trade:favorites', () => ctx.tradeFavorites.get())
  // What the starred recipes take, by ingredient (FEAT-036): Loot marks the drops that feed one.
  handle('trade:wanted', async () => {
    const [file, saved] = await Promise.all([ctx.recipeBook.stored(), ctx.tradeFavorites.get()])
    return file ? starredIngredients(file.recipes, saved.favorites, itemKey) : {}
  })
  handle('trade:saveFavorites', (input) => ctx.tradeFavorites.set(input))

  // The pet: what it wears and which one it is, from the log (read back once a session per
  // character, then followed live), and every pet the character's classes can summon.
  handle('pet:state', async (character, classes, level) => {
    assertCharacterKey(character)
    const ids = stringsArg(classes, 16, 40)
    const lvl = intArg(level, 1, 100, 50)
    const book = engine.book
    if (!ctx.petScanned.has(character) && book) {
      ctx.petScanned.add(character)
      await ctx.petStore.scan(character, liveLog(character), (name) => petSummonName(book, name))
    }
    return { character, ...(await ctx.petStore.get(character)), spells: book ? petSpells(book, ids, lvl, book.ranksOf(rankedNamesCast(character))) : [], spellsLoaded: !!book }
  })
  handle('pet:profile', (spell, force) => {
    if (typeof spell !== 'string' || !spell.trim() || spell.length > 100) throw new Error('Not a spell.')
    return ctx.petWiki.profile(spell.trim(), force === true).then((profile) => ({ spell: spell.trim(), profile }))
  })
}
