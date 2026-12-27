import type { CompiledExpression, View } from './graph'

export type Point = [number, number]
export type Segment = [Point, Point]
type Evaluate = (x: number, y: number) => number
export interface RenderExpression extends CompiledExpression { color: string; visible: boolean }
export const minScale = 8
export const maxScale = 800

export function zoomView(view: View, factor: number, px = 0, py = 0): View {
  if (!Number.isFinite(factor) || factor <= 0 || !Number.isFinite(px) || !Number.isFinite(py)) return view
  const scale = Math.max(minScale, Math.min(maxScale, view.scale * factor))
  return { scale, x: view.x + px / view.scale - px / scale, y: view.y - py / view.scale + py / scale }
}

export function gridValues(min: number, max: number, step: number): number[] {
  if (![min, max, step].every(Number.isFinite) || step <= 0 || max < min) return []
  const start = Math.ceil(min / step)
  const count = Math.max(0, Math.min(2000, Math.floor(max / step) - start + 1))
  // Integer-index iteration cannot stall when adding step loses floating-point precision.
  return Array.from({ length: count }, (_, index) => (start + index) * step)
}

const implicitCache = new WeakMap<Evaluate, { key: string; segments: Segment[] }>()

/** Adaptive marching squares: find thin contours hidden between same-sign corners. */
export function traceImplicit(evaluate: Evaluate, width: number, height: number, view: View): Segment[] {
  const cacheKey = `${width}:${height}:${view.x}:${view.y}:${view.scale}`
  const cached = implicitCache.get(evaluate)
  if (cached && cached.key === cacheKey) return cached.segments
  const cell = 8
  const segments: Segment[] = []
  const cache = new Map<number, number>()
  const stride = 32 * (Math.ceil(width / cell) * cell + cell) + 1
  const sample = (x: number, y: number) => {
    const key = Math.round(y * 32) * stride + Math.round(x * 32)
    const saved = cache.get(key)
    if (saved !== undefined) return saved
    const value = evaluate((x - width / 2) / view.scale + view.x, (height / 2 - y) / view.scale + view.y)
    cache.set(key, value)
    return value
  }
  const visit = (x: number, y: number, size: number) => {
    const half = size / 2
    const points: Point[] = [[x, y], [x + size, y], [x + size, y + size], [x, y + size]]
    const values = points.map(([px, py]) => sample(px, py))
    if (size > 0.0625) {
      const mids = [sample(x + half, y), sample(x + size, y + half), sample(x + half, y + size), sample(x, y + half)]
      const center = sample(x + half, y + half)
      const all = [...values, ...mids, center]
      const finite = all.filter(Number.isFinite)
      if (!finite.length) return
      if (finite.length === all.length && finite.every(value => value === 0)) return
      const min = Math.min(...finite), max = Math.max(...finite)
      const edgeError = mids.map((value, i) => Math.abs(value - (values[i] + values[(i + 1) % 4]) / 2))
      const error = Math.max(Math.abs(center - values.reduce((a, b) => a + b, 0) / 4), ...edgeError)
      // Curvature/interpolation error reveals a narrow trough even if no corner crosses zero.
      const possible = min <= 0 && max >= 0 || !Number.isFinite(error) || Math.min(Math.abs(min), Math.abs(max)) <= error * 2
      if (!possible) return
      const cornerCrossing = values.every(Number.isFinite) && Math.min(...values) <= 0 && Math.max(...values) >= 0
      if (size > 0.5 || !cornerCrossing) {
        visit(x, y, half); visit(x + half, y, half); visit(x + half, y + half, half); visit(x, y + half, half)
        return
      }
    }
    const hits: (Point | null)[] = values.map((value, i) => {
      const j = (i + 1) % 4, other = values[j]
      if (!Number.isFinite(value) || !Number.isFinite(other) || (value < 0) === (other < 0)) return null
      let lo = 0, hi = 1, left = value
      // Refine roots instead of linearly interpolating across absolute-value corners/poles.
      for (let n = 0; n < 8; n++) {
        const mid = (lo + hi) / 2
        const f = evaluate((points[i][0] + mid * (points[j][0] - points[i][0]) - width / 2) / view.scale + view.x, (height / 2 - points[i][1] - mid * (points[j][1] - points[i][1])) / view.scale + view.y)
        if (!Number.isFinite(f)) return null
        if ((f < 0) === (left < 0)) { lo = mid; left = f } else hi = mid
      }
      const t = (lo + hi) / 2
      const point: Point = [points[i][0] + t * (points[j][0] - points[i][0]), points[i][1] + t * (points[j][1] - points[i][1])]
      const residual = evaluate((point[0] - width / 2) / view.scale + view.x, (height / 2 - point[1]) / view.scale + view.y)
      if (!Number.isFinite(residual) || Math.abs(residual) > Math.max(Math.abs(value), Math.abs(other)) * 0.05 + 1e-9) return null
      return point
    })
    const crossings = hits.filter((point): point is Point => point !== null)
    if (crossings.length === 2) segments.push([crossings[0], crossings[1]])
    else if (crossings.length === 4) {
      // Resolve ambiguous saddle cells using their center sign.
      const centerNegative = sample(x + half, y + half) < 0
      const pairs = centerNegative === (values[0] < 0) ? [[0, 1], [2, 3]] : [[0, 3], [1, 2]]
      for (const [a, b] of pairs) segments.push([crossings[a], crossings[b]])
    }
  }
  for (let y = 0; y < height; y += cell) for (let x = 0; x < width; x += cell) visit(x, y, cell)
  implicitCache.set(evaluate, { key: cacheKey, segments })
  return segments
}

export function drawGraph(
  canvas: HTMLCanvasElement,
  buffer: HTMLCanvasElement,
  width: number,
  height: number,
  view: View,
  expressions: RenderExpression[],
  grid: boolean,
  drawProgress = 1,
  theme: 'light' | 'dark' = 'light',
) {
  const progress = Math.max(0, Math.min(1, drawProgress))
  const isDark = theme === 'dark'
  if (width <= 0 || height <= 0 || !Number.isFinite(width * height)) return
  // Avoid GPU/backing-store allocation churn on every zoom, and bound high-DPR memory.
  const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(16_000_000 / (width * height)))
  const bw = Math.max(1, Math.round(width * dpr)), bh = Math.max(1, Math.round(height * dpr))
  if (buffer.width !== bw || buffer.height !== bh) { buffer.width = bw; buffer.height = bh }
  const ctx = buffer.getContext('2d')
  const output = canvas.getContext('2d')
  if (!ctx || !output) return
  ctx.setTransform(bw / width, 0, 0, bh / height, 0, 0)
  ctx.fillStyle = isDark ? '#0e111d' : '#fcfcfe'; ctx.fillRect(0, 0, width, height)
  const sx = (x: number) => width / 2 + (x - view.x) * view.scale
  const sy = (y: number) => height / 2 - (y - view.y) * view.scale
  const wx = (x: number) => (x - width / 2) / view.scale + view.x
  const wy = (y: number) => (height / 2 - y) / view.scale + view.y
  // Bounded screen-space shading; restrictions and strict comparisons use the same evaluator.
  for (const expression of expressions) {
    if (!expression.visible || !expression.inequality) continue
    ctx.fillStyle = expression.color; ctx.globalAlpha = 0.14
    const cell = expression.costly ? 8 : 4
    for (let py = 0; py < height; py += cell) {
      let start = -1
      for (let px = 0; px <= width + cell; px += cell) {
        const inside = px < width && expression.inequality.contains(wx(px + cell / 2), wy(py + cell / 2))
        if (inside && start < 0) start = px
        if (!inside && start >= 0) { ctx.fillRect(start, py, px - start, Math.min(cell, height - py)); start = -1 }
      }
    }
    ctx.globalAlpha = 1
  }
  // Visual calculus shading for definite integrals with numeric bounds
  for (const expression of expressions) {
    if (!expression.visible || !expression.integralShading) continue
    const { fn, lower, upper } = expression.integralShading
    const activeUpper = lower + (upper - lower) * progress
    if (activeUpper <= lower) continue
    const steps = 140
    const dx = (activeUpper - lower) / steps
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(sx(lower), sy(0))
    for (let i = 0; i <= steps; i++) {
      const x = lower + i * dx
      const y = fn(x)
      if (Number.isFinite(y)) ctx.lineTo(sx(x), sy(y))
    }
    ctx.lineTo(sx(activeUpper), sy(0))
    ctx.closePath()
    ctx.fillStyle = expression.color
    ctx.globalAlpha = 0.2
    ctx.fill()
    ctx.globalAlpha = 0.85
    ctx.strokeStyle = expression.color
    ctx.lineWidth = 2
    ctx.beginPath()
    for (let i = 0; i <= steps; i++) {
      const x = lower + i * dx
      const y = fn(x)
      if (Number.isFinite(y)) {
        if (i === 0) ctx.moveTo(sx(x), sy(y))
        else ctx.lineTo(sx(x), sy(y))
      }
    }
    ctx.stroke()
    ctx.setLineDash([4, 4])
    ctx.lineWidth = 1.3
    ctx.beginPath()
    ctx.moveTo(sx(lower), sy(0)); ctx.lineTo(sx(lower), sy(fn(lower)))
    ctx.moveTo(sx(activeUpper), sy(0)); ctx.lineTo(sx(activeUpper), sy(fn(activeUpper)))
    ctx.stroke()
    ctx.restore()
  }
  const base = 10 ** Math.floor(Math.log10(75 / view.scale))
  const ratio = 75 / view.scale / base
  const step = base * (ratio < 2 ? 1 : ratio < 5 ? 2 : 5)
  const line = (a: Point, b: Point) => { ctx.moveTo(...a); ctx.lineTo(...b) }
  if (grid) for (const minor of [true, false]) {
    const unit = minor ? step / 5 : step
    ctx.beginPath(); ctx.strokeStyle = isDark ? (minor ? '#1c2238' : '#2a3352') : (minor ? '#f0eff5' : '#e3e1ec'); ctx.lineWidth = 1
    for (const x of gridValues(wx(0), wx(width), unit)) line([sx(x), 0], [sx(x), height])
    for (const y of gridValues(wy(height), wy(0), unit)) line([0, sy(y)], [width, sy(y)])
    ctx.stroke()
  }
  ctx.beginPath(); ctx.strokeStyle = isDark ? '#94a3b8' : '#a4a0b3'; ctx.lineWidth = 1.3
  line([0, sy(0)], [width, sy(0)]); line([sx(0), 0], [sx(0), height]); ctx.stroke()
  ctx.fillStyle = isDark ? '#94a3b8' : '#8b879b'; ctx.font = '11px ui-sans-serif, system-ui'; ctx.textAlign = 'center'
  const format = (n: number) => Number(n.toPrecision(9)).toString()
  for (const x of gridValues(wx(0), wx(width), step)) if (Math.abs(x) > step / 100) ctx.fillText(format(x), sx(x), Math.min(height - 12, Math.max(20, sy(0) + 20)))
  ctx.textAlign = 'right'
  for (const y of gridValues(wy(height), wy(0), step)) if (Math.abs(y) > step / 100) ctx.fillText(format(y), Math.min(width - 12, Math.max(30, sx(0) - 12)), sy(y) + 4)
  if (sx(0) >= 0 && sx(0) <= width && sy(0) >= 0 && sy(0) <= height) ctx.fillText('0', sx(0) - 10, sy(0) + 19)
  for (const expression of expressions) {
    if (!expression.visible) continue
    if (expression.points) {
      ctx.fillStyle = expression.color
      for (const [x, y] of expression.points) {
        const px = sx(x), py = sy(y)
        if (!Number.isFinite(px + py) || px < -6 || px > width + 6 || py < -6 || py > height + 6) continue
        ctx.beginPath(); ctx.arc(px, py, 4.5, 0, Math.PI * 2); ctx.fill()
      }
      continue
    }
    if (expression.vectors) {
      ctx.save()
      ctx.strokeStyle = expression.color
      ctx.fillStyle = expression.color
      ctx.lineWidth = 2.6
      ctx.lineCap = 'round'
      for (const vec of expression.vectors) {
        const x0 = sx(vec.from[0]), y0 = sy(vec.from[1])
        const tx = vec.from[0] + (vec.to[0] - vec.from[0]) * progress
        const ty = vec.from[1] + (vec.to[1] - vec.from[1]) * progress
        const x1 = sx(tx), y1 = sy(ty)
        if (![x0, y0, x1, y1].every(Number.isFinite)) continue
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke()
        if (progress > 0.05) {
          const ang = Math.atan2(y1 - y0, x1 - x0)
          const head = 11
          ctx.beginPath()
          ctx.moveTo(x1, y1)
          ctx.lineTo(x1 - head * Math.cos(ang - 0.42), y1 - head * Math.sin(ang - 0.42))
          ctx.lineTo(x1 - head * Math.cos(ang + 0.42), y1 - head * Math.sin(ang + 0.42))
          ctx.closePath()
          ctx.fill()
        }
        ctx.beginPath(); ctx.arc(x0, y0, 3, 0, Math.PI * 2); ctx.fill()
      }
      ctx.restore()
      continue
    }
    if (expression.vectorField) {
      const spacing = 38
      ctx.save()
      ctx.strokeStyle = expression.color
      ctx.fillStyle = expression.color
      ctx.lineWidth = 1.6
      ctx.globalAlpha = 0.82
      for (let py = spacing / 2; py < height; py += spacing) {
        for (let px = spacing / 2; px < width; px += spacing) {
          const vec = expression.vectorField(wx(px), wy(py))
          if (!vec) continue
          const [vx, vy] = vec
          const mag = Math.hypot(vx, vy)
          if (!Number.isFinite(mag) || mag < 1e-9) continue
          const len = expression.slopeField ? 14 : Math.min(18, 6 + Math.log1p(mag) * 4)
          const ux = (vx / mag) * len
          const uy = (-vy / mag) * len
          const x0 = px - ux * 0.5, y0 = py - uy * 0.5
          const x1 = px + ux * 0.5, y1 = py + uy * 0.5
          ctx.beginPath()
          ctx.moveTo(x0, y0)
          ctx.lineTo(x1, y1)
          ctx.stroke()
          if (!expression.slopeField) {
            const ang = Math.atan2(y1 - y0, x1 - x0)
            ctx.beginPath()
            ctx.moveTo(x1, y1)
            ctx.lineTo(x1 - 5 * Math.cos(ang - 0.5), y1 - 5 * Math.sin(ang - 0.5))
            ctx.lineTo(x1 - 5 * Math.cos(ang + 0.5), y1 - 5 * Math.sin(ang + 0.5))
            ctx.closePath()
            ctx.fill()
          }
        }
      }
      ctx.restore()
      continue
    }
    if (!expression.evaluate && !expression.curve) continue
    ctx.beginPath(); ctx.strokeStyle = expression.color; ctx.lineWidth = 2.6; ctx.lineJoin = 'round'; ctx.lineCap = 'round'
    ctx.setLineDash(expression.inequality?.strict ? [6, 5] : [])
    let penTip: Point | null = null
    if (expression.curve) {
      const [min, max] = expression.range ?? [0, 2 * Math.PI]
      const activeMax = min + (max - min) * progress
      let previous: Point | null = null
      const samples = Math.max(2, Math.round((expression.costly ? 600 : 1800) * progress))
      for (let i = 0; i <= samples; i++) {
        const point = expression.curve(min + (activeMax - min) * i / samples)
        const pixel: Point | null = point ? [sx(point[0]), sy(point[1])] : null
        if (!pixel || !pixel.every(Number.isFinite)) { previous = null; continue }
        if (previous && Math.hypot(pixel[0] - previous[0], pixel[1] - previous[1]) < Math.max(width, height) / 2) line(previous, pixel)
        previous = pixel
        penTip = pixel
      }
    }
    else if (expression.implicit) {
      const segs = traceImplicit(expression.evaluate!, width, height, view)
      const count = Math.floor(segs.length * progress)
      for (let i = 0; i < count; i++) {
        line(segs[i][0], segs[i][1])
        penTip = segs[i][1]
      }
    }
    else {
      const last: number[] = []
      const maxPx = width * progress
      const pxStep = expression.costly ? 3 : 1.25
      for (let px = 0; px <= maxPx; px += pxStep) {
        const values = expression.evaluateSeries ? expression.evaluateSeries(wx(px), 0) : [expression.evaluate!(wx(px), 0)]
        // Never connect separate curves produced by a list.
        for (let i = 0; i < Math.max(last.length, values.length); i++) {
          const y = sy(values[i])
          if (!Number.isFinite(y) || y < -height * 2 || y > height * 3) { last[i] = NaN; continue }
          if (Number.isFinite(last[i]) && Math.abs(y - last[i]) <= height / 2) { ctx.moveTo(px - pxStep, last[i]); ctx.lineTo(px, y) }
          last[i] = y
          if (i === 0 && Number.isFinite(y)) penTip = [px, y]
        }
      }
    }
    ctx.stroke()
    ctx.setLineDash([])
    if (progress < 0.999 && penTip && Number.isFinite(penTip[0] + penTip[1])) {
      ctx.save()
      ctx.fillStyle = expression.color
      ctx.beginPath()
      ctx.arc(penTip[0], penTip[1], 5.5, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = isDark ? '#0e111d' : '#ffffff'
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.restore()
    }
  }
  // Only publish a complete frame. The last finished graph stays visible while working.
  if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh }
  output.setTransform(1, 0, 0, 1, 0, 0)
  output.drawImage(buffer, 0, 0)
  canvas.dataset.renderScale = String(view.scale)
  canvas.dataset.renderWidth = String(width)
  canvas.dataset.renderHeight = String(height)
  canvas.dataset.renderX = String(view.x)
  canvas.dataset.renderY = String(view.y)
}
