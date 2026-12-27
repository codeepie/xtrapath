import { useCallback, useEffect, useRef, useState } from 'react'
import { advanceParameter, animationSpeeds } from './animation'
import { defaultParameterRange, snapParameter, type ParameterRange } from './ranges'
import type { Parameters } from './graph'
import type { Workspace } from './workspace'

type Name = keyof Parameters
interface Motion { value: number; direction: 1 | -1; speed: number; range: ParameterRange }
type Edit = (update: (workspace: Workspace) => Workspace, group?: string) => void

export function useParameterAnimation(edit: Edit) {
  const motions = useRef(new Map<Name, Motion>())
  const session = useRef(0)
  const [playing, setPlaying] = useState<Set<Name>>(() => new Set())
  const [speeds, setSpeeds] = useState<Partial<Record<Name, number>>>({})

  const stop = useCallback((name: Name) => {
    if (motions.current.delete(name)) setPlaying(new Set(motions.current.keys()))
  }, [])
  const stopAll = useCallback(() => {
    if (!motions.current.size) return
    motions.current.clear()
    setPlaying(new Set())
  }, [])
  const toggle = (name: Name, value: number, range: ParameterRange = defaultParameterRange) => {
    if (motions.current.has(name)) { stop(name); return }
    if (!motions.current.size) session.current++
    motions.current.set(name, { value, direction: value >= range.max ? -1 : 1, speed: speeds[name] ?? 1, range })
    setPlaying(new Set(motions.current.keys()))
  }
  const setSpeed = (name: Name, speed: number) => {
    if (!animationSpeeds.some(option => option === speed)) return
    const motion = motions.current.get(name)
    if (motion) motion.speed = speed
    setSpeeds(current => ({ ...current, [name]: speed }))
  }

  useEffect(() => {
    if (!playing.size) return
    let frame = 0
    let previous = performance.now()
    const tick = (now: number) => {
      // Cap at 20 updates/second to leave time for implicit-curve rendering.
      if (now - previous >= 50) {
        const seconds = Math.min((now - previous) / 1000, 0.2)
        previous = now
        const values: Parameters = {}
        for (const [name, motion] of motions.current) {
          const next = advanceParameter(motion.value, motion.direction, seconds, motion.speed, motion.range)
          motion.value = next.value
          motion.direction = next.direction
          values[name] = snapParameter(next.value, motion.range)
        }
        if (Object.keys(values).length) edit(workspace => {
          const parameters = { ...workspace.parameters }
          // A removed slider must never be recreated by an animation frame.
          for (const name of Object.keys(values) as Name[]) if (parameters[name] !== undefined) parameters[name] = values[name]
          return { ...workspace, parameters }
        }, `animation:${session.current}`)
      }
      if (motions.current.size) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, edit])

  useEffect(() => {
    const onVisibility = () => { if (document.hidden) stopAll() }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [stopAll])

  return { playing, speeds, toggle, stop, stopAll, setSpeed }
}
