import { describe, expect, it } from 'vitest'
import { getParameterRange, parameterStep, snapParameter, validateParameterRange } from './ranges'
import { initialWorkspace, parseWorkspace, withParameterRange } from './workspace'
import { advanceParameter } from './animation'

describe('editable parameter ranges', () => {
  it('retains default bounds for old saved graphs', () => {
    expect(getParameterRange(parseWorkspace(initialWorkspace).parameterRanges, 'a')).toEqual({ min: -10, max: 10 })
  })
  it('persists expanded ranges and snaps the value into bounds', () => {
    const changed = withParameterRange(initialWorkspace, 'a', { min: 100, max: 200 })
    expect(changed.parameters.a).toBe(100)
    expect(parseWorkspace(JSON.parse(JSON.stringify(changed)))).toEqual(changed)
    expect(withParameterRange(initialWorkspace, 'a', { min: -4, max: 0 }).parameters.a).toBe(0)
  })
  it('rejects equal, reversed, nonfinite and excessive bounds', () => {
    for (const range of [{ min: 1, max: 1 }, { min: 2, max: 1 }, { min: NaN, max: 2 }, { min: -1, max: Infinity }, { min: 0, max: 2_000_000 }]) expect(() => validateParameterRange(range)).toThrow()
    expect(() => parseWorkspace({ ...initialWorkspace, parameterRanges: { a: { min: 2, max: 1 } } })).toThrow()
  })
  it('supports small decimal ranges and non-aligned lower bounds', () => {
    expect(parameterStep({ min: 0, max: 0.05 })).toBe(0.0005)
    expect(snapParameter(0.0351, { min: 0, max: 0.05 })).toBe(0.035)
    expect(snapParameter(0, { min: 0.05, max: 1.05 })).toBe(0.05)
  })
  it('animates inside positive, negative and decimal custom ranges', () => {
    for (const range of [{ min: 100, max: 200 }, { min: -5, max: -2 }, { min: 0, max: 0.05 }]) {
      for (let t = 0; t < 30; t += 0.2) {
        const next = advanceParameter(range.max, 1, t, 4, range)
        expect(next.value).toBeGreaterThanOrEqual(range.min)
        expect(next.value).toBeLessThanOrEqual(range.max)
      }
    }
    expect(advanceParameter(199, 1, 0.2, 1, { min: 100, max: 200 })).toEqual({ value: 199, direction: -1 })
  })
})
