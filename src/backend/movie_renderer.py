import asyncio
import base64
import json
import math
import os
import re
import shutil
import socket
import struct
import subprocess
import tempfile
import threading
import time
import urllib.request
import uuid
import wave
from typing import Any, Callable, Dict, List, Optional

import websockets

CHROME_CANDIDATES = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Google Chrome 2.app/Contents/MacOS/Google Chrome",
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
]

ENGINE_CDNS: Dict[str, List[str]] = {
    "three": ["https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js"],
    "p5": ["https://cdn.jsdelivr.net/npm/p5@1.9.4/lib/p5.min.js"],
    "anime": ["https://cdn.jsdelivr.net/npm/animejs@3.2.2/lib/anime.min.js"],
    "rough": ["https://cdn.jsdelivr.net/npm/roughjs@4.6.6/bundled/rough.cjs.min.js"],
    "two": ["https://cdn.jsdelivr.net/npm/two.js@0.8.14/build/two.min.js"],
    "zdog": ["https://cdn.jsdelivr.net/npm/zdog@1.1.3/dist/zdog.dist.min.js"],
    "matter": ["https://cdn.jsdelivr.net/npm/matter-js@0.19.0/build/matter.min.js"],
    "rapier": ["https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js"],
    "d3": ["https://cdn.jsdelivr.net/npm/d3@7/dist/d3.min.js"],
    "jsxgraph": ["https://cdn.jsdelivr.net/npm/jsxgraph@1.8.0/distrib/jsxgraphcore.js"],
    "mermaid": ["https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js"],
    "katex": ["https://cdn.jsdelivr.net/npm/katex@0.16.10/dist/katex.min.js"],
}

_JOBS: Dict[str, Dict[str, Any]] = {}
_JOBS_LOCK = threading.Lock()


def find_chrome_binary() -> Optional[str]:
    for name in ("google-chrome", "chromium", "chromium-browser"):
        found = shutil.which(name)
        if found:
            return found
    for path in CHROME_CANDIDATES:
        if os.path.isfile(path) and os.access(path, os.X_OK):
            return path
    return None


def _pick_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def detect_duration_py(code: str, fallback: float = 5.0) -> float:
    if not code:
        return fallback
    m = re.search(
        r"\b(?:const|let|var)\s+(?:DURATION|TOTAL_DURATION|SCENE_DURATION|MOVIE_DURATION|ANIM_DURATION|CLIP_DURATION|TOTAL_TIME|SCENE_TIME|DUR|FILM_LEN(?:GTH)?)\s*=\s*(\d+(?:\.\d+)?)\b",
        code,
        re.I,
    )
    if m:
        return max(0.5, min(600.0, float(m.group(1))))
    m = re.search(r"\bduration\s*:\s*(\d+(?:\.\d+)?)\b", code)
    if m:
        v = float(m.group(1))
        if 1.0 <= v < 600.0:
            return v
        if 1000.0 <= v <= 600000.0:
            return v / 1000.0
    m = re.search(r"//[^\n]*?\b(\d+(?:\.\d+)?)\s*(?:seconds?|secs?)\b", code, re.I)
    if m:
        return max(0.5, min(600.0, float(m.group(1))))
    return fallback


def _safe_filename(name: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9_-]+", "-", (name or "movie").strip()).strip("-").lower()
    return slug[:60] or "movie"


def _build_scene_html(sc: Dict[str, Any], duration_sec: float) -> str:
    eng = str(sc.get("engine") or "custom_html").lower()
    code = str(sc.get("code") or "")
    extra_scripts: List[str] = []
    extra_styles: List[str] = []

    libs_raw = sc.get("libsJson") or ""
    if libs_raw:
        try:
            parsed = json.loads(libs_raw)
            if isinstance(parsed.get("scripts"), list):
                extra_scripts = [str(u) for u in parsed["scripts"] if u]
            if isinstance(parsed.get("styles"), list):
                extra_styles = [str(u) for u in parsed["styles"] if u]
        except Exception:
            pass

    cdns = list(ENGINE_CDNS.get(eng, [])) + extra_scripts
    scripts_html = "\n".join(f'<script src="{u}"></script>' for u in cdns)
    styles_html = "\n".join(f'<link rel="stylesheet" href="{u}">' for u in extra_styles)
    if eng == "katex":
        styles_html = '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.10/dist/katex.min.css">\n' + styles_html

    if eng == "mermaid":
        body_html = f'<div class="mermaid" style="display:flex;justify-content:center;align-items:center;height:100vh;">{code}</div><script>mermaid.initialize({{startOnLoad:true,theme:"dark"}});</script>'
    elif eng == "katex":
        body_html = f'<div id="math" style="display:flex;justify-content:center;align-items:center;height:100vh;font-size:32px;color:#fff;"></div><script>katex.render({json.dumps(code)}, document.getElementById("math"), {{displayMode:true,throwOnError:false}});</script>'
    elif eng in ("svg", "custom_html"):
        body_html = code
    else:
        body_html = f'<script>try{{\n{code}\n}}catch(e){{window.__sceneError=String(e&&e.stack||e);document.body.innerHTML="<pre style=\\"color:#f87171;padding:16px;font-family:monospace;\\">"+window.__sceneError+"</pre>";}}</script>'

    shim_js = f"""
(function() {{
  const __DURATION_SEC = {duration_sec:.6f};
  const __SAMPLE_RATE = 48000;
  window.__virtMs = 0;
  window.__sceneError = null;
  window.__sceneFinished = false;
  window.__realRaf = window.requestAnimationFrame.bind(window);
  window.__realSetTimeout = window.setTimeout.bind(window);
  window.__realClearTimeout = window.clearTimeout.bind(window);

  // Deterministic virtual clock
  const __origPerfNow = performance.now.bind(performance);
  performance.now = function() {{ return window.__virtMs; }};
  const __dateBase = Date.now();
  Date.now = function() {{ return __dateBase + window.__virtMs; }};

  let __nextRafId = 1;
  const __rafQueue = new Map();
  window.requestAnimationFrame = function(cb) {{
    const id = __nextRafId++;
    __rafQueue.set(id, cb);
    return id;
  }};
  window.cancelAnimationFrame = function(id) {{ __rafQueue.delete(id); }};

  let __nextTimerId = 1;
  const __timers = new Map();
  window.setTimeout = function(fn, delay) {{
    const id = __nextTimerId++;
    const args = Array.prototype.slice.call(arguments, 2);
    const ms = Math.max(0, Number(delay) || 0);
    __timers.set(id, {{ fn: fn, args: args, due: window.__virtMs + ms, interval: 0 }});
    return id;
  }};
  window.clearTimeout = function(id) {{ __timers.delete(id); }};
  window.setInterval = function(fn, delay) {{
    const id = __nextTimerId++;
    const args = Array.prototype.slice.call(arguments, 2);
    const ms = Math.max(1, Number(delay) || 1);
    __timers.set(id, {{ fn: fn, args: args, due: window.__virtMs + ms, interval: ms }});
    return id;
  }};
  window.clearInterval = function(id) {{ __timers.delete(id); }};

  // Studio bridge
  window.Studio = {{
    nextScene: function() {{ window.__sceneFinished = true; }},
    done: function() {{ window.__sceneFinished = true; }}
  }};

  // Offline Web Audio capture (renders frame-accurately at 48kHz stereo)
  window.__offlineAudioCtxs = [];
  const __OrigOffline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (__OrigOffline) {{
    function FakeAudioContext() {{
      const totalFrames = Math.max(__SAMPLE_RATE, Math.ceil((__DURATION_SEC + 0.1) * __SAMPLE_RATE));
      const ctx = new __OrigOffline(2, totalFrames, __SAMPLE_RATE);
      try {{
        Object.defineProperty(ctx, 'currentTime', {{
          get: function() {{ return window.__virtMs / 1000; }},
          configurable: true
        }});
        Object.defineProperty(ctx, 'state', {{
          get: function() {{ return 'running'; }},
          configurable: true
        }});
      }} catch (_) {{}}
      ctx.resume = function() {{ return Promise.resolve(); }};
      ctx.suspend = function() {{ return Promise.resolve(); }};
      ctx.close = function() {{ return Promise.resolve(); }};

      const _origOsc = ctx.createOscillator.bind(ctx);
      ctx.createOscillator = function() {{
        const node = _origOsc();
        const _origStart = node.start.bind(node);
        node.start = function(when) {{
          return _origStart(when === undefined ? ctx.currentTime : Math.max(0, when));
        }};
        return node;
      }};
      const _origBufSrc = ctx.createBufferSource.bind(ctx);
      ctx.createBufferSource = function() {{
        const node = _origBufSrc();
        const _origStart = node.start.bind(node);
        node.start = function(when, offset, dur) {{
          const w = when === undefined ? ctx.currentTime : Math.max(0, when);
          if (dur !== undefined) return _origStart(w, offset || 0, dur);
          if (offset !== undefined) return _origStart(w, offset);
          return _origStart(w);
        }};
        return node;
      }};
      window.__offlineAudioCtxs.push(ctx);
      return ctx;
    }}
    window.AudioContext = FakeAudioContext;
    window.webkitAudioContext = FakeAudioContext;
  }}

  // Ensure WebGL keeps drawing buffer readable & HiDPI crisp
  window.__patchThreeRenderer = function() {{
    if (!window.THREE || window.__threePatched) return;
    window.__threePatched = true;
    const _OrigRen = THREE.WebGLRenderer;
    THREE.WebGLRenderer = function(opts) {{
      const merged = Object.assign({{ antialias: true, preserveDrawingBuffer: true }}, opts || {{}});
      const r = new _OrigRen(merged);
      try {{ r.setPixelRatio(1); }} catch (_) {{}}
      return r;
    }};
    THREE.WebGLRenderer.prototype = _OrigRen.prototype;
  }};

  window.__stepTo = function(targetMs) {{
    window.__virtMs = targetMs;

    // 1. Run due timers (bounded to prevent infinite loops)
    let guard = 0;
    while (guard++ < 120) {{
      const dueList = [];
      __timers.forEach(function(t, id) {{
        if (t.due <= targetMs + 0.001) dueList.push([id, t]);
      }});
      if (!dueList.length) break;
      dueList.sort(function(a, b) {{ return a[1].due - b[1].due; }});
      for (let i = 0; i < dueList.length; i++) {{
        const id = dueList[i][0], t = dueList[i][1];
        if (!__timers.has(id)) continue;
        if (t.interval > 0) t.due += t.interval;
        else __timers.delete(id);
        try {{
          if (typeof t.fn === 'function') t.fn.apply(window, t.args);
        }} catch (_) {{}}
      }}
    }}

    // 2. Run queued animation frames for this exact timestamp
    const batch = Array.from(__rafQueue.values());
    __rafQueue.clear();
    for (let i = 0; i < batch.length; i++) {{
      try {{ batch[i](targetMs); }} catch (_) {{}}
    }}

    // 3. Pin CSS / Web Animations to exact virtual frame time
    try {{
      const anims = document.getAnimations ? document.getAnimations({{ subtree: true }}) : [];
      for (let i = 0; i < anims.length; i++) {{
        const a = anims[i];
        try {{
          a.pause();
          const dur = Number((a.effect && a.effect.getComputedTiming && a.effect.getComputedTiming().duration) || 0);
          const delay = Number((a.effect && a.effect.getComputedTiming && a.effect.getComputedTiming().delay) || 0);
          const iter = Number((a.effect && a.effect.getComputedTiming && a.effect.getComputedTiming().iterations) || 1);
          if (iter === Infinity && dur > 0) {{
            a.currentTime = Math.max(0, targetMs - delay);
          }} else {{
            a.currentTime = Math.max(0, targetMs);
          }}
        }} catch (_) {{}}
      }}
    }} catch (_) {{}}

    return new Promise(function(resolve) {{
      window.__realRaf(function() {{ resolve(true); }});
    }});
  }};

  // Fast-path detector: pure single-canvas scenes skip slow compositor screenshot IPC
  window.__canFastCanvasCapture = function() {{
    const canvases = document.querySelectorAll('canvas');
    if (canvases.length !== 1) return false;
    const c = canvases[0];
    if (c.width < 100 || c.height < 100) return false;
    const children = Array.from(document.body.children).filter(el => {{
      const tag = el.tagName.toLowerCase();
      return tag !== 'script' && tag !== 'style' && tag !== 'canvas';
    }});
    if (children.length > 0) return false;
    return true;
  }};
  window.__fastCaptureJpeg = function(q) {{
    const c = document.querySelector('canvas');
    if (!c) return '';
    try {{
      const dataUrl = c.toDataURL('image/jpeg', q || 0.86);
      const comma = dataUrl.indexOf(',');
      return comma >= 0 ? dataUrl.slice(comma + 1) : '';
    }} catch (_) {{
      return '';
    }}
  }};

  window.__renderAudioWavBase64 = async function() {{
    const ctxs = window.__offlineAudioCtxs || [];
    if (!ctxs.length) return '';
    const buffers = [];
    for (let i = 0; i < ctxs.length; i++) {{
      try {{
        const buf = await ctxs[i].startRendering();
        if (buf && buf.length > 0) buffers.push(buf);
      }} catch (_) {{}}
    }}
    if (!buffers.length) return '';
    const sr = __SAMPLE_RATE;
    const totalLen = Math.max.apply(null, buffers.map(b => b.length));
    const mixL = new Float32Array(totalLen);
    const mixR = new Float32Array(totalLen);
    for (const b of buffers) {{
      const chL = b.getChannelData(0);
      const chR = b.numberOfChannels > 1 ? b.getChannelData(1) : chL;
      for (let i = 0; i < b.length; i++) {{
        mixL[i] += chL[i];
        mixR[i] += chR[i];
      }}
    }}
    const dataBytes = totalLen * 4;
    const ab = new ArrayBuffer(44 + dataBytes);
    const dv = new DataView(ab);
    const writeStr = (off, s) => {{ for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)); }};
    writeStr(0, 'RIFF'); dv.setUint32(4, 36 + dataBytes, true);
    writeStr(8, 'WAVE'); writeStr(12, 'fmt '); dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true); dv.setUint16(22, 2, true);
    dv.setUint32(24, sr, true); dv.setUint32(28, sr * 4, true);
    dv.setUint16(32, 4, true); dv.setUint16(34, 16, true);
    writeStr(36, 'data'); dv.setUint32(40, dataBytes, true);
    let offset = 44;
    for (let i = 0; i < totalLen; i++) {{
      const l = Math.max(-1, Math.min(1, mixL[i]));
      const r = Math.max(-1, Math.min(1, mixR[i]));
      dv.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7FFF, true); offset += 2;
      dv.setInt16(offset, r < 0 ? r * 0x8000 : r * 0x7FFF, true); offset += 2;
    }}
    const bytes = new Uint8Array(ab);
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {{
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }}
    return btoa(bin);
  }};
}})();
"""

    return f"""<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
{styles_html}
{scripts_html}
<script>{shim_js}</script>
<script>window.__patchThreeRenderer && window.__patchThreeRenderer();</script>
<style>
  html, body {{
    margin: 0; padding: 0; width: 100%; height: 100%;
    overflow: hidden; background: #050505; color: #f3f4f6;
  }}
  canvas {{ width: 100% !important; height: 100% !important; display: block !important; }}
</style>
</head>
<body>
{body_html}
</body>
</html>"""


class _CDPClient:
    def __init__(self, ws_url: str):
        self.ws_url = ws_url
        self.ws = None
        self._id = 0

    async def __aenter__(self):
        self.ws = await websockets.connect(self.ws_url, max_size=64 * 1024 * 1024, ping_interval=None)
        return self

    async def __aexit__(self, *args):
        if self.ws:
            try:
                await self.ws.close()
            except Exception:
                pass

    async def call(self, method: str, params: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        self._id += 1
        req_id = self._id
        payload = {"id": req_id, "method": method, "params": params or {}}
        await self.ws.send(json.dumps(payload))
        while True:
            raw = await self.ws.recv()
            msg = json.loads(raw)
            if msg.get("id") == req_id:
                if "error" in msg:
                    raise RuntimeError(f"CDP {method} failed: {msg['error']}")
                return msg.get("result", {})

    async def eval_js(self, expr: str, await_promise: bool = False) -> Any:
        res = await self.call(
            "Runtime.evaluate",
            {"expression": expr, "awaitPromise": await_promise, "returnByValue": True},
        )
        if "exceptionDetails" in res:
            desc = res["exceptionDetails"].get("exception", {}).get("description") or res["exceptionDetails"].get("text")
            raise RuntimeError(f"JS error: {desc}")
        return res.get("result", {}).get("value")


def _wait_for_cdp_ws(port: int, timeout: float = 15.0) -> str:
    deadline = time.time() + timeout
    url = f"http://127.0.0.1:{port}/json/list"
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=1.5) as resp:
                targets = json.loads(resp.read().decode("utf-8"))
                for t in targets:
                    if t.get("type") == "page" and t.get("webSocketDebuggerUrl"):
                        return str(t["webSocketDebuggerUrl"])
        except Exception:
            time.sleep(0.15)
    raise RuntimeError("Headless Chrome DevTools endpoint did not start in time")


async def _render_single_scene(
    chrome_bin: str,
    ffmpeg_bin: str,
    scene_url: str,
    out_mp4_path: str,
    tmp_dir: str,
    width: int,
    height: int,
    fps: int,
    duration_sec: float,
    on_frame: Callable[[int, int], None],
    is_cancelled: Callable[[], bool],
) -> None:
    port = _pick_free_port()
    profile_dir = tempfile.mkdtemp(prefix="xtra_chrome_", dir=tmp_dir)
    # Use hardware GPU (Intel/Apple OpenGL ANGLE) for 5-20x faster WebGL rendering on macOS
    chrome_cmd = [
        chrome_bin,
        "--headless=new",
        f"--remote-debugging-port={port}",
        f"--user-data-dir={profile_dir}",
        f"--window-size={width},{height}",
        "--enable-gpu",
        "--use-gl=angle",
        "--use-angle=gl",
        "--enable-gpu-rasterization",
        "--disable-gpu-sandbox",
        "--ignore-gpu-blocklist",
        "--no-sandbox",
        "--disable-dev-shm-usage",
        "--hide-scrollbars",
        "--mute-audio",
        "--disable-background-timer-throttling",
        "--disable-renderer-backgrounding",
        "--disable-backgrounding-occluded-windows",
        "--no-first-run",
        "--no-default-browser-check",
        "about:blank",
    ]
    chrome_proc = subprocess.Popen(chrome_cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    wav_path = os.path.join(tmp_dir, f"audio_{uuid.uuid4().hex[:8]}.wav")
    video_only_path = os.path.join(tmp_dir, f"vid_{uuid.uuid4().hex[:8]}.mp4")
    ff_vid_proc: Optional[subprocess.Popen] = None

    try:
        ws_url = _wait_for_cdp_ws(port)
        # Start ffmpeg piping JPEG frames directly into H.264 encoder (zero disk frame spam, encodes in parallel)
        ff_vid_cmd = [
            ffmpeg_bin, "-y",
            "-loglevel", "error",
            "-f", "image2pipe", "-vcodec", "mjpeg", "-framerate", str(fps), "-i", "-",
            "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
            "-movflags", "+faststart",
            video_only_path,
        ]
        ff_vid_proc = subprocess.Popen(ff_vid_cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)

        async with _CDPClient(ws_url) as cdp:
            await cdp.call("Page.enable")
            await cdp.call("Runtime.enable")
            await cdp.call(
                "Emulation.setDeviceMetricsOverride",
                {"width": width, "height": height, "deviceScaleFactor": 1, "mobile": False},
            )
            await cdp.call("Page.navigate", {"url": scene_url})

            # Wait for load + ES modules + external CDN scripts
            for _ in range(180):
                if is_cancelled():
                    raise RuntimeError("Render cancelled")
                ready = await cdp.eval_js("document.readyState === 'complete' && typeof window.__stepTo === 'function' && (window.__sceneReady !== false)")
                if ready:
                    break
                await asyncio.sleep(0.08)

            await asyncio.sleep(0.15)
            use_fast_canvas = False
            try:
                use_fast_canvas = bool(await cdp.eval_js("window.__canFastCanvasCapture && window.__canFastCanvasCapture()"))
            except Exception:
                use_fast_canvas = False

            total_frames = max(1, int(math.ceil(duration_sec * fps)))
            for fi in range(total_frames):
                if is_cancelled():
                    raise RuntimeError("Render cancelled")
                t_ms = (fi * 1000.0) / fps
                await cdp.eval_js(f"window.__stepTo({t_ms:.3f})", await_promise=True)
                img_b64 = ""
                if use_fast_canvas:
                    img_b64 = await cdp.eval_js("window.__fastCaptureJpeg(0.86)") or ""
                    if not img_b64:
                        use_fast_canvas = False
                if not img_b64:
                    shot = await cdp.call(
                        "Page.captureScreenshot",
                        {"format": "jpeg", "quality": 86, "optimizeForSpeed": True, "fromSurface": True},
                    )
                    img_b64 = shot["data"]
                if ff_vid_proc and ff_vid_proc.stdin:
                    ff_vid_proc.stdin.write(base64.b64decode(img_b64))
                on_frame(fi + 1, total_frames)

            # Render offline Web Audio buffer into stereo 48kHz WAV
            has_audio = False
            try:
                wav_b64 = await cdp.eval_js("window.__renderAudioWavBase64()", await_promise=True)
                if wav_b64:
                    with open(wav_path, "wb") as wf:
                        wf.write(base64.b64decode(wav_b64))
                    has_audio = os.path.getsize(wav_path) > 44
            except Exception:
                has_audio = False

        if ff_vid_proc and ff_vid_proc.stdin:
            ff_vid_proc.stdin.close()
            ff_err = ff_vid_proc.stderr.read().decode("utf-8", errors="ignore") if ff_vid_proc.stderr else ""
            ff_rc = ff_vid_proc.wait(timeout=180)
            ff_vid_proc = None
            if ff_rc != 0 or not os.path.exists(video_only_path):
                raise RuntimeError(f"ffmpeg video pipe failed: {ff_err[-300:]}")

        # Mux audio (or silent stereo track for clean multi-scene concat) without re-encoding video
        if has_audio:
            mux_cmd = [
                ffmpeg_bin, "-y", "-loglevel", "error",
                "-i", video_only_path,
                "-i", wav_path,
                "-c:v", "copy",
                "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
                "-shortest",
                "-movflags", "+faststart",
                out_mp4_path,
            ]
        else:
            mux_cmd = [
                ffmpeg_bin, "-y", "-loglevel", "error",
                "-i", video_only_path,
                "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000",
                "-c:v", "copy",
                "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
                "-shortest",
                "-movflags", "+faststart",
                out_mp4_path,
            ]
        proc = subprocess.run(mux_cmd, capture_output=True, text=True, timeout=180)
        if proc.returncode != 0 or not os.path.exists(out_mp4_path):
            raise RuntimeError(f"ffmpeg audio mux failed: {(proc.stderr or '')[-300:]}")
    finally:
        if ff_vid_proc is not None:
            try:
                ff_vid_proc.kill()
            except Exception:
                pass
        try:
            chrome_proc.terminate()
            chrome_proc.wait(timeout=3)
        except Exception:
            try:
                chrome_proc.kill()
            except Exception:
                pass
        shutil.rmtree(profile_dir, ignore_errors=True)
        for p in (wav_path, video_only_path):
            if os.path.exists(p):
                try:
                    os.remove(p)
                except Exception:
                    pass


def _update_job(job_id: str, **fields: Any) -> None:
    with _JOBS_LOCK:
        job = _JOBS.get(job_id)
        if job:
            job.update(fields)


def _run_render_job(job_id: str, payload: Dict[str, Any]) -> None:
    chrome_bin = find_chrome_binary()
    ffmpeg_bin = shutil.which("ffmpeg")
    if not chrome_bin:
        _update_job(job_id, state="error", error="Chrome/Chromium not found on server")
        return
    if not ffmpeg_bin:
        _update_job(job_id, state="error", error="ffmpeg not found on server")
        return

    tmp_dir = tempfile.mkdtemp(prefix="xtra_render_")
    scenes = payload.get("scenes") or []
    width = max(320, min(3840, int(payload.get("width") or 1280)))
    height = max(240, min(2160, int(payload.get("height") or 720)))
    width -= width % 2
    height -= height % 2
    fps = max(12, min(60, int(payload.get("fps") or 30)))
    title = _safe_filename(str(payload.get("title") or "movie"))

    durations = [
        max(0.5, float(sc.get("duration") or 0) or detect_duration_py(str(sc.get("code") or ""), 5.0))
        for sc in scenes
    ]
    scene_frame_counts = [max(1, int(math.ceil(d * fps))) for d in durations]
    grand_total_frames = sum(scene_frame_counts)
    start_ts = time.time()

    _update_job(
        job_id,
        tmpDir=tmp_dir,
        filename=f"{title}.mp4",
        state="rendering",
        totalFrames=grand_total_frames,
        sceneCount=len(scenes),
        width=width,
        height=height,
        fps=fps,
    )

    def is_cancelled() -> bool:
        with _JOBS_LOCK:
            return bool(_JOBS.get(job_id, {}).get("cancelled"))

    try:
        scene_mp4s: List[str] = []
        frames_done_before = 0

        for idx, sc in enumerate(scenes):
            if is_cancelled():
                raise RuntimeError("Render cancelled")
            dur = durations[idx]
            sc_title = str(sc.get("title") or f"Scene {idx + 1:02d}")
            html_path = os.path.join(tmp_dir, f"scene_{idx + 1:02d}.html")
            mp4_path = os.path.join(tmp_dir, f"scene_{idx + 1:02d}.mp4")

            with open(html_path, "w", encoding="utf-8") as hf:
                hf.write(_build_scene_html(sc, dur))

            with _JOBS_LOCK:
                job = _JOBS.get(job_id)
                if job is not None:
                    job.setdefault("sceneHtmlPaths", {})[str(idx + 1)] = html_path

            # Serve via local FastAPI origin so ES modules (/engines/...) & BVH assets load with zero CORS issues
            scene_url = f"http://127.0.0.1:8000/api/movie/render-page/{job_id}/{idx + 1}"

            def on_frame(fi: int, total_fi: int, _idx: int = idx, _title: str = sc_title, _base: int = frames_done_before):
                done = _base + fi
                elapsed = max(0.01, time.time() - start_ts)
                pct = min(92.0, (done / max(1, grand_total_frames)) * 92.0)
                eta = (elapsed / max(1, done)) * max(0, grand_total_frames - done)
                _update_job(
                    job_id,
                    stage=f"Rendering Scene {_idx + 1:02d}/{len(scenes):02d} · {_title}",
                    sceneIdx=_idx,
                    sceneTitle=_title,
                    frame=done,
                    pct=round(pct, 1),
                    elapsedSec=round(elapsed, 1),
                    etaSec=round(eta, 1),
                )

            asyncio.run(
                _render_single_scene(
                    chrome_bin=chrome_bin,
                    ffmpeg_bin=ffmpeg_bin,
                    scene_url=scene_url,
                    out_mp4_path=mp4_path,
                    tmp_dir=tmp_dir,
                    width=width,
                    height=height,
                    fps=fps,
                    duration_sec=dur,
                    on_frame=on_frame,
                    is_cancelled=is_cancelled,
                )
            )
            frames_done_before += scene_frame_counts[idx]
            scene_mp4s.append(mp4_path)

        if is_cancelled():
            raise RuntimeError("Render cancelled")

        _update_job(job_id, stage="Stitching final MP4…", pct=95.0)
        final_mp4 = os.path.join(tmp_dir, f"{title}.mp4")

        if len(scene_mp4s) == 1:
            shutil.copyfile(scene_mp4s[0], final_mp4)
        else:
            list_path = os.path.join(tmp_dir, "concat.txt")
            with open(list_path, "w", encoding="utf-8") as lf:
                for p in scene_mp4s:
                    lf.write(f"file '{p}'\n")
            concat_cmd = [
                ffmpeg_bin, "-y",
                "-f", "concat", "-safe", "0", "-i", list_path,
                "-c", "copy", "-movflags", "+faststart",
                final_mp4,
            ]
            proc = subprocess.run(concat_cmd, capture_output=True, text=True, timeout=180)
            if proc.returncode != 0 or not os.path.exists(final_mp4):
                # Re-encode fallback if stream parameters differed
                re_cmd = [
                    ffmpeg_bin, "-y",
                    "-f", "concat", "-safe", "0", "-i", list_path,
                    "-c:v", "libx264", "-preset", "fast", "-crf", "18", "-pix_fmt", "yuv420p",
                    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
                    "-movflags", "+faststart",
                    final_mp4,
                ]
                proc2 = subprocess.run(re_cmd, capture_output=True, text=True, timeout=300)
                if proc2.returncode != 0 or not os.path.exists(final_mp4):
                    raise RuntimeError(f"ffmpeg concat failed: {(proc2.stderr or '')[-300:]}")

        size_mb = round(os.path.getsize(final_mp4) / (1024 * 1024), 2)
        elapsed_total = round(time.time() - start_ts, 1)
        _update_job(
            job_id,
            state="done",
            stage="Ready to download",
            pct=100.0,
            outputPath=final_mp4,
            fileSizeMb=size_mb,
            elapsedSec=elapsed_total,
            etaSec=0.0,
        )
    except Exception as exc:
        cancelled = is_cancelled()
        _update_job(
            job_id,
            state="cancelled" if cancelled else "error",
            stage="Cancelled" if cancelled else "Render failed",
            error=str(exc),
        )
        shutil.rmtree(tmp_dir, ignore_errors=True)


def start_render_job(payload: Dict[str, Any]) -> str:
    scenes = payload.get("scenes") or []
    if not scenes:
        raise ValueError("No scenes provided to render")
    job_id = uuid.uuid4().hex[:12]
    with _JOBS_LOCK:
        _JOBS[job_id] = {
            "jobId": job_id,
            "state": "queued",
            "stage": "Launching headless Chrome…",
            "pct": 0.0,
            "frame": 0,
            "totalFrames": 0,
            "sceneIdx": 0,
            "sceneCount": len(scenes),
            "sceneTitle": "",
            "elapsedSec": 0.0,
            "etaSec": None,
            "fileSizeMb": None,
            "filename": "movie.mp4",
            "cancelled": False,
            "error": None,
        }
    t = threading.Thread(target=_run_render_job, args=(job_id, payload), daemon=True)
    t.start()
    return job_id


def get_render_job(job_id: str) -> Optional[Dict[str, Any]]:
    with _JOBS_LOCK:
        job = _JOBS.get(job_id)
        if not job:
            return None
        return {k: v for k, v in job.items() if k not in ("tmpDir", "outputPath", "sceneHtmlPaths")}


def get_render_scene_html(job_id: str, scene_num: int) -> Optional[str]:
    with _JOBS_LOCK:
        job = _JOBS.get(job_id)
        if not job:
            return None
        path = (job.get("sceneHtmlPaths") or {}).get(str(scene_num))
    if not path or not os.path.exists(path):
        return None
    with open(path, "r", encoding="utf-8") as f:
        return f.read()


def cancel_render_job(job_id: str) -> bool:
    with _JOBS_LOCK:
        job = _JOBS.get(job_id)
        if not job:
            return False
        job["cancelled"] = True
        return True


def pop_render_output(job_id: str) -> Optional[Dict[str, str]]:
    with _JOBS_LOCK:
        job = _JOBS.get(job_id)
        if not job or job.get("state") != "done" or not job.get("outputPath"):
            return None
        return {
            "outputPath": str(job["outputPath"]),
            "filename": str(job.get("filename") or "movie.mp4"),
            "tmpDir": str(job.get("tmpDir") or ""),
        }

