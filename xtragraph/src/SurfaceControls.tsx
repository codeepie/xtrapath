import { useState } from 'react'
import { validateSurfaceSettings, type SurfaceSettings } from './surfaces'

export function SurfaceControls({ settings, onApply }: { settings: SurfaceSettings; onApply: (settings: SurfaceSettings) => void }) {
  const [draft, setDraft] = useState({ min: String(settings.min), max: String(settings.max), zMin: String(settings.zMin), zMax: String(settings.zMax) })
  const [error, setError] = useState('')
  return <form className="surface-controls" onSubmit={event => {
    event.preventDefault()
    try {
      if (Object.values(draft).some(value => !value.trim())) throw Error('Enter all four bounds.')
      const next = validateSurfaceSettings({ ...settings, ...Object.fromEntries(Object.entries(draft).map(([key, value]) => [key, Number(value)])) })
      onApply(next); setError('')
    } catch (e) { setError(e instanceof Error ? e.message : 'Check the bounds.') }
  }}>
    <div className="surface-bounds">{([['min', 'XY minimum'], ['max', 'XY maximum'], ['zMin', 'Z minimum'], ['zMax', 'Z maximum']] as const).map(([key, name]) => <label key={key}>{name}<input type="number" step="any" aria-label={name} value={draft[key]} onChange={event => setDraft(d => ({ ...d, [key]: event.target.value }))} /></label>)}</div>
    <button type="submit">Apply 3D bounds</button>{error && <p role="alert">{error}</p>}
    <p>Finite sampled surfaces only. Values outside Z bounds are clipped; increase the range to see more.</p>
  </form>
}
