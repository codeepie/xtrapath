import { compileExpressions, type MathSymbols, type Parameters } from './graph.ts'
import type { FitType } from './data.ts'

export interface AiReply { reply: string; expressions: string[] }
export interface ChatMessage { role: 'user' | 'assistant'; content: string }
export interface AiTableContext { name: string; points: [number, number][]; fit: FitType; totalPoints: number }

// Model output is untrusted: validate it on the server and again before rendering/applying.
export function parseAiReply(value: unknown, parameters: Parameters, context: string[] = [], symbols: MathSymbols = {}): AiReply {
  if (!value || typeof value !== 'object') throw Error('The AI returned an invalid response. Please try again.')
  const data = value as Record<string, unknown>
  if (typeof data.reply !== 'string' || !data.reply.trim() || data.reply.length > 8000 || !Array.isArray(data.expressions) || data.expressions.length > 6) throw Error('The AI returned an invalid response. Please try again.')
  const expressions: string[] = []
  for (const expression of data.expressions) {
    if (typeof expression !== 'string' || !expression.trim() || expression.length > 500) throw Error('The AI suggested an unsupported equation. Ask it to use supported functions and existing parameters.')
    if (!expressions.includes(expression)) expressions.push(expression)
  }
  const compiled = compileExpressions([...context, ...expressions], parameters, symbols).slice(context.length)
  if (compiled.some(expression => expression.error)) throw Error('The AI suggested an unsupported equation. Ask it to use supported functions and existing parameters.')
  return { reply: data.reply.trim(), expressions }
}
