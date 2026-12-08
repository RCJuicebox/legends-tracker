// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import type { WhatsNewDialog as WhatsNewDialogType } from '../../src/renderer/src/components/WhatsNew'
import type { WhatsNew } from '../../src/core/changelog'

// What's new: shown at start when the main process has news, closed for good with Got it.

let WhatsNewDialog: typeof WhatsNewDialogType
let news: WhatsNew | null = null
const invoke = vi.fn(async (channel: string) => (channel === 'update:whatsNew' ? news : undefined))
beforeAll(async () => {
  Object.assign(window, {
    eql: { invoke, send: vi.fn(), on: vi.fn(() => () => {}) },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
  })
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  ;({ WhatsNewDialog } = await import('../../src/renderer/src/components/WhatsNew'))
})

let root: Root | null = null
let host: HTMLDivElement | null = null
afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  invoke.mockClear()
})

async function mount() {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () => root!.render(<WhatsNewDialog />))
  return host
}

it('shows nothing when nothing is new', async () => {
  news = null
  const h = await mount()
  expect(h.querySelector('dialog')).toBeNull()
})

it("shows each new version's notes, formatted, and marks them seen when closed", async () => {
  news = {
    version: '2.36.0',
    sections: [
      { version: '2.36.0', date: '2026-12-09', notes: '- **Bold lead.** See `Settings` and [the wiki](https://eqlwiki.com).' },
      { version: '2.35.0', date: '2026-12-08', notes: '- **Older.** Text\n  carried on.' }
    ],
    more: 2
  }
  const h = await mount()
  const d = h.querySelector('dialog')!
  expect(d.hasAttribute('open')).toBe(true)
  expect(d.textContent).toContain('What’s new in Legends Tracker 2.36.0')
  expect(d.querySelector('strong')?.textContent).toBe('Bold lead.')
  expect(d.querySelector('code')?.textContent).toBe('Settings')
  expect(d.querySelector('a[href="https://eqlwiki.com"]')?.textContent).toBe('the wiki')
  expect(d.textContent).toContain('Text carried on.')
  expect(d.textContent).toContain('And 2 earlier versions')
  expect([...d.querySelectorAll('h3')].map((x) => x.textContent)).toEqual(['2.36.0 · 2026-12-09', '2.35.0 · 2026-12-08'])
  const ok = [...d.querySelectorAll('button')].find((b) => b.textContent === 'Got it')!
  await act(async () => {
    ok.click()
    // jsdom may have a real close(), which fires 'close' asynchronously.
    d.dispatchEvent(new Event('close'))
  })
  expect(invoke).toHaveBeenCalledWith('update:whatsNewSeen')
  expect(h.querySelector('dialog')).toBeNull()
})

it('does not put a markdown link to anything but the web in the page', async () => {
  news = { version: '1.0.0', sections: [{ version: '1.0.0', date: '', notes: '[x](javascript:alert(1))' }], more: 0 }
  const h = await mount()
  expect(h.querySelector('dialog a[href^="javascript"]')).toBeNull()
})
