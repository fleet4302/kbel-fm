"""Render a deterministic motion clip of the real app background page, frame by frame.

  python3 worlds_dev/clip.py "<theme>&hour=22&radio=music" out.mp4 [seconds [fps [width height]]]

Each frame is window.__frame(i / fps) on app/src/main/assets/xmb_bg.html, so the clip shows true motion
at the given frame rate however slow SwiftShader is. Add "&cycle=1" to sweep the clock through a whole
day over the clip instead of holding the hour. Needs ffmpeg. Exit code 1 on any page error.
"""
import os, shutil, subprocess, sys, tempfile

from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shot  # noqa: E402


def main():
    query, out = sys.argv[1], sys.argv[2]
    secs = float(sys.argv[3]) if len(sys.argv) > 3 else 6
    fps = int(sys.argv[4]) if len(sys.argv) > 4 else 30
    w = int(sys.argv[5]) if len(sys.argv) > 5 else 412
    h = int(sys.argv[6]) if len(sys.argv) > 6 else 916
    cycle = "cycle=1" in query.split("&")
    frames = tempfile.mkdtemp(prefix="kbel_clip_")
    with sync_playwright() as pw:
        browser, pg, errs = shot.open_page(pw, shot.page_url(shot.serve(), query + "&t=0"), w, h, 1)
        if cycle:
            pg.evaluate("window.setAcceleratedCycle(true)")
        n = int(secs * fps)
        for i in range(n):
            pg.evaluate("window.__frame(%f)" % (i / fps))
            pg.screenshot(path="%s/f%04d.png" % (frames, i), timeout=600000)
        print("frames:", n, "errors:", errs[:5])
        browser.close()
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", str(fps), "-i", frames + "/f%04d.png",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", out], check=True)
    shutil.rmtree(frames, ignore_errors=True)
    print("wrote", out)
    return 1 if errs else 0


if __name__ == "__main__":
    sys.exit(main())
