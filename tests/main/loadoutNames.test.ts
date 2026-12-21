import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadoutNamesStore, loadoutNamesView, makeNamesSkin, refreshNamesSkins, saveLoadoutNamesTo } from '../../src/main/loadoutNames'
import { INVENTORY_FILE, NAMES_COPY_FILE } from '../../src/core/loadoutNames'
import { LOADOUT_NAMES_FILE, SKIN_BUILD_FILE } from '../../src/core/skinBuild'
import { tempDir } from '../tempDir'

// Loadout names go into a copy of a skin, `<skin>_LT`, never the skin's own folder; a skin that draws them
// itself gets them in its folder for its rebuild.

const INVENTORY = `<XML>
\t<Listbox item="IWP_LoadoutList">
\t\t<AutoStretch>true</AutoStretch>
\t\t<TopAnchorToTop>true</TopAnchorToTop>
\t\t<LeftAnchorToLeft>true</LeftAnchorToLeft>
\t\t<RightAnchorToLeft>false</RightAnchorToLeft>
\t\t<LeftAnchorOffset>8</LeftAnchorOffset>
\t\t<TopAnchorOffset>8</TopAnchorOffset>
\t\t<RightAnchorOffset>8</RightAnchorOffset>
\t\t<Columns>
\t\t\t<Width>30</Width>
\t\t\t<Heading>#</Heading>
\t\t</Columns>
\t</Listbox>
\t<Page item="IW_LoadoutPage">
\t\t<Pieces>IWP_LoadoutList</Pieces>
\t</Page>
</XML>
`

/** A game folder with the stock skin and the skins named, each with an Inventory window or not. */
function game(skins: Record<string, Record<string, string>> = {}): string {
  const dir = tempDir('lt-names-')
  for (const [skin, files] of Object.entries({ default: { [INVENTORY_FILE]: INVENTORY, 'EQUI.xml': '<XML/>' }, ...skins })) {
    mkdirSync(join(dir, 'uifiles', skin), { recursive: true })
    for (const [f, text] of Object.entries(files)) {
      mkdirSync(join(dir, 'uifiles', skin, f, '..'), { recursive: true })
      writeFileSync(join(dir, 'uifiles', skin, f), text)
    }
  }
  return dir
}

const ui = (dir: string, skin: string, f: string): string => join(dir, 'uifiles', skin, f)

describe('makeNamesSkin', () => {
  it('makes default_LT with only the patched window: the game takes the rest from default', async () => {
    const dir = game()
    expect(await makeNamesSkin(dir, 'default', { '1': 'Main' })).toEqual({ skin: 'default_LT', widened: 0 })
    expect(readFileSync(ui(dir, 'default_LT', INVENTORY_FILE), 'latin1')).toContain('<Text>Main</Text>')
    expect(existsSync(ui(dir, 'default_LT', 'EQUI.xml'))).toBe(false)
    expect(readFileSync(ui(dir, 'default', INVENTORY_FILE), 'latin1')).toBe(INVENTORY)
  })

  it("copies another skin's files, but not its Legends Tracker files, and patches the window it uses", async () => {
    const dir = game({ Mine: { 'EQUI.xml': '<mine/>', 'art/a.tga': 'tga', [SKIN_BUILD_FILE]: '{}' } })
    await makeNamesSkin(dir, 'Mine', { '2': 'Trash' })
    expect(readFileSync(ui(dir, 'Mine_LT', 'EQUI.xml'), 'utf8')).toBe('<mine/>')
    expect(readFileSync(ui(dir, 'Mine_LT', 'art/a.tga'), 'utf8')).toBe('tga')
    expect(existsSync(ui(dir, 'Mine_LT', SKIN_BUILD_FILE))).toBe(false)
    // Mine has no Inventory window of its own: the stock one, patched.
    expect(readFileSync(ui(dir, 'Mine_LT', INVENTORY_FILE), 'latin1')).toContain('<Text>Trash</Text>')
    expect(JSON.parse(readFileSync(ui(dir, 'Mine_LT', NAMES_COPY_FILE), 'utf8'))).toMatchObject({ source: 'Mine', names: { '2': 'Trash' } })
  })

  it('leaves alone a folder of that name that is not one of its copies, and makes no copy of a copy', async () => {
    const dir = game({ default_LT: { 'x.xml': 'theirs' } })
    await expect(makeNamesSkin(dir, 'default', {})).rejects.toThrow(/not Legends Tracker's/)
    expect(readFileSync(ui(dir, 'default_LT', 'x.xml'), 'utf8')).toBe('theirs')
    await expect(makeNamesSkin(dir, 'default_LT', {})).rejects.toThrow(/cannot be copied/)
  })

  it('makes a copy again once what it was made from changes, with the names it had', async () => {
    const dir = game()
    await makeNamesSkin(dir, 'default', { '1': 'Main' })
    writeFileSync(ui(dir, 'default_LT', INVENTORY_FILE), 'stale')
    await refreshNamesSkins(dir)
    expect(readFileSync(ui(dir, 'default_LT', INVENTORY_FILE), 'latin1')).toBe('stale')
    // A game patch: the stock window changes.
    writeFileSync(ui(dir, 'default', INVENTORY_FILE), INVENTORY.replace('<XML>', '<XML>\n'))
    utimesSync(ui(dir, 'default', INVENTORY_FILE), new Date(), new Date(Date.now() + 5000))
    await refreshNamesSkins(dir)
    expect(readFileSync(ui(dir, 'default_LT', INVENTORY_FILE), 'latin1')).toContain('<Text>Main</Text>')
  })
})

describe('saving and showing the names', () => {
  it('writes them to a copy, or to a skin that draws them itself, and keeps them', async () => {
    const dir = game({ Drawn: { [SKIN_BUILD_FILE]: JSON.stringify({ command: [process.execPath], loadoutNames: { rows: 6 } }) } })
    const store = loadoutNamesStore(join(tempDir('lt-names-store-'), 'loadout-names.json'))
    expect(await saveLoadoutNamesTo(dir, 'default', { '1': 'Main', '9': 'x' }, store)).toEqual({ skin: 'default', draws: false, target: 'default_LT', widened: 0 })
    expect(store.get()).toEqual({ skin: 'default', names: { '1': 'Main' } })
    expect(await saveLoadoutNamesTo(dir, 'Drawn', { '2': 'Trash' }, store)).toEqual({ skin: 'Drawn', draws: true, target: 'Drawn', widened: 0 })
    expect(JSON.parse(readFileSync(ui(dir, 'Drawn', LOADOUT_NAMES_FILE), 'utf8')).names).toEqual({ '2': 'Trash' })
    expect(existsSync(ui(dir, 'Drawn_LT', INVENTORY_FILE))).toBe(false)

    const view = await loadoutNamesView(dir, '', store)
    expect(view).toMatchObject({ names: { '2': 'Trash' }, skin: 'Drawn', playing: 'default', rows: 6 })
    // The copy is not offered as a skin of its own, but shown as default's.
    expect(view.skins).toEqual([
      { skin: 'default', draws: false, copy: 'default_LT' },
      { skin: 'Drawn', draws: true, copy: '' }
    ])
  })

  it("starts from the character's skin, and from names a skin that draws them already has", async () => {
    const dir = game({
      Drawn: {
        [SKIN_BUILD_FILE]: JSON.stringify({ command: [process.execPath], loadoutNames: { rows: 6 } }),
        [LOADOUT_NAMES_FILE]: JSON.stringify({ version: 1, names: { '1': 'Old' } })
      }
    })
    writeFileSync(join(dir, 'UI_Kelwyn_test_LO1.ini'), '[Main]\nUISkin=Drawn\n')
    const store = loadoutNamesStore(join(tempDir('lt-names-store-'), 'loadout-names.json'))
    expect(await loadoutNamesView(dir, 'Kelwyn_test', store)).toMatchObject({ skin: 'Drawn', playing: 'Drawn', names: { '1': 'Old' } })
  })
})

describe('loadoutNamesStore', () => {
  it('shows names a newer version kept and never writes over them', async () => {
    const dir = tempDir('lt-names-newer-')
    const path = join(dir, 'loadout-names.json')
    const kept = JSON.stringify({ skin: 'default', names: { '1': 'Main' }, added: 'by a newer version' })
    writeFileSync(path, kept)
    writeFileSync(join(dir, 'schema.json'), JSON.stringify({ 'loadout-names.json': 99 }))
    const store = loadoutNamesStore(path)
    expect(store.get().names).toEqual({ '1': 'Main' })
    store.set({ skin: 'default', names: { '1': 'Trash' } })
    await store.flush()
    expect(readFileSync(path, 'utf8')).toBe(kept)
  })
})
