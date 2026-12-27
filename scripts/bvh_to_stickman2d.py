#!/usr/bin/env python3
"""
bvh_to_stickman2d.py — Convert BVH motion-capture clips into a lightweight,
razor-sharp 2D Alan-Becker-style stickman motion bank (bvhStickmanBank.js).

Uses exact 3D forward kinematics (respecting each joint's channel order),
auto-detects the side-view facing axis per clip, resamples to 24 fps,
normalizes figure height, and grounds the lowest foot at y = 0.
"""
import json
import math
import os
import numpy as np

ASSETS_DIR = "src/engines/cartoon_studio/assets"
OUT_JS = "src/engines/cartoon_studio/bvhStickmanBank.js"
TARGET_FPS = 24
TARGET_HEIGHT = 180.0

JOINT_ALIASES = {
    "hips": ["Hips"],
    "spine": ["Spine1", "Chest", "Spine"],
    "neck": ["Neck1", "Neck"],
    "head": ["Head"],
    "ls": ["LeftArm", "UpperArm_L", "LeftShoulder"],
    "le": ["LeftForeArm", "LowerArm_L"],
    "lh": ["LeftHand", "Hand_L"],
    "rs": ["RightArm", "UpperArm_R", "RightShoulder"],
    "re": ["RightForeArm", "LowerArm_R"],
    "rh": ["RightHand", "Hand_R"],
    "lp": ["LeftUpLeg", "UpperLeg_L"],
    "lk": ["LeftLeg", "LowerLeg_L"],
    "lf": ["LeftFoot", "Foot_L"],
    "rp": ["RightUpLeg", "UpperLeg_R"],
    "rk": ["RightLeg", "LowerLeg_R"],
    "rf": ["RightFoot", "Foot_R"],
}

CANON_KEYS = [
    "hips", "spine", "neck", "head",
    "ls", "le", "lh", "rs", "re", "rh",
    "lp", "lk", "lf", "rp", "rk", "rf",
]


def rot_axis(axis: str, deg: float) -> np.ndarray:
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    if axis == "X":
        return np.array([[1, 0, 0], [0, c, -s], [0, s, c]], dtype=np.float64)
    if axis == "Y":
        return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]], dtype=np.float64)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]], dtype=np.float64)


def parse_bvh(path: str):
    lines = [l.strip() for l in open(path, "r", encoding="utf-8", errors="ignore").read().splitlines() if l.strip()]
    joints = []
    stack = []
    i = 0
    while i < len(lines):
        toks = lines[i].split()
        cmd = toks[0]
        if cmd in ("ROOT", "JOINT"):
            j = {
                "name": toks[1],
                "parent": stack[-1] if stack else -1,
                "offset": np.zeros(3, dtype=np.float64),
                "channels": [],
                "ch_start": 0,
                "end_site": False,
            }
            idx = len(joints)
            joints.append(j)
            stack.append(idx)
        elif cmd == "End":
            # skip End Site block
            j = {
                "name": "__end__",
                "parent": stack[-1],
                "offset": np.zeros(3, dtype=np.float64),
                "channels": [],
                "ch_start": 0,
                "end_site": True,
            }
            stack.append(-2)
        elif cmd == "OFFSET":
            if stack and stack[-1] >= 0:
                joints[stack[-1]]["offset"] = np.array([float(toks[1]), float(toks[2]), float(toks[3])], dtype=np.float64)
        elif cmd == "CHANNELS":
            n = int(toks[1])
            if stack and stack[-1] >= 0:
                joints[stack[-1]]["channels"] = toks[2:2 + n]
        elif cmd == "}":
            stack.pop()
        elif cmd == "MOTION":
            i += 1
            break
        i += 1

    # assign flat channel indices
    cur = 0
    for j in joints:
        j["ch_start"] = cur
        cur += len(j["channels"])

    num_frames = int(lines[i].split()[1])
    frame_time = float(lines[i + 1].split()[2])
    raw = []
    for k in range(i + 2, min(len(lines), i + 2 + num_frames)):
        vals = [float(v) for v in lines[k].split()]
        if len(vals) >= cur:
            raw.append(vals[:cur])
    return joints, np.array(raw, dtype=np.float64), frame_time


def compute_fk_positions(joints, frame_vals):
    n = len(joints)
    pos = np.zeros((n, 3), dtype=np.float64)
    rot = [np.eye(3, dtype=np.float64) for _ in range(n)]
    for idx, j in enumerate(joints):
        p = j["parent"]
        local_t = j["offset"].copy()
        local_r = np.eye(3, dtype=np.float64)
        cs = j["ch_start"]
        for ci, ch in enumerate(j["channels"]):
            v = frame_vals[cs + ci]
            if ch == "Xposition":
                local_t[0] = v
            elif ch == "Yposition":
                local_t[1] = v
            elif ch == "Zposition":
                local_t[2] = v
            elif ch == "Xrotation":
                local_r = local_r @ rot_axis("X", v)
            elif ch == "Yrotation":
                local_r = local_r @ rot_axis("Y", v)
            elif ch == "Zrotation":
                local_r = local_r @ rot_axis("Z", v)
        if p >= 0:
            pos[idx] = pos[p] + rot[p] @ local_t
            rot[idx] = rot[p] @ local_r
        else:
            pos[idx] = local_t
            rot[idx] = local_r
    return pos


def find_joint(name_to_idx, key):
    for cand in JOINT_ALIASES[key]:
        if cand in name_to_idx:
            return name_to_idx[cand]
    raise KeyError(f"Missing joint for {key}")


def convert_clip(name: str, path: str):
    joints, data, frame_time = parse_bvh(path)
    name_to_idx = {j["name"]: idx for idx, j in enumerate(joints)}
    jmap = {k: find_joint(name_to_idx, k) for k in CANON_KEYS}

    src_fps = 1.0 / frame_time
    duration = (len(data) - 1) * frame_time
    out_n = max(2, int(round(duration * TARGET_FPS)) + 1)
    sample_indices = np.linspace(0, len(data) - 1, out_n)

    # Compute 3D world positions for canonical joints
    world = np.zeros((out_n, len(CANON_KEYS), 3), dtype=np.float64)
    for oi, fi in enumerate(sample_indices):
        lo = int(math.floor(fi))
        hi = min(len(data) - 1, lo + 1)
        alpha = fi - lo
        vals = data[lo] * (1.0 - alpha) + data[hi] * alpha
        fk = compute_fk_positions(joints, vals)
        for ki, k in enumerate(CANON_KEYS):
            world[oi, ki] = fk[jmap[k]]

    # Determine facing direction (average shoulder/hip right-vector cross up -> forward in XZ)
    ki_lp = CANON_KEYS.index("lp")
    ki_rp = CANON_KEYS.index("rp")
    ki_hips = CANON_KEYS.index("hips")
    ki_head = CANON_KEYS.index("head")
    ki_lf = CANON_KEYS.index("lf")
    ki_rf = CANON_KEYS.index("rf")

    # If the clip is already authored/extracted in the 2D XY plane (e.g. avm_*.bvh),
    # project directly onto (+X, -Y) so poses are never rotated 90 degrees edge-on.
    z_spread = float(np.std(world[:, :, 2]))
    if z_spread < 1e-2:
        fwd_xz = np.array([1.0, 0.0])
        right_proj = np.array([0.0, 1.0])
    else:
        # Side-view camera perpendicular to average hip forward vector
        right_xz = world[:, ki_rp, [0, 2]] - world[:, ki_lp, [0, 2]]
        mean_right = np.mean(right_xz, axis=0)
        if np.linalg.norm(mean_right) < 1e-6:
            mean_right = np.array([1.0, 0.0])
        mean_right /= np.linalg.norm(mean_right)
        fwd_xz = np.array([-mean_right[1], mean_right[0]])
        disp = world[-1, ki_hips, [0, 2]] - world[0, ki_hips, [0, 2]]
        if np.linalg.norm(disp) > 5.0 and np.dot(disp, fwd_xz) < 0:
            fwd_xz = -fwd_xz
        elif np.linalg.norm(disp) > 15.0:
            dnorm = disp / np.linalg.norm(disp)
            if abs(np.dot(dnorm, fwd_xz)) > 0.35:
                fwd_xz = dnorm
        right_proj = np.array([fwd_xz[1], -fwd_xz[0]])

    # Estimate scale from median standing height (head - lowest foot)
    heights = world[:, ki_head, 1] - np.minimum(world[:, ki_lf, 1], world[:, ki_rf, 1])
    med_h = float(np.median(heights))
    if med_h < 1e-4:
        med_h = 1.0
    scale = TARGET_HEIGHT / (med_h * 1.12)  # account for head radius top

    frames_out = []
    # Smooth ground offset across clip (use 2nd percentile of foot height as floor plane)
    floor_y = float(np.percentile(np.minimum(world[:, ki_lf, 1], world[:, ki_rf, 1]), 2))

    # Optional: slightly smooth high-freq mocap jitter (light 3-tap binomial on fast CMU)
    if src_fps > 60 and out_n >= 3:
        sm = world.copy()
        for t in range(1, out_n - 1):
            sm[t] = 0.25 * world[t - 1] + 0.5 * world[t] + 0.25 * world[t + 1]
        world = sm

    for oi in range(out_n):
        hx = float(np.dot(world[oi, ki_hips, [0, 2]], fwd_xz))
        pts = []
        for ki in range(len(CANON_KEYS)):
            rel_xz = world[oi, ki, [0, 2]]
            px = (float(np.dot(rel_xz, fwd_xz)) - hx + float(np.dot(rel_xz - world[oi, ki_hips, [0, 2]], right_proj)) * 0.20) * scale
            py = -(world[oi, ki, 1] - floor_y) * scale
            pts.append(round(px, 1))
            pts.append(round(py, 1))
        frames_out.append(pts)

    return {
        "fps": TARGET_FPS,
        "duration": round(duration, 3),
        "keys": CANON_KEYS,
        "frames": frames_out,
    }


def main():
    clips = {}
    for fname in sorted(os.listdir(ASSETS_DIR)):
        if not fname.endswith(".bvh"):
            continue
        name = os.path.splitext(fname)[0]
        path = os.path.join(ASSETS_DIR, fname)
        clip = convert_clip(name, path)
        clips[name] = clip
        print(f"Converted {name:8s}: {len(clip['frames']):3d} frames ({clip['duration']:.2f}s @ {TARGET_FPS}fps)")

    js_header = """/**
 * bvhStickmanBank.js — Real Motion-Capture BVH → Crisp 2D Hollow-Head Stickman
 * Auto-generated by scripts/bvh_to_stickman2d.py (exact 3D FK, 24 fps, normalized height).
 * Clips: walk, run, dash, kick, punch, punch2, slash
 */

export const BVH_CLIPS = """
    js_footer = """;

function getJointMap(clip) {
  const m = {};
  clip.keys.forEach((k, i) => { m[k] = i * 2; });
  return m;
}

const JOINT_MAPS = Object.fromEntries(
  Object.entries(BVH_CLIPS).map(([name, clip]) => [name, getJointMap(clip)])
);

function sampleFrame(clip, t, loop = true) {
  const n = clip.frames.length;
  let f = t * clip.fps;
  if (loop) {
    f = ((f % n) + n) % n;
  } else {
    f = Math.max(0, Math.min(n - 1, f));
  }
  const i0 = Math.floor(f);
  const i1 = loop ? (i0 + 1) % n : Math.min(n - 1, i0 + 1);
  const a = f - i0;
  const f0 = clip.frames[i0];
  const f1 = clip.frames[i1];
  const out = new Array(f0.length);
  for (let i = 0; i < f0.length; i++) {
    out[i] = f0[i] + (f1[i] - f0[i]) * a;
  }
  return out;
}

function solveIK2D(ax, ay, tx, ty, l1, l2, bend = 1) {
  const dx = tx - ax, dy = ty - ay;
  let d = Math.hypot(dx, dy);
  const minD = Math.abs(l1 - l2) + 0.01;
  const maxD = (l1 + l2) * 0.996;
  d = Math.max(minD, Math.min(maxD, d));
  const base = Math.atan2(dy, dx);
  const cosA = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
  const ang = Math.acos(cosA) * bend;
  return {
    jx: ax + Math.cos(base + ang) * l1,
    jy: ay + Math.sin(base + ang) * l1,
    ex: ax + Math.cos(base) * d,
    ey: ay + Math.sin(base) * d,
  };
}

export function drawBvhStickman(ctx, clipName, t, opts = {}) {
  const clip = BVH_CLIPS[clipName] || BVH_CLIPS.walk;
  const jm = JOINT_MAPS[clipName] || JOINT_MAPS.walk;
  const {
    x = 0,
    y = 0,
    scale = 1,
    facing = 1,
    color = '#facc15',
    topColor = '#fde047',
    midColor = '#fbbf24',
    botColor = '#f59e0b',
    lineWidth = 10.5,
    headRadius = 21.5,
    outlineWidth = 10.0,
    outlineColor = '#fffefc',
    glow = 'rgba(250,204,21,0.28)',
    glowBlur = 9,
    loop = true,
    style = 'neon', // 'neon' | 'cellfie'
    ikHands = null, // { left?: {x,y,weight,bend}, right?: {x,y,weight,bend} }
    blendTo = null, // { clip: string, t: number, weight: number, loop?: boolean }
  } = opts;

  let pts = sampleFrame(clip, t, loop);
  if (blendTo && blendTo.clip && BVH_CLIPS[blendTo.clip] && (blendTo.weight ?? 0) > 0) {
    const bw = Math.max(0, Math.min(1, blendTo.weight));
    const c2 = BVH_CLIPS[blendTo.clip];
    const jm2 = JOINT_MAPS[blendTo.clip];
    const pts2 = sampleFrame(c2, blendTo.t ?? t, blendTo.loop ?? loop);
    const blended = new Array(pts.length);
    for (const k of clip.keys) {
      const i1 = jm[k], i2 = jm2[k];
      blended[i1] = pts[i1] + (pts2[i2] - pts[i1]) * bw;
      blended[i1 + 1] = pts[i1 + 1] + (pts2[i2 + 1] - pts[i1 + 1]) * bw;
    }
    pts = blended;
  }

  const px = k => x + pts[jm[k]] * scale * facing;
  const py = k => y + pts[jm[k] + 1] * scale;

  const hipX = px('hips'), hipY = py('hips');
  const spX = px('spine'), spY = py('spine');
  const nx = px('neck'), ny = py('neck');
  const hx0 = px('head'), hy0 = py('head');

  const resolveArm = (elbowKey, handKey, target, defaultBend) => {
    const ex0 = px(elbowKey), ey0 = py(elbowKey);
    const hx = px(handKey), hy = py(handKey);
    if (!target || (target.weight ?? 1) <= 0) {
      return { jx: ex0, jy: ey0, ex: hx, ey: hy };
    }
    const w = Math.max(0, Math.min(1, target.weight ?? 1));
    const l1 = Math.max(24 * scale, Math.hypot(ex0 - nx, ey0 - ny));
    const l2 = Math.max(24 * scale, Math.hypot(hx - ex0, hy - ey0));
    const ik = solveIK2D(nx, ny, target.x, target.y, l1, l2, target.bend ?? defaultBend);
    return {
      jx: ex0 + (ik.jx - ex0) * w,
      jy: ey0 + (ik.jy - ey0) * w,
      ex: hx + (ik.ex - hx) * w,
      ey: hy + (ik.ey - ey0) * w,
    };
  };

  const leftArm = resolveArm('le', 'lh', ikHands && ikHands.left, facing);
  const rightArm = resolveArm('re', 'rh', ikHands && ikHands.right, -facing);

  const lkX = px('lk'), lkY = py('lk'), lfX = px('lf'), lfY = py('lf');
  const rkX = px('rk'), rkY = py('rk'), rfX = px('rf'), rfY = py('rf');
  const dx = hx0 - nx, dy = hy0 - ny;
  const d = Math.hypot(dx, dy) || 1;
  // Exact Alan Becker flush hollow head (zero awkward neck gap)
  const headDist = style === 'cellfie' ? headRadius * 0.96 * scale : headRadius * 1.12 * scale;
  const cx = nx + (dx / d) * headDist;
  const cy = ny + (dy / d) * headDist;
  const hr = headRadius * scale;

  // Smooth rounded quadratic Bezier rubber-hose limbs & curved spine
  const traceBody = () => {
    ctx.beginPath();
    ctx.moveTo(hipX, hipY);
    ctx.quadraticCurveTo(lkX, lkY, lfX, lfY);
    ctx.moveTo(hipX, hipY);
    ctx.quadraticCurveTo(rkX, rkY, rfX, rfY);
    ctx.moveTo(hipX, hipY);
    ctx.quadraticCurveTo(spX, spY, nx, ny);
    ctx.moveTo(nx, ny);
    ctx.quadraticCurveTo(leftArm.jx, leftArm.jy, leftArm.ex, leftArm.ey);
    ctx.moveTo(nx, ny);
    ctx.quadraticCurveTo(rightArm.jx, rightArm.jy, rightArm.ex, rightArm.ey);
    ctx.moveTo(cx + hr, cy);
    ctx.arc(cx, cy, hr, 0, Math.PI * 2);
  };

  if (style === 'cellfie') {
    const outerW = (lineWidth + outlineWidth) * scale;
    const innerW = lineWidth * scale;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Pass 1: Soft paper cutout drop shadow (offset down-right)
    ctx.save();
    ctx.translate(4.5 * scale, 6.5 * scale);
    ctx.strokeStyle = 'rgba(28,25,23,0.20)';
    ctx.lineWidth = outerW;
    ctx.shadowColor = 'rgba(28,25,23,0.22)';
    ctx.shadowBlur = 10 * scale;
    traceBody();
    ctx.stroke();
    ctx.restore();

    // Pass 2: Single seamless crisp white sticker outline
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = outerW;
    traceBody();
    ctx.stroke();

    // Pass 3: Premium vertical golden-amber 2.5D gradient fill stroke
    const grad = ctx.createLinearGradient(0, cy - hr, 0, Math.max(lfY, rfY, y));
    grad.addColorStop(0.0, topColor);
    grad.addColorStop(0.52, midColor);
    grad.addColorStop(1.0, botColor);
    ctx.strokeStyle = grad;
    ctx.lineWidth = innerW;
    traceBody();
    ctx.stroke();

    // Pass 4: Subtle top-left specular highlight on hollow head ring
    ctx.strokeStyle = 'rgba(255,252,230,0.48)';
    ctx.lineWidth = Math.max(1.2, innerW * 0.22);
    ctx.beginPath();
    ctx.arc(cx, cy, hr - innerW * 0.14, Math.PI * 1.05, Math.PI * 1.68);
    ctx.stroke();

    ctx.restore();
  } else {
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.ellipse(hipX, y + 2 * scale, 32 * scale, 5 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth * scale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (glow && glowBlur > 0) {
      ctx.shadowColor = glow;
      ctx.shadowBlur = glowBlur;
    }
    traceBody();
    ctx.stroke();
    ctx.restore();
  }

  return {
    lh: { x: leftArm.ex, y: leftArm.ey },
    rh: { x: rightArm.ex, y: rightArm.ey },
    head: { x: cx, y: cy },
    hips: { x: hipX, y: hipY },
  };
}
"""
    os.makedirs(os.path.dirname(OUT_JS), exist_ok=True)
    with open(OUT_JS, "w", encoding="utf-8") as f:
        f.write(js_header + json.dumps(clips, separators=(",", ":")) + js_footer)
    print(f"Wrote {OUT_JS} ({os.path.getsize(OUT_JS) / 1024:.1f} KB)")


if __name__ == "__main__":
    main()

