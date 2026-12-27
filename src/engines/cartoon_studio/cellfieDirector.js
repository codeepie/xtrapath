import { BVH_CLIPS, drawBvhStickman } from './bvhStickmanBank.js?v=9';
import {
  ACTIONS,
  CLIP_META,
  EASING,
  STRIKE_MOVES,
  TIMING_PRESETS,
  clamp,
  evalEase,
  evalImpactSquash,
  evalMicroActions,
  lerp,
  quantizeTime,
  resolveAction,
} from './cellfie/motion.js?v=2';
import { CAMERA_PRESETS, applyCameraTransform, evalCamera } from './cellfie/camera.js?v=1';
import {
  drawComicPopup,
  drawDustBurst,
  drawGroundCrack,
  drawImpactFrame,
  drawShockwave,
  drawSmearArc,
  drawSparkShower,
  drawSpeedLines,
} from './cellfie/fx.js?v=1';

export {
  ACTIONS,
  CAMERA_PRESETS,
  CLIP_META,
  EASING,
  STRIKE_MOVES,
  TIMING_PRESETS,
  applyCameraTransform,
  drawComicPopup,
  drawDustBurst,
  drawGroundCrack,
  drawImpactFrame,
  drawShockwave,
  drawSmearArc,
  drawSparkShower,
  drawSpeedLines,
  evalCamera,
  evalEase,
  evalMicroActions,
  quantizeTime,
  resolveAction,
};

const smooth = EASING.smooth;
const easeOutExpo = EASING.easeOutExpo;
const easeOutCubic = EASING.easeOutCubic;
const overshoot = EASING.overshoot;

export const PAPER_THEMES = {
  classic: ['#d8d0c3', '#c1b7a7', '#9c9283', '#7a7165'],
  sunset: ['#f3dec1', '#d5bfa0', '#aa967d', '#7c6b58'],
  slate: ['#d8e0e6', '#b7c3cd', '#8c9aa6', '#677480'],
  mint: ['#dde8df', '#bccdc0', '#91a596', '#6d7f72'],
};

export const ACTOR_THEMES = {
  heroGold: { topColor: '#fde047', midColor: '#fbbf24', botColor: '#f59e0b' },
  ember: { topColor: '#fb923c', midColor: '#f97316', botColor: '#c2410c' },
  cobalt: { topColor: '#60a5fa', midColor: '#2563eb', botColor: '#1e3a8a' },
  mint: { topColor: '#34d399', midColor: '#10b981', botColor: '#047857' },
  goonSlate: { topColor: '#64748b', midColor: '#334155', botColor: '#1e293b' },
  goonInk: { topColor: '#475569', midColor: '#1e293b', botColor: '#0f172a' },
};

function resolveClipName(name) {
  if (STRIKE_MOVES[name]) return STRIKE_MOVES[name].clip;
  if (ACTIONS[name]) return ACTIONS[name].clip;
  return name;
}

export function sampleBvhJoint(clipName, clipT, jointName, opts = {}) {
  const realName = resolveClipName(clipName);
  const clip = BVH_CLIPS[realName] || BVH_CLIPS.walk;
  const frames = clip.frames;
  const idx = clip.keys.indexOf(jointName);
  if (idx < 0 || !frames.length) return { x: opts.x || 0, y: opts.y || 0 };
  const raw = clipT * clip.fps;
  const max = frames.length - 1;
  const looped = opts.loop === false ? clamp(raw, 0, max) : ((raw % frames.length) + frames.length) % frames.length;
  const i0 = Math.floor(looped);
  const i1 = opts.loop === false ? Math.min(max, i0 + 1) : (i0 + 1) % frames.length;
  const f = looped - i0;
  const jx = lerp(frames[i0][idx * 2], frames[i1][idx * 2], f);
  const jy = lerp(frames[i0][idx * 2 + 1], frames[i1][idx * 2 + 1], f);
  const scale = opts.scale ?? 1;
  const facing = opts.facing ?? 1;
  return {
    x: (opts.x ?? 0) + jx * scale * facing,
    y: (opts.y ?? 0) + jy * scale,
  };
}

export function createPaperCanvas(w, h, themeName = 'sunset') {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  const pctx = c.getContext('2d');
  const stops = PAPER_THEMES[themeName] || PAPER_THEMES.sunset;
  const g = pctx.createRadialGradient(w * 0.5, h * 0.44, w * 0.05, w * 0.5, h * 0.5, w * 0.78);
  g.addColorStop(0, stops[0]);
  g.addColorStop(0.45, stops[1]);
  g.addColorStop(0.82, stops[2]);
  g.addColorStop(1, stops[3]);
  pctx.fillStyle = g;
  pctx.fillRect(0, 0, w, h);

  let seed = 108;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 4200; i++) {
    pctx.fillStyle = i % 2 === 0 ? 'rgba(255,250,235,0.045)' : 'rgba(28,25,23,0.04)';
    pctx.fillRect(rand() * w, rand() * h, 2, 2);
  }
  pctx.strokeStyle = 'rgba(28,25,23,0.055)';
  pctx.lineWidth = Math.max(1, w / 960);
  for (let i = 0; i < 14; i++) {
    pctx.beginPath();
    pctx.moveTo(rand() * w, rand() * h);
    pctx.lineTo(rand() * w, rand() * h);
    pctx.stroke();
  }
  return c;
}

export function playSfxTimeline(beats, extra = []) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    const ac = new AC();
    if (ac.state === 'suspended') ac.resume().catch(() => { });
    const t0 = ac.currentTime;
    const tone = (start, dur, f0, f1, type = 'sine', vol = 0.16) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t0 + start);
      o.frequency.exponentialRampToValueAtTime(Math.max(22, f1), t0 + start + dur);
      g.gain.setValueAtTime(0.001, t0 + start);
      g.gain.linearRampToValueAtTime(vol, t0 + start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + start + dur);
      o.connect(g).connect(ac.destination);
      o.start(t0 + start);
      o.stop(t0 + start + dur + 0.03);
    };
    const noiseHit = (start, dur, vol = 0.18) => {
      const len = Math.max(1, Math.floor(ac.sampleRate * dur));
      const buf = ac.createBuffer(1, len, ac.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.25));
      const src = ac.createBufferSource();
      src.buffer = buf;
      const g = ac.createGain();
      g.gain.setValueAtTime(vol, t0 + start);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + start + dur);
      src.connect(g).connect(ac.destination);
      src.start(t0 + start);
    };
    const trigger = (name, at) => {
      if (name === 'dhol') tone(at, 0.26, 125, 46, 'triangle', 0.2);
      else if (name === 'stomp') tone(at, 0.22, 155, 48, 'sawtooth', 0.12);
      else if (name === 'glint') tone(at, 0.36, 2093, 2860, 'sine', 0.09);
      else if (name === 'boom') {
        noiseHit(at, 0.16, 0.22);
        tone(at, 0.3, 220, 34, 'square', 0.2);
        tone(at + 0.14, 0.42, 690, 130, 'sine', 0.08);
      } else if (name === 'kick') {
        noiseHit(at, 0.18, 0.25);
        tone(at, 0.32, 195, 30, 'sawtooth', 0.22);
        tone(at + 0.16, 0.46, 740, 125, 'sine', 0.09);
      } else if (name === 'hit') {
        noiseHit(at, 0.11, 0.18);
        tone(at, 0.16, 240, 52, 'square', 0.16);
      } else if (name === 'whoosh') {
        noiseHit(at, 0.18, 0.07);
        tone(at, 0.2, 540, 120, 'triangle', 0.08);
      } else if (name === 'pop') tone(at, 0.14, 380, 620, 'sine', 0.12);
    };
    for (const b of beats) {
      if (b.sfx) trigger(b.sfx, b.at);
    }
    for (const s of extra) trigger(s.sfx, s.at);
    return ac;
  } catch {
    return null;
  }
}

export function drawMathProp(ctx, text, x, y, scale, opts = {}) {
  const size = Math.round((opts.size ?? 86) * scale);
  const alpha = opts.alpha ?? 1;
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = clamp(alpha);
  ctx.translate(x, y);
  const s = opts.pop ?? 1;
  ctx.scale(s, s);
  ctx.font = `bold ${size}px "Comic Sans MS", cursive, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = opts.outlineColor ?? '#fffefc';
  ctx.lineWidth = Math.max(6, size * 0.2);
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = opts.fillColor ?? '#1c1917';
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

export function drawScarfTrail(ctx, neckX, neckY, realT, scale, opts = {}) {
  const dir = opts.facing ?? 1;
  const wind = opts.wind ?? 1.2;
  const len = (opts.length ?? 116) * (0.9 + wind * 0.22) * scale;
  const color = opts.color ?? '#dc2626';
  const segs = 10;
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const wave = Math.sin(realT * 8.2 - u * 5.2) * (5 + u * 18) * wind * scale;
    const droop = u * u * 18 * scale;
    pts.push({ x: neckX - dir * u * len, y: neckY + wave + droop });
  }
  const trace = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) * 0.5, (pts[i].y + pts[i + 1].y) * 0.5);
    }
    ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
  };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#fffefc';
  ctx.lineWidth = 15.5 * scale;
  trace();
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 9.5 * scale;
  trace();
  ctx.stroke();
  ctx.restore();
}

export function drawAviators(ctx, headX, headY, scale, glintAmt = 0, facing = 1) {
  ctx.save();
  ctx.translate(headX + 4 * facing * scale, headY - 2 * scale);
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = Math.max(1.2, 2.0 * scale);
  ctx.beginPath();
  ctx.roundRect(-14 * scale, -6 * scale, 13 * scale, 10 * scale, 3 * scale);
  ctx.roundRect(2 * scale, -6 * scale, 13 * scale, 10 * scale, 3 * scale);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = Math.max(1.2, 2.0 * scale);
  ctx.beginPath();
  ctx.moveTo(-1 * scale, -2 * scale);
  ctx.lineTo(2 * scale, -2 * scale);
  ctx.stroke();
  if (glintAmt > 0.01) {
    ctx.save();
    ctx.translate(10 * scale, -4 * scale);
    ctx.scale(glintAmt, glintAmt);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? 18 * scale : 4 * scale;
      const a = (i / 8) * Math.PI * 2;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

export function drawLetterbox(ctx, w, h, progress, watermark = 'made by @xtrapath') {
  const barH = Math.round(lerp(0, h * 0.11, smooth(progress)));
  ctx.fillStyle = '#141210';
  ctx.fillRect(0, 0, w, barH);
  ctx.fillRect(0, h - barH, w, barH);
  if (watermark) {
    ctx.save();
    const fs = Math.round(18 * Math.min(w / 1280, h / 720));
    ctx.font = `bold ${fs}px "Comic Sans MS", cursive, sans-serif`;
    ctx.fillStyle = 'rgba(243,222,193,0.72)';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(watermark, w - 28, h - Math.max(20, barH * 0.5));
    ctx.restore();
  }
}

export function createCellfieStage(canvas, config) {
  const ctx = canvas.getContext('2d');
  const duration = config.duration ?? 15;
  const paperTheme = config.paper ?? 'sunset';
  const floorRatio = config.floorRatio ?? 0.77;
  const beats = (config.beats ?? []).slice().sort((a, b) => a.at - b.at);
  const hits = beats.filter(b => b.type === 'hit' && (b.hitstop ?? 0) > 0);

  // Convert real-time beat triggers to world-time so cumulative hitstops stay synced.
  let cumPause = 0;
  let hitIdx = 0;
  for (const b of beats) {
    while (hitIdx < hits.length && hits[hitIdx].at < b.at) {
      cumPause += hits[hitIdx].hitstop;
      hitIdx++;
    }
    b._worldAt = b.at - cumPause;
  }

  const petalsCfg = config.petals === false ? null : { count: 34, accent: 'rgba(220,38,38,0.42)', ...(config.petals || {}) };
  const petals = petalsCfg
    ? Array.from({ length: petalsCfg.count }, (_, i) => ({
      x: (i * 197.3) % 1280,
      y: ((i * 93.7) % 540) + 90,
      r: 1.8 + (i % 4) * 1.1,
      sp: 55 + (i % 6) * 28,
      col: i % 5 === 0 ? petalsCfg.accent : 'rgba(255,245,215,0.52)',
    }))
    : [];

  let paper = null;
  const resize = () => {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(window.innerWidth * dpr));
    canvas.height = Math.max(1, Math.round(window.innerHeight * dpr));
    paper = createPaperCanvas(canvas.width, canvas.height, paperTheme);
  };
  resize();
  window.addEventListener('resize', resize);

  const mapHitstop = realT => {
    let out = realT;
    let flash = 0;
    for (const h of hits) {
      const hs = h.at;
      const hd = h.hitstop;
      if (out >= hs && out < hs + hd) return { t: hs, frozen: true, flash: 1 - (out - hs) / hd, activeHit: h };
      if (out >= hs + hd) out -= hd;
    }
    return { t: out, frozen: false, flash, activeHit: null };
  };

  const evalActor = (id, def, t, W, H, floorY, S) => {
    if (def.showAt != null && t < def.showAt) return null;
    if (def.hideAt != null && t >= def.hideAt) return null;

    let x = (def.startX ?? 0.5) * W;
    let y = floorY;
    let facing = def.facing ?? 1;
    const initAct = resolveAction(def.action);
    let clip = def.clip ?? initAct?.clip ?? 'walk';
    let clipBaseT = def.clipTime ?? initAct?.start ?? (CLIP_META[clip]?.windowStart ?? 0);
    let clipSpeed = def.clipSpeed ?? initAct?.speed ?? (CLIP_META[clip]?.speed ?? 0.55);
    let clipStart = 0;
    let clipLoop = def.loop ?? initAct?.loop ?? true;
    let timingMode = def.timing ?? initAct?.timing ?? 'ones';
    let activeMicro = [...(def.micro ?? []), ...(initAct?.micro ?? [])];
    let actionLocalStart = 0;
    let prevClip = null;
    let prevClipT = 0;
    let rot = 0;
    let wind = def.scarf?.wind ?? 1.25;
    let sx = 1;
    let sy = 1;
    let dashDir = 0;
    let launchStart = -1;
    let launchCfg = null;
    let hitRecoilDt = -1;

    for (const b of beats) {
      const ba = b._worldAt;

      // Auto-drive strike move so its exact peak lands cleanly at beat.at.
      if (b.actor === id && b.move && STRIKE_MOVES[b.move]) {
        const mv = STRIKE_MOVES[b.move];
        const lead = (mv.peak - mv.start) / (b.speed ?? mv.speed);
        const holdEnd = ba + (mv.end - mv.peak) / (b.speed ?? mv.speed);
        const startAt = ba - lead;
        if (t >= startAt && t < holdEnd + 0.01) {
          prevClip = clip;
          prevClipT = clipBaseT + (t - clipStart) * clipSpeed;
          clip = mv.clip;
          clipBaseT = mv.start;
          clipSpeed = b.speed ?? mv.speed;
          clipStart = startAt;
          clipLoop = false;
          timingMode = b.timing ?? 'ones';
          activeMicro = b.micro ?? [];
          actionLocalStart = startAt;
        }
        if (t >= startAt && b.toX != null) {
          const d = Math.max(0.12, lead);
          x = lerp(x, b.toX * W, easeOutCubic((t - startAt) / d));
        }
        continue;
      }

      if (b.actor === id && (b.type === 'move' || b.type === 'pose' || b.type === 'hit' || b.type === 'action' || !b.type)) {
        if (t < ba) continue;
        if (b.facing != null) facing = b.facing;
        if (b.wind != null) wind = b.wind;
        const act = resolveAction(b.action);
        const nextClip = b.clip ?? act?.clip;
        if (nextClip && (nextClip !== clip || act)) {
          prevClip = clip;
          prevClipT = clipBaseT + (t - clipStart) * clipSpeed;
          clip = nextClip;
          clipBaseT = b.clipTime ?? act?.start ?? (CLIP_META[clip]?.windowStart ?? 0);
          clipSpeed = b.speed ?? act?.speed ?? (CLIP_META[clip]?.speed ?? 1.0);
          clipStart = ba;
          clipLoop = b.loop ?? act?.loop ?? true;
          timingMode = b.timing ?? act?.timing ?? 'ones';
          actionLocalStart = ba;
          activeMicro = [...(act?.micro ?? []), ...(b.micro ?? [])];
        } else {
          if (b.clipTime != null || b.speed != null) {
            if (b.clipTime != null) clipBaseT = b.clipTime;
            if (b.speed != null) clipSpeed = b.speed;
            clipStart = ba;
            if (b.loop != null) clipLoop = b.loop;
          }
          if (b.micro != null) {
            activeMicro = Array.isArray(b.micro) ? b.micro : [b.micro];
            actionLocalStart = ba;
          }
          if (b.timing != null) timingMode = b.timing;
        }
        if (b.toX != null) {
          const d = b.dur ?? 0.6;
          const u = d <= 0 ? 1 : b.ease ? evalEase(b.ease, (t - ba) / d) : smooth((t - ba) / d);
          const nextX = b.toX * W;
          if (t < ba + d && Math.abs(nextX - x) > 35 * S && (clip === 'dash' || b.speedLines || act?.speedLines)) {
            dashDir = Math.sign(nextX - x);
          }
          x = lerp(x, nextX, u);
        }
        if (launchCfg && b.recover) {
          launchCfg = null;
          launchStart = -1;
          rot = 0;
          y = floorY;
        }
      }

      if (b.target === id && b.type === 'hit' && t >= ba) {
        if (b.launch) {
          launchStart = ba;
          launchCfg = b.launch;
        }
        hitRecoilDt = t - ba;
      }
    }

    const rawClipT = clipBaseT + (t - clipStart) * clipSpeed;
    const clipT = quantizeTime(rawClipT, timingMode, 24);
    const blendDur = clipLoop ? 0.22 : 0.12;
    const blendTo =
      prevClip && t - clipStart < blendDur
        ? { clip: prevClip, t: prevClipT, weight: 1 - smooth((t - clipStart) / blendDur) }
        : null;

    if (launchCfg && launchStart >= 0) {
      const fly = Math.max(0, t - launchStart);
      const vx = launchCfg.vx ?? 660;
      const vy = launchCfg.vy ?? -390;
      const g = launchCfg.g ?? 980;
      const bounce = launchCfg.bounce ?? 0.42;
      const drag = launchCfg.drag ?? 0;

      // Ground bounce simulation so knocked-back fighters skip across the floor.
      let py = 0;
      let pvy = vy;
      let px = 0;
      let pvx = vx;
      const dt = 1 / 60;
      let rem = Math.min(fly, 2.5);
      while (rem > 0) {
        const step = Math.min(dt, rem);
        px += pvx * step;
        py += pvy * step;
        pvy += g * step;
        if (py > 0 && pvy > 0) {
          py = 0;
          pvy = -pvy * bounce;
          pvx *= 0.68;
          if (Math.abs(pvy) < 45) pvy = 0;
        } else if (py >= 0 && drag > 0) {
          pvx *= Math.max(0, 1 - drag * step);
        }
        rem -= step;
      }
      x += px * S;
      y = floorY + py * S;
      rot = fly < 0.85 ? fly * (launchCfg.spin ?? 8.0) : Math.round((0.85 * (launchCfg.spin ?? 8.0)) / (Math.PI * 2)) * (Math.PI * 2) + (Math.sign(launchCfg.spin ?? 1) * Math.PI * 0.5);
      clip = 'avm_react';
      clipLoop = false;
      activeMicro = [];
    }

    const microT = quantizeTime(t, timingMode, 24);
    const micro = evalMicroActions(activeMicro, microT, t - actionLocalStart, S * (def.scale ?? 1), facing, def);
    x += micro.dx;
    y += micro.dy;
    rot += micro.rot;
    sx *= micro.sx;
    sy *= micro.sy;

    if (hitRecoilDt >= 0) {
      const sq = evalImpactSquash(hitRecoilDt, 0.2, 0.82, 1.15);
      sx *= sq.sx;
      sy *= sq.sy;
    }

    return { id, def, x, y, facing, clip, clipT, clipLoop, rot, blendTo, wind, sx, sy, dashDir, ikHands: micro.ikHands };
  };

  const getStrikeTip = (b, W, H, floorY, S) => {
    const mv = b.move ? STRIKE_MOVES[b.move] : null;
    if (mv && b.actor && config.actors?.[b.actor]) {
      const def = config.actors[b.actor];
      const st = evalActor(b.actor, def, b._worldAt, W, H, floorY, S);
      if (st) {
        return sampleBvhJoint(mv.clip, mv.peak, mv.joint, {
          x: st.x,
          y: st.y,
          scale: S * (def.scale ?? 1),
          facing: st.facing,
          loop: false,
        });
      }
    }
    if (b.fxX != null || b.fxY != null) {
      return { x: (b.fxX ?? 0.52) * W, y: (b.fxY ?? 0.58) * H };
    }
    if (b.target && config.actors?.[b.target]) {
      const tgt = evalActor(b.target, config.actors[b.target], b._worldAt, W, H, floorY, S);
      if (tgt) return { x: tgt.x, y: floorY - 115 * S };
    }
    return { x: W * 0.52, y: floorY - 115 * S };
  };

  const renderAt = realT => {
    const hs = mapHitstop(realT);
    const t = hs.t;
    const W = canvas.width;
    const H = canvas.height;
    const S = Math.min(W / 1280, H / 720) * (config.scale ?? 1.18);
    const floorY = H * floorRatio;

    const states = {};
    for (const [id, def] of Object.entries(config.actors || {})) {
      const st = evalActor(id, def, t, W, H, floorY, S);
      if (st) states[id] = st;
    }

    const cam = evalCamera(config.camera, realT, states, W, H, floorY, S, {
      introZoom: config.introZoom,
      handheld: config.handheld,
      hits,
    });

    if (paper) ctx.drawImage(paper, 0, 0, W, H);

    ctx.save();
    applyCameraTransform(ctx, W, H, cam);

    if (config.sun !== false) {
      const sun = { x: 0.34, y: 0.44, radius: 240, ...(config.sun || {}) };
      const sg = ctx.createRadialGradient(W * sun.x, H * sun.y, 10, W * sun.x, H * sun.y, sun.radius * S);
      sg.addColorStop(0, sun.color ?? 'rgba(255,244,200,0.6)');
      sg.addColorStop(0.45, sun.glow ?? 'rgba(251,146,60,0.2)');
      sg.addColorStop(1, 'rgba(251,146,60,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(0, 0, W, H);
    }

    ctx.fillStyle = 'rgba(28,25,23,0.10)';
    ctx.fillRect(0, floorY + 2 * S, W, H - floorY);
    ctx.strokeStyle = 'rgba(28,25,23,0.26)';
    ctx.lineWidth = Math.max(1.5, 2.0 * S);
    ctx.beginPath();
    ctx.moveTo(0, floorY + 2 * S);
    ctx.lineTo(W, floorY + 2 * S);
    ctx.stroke();

    // Persisting cracks from heavy impacts remain visible on the floor.
    for (const b of beats) {
      if (b.type === 'hit' && (b.crack || (b.hitstop ?? 0) >= 0.11) && realT >= b.at) {
        const tip = getStrikeTip(b, W, H, floorY, S);
        const fade = b.crackFade ? clamp(1 - (realT - b.at) / b.crackFade) : 0.9;
        drawGroundCrack(ctx, tip.x, floorY, fade, S, b.at * 13.7, b.crackWidth ?? 130);
      }
    }

    for (const p of petals) {
      const px = ((((p.x - realT * p.sp * 1.4) % 1280) + 1280) % 1280) * (W / 1280);
      const py = p.y * (H / 720) + Math.sin(realT * 2.5 + p.x) * 10 * S;
      ctx.fillStyle = p.col;
      ctx.beginPath();
      ctx.ellipse(px, py, p.r * 1.8 * S, p.r * 0.9 * S, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Contact shadows keep fighters visually anchored to the paper floor.
    for (const st of Object.values(states)) {
      const lift = Math.max(0, (floorY - st.y) / (180 * S));
      const rx = lerp(34, 14, clamp(lift)) * S * (st.def.scale ?? 1);
      const alpha = lerp(0.2, 0.05, clamp(lift));
      ctx.fillStyle = `rgba(28,25,23,${alpha})`;
      ctx.beginPath();
      ctx.ellipse(st.x, floorY + 3 * S, rx, 6.5 * S, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Speed lines & impact shockwaves anchored at the real strike contact point.
    for (const st of Object.values(states)) {
      if (st.dashDir) drawSpeedLines(ctx, st.x, st.y, st.dashDir, 0.5, S, 5);
    }

    for (const b of beats) {
      if (b.type === 'hit') {
        const dt = realT - b.at;
        if (dt >= -0.13 && dt < 0.16) {
          const tip = getStrikeTip(b, W, H, floorY, S);
          const actorFacing = config.actors?.[b.actor]?.facing ?? 1;
          drawSmearArc(ctx, tip.x, tip.y, (dt + 0.13) / 0.29, S, actorFacing, b.fxColor ?? '#fde047');
        }
        if (dt >= 0) {
          const fxDur = b.fxDur ?? 0.58;
          const prog = dt / fxDur;
          if (prog > 0 && prog < 1) {
            const tip = getStrikeTip(b, W, H, floorY, S);
            const actorFacing = config.actors?.[b.actor]?.facing ?? 1;
            drawShockwave(ctx, tip.x, tip.y, prog, S, b.fxColor ?? '#f59e0b');
            drawDustBurst(ctx, tip.x, floorY, prog, S, 7);
            if (b.sparks !== false) {
              drawSparkShower(ctx, tip.x, tip.y, Math.min(1, dt / 0.42), S, actorFacing, b.sparkColor ?? '#fef08a', b.sparkCount ?? 10);
            }
          }
        }
      }
      if (b.type === 'math' && realT >= b.at && realT < b.at + (b.dur ?? 2.4)) {
        const lt = realT - b.at;
        const d = b.dur ?? 2.4;
        const fade = lt < 0.2 ? lt / 0.2 : lt > d - 0.3 ? (d - lt) / 0.3 : 1;
        const pop = lt < 0.3 ? Math.max(0.25, 0.6 + 0.4 * overshoot(lt / 0.3)) : 1;
        drawMathProp(ctx, b.text, (b.x ?? 0.5) * W, (b.y ?? 0.36) * H, S, {
          size: b.size ?? 84,
          alpha: fade,
          pop,
          fillColor: b.color ?? '#1c1917',
        });
      }
    }

    const ids = Object.keys(states).sort((a, b) => (states[a].def.layer ?? 0) - (states[b].def.layer ?? 0));
    for (const id of ids) {
      const st = states[id];
      const def = st.def;
      const theme = typeof def.theme === 'string' ? ACTOR_THEMES[def.theme] || ACTOR_THEMES.heroGold : def.theme || ACTOR_THEMES.heroGold;
      const sc = S * (def.scale ?? 1);
      const hr = def.headRadius ?? 21.5;

      // Subtle motion afterimages behind fast-dashing fighters.
      if (st.dashDir) {
        for (let g = 2; g >= 1; g--) {
          const gt = t - g * 0.048;
          const gs = evalActor(id, def, gt, W, H, floorY, S);
          if (!gs) continue;
          ctx.save();
          ctx.globalAlpha = g === 1 ? 0.28 : 0.14;
          ctx.translate(gs.x, gs.y);
          drawBvhStickman(ctx, gs.clip, gs.clipT, {
            x: 0,
            y: 0,
            scale: sc,
            facing: gs.facing,
            style: 'cellfie',
            topColor: theme.topColor,
            midColor: theme.midColor,
            botColor: theme.botColor,
            outlineColor: 'rgba(255,254,252,0.55)',
            lineWidth: def.lineWidth ?? 10.5,
            outlineWidth: def.outlineWidth ?? 10.0,
            headRadius: hr,
            loop: gs.clipLoop,
          });
          ctx.restore();
        }
      }

      ctx.save();
      ctx.translate(st.x, st.y);
      if (st.rot) {
        const pivotY = -88 * sc;
        ctx.translate(0, pivotY);
        ctx.rotate(st.rot);
        ctx.translate(0, -pivotY);
      }
      if (st.sx !== 1 || st.sy !== 1) ctx.scale(st.sx, st.sy);

      if (def.scarf) {
        const neck = sampleBvhJoint(st.clip, st.clipT, 'neck', { x: 0, y: 0, scale: sc, facing: st.facing, loop: st.clipLoop });
        drawScarfTrail(ctx, neck.x, neck.y, realT, sc, {
          facing: st.facing,
          wind: st.wind,
          color: def.scarf.color ?? '#dc2626',
          length: def.scarf.length ?? 116,
        });
      }

      const joints = drawBvhStickman(ctx, st.clip, st.clipT, {
        x: 0,
        y: 0,
        scale: sc,
        facing: st.facing,
        style: 'cellfie',
        topColor: theme.topColor,
        midColor: theme.midColor,
        botColor: theme.botColor,
        lineWidth: def.lineWidth ?? 10.5,
        outlineWidth: def.outlineWidth ?? 10.0,
        headRadius: hr,
        blendTo: st.blendTo,
        loop: st.clipLoop,
        ikHands: def.ikHands || st.ikHands || null,
      });

      if (def.shades) {
        let glint = 0;
        for (const b of beats) {
          if (b.type === 'glint' && b.actor === id) {
            const gd = b.dur ?? 0.65;
            if (realT >= b.at && realT <= b.at + gd) {
              glint = Math.max(glint, Math.sin(((realT - b.at) / gd) * Math.PI));
            }
          }
        }
        drawAviators(ctx, joints.head.x, joints.head.y, sc, glint, st.facing);
      }

      ctx.restore();
    }

    for (const b of beats) {
      if (b.type === 'hit' && b.text && realT >= b.at) {
        const pd = b.textDur ?? 0.85;
        const prog = (realT - b.at) / pd;
        if (prog > 0 && prog < 1) {
          const tip = getStrikeTip(b, W, H, floorY, S);
          // Keep impact labels safely above both fighters' heads even on low body kicks.
          const popupY = Math.min(tip.y - 72 * S, floorY - 210 * S);
          drawComicPopup(ctx, b.text, tip.x + 12 * S, popupY, prog, S, {
            color: b.textColor ?? b.fxColor ?? '#f59e0b',
            size: b.textSize ?? 60,
          });
        }
      }
    }

    ctx.restore();

    if (hs.flash > 0.22) {
      const heavy = hs.activeHit && ((hs.activeHit.hitstop ?? 0) >= 0.11 || hs.activeHit.impactFrame);
      if (heavy && hs.flash > 0.52) {
        drawImpactFrame(ctx, W, H, (hs.flash - 0.52) / 0.48, hs.activeHit.fxColor ?? '#1c1917');
      } else {
        ctx.save();
        ctx.fillStyle = `rgba(255,250,235,${(hs.flash - 0.22) * 0.42})`;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
    }

    const hasLetterbox = config.letterbox === true;
    const wm = config.watermark === false ? '' : config.watermark ?? 'made by @xtrapath';
    // Vertically center bottom-band branding/labels between the ground line and bottom edge.
    const bandMidY = Math.round((floorY + H) * 0.5);
    if (hasLetterbox) {
      drawLetterbox(ctx, W, H, realT / 0.65, wm);
    } else if (wm) {
      ctx.save();
      const fs = Math.round(19 * Math.min(W / 1280, H / 720));
      ctx.font = `bold ${fs}px "Comic Sans MS", cursive, sans-serif`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(255,252,240,0.72)';
      ctx.lineWidth = Math.max(3.5, fs * 0.22);
      ctx.strokeText(wm, W - 32, bandMidY);
      ctx.fillStyle = 'rgba(28,25,23,0.68)';
      ctx.fillText(wm, W - 32, bandMidY);
      ctx.restore();
    }

    // Optional left-side label (for motion showcase/QA).
    if (config.showLabels) {
      let activeLabel = '';
      for (const b of beats) {
        if (b.label && realT >= b.at) activeLabel = b.label;
      }
      if (activeLabel) {
        const barH = hasLetterbox ? Math.round(lerp(0, H * 0.11, smooth(realT / 0.65))) : 0;
        ctx.save();
        const fs = Math.round(20 * Math.min(W / 1280, H / 720));
        ctx.font = `bold ${fs}px "Comic Sans MS", cursive, sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        const ly = hasLetterbox ? H - Math.max(20, barH * 0.5) : bandMidY;
        if (!hasLetterbox) {
          ctx.lineJoin = 'round';
          ctx.strokeStyle = 'rgba(28,25,23,0.75)';
          ctx.lineWidth = Math.max(4, fs * 0.24);
          ctx.strokeText(activeLabel, 32, ly);
        }
        ctx.fillStyle = '#fde047';
        ctx.fillText(activeLabel, 32, ly);
        ctx.restore();
      }
    }
  };

  const play = onDone => {
    playSfxTimeline(beats, config.sfx ?? []);
    const startMs = performance.now();
    let done = false;
    window.__sceneReady = true;
    const tick = now => {
      const realT = Math.max(0, (now - startMs) / 1000);
      renderAt(realT);
      if (realT >= duration) {
        if (!done) {
          done = true;
          if (onDone) onDone();
          else window.Studio?.nextScene();
        }
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  return { renderAt, play, duration };
}
