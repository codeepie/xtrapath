import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { RenderExpression } from './rendering'
import { sampleSurface, type SurfaceSettings } from './surfaces'

export interface Graph3DHandle { zoom: (factor: number) => void; reset: () => void; png: () => string | null }
interface Props { expressions: RenderExpression[]; settings: SurfaceSettings; grid: boolean; autoOrbit?: boolean; drawProgress?: number; theme?: 'light' | 'dark' }
interface Runtime {
  renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; controls: OrbitControls
  meshes: THREE.Group; helpers: THREE.Group; render: () => void; reset: () => void; configure: (settings: SurfaceSettings) => void
}

function disposeGroup(group: THREE.Group) {
  group.traverse(object => {
    const item = object as THREE.Mesh | THREE.Line | THREE.Sprite
    if ('geometry' in item) item.geometry.dispose()
    if ('material' in item) for (const material of Array.isArray(item.material) ? item.material : [item.material]) {
      if ('map' in material && material.map instanceof THREE.Texture) material.map.dispose()
      material.dispose()
    }
  })
  group.clear()
}
function label(text: string, position: THREE.Vector3, color: string, scale: number) {
  const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 64
  const ctx = canvas.getContext('2d')!
  ctx.font = '500 32px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = color; ctx.fillText(text, 64, 32)
  const texture = new THREE.CanvasTexture(canvas)
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true }))
  sprite.position.copy(position); sprite.scale.set(scale * 2, scale, 1); return sprite
}
function buildHelpers(group: THREE.Group, settings: SurfaceSettings, showGrid: boolean, theme: 'light' | 'dark' = 'light') {
  disposeGroup(group)
  const { min, max, zMin, zMax } = settings, span = max - min, mid = (min + max) / 2
  const isDark = theme === 'dark'
  if (showGrid) { const grid = new THREE.GridHelper(span, 20, isDark ? '#334155' : '#c3bbd3', isDark ? '#1e293b' : '#e5dfef'); grid.position.set(mid, 0, -mid); group.add(grid) }
  const axes: { from: number[]; to: number[]; name: string; color: string; end: THREE.Vector3 }[] = [
    { from: [min, 0, 0], to: [max, 0, 0], name: 'x', color: '#d8648a', end: new THREE.Vector3(max + span * .04, 0, 0) },
    { from: [0, 0, -min], to: [0, 0, -max], name: 'y', color: '#39a99c', end: new THREE.Vector3(0, 0, -max - span * .04) },
    { from: [0, zMin, 0], to: [0, zMax, 0], name: 'z', color: '#5797d5', end: new THREE.Vector3(0, zMax + span * .04, 0) },
  ]
  for (const axis of axes) {
    const geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...axis.from), new THREE.Vector3(...axis.to)])
    group.add(new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: axis.color })), label(axis.name, axis.end, axis.color, span * .045))
  }
  const step = 10 ** Math.floor(Math.log10(span / 5)) * (span / 5 / 10 ** Math.floor(Math.log10(span / 5)) >= 5 ? 5 : 1)
  for (let i = Math.ceil(min / step); i <= Math.floor(max / step) && i - Math.ceil(min / step) < 20; i++) {
    const value = Number((i * step).toPrecision(6))
    if (value === 0) continue
    group.add(label(String(value), new THREE.Vector3(value, 0, span * .025), '#b399ae', span * .028))
    group.add(label(String(value), new THREE.Vector3(-span * .025, 0, -value), '#91aca9', span * .028))
  }
}

function buildImplicit3dPositions(
  fn: (x: number, y: number, z: number) => number,
  settings: SurfaceSettings,
): Float32Array {
  const n = 22
  const { min, max, zMin, zMax } = settings
  const dx = (max - min) / n, dy = (max - min) / n, dz = (zMax - zMin) / n
  const vals = new Float32Array((n + 1) * (n + 1) * (n + 1))
  const idx = (i: number, j: number, k: number) => (i * (n + 1) + j) * (n + 1) + k
  for (let i = 0; i <= n; i++) {
    const x = min + i * dx
    for (let j = 0; j <= n; j++) {
      const y = min + j * dy
      for (let k = 0; k <= n; k++) {
        const z = zMin + k * dz
        vals[idx(i, j, k)] = fn(x, y, z)
      }
    }
  }
  const positions: number[] = []
  const tets = [
    [0, 5, 1, 6], [0, 1, 2, 6], [0, 2, 3, 6],
    [0, 3, 7, 6], [0, 7, 4, 6], [0, 4, 5, 6],
  ]
  const corners: [number, number, number][] = [
    [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0],
    [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1],
  ]
  const interp = (p1: [number, number, number], p2: [number, number, number], v1: number, v2: number): [number, number, number] => {
    const t = Math.abs(v2 - v1) < 1e-9 ? 0.5 : -v1 / (v2 - v1)
    // Map math (x, y, z) to Three.js (x, z, -y)
    const mx = p1[0] + t * (p2[0] - p1[0])
    const my = p1[1] + t * (p2[1] - p1[1])
    const mz = p1[2] + t * (p2[2] - p1[2])
    return [mx, mz, -my]
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
    const cPts: [number, number, number][] = []
    const cVals: number[] = []
    for (let c = 0; c < 8; c++) {
      const [ci, cj, ck] = corners[c]
      cPts.push([min + (i + ci) * dx, min + (j + cj) * dy, zMin + (k + ck) * dz])
      cVals.push(vals[idx(i + ci, j + cj, k + ck)])
    }
    if (cVals.some(v => !Number.isFinite(v))) continue
    for (const tet of tets) {
      const inside: number[] = [], outside: number[] = []
      for (const v of tet) (cVals[v] <= 0 ? inside : outside).push(v)
      if (inside.length === 0 || inside.length === 4) continue
      const emitTri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
        positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2])
      }
      if (inside.length === 1 || inside.length === 3) {
        const single = inside.length === 1 ? inside[0] : outside[0]
        const others = inside.length === 1 ? outside : inside
        const p0 = interp(cPts[single], cPts[others[0]], cVals[single], cVals[others[0]])
        const p1 = interp(cPts[single], cPts[others[1]], cVals[single], cVals[others[1]])
        const p2 = interp(cPts[single], cPts[others[2]], cVals[single], cVals[others[2]])
        emitTri(p0, p1, p2)
      } else {
        const [a, b] = inside, [c, d] = outside
        const p0 = interp(cPts[a], cPts[c], cVals[a], cVals[c])
        const p1 = interp(cPts[a], cPts[d], cVals[a], cVals[d])
        const p2 = interp(cPts[b], cPts[c], cVals[b], cVals[c])
        const p3 = interp(cPts[b], cPts[d], cVals[b], cVals[d])
        emitTri(p0, p1, p2); emitTri(p1, p3, p2)
      }
    }
  }
  return new Float32Array(positions)
}

export const Graph3D = forwardRef<Graph3DHandle, Props>(function Graph3D({ expressions, settings, grid, autoOrbit = false, drawProgress = 1, theme = 'light' }, ref) {
  const host = useRef<HTMLDivElement>(null), error = useRef<HTMLDivElement>(null), runtime = useRef<Runtime | null>(null)
  useImperativeHandle(ref, () => ({
    zoom: factor => {
      const current = runtime.current
      if (!current || !Number.isFinite(factor) || factor <= 0) return
      const offset = current.camera.position.clone().sub(current.controls.target), distance = THREE.MathUtils.clamp(offset.length() / factor, current.controls.minDistance, current.controls.maxDistance)
      current.camera.position.copy(current.controls.target).add(offset.setLength(distance)); current.controls.update(); current.render()
    },
    reset: () => runtime.current?.reset(),
    png: () => { const current = runtime.current; if (!current) return null; current.render(); return current.renderer.domElement.toDataURL('image/png') },
  }), [])
  useEffect(() => {
    const element = host.current
    if (!element) return
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }) } catch {
      if (error.current) { error.current.hidden = false; error.current.textContent = '3D needs WebGL2. Enable hardware acceleration or try another browser. Your 2D workspace remains available.' }
      return
    }
    renderer.setClearColor('#fcfcfe'); renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2))
    const canvas = renderer.domElement; canvas.setAttribute('aria-label', 'Interactive 3D surface graph. Drag to rotate, pinch or scroll to zoom.'); canvas.style.touchAction = 'none'
    element.append(canvas)
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(42, 1, .01, 10000)
    camera.up.set(0, 1, 0)
    const controls = new OrbitControls(camera, canvas); controls.enableDamping = false; controls.enablePan = true
    scene.add(new THREE.HemisphereLight('#ffffff', '#bcb0d5', 2.4))
    const light = new THREE.DirectionalLight('#fff5ef', 3); light.position.set(8, 15, 10); scene.add(light)
    const meshes = new THREE.Group(), helpers = new THREE.Group(); scene.add(meshes, helpers)
    let center = new THREE.Vector3(), span = 10, revision = 0
    const render = () => {
      if (element.clientWidth <= 0 || element.clientHeight <= 0) return
      renderer.render(scene, camera)
      canvas.dataset.renderRevision = String(++revision)
      canvas.dataset.cameraDistance = String(camera.position.distanceTo(controls.target))
      canvas.dataset.cameraAzimuth = String(controls.getAzimuthalAngle())
    }
    const reset = () => { controls.target.copy(center); camera.position.copy(center).add(new THREE.Vector3(span * 1.15, span * .9, span * 1.15)); controls.update(); render() }
    const configure = (bounds: SurfaceSettings) => {
      const nextSpan = Math.max(bounds.max - bounds.min, bounds.zMax - bounds.zMin), mid = (bounds.min + bounds.max) / 2
      const nextCenter = new THREE.Vector3(mid, (bounds.zMin + bounds.zMax) / 2, -mid)
      if (!nextCenter.equals(center) || nextSpan !== span || revision === 0) { center = nextCenter; span = nextSpan; reset() }
      camera.near = Math.max(.00001, span / 10000); camera.far = span * 200
      camera.updateProjectionMatrix(); controls.minDistance = span * .06; controls.maxDistance = span * 50
    }
    runtime.current = { renderer, scene, camera, controls, meshes, helpers, render, reset, configure }
    const resize = () => {
      const width = element.clientWidth, height = element.clientHeight
      if (!width || !height) return
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2, Math.sqrt(16_000_000 / (width * height))))
      renderer.setSize(width, height); camera.aspect = width / height; camera.updateProjectionMatrix()
      canvas.dataset.renderWidth = String(width); canvas.dataset.renderHeight = String(height); render()
    }
    const observer = new ResizeObserver(resize); observer.observe(element)
    const lost = (event: Event) => { event.preventDefault(); if (error.current) { error.current.hidden = false; error.current.textContent = '3D graphics context lost. Switch to 2D and reopen 3D to retry.' } }
    const restored = () => { if (error.current) error.current.hidden = true; render() }
    canvas.addEventListener('webglcontextlost', lost); canvas.addEventListener('webglcontextrestored', restored)
    controls.addEventListener('change', render); reset(); resize()
    return () => {
      observer.disconnect(); canvas.removeEventListener('webglcontextlost', lost); canvas.removeEventListener('webglcontextrestored', restored)
      controls.removeEventListener('change', render); controls.dispose(); disposeGroup(meshes); disposeGroup(helpers)
      renderer.dispose(); renderer.forceContextLoss(); canvas.remove(); runtime.current = null
    }
  }, [])
  useEffect(() => {
    const current = runtime.current
    if (!current) return
    current.renderer.setClearColor(theme === 'dark' ? '#0e111d' : '#fcfcfe')
    current.configure(settings); buildHelpers(current.helpers, settings, grid, theme); current.render()
  }, [settings, grid, theme])
  useEffect(() => {
    if (!autoOrbit) return
    let raf = 0
    let last = performance.now()
    const step = (now: number) => {
      const current = runtime.current
      if (current) {
        const dt = Math.min((now - last) / 1000, 0.1)
        last = now
        const offset = current.camera.position.clone().sub(current.controls.target)
        offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), dt * 0.45)
        current.camera.position.copy(current.controls.target).add(offset)
        current.controls.update()
        current.render()
      }
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [autoOrbit])
  useEffect(() => {
    const current = runtime.current
    if (!current) return
    disposeGroup(current.meshes)
    const surfaces = expressions.filter(expression => expression.visible && expression.surface)
    const curves3d = expressions.filter(expression => expression.visible && expression.curve3d)
    const implicits3d = expressions.filter(expression => expression.visible && expression.implicit3d)
    const vectors3d = expressions.filter(expression => expression.visible && expression.vectors3d?.length)
    let triangles = 0, signature = 0
    const resolution = Math.min(64, Math.max(16, Math.floor(Math.sqrt(65536 / Math.max(1, surfaces.length))) - 1))
    for (const expression of surfaces) {
      const sampled = sampleSurface(expression.surface!, settings, expression.costly ? Math.min(24, resolution) : resolution)
      const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.BufferAttribute(sampled.positions, 3)); geometry.setIndex(sampled.indices); geometry.computeVertexNormals()
      const material = new THREE.MeshStandardMaterial({ color: expression.color, side: THREE.DoubleSide, roughness: .7, metalness: .05, wireframe: settings.wireframe })
      current.meshes.add(new THREE.Mesh(geometry, material)); triangles += sampled.triangles; signature += sampled.signature
    }
    const progress = Math.max(0, Math.min(1, drawProgress))
    for (const expression of curves3d) {
      const [t0, t1] = expression.range ?? [0, Math.PI * 2]
      const activeT1 = t0 + (t1 - t0) * progress
      const steps = Math.max(2, Math.round(300 * progress))
      const pts: THREE.Vector3[] = []
      for (let i = 0; i <= steps; i++) {
        const pt = expression.curve3d!(t0 + ((activeT1 - t0) * i) / steps)
        if (pt) pts.push(new THREE.Vector3(pt[0], pt[2], -pt[1]))
      }
      if (pts.length >= 2) {
        const geometry = new THREE.BufferGeometry().setFromPoints(pts)
        const material = new THREE.LineBasicMaterial({ color: expression.color })
        current.meshes.add(new THREE.Line(geometry, material))
      }
    }
    for (const expression of implicits3d) {
      const positions = buildImplicit3dPositions(expression.implicit3d!, settings)
      if (positions.length >= 9) {
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
        geometry.computeVertexNormals()
        const material = new THREE.MeshStandardMaterial({ color: expression.color, side: THREE.DoubleSide, roughness: .65, metalness: .05, wireframe: settings.wireframe })
        current.meshes.add(new THREE.Mesh(geometry, material))
        triangles += positions.length / 9
      }
    }
    for (const expression of vectors3d) {
      for (const vec of expression.vectors3d!) {
        const origin = new THREE.Vector3(vec.from[0], vec.from[2], -vec.from[1])
        const target = new THREE.Vector3(
          vec.from[0] + (vec.to[0] - vec.from[0]) * progress,
          vec.from[2] + (vec.to[2] - vec.from[2]) * progress,
          -(vec.from[1] + (vec.to[1] - vec.from[1]) * progress),
        )
        const dir = target.clone().sub(origin)
        const len = dir.length()
        if (len > 1e-6) {
          const arrow = new THREE.ArrowHelper(dir.normalize(), origin, len, expression.color, Math.min(0.6, len * 0.22), Math.min(0.28, len * 0.1))
          current.meshes.add(arrow)
        }
      }
    }
    current.renderer.domElement.dataset.surfaceCount = String(surfaces.length + curves3d.length + implicits3d.length + vectors3d.length)
    current.renderer.domElement.dataset.triangles = String(triangles)
    current.renderer.domElement.dataset.surfaceSignature = String(signature)
    current.renderer.domElement.dataset.wireframe = String(settings.wireframe)
    current.render()
  }, [expressions, settings, drawProgress])
  const count = expressions.filter(expression => expression.visible && (expression.surface || expression.curve3d || expression.implicit3d || expression.vectors3d?.length)).length
  return <div className="graph-3d" ref={host}><div className="webgl-error" role="alert" ref={error} hidden />{!count && <div className="surface-empty"><strong>Explore a third dimension.</strong><span>Enter z = sin(x)*cos(y), (cos(t), sin(t), t/3), or x^2 + y^2 + z^2 = 9.<br />2D equations remain saved in the 2D view.</span></div>}<div className="axis-key"><span className="axis-x">x</span><span className="axis-y">y</span><span className="axis-z">z ↑</span></div></div>
})
