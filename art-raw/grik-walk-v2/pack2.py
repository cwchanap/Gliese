"""Pack Grik's up/down sheet, hero-facings.png (768x576, 4x3 cells of 192 px).

usage: pack2.py WALK_RAW IDLE_RAW REF OUT
  WALK_RAW  Codex sheet, 4 columns x 2 rows: walk down, walk up
  IDLE_RAW  Codex sheet, 4 columns x 3 rows; its third row (idle up) is used
  REF       today's side-view block (768x768, the top-left of animation-pack.png)
Output rows: walk down, walk up, idle up.

Codex paints its own drop shadow in dark magenta, which keys to a heavy, reddish smear.
So the key is hard (every magenta-tinted pixel goes), and each cell gets the side
view's own shadow instead, so the shadow never changes when Grik turns.
"""
import sys
import numpy as np
from scipy import ndimage
from PIL import Image

WALK_RAW, IDLE_RAW, REF, OUT = sys.argv[1:5]
CELL, COLS = 192, 4
ANCHOR_X = 89.0      # the side view's feet centre (heroFootCentreX in content/assets.ts)
TINT = 40            # min(r, b) - g above this is background or Codex's shadow


def key(path):
    c = np.asarray(Image.open(path).convert('RGB')).astype(np.int32)
    keep = (np.minimum(c[..., 0], c[..., 2]) - c[..., 1]) <= TINT
    rgba = np.dstack([c, keep * 255]).astype(np.uint8)
    rgba[~keep] = 0
    return rgba


def bbox(im, level=24):
    return im.getchannel('A').point(lambda v: 255 if v > level else 0).getbbox()


def feet_x(im, level=24):
    """Centre of the bottom fifth of the figure, which the spear barely touches."""
    a = np.asarray(im.getchannel('A')) > level
    ys = np.nonzero(a.any(1))[0]
    top = ys[-1] - (ys[-1] - ys[0]) // 5
    return ndimage.center_of_mass(a[top:ys[-1] + 1])[1]


def frames_of(path, rows):
    """Key a Codex sheet and cut it into rows x 4 frames, one blob per cell."""
    rgba = key(path)
    ch, cw = rgba.shape[0] / rows, rgba.shape[1] / COLS
    solid = rgba[..., 3] > 0
    labels, count = ndimage.label(ndimage.binary_dilation(solid, iterations=2))
    centres = ndimage.center_of_mass(solid, labels, range(1, count + 1))
    sizes = ndimage.sum(solid, labels, range(1, count + 1))
    owner = np.full(count + 1, -1)
    for idx, ((cy, cx), size) in enumerate(zip(centres, sizes), start=1):
        if size >= 40:
            owner[idx] = min(rows - 1, int(cy // ch)) * COLS + min(COLS - 1, int(cx // cw))
    cell_of = owner[labels]
    frames = []
    for i in range(rows * COLS):
        masked = rgba.copy()
        masked[cell_of != i] = 0
        im = Image.fromarray(masked, 'RGBA')
        frames.append(im.crop(bbox(im)))
    return frames


# The side view: figure height, feet line and shadow, from its idle row.
ref = Image.open(REF).convert('RGBA')
ref_cells = [ref.crop((c * CELL, 0, c * CELL + CELL, CELL)) for c in range(COLS)]
ref_boxes = [bbox(c, 100) for c in ref_cells]
target_h = float(np.median([b[3] - b[1] for b in ref_boxes]))
foot_y = int(np.median([b[3] for b in ref_boxes]))
shadow = np.asarray(ref_cells[0]).copy()
shadow[: foot_y - 10] = 0
shadow[shadow[..., 3] > 60] = 0
shadow = Image.fromarray(shadow, 'RGBA')

walk = frames_of(WALK_RAW, 2)
idle = frames_of(IDLE_RAW, 3)
out = Image.new('RGBA', (COLS * CELL, 3 * CELL))
for r, (frames, scale_from) in enumerate([(walk[:4], walk), (walk[4:], walk), (idle[8:], idle)]):
    s = target_h / float(np.median([f.height for f in scale_from]))
    for c, f in enumerate(frames):
        im = f.resize((max(1, round(f.width * s)), max(1, round(f.height * s))), Image.LANCZOS)
        x = round(c * CELL + ANCHOR_X - feet_x(im))
        y = r * CELL + foot_y - im.height
        out.alpha_composite(shadow, (c * CELL, r * CELL))
        out.alpha_composite(im, (x, y))
        print(f'row {r} frame {c}: raw {f.size} -> {im.size} at ({x - c * CELL},{y - r * CELL}) scale {s:.3f}')
out.save(OUT, optimize=True)
print('target height', target_h, 'foot line', foot_y, 'saved', OUT, out.size)
