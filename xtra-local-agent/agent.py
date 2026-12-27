import os
import subprocess
import tempfile
import sys
import re
import glob
import json
import shutil
import time
from typing import Optional, List

# --- AUTO-BOOTSTRAP AGENT DEPENDENCIES IF MISSING ---
REQUIRED_BOOTSTRAP_PKGS = ["fastapi", "uvicorn", "pydantic"]
missing = []
for pkg in REQUIRED_BOOTSTRAP_PKGS:
    try:
        __import__(pkg)
    except ImportError:
        missing.append(pkg)

if missing:
    print(f"📦 [XtraPath Agent] Installing required agent packages ({', '.join(missing)})...")
    try:
        subprocess.check_call([sys.executable, "-m", "pip", "install", *missing])
        print("✅ [XtraPath Agent] Packages installed successfully!")
    except Exception as e:
        print(f"❌ Error auto-installing packages: {e}")
        sys.exit(1)

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from fastapi.responses import FileResponse

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.middleware("http")
async def add_pna_and_cors_headers(request: Request, call_next):
    if request.method == "OPTIONS":
        response = Response(status_code=200)
    else:
        response = await call_next(request)
    response.headers["Access-Control-Allow-Private-Network"] = "true"
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Methods"] = "*"
    response.headers["Access-Control-Allow-Headers"] = "*"
    response.headers["Access-Control-Expose-Headers"] = "X-XtraBook-Warnings"
    return response

class ExecuteRequest(BaseModel):
    task_type: str # e.g., "manim", "latex"
    code: str
    render_mode: Optional[str] = "full"
    engine: Optional[str] = "pdflatex"

def find_tex_binary(bin_name: str = "pdflatex") -> Optional[str]:
    found = shutil.which(bin_name)
    if found:
        return found
    for candidate in (f"/Library/TeX/texbin/{bin_name}", f"/usr/local/bin/{bin_name}", f"/usr/bin/{bin_name}"):
        if os.path.exists(candidate):
            return candidate
    return None

def find_pdflatex_bin() -> Optional[str]:
    return find_tex_binary("pdflatex")

def extract_latex_warnings(log_text: str) -> List[str]:
    warnings: List[str] = []
    for line in (log_text or "").splitlines():
        s = line.strip()
        if "float specifier changed to" in s:
            continue
        if "Overfull \\hbox" in s:
            m_pt = re.search(r"([0-9.]+)pt too wide", s)
            if m_pt and float(m_pt.group(1)) < 3.0:
                continue
            warnings.append(s)
        elif any(tok in s for tok in ("Reference `", "Citation `", "LaTeX Warning:")):
            warnings.append(s)
        if len(warnings) >= 15:
            break
    return warnings

def prune_local_outputs(output_dir: str, keep_latest: int = 15):
    try:
        pdfs = sorted(glob.glob(os.path.join(output_dir, "xtrabook_*.pdf")), key=os.path.getmtime, reverse=True)
        for old_pdf in pdfs[keep_latest:]:
            os.remove(old_pdf)
    except Exception:
        pass

@app.get("/")
@app.get("/health")
def health_check():
    return {"status": "ok", "message": "XtraPath Local Agent is active and running!"}

def check_and_install_dependency(task_type: str, code: str = ""):
    if task_type == "manim":
        try:
            # Check if manim is installed
            subprocess.run(["manim", "--version"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True)
            print("✅ Manim is already installed.")
        except (subprocess.CalledProcessError, FileNotFoundError):
            print("⏳ Manim not found. Auto-installing... (this may take a minute)")
            try:
                subprocess.run([sys.executable, "-m", "pip", "install", "manim"], check=True)
                print("✅ Manim successfully installed!")
            except subprocess.CalledProcessError as e:
                raise HTTPException(status_code=500, detail=f"Failed to auto-install manim: {str(e)}")
        
        # Auto-detect voiceover and TTS packages
        if "manim_voiceover" in code:
            try:
                __import__("manim_voiceover")
            except ImportError:
                print("⏳ Auto-installing manim-voiceover...")
                subprocess.run([sys.executable, "-m", "pip", "install", "manim-voiceover"], check=True)
        if "edge_tts" in code:
            try:
                __import__("edge_tts")
            except ImportError:
                print("⏳ Auto-installing edge-tts...")
                subprocess.run([sys.executable, "-m", "pip", "install", "edge-tts"], check=True)
    
    elif task_type == "latex":
        if not find_pdflatex_bin():
            raise HTTPException(status_code=500, detail="pdflatex is not installed on this machine. Please install it manually (e.g. MacTeX, TeXLive, or MiKTeX).")


@app.post("/execute")
async def execute_task(req: ExecuteRequest):
    print(f"\n--- Received Task: {req.task_type} ---")
    
    # 1. Check and Auto-Install Dependencies
    check_and_install_dependency(req.task_type, req.code)
    
    # 2. Execute Task
    if req.task_type == "manim":
        has_import = "from manim import" in req.code
        has_scene = re.search(r"class\s+\w+\(.*\):", req.code)
        scene_name = "GeneratedScene"

        if not has_scene:
            lines = req.code.splitlines()
            indented_lines = ["        " + line for line in lines]
            indented_body = "\n".join(indented_lines)
            processed_code = f"from manim import *\n\nclass GeneratedScene(Scene):\n    def construct(self):\n{indented_body}\n        self.wait(1)"
        else:
            processed_code = req.code
            if not has_import:
                processed_code = "from manim import *\n" + processed_code
            match = re.search(r"class\s+(\w+)\(.*\):", processed_code)
            if match:
                scene_name = match.group(1)

        # Robust Auto-Sanitization & Compatibility Polyfills for Manim CE
        def _sanitize_title(m):
            return re.sub(r"(?<!\\)&", "and", m.group(0))

        processed_code = re.sub(r"Title\s*\([^)]*\)", _sanitize_title, processed_code)

        compat_polyfill = """
try:
    if not hasattr(Axes, "get_tangent_line"):
        def _axes_get_tangent_line(self, x, graph, length=3.6, color=PINK, stroke_width=3, **kwargs):
            dx = 1e-4
            p1 = graph.underlying_function(x - dx)
            p2 = graph.underlying_function(x + dx)
            slope = (p2 - p1) / (2 * dx)
            pt1 = self.c2p(x - 0.5, graph.underlying_function(x) - slope * 0.5)
            pt2 = self.c2p(x + 0.5, graph.underlying_function(x) + slope * 0.5)
            return Line(pt1, pt2, color=color, stroke_width=stroke_width, **kwargs).set_length(length)
        Axes.get_tangent_line = _axes_get_tangent_line
except Exception:
    pass
"""
        if "from manim import *" in processed_code:
            processed_code = processed_code.replace("from manim import *", "from manim import *\n" + compat_polyfill, 1)
        else:
            processed_code = compat_polyfill + "\n" + processed_code

        # Create a temporary directory and file
        with tempfile.TemporaryDirectory() as temp_dir:
            temp_py = os.path.join(temp_dir, "temp_scene.py")
            with open(temp_py, "w", encoding="utf-8") as f:
                f.write(processed_code)
            
            print("🎥 Rendering Manim Scene...")
            try:
                result = subprocess.run(
                    ["manim", temp_py, scene_name, "-ql", "--media_dir", temp_dir],
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                    text=True
                )
                if result.returncode != 0:
                    print("❌ Manim Error:", result.stderr)
                    raise HTTPException(status_code=500, detail=f"Manim Error:\n{result.stderr}")
                
                print("✅ Render Complete!")
                
                # Robust recursive search for final compiled .mp4 (supports all resolutions and voiceover)
                candidate_videos = []
                for root, _, files in os.walk(temp_dir):
                    if "partial_movie_files" in root:
                        continue
                    for f in files:
                        if f.endswith(".mp4"):
                            full_p = os.path.join(root, f)
                            candidate_videos.append((os.path.getsize(full_p), full_p, f))
                
                if not candidate_videos:
                    raise HTTPException(status_code=500, detail="Manim executed but no final .mp4 video was produced.")
                
                # Pick largest .mp4 file (the full stitched scene)
                candidate_videos.sort(key=lambda x: x[0], reverse=True)
                final_video_path = candidate_videos[0][1]
                video_filename = candidate_videos[0][2]
                
                output_dir = os.path.join(os.getcwd(), "xtra_outputs")
                os.makedirs(output_dir, exist_ok=True)
                final_dest = os.path.join(output_dir, video_filename)
                shutil.copy2(final_video_path, final_dest)
                
                return FileResponse(final_dest, media_type="video/mp4", filename=video_filename)

            except HTTPException:
                raise
            except Exception as e:
                raise HTTPException(status_code=500, detail=f"Execution error: {str(e)}")

    elif req.task_type == "latex":
        tex_engine = (getattr(req, "engine", "pdflatex") or "pdflatex").lower()
        if tex_engine not in ("pdflatex", "xelatex", "lualatex"):
            tex_engine = "pdflatex"
        engine_bin = find_tex_binary(tex_engine)
        if not engine_bin:
            raise HTTPException(status_code=500, detail=f"{tex_engine} not found. Install MacTeX, TeX Live, or MiKTeX.")
        is_full_book = getattr(req, "render_mode", "full") != "chapter"
        with tempfile.TemporaryDirectory() as temp_dir:
            temp_tex = os.path.join(temp_dir, "document.tex")
            tex_source = req.code
            with open(temp_tex, "w", encoding="utf-8") as f:
                f.write(tex_source)

            cmd = [engine_bin, "-interaction=nonstopmode", "-no-shell-escape", "-output-directory", temp_dir, temp_tex]
            print(f"📄 Compiling LaTeX ({'full' if is_full_book else 'chapter'}) with {engine_bin}...")
            try:
                result = subprocess.run(cmd, cwd=temp_dir, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=None)
                if result.returncode == 0 and is_full_book:
                    m_pages = re.search(r"Output written on .*?\((\d+)\s+pages?", result.stdout or "")
                    if m_pages and "\\documentclass" in tex_source:
                        p_cnt = int(m_pages.group(1))
                        needed = 1.125 if p_cnt >= 501 else (1.0 if p_cnt >= 301 else (0.875 if p_cnt >= 151 else 0.75))
                        m_in = re.search(r"inner=([0-9.]+)in", tex_source)
                        if m_in and float(m_in.group(1)) + 1e-6 < needed and "paperwidth=8.625in" not in tex_source:
                            tex_source = re.sub(r"inner=[0-9.]+in", f"inner={needed:.3f}in", tex_source, count=1)
                            with open(temp_tex, "w", encoding="utf-8") as f:
                                f.write(tex_source)
                            result = subprocess.run(cmd, cwd=temp_dir, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=None)

                    aux_path = os.path.join(temp_dir, "document.aux")
                    bibtex_bin = find_tex_binary("bibtex")
                    if bibtex_bin and os.path.exists(aux_path):
                        with open(aux_path, "r", encoding="utf-8", errors="ignore") as af:
                            aux_txt = af.read()
                        if "\\citation" in aux_txt or "\\bibdata" in aux_txt:
                            subprocess.run([bibtex_bin, "document"], cwd=temp_dir, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=60)

                    idx_path = os.path.join(temp_dir, "document.idx")
                    makeidx_bin = find_tex_binary("makeindex")
                    if makeidx_bin and os.path.exists(idx_path) and os.path.getsize(idx_path) > 0:
                        subprocess.run([makeidx_bin, "document.idx"], cwd=temp_dir, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=60)

                    result = subprocess.run(cmd, cwd=temp_dir, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=None)
                    log_p2 = result.stdout or ""
                    if result.returncode == 0 and any(tok in log_p2 for tok in ("Rerun to get", "Label(s) may have changed", "Rerun LaTeX")):
                        result = subprocess.run(cmd, cwd=temp_dir, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=None)

                pdf_path = os.path.join(temp_dir, "document.pdf")
                if not result or result.returncode != 0 or not os.path.exists(pdf_path):
                    stdout_txt = (result.stdout if result else "") or ""
                    err_lines = [ln for ln in stdout_txt.splitlines() if "!" in ln or "Error" in ln][:12]
                    err_logs = "\n".join(err_lines) if err_lines else stdout_txt[-1000:]
                    print("❌ LaTeX Error:", err_logs)
                    raise HTTPException(status_code=500, detail=f"LaTeX compilation failed:\n{err_logs}")

                print("✅ PDF Compile Complete!")
                output_dir = os.path.join(os.getcwd(), "xtra_outputs")
                os.makedirs(output_dir, exist_ok=True)
                prune_local_outputs(output_dir, keep_latest=15)
                pdf_filename = f"xtrabook_{int(time.time())}.pdf"
                final_dest = os.path.join(output_dir, pdf_filename)
                shutil.copy2(pdf_path, final_dest)

                warnings = extract_latex_warnings(result.stdout or "")
                return FileResponse(
                    final_dest,
                    media_type="application/pdf",
                    filename=pdf_filename,
                    headers={"X-XtraBook-Warnings": json.dumps(warnings)},
                )

            except HTTPException:
                raise
            except Exception as e:
                raise HTTPException(status_code=500, detail=f"LaTeX execution error: {str(e)}")

    else:
        raise HTTPException(status_code=400, detail=f"Unsupported task_type: {req.task_type}")

if __name__ == "__main__":
    import uvicorn
    print("🚀 Starting XtraPath Local Agent on http://localhost:8989")
    uvicorn.run(app, host="0.0.0.0", port=8989)
