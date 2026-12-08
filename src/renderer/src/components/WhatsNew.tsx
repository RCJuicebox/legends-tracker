import { useEffect, useRef, useState, type ReactNode } from 'react'
import { api } from '../api'
import { CHANGELOG_URL } from '../constants'
import type { WhatsNew } from '../../../core/changelog'

// What's new, shown once at the first start after an update: the changelog's sections from the version
// last seen up to the one running, so nobody has to go looking for them. Closing it marks the version seen.

/** `**bold**`, `` `code` `` and `[text](https://…)` in one line of the changelog; the rest is plain text. */
function inline(text: string): ReactNode[] {
  const out: ReactNode[] = []
  const re = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const k = out.length
    if (m[1] !== undefined) out.push(<strong key={k}>{inline(m[1])}</strong>)
    else if (m[2] !== undefined) out.push(<code key={k}>{m[2]}</code>)
    else
      out.push(
        <a key={k} href={m[4]} target="_blank" rel="noreferrer">
          {m[3]}
        </a>
      )
    last = re.lastIndex
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

/** A changelog section as paragraphs, list items and headings. */
function Notes({ md }: { md: string }) {
  const blocks = md
    .split(/\n\s*\n/)
    .map((b) => b.trim().replace(/\s*\n\s*/g, ' '))
    .filter(Boolean)
  return (
    <div className="whats-new-notes">
      {blocks.map((b, i) => {
        const h = /^#{2,6}\s+(.*)$/.exec(b)
        if (h) return <h4 key={i}>{inline(h[1])}</h4>
        if (b.startsWith('- ')) return <p key={i}>{inline(b.slice(2))}</p>
        return <p key={i}>{inline(b)}</p>
      })}
    </div>
  )
}

export function WhatsNewDialog() {
  const [news, setNews] = useState<WhatsNew | null>(null)
  const ref = useRef<HTMLDialogElement>(null)
  const ok = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    // Nothing to show when it cannot be asked: it is asked again at the next start.
    api.invoke('update:whatsNew').then(setNews, () => undefined)
  }, [])
  useEffect(() => {
    const d = ref.current
    if (!news || !d || d.open) return
    if (typeof d.showModal === 'function') d.showModal()
    else d.setAttribute('open', '')
    // On the button, not the first link in the notes: Enter or Space closes it.
    ok.current?.focus()
  }, [news])
  if (!news) return null
  const many = news.sections.length > 1
  const closed = () => {
    setNews(null)
    void api.invoke('update:whatsNewSeen').catch(() => undefined)
  }
  return (
    <dialog ref={ref} className="whats-new" aria-labelledby="whats-new-title" onClose={closed}>
      <h2 id="whats-new-title">What’s new in Legends Tracker {news.version}</h2>
      <div className="whats-new-body">
        {news.sections.map((s) => (
          <section key={s.version}>
            {many && (
              <h3>
                {s.version}
                {s.date && <span className="faint"> · {s.date}</span>}
              </h3>
            )}
            <Notes md={s.notes} />
          </section>
        ))}
        {news.more > 0 && (
          <p className="faint">
            And {news.more} earlier version{news.more === 1 ? '' : 's'} since the one you had: see the full changelog.
          </p>
        )}
      </div>
      <div className="row whats-new-foot">
        <a className="grow" href={CHANGELOG_URL} target="_blank" rel="noreferrer">
          Full changelog
        </a>
        {/* Closing by Esc or the button alike fires onClose. */}
        <button ref={ok} className="btn primary" onClick={() => (typeof ref.current?.close === 'function' ? ref.current.close() : closed())}>
          Got it
        </button>
      </div>
    </dialog>
  )
}
