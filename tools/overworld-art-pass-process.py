"""Cut the art of the overworld art pass (HPA-1371) out of the raw Codex generations.

usage: python3 -I tools/overworld-art-pass-process.py <raw dir> <repo art/overworld dir>
(needs numpy, scipy and Pillow; the raw dir holds the picked generations by the names in
docs/art/overworld-art-pass-brief.md, flat)

Everything lands in <art dir> (textures) and <art dir>/objects (sprites). The magenta keying is
the one the earlier batches used. The canopy textures are not cut here: tex-forest.png and
tex-pines.png are repaired in place by tools/overworld-canopy-seam-repair.py.
"""
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

RAW, OUT = sys.argv[1:3]
OBJ = os.path.join(OUT, 'objects')
os.makedirs(OBJ, exist_ok=True)
M = np.array([255, 0, 255], np.float32)
PERIOD = 256
NEW = ('gate-side', 'cliff-end', 'palisade-side', 'palisade-broken-side', 'fire-tall', 'fire-low', 'glint', 'waterfall-', 'cache', 'offering')

# Which generation of each piece is used (a/b/c/d), and for the palisade strips which of the four
# bands in the image (0 = leftmost).
PICK = {
    'gate-side': 'c',
    'cliff-end': 'a',
    'palisade-side': ('c', 2),
    'palisade-broken-side': ('c', 1),
    'fire-tall': 'a',
    'fire-low': 'a',
    'cache': 'b',
    'offering': 'a',
    'glint': 'b',
    'tex-mountain': 'a',
    'tex-deep-sea': 'a',
    'tex-highland-grass': 'b',
    'tex-wet-meadow': 'a',
}


def load(name):
    return Image.open(os.path.join(RAW, name)).convert('RGBA')


def key(im):
    """Magenta background to alpha, with edge decontamination (from prepare_sundrop_assets.py)."""
    c = np.asarray(im.convert('RGB')).astype(np.float32)
    magenta = np.minimum(c[..., 0], c[..., 2]) - c[..., 1]
    a = np.clip((200 - magenta) / 180, 0, 1)
    band = ndimage.binary_dilation(a < 1, iterations=6) & (a > 0)
    clean = (a >= 1) & ~band
    rgb = c * clean[..., None]
    weight = clean.astype(np.float32)
    local = c.copy()
    todo = band.copy()
    for size in (5, 9, 17, 33, 65):
        if not todo.any():
            break
        w = ndimage.uniform_filter(weight, size)
        acc = np.stack([ndimage.uniform_filter(rgb[..., k], size) for k in range(3)], -1)
        got = todo & (w > 1e-3)
        local[got] = acc[got] / w[got][:, None]
        todo &= ~got
    d = M - local
    t = np.clip(((c - local) * d).sum(-1) / np.maximum((d * d).sum(-1), 1), 0, 1)
    keep = np.maximum(1 - t, 1e-3)[..., None]
    unmixed = np.clip((c - t[..., None] * M) / keep, 0, 255)
    unmixed = np.where((keep > 0.7), unmixed, local)
    c = np.where(band[..., None], unmixed, c)
    a = np.where(band, np.minimum(a, 1 - t), a)
    rgba = np.dstack([np.clip(c, 0, 255), a * 255]).astype(np.uint8)
    rgba[a <= 0.02] = 0
    return drop_magenta(Image.fromarray(rgba, 'RGBA'))


def key_light(im, noise=8.0, source_green=222.0):
    """Key a glow drawn over the magenta (the glint's bloom): the background has no green, so
    green gives the glow's opacity, and the colour it has over nothing follows from the blue."""
    c = np.asarray(im.convert('RGB')).astype(np.float32)
    a = np.clip((c[..., 1] - noise) / (source_green - noise), 0, 1)
    a[:4], a[-4:], a[:, :4], a[:, -4:] = 0, 0, 0, 0  # the generator leaves a stray line on the border
    solid = np.maximum(a, 0.02)[..., None]
    rgb = np.clip((c - (1 - a)[..., None] * M) / solid, 0, 255)
    rgb[..., 0] = np.maximum(rgb[..., 0], 235)  # red stays full over the magenta, so it is gold
    rgba = np.dstack([rgb, a * 255]).astype(np.uint8)
    rgba[a <= 0.02] = 0
    return Image.fromarray(rgba, 'RGBA')


def drop_magenta(im):
    """Clear the purple fringe the keying left on glowing or semi-transparent pixels."""
    a = np.asarray(im).copy()
    rgb = a[..., :3].astype(np.int16)
    a[np.minimum(rgb[..., 0], rgb[..., 2]) - rgb[..., 1] > 40] = 0
    return Image.fromarray(a, 'RGBA')


def keyed(name):
    return key(load(name))


def bbox(im):
    return im.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()


def groups(im, n, grow=0):
    """x ranges of the n separate blobs along the width of a sheet (grow merges loose sparks)."""
    occupied = (np.asarray(im.getchannel('A')) > 24).any(0)
    if grow:
        occupied = ndimage.binary_dilation(occupied, iterations=grow)
    labels, count = ndimage.label(occupied)
    if count != n:
        raise SystemExit(f'expected {n} blobs, found {count}')
    spans = ndimage.find_objects(labels)
    return [(s[0].start, s[0].stop) for s in spans]


def canvas_paste(im, size, scale):
    """Scale `im` and stand it bottom-centre on a transparent canvas of `size`."""
    w, h = size
    scaled = im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.LANCZOS)
    out = Image.new('RGBA', size, (0, 0, 0, 0))
    out.alpha_composite(scaled, ((w - scaled.width) // 2, h - scaled.height))
    return out


def sprite(im, name, size):
    """One sprite, trimmed, scaled to fit `size` and standing bottom-centre in it."""
    box = bbox(im)
    im = im.crop(box)
    canvas_paste(im, size, min(size[0] / im.width, size[1] / im.height)).save(os.path.join(OBJ, f'{name}.png'))


def loop(im, n, prefix, size, first=0):
    """A sheet of n frames in a row -> prefix-<first>..: one common scale, one baseline."""
    top, bottom = bbox(im)[1], bbox(im)[3]
    spans = groups(im, n, grow=int(im.width * 0.01))
    spans = [(max(0, x0 - 2), min(im.width, x1 + 2)) for x0, x1 in spans]
    scale = min(size[0] / max(x1 - x0 for x0, x1 in spans), size[1] / (bottom - top))
    for k, (x0, x1) in enumerate(spans):
        frame = im.crop((x0, top, x1, bottom))
        canvas_paste(frame, size, scale).save(os.path.join(OBJ, f'{prefix}-{first + k}.png'))


def grade(im, mean):
    """Bring the opaque pixels' mean colour to `mean` by scaling every colour's distance from its grey
    (so the saturation matches) and then its brightness. Per-channel gains would tint the whites."""
    a = np.asarray(im).astype(np.float32)
    solid = a[..., 3] > 200
    weights = np.array([0.299, 0.587, 0.114], np.float32)
    cur, want = a[solid][:, :3].mean(0), np.array(mean, np.float32)
    cur_lum, want_lum = (cur * weights).sum(), (want * weights).sum()
    cur_off, want_off = cur - cur_lum, want - want_lum
    saturation = float(np.clip((cur_off * want_off).sum() / (cur_off * cur_off).sum(), 0.3, 1.2))
    lum = (a[..., :3] * weights).sum(-1, keepdims=True)
    a[..., :3] = np.clip((lum + saturation * (a[..., :3] - lum)) * (want_lum / cur_lum), 0, 255)
    return Image.fromarray(a.astype(np.uint8), 'RGBA')


def mute(im, saturation, gain):
    """Pull every colour toward its grey by `saturation` and scale it by `gain` (the generated
    gate is a more saturated orange than the approved one; per-channel gains would tint the iron)."""
    a = np.asarray(im).astype(np.float32)
    lum = (a[..., :3] * [0.299, 0.587, 0.114]).sum(-1, keepdims=True)
    a[..., :3] = np.clip((lum + saturation * (a[..., :3] - lum)) * gain, 0, 255)
    return Image.fromarray(a.astype(np.uint8), 'RGBA')


def band_to_slices(lane, prefix, height, mean, period=448, step=32, close=24, shortest=1150):
    """A vertical wall band -> a seamless 32 x `period` strip -> 14 slices of 32 x `height`.

    The band fills the raw image from top to bottom. A band is not periodic, so the strip is the
    rows a + close .. b + close for the pair (a, b) whose rows after a and after b look most alike
    (log tips and lashings in step), and its last `close` rows are blended from the rows after b
    into the rows after a: the bottom edge continues into the top edge. Slice i is the strip's rows
    32 i to 32 i + height, wrapping, so slice i + 1 one tile row lower lines up with slice i.
    """
    a = np.asarray(lane).astype(np.float32)
    a[..., :3] *= a[..., 3:] / 255  # premultiplied, so the blend does not drag colour out of the gaps
    rows = a.shape[0]
    cost, start, stop = min(
        (((a[s : s + close] - a[e : e + close]) ** 2).mean(), s, e)
        for s in range(0, rows - shortest - close + 1)
        for e in range(s + shortest, rows - close + 1)
    )
    stretch = (period / (stop - start)) / (32 / a.shape[1])  # how much taller than wide the art is squeezed to
    print(f'{prefix}: strip rows {start + close}..{stop + close} of {rows}, join cost {cost:.0f}, vertical stretch {stretch:.2f}x')
    strip = a[start + close : stop + close].copy()
    ramp = (np.arange(1, close + 1) / close)[:, None, None]
    strip[-close:] = a[stop : stop + close] * (1 - ramp) + a[start : start + close] * ramp
    alpha = np.maximum(strip[..., 3:], 1e-3)
    strip[..., :3] = np.clip(strip[..., :3] / alpha * 255, 0, 255)
    im = Image.fromarray(strip.astype(np.uint8), 'RGBA').resize((32, period), Image.LANCZOS)
    im = grade(im, mean)
    wrapped = np.concatenate([np.asarray(im), np.asarray(im)[:height]])
    for i in range(period // step):
        Image.fromarray(wrapped[i * step : i * step + height], 'RGBA').save(os.path.join(OBJ, f'{prefix}-{i}.png'))
    return im


def lane(im, which):
    """The `which`-th of the vertical bands in a palisade image, trimmed to its width."""
    alpha = np.asarray(im.getchannel('A')) > 24
    labels, count = ndimage.label(alpha.any(0))
    assert count >= which + 1, f'only {count} bands'
    x0, x1 = ndimage.find_objects(labels)[which][0].start, ndimage.find_objects(labels)[which][0].stop
    return im.crop((x0, 0, x1, im.height))


def heal_wrap(a, w=10):
    """Blend the `w` px on each side of the wrap with their mirror image across it, so a texture
    that is a little off at its edges wraps without a line (the ripples do not care)."""
    a = a.astype(np.float32)
    s = (0.5 * (1 - np.arange(w) / w)).reshape(-1, 1, 1)
    for axis in (0, 1):
        a = np.moveaxis(a, axis, 0)
        lo, hi = a[:w].copy(), a[-w:][::-1].copy()
        a[:w] = (1 - s) * lo + s * hi
        a[-w:] = ((1 - s) * hi + s * lo)[::-1]
        a = np.moveaxis(a, 0, axis)
    return a.astype(np.uint8)


def texture(name, out, std_cap=None, mean=None):
    """A brief texture: the whole image scaled to the 256 px period (the raw is already seamless)."""
    im = load(name).convert('RGB').resize((PERIOD, PERIOD), Image.LANCZOS)
    if mean is not None:
        a = np.asarray(im).astype(np.float32)
        cur_mean, cur_std = a.mean((0, 1)), a.std((0, 1))
        std = np.minimum(cur_std, std_cap) if std_cap is not None else cur_std
        a = (a - cur_mean) / np.maximum(cur_std, 1e-3) * std + np.array(mean)
        im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    im.save(os.path.join(OUT, out))


# --- Side views ----------------------------------------------------------------------------
gate = keyed(f"gate-side-{PICK['gate-side']}.png")
box = bbox(gate)
gate = gate.crop(box)
# The gate fills its 72 x 132 box (the generation's aspect is within a few percent of it), with
# the colour of the approved front gate.
mute(gate.resize((72, 132), Image.LANCZOS), 0.7, 0.97).save(os.path.join(OBJ, 'gate-side.png'))

ends = keyed(f"cliff-end-{PICK['cliff-end']}.png")
ends = ends.crop(bbox(ends))
ends = ends.resize((round(ends.width * 32 / ends.height), 32), Image.LANCZOS)
ends.crop((0, 0, 32, 32)).save(os.path.join(OBJ, 'cliff-end-west.png'))
ends.crop((ends.width - 32, 0, ends.width, 32)).save(os.path.join(OBJ, 'cliff-end-east.png'))

for prefix, height, mean in (('palisade-side', 66, (104.3, 71.3, 44.9)), ('palisade-broken-side', 78, (99.8, 65.2, 40.7))):
    variant, index = PICK[prefix]
    band_to_slices(lane(keyed(f'{prefix}-strip-{variant}.png'), index), prefix, height, mean)

# --- Ground textures -----------------------------------------------------------------------
# The Codex mountain comes out pinker than the approved grey-brown one, so keep the old
# tex-mountain.png's colour (mean per channel) and cap the spread below it: calmer, not busier.
texture(f"tex-mountain-{PICK['tex-mountain']}.png", 'tex-mountain.png', std_cap=(30, 25, 20), mean=(112.34, 97.44, 76.78))
texture(f"tex-deep-sea-{PICK['tex-deep-sea']}.png", 'tex-deep-sea.png')
texture(f"tex-highland-grass-{PICK['tex-highland-grass']}.png", 'tex-highland-grass.png')
texture(f"tex-wet-meadow-{PICK['tex-wet-meadow']}.png", 'tex-wet-meadow.png')

# tex-water-1..3: the river texture with the ripples moved on (registered to tex-water.png).
for k in (1, 2, 3):
    frame = load(f'tex-water-frame-{k}.png').convert('RGB').resize((PERIOD, PERIOD), Image.LANCZOS)
    Image.fromarray(heal_wrap(np.asarray(frame))).save(os.path.join(OUT, f'tex-water-{k}.png'))

# --- Animation frames ----------------------------------------------------------------------
loop(keyed(f"fire-tall-sheet-{PICK['fire-tall']}.png"), 4, 'fire-tall', (44, 55))
loop(keyed(f"fire-low-sheet-{PICK['fire-low']}.png"), 4, 'fire-low', (44, 47))
loop(key_light(load(f"glint-sheet-{PICK['glint']}.png")), 4, 'glint', (24, 24))

# waterfall-1..3: the same rocks and framing as waterfall.png, so each is trimmed to its full box.
for k in (1, 2, 3):
    fall = keyed(f'waterfall-frame-{k}.png')
    fall.crop(bbox(fall)).resize((144, 132), Image.LANCZOS).save(os.path.join(OBJ, f'waterfall-{k}.png'))

# --- Markers -------------------------------------------------------------------------------
sprite(keyed(f"cache-{PICK['cache']}.png"), 'cache', (28, 24))
sprite(keyed(f"offering-{PICK['offering']}.png"), 'offering', (30, 26))

# Resizing leaves a few nearly clear pixels with a magenta tint: drop the faint ones and pull the rest
# back to the nearest non-magenta colour, so no sprite has a fringe.
for name in os.listdir(OBJ):
    if not name.startswith(NEW):
        continue
    path = os.path.join(OBJ, name)
    a = np.asarray(Image.open(path).convert('RGBA')).copy()
    rgb = a[..., :3].astype(np.int16)
    tint = (np.minimum(rgb[..., 0], rgb[..., 2]) - rgb[..., 1]) > 40
    a[tint & (a[..., 3] < 64)] = 0
    tint = (np.minimum(a[..., 0].astype(np.int16), a[..., 2]) - a[..., 1]) > 40
    a[tint, 0] = np.minimum(a[tint, 0], a[tint, 1] + 40)
    a[tint, 2] = np.minimum(a[tint, 2], a[tint, 1] + 40)
    Image.fromarray(a, 'RGBA').save(path)

print('wrote', sorted(os.listdir(OUT)), len(os.listdir(OBJ)), 'sprites')
