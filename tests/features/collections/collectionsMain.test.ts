import { describe, expect, it, vi } from 'vitest'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AppContext } from '../../../src/main/context'
import type { CollectionState } from '../../../src/features/collections/core'
import { parseCollectionBooks } from '../../../src/core/collections'
import { tempDir } from '../../tempDir'

// Goals › Collections' main side against a log on disk, read as the app reads it: the Collections lines
// counted, what is in hand, the chapters' achievements, the ticks kept in collections.json, and the loot cue.

type Handler = (e: unknown, ...args: unknown[]) => unknown
const h = vi.hoisted(() => ({ dir: '', handlers: new Map<string, Handler>() }))
vi.mock('electron', () => ({ app: { getPath: () => h.dir }, ipcMain: { handle: (channel: string, fn: Handler) => void h.handlers.set(channel, fn), on: () => {} } }))

h.dir = tempDir('lt-collections-main-')
process.env['EQL_USER_DATA'] = h.dir
mkdirSync(join(h.dir, 'local'), { recursive: true })
const { CollectionsTracker } = await import('../../../src/features/collections/main')
const { LogHistory } = await import('../../../src/main/sources/logHistory')
const { rendererUrl } = await import('../../../src/main/push')
const OWN = { senderFrame: { url: rendererUrl() + 'index.html' } }

const books = parseCollectionBooks({
  books: '#\n1^EverQuest^^1^\n2^Rulers of Kunark^^2^\n',
  chapters: '#\n1^1^The Planes of Hate and Fear^1^20001001^\n5^2^Class Epic Weapons^0^20001005^\n',
  pages: '#\n2^1^Apothic Armor^0^^\n55^5^Monk^12^^\n',
  itemPages: '#\n1^0^2^0^^\n2^1^2^1^^\n3^164^55^0^^\n',
  items: "#\n0^1239^76^Apothic Crown^4^\n1^1240^72^Apothic Robe^131072^\n164^27715^^Wu's Fist of Mastery^24576^\n"
})

const logs = join(h.dir, 'game', 'Logs')
mkdirSync(logs, { recursive: true })
const line = (stamp: string, text: string) => `[Mon Dec 07 ${stamp} 2026] ${text}\r\n`
writeFileSync(join(logs, 'eqlog_Kelwyn_neriak.txt'), [line('21:00:00', "You have already finished collecting Wu's Fist of Mastery.")].join(''))

let exportedAt = 1
const inventory = {
  worn: [],
  bags: [{ location: 'General 1-Slot2', name: 'Apothic Robe', id: 1, count: 1, augs: [] }],
  bank: [],
  sharedBank: [],
  depot: [],
  keyRing: []
}
const feed = vi.fn()
const notify = vi.fn()
let lineOf: ((l: { time: number; text: string }) => boolean) | null = null
const ctx = {
  store: { dir: h.dir, settings: { get: () => ({ characters: {}, modules: {} }) } },
  characterKey: () => 'Kelwyn_neriak',
  engine: {
    use: vi.fn((f: { line: typeof lineOf }) => (lineOf = f.line)),
    pushFeed: feed,
    notify
  },
  gameTables: { get: async () => books },
  historyOf: (c: string) => ({ logPath: join(logs, `eqlog_${c}.txt`), archiveDir: join(logs, 'Archive'), stem: `eqlog_${c}` }),
  inventoryFiles: {
    exported: async () => ({ file: 'Kelwyn_neriak-Inventory.txt', modified: exportedAt, inventory }),
    lootedSinceExport: async () => ({ kept: [], merged: [] }),
    onEachExport: () => () => {}
  },
  achievementFiles: {
    exported: async () => ({
      file: 'Kelwyn_neriak-Achievements.txt',
      modified: 2,
      sections: [{ cat: 'EverQuest', name: 'Collections', ach: [{ n: 'Collections: The Planes of Hate and Fear', d: false, c: [] }] }]
    })
  }
} as unknown as AppContext

const tracker = CollectionsTracker.create({ logHistory: new LogHistory(join(h.dir, 'log-history.json'), CollectionsTracker.consumers), dir: h.dir })
tracker.register(ctx)
const call = (channel: string, ...args: unknown[]) => Promise.resolve(h.handlers.get(channel)!(OWN, ...args)) as Promise<CollectionState>

describe('the Collections page', () => {
  it('reads the log’s lines, what is in hand and the chapters’ achievements', async () => {
    const s = await call('collections:state', 'Kelwyn_neriak')
    expect(s.books.map((b) => b.title)).toEqual(['EverQuest', 'Rulers of Kunark'])
    expect(Object.keys(s.log.items)).toEqual(['wus fist of mastery'])
    expect(s.held).toEqual({ 'apothic robe': { count: 1, where: ['Bag 1, slot 2'] } })
    expect(s.achievements).toEqual({ file: 'Kelwyn_neriak-Achievements.txt', modified: 2, done: [] })
    expect(s.exported).toEqual({ file: 'Kelwyn_neriak-Inventory.txt', modified: 1 })
  })

  it('keeps a slot ticked, and goes back to the log’s word', async () => {
    let s = await call('collections:mark', 'Kelwyn_neriak', '2:0', true)
    expect(s.marks).toEqual({ '2:0': true })
    await tracker.flush()
    expect(JSON.parse(readFileSync(join(h.dir, 'collections.json'), 'utf8')).characters.Kelwyn_neriak.marks).toEqual({ '2:0': true })
    s = await call('collections:mark', 'Kelwyn_neriak', '2:0', null)
    expect(s.marks).toEqual({})
    await expect(call('collections:mark', 'Kelwyn_neriak', '2:9', true)).rejects.toThrow('No such slot')
    await expect(call('collections:mark', 'Kelwyn_neriak', 'x', true)).rejects.toThrow('No such slot')
    await expect(call('collections:mark', '..\\Kelwyn', '2:0', true)).rejects.toThrow('No such character')
  })

  it('says where a looted piece goes while a page still wants it', async () => {
    expect(lineOf!({ time: 1, text: "--You have looted an Apothic Crown from a Hate's Fury's corpse.--" })).toBe(true)
    expect(lineOf!({ time: 2, text: "--You have looted a Wu's Fist of Mastery from a monk's corpse.--" })).toBe(true)
    expect(lineOf!({ time: 3, text: 'You hit a rat for 4 points of damage.' })).toBe(false)
    await tracker.cuesSaid()
    expect(feed.mock.calls).toEqual([['loot', 'Collections: Apothic Crown goes on The Planes of Hate and Fear › Apothic Armor.']])
    expect(notify).toHaveBeenCalledTimes(1)
  })

  it('keeps the export’s Storage pieces, and one gone from a later export counts as added', async () => {
    inventory.keyRing = [{ kind: 'Equipment', name: 'Apothic Crown +3', id: 1 }] as never
    exportedAt = 5
    let s = await call('collections:state', 'Kelwyn_neriak')
    expect(s.storage['apothic crown'].copies).toEqual([{ name: 'Apothic Crown +3', inStorage: true }])
    inventory.keyRing = []
    exportedAt = 6
    s = await call('collections:state', 'Kelwyn_neriak')
    expect(s.storage['apothic crown']).toEqual({ copies: [{ name: 'Apothic Crown +3', inStorage: false }], elsewhere: 0, at: 6 })
    await tracker.flush()
    expect(JSON.parse(readFileSync(join(h.dir, 'collections.json'), 'utf8')).characters.Kelwyn_neriak.storage['apothic crown'].at).toBe(6)
  })
})
