import { describe, expect, it } from 'vitest'
import { compileExpression } from './graph'
import { gridValues, traceImplicit, zoomView, type Point, type Segment } from './rendering'

function distance(point: Point, [a, b]: Segment) {
  const dx = b[0] - a[0], dy = b[1] - a[1]
  const t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(point[0] - a[0] - t * dx, point[1] - a[1] - t * dy)
}

describe('zoom rendering', () => {
  it('preserves the world coordinate under the pointer and clamps zoom limits', () => {
    const before = { x: 3, y: -2, scale: 65 }
    const after = zoomView(before, 1.5, 100, 80)
    expect(after.x + 100 / after.scale).toBeCloseTo(before.x + 100 / before.scale)
    expect(after.y - 80 / after.scale).toBeCloseTo(before.y - 80 / before.scale)
    expect(zoomView(before, 1000).scale).toBe(800)
    expect(zoomView(before, 0.00001).scale).toBe(8)
    expect(zoomView(before, NaN)).toBe(before)
  })
  it('bounds grid iterations and avoids cumulative floating-point drift', () => {
    expect(gridValues(-0.3, 0.3, 0.1)).toHaveLength(5)
    expect(gridValues(1e16, 1e16 + 100, 0.01).length).toBeLessThanOrEqual(2000)
    expect(gridValues(0, 10, 0)).toEqual([])
  })
  it('keeps thin absolute-value branches continuous across zoom levels and panning', () => {
    const evaluate = compileExpression('|y^2 - x^2| = 1').evaluate!
    const width = 703, height = 503
    for (const scale of [8, 20, 65, 200]) {
      const view = { x: 0.17, y: 0.09, scale }
      const segments = traceImplicit(evaluate, width, height, view)
      for (const sign of [-1, 1]) for (let x = -40; x <= 40; x += 0.7) {
        const point: Point = [width / 2 + (x - view.x) * scale, height / 2 - (sign * Math.sqrt(x * x + 1) - view.y) * scale]
        if (point[0] < 4 || point[0] > width - 4 || point[1] < 4 || point[1] > height - 4) continue
        expect(segments.some(segment => distance(point, segment) < 2), `missing curve near x=${x}, scale=${scale}`).toBe(true)
      }
    }
  })
  it('draws circles without gaps on and off the sampling grid', () => {
    const evaluate = compileExpression('x^2 + y^2 = 9').evaluate!
    const view = { x: 0.13, y: -0.07, scale: 65 }
    const segments = traceImplicit(evaluate, 500, 500, view)
    for (let angle = 0; angle < Math.PI * 2; angle += 0.05) {
      const point: Point = [250 + (3 * Math.cos(angle) - view.x) * view.scale, 250 - (3 * Math.sin(angle) - view.y) * view.scale]
      expect(segments.some(segment => distance(point, segment) < 1)).toBe(true)
    }
  })
  it('does not draw false zero contours at poles or refine an identically zero plane', () => {
    expect(traceImplicit(x => 1 / x, 100, 100, { x: 0, y: 0, scale: 8 })).toEqual([])
    expect(traceImplicit(() => 0, 100, 100, { x: 0, y: 0, scale: 65 })).toEqual([])
  })
})
