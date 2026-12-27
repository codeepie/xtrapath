# XtraGraph

An interactive React + TypeScript graphing calculator with interchangeable Manual and AI workspaces. Built with Vite, Canvas, mathjs, and a server-side OpenAI integration.

## Development

- Install dependencies with `npm install`.
- Start the development server with `npm run dev`.
- Build with `npm run build`.
- Run unit/API tests with `npm test`.
- Run browser integration tests with `npm run test:e2e` (requires Google Chrome).
- Lint with `npm run lint`.

Use Node.js 24 LTS (or Node 22.18+). The standalone server uses Node's built-in TypeScript support.

## Manual and AI modes

Switch modes in the top bar at any time. Both use the same graph. Changing modes preserves the current session's chat. Chat history stays in memory and clears on reload; graph expressions and parameters save locally.

### Enable real AI chat

1. Copy `.env.example` to `.env.local` in the project root.
2. Set `OPENAI_API_KEY` to your own OpenAI API key in that local file. Do not paste it in chat or commit it. The example uses `OPENAI_MODEL=gpt-4.1-mini`; the model must support Chat Completions with JSON-schema structured output.
3. Restart the Vite task/development server. The AI panel's refresh button can check status again after restarting.
4. Select **AI assistant**, ask a graphing question, then explicitly choose **Add to graph** to apply suggested equations. Use Undo to revert the entire addition.

API usage may incur OpenAI charges. Connection status indicates a key is configured, not that billing or model permissions have been verified. No paid provider request is made just by opening the panel. Without a key, AI mode offers a clearly labeled local sample conversation so you can preview the explanation and approve an example equation; this demo does not call or imitate live AI. Manual mode remains fully functional.

When a message is sent, the latest 12 chat messages plus the graph expressions and slider values go through the app server to OpenAI. There is no client-side API key, chat telemetry, or application database. OpenAI's own retention and privacy policies still apply. Keys must never use a `VITE_` prefix, which would expose them to the browser.

Requests and responses are validated, and equations are checked again before applying. Same-host origin checks, per-IP rate limits, provider timeouts, and sanitized errors are included. The model cannot execute JavaScript or directly modify the workspace.

### Production

Build with `npm run build`, then run `npm start`. The standalone Node server serves the app and AI endpoints on `http://127.0.0.1:3000` by default; `HOST` and `PORT` are configurable. Static-only hosting cannot provide the AI endpoint.

**Do not expose an unauthenticated paid AI endpoint publicly.** Before public deployment, add authentication, per-user quotas, spending limits, HTTPS, and proxy-aware origin/rate-limit configuration. The included limits are for local development, not a complete multi-user abuse prevention system.

The active server implementation is `server/ai.ts` (mounted by Vite) and `server/index.ts` (standalone). The pre-existing `.mjs` implementation is preserved, and its independent tests also run under `npm test`; it is not used by the current UI.

## Features

- Edit multiple color-coded equations live; hide or delete individual curves.
- Plot explicit functions such as `y = sin(x)`, implicit curves such as `x^2 + y^2 = 9`, strict/inclusive inequalities with shaded regions, and restricted/piecewise curves.
- Drag to pan, scroll or pinch with two fingers to zoom, and reset the view with the home button.
- Responsive phone layout with a full-width graph above a scrollable expressions/AI panel. Use the panel's chevron to expand/shrink it, hide it for a full-screen graph, and reopen with the graph's panel button. Landscape phones and tablets use a side-by-side workspace. Larger touch controls and keyboard-aware AI composition keep editing usable; **Done** dismisses composition focus without discarding a draft.
- Toggle grid lines, explore examples, and export a PNG.
- Record the live graph as a 30 fps, no-audio video in **Portrait 9:16 (720 × 1280)** or **Landscape 16:9 (1280 × 720)**. Add a title and equation overlay, then record parameter animations with pause/resume. Downloads are local WebM or MP4 depending on browser codec support. The 2D graph is redrawn to the chosen aspect ratio; 3D is fit inside the frame without cropping. Video capture uses browser `MediaRecorder` and may consume significant memory for long recordings.
- Expressions save locally in your browser. Share graph copies a URL containing the expressions; others need access to the same hosted application to open it.
- Parameter sliders for `a`, `b`, `c`, `k`, `m`, and `n`. Each starts with bounds −10 to 10. Edit **Min** and **Max** beneath the slider and select **Apply** to set its own range. Ranges are saved and included in shared links; range changes support Undo/Redo. Values are clamped/snapped inside new bounds, and that parameter's animation pauses when its bounds change. Decimal ranges use an automatically finer slider step. Bounds must be finite, between −1,000,000 and 1,000,000, and at least 0.000001 apart. Add a parameter before using it, for example `y = a*sin(x)`.
- Each parameter has its own Play/Pause button and 0.5×, 1×, 2×, or 4× speed. Animation moves back and forth between slider bounds, updating the graph live. Dragging a slider pauses that parameter; Undo/Redo pauses all animations. Animations stop when the browser tab is hidden and never auto-start on reload. Continuous playback is grouped into undo history instead of recording every frame separately.
- Grouped undo/redo for equation edits, sliders, visibility, and graph additions. Use the toolbar or Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z outside text fields. Text fields retain native undo behavior.
- Share links preserve parameter values and still accept original expression-only links.
- AI explanations and curve suggestions, reviewed before adding to the shared graph.

## Extended math syntax

Open **Math guide & examples** in the Manual panel for categorized examples, including on phones. Examples containing definitions and their graphs are added as one undoable action.

| Capability | Example |
| --- | --- |
| Inequalities | `x^2 + y^2 <= 9`, `y > sin(x)`, `0 < x < 3` |
| Domain restrictions | `y = x^2 {-2 <= x <= 2}` |
| Piecewise functions | `y = {x < 0: -x, x >= 0: x^2}` |
| Custom functions | `f(u) = u^3 - 2u`, then `y = f(x)` |
| Named constants | `q = 3`, then `y = q*cos(x)` |
| Lists / families | `L = [1,2,3]`, then `y = L*x`; `[1..5]` |
| Points / point lists | `(1,2)`, `([1,2,3],[3,2,1])` |
| Parametric curves | `(3cos(t),2sin(t)) {0 <= t <= 2pi}` |
| Polar curves | `r = 3cos(4theta)`; `theta` also accepts `θ` |
| 3D surfaces | `z = sin(x)*cos(y)`, `z = (x^2-y^2)/4` |
| First / second derivative | `y = derivative(x^3,x)`; `derivative(x^3,x,x,2)` |
| Function derivative shorthand | Define `f(u)=u^3`, then `y=f'(x)` or `y=f''(x)` |
| Definite integrals | `y = integral(sin(t),t,0,x)` |
| Finite series | `sum(j^2,j,1,10)`; `product(j,j,1,5)` |
| Sequences | `sequence(j^2,j,1,5)` |
| Bracketed roots | `rootOf(t^2-2,t,0,2)` |
| Interval optimization | `argmin((t-3)^2,t,-5,5)`; `argmax(...)` |

- Extra numeric functions include `ln`, `log2`, `log(x,base)`, `cbrt`, `root(x,n)`, `atan2`, `hypot`, `sec`, `csc`, `cot`, `sinc`, inverse hyperbolic trig, `mod`, `factorial`, `binomial`, `deg`, and `rad`. `round(x,digits)` supports up to 12 decimal places.
- List statistics: `mean`, `median`, `stdev` (sample), `variance` (sample), `stdp` (population), `min`, `max`, `sum`, `product`, `length`, `quantile(list,q)` with q in [0,1], and `dot(list,list)`. Arithmetic broadcasts scalars over lists; paired lists must have equal lengths.
- Functions accept one to three distinct argument names. Definitions can refer to later definitions; cycles and duplicate names are rejected. Hiding a definition does not disable its use by other expressions. Slider names `a,b,c,k,m,n`, graph variables, built-in functions/constants, and table-column names cannot be redefined.
- Piecewise branches use first-match semantics; an optional final value is a fallback. Unmatched branches and non-real/undefined values are not plotted. Restriction conditions support comparisons and `and`/`or`; comma-separated restrictions are intersected.
- Parametric t and polar theta default to [0,2π]. Provide explicit finite interval bounds in braces for wider curves. Angles remain radians; `rad(degrees)` converts a degree value.
- Derivatives, integrals, root finding, and optimization are **numerical**, not symbolic. Derivatives support orders 1 and 2. Roots require a continuous residual with opposite endpoint signs (or an endpoint root). `argmin`/`argmax` require a unimodal interval and return the variable location, not a guaranteed global optimum. Discontinuities, high oscillation, ill-conditioned problems, and floating-point limits can defeat numerical methods.
- Safety limits: 500 characters and 250 AST nodes per expression, 256 list values, 1,000 finite-series terms, 512 integral samples, and a 5,000-node evaluation budget. Functions cannot execute code, access properties/indexes, import modules, or recurse.

## Data tables and regression

Use **Add data table** under **Data & regression**. Edit numeric x/y cells, add/remove rows, rename/hide tables, or paste/import two-column CSV/TSV (an optional x,y header is accepted). CSV replaces the selected table's rows as one undoable edit. There are at most six tables with 200 rows each; cells accept finite decimal/scientific notation within ±10¹². Incomplete/invalid pairs are visibly marked or excluded rather than treated as zero.

Complete pairs plot as scatter points and are available as lists `x_1`, `y_1`, etc., so `mean(y_1)` and `(x_1,y_1)` work. These names follow table order and are renumbered when a table is deleted. Table data, regression choices, and visibility are saved locally, included in shared links, and support undo/redo. Large data links may exceed practical browser/messaging URL limits.

Choose **Linear**, **Quadratic**, **Cubic**, **Exponential**, **Logarithmic**, or **Power** to plot a fitted curve and show R². Fits use scaled, reorthogonalized QR least squares; insufficient/rank-deficient data produce a clear error. Logarithmic/power fits require positive x; exponential/power require positive y. Exponential/power models minimize error in log(y), not original-y nonlinear least squares. Displayed R² uses original-y residuals and is undefined for constant-y data. **Add fit equation** adds an editable numeric expression; it is a snapshot, not a live link to later table edits.

AI receives at most the first 50 valid pairs per table, the total valid-pair count, and selected model. It can suggest expressions referencing existing table lists but cannot mutate tables. Full-table statistics should be calculated in the graph, not inferred from a truncated AI sample.

## 3D graphing

Select **3D** at the lower-left of the graph, or enter an explicit surface such as `z = sin(x)*cos(y)`; surface expressions automatically switch to 3D. The math guide has a wave, saddle, Gaussian hill and upper-hemisphere example. Multiple colored surfaces, existing slider animations, custom functions, piecewise expressions and x/y restrictions work in 3D. 2D expressions and data remain saved and reappear when switching back to **2D**.

- Drag to orbit; scroll or pinch to zoom. Right-drag (or two-finger pan) moves the camera target. The home button resets the camera. PNG export captures the active view; video recording supports both 9:16 and 16:9 output.
- **Graph settings** provides **Wireframe**, grid visibility, a shared XY sampling interval and a Z clipping interval. Bounds default to −5…5; apply editable bounds to inspect other regions. Bounds must increase, lie within ±1,000, and span at least 0.001.
- Dimension, surface bounds and wireframe save/share with the workspace and support undo/redo. Camera orbit/zoom/pan and grid visibility remain view-local and are not saved. Legacy workspaces open in 2D.
- 3D requires WebGL2. Unsupported browsers/context loss display an error while preserving access to 2D. Three.js is loaded only when 3D is opened; render buffers and meshes have bounded resolution and are disposed on view changes.
- This is **explicit sampled surface plotting**, not arbitrary 3D geometry: implicit equations such as `x^2+y^2+z^2=9`, solid inequalities, 3D parametric curves/surfaces and volumetric plots are not supported. Undefined/non-real/out-of-Z-range samples become mesh holes. Steep discontinuities and features below the sampling resolution can be missed. `z` is now reserved for surface output.

Angles use radians. `log(x)` is the natural logarithm; `log10(x)` is base ten.
This is not a complete Desmos replacement or an “all mathematics” system. Symbolic simplification/equation solving, arbitrary nonlinear regression, complex-number/matrix algebra, implicit/parametric 3D plotting, probability-distribution tools, infinite sums, full LaTeX math input, and advanced list indexing/comprehensions are not implemented. Implicit tracing, 4-pixel inequality shading, sampled curves/surfaces, and numerical calculus can miss small/rapidly varying features. AI explanations can be incorrect; check important results independently. Camera panning and zooming are not part of expression undo history or saved share links.

## Template notes

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
