import { describe, expect, it } from 'vitest'
import { cleanLoadoutNames, isNamesSource, namesSkinOf, patchInventoryWindow } from '../../src/core/loadoutNames'

// A cut-down Inventory window as the stock skins write it: the window, its tab box stopping short of a
// right-hand column, a piece in that column placed from the left and one anchored to the right, and the
// Loadouts page with its list.
const window = (opts: { width?: number; tabsRight?: number } = {}): string => `<?xml version="1.0" encoding="us-ascii"?>
<XML ID="EQInterfaceDefinitionLanguage">
\t<Listbox item="IWP_LoadoutList">
\t\t<ScreenID>IWP_LoadoutList</ScreenID>
\t\t<AutoStretch>true</AutoStretch>
\t\t<TopAnchorToTop>true</TopAnchorToTop>
\t\t<BottomAnchorToTop>true</BottomAnchorToTop>
\t\t<LeftAnchorToLeft>true</LeftAnchorToLeft>
\t\t<RightAnchorToLeft>false</RightAnchorToLeft>
\t\t<LeftAnchorOffset>8</LeftAnchorOffset>
<!-- \t\t<TopAnchorOffset>210</TopAnchorOffset> -->
\t\t<TopAnchorOffset>8</TopAnchorOffset>
\t\t<RightAnchorOffset>8</RightAnchorOffset>
\t\t<BottomAnchorOffset>124</BottomAnchorOffset>
\t\t<Columns>
\t\t\t<Width>30</Width>
\t\t\t<Heading>#</Heading>
\t\t</Columns>
\t\t<Columns>
\t\t\t<Width>150</Width>
\t\t\t<Heading>Secondary Classes</Heading>
\t\t</Columns>
\t</Listbox>
\t<Page item="IW_LoadoutPage">
\t\t<Pieces>IWP_LoadoutList</Pieces>
\t\t<Pieces>IWP_SwapLoadout</Pieces>
\t</Page>
\t<TabBox item="IW_Subwindows">
\t\t<AutoStretch>true</AutoStretch>
\t\t<LeftAnchorToLeft>true</LeftAnchorToLeft>
\t\t<RightAnchorToLeft>false</RightAnchorToLeft>
\t\t<LeftAnchorOffset>0</LeftAnchorOffset>
\t\t<RightAnchorOffset>${opts.tabsRight ?? 115}</RightAnchorOffset>
\t</TabBox>
\t<TileLayoutBox item="IW_Slots">
\t\t<Location>
\t\t\t<X>395</X>
\t\t\t<Y>133</Y>
\t\t</Location>
\t</TileLayoutBox>
\t<Button item="IW_Money0">
\t\t<AutoStretch>true</AutoStretch>
\t\t<LeftAnchorToLeft>true</LeftAnchorToLeft>
\t\t<RightAnchorToLeft>true</RightAnchorToLeft>
\t\t<LeftAnchorOffset>2</LeftAnchorOffset>
\t\t<RightAnchorOffset>96</RightAnchorOffset>
\t</Button>
\t<Button item="IW_Done">
\t\t<AutoStretch>true</AutoStretch>
\t\t<LeftAnchorToLeft>true</LeftAnchorToLeft>
\t\t<RightAnchorToLeft>true</RightAnchorToLeft>
\t\t<LeftAnchorOffset>400</LeftAnchorOffset>
\t\t<RightAnchorOffset>480</RightAnchorOffset>
\t</Button>
\t<Screen item="InventoryWindow">
\t\t<Size>
\t\t\t<CX>${opts.width ?? 504}</CX>
\t\t\t<CY>495</CY>
\t\t</Size>
\t\t<Pieces>IW_Subwindows</Pieces>
\t\t<Pieces>TileLayoutBox:IW_Slots</Pieces>
\t\t<Pieces>IW_Money0</Pieces>
\t\t<Pieces>IW_Done</Pieces>
\t</Screen>
</XML>
`

const tag = (text: string, item: string, t: string): string | undefined => new RegExp(`item="${item}">[\\s\\S]*?<${t}>\\s*([^<]*?)\\s*</${t}>`).exec(text)?.[1]

describe('patchInventoryWindow', () => {
  it('gives the list room for its widest entries and a Use column, and labels each named row', () => {
    const r = patchInventoryWindow(window({ width: 900 }), { '1': 'Pet Kills', '3': 'Trash & co' })
    if (r.problem !== undefined) throw new Error(r.problem)
    expect(r.widened).toBe(0)
    expect([...r.text.matchAll(/<Heading>([^<]*)<\/Heading>/g)].map((m) => m[1])).toEqual(['#', 'Race', 'Primary Class', 'Secondary Classes', 'Use'])
    expect([...r.text.matchAll(/<Width>(\d+)<\/Width>/g)].map((m) => Number(m[1])).slice(0, 4)).toEqual([20, 76, 92, 174])
    // Right of the four columns, a row apart, from the list's top (the commented-out offset ignored).
    expect(tag(r.text, 'LT_IWP_LoadoutName1', 'LeftAnchorOffset')).toBe(String(8 + 2 + 362 + 2))
    expect(tag(r.text, 'LT_IWP_LoadoutName1', 'TopAnchorOffset')).toBe('31')
    expect(tag(r.text, 'LT_IWP_LoadoutName3', 'TopAnchorOffset')).toBe('61')
    expect(tag(r.text, 'LT_IWP_LoadoutName3', 'Text')).toBe('Trash &amp; co')
    expect(r.text).not.toContain('LT_IWP_LoadoutName2')
    // Listed on the list's page after it, so drawn over it; defined ahead of it, on lines of their own.
    expect(r.text).toMatch(/<Pieces>IWP_LoadoutList<\/Pieces>\n\t\t<Pieces>LT_IWP_LoadoutName1<\/Pieces>\n\t\t<Pieces>LT_IWP_LoadoutName3<\/Pieces>\n/)
    expect(r.text).toMatch(/<\/Label>\n\t<Listbox item="IWP_LoadoutList">/)
  })

  it('widens a window too narrow for them, moving what sits right of the tab box with its edge', () => {
    const r = patchInventoryWindow(window(), { '1': 'Main' })
    if (r.problem !== undefined) throw new Error(r.problem)
    // 504 - 115 - 11 - 8 - 8 - 4 = 358 inside the list; 362 + 110 + 12 = 484 needed.
    expect(r.widened).toBe(130)
    expect(tag(r.text, 'InventoryWindow', 'CX')).toBe('634')
    expect(tag(r.text, 'IW_Slots', 'X')).toBe('525')
    expect(tag(r.text, 'IW_Done', 'LeftAnchorOffset')).toBe('530')
    expect(tag(r.text, 'IW_Done', 'RightAnchorOffset')).toBe('610')
    // The tab box stretches with the window and the money stays where it was.
    expect(tag(r.text, 'IW_Subwindows', 'RightAnchorOffset')).toBe('115')
    expect(tag(r.text, 'IW_Money0', 'LeftAnchorOffset')).toBe('2')
  })

  it('turns away a window without the list, or one already patched', () => {
    expect(patchInventoryWindow('<XML></XML>', {}).problem).toMatch(/no loadout list/)
    const once = patchInventoryWindow(window({ width: 900 }), { '1': 'Main' })
    expect(patchInventoryWindow(once.text!, { '1': 'Main' }).problem).toMatch(/already/)
  })

  it('keeps names to plain ASCII the window file can hold', () => {
    const r = patchInventoryWindow(window({ width: 900 }), { '1': 'Pêt <Kills>' })
    expect(tag(r.text!, 'LT_IWP_LoadoutName1', 'Text')).toBe('P?t &lt;Kills&gt;')
  })
})

describe('loadout names', () => {
  it('keeps names for the rows labelled, as plain text cut to length, blank ones left out', () => {
    expect(cleanLoadoutNames({ '1': '  Pet Kills ', '2': ' ', '6': 'Reincarnation trio xx', '7': 'x', '01': 'x', a: 'x', '3': 5 })).toEqual({
      '1': 'Pet Kills',
      '6': 'Reincarnation trio'
    })
    expect(cleanLoadoutNames({ '1': 'Main\ngroup' })).toEqual({ '1': 'Maingroup' })
    expect(cleanLoadoutNames(null)).toEqual({})
  })

  it('names a copy after its skin, and makes no copy of a copy', () => {
    expect(namesSkinOf('default')).toBe('default_LT')
    expect(isNamesSource('default')).toBe(true)
    expect(isNamesSource('default_LT')).toBe(false)
    expect(isNamesSource('../x')).toBe(false)
  })
})
