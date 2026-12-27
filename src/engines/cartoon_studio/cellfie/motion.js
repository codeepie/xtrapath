/**
 * cellfie/motion.js
 * Reusable actions, micro-actions, timing curves, and verified BVH move catalog
 * for XtraAnim 2D hollow-head stickman animation.
 */

export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;

export const EASING = {
  linear: t => clamp(t),
  smooth: t => {
    const x = clamp(t);
    return x * x * (3 - 2 * x);
  },
  easeInQuad: t => {
    const x = clamp(t);
    return x * x;
  },
  easeOutCubic: t => {
    const x = clamp(t);
    return 1 - Math.pow(1 - x, 3);
  },
  easeInOutCubic: t => {
    const x = clamp(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  },
  easeOutExpo: t => {
    const x = clamp(t);
    return x >= 1 ? 1 : 1 - Math.pow(2, -9 * x);
  },
  easeInExpo: t => {
    const x = clamp(t);
    return x <= 0 ? 0 : Math.pow(2, 9 * (x - 1));
  },
  anticipate: t => {
    const x = clamp(t);
    const s = 1.70158;
    return x * x * ((s + 1) * x - s);
  },
  overshoot: t => {
    const x = clamp(t) - 1;
    return 1 + x * x * (2.70158 * x + 1.70158);
  },
  snap: t => {
    const x = clamp(t);
    return x < 0.18 ? -0.08 * (x / 0.18) : 1 - Math.pow(1 - (x - 0.18) / 0.82, 4) * 1.08;
  },
  spring: t => {
    const x = clamp(t);
    if (x === 0 || x === 1) return x;
    return 1 - Math.cos(x * Math.PI * 3.5) * Math.exp(-x * 5.2);
  },
};

export function quantizeTime(t, mode = 'ones', fps = 24) {
  if (mode === 'twos' || mode === true) {
    const step = 2 / fps;
    return Math.floor(t / step) * step;
  }
  if (mode === 'threes') {
    const step = 3 / fps;
    return Math.floor(t / step) * step;
  }
  return t;
}

export function evalEase(name, t) {
  const fn = typeof name === 'function' ? name : EASING[name] || EASING.smooth;
  return fn(t);
}

// Verified BVH move windows measured directly from BVH_CLIPS peak extensions.
export const STRIKE_MOVES = {
  lungePunch: {
    clip: 'punch2', start: 4.82, peak: 5.2, end: 5.6, speed: 1.0,
    joint: 'rh', reach: 61.9, impactHeight: 139, hitstop: 0.11, shake: 14, sfx: 'boom',
  },
  comboPunch: {
    clip: 'punch2', start: 7.98, peak: 8.4, end: 8.85, speed: 1.0,
    joint: 'rh', reach: 67.9, impactHeight: 149, hitstop: 0.09, shake: 11, sfx: 'hit',
  },
  sideKick: {
    clip: 'kick', start: 5.95, peak: 6.45, end: 6.95, speed: 1.0,
    joint: 'rf', reach: 101.7, impactHeight: 111, hitstop: 0.13, shake: 17, sfx: 'kick',
  },
  backKick: {
    clip: 'kick', start: 10.35, peak: 10.77, end: 11.15, speed: 1.0,
    joint: 'rf', reach: 92.1, impactHeight: 88, hitstop: 0.14, shake: 18, sfx: 'kick',
  },
  jab: {
    clip: 'punch', start: 1.98, peak: 2.3, end: 2.68, speed: 1.0,
    joint: 'lh', reach: -63.6, impactHeight: 157, hitstop: 0.07, shake: 9, sfx: 'hit',
  },
  cross: {
    clip: 'punch', start: 6.22, peak: 6.55, end: 6.95, speed: 1.0,
    joint: 'lh', reach: -59.4, impactHeight: 157, hitstop: 0.1, shake: 12, sfx: 'boom',
  },
  slash: {
    clip: 'slash', start: 6.1, peak: 6.92, end: 7.6, speed: 1.05,
    joint: 'rh', reach: 61.0, impactHeight: 128, hitstop: 0.11, shake: 13, sfx: 'hit',
  },
};

// Complete reusable action library organized by storytelling purpose.
export const ACTIONS = {
  // Locomotion
  idle: { category: 'locomotion', clip: 'walk', start: 0.35, speed: 0.0, loop: true, timing: 'twos', micro: ['breathe'] },
  slowWalk: { category: 'locomotion', clip: 'walk', start: 0.0, speed: 0.52, loop: true, timing: 'ones' },
  walk: { category: 'locomotion', clip: 'walk', start: 0.0, speed: 0.82, loop: true, timing: 'ones' },
  run: { category: 'locomotion', clip: 'run', start: 0.0, speed: 1.1, loop: true, timing: 'ones', micro: ['forwardLean'] },
  dash: { category: 'locomotion', clip: 'dash', start: 0.0, speed: 1.25, loop: true, timing: 'ones', micro: ['forwardLean'], speedLines: true },
  backDash: { category: 'locomotion', clip: 'dash', start: 0.0, speed: 1.2, loop: true, timing: 'ones', micro: ['backLean'], speedLines: true },

  // Combat stance & reactions
  guard: { category: 'combat', clip: 'punch2', start: 1.0, speed: 0.25, loop: true, timing: 'twos', micro: ['readyBounce'] },
  readyBounce: { category: 'combat', clip: 'punch2', start: 1.0, speed: 0.35, loop: true, timing: 'ones', micro: ['readyBounce', 'breathe'] },
  recoil: { category: 'combat', clip: 'avm_react', start: 0.65, speed: 1.15, loop: false, timing: 'ones', micro: ['backLean'] },
  stagger: { category: 'combat', clip: 'avm_react', start: 0.85, speed: 0.75, loop: false, timing: 'ones', micro: ['tremble'] },
  surprised: { category: 'acting', clip: 'avm_react', start: 0.35, speed: 1.0, loop: false, timing: 'ones', micro: ['tremble', 'hopStart'] },

  // Verified strikes
  lungePunch: { category: 'strike', ...STRIKE_MOVES.lungePunch, loop: false, timing: 'ones' },
  comboPunch: { category: 'strike', ...STRIKE_MOVES.comboPunch, loop: false, timing: 'ones' },
  sideKick: { category: 'strike', ...STRIKE_MOVES.sideKick, loop: false, timing: 'ones' },
  backKick: { category: 'strike', ...STRIKE_MOVES.backKick, loop: false, timing: 'ones' },
  jab: { category: 'strike', ...STRIKE_MOVES.jab, loop: false, timing: 'ones' },
  cross: { category: 'strike', ...STRIKE_MOVES.cross, loop: false, timing: 'ones' },
  slash: { category: 'strike', ...STRIKE_MOVES.slash, loop: false, timing: 'ones' },

  // Story & math acting
  think: { category: 'acting', clip: 'avm_think', start: 0.0, speed: 0.85, loop: true, timing: 'twos', micro: ['breathe', 'headTilt'] },
  reach: { category: 'acting', clip: 'avm_reach', start: 0.0, speed: 1.0, loop: false, timing: 'ones' },
  react: { category: 'acting', clip: 'avm_react', start: 0.0, speed: 1.0, loop: false, timing: 'ones' },
  pointAt: { category: 'acting', clip: 'walk', start: 0.35, speed: 0.0, loop: true, timing: 'twos', micro: ['breathe', 'pointForward'] },
  wave: { category: 'acting', clip: 'walk', start: 0.35, speed: 0.0, loop: true, timing: 'ones', micro: ['breathe', 'waveHand'] },
  celebrate: { category: 'acting', clip: 'walk', start: 0.35, speed: 0.0, loop: true, timing: 'ones', micro: ['victoryBounce', 'fistPump'] },
  chinScratch: { category: 'acting', clip: 'avm_think', start: 0.4, speed: 0.35, loop: true, timing: 'twos', micro: ['breathe', 'headTilt', 'chinTouch'] },
  taunt: { category: 'acting', clip: 'punch2', start: 0.4, speed: 0.3, loop: true, timing: 'twos', micro: ['readyBounce', 'headShake'] },
};

// Default timing presets for common beats (seconds).
export const TIMING_PRESETS = {
  quickJab: { anticipation: 0.14, hitstop: 0.07, recover: 0.22 },
  heavyPunch: { anticipation: 0.28, hitstop: 0.11, recover: 0.34 },
  flyingKick: { anticipation: 0.36, hitstop: 0.13, recover: 0.42 },
  finisherKO: { anticipation: 0.42, hitstop: 0.16, recover: 0.55 },
  doubleTake: { hold: 0.18, snap: 0.12, settle: 0.35 },
  landingSquash: { duration: 0.24, sx: 1.18, sy: 0.84 },
};

export const CLIP_META = {
  walk: { windowStart: 0.0, speed: 0.55 },
  run: { windowStart: 0.0, speed: 1.15 },
  dash: { windowStart: 0.0, speed: 1.1 },
  punch: { windowStart: 1.98, speed: 1.0 },
  punch2: { windowStart: 4.82, speed: 1.0 },
  kick: { windowStart: 5.95, speed: 1.0 },
  slash: { windowStart: 6.1, speed: 1.0 },
  avm_think: { windowStart: 0.0, speed: 1.0 },
  avm_reach: { windowStart: 0.0, speed: 1.0 },
  avm_react: { windowStart: 0.0, speed: 1.0 },
};

export function resolveAction(name) {
  if (!name) return null;
  if (ACTIONS[name]) return ACTIONS[name];
  if (STRIKE_MOVES[name]) return { ...STRIKE_MOVES[name], loop: false, timing: 'ones' };
  return null;
}

/**
 * Evaluates additive micro-actions layered on top of any BVH pose.
 * Returns transform deltas (dx, dy, rot, sx, sy) and optional local-space IK hand targets.
 */
export function evalMicroActions(names, realT, localT, scale, facing, actorDef = {}) {
  const out = { dx: 0, dy: 0, rot: 0, sx: 1, sy: 1, ikHands: null };
  if (!names || !names.length) return out;

  const list = Array.isArray(names) ? names : [names];
  const setHand = (side, target) => {
    if (!out.ikHands) out.ikHands = {};
    out.ikHands[side] = target;
  };

  for (const item of list) {
    const name = typeof item === 'string' ? item : item.name;
    const amp = typeof item === 'object' && item.amp != null ? item.amp : 1.0;

    if (name === 'breathe') {
      const w = Math.sin(realT * 2.8);
      out.sy *= 1 + w * 0.024 * amp;
      out.sx *= 1 - w * 0.015 * amp;
    } else if (name === 'readyBounce') {
      const bounce = Math.abs(Math.sin(realT * 7.2));
      out.dy -= bounce * 8 * scale * amp;
      out.sy *= 1 + (bounce - 0.5) * 0.055 * amp;
      out.sx *= 1 - (bounce - 0.5) * 0.035 * amp;
      out.rot += Math.sin(realT * 3.6) * 0.03 * facing * amp;
    } else if (name === 'victoryBounce') {
      const b = Math.abs(Math.sin(realT * 6.4));
      out.dy -= b * 18 * scale * amp;
      out.sy *= 1 + (b - 0.45) * 0.08 * amp;
      out.sx *= 1 - (b - 0.45) * 0.05 * amp;
    } else if (name === 'headNod') {
      const p = Math.sin(realT * 8.5);
      out.rot += p * 0.045 * facing * amp;
      out.dy += Math.max(0, p) * 3.5 * scale * amp;
    } else if (name === 'headShake') {
      out.dx += Math.sin(realT * 18.0) * 3.2 * scale * amp;
      out.rot += Math.sin(realT * 18.0) * 0.028 * amp;
    } else if (name === 'headTilt') {
      out.rot += (0.065 + Math.sin(realT * 2.2) * 0.02) * facing * amp;
    } else if (name === 'tremble') {
      out.dx += Math.sin(realT * 58.0) * 3.4 * scale * amp;
      out.dy += Math.cos(realT * 47.0) * 1.4 * scale * amp;
    } else if (name === 'forwardLean') {
      out.rot += 0.08 * facing * amp;
    } else if (name === 'backLean') {
      out.rot -= 0.1 * facing * amp;
    } else if (name === 'hopStart') {
      if (localT >= 0 && localT < 0.34) {
        const u = localT / 0.34;
        out.dy -= Math.sin(u * Math.PI) * 26 * scale * amp;
        const sq = u < 0.2 ? -0.1 : u > 0.8 ? -0.12 : 0.08;
        out.sy *= 1 + sq;
        out.sx *= 1 - sq * 0.7;
      }
    } else if (name === 'landSquash') {
      if (localT >= 0 && localT < 0.26) {
        const k = Math.sin((localT / 0.26) * Math.PI);
        out.sy *= 1 - 0.16 * k * amp;
        out.sx *= 1 + 0.14 * k * amp;
      }
    } else if (name === 'pointForward') {
      // Max arm reach from neck (~-138) is ~52*scale; bend keeps elbow relaxed below shoulder line.
      setHand('right', {
        x: facing * 60 * scale,
        y: -136 * scale + Math.sin(realT * 4.5) * 3 * scale,
        weight: 1.0,
        bend: facing,
      });
    } else if (name === 'waveHand') {
      const sway = Math.sin(realT * 10.5) * 14 * scale;
      setHand('right', {
        x: facing * (46 * scale + sway * 0.7),
        y: -176 * scale,
        weight: 1.0,
        bend: -facing,
      });
    } else if (name === 'fistPump') {
      const pump = Math.sin(realT * 8.2);
      setHand('right', {
        x: facing * 38 * scale,
        y: (-182 - pump * 20) * scale,
        weight: 1.0,
        bend: -facing,
      });
      setHand('left', {
        x: -facing * 38 * scale,
        y: (-178 + pump * 16) * scale,
        weight: 1.0,
        bend: facing,
      });
    } else if (name === 'chinTouch') {
      setHand('right', {
        x: facing * 22 * scale,
        y: -146 * scale + Math.sin(realT * 3.0) * 2.5 * scale,
        weight: 0.92,
        bend: facing,
      });
    }
  }

  return out;
}

/**
 * Computes damped squash-and-stretch factor around a discrete impact/landing event.
 */
export function evalImpactSquash(dt, dur = 0.22, sxPeak = 0.82, syPeak = 1.15) {
  if (dt < 0 || dt >= dur) return { sx: 1, sy: 1 };
  const k = Math.sin((dt / dur) * Math.PI) * Math.exp(-dt * 4.0);
  return {
    sx: lerp(1, sxPeak, k),
    sy: lerp(1, syPeak, k),
  };
}

