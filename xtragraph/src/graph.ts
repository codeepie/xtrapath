import { compileMathWorkspace } from './math.ts'

export interface Expression { id: string; text: string; color: string; visible: boolean }
export interface View { x: number; y: number; scale: number }
export type Parameters = Partial<Record<'a' | 'b' | 'c' | 'k' | 'm' | 'n', number>>
export const parameterNames = ['a', 'b', 'c', 'k', 'm', 'n'] as const
export const parameterValueLimit = 1_000_000
export interface CompiledExpression {
  surface?: (x: number, y: number) => number
  curve3d?: (t: number) => [number, number, number] | null
  implicit3d?: (x: number, y: number, z: number) => number
  evaluate?: (x: number, y: number) => number
  evaluateSeries?: (x: number, y: number) => number[]
  complexPair?: boolean
  integralShading?: { fn: (x: number) => number; lower: number; upper: number }
  vectorField?: (x: number, y: number) => [number, number] | null
  slopeField?: boolean
  implicit?: boolean
  inequality?: { contains: (x: number, y: number) => boolean; strict: boolean }
  curve?: (t: number) => [number, number] | null
  range?: [number, number]
  points?: [number, number][]
  vectors?: { from: [number, number]; to: [number, number] }[]
  vectors3d?: { from: [number, number, number]; to: [number, number, number] }[]
  label?: string
  costly?: boolean
  error?: string
}
export type MathSymbols = Record<string, number | number[]>
export function compileExpressions(texts: string[], parameters: Parameters = {}, symbols: MathSymbols = {}): CompiledExpression[] {
  return compileMathWorkspace(texts, parameters, symbols)
}
export function compileExpression(text: string, parameters: Parameters = {}): CompiledExpression {
  return compileExpressions([text], parameters)[0]
}
