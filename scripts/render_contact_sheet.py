import argparse
import math
from pathlib import Path
import cv2
from PIL import Image, ImageDraw, ImageFont


def build_contact_sheet(video_path, out_path, times=None, count=12, cols=4, tile_w=480):
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise RuntimeError(f'Could not open video: {video_path}')
    fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    dur = total_frames / fps

    if times:
        stamps = [min(max(0.0, t), max(0.0, dur - 0.05)) for t in times]
    else:
        n = max(1, count)
        stamps = [min(max(0.0, (i + 0.5) * dur / n), max(0.0, dur - 0.05)) for i in range(n)]

    rows = math.ceil(len(stamps) / cols)
    font = ImageFont.load_default()
    try:
        font = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf', 18)
    except OSError:
        pass

    tiles = []
    for ts in stamps:
        cap.set(cv2.CAP_PROP_POS_FRAMES, min(total_frames - 1, int(round(ts * fps))))
        ok, frame = cap.read()
        if not ok:
            continue
        rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        img = Image.fromarray(rgb)
        h = round(img.height * (tile_w / img.width))
        img = img.resize((tile_w, h), Image.Resampling.LANCZOS)
        draw = ImageDraw.Draw(img)
        label = f't={ts:.2f}s'
        draw.rectangle([8, 8, 108, 34], fill=(20, 18, 16))
        draw.text((16, 12), label, fill=(253, 224, 71), font=font)
        tiles.append(img)
    cap.release()

    if not tiles:
        raise RuntimeError('No frames extracted from video.')

    tile_h = tiles[0].height
    pad = 6
    sheet_w = cols * tile_w + (cols + 1) * pad
    sheet_h = rows * tile_h + (rows + 1) * pad
    sheet = Image.new('RGB', (sheet_w, sheet_h), (28, 25, 23))
    for idx, tile in enumerate(tiles):
        r, c = divmod(idx, cols)
        sheet.paste(tile, (pad + c * (tile_w + pad), pad + r * (tile_h + pad)))
    Path(out_path).parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path)
    return out_path, len(tiles), dur


def main():
    p = argparse.ArgumentParser(description='Build a labeled timestamp contact sheet from an MP4.')
    p.add_argument('video', help='Input MP4 path')
    p.add_argument('-o', '--out', default='contact_sheet.png', help='Output PNG path')
    p.add_argument('--times', help='Comma-separated timestamps in seconds (e.g. 1.5,4.7,7.6,10.05)')
    p.add_argument('--count', type=int, default=12, help='Evenly spaced frames when --times is omitted')
    p.add_argument('--cols', type=int, default=4, help='Grid columns')
    p.add_argument('--tile-w', type=int, default=480, help='Tile width in pixels')
    args = p.parse_args()

    times = [float(x) for x in args.times.split(',') if x.strip()] if args.times else None
    out, n, dur = build_contact_sheet(args.video, args.out, times, args.count, args.cols, args.tile_w)
    print(f'Saved {out} ({n} frames across {dur:.2f}s)')


if __name__ == '__main__':
    main()

