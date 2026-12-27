import { describe, expect, it } from 'vitest'
import { compileExpression } from './graph'
describe('expression compiler', () => {
  it('evaluates named parameters without allowing arbitrary symbols', () => {
    expect(compileExpression('y = a*sin(x) + b', { a: 2, b: 3 }).evaluate?.(Math.PI / 2, 0)).toBeCloseTo(5)
    expect(compileExpression('x^2 + y^2 = a^2', { a: 3 }).evaluate?.(0, 3)).toBe(0)
    expect(compileExpression('y = a*x').error).toContain('Unknown symbol')
    expect(compileExpression('y = a*x', { a: NaN }).error).toBeTruthy()
    expect(compileExpression('y = a*x', { a: 0 }).evaluate?.(10, 0)).toBe(0)
  })
  it('supports absolute-value bars in implicit equations', () => {
    const curve = compileExpression('|y^2 - x^2| =1')
    expect(curve.error).toBeUndefined()
    expect(curve.implicit).toBe(true)
    expect(curve.evaluate?.(0, 1)).toBe(0)
    expect(curve.evaluate?.(1, 0)).toBe(0)
    expect(curve.evaluate?.(0, -1)).toBe(0)
    expect(curve.evaluate?.(-1, 0)).toBe(0)
    expect(curve.evaluate?.(0, 0)).toBe(-1)
  })
  it('supports absolute values in functions and on either side of equations', () => {
    expect(compileExpression('y = |x|').evaluate?.(-3, 0)).toBe(3)
    expect(compileExpression('y = 2|x - 1| + |x + 1|').evaluate?.(-2, 0)).toBe(7)
    expect(compileExpression('|x| = |y|').evaluate?.(-2, 2)).toBe(0)
    expect(compileExpression('y = |x||x - 1|').evaluate?.(-2, 0)).toBe(6)
    expect(compileExpression('y = abs(x)').evaluate?.(-3, 0)).toBe(3)
  })
  it('reports incomplete absolute values clearly', () => {
    for (const text of ['y = |x', '|x = y|', 'y = ||']) expect(compileExpression(text).error).toBeTruthy()
  })
  it('evaluates functions and implicit multiplication', () => {
    expect(compileExpression('y = 0.15x^2 - 2').evaluate?.(2, 0)).toBeCloseTo(-1.4)
    expect(compileExpression('sin(pi/2)').evaluate?.(0, 0)).toBeCloseTo(1)
  })
  it('supports implicit circles and vertical lines', () => {
    const circle = compileExpression('x^2 + y^2 = 9')
    expect(circle.implicit).toBe(true)
    expect(circle.evaluate?.(0, 3)).toBe(0)
    expect(compileExpression('x = 2').evaluate?.(2, 7)).toBe(0)
  })
  it('rejects unsafe and unknown expressions', () => {
    for (const text of ['import("x")', 'a=4', 'x[1]', 'y =', 'sin(', 'x=2=3']) expect(compileExpression(text).error).toBeTruthy()
  })
  it('handles discontinuities and non-real values', () => {
    expect(compileExpression('1/x').evaluate?.(0, 0)).toBeNaN()
    expect(compileExpression('sqrt(x)').evaluate?.(-1, 0)).toBeNaN()
  })
  it('accepts empty input and unicode', () => {
    expect(compileExpression('')).toEqual({})
    expect(compileExpression('y = x² − 2').evaluate?.(3, 0)).toBe(7)
  })
})
