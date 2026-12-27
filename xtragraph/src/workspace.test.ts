import { describe, expect, it } from 'vitest'
import { historyReducer, initialWorkspace, parseWorkspace, type History } from './workspace'

describe('saved workspaces', () => {
  it('loads previous expression-only links', () => {
    expect(parseWorkspace(initialWorkspace.expressions)).toEqual(initialWorkspace)
  })
  it('preserves slider values', () => {
    const workspace = { ...initialWorkspace, parameters: { a: 2.5, b: -3 } }
    expect(parseWorkspace(JSON.parse(JSON.stringify(workspace)))).toEqual(workspace)
  })
  it('rejects invalid data safely', () => {
    for (const data of [null, {}, [null], { ...initialWorkspace, parameters: { x: 2 } }, { ...initialWorkspace, parameters: { a: Infinity } }, { ...initialWorkspace, parameters: { a: 99 } }, { ...initialWorkspace, expressions: [initialWorkspace.expressions[0], initialWorkspace.expressions[0]] }]) expect(() => parseWorkspace(data)).toThrow()
  })
})

describe('workspace history', () => {
  const start: History<number> = { past: [], present: 0, future: [] }
  it('undoes and redoes changes', () => {
    const changed = historyReducer(start, { type: 'edit', update: () => 1, at: 1 })
    const undone = historyReducer(changed, { type: 'undo' })
    expect(undone.present).toBe(0)
    expect(historyReducer(undone, { type: 'redo' }).present).toBe(1)
  })
  it('groups typing and slider drags into one undo step', () => {
    let history = historyReducer(start, { type: 'edit', update: () => 1, at: 10, group: 'a' })
    history = historyReducer(history, { type: 'edit', update: () => 2, at: 100, group: 'a' })
    expect(history.past).toEqual([0])
    expect(historyReducer(history, { type: 'undo' }).present).toBe(0)
  })
  it('clears redo on a new edit and ignores no-op edits', () => {
    expect(historyReducer(start, { type: 'edit', update: v => v, at: 0 })).toBe(start)
    let history = historyReducer(start, { type: 'edit', update: () => 1, at: 1 })
    history = historyReducer(history, { type: 'undo' })
    history = historyReducer(history, { type: 'edit', update: () => 2, at: 2 })
    expect(history.future).toEqual([])
    expect(history.present).toBe(2)
  })
  it('bounds history size', () => {
    let history = start
    for (let i = 1; i <= 150; i++) history = historyReducer(history, { type: 'edit', update: () => i, at: i })
    expect(history.past).toHaveLength(100)
  })
})
