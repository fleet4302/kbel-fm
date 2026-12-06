"""Render a GLB with the app's Three.js (the r182 in worlds_src/node_modules) in headless Chrome (SwiftShader).

Usage: python3 tools/tests/preview_glb.py <file.glb> <out_prefix> [--lit-letters]

Writes <out_prefix>_front.png and <out_prefix>_three_quarter.png (960x600) plus
96 px wide copies (<name>_96.png) for the small-size read test. The GLB is
embedded as base64 (no fetch of file://); three and its GLTFLoader are bundled for the page with the
same esbuild that builds the app's worlds bundle (run `npm install` in worlds_src once). --lit-letters raises every
LetterAmber* material's emissive to #FFB347 so the letters can be judged;
the GLB itself ships them dark.
"""
import base64
import os
import subprocess
import sys
import tempfile

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SRC = os.path.join(ROOT, "worlds_src")
ENTRY = ("import * as T from 'three'; import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';"
         "window.THREE = Object.assign({}, T, { GLTFLoader });")


def bundle_three(out):
    """three + GLTFLoader as one classic script (module scripts cannot load from file://)."""
    subprocess.run([os.path.join(SRC, "node_modules", ".bin", "esbuild"), "--bundle", "--format=iife", "--minify",
                    "--log-level=warning", "--outfile=" + out], input=ENTRY, text=True, cwd=SRC, check=True)

PAGE = """<!DOCTYPE html><html><head><style>html,body{margin:0;background:#20242a}</style>
<script src="file://%(three)s"></script></head><body>
<script>
const W = 960, H = 600, LIT = %(lit)s;
const renderer = new THREE.WebGLRenderer({antialias: true, preserveDrawingBuffer: true});
renderer.setSize(W, H);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x20242a);

// Plain light rig plus a soft studio environment so metals have something to reflect.
const envScene = new THREE.Scene();
envScene.background = new THREE.Color(0x4a4f57);
const panel = (w, h, c, x, y, z) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({color: c, side: THREE.DoubleSide}));
  m.position.set(x, y, z); m.lookAt(0, 0, 0); envScene.add(m);
};
panel(6, 3, 0xffffff, 0, 6, 4); panel(4, 4, 0xfff0dd, -6, 2, 3); panel(4, 4, 0xcfdcff, 6, 1, -2);
panel(20, 20, 0x2a2622, 0, -6, 0);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(envScene, 0.04).texture;
scene.add(new THREE.HemisphereLight(0xffffff, 0x404040, 1.2));
const key = new THREE.DirectionalLight(0xffffff, 2.5); key.position.set(2, 3, 4); scene.add(key);
const fill = new THREE.DirectionalLight(0xffe8d0, 1.0); fill.position.set(-3, 1, 2); scene.add(fill);

const b64 = "%(glb)s";
const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
new THREE.GLTFLoader().parse(bytes.buffer, "", gltf => {
  const model = gltf.scene;
  model.traverse(o => {
    if (o.isMesh && LIT && o.material.name.startsWith("LetterAmber")) {
      o.material.emissive.set(0xffb347); o.material.emissiveIntensity = 0.7;
    }
  });
  scene.add(model);
  const camera = new THREE.PerspectiveCamera(30, W / H, 0.1, 50);
  window.shoot = (azimuthDeg) => {
    const a = azimuthDeg * Math.PI / 180, dist = 5.0;
    camera.position.set(Math.sin(a) * dist, 0.9, Math.cos(a) * dist);
    camera.lookAt(0, 0.12, 0);
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL("image/png");
  };
  window.ready = true;
}, err => { window.loadError = String(err); });
</script></body></html>"""


def main(argv):
    if len(argv) < 3:
        sys.exit(__doc__)
    glb, prefix = argv[1], argv[2]
    lit = "--lit-letters" in argv
    with open(glb, "rb") as f:
        glb_b64 = base64.b64encode(f.read()).decode("ascii")
    three_js = os.path.join(tempfile.mkdtemp(), "three_preview.js")
    bundle_three(three_js)
    html = PAGE % {"three": three_js,
                   "lit": "true" if lit else "false", "glb": glb_b64}
    with tempfile.NamedTemporaryFile("w", suffix=".html", delete=False) as tmp:
        tmp.write(html)
    os.makedirs(os.path.dirname(os.path.abspath(prefix)), exist_ok=True)
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader",
                                          "--enable-unsafe-swiftshader",
                                          "--allow-file-access-from-files"])
        page = browser.new_page(viewport={"width": 960, "height": 600})
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: m.type == "error" and errors.append(m.text))
        page.goto("file://" + tmp.name)
        page.wait_for_function("window.ready || window.loadError", timeout=60000)
        if page.evaluate("window.loadError || null"):
            sys.exit("load error: " + page.evaluate("window.loadError"))
        for name, azimuth in (("front", 0), ("three_quarter", 35)):
            data = page.evaluate(f"window.shoot({azimuth})").split(",", 1)[1]
            path = f"{prefix}_{name}.png"
            with open(path, "wb") as f:
                f.write(base64.b64decode(data))
            img = Image.open(path)
            img.resize((96, 60), Image.LANCZOS).save(f"{prefix}_{name}_96.png")
            print("wrote", path)
        browser.close()
    os.unlink(tmp.name)
    os.unlink(three_js)
    for e in errors:
        print("page error:", e)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
