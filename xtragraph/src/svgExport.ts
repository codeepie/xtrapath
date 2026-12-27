import type { View } from './graph'
import { gridValues, traceImplicit, type Point, type RenderExpression } from './rendering'

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function generateSvgExport(
  width: number,
  height: number,
  view: View,
  expressions: RenderExpression[],
  grid: boolean,
  theme: 'light' | 'dark' = 'light',
): string {
  const isDark = theme === 'dark'
  const w = Math.max(200, Math.round(width || 800))
  const h = Math.max(200, Math.round(height || 600))
  const sx = (x: number) => w / 2 + (x - view.x) * view.scale
  const sy = (y: number) => h / 2 - (y - view.y) * view.scale
  const wx = (px: number) => (px - w / 2) / view.scale + view.x
  const wy = (py: number) => (h / 2 - py) / view.scale + view.y
  const f = (n: number) => Number(n.toFixed(2))

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`,
    `  <rect width="${w}" height="${h}" fill="${isDark ? '#0e111d' : '#fcfcfe'}"/>`,
  ]

  // Integral shading
  for (const expression of expressions) {
    if (!expression.visible || !expression.integralShading) continue
    const { fn, lower, upper } = expression.integralShading
    const pts: string[] = [`${f(sx(lower))},${f(sy(0))}`]
    const steps = 140
    for (let i = 0; i <= steps; i++) {
      const x = lower + ((upper - lower) * i) / steps
      const y = fn(x)
      if (Number.isFinite(y)) pts.push(`${f(sx(x))},${f(sy(y))}`)
    }
    pts.push(`${f(sx(upper))},${f(sy(0))}`)
    parts.push(`  <polygon points="${pts.join(' ')}" fill="${esc(expression.color)}" fill-opacity="0.2" stroke="none"/>`)
  }

  // Grid
  const base = 10 ** Math.floor(Math.log10(75 / view.scale))
  const ratio = 75 / view.scale / base
  const step = base * (ratio < 2 ? 1 : ratio < 5 ? 2 : 5)
  if (grid) {
    for (const minor of [true, false]) {
      const unit = minor ? step / 5 : step
      const stroke = isDark ? (minor ? '#1c2238' : '#2a3352') : (minor ? '#f0eff5' : '#e3e1ec')
      const lines: string[] = []
      for (const x of gridValues(wx(0), wx(w), unit)) lines.push(`M${f(sx(x))},0 L${f(sx(x))},${h}`)
      for (const y of gridValues(wy(h), wy(0), unit)) lines.push(`M0,${f(sy(y))} L${w},${f(sy(y))}`)
      if (lines.length) parts.push(`  <path d="${lines.join(' ')}" stroke="${stroke}" stroke-width="1" fill="none"/>`)
    }
  }

  // Axes
  parts.push(`  <path d="M0,${f(sy(0))} L${w},${f(sy(0))} M${f(sx(0))},0 L${f(sx(0))},${h}" stroke="${isDark ? '#94a3b8' : '#a4a0b3'}" stroke-width="1.3" fill="none"/>`)

  // Tick labels
  const fmt = (n: number) => Number(n.toPrecision(9)).toString()
  for (const x of gridValues(wx(0), wx(w), step)) {
    if (Math.abs(x) > step / 100) {
      const tx = f(sx(x))
      const ty = f(Math.min(h - 12, Math.max(20, sy(0) + 20)))
      parts.push(`  <text x="${tx}" y="${ty}" font-family="system-ui, sans-serif" font-size="11" fill="#8b879b" text-anchor="middle">${esc(fmt(x))}</text>`)
    }
  }
  for (const y of gridValues(wy(h), wy(0), step)) {
    if (Math.abs(y) > step / 100) {
      const tx = f(Math.min(w - 12, Math.max(30, sx(0) - 12)))
      const ty = f(sy(y) + 4)
      parts.push(`  <text x="${tx}" y="${ty}" font-family="system-ui, sans-serif" font-size="11" fill="#8b879b" text-anchor="end">${esc(fmt(y))}</text>`)
    }
  }

  // Expressions
  for (const expression of expressions) {
    if (!expression.visible) continue
    if (expression.points) {
      for (const [x, y] of expression.points) {
        const px = sx(x), py = sy(y)
        if (Number.isFinite(px + py)) parts.push(`  <circle cx="${f(px)}" cy="${f(py)}" r="4.5" fill="${esc(expression.color)}"/>`)
      }
      continue
    }
    if (expression.vectors) {
      for (const vec of expression.vectors) {
        const x0 = sx(vec.from[0]), y0 = sy(vec.from[1])
        const x1 = sx(vec.to[0]), y1 = sy(vec.to[1])
        if (![x0, y0, x1, y1].every(Number.isFinite)) continue
        const ang = Math.atan2(y1 - y0, x1 - x0), head = 11
        const hx1 = x1 - head * Math.cos(ang - 0.42), hy1 = y1 - head * Math.sin(ang - 0.42)
        const hx2 = x1 - head * Math.cos(ang + 0.42), hy2 = y1 - head * Math.sin(ang + 0.42)
        parts.push(`  <line x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}" stroke="${esc(expression.color)}" stroke-width="2.6" stroke-linecap="round"/>`)
        parts.push(`  <polygon points="${f(x1)},${f(y1)} ${f(hx1)},${f(hy1)} ${f(hx2)},${f(hy2)}" fill="${esc(expression.color)}"/>`)
      }
      continue
    }
    if (expression.vectorField) {
      const spacing = 38
      const d: string[] = []
      for (let py = spacing / 2; py < h; py += spacing) {
        for (let px = spacing / 2; px < w; px += spacing) {
          const vec = expression.vectorField(wx(px), wy(py))
          if (!vec) continue
          const mag = Math.hypot(vec[0], vec[1])
          if (!Number.isFinite(mag) || mag < 1e-9) continue
          const len = expression.slopeField ? 14 : Math.min(18, 6 + Math.log1p(mag) * 4)
          const ux = (vec[0] / mag) * len, uy = (-vec[1] / mag) * len
          d.push(`M${f(px - ux * 0.5)},${f(py - uy * 0.5)} L${f(px + ux * 0.5)},${f(py + uy * 0.5)}`)
        }
      }
      if (d.length) parts.push(`  <path d="${d.join(' ')}" stroke="${esc(expression.color)}" stroke-width="1.6" stroke-opacity="0.82" fill="none"/>`)
      continue
    }
    if (!expression.evaluate && !expression.curve) continue
    const dash = expression.inequality?.strict ? ' stroke-dasharray="6 5"' : ''
    const d: string[] = []
    if (expression.curve) {
      const [min, max] = expression.range ?? [0, 2 * Math.PI]
      let prev: Point | null = null
      const samples = expression.costly ? 400 : 1200
      for (let i = 0; i <= samples; i++) {
        const pt = expression.curve(min + ((max - min) * i) / samples)
        const px: Point | null = pt ? [sx(pt[0]), sy(pt[1])] : null
        if (!px || !px.every(Number.isFinite)) { prev = null; continue }
        if (prev && Math.hypot(px[0] - prev[0], px[1] - prev[1]) < Math.max(w, h) / 2) {
          d.push(`L${f(px[0])},${f(px[1])}`)
        } else {
          d.push(`M${f(px[0])},${f(px[1])}`)
        }
        prev = px
      }
    } else if (expression.implicit) {
      for (const [a, b] of traceImplicit(expression.evaluate!, w, h, view)) {
        d.push(`M${f(a[0])},${f(a[1])} L${f(b[0])},${f(b[1])}`)
      }
    } else {
      const last: number[] = []
      const stepPx = expression.costly ? 3 : 1
      for (let px = 0; px <= w; px += stepPx) {
        const values = expression.evaluateSeries ? expression.evaluateSeries(wx(px), 0) : [expression.evaluate!(wx(px), 0)]
        for (let i = 0; i < Math.max(last.length, values.length); i++) {
          const y = sy(values[i])
          if (!Number.isFinite(y) || y < -h * 2 || y > h * 3) { last[i] = NaN; continue }
          if (Number.isFinite(last[i]) && Math.abs(y - last[i]) <= h / 2) {
            d.push(`M${f(px - stepPx)},${f(last[i])} L${f(px)},${f(y)}`)
          }
          last[i] = y
        }
      }
    }
    if (d.length) parts.push(`  <path d="${d.join(' ')}" stroke="${esc(expression.color)}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"${dash} fill="none"/>`)
  }

  parts.push('</svg>')
  return parts.join('\n')
}

