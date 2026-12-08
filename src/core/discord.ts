// Discord, as a place this app sends to: only to a webhook the player made in their own server.

/** A Discord webhook's address: the only place the Loot page's phone alert is sent. */
const RE_WEBHOOK = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/webhooks\/\d{5,30}\/[\w-]{20,200}$/
export function isDiscordWebhook(url: string): boolean {
  return RE_WEBHOOK.test(url.trim())
}

/** Text as Discord shows it literally: its markdown characters escaped. */
export function discordEscape(s: string): string {
  return s.replace(/([\\*_`~|>#[\]()-])/g, '\\$1')
}
