import { describe, expect, it } from 'vitest'
import { compileExpression, compileExpressions } from './graph'

const value = (text: string, x = 0, y = 0) => {
  const expression = compileExpression(text)
  expect(expression.error, text).toBeUndefined()
  return expression.evaluate!(x, y)
}

describe('extended real math', () => {
  it('evaluates strict, inclusive, chained and combined inequalities', () => {
    const disk = compileExpression('x^2+y^2 ≤ 9')
    expect(disk.inequality?.strict).toBe(false)
    expect(disk.inequality?.contains(0, 3)).toBe(true)
    expect(disk.inequality?.contains(4, 0)).toBe(false)
    const strict = compileExpression('x^2+y^2 < 9')
    expect(strict.inequality?.strict).toBe(true)
    expect(strict.inequality?.contains(0, 3)).toBe(false)
    const band = compileExpression('0 < x < 3')
    expect(band.inequality?.contains(2, 99)).toBe(true)
    expect(band.inequality?.contains(0, 1)).toBe(false)
    expect(band.evaluate?.(2, 1)).toBe(-1)
    const quadrant = compileExpression('x > 0 and y > 0')
    expect(quadrant.inequality?.contains(1, 1)).toBe(true)
    expect(quadrant.inequality?.contains(-1, 1)).toBe(false)
    expect(compileExpression('x!=0').error).toBeTruthy()
  })
  it('applies restrictions to curves and shaded regions', () => {
    expect(value('y=x^2 {-2<=x<=2}', 2)).toBe(4)
    expect(value('y=x^2 {-2<=x<=2}', 3)).toBeNaN()
    expect(value('y=x {x>0}{x<3}', 4)).toBeNaN()
    const inequality = compileExpression('y>x {0<x<3}')
    expect(inequality.inequality?.contains(2, 3)).toBe(true)
    expect(inequality.inequality?.contains(4, 5)).toBe(false)
  })
  it('uses first-match piecewise semantics, fallback, and undefined gaps', () => {
    const expression = 'y={x<0:-x,x=0:7,x>0:x^2}'
    expect(value(expression, -2)).toBe(2)
    expect(value(expression, 0)).toBe(7)
    expect(value(expression, 3)).toBe(9)
    expect(value('y={x>0:2x}', -1)).toBeNaN()
    expect(value('y={x<1:4,x<2:5,9}', 0)).toBe(4)
    expect(value('y={x<1:4,x<2:5,9}', 3)).toBe(9)
    expect(value('y = x < 0 ? -x : x^2', 3)).toBe(9)
  })
  it('resolves forward function/constant dependencies and parameters', () => {
    const expressions = compileExpressions(['y=f(x)+q', 'f(u)=g(u)+a', 'q=3', 'g(v)=v^2'], { a: 2 })
    expect(expressions.every(e => !e.error)).toBe(true)
    expect(expressions[0].evaluate?.(2, 0)).toBe(9)
    const pairs = compileExpressions(['h(u,v)=u^2+v', 'y=h(x,3)'])
    expect(pairs[1].evaluate?.(2, 0)).toBe(7)
    const restricted = compileExpressions(['f(u)=sqrt(u){u>=0}', 'y=f(x)'])
    expect(restricted[1].evaluate?.(-1, 0)).toBeNaN()
    expect(restricted[1].evaluate?.(4, 0)).toBe(2)
    const lexical = compileExpressions(['q=a+1', 'f(a)=a+q', 'g(u)=f(3)+u', 'y=g(x)'], { a: 1 })
    expect(lexical[3].evaluate?.(2, 0)).toBe(7)
  })
  it('rejects duplicate/circular/invalid definitions and arity mismatches', () => {
    for (const texts of [['f(u)=f(u)', 'y=f(x)'], ['q=z', 'z=q', 'y=q'], ['f(u)=g(u)', 'g(u)=f(u)', 'y=f(x)'], ['q=1', 'q=2', 'y=q'], ['f(u)=u', 'y=f(x,2)'], ['a=2'], ['pi=3'], ['sin(u)=u'], ['f(u,u)=u'], ['f(pi)=pi']]) {
      expect(compileExpressions(texts).some(e => e.error), texts.join(';')).toBe(true)
    }
  })
  it('plots points, point lists, polar and parametric curves with bounds', () => {
    expect(compileExpression('(1,2)').points).toEqual([[1, 2]])
    expect(compileExpression('([1,2],[3,4])').points).toEqual([[1, 3], [2, 4]])
    const ellipse = compileExpression('(3cos(t),2sin(t)) {-pi<=t<=pi}')
    expect(ellipse.error).toBeUndefined()
    expect(ellipse.range).toEqual([-Math.PI, Math.PI])
    expect(ellipse.curve?.(0)).toEqual([3, 0])
    expect(ellipse.curve?.(4)).toBeNull()
    expect(ellipse.curve?.(Math.PI / 2)?.[1]).toBeCloseTo(2)
    const polar = compileExpression('r=2θ {0<=θ<=4pi}')
    expect(polar.range).toEqual([0, 4 * Math.PI])
    expect(polar.curve?.(Math.PI / 2)?.[1]).toBeCloseTo(Math.PI)
    expect(compileExpression('(cos(t),sin(t)) {3<t<1}').error).toBeTruthy()
  })
  it('broadcasts lists and exposes table lists safely', () => {
    const [definition, graph] = compileExpressions(['L=[1,2,3]', 'y=L*x'])
    expect(definition.label).toContain('3 values')
    expect(graph.evaluateSeries?.(2, 0)).toEqual([2, 4, 6])
    expect(value('mean([1..5])')).toBe(3)
    expect(compileExpressions(['(x_1,y_1)'], {}, { x_1: [1, 2], y_1: [3, 4] })[0].points).toEqual([[1, 3], [2, 4]])
    expect(value('sum([1,2,3])')).toBe(6)
    expect(value('product([1,2,3])')).toBe(6)
    expect(value('dot([1,2],[3,4])')).toBe(11)
    expect(value('median([4,1,3,2])')).toBe(2.5)
    expect(value('quantile([1,2,3],0.25)')).toBe(1.5)
    expect(value('variance([1,2,3,4,5])')).toBeCloseTo(2.5)
    expect(value('stdp([1,2,3,4,5])')).toBeCloseTo(Math.sqrt(2))
    expect(value('stdev([1,2,3,4,5])')).toBeCloseTo(Math.sqrt(2.5))
    expect(value('min(1)')).toBe(1)
    expect(value('max(1,3,2)')).toBe(3)
    expect(value('length([1,2,3])')).toBe(3)
  })
  it('computes derivatives including shorthand and restores bound variables', () => {
    expect(value('y=derivative(x^3,x)', 2)).toBeCloseTo(12, 7)
    expect(value('y=derivative(x^3,x,x,2)', 2)).toBeCloseTo(12, 5)
    expect(value('derivative(sin(t),t,0)')).toBeCloseTo(1, 8)
    const expressions = compileExpressions(['f(u)=u^3', "y=f'(x)", "y=f''(x)"])
    expect(expressions[1].evaluate?.(2, 0)).toBeCloseTo(12, 7)
    expect(expressions[2].evaluate?.(2, 0)).toBeCloseTo(12, 5)
    expect(value('y=derivative(x^2,x)+x', 2)).toBeCloseTo(6, 7)
  })
  it('computes adaptive integrals, reverse bounds, and undefined intervals', () => {
    expect(value('integral(t^2,t,0,3)')).toBeCloseTo(9, 8)
    expect(value('integral(sin(t),t,0,pi)')).toBeCloseTo(2, 6)
    expect(value('integral(t^2,t,3,0)')).toBeCloseTo(-9, 8)
    expect(value('integral(t,t,2,2)')).toBe(0)
    expect(value('y=integral(sin(t),t,0,x)', 2)).toBeCloseTo(1 - Math.cos(2), 6)
    expect(value('integral(1/t,t,-1,1)')).toBeNaN()
    expect(value('integral(sqrt(t),t,-1,1)')).toBeNaN()
  })
  it('computes bounded finite sums, products, and sequences', () => {
    expect(value('sum(j^2,j,1,10)')).toBe(385)
    expect(value('product(j,j,1,5)')).toBe(120)
    expect(value('sum(j,j,2,1)')).toBe(0)
    expect(compileExpression('sequence(j^2,j,1,3)').evaluateSeries?.(0, 0)).toEqual([1, 4, 9])
    expect(value('sum(j,j,1,1000000000)')).toBeNaN()
    expect(value('sum(j,j,0.5,5)')).toBeNaN()
    expect(value('sum(sum(j,k,1,1000),j,1,1000)')).toBeNaN()
  })
  it('finds bracketed roots and unimodal extrema without inventing roots at poles', () => {
    expect(value('rootOf(t^2-2,t,0,2)')).toBeCloseTo(Math.sqrt(2), 7)
    expect(value('rootOf(t,t,0,2)')).toBe(0)
    expect(value('rootOf(t^2+1,t,-1,1)')).toBeNaN()
    expect(value('rootOf(1/t,t,-1,1)')).toBeNaN()
    expect(value('argmin((t-3)^2,t,-5,5)')).toBeCloseTo(3, 6)
    expect(value('argmax(-(t-2)^2,t,-5,5)')).toBeCloseTo(2, 6)
  })
  it('supports additional numeric functions and validates their arity', () => {
    expect(value('5!')).toBe(120)
    expect(value('binomial(5,2)')).toBe(10)
    expect(value('root(-8,3)')).toBeCloseTo(-2)
    expect(value('log(8,2)')).toBeCloseTo(3)
    expect(value('round(1.2345,2)')).toBe(1.23)
    expect(value('sin(rad(90))')).toBeCloseTo(1)
    expect(value('hypot(3,4)')).toBe(5)
    expect(value('factorial(171)')).toBeNaN()
    expect(compileExpression('sin(1,2)').error).toBeTruthy()
  })
  it('continues to reject arbitrary code, indexing, strings and matrix values', () => {
    for (const text of ['import("x")', 'evaluate("1+1")', 'x.constructor', 'x[1]', 'L=[1,2];L[1]', 'f(u)=u.constructor', 'f(u)=import(u)', 'y=[[1,2],[3,4]]', 'y="hello"', 'constructor(u)=u', 'y=sin.constructor(x)', 'y=Infinity']) expect(compileExpression(text).error, text).toBeTruthy()
  })
  it('parses and evaluates LaTeX mathematical notation correctly', () => {
    expect(value('y = \\frac{1}{2}x^2', 2)).toBeCloseTo(2)
    expect(value('y = \\frac{\\frac{4}{2}}{2}')).toBeCloseTo(1)
    expect(value('y = \\sqrt{x}', 9)).toBeCloseTo(3)
    expect(value('y = \\sqrt[3]{x}', 8)).toBeCloseTo(2)
    expect(value('y = \\sin^2(x) + \\cos^2(x)', 1.5)).toBeCloseTo(1)
    expect(value('y = e^{-x^2}', 0)).toBeCloseTo(1)
    expect(value('y = \\ln(x)', Math.E)).toBeCloseTo(1)
    expect(value('y = \\log_{10}(x)', 100)).toBeCloseTo(2)
    expect(value('y = \\pi \\cdot x', 2)).toBeCloseTo(2 * Math.PI)
    expect(value('y = \\left( x + 1 \\right)^2', 2)).toBeCloseTo(9)
    expect(value('y = \\left| x - 5 \\right|', 2)).toBeCloseTo(3)
    expect(value('y = x^2 \\{-2 \\le x \\le 2\\}', 2)).toBeCloseTo(4)
    expect(value('y = x^2 \\{-2 \\le x \\le 2\\}', 3)).toBeNaN()
    const disk = compileExpression('x^2 + y^2 \\le 9')
    expect(disk.error).toBeUndefined()
    expect(disk.inequality?.contains(0, 3)).toBe(true)
    expect(disk.inequality?.contains(4, 0)).toBe(false)
    expect(value('y = \\frac{d}{dx}(x^3)', 2)).toBeCloseTo(12, 3)
    expect(value('y = \\frac{d}{dx}(\\sin(x^2))', 0)).toBeCloseTo(0, 3)
    expect(value('y = \\int_{0}^{x} t dt', 2)).toBeCloseTo(2, 3)
    expect(value('y = \\sum_{j=1}^{4} j^2')).toBe(30)
    expect(value('y = \\sum_{j=1}^{3} (j + 1)^2')).toBe(29)
  })
  it('formats expressions into Desmos-compatible LaTeX', async () => {
    const { mathToLatex } = await import('./latex.ts')
    expect(mathToLatex('y = a*sin(x)')).toContain('\\sin')
    expect(mathToLatex('y = derivative(x^3, x)')).toBe('y = \\frac{d}{dx}\\left({ x}^{3}\\right)')
    expect(mathToLatex('y = integral(t, t, 0, x)')).toBe('y = \\int_{0}^{ x} \\mathrm{t}\\,dt')
    expect(mathToLatex('y = sum(j^2, j, 1, 4)')).toBe('y = \\sum_{j=1}^{4} { j}^{2}')
  })
  it('generates Overleaf pgfplots TeX code for workspaces', async () => {
    const { generateOverleafTex } = await import('./texExport.ts')
    const tex = generateOverleafTex(
      {
        expressions: [
          { id: '1', text: 'y = a*sin(x)', color: '#7c3aed', visible: true },
          { id: '2', text: 'x^2 + y^2 = 4', color: '#7160e8', visible: true },
          { id: '3', text: 'r = 2*cos(theta)', color: '#10b981', visible: true },
          { id: '4', text: 'y = |x|', color: '#f59e0b', visible: true },
          { id: '5', text: 'y = \\frac{d}{dx}(x^3)', color: '#ef4444', visible: true },
          { id: '6', text: '\\sqrt{x} \\sin(x)', color: '#06b6d4', visible: true },
          { id: '7', text: 'y = 2x', color: '#8b5cf6', visible: true },
        ],
        parameters: { a: 2 },
        dimension: '2d',
      },
      { x: 0, y: 0, scale: 65 },
      { width: 800, height: 600 },
      true,
    )
    expect(tex).toContain('\\usepackage{pgfplots}')
    expect(tex).toContain('trig format=rad')
    expect(tex).toContain('{2 * sin(x)}')
    expect(tex).toContain('{2 * x}')
    expect(tex).toContain('({2*cos(\\t)}, {2*sin(\\t)})')
    expect(tex).toContain('({(2 * cos((\\t)))*cos(\\t)}, {(2 * cos((\\t)))*sin(\\t)})')
    expect(tex).toContain('{abs(x)}')
    expect(tex).not.toContain('{|x|}')
    expect(tex).not.toContain('{sqrt(x) sin(x)}')
    expect(tex).toContain('coordinates {')
  })
  it('supports integral shading, vector/slope fields, 3D parametric/implicit, and SVG export', async () => {
    const shaded = compileExpression('\\int_{0}^{2} x^2 dx')
    expect(shaded.error).toBeUndefined()
    expect(shaded.integralShading?.lower).toBe(0)
    expect(shaded.integralShading?.upper).toBe(2)
    expect(shaded.integralShading?.fn(2)).toBeCloseTo(4)

    const slope = compileExpression('dy/dx = x - y')
    expect(slope.slopeField).toBe(true)
    expect(slope.vectorField?.(3, 1)).toEqual([1, 2])

    const vfield = compileExpression('field(-y, x)')
    expect(vfield.vectorField?.(2, 5)).toEqual([-5, 2])

    const helix = compileExpression('(cos(t), sin(t), t/3)')
    expect(helix.curve3d?.(0)).toEqual([1, 0, 0])

    const { generateSvgExport } = await import('./svgExport.ts')
    const svg = generateSvgExport(800, 600, { x: 0, y: 0, scale: 65 }, [
      { ...shaded, color: '#7c3aed', visible: true },
      { ...slope, color: '#10b981', visible: true },
    ], true)
    expect(svg).toContain('<svg ')
    expect(svg).toContain('<polygon ')
    expect(svg).toContain('</svg>')
  })
  it('supports imaginary and complex numbers on the Argand plane', () => {
    const pt = compileExpression('3 + 4*i')
    expect(pt.error).toBeUndefined()
    expect(pt.points).toEqual([[3, 4]])
    expect(pt.label).toContain('3 + 4i')

    expect(value('i^2')).toBeCloseTo(-1)
    expect(value('e^(i*pi)')).toBeCloseTo(-1)
    expect(value('abs(3 + 4*i)')).toBeCloseTo(5)
    expect(value('re(3 + 4*i)')).toBe(3)
    expect(value('im(3 + 4*i)')).toBe(4)

    const argandCircle = compileExpression('e^(i*t)')
    expect(argandCircle.curve?.(0)?.[0]).toBeCloseTo(1)
    expect(argandCircle.curve?.(Math.PI / 2)?.[1]).toBeCloseTo(1)

    const disk = compileExpression('abs(x + i*y) = 2')
    expect(disk.implicit).toBe(true)
    expect(disk.evaluate?.(2, 0)).toBeCloseTo(0)

    const euler = compileExpression('y = e^(i*x)')
    expect(euler.error).toBeUndefined()
    expect(euler.complexPair).toBe(true)
    const vals = euler.evaluateSeries?.(Math.PI / 2, 0)
    expect(vals?.[0]).toBeCloseTo(0)
    expect(vals?.[1]).toBeCloseTo(1)

    expect(value('y = \\cosh^2(x) - \\sinh^2(x)', 1.5)).toBeCloseTo(1)
    expect(value('y = sech(x)', 0)).toBeCloseTo(1)
    expect(value('y = coth(x)', 1)).toBeCloseTo(1 / Math.tanh(1))
    expect(value('re(sinh(1 + i))')).toBeCloseTo(Math.sinh(1) * Math.cos(1))
    expect(value('im(cosh(1 + i))')).toBeCloseTo(Math.sinh(1) * Math.sin(1))
  })
  it('supports 2D and 3D vectors and vector operations', () => {
    const v2 = compileExpression('vector(3, 4)')
    expect(v2.error).toBeUndefined()
    expect(v2.vectors).toEqual([{ from: [0, 0], to: [3, 4] }])

    const vSeg = compileExpression('vec([1, 2], [4, 6])')
    expect(vSeg.vectors).toEqual([{ from: [1, 2], to: [4, 6] }])

    const v3 = compileExpression('vector(1, 2, 3)')
    expect(v3.vectors3d).toEqual([{ from: [0, 0, 0], to: [1, 2, 3] }])

    const angleVec = compileExpression('\\langle 2, 5 \\rangle')
    expect(angleVec.vectors).toEqual([{ from: [0, 0], to: [2, 5] }])

    expect(value('norm([3, 4])')).toBeCloseTo(5)
    expect(value('mag(vector(3, 4))')).toBeCloseTo(5)
    expect(value('dot(cross([1, 0, 0], [0, 1, 0]), [0, 0, 1])')).toBeCloseTo(1)
  })
})
