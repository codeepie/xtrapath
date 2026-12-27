import { describe, expect, it } from 'vitest'
import { compileExpression, compileExpressions } from './graph'
import { defaultSurfaceSettings, sampleSurface, validateSurfaceSettings } from './surfaces'
import { initialWorkspace, parseWorkspace } from './workspace'
import { parseAiReply } from './ai'

describe('3D surface compilation', () => {
  it('evaluates scalar two-variable surfaces and slider-dependent definitions', () => {
    const surface = compileExpression('z=sin(x)*cos(y)')
    expect(surface.error).toBeUndefined()
    expect(surface.surface?.(Math.PI / 2, 0)).toBeCloseTo(1)
    expect(surface.evaluate).toBeUndefined()
    const compiled = compileExpressions(['f(u,v)=a*(u^2-v^2)', 'z=f(x,y)'], { a: 2 })
    expect(compiled[1].surface?.(3, 2)).toBe(10)
    expect(compileExpression('z={x<0:-y,y}').surface?.(-1, 2)).toBe(-2)
  })
  it('honors restrictions and refuses unsupported implicit/self-referential/unsafe 3D math', () => {
    const surface = compileExpression('z=sqrt(9-x^2-y^2) {x^2+y^2<=9}')
    expect(surface.surface?.(0, 0)).toBe(3)
    expect(surface.surface?.(4, 0)).toBeNaN()
    for (const text of ['z=x+z', 'z<sin(x)', 'x^2+y^2+z^2=9', 'z=import("x")', 'z=x.constructor']) expect(compileExpression(text).error, text).toBeTruthy()
  })
  it('allows AI to propose approved surface expressions with existing functions', () => {
    expect(parseAiReply({ reply: 'A surface.', expressions: ['f(u,v)=sin(u)*cos(v)', 'z=f(x,y)'] }, {}).expressions).toHaveLength(2)
  })
})

describe('finite surface meshing', () => {
  it('samples a bounded plane with correctly oriented coordinates and finite data', () => {
    const sampled = sampleSurface(() => 1, defaultSurfaceSettings, 8)
    expect(sampled.positions.length).toBe(9 * 9 * 3)
    expect(sampled.triangles).toBe(128)
    expect(Array.from(sampled.positions).every(Number.isFinite)).toBe(true)
    expect(Array.from(sampled.positions.slice(0, 3))).toEqual([-5, 1, 5])
    expect(sampled.indices.every(index => index >= 0 && index < 81)).toBe(true)
  })
  it('omits invalid/out-of-bounds vertices and does not invent clamped peaks', () => {
    const sampled = sampleSurface((x, y) => x > 0 ? NaN : y * y, defaultSurfaceSettings, 8)
    expect(sampled.triangles).toBeGreaterThan(0)
    expect(sampled.triangles).toBeLessThan(128)
    for (const index of sampled.indices) {
      expect(sampled.positions[index * 3]).toBeLessThanOrEqual(0)
      expect(sampled.positions[index * 3 + 1]).toBeLessThanOrEqual(5)
    }
    expect(sampleSurface(() => Infinity, defaultSurfaceSettings, 8).triangles).toBe(0)
    expect(sampleSurface(() => { throw Error('undefined') }, defaultSurfaceSettings, 8).triangles).toBe(0)
  })
  it('bounds resolution and validates settings', () => {
    for (const value of [{ ...defaultSurfaceSettings, min: 5 }, { ...defaultSurfaceSettings, zMax: Infinity }, { ...defaultSurfaceSettings, min: -1001 }, { ...defaultSurfaceSettings, wireframe: 'yes' }]) expect(() => validateSurfaceSettings(value)).toThrow()
    expect(() => sampleSurface(() => 1, defaultSurfaceSettings, 100000)).toThrow()
    expect(() => sampleSurface(() => 1, defaultSurfaceSettings, 4.5)).toThrow()
  })
  it('preserves new saved settings and continues to load legacy 2D graphs', () => {
    const workspace = { ...initialWorkspace, dimension: '3d', surfaceSettings: { ...defaultSurfaceSettings, wireframe: true } }
    expect(parseWorkspace(workspace)).toEqual(workspace)
    expect(parseWorkspace(initialWorkspace).dimension).toBeUndefined()
    expect(() => parseWorkspace({ ...workspace, dimension: '4d' })).toThrow()
    expect(() => parseWorkspace({ ...workspace, surfaceSettings: { ...defaultSurfaceSettings, min: 10 } })).toThrow()
  })
})
