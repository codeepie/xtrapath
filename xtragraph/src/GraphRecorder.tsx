import { useCallback, useEffect, useRef, useState } from 'react'
import { Camera, CircleStop, Download, Mic, MicOff, Pause, Play, RotateCcw, Sparkles, Video, VideoOff, X } from 'lucide-react'
import type { Parameters } from './graph'
import type { ParameterRanges } from './ranges'
import { getParameterRange } from './ranges'
import type { useParameterAnimation } from './useParameterAnimation'
import './recorder.css'

type Aspect = 'portrait' | 'landscape' | 'square'
type RecordingState = 'idle' | 'recording' | 'paused' | 'stopping' | 'ready' | 'error'
type RenderFrame = (target: HTMLCanvasElement, buffer: HTMLCanvasElement, width: number, height: number) => void
type CameraMode = 'free' | 'follow-x' | 'follow-y' | 'follow-xy' | 'pan-x'

interface Props {
  renderFrame: RenderFrame
  expression: string
  parameters: Parameters
  ranges?: ParameterRanges
  animation: ReturnType<typeof useParameterAnimation>
  dimension: '2d' | '3d'
  drawProgress: number
  drawPlaying: boolean
  drawLoop: boolean
  onToggleDraw: () => void
  onReplayDraw: () => void
  onToggleDrawLoop: () => void
  onScrubDraw: (progress: number) => void
  cameraMode: CameraMode
  onChangeCameraMode: (mode: CameraMode) => void
  autoOrbit3d: boolean
  onToggleAutoOrbit3d: (next: boolean) => void
  onClose: () => void
}

const outputSize: Record<Aspect, { width: number; height: number }> = {
  portrait: { width: 720, height: 1280 },
  landscape: { width: 1280, height: 720 },
  square: { width: 1080, height: 1080 },
}
const formats = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4']

export function GraphRecorder({
  renderFrame,
  expression,
  parameters,
  ranges,
  animation,
  dimension,
  drawProgress,
  drawPlaying,
  drawLoop,
  onToggleDraw,
  onReplayDraw,
  onToggleDrawLoop,
  onScrubDraw,
  cameraMode,
  onChangeCameraMode,
  autoOrbit3d,
  onToggleAutoOrbit3d,
  onClose,
}: Props) {
  const [aspect, setAspect] = useState<Aspect>('portrait')
  const [state, setState] = useState<RecordingState>('idle')
  const [elapsed, setElapsed] = useState(0)
  const [title, setTitle] = useState('')
  const [equation, setEquation] = useState(expression)
  const [channelTag, setChannelTag] = useState('')
  const [showParamBadge, setShowParamBadge] = useState(true)
  const [webcamOn, setWebcamOn] = useState(false)
  const [micOn, setMicOn] = useState(false)
  const [error, setError] = useState('')
  const [downloadUrl, setDownloadUrl] = useState('')
  const [fileName, setFileName] = useState('')

  const latestRender = useRef(renderFrame)
  const latestParams = useRef(parameters)
  const preview = useRef<HTMLCanvasElement>(null)
  const buffer = useRef<HTMLCanvasElement | null>(null)
  const webcamVideo = useRef<HTMLVideoElement | null>(null)
  const mediaStream = useRef<MediaStream | null>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  const animationRaf = useRef(0)
  const startedAt = useRef(0)
  const pausedAt = useRef(0)
  const pausedTotal = useRef(0)
  const url = useRef('')

  useEffect(() => { latestRender.current = renderFrame }, [renderFrame])
  useEffect(() => { latestParams.current = parameters }, [parameters])

  const stopUserMedia = useCallback(() => {
    if (mediaStream.current) {
      mediaStream.current.getTracks().forEach(t => t.stop())
      mediaStream.current = null
    }
    if (webcamVideo.current) {
      webcamVideo.current.srcObject = null
      webcamVideo.current = null
    }
  }, [])

  useEffect(() => {
    return () => {
      cancelAnimationFrame(animationRaf.current)
      if (recorder.current?.state !== 'inactive' && recorder.current?.state) recorder.current.stop()
      if (url.current) URL.revokeObjectURL(url.current)
      stopUserMedia()
    }
  }, [stopUserMedia])

  useEffect(() => {
    let cancelled = false
    if (!webcamOn && !micOn) {
      stopUserMedia()
      return
    }
    navigator.mediaDevices?.getUserMedia({ video: webcamOn ? { facingMode: 'user', width: 480, height: 480 } : false, audio: micOn })
      .then(stream => {
        if (cancelled) { stream.getTracks().forEach(t => t.stop()); return }
        stopUserMedia()
        mediaStream.current = stream
        if (webcamOn) {
          const v = document.createElement('video')
          v.muted = true
          v.playsInline = true
          v.srcObject = stream
          void v.play().catch(() => {})
          webcamVideo.current = v
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Camera or microphone permission was denied.')
          setWebcamOn(false)
          setMicOn(false)
        }
      })
    return () => { cancelled = true }
  }, [webcamOn, micOn, stopUserMedia])

  useEffect(() => {
    if (state !== 'recording' && state !== 'paused') return
    const timer = window.setInterval(() => {
      const now = state === 'paused' ? pausedAt.current : Date.now()
      setElapsed(Math.max(0, Math.floor((now - startedAt.current - pausedTotal.current) / 1000)))
    }, 250)
    return () => window.clearInterval(timer)
  }, [state])

  const render = useCallback(() => {
    const target = preview.current
    if (!target) return
    const { width, height } = outputSize[aspect]
    buffer.current ??= document.createElement('canvas')
    latestRender.current(target, buffer.current, width, height)
    const context = target.getContext('2d')
    if (!context) return
    context.save()
    const margin = Math.round(Math.min(width, height) * 0.05)

    // Title card (top-left)
    if (title.trim()) {
      const fontSize = Math.round(Math.min(width, height) * 0.04)
      context.font = `700 ${fontSize}px Manrope, system-ui, sans-serif`
      const panelWidth = Math.min(width * 0.82, context.measureText(title.trim()).width + margin * 1.8)
      const panelHeight = fontSize * 2.0
      context.fillStyle = '#ffffffef'; context.strokeStyle = '#dfe2ed'; context.lineWidth = Math.max(1, fontSize * 0.035)
      context.fillRect(margin, margin, panelWidth, panelHeight); context.strokeRect(margin, margin, panelWidth, panelHeight)
      context.fillStyle = '#6650d8'; context.fillRect(margin, margin, Math.max(3, fontSize * 0.12), panelHeight)
      context.fillStyle = '#30364e'; context.textAlign = 'left'; context.textBaseline = 'middle'
      context.fillText(title.trim(), margin + fontSize * 0.42, margin + panelHeight / 2, panelWidth - fontSize * 0.75)
    }

    // Live parameter readout pill (top-right)
    const paramEntries = Object.entries(latestParams.current).filter(([, v]) => typeof v === 'number' && Number.isFinite(v))
    if (showParamBadge && paramEntries.length) {
      const fontSize = Math.round(Math.min(width, height) * 0.028)
      context.font = `600 ${fontSize}px ui-monospace, Menlo, monospace`
      const text = paramEntries.map(([k, v]) => `${k} = ${Number((v as number).toFixed(2))}`).join('  ·  ')
      const pw = Math.min(width * 0.65, context.measureText(text).width + fontSize * 1.4)
      const ph = fontSize * 1.9
      const px = width - margin - pw
      const py = title.trim() && aspect === 'portrait' ? margin + Math.round(Math.min(width, height) * 0.04) * 2.3 : margin
      context.fillStyle = '#19132ae0'
      context.fillRect(px, py, pw, ph)
      context.fillStyle = '#f5f2ff'
      context.textAlign = 'center'; context.textBaseline = 'middle'
      context.fillText(text, px + pw / 2, py + ph / 2, pw - fontSize * 0.6)
    }

    // Channel / Creator handle (bottom-left)
    if (channelTag.trim()) {
      const fontSize = Math.round(Math.min(width, height) * 0.026)
      context.font = `700 ${fontSize}px system-ui, sans-serif`
      context.fillStyle = '#5a46b8cc'
      context.textAlign = 'left'; context.textBaseline = 'bottom'
      context.fillText(channelTag.trim(), margin, height - margin * 0.6)
    }

    // Equation overlay (bottom-right)
    if (equation.trim()) {
      const fontSize = Math.round(Math.min(width, height) * 0.034)
      context.font = `italic 500 ${fontSize}px Georgia, serif`
      const text = equation.trim(), textWidth = Math.min(width * 0.84, context.measureText(text).width + margin * 1.5)
      const panelHeight = fontSize * 2.4, left = width - margin - textWidth, top = height - margin - panelHeight
      context.fillStyle = '#ffffffef'; context.strokeStyle = '#dfe2ed'; context.lineWidth = Math.max(1, fontSize * 0.035)
      context.fillRect(left, top, textWidth, panelHeight); context.strokeRect(left, top, textWidth, panelHeight)
      context.fillStyle = '#6650d8'; context.textAlign = 'left'; context.textBaseline = 'top'
      context.fillText('EQUATION', left + margin * 0.55, top + fontSize * 0.3)
      context.fillStyle = '#343953'; context.font = `italic 500 ${fontSize}px Georgia, serif`
      context.fillText(text, left + margin * 0.55, top + fontSize * 1.05, textWidth - margin)
    }

    // Presenter Webcam PiP (circular overlay, bottom-left above margin)
    const camEl = webcamVideo.current
    if (webcamOn && camEl && camEl.readyState >= 2) {
      const diam = Math.round(Math.min(width, height) * 0.22)
      const cx = margin + diam / 2
      const cy = height - margin * (channelTag.trim() ? 1.8 : 1) - diam / 2
      context.save()
      context.beginPath()
      context.arc(cx, cy, diam / 2, 0, Math.PI * 2)
      context.clip()
      context.drawImage(camEl, cx - diam / 2, cy - diam / 2, diam, diam)
      context.restore()
      context.beginPath()
      context.arc(cx, cy, diam / 2, 0, Math.PI * 2)
      context.strokeStyle = '#7c3aed'
      context.lineWidth = Math.max(3, diam * 0.03)
      context.stroke()
    }

    context.restore()
  }, [aspect, channelTag, equation, showParamBadge, title, webcamOn])

  // Live preview loop while idle/recording/paused so creator sees animations & webcam in real time
  useEffect(() => {
    if (state === 'ready' || state === 'stopping') return
    let raf = 0
    let last = 0
    const loop = (ts: number) => {
      if (ts - last >= 1000 / 24) {
        render()
        last = ts
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [render, state])

  const start = () => {
    const target = preview.current
    if (!target) return
    setError('')
    if (!target.captureStream || typeof MediaRecorder === 'undefined') {
      setError('Video recording is not supported in this browser. Try Chrome, Edge, or Safari.')
      setState('error')
      return
    }
    const mimeType = formats.find(type => MediaRecorder.isTypeSupported(type))
    if (!mimeType) {
      setError('This browser does not support a compatible video format.')
      setState('error')
      return
    }
    const { width, height } = outputSize[aspect]
    target.width = width
    target.height = height
    render()
    const stream = target.captureStream(30)
    if (micOn && mediaStream.current) {
      for (const audioTrack of mediaStream.current.getAudioTracks()) {
        stream.addTrack(audioTrack)
      }
    }
    let instance: MediaRecorder
    try { instance = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 }) }
    catch {
      stream.getVideoTracks().forEach(track => track.stop())
      setError('Could not start recording. Close other recorder tabs and try again.')
      setState('error')
      return
    }
    chunks.current = []
    pausedTotal.current = 0
    startedAt.current = Date.now()
    instance.ondataavailable = event => { if (event.data.size) chunks.current.push(event.data) }
    instance.onstop = () => {
      stream.getVideoTracks().forEach(track => track.stop())
      cancelAnimationFrame(animationRaf.current)
      const blob = new Blob(chunks.current, { type: instance.mimeType || mimeType })
      if (blob.size) {
        if (url.current) URL.revokeObjectURL(url.current)
        url.current = URL.createObjectURL(blob)
        setDownloadUrl(url.current)
        const tag = aspect === 'portrait' ? '9x16' : aspect === 'square' ? '1x1' : '16x9'
        setFileName(`xtragraph-${tag}.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`)
        setState('ready')
      } else {
        setError('No video frames were captured. Try recording again.')
        setState('error')
      }
    }
    instance.onerror = () => {
      setError('Recording stopped unexpectedly. Try a shorter recording.')
      setState('error')
    }
    recorder.current = instance
    instance.start(500)
    setState('recording')
    let lastFrame = 0
    const tick = (timestamp: number) => {
      if (instance.state === 'inactive') return
      if (instance.state === 'recording' && timestamp - lastFrame >= 1000 / 30) {
        render()
        lastFrame = timestamp
      }
      animationRaf.current = requestAnimationFrame(tick)
    }
    animationRaf.current = requestAnimationFrame(tick)
  }

  const togglePause = () => {
    const instance = recorder.current
    if (!instance) return
    if (instance.state === 'recording') {
      instance.pause()
      pausedAt.current = Date.now()
      setState('paused')
    } else if (instance.state === 'paused') {
      pausedTotal.current += Date.now() - pausedAt.current
      instance.resume()
      setState('recording')
    }
  }

  const stop = () => {
    const instance = recorder.current
    if (!instance || instance.state === 'inactive') return
    setState('stopping')
    instance.stop()
  }

  const close = () => {
    if (recorder.current?.state === 'recording' || recorder.current?.state === 'paused') return
    onClose()
  }

  const paramKeys = Object.keys(parameters) as (keyof Parameters)[]
  const formattedTime = `${Math.floor(elapsed / 60).toString().padStart(2, '0')}:${(elapsed % 60).toString().padStart(2, '0')}`

  return <div className="modal-backdrop recorder-backdrop" onClick={close}>
    <section className="examples-modal recorder-dialog creator-studio-dialog" role="dialog" aria-modal="true" aria-labelledby="recorder-title" onClick={event => event.stopPropagation()}>
      <div className="studio-header">
        <div className="studio-header-left">
          <div className="recorder-icon"><Sparkles size={18} /></div>
          <div>
            <h2 id="recorder-title">Creator Video Studio</h2>
            <p className="recorder-intro">Animate curves, trace paths, follow with camera &amp; record in 9:16, 16:9, or 1:1.</p>
          </div>
        </div>
        <button className="icon-button" title="Close recorder" aria-label="Close recorder" onClick={close} disabled={state === 'recording' || state === 'paused' || state === 'stopping'}><X size={20} /></button>
      </div>

      <div className="studio-body">
        {/* LEFT: Large Live Video Monitor + Transport Bar */}
        <div className="studio-stage-col">
          <div className="recorder-preview-wrap">
            <div className="monitor-hud">
              <span className="monitor-format-pill">{aspect === 'portrait' ? '9:16 SHORTS' : aspect === 'square' ? '1:1 SQUARE' : '16:9 HD'}</span>
              {(state === 'recording' || state === 'paused' || state === 'stopping') && (
                <span className="recording-status" role="status">
                  <span className={`recording-indicator ${state}`} />
                  {state === 'stopping' ? 'Finishing…' : state === 'paused' ? `PAUSED ${formattedTime}` : `REC ${formattedTime}`}
                </span>
              )}
            </div>
            <canvas ref={preview} className={`recorder-preview ${aspect}`} aria-label={`${aspect} graph recording preview`} />
          </div>

          {error && <p className="recorder-error" role="alert">{error}</p>}
          {state === 'ready' && <p className="recorder-ready" role="status">Video ready to download ({fileName.endsWith('.mp4') ? 'MP4' : 'WebM'}).</p>}

          <div className="recorder-actions">
            {state === 'ready' && <button type="button" className="recorder-secondary" onClick={() => { setState('idle'); setElapsed(0) }}>Record another</button>}
            {state === 'idle' || state === 'error' ? <button className="recorder-primary" onClick={start}><Camera size={16} /> Start Recording</button> : null}
            {(state === 'recording' || state === 'paused') && <>
              <button className="recorder-secondary" onClick={togglePause}>{state === 'paused' ? <Play size={16} /> : <Pause size={16} />}{state === 'paused' ? 'Resume' : 'Pause'}</button>
              <button className="recorder-stop" onClick={stop}><CircleStop size={16} /> Stop &amp; Save</button>
            </>}
            {state === 'stopping' && <button className="recorder-primary" disabled>Preparing video…</button>}
            {state === 'ready' && downloadUrl && <a className="recorder-primary" href={downloadUrl} download={fileName}><Download size={16} /> Download Video</a>}
          </div>
          <p className="recorder-note">{micOn ? 'Audio + Video' : 'Video only'} · 30fps local render on your device.</p>
        </div>

        {/* RIGHT: Clean Categorized Studio Controls */}
        <div className="studio-controls-col">
          <div className="studio-section">
            <div className="studio-section-title">Frame Format</div>
            <div className="recorder-aspects creator-aspects" role="group" aria-label="Video aspect ratio">
              <button className={aspect === 'portrait' ? 'selected' : ''} aria-pressed={aspect === 'portrait'} disabled={state === 'recording' || state === 'paused' || state === 'stopping' || state === 'ready'} onClick={() => setAspect('portrait')}><span className="aspect-icon portrait-icon" /> <span><strong>Shorts</strong><small>9:16</small></span></button>
              <button className={aspect === 'landscape' ? 'selected' : ''} aria-pressed={aspect === 'landscape'} disabled={state === 'recording' || state === 'paused' || state === 'stopping' || state === 'ready'} onClick={() => setAspect('landscape')}><span className="aspect-icon landscape-icon" /> <span><strong>YouTube</strong><small>16:9</small></span></button>
              <button className={aspect === 'square' ? 'selected' : ''} aria-pressed={aspect === 'square'} disabled={state === 'recording' || state === 'paused' || state === 'stopping' || state === 'ready'} onClick={() => setAspect('square')}><span className="aspect-icon square-icon" /> <span><strong>Square</strong><small>1:1</small></span></button>
            </div>
          </div>

          <div className="studio-section">
            <div className="studio-section-title">Animation &amp; Camera</div>
            <div className="creator-live-bar">
              <div className="creator-bar-group">
                <span>Sliders:</span>
                {paramKeys.length ? paramKeys.map(name => {
                  const playing = animation.playing.has(name)
                  return <button key={name} type="button" className={playing ? 'selected' : ''} onClick={() => animation.toggle(name, parameters[name]!, getParameterRange(ranges, name))}>
                    {playing ? <Pause size={12} /> : <Play size={12} />} {name}
                  </button>
                }) : <small>Add a slider to animate</small>}
              </div>
              <div className="creator-bar-group">
                <button type="button" className={drawPlaying ? 'selected' : ''} onClick={onToggleDraw}>
                  {drawPlaying ? <><Pause size={12} /> Pause Draw</> : <><Play size={12} /> Draw Figure</>}
                </button>
                <button type="button" title="Replay draw animation" onClick={onReplayDraw}><RotateCcw size={12} /></button>
                <button type="button" className={drawLoop ? 'selected' : ''} onClick={onToggleDrawLoop}>Loop</button>
              </div>
              <input type="range" aria-label="Draw progress" min={0} max={1} step={0.01} value={drawProgress} onChange={e => onScrubDraw(Number(e.target.value))} style={{ width: '100%' }} />
              <div className="creator-bar-group">
                {dimension === '2d' ? (
                  <select aria-label="Camera follow mode" value={cameraMode} onChange={e => onChangeCameraMode(e.target.value as CameraMode)}>
                    <option value="free">Camera: Free</option>
                    <option value="follow-x">Camera: Follow X</option>
                    <option value="follow-y">Camera: Follow Y</option>
                    <option value="follow-xy">Camera: Follow XY</option>
                    <option value="pan-x">Camera: Auto-Pan +X</option>
                  </select>
                ) : (
                  <button type="button" className={autoOrbit3d ? 'selected' : ''} onClick={() => onToggleAutoOrbit3d(!autoOrbit3d)}>3D Auto-Orbit</button>
                )}
              </div>
            </div>
          </div>

          <div className="studio-section">
            <div className="studio-section-title">Presenter &amp; Audio</div>
            <div className="creator-bar-group">
              <button type="button" className={webcamOn ? 'selected' : ''} disabled={state === 'recording' || state === 'paused'} onClick={() => setWebcamOn(!webcamOn)}>
                {webcamOn ? <Video size={14} /> : <VideoOff size={14} />} Face-Cam PiP
              </button>
              <button type="button" className={micOn ? 'selected' : ''} disabled={state === 'recording' || state === 'paused'} onClick={() => setMicOn(!micOn)}>
                {micOn ? <Mic size={14} /> : <MicOff size={14} />} Microphone
              </button>
            </div>
          </div>

          <div className="studio-section">
            <div className="studio-section-title">Text Overlays</div>
            <div className="recorder-overlay-controls">
              <label>Title<input aria-label="Video title" value={title} maxLength={70} placeholder="e.g. Euler's Formula Visualized" disabled={state === 'recording' || state === 'paused' || state === 'stopping'} onChange={event => setTitle(event.target.value)} /></label>
              <label>Equation<input aria-label="Equation caption" value={equation} maxLength={180} placeholder="Optional equation" disabled={state === 'recording' || state === 'paused' || state === 'stopping'} onChange={event => setEquation(event.target.value)} /></label>
              <label>Creator Handle<input aria-label="Creator handle" value={channelTag} maxLength={40} placeholder="@yourchannel" disabled={state === 'recording' || state === 'paused' || state === 'stopping'} onChange={event => setChannelTag(event.target.value)} /></label>
              <label className="creator-checkbox"><input type="checkbox" checked={showParamBadge} onChange={e => setShowParamBadge(e.target.checked)} /> Live parameter badge (a = …)</label>
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>
}
