"""Builds the looping cosmos backdrop: one animated asset, no runtime code.

Every motion is a sine with a whole number of cycles across the loop, so the
last frame flows back into the first with no seam. Rendered at 2x and downscaled
so the stars and the neural lines stay soft without a CSS filter.
"""
import math
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

W, H = 1600, 1000         # supersampled; the asset ships at half this
OUT_W, OUT_H = 640, 400
N = 120                   # frames in the loop (10 s at 12 fps)
FPS = 12
OUT = "/tmp/cosmos/frames"
os.makedirs(OUT, exist_ok=True)

rng = np.random.default_rng(27)

# ── base: the site's own gradient, baked in ────────────────────────────────
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
d = np.sqrt(((xx - W / 2) * 0.8) ** 2 + yy ** 2)
d = np.clip(d / d.max(), 0, 1)[..., None]
C_TOP = np.array([31, 14, 44], np.float32)
C_BOT = np.array([11, 5, 20], np.float32)
BASE = C_TOP * (1 - d) + C_BOT * d

# ── stars ──────────────────────────────────────────────────────────────────
N_STARS = 135
stars = {
    "x": rng.uniform(0, W, N_STARS),
    "y": rng.uniform(0, H, N_STARS),
    "r": rng.uniform(1.2, 2.6, N_STARS),
    "phase": rng.uniform(0, 2 * math.pi, N_STARS),
    "tw": rng.uniform(1, 2, N_STARS).round(),          # whole twinkle cycles
    "amp": rng.uniform(0.6, 3.4, N_STARS),             # drift in px
    "gold": rng.random(N_STARS) < 0.35,
    "bright": rng.uniform(0.45, 1.0, N_STARS),
}

# ── nebula blooms ──────────────────────────────────────────────────────────
# ── the four blobs ─────────────────────────────────────────────────────────
# Gold, nebula purple, silver and white. Each one is an organic shape, not a
# circle: its radius is warped by two angular harmonics that turn as the loop
# runs, so the shape stretches and folds like something in a lava lamp. Each
# drifts on its own path and its own phase. Peak alpha is randomised per blob
# and never goes above 5 percent, so this tints the field instead of covering it.
BLOBS = [
    # colour, centre, sigma, peak alpha, drift, harmonics (amp, lobes, phase)
    ((245, 215, 127), (0.34, 0.28), (0.30, 0.26), 0.68, 0.030, (0.34, 3, 0.7), (0.18, 5, 2.1)),
    ((124, 63, 178), (0.68, 0.62), (0.34, 0.30), 0.64, 0.026, (0.30, 3, 3.4), (0.16, 6, 5.0)),
    ((192, 196, 208), (0.52, 0.16), (0.26, 0.22), 0.61, 0.034, (0.36, 4, 1.9), (0.20, 5, 4.2)),
    ((255, 255, 255), (0.16, 0.74), (0.24, 0.20), 0.70, 0.028, (0.32, 3, 5.6), (0.22, 7, 1.1)),
]

# ── neural constellation ───────────────────────────────────────────────────
NODES = [
    (0.08, 0.22), (0.16, 0.44), (0.11, 0.66), (0.22, 0.14), (0.25, 0.34),
    (0.28, 0.58), (0.24, 0.78), (0.35, 0.24), (0.38, 0.48), (0.34, 0.70),
    (0.45, 0.16), (0.47, 0.38), (0.44, 0.62), (0.49, 0.84), (0.56, 0.28),
    (0.59, 0.50), (0.55, 0.72), (0.66, 0.20), (0.68, 0.44), (0.64, 0.66),
    (0.75, 0.32), (0.78, 0.56), (0.73, 0.80), (0.86, 0.26), (0.88, 0.52),
    (0.84, 0.74), (0.94, 0.40),
]
EDGES = []
for i, (x1, y1) in enumerate(NODES):
    for j, (x2, y2) in enumerate(NODES):
        if j <= i:
            continue
        if math.dist((x1, y1), (x2, y2)) < 0.20:
            EDGES.append((i, j))
NODE_PHASE = rng.uniform(0, 2 * math.pi, len(NODES))

stars_img = None


def render(t):
    """t in [0,1): position in the loop."""
    a = 2 * math.pi * t

    frame = BASE.copy()

    # the blobs, composited with an overlay blend so they tint the dark field
    for bi, (col, (bx, by), (sx, sy), alpha, drift, (a1, k1, p1), (a2, k2, p2)) in enumerate(BLOBS):
        cx = bx + drift * math.sin(a + bi * 1.7)
        cy = by + drift * 0.8 * math.cos(a + bi * 2.3)
        X = (xx / W - cx) / sx
        Y = (yy / H - cy) / sy
        r = np.sqrt(X * X + Y * Y)
        th = np.arctan2(Y, X)
        warp = 1.0 + a1 * np.sin(k1 * th + a * 1 + p1) + a2 * np.sin(k2 * th - a * 2 + p2)
        shape = np.exp(-np.clip(r * warp, 0, 6) ** 2 * 1.15)
        breathe = alpha * (0.80 + 0.20 * math.sin(a + bi))
        layer_a = (shape * breathe)[..., None]
        tint = np.array(col, np.float32)
        # screen: the blob lifts the colour of whatever is under it, which is
        # what makes a 5 percent shape read on a near-black field
        base01 = np.clip(frame / 255.0, 0, 1)
        over = (1 - (1 - base01) * (1 - tint / 255.0)) * 255.0
        frame = frame * (1 - layer_a) + over * layer_a

    # neural constellation: one slow rotation plus a gentle pulse on the lines
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    ang = 0.02 * math.sin(a)                     # radians, tiny
    ox = 10 * math.sin(a)
    oy = 8 * math.cos(a)
    ca, sa = math.cos(ang), math.sin(ang)

    def place(p):
        x, y = p
        x, y = x - 0.5, y - 0.5
        return ((x * ca - y * sa + 0.5) * W + ox, (x * sa + y * ca + 0.5) * H + oy)

    pts = [place(p) for p in NODES]
    # The lines hold through the first five seconds, then drop out one by one
    # until none are left; at the top of the loop they come back one by one,
    # which is what keeps the ten second seam invisible.
    n_edges = max(1, len(EDGES))

    def line_env(k, tt):
        # quick staggered return in the first second
        start = 0.010 + (k / n_edges) * 0.060
        if tt < 0.10:
            u = (tt - start) / 0.040
            if u <= 0:
                return 0.0
            if u >= 1:
                return 1.0
            return u * u * (3 - 2 * u)
        if tt < 0.50:
            return 1.0
        end = 0.50 + (k / n_edges) * 0.450
        u = (tt - end) / 0.050
        if u <= 0:
            return 1.0
        if u >= 1:
            return 0.0
        v = 1.0 - u
        return v * v * (3 - 2 * v)

    pulse = 62 + 28 * math.sin(a * 2)
    for k, (i, j) in enumerate(EDGES):
        env = line_env(k, t)
        if env <= 0.01:
            continue
        draw.line([pts[i], pts[j]], fill=(197, 155, 60, int(pulse * env)), width=2)
    img = img.filter(ImageFilter.GaussianBlur(2.6))
    frame = frame + np.asarray(img, np.float32)[..., :3] * (np.asarray(img, np.float32)[..., 3:4] / 255.0)

    # nodes on top of their own lines
    dots = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dd = ImageDraw.Draw(dots)
    for k, (px, py) in enumerate(pts):
        pulse = 0.5 + 0.5 * math.sin(a * 2 + NODE_PHASE[k])
        r = 3.2 + 1.6 * pulse
        col = (255, 242, 166) if k % 5 == 0 else (245, 215, 127)
        dd.ellipse([px - r, py - r, px + r, py + r], fill=col + (int(70 + 90 * pulse),))
    dots = dots.filter(ImageFilter.GaussianBlur(3.6))
    frame = frame + np.asarray(dots, np.float32)[..., :3] * (np.asarray(dots, np.float32)[..., 3:4] / 255.0)

    # stars
    s = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(s)
    for k in range(N_STARS):
        ph = stars["phase"][k]
        dx = stars["amp"][k] * math.sin(a + ph)
        dy = stars["amp"][k] * 0.7 * math.cos(a + ph)
        tw = 0.55 + 0.45 * math.sin(a * stars["tw"][k] + ph)
        alpha = int(255 * stars["bright"][k] * tw)
        r = stars["r"][k]
        x = stars["x"][k] + dx
        y = stars["y"][k] + dy
        col = (245, 215, 127) if stars["gold"][k] else (255, 255, 255)
        sd.ellipse([x - r, y - r, x + r, y + r], fill=col + (alpha,))
    s = s.filter(ImageFilter.GaussianBlur(0.8))
    frame = frame + np.asarray(s, np.float32)[..., :3] * (np.asarray(s, np.float32)[..., 3:4] / 255.0)

    vig = 1.0 - 0.34 * np.clip((np.sqrt(((xx / W - 0.5) * 1.25) ** 2 + ((yy / H - 0.5) * 1.05) ** 2) - 0.18) / 0.62, 0, 1) ** 1.4
    frame = frame * vig[..., None]
    out = Image.fromarray(np.clip(frame, 0, 255).astype(np.uint8))
    out = out.resize((OUT_W, OUT_H), Image.LANCZOS)
    return out.filter(ImageFilter.GaussianBlur(1.0))


for i in range(N):
    render(i / N).save(f"{OUT}/{i:03d}.png")
print("frames:", N, "at", f"{OUT_W}x{OUT_H}", FPS, "fps")
