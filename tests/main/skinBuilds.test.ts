import { describe, expect, it } from 'vitest'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  listSkinBuilds,
  listSkins,
  readBagLayout,
  readLoadoutNames,
  readSkinGroupHealth,
  runGameStart,
  runSkinBuild,
  saveBagLayout,
  saveLoadoutNames
} from '../../src/main/skinBuilds'
import { BAG_LAYOUT_FILE, LOADOUT_NAMES_FILE, SKIN_BUILD_FILE, startKey } from '../../src/core/skinBuild'
import { tempDir } from '../tempDir'

// Skins in the game's uifiles folder that ask for a rebuild button, and running one: the command
// comes from the skin's own file, and the character goes to it as EQL_CHARACTER.

function gameFolder(skins: Record<string, unknown>): string {
  const dir = tempDir('lt-skins-')
  for (const [skin, build] of Object.entries(skins)) {
    mkdirSync(join(dir, 'uifiles', skin), { recursive: true })
    if (build !== undefined) writeFileSync(join(dir, 'uifiles', skin, SKIN_BUILD_FILE), typeof build === 'string' ? build : JSON.stringify(build))
  }
  return dir
}

// The test runner's own node.exe stands in for a script's interpreter.
const node = process.execPath

describe('listSkinBuilds', () => {
  it('lists only the skins whose folder asks for a button', async () => {
    const dir = gameFolder({ default: undefined, Mine: { label: 'Rebuild bags', command: [node, '-e', '1'] }, Broken: 'not json' })
    expect(await listSkinBuilds(dir)).toEqual([{ skin: 'Mine', label: 'Rebuild bags', command: [node, '-e', '1'] }])
  })

  it('finds nothing without a game folder or a uifiles folder', async () => {
    expect(await listSkinBuilds('')).toEqual([])
    expect(await listSkinBuilds(tempDir('lt-skins-'))).toEqual([])
  })
})

/** Commands agreed to, as main keeps them; `every` agrees to all of them already. */
const agreed = (every = false) => {
  const set = new Set<string>()
  return { has: (c: string) => every || set.has(c), add: (c: string) => void set.add(c), set }
}

describe('runSkinBuild', () => {
  it("runs the skin's command and hands it the character", async () => {
    const dir = gameFolder({ Mine: { command: [node, '-e', 'console.log("built for " + process.env.EQL_CHARACTER)'] } })
    expect(await runSkinBuild(dir, 'Mine', 'Kelwyn_test', agreed(true))).toEqual({ skin: 'Mine', ok: true, output: 'built for Kelwyn_test' })
  })

  it('runs a command the first time only once the player has seen it and agreed (LT-442)', async () => {
    const command = [node, '-e', 'console.log("ran")']
    const dir = gameFolder({ Mine: { command } })
    const ok = agreed()
    expect(await runSkinBuild(dir, 'Mine', '', ok)).toEqual({ skin: 'Mine', ok: false, output: '', confirm: command })
    expect(await runSkinBuild(dir, 'Mine', '', ok, true)).toMatchObject({ ok: true, output: 'ran' })
    // Agreed once: the same command runs without asking again.
    expect(await runSkinBuild(dir, 'Mine', '', ok)).toMatchObject({ ok: true })
    expect([...ok.set]).toEqual([JSON.stringify(command)])
  })

  it("runs the command in the skin's own folder, where its script is (LT-608)", async () => {
    const dir = gameFolder({ Mine: { command: [node, '-e', 'console.log(require("path").basename(process.cwd()))'] } })
    expect(await runSkinBuild(dir, 'Mine', '', agreed(true))).toMatchObject({ ok: true, output: 'Mine' })
  })

  it('says what went wrong when the command fails', async () => {
    const dir = gameFolder({ Mine: { command: [node, '-e', 'console.error("no export"); process.exit(2)'] } })
    const r = await runSkinBuild(dir, 'Mine', '', agreed(true))
    expect(r.ok).toBe(false)
    expect(r.output).toBe('no export')
  })

  it('runs nothing for a skin that does not ask, or a name that is not a skin', async () => {
    const dir = gameFolder({ Plain: undefined })
    expect((await runSkinBuild(dir, 'Plain', '', agreed(true))).ok).toBe(false)
    expect((await runSkinBuild(dir, '../Plain', '', agreed(true))).ok).toBe(false)
  })
})

describe('bag layout files', () => {
  const bagLayout = { defaults: { General: 13, Bank: 11, SharedBank: 6 }, slots: { General: 1, Bank: 0, SharedBank: 0 }, minSlots: 10, maxColumns: 30 }

  it("keeps the layout in the skin's folder and reads it back with the export's bags", async () => {
    const dir = gameFolder({ Mine: { command: [node], bagLayout } })
    const exp = join(dir, 'Kelwyn_test-Inventory.txt')
    writeFileSync(exp, 'Location\tName\tID\tCount\tSlots\nGeneral 1\tSpacious Rucksack\t1\t1\t24\n')
    expect(await saveBagLayout(dir, 'Mine', { 'General 1': 12, Primary: 3 })).toEqual({ 'General 1': 12 })
    expect(JSON.parse(readFileSync(join(dir, 'uifiles', 'Mine', BAG_LAYOUT_FILE), 'utf8'))).toEqual({ version: 1, columns: { 'General 1': 12 } })
    const view = await readBagLayout(dir, 'Mine', exp)
    expect(view).toMatchObject({ skin: 'Mine', columns: { 'General 1': 12 }, bags: [{ location: 'General 1', name: 'Spacious Rucksack', slots: 24 }], error: '' })
    expect(view?.exportedAt).toBeGreaterThan(0)
  })

  it('says when there is no export, and keeps nothing for a skin without a layout', async () => {
    const dir = gameFolder({ Mine: { command: [node], bagLayout }, Plain: { command: [node] } })
    expect((await readBagLayout(dir, 'Mine', join(dir, 'none.txt')))?.error).toBe('missing')
    expect((await readBagLayout(dir, 'Mine', ''))?.error).toBe('No character chosen.')
    expect(await readBagLayout(dir, 'Plain', '')).toBeNull()
    await expect(saveBagLayout(dir, 'Plain', {})).rejects.toThrow(/does not keep a bag layout/)
  })
})

describe('loadout names files', () => {
  const loadoutNames = { rows: 6, maxLength: 28 }

  it("keeps the names in the skin's folder and reads them back", async () => {
    const dir = gameFolder({ Mine: { command: [node], loadoutNames } })
    expect(await readLoadoutNames(dir, 'Mine')).toEqual({})
    expect(await saveLoadoutNames(dir, 'Mine', { '1': 'Slayer / pet AFK', '2': '', '9': 'gone' })).toEqual({ '1': 'Slayer / pet AFK' })
    expect(JSON.parse(readFileSync(join(dir, 'uifiles', 'Mine', LOADOUT_NAMES_FILE), 'utf8'))).toEqual({ version: 1, names: { '1': 'Slayer / pet AFK' } })
    expect(await readLoadoutNames(dir, 'Mine')).toEqual({ '1': 'Slayer / pet AFK' })
  })

  it('keeps nothing for a skin that draws no names', async () => {
    const dir = gameFolder({ Plain: { command: [node] } })
    expect(await readLoadoutNames(dir, 'Plain')).toEqual({})
    await expect(saveLoadoutNames(dir, 'Plain', { '1': 'x' })).rejects.toThrow(/does not draw loadout names/)
  })
})

describe('group health profiles (FEAT-040)', () => {
  it("lists every skin, saying which one's file has a groupHealth section, with or without a command", async () => {
    const dir = gameFolder({
      default: undefined,
      JuiceboxUI: { label: 'Rebuild bags', command: [node, '-e', '1'] },
      Arcane: { groupHealth: { hpInner: 12 } },
      Broken: 'not json'
    })
    expect(await listSkins(dir)).toEqual([
      { skin: 'Arcane', profile: true },
      { skin: 'Broken', profile: false },
      { skin: 'default', profile: false },
      { skin: 'JuiceboxUI', profile: false }
    ])
    expect((await readSkinGroupHealth(dir, 'Arcane'))?.hpInner).toBe(12)
    expect(await readSkinGroupHealth(dir, 'JuiceboxUI')).toBeNull()
    expect(await readSkinGroupHealth(dir, 'default')).toBeNull()
    expect(await readSkinGroupHealth(dir, '../x')).toBeNull()
    expect(await readSkinGroupHealth('', 'Arcane')).toBeNull()
    expect(await listSkins('')).toEqual([])
    expect(await listSkins(tempDir('lt-skins-'))).toEqual([])
  })
})

describe('runGameStart', () => {
  const writes = (what: string) => [node, '-e', `require("fs").writeFileSync("started.txt", "${what} " + process.env.EQL_CHARACTER); console.log("done")`]

  it("runs a skin's game-start command only once switched on, in its folder, for the character played", async () => {
    const start = writes('models')
    const dir = gameFolder({ Mine: { command: [node, '-e', '1'], onGameStart: { label: 'Models', command: start } }, Other: { command: [node, '-e', '1'] } })
    expect(await runGameStart(dir, 'Kelwyn_test', [])).toEqual([])
    const [run] = await runGameStart(dir, 'Kelwyn_test', [startKey(start)])
    expect(run).toMatchObject({ ok: true, output: 'done' })
    expect(readFileSync(join(dir, 'uifiles', 'Mine', 'started.txt'), 'utf8')).toBe('models Kelwyn_test')
    // How it went shows with the skin, for Settings › Game UI.
    expect((await listSkinBuilds(dir)).find((b) => b.skin === 'Mine')?.lastStart).toMatchObject({ ok: true, output: 'done' })
  })

  it('runs nothing when the file now names another command than the one switched on', async () => {
    const dir = gameFolder({ Mine: { command: [node, '-e', '1'], onGameStart: { command: writes('changed') } } })
    expect(await runGameStart(dir, '', [startKey(writes('agreed'))])).toEqual([])
  })

  it('says when the command fails', async () => {
    const start = [node, '-e', 'console.error("no luck"); process.exit(3)']
    const dir = gameFolder({ Mine: { command: [node, '-e', '1'], onGameStart: { command: start } } })
    expect((await runGameStart(dir, '', [startKey(start)]))[0]).toMatchObject({ ok: false, output: 'no luck' })
  })
})
