import { Pause, Play, Plus, SlidersHorizontal, X } from 'lucide-react'
import { animationSpeeds } from './animation'
import { parameterNames, type Parameters } from './graph'
import { withParameterRange, type Workspace } from './workspace'
import { getParameterRange, parameterStep, type ParameterRanges } from './ranges'
import { ParameterRangeEditor } from './ParameterRangeEditor'
import type { useParameterAnimation } from './useParameterAnimation'
import './parameters.css'

interface Props {
  parameters: Parameters
  ranges?: ParameterRanges
  edit: (update: (workspace: Workspace) => Workspace, group?: string) => void
  animation: ReturnType<typeof useParameterAnimation>
  onTryExample: () => void
}

export function ParameterPanel({ parameters, ranges, edit, animation, onTryExample }: Props) {
  return <section className="parameters-panel">
    <div className="parameters-heading"><span><SlidersHorizontal size={13} /> Parameters</span><button className="icon-button" title="Add parameter" disabled={Object.keys(parameters).length >= parameterNames.length} onClick={() => {
      const name = parameterNames.find(n => parameters[n] === undefined)
      if (name) edit(w => { const range = getParameterRange(w.parameterRanges, name); return { ...w, parameters: { ...w.parameters, [name]: Math.max(range.min, Math.min(range.max, 1)) } } })
    }}><Plus size={15} /></button></div>
    {(Object.keys(parameters) as (keyof Parameters)[]).map(name => {
      const value = parameters[name]!
      const range = getParameterRange(ranges, name)
      const playing = animation.playing.has(name)
      return <div className={`parameter-row ${playing ? 'is-playing' : ''}`} key={name}>
        <div className="parameter-label-row"><label htmlFor={`slider-${name}`}><i>{name}</i><span>{Number(value.toPrecision(8))}</span></label>
          <div className="parameter-animation-controls"><select aria-label={`Animation speed for ${name}`} value={animation.speeds[name] ?? 1} onChange={event => animation.setSpeed(name, Number(event.target.value))}>{animationSpeeds.map(speed => <option key={speed} value={speed}>{speed}×</option>)}</select><button className="parameter-play" aria-label={`${playing ? 'Pause' : 'Play'} parameter ${name}`} title={playing ? `Pause ${name}` : `Animate ${name} back and forth`} aria-pressed={playing} onClick={() => animation.toggle(name, value, range)}>{playing ? <Pause size={13} /> : <Play size={13} />}</button></div>
        </div>
        <div className="slider-controls"><span>{range.min}</span><input id={`slider-${name}`} aria-label={name} type="range" min={range.min} max={range.max} step={parameterStep(range)} value={value} onPointerDown={() => animation.stop(name)} onKeyDown={() => animation.stop(name)} onChange={event => {
          animation.stop(name)
          const next = Number(event.target.value)
          edit(w => ({ ...w, parameters: { ...w.parameters, [name]: next } }), `parameter:${name}`)
        }} /><span>{range.max}</span><button className="delete-expression" title={`Remove parameter ${name}`} onClick={() => {
          animation.stop(name)
          edit(w => { const next = { ...w.parameters }; delete next[name]; const nextRanges = { ...w.parameterRanges }; delete nextRanges[name]; return { ...w, parameters: next, ...(w.parameterRanges ? { parameterRanges: nextRanges } : {}) } })
        }}><X size={12} /></button></div>
        <ParameterRangeEditor key={`${name}:${range.min}:${range.max}`} name={name} range={range} onApply={next => { animation.stop(name); edit(w => withParameterRange(w, name, next)) }} />
      </div>
    })}
    <p>Try <button onClick={onTryExample}>y = a·sin(x)</button>, then press ▶ to animate.</p>
  </section>
}
