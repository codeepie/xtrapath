/**
 * cellfie/camera.js
 * Reusable cinema camera presets, shot cuts, tracking, whip-pans, and shake.
 */

import { clamp, evalEase, lerp } from './motion.js?v=2';

export const CAMERA_PRESETS = {
  establishing: { zoom: 1.0, offsetY: 0, tilt: 0 },
  wide: { zoom: 1.02, offsetY: 0, tilt: 0 },
  medium: { zoom: 1.38, offsetY: -22, tilt: 0 },
  closeUp: { zoom: 1.78, offsetY: -44, tilt: 0 },
  extreme: { zoom: 2.15, offsetY: -56, tilt: 0 },
  lowAngle: { zoom: 1.44, offsetY: 20, tilt: -0.028 },
  dutchLeft: { zoom: 1.4, offsetY: -18, tilt: -0.055 },
  dutchRight: { zoom: 1.4, offsetY: -18, tilt: 0.055 },
};

function resolveShotFocus(shot, states, W, H, floorY, S) {
  if (shot.x != null || shot.y != null) {
    return {
      x: (shot.x ?? 0.5) * W,
      y: shot.y != null ? shot.y * H : floorY - 90 * S,
    };
  }
  if (shot.target === 'midpoint') {
    const vals = Object.values(states);
    if (vals.length) {
      const avgX = vals.reduce((acc, s) => acc + s.x, 0) / vals.length;
      const avgY = vals.reduce((acc, s) => acc + Math.min(s.y, floorY), 0) / vals.length;
      return { x: avgX, y: avgY - 88 * S };
    }
  }
  if (shot.target && states[shot.target]) {
    const st = states[shot.target];
    return { x: st.x, y: Math.min(st.y, floorY) - 88 * S };
  }
  return { x: W * 0.5, y: H * 0.5 };
}

function resolveShotParams(shot, t, states, W, H, floorY, S) {
  const preset = CAMERA_PRESETS[shot.shot] || CAMERA_PRESETS.wide;
  const focus = resolveShotFocus(shot, states, W, H, floorY, S);
  const dt = Math.max(0, t - (shot.at ?? 0));
  const push = shot.pushZoom ? clamp(dt / Math.max(0.2, shot.pushDur ?? 2.0)) * shot.pushZoom : 0;
  const zoom = (shot.zoom ?? preset.zoom) + push;
  const tilt = shot.tilt ?? preset.tilt;
  const offsetY = (shot.offsetY ?? preset.offsetY) * S;
  return { x: focus.x, y: focus.y + offsetY, zoom, tilt };
}

/**
 * Evaluates active camera transform (focus x/y, zoom, tilt, shake) at realT.
 * Clamps pan bounds when zoom > 1 so empty borders never reveal outside the paper canvas.
 */
export function evalCamera(shots, realT, states, W, H, floorY, S, opts = {}) {
  let cam = { x: W * 0.5, y: H * 0.5, zoom: 1.0, tilt: 0 };

  if (shots && shots.length) {
    const ordered = shots.slice().sort((a, b) => a.at - b.at);
    let idx = 0;
    for (let i = 0; i < ordered.length; i++) {
      if (realT >= ordered[i].at) idx = i;
    }
    const currShot = ordered[idx];
    const curr = resolveShotParams(currShot, realT, states, W, H, floorY, S);
    const transDur = currShot.cut ? 0 : currShot.dur ?? 0.35;

    if (idx > 0 && transDur > 0 && realT < currShot.at + transDur) {
      const prev = resolveShotParams(ordered[idx - 1], currShot.at, states, W, H, floorY, S);
      const easeName = currShot.ease ?? (currShot.whip ? 'easeOutExpo' : 'easeInOutCubic');
      const u = evalEase(easeName, (realT - currShot.at) / transDur);
      cam = {
        x: lerp(prev.x, curr.x, u),
        y: lerp(prev.y, curr.y, u),
        zoom: lerp(prev.zoom, curr.zoom, u),
        tilt: lerp(prev.tilt, curr.tilt, u),
      };
    } else {
      cam = curr;
    }
  } else if (opts.introZoom && realT < opts.introZoom.dur) {
    cam.zoom = lerp(opts.introZoom.from ?? 1.06, 1.0, evalEase('smooth', realT / opts.introZoom.dur));
  }

  // Subtle handheld drift when requested on tense holds.
  if (opts.handheld) {
    const amp = (typeof opts.handheld === 'number' ? opts.handheld : 1) * S;
    cam.x += Math.sin(realT * 1.9) * 3.5 * amp;
    cam.y += Math.cos(realT * 2.3) * 2.2 * amp;
  }

  // Layer impact shake and punch-in zoom on top of the active cut.
  let shX = 0;
  let shY = 0;
  const hits = opts.hits ?? [];
  for (const h of hits) {
    const dur = h.shakeDur ?? 0.48;
    if (realT >= h.at && realT < h.at + dur) {
      const d = 1 - (realT - h.at) / dur;
      const mag = h.shake ?? 15;
      shX += Math.sin(realT * 124) * mag * d * S;
      shY += Math.cos(realT * 106) * mag * 0.65 * d * S;
      cam.zoom += (h.zoom ?? 0.08) * d;
    }
  }

  // Clamp focus coordinates inside zoomed paper canvas so edges stay covered.
  const z = Math.max(1.0, cam.zoom);
  const halfW = W / (2 * z);
  const halfH = H / (2 * z);
  const cx = clamp(cam.x, halfW, Math.max(halfW, W - halfW));
  const cy = clamp(cam.y, halfH, Math.max(halfH, H - halfH));

  return { cx, cy, zoom: z, tilt: cam.tilt, shX, shY };
}

export function applyCameraTransform(ctx, W, H, cam) {
  ctx.translate(W * 0.5 + cam.shX, H * 0.5 + cam.shY);
  if (cam.tilt) ctx.rotate(cam.tilt);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.cx, -cam.cy);
}

