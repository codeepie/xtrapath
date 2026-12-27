import { useRef, type Dispatch, type PointerEvent, type SetStateAction } from 'react'
import type { View } from './graph'
import { zoomView, type Point } from './rendering'

type Gesture = { kind: 'drag'; point: Point; view: View } | { kind: 'pinch'; point: Point; distance: number; view: View }

export function useGraphGestures(view: View, setView: Dispatch<SetStateAction<View>>, setPointer: Dispatch<SetStateAction<{ x: number; y: number } | null>>) {
  const pointers = useRef(new Map<number, Point>())
  const gesture = useRef<Gesture | null>(null)
  const applied = useRef(view)
  const midpoint = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const begin = (element: HTMLCanvasElement, current: View) => {
    const points = [...pointers.current.values()]
    const rect = element.getBoundingClientRect()
    if (points.length >= 2) {
      const mid = midpoint(points[0], points[1])
      gesture.current = { kind: 'pinch', point: [mid[0] - rect.left - rect.width / 2, mid[1] - rect.top - rect.height / 2], distance: Math.max(1, Math.hypot(points[0][0] - points[1][0], points[0][1] - points[1][1])), view: current }
    } else gesture.current = points.length ? { kind: 'drag', point: points[0], view: current } : null
  }
  const finish = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!pointers.current.delete(event.pointerId)) return
    begin(event.currentTarget, applied.current)
  }
  return {
    onPointerDown: (event: PointerEvent<HTMLCanvasElement>) => {
      if (event.button !== 0) return
      try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* Synthetic pointers may not be registered. */ }
      if (!pointers.current.size) applied.current = view
      pointers.current.set(event.pointerId, [event.clientX, event.clientY])
      begin(event.currentTarget, applied.current)
      setPointer(null)
    },
    onPointerMove: (event: PointerEvent<HTMLCanvasElement>) => {
      if (!pointers.current.has(event.pointerId) || !gesture.current) {
        if (event.pointerType !== 'touch') {
          const rect = event.currentTarget.getBoundingClientRect()
          setPointer({ x: (event.clientX - rect.left - rect.width / 2) / view.scale + view.x, y: (rect.height / 2 - event.clientY + rect.top) / view.scale + view.y })
        }
        return
      }
      pointers.current.set(event.pointerId, [event.clientX, event.clientY])
      const g = gesture.current
      let next: View
      if (g.kind === 'pinch') {
        const [a, b] = [...pointers.current.values()]
        if (!a || !b) return
        const rect = event.currentTarget.getBoundingClientRect(), mid = midpoint(a, b)
        next = zoomView(g.view, Math.hypot(a[0] - b[0], a[1] - b[1]) / g.distance, g.point[0], g.point[1])
        next.x -= (mid[0] - rect.left - rect.width / 2 - g.point[0]) / next.scale
        next.y += (mid[1] - rect.top - rect.height / 2 - g.point[1]) / next.scale
      } else next = { ...g.view, x: g.view.x - (event.clientX - g.point[0]) / g.view.scale, y: g.view.y + (event.clientY - g.point[1]) / g.view.scale }
      applied.current = next
      setView(next)
    },
    onPointerUp: finish,
    onPointerCancel: finish,
    onLostPointerCapture: finish,
    onPointerLeave: () => setPointer(null),
  }
}
