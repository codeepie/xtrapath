export interface SurfaceSettings { min: number; max: number; zMin: number; zMax: number; wireframe: boolean }
export const defaultSurfaceSettings: SurfaceSettings = { min: -5, max: 5, zMin: -5, zMax: 5, wireframe: false }
export function validateSurfaceSettings(value: unknown): SurfaceSettings {
  const settings = value as SurfaceSettings
  if (!settings || ![settings.min, settings.max, settings.zMin, settings.zMax].every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 1000) || settings.min >= settings.max || settings.zMin >= settings.zMax || settings.max - settings.min < 0.001 || settings.zMax - settings.zMin < 0.001 || typeof settings.wireframe !== 'boolean') throw Error('3D bounds must increase, stay within ±1,000, and be at least 0.001 apart.')
  return { min: settings.min, max: settings.max, zMin: settings.zMin, zMax: settings.zMax, wireframe: settings.wireframe }
}

/** A finite mesh with holes at undefined samples; no NaNs or clamped fake peaks enter WebGL. */
export function sampleSurface(evaluate: (x: number, y: number) => number, settings: SurfaceSettings, resolution = 64) {
  validateSurfaceSettings(settings)
  if (!Number.isInteger(resolution) || resolution < 4 || resolution > 96) throw Error('Surface resolution must be between 4 and 96.')
  const side = resolution + 1, positions = new Float32Array(side * side * 3), valid = new Uint8Array(side * side)
  const indices: number[] = []
  let signature = 0
  const step = (settings.max - settings.min) / resolution
  for (let row = 0; row < side; row++) for (let col = 0; col < side; col++) {
    const index = row * side + col, x = settings.min + col * step, y = settings.min + row * step
    let z = NaN
    try { z = evaluate(x, y) } catch { /* Undefined samples become holes. */ }
    const finite = Number.isFinite(z) && z >= settings.zMin && z <= settings.zMax
    positions.set([x, finite ? z : 0, -y], index * 3)
    valid[index] = Number(finite)
    if (finite) signature += z / (1 + index % 31)
  }
  const add = (a: number, b: number, c: number) => {
    if (!valid[a] || !valid[b] || !valid[c]) return
    const heights = [positions[a * 3 + 1], positions[b * 3 + 1], positions[c * 3 + 1]]
    // Reject large inter-sample jumps rather than bridging obvious discontinuities.
    if (Math.max(...heights) - Math.min(...heights) > Math.max(step * 12, (settings.zMax - settings.zMin) * 0.35)) return
    indices.push(a, b, c)
  }
  for (let row = 0; row < resolution; row++) for (let col = 0; col < resolution; col++) {
    const a = row * side + col, b = a + 1, c = a + side, d = c + 1
    add(a, b, d); add(a, d, c)
  }
  return { positions, indices, signature: Number(signature.toFixed(6)), triangles: indices.length / 3 }
}
