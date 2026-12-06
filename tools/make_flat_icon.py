"""Generate the flat two-tone launcher icon: a white "rising signal" mark on black.

The mark is a dot with three tapered waves fanning up and to the right. It is drawn from maths
(no source image), so the output is identical on every run. Needs Pillow + numpy.

Usage:
    python3 tools/make_flat_icon.py [--res app/src/main/res] [--preview DIR]

Writes, under the res folder:
    mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher.png        mark on a black rounded square
    mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher_round.png  mark on a black circle
    drawable-nodpi/ic_launcher_foreground_img.png  512 px adaptive foreground (white mark, transparent)
    drawable-nodpi/ic_launcher_monochrome_img.png  512 px adaptive monochrome layer (same mark)
    drawable-nodpi/ic_mark_flat.png                192 px tightly cropped mark (home top bar; the intro
                                                   lands on it), longest side MARK_REACH of the image
and tools/kunt_fm_icon_master.png (1024 px, mark on black).
The adaptive background colour lives in res/drawable/ic_launcher_background.xml (#0B0B0C).
"""
import argparse
import math
import os

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BLACK = (11, 11, 12)
WHITE = (255, 255, 255)
DENSITIES = [("mdpi", 48), ("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)]
SS = 4                      # supersampling factor

# Mark geometry in its own units, dot at the origin, y pointing down.
DOT_R = 7.0
WAVE_R = (16.0, 29.0, 42.0)
WAVE_HALF_ANGLE = 50.0      # each wave spans +-50 degrees around the axis
INNER_K = 1.55              # inner edge radius = K * outer radius (bigger = fatter wave)
AXIS_DEG = -45.0            # waves point up and to the right

FOREGROUND_REACH = 0.44     # mark's longest side as a fraction of the 108 dp adaptive canvas; keeps
                            # every tip inside the 66/108 safe circle (measured reach 0.58)
MARK_REACH = 0.98          # cropped top-bar mark: the glyph fills the image (a hair of anti-alias room)
MARK_PX = 192
PLATE_REACH = 0.50          # mark's longest side as a fraction of a legacy icon
PLATE_INSET = 0.04
SQUARE_CORNER = 0.22


def mark_mask(px, reach):
    """Alpha mask (float 0..1, px x px) of the mark, bbox-centred, longest side = reach * px."""
    n = px * SS
    ax = math.cos(math.radians(AXIS_DEG))
    ay = math.sin(math.radians(AXIS_DEG))

    def inside(x, y):
        m = (x * x + y * y) <= DOT_R * DOT_R
        for r in WAVE_R:
            h = r * math.sin(math.radians(WAVE_HALF_ANGLE))
            big = r * INNER_K
            off = r * math.cos(math.radians(WAVE_HALF_ANGLE)) - math.sqrt(big * big - h * h)
            cx, cy = ax * off, ay * off
            in_outer = (x * x + y * y) <= r * r
            out_inner = ((x - cx) ** 2 + (y - cy) ** 2) >= big * big
            m |= in_outer & out_inner
        return m

    # bounding box of the mark, found on a coarse grid
    g = np.linspace(-50, 50, 2001)
    gx, gy = np.meshgrid(g, g)
    gm = inside(gx, gy)
    xs, ys = gx[gm], gy[gm]
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    span = max(x1 - x0, y1 - y0)
    scale = span / (reach * n)                 # mark units per supersampled pixel
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    c = (np.arange(n) + 0.5 - n / 2) * scale
    px_x, px_y = np.meshgrid(c + cx, c + cy)
    m = inside(px_x, px_y).astype(np.float32)
    return m.reshape(px, SS, px, SS).mean(axis=(1, 3))


def plate_mask(px, round_plate):
    n = px * SS
    c = (np.arange(n) + 0.5) / n
    x, y = np.meshgrid(c, c)
    if round_plate:
        r = 0.5 - PLATE_INSET
        m = ((x - 0.5) ** 2 + (y - 0.5) ** 2) <= r * r
    else:
        lo, hi = PLATE_INSET, 1 - PLATE_INSET
        rad = SQUARE_CORNER * (hi - lo)
        dx = np.maximum(np.maximum(lo + rad - x, x - (hi - rad)), 0)
        dy = np.maximum(np.maximum(lo + rad - y, y - (hi - rad)), 0)
        m = (dx * dx + dy * dy) <= rad * rad
        m &= (x >= lo) & (x <= hi) & (y >= lo) & (y <= hi)
    return m.astype(np.float32).reshape(px, SS, px, SS).mean(axis=(1, 3))


def rgba(colour, alpha):
    a = np.clip(alpha * 255 + 0.5, 0, 255).astype(np.uint8)
    out = np.zeros(alpha.shape + (4,), np.uint8)
    out[..., 0], out[..., 1], out[..., 2] = colour
    out[..., 3] = a
    return Image.fromarray(out, "RGBA")


def on_plate(px, round_plate, reach=PLATE_REACH):
    plate = rgba(BLACK, plate_mask(px, round_plate))
    plate.alpha_composite(rgba(WHITE, mark_mask(px, reach) * plate_mask(px, round_plate)))
    return plate


def save(img, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, optimize=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--res", default=os.path.join(ROOT, "app", "src", "main", "res"))
    ap.add_argument("--preview", default=None)
    a = ap.parse_args()

    for name, px in DENSITIES:
        save(on_plate(px, False), os.path.join(a.res, f"mipmap-{name}", "ic_launcher.png"))
        save(on_plate(px, True), os.path.join(a.res, f"mipmap-{name}", "ic_launcher_round.png"))
    fg = rgba(WHITE, mark_mask(512, FOREGROUND_REACH))
    save(fg, os.path.join(a.res, "drawable-nodpi", "ic_launcher_foreground_img.png"))
    save(fg, os.path.join(a.res, "drawable-nodpi", "ic_launcher_monochrome_img.png"))
    save(rgba(WHITE, mark_mask(MARK_PX, MARK_REACH)), os.path.join(a.res, "drawable-nodpi", "ic_mark_flat.png"))

    master = Image.new("RGBA", (1024, 1024), BLACK + (255,))
    master.alpha_composite(rgba(WHITE, mark_mask(1024, PLATE_REACH)))
    save(master, os.path.join(ROOT, "tools", "kunt_fm_icon_master.png"))

    if a.preview:
        os.makedirs(a.preview, exist_ok=True)
        master.save(os.path.join(a.preview, "flat_icon_1024.png"))
        on_plate(192, False).save(os.path.join(a.preview, "flat_icon_square_192.png"))
        on_plate(192, True).save(os.path.join(a.preview, "flat_icon_round_192.png"))
        on_plate(48, False).save(os.path.join(a.preview, "flat_icon_48.png"))
    print("OK flat icon written")


if __name__ == "__main__":
    main()
