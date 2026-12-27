import { defaultParameterRange, type ParameterRange } from './ranges'

export const parameterMin = defaultParameterRange.min
export const parameterMax = defaultParameterRange.max
export const animationSpeeds = [0.5, 1, 2, 4] as const

/** Reflect at slider bounds rather than jumping back to the beginning. */
export function advanceParameter(value: number, direction: 1 | -1, seconds: number, speed = 1, bounds: ParameterRange = defaultParameterRange): { value: number; direction: 1 | -1 } {
  const range = bounds.max - bounds.min
  const offset = Math.max(0, Math.min(range, value - bounds.min))
  const phase = direction === 1 ? offset : 2 * range - offset
  const next = (phase + Math.max(0, seconds) * (range / 10) * speed) % (2 * range)
  return {
    value: next <= range ? bounds.min + next : bounds.max - (next - range),
    direction: next < range ? 1 : -1,
  }
}
