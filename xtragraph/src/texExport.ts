import { parse } from 'mathjs'
import { compileExpressions, type View } from './graph'
import { latexToMath, mathToLatex } from './latex'
import { tablePoints, type DataTable } from './data'
import { traceImplicit } from './rendering'
import type { Workspace } from './workspace'

function stripRestriction(raw: string): string {
  return raw.replace(/\{[^{}]+\}\s*$/, '').trim()
}

function replacePipesWithAbs(expr: string): string {
  // Replace |inner| pairs with abs(inner) when non-nested; nested or ambiguous fall back to sampled coordinates
  return expr.replace(/\|([^|]+)\|/g, 'abs($1)')
}

function toPgfSafeFormula(expr: string, replaceParams: (s: string) => string): string | null {
  let s = replaceParams(expr.trim())
  s = replacePipesWithAbs(s)
  if (s.includes('|')) return null
  // Functions / syntax not natively supported by pgfmath or prone to domain errors (sqrt/ln/tan/division) -> use sampled coordinates
  if (/\b(derivative|integral|sum|product|sequence|rootOf|argmin|argmax|sinh|cosh|tanh|sech|csch|coth|asinh|acosh|atanh|asech|acsch|acoth|asin|acos|atan|sec|csc|cot|sinc|cbrt|root|atan2|hypot|factorial|binomial|mod|sign|sqrt|log|ln|tan)\b/.test(s)) {
    return null
  }
  if (/[!%/]/.test(s) || /\{|\}/.test(s)) return null
  try {
    // Normalize implicit multiplication (e.g. "2x" -> "2 * x", "x sin(x)" -> "x * sin(x)")
    const ast = parse(s)
    ast.traverse((node) => {
      const n = node as unknown as { implicit?: boolean }
      if ('implicit' in n) n.implicit = false
    })
    return ast.toString()
  } catch {
    return null
  }
}

function hexToTikzColor(hex: string, index: number): string {
  const clean = hex.replace('#', '')
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `{rgb,255:red,${parseInt(clean.slice(0, 2), 16)};green,${parseInt(clean.slice(2, 4), 16)};blue,${parseInt(clean.slice(4, 6), 16)}}`
  }
  const fallback = ['blue', 'red', 'teal', 'orange', 'purple']
  return fallback[index % fallback.length]
}

function tryMatchCircle(
  lhs: string,
  rhs: string,
  replaceParams: (s: string) => string,
): { cx: string; cy: string; r: string } | null {
  const cleanLhs = lhs.replace(/\s+/g, '')
  const cleanRhs = replaceParams(rhs.trim())
  if (cleanLhs === 'x^2+y^2' || cleanLhs === 'y^2+x^2') {
    const rNum = Number(cleanRhs)
    const r = Number.isFinite(rNum) && rNum >= 0 ? String(Number(Math.sqrt(rNum).toFixed(6))) : `sqrt(${cleanRhs})`
    return { cx: '0', cy: '0', r }
  }
  const shifted = /^\(x([+-][^()]+)\)\^2\+\(y([+-][^()]+)\)\^2$/.exec(cleanLhs)
  if (shifted) {
    const hRaw = shifted[1]
    const kRaw = shifted[2]
    const cx = hRaw.startsWith('-') ? replaceParams(hRaw.slice(1)) : `(-(${replaceParams(hRaw.slice(1))}))`
    const cy = kRaw.startsWith('-') ? replaceParams(kRaw.slice(1)) : `(-(${replaceParams(kRaw.slice(1))}))`
    const rNum = Number(cleanRhs)
    const r = Number.isFinite(rNum) && rNum >= 0 ? String(Number(Math.sqrt(rNum).toFixed(6))) : `sqrt(${cleanRhs})`
    return { cx, cy, r }
  }
  return null
}

function emitSampledFunction(
  evaluate: (x: number, y: number) => number,
  xmin: number,
  xmax: number,
  ymin: number,
  ymax: number,
  color: string,
  texLabel: string,
  plotLines: string[],
) {
  const steps = 200
  const dx = (xmax - xmin) / steps
  const margin = (ymax - ymin) * 2
  const chunks: string[][] = []
  let current: string[] = []
  for (let i = 0; i <= steps; i++) {
    const x = xmin + i * dx
    const y = evaluate(x, 0)
    if (Number.isFinite(y) && y >= ymin - margin && y <= ymax + margin) {
      current.push(`(${Number(x.toFixed(4))},${Number(y.toFixed(4))})`)
    } else if (current.length) {
      chunks.push(current)
      current = []
    }
  }
  if (current.length) chunks.push(current)
  if (!chunks.length) return
  plotLines.push(`    \\addlegendimage{thick, color=${color}}`)
  plotLines.push(`    \\addlegendentry{$${texLabel}$}`)
  for (const chunk of chunks) {
    if (chunk.length >= 2) {
      plotLines.push(`    \\addplot[thick, forget plot, color=${color}] coordinates { ${chunk.join(' ')} };`)
    }
  }
}

function emitSampledCurve(
  curve: (t: number) => [number, number] | null,
  range: [number, number],
  color: string,
  texLabel: string,
  plotLines: string[],
) {
  const [t0, t1] = range
  const steps = 220
  const dt = (t1 - t0) / steps
  const chunks: string[][] = []
  let current: string[] = []
  for (let i = 0; i <= steps; i++) {
    const pt = curve(t0 + i * dt)
    if (pt && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) {
      current.push(`(${Number(pt[0].toFixed(4))},${Number(pt[1].toFixed(4))})`)
    } else if (current.length) {
      chunks.push(current)
      current = []
    }
  }
  if (current.length) chunks.push(current)
  if (!chunks.length) return
  plotLines.push(`    \\addlegendimage{thick, color=${color}}`)
  plotLines.push(`    \\addlegendentry{$${texLabel}$}`)
  for (const chunk of chunks) {
    if (chunk.length >= 2) {
      plotLines.push(`    \\addplot[thick, forget plot, color=${color}] coordinates { ${chunk.join(' ')} };`)
    }
  }
}

export function generateOverleafTex(
  workspace: Workspace,
  view: View,
  size: { width: number; height: number },
  grid: boolean,
): string {
  const is3d = workspace.dimension === '3d'
  const w = size.width || 800
  const h = size.height || 600
  const scale = view.scale || 65
  const halfW = w / (2 * scale)
  const halfH = h / (2 * scale)
  const xmin = Number((view.x - halfW).toFixed(2))
  const xmax = Number((view.x + halfW).toFixed(2))
  const ymin = Number((view.y - halfH).toFixed(2))
  const ymax = Number((view.y + halfH).toFixed(2))

  const paramEntries = Object.entries(workspace.parameters).filter(([, v]) => typeof v === 'number' && Number.isFinite(v))
  const paramMacros = paramEntries
    .map(([k, v]) => `    \\pgfmathsetmacro{\\param${k}}{${v}}`)
    .join('\n')

  const replaceParams = (expr: string): string => {
    let out = expr.replace(/\btau\b/g, '(2*pi)')
    for (const [k, v] of paramEntries) {
      out = out.replace(new RegExp(`\\b${k}\\b`, 'g'), String(v))
    }
    return out
  }

  const compiledList = compileExpressions(
    workspace.expressions.map(e => e.text),
    workspace.parameters,
  )

  const plotLines: string[] = []
  const equationComments: string[] = []

  workspace.expressions.forEach((expr, idx) => {
    if (!expr.visible || !expr.text.trim()) return
    const texLabel = mathToLatex(expr.text)
    equationComments.push(`%   ${idx + 1}. $${texLabel}$`)
    const color = hexToTikzColor(expr.color, idx)
    const rawTrimmed = latexToMath(expr.text).trim()
    const hasRestriction = /\{[^{}]+\}\s*$/.test(rawTrimmed) || rawTrimmed.startsWith('{')
    const normalized = stripRestriction(rawTrimmed)
    const compiled = compiledList[idx]

    // 1. Point literal or point list
    if (compiled?.points?.length) {
      const coords = compiled.points.map(([px, py]) => `(${Number(px.toFixed(4))}, ${Number(py.toFixed(4))})`).join(' ')
      plotLines.push(`    \\addplot[only marks, mark=*, mark size=2.5pt, color=${color}] coordinates { ${coords} };`)
      plotLines.push(`    \\addlegendentry{$${texLabel}$}`)
      return
    }
    // 1b. 2D / 3D Vector arrows
    if (compiled?.vectors?.length) {
      for (const vec of compiled.vectors) {
        plotLines.push(`    \\addplot[-stealth, ultra thick, color=${color}] coordinates {(${vec.from[0]},${vec.from[1]}) (${vec.to[0]},${vec.to[1]})};`)
        plotLines.push(`    \\addlegendentry{$${texLabel}$}`)
      }
      return
    }
    if (compiled?.vectors3d?.length) {
      for (const vec of compiled.vectors3d) {
        plotLines.push(`    \\addplot3[-stealth, ultra thick, color=${color}] coordinates {(${vec.from[0]},${vec.from[1]},${vec.from[2]}) (${vec.to[0]},${vec.to[1]},${vec.to[2]})};`)
        plotLines.push(`    \\addlegendentry{$${texLabel}$}`)
      }
      return
    }

    // 2. Parametric curve: (fx(t), fy(t))
    const ptMatch = /^\(\s*([^,()]+)\s*,\s*([^,()]+)\s*\)$/.exec(normalized)
    if (ptMatch && /\bt\b/.test(normalized)) {
      const fx = !hasRestriction ? toPgfSafeFormula(ptMatch[1], replaceParams)?.replace(/\bt\b/g, '(\\t)') : null
      const fy = !hasRestriction ? toPgfSafeFormula(ptMatch[2], replaceParams)?.replace(/\bt\b/g, '(\\t)') : null
      if (fx && fy) {
        plotLines.push(`    \\addplot[domain=0:2*pi, samples=200, thick, variable=\\t, color=${color}] ({${fx}}, {${fy}});`)
        plotLines.push(`    \\addlegendentry{$${texLabel}$}`)
        return
      }
      if (compiled?.curve) {
        emitSampledCurve(compiled.curve, compiled.range ?? [0, Math.PI * 2], color, texLabel, plotLines)
        return
      }
    }

    // 3. 3D parametric curve: (fx(t), fy(t), fz(t))
    if (compiled?.curve3d) {
      const [t0, t1] = compiled.range ?? [0, Math.PI * 2]
      const coords: string[] = []
      for (let i = 0; i <= 150; i++) {
        const pt = compiled.curve3d(t0 + ((t1 - t0) * i) / 150)
        if (pt) coords.push(`(${Number(pt[0].toFixed(3))},${Number(pt[1].toFixed(3))},${Number(pt[2].toFixed(3))})`)
      }
      if (coords.length >= 2) {
        plotLines.push(`    \\addplot3[thick, color=${color}] coordinates { ${coords.join(' ')} };`)
        plotLines.push(`    \\addlegendentry{$${texLabel}$}`)
      }
      return
    }

    // 3b. 3D surface: z = f(x, y)
    if (is3d && /^\s*z\s*=/.test(normalized)) {
      const rhs = toPgfSafeFormula(normalized.slice(normalized.indexOf('=') + 1), replaceParams)
      if (rhs) {
        plotLines.push(`    \\addplot3[surf, shader=interp, samples=30, domain=-6:6, y domain=-6:6] {${rhs}};`)
        plotLines.push(`    \\addlegendentry{$${texLabel}$}`)
        return
      }
    }

    // 3c. 2D vector / slope field
    if (compiled?.vectorField) {
      plotLines.push(`    \\addlegendimage{thick, color=${color}}`)
      plotLines.push(`    \\addlegendentry{$${texLabel}$}`)
      const nx = 12, ny = 9
      for (let ix = 0; ix <= nx; ix++) {
        for (let iy = 0; iy <= ny; iy++) {
          const px = xmin + ((xmax - xmin) * ix) / nx
          const py = ymin + ((ymax - ymin) * iy) / ny
          const vec = compiled.vectorField(px, py)
          if (!vec) continue
          const mag = Math.hypot(vec[0], vec[1])
          if (!Number.isFinite(mag) || mag < 1e-9) continue
          const scaleLen = Math.min((xmax - xmin) / 28, (ymax - ymin) / 22)
          const dx = (vec[0] / mag) * scaleLen * 0.5
          const dy = (vec[1] / mag) * scaleLen * 0.5
          const arrow = compiled.slopeField ? '' : ', ->'
          plotLines.push(`    \\addplot[thick, forget plot${arrow}, color=${color}] coordinates {(${Number((px - dx).toFixed(3))},${Number((py - dy).toFixed(3))}) (${Number((px + dx).toFixed(3))},${Number((py + dy).toFixed(3))})};`)
        }
      }
      return
    }

    // 3d. Definite integral shading
    if (compiled?.integralShading) {
      const { fn, lower, upper } = compiled.integralShading
      const pts: string[] = [`(${Number(lower.toFixed(4))},0)`]
      for (let i = 0; i <= 100; i++) {
        const x = lower + ((upper - lower) * i) / 100
        const y = fn(x)
        if (Number.isFinite(y)) pts.push(`(${Number(x.toFixed(4))},${Number(y.toFixed(4))})`)
      }
      pts.push(`(${Number(upper.toFixed(4))},0)`)
      plotLines.push(`    \\addplot[fill=${color}, fill opacity=0.2, draw=${color}, thick] coordinates { ${pts.join(' ')} } \\closedcycle;`)
      plotLines.push(`    \\addlegendentry{$${texLabel}$}`)
      return
    }

    // 3e. Shaded inequality region
    if (compiled?.inequality) {
      const dash = compiled.inequality.strict ? ', dashed' : ''
      if (compiled.evaluate) {
        const segments = traceImplicit(compiled.evaluate, w, h, view)
        if (segments.length) {
          const rows: string[] = []
          const step = Math.max(1, Math.ceil(segments.length / 180))
          for (let i = 0; i < segments.length; i += step) {
            const [p1, p2] = segments[i]
            const x1 = Number(((p1[0] - w / 2) / scale + view.x).toFixed(2))
            const y1 = Number(((h / 2 - p1[1]) / scale + view.y).toFixed(2))
            const x2 = Number(((p2[0] - w / 2) / scale + view.x).toFixed(2))
            const y2 = Number(((h / 2 - p2[1]) / scale + view.y).toFixed(2))
            rows.push(`      ${x1} ${y1}`, `      ${x2} ${y2}`, '')
          }
          plotLines.push(`    \\addplot[thick${dash}, color=${color}, empty line=jump] table {\n${rows.join('\n')}    };`)
          plotLines.push(`    \\addlegendentry{$${texLabel}$}`)
          return
        }
      }
    }

    // 4. Equations with '=' (not <=, >=)
    const eqMatch = /^([^<>=]+)=([^=].*)$/.exec(normalized)
    if (eqMatch && !hasRestriction) {
      const lhs = eqMatch[1].trim()
      const rhs = eqMatch[2].trim()

      // 4a. Explicit y = f(x) or f(x) = ...
      if ((lhs === 'y' || /^[a-zA-Z]\w*\(x\)$/.test(lhs)) && !/\by\b/.test(rhs)) {
        const pgfRhs = toPgfSafeFormula(rhs, replaceParams)
        if (pgfRhs) {
          plotLines.push(`    \\addplot[domain=${xmin}:${xmax}, samples=200, thick, color=${color}] {${pgfRhs}};`)
          plotLines.push(`    \\addlegendentry{$${texLabel}$}`)
          return
        }
      }

      // 4b. Explicit x = f(y)
      if (lhs === 'x' && !/\bx\b/.test(rhs)) {
        const pgfFy = toPgfSafeFormula(rhs, replaceParams)?.replace(/\by\b/g, '(\\y)')
        if (pgfFy) {
          plotLines.push(`    \\addplot[domain=${ymin}:${ymax}, samples=200, thick, variable=\\y, color=${color}] ({${pgfFy}}, {\\y});`)
          plotLines.push(`    \\addlegendentry{$${texLabel}$}`)
          return
        }
      }

      // 4c. Polar r = f(theta)
      if (lhs === 'r') {
        const pgfR = toPgfSafeFormula(rhs, replaceParams)?.replace(/\btheta\b/g, '(\\t)')
        if (pgfR) {
          plotLines.push(`    \\addplot[domain=0:2*pi, samples=240, thick, variable=\\t, color=${color}] ({(${pgfR})*cos(\\t)}, {(${pgfR})*sin(\\t)});`)
          plotLines.push(`    \\addlegendentry{$${texLabel}$}`)
          return
        }
      }

      // 4d. Circle: x^2 + y^2 = R or (x-h)^2 + (y-k)^2 = R
      const circle = tryMatchCircle(lhs, rhs, replaceParams)
      if (circle) {
        const cxPart = circle.cx === '0' ? '' : `${circle.cx} + `
        const cyPart = circle.cy === '0' ? '' : `${circle.cy} + `
        plotLines.push(`    \\addplot[domain=0:2*pi, samples=200, thick, variable=\\t, color=${color}] ({${cxPart}${circle.r}*cos(\\t)}, {${cyPart}${circle.r}*sin(\\t)});`)
        plotLines.push(`    \\addlegendentry{$${texLabel}$}`)
        return
      }
    }

    // 5. Plain expression in x (without '=')
    if (!hasRestriction && !normalized.includes('=') && !/\by\b/.test(normalized)) {
      const pgfExpr = toPgfSafeFormula(normalized, replaceParams)
      if (pgfExpr) {
        plotLines.push(`    \\addplot[domain=${xmin}:${xmax}, samples=200, thick, color=${color}] {${pgfExpr}};`)
        plotLines.push(`    \\addlegendentry{$${texLabel}$}`)
        return
      }
    }

    // 6. Universal fallback: sample from compiled curve / function / implicit
    if (compiled?.curve) {
      emitSampledCurve(compiled.curve, compiled.range ?? [0, Math.PI * 2], color, texLabel, plotLines)
      return
    }
    if (compiled?.evaluate && !compiled.implicit) {
      emitSampledFunction(compiled.evaluate, xmin, xmax, ymin, ymax, color, texLabel, plotLines)
      return
    }
    // 4b. Analytic hyperbola |y^2 - x^2| = c or |x^2 - y^2| = c
    const absHypMatch = /^\|(?:y\^2\s*-\s*x\^2|x\^2\s*-\s*y\^2)\|\s*=\s*([0-9.]+)$/.exec(normalized.replace(/\s+/g, ''))
    if (absHypMatch) {
      const cVal = Number(absHypMatch[1])
      if (Number.isFinite(cVal) && cVal > 0) {
        plotLines.push(`    \\addplot[domain=${xmin}:${xmax}, samples=120, thick, color=${color}] {sqrt(x^2 + ${cVal})};`)
        plotLines.push(`    \\addlegendentry{$${texLabel}$}`)
        plotLines.push(`    \\addplot[domain=${xmin}:${xmax}, samples=120, thick, forget plot, color=${color}] {-sqrt(x^2 + ${cVal})};`)
        plotLines.push(`    \\addplot[domain=${ymin}:${ymax}, samples=120, thick, forget plot, color=${color}] ({sqrt(x^2 + ${cVal})}, {x});`)
        plotLines.push(`    \\addplot[domain=${ymin}:${ymax}, samples=120, thick, forget plot, color=${color}] ({-sqrt(x^2 + ${cVal})}, {x});`)
        return
      }
    }
    if (compiled?.implicit && compiled.evaluate) {
      const segments = traceImplicit(compiled.evaluate, w, h, view)
      if (segments.length) {
        const rows: string[] = []
        const step = Math.max(1, Math.ceil(segments.length / 180))
        for (let i = 0; i < segments.length; i += step) {
          const [p1, p2] = segments[i]
          const x1 = Number(((p1[0] - w / 2) / scale + view.x).toFixed(2))
          const y1 = Number(((h / 2 - p1[1]) / scale + view.y).toFixed(2))
          const x2 = Number(((p2[0] - w / 2) / scale + view.x).toFixed(2))
          const y2 = Number(((h / 2 - p2[1]) / scale + view.y).toFixed(2))
          rows.push(`      ${x1} ${y1}`, `      ${x2} ${y2}`, '')
        }
        plotLines.push(`    \\addplot[thick, color=${color}, empty line=jump] table {\n${rows.join('\n')}    };`)
        plotLines.push(`    \\addlegendentry{$${texLabel}$}`)
      }
    }
  })

  // Data tables
  const tables: DataTable[] = workspace.tables ?? []
  tables.forEach((table, idx) => {
    if (!table.visible) return
    const pts = tablePoints(table)
    if (!pts.length) return
    const color = hexToTikzColor(table.color, idx + 3)
    const coords = pts.map(([x, y]) => `(${x}, ${y})`).join(' ')
    plotLines.push(`    \\addplot[only marks, mark=*, color=${color}] coordinates { ${coords} };`)
    plotLines.push(`    \\addlegendentry{${table.name || `Table ${idx + 1}`}}`)
  })

  const axisOpts = is3d
    ? [
        '    view={60}{30},',
        `    grid=${grid ? 'both' : 'none'},`,
        '    trig format=rad,',
        '    xlabel={$x$},',
        '    ylabel={$y$},',
        '    zlabel={$z$},',
        '    legend pos=outer north east,',
      ]
    : [
        '    axis lines=middle,',
        `    xmin=${xmin}, xmax=${xmax},`,
        `    ymin=${ymin}, ymax=${ymax},`,
        `    grid=${grid ? 'both' : 'none'},`,
        '    grid style={line width=.1pt, draw=gray!20},',
        '    major grid style={line width=.2pt, draw=gray!40},',
        '    trig format=rad,',
        '    xlabel={$x$},',
        '    ylabel={$y$},',
        '    legend pos=outer north east,',
      ]

  return [
    '\\documentclass{article}',
    '\\usepackage{amsmath, amssymb}',
    '\\usepackage{pgfplots}',
    '\\pgfplotsset{compat=1.18}',
    '',
    '\\begin{document}',
    '',
    '\\begin{figure}[htbp]',
    '  \\centering',
    '  \\begin{tikzpicture}',
    ...(paramMacros ? [paramMacros] : []),
    '    \\begin{axis}[',
    ...axisOpts,
    '      width=0.9\\linewidth,',
    '      height=0.6\\linewidth',
    '    ]',
    ...(plotLines.length ? plotLines : ['    % Add expressions to plot here']),
    '    \\end{axis}',
    '  \\end{tikzpicture}',
    '  \\caption{Generated with XtraGraph Studio}',
    '\\end{figure}',
    ...(equationComments.length ? ['', '% Equations (LaTeX):', ...equationComments] : []),
    '',
    '\\end{document}',
  ].join('\n')
}
