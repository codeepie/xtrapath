import type { MathSymbols } from './graph.ts'

export const fitTypes = ['none', 'linear', 'quadratic', 'cubic', 'exponential', 'logarithmic', 'power'] as const
export type FitType = typeof fitTypes[number]
export interface DataRow { x: string; y: string }
export interface DataTable { id: string; name: string; color: string; visible: boolean; rows: DataRow[]; fit: FitType }
export const maxTables = 6
export const maxRows = 200
export const dataValueLimit = 1e12

export function cellNumber(text: string): number | null {
  if (!text.trim() || !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text.trim())) return null
  const value = Number(text)
  return Number.isFinite(value) && Math.abs(value) <= dataValueLimit ? value : null
}
export function tablePoints(table: DataTable): [number, number][] {
  return table.rows.flatMap(row => {
    const x = cellNumber(row.x), y = cellNumber(row.y)
    return x !== null && y !== null ? [[x, y] as [number, number]] : []
  })
}
export function tableSymbols(tables: DataTable[]): MathSymbols {
  return Object.fromEntries(tables.flatMap((table, i) => {
    const points = tablePoints(table)
    return [[`x_${i + 1}`, points.map(p => p[0])], [`y_${i + 1}`, points.map(p => p[1])]]
  }))
}
export function validateTables(value: unknown): DataTable[] {
  if (!Array.isArray(value) || value.length > maxTables) throw Error('Invalid data tables.')
  const ids = new Set<string>()
  return value.map(raw => {
    const table = raw as DataTable
    if (!table || typeof table.id !== 'string' || table.id.length > 100 || ids.has(table.id) || typeof table.name !== 'string' || table.name.length > 80 || !/^#[0-9a-f]{6}$/i.test(table.color) || typeof table.visible !== 'boolean' || !fitTypes.includes(table.fit) || !Array.isArray(table.rows) || table.rows.length > maxRows || !table.rows.every(row => row && typeof row.x === 'string' && row.x.length <= 32 && typeof row.y === 'string' && row.y.length <= 32)) throw Error('Invalid data table.')
    ids.add(table.id)
    // Preserve short drafts, but discard all unrelated imported properties.
    return { id: table.id, name: table.name, color: table.color, visible: table.visible, fit: table.fit, rows: table.rows.map(row => ({ x: row.x, y: row.y })) }
  })
}
export function parseCsv(text: string): DataRow[] {
  if (text.length > 65536) throw Error('CSV must be smaller than 64 KB.')
  const lines = text.trim().split(/\r?\n/).filter(line => line.trim())
  if (!lines.length) throw Error('Paste two columns of x,y values.')
  const rows: DataRow[] = []
  for (const [index, line] of lines.entries()) {
    const delimiter = line.includes(',') ? ',' : line.includes(';') ? ';' : line.includes('\t') ? '\t' : /\s+/
    const cells = line.trim().split(delimiter).map(cell => cell.trim().replace(/^"(.*)"$/, '$1'))
    if (index === 0 && cells.length === 2 && /^(x|x_\d+)$/i.test(cells[0]) && /^(y|y_\d+)$/i.test(cells[1])) continue
    if (cells.length !== 2 || cells.some(cell => cell.length > 32 || cellNumber(cell) === null)) throw Error(`CSV row ${index + 1} needs two finite numbers within ±10¹².`)
    rows.push({ x: cells[0], y: cells[1] })
    if (rows.length > maxRows) throw Error(`Use at most ${maxRows} rows per table.`)
  }
  if (!rows.length) throw Error('CSV has no numeric rows.')
  return rows
}

export interface Regression { predict: (x: number) => number; equation: string; rSquared: number | null; points: number; coefficients: number[] }
export function regress(points: [number, number][], type: FitType): Regression | null {
  if (type === 'none') return null
  const degree = type === 'quadratic' ? 2 : type === 'cubic' ? 3 : 1
  if (points.length < degree + 1 || points.some(point => !point.every(Number.isFinite))) throw Error(`This fit needs at least ${degree + 1} complete points.`)
  if (['logarithmic', 'power'].includes(type) && points.some(([x]) => x <= 0)) throw Error('This fit requires all x values to be positive.')
  if (['exponential', 'power'].includes(type) && points.some(([, y]) => y <= 0)) throw Error('This fit requires all y values to be positive.')
  const xs = points.map(([x]) => ['logarithmic', 'power'].includes(type) ? Math.log(x) : x)
  const ys = points.map(([, y]) => ['exponential', 'power'].includes(type) ? Math.log(y) : y)
  const center = xs.reduce((a, b) => a + b, 0) / xs.length
  const scale = Math.max(...xs.map(x => Math.abs(x - center)))
  if (!Number.isFinite(scale) || scale === 0) throw Error('A fit needs distinct x values.')
  const normalized = xs.map(x => (x - center) / scale), columns = degree + 1
  const q: number[][] = [], r: number[][] = Array.from({ length: columns }, () => Array(columns).fill(0))
  // Scaled, twice-reorthogonalized QR avoids the instability of normal equations.
  for (let j = 0; j < columns; j++) {
    const v = normalized.map(x => x ** j)
    for (let pass = 0; pass < 2; pass++) for (let k = 0; k < j; k++) {
      const projection = v.reduce((sum, value, i) => sum + value * q[k][i], 0)
      r[k][j] += projection
      for (let i = 0; i < v.length; i++) v[i] -= projection * q[k][i]
    }
    r[j][j] = Math.hypot(...v)
    if (r[j][j] < 1e-10) throw Error('These x values cannot determine a unique fit. Add distinct points or choose a lower degree.')
    q.push(v.map(value => value / r[j][j]))
  }
  const coefficients = q.map(column => column.reduce((sum, value, i) => sum + value * ys[i], 0))
  for (let j = columns - 1; j >= 0; j--) {
    for (let k = j + 1; k < columns; k++) coefficients[j] -= r[j][k] * coefficients[k]
    coefficients[j] /= r[j][j]
  }
  const predict = (x: number) => {
    if (!Number.isFinite(x) || ['logarithmic', 'power'].includes(type) && x <= 0) return NaN
    const u = ((['logarithmic', 'power'].includes(type) ? Math.log(x) : x) - center) / scale
    let value = coefficients[degree]
    for (let i = degree - 1; i >= 0; i--) value = value * u + coefficients[i]
    return ['exponential', 'power'].includes(type) ? Math.exp(value) : value
  }
  const mean = points.reduce((sum, [, y]) => sum + y, 0) / points.length
  const total = points.reduce((sum, [, y]) => sum + (y - mean) ** 2, 0)
  const residual = points.reduce((sum, [x, y]) => sum + (y - predict(x)) ** 2, 0)
  if (!coefficients.every(Number.isFinite) || !Number.isFinite(residual)) throw Error('The fit exceeds the finite numeric range.')
  const number = (value: number) => `(${Number(value.toPrecision(12))})`
  const variable = ['logarithmic', 'power'].includes(type) ? 'ln(x)' : 'x'
  const u = `((${variable}-${number(center)})/${number(scale)})`
  const polynomial = coefficients.map((value, i) => `${number(value)}${i ? `*${u}${i > 1 ? `^${i}` : ''}` : ''}`).join('+')
  return { predict, equation: `y = ${['exponential', 'power'].includes(type) ? `exp(${polynomial})` : polynomial}`, rSquared: total > 0 ? 1 - residual / total : null, points: points.length, coefficients }
}
