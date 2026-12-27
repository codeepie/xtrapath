import { describe, expect, it } from 'vitest'
import { advanceParameter, parameterMin, parameterMax } from './animation'

describe('parameter animation', () => {
  it('advances from the current value at the selected speed', () => {
    expect(advanceParameter(1, 1, 0.5).value).toBe(2)
    expect(advanceParameter(1, 1, 0.5, 4).value).toBe(5)
    expect(advanceParameter(1, -1, 0.5).value).toBe(0)
  })
  it('reflects smoothly at the upper and lower bounds', () => {
    expect(advanceParameter(9, 1, 1)).toEqual({ value: 9, direction: -1 })
    expect(advanceParameter(-9, -1, 1)).toEqual({ value: -9, direction: 1 })
    expect(advanceParameter(10, 1, 0.5)).toEqual({ value: 9, direction: -1 })
  })
  it('stays bounded even across multiple complete cycles', () => {
    for (const direction of [1, -1] as const) for (let t = 0; t <= 100; t += 0.3) {
      const next = advanceParameter(1, direction, t, 4)
      expect(next.value).toBeGreaterThanOrEqual(parameterMin)
      expect(next.value).toBeLessThanOrEqual(parameterMax)
    }
  })
})
