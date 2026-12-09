import { describe, expect, it } from 'vitest'
import { bagCells, bagGrid, bagKindOf, isSkinName, parseSkinBuild, readBagSlots, sanitizeColumns, sanitizeLoadoutNames, startKey, tailOutput } from '../../src/core/skinBuild'

// A UI skin asks for a rebuild button with a file in its folder; only a well-formed one, naming a
// program by its full path, gets a button.

const file = (o: unknown) => JSON.stringify(o)
const PY = 'C:/Python314/python.exe'

describe('parseSkinBuild', () => {
  it('reads the label and the command', () => {
    expect(parseSkinBuild('MySkin', file({ label: 'Rebuild bag sizes', command: [PY, '-B', 'D:/skins/build.py', '--install'] }))).toEqual({
      skin: 'MySkin',
      label: 'Rebuild bag sizes',
      command: [PY, '-B', 'D:/skins/build.py', '--install']
    })
  })

  it('reads a file written with a byte-order mark, as PowerShell writes them', () => {
    expect(parseSkinBuild('MySkin', '﻿' + file({ command: [PY] }))?.command).toEqual([PY])
  })

  it('names the button after the skin when the file gives no label', () => {
    expect(parseSkinBuild('MySkin', file({ command: [PY] }))?.label).toBe('Rebuild MySkin')
    expect(parseSkinBuild('MySkin', file({ label: '   ', command: [PY] }))?.label).toBe('Rebuild MySkin')
  })

  it('takes a program only by its full path to an .exe', () => {
    expect(parseSkinBuild('S', file({ command: ['python.exe', 'b.py'] }))).toBeNull()
    expect(parseSkinBuild('S', file({ command: ['C:/scripts/build.cmd'] }))).toBeNull()
    expect(parseSkinBuild('S', file({ command: ['C:\\Python314\\python.exe'] }))?.command).toEqual(['C:\\Python314\\python.exe'])
  })

  it('turns away anything that is not a command list of plain strings', () => {
    for (const bad of [
      'not json',
      file(null),
      file([PY]),
      file({}),
      file({ command: [] }),
      file({ command: [PY, 3] }),
      file({ command: [PY, ''] }),
      file({ command: [PY, 'a\nb'] })
    ])
      expect(parseSkinBuild('S', bad)).toBeNull()
    expect(parseSkinBuild('S', file({ command: Array(21).fill(PY) }))).toBeNull()
  })

  it('turns away a folder name /loadskin could not take', () => {
    expect(parseSkinBuild('../up', file({ command: [PY] }))).toBeNull()
  })

  it('reads a command to run when the game starts, by the same rules as the rebuild', () => {
    const start = { label: 'Live player models', command: [PY, 'D:/models/apply.py'] }
    expect(parseSkinBuild('S', file({ command: [PY], onGameStart: start }))?.onGameStart).toEqual(start)
    expect(parseSkinBuild('S', file({ command: [PY], onGameStart: { command: [PY] } }))?.onGameStart?.label).toBe('S at game start')
    // A bad one is left out; the rebuild still stands.
    for (const bad of [{ command: ['python.exe'] }, { command: [] }, [PY], 'x']) {
      const b = parseSkinBuild('S', file({ command: [PY], onGameStart: bad }))
      expect(b?.command).toEqual([PY])
      expect(b?.onGameStart).toBeUndefined()
    }
  })
})

describe('startKey', () => {
  it('keeps a command exactly: another argument is another command', () => {
    expect(startKey([PY, 'a'])).not.toBe(startKey([PY, 'a', 'b']))
    expect(startKey([PY, 'a b'])).not.toBe(startKey([PY, 'a', 'b']))
  })
})

describe('isSkinName', () => {
  it('takes folder names and nothing that climbs out of uifiles', () => {
    expect(isSkinName('default')).toBe(true)
    expect(isSkinName('My Skin-2')).toBe(true)
    for (const bad of ['', '..', '.hidden', 'a/b', 'a\\b', 'trailing.', 'trailing ', 'x'.repeat(65), 7]) expect(isSkinName(bad)).toBe(false)
  })
})

describe('tailOutput', () => {
  it('keeps the end of long output, trimmed, with Windows line ends made plain', () => {
    expect(tailOutput('  a\r\nb  ')).toBe('a\nb')
    expect(tailOutput('x'.repeat(10) + 'END', 5)).toBe('…xxEND')
  })
})

describe('bag layout', () => {
  const spec = { defaults: { General: 13, Bank: 11, SharedBank: 6 }, slots: { General: 2, Bank: 1, SharedBank: 1 }, minSlots: 10, maxColumns: 30 }

  it("reads a skin's bag layout from its file, and leaves it out when it is not whole", () => {
    expect(parseSkinBuild('S', file({ command: [PY], bagLayout: spec }))?.bagLayout).toEqual(spec)
    expect(parseSkinBuild('S', file({ command: [PY], bagLayout: { defaults: { General: 13 } } }))?.bagLayout).toBeUndefined()
    // Slot counts the file leaves out are what the export lists.
    expect(parseSkinBuild('S', file({ command: [PY], bagLayout: { defaults: spec.defaults } }))?.bagLayout?.slots).toEqual({ General: 12, Bank: 24, SharedBank: 6 })
  })

  it('lays a bag out: its own slot, then its contents beside it, every line starting under the first', () => {
    // A 24-slot bag, 13 to a line: the bag's slot and two lines of 12.
    expect(bagGrid(bagCells(24, spec), 13)).toEqual({ lines: 2, across: 13 })
    // A 40-slot crate, 14 to a line: 13 + 13 + 13 + 1.
    expect(bagGrid(bagCells(40, spec), 14)).toEqual({ lines: 4, across: 14 })
    expect(bagGrid(bagCells(40, spec), 11)).toEqual({ lines: 4, across: 11 })
    // An 8-slot bag keeps room for 10: one line of 11.
    expect(bagGrid(bagCells(8, spec), 11)).toEqual({ lines: 1, across: 11 })
    expect(bagGrid(bagCells(0, spec), 6)).toEqual({ lines: 2, across: 6 })
    // Fewer than two to a line leaves no room for contents: two it is.
    expect(bagGrid(bagCells(10, spec), 1)).toEqual({ lines: 10, across: 2 })
  })

  it('keeps only bag slots the export names and numbers the skin can draw', () => {
    expect(sanitizeColumns({ 'General 1': 12, Bank3: 0, SharedBank2: 31, Primary: 5, 'General 2': 2.5, Bank4: 8 }, spec)).toEqual({ 'General 1': 12, Bank4: 8 })
    expect(sanitizeColumns(null, spec)).toEqual({})
    expect(bagKindOf('General 12')).toBe('General')
    expect(bagKindOf('Bank16')).toBe('Bank')
    expect(bagKindOf('General 1-Slot3')).toBeNull()
  })

  it('reads the bag slots the skin draws from the export, empty ones included', () => {
    const text = [
      'Location\tName\tID\tCount\tSlots',
      'General 1\tSpacious Rucksack\t1\t1\t24',
      'General 1-Slot1\tRation\t2\t20\t0',
      'General 2\tEmpty\t0\t0\t0',
      'Bank1\tLight Burlap Sack\t3\t1\t8',
      'Bank2\tBronze Sword\t4\t1\t0'
    ].join('\r\n')
    expect(readBagSlots(text, spec)).toEqual([
      { location: 'General 1', kind: 'General', name: 'Spacious Rucksack', slots: 24 },
      { location: 'General 2', kind: 'General', name: '', slots: 0 },
      { location: 'Bank1', kind: 'Bank', name: 'Light Burlap Sack', slots: 8 },
      { location: 'SharedBank1', kind: 'SharedBank', name: '', slots: 0 }
    ])
  })
})

describe('loadout names', () => {
  it("reads which rows a skin labels, and leaves it out when the file's numbers are not whole", () => {
    expect(parseSkinBuild('S', file({ command: [PY], loadoutNames: { rows: 6, maxLength: 28 } }))?.loadoutNames).toEqual({ rows: 6, maxLength: 28 })
    expect(parseSkinBuild('S', file({ command: [PY], loadoutNames: { rows: 6 } }))?.loadoutNames).toEqual({ rows: 6, maxLength: 28 })
    expect(parseSkinBuild('S', file({ command: [PY], loadoutNames: { rows: 0 } }))?.loadoutNames).toBeUndefined()
    expect(parseSkinBuild('S', file({ command: [PY] }))?.loadoutNames).toBeUndefined()
    expect(parseSkinBuild('S', file({ command: [PY], storageMarks: { version: 1 } }))?.storageMarks).toBe(true)
    expect(parseSkinBuild('S', file({ command: [PY], storageMarks: { version: 2 } }))?.storageMarks).toBeUndefined()
    expect(parseSkinBuild('S', file({ command: [PY] }))?.storageMarks).toBeUndefined()
  })

  it('keeps names for rows the skin has, as plain text cut to its length, and drops blank ones', () => {
    const spec = { rows: 3, maxLength: 8 }
    expect(sanitizeLoadoutNames({ '1': '  Slayer ', '2': '   ', '3': 'Reincarnation', '4': 'Too far', '01': 'x', a: 'x', '0': 'x' }, spec)).toEqual({
      '1': 'Slayer',
      '3': 'Reincarn'
    })
    expect(sanitizeLoadoutNames({ '1': 'Main\ngroup', '2': 7 }, spec)).toEqual({ '1': 'Maingrou' })
    expect(sanitizeLoadoutNames(['x'], spec)).toEqual({})
  })
})
