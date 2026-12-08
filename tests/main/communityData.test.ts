import { describe, expect, it, vi } from 'vitest'
import { tempDir } from '../tempDir'
import { RAW } from '../fixtures/community'

// SEQO's community file: downloaded once a day, kept in the cache folder, read again from there by a
// later run; a failed download keeps what was kept and waits before trying again.

vi.mock('electron', () => ({ app: { getPath: () => '', getVersion: () => 'test' } }))
const { CommunityData } = await import('../../src/main/communityData')

const answer =
  (status: number, body: unknown = RAW) =>
  async () => ({ status, etag: '', json: async () => body })

describe('the community download', () => {
  it('downloads, keeps, indexes and is not due again for a day', async () => {
    const dir = tempDir('lt-community-')
    let changes = 0
    const fetchFile = vi.fn(answer(200))
    const data = new CommunityData(
      () => changes++,
      fetchFile,
      () => dir
    )
    expect(await data.index()).toBeNull()
    expect(await data.refresh()).toBe(true)
    expect(changes).toBe(1)
    expect((await data.index())?.drops('White Dragon Scales')[0].mob).toBe('Lady Vox')
    expect(await data.status()).toMatchObject({ players: 24, mobs: 5 })
    expect(await data.refreshIfDue()).toBe(false)
    expect(fetchFile).toHaveBeenCalledTimes(1)

    // A later run reads the copy kept.
    await new Promise((r) => setTimeout(r, 50))
    const again = new CommunityData(
      () => undefined,
      answer(500),
      () => dir
    )
    expect((await again.index())?.mob('Lady Vox')?.kills).toBe(432)
    expect(await again.refreshIfDue()).toBe(false)
  })

  it('keeps nothing from a failed or strange answer, and waits before trying again', async () => {
    const dir = tempDir('lt-community-')
    const fetchFile = vi.fn(answer(503))
    const data = new CommunityData(
      () => undefined,
      fetchFile,
      () => dir
    )
    expect(await data.refresh()).toBe(false)
    expect(await data.index()).toBeNull()
    expect(await data.refreshIfDue()).toBe(false)
    expect(fetchFile).toHaveBeenCalledTimes(1)
    const odd = new CommunityData(
      () => undefined,
      answer(200, { schema: 9 }),
      () => dir
    )
    expect(await odd.refresh()).toBe(false)
    expect(await odd.index()).toBeNull()
  })
})
