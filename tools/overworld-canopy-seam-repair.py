"""Repaint the straight seam cross of a ground texture by patch quilting.

Textures cut with a half-offset blend (tex-forest, tex-pines, tex-grass...) have a flat cut along
row 127|128 and column 127|128, where the offset copy's own wrap shows. Everything within 16 px of
those two lines is repainted from patches of the rest of the texture (and blended into the 8 px
beyond); every other pixel is kept.

usage: python3 -I tools/overworld-canopy-seam-repair.py <in.png> <out.png> [seed]
(HPA-1371 ran it with seed 1 on main's art/overworld/tex-forest.png, tex-pines.png and tex-grass.png,
writing over them. It suits foliage and grass, where a patch from elsewhere looks the same; it does
not suit water, where it cuts through the big stones.)
"""
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

N, MID, HALF, OV = 256, 128, 16, 8  # period, seam line, band half-width, overlap
src, dst = sys.argv[1:3]
rng = np.random.default_rng(int(sys.argv[3]) if len(sys.argv) > 3 else 1)

a0 = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
img = a0.copy()
# Local sharpness: the half-offset blend left soft, ghosted zones near the edges, and plain SSD
# prefers those soft patches, so candidates must be about as sharp as what surrounds the hole.
hp = np.abs(a0 - ndimage.gaussian_filter(a0, (1, 1, 0))).sum(2)
lum = a0.mean(2)  # candidates must also be about as bright as the hole's surroundings
known = np.ones((N, N), bool)
known[MID - HALF : MID + HALF, :] = False
known[:, MID - HALF : MID + HALF] = False


def candidates(bh, bw, stride=2):
    """Top-left corners (mod N) of bh x bw patches lying wholly in the clean zone of the torus
    (clear of the seam cross)."""
    out = []
    for cy in range(MID + HALF, MID + HALF + N - 2 * HALF - bh + 1, stride):
        for cx in range(MID + HALF, MID + HALF + N - 2 * HALF - bw + 1, stride):
            out.append((cy, cx))
    return np.array(out)


def place(by, bx, bh, bw):
    """Quilt one bh x bw block whose top-left is (by, bx) mod N into img."""
    iy = (by + np.arange(bh)) % N
    ix = (bx + np.arange(bw)) % N
    k = known[np.ix_(iy, ix)]
    if k.all():
        return
    d = ndimage.distance_transform_edt(k)  # distance of each known px to the nearest unknown one
    overlap = k & (d <= OV)
    oy, ox = np.nonzero(overlap)
    target = img[iy[oy], ix[ox]]  # M x 3
    cand = candidates(bh, bw)
    best = []
    for s in range(0, len(cand), 1500):
        c = cand[s : s + 1500]
        vals = img_src[(c[:, 0, None] + oy[None]) % N, (c[:, 1, None] + ox[None]) % N]
        best.append(((vals - target[None]) ** 2).sum((1, 2)))
    err = np.concatenate(best)
    want = hp[iy[oy], ix[ox]].mean()
    have = ndimage.uniform_filter(hp, (bh, bw), mode='wrap')
    have = have[(cand[:, 0] + bh // 2) % N, (cand[:, 1] + bw // 2) % N]
    bright = ndimage.uniform_filter(lum, (bh, bw), mode='wrap')[(cand[:, 0] + bh // 2) % N, (cand[:, 1] + bw // 2) % N]
    sharp = (have > 0.85 * want) & (have < 1.2 * want)
    bright_enough = abs(bright - lum[iy[oy], ix[ox]].mean()) < 0.1 * lum.mean()
    # If no donor is sharp and bright enough, drop the brightness test, then the sharpness test.
    for ok in (sharp & bright_enough, sharp, np.ones_like(sharp)):
        if ok.any():
            break
    err = np.where(ok, err, np.inf)
    order = np.argsort(err)
    passing = int(ok.sum())
    pick = rng.choice(order[: max(min(3, passing), passing // 100)])  # never a rejected donor
    cy, cx = cand[pick]
    patch = img_src[np.ix_((cy + np.arange(bh)) % N, (cx + np.arange(bw)) % N)]
    w = np.where(k, np.clip(1 - d / OV, 0, 1), 1.0)[..., None]
    img[np.ix_(iy, ix)] = w * patch + (1 - w) * img[np.ix_(iy, ix)]
    known[np.ix_(iy, ix)] = True


img_src = a0  # candidate source: the untouched original
band = 2 * HALF
# Vertical band first (whole height), then the horizontal band (the crossing is already filled).
for y0 in range(-OV, N - OV, band):
    place(y0, MID - HALF - OV, band + OV + 8, band + 2 * OV)
for x0 in range(-OV, N - OV, band):
    place(MID - HALF - OV, x0, band + 2 * OV, band + OV + 8)
# any pixel the blocks missed
assert known.all(), 'unfilled pixels remain'
Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).save(dst)
print('wrote', dst)
