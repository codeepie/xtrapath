# XtraAnim Hollywood-Level Movie Production Rules

All 3D/2D movies, scenes, and `.zip` packages generated in this workspace must follow these locked production standards.

## 1. Living Rule Book (Self-Improving)

- Whenever the user corrects any visual, camera, contact, audio, or export behavior, update **this rule book** (`.agents/rules/xtraanim-movie-standards.md`) in the same task so future productions automatically inherit the fix.

## 2. Cinema Lighting & Soft Cast Shadows

- Always enable `renderer.shadowMap.enabled = true` and `renderer.shadowMap.type = THREE.PCFSoftShadowMap`, plus `THREE.ACESFilmicToneMapping`.
- Enable `castShadow = true` on `pi`/`pia` meshes and 3D props, and `receiveShadow = true` on ground/floors/roads so characters never look like they are floating.
- Pair a warm key `DirectionalLight` with a cool rim/fill light and subtle `FogExp2`.

## 3. Multi-Angle Camera Cuts (`cutCamera(t)`)

- Never hold a single static camera angle for an entire 10–15s scene.
- Cut every **2–4 seconds** between **Wide Establishing → Medium Action → Front 3/4 / Close-Up** (especially on `pi`/`pia` faces, eyes, and prop contact).

## 4. Prop Quality (`sculta`) & Zero Clipping

- Prefer `sculta`-generated beveled/Boolean-cut `.obj`/`.glb` props over plain `BoxGeometry` blocks for vehicles, buildings, and hero props.
- Compute world-space coordinates (`getWorldPosition`) for prop/hand/mouth contact and keep characters clear of benches/walls.

## 5. MovieStudio Pro Packaging & Cleanliness

- Always include `movie.config.json` with `"name"`, `"studio"`, `"version"`, `"fps": 24`, `"aspectRatio": "16:9"`, and `"scenes"` entries where `"path": "scenes/01-..."` is the **scene directory** (never ending in `/scene.html`).
- Always include `meta.json` (`{ "title": "...", "engine": "custom_html", "entry": "scene.html" }`) inside each `scenes/01-.../` directory so MovieStudio Pro's ZIP importer selects `custom_html` instead of falling back to `cartoon_studio`.
- Keep every `scene.html` self-contained (no relative imports like `../../...`; use `String.fromCharCode(10)` for embedded text splitting).
- Always declare `const DURATION = <number>;` as a **plain numeric literal** (never an expression like `frames.length / fps`) so MovieStudio Pro's MP4 duration detector reads the full scene length.
- Default to **full-bleed 16:9** (`letterbox: false`) with zero black bars above or below the frame; center the subtle `made by @xtrapath` watermark vertically between the ground line and the bottom edge (`(floorY + H) / 2`) so it stays clear of player progress bars. Enable `letterbox: true` only when the user explicitly requests cinema bars.
- Keep zero on-screen text/captions unless explicitly requested by the user.
- For reusable 2D Alan-Becker-style stick-figure scenes, import `createStickman2D` from `/engines/cartoon_studio/stickman2D.js` (hollow ring head, curved Bezier spine, 2-bone IK, `anticipate`/`snap`/`overshoot`/`bounce` easing, and reusable actions: `idle`, `walk`, `run`, `think`, `surprised`, `wakeup`, `reach`, `grab`).


## BVH Mocap → 2D Hollow-Head Stickman Pipeline
- Prefer `src/engines/cartoon_studio/bvhStickmanBank.js` (`drawBvhStickman(ctx, clipName, t, opts)`) for expressive 2D stick-figure acting instead of hand-typed `Math.sin()` loops.
- Convert new `.bvh` files automatically with `python3 scripts/bvh_to_stickman2d.py` (exact 3D FK, 24 fps, normalized height, grounded feet at `y = 0`).
- Current clips: `walk`, `run`, `dash`, `punch`, `punch2`, `kick`, `slash`.
- Always append a `?v=<n>` cache-buster when importing updated ES modules inside MovieStudio Pro `scene.html`.

## Inverse-Render Stickman Tracking (Video → Rigid Vector Rig)
- Use `scripts/fit_stickman_inverse.py` when recreating exact stick-figure actions and timing from a reference video (even `360p` compressed footage).
- Anchors the hollow head ring first, optimizes 11 fixed-bone-length rig parameters (`hx, hy, torsoAng, lu, lf, ru, rf, lt, ls, rt, rs`) against the orange mask using a chamfer/IoU loss with white-text occlusion masking and residual uncovered-tip limb snapping.
- Guarantees uniform stroke thickness, zero melted contours, and zero broken/disconnected limbs at any output resolution.

## Exact 1:1 Sub-Pixel SDF Remaster (Alan Becker / Color-Coded Reference Clips)
- For exact 1:1 frame-for-frame recreation/recoloring from a reference video (even `360p`), use `scripts/exact_avm_remaster.py` instead of `MORPH_CLOSE` contour tracing or rigid straight-line IK rigs.
- Core rule: upscale **continuous floating-point chroma mattes** (`r - b` warmth matte for orange stickman, low-chroma luminance matte for white math) to `1920x1080` **before** applying a light Gaussian (`sigmaX=0.95..1.05`) and smooth anti-aliased SDF edge ramp.
- Preserves exact curved rubber-hose limbs, head-to-shoulder contact, zero melting, zero broken dashes, zero black overlap bleeding, and synced original audio — recolorable to any hex color (`--color "#facc15"`).

## Cellfie Paper-Cutout White-Outline Variant
- `scripts/exact_avm_cellfie.py` renders exact 1:1 remastered clips onto the vintage Cellfie crumpled paper backdrop (`#cfc6b8 -> #b8ae9e -> #8c8273`), with a crisp white sticker outline, soft paper drop shadow, 2.5D golden-amber stickman (`#fde047 -> #f59e0b`), and deep charcoal-ink math (`#1c1917`).
- Run SDF blur and outline dilation at 1/2 resolution (`960x540`) before cubic upscaling to `1920x1080` + ROI `cv2.Sobel` shading for clean speed and identical edge sharpness.

## Signature Reusable Style: `bvhStickmanBank.js` `style: 'cellfie'`
- Default to `style: 'cellfie'` on Cellfie crumpled paper (`#cfc6b8 -> #b8ae9e -> #8c8273`) for original, 100% YouTube-safe, infinite-resolution 2D stickman videos.
- Renders: smooth quadratic Bezier rubber-hose limbs, flush hollow head (`0.96 * headRadius`), offset soft paper drop shadow, seamless pure white sticker outline, vertical golden-amber 2.5D gradient (`#fde047 -> #fbbf24 -> #f59e0b`), and subtle top-left head specular rim.
- Keep the hollow head and silhouette clean (no eyes, mouth, glasses, or scarf by default unless explicitly requested).
- Use `ikHands` for exact prop/symbol contact and `blendTo` for smooth crossfades between BVH clips (`walk`, `run`, `dash`, `punch`, `punch2`, `kick`, `slash`, `avm_think`, `avm_reach`, `avm_react`).
- Renders ~`18 fps` headless (`288` frames in `16s`), 50x faster than Python float32 SDF remastering.

## Declarative Stickman Director (`cellfieDirector.js`) & QA
- Prefer `src/engines/cartoon_studio/cellfieDirector.js` (`createCellfieStage`) and follow `.agents/skills/cellfie-stickman-animation/SKILL.md` for new 2D stickman scenes instead of duplicating raw `if (t < ...)` math and SFX timestamps.
- Put `hitstop`, `shake`, `zoom`, `fxColor`, `text`, `launch`, and `sfx` on a single `hit` beat; `cellfieDirector.js` tracks cumulative hitstop offsets (`_worldAt`) so multiple hits stay frame-synced with Web Audio and VFX.
- Always inspect a labeled contact sheet via `python3 scripts/render_contact_sheet.py <video.mp4> -o <sheet.png> --times ...` to verify every key beat before shipping.
