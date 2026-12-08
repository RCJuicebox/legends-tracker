import { describe, expect, it } from 'vitest'
import { discordEscape, isDiscordWebhook } from '../../src/core/discord'
import { parseLootLine, type LootEvent } from '../../src/core/loot'
import { lootAlertText, namedItem } from '../../src/core/lootAlert'

const loot = (line: string) => parseLootLine(line) as LootEvent

describe('the loot alert', () => {
  it('matches an item named, at any +N, case and apostrophes aside, and nothing else', () => {
    const names = ['Batfang Headband', "Ghoulbane's Edge"]
    expect(namedItem('Batfang Headband', names)).toBe('Batfang Headband')
    expect(namedItem('Batfang Headband +2', names)).toBe('Batfang Headband')
    expect(namedItem('batfang headband', names)).toBe('Batfang Headband')
    expect(namedItem('Ghoulbanes Edge', names)).toBe("Ghoulbane's Edge")
    expect(namedItem('Batfang Wristband', names)).toBeNull()
    expect(namedItem('Bat Wing', [])).toBeNull()
  })

  it('says who looted it, from what, and what auto-loot did with it', () => {
    expect(lootAlertText('Tester', loot("--You have looted a Batfang Headband from a giant bat's corpse.--"))).toBe('Tester looted **Batfang Headband** from A giant bat.')
    expect(lootAlertText('Tester', loot("You looted a Batfang Headband from a giant bat's corpse and sold it for 6 gold, 7 silver and 9 copper."))).toBe(
      'Tester looted **Batfang Headband** from A giant bat and sold it for 6g 7s 9c.'
    )
    expect(lootAlertText('', loot("You looted a Batfang Headband from a giant bat's corpse and stored it in your Dragon Hoard"))).toBe(
      'You looted **Batfang Headband** from A giant bat and stored it in your Dragon Hoard.'
    )
    expect(lootAlertText('Tester', loot("--You have looted 2 Bone Chips from a decaying skeleton's corpse.--"))).toBe('Tester looted 2 × **Bone Chips** from A decaying skeleton.')
  })

  it('escapes Discord markdown in the names', () => {
    expect(discordEscape('a_giant*bat')).toBe('a\\_giant\\*bat')
  })

  it('takes only a Discord webhook address', () => {
    expect(isDiscordWebhook('https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz_-0123456789')).toBe(true)
    expect(isDiscordWebhook('https://discordapp.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz')).toBe(true)
    expect(isDiscordWebhook('http://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz')).toBe(false)
    expect(isDiscordWebhook('https://evil.example/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz')).toBe(false)
    expect(isDiscordWebhook('https://discord.com.evil.example/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz')).toBe(false)
  })
})
