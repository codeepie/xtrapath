import { parse, type MathNode } from 'mathjs'
import type { CompiledExpression, MathSymbols, Parameters } from './graph.ts'
import { latexToMath } from './latex.ts'

// No eval, mathjs scope compilation, imports, property access, or arbitrary calls.
// Only these AST nodes and trusted numeric operations enter the evaluator.
type Complex = { re: number; im: number }
type Value = number | boolean | number[] | Complex
type Runtime = { vars: Map<string, Value>; cache: Map<string, Value>; remaining: number }
type Evaluate = (runtime: Runtime) => Value
type Node = MathNode & { value?: unknown; name?: string; op?: string; fn?: { name?: string; type?: string }; args?: MathNode[]; content?: MathNode; items?: MathNode[]; condition?: MathNode; trueExpr?: MathNode; falseExpr?: MathNode; params?: MathNode[]; conditionals?: string[] }
type Definition = { index: number; name: string; args: string[] | null; body: string; evaluate?: Evaluate; building?: boolean; error?: string }
const constants = new Map<string, Value>([['pi', Math.PI], ['e', Math.E], ['tau', 2 * Math.PI], ['NaN', NaN], ['i', { re: 0, im: 1 }]])
const reserved = new Set(['x', 'y', 'z', 't', 'r', 'theta', 'i', 'a', 'b', 'c', 'k', 'm', 'n', 'constructor', '__proto__', 'prototype'])
const maxList = 256

function isComplex(value: Value): value is Complex {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && 're' in value && 'im' in value
}
function toComplex(value: Value): Complex {
  if (typeof value === 'number') return { re: value, im: 0 }
  if (isComplex(value)) return value
  throw Error('Expected a number.')
}
function fromComplex(c: Complex): Value {
  if (!Number.isFinite(c.re) || !Number.isFinite(c.im)) return NaN
  return Math.abs(c.im) < 1e-12 ? c.re : c
}
function formatComplex(c: Complex): string {
  const re = Number(c.re.toPrecision(6)), im = Number(c.im.toPrecision(6))
  if (Math.abs(im) < 1e-12) return String(re)
  if (Math.abs(re) < 1e-12) return im === 1 ? 'i' : im === -1 ? '-i' : `${im}i`
  const sign = im >= 0 ? ' + ' : ' - '
  const absIm = Math.abs(im)
  return `${re}${sign}${absIm === 1 ? 'i' : `${absIm}i`}`
}
function cAdd(a: Complex, b: Complex): Complex { return { re: a.re + b.re, im: a.im + b.im } }
function cSub(a: Complex, b: Complex): Complex { return { re: a.re - b.re, im: a.im - b.im } }
function cMul(a: Complex, b: Complex): Complex { return { re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re } }
function cDiv(a: Complex, b: Complex): Complex {
  const d = b.re * b.re + b.im * b.im
  return d === 0 ? { re: NaN, im: NaN } : { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d }
}
function cExp(z: Complex): Complex {
  const r = Math.exp(z.re)
  return { re: r * Math.cos(z.im), im: r * Math.sin(z.im) }
}
function cLog(z: Complex): Complex {
  const r = Math.hypot(z.re, z.im)
  return r === 0 ? { re: NaN, im: NaN } : { re: Math.log(r), im: Math.atan2(z.im, z.re) }
}
function cPow(a: Complex, b: Complex): Complex {
  if (a.re === 0 && a.im === 0) return b.re > 0 && b.im === 0 ? { re: 0, im: 0 } : { re: NaN, im: NaN }
  if (b.im === 0 && Number.isInteger(b.re) && Math.abs(b.re) <= 64) {
    let res: Complex = { re: 1, im: 0 }, base = a, exp = Math.abs(b.re)
    while (exp > 0) {
      if (exp & 1) res = cMul(res, base)
      base = cMul(base, base); exp >>= 1
    }
    return b.re < 0 ? cDiv({ re: 1, im: 0 }, res) : res
  }
  return cExp(cMul(b, cLog(a)))
}
function cSqrt(z: Complex): Complex {
  const r = Math.hypot(z.re, z.im)
  const re = Math.sqrt((r + z.re) / 2)
  const im = (z.im < 0 ? -1 : 1) * Math.sqrt(Math.max(0, (r - z.re) / 2))
  return { re, im }
}
function cSin(z: Complex): Complex { return { re: Math.sin(z.re) * Math.cosh(z.im), im: Math.cos(z.re) * Math.sinh(z.im) } }
function cCos(z: Complex): Complex { return { re: Math.cos(z.re) * Math.cosh(z.im), im: -Math.sin(z.re) * Math.sinh(z.im) } }
function cTan(z: Complex): Complex { return cDiv(cSin(z), cCos(z)) }
function cSinh(z: Complex): Complex { return { re: Math.sinh(z.re) * Math.cos(z.im), im: Math.cosh(z.re) * Math.sin(z.im) } }
function cCosh(z: Complex): Complex { return { re: Math.cosh(z.re) * Math.cos(z.im), im: Math.sinh(z.re) * Math.sin(z.im) } }
function cTanh(z: Complex): Complex { return cDiv(cSinh(z), cCosh(z)) }

function numeric(value: Value): number {
  if (isComplex(value)) return Math.abs(value.im) < 1e-9 ? value.re : NaN
  if (typeof value !== 'number') throw Error('Expected a real number.')
  return value
}
function list(value: Value): number[] {
  if (!Array.isArray(value)) throw Error('Expected a list.')
  return value
}
function truth(value: Value): boolean { return typeof value === 'boolean' ? value : Number.isFinite(numeric(value)) && numeric(value) !== 0 }
function vector(a: Value, b: Value, op: (a: number, b: number) => number): Value {
  if (!Array.isArray(a) && !Array.isArray(b)) return op(numeric(a), numeric(b))
  const length = Array.isArray(a) ? a.length : (b as number[]).length
  if (Array.isArray(a) && Array.isArray(b) && a.length !== b.length) throw Error('Lists must have equal lengths.')
  return Array.from({ length }, (_, i) => op(Array.isArray(a) ? a[i] : numeric(a), Array.isArray(b) ? b[i] : numeric(b)))
}
function unary(value: Value, op: (a: number) => number): Value { return Array.isArray(value) ? value.map(op) : op(numeric(value)) }
function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0 || n > 170) return NaN
  let result = 1
  for (let i = 2; i <= n; i++) result *= i
  return result
}
const numericFunctions: Record<string, { min: number; max: number; call: (...args: number[]) => number }> = Object.fromEntries(
  Object.entries({ sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, sech: (x: number) => 1 / Math.cosh(x), csch: (x: number) => 1 / Math.sinh(x), coth: (x: number) => 1 / Math.tanh(x), asinh: Math.asinh, acosh: Math.acosh, atanh: Math.atanh, asech: (x: number) => Math.acosh(1 / x), acsch: (x: number) => Math.asinh(1 / x), acoth: (x: number) => Math.atanh(1 / x), sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, exp: Math.exp, ln: Math.log, log10: Math.log10, log2: Math.log2, floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign, factorial, sec: (x: number) => 1 / Math.cos(x), csc: (x: number) => 1 / Math.sin(x), cot: (x: number) => 1 / Math.tan(x), sinc: (x: number) => x === 0 ? 1 : Math.sin(x) / x, deg: (x: number) => x * 180 / Math.PI, rad: (x: number) => x * Math.PI / 180 }).map(([name, call]) => [name, { min: 1, max: 1, call }]),
)
Object.assign(numericFunctions, {
  round: { min: 1, max: 2, call: (x: number, digits = 0) => Number.isInteger(digits) && Math.abs(digits) <= 12 ? Math.round(x * 10 ** digits) / 10 ** digits : NaN },
  atan2: { min: 2, max: 2, call: Math.atan2 }, hypot: { min: 2, max: 8, call: Math.hypot },
  log: { min: 1, max: 2, call: (x: number, base?: number) => base === undefined ? Math.log(x) : base > 0 && base !== 1 ? Math.log(x) / Math.log(base) : NaN },
  mod: { min: 2, max: 2, call: (x: number, y: number) => ((x % y) + y) % y },
  root: { min: 2, max: 2, call: (x: number, n: number) => x < 0 && Number.isInteger(n) && Math.abs(n % 2) === 1 ? -((-x) ** (1 / n)) : x ** (1 / n) },
  binomial: { min: 2, max: 2, call: (n: number, k: number) => {
    if (!Number.isInteger(n) || !Number.isInteger(k) || n < 0 || n > 170 || k < 0 || k > n) return NaN
    let result = 1
    for (let i = 1; i <= Math.min(k, n - k); i++) result *= (n - i + 1) / i
    return result
  } },
})
const statistics = new Set(['sum', 'product', 'mean', 'median', 'min', 'max', 'stdev', 'variance', 'stdp', 'length', 'quantile', 'dot', 'cross', 'norm', 'mag', 'unit'])
const calculus = new Set(['derivative', 'integral', 'sum', 'product', 'sequence', 'rootOf', 'argmin', 'argmax'])
const complexFunctions = new Set(['re', 'im', 'conj', 'arg'])
const vectorBuilders = new Set(['vector', 'vec'])
const functionNames = new Set([...Object.keys(numericFunctions), ...statistics, ...calculus, ...complexFunctions, ...vectorBuilders])
const comparisons: Record<string, (a: number, b: number) => boolean> = {
  '<': (a, b) => a < b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '>=': (a, b) => a >= b, '==': (a, b) => a === b, '!=': (a, b) => a !== b,
}
const relationOps: Record<string, string> = { smaller: '<', smallerEq: '<=', larger: '>', largerEq: '>=', equal: '==', unequal: '!=' }

function splitTop(text: string, delimiter: string): string[] {
  const result: string[] = []; let depth = 0, start = 0
  for (let i = 0; i < text.length; i++) {
    if ('([{'.includes(text[i])) depth++
    if (')]}'.includes(text[i])) depth--
    if (text[i] === delimiter && depth === 0) { result.push(text.slice(start, i)); start = i + 1 }
  }
  result.push(text.slice(start)); return result
}
function normalize(text: string): string {
  text = latexToMath(text)
  text = text.replace(/π/g, 'pi').replace(/θ/g, 'theta').replace(/²/g, '^2').replace(/³/g, '^3').replace(/−/g, '-').replace(/×|·/g, '*').replace(/÷/g, '/').replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/≠/g, '!=')
  if ((text.match(/\|/g)?.length ?? 0) % 2) throw Error('Close each absolute value with a matching |.')
  text = text.replace(/\|([^|]*)\|/g, (_, body: string) => {
    if (!body.trim() || body.includes('=')) throw Error('Enter an expression between the absolute-value bars.')
    return `(abs(${body}))`
  })
  text = text.replace(/\[(-?\d+)\s*\.\.\s*(-?\d+)\]/g, 'sequence(j,j,$1,$2)')
  return text.replace(/\b([A-Za-z][A-Za-z_0-9]*)('{1,2})\(([^()]*)\)/g, (_, name: string, primes: string, arg: string) => `derivative(${name}(u),u,(${arg}),${primes.length})`)
}
function restrictions(text: string): { body: string; conditions: string[] } {
  const conditions: string[] = []
  while (text.trim().endsWith('}')) {
    text = text.trim(); let depth = 0, start = -1
    for (let i = text.length - 1; i >= 0; i--) {
      if (text[i] === '}') depth++
      if (text[i] === '{' && --depth === 0) { start = i; break }
    }
    if (start <= 0) break
    const condition = text.slice(start + 1, -1)
    if (condition.includes(':')) break
    if (!condition.trim()) throw Error('Enter a condition inside the restriction braces.')
    conditions.unshift(...splitTop(condition, ',')); text = text.slice(0, start)
  }
  return { body: text.trim(), conditions }
}
function piecewise(text: string): string {
  return text.replace(/\{([^{}]*)\}/g, (_, body: string) => {
    const branches = splitTop(body, ','); let result = 'NaN'
    for (let i = branches.length - 1; i >= 0; i--) {
      const parts = splitTop(branches[i], ':')
      if (parts.length === 1 && i === branches.length - 1) result = `(${parts[0]})`
      else if (parts.length === 2 && parts.every(p => p.trim())) result = `((${conditionText(parts[0])}) ? (${parts[1]}) : (${result}))`
      else throw Error('Use piecewise syntax {condition:value, condition:value, fallback}.')
    }
    return result
  })
}
function readNode(text: string): MathNode {
  const node = parse(piecewise(text)); let size = 0
  node.traverse(() => { if (++size > 250) throw Error('This expression is too complex.') })
  return node
}
function conditionText(text: string): string { return text.replace(/(?<![<>!=])=(?!=)/g, '==') }
function relation(text: string): { left: string; right: string; op: string } | null {
  let depth = 0
  for (let i = 0; i < text.length; i++) {
    if ('([{'.includes(text[i])) depth++
    if (')]}'.includes(text[i])) depth--
    if (depth === 0) {
      const match = /^(<=|>=|==|!=|=|<|>)/.exec(text.slice(i))
      if (match) return { left: text.slice(0, i).trim(), right: text.slice(i + match[0].length).trim(), op: match[0] }
    }
  }
  return null
}
function withVariables(runtime: Runtime, values: [string, Value][], action: () => Value): Value {
  const saved = values.map(([name]) => [name, runtime.vars.get(name)] as const)
  for (const [name, value] of values) runtime.vars.set(name, value)
  try { return action() } finally { for (const [name, value] of saved) { if (value === undefined) runtime.vars.delete(name); else runtime.vars.set(name, value) } }
}

export function compileMathWorkspace(texts: string[], parameters: Parameters, symbols: MathSymbols = {}): CompiledExpression[] {
  const definitions = new Map<string, Definition>(), byIndex = new Map<number, Definition>(), normalized: (string | Error)[] = []
  const base = new Map<string, Value>([...constants, ...Object.entries(parameters).filter(([, n]) => Number.isFinite(n)) as [string, number][], ...Object.entries(symbols)])
  for (const [index, text] of texts.entries()) {
    try {
      if (text.length > 500) throw Error('Please use a shorter expression.')
      const source = normalize(text); normalized.push(source)
      const match = /^([A-Za-z][A-Za-z_0-9]*)\s*(?:\(([^()]*)\))?\s*=(?!=)(.+)$/.exec(source)
      if (match && !['x', 'y', 'z', 'r', 't', 'theta'].includes(match[1]) && !(match[2] !== undefined && functionNames.has(match[1]))) {
        const args = match[2] === undefined ? null : match[2].split(',').map(s => s.trim())
        const def: Definition = { index, name: match[1], args, body: match[3] }
        if (reserved.has(def.name) || functionNames.has(def.name) || base.has(def.name)) def.error = `${def.name} is reserved or already defined. Use the parameter panel for sliders.`
        else if (definitions.has(def.name)) {
          def.error = `Duplicate definition: ${def.name}.`
          definitions.get(def.name)!.error = def.error
        } else definitions.set(def.name, def)
        if (args && (!args.length || args.length > 3 || new Set(args).size !== args.length || args.some(arg => !/^[A-Za-z][A-Za-z_0-9]*$/.test(arg) || constants.has(arg) || functionNames.has(arg) || ['constructor', 'prototype', '__proto__'].includes(arg)))) def.error = 'Use one to three distinct function argument names.'
        byIndex.set(index, def)
      }
    } catch (e) { normalized.push(e instanceof Error ? e : Error('Check your expression.')) }
  }
  const buildDefinition = (def: Definition): Evaluate => {
    if (def.error) throw Error(def.error)
    if (def.building) throw Error(`Circular definition involving ${def.name}.`)
    if (def.evaluate) return def.evaluate
    def.building = true
    try {
      const { body, conditions } = restrictions(def.body)
      const locals = new Set(def.args ?? [])
      const evaluate = build(readNode(body), locals)
      const checks = conditions.map(c => build(readNode(conditionText(c)), locals))
      def.evaluate = ctx => checks.every(check => truth(check(ctx))) ? evaluate(ctx) : NaN
      return def.evaluate
    } catch (e) { def.error = e instanceof Error ? e.message : 'Invalid definition.'; throw e } finally { def.building = false }
  }
  const build = (raw: MathNode, locals: Set<string>): Evaluate => {
    const node = raw as Node
    const evaluate = (() => {
      if (node.type === 'ConstantNode') {
        if (typeof node.value !== 'number' && typeof node.value !== 'boolean') throw Error('Only real numbers and conditions are supported.')
        if (typeof node.value === 'number' && !Number.isFinite(node.value) && !Number.isNaN(node.value)) throw Error('Numeric literals must be finite.')
        return () => node.value as Value
      }
      if (node.type === 'ParenthesisNode') return build(node.content!, locals)
      if (node.type === 'SymbolNode') {
        const name = node.name!
        if (locals.has(name)) return (ctx: Runtime) => ctx.vars.get(name) ?? NaN
        if (base.has(name)) return () => base.get(name)!
        const def = definitions.get(name)
        if (!def || def.args) throw Error(`Unknown symbol: ${name}. Define it or add a parameter slider.`)
        const fn = buildDefinition(def)
        return (ctx: Runtime) => { if (!ctx.cache.has(name)) ctx.cache.set(name, fn(ctx)); return ctx.cache.get(name)! }
      }
      if (node.type === 'ArrayNode') {
        if (!node.items?.length || node.items.length > maxList) throw Error(`Lists need 1–${maxList} values.`)
        for (const item of node.items) {
          let child = item as Node
          while (child.type === 'ParenthesisNode') child = child.content as Node
          if (child.type === 'ArrayNode') throw Error('Use flat lists of real numbers; matrices are not supported.')
        }
        const items = node.items.map(item => build(item, locals))
        return (ctx: Runtime) => items.map(item => numeric(item(ctx)))
      }
      if (node.type === 'ConditionalNode') {
        const condition = build(node.condition!, locals), yes = build(node.trueExpr!, locals), no = build(node.falseExpr!, locals)
        return (ctx: Runtime) => truth(condition(ctx)) ? yes(ctx) : no(ctx)
      }
      if (node.type === 'RelationalNode') {
        const parts = node.params!.map(part => build(part, locals))
        return (ctx: Runtime) => { const values = parts.map(part => numeric(part(ctx))); return node.conditionals!.every((op, i) => comparisons[relationOps[op]]?.(values[i], values[i + 1])) }
      }
      if (node.type === 'OperatorNode') {
        const args = node.args!.map(arg => build(arg, locals)), op = node.op!
        if (op === 'and' || op === 'or') return (ctx: Runtime) => op === 'and' ? truth(args[0](ctx)) && truth(args[1](ctx)) : truth(args[0](ctx)) || truth(args[1](ctx))
        if (op === 'not') return (ctx: Runtime) => !truth(args[0](ctx))
        if (comparisons[op]) return (ctx: Runtime) => comparisons[op](numeric(args[0](ctx)), numeric(args[1](ctx)))
        if (op === '!') return (ctx: Runtime) => unary(args[0](ctx), factorial)
        if (!['+', '-', '*', '/', '^', '%'].includes(op)) throw Error('Unsupported operator.')
        if (args.length === 1) return (ctx: Runtime) => {
          const v = args[0](ctx)
          if (isComplex(v)) return op === '-' ? fromComplex({ re: -v.re, im: -v.im }) : v
          return unary(v, x => op === '-' ? -x : x)
        }
        const cOps: Record<string, (a: Complex, b: Complex) => Complex> = { '+': cAdd, '-': cSub, '*': cMul, '/': cDiv, '^': cPow }
        const operations: Record<string, (a: number, b: number) => number> = { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b, '^': (a, b) => a ** b, '%': (a, b) => a % b }
        return (ctx: Runtime) => {
          const a = args[0](ctx), b = args[1](ctx)
          if ((isComplex(a) || isComplex(b)) && cOps[op]) return fromComplex(cOps[op](toComplex(a), toComplex(b)))
          return vector(a, b, operations[op])
        }
      }
      if (node.type === 'FunctionNode') {
        if (node.fn?.type !== 'SymbolNode') throw Error('Only named math functions may be called.')
        const name = node.fn.name!, rawArgs = node.args!
        if (calculus.has(name) && (!['sum', 'product'].includes(name) || rawArgs.length === 4)) {
          const expected = name === 'derivative' ? [2, 3, 4] : [4]
          if (!expected.includes(rawArgs.length) || rawArgs[1].type !== 'SymbolNode') throw Error(`${name} needs an expression, variable, and bounds/value.`)
          const variable = (rawArgs[1] as Node).name!
          if ((constants.has(variable) && variable !== 'i') || functionNames.has(variable) || ['constructor', '__proto__', 'prototype'].includes(variable)) throw Error('Invalid calculus variable.')
          const body = build(rawArgs[0], new Set([...locals, variable]))
          const args = rawArgs.slice(2).map(arg => build(arg, locals))
          if (name === 'derivative' && !args.length && !locals.has(variable) && !base.has(variable)) throw Error('Provide the derivative evaluation point as the third argument.')
          return (ctx: Runtime) => {
            const at = args.length ? numeric(args[0](ctx)) : numeric(ctx.vars.get(variable) ?? base.get(variable) ?? NaN)
            const f = (x: number) => numeric(withVariables(ctx, [[variable, x]], () => body(ctx)))
            if (!Number.isFinite(at)) return NaN
            if (name === 'derivative') {
              const order = args[1] ? numeric(args[1](ctx)) : 1
              if (order !== 1 && order !== 2) return NaN
              const h = (order === 1 ? 0.00001 : 0.0002) * Math.max(1, Math.abs(at))
              return order === 1 ? (f(at - 2 * h) - 8 * f(at - h) + 8 * f(at + h) - f(at + 2 * h)) / (12 * h) : (-f(at + 2 * h) + 16 * f(at + h) - 30 * f(at) + 16 * f(at - h) - f(at - 2 * h)) / (12 * h * h)
            }
            const end = numeric(args[1](ctx))
            if (!Number.isFinite(end)) return NaN
            if (name === 'integral') return integrate(f, at, end)
            if (['rootOf', 'argmin', 'argmax'].includes(name)) {
              if (at >= end) return NaN
              if (name === 'rootOf') {
                let left = at, right = end, fl = f(left), fr = f(right)
                if (!Number.isFinite(fl + fr)) return NaN
                if (fl === 0) return left
                if (fr === 0) return right
                if ((fl < 0) === (fr < 0)) return NaN
                const tolerance = 1e-9 * Math.max(1, Math.abs(fl), Math.abs(fr))
                for (let i = 0; i < 80; i++) {
                  const mid = left + (right - left) / 2, fm = f(mid)
                  if (!Number.isFinite(fm)) return NaN
                  if (Math.abs(fm) < tolerance) return mid
                  if ((fm < 0) === (fl < 0)) { left = mid; fl = fm } else { right = mid; fr = fm }
                }
                const root = left + (right - left) / 2
                return Math.abs(f(root)) < tolerance ? root : NaN
              }
              let left = at, right = end
              const phi = (Math.sqrt(5) - 1) / 2, sign = name === 'argmin' ? 1 : -1
              let a = right - phi * (right - left), b = left + phi * (right - left), fa = sign * f(a), fb = sign * f(b)
              for (let i = 0; i < 80; i++) {
                if (!Number.isFinite(fa + fb)) return NaN
                if (fa < fb) { right = b; b = a; fb = fa; a = right - phi * (right - left); fa = sign * f(a) }
                else { left = a; a = b; fa = fb; b = left + phi * (right - left); fb = sign * f(b) }
              }
              return left + (right - left) / 2
            }
            const count = end - at + 1
            if (!Number.isInteger(at) || !Number.isInteger(end) || Math.abs(at) > 1e6 || Math.abs(end) > 1e6 || count > (name === 'sequence' ? maxList : 1000)) throw Error('Series bounds must be integers with a bounded number of terms.')
            if (name === 'sequence') return Array.from({ length: Math.max(0, count) }, (_, i) => f(at + i))
            let result = name === 'sum' ? 0 : 1
            for (let i = at; i <= end; i++) result = name === 'sum' ? result + f(i) : result * f(i)
            return result
          }
        }
        const args = rawArgs.map(arg => build(arg, locals))
        if (complexFunctions.has(name)) {
          if (args.length !== 1) throw Error(`${name} needs 1 argument.`)
          return (ctx: Runtime) => {
            const z = toComplex(args[0](ctx))
            if (name === 're') return z.re
            if (name === 'im') return z.im
            if (name === 'arg') return Math.atan2(z.im, z.re)
            return fromComplex({ re: z.re, im: -z.im })
          }
        }
        const builtin = Object.hasOwn(numericFunctions, name) ? numericFunctions[name] : undefined
        if (builtin) {
          if (args.length < builtin.min || args.length > builtin.max) throw Error(`${name} needs ${builtin.min === builtin.max ? builtin.min : `${builtin.min}–${builtin.max}`} argument(s).`)
          return (ctx: Runtime) => {
            const values = args.map(arg => arg(ctx))
            if (values.length === 1 && isComplex(values[0])) {
              const z = values[0]
              if (name === 'abs') return Math.hypot(z.re, z.im)
              if (name === 'sqrt') return fromComplex(cSqrt(z))
              if (name === 'exp') return fromComplex(cExp(z))
              if (name === 'ln' || name === 'log') return fromComplex(cLog(z))
              if (name === 'sin') return fromComplex(cSin(z))
              if (name === 'cos') return fromComplex(cCos(z))
              if (name === 'tan') return fromComplex(cTan(z))
              if (name === 'sinh') return fromComplex(cSinh(z))
              if (name === 'cosh') return fromComplex(cCosh(z))
              if (name === 'tanh') return fromComplex(cTanh(z))
              if (name === 'sech') return fromComplex(cDiv({ re: 1, im: 0 }, cCosh(z)))
              if (name === 'csch') return fromComplex(cDiv({ re: 1, im: 0 }, cSinh(z)))
              if (name === 'coth') return fromComplex(cDiv(cCosh(z), cSinh(z)))
            }
            if (values.length === 1) return unary(values[0], builtin.call)
            if (values.length === 2 && values.some(Array.isArray)) return vector(values[0], values[1], builtin.call)
            return builtin.call(...values.map(numeric))
          }
        }
        if (vectorBuilders.has(name)) {
          if (args.length < 2 || args.length > 3) throw Error(`${name} needs 2 or 3 arguments.`)
          return (ctx: Runtime) => {
            const vals = args.map(arg => arg(ctx))
            if (vals.length === 2 && Array.isArray(vals[0]) && Array.isArray(vals[1])) {
              return vals[1].map((v, i) => v - (vals[0] as number[])[i])
            }
            return vals.map(numeric)
          }
        }
        if (statistics.has(name)) {
          const expected = ['quantile', 'dot', 'cross'].includes(name) ? 2 : ['min', 'max'].includes(name) ? null : 1
          if (expected !== null && args.length !== expected || !args.length || args.length > maxList) throw Error(`Check the arguments for ${name}.`)
          return (ctx: Runtime) => {
            const values = args.map(arg => arg(ctx))
            const data = values.length === 1 && !(['min', 'max'].includes(name) && !Array.isArray(values[0])) || ['quantile', 'dot', 'cross'].includes(name) ? list(values[0]) : values.map(numeric)
            if (name === 'length') return data.length
            if (!data.length || data.some(value => !Number.isFinite(value))) return NaN
            if (name === 'norm' || name === 'mag') return Math.hypot(...data)
            if (name === 'unit') { const m = Math.hypot(...data); return m === 0 ? data.map(() => NaN) : data.map(v => v / m) }
            if (name === 'cross') {
              const other = list(values[1])
              if (data.length !== 3 || other.length !== 3) throw Error('cross(u, v) requires two 3D vectors.')
              return [data[1] * other[2] - data[2] * other[1], data[2] * other[0] - data[0] * other[2], data[0] * other[1] - data[1] * other[0]]
            }
            if (name === 'dot') { const other = list(values[1]); if (other.length !== data.length) return NaN; return data.reduce((a, b, i) => a + b * other[i], 0) }
            if (name === 'sum') return data.reduce((a, b) => a + b, 0)
            if (name === 'product') return data.reduce((a, b) => a * b, 1)
            if (name === 'min') return Math.min(...data)
            if (name === 'max') return Math.max(...data)
            const mean = data.reduce((a, b) => a + b, 0) / data.length
            if (name === 'mean') return mean
            if (['median', 'quantile'].includes(name)) {
              const q = name === 'median' ? 0.5 : numeric(values[1]); if (q < 0 || q > 1) return NaN
              const sorted = [...data].sort((a, b) => a - b), index = (data.length - 1) * q, lower = Math.floor(index)
              return sorted[lower] + (index - lower) * ((sorted[lower + 1] ?? sorted[lower]) - sorted[lower])
            }
            const variance = data.reduce((a, b) => a + (b - mean) ** 2, 0) / (data.length - (name === 'stdp' ? 0 : 1))
            return name === 'variance' ? variance : Math.sqrt(variance)
          }
        }
        const def = definitions.get(name)
        if (!def?.args) throw Error(`Unsupported function: ${name}.`)
        if (args.length !== def.args.length) throw Error(`${name} needs ${def.args.length} argument(s).`)
        const fn = buildDefinition(def)
        return (ctx: Runtime) => withVariables(ctx, def.args!.map((name, i) => [name, args[i](ctx)]), () => fn(ctx))
      }
      throw Error('Use numbers, lists, conditions, and supported math functions only.')
    })()
    return ctx => { if (--ctx.remaining < 0) throw Error('Calculation limit exceeded.'); return evaluate(ctx) }
  }
  const run = (fn: Evaluate, x = 0, y = 0, t = 0): Value => fn({ vars: new Map<string, Value>([...base, ['x', x], ['y', y], ['t', t], ['theta', t]]), cache: new Map(), remaining: 5000 })
  const safe = (fn: Evaluate, x: number, y: number, t = 0): Value => { try { return run(fn, x, y, t) } catch { return NaN } }
  const asNumbers = (value: Value): number[] => (Array.isArray(value) ? value : [typeof value === 'number' ? value : NaN]).map(n => Number.isFinite(n) ? n : NaN)

  return texts.map((text, index) => {
    if (!text.trim()) return {}
    try {
      const source = normalized[index]; if (source instanceof Error) throw source
      const def = byIndex.get(index)
      if (def) {
        const fn = buildDefinition(def)
        if (def.args) return { label: `Function definition · ${def.name}(${def.args.join(', ')})` }
        const value = run(fn)
        if (isComplex(value)) return { label: `Complex · ${formatComplex(value)}` }
        if (typeof value === 'boolean' || asNumbers(value).some(n => !Number.isFinite(n))) throw Error('Definition has no finite real value or exceeds the calculation limit.')
        return { label: Array.isArray(value) ? `List · ${value.length} values` : `Constant · ${Number(value.toPrecision(8))}` }
      }
      const { body, conditions } = restrictions(source), eq = relation(body)
      const tupleBody = body.startsWith('(') && body.endsWith(')') ? splitTop(body.slice(1, -1), ',') : []
      const isTuple3 = tupleBody.length === 3
      const isTuple = tupleBody.length === 2, polar = eq?.left === 'r' && eq.op === '='
      const locals = new Set(isTuple || isTuple3 ? ['t'] : polar ? ['theta'] : ['x', 'y'])
      const checks = conditions.map(condition => build(readNode(conditionText(condition)), locals))
      const permitted = (ctx: Runtime) => checks.every(check => truth(check(ctx)))
      const costly = /\b(integral|sum|product|derivative|rootOf|argmin|argmax)\s*\(/.test(source)

      // 3D parametric curve: (fx(t), fy(t), fz(t))
      if (isTuple3) {
        const fx = build(readNode(tupleBody[0]), locals)
        const fy = build(readNode(tupleBody[1]), locals)
        const fz = build(readNode(tupleBody[2]), locals)
        const range = curveRange(conditions, 't', node => numeric(run(build(node, new Set()))))
        return { label: '3D parametric curve', costly, range, curve3d: t => {
          const value = safe(ctx => {
            if (!permitted(ctx)) return [NaN, NaN, NaN]
            return [numeric(fx(ctx)), numeric(fy(ctx)), numeric(fz(ctx))]
          }, 0, 0, t)
          return Array.isArray(value) && value.length === 3 && value.every(Number.isFinite) ? value as [number, number, number] : null
        } }
      }

      // 3D explicit surface z = f(x, y)
      if (eq?.left === 'z') {
        if (eq.op !== '=') throw Error('3D currently supports explicit surfaces z = f(x,y), not solid inequalities.')
        const fn = build(readNode(eq.right), new Set(['x', 'y']))
        return { label: '3D surface · z = f(x, y)', costly, surface: (x, y) => {
          const value = safe(ctx => permitted(ctx) ? fn(ctx) : NaN, x, y)
          return typeof value === 'number' && Number.isFinite(value) ? value : NaN
        } }
      }

      // 2D / 3D Vector arrow: vector(x, y), vector(x, y, z), vector([x0,y0], [x1,y1]), or vec(...)
      if (!eq && /^(vector|vec)\s*\(.*\)$/.test(body)) {
        const inner = body.slice(body.indexOf('(') + 1, -1)
        const vArgs = splitTop(inner, ',')
        if (vArgs.length === 2) {
          const e0 = build(readNode(vArgs[0]), locals), e1 = build(readNode(vArgs[1]), locals)
          const r0 = run(e0), r1 = run(e1)
          if (Array.isArray(r0) && Array.isArray(r1)) {
            if (r0.length === 3 && r1.length === 3) {
              return { label: `3D Vector · (${r0.join(', ')}) → (${r1.join(', ')})`, vectors3d: [{ from: r0 as [number, number, number], to: r1 as [number, number, number] }] }
            }
            if (r0.length === 2 && r1.length === 2) {
              return { label: `Vector · (${r0[0]}, ${r0[1]}) → (${r1[0]}, ${r1[1]})`, vectors: [{ from: r0 as [number, number], to: r1 as [number, number] }] }
            }
          }
          const vx = numeric(r0), vy = numeric(r1)
          if (Number.isFinite(vx + vy)) {
            return { label: `Vector · ⟨${Number(vx.toPrecision(6))}, ${Number(vy.toPrecision(6))}⟩`, vectors: [{ from: [0, 0], to: [vx, vy] }] }
          }
        }
        if (vArgs.length === 3) {
          const vx = numeric(run(build(readNode(vArgs[0]), locals)))
          const vy = numeric(run(build(readNode(vArgs[1]), locals)))
          const vz = numeric(run(build(readNode(vArgs[2]), locals)))
          if (Number.isFinite(vx + vy + vz)) {
            return { label: `3D Vector · ⟨${Number(vx.toPrecision(6))}, ${Number(vy.toPrecision(6))}, ${Number(vz.toPrecision(6))}⟩`, vectors3d: [{ from: [0, 0, 0], to: [vx, vy, vz] }] }
          }
        }
      }
      // 2D slope field: dy/dx = f(x, y) or y' = f(x, y)
      if (eq && eq.op === '=' && (eq.left.replace(/\s+/g, '') === 'dy/dx' || eq.left.replace(/\s+/g, '') === "y'")) {
        const fn = build(readNode(eq.right), new Set(['x', 'y']))
        return { label: 'Slope field · dy/dx', slopeField: true, vectorField: (x, y) => {
          const s = safe(ctx => permitted(ctx) ? numeric(fn(ctx)) : NaN, x, y)
          return typeof s === 'number' && Number.isFinite(s) ? [1, s] : null
        } }
      }

      // 2D vector field: field(P(x, y), Q(x, y))
      if (/^field\s*\(.*\)$/.test(body)) {
        const inner = body.slice(body.indexOf('(') + 1, -1)
        const args = splitTop(inner, ',')
        if (args.length !== 2) throw Error('field(P, Q) expects 2 components.')
        const fp = build(readNode(args[0]), new Set(['x', 'y']))
        const fq = build(readNode(args[1]), new Set(['x', 'y']))
        return { label: '2D vector field', vectorField: (x, y) => {
          const res = safe(ctx => permitted(ctx) ? [numeric(fp(ctx)), numeric(fq(ctx))] : [NaN, NaN], x, y)
          return Array.isArray(res) && res.length === 2 && res.every(Number.isFinite) ? res as [number, number] : null
        } }
      }
      if (isTuple || polar) {
        const first = build(readNode(isTuple ? tupleBody[0] : eq!.right), locals)
        const second = isTuple ? build(readNode(tupleBody[1]), locals) : null
        const parametric = polar || /\bt\b/.test(tupleBody.join(' '))
        if (!parametric) {
          if (!truth(run(ctx => permitted(ctx)))) return { points: [], label: 'Restricted point' }
          const xs = asNumbers(run(first)), ys = asNumbers(run(second!))
          if (xs.length !== ys.length && xs.length !== 1 && ys.length !== 1) throw Error('Point coordinate lists must have equal lengths.')
          const points: [number, number][] = Array.from({ length: Math.max(xs.length, ys.length) }, (_, i) => [xs[xs.length === 1 ? 0 : i], ys[ys.length === 1 ? 0 : i]])
          return { points: points.filter(p => p.every(Number.isFinite)), label: points.length === 1 ? 'Point' : `Point list · ${points.length} points` }
        }
        const range = curveRange(conditions, polar ? 'theta' : 't', node => numeric(run(build(node, new Set()))))
        return { label: polar ? 'Polar curve' : 'Parametric curve', costly, range, curve: t => {
          const value = safe(ctx => {
            if (!permitted(ctx)) return [NaN, NaN]
            const a = numeric(first(ctx))
            return polar ? [a * Math.cos(t), a * Math.sin(t)] : [a, numeric(second!(ctx))]
          }, 0, 0, t)
          return Array.isArray(value) && value.length === 2 && value.every(Number.isFinite) ? value as [number, number] : null
        } }
      }
      if (eq && ['<', '<=', '>', '>='].includes(eq.op)) {
        const node = readNode(body), contains = build(node, locals), residual = inequalityResidual(node, n => build(n, locals))
        const strict = /(^|[^<>=])[<>](?!=)/.test(body)
        return { implicit: true, label: 'Inequality · shaded region', costly,
          evaluate: (x, y) => numeric(safe(ctx => permitted(ctx) ? residual(ctx) : NaN, x, y)),
          inequality: { strict, contains: (x, y) => { const value = safe(ctx => permitted(ctx) && truth(contains(ctx)), x, y); return value === true } },
        }
      }
      if (eq && (!eq.left || !eq.right || !['=', '=='].includes(eq.op) || relation(eq.right) && !eq.right.includes('?'))) throw Error('Enter a complete equation.')
      // Complex parametric curve in t (e.g. e^(i*t) or t*e^(i*t)) plotted on the 2D Argand plane
      if (!eq && !/\b[xy]\b/.test(body) && /\bt\b/.test(body)) {
        const cfn = build(readNode(body), new Set(['t']))
        const testVal = safe(ctx => cfn(ctx), 0, 0, 1)
        if (isComplex(testVal)) {
          const range = curveRange(conditions, 't', node => numeric(run(build(node, new Set()))))
          return { label: 'Complex curve (Argand)', costly, range, curve: t => {
            const v = safe(ctx => permitted(ctx) ? cfn(ctx) : NaN, 0, 0, t)
            if (isComplex(v) && Number.isFinite(v.re + v.im)) return [v.re, v.im]
            if (typeof v === 'number' && Number.isFinite(v)) return [v, 0]
            return null
          } }
        }
      }
      const explicit = !!eq && eq.left === 'y' && !/\by\b/.test(eq.right)
      const expression = explicit ? eq!.right : eq ? `(${eq.left})-(${eq.right})` : body
      const fn = build(readNode(expression), locals)
      const evaluateValue = (x: number, y: number) => safe(ctx => permitted(ctx) ? fn(ctx) : NaN, x, y)
      const implicit = !explicit && (!!eq || /\by\b/.test(expression))
      const hasComplexY = explicit && /\bi\b/.test(expression) && (() => {
        const sample = evaluateValue(1, 0)
        return isComplex(sample) || isComplex(evaluateValue(0.7, 0))
      })()
      const label = hasComplexY ? 'Complex · Re & Im parts' : costly ? 'Numerical calculus / finite series' : body.includes('{') || body.includes('?') ? 'Piecewise function' : conditions.length ? 'Restricted curve' : implicit ? 'Implicit curve' : 'Function of x'
      const value = !/\b[xy]\b/.test(expression) && !implicit ? evaluateValue(0, 0) : null
      if (!eq && value && isComplex(value)) {
        return { points: [[value.re, value.im]], label: `Complex · ${formatComplex(value)}` }
      }
      // Detect definite integral with numeric bounds for visual area shading on 2D canvas
      let integralShading: { fn: (x: number) => number; lower: number; upper: number } | undefined
      const intMatch = /^integral\((.+),\s*([a-zA-Z]),\s*([^,]+),\s*([^)]+)\)$/.exec(expression.trim())
      if (intMatch && !implicit) {
        try {
          const lo = numeric(run(build(readNode(intMatch[3]), new Set())))
          const hi = numeric(run(build(readNode(intMatch[4]), new Set())))
          if (Number.isFinite(lo) && Number.isFinite(hi) && lo !== hi) {
            const integrand = build(readNode(intMatch[1]), new Set([intMatch[2]]))
            integralShading = {
              lower: Math.min(lo, hi),
              upper: Math.max(lo, hi),
              fn: (x: number) => {
                const v = safe(ctx => { (ctx as unknown as Record<string, unknown>)[intMatch[2]] = x; return numeric(integrand(ctx)) }, x, 0)
                return typeof v === 'number' && Number.isFinite(v) ? v : NaN
              },
            }
          }
        } catch { /* ignore if bounds are symbolic */ }
      }
      return { implicit, costly, integralShading, complexPair: hasComplexY || undefined, label: label === 'Function of x' ? label : typeof value === 'number' && Number.isFinite(value) ? `${label} · ${Number(value.toPrecision(8))}` : label,
        evaluate: (x, y) => {
          const v = evaluateValue(x, y)
          return hasComplexY && isComplex(v) ? v.re : asNumbers(v)[0] ?? NaN
        },
        ...(!implicit ? {
          evaluateSeries: (x: number, y: number) => {
            const v = evaluateValue(x, y)
            if (hasComplexY) {
              const c = isComplex(v) ? v : typeof v === 'number' ? { re: v, im: 0 } : { re: NaN, im: NaN }
              return [Number.isFinite(c.re) ? c.re : NaN, Number.isFinite(c.im) ? c.im : NaN]
            }
            return asNumbers(v)
          },
        } : {}),
      }
    } catch (e) { return { error: e instanceof Error ? e.message.replace(/\s*\(char.*$/, '') : 'Check your expression.' } }
  })
}

function inequalityResidual(raw: MathNode, compile: (node: MathNode) => Evaluate): Evaluate {
  const node = raw as Node
  if (node.type === 'ParenthesisNode') return inequalityResidual(node.content!, compile)
  if (node.type === 'OperatorNode' && ['<', '<=', '>', '>='].includes(node.op!)) {
    const [a, b] = node.args!.map(compile)
    return ctx => (node.op!.startsWith('<') ? 1 : -1) * (numeric(a(ctx)) - numeric(b(ctx)))
  }
  if (node.type === 'RelationalNode') {
    const args = node.params!.map(compile)
    if (node.conditionals!.some(op => !['smaller', 'smallerEq', 'larger', 'largerEq'].includes(op))) throw Error('Use <, <=, >, or >= for shaded regions.')
    return ctx => { const values = args.map(arg => numeric(arg(ctx))); return Math.max(...node.conditionals!.map((op, i) => (op.startsWith('smaller') ? 1 : -1) * (values[i] - values[i + 1]))) }
  }
  if (node.type === 'OperatorNode' && ['and', 'or'].includes(node.op!)) {
    const args = node.args!.map(arg => inequalityResidual(arg, compile))
    return ctx => (node.op === 'and' ? Math.max : Math.min)(...args.map(arg => numeric(arg(ctx))))
  }
  throw Error('Use comparisons such as y <= x^2 or x^2 + y^2 < 9.')
}

function curveRange(conditions: string[], variable: string, constant: (node: MathNode) => number): [number, number] {
  let lower: number | undefined, upper: number | undefined
  const apply = (left: MathNode, right: MathNode, op: string) => {
    const a = left as Node, b = right as Node
    if (a.type === 'SymbolNode' && a.name === variable) {
      const value = constant(right)
      if (op.startsWith('<')) upper = upper === undefined ? value : Math.min(upper, value)
      else if (op.startsWith('>')) lower = lower === undefined ? value : Math.max(lower, value)
    } else if (b.type === 'SymbolNode' && b.name === variable) apply(right, left, op.startsWith('<') ? op.replace('<', '>') : op.replace('>', '<'))
  }
  const inspect = (raw: MathNode) => {
    const node = raw as Node
    if (node.type === 'ParenthesisNode') { inspect(node.content!); return }
    if (node.type === 'OperatorNode' && node.op === 'and') { node.args!.forEach(inspect); return }
    if (node.type === 'RelationalNode') node.conditionals!.forEach((op, i) => apply(node.params![i], node.params![i + 1], relationOps[op]))
    else if (node.type === 'OperatorNode' && ['<', '<=', '>', '>='].includes(node.op!)) apply(node.args![0], node.args![1], node.op!)
  }
  for (const condition of conditions) inspect(readNode(conditionText(condition)))
  const range: [number, number] = [lower ?? 0, upper ?? 2 * Math.PI]
  if (!range.every(Number.isFinite) || range[0] >= range[1] || Math.abs(range[0]) > 1e6 || Math.abs(range[1]) > 1e6) throw Error('Curve bounds must be finite, increasing, and within ±1,000,000.')
  return range
}

function integrate(fn: (x: number) => number, lower: number, upper: number): number {
  if (lower === upper) return 0
  if (lower > upper) return -integrate(fn, upper, lower)
  let samples = 0
  const f = (x: number) => { if (++samples > 512) throw Error('Integral did not converge within the sample limit.'); const value = fn(x); if (!Number.isFinite(value)) throw Error('Integral is undefined on this interval.'); return value }
  const simpson = (a: number, b: number, fa: number, fm: number, fb: number) => (b - a) * (fa + 4 * fm + fb) / 6
  const visit = (a: number, b: number, fa: number, fm: number, fb: number, estimate: number, tolerance: number, depth: number): number => {
    const mid = (a + b) / 2, fl = f((a + mid) / 2), fr = f((mid + b) / 2)
    const left = simpson(a, mid, fa, fl, fm), right = simpson(mid, b, fm, fr, fb), delta = left + right - estimate
    if (Math.abs(delta) <= 15 * tolerance) return left + right + delta / 15
    if (!depth) throw Error('Integral did not converge.')
    return visit(a, mid, fa, fl, fm, left, tolerance / 2, depth - 1) + visit(mid, b, fm, fr, fb, right, tolerance / 2, depth - 1)
  }
  const fa = f(lower), fm = f((lower + upper) / 2), fb = f(upper), estimate = simpson(lower, upper, fa, fm, fb)
  return visit(lower, upper, fa, fm, fb, estimate, 1e-7 * Math.max(1, Math.abs(estimate)), 10)
}
