import argparse
import json
import math
import re
from pathlib import Path
from PIL import Image, ImageDraw


BANK_PATH = Path('src/engines/cartoon_studio/bvhStickmanBank.js')


def load_clips(bank_path=BANK_PATH):
    txt = Path(bank_path).read_text(encoding='utf-8')
    match = re.search(r'export const BVH_CLIPS = (\{.*?\});\n', txt, re.S)
    if not match:
        raise RuntimeError(f'Could not parse BVH_CLIPS from {bank_path}')
    return json.loads(match.group(1))


def joint_xy(fr, keys, joint):
    idx = keys.index(joint) * 2
    return fr[idx], fr[idx + 1]


def analyze_clip(name, clip):
    keys = clip['keys']
    frames = clip['frames']
    fps = clip['fps']
    dur = clip['duration']
    results = {}

    for j in ['lh', 'rh', 'lf', 'rf']:
        ref = 'hips' if j in ('lf', 'rf') else 'neck'
        best_pos = (-1e9, 0, 0.0, 0.0)
        best_neg = (1e9, 0, 0.0, 0.0)
        for i, fr in enumerate(frames):
            jx, jy = joint_xy(fr, keys, j)
            rx, _ = joint_xy(fr, keys, ref)
            dx = jx - rx
            if dx > best_pos[0]:
                best_pos = (dx, i, jx, jy)
            if dx < best_neg[0]:
                best_neg = (dx, i, jx, jy)
        results[j] = {
            'pos': {'dx': round(best_pos[0], 1), 't': round(best_pos[1] / fps, 2), 'x': round(best_pos[2], 1), 'y': round(best_pos[3], 1)},
            'neg': {'dx': round(best_neg[0], 1), 't': round(best_neg[1] / fps, 2), 'x': round(best_neg[2], 1), 'y': round(best_neg[3], 1)},
        }

    # Find dominant strike limb and facing direction by max absolute horizontal reach.
    best_limb = None
    best_mag = -1
    for j, info in results.items():
        for sign in ('pos', 'neg'):
            mag = abs(info[sign]['dx'])
            if mag > best_mag:
                best_mag = mag
                best_limb = (j, sign, info[sign])

    j, sign, peak = best_limb
    start_t = max(0.0, round(peak['t'] - 0.38, 2))
    end_t = min(round(dur, 2), round(peak['t'] + 0.42, 2))
    print(f'Clip: {name}  fps={fps}  dur={dur:.2f}s  frames={len(frames)}')
    for limb, info in results.items():
        print(f'  {limb}: +{info["pos"]["dx"]:5.1f}@{info["pos"]["t"]:.2f}s  |  {info["neg"]["dx"]:6.1f}@{info["neg"]["t"]:.2f}s')
    print('\nSuggested STRIKE_MOVES entry:')
    snippet = {
        'clip': name,
        'start': start_t,
        'peak': peak['t'],
        'end': end_t,
        'speed': 1.0,
        'joint': j,
        'reach': peak['dx'],
        'impactHeight': round(-peak['y']),
    }
    print(f'  {name}Strike: {json.dumps(snippet)},')


def render_strip(name, clip, out_path, cols=10, start=0.0, end=None):
    keys = clip['keys']
    frames = clip['frames']
    fps = clip['fps']
    n = len(frames)
    t_end = clip['duration'] if end is None else min(clip['duration'], end)
    tile_w, tile_h = 156, 178
    img = Image.new('RGB', (cols * tile_w, tile_h), (242, 232, 212))
    dr = ImageDraw.Draw(img)

    for col in range(cols):
        t = start + (t_end - start) * col / max(1, cols - 1)
        idx = min(n - 1, max(0, int(round(t * fps))))
        fr = frames[idx]
        cx = col * tile_w + tile_w // 2
        cy = tile_h - 24
        sc = 0.62
        dr.line([(col * tile_w + 8, cy), ((col + 1) * tile_w - 8, cy)], fill=(120, 105, 90), width=1)

        def pt(k):
            x, y = joint_xy(fr, keys, k)
            return (cx + x * sc, cy + y * sc)

        bones = [
            ('hips', 'lk', (245, 158, 11)), ('lk', 'lf', (245, 158, 11)),
            ('hips', 'rk', (217, 119, 6)), ('rk', 'rf', (217, 119, 6)),
            ('hips', 'spine', (250, 204, 21)), ('spine', 'neck', (250, 204, 21)),
            ('neck', 'le', (234, 88, 12)), ('le', 'lh', (234, 88, 12)),
            ('neck', 're', (37, 99, 235)), ('re', 'rh', (37, 99, 235)),
        ]
        for a, b, col_rgb in bones:
            dr.line([pt(a), pt(b)], fill=col_rgb, width=4)
        hx, hy = pt('head')
        dr.ellipse([hx - 12, hy - 12, hx + 12, hy + 12], outline=(245, 158, 11), width=4)
        dr.text((col * tile_w + 6, 6), f'{name} {t:.2f}s', fill=(28, 25, 23))

    Path(out_path).parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path)
    print(f'Saved strip: {out_path}')


def main():
    p = argparse.ArgumentParser(description='Analyze peak reach, timing, and pose strip for a BVH clip.')
    p.add_argument('clip', help='Clip name inside bvhStickmanBank.js (or --list)')
    p.add_argument('--strip', help='Output PNG path for frame strip')
    p.add_argument('--start', type=float, default=0.0, help='Strip window start seconds')
    p.add_argument('--end', type=float, help='Strip window end seconds')
    p.add_argument('--cols', type=int, default=10, help='Number of tiles in strip')
    args = p.parse_args()

    clips = load_clips()
    if args.clip == '--list':
        for k, v in sorted(clips.items()):
            print(f'{k:10s} dur={v["duration"]:.2f}s frames={len(v["frames"])}')
        return
    if args.clip not in clips:
        raise SystemExit(f'Unknown clip {args.clip!r}. Available: {", ".join(sorted(clips))}')

    analyze_clip(args.clip, clips[args.clip])
    if args.strip:
        render_strip(args.clip, clips[args.clip], args.strip, args.cols, args.start, args.end)


if __name__ == '__main__':
    main()

