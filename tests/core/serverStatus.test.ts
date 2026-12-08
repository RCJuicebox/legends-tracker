import { describe, expect, it } from 'vitest'
import { cameUp, parseServerStatus, serverNames, serverOfCharacter, serverUpTexts, stateOf, watchedServers, type ServerRow } from '../../src/core/serverStatus'

// Daybreak's status feed, as it answered on a patch day (2026-12-08): every live server locked, Test up.

const feed = (states: Record<string, string>) => ({
  game_server_status_list: Object.entries(states).map(([name, state]) => ({
    name,
    region_name: name === 'Erudin' || name === 'Paineel' ? 'EU English' : 'US English',
    last_reported_state: state,
    last_reported_time: '1796742000'
  })),
  returned: Object.keys(states).length
})

const LOCKED = { Freeport: 'locked', Erudin: 'locked', Neriak: 'locked', Halas: 'locked', Test: 'low' }

const rows = (states: Record<string, string>): ServerRow[] => parseServerStatus(feed(states))!

describe('the status feed', () => {
  it('reads each server, live ones by name and Test last', () => {
    const r = rows(LOCKED)
    expect(r.map((x) => x.name)).toEqual(['Erudin', 'Freeport', 'Halas', 'Neriak', 'Test'])
    expect(r[0]).toEqual({ name: 'Erudin', region: 'EU English', state: 'locked', word: 'locked', reportedAt: 1796742000_000, test: false })
    expect(r[4]).toMatchObject({ state: 'up', word: 'low', test: true })
  })

  it('takes a population for up, and a word it does not know for unknown', () => {
    expect(['low', 'medium', 'high', 'High'].map(stateOf)).toEqual(['up', 'up', 'up', 'up'])
    expect(stateOf('down')).toBe('down')
    expect(stateOf('locked')).toBe('locked')
    expect(stateOf('maintenance')).toBe('unknown')
  })

  it('is null for what is not the feed', () => {
    expect(parseServerStatus({ error: 'Service Unavailable' })).toBeNull()
    expect(parseServerStatus('<html>')).toBeNull()
    expect(parseServerStatus(null)).toBeNull()
  })
})

describe('the servers watched', () => {
  const r = rows(LOCKED)
  it('is the character’s server by default', () => {
    expect(serverOfCharacter('Tester_neriak')).toBe('neriak')
    expect(watchedServers(r, '', 'Tester_neriak')).toEqual(['Neriak'])
  })
  it('is every live server without a character, with "any", or for a server the feed lacks', () => {
    const live = ['Erudin', 'Freeport', 'Halas', 'Neriak']
    expect(watchedServers(r, '', '')).toEqual(live)
    expect(watchedServers(r, 'any', 'Tester_neriak')).toEqual(live)
    expect(watchedServers(r, '', 'Tester_oggok')).toEqual(live)
  })
  it('is the one named, Test included', () => {
    expect(watchedServers(r, 'halas', 'Tester_neriak')).toEqual(['Halas'])
    expect(watchedServers(r, 'Test', '')).toEqual(['Test'])
  })
})

describe('coming up', () => {
  it('is a watched server locked or down before and up now', () => {
    const after = rows({ ...LOCKED, Neriak: 'low', Halas: 'medium', Freeport: 'down' })
    expect(cameUp(rows(LOCKED), after, ['Neriak'])).toEqual(['Neriak'])
    expect(cameUp(rows(LOCKED), after, ['Erudin', 'Freeport', 'Halas', 'Neriak'])).toEqual(['Halas', 'Neriak'])
    expect(cameUp(rows({ ...LOCKED, Neriak: 'down' }), after, ['Neriak'])).toEqual(['Neriak'])
  })
  it('is never a server already up when the app started, or one whose state was unknown', () => {
    const up = rows({ ...LOCKED, Neriak: 'low' })
    expect(cameUp([], up, ['Neriak'])).toEqual([])
    expect(cameUp(up, up, ['Neriak'])).toEqual([])
    expect(cameUp(rows({ ...LOCKED, Neriak: 'maintenance' }), up, ['Neriak'])).toEqual([])
  })
})

describe('what is said', () => {
  it('names one, two, three or more', () => {
    expect(serverNames(['Neriak'])).toBe('Neriak')
    expect(serverNames(['Halas', 'Neriak'])).toBe('Halas and Neriak')
    expect(serverNames(['Erudin', 'Halas', 'Neriak'])).toBe('Erudin, Halas and Neriak')
    expect(serverNames(['Erudin', 'Freeport', 'Halas', 'Neriak'])).toBe('Erudin, Freeport and 2 more')
  })
  it('says it for the toast, aloud and on Discord', () => {
    expect(serverUpTexts(['Neriak'])).toEqual({
      title: 'Neriak is up',
      spoken: 'EverQuest Legends: Neriak is up.',
      discord: '**Neriak** is up: EverQuest Legends is open.'
    })
    expect(serverUpTexts(['Halas', 'Neriak']).title).toBe('Halas and Neriak are up')
  })
})
