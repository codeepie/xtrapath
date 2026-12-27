import katex from 'katex'
import { parse } from 'mathjs'

export function extractBraced(str: string, startIdx: number): { content: string; endIndex: number } | null {
  if (str[startIdx] !== '{') return null
  let depth = 0
  for (let i = startIdx; i < str.length; i++) {
    if (str[i] === '{') depth++
    else if (str[i] === '}') {
      depth--
      if (depth === 0) return { content: str.slice(startIdx + 1, i), endIndex: i }
    }
  }
  return null
}

export function extractBracketed(str: string, startIdx: number): { content: string; endIndex: number } | null {
  if (str[startIdx] !== '[') return null
  let depth = 0
  for (let i = startIdx; i < str.length; i++) {
    if (str[i] === '[') depth++
    else if (str[i] === ']') {
      depth--
      if (depth === 0) return { content: str.slice(startIdx + 1, i), endIndex: i }
    }
  }
  return null
}

export function extractBalancedParens(str: string, startIdx: number): { content: string; endIndex: number } | null {
  if (str[startIdx] !== '(') return null
  let depth = 0
  for (let i = startIdx; i < str.length; i++) {
    if (str[i] === '(') depth++
    else if (str[i] === ')') {
      depth--
      if (depth === 0) return { content: str.slice(startIdx + 1, i), endIndex: i }
    }
  }
  return null
}

function replaceDerivative(s: string, secondOrder: boolean): string {
  const pattern = secondOrder
    ? /\\(?:d|t)?frac\{d\^2\}\{d([a-zA-Z])\^2\}\s*\(/
    : /\\(?:d|t)?frac\{d\}\{d([a-zA-Z])\}\s*\(/
  while (true) {
    const m = pattern.exec(s)
    if (!m) break
    const parenStart = m.index + m[0].length - 1
    const body = extractBalancedParens(s, parenStart)
    if (!body) break
    const inner = latexToMath(body.content)
    const replacement = secondOrder
      ? `derivative((${inner}),${m[1]},${m[1]},2)`
      : `derivative((${inner}),${m[1]})`
    s = s.slice(0, m.index) + replacement + s.slice(body.endIndex + 1)
  }
  return s
}

function replaceSeries(s: string, cmd: 'sum' | 'product'): string {
  const pattern = new RegExp(`\\\\${cmd}_\\{([a-zA-Z])\\s*=\\s*([^{}]+)\\}\\^\\{([^{}]+)\\}\\s*`)
  while (true) {
    const m = pattern.exec(s)
    if (!m) break
    const bodyStart = m.index + m[0].length
    let bodyEnd = bodyStart
    let depth = 0
    while (bodyEnd < s.length) {
      const ch = s[bodyEnd]
      if (ch === '(' || ch === '[' || ch === '{') depth++
      else if (ch === ')' || ch === ']' || ch === '}') {
        if (depth === 0) break
        depth--
      } else if ((ch === '+' || ch === '-') && depth === 0 && bodyEnd > bodyStart) {
        break
      }
      bodyEnd++
    }
    const rawBody = s.slice(bodyStart, bodyEnd).trim()
    if (!rawBody) break
    const inner = latexToMath(rawBody)
    const replacement = `${cmd}((${inner}),${m[1]},${latexToMath(m[2])},${latexToMath(m[3])})`
    s = s.slice(0, m.index) + replacement + s.slice(bodyEnd)
  }
  return s
}

/**
 * Translates LaTeX mathematical syntax into standard mathjs-compatible expressions.
 * Handles fractions, square roots, trig powers, logarithms, Greek letters, relations, and restrictions.
 */
export function latexToMath(raw: string): string {
  if (!raw || !raw.trim()) return ''
  let s = raw.trim()

  // Strip math delimiters $...$, $$...$$, \(...\), \[...\]
  if (s.startsWith('$$') && s.endsWith('$$')) s = s.slice(2, -2).trim()
  else if (s.startsWith('$') && s.endsWith('$')) s = s.slice(1, -1).trim()
  else if (s.startsWith('\\[') && s.endsWith('\\]')) s = s.slice(2, -2).trim()
  else if (s.startsWith('\\(') && s.endsWith('\\)')) s = s.slice(2, -2).trim()

  // Parentheses & delimiters
  s = s.replace(/\\left\s*\\\{/g, '{').replace(/\\right\s*\\\}/g, '}')
  s = s.replace(/\\left\s*\|([^|\\]*(?:\\.[^|\\]*)*)\\right\s*\|/g, 'abs($1)')
  s = s.replace(/\\left\s*([([{])/g, '$1').replace(/\\right\s*([)\]}])/g, '$1')
  s = s.replace(/\\left\./g, '').replace(/\\right\./g, '')

  // Spacing commands & styling wrappers
  s = s.replace(/\\(quad|qquad|,|;|!|:)/g, ' ')
  s = s.replace(/\\(?:text|mathrm|mathbf|operatorname|vec)\{([^{}]*)\}/g, '$1')
  // Angle-bracket vectors: \langle a, b \rangle -> vector(a, b)
  s = s.replace(/\\langle\s*([^<>]+?)\s*\\rangle/g, (_, inner) => `vector(${inner})`)
  s = s.replace(/\\left\s*\\langle\s*([^<>]+?)\s*\\right\s*\\rangle/g, (_, inner) => `vector(${inner})`)

  // Calculus: Derivatives \frac{d}{dx}(...) and \frac{d^2}{dx^2}(...) with balanced parens
  s = replaceDerivative(s, true)
  s = replaceDerivative(s, false)
  // Definite Integrals: \int_{a}^{b} expr d(var)
  s = s.replace(/\\int_\{([^{}]+)\}\^\{([^{}]+)\}\s*(.*?)\s*(?:\\,|\\;|\s+)?d([a-zA-Z])\b/g, (_, a, b, body, v) => `integral((${latexToMath(body)}),${v},${latexToMath(a)},${latexToMath(b)})`)
  // Series: \sum_{var=start}^{end} expr and \prod_{var=start}^{end} expr with balanced parens
  s = replaceSeries(s, 'sum')
  s = replaceSeries(s, 'product')

  // Fractions: \frac{num}{den}, \dfrac{num}{den}, \tfrac{num}{den}
  while (true) {
    const fracMatch = /\\(?:d|t)?frac\s*\{/.exec(s)
    if (!fracMatch) break
    const numStart = fracMatch.index + fracMatch[0].length - 1
    const num = extractBraced(s, numStart)
    if (!num) break
    let denStart = num.endIndex + 1
    while (denStart < s.length && /\s/.test(s[denStart])) denStart++
    const den = extractBraced(s, denStart)
    if (!den) break
    const replacement = '((' + latexToMath(num.content) + ')/(' + latexToMath(den.content) + '))'
    s = s.slice(0, fracMatch.index) + replacement + s.slice(den.endIndex + 1)
  }

  // Roots: \sqrt[n]{x} -> root(x, n) and \sqrt{x} -> sqrt(x)
  while (true) {
    const sqrtMatch = /\\sqrt\s*(\[|\{)/.exec(s)
    if (!sqrtMatch) break
    if (sqrtMatch[1] === '[') {
      const idxStart = sqrtMatch.index + sqrtMatch[0].length - 1
      const rootIndex = extractBracketed(s, idxStart)
      if (!rootIndex) break
      let bodyStart = rootIndex.endIndex + 1
      while (bodyStart < s.length && /\s/.test(s[bodyStart])) bodyStart++
      const body = extractBraced(s, bodyStart)
      if (!body) break
      const replacement = 'root(' + latexToMath(body.content) + ',' + latexToMath(rootIndex.content) + ')'
      s = s.slice(0, sqrtMatch.index) + replacement + s.slice(body.endIndex + 1)
    } else {
      const bodyStart = sqrtMatch.index + sqrtMatch[0].length - 1
      const body = extractBraced(s, bodyStart)
      if (!body) break
      const replacement = 'sqrt(' + latexToMath(body.content) + ')'
      s = s.slice(0, sqrtMatch.index) + replacement + s.slice(body.endIndex + 1)
    }
  }

  // Trig & hyperbolic powers: e.g. \sin^2(x) -> (sin(x))^2 or \sinh^{2}(x) -> (sinh(x))^2
  s = s.replace(/\\(sin|cos|tan|sec|csc|cot|sinh|cosh|tanh|sech|csch|coth)\s*\^\s*\{([^{}]+)\}\s*(\([^)()]+\)|[a-zA-Z])/g, '($1($3))^($2)')
  s = s.replace(/\\(sin|cos|tan|sec|csc|cot|sinh|cosh|tanh|sech|csch|coth)\s*\^\s*([0-9a-zA-Z])\s*(\([^)()]+\)|[a-zA-Z])/g, '($1($3))^($2)')

  // Inverse trig
  s = s.replace(/\\arcsin\b/g, 'asin').replace(/\\arccos\b/g, 'acos').replace(/\\arctan\b/g, 'atan')
  s = s.replace(/\\asin\b/g, 'asin').replace(/\\acos\b/g, 'acos').replace(/\\atan\b/g, 'atan')

  // Logarithms with bases: \log_{10}(x) -> log(x, 10), \log_{b}(x) -> log(x, b)
  s = s.replace(/\\log\s*_\{([^{}]+)\}\s*\(([^()]+)\)/g, 'log($2,$1)')
  s = s.replace(/\\log\s*_([0-9a-zA-Z])\s*\(([^()]+)\)/g, 'log($2,$1)')
  s = s.replace(/\\ln\b/g, 'ln').replace(/\\log\b/g, 'log').replace(/\\exp\b/g, 'exp')

  // Common trig & hyperbolic functions
  s = s.replace(/\\(sin|cos|tan|sec|csc|cot|sinh|cosh|tanh|sech|csch|coth|asinh|acosh|atanh|asech|acsch|acoth|sinc|deg|rad|abs|floor|ceil|round|sign)\b/g, '$1')

  // Constants & Greek
  s = s.replace(/\\pi\b/g, 'pi').replace(/\\theta\b/g, 'theta').replace(/\\tau\b/g, 'tau').replace(/\\infty\b/g, 'Infinity')

  // Operators & Relations
  s = s.replace(/\\cdot|\\times/g, '*').replace(/\\div/g, '/')
  s = s.replace(/\\le(q)?\b/g, '<=').replace(/\\ge(q)?\b/g, '>=')
  s = s.replace(/\\ne(q)?\b/g, '!=')

  // Powers with braces: ^{...} -> ^(...)
  s = s.replace(/\^\s*\{([^{}]+)\}/g, '^($1)')
  // Subscripts: x_{1} -> x_1 (only alphanumeric identifiers)
  s = s.replace(/_\{([A-Za-z0-9]+)\}/g, '_$1')

  // Escaped braces in restrictions / piecewise: \{ ... \} -> { ... }
  s = s.replace(/\\\{/g, '{').replace(/\\\}/g, '}')

  return s
}

/**
 * Converts a math expression or raw LaTeX into clean, formatted LaTeX for display in KaTeX.
 */
export function mathToLatex(text: string): string {
  if (!text || !text.trim()) return ''
  const trimmed = text.trim()

  // If already LaTeX formatted, normalize spacing
  if (/\\(?:d|t)?frac|\\sqrt|\\cdot|\\int|\\sum|\\prod|\\left|\\sin|\\cos|\\tan|\\ln|\\log|\\pi|\\theta|\\le|\\ge/.test(trimmed)) {
    return trimmed
      .replace(/\\left\s*\\\{/g, '\\{').replace(/\\right\s*\\\}/g, '\\}')
      .replace(/\s+/g, ' ')
  }

  // Check for domain restrictions or piecewise braces: e.g. y = x^2 {-2 <= x <= 2}
  let main = trimmed
  let restLatex = ''
  const restMatch = /\{([^{}]+)\}$/.exec(trimmed)
  if (restMatch && !trimmed.startsWith('{')) {
    main = trimmed.slice(0, restMatch.index).trim()
    const innerCond = restMatch[1].trim()
      .replace(/<=/g, ' \\le ')
      .replace(/>=/g, ' \\ge ')
      .replace(/!=/g, ' \\ne ')
      .replace(/\bpi\b/g, '\\pi')
      .replace(/\btheta\b/g, '\\theta')
    restLatex = ` \\left\\{${innerCond}\\right\\}`
  }

  // Relations: =, <=, >=, <, >, !=
  const relMatch = /^(.*?)(<=|>=|==|!=|=|<|>)(.*)$/.exec(main)
  if (relMatch) {
    const leftTex = safeTex(relMatch[1].trim())
    const opRaw = relMatch[2]
    const op = opRaw === '<=' ? '\\le' : opRaw === '>=' ? '\\ge' : opRaw === '!=' ? '\\ne' : opRaw === '==' ? '=' : opRaw
    const rightTex = safeTex(relMatch[3].trim())
    return `${leftTex} ${op} ${rightTex}${restLatex}`.trim()
  }

  return (safeTex(main) + restLatex).trim()
}

function formatCalculusTex(translated: string): string | null {
  const deriv2 = /^derivative\((.+),\s*([a-zA-Z]),\s*\2,\s*2\)$/.exec(translated)
  if (deriv2) return `\\frac{d^{2}}{d${deriv2[2]}^{2}}\\left(${safeTex(deriv2[1])}\\right)`
  const deriv1 = /^derivative\((.+),\s*([a-zA-Z])\)$/.exec(translated)
  if (deriv1) return `\\frac{d}{d${deriv1[2]}}\\left(${safeTex(deriv1[1])}\\right)`
  const integ = /^integral\((.+),\s*([a-zA-Z]),\s*([^,]+),\s*([^)]+)\)$/.exec(translated)
  if (integ) return `\\int_{${safeTex(integ[3].trim())}}^{${safeTex(integ[4].trim())}} ${safeTex(integ[1])}\\,d${integ[2]}`
  const sumM = /^(sum|product)\((.+),\s*([a-zA-Z]),\s*([^,]+),\s*([^)]+)\)$/.exec(translated)
  if (sumM) {
    const cmd = sumM[1] === 'sum' ? '\\sum' : '\\prod'
    return `${cmd}_{${sumM[3]}=${safeTex(sumM[4].trim())}}^{${safeTex(sumM[5].trim())}} ${safeTex(sumM[2])}`
  }
  return null
}

function safeTex(expr: string): string {
  if (!expr) return ''
  try {
    const translated = latexToMath(expr)
    const calcTex = formatCalculusTex(translated)
    if (calcTex) return calcTex
    const node = parse(translated)
    return node.toTex({ parenthesis: 'auto', implicit: 'hide' })
  } catch {
    // Graceful fallback for partial or in-progress equations
    return expr
      .replace(/\\/g, '')
      .replace(/\*/g, ' \\cdot ')
      .replace(/<=/g, ' \\le ')
      .replace(/>=/g, ' \\ge ')
      .replace(/!=/g, ' \\ne ')
      .replace(/\bpi\b/g, '\\pi')
      .replace(/\btheta\b/g, '\\theta')
      .replace(/\btau\b/g, '\\tau')
      .replace(/\bsqrt\(([^()]+)\)/g, '\\sqrt{$1}')
      .replace(/_([0-9a-zA-Z]+)/g, '_{$1}')
      .replace(/\^([0-9a-zA-Z]+)/g, '^{$1}')
  }
}

/**
 * Renders LaTeX into an HTML string using KaTeX.
 */
export function renderLatex(latex: string, displayMode = false): string {
  if (!latex || !latex.trim()) return ''
  try {
    return katex.renderToString(latex, {
      throwOnError: false,
      displayMode,
      trust: false,
      strict: false,
    })
  } catch {
    return `<span class="katex-fallback">${escapeHtml(latex)}</span>`
  }
}

function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}
