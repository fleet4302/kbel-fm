"""Render one deterministic still of the real app background page (app/src/main/assets/xmb_bg.html).

  python3 worlds_dev/shot.py "<theme>&hour=13&radio=music&t=12" out.png [width height [dpr]]

The first argument is the page query: a theme id followed by any xmb_bg.html parameters. `t` (seconds of
world time) makes the page render that exact frame through window.__frame(t) and stop. Serves the repo
over its own in-process http server (a background server would not outlive this shell call) and drives
Playwright Chromium with SwiftShader, so a frame can take a minute.
Prints renderer stats and any console errors or warnings; exit code 1 when there were any.
"""
import functools, http.server, json, os, socketserver, sys, threading

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGE = "app/src/main/assets/xmb_bg.html"
CHROME_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl"]


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve(root=ROOT):
    """Start a throwaway http server on a free port; returns its base URL."""
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=root))
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return "http://127.0.0.1:%d/" % srv.server_address[1]


def page_url(base, query, page=PAGE):
    q = query if ("=" in query.split("&")[0]) else "theme=" + query
    if "t=" not in ["%s=" % p.split("=")[0] for p in q.split("&")]:
        q += "&t=0"
    return base + page + "?" + q


def open_page(pw, url, w=412, h=915, dpr=2):
    browser = pw.chromium.launch(args=CHROME_ARGS)
    pg = browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=dpr)
    errs = []
    # SwiftShader reports every read-back as a driver "performance" message; that is not a page problem.
    noise = lambda m: "GL Driver Message" in m.text and "Performance" in m.text
    pg.on("console", lambda m: errs.append("%s: %s" % (m.type, m.text)) if m.type in ("error", "warning") and not noise(m) else None)
    pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
    pg.goto(url, timeout=600000)
    pg.wait_for_function("window.__done === true", timeout=600000)
    return browser, pg, errs


def main():
    query, out = sys.argv[1], sys.argv[2]
    w = int(sys.argv[3]) if len(sys.argv) > 3 else 412
    h = int(sys.argv[4]) if len(sys.argv) > 4 else 915
    dpr = float(sys.argv[5]) if len(sys.argv) > 5 else 2
    with sync_playwright() as pw:
        browser, pg, errs = open_page(pw, page_url(serve(), query), w, h, dpr)
        pg.wait_for_timeout(300)
        pg.screenshot(path=out, timeout=600000)
        print(json.dumps(pg.evaluate("window.KbelWorlds.info()")))
        browser.close()
    print("errors:", errs[:8])
    return 1 if errs else 0


if __name__ == "__main__":
    sys.exit(main())
