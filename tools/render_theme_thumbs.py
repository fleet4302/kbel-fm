"""Render the Settings theme thumbnails from the real 3D worlds.

Loads app/src/main/assets/xmb_bg.html in headless Chrome (SwiftShader WebGL) with the helpers in
tools/tests/render_intro.py (fake paused clock, seeded Math.random), renders each world at
hour 21.5 with skipIntro=1, crops a 3:4 window around the scene's subject and writes
app/src/main/res/drawable-nodpi/theme_<id>.jpg (270x360, JPEG quality 82).

Deterministic: the same inputs give byte-identical JPEGs. Fails (exit 1) on any page error,
a near-blank frame, or a total over 350 KB.

Usage: python3 tools/render_theme_thumbs.py
"""
import io
import os
import sys

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools", "tests"))
import render_intro as ri  # noqa: E402  (shared page helpers)

OUT_DIR = os.path.join(ROOT, "app", "src", "main", "res", "drawable-nodpi")
VIEW_W, VIEW_H = 412, 915
HOUR = 21.5
SETTLE_MS = 400
THUMB_W, THUMB_H = 270, 360
QUALITY = 82
MAX_TOTAL_BYTES = 350 * 1024
MIN_STD = 8.0  # a frame flatter than this is treated as blank

# Top of the full-width 3:4 crop (412x549 CSS px) per world, chosen to frame its subject.
CROP_TOP = {
    "forest": 170,     # pines either side of the clearing
    "christmas": 200,  # village, lit tree and cabins
    "desert": 180,     # moon, mesas and the road to the horizon
    "coast": 140,      # lighthouse on its rock
    "aurora": 60,      # aurora curtains over the river
    "rooftop": 100,    # lit towers and the roof edge
    "lounge": 160,     # window, lamp, hi-fi and speakers
    "heaven": 150,     # moon, arch and cloud floor
    "hell": 280,       # pillars and the lava field
}


def render(browser, theme):
    pg = ri.Page(browser, VIEW_W, VIEW_H)
    try:
        pg.goto("theme=%s&hour=%s&skipIntro=1" % (theme, HOUR))
        pg.run(SETTLE_MS)
        png = pg.page.screenshot(timeout=240000)
        return Image.open(io.BytesIO(png)).convert("RGB"), list(pg.errors)
    finally:
        pg.close()


def thumb(frame, top):
    crop_h = VIEW_W * THUMB_H // THUMB_W
    top = max(0, min(top, VIEW_H - crop_h))
    return frame.crop((0, top, VIEW_W, top + crop_h)).resize((THUMB_W, THUMB_H), Image.LANCZOS)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    failures, total = [], 0
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        for theme, top in CROP_TOP.items():
            frame, errors = render(browser, theme)
            failures += ["%s: %s" % (theme, e) for e in errors]
            img = thumb(frame, top)
            std = float(np.asarray(img, dtype=np.float32).std())
            if std < MIN_STD:
                failures.append("%s: frame looks blank (std %.1f)" % (theme, std))
            path = os.path.join(OUT_DIR, "theme_%s.jpg" % theme)
            img.save(path, "JPEG", quality=QUALITY, optimize=True)
            size = os.path.getsize(path)
            total += size
            print("  theme_%-10s %6d B  std %.1f" % (theme + ".jpg", size, std), flush=True)
        browser.close()
    print("  total %d B (limit %d)" % (total, MAX_TOTAL_BYTES))
    if total > MAX_TOTAL_BYTES:
        failures.append("total %d B over %d" % (total, MAX_TOTAL_BYTES))
    for f in failures:
        print("FAIL " + f)
    print("render_theme_thumbs: %s" % ("PASS" if not failures else "%d failure(s)" % len(failures)))
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
