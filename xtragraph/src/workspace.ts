import type { Expression, Parameters } from './graph'
import { parameterNames, parameterValueLimit } from './graph'
import { getParameterRange, snapParameter, validateParameterRange, type ParameterRange, type ParameterRanges } from './ranges'
import { validateTables, type DataTable } from './data'
import { validateSurfaceSettings, type SurfaceSettings } from './surfaces'

export const colors = ['#7160e8', '#e78c55', '#39a99c', '#d8648a', '#5797d5']
export interface Workspace { expressions: Expression[]; parameters: Parameters; parameterRanges?: ParameterRanges; tables?: DataTable[]; dimension?: '2d' | '3d'; surfaceSettings?: SurfaceSettings }
export const initialWorkspace: Workspace = {
  expressions: [
    { id: '1', text: 'y = sin(x)', color: colors[0], visible: true },
    { id: '2', text: 'y = 0.15x^2 - 2', color: colors[1], visible: true },
    { id: '3', text: 'y = cos(x) + 2', color: colors[2], visible: true },
  ],
  parameters: { a: 1 },
}

export function parseWorkspace(raw: unknown): Workspace {
  // Accept original expression-only links as well as version-two workspaces.
  const data = (Array.isArray(raw) ? { expressions: raw, parameters: { a: 1 } } : raw) as Workspace | null
  if (!data || !Array.isArray(data.expressions) || data.expressions.length > 40 ||
    !data.expressions.every(e => e && typeof e.id === 'string' && typeof e.text === 'string' && e.text.length <= 500 && /^#[0-9a-f]{6}$/i.test(e.color) && typeof e.visible === 'boolean') ||
    new Set(data.expressions.map(e => e.id)).size !== data.expressions.length ||
    !data.parameters || typeof data.parameters !== 'object' || Array.isArray(data.parameters) ||
    Object.entries(data.parameters).some(([key, value]) => !parameterNames.includes(key as keyof Parameters) || typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > parameterValueLimit)) {
    throw Error('Invalid graph data.')
  }
  if (data.parameterRanges !== undefined) {
    if (!data.parameterRanges || typeof data.parameterRanges !== 'object' || Array.isArray(data.parameterRanges)) throw Error('Invalid parameter ranges.')
    for (const [name, range] of Object.entries(data.parameterRanges)) {
      if (!parameterNames.includes(name as keyof Parameters)) throw Error('Invalid parameter name.')
      validateParameterRange(range)
    }
  }
  for (const [name, value] of Object.entries(data.parameters)) {
    const range = getParameterRange(data.parameterRanges, name as keyof Parameters)
    if (value < range.min || value > range.max) throw Error('Parameter value is outside its range.')
  }
  const tables = data.tables === undefined ? undefined : validateTables(data.tables)
  if (data.dimension !== undefined && !['2d', '3d'].includes(data.dimension)) throw Error('Invalid graph dimension.')
  const surfaceSettings = data.surfaceSettings === undefined ? undefined : validateSurfaceSettings(data.surfaceSettings)
  return { expressions: data.expressions, parameters: data.parameters, ...(data.parameterRanges ? { parameterRanges: data.parameterRanges } : {}), ...(tables ? { tables } : {}), ...(data.dimension ? { dimension: data.dimension } : {}), ...(surfaceSettings ? { surfaceSettings } : {}) }
}

export function withParameterRange(workspace: Workspace, name: keyof Parameters, input: ParameterRange): Workspace {
  const range = validateParameterRange(input)
  const value = workspace.parameters[name]
  if (value === undefined) return workspace
  return {
    ...workspace,
    parameterRanges: { ...workspace.parameterRanges, [name]: range },
    parameters: { ...workspace.parameters, [name]: snapParameter(value, range) },
  }
}

export function loadWorkspace(): Workspace {
  try {
    const raw = location.hash ? decodeURIComponent(location.hash.slice(1)) : localStorage.getItem('xtragraph')
    return raw ? parseWorkspace(JSON.parse(raw)) : initialWorkspace
  } catch { return initialWorkspace }
}

export interface History<T> { past: T[]; present: T; future: T[]; group?: string; at?: number }
export type HistoryAction<T> =
  | { type: 'edit'; update: (value: T) => T; group?: string; at: number }
  | { type: 'undo' | 'redo' }

export function historyReducer<T>(state: History<T>, action: HistoryAction<T>): History<T> {
  if (action.type === 'undo') {
    if (!state.past.length) return state
    return { past: state.past.slice(0, -1), present: state.past[state.past.length - 1], future: [state.present, ...state.future] }
  }
  if (action.type === 'redo') {
    if (!state.future.length) return state
    return { past: [...state.past, state.present].slice(-100), present: state.future[0], future: state.future.slice(1) }
  }
  if (action.type === 'edit') {
    const present = action.update(state.present)
    if (JSON.stringify(present) === JSON.stringify(state.present)) return state
    const grouped = action.group && action.group === state.group && action.at - (state.at ?? 0) < 750 && !state.future.length
    return { past: grouped ? state.past : [...state.past, state.present].slice(-100), present, future: [], group: action.group, at: action.at }
  }
  return state
}
