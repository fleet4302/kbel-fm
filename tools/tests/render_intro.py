"""Headless render test for the boombox startup intro in xmb_bg.html (worlds v2 engine).

Runs headless Chrome (SwiftShader WebGL) through Playwright against the real WebView page, loaded
from file:// exactly as the app loads it.

Pass 1  frames: lounge_dark and lounge_light at 412x915 (plus lounge_dark at 915x412 and 360x1000),
        ?introT = 0.3, 0.8, 1.2, 1.6, 2.2, 2.8. Saves a PNG of each, fails on any console or
        page error, on a PNG under 20 KB, or when the radio is missing from the frame (each frame
        is compared with a skipIntro=1 render made under the same frozen clock).
Pass 2  data script blocked (a missing model): the whole intro plays with no errors and still
        delivers every cue.
Pass 3  skipIntro=1 with a recording window.KuntIntro injected before load: zero cues in 1 s.
Pass 4  normal start: every cue arrives once, in order.
Pass 5  window.skipIntro() mid-intro: no further cues, no errors; bad setIntroLanding args ignored.
Pass 6  the intro module's guards on a bare page: a zero-size or non-finite canvas size never puts
        NaN/Infinity into the radio's transform; setLanding ignores non-number arguments.
Pass 7  ?theme= builds that world first and only that world; ids without a v2 world, the old
        `lounge` id and unknown ids land in a lounge; setVisualTheme still switches afterwards.

The page clock is Playwright's fake clock, paused, so frames are deterministic. Pages run at the low
quality tier (q=low): SwiftShader is slow and these passes test behaviour, not looks (the look is
covered by worlds_dev/shot.py stills and tools/tests/render_worlds.py).

Usage: python3 tools/tests/render_intro.py [--out DIR] [--only 1,2,...]
Exit code 0 when every pass is clean.
"""
import os
import sys
import tempfile

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ASSETS = os.path.join(ROOT, "app", "src", "main", "assets")
PAGE = "file://" + os.path.join(ASSETS, "xmb_bg.html")
DATA_SCRIPT = "kunt_fm_boombox_data.js"
OUT = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else os.path.join(ROOT, "build", "render_intro")

TIMES = [0.3, 0.8, 1.2, 1.6, 2.2, 2.8]
CONFIGS = [("lounge_dark", 412, 915), ("lounge_light", 412, 915),
           ("lounge_dark", 915, 412), ("lounge_dark", 360, 1000)]
FIRST = CONFIGS[0][0]
Q = "&q=low"                 # quality tier for every page of this test
HOUR = 10.5
MIN_PNG_BYTES = 20 * 1024
SETTLE_MS = 900              # fake-clock time run after load before a frame is taken
ALL_CUES = ["display", "letter0", "letter1", "letter2", "letter3", "letter4", "letter5",
            "tuned", "handoff", "done"]
CLOCK_START = 1764950400000  # fixed epoch ms for the fake clock

SEEDED = r"""
(function () {
  // The worlds are seeded by themselves; only the clock needs pinning. The fake clock still drifts a
  // few ms while the page loads: read 0 until the first frame.
  let started = false;
  const now = performance.now.bind(performance);
  performance.now = function () { return started ? now() : 0; };
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = function (cb) { return raf(function (t) { started = true; cb(t); }); };
})();
"""

RECORDER = r"""
window.__cues = [];
window.KuntIntro = { onCue: function (name) { window.__cues.push(String(name)); } };
"""


class Page:
    """One fresh browser context + page with error capture."""

    def __init__(self, browser, w, h, fake_clock=True, block_data=False):
        self.ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
        self.page = self.ctx.new_page()
        self.errors = []
        self.page.on("pageerror", lambda e: self.errors.append("pageerror: " + str(e)))
        self.page.on("console", self._console)
        if fake_clock:
            self.page.clock.install(time=CLOCK_START)
            self.page.clock.pause_at(CLOCK_START)
            self.page.add_init_script(SEEDED)
        self.page.add_init_script(RECORDER)
        self.block_data = block_data
        if block_data:
            self.page.route("**/" + DATA_SCRIPT, lambda route: route.abort())

    def _console(self, m):
        if m.type != "error" and not (m.type == "warning" and "failed" in m.text):
            return
        if "GL Driver Message" in m.text:
            return
        url = (m.location or {}).get("url", "")
        # The blocked data script's own load failure is the condition under test, not an error.
        if self.block_data and url.endswith("/" + DATA_SCRIPT) and m.text.startswith("Failed to load resource"):
            return
        self.errors.append("console error: %s (%s)" % (m.text, url))

    def goto(self, query):
        self.page.goto(PAGE + "?" + query + Q, timeout=240000)
        self.page.wait_for_function("window.KbelWorlds && window.KbelWorlds.info", timeout=240000)

    def run(self, ms):
        self.page.clock.run_for(ms)

    def cues(self):
        return self.page.evaluate("window.__cues.slice()")

    def shot(self, path):
        self.page.screenshot(path=path, timeout=240000)

    def close(self):
        self.ctx.close()


def load_rgb(path):
    return np.asarray(Image.open(path).convert("RGB"), dtype=np.int16)


def radio_check(frame_path, ref_path, t, w, h):
    """The radio must be drawn: compare with the skipIntro=1 render made under the same clock."""
    changed = np.abs(load_rgb(frame_path) - load_rgb(ref_path)).max(axis=2) > 24
    frac = float(changed.mean())
    if 0.8 <= t <= 2.2:
        return None if frac > 0.04 else "radio missing at introT=%g (%.2f%% of pixels changed)" % (t, frac * 100)
    if t >= 2.8:
        ys, xs = np.nonzero(changed)
        if len(xs) < 50:
            return "radio missing at introT=%g (%d pixels changed)" % (t, len(xs))
        cx, cy = xs.mean(), ys.mean()
        if not (cx < w * 0.35 and cy < h * 0.35):
            return "radio not near the top-left at introT=%g (centre %.0f,%.0f)" % (t, cx, cy)
    return None


def pass_frames(browser, failures):
    sheet = []
    for theme, w, h in CONFIGS:
        size = "%dx%d" % (w, h)
        ref = os.path.join(OUT, "ref", "skipintro_%s_%s.png" % (theme, size))
        pg = Page(browser, w, h)
        pg.goto("theme=%s&hour=%s&skipIntro=1" % (theme, HOUR))
        pg.run(SETTLE_MS)
        pg.shot(ref)
        failures += ["%s %s ref: %s" % (theme, size, e) for e in pg.errors]
        pg.close()
        for t in TIMES:
            name = "task3_%s_%s_t%s.png" % (theme, size, t)
            path = os.path.join(OUT, name)
            pg = Page(browser, w, h)
            pg.goto("theme=%s&hour=%s&introT=%s" % (theme, HOUR, t))
            pg.run(SETTLE_MS)
            pg.shot(path)
            problems = list(pg.errors)
            if pg.cues():
                problems.append("frozen introT fired cues %s" % pg.cues())
            pg.close()
            nbytes = os.path.getsize(path)
            if nbytes < MIN_PNG_BYTES:
                problems.append("PNG only %d bytes" % nbytes)
            r = radio_check(path, ref, t, w, h)
            if r:
                problems.append(r)
            print("  %-34s %7d B  %s" % (name, nbytes, "ok" if not problems else "FAIL"), flush=True)
            failures += ["%s: %s" % (name, p) for p in problems]
            if theme == FIRST and size == "412x915":
                sheet.append(path)
    if len(sheet) == len(TIMES):
        imgs = [Image.open(p).convert("RGB") for p in sheet]
        tw, th = imgs[0].width // 2, imgs[0].height // 2
        out = Image.new("RGB", (tw * len(imgs), th), (0, 0, 0))
        for i, im in enumerate(imgs):
            out.paste(im.resize((tw, th), Image.LANCZOS), (i * tw, 0))
        out.save(os.path.join(OUT, "task3_sheet.png"))


def pass_data_blocked(browser, failures):
    pg = Page(browser, 412, 915, block_data=True)
    pg.goto("theme=%s&hour=%s" % (FIRST, HOUR))
    pg.run(3600)
    cues = pg.cues()
    pg.shot(os.path.join(OUT, "task3_nodata_after.png"))
    problems = list(pg.errors)
    if cues != ALL_CUES:
        problems.append("cues without the model were %s" % cues)
    pg.close()
    print("  data script blocked: %s" % ("ok" if not problems else "FAIL"), flush=True)
    failures += ["data blocked: " + p for p in problems]


def pass_skip_param(browser, failures):
    pg = Page(browser, 412, 915, fake_clock=False)
    pg.goto("theme=%s&hour=%s&skipIntro=1" % (FIRST, HOUR))
    pg.page.wait_for_timeout(1000)
    cues = pg.cues()
    problems = list(pg.errors)
    if cues:
        problems.append("skipIntro=1 recorded cues %s" % cues)
    pg.close()
    print("  skipIntro=1 fires no cues: %s" % ("ok" if not problems else "FAIL"), flush=True)
    failures += ["skipIntro=1: " + p for p in problems]


def pass_cue_order(browser, failures):
    pg = Page(browser, 412, 915)
    pg.goto("theme=%s&hour=%s" % (FIRST, HOUR))
    pg.run(3600)
    cues = pg.cues()
    problems = list(pg.errors)
    if cues != ALL_CUES:
        problems.append("cues were %s" % cues)
    pg.close()
    print("  normal start cues in order: %s" % ("ok" if not problems else "FAIL"), flush=True)
    failures += ["cue order: " + p for p in problems]


def pass_skip_call(browser, failures):
    pg = Page(browser, 412, 915)
    pg.goto("theme=%s&hour=%s" % (FIRST, HOUR))
    problems = []
    if not pg.page.evaluate("typeof window.skipIntro === 'function' && typeof window.setIntroLanding === 'function'"):
        problems.append("window.skipIntro / window.setIntroLanding missing")
    else:
        pg.run(1000)
        before = pg.cues()
        pg.page.evaluate("window.setIntroLanding(null, 'x', -1); window.setIntroLanding(40, 70, 30); window.skipIntro()")
        pg.run(800)
        pg.page.evaluate("window.skipIntro()")
        pg.run(2500)
        after = pg.cues()
        if before[:1] != ["display"]:
            problems.append("no cues before the skip: %s" % before)
        if after != before:
            problems.append("cues after skipIntro(): %s" % after[len(before):])
    problems += pg.errors
    pg.close()
    print("  window.skipIntro() mid-intro: %s" % ("ok" if not problems else "FAIL"), flush=True)
    failures += ["skipIntro(): " + p for p in problems]


GUARD_PAGE = """<!DOCTYPE html><html><body>
<script>window.KBEL_WORLDS_NO_AUTOSTART = true;</script>
<script src="%(A)s/kunt_fm_boombox_data.js"></script><script src="%(A)s/worlds.bundle.js"></script>
<script>
const THREE = KbelWorlds.THREE;
const renderer = new THREE.WebGLRenderer();
renderer.setSize(412, 915, false);
const intro = KbelWorlds.Intro.create(renderer);
const group = intro.group;
window.ready = () => intro.ready && group.children.length > 0;
function finite() {
  group.updateMatrixWorld(true);
  return group.matrixWorld.elements.every(Number.isFinite);
}
window.guardChecks = function () {
  const out = [];
  for (const [w, h] of [[412, 0], [0, 915], [0, 0], [NaN, 915], [412, Infinity], [-1, 915]]) {
    intro.update(1.0, w, h);
    if (!finite() || group.visible) out.push("canvas size " + w + "x" + h + " reached the transform");
  }
  intro.update(1.0, 412, 915);
  if (!finite() || !group.visible) out.push("valid update after the guards did not show the radio");
  intro.update(2.99, 412, 915);
  const p0 = group.position.clone();
  intro.setLanding(null, undefined, null);
  intro.setLanding("12", true, [5]);
  intro.update(2.99, 412, 915);
  if (!finite() || group.position.distanceTo(p0) > 1e-9) out.push("setLanding accepted a non-number");
  intro.setLanding(200, 400, 60);
  intro.update(2.99, 412, 915);
  if (group.position.distanceTo(p0) < 1e-3) out.push("setLanding(200, 400, 60) did not move the landing");
  const t = KbelWorlds.Intro.timeline(1.0), legacy = window.KuntBoomboxIntro.timeline(1.0);
  if (JSON.stringify(t) !== JSON.stringify(legacy)) out.push("window.KuntBoomboxIntro.timeline differs from the module");
  return out;
};
</script></body></html>"""


def pass_guards(browser, failures):
    with tempfile.NamedTemporaryFile("w", suffix=".html", delete=False) as f:
        f.write(GUARD_PAGE % {"A": "file://" + ASSETS})
    pg = Page(browser, 412, 915, fake_clock=False)
    problems = []
    try:
        pg.page.goto("file://" + f.name, timeout=240000)
        pg.page.wait_for_function("window.ready()", timeout=120000)
        problems += pg.page.evaluate("window.guardChecks()")
    finally:
        problems += pg.errors
        pg.close()
        os.unlink(f.name)
    print("  intro guards: %s" % ("ok" if not problems else "FAIL"), flush=True)
    failures += ["guards: " + p for p in problems]


def pass_first_world(browser, failures):
    """The page builds the world from ?theme= first and only that one; ids without a world land in a lounge."""
    cases = [("theme=lounge_dark&skipIntro=1", ["lounge_dark"]), ("theme=lounge_light", ["lounge_light"]),
             ("theme=lounge&skipIntro=1&dark=0", ["lounge_dark"]),
             ("theme=lounge_auto&skipIntro=1&dark=1", ["lounge_dark"]),
             ("theme=lounge_auto&skipIntro=1&dark=0", ["lounge_light"]),
             ("theme=forest&skipIntro=1&dark=1", ["forest"]), ("theme=night_drive&skipIntro=1&dark=0", ["night_drive"]),
             ("theme=hell&skipIntro=1&dark=0", ["lounge_light"]), ("theme=rooftop&skipIntro=1&dark=1", ["lounge_dark"]),
             ("theme=bogus&skipIntro=1&dark=1", ["lounge_dark"]), ("theme=__proto__&skipIntro=1&dark=1", ["lounge_dark"]),
             ("skipIntro=1&dark=0", ["lounge_light"])]
    problems = []
    for query, want in cases:
        pg = Page(browser, 300, 660, fake_clock=False)
        pg.goto(query + "&hour=%s" % HOUR)
        pg.page.wait_for_timeout(300)
        built = pg.page.evaluate("window.KbelWorlds.info().built")
        if built != want:
            problems.append("%s built %s, expected %s" % (query, built, want))
        if query == "theme=lounge_light":
            # The later Android theme switch still works on top of the first world.
            pg.page.evaluate("window.setVisualTheme('lounge_dark')")
            pg.page.wait_for_timeout(200)
            built = pg.page.evaluate("window.KbelWorlds.info().built")
            if built != ["lounge_light", "lounge_dark"]:
                problems.append("setVisualTheme('lounge_dark') after lounge_light built %s" % built)
        problems += ["%s: %s" % (query, e) for e in pg.errors]
        pg.close()
    print("  first world follows ?theme=: %s" % ("ok" if not problems else "FAIL"), flush=True)
    failures += ["first world: " + p for p in problems]


def main():
    os.makedirs(os.path.join(OUT, "ref"), exist_ok=True)
    failures = []
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        passes = [pass_frames, pass_data_blocked, pass_skip_param, pass_cue_order, pass_skip_call, pass_guards,
                  pass_first_world]
        only = [int(x) for x in sys.argv[sys.argv.index("--only") + 1].split(",")] if "--only" in sys.argv else None
        for i, fn in enumerate(passes, 1):
            if only and i not in only:
                continue
            print("pass %d: %s%s" % (i, fn.__name__, (" -> " + OUT) if i == 1 else ""), flush=True)
            fn(browser, failures)
        browser.close()
    for f in failures:
        print("FAIL " + f)
    print("render_intro: %s" % ("PASS" if not failures else "%d failure(s)" % len(failures)))
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
