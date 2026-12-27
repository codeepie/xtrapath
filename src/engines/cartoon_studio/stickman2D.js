/**
 * stickman2D.js — Reusable Alan-Becker-Style 2D Hollow-Head Stick Figure Engine
 * - Sleek hollow-head proportions with clean neck clearance
 * - Corrected Canvas 2D (+y down) analytical 2-bone IK (knees & elbows bend anatomically)
 * - Smooth pose interpolation (lerpPose) so actions blend with zero teleporting
 * - Reusable actions: idle, walk, run, think, surprised, wakeup, reach, grab
 */

export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;

export const EASE = {
  linear: t => t,
  smooth: t => t * t * (3 - 2 * t),
  easeIn: t => t * t,
  easeOut: t => 1 - (1 - t) * (1 - t),
  snap: t => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  anticipate: t => {
    const x = clamp(t);
    return x < 0.25 ? -Math.sin((x / 0.25) * Math.PI) * 0.14 : EASE.overshoot((x - 0.25) / 0.75);
  },
  overshoot: t => {
    const x = clamp(t);
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  },
  bounce: t => {
    let x = clamp(t);
    const n1 = 7.5625, d1 = 2.75;
    if (x < 1 / d1) return n1 * x * x;
    if (x < 2 / d1) return n1 * (x -= 1.5 / d1) * x + 0.75;
    if (x < 2.5 / d1) return n1 * (x -= 2.25 / d1) * x + 0.9375;
    return n1 * (x -= 2.625 / d1) * x + 0.984375;
  },
};

/**
 * 2-bone IK in Canvas 2D (+x right, +y down).
 * For a downward limb (hip->foot, base ~ +PI/2):
 *   bend = -1 rotates joint toward +x (RIGHT — forward knee when facing right)
 *   bend = +1 rotates joint toward -x (LEFT  — forward knee when facing left)
 */
export function solveIK(ax, ay, tx, ty, l1, l2, bend = -1) {
  const dx = tx - ax;
  const dy = ty - ay;
  let d = Math.hypot(dx, dy);
  const minD = Math.abs(l1 - l2) + 0.01;
  const maxD = (l1 + l2) * 0.996;
  d = Math.max(minD, Math.min(maxD, d));
  const base = Math.atan2(dy, dx);
  const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const ang = Math.acos(cosA) * bend;
  return {
    jx: ax + Math.cos(base + ang) * l1,
    jy: ay + Math.sin(base + ang) * l1,
    ex: ax + Math.cos(base) * d,
    ey: ay + Math.sin(base) * d,
  };
}

export function lerpPose(a, b, u) {
  const k = clamp(u, -0.25, 1.25);
  return {
    hip: [lerp(a.hip[0], b.hip[0], k), lerp(a.hip[1], b.hip[1], k)],
    torso: lerp(a.torso, b.torso, k),
    head: lerp(a.head, b.head, k),
    spine: lerp(a.spine, b.spine, k),
    fl: [lerp(a.fl[0], b.fl[0], k), lerp(a.fl[1], b.fl[1], k)],
    fr: [lerp(a.fr[0], b.fr[0], k), lerp(a.fr[1], b.fr[1], k)],
    hl: [lerp(a.hl[0], b.hl[0], k), lerp(a.hl[1], b.hl[1], k)],
    hr: [lerp(a.hr[0], b.hr[0], k), lerp(a.hr[1], b.hr[1], k)],
    lb: k < 0.5 ? a.lb : b.lb,
    abl: k < 0.5 ? a.abl : b.abl,
    abr: k < 0.5 ? a.abr : b.abr,
  };
}

function getHeadCenter(pose, torsoLen = 58, neckLen = 30) {
  const shX = pose.hip[0] + Math.sin(pose.torso) * torsoLen;
  const shY = pose.hip[1] - Math.cos(pose.torso) * torsoLen;
  return {
    shX, shY,
    hdX: shX + Math.sin(pose.torso + pose.head) * neckLen,
    hdY: shY - Math.cos(pose.torso + pose.head) * neckLen,
  };
}

export function createStickman2D({
  color = '#facc15',
  lineWidth = 9.0,
  headRadius = 22,
  glow = 'rgba(250,204,21,0.28)',
  glowBlur = 8,
} = {}) {
  const TORSO_LEN = 58;
  const NECK_LEN = headRadius + lineWidth * 0.5 + 3.5; // crisp visible separation

  const state = {
    x: 0,
    y: 0, // floor Y in canvas pixels
    scale: 1,
    facing: 1, // 1 = right, -1 = left
    color,
    lineWidth,
    headRadius,
    glow,
    glowBlur,
  };

  function poseForAction(action, t, target = null) {
    const f = state.facing;
    const kneeBend = -f;   // forward-bending knee in Canvas 2D (+y down)
    const elbowBend = f;   // natural backward-bending elbow in Canvas 2D

    if (action === 'walk') {
      const ph = t * 7.2;
      const s = Math.sin(ph);
      const c = Math.cos(ph);
      // 4-phase stride bob: lowest at contact/down, highest at passing
      const bob = -Math.abs(s) * 4.5 + 2.5;
      const footLX = s * 34;
      const footLY = -Math.max(0, c) * 14;
      const footRX = -s * 34;
      const footRY = -Math.max(0, -c) * 14;
      const handLX = -s * 24 + f * 4;
      const handLY = -90 - Math.max(0, -s) * 8;
      const handRX = s * 24 + f * 4;
      const handRY = -90 - Math.max(0, s) * 8;
      return {
        hip: [0, -81 + bob],
        torso: f * (0.11 + Math.abs(c) * 0.03),
        head: f * 0.03,
        spine: f * 4,
        fl: [footLX, footLY],
        fr: [footRX, footRY],
        hl: [handLX, handLY],
        hr: [handRX, handRY],
        lb: kneeBend,
        abl: elbowBend,
        abr: elbowBend,
      };
    }

    if (action === 'run') {
      const ph = t * 11.8;
      const s = Math.sin(ph);
      const c = Math.cos(ph);
      const bob = -Math.abs(s) * 10;
      return {
        hip: [0, -76 + bob],
        torso: f * (0.34 + Math.sin(ph * 2) * 0.04),
        head: -f * 0.08, // keeps eyes level while torso leans forward
        spine: f * 9,
        fl: [s * 48, -Math.max(0, c) * 26],
        fr: [-s * 48, -Math.max(0, -c) * 26],
        hl: [-s * 42 + f * 8, -104 - Math.max(0, -s) * 16],
        hr: [s * 42 + f * 8, -104 - Math.max(0, s) * 16],
        lb: kneeBend,
        abl: elbowBend,
        abr: elbowBend,
      };
    }

    if (action === 'think') {
      const sway = Math.sin(t * 2.1) * 1.4;
      const base = {
        hip: [0, -82 + sway * 0.4],
        torso: f * -0.06,
        head: f * -0.14,
        spine: f * -3,
        fl: [-18, 0],
        fr: [22, 0],
        hl: [-f * 20, -90],
        hr: [0, 0],
        lb: kneeBend,
        abl: elbowBend,
        abr: -elbowBend,
      };
      // Lock thinking hand right at bottom-front of the hollow head (chin)
      const { hdX, hdY } = getHeadCenter(base, TORSO_LEN, NECK_LEN);
      base.hr = [hdX + f * (headRadius * 0.48), hdY + headRadius * 0.92 + sway * 0.5];
      return base;
    }

    if (action === 'surprised') {
      // Quick recoil jump-back pose (t is local elapsed seconds for this beat)
      const jump = t < 0.38 ? Math.sin((t / 0.38) * Math.PI) * 26 : 0;
      const settle = EASE.overshoot(clamp(t / 0.25));
      return {
        hip: [-f * 10 * settle, -74 - jump],
        torso: f * (-0.22 * settle),
        head: f * (-0.18 * settle),
        spine: f * (-7 * settle),
        fl: [-28, -jump * 0.7],
        fr: [28, -jump * 0.7],
        hl: [-38 - f * 4, -142 - jump * 0.9],
        hr: [38 + f * 4, -142 - jump * 0.9],
        lb: kneeBend,
        abl: elbowBend,
        abr: -elbowBend,
      };
    }

    if (action === 'grab' && target) {
      const tx = (target.x - state.x) / state.scale;
      const ty = (target.y - state.y) / state.scale;
      const tug = Math.sin(t * 9.0) * 5.5;
      return {
        hip: [-f * 16 - f * tug * 0.6, -77],
        torso: f * (-0.24 - tug * 0.01),
        head: f * 0.08,
        spine: f * -7,
        fl: [-28, 0],
        fr: [28, 0],
        hl: [tx - 16, ty + 8],
        hr: [tx + 16, ty - 6],
        lb: kneeBend,
        abl: elbowBend,
        abr: elbowBend,
      };
    }

    if (action === 'reach' && target) {
      const tx = (target.x - state.x) / state.scale;
      const ty = (target.y - state.y) / state.scale;
      return {
        hip: [0, -81],
        torso: f * 0.16,
        head: f * 0.05,
        spine: f * 5,
        fl: [-22, 0],
        fr: [24, 0],
        hl: [-f * 26, -94],
        hr: [tx, ty],
        lb: kneeBend,
        abl: elbowBend,
        abr: elbowBend,
      };
    }

    if (action === 'wakeup') {
      // Lying flat -> prop up -> crouch -> stand up cleanly (knees bend UP, never through floor)
      const pLie = {
        hip: [-22, -12], torso: 1.48, head: 0.06, spine: 4,
        fl: [-94, -4], fr: [-82, -10], hl: [26, -6], hr: [42, -6],
        lb: 1, abl: -1, abr: -1,
      };
      const pSit = {
        hip: [-14, -20], torso: 0.35, head: 0.16, spine: 5,
        fl: [-54, -4], fr: [-26, -4], hl: [18, -6], hr: [34, -8],
        lb: 1, abl: -1, abr: -1,
      };
      const pCrouch = {
        hip: [-4, -52], torso: 0.42, head: -0.10, spine: 6,
        fl: [-22, 0], fr: [20, 0], hl: [-24, -66], hr: [24, -66],
        lb: kneeBend, abl: elbowBend, abr: elbowBend,
      };
      const pStand = {
        hip: [0, -82], torso: 0, head: 0, spine: 0,
        fl: [-20, 0], fr: [20, 0], hl: [-28, -88], hr: [28, -88],
        lb: kneeBend, abl: elbowBend, abr: elbowBend,
      };

      if (t < 0.8) return pLie;
      if (t < 1.8) return lerpPose(pLie, pSit, EASE.smooth((t - 0.8) / 1.0));
      if (t < 2.5) return lerpPose(pSit, pCrouch, EASE.smooth((t - 1.8) / 0.7));
      if (t < 3.2) return lerpPose(pCrouch, pStand, EASE.overshoot((t - 2.5) / 0.7));
      return pStand;
    }

    // Breathing idle
    const br = Math.sin(t * 2.5) * 1.8;
    return {
      hip: [0, -82 + br * 0.45],
      torso: Math.sin(t * 1.2) * 0.02,
      head: Math.sin(t * 1.5) * 0.04,
      spine: 0,
      fl: [-20, 0],
      fr: [20, 0],
      hl: [-28, -88 + br],
      hr: [28, -88 + br],
      lb: kneeBend,
      abl: elbowBend,
      abr: elbowBend,
    };
  }

  function draw(ctx, pose) {
    const S = state.scale;
    const ox = state.x;
    const oy = state.y;

    const hipX = ox + pose.hip[0] * S;
    const hipY = oy + pose.hip[1] * S;
    const shX = hipX + Math.sin(pose.torso) * TORSO_LEN * S;
    const shY = hipY - Math.cos(pose.torso) * TORSO_LEN * S;
    const hdX = shX + Math.sin(pose.torso + pose.head) * NECK_LEN * S;
    const hdY = shY - Math.cos(pose.torso + pose.head) * NECK_LEN * S;
    const armRX = lerp(hipX, shX, 0.90);
    const armRY = lerp(hipY, shY, 0.90);

    // Subtle ground contact shadow
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.ellipse(hipX, oy + 2 * S, 32 * S, 5 * S, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const drawLimb = (ax, ay, tx, ty, l1, l2, bend) => {
      const { jx, jy, ex, ey } = solveIK(ax, ay, tx, ty, l1, l2, bend);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(jx, jy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    };

    ctx.save();
    ctx.strokeStyle = state.color;
    ctx.lineWidth = state.lineWidth * S;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (state.glow && state.glowBlur > 0) {
      ctx.shadowColor = state.glow;
      ctx.shadowBlur = state.glowBlur;
    }

    // Legs (behind spine)
    drawLimb(hipX, hipY, ox + pose.fl[0] * S, oy + pose.fl[1] * S, 44 * S, 44 * S, pose.lb);
    drawLimb(hipX, hipY, ox + pose.fr[0] * S, oy + pose.fr[1] * S, 44 * S, 44 * S, pose.lb);

    // Curved flexible spine
    ctx.beginPath();
    ctx.moveTo(hipX, hipY);
    ctx.quadraticCurveTo(
      (hipX + shX) * 0.5 + pose.spine * S,
      (hipY + shY) * 0.5,
      shX, shY
    );
    ctx.stroke();

    // Arms
    drawLimb(armRX, armRY, ox + pose.hl[0] * S, oy + pose.hl[1] * S, 33 * S, 34 * S, pose.abl);
    drawLimb(armRX, armRY, ox + pose.hr[0] * S, oy + pose.hr[1] * S, 33 * S, 34 * S, pose.abr);

    // Clean hollow ring head
    ctx.beginPath();
    ctx.arc(hdX, hdY, state.headRadius * S, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  return {
    state,
    setPosition(x, y) { state.x = x; state.y = y; },
    setScale(s) { state.scale = s; },
    setFacing(f) { state.facing = f >= 0 ? 1 : -1; },
    setColor(c, glow = '') { state.color = c; if (glow) state.glow = glow; },
    drawAction(ctx, action, t, target = null) { draw(ctx, poseForAction(action, t, target)); },
    drawPose(ctx, pose) { draw(ctx, pose); },
    poseForAction,
    lerpPose,
  };
}
