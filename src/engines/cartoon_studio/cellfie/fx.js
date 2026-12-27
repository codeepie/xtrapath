/**
 * cellfie/fx.js
 * Reusable Cellfie paper-style VFX primitives: shockwaves, smears, sparks,
 * persisting floor cracks, dust puffs, speed lines, popups, and anime impact frames.
 */

import { EASING, clamp, lerp } from './motion.js?v=2';

const easeOutExpo = EASING.easeOutExpo;
const easeOutCubic = EASING.easeOutCubic;
const overshoot = EASING.overshoot;

export function drawShockwave(ctx, x, y, prog, scale, color = '#f59e0b') {
  if (prog <= 0 || prog >= 1) return;
  const r = lerp(22, 168, easeOutExpo(prog)) * scale;
  const a = 1 - prog;
  ctx.save();
  ctx.strokeStyle = `rgba(255,252,235,${a * 0.92})`;
  ctx.lineWidth = Math.max(2, a * 11 * scale);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.globalAlpha = a * 0.92;
  ctx.lineWidth = Math.max(2, a * 6 * scale);
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2 + 0.14;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(ang) * r * 0.52, y + Math.sin(ang) * r * 0.52);
    ctx.lineTo(x + Math.cos(ang) * r * 1.28, y + Math.sin(ang) * r * 1.28);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawSmearArc(ctx, cx, cy, prog, scale, facing = 1, color = '#fde047') {
  if (prog <= 0 || prog >= 1) return;
  const a = Math.sin(prog * Math.PI) * 0.85;
  const r = 74 * scale;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(facing, 1);
  const startA = -0.85;
  const endA = lerp(-0.2, 0.72, easeOutCubic(prog));
  ctx.lineCap = 'round';
  ctx.strokeStyle = `rgba(255,252,240,${a})`;
  ctx.lineWidth = 22 * (1 - prog * 0.45) * scale;
  ctx.beginPath();
  ctx.arc(-r * 0.58, 0, r, startA, endA);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.globalAlpha = a * 0.9;
  ctx.lineWidth = 10 * (1 - prog * 0.5) * scale;
  ctx.beginPath();
  ctx.arc(-r * 0.58, 0, r, startA + 0.08, endA);
  ctx.stroke();
  ctx.restore();
}

export function drawSparkShower(ctx, x, y, prog, scale, dir = 1, color = '#fef08a', count = 10) {
  if (prog <= 0 || prog >= 1) return;
  const a = 1 - prog * prog;
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const spread = ((i / Math.max(1, count - 1)) - 0.5) * 1.75;
    const ang = (dir >= 0 ? 0 : Math.PI) + spread;
    const spd = 65 + (i % 4) * 34;
    const dist = easeOutExpo(prog) * spd * scale;
    const tail = Math.max(8, (26 - prog * 18) * scale);
    const sx = x + Math.cos(ang) * Math.max(0, dist - tail);
    const sy = y + Math.sin(ang) * Math.max(0, dist - tail);
    const ex = x + Math.cos(ang) * dist;
    const ey = y + Math.sin(ang) * dist;

    ctx.strokeStyle = `rgba(255,255,255,${a})`;
    ctx.lineWidth = Math.max(2, 6.2 * (1 - prog * 0.5) * scale);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    ctx.strokeStyle = color;
    ctx.globalAlpha = a;
    ctx.lineWidth = Math.max(1.2, 3.0 * (1 - prog * 0.45) * scale);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

export function drawGroundCrack(ctx, x, floorY, alpha, scale, seed = 1, width = 120) {
  if (alpha <= 0.01) return;
  let s = (Math.abs(Math.floor(seed * 977)) + 17) >>> 0;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  ctx.save();
  ctx.globalAlpha = clamp(alpha);
  ctx.translate(x, floorY + 2 * scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Shallow crater lip highlight
  ctx.strokeStyle = 'rgba(255,250,238,0.42)';
  ctx.lineWidth = Math.max(1.2, 2.4 * scale);
  ctx.beginPath();
  ctx.ellipse(0, 2 * scale, width * 0.38 * scale, 5.5 * scale, 0, Math.PI, Math.PI * 2);
  ctx.stroke();

  // Jagged ink fracture branches radiating along the ground plane
  ctx.strokeStyle = 'rgba(28,25,23,0.72)';
  ctx.lineWidth = Math.max(1.5, 2.6 * scale);
  const branches = 5;
  for (let b = 0; b < branches; b++) {
    const dir = b % 2 === 0 ? 1 : -1;
    const len = width * (0.35 + rand() * 0.55) * scale;
    const drop = (3 + rand() * 14) * scale;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    const segs = 3;
    let px = 0;
    let py = 0;
    for (let k = 1; k <= segs; k++) {
      const u = k / segs;
      px = dir * len * u;
      py = drop * u + (rand() - 0.5) * 8 * scale;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.restore();
}

export function drawImpactFrame(ctx, W, H, strength, color = '#1c1917') {
  if (strength <= 0.01) return;
  const cx = W * 0.5;
  const cy = H * 0.5;
  const maxR = Math.hypot(cx, cy);
  ctx.save();
  ctx.fillStyle = `rgba(255,252,240,${strength * 0.62})`;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = color;
  ctx.globalAlpha = strength * 0.45;
  const rays = 20;
  for (let i = 0; i < rays; i++) {
    const ang = (i / rays) * Math.PI * 2 + 0.07;
    const r0 = maxR * (0.28 + (i % 3) * 0.08);
    ctx.lineWidth = i % 2 === 0 ? 5 : 2.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
    ctx.lineTo(cx + Math.cos(ang) * maxR, cy + Math.sin(ang) * maxR);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawSpeedLines(ctx, x, y, dir, prog, scale, count = 5) {
  if (prog <= 0 || prog >= 1) return;
  const a = Math.sin(prog * Math.PI) * 0.55;
  ctx.save();
  ctx.strokeStyle = `rgba(255,252,240,${a})`;
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const yy = y - (40 + i * 28) * scale;
    const len = (55 + (i % 3) * 34) * scale;
    const xx = x - dir * (28 + (i % 2) * 26) * scale;
    ctx.lineWidth = Math.max(1.5, (3.2 - (i % 2)) * scale);
    ctx.beginPath();
    ctx.moveTo(xx, yy);
    ctx.lineTo(xx - dir * len, yy);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawDustBurst(ctx, x, y, prog, scale, count = 6) {
  if (prog <= 0 || prog >= 1) return;
  const a = (1 - prog) * 0.62;
  ctx.save();
  ctx.fillStyle = `rgba(246,236,214,${a})`;
  for (let i = 0; i < count; i++) {
    const dir = (i % 2 === 0 ? -1 : 1) * (0.4 + (i / count) * 0.85);
    const px = x + dir * easeOutExpo(prog) * 76 * scale;
    const py = y - Math.sin(prog * Math.PI) * (10 + (i % 3) * 14) * scale;
    const rad = (8 + (i % 3) * 5) * (0.65 + prog * 0.72) * scale;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawComicPopup(ctx, text, x, y, prog, scale, opts = {}) {
  if (!text || prog <= 0 || prog >= 1) return;
  const pop = prog < 0.2 ? Math.max(0.28, 0.45 + 0.55 * overshoot(prog / 0.2)) : 1 + (prog - 0.2) * 0.08;
  const alpha = prog > 0.7 ? 1 - (prog - 0.7) / 0.3 : 1;
  const size = Math.round((opts.size ?? 58) * scale);
  const angle = opts.angle ?? -0.14;
  ctx.save();
  ctx.globalAlpha = clamp(alpha);
  ctx.translate(x, y - prog * 24 * scale);
  ctx.rotate(angle);
  ctx.scale(pop, pop);
  ctx.font = `bold ${size}px "Comic Sans MS", cursive, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#fffefc';
  ctx.lineWidth = Math.max(6, size * 0.24);
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = opts.color ?? '#f59e0b';
  ctx.fillText(text, 0, 0);
  ctx.strokeStyle = '#1c1917';
  ctx.lineWidth = Math.max(1.5, size * 0.045);
  ctx.strokeText(text, 0, 0);
  ctx.restore();
}

