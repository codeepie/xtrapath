import { parameterValueLimit, type Parameters } from './graph'

export interface ParameterRange { min: number; max: number }
export type ParameterRanges = Partial<Record<keyof Parameters, ParameterRange>>
export const defaultParameterRange: ParameterRange = { min: -10, max: 10 }

export function validateParameterRange(value: unknown): ParameterRange {
  if (!value || typeof value !== 'object') throw Error('Enter a minimum and maximum.')
  const { min, max } = value as ParameterRange
  if (typeof min !== 'number' || typeof max !== 'number' || !Number.isFinite(min) || !Number.isFinite(max)) throw Error('Both bounds must be finite numbers.')
  if (Math.abs(min) > parameterValueLimit || Math.abs(max) > parameterValueLimit) throw Error('Bounds must be between −1,000,000 and 1,000,000.')
  if (max <= min) throw Error('Minimum must be less than maximum.')
  if (max - min < 0.000001) throw Error('Use a range at least 0.000001 wide.')
  return { min, max }
}

export function getParameterRange(ranges: ParameterRanges | undefined, name: keyof Parameters): ParameterRange {
  return ranges?.[name] ?? defaultParameterRange
}

export function parameterStep(range: ParameterRange): number {
  return Number(Math.min(0.1, (range.max - range.min) / 100).toPrecision(10))
}

export function snapParameter(value: number, range: ParameterRange): number {
  const step = parameterStep(range)
  const snapped = Number((range.min + Math.round((value - range.min) / step) * step).toPrecision(12))
  return Math.max(range.min, Math.min(range.max, snapped))
}
