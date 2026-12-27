import { describe, expect, it } from 'vitest'
import { parseAiReply } from './ai'

describe('AI proposal validation', () => {
  it('accepts supported curves and deduplicates proposals', () => {
    expect(parseAiReply({ reply: 'A circle.', expressions: ['x^2+y^2=9', 'x^2+y^2=9'] }, {})).toEqual({ reply: 'A circle.', expressions: ['x^2+y^2=9'] })
  })
  it('allows explanations without modifying the graph', () => {
    expect(parseAiReply({ reply: 'The sine function is periodic.', expressions: [] }, {}).expressions).toEqual([])
  })
  it('rejects invalid structures, unsupported syntax and unknown parameters', () => {
    for (const response of [null, { reply: '', expressions: [] }, { reply: 'Hello' }, { reply: 'Hello', expressions: ['y = z*x'] }, { reply: 'Hello', expressions: ['import("x")'] }, { reply: 'Hello', expressions: ['y ='] }, { reply: 'Hello', expressions: Array(7).fill('y=x') }]) expect(() => parseAiReply(response, {})).toThrow()
  })
  it('supports current slider parameters', () => {
    expect(parseAiReply({ reply: 'Move a.', expressions: ['y=a*sin(x)'] }, { a: 2 }).expressions).toEqual(['y=a*sin(x)'])
  })
  it('validates new math and dependent definitions together against graph context', () => {
    expect(parseAiReply({ reply: 'Try these.', expressions: ['f(u)=u^2', 'y=f(x)', 'y<=f(x)'] }, {}).expressions).toHaveLength(3)
    expect(parseAiReply({ reply: 'The derivative.', expressions: ["y=f'(x)"] }, {}, ['f(u)=u^3']).expressions).toEqual(["y=f'(x)"])
    expect(parseAiReply({ reply: 'Mean.', expressions: ['y=mean(y_1)'] }, {}, [], { y_1: [1, 3, 5] }).expressions).toEqual(['y=mean(y_1)'])
    expect(() => parseAiReply({ reply: 'Bad.', expressions: ['f(u)=f(u)', 'y=f(x)'] }, {})).toThrow()
    expect(() => parseAiReply({ reply: 'Bad.', expressions: ['q=import("x")', 'y=q'] }, {})).toThrow()
  })
})
