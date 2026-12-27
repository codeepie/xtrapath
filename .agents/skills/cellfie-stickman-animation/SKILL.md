---
name: cellfie-stickman-animation
description: >-
  Build original, YouTube/Facebook/Reels-safe 2D hollow-head stickman animations
  in XtraAnim's Cellfie white-outline paper style using cellfieDirector.js and
  bvhStickmanBank.js. Activate whenever creating or updating stick-figure
  action scenes, math stories, Bollywood-style entries, or new BVH clips.
---

# Cellfie Stickman Animation Production Skill

Use this skill to produce original, smooth, Alan-Becker-inspired 2D stick-figure
animations with minimal scene code and exact frame-level sync across poses,
impacts, hitstop, camera shake, VFX, and Web Audio SFX.

## 1. Core Library Stack

- `src/engines/cartoon_studio/bvhStickmanBank.js`: 24 fps normalized BVH motion bank (`drawBvhStickman`) with smooth quadratic Bezier rubber-hose limbs, flush hollow head (`0.96 * headRadius`), white sticker outline, paper drop shadow, vertical gradient (`topColor`, `midColor`, `botColor`), `ikHands`, and `blendTo` crossfades.
- `src/engines/cartoon_studio/cellfie/motion.js`: Reusable motion, micro-action, and timing library (`ACTIONS`, `STRIKE_MOVES`, `EASING`, `TIMING_PRESETS`, `quantizeTime` for `ones`/`twos`/`threes` animation, additive `evalMicroActions` like `breathe`, `readyBounce`, `headNod`, `headShake`, `headTilt`, `tremble`, `forwardLean`, `backLean`, `pointForward`, `waveHand`, `fistPump`, `chinTouch`, and damped `evalImpactSquash`).
- `src/engines/cartoon_studio/cellfie/camera.js`: Cinema camera presets (`establishing`, `wide`, `medium`, `closeUp`, `extreme`, `lowAngle`, `dutchLeft`, `dutchRight`), hard cuts (`cut: true`), smooth whip-pans (`whip: true`), target tracking (`target: 'hero' | 'midpoint'`), slow `pushZoom`, subtle `handheld` drift, and automatic viewport clamping.
- `src/engines/cartoon_studio/cellfie/fx.js`: Reusable VFX primitives (`drawShockwave`, `drawSmearArc`, `drawSparkShower`, `drawGroundCrack`, `drawImpactFrame`, `drawSpeedLines`, `drawDustBurst`, `drawComicPopup`).
- `src/engines/cartoon_studio/cellfieDirector.js`: Declarative beat-driven stage engine (`createCellfieStage`) that imports and re-exports `cellfie/motion.js`, `cellfie/camera.js`, and `cellfie/fx.js`, handles:
  - Single-source-of-truth hit beats (`hitstop`, `shake`, `zoom`, flash, shockwave, dust burst, comic popup, target knockback parabola, and synthesized SFX all fire from one `at` timestamp).
  - Automatic `_worldAt` time shifting so multiple hitstops never drift audio/VFX out of sync.
  - Paper themes (`classic`, `sunset`, `slate`, `mint`) and actor themes (`heroGold`, `ember`, `cobalt`, `mint`, `goonSlate`, `goonInk`).
  - Flowing wave-lagged scarf anchored to the BVH `neck` joint, aviator shades with star glint locked to `head`, bold `"Comic Sans MS"` math props, full-bleed 16:9 canvas (no black letterbox bars by default; opt-in with `letterbox: true`), and subtle `made by @xtrapath` watermark.
- `scripts/analyze_bvh_clip.py`: Analyzes any clip inside `bvhStickmanBank.js` for peak reach, exact impact timestamp, facing direction, prints a ready-to-paste `STRIKE_MOVES` entry, and renders a labeled PNG strip.
- `scripts/render_contact_sheet.py`: Builds one labeled timestamp grid (`t=X.XXs`) from any rendered MP4 so every beat is checked visually in seconds.
- `scripts/bvh_to_stickman2d.py`: Converts new `.bvh` files (CMU, Mixamo, DeepMotion, Plask, Rokoko, Move.ai) into `bvhStickmanBank.js` at 24 fps with grounded feet (`y = 0`).

## 2. Minimal Scene Template

Every MovieStudio Pro `scene.html` must stay self-contained, use a plain numeric literal `const DURATION = <number>;`, and cache-bust ES module imports with `?v=<n>`.

```html
<script>window.__sceneReady = false;</script>
<style>
  * { margin: 0; padding: 0; }
  body { width: 100vw; height: 100vh; overflow: hidden; background: #141210; }
  canvas { width: 100vw; height: 100vh; display: block; }
</style>
<canvas id="c"></canvas>
<script type="module">
import { createCellfieStage } from '/engines/cartoon_studio/cellfieDirector.js?v=9';

const DURATION = 16;

const stage = createCellfieStage(document.getElementById('c'), {
  duration: DURATION,
  paper: 'sunset',
  introZoom: { from: 1.06, dur: 4.5 },
  watermark: 'made by @xtrapath',
  actors: {
    hero: {
      theme: 'heroGold', startX: 0.14, facing: 1, clip: 'walk', layer: 2,
    },
    goon1: {
      theme: 'goonSlate', startX: 1.08, facing: -1, clip: 'run', scale: 0.96, showAt: 5.0, layer: 1,
    },
  },
  beats: [
    { at: 0.0, dur: 4.6, actor: 'hero', clip: 'walk', speed: 0.52, toX: 0.34 },
    { at: 0.3, type: 'sfx', sfx: 'dhol' },
    { at: 5.0, dur: 2.8, actor: 'goon1', clip: 'run', speed: 1.15, toX: 0.54 },
    {
      at: 9.2, type: 'hit', actor: 'hero', target: 'goon1',
      clip: 'punch2', speed: 1.2, toX: 0.44, dur: 0.45,
      hitstop: 0.12, shake: 14, zoom: 0.065,
      fxColor: '#f59e0b', text: 'DHISHUM!', textColor: '#f59e0b',
      launch: { vx: 680, vy: -260, g: 420, spin: 7.5 }, sfx: 'boom',
    },
  ],
});

stage.play();
</script>
```

## 3. Available BVH Clips & Verified Strike Moves

Prefer named `move` entries from `STRIKE_MOVES` on `hit` beats so `cellfieDirector.js` automatically winds up into the exact peak frame on `beat.at`, spawns the smear arc + shockwave + popup at the real fist/foot tip, and triggers hitstop/bounce/SFX together:

| Move | Source Clip | Window | Exact Peak | Joint | Reach (`1.0x`) |
| --- | --- | --- | --- | --- | --- |
| `lungePunch` | `punch2` | `4.82–5.60s` | `5.20s` | `rh` | `+61.9` |
| `comboPunch` | `punch2` | `7.98–8.85s` | `8.40s` | `rh` | `+67.9` |
| `sideKick` | `kick` | `5.95–6.95s` | `6.45s` | `rf` | `+101.7` |
| `backKick` | `kick` | `10.35–11.15s` | `10.77s` | `rf` | `+92.1` |
| `jab` | `punch` | `1.98–2.68s` | `2.30s` | `lh` | `-63.6` |
| `cross` | `punch` | `6.22–6.95s` | `6.55s` | `lh` | `-59.4` |

At `1280x720` (`S = 1.18`), set `target.x - actor.x` to `reach * 1.18 / 1280` (about `0.057` for `lungePunch`, `0.063` for `comboPunch`, `0.094` for `sideKick`, `0.085` for `backKick`) so strikes land flush with zero air gap.

Loop/acting actions in `ACTIONS`: `idle`, `slowWalk`, `walk`, `run`, `dash`, `backDash`, `guard`, `readyBounce`, `recoil`, `stagger`, `surprised`, `think`, `reach`, `react`, `pointAt`, `wave`, `celebrate`, `chinScratch`, `taunt`. Layer additive `micro` tags (e.g. `micro: ['breathe', 'headTilt']`) and `timing: 'twos'` on any beat.

Always keep the hollow head clean (no eyes, mouth, glasses, or scarf by default) unless the user explicitly asks for accessories.

## 4. Animation Craft Checklist

- **Anticipation:** Start an attack clip ~`0.6–0.9s` before the `hit` beat (`type: 'pose'` or `toX`), then trigger the `hit` beat right at peak extension.
- **Hitstop:** `0.10–0.14s` freeze on big punches/kicks; pair with `shake: 12–16` and `zoom: 0.06–0.08`.
- **Single source of truth:** Put `sfx`, `hitstop`, `text`, and `launch` on the same `hit` beat instead of duplicating timestamps.
- **Secondary motion:** Give hero actors a flowing `scarf` and keep `petals` enabled for readable horizontal motion.
- **Typography:** Use bold `"Comic Sans MS"` for math symbols, impact popups (`BOOM!`, `DHISHUM!`, `POW!`), and watermarks.
- **Safety / Monetization:** Keep choreography, backgrounds, and synthesized Web Audio SFX 100% original. Never ship restyled third-party clips or copyrighted audio for YouTube/Facebook monetization.

## 5. Fast QA & Export Workflow

1. Create `sample-movies/<slug>/movie.config.json` with `"name"`, `"studio"`, `"version"`, `"fps": 24`, `"aspectRatio": "16:9"`, and `"path": "scenes/01-<name>"` (**directory path only**, never ending in `/scene.html`).
2. Inside `scenes/01-<name>/`, add both `scene.html` and `meta.json` (`{ "title": "...", "engine": "custom_html", "entry": "scene.html" }`) so MovieStudio Pro imports the scene as `custom_html` instead of defaulting to `cartoon_studio`.
3. Zip `sample-movies/<slug>.zip` (excluding `.DS_Store`).
4. Render via MovieStudio Pro API (`POST http://127.0.0.1:8000/api/movie/render-start` with `"scenes": [{ "code", "engine": "custom_html", "duration", "title" }]`).
5. Build a contact sheet before finalizing:
   ```bash
   python3 scripts/render_contact_sheet.py sample-movies/<slug>.mp4 -o /tmp/sheet.png --times 1.5,4.75,7.6,9.2,9.8,12.5
   ```
6. Inspect the contact sheet image for contact alignment, color bleed, head/prop placement, and framing. Fix any beat timing and re-render once if needed.

## 6. Adding New BVH Moves

1. Record a clean 3–6s reference clip (or download a licensed `.bvh`) and convert video-to-BVH via DeepMotion / Plask / Rokoko / Move.ai.
2. Drop the `.bvh` into `src/engines/cartoon_studio/assets/`.
3. Rebuild `bvhStickmanBank.js` with `python3 scripts/bvh_to_stickman2d.py`.
4. Add its measured `windowStart` and `peakTime` to `CLIP_META` in `cellfieDirector.js`.
5. Bump the `?v=<n>` cache-buster in `cellfieDirector.js` (and any importing `scene.html`).

