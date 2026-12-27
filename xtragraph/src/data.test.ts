import { describe, expect, it } from 'vitest'
import { cellNumber, parseCsv, regress, tablePoints, tableSymbols, validateTables, type DataTable, type FitType } from './data'
import { compileExpression } from './graph'
import { initialWorkspace, parseWorkspace } from './workspace'

const table: DataTable = { id: 't1', name: 'Data', color: '#39a99c', visible: true, fit: 'none', rows: [{ x: '0', y: '1' }, { x: '1', y: '3' }, { x: '2', y: '5' }] }
describe('data tables', () => {
  it('accepts finite decimal/scientific notation and excludes incomplete invalid pairs', () => {
    expect(cellNumber('-1.5e2')).toBe(-150)
    for (const text of ['', '-', 'Infinity', 'NaN', '1e999', '0x10', '2*x', '1000000000001']) expect(cellNumber(text)).toBeNull()
    expect(tablePoints({ ...table, rows: [...table.rows, { x: '', y: '9' }, { x: '3', y: 'bad' }] })).toEqual([[0, 1], [1, 3], [2, 5]])
    expect(tableSymbols([table])).toEqual({ x_1: [0, 1, 2], y_1: [1, 3, 5] })
  })
  it('parses CSV, whitespace, quoted numeric fields and optional headers', () => {
    expect(parseCsv('x,y\n0, 1\n1,3')).toEqual(table.rows.slice(0, 2))
    expect(parseCsv('0\t1\n1\t3')).toEqual(table.rows.slice(0, 2))
    expect(parseCsv('"x","y"\r\n"0","1"\r\n"1","3"')).toEqual(table.rows.slice(0, 2))
    expect(parseCsv('0 1\n1 3')).toEqual(table.rows.slice(0, 2))
  })
  it('rejects oversized/malformed CSV rather than quietly replacing valid data', () => {
    for (const text of ['', 'x,y', '1,2,3', '1,NaN', '1,', 'bad,data', Array(201).fill('1,2').join('\n'), 'x'.repeat(65537)]) expect(() => parseCsv(text)).toThrow()
  })
  it('persists table drafts and fit choices, preserving old workspace formats', () => {
    const workspace = { ...initialWorkspace, tables: [{ ...table, fit: 'linear', rows: [...table.rows, { x: '-', y: '' }] }] }
    expect(parseWorkspace(JSON.parse(JSON.stringify(workspace)))).toEqual(workspace)
    expect(parseWorkspace(initialWorkspace).tables).toBeUndefined()
    expect(parseWorkspace(initialWorkspace.expressions).expressions).toEqual(initialWorkspace.expressions)
  })
  it('rejects malformed table state and duplicates', () => {
    for (const tables of [null, {}, Array(7).fill(table), [table, table], [{ ...table, rows: Array(201).fill({ x: '1', y: '2' }) }], [{ ...table, fit: 'arbitrary' }], [{ ...table, rows: [{ x: 1, y: '2' }] }], [{ ...table, color: 'red' }]]) expect(() => validateTables(tables)).toThrow()
  })
})

describe('stable regression', () => {
  it('fits a line, reports R², and emits an executable equation', () => {
    const fit = regress(tablePoints(table), 'linear')!
    expect(fit.predict(4)).toBeCloseTo(9, 10)
    expect(fit.rSquared).toBeCloseTo(1)
    expect(compileExpression(fit.equation).evaluate?.(4, 0)).toBeCloseTo(9, 9)
  })
  it.each([['quadratic', (x: number) => 2 * x * x - 3 * x + 4], ['cubic', (x: number) => x ** 3 - 2 * x ** 2 + x + 4]] as [FitType, (x: number) => number][])('fits %s polynomial curves', (type, fn) => {
    const points: [number, number][] = [-2, -1, 0, 1, 2, 3].map(x => [x, fn(x)])
    const fit = regress(points, type)!
    expect(fit.predict(1.5)).toBeCloseTo(fn(1.5), 9)
    expect(fit.rSquared).toBeCloseTo(1)
    expect(compileExpression(fit.equation).evaluate?.(1.5, 0)).toBeCloseTo(fn(1.5), 8)
  })
  it.each([['exponential', (x: number) => 3 * Math.exp(0.4 * x)], ['logarithmic', (x: number) => 2 * Math.log(x) + 5], ['power', (x: number) => 4 * x ** 1.5]] as [FitType, (x: number) => number][])('fits positive-domain %s models', (type, fn) => {
    const fit = regress([1, 2, 3, 4, 5].map(x => [x, fn(x)]), type)!
    expect(fit.predict(2.5)).toBeCloseTo(fn(2.5), 9)
    expect(fit.rSquared).toBeCloseTo(1)
    expect(compileExpression(fit.equation).evaluate?.(2.5, 0)).toBeCloseTo(fn(2.5), 8)
  })
  it('remains stable for large-offset x values', () => {
    const points: [number, number][] = [0, 1, 2, 3, 4].map(u => [1e9 + u, 2 * u * u - u + 3])
    const fit = regress(points, 'quadratic')!
    expect(fit.predict(1e9 + 1.5)).toBeCloseTo(6, 8)
    expect(compileExpression(fit.equation).evaluate?.(1e9 + 1.5, 0)).toBeCloseTo(6, 7)
  })
  it('rejects invalid domains, insufficient/rank-deficient data and flags constant-y R²', () => {
    expect(regress([[0, 1], [1, 1]], 'linear')?.rSquared).toBeNull()
    expect(regress([], 'none')).toBeNull()
    for (const [points, type] of [[[[1, 1]], 'linear'], [[[1, 1], [1, 2]], 'linear'], [[[1, 1], [1, 2], [2, 3]], 'quadratic'], [[[0, 1], [1, 2]], 'logarithmic'], [[[1, 0], [2, 1]], 'power'], [[[1, -1], [2, 2]], 'exponential']] as [[number, number][], FitType][]) expect(() => regress(points, type)).toThrow()
  })
})
