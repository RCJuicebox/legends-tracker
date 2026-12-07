import { describe, expect, it } from 'vitest'
import { EPIC_CLASSES, epicUsesOf, everyStep } from '../../../src/features/epics/core'

describe('epicUsesOf', () => {
  it('names each epic an item is a step of, whatever its merge level, and nothing for other items', () => {
    const monk = EPIC_CLASSES.find((c) => c.cls === 'Monk')!
    const item = everyStep(monk.steps).find((s) => s.item)!.item!
    expect(epicUsesOf(item)).toContain('the Monk epic')
    expect(epicUsesOf(`${item} +3`)).toContain('the Monk epic')
    expect(epicUsesOf(monk.epic[0])).toContain('the Monk epic')
    expect(epicUsesOf('Not An Item At All')).toEqual([])
  })
})
