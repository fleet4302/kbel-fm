"""Headless checks for the worlds v2 engine through the real app page (xmb_bg.html, loaded from file://).

Pass 1  stills: every registered world at its two most telling hours (STILL_HOURS; talk at the first,
        music at the second), 412x915 @2x. Saves a PNG of each plus one contact sheet of all of them
        (all_worlds.jpg); fails on a console error or warning, a flat or near-black frame, or a frame
        over the draw-call / triangle ceiling. `--hours 3,6.5,9,13,18.5,22` renders those hours instead,
        talk and music each (the long version: 120 stills).
Pass 2  theme switches: the two lounges a -> b -> a -> b -> a, then all ten worlds in sequence twice.
        Geometry and texture counts must return to the same numbers every time a world comes back
        (nothing leaks), and every id must build its own world.
Pass 3  entry points: every window function the app calls exists; talk/music, handoverPulse (1 -> 0 in
        about 2.5 s), the accelerated cycle and dial swipes do what they say; ids without a v2 world
        (the removed heaven, hell, desert, rooftop,
        the old `lounge`, anything unknown) resolve to a lounge; lounge_auto follows setSystemDark live; the app's call pattern (theme, cycle
        and state re-sent on every radio change) never rebuilds a world; the set of visible lights stays
        the same through a whole day in every world (a change recompiles every lit shader), with at most
        four lights besides the hemisphere/ambient one and two shadow casters per scene (the lounge room
        is the contract's one exception), and no shadow map over 2048. No world compiles a new program
        after its first frames, shadow depth variants aside (a runtime compile is a visible hitch on a phone). The phases whose
        speed changes at run time (reef caustics, plankton drift and turtle flippers, night_drive
        windscreen beads, neon_city rain drift) move at the same speed after 2 h of uptime as at 10 s.
Pass 4  live loop on real time: frames advance with no errors and (SwiftShader being far under 60 fps)
        the automatic quality step-down walks high -> mid -> low once, stays there, and is remembered
        only after the low tier has held for 20 s.
Pass 5  failures: a world whose create() throws, and one whose update() keeps throwing, land in
        lounge_dark, are tried once only however often the app re-sends the theme, and leak nothing;
        a world that writes NaN and Inf into the frame does not black out or flood the bloom; a WebGL
        context loss and restore rebuilds the same world, which then draws without errors.

The rules behind pass 4 (and the 90 / 144 Hz cases SwiftShader cannot show) are unit-tested without a
browser in tools/tests/worlds_perf.test.js.

Usage: python3 tools/tests/render_worlds.py [--out DIR] [--only 1,2,...] [--hours 3,6.5,...]
Exit code 0 when every pass is clean. Pass 1 takes about five minutes under SwiftShader.
"""
import json
import os
import sys

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PAGE = "file://" + os.path.join(ROOT, "app", "src", "main", "assets", "xmb_bg.html")
OUT = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else os.path.join(ROOT, "build", "render_worlds")
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
WORLD_IDS = ["aurora", "christmas", "coast", "forest", "lounge_dark", "lounge_light", "neon_city", "night_drive",
             "orbit", "reef"]  # what the bundle must register (worlds_src/worlds/index.js)
# the two stills of pass 1 per world: (hour with talk, hour with music)
STILL_HOURS = {"lounge_dark": (13, 22), "lounge_light": (13, 18.5), "forest": (13, 22), "coast": (13, 22),
               "aurora": (13, 22), "christmas": (10, 17.5), "neon_city": (19.5, 0.5), "reef": (13, 22),
               "orbit": (13, 6.5), "night_drive": (18.5, 22)}
ALL_HOURS = ([float(x) for x in sys.argv[sys.argv.index("--hours") + 1].split(",")] if "--hours" in sys.argv else None)
MAX_LIGHTS = 4         # per scene, besides one hemisphere/ambient light
MAX_SHADOWED = 2
MAX_SHADOW_MAP = 2048
MAX_CALLS = 150        # the contract's budget on high (WORLD_CONTRACT.md section 7), whole frame
MAX_TRIANGLES = 600_000
LEGACY_IDS = ["heaven", "hell", "desert", "rooftop", "lounge", "nonsense", "__proto__", ""]  # no v2 world: a lounge
ENTRY_POINTS = ["setVisualTheme", "setRadioVisualState", "setAcceleratedCycle", "onDialSwipe", "skipIntro",
                "setIntroLanding", "handoverPulse", "setSystemDark", "__frame"]


def open_page(browser, query, w=412, h=915, dpr=1):
    ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=dpr)
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
    pg.on("console", lambda m: errs.append("%s: %s" % (m.type, m.text))
          if m.type in ("error", "warning") and "GL Driver Message" not in m.text else None)
    pg.goto(PAGE + "?" + query, timeout=600000)
    pg.wait_for_function("window.__done === true", timeout=600000)
    return ctx, pg, errs


def info(pg):
    return pg.evaluate("window.KbelWorlds.info()")


def pass_stills(browser, failures):
    ctx, pg, _ = open_page(browser, "t=0&skipIntro=1&q=low&dpr=0.5", 200, 400)
    ids = pg.evaluate("window.KbelWorlds.ids")
    ctx.close()
    if sorted(ids) != sorted(WORLD_IDS):
        failures.append("stills: the bundle registers %s, expected %s" % (sorted(ids), sorted(WORLD_IDS)))
    shots = []
    for wid in ids:
        if ALL_HOURS:
            shots += [(wid, h, radio) for radio in ("talk", "music") for h in ALL_HOURS]
        else:
            h_talk, h_music = STILL_HOURS.get(wid, (13, 22))
            shots += [(wid, h_talk, "talk"), (wid, h_music, "music")]
    thumbs = []
    for wid, hour, radio in shots:
        name = "%s_%s_%s.png" % (wid, hour, radio)
        path = os.path.join(OUT, name)
        ctx, pg, errs = open_page(browser, "theme=%s&hour=%s&radio=%s&t=12" % (wid, hour, radio), dpr=2)
        pg.wait_for_timeout(200)
        pg.screenshot(path=path, timeout=600000)
        i = info(pg)
        ctx.close()
        im = Image.open(path).convert("RGB")
        a = np.asarray(im, dtype=np.float32)
        problems = list(errs)
        if i["world"] != wid:
            problems.append("built %s" % i["world"])
        if a.std() < 12:
            problems.append("flat frame (std %.1f)" % a.std())
        if a.mean() < 14:
            problems.append("near-black frame (mean %.1f)" % a.mean())
        if (a.min(axis=2) > 250).mean() > 0.06:
            problems.append("blown highlights (%.1f%% of pixels)" % ((a.min(axis=2) > 250).mean() * 100))
        if i["calls"] > MAX_CALLS:
            problems.append("%d draw calls" % i["calls"])
        if i["triangles"] > MAX_TRIANGLES:
            problems.append("%d triangles" % i["triangles"])
        print("  %-34s calls %3d  tris %6d  mean %5.1f  %s" % (name, i["calls"], i["triangles"], a.mean(),
                                                            "ok" if not problems else "FAIL"), flush=True)
        failures += ["%s: %s" % (name, p) for p in problems]
        thumbs.append(im.resize((206, 458), Image.LANCZOS))
    per_row = len(shots) // len(ids) * 5 if not ALL_HOURS else len(ALL_HOURS) * 2
    rows = -(-len(thumbs) // per_row)
    sheet = Image.new("RGB", (206 * per_row, 458 * rows))
    for k, t in enumerate(thumbs):
        sheet.paste(t, (206 * (k % per_row), 458 * (k // per_row)))
    sheet.save(os.path.join(OUT, "all_worlds.jpg"), quality=90)


def pass_switch(browser, failures):
    # start on the other world, so that every visit counted below is a fresh build drawn at one time
    ctx, pg, errs = open_page(browser, "theme=lounge_light&hour=22&t=20&dpr=1")
    seen = {}
    problems = []
    for step, wid in enumerate(["lounge_dark", "lounge_light", "lounge_dark", "lounge_light", "lounge_dark"]):
        # the same world time on every visit: the counts only include what has been drawn so far
        pg.evaluate("window.setVisualTheme('%s'); window.__frame(20); window.__frame(20.5)" % wid)
        i = info(pg)
        mem = (i["geometries"], i["textures"])
        print("  %-13s geometries %4d  textures %3d  programs %3d" % (wid, i["geometries"], i["textures"], i["programs"]), flush=True)
        if i["world"] != wid:
            problems.append("step %d showed %s" % (step, i["world"]))
        if wid in seen and seen[wid] != mem:
            problems.append("%s came back with %s, first time %s" % (wid, mem, seen[wid]))
        seen.setdefault(wid, mem)
    problems += errs
    ctx.close()
    # all ten in sequence, twice (what a user paging through Settings does)
    ctx, pg, errs = open_page(browser, "theme=lounge_light&hour=22&t=20&dpr=0.5&q=high", 206, 458)
    ids = pg.evaluate("window.KbelWorlds.ids")
    seen = {}
    for lap in range(2):
        for wid in ids:
            pg.evaluate("window.setVisualTheme('%s'); window.__frame(20); window.__frame(20.5); window.__frame(21)" % wid)
            i = info(pg)
            mem = (i["geometries"], i["textures"])
            print("  lap %d %-13s geometries %4d  textures %3d" % (lap + 1, wid, i["geometries"], i["textures"]), flush=True)
            if i["world"] != wid:
                problems.append("theme %s showed %s" % (wid, i["world"]))
            if wid in seen and seen[wid] != mem:
                problems.append("%s came back with %s, first time %s" % (wid, mem, seen[wid]))
            seen.setdefault(wid, mem)
    if info(pg)["failed"]:
        problems.append("worlds failed: %s" % info(pg)["failed"])
    problems += errs
    ctx.close()
    print("  switches keep memory level: %s" % ("ok" if not problems else "FAIL"), flush=True)
    failures += ["switch: " + p for p in problems]


LIGHT_COUNT_JS = """(() => {
  const w = window.KbelWorlds.engine.world(), out = [];
  for (const [name, root] of [['scene', w.scene], ['backdrop', w.backdrop]]) {
    if (!root) continue;
    const r = { in: name, lights: 0, shadowed: 0, hidden: 0, map: 0 };
    root.traverse((o) => {
      if (!o.isLight) return;
      for (let p = o; p; p = p.parent) if (!p.visible) { r.hidden++; break; }
      if (o.isHemisphereLight || o.isAmbientLight) return;
      r.lights++;
      if (o.castShadow) { r.shadowed++; r.map = Math.max(r.map, o.shadow.mapSize.x, o.shadow.mapSize.y); }
    });
    out.push(r);
  }
  return out;
})()"""


# world id -> (probe key, period it wraps at, the two start times compared, the highest speed the effect can
# have, whether its speed depends on t only through the radio state). The start times are about 10 s and
# about 2 h into the page's life, at the same point of each world's own cycle (reef 300 s, night_drive
# 360 s). Each run steps update() at 30 fps for 4 s while the radio goes from talk to music, the change
# that used to make these effects race (with t × speed, at t = 7210 s they ran at hundreds to thousands
# of units a second). Where the speed also follows slow sines of t (the reef current, the neon_city wind)
# only the ceiling applies; elsewhere both runs must match.
PHASE_PROBES = {
    "reef": [("caus", 1000, (10, 7210), 2.2, True), ("drift0", 16, (10, 7210), 0.3, False),
             ("drift2", 16, (10, 7210), 0.3, False), ("turtle", 6.283185307179586, (10, 7210), 2.0, True)],
    "night_drive": [("bead", 10, (95, 95 + 20 * 360), 1.05, True)],
    "neon_city": [("rainX", 16, (10, 7210), 4.5, False)],
}
PHASE_JS = """(([key, period, t0]) => {
  const w = window.KbelWorlds.engine.world();
  const read = () => { const p = w.probe(); return key.startsWith('drift') ? p.drift[+key.slice(5)] : p[key]; };
  const env = { hour: 13, music: false, pulse: 0, mode: 'talk', energy: 0.55, drift: 0, dark: true };
  const dt = 1 / 30;
  let t = t0, prev = null, top = 0;
  for (let i = 0; i < 120; i++) {
    if (i === 30) { env.mode = 'music'; env.music = true; }
    env.energy += ((env.music ? 1 : 0.55) - env.energy) * Math.min(1, dt * 1.8); // the engine's smoothing
    t += dt;
    w.update(t, dt, env);
    const v = read();
    if (prev !== null) {
      let d = v - prev;
      if (period) d = ((((d + period / 2) % period) + period) % period) - period / 2;
      top = Math.max(top, Math.abs(d) / dt);
    }
    prev = v;
  }
  return top;
})"""


# Programs, split into shadow depth variants and the rest. The engine compiles a world's materials before
# its first frame (renderer.compile), so the rest must not grow while the world runs; three only makes a
# shadow depth variant when a shadow map is first drawn with that caster, so those can still appear late
# (each is a tiny program).
PROGRAMS_JS = """(() => {
  const ps = window.KbelWorlds.engine.renderer.info.programs;
  const depth = ps.filter((p) => /^(depth|distance),/.test(p.cacheKey)).length;
  return [ps.length - depth, depth];
})()"""


def check_phases(pg, wid, problems):
    for key, period, starts, ceiling, same in PHASE_PROBES.get(wid, []):
        rates = [pg.evaluate(PHASE_JS + "(%s)" % json.dumps([key, period, t0])) for t0 in starts]
        print("  %-13s %-7s top speed at t=%gs: %.4f/s, at t=%gs: %.4f/s" % (wid, key, starts[0], rates[0], starts[1], rates[1]),
              flush=True)
        if rates[1] > ceiling or rates[0] > ceiling:
            problems.append("%s %s moves at %.3f/s (t=%g) and %.3f/s (t=%g), over %.2f/s" % (wid, key, rates[0], starts[0], rates[1], starts[1], ceiling))
        if same and abs(rates[1] - rates[0]) > 1e-3 * max(1.0, rates[0]):
            problems.append("%s %s moves at %.4f/s after 2 h but %.4f/s after 10 s" % (wid, key, rates[1], rates[0]))


def pass_api(browser, failures):
    problems = []
    ctx, pg, errs = open_page(browser, "theme=lounge_dark&hour=22&t=0&q=low&dpr=0.5&dark=1", 300, 660)
    missing = pg.evaluate("(%s).filter((n) => typeof window[n] !== 'function')" % json.dumps(ENTRY_POINTS))
    if missing:
        problems.append("missing entry points %s" % missing)
    pg.evaluate("window.setRadioVisualState('talk'); window.__frame(1)")
    if info(pg)["mode"] != "talk" or pg.evaluate("window.KbelWorlds.engine.env.music") is not False:
        problems.append("talk state not applied")
    pg.evaluate("window.setRadioVisualState('music'); window.__frame(1.05)")
    i = info(pg)
    if i["mode"] != "music" or pg.evaluate("window.KbelWorlds.engine.env.music") is not True:
        problems.append("music state not applied")
    if i["pulse"] < 0.95:
        problems.append("talk -> music did not start a pulse (%.2f)" % i["pulse"])
    pg.evaluate("window.__frame(5); window.handoverPulse(); window.__frame(5.01)")
    p0 = info(pg)["pulse"]
    pg.evaluate("window.__frame(6.25)")
    p1 = info(pg)["pulse"]
    pg.evaluate("window.__frame(7.6)")
    p2 = info(pg)["pulse"]
    if not (p0 > 0.98 and 0.2 < p1 < 0.8 and p2 < 0.01):
        problems.append("handoverPulse ran %.2f -> %.2f -> %.2f, expected 1 -> ~0.5 -> 0 over 2.5 s" % (p0, p1, p2))
    pg.evaluate("window.onDialSwipe(1); window.__frame(7.7)")
    if not pg.evaluate("window.KbelWorlds.engine.env.drift") > 0.01:
        problems.append("onDialSwipe did not move the camera drift")
    for wid in LEGACY_IDS + ["lounge_auto"]:
        pg.evaluate("window.setVisualTheme(%s); window.__frame(8)" % json.dumps(wid))
        if info(pg)["world"] != "lounge_dark":
            problems.append("theme %r with system dark showed %s" % (wid, info(pg)["world"]))
    pg.evaluate("window.setVisualTheme('lounge_auto'); window.setSystemDark(false); window.__frame(9)")
    if info(pg)["world"] != "lounge_light":
        problems.append("lounge_auto did not follow setSystemDark(false)")
    pg.evaluate("window.setSystemDark(true); window.__frame(10)")
    if info(pg)["world"] != "lounge_dark":
        problems.append("lounge_auto did not follow setSystemDark(true)")
    pg.evaluate("window.setVisualTheme('lounge_light'); window.setSystemDark(true); window.__frame(11)")
    if info(pg)["world"] != "lounge_light":
        problems.append("an explicit lounge_light was overridden by system dark")
    # the app's own pattern (Ps3WaveBackground.kt): theme, cycle and state are re-sent together on every
    # radio state change. It must never rebuild a world or restart the clock.
    pg.evaluate("window.setVisualTheme('lounge_dark'); window.__frame(12)")
    b0 = info(pg)
    for k, mode in enumerate(["talk", "music", "paused", "music", "idle", "talk", "music", "talk"]):
        pg.evaluate("window.setVisualTheme('lounge_dark'); window.setAcceleratedCycle(false); "
                    "window.setRadioVisualState('%s'); window.__frame(%s)" % (mode, 12.5 + k * 0.5))
    b1 = info(pg)
    if b1["built"] != b0["built"] or b1["attempts"] != b0["attempts"]:
        problems.append("re-sending the same theme rebuilt the world: %s -> %s" % (b0["built"], b1["built"]))
    problems += errs
    ctx.close()
    # lights: three compiles lit shaders for the number of visible lights, so that number must not move
    for wid in WORLD_IDS:
        ctx, pg, errs = open_page(browser, "theme=%s&t=0&q=high&dpr=0.5" % wid, 206, 458)
        if info(pg)["world"] != wid:
            problems.append("theme %s showed %s" % (wid, info(pg)["world"]))
        seen = set()
        programs = None
        for k, hour in enumerate([0, 3, 5.5, 6.5, 9, 13, 17, 19.5, 20.5, 22]):
            for t in (3.0, 9.6, 16.0):  # cars on the avenue, none, walkers
                pg.evaluate("window.__setEnv({hour: %s}); window.__frame(%s)" % (hour, k * 40 + t))
                seen.add(json.dumps(info(pg)["lights"], sort_keys=True))
            if k == 0:
                programs = pg.evaluate(PROGRAMS_JS)
        print("  %-13s visible lights through the day: %s" % (wid, " | ".join(sorted(seen))), flush=True)
        late = pg.evaluate(PROGRAMS_JS)
        print("  %-13s programs after the first hour: %d (+%d shadow depth), after the whole day: %d (+%d shadow depth)"
              % (wid, programs[0], programs[1], late[0], late[1]), flush=True)
        if late[0] != programs[0]:
            problems.append("%s compiled %d new program(s) while it ran through the day" % (wid, late[0] - programs[0]))
        check_phases(pg, wid, problems)
        if len(seen) != 1:
            problems.append("%s: the set of visible lights changes with the hour or the traffic: %s" % (wid, sorted(seen)))
        # the contract's light budget, counted on the scene graph (hidden lights included)
        for part in pg.evaluate(LIGHT_COUNT_JS):
            room = wid.startswith("lounge") and part["in"] == "scene"  # five small lights, the stated exception
            if part["lights"] > (5 if room else MAX_LIGHTS) or part["shadowed"] > MAX_SHADOWED:
                problems.append("%s %s: %d lights, %d of them shadowed" % (wid, part["in"], part["lights"], part["shadowed"]))
            if part["hidden"]:
                problems.append("%s %s: %d light(s) hidden or inside a hidden group" % (wid, part["in"], part["hidden"]))
            if part["map"] > MAX_SHADOW_MAP:
                problems.append("%s %s: a %d px shadow map" % (wid, part["in"], part["map"]))
        problems += errs
        ctx.close()
    # the clock: fixed hour wins; without it the accelerated cycle runs 24 h in 180 s
    ctx, pg, errs = open_page(browser, "theme=lounge_dark&t=0&q=low&dpr=0.5", 300, 660)
    pg.evaluate("window.setAcceleratedCycle(true); window.__frame(0)")
    h0 = info(pg)["hour"]
    pg.evaluate("for (let k = 1; k <= 150; k++) window.__frame(k * 0.1)")
    h1 = info(pg)["hour"]
    moved = (h1 - h0) % 24
    if not 1.9 < moved < 2.1:
        problems.append("accelerated cycle moved %.2f h in 15 s, expected 2.0" % moved)
    problems += errs
    ctx.close()
    print("  entry points, pulse, cycle, theme resolution: %s" % ("ok" if not problems else "FAIL"), flush=True)
    failures += ["api: " + p for p in problems]


def pass_live(browser, failures):
    problems = []
    ctx, pg, errs = open_page(browser, "theme=lounge_dark&skipIntro=1&hour=22&dpr=1", 300, 660)
    pg.evaluate("try { localStorage.removeItem('kbel.worlds.tier'); } catch (e) {}")
    pg.reload()
    pg.wait_for_function("window.__done === true", timeout=600000)
    tiers = [info(pg)["tier"]]
    f0 = info(pg)["frames"]
    stored = "JSON.parse(localStorage.getItem('kbel.worlds.tier') || '{}').tier"
    early = None  # what was remembered at the moment the low tier was reached (must be nothing yet)
    secs = 0
    while secs < 120 and pg.evaluate(stored) != "low":
        pg.wait_for_timeout(3000)
        secs += 3
        t = info(pg)["tier"]
        if t != tiers[-1]:
            tiers.append(t)
            if t == "low":
                early = pg.evaluate(stored)
    pg.wait_for_timeout(6000)
    i = info(pg)
    if i["tier"] != tiers[-1]:
        tiers.append(i["tier"])
    print("  live loop: %d frames in %d s, tiers %s, built %s" % (i["frames"] - f0, secs + 6, tiers, i["built"]), flush=True)
    if i["frames"] - f0 < 20:
        problems.append("only %d frames" % (i["frames"] - f0))
    if tiers != ["high", "mid", "low"]:
        problems.append("tiers went %s, expected high -> mid -> low once" % tiers)
    if early is not None:
        problems.append("the step-down was remembered at once (%s), before the tier had held" % early)
    if pg.evaluate(stored) != "low":
        problems.append("the step-down was not remembered")
    problems += errs
    ctx.close()
    print("  live loop + automatic step-down: %s" % ("ok" if not problems else "FAIL"), flush=True)
    failures += ["live: " + p for p in problems]


def pass_failures(browser, failures):
    problems = []
    ctx, pg, errs = open_page(browser, "theme=lounge_light&hour=13&t=0&q=low&dpr=0.5&dark=0", 300, 660)
    pg.evaluate("""(() => {
      const T = window.KbelWorlds.THREE, e = window.KbelWorlds.engine;
      window.__n = { create: 0, update: 0 };
      // throws after it has drawn a scene of its own into a cube target (what a reflection capture does)
      e.register({ id: 'boom', create(ctx) {
        window.__n.create++;
        const scene = new T.Scene();
        for (let i = 0; i < 5; i++) scene.add(new T.Mesh(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial({ map: new T.DataTexture(new Uint8Array(4), 1, 1) })));
        scene.children.forEach((m) => (m.material.map.needsUpdate = true));
        scene.add(new T.HemisphereLight());
        const rt = ctx.track(new T.WebGLCubeRenderTarget(16));
        new T.CubeCamera(0.1, 10, rt).update(ctx.renderer, scene);
        throw new Error('boom on purpose');
      } });
      e.register({ id: 'wobbly', create(ctx) {
        window.__n.create++;
        const scene = new T.Scene();
        scene.add(new T.Mesh(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial()));
        return { scene, camera: new T.PerspectiveCamera(), update() { window.__n.update++; throw new Error('wobble on purpose'); } };
      } });
    })()""")
    pg.evaluate("window.__frame(8); window.__frame(8.5); window.__frame(9)")
    base = info(pg)
    # the app re-sends the theme on every radio state change: ten times, with mode changes in between
    for k in range(10):
        pg.evaluate("window.setVisualTheme('boom'); window.setAcceleratedCycle(false); window.setRadioVisualState('%s'); "
                    "window.__frame(%s)" % ("music" if k % 2 else "talk", 2 + k * 0.5))
    i = info(pg)
    n = pg.evaluate("window.__n")
    print("  after the failed build: %s" % {k: i[k] for k in ("world", "built", "failed", "attempts", "geometries", "textures")}, flush=True)
    if i["world"] != "lounge_dark":
        problems.append("a world that failed to build fell back to %s, not lounge_dark" % i["world"])
    if n["create"] != 1:
        problems.append("the failing create() ran %d times, expected once" % n["create"])
    if i["built"] != base["built"] + ["lounge_dark"]:
        problems.append("builds after ten calls for a failing world: %s" % i["built"])
    if "boom" not in i["failed"]:
        problems.append("the failed world is not listed: %s" % i["failed"])
    # nothing of the failed world may stay on the GPU: come back to the first world and compare
    pg.evaluate("window.setVisualTheme('lounge_light'); window.__frame(8); window.__frame(8.5); window.__frame(9)")
    back = info(pg)
    if (back["geometries"], back["textures"]) != (base["geometries"], base["textures"]):
        problems.append("after a failed build: %s geometries / %s textures, before it %s / %s"
                        % (back["geometries"], back["textures"], base["geometries"], base["textures"]))
    # a world whose update() keeps throwing is replaced after three frames and not tried again
    pg.evaluate("window.setVisualTheme('wobbly'); for (let k = 0; k < 8; k++) window.__frame(10 + k * 0.1)")
    i = info(pg)
    n = pg.evaluate("window.__n")
    if i["world"] != "lounge_dark" or "wobbly" not in i["failed"]:
        problems.append("a world whose update() throws was not replaced by lounge_dark (showing %s)" % i["world"])
    if n["update"] != 3:
        problems.append("the throwing update() ran %d times, expected 3" % n["update"])
    pg.evaluate("for (let k = 0; k < 5; k++) { window.setVisualTheme('wobbly'); window.__frame(12 + k * 0.1); }")
    if pg.evaluate("window.__n.create") != 2:
        problems.append("a world that kept throwing was built again")
    expected = ["world boom failed to build", "world wobbly update failed"]
    odd = [e for e in errs if not any(x in e for x in expected)]
    if len(errs) - len(odd) != 2:
        problems.append("expected exactly one warning per failed world, got %d" % (len(errs) - len(odd)))
    problems += odd
    ctx.close()
    # a world whose shader divides by zero over a patch of the frame: without the engine's guard the bloom
    # spreads the NaN over everything (a black frame) and the Inf floods it white
    ctx, pg, errs = open_page(browser, "theme=lounge_dark&hour=13&t=0&q=high&dpr=1", 206, 458)
    pg.evaluate("""(() => {
      const T = window.KbelWorlds.THREE;
      window.KbelWorlds.engine.register({ id: 'nanny', create(ctx) {
        const scene = new T.Scene();
        scene.add(new T.Mesh(new T.PlaneGeometry(40, 40), new T.MeshBasicMaterial({ color: 0x3a6ea5 })));
        const bad = (expr, x) => {
          const m = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({ uniforms: { z: { value: 0 } },
            vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
            fragmentShader: 'uniform float z; void main(){ gl_FragColor = vec4(vec3(' + expr + '), 1.0); }' }));
          m.position.set(x, 0, 0.1);
          scene.add(m);
        };
        bad('z / z', -0.7);
        bad('1.0 / z', 0.7);
        ctx.post.bloom.strength = 1.5;
        const camera = new T.PerspectiveCamera(46, ctx.size.aspect, 0.1, 100);
        camera.position.z = 8;
        return { scene, camera, update() {} };
      } });
      window.setVisualTheme('nanny'); window.__frame(1); window.__frame(1.1);
    })()""")
    shot = os.path.join(OUT, "nan_guard.png")
    pg.screenshot(path=shot, timeout=600000)
    a = np.asarray(Image.open(shot).convert("RGB"), dtype=np.float32)
    corner = a[:60, :60].mean(axis=(0, 1))  # far from both patches: must still be the blue wall
    print("  NaN / Inf patches: frame mean %.1f, corner colour %s" % (a.mean(), [int(c) for c in corner]), flush=True)
    if info(pg)["world"] != "nanny":
        problems.append("the NaN test world did not build")
    if not (corner[2] > corner[0] + 30 and 40 < corner[2] < 235):
        problems.append("a non-finite pixel reached the bloom: corner colour %s" % [int(c) for c in corner])
    problems += errs
    ctx.close()
    # WebGL context loss and restore (WEBGL_lose_context): the engine rebuilds the world it was showing,
    # with nothing left over from the dead context, and the frame is drawn again
    ctx, pg, errs = open_page(browser, "theme=lounge_dark&hour=13&t=0&q=low&dpr=0.5", 206, 458)
    pg.evaluate("window.__frame(1); window.__frame(1.1)")
    before = info(pg)
    pg.evaluate("""(() => {
      const r = window.KbelWorlds.engine.renderer;
      window.__lc = r.getContext().getExtension('WEBGL_lose_context');
      window.__restored = false;
      r.domElement.addEventListener('webglcontextrestored', () => { window.__restored = true; });
      window.__lc.loseContext();
    })()""")
    pg.wait_for_function("window.KbelWorlds.engine.renderer.getContext().isContextLost()", timeout=60000)
    pg.evaluate("window.__lc.restoreContext()")
    pg.wait_for_function("window.__restored === true", timeout=600000)
    pg.evaluate("window.__frame(1); window.__frame(1.1)")
    after = info(pg)
    shot = os.path.join(OUT, "context_restored.png")
    pg.screenshot(path=shot, timeout=600000)
    mean = float(np.asarray(Image.open(shot).convert("L"), dtype=np.float32).mean())
    print("  context restore: %s -> %s, attempts %d -> %d, geometries %d -> %d, textures %d -> %d, frame mean %.1f"
          % (before["world"], after["world"], before["attempts"], after["attempts"], before["geometries"],
             after["geometries"], before["textures"], after["textures"], mean), flush=True)
    if after["world"] != before["world"] or after["attempts"] != before["attempts"] + 1 or after["failed"]:
        problems.append("context restore showed %s after %d build(s), failed %s" % (after["world"], after["attempts"] - before["attempts"], after["failed"]))
    if (after["geometries"], after["textures"]) != (before["geometries"], before["textures"]):
        problems.append("after a context restore: %d geometries / %d textures, before it %d / %d"
                        % (after["geometries"], after["textures"], before["geometries"], before["textures"]))
    if mean < 8:
        problems.append("the frame after a context restore is black (mean %.1f)" % mean)
    problems += [e for e in errs if "CONTEXT_LOST" not in e and "context lost" not in e.lower()]
    ctx.close()
    print("  failing create() and update(), non-finite pixels, context restore: %s" % ("ok" if not problems else "FAIL"), flush=True)
    failures += ["failures: " + p for p in problems]


def main():
    os.makedirs(OUT, exist_ok=True)
    failures = []
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ARGS)
        passes = [pass_stills, pass_switch, pass_api, pass_live, pass_failures]
        only = [int(x) for x in sys.argv[sys.argv.index("--only") + 1].split(",")] if "--only" in sys.argv else None
        for n, fn in enumerate(passes, 1):
            if only and n not in only:
                continue
            print("pass %d: %s%s" % (n, fn.__name__, (" -> " + OUT) if n == 1 else ""), flush=True)
            fn(browser, failures)
        browser.close()
    for f in failures:
        print("FAIL " + f)
    print("render_worlds: %s" % ("PASS" if not failures else "%d failure(s)" % len(failures)))
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
