// Posts one version's section of CHANGELOG.md to a Discord channel, through a webhook made in that
// channel (Server Settings › Integrations › Webhooks):
//   DISCORD_WEBHOOK_URL=https://discord.com/api/webhooks/... node scripts/discord-changelog.mjs 2.34.0
//   node scripts/discord-changelog.mjs 2.34.0 --dry-run      (prints the messages, sends nothing)
// The release workflow runs it once a release is published, with the webhook from the repository secret
// DISCORD_CHANGELOG_WEBHOOK; with no webhook it says so and posts nothing. The webhook never goes in the
// repository: anyone holding it can post to the channel.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { releaseNotes } from './release-notes.mjs'

const REPO = 'https://github.com/RCJuicebox/legends-tracker'
// Discord's limits: an embed's description holds 4096 characters and a message's embeds 6000 between
// them. One embed a message, kept under both with room for the title and footer.
const MAX_DESCRIPTION = 3900
const COLOR = 0xc8a24a

/**
 * The notes cut into pieces of at most `max` characters, between entries where it can and between
 * sentences (then words) inside an entry that is too long on its own.
 * @param {string} notes
 * @param {number} [max]
 * @returns {string[]}
 */
export function splitNotes(notes, max = MAX_DESCRIPTION) {
  const blocks = notes.split(/\n\s*\n/).flatMap((b) => (b.length <= max ? [b] : splitLong(b, max)))
  /** @type {string[]} */
  const pieces = []
  let cur = ''
  for (const b of blocks) {
    if (cur && cur.length + 2 + b.length > max) {
      pieces.push(cur)
      cur = b
    } else cur = cur ? `${cur}\n\n${b}` : b
  }
  if (cur) pieces.push(cur)
  return pieces
}

/** @param {string} text @param {number} max @returns {string[]} */
function splitLong(text, max) {
  const sentences = text.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) ?? [text]
  const units = sentences.flatMap((s) => (s.length <= max ? [s] : (s.match(new RegExp(`.{1,${max}}(\\s|$)`, 'gs')) ?? [s])))
  /** @type {string[]} */
  const out = []
  let cur = ''
  for (const u of units) {
    if (cur && cur.length + u.length > max) {
      out.push(cur.trimEnd())
      cur = u
    } else cur += u
  }
  if (cur.trim()) out.push(cur.trimEnd())
  return out
}

/**
 * The changelog section as Discord webhook messages: one embed each, the first titled with the version
 * and linked to its release, the last ending with where to download it. Headings become bold lines (an
 * embed shows no `#`), and no one is pinged whatever the text holds.
 * @param {string} notes
 * @param {string} version
 * @returns {object[]}
 */
export function discordMessages(notes, version) {
  const url = `${REPO}/releases/tag/v${version}`
  const text = notes.replace(/^#{1,6}\s+(.+)$/gm, '**$1**')
  const pieces = splitNotes(text)
  return pieces.map((description, i) => {
    /** @type {Record<string, unknown>} */
    const embed = { description, color: COLOR }
    if (i === 0) Object.assign(embed, { title: `Legends Tracker ${version}`, url })
    if (i === pieces.length - 1) {
      embed.description += `\n\n[Download Legends-Tracker-Setup-${version}.exe](${url}) · installed copies update themselves`
    }
    if (pieces.length > 1) embed.footer = { text: `${i + 1} of ${pieces.length}` }
    return { username: 'Legends Tracker', embeds: [embed], allowed_mentions: { parse: [] } }
  })
}

/**
 * Sends the messages in order, waiting out Discord's rate limit when it asks.
 * @param {string} webhook
 * @param {object[]} messages
 */
async function post(webhook, messages) {
  for (const body of messages) {
    for (let attempt = 1; ; attempt++) {
      const res = await fetch(`${webhook}?wait=true`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
      if (res.ok) break
      if (res.status === 429 && attempt < 5) {
        const { retry_after: wait = 1 } = /** @type {{ retry_after?: number }} */ (await res.json().catch(() => ({})))
        await new Promise((r) => setTimeout(r, Math.ceil(wait * 1000) + 250))
        continue
      }
      throw new Error(`Discord answered ${res.status}: ${(await res.text()).slice(0, 300)}`)
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const version = process.argv[2]
  const dryRun = process.argv.includes('--dry-run')
  const notes = version && releaseNotes(readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8'), version)
  if (!notes) {
    console.error(`CHANGELOG.md has no section "## ${version}".`)
    process.exit(1)
  }
  const messages = discordMessages(notes, version)
  if (dryRun) {
    process.stdout.write(`${JSON.stringify(messages, null, 2)}\n`)
  } else {
    const webhook = (process.env.DISCORD_WEBHOOK_URL ?? '').trim()
    if (!webhook) {
      console.log('No DISCORD_WEBHOOK_URL: the changelog is not posted to Discord.')
    } else if (!/^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(webhook)) {
      console.error('DISCORD_WEBHOOK_URL is not a Discord webhook address.')
      process.exit(1)
    } else {
      await post(webhook, messages)
      console.log(`Posted ${version}'s changelog to Discord (${messages.length} message${messages.length === 1 ? '' : 's'}).`)
    }
  }
}
