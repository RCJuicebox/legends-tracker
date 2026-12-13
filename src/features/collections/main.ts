import { join } from 'node:path'
import { isCharacterKey } from '../../core/validate'
import { itemKey } from '../../core/inventory'
import { parseLootLine } from '../../core/loot'
import { SELF } from '../../core/combatLines'
import { COLLECTION_BOOKS } from '../../core/collections'
import type { LogLine } from '../../core/logLine'
import type { Inventory } from '../../shared/character'
import { handle } from '../../main/ipc/handle'
import { JsonFile, readJsonFile } from '../../main/storeCore'
import { everyStretch, type HistoryConsumer, type LogHistory } from '../../main/sources/logHistory'
import { newerBuildWrote } from '../../main/schema'
import { log } from '../../main/log'
import type { AppContext } from '../../main/context'
import { modulesOn, type AppFeature, type FeatureDeps } from '../../main/appFeature'
import {
  collectionKeys,
  collectionViews,
  emptyCollectionCharacter,
  emptyCollectionTally,
  heldInExport,
  isCollectionLevel,
  isPieceKey,
  joinCollectionTallies,
  lootCue,
  noteStorage,
  readCollectionLine,
  sanitizeCollectionCharacter,
  withLooted,
  type CollectionCharacter,
  type CollectionState,
  type CollectionTally
} from './core'

// Goals › Collections' side of the app (an optional module): the Collections lines counted over each
// character's logs (a LogHistory consumer), the books read from the game's Resources folder, what is in
// hand from the inventory export and the loot since it, the chapters' achievements from the achievements
// export, and what the player keeps per character in collections.json: the slots ticked collected, or
// not, by hand, the +N set by hand, and the pieces each export had in Storage (kept as each new export is
// read, so a piece that leaves Storage still counts as added). While it is on, looting a piece a page still wants is said on the Live page's feed and
// the alert overlay.

const collectionConsumer: HistoryConsumer<CollectionTally> = {
  // 2: the pieces looted straight into the collections (the 2026-12-08 patch).
  version: 2,
  empty: emptyCollectionTally,
  reader: () => readCollectionLine
}

const COLLECTION_KEY = 'collections'

/** The cue's colour on the alert overlay, and how long it shows. */
const CUE_COLOR = '#9fd8f5'
const CUE_SEC = 8

type CollectionsFile = { characters: Record<string, CollectionCharacter> }

export class CollectionsTracker implements AppFeature {
  readonly id = 'collections'
  readonly modules = ['collections'] as const
  static readonly consumers: Readonly<Record<string, HistoryConsumer<unknown>>> = { [COLLECTION_KEY]: collectionConsumer }
  private readonly file: JsonFile<CollectionsFile>
  /** The loot cues in hand, one after another as their lines came. */
  private cued: Promise<void> = Promise.resolve()

  /** Built as every feature module is (src/features/main.ts). */
  static create(d: FeatureDeps): CollectionsTracker {
    return new CollectionsTracker(d.logHistory, d.dir)
  }

  constructor(
    private readonly history: LogHistory,
    dir: string
  ) {
    const path = join(dir, 'collections.json')
    const read = readJsonFile(path)
    const v = (read.state === 'ok' && read.value && typeof read.value === 'object' ? read.value : {}) as { characters?: unknown }
    const characters: Record<string, CollectionCharacter> = {}
    if (v.characters && typeof v.characters === 'object') for (const [k, c] of Object.entries(v.characters)) if (isCharacterKey(k)) characters[k] = sanitizeCollectionCharacter(c)
    this.file = new JsonFile<CollectionsFile>(path, { characters }, { delayMs: 1000, backup: true })
    if (read.state === 'unreadable') this.file.freeze('could not be read at start')
    if (newerBuildWrote(path)) this.file.freeze('written by a newer version')
  }

  flush(): Promise<void> {
    return this.file.flush()
  }

  private kept(character: string): CollectionCharacter {
    return this.file.get().characters[character] ?? emptyCollectionCharacter()
  }

  register(ctx: AppContext): void {
    const check = (character: unknown): string => {
      if (!isCharacterKey(character)) throw new Error('No such character.')
      return character
    }
    handle('collections:state', async (character) => this.state(ctx, check(character)))
    // A slot ticked collected, or not, by hand; null goes back to what the log and the exports say.
    handle('collections:mark', async (character, key, on) => {
      const c = check(character)
      if (!(await this.isSlot(ctx, key))) throw new Error('No such slot.')
      if (on !== null && typeof on !== 'boolean') throw new Error('Collected, not collected, or null.')
      const kept = this.kept(c)
      const { [key]: _, ...marks } = kept.marks
      this.file.set({ characters: { ...this.file.get().characters, [c]: { ...kept, marks: on === null ? marks : { ...marks, [key]: on } } } })
      return this.state(ctx, c)
    })
    // The +N of the copy in a slot, set by hand (a piece added before the log saw it); null goes back to the log's, or +0.
    handle('collections:level', async (character, key, plus) => {
      const c = check(character)
      if (!(await this.isSlot(ctx, key))) throw new Error('No such slot.')
      if (plus !== null && !isCollectionLevel(plus)) throw new Error('A +N from 0 to 11, or null.')
      const kept = this.kept(c)
      const { [key as string]: _, ...levels } = kept.levels
      this.file.set({ characters: { ...this.file.get().characters, [c]: { ...kept, levels: plus === null ? levels : { ...levels, [key as string]: { plus, at: Date.now() } } } } })
      return this.state(ctx, c)
    })
    ctx.engine.use({ id: 'collections', line: (line) => this.line(ctx, line) }, () => modulesOn(ctx, 'collections'))
    // Every new export's Storage pieces kept, the page open or not: the next export may no longer have them.
    ctx.inventoryFiles.onEachExport((character, inv, modified) => {
      if (!modulesOn(ctx, 'collections') || !isCharacterKey(character)) return
      void ctx.gameTables
        .get(COLLECTION_BOOKS)
        .then((books) => this.noteExport(character, inv, modified, collectionKeys(books)))
        .catch((err: unknown) => log.warn('Collections: could not keep the Storage pieces:', err))
    })
  }

  /** The Storage pieces kept for a character, brought up to an export. */
  private noteExport(character: string, inv: Inventory, modified: number, wanted: ReadonlySet<string>): void {
    const kept = this.kept(character)
    const storage = noteStorage(kept.storage, inv, wanted, modified)
    if (storage) this.file.set({ characters: { ...this.file.get().characters, [character]: { ...kept, storage } } })
  }

  /** Whether a key is a slot of the game's books. */
  private async isSlot(ctx: AppContext, key: unknown): Promise<boolean> {
    if (!isPieceKey(key)) return false
    const books = await ctx.gameTables.get(COLLECTION_BOOKS)
    return books.some((b) => b.chapters.some((ch) => ch.pages.some((p) => p.pieces.some((x) => `${p.id}:${x.slot}` === key))))
  }

  /** A piece looted that a page still wants is said, for the character being played. */
  private line(ctx: AppContext, line: LogLine): boolean {
    const text = line.text
    if (!text.startsWith('--You have looted ') && !text.startsWith('You looted ')) return false
    const e = parseLootLine(text)
    // Sold as it dropped, looted into a merge or straight into the collections: never held as itself.
    if (e?.kind !== 'loot' || e.looter !== SELF || e.outcome === 'sold' || e.outcome === 'merged' || e.outcome === 'collection') return false
    const character = ctx.characterKey()
    if (!isCharacterKey(character)) return false
    this.cued = this.cued
      .then(async () => {
        const books = await ctx.gameTables.get(COLLECTION_BOOKS)
        if (!collectionKeys(books).has(itemKey(e.item))) return
        const s = await this.state(ctx, character)
        // The state may count this copy already (looted since the export): one less was in hand before it.
        const held = s.held[itemKey(e.item)]?.count ?? 0
        const before = { ...s, held: { ...s.held, [itemKey(e.item)]: { count: Math.max(0, held - e.count), where: [] } } }
        const cue = lootCue(collectionViews(before), e.item, Math.max(0, held - e.count))
        if (!cue) return
        ctx.engine.pushFeed('loot', cue)
        ctx.engine.notify([{ kind: 'text', text: cue, color: CUE_COLOR, durationSec: CUE_SEC }])
      })
      .catch((err: unknown) => log.warn('Collections: the loot cue failed:', err))
    return true
  }

  /**
   * Waits for the loot cues in hand (the tests).
   * @public
   */
  cuesSaid(): Promise<void> {
    return this.cued
  }

  private async state(ctx: AppContext, character: string): Promise<CollectionState> {
    const [books, stretches, inv, looted, ach] = await Promise.all([
      ctx.gameTables.get(COLLECTION_BOOKS),
      this.history.get<CollectionTally>(COLLECTION_KEY, ctx.historyOf(character)),
      ctx.inventoryFiles.exported(character),
      ctx.inventoryFiles.lootedSinceExport(character).catch(() => undefined),
      ctx.achievementFiles.exported(character).catch(() => null)
    ])
    const wanted = collectionKeys(books)
    if (inv) this.noteExport(character, inv.inventory, inv.modified, wanted)
    const held = inv ? withLooted(heldInExport(inv.inventory, wanted), looted?.kept ?? [], wanted) : {}
    const done = ach ? ach.sections.flatMap((sec) => sec.ach.filter((a) => a.d && a.n.startsWith('Collections: ')).map((a) => a.n)) : null
    return {
      character,
      books,
      marks: this.kept(character).marks,
      levels: this.kept(character).levels,
      storage: this.kept(character).storage,
      log: joinCollectionTallies(everyStretch(stretches)),
      held,
      exported: inv ? { file: inv.file, modified: inv.modified } : null,
      achievements: ach && done ? { file: ach.file, modified: ach.modified, done } : null
    }
  }
}
