import { describe, expect, it } from 'vitest'
import { zoneTier } from '../../src/core/zones'

describe('zoneTier', () => {
  it('reads the tier of an instance, 0 for one without, null out in the world', () => {
    expect(zoneTier('The Plane of Fear 4 (Refined)')).toBe(4)
    expect(zoneTier('Befallen 1 (Awakened)')).toBe(1)
    expect(zoneTier("Nagafen's Lair - Solo 4 (Refined)")).toBe(4)
    expect(zoneTier("Nagafen's Lair - Solo")).toBe(0)
    expect(zoneTier('The Permafrost Caverns - Group 2')).toBe(0)
    expect(zoneTier('Befallen')).toBeNull()
  })
})
