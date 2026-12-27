import { useState } from 'react'
import { validateParameterRange, type ParameterRange } from './ranges'

export function ParameterRangeEditor({ name, range, onApply }: { name: string; range: ParameterRange; onApply: (range: ParameterRange) => void }) {
  const [min, setMin] = useState(String(range.min))
  const [max, setMax] = useState(String(range.max))
  const [error, setError] = useState('')
  const changed = min !== String(range.min) || max !== String(range.max)
  return <form className="parameter-range-editor" noValidate onSubmit={event => {
    event.preventDefault()
    try {
      if (!min.trim() || !max.trim()) throw Error('Enter both bounds.')
      const next = validateParameterRange({ min: Number(min), max: Number(max) })
      onApply(next)
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Invalid range.') }
  }}>
    <div className="range-inputs"><label>Min<input type="number" step="any" aria-label={`Minimum for ${name}`} value={min} aria-invalid={!!error} onChange={event => { setMin(event.target.value); setError('') }} /></label><label>Max<input type="number" step="any" aria-label={`Maximum for ${name}`} value={max} aria-invalid={!!error} onChange={event => { setMax(event.target.value); setError('') }} /></label><button type="submit" disabled={!changed} aria-label={`Apply range for ${name}`}>Apply</button></div>
    {error && <p className="range-error" role="alert">{error}</p>}
  </form>
}
