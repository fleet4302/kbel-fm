"""Generate the Android launcher icons from the Blender renders (needs Pillow + numpy).

Usage:
    python3 tools/make_launcher_icons.py [--master tools/kunt_fm_icon_master.png]
        [--mono tools/kunt_fm_icon_mono.png] [--res app/src/main/res] [--preview DIR]

Writes, under the res folder:
    mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher.png        boombox on a #2B1A10 rounded square
    mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher_round.png  boombox on a #2B1A10 circle
        (48 / 72 / 96 / 144 / 192 px, transparent outside the plate)
    drawable-nodpi/ic_launcher_foreground_img.png  512 px adaptive foreground, boombox inside the
        66/108 safe circle
    drawable-nodpi/ic_launcher_monochrome_img.png  512 px adaptive monochrome layer, same framing
The adaptive XMLs and the background colour are edited by hand (see the startup-intro task 6 report).
With --preview DIR it also writes the review images task6_icon_{1024,96,48}.png, task6_mono.png and
task6_adaptive_circle_preview.png there.
"""
import argparse
import os

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLATE_HEX = "#2B1A10"
DENSITIES = [("mdpi", 48), ("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)]
FOREGROUND_PX = 512
SAFE_DIAMETER = 66 / 108          # adaptive icon safe zone, as a fraction of the 108 dp canvas
FOREGROUND_REACH = 0.59           # boombox reach (diameter fraction) in the foreground: inside SAFE_DIAMETER
PLATE_INSET = 0.04                # legacy plate margin on each side
SQUARE_CORNER = 0.22              # rounded-square corner radius, fraction of the plate side
SQUARE_SUBJECT_W = 0.80           # boombox width on the rounded-square plate, fraction of the icon
ROUND_REACH = 0.80                # boombox reach (diameter fraction) on the round plate
ALPHA_MIN = 8
SS = 4                            # plate supersampling for smooth edges


def hex_rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def subject_geometry(img):
    """Bounding box of the subject and the centre/radius of its (near) smallest enclosing circle."""
    a = np.asarray(img)[..., 3] > ALPHA_MIN
    ys, xs = np.nonzero(a)
    box = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)
    # Outline pixels only, then a coarse-to-fine search for the centre minimising the max distance.
    pts = np.stack([xs + 0.5, ys + 0.5], axis=1).astype(np.float64)
    hull = pts[::max(1, len(pts) // 20000)]
    c = np.array([(box[0] + box[2]) / 2, (box[1] + box[3]) / 2])
    step = (box[2] - box[0]) / 8
    best = np.sqrt(((pts - c) ** 2).sum(1)).max()
    while step > 0.25:
        improved = False
        for dx in (-step, 0, step):
            for dy in (-step, 0, step):
                cand = c + (dx, dy)
                r = np.sqrt(((hull - cand) ** 2).sum(1)).max()
                if r < best - 1e-9:
                    best, c, improved = r, cand, True
        if not improved:
            step /= 2
    best = np.sqrt(((pts - c) ** 2).sum(1)).max()   # exact over every pixel
    return box, (float(c[0]), float(c[1])), float(best)


def place(img, scale, src_centre, size, dst_centre):
    """Scale `img` by `scale` (premultiplied, Lanczos) so src_centre lands on dst_centre of a size x size canvas."""
    w = max(1, round(img.width * scale))
    h = max(1, round(img.height * scale))
    small = img.convert("RGBa").resize((w, h), Image.LANCZOS).convert("RGBA")
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ox = round(dst_centre[0] - src_centre[0] * scale)
    oy = round(dst_centre[1] - src_centre[1] * scale)
    out.paste(small, (ox, oy))          # onto a transparent canvas: a plain copy keeps the alpha
    return out


def plate(size, round_plate):
    big = size * SS
    m = PLATE_INSET * big
    mask = Image.new("L", (big, big), 0)
    d = ImageDraw.Draw(mask)
    if round_plate:
        d.ellipse((m, m, big - m, big - m), fill=255)
    else:
        d.rounded_rectangle((m, m, big - m, big - m), radius=SQUARE_CORNER * (big - 2 * m), fill=255)
    mask = mask.resize((size, size), Image.LANCZOS)
    out = Image.new("RGBA", (size, size), hex_rgb(PLATE_HEX) + (0,))
    out.putalpha(mask)
    return out


def legacy_icon(master, geo, size, round_plate):
    box, circ_c, circ_r = geo
    out = plate(size, round_plate)
    if round_plate:
        scale = (ROUND_REACH * size / 2) / circ_r
        subject = place(master, scale, circ_c, size, (size / 2, size / 2))
    else:
        scale = SQUARE_SUBJECT_W * size / (box[2] - box[0])
        bc = ((box[0] + box[2]) / 2, (box[1] + box[3]) / 2)
        subject = place(master, scale, bc, size, (size / 2, size / 2))
    out.alpha_composite(subject)
    return out


def adaptive_layer(img, geo):
    _, circ_c, circ_r = geo
    scale = (FOREGROUND_REACH * FOREGROUND_PX / 2) / circ_r
    return place(img, scale, circ_c, FOREGROUND_PX, (FOREGROUND_PX / 2, FOREGROUND_PX / 2))


def circle_preview(fg, out_px=432):
    """Foreground on the background colour, as a launcher shows it: left the 72/108 visible circle,
    right the 66/108 safe circle (the strictest mask)."""
    panels = []
    for frac in (72 / 108, SAFE_DIAMETER):
        full = Image.new("RGBA", fg.size, hex_rgb(PLATE_HEX) + (255,))
        full.alpha_composite(fg)
        d = frac * fg.width
        o = (fg.width - d) / 2
        crop = full.crop((round(o), round(o), round(o + d), round(o + d))).resize((out_px, out_px), Image.LANCZOS)
        mask = Image.new("L", (out_px * SS, out_px * SS), 0)
        ImageDraw.Draw(mask).ellipse((0, 0, out_px * SS - 1, out_px * SS - 1), fill=255)
        crop.putalpha(mask.resize((out_px, out_px), Image.LANCZOS))
        panels.append(crop)
    sheet = Image.new("RGBA", (out_px * 2 + 48, out_px + 32), (236, 236, 236, 255))
    for i, p in enumerate(panels):
        sheet.alpha_composite(p, (16 + i * (out_px + 16), 16))
    return sheet


def on(bg, img):
    out = Image.new("RGBA", img.size, bg + (255,))
    out.alpha_composite(img)
    return out.convert("RGB")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--master", default=os.path.join(ROOT, "tools", "kunt_fm_icon_master.png"))
    ap.add_argument("--mono", default=os.path.join(ROOT, "tools", "kunt_fm_icon_mono.png"))
    ap.add_argument("--res", default=os.path.join(ROOT, "app", "src", "main", "res"))
    ap.add_argument("--preview")
    args = ap.parse_args()

    master = Image.open(args.master).convert("RGBA")
    mono = Image.open(args.mono).convert("RGBA")
    if master.size != mono.size:
        raise SystemExit("master and mono must share one framing (sizes differ)")
    geo = subject_geometry(master)
    mono_geo = subject_geometry(mono)
    if np.abs(np.subtract(geo[0], mono_geo[0])).max() > 2:
        raise SystemExit("master and mono silhouettes differ: %s vs %s" % (geo[0], mono_geo[0]))
    print("subject bbox %s, enclosing circle centre (%.1f, %.1f) r %.1f px" % (geo[0], *geo[1], geo[2]))

    written = []
    for name, px in DENSITIES:
        d = os.path.join(args.res, "mipmap-" + name)
        os.makedirs(d, exist_ok=True)
        for fname, rnd in (("ic_launcher.png", False), ("ic_launcher_round.png", True)):
            p = os.path.join(d, fname)
            legacy_icon(master, geo, px, rnd).save(p, optimize=True)
            written.append(p)
    nodpi = os.path.join(args.res, "drawable-nodpi")
    os.makedirs(nodpi, exist_ok=True)
    fg = adaptive_layer(master, geo)
    fg.save(os.path.join(nodpi, "ic_launcher_foreground_img.png"), optimize=True)
    # Monochrome: launchers use only the alpha, so keep it white and drop the colour fringe.
    mono_fg = adaptive_layer(mono, geo)
    white = Image.new("RGBA", mono_fg.size, (255, 255, 255, 0))
    white.putalpha(mono_fg.getchannel("A"))
    white.save(os.path.join(nodpi, "ic_launcher_monochrome_img.png"), optimize=True)
    written += [os.path.join(nodpi, "ic_launcher_foreground_img.png"),
                os.path.join(nodpi, "ic_launcher_monochrome_img.png")]
    for p in written:
        print("wrote " + os.path.relpath(p, ROOT))

    if args.preview:
        os.makedirs(args.preview, exist_ok=True)
        legacy_icon(master, geo, 1024, False).save(os.path.join(args.preview, "task6_icon_1024.png"))
        legacy_icon(master, geo, 96, False).save(os.path.join(args.preview, "task6_icon_96.png"))
        legacy_icon(master, geo, 48, False).save(os.path.join(args.preview, "task6_icon_48.png"))
        on((40, 40, 44), mono).save(os.path.join(args.preview, "task6_mono.png"))
        circle_preview(fg).save(os.path.join(args.preview, "task6_adaptive_circle_preview.png"))
        print("wrote previews to " + args.preview)


if __name__ == "__main__":
    main()
