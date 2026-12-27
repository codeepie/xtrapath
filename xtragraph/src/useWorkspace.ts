import { useCallback, useReducer } from 'react'
import { historyReducer, loadWorkspace, type History, type Workspace } from './workspace'

export function useWorkspace() {
  const [history, dispatch] = useReducer(historyReducer<Workspace>, undefined, (): History<Workspace> => ({ past: [], present: loadWorkspace(), future: [] }))
  const edit = useCallback((update: (value: Workspace) => Workspace, group?: string) => dispatch({ type: 'edit', update, group, at: Date.now() }), [])
  const undo = useCallback(() => dispatch({ type: 'undo' }), [])
  const redo = useCallback(() => dispatch({ type: 'redo' }), [])
  return { workspace: history.present, edit, undo, redo, canUndo: !!history.past.length, canRedo: !!history.future.length }
}
