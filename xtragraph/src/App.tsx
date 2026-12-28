import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Activity, Plus, House, Settings2, Download, Share2, X, BookOpen, Check, PanelLeftClose, PanelLeftOpen, MousePointer2, Undo2, Redo2, Sparkles, ChevronUp, ChevronDown, Table2, SlidersHorizontal, ArrowUpRight, Camera, Copy, FileCode2, Code2, Compass, Play, Pause, RotateCcw, Moon, Sun, Menu } from 'lucide-react'
import { compileExpressions, parameterNames, type Expression, type Parameters, type View } from './graph'
import { colors } from './workspace'
import { useWorkspace } from './useWorkspace'
import { ParameterPanel } from './ParameterPanel'
import { useParameterAnimation } from './useParameterAnimation'
import { drawGraph, zoomView } from './rendering'
import { useGraphGestures } from './useGraphGestures'
import { regress, tablePoints, tableSymbols, type DataTable } from './data'
import { TablePanel } from './TablePanel'
import type { Graph3DHandle } from './Graph3D'
import { defaultSurfaceSettings } from './surfaces'
import { SurfaceControls } from './SurfaceControls'
import { MathView } from './MathView'
import { latexToMath, mathToLatex } from './latex'
import { generateOverleafTex } from './texExport'
import { generateSvgExport } from './svgExport'
import 'katex/dist/katex.min.css'
import './App.css'
import './responsive.css'
import './math-ui.css'
import './three-ui.css'
import './studio.css'

const home: View = { x: 0, y: 0, scale: 65 }
const emptyTables: DataTable[] = []
const Graph3D = lazy(() => import('./Graph3D').then(module => ({ default: module.Graph3D })))
const ChatPanel = lazy(() => import('./ChatPanel').then(module => ({ default: module.ChatPanel })))
const MathGuide = lazy(() => import('./MathGuide').then(module => ({ default: module.MathGuide })))
const GraphRecorder = lazy(() => import('./GraphRecorder').then(module => ({ default: module.GraphRecorder })))

function missingSliderParams(text: string, parameters: Parameters): (keyof Parameters)[] {
  if (!text.trim()) return []
  const normalized = latexToMath(text).replace(/\\[a-zA-Z]+/g, ' ')
  // Strip LHS assignment name like "f(x) =" or "a =" so we don't prompt for defined symbols
  const rhs = normalized.includes('=') ? normalized.slice(normalized.indexOf('=') + 1) : normalized
  return parameterNames.filter(name => {
    if (parameters[name] !== undefined) return false
    return new RegExp(`\\b${name}\\b`).test(rhs)
  })
}

function App() {
  const { workspace, edit, undo: undoWorkspace, redo: redoWorkspace, canUndo, canRedo } = useWorkspace()
  const animation = useParameterAnimation(edit)
  const { stopAll } = animation
  const undo = useCallback(() => { stopAll(); undoWorkspace() }, [stopAll, undoWorkspace])
  const redo = useCallback(() => { stopAll(); redoWorkspace() }, [stopAll, redoWorkspace])
  const { expressions, parameters } = workspace
  const tables = workspace.tables ?? emptyTables
  const dimension = workspace.dimension ?? '2d'
  const surfaceSettings = workspace.surfaceSettings ?? defaultSurfaceSettings
  const [mode, setMode] = useState<'manual' | 'ai'>('manual')
  const [view, setView] = useState<View>(home)
  const [grid, setGrid] = useState(true)
  const [settings, setSettings] = useState(false)
  const [recorderOpen, setRecorderOpen] = useState(false)
  const [examples, setExamples] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [texModalOpen, setTexModalOpen] = useState(false)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [cameraMode, setCameraMode] = useState<'free' | 'follow-x' | 'follow-y' | 'follow-xy' | 'pan-x'>('free')
  const [drawProgress, setDrawProgress] = useState(1)
  const [drawPlaying, setDrawPlaying] = useState(false)
  const [drawLoop, setDrawLoop] = useState(false)
  const [canvasTheme, setCanvasTheme] = useState<'light' | 'dark'>('light')
  const [autoOrbit3d, setAutoOrbit3d] = useState(false)
  const [sidebar, setSidebar] = useState(true)
  const [panelExpanded, setPanelExpanded] = useState(false)
  const [notice, setNotice] = useState('')
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null)
  const [size, setSize] = useState({ width: 800, height: 600 })
  const canvas = useRef<HTMLCanvasElement>(null)
  const graph3d = useRef<Graph3DHandle>(null)
  const buffer = useRef<HTMLCanvasElement | null>(null)
  const container = useRef<HTMLDivElement>(null)
  const gestures = useGraphGestures(view, setView, setPointer)
  const symbols = useMemo(() => tableSymbols(tables), [tables])
  const compiled = useMemo(() => {
    const results = compileExpressions(expressions.map(e => e.text), parameters, symbols)
    return expressions.map((e, i) => ({ ...e, ...results[i] }))
  }, [expressions, parameters, symbols])
  const dataGraphs = useMemo(() => tables.flatMap(table => {
    const points = tablePoints(table)
    const scatter = { points, visible: table.visible, color: table.color }
    try { const fit = regress(points, table.fit); return fit ? [scatter, { evaluate: (x: number) => fit.predict(x), visible: table.visible, color: table.color }] : [scatter] } catch { return [scatter] }
  }), [tables])
  const [activeId, setActiveId] = useState<string | null>(null)
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({})
  const insertSymbol = (sym: string) => {
    const targetId = activeId ?? expressions[expressions.length - 1]?.id
    if (!targetId) {
      if (expressions.length < 40) {
        const id = crypto.randomUUID()
        setExpressions(list => [...list, { id, text: sym, color: colors[list.length % colors.length], visible: true }])
        setActiveId(id)
      }
      return
    }
    const expr = expressions.find(e => e.id === targetId)
    if (!expr) return
    const inputEl = inputRefs.current[targetId]
    const start = inputEl?.selectionStart ?? expr.text.length
    const end = inputEl?.selectionEnd ?? expr.text.length
    const before = expr.text.slice(0, start)
    const after = expr.text.slice(end)
    const needsSpace = before.length > 0 && !before.endsWith(' ') && !before.endsWith('(') && !sym.startsWith('^') && !sym.startsWith('_')
    const inserted = (needsSpace ? ' ' : '') + sym
    const nextText = before + inserted + after
    update(targetId, { text: nextText })
    const caretOffset = inserted.indexOf('{}') !== -1 ? inserted.indexOf('{}') + 1 : inserted.indexOf('()') !== -1 ? inserted.indexOf('()') + 1 : inserted.length
    const nextCaret = before.length + caretOffset
    requestAnimationFrame(() => {
      const el = inputRefs.current[targetId]
      if (el) {
        el.focus()
        el.setSelectionRange(nextCaret, nextCaret)
      }
    })
  }
  const addSliders = (names: (keyof Parameters)[]) => {
    if (!names.length) return
    edit(w => {
      const nextParams = { ...w.parameters }
      for (const name of names) {
        if (nextParams[name] === undefined) nextParams[name] = 1
      }
      return { ...w, parameters: nextParams }
    })
    setNotice(`Added slider${names.length > 1 ? 's' : ''}: ${names.join(', ')}`)
  }
  const setExpressions = (update: (list: Expression[]) => Expression[], group?: string) => edit(w => ({ ...w, expressions: update(w.expressions).slice(0, 40) }), group)
  useEffect(() => { try { localStorage.setItem('xtragraph', JSON.stringify(workspace)) } catch { /* Storage may be disabled. */ } }, [workspace])
  useEffect(() => {
    // Match the visible viewport when the phone keyboard/browser chrome changes height.
    const update = () => document.documentElement.style.setProperty('--app-height', `${window.visualViewport?.height ?? window.innerHeight}px`)
    update()
    window.addEventListener('resize', update)
    window.visualViewport?.addEventListener('resize', update)
    return () => { window.removeEventListener('resize', update); window.visualViewport?.removeEventListener('resize', update); document.documentElement.style.removeProperty('--app-height') }
  }, [])
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (target.closest('input, textarea, [contenteditable="true"]') || !(event.metaKey || event.ctrlKey)) return
      if (event.key.toLowerCase() === 'z') { event.preventDefault(); if (event.shiftKey) redo(); else undo() }
      if (event.key.toLowerCase() === 'y') { event.preventDefault(); redo() }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [undo, redo])
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(''), 2600); return () => clearTimeout(timer) }, [notice])
  useEffect(() => {
    if (!container.current) return
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }))
    observer.observe(container.current)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    const element = canvas.current
    if (!element) return
    let frame = 0
    let queued: { px: number; py: number; factor: number }[] = []
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      const rect = element.getBoundingClientRect()
      const px = event.clientX - rect.left - rect.width / 2
      const py = event.clientY - rect.top - rect.height / 2
      if (rect.width <= 0 || rect.height <= 0) return
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1)
      queued.push({ px, py, factor: Math.exp(-Math.max(-1000, Math.min(1000, delta)) * 0.0015) })
      if (!frame) frame = requestAnimationFrame(() => {
        const events = queued; queued = []; frame = 0
        setView(v => events.reduce((current, item) => zoomView(current, item.factor, item.px, item.py), v))
      })
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => { element.removeEventListener('wheel', wheel); cancelAnimationFrame(frame) }
  }, [dimension])
  useEffect(() => {
    if (!drawPlaying) return
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.08)
      last = now
      setDrawProgress(prev => {
        const next = prev + dt * 0.28
        if (next >= 1) {
          if (drawLoop) return 0
          setDrawPlaying(false)
          return 1
        }
        return next
      })
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [drawPlaying, drawLoop])

  useEffect(() => {
    // Follow camera in X/Y when animating parameters
    if (cameraMode !== 'follow-x' && cameraMode !== 'follow-y' && cameraMode !== 'follow-xy') return
    let targetPt: [number, number] | null = null
    for (const expr of compiled) {
      if (expr.visible && expr.points?.length) { targetPt = expr.points[0]; break }
    }
    if (!targetPt && (animation.playing.size > 0 || Object.keys(parameters).length > 0)) {
      const activeParam = Array.from(animation.playing)[0] ?? (Object.keys(parameters)[0] as keyof Parameters | undefined)
      const px = activeParam ? parameters[activeParam] : undefined
      if (typeof px === 'number' && Number.isFinite(px)) {
        const fnExpr = compiled.find(e => e.visible && e.evaluate && !e.implicit)
        const py = fnExpr ? fnExpr.evaluate!(px, 0) : 0
        targetPt = [px, Number.isFinite(py) ? py : 0]
      }
    }
    if (targetPt && dimension === '2d') {
      const [tx, ty] = targetPt
      setView(v => {
        const nx = (cameraMode === 'follow-x' || cameraMode === 'follow-xy') ? tx : v.x
        const ny = (cameraMode === 'follow-y' || cameraMode === 'follow-xy') ? ty : v.y
        return nx === v.x && ny === v.y ? v : { ...v, x: nx, y: ny }
      })
    }
  }, [compiled, parameters, cameraMode, animation.playing, dimension])

  useEffect(() => {
    if (cameraMode !== 'pan-x' || dimension !== '2d') return
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1)
      last = now
      setView(v => ({ ...v, x: v.x + dt * 1.5 }))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [cameraMode, dimension])

  useEffect(() => {
    const element = canvas.current
    if (!element || size.width <= 0 || size.height <= 0) return
    const frame = requestAnimationFrame(() => {
      buffer.current ??= document.createElement('canvas')
      drawGraph(element, buffer.current, size.width, size.height, view, [...compiled, ...dataGraphs], grid, drawProgress, canvasTheme)
    })
    return () => cancelAnimationFrame(frame)
  }, [compiled, dataGraphs, view, size, grid, dimension, drawProgress, canvasTheme])
  const update = (id: string, patch: Partial<Expression>) => edit(w => {
    const is3dExpr = patch.text ? (/^\s*z\s*=/.test(patch.text) || /\bz\b/.test(patch.text) || /^\([^,]+,[^,]+,[^,]+\)$/.test(patch.text.trim()) || /^(vector|vec)\s*\([^,]+,[^,]+,[^,]+\)$/.test(patch.text.trim())) : false
    return { ...w, expressions: w.expressions.map(e => e.id === id ? { ...e, ...patch } : e), ...(is3dExpr ? { dimension: '3d' as const } : {}) }
  }, patch.text !== undefined ? `expression:${id}` : undefined)
  const add = () => setExpressions(list => [...list, { id: crypto.randomUUID(), text: '', color: colors[list.length % colors.length], visible: true }])
  const jumpTo = (selector: string) => {
    const target = document.querySelector<HTMLElement>(selector)
    target?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
    target?.querySelector<HTMLElement>('button, input')?.focus({ preventScroll: true })
  }
  const resetView = () => { if (dimension === '3d') graph3d.current?.reset(); else setView(home) }
  const share = async () => {
    const hash = encodeURIComponent(JSON.stringify(workspace))
    try { await navigator.clipboard.writeText(`${location.origin}${location.pathname}#${hash}`); setNotice('Graph link copied to clipboard') } catch { location.hash = hash; setNotice('Share link is in the address bar') }
  }
  const copyLatex = async (text?: string) => {
    const items = text !== undefined
      ? [mathToLatex(text)]
      : expressions.map(e => mathToLatex(e.text)).filter(Boolean)
    const payload = items.join('\n')
    if (!payload) { setNotice('No expressions to copy'); return }
    try {
      await navigator.clipboard.writeText(payload)
      setNotice(text !== undefined ? 'LaTeX copied for Desmos' : `Copied ${items.length} LaTeX expression${items.length === 1 ? '' : 's'}`)
    } catch {
      setNotice('Clipboard unavailable — copy from expression box')
    }
  }
  const download = () => { const image = dimension === '3d' ? graph3d.current?.png() : canvas.current?.toDataURL(); if (!image) { setNotice('The graph is not ready to export.'); return } const link = document.createElement('a'); link.download = 'xtragraph.png'; link.href = image; link.click(); setNotice('Graph exported as PNG') }
  const downloadSvg = () => {
    if (dimension === '3d') { setNotice('Vector SVG export is available in 2D mode; use PNG for 3D.'); return }
    const svg = generateSvgExport(size.width, size.height, view, [...compiled, ...dataGraphs], grid, canvasTheme)
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a'); link.download = 'xtragraph.svg'; link.href = url; link.click()
    URL.revokeObjectURL(url)
    setNotice('Vector SVG exported')
  }
  const renderRecordingFrame = useCallback((target: HTMLCanvasElement, recordingBuffer: HTMLCanvasElement, width: number, height: number) => {
    if (dimension === '2d') {
      const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(16_000_000 / (width * height)))
      drawGraph(target, recordingBuffer, width / ratio, height / ratio, view, [...compiled, ...dataGraphs], grid, drawProgress, canvasTheme)
      return
    }
    target.width = width; target.height = height
    const context = target.getContext('2d')
    const source = container.current?.querySelector('canvas')
    if (!context) return
    context.fillStyle = canvasTheme === 'dark' ? '#0e111d' : '#f4f5fa'; context.fillRect(0, 0, width, height)
    if (!source || !source.width || !source.height) return
    const scale = Math.min(width / source.width, height / source.height)
    const drawWidth = source.width * scale, drawHeight = source.height * scale
    context.drawImage(source, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight)
  }, [compiled, dataGraphs, dimension, grid, view, drawProgress, canvasTheme])
  const applySuggestions = (suggestions: string[]): string | null => {
    if (expressions.length + suggestions.length > 40) return 'This workspace supports up to 40 expressions. Remove some before adding more.'
    const results = compileExpressions([...expressions.map(e => e.text), ...suggestions], parameters, symbols).slice(expressions.length)
    for (const [i, text] of suggestions.entries()) {
      const { error } = results[i]
      if (!text.trim() || error) return `Cannot add ${text}: ${error || 'Empty expression.'}`
    }
    const additions = suggestions.map((text, index) => ({ id: crypto.randomUUID(), text, visible: true, color: colors[(expressions.length + index) % colors.length] }))
    edit(w => ({ ...w, expressions: [...w.expressions, ...additions], ...(suggestions.some(text => /^\s*z\s*=/.test(text)) ? { dimension: '3d' as const } : {}) }))
    setNotice(`${suggestions.length} expression${suggestions.length === 1 ? '' : 's'} added. You can undo this.`)
    return null
  }

  return <div className={`app ${panelExpanded ? 'panel-expanded' : ''}`}>
    <header className="topbar">
      <div className="topbar-left">
        <button type="button" className="icon-button mobile-menu-trigger" aria-label="Open menu" onClick={() => setMobileMenuOpen(true)}><Menu size={20} /></button>
        <a className="brand" href="/views/xtraTools.html" title="Back to XtraTools" aria-label="XtraTools"><span className="brand-icon"><Activity size={20} /></span>XtraGraph</a>
      </div>
      <div className="header-actions">
        <button className="subtle examples-button" onClick={() => setExamples(true)}><BookOpen size={15} /> Examples</button>
        <button className="subtle topbar-tex-btn" title="Export LaTeX / TikZ pgfplots TeX code" onClick={() => setTexModalOpen(true)}><FileCode2 size={15} /> LaTeX / TeX</button>
        <button className="share-button" onClick={share}><Share2 size={15} /> Share</button>
      </div>
    </header>
    <main>
      <aside className={`sidebar ${mode === 'ai' ? 'ai-sidebar' : ''} ${sidebar ? '' : 'collapsed'}`}>
        <div className="sidebar-title"><div><h1>{mode === 'manual' ? 'Expressions' : 'Graph companion'}<span className="workspace-badge">{mode === 'manual' ? 'ƒ' : 'AI'}</span></h1></div><div className="panel-actions">{mode === 'ai' && <button className="copy-latex-btn" onClick={() => setMode('manual')}>Manual</button>}<button className="icon-button mobile-panel-toggle" aria-label={panelExpanded ? 'Shrink panel' : 'Expand panel'} aria-expanded={panelExpanded} onClick={() => setPanelExpanded(!panelExpanded)}>{panelExpanded ? <ChevronDown size={19} /> : <ChevronUp size={19} />}</button><button className="icon-button desktop-sidebar-close" title="Hide sidebar" onClick={() => setSidebar(false)}><PanelLeftClose size={18} /></button></div></div>
        <div className="workspace-toolbar"><span>{expressions.length} / 40 expressions</span><div><button className="icon-button" title="Undo (⌘/Ctrl Z)" disabled={!canUndo} onClick={undo}><Undo2 size={16} /></button><button className="icon-button" title="Redo (⌘/Ctrl Shift Z)" disabled={!canRedo} onClick={redo}><Redo2 size={16} /></button></div></div>
        <div className="manual-workspace" hidden={mode !== 'manual'}>
          <nav className="workspace-shortcuts" aria-label="Workspace tools"><button onClick={() => jumpTo('.expression-list')}><Activity size={14} /> Graphs</button><button onClick={() => jumpTo('.data-panel')}><Table2 size={14} /> Data</button><button onClick={() => jumpTo('.parameters-panel')}><SlidersHorizontal size={14} /> Sliders</button></nav>
          <div className="math-toolbar" role="toolbar" aria-label="Math symbol shortcuts">
            <button type="button" className="math-btn" title="Fraction" onClick={() => insertSymbol('\\frac{1}{2}')}>½</button>
            <button type="button" className="math-btn" title="Square root" onClick={() => insertSymbol('\\sqrt{x}')}>√x</button>
            <button type="button" className="math-btn" title="Squared" onClick={() => insertSymbol('^2')}>x²</button>
            <button type="button" className="math-btn" title="Power" onClick={() => insertSymbol('^{n}')}>xⁿ</button>
            <button type="button" className="math-btn" title="Pi" onClick={() => insertSymbol('\\pi')}>π</button>
            <button type="button" className="math-btn" title="Theta" onClick={() => insertSymbol('\\theta')}>θ</button>
            <button type="button" className="math-btn" title="Sine" onClick={() => insertSymbol('\\sin(x)')}>sin</button>
            <button type="button" className="math-btn" title="Cosine" onClick={() => insertSymbol('\\cos(x)')}>cos</button>
            <button type="button" className="math-btn" title="Tangent" onClick={() => insertSymbol('\\tan(x)')}>tan</button>
            <button type="button" className="math-btn" title="Less than or equal" onClick={() => insertSymbol('\\le')}>≤</button>
            <button type="button" className="math-btn" title="Greater than or equal" onClick={() => insertSymbol('\\ge')}>≥</button>
            <button type="button" className="math-btn" title="Absolute value" onClick={() => insertSymbol('|x|')}>|x|</button>
          </div>
          <div className="expression-list">
            {compiled.map((expression, index) => {
              const missing = expression.error ? missingSliderParams(expression.text, parameters) : []
              return <div className={`expression-card ${expression.error ? 'invalid' : ''} ${expression.visible ? '' : 'expression-muted'}`} style={{ '--expression-color': expression.color } as CSSProperties} key={expression.id}>
                <div className="expression-meta"><span className="expression-number">{String(index + 1).padStart(2, '0')}</span><div className="expression-meta-actions"><button type="button" className="copy-latex-btn" title="Switch to AI assistant" onClick={() => { setMode('ai'); setSidebar(true) }}><Sparkles size={11} /> AI</button>{expression.text.trim() && <button type="button" className="copy-latex-btn" title="Copy LaTeX for Desmos" onClick={() => copyLatex(expression.text)}><Copy size={11} /> LaTeX</button>}<button className="delete-expression" title="Delete expression" onClick={() => setExpressions(list => list.filter(e => e.id !== expression.id))}><X size={14} /></button></div></div>
                <div className="expression-entry">
                  <button className={`color-dot ${expression.visible ? '' : 'hidden'}`} style={{ '--color': expression.color } as CSSProperties} aria-label={`${expression.visible ? 'Hide' : 'Show'} expression ${index + 1}`} aria-pressed={expression.visible} onClick={() => update(expression.id, { visible: !expression.visible })}><Activity size={14} /></button>
                  <div className={`expression-input-shell ${expression.text.trim() ? 'has-preview' : ''}`}>
                    {expression.text.trim() && (
                      <div className="expression-math-overlay" aria-hidden="true">
                        <MathView text={expression.text} />
                      </div>
                    )}
                    <input ref={el => { inputRefs.current[expression.id] = el }} aria-label={`Expression ${index + 1}`} aria-invalid={!!expression.error} aria-describedby={`caption-${expression.id}`} placeholder="y = a*sin(x)" maxLength={500} spellCheck={false} value={expression.text} onFocus={() => setActiveId(expression.id)} onChange={e => update(expression.id, { text: e.target.value })} onKeyDown={e => { if (e.key === 'Enter' && expressions.length < 40) add() }} />
                  </div>
                </div>
                {missing.length > 0 && (
                  <div className="auto-slider-prompt">
                    <span>Add slider:</span>
                    {missing.map(name => <button key={name} type="button" onClick={() => addSliders([name])}>{name}</button>)}
                    {missing.length > 1 && <button type="button" className="all" onClick={() => addSliders(missing)}>all</button>}
                  </div>
                )}
                <div className="expression-caption" id={`caption-${expression.id}`}>{expression.error || expression.label || (expression.text ? expression.implicit ? 'Implicit curve' : 'Function of x' : 'Type an expression to begin')}</div>
              </div>
            })}
            <button className="add-expression" onClick={add} disabled={expressions.length >= 40}><Plus size={17} /> Add expression <kbd>↵</kbd></button>
          </div>
          <button className="math-guide-button" onClick={() => setExamples(true)}><BookOpen size={16} /> Math guide & examples<ArrowUpRight size={15} /></button>
          <TablePanel tables={tables} edit={edit} canAddEquation={expressions.length < 40} onAddEquation={(text, color) => setExpressions(list => [...list, { id: crypto.randomUUID(), text, color, visible: true }])} />
          <ParameterPanel parameters={parameters} ranges={workspace.parameterRanges} edit={edit} animation={animation} onTryExample={() => {
            if (expressions.length >= 40) { setNotice('Remove an expression before adding another.'); return }
            const id = crypto.randomUUID()
            edit(w => ({ ...w, parameters: { ...w.parameters, a: w.parameters.a ?? 1 }, expressions: [...w.expressions, { id, text: 'y = a*sin(x)', visible: true, color: colors[w.expressions.length % colors.length] }] }))
          }} />
          <div className="sidebar-bottom"><div className="tip-icon"><Sparkles size={18} /></div><h3>Start with a little “what if?”</h3><p>From your first curve to your next discovery.</p><button onClick={() => setExamples(true)}>Find some inspiration <ArrowUpRight size={14} /></button></div>
        </div>
        <div className="ai-workspace" hidden={mode !== 'ai'}>{mode === 'ai' && <Suspense fallback={<div className="surface-empty">Loading AI assistant…</div>}><ChatPanel workspace={workspace} onApply={applySuggestions} onDemoStart={() => setPanelExpanded(true)} /></Suspense>}</div>
        <div className="sidebar-footer"><span className="status-dot" /> All changes saved on this device</div>
      </aside>
      <section className={`graph-area ${canvasTheme === 'dark' ? 'dark-canvas' : ''}`} ref={container}>
        {dimension === '2d' ? <canvas ref={canvas} aria-label="Interactive coordinate graph. Drag to pan, scroll or pinch to zoom." {...gestures} /> : <Suspense fallback={<div className="surface-empty">Loading 3D view…</div>}><Graph3D ref={graph3d} expressions={compiled} settings={surfaceSettings} grid={grid} autoOrbit={autoOrbit3d} drawProgress={drawProgress} theme={canvasTheme} /></Suspense>}
        <div className="view-dimension" role="group" aria-label="Graph dimension"><button aria-label="2D view" aria-pressed={dimension === '2d'} onClick={() => edit(w => ({ ...w, dimension: '2d' }))}>2D</button><button aria-label="3D view" aria-pressed={dimension === '3d'} onClick={() => edit(w => ({ ...w, dimension: '3d' }))}>3D</button></div>
        {!sidebar && <div className="graph-label"><button className="icon-button" title="Show expressions" aria-label="Show expressions" onClick={() => setSidebar(true)}><PanelLeftOpen size={18} /></button></div>}
        <div className="graph-tools">
          <button title="Reset view" aria-label="Reset view" onClick={resetView}><House size={18} /></button>
          <button className={`mobile-hide-tool ${canvasTheme === 'dark' ? 'active' : ''}`} title={canvasTheme === 'dark' ? 'Switch to Light Paper canvas' : 'Switch to Dark Studio canvas (3Blue1Brown style)'} aria-label="Toggle canvas theme" onClick={() => setCanvasTheme(t => t === 'light' ? 'dark' : 'light')}>{canvasTheme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
          <button className={`mobile-hide-tool ${cameraOpen || cameraMode !== 'free' || drawPlaying || drawProgress < 1 || autoOrbit3d ? 'active' : ''}`} title="Camera & Draw Animation" aria-label="Camera and Draw Animation" onClick={() => setCameraOpen(!cameraOpen)}><Compass size={18} /></button>
          <button className={`mobile-hide-tool ${settings ? 'active' : ''}`} title="Graph settings" aria-label="Graph settings" onClick={() => setSettings(!settings)}><Settings2 size={18} /></button>
          <button className="mobile-hide-tool" title="Export PNG" aria-label="Export PNG" onClick={download}><Download size={18} /></button>
          <button className="mobile-hide-tool" title="Export Vector SVG" aria-label="Export SVG" onClick={downloadSvg}><Code2 size={18} /></button>
          <button className="mobile-hide-tool" title="Record graph" aria-label="Record graph" onClick={() => setRecorderOpen(true)}><Camera size={18} /></button>
        </div>
        {cameraOpen && <div className="settings-panel camera-panel">
          <div className="settings-heading"><h3>Draw Figure &amp; Camera</h3><button className="icon-button" aria-label="Close camera panel" onClick={() => setCameraOpen(false)}><X size={16} /></button></div>
          <div className="camera-nudge-row" style={{ gridTemplateColumns: '1fr auto auto' }}>
            <button type="button" className={drawPlaying ? 'selected' : ''} onClick={() => { if (!drawPlaying && drawProgress >= 0.999) setDrawProgress(0); setDrawPlaying(!drawPlaying) }}>
              {drawPlaying ? <><Pause size={12} /> Pause</> : <><Play size={12} /> Draw Figure</>}
            </button>
            <button type="button" title="Replay draw animation" onClick={() => { setDrawProgress(0); setDrawPlaying(true) }}><RotateCcw size={12} /></button>
            <button type="button" className={drawLoop ? 'selected' : ''} onClick={() => setDrawLoop(!drawLoop)}>Loop</button>
          </div>
          <input type="range" aria-label="Draw progress" min={0} max={1} step={0.01} value={drawProgress} onChange={e => { setDrawPlaying(false); setDrawProgress(Number(e.target.value)) }} style={{ width: '100%', marginTop: 8 }} />
          {dimension === '2d' ? <>
            <div className="camera-mode-grid">
              {([['free', 'Free'], ['follow-x', 'Follow X'], ['follow-y', 'Follow Y'], ['follow-xy', 'Follow XY'], ['pan-x', 'Auto-Pan +X']] as const).map(([id, label]) => (
                <button key={id} type="button" className={cameraMode === id ? 'selected' : ''} onClick={() => setCameraMode(id)}>{label}</button>
              ))}
            </div>
            <div className="camera-nudge-row">
              <button type="button" title="Move camera left (-X)" onClick={() => setView(v => ({ ...v, x: v.x - 2 }))}>← X</button>
              <button type="button" title="Move camera up (+Y)" onClick={() => setView(v => ({ ...v, y: v.y + 2 }))}>↑ Y</button>
              <button type="button" title="Move camera down (-Y)" onClick={() => setView(v => ({ ...v, y: v.y - 2 }))}>↓ Y</button>
              <button type="button" title="Move camera right (+X)" onClick={() => setView(v => ({ ...v, x: v.x + 2 }))}>X →</button>
            </div>
          </> : <>
            <label>3D Auto-Orbit Camera<input type="checkbox" checked={autoOrbit3d} onChange={e => setAutoOrbit3d(e.target.checked)} /></label>
          </>}
        </div>}
        {settings && <div className="settings-panel"><div className="settings-heading"><h3>{dimension === '3d' ? '3D graph settings' : 'Graph settings'}</h3><button className="icon-button" aria-label="Close graph settings" onClick={() => setSettings(false)}><X size={16} /></button></div><label>Show grid<input type="checkbox" checked={grid} onChange={e => setGrid(e.target.checked)} /></label><label>Dark Studio canvas<input type="checkbox" checked={canvasTheme === 'dark'} onChange={e => setCanvasTheme(e.target.checked ? 'dark' : 'light')} /></label>{dimension === '3d' && <><label>Wireframe<input type="checkbox" checked={surfaceSettings.wireframe} onChange={e => edit(w => ({ ...w, surfaceSettings: { ...surfaceSettings, wireframe: e.target.checked } }))} /></label><SurfaceControls key={JSON.stringify(surfaceSettings)} settings={surfaceSettings} onApply={next => edit(w => ({ ...w, surfaceSettings: next }))} /></>}<button onClick={() => { resetView(); setGrid(true) }}>Restore default view</button><p>Angles are measured in radians.</p></div>}
        <div className="graph-hint"><MousePointer2 size={13} /><span>{dimension === '3d' ? 'Drag to rotate · right-drag to pan' : 'Drag to pan'}</span><i /> Scroll to zoom</div>
        <div className="coordinates">{dimension === '3d' ? <span>3D · z = f(x,y)</span> : pointer ? <><span>x</span> {pointer.x.toFixed(2)} <span>y</span> {pointer.y.toFixed(2)}</> : <><span>1 unit</span> = {view.scale.toFixed(0)} px</>}</div>
        <div className="graph-watermark"><Activity size={15} /> made for exploration.</div>
      </section>
    </main>
    {recorderOpen && <Suspense fallback={null}><GraphRecorder
      renderFrame={renderRecordingFrame}
      expression={compiled.find(item => item.visible && item.text.trim())?.text ?? ''}
      parameters={parameters}
      ranges={workspace.parameterRanges}
      animation={animation}
      dimension={dimension}
      drawProgress={drawProgress}
      drawPlaying={drawPlaying}
      drawLoop={drawLoop}
      onToggleDraw={() => { if (!drawPlaying && drawProgress >= 0.999) setDrawProgress(0); setDrawPlaying(!drawPlaying) }}
      onReplayDraw={() => { setDrawProgress(0); setDrawPlaying(true) }}
      onToggleDrawLoop={() => setDrawLoop(!drawLoop)}
      onScrubDraw={p => { setDrawPlaying(false); setDrawProgress(p) }}
      cameraMode={cameraMode}
      onChangeCameraMode={setCameraMode}
      autoOrbit3d={autoOrbit3d}
      onToggleAutoOrbit3d={setAutoOrbit3d}
      onClose={() => setRecorderOpen(false)}
    /></Suspense>}
    {mobileMenuOpen && (
      <div className="xg-sheet-overlay" role="dialog" aria-modal="true" aria-label="XtraGraph Menu" onClick={() => setMobileMenuOpen(false)}>
        <div className="xg-sheet" onClick={e => e.stopPropagation()}>
          <div className="xg-sheet-grabber" aria-hidden="true" />
          <div className="xg-sheet-head">
            <span>Menu</span>
            <button type="button" className="icon-button" aria-label="Close menu" onClick={() => setMobileMenuOpen(false)}><X size={18} /></button>
          </div>
          <div className="xg-app-grid" role="menu">
            <button type="button" className="xg-app-tile" role="menuitem" onClick={() => { setMobileMenuOpen(false); setExamples(true) }}>
              <span className="xg-app-icon"><BookOpen size={21} /></span><span className="xg-app-label">Examples</span>
            </button>
            <button type="button" className="xg-app-tile" role="menuitem" onClick={() => { setMobileMenuOpen(false); setTexModalOpen(true) }}>
              <span className="xg-app-icon"><FileCode2 size={21} /></span><span className="xg-app-label">LaTeX</span>
            </button>
            <button type="button" className="xg-app-tile" role="menuitem" onClick={() => { setMobileMenuOpen(false); setCanvasTheme(t => t === 'light' ? 'dark' : 'light') }}>
              <span className="xg-app-icon">{canvasTheme === 'dark' ? <Sun size={21} /> : <Moon size={21} />}</span><span className="xg-app-label">{canvasTheme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
            <button type="button" className="xg-app-tile" role="menuitem" onClick={() => { setMobileMenuOpen(false); setCameraOpen(true) }}>
              <span className="xg-app-icon"><Compass size={21} /></span><span className="xg-app-label">Camera</span>
            </button>
            <button type="button" className="xg-app-tile" role="menuitem" onClick={() => { setMobileMenuOpen(false); setSettings(true) }}>
              <span className="xg-app-icon"><Settings2 size={21} /></span><span className="xg-app-label">Settings</span>
            </button>
            <button type="button" className="xg-app-tile" role="menuitem" onClick={() => { setMobileMenuOpen(false); download() }}>
              <span className="xg-app-icon"><Download size={21} /></span><span className="xg-app-label">PNG</span>
            </button>
            <button type="button" className="xg-app-tile" role="menuitem" onClick={() => { setMobileMenuOpen(false); downloadSvg() }}>
              <span className="xg-app-icon"><Code2 size={21} /></span><span className="xg-app-label">SVG</span>
            </button>
            <button type="button" className="xg-app-tile" role="menuitem" onClick={() => { setMobileMenuOpen(false); setRecorderOpen(true) }}>
              <span className="xg-app-icon"><Camera size={21} /></span><span className="xg-app-label">Record</span>
            </button>
          </div>
          <div className="xg-sheet-footer">
            <button type="button" className="xg-sheet-foot-btn" onClick={() => { setMobileMenuOpen(false); share() }}><Share2 size={15} /> Share</button>
            <a className="xg-sheet-foot-btn" href="/views/xtraTools.html"><ArrowUpRight size={15} /> Tools</a>
          </div>
        </div>
      </div>
    )}
    {notice && <div role="status" className="toast"><Check size={16} />{notice}</div>}
    {examples && <Suspense fallback={null}><MathGuide count={expressions.length} onClose={() => setExamples(false)} onAdd={texts => { const error = applySuggestions(texts); if (error) setNotice(error); else setExamples(false) }} /></Suspense>}
    {texModalOpen && (() => {
      const texCode = generateOverleafTex(workspace, view, size, grid)
      return <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Overleaf TeX export" onClick={() => setTexModalOpen(false)}>
        <div className="tex-modal" onClick={e => e.stopPropagation()}>
          <div className="tex-modal-header">
            <div><strong>XtraBook / LaTeX (pgfplots)</strong><span>Ready to send to XtraBook or paste into any .tex document</span></div>
            <button className="icon-button" aria-label="Close TeX export" onClick={() => setTexModalOpen(false)}><X size={18} /></button>
          </div>
          <pre className="tex-code-preview"><code>{texCode}</code></pre>
          <div className="tex-modal-actions">
            <button type="button" className="subtle" onClick={() => {
              const blob = new Blob([texCode], { type: 'text/plain;charset=utf-8' })
              const url = URL.createObjectURL(blob)
              const a = document.createElement('a')
              a.href = url; a.download = 'xtragraph.tex'; a.click()
              URL.revokeObjectURL(url)
              setNotice('Downloaded xtragraph.tex')
            }}><Download size={15} /> Download .tex</button>
            <button type="button" className="share-button" onClick={() => {
              const payload = { type: 'xtragraph:insertTex', tex: texCode }
              try { const ch = new BroadcastChannel('xtragraph_to_xtrabook'); ch.postMessage(payload); ch.close() } catch { /* ignore */ }
              try { localStorage.setItem('xtragraph_pending_tex', texCode) } catch { /* ignore */ }
              try { window.opener?.postMessage(payload, '*') } catch { /* ignore */ }
              const win = window.open('/views/xtraBook.html', 'xtrabook_studio')
              if (win) win.focus()
              setNotice('Opened in XtraBook!')
            }}><ArrowUpRight size={15} /> Open in XtraBook</button>
            <button type="button" className="subtle" onClick={async () => {
              try { await navigator.clipboard.writeText(texCode); setNotice('LaTeX code copied!') } catch { setNotice('Clipboard unavailable') }
            }}><Copy size={15} /> Copy TeX</button>
          </div>
        </div>
      </div>
    })()}
  </div>
}
export default App
