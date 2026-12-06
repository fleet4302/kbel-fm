"""Render the Settings theme thumbnails from the real 3D worlds (worlds v2 engine).

Loads app/src/main/assets/xmb_bg.html in headless Chrome (SwiftShader WebGL), renders one exact still
of each world in CROP_TOP (still mode, no intro) at its most characteristic hour, crops a 3:4 window
around the scene's subject and writes app/src/main/res/drawable-nodpi/theme_<id>.jpg (270x360, JPEG
quality 82): one per theme id of the app (data/VisualThemes.kt). theme_lounge_auto.jpg is the dark
lounge on the left half and the light lounge on the right, from the same two frames.

Deterministic: the same inputs give the same frame. Fails (exit 1) on any page error, a near-blank
frame, or a total over 350 KB.

Usage: python3 tools/render_theme_thumbs.py [--out DIR] [--frames DIR] [--only id,id]
  --frames DIR  also saves the uncropped 412x915 frames there (to choose a crop)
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

OUT_DIR = (sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else
           os.path.join(ROOT, "app", "src", "main", "res", "drawable-nodpi"))
VIEW_W, VIEW_H = 412, 915
THUMB_W, THUMB_H = 270, 360
QUALITY = 82
MAX_TOTAL_BYTES = 350 * 1024
MIN_STD = 8.0  # a frame flatter than this is treated as blank

# Top of the full-width 3:4 crop (412x549 CSS px) per world, chosen to frame its subject.
# theme id -> (top of the crop in CSS px, hour to render, world time in s). One entry per registered world.
CROP_TOP = {
    "lounge_dark": (150, 21.5, 12),   # round window on the alley, lamp, hi-fi and speakers
    "lounge_light": (150, 13.0, 12),  # the same room over the hills at midday
    "forest": (200, 13.0, 12),        # sun shafts over the camp
    "coast": (110, 13.0, 12),         # lighthouse, cove and the camper by day
    "aurora": (100, 22.0, 12),        # curtains over the frozen lake
    "christmas": (40, 17.3, 12),      # dusk: tree and windows lit, sky still blue
    "neon_city": (0, 21.5, 12),       # signs on, wet street
    "reef": (250, 13.0, 12),          # Snell's window over the coral garden
    "orbit": (90, 6.5, 12),           # sunrise in the cupola
    "night_drive": (50, 22.0, 12),    # moon over the coast road, dice and dashboard
}
FRAMES_DIR = sys.argv[sys.argv.index("--frames") + 1] if "--frames" in sys.argv else None
ONLY = sys.argv[sys.argv.index("--only") + 1].split(",") if "--only" in sys.argv else None


def render(browser, theme, hour, t=12):
    pg = ri.Page(browser, VIEW_W, VIEW_H, fake_clock=False)
    try:
        # still mode: one exact frame at world time t, no intro
        pg.page.goto(ri.PAGE + "?theme=%s&hour=%s&radio=music&t=%s" % (theme, hour, t), timeout=600000)
        pg.page.wait_for_function("window.__done === true", timeout=600000)
        png = pg.page.screenshot(timeout=240000)
        return Image.open(io.BytesIO(png)).convert("RGB"), list(pg.errors)
    finally:
        pg.close()


def thumb(frame, top):
    crop_h = VIEW_W * THUMB_H // THUMB_W
    top = max(0, min(top, VIEW_H - crop_h))
    return frame.crop((0, top, VIEW_W, top + crop_h)).resize((THUMB_W, THUMB_H), Image.LANCZOS)


def save(img, theme, failures):
    std = float(np.asarray(img, dtype=np.float32).std())
    if std < MIN_STD:
        failures.append("%s: frame looks blank (std %.1f)" % (theme, std))
    path = os.path.join(OUT_DIR, "theme_%s.jpg" % theme)
    img.save(path, "JPEG", quality=QUALITY, optimize=True)
    size = os.path.getsize(path)
    print("  theme_%-16s %6d B  std %.1f" % (theme + ".jpg", size, std), flush=True)
    return size


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    if FRAMES_DIR:
        os.makedirs(FRAMES_DIR, exist_ok=True)
    failures, total, thumbs = [], 0, {}
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        for theme, (top, hour, t) in CROP_TOP.items():
            if ONLY and theme not in ONLY:
                continue
            frame, errors = render(browser, theme, hour, t)
            failures += ["%s: %s" % (theme, e) for e in errors]
            if FRAMES_DIR:
                frame.save(os.path.join(FRAMES_DIR, "%s.png" % theme))
            thumbs[theme] = thumb(frame, top)
            total += save(thumbs[theme], theme, failures)
        browser.close()
    if "lounge_dark" in thumbs and "lounge_light" in thumbs:
        # lounge_auto follows the system: the dark room on the left half, the light one on the right
        auto = thumbs["lounge_dark"].copy()
        auto.paste(thumbs["lounge_light"].crop((THUMB_W // 2, 0, THUMB_W, THUMB_H)), (THUMB_W // 2, 0))
        total += save(auto, "lounge_auto", failures)
    print("  total %d B (limit %d)" % (total, MAX_TOTAL_BYTES))
    if total > MAX_TOTAL_BYTES:
        failures.append("total %d B over %d" % (total, MAX_TOTAL_BYTES))
    for f in failures:
        print("FAIL " + f)
    print("render_theme_thumbs: %s" % ("PASS" if not failures else "%d failure(s)" % len(failures)))
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
