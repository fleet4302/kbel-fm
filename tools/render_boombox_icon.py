"""Render the KUNT FM boombox as the app-icon master, its monochrome silhouette and the corner logo.

Run either way:
    blender --background --python tools/render_boombox_icon.py -- <font.ttf> <master.png> <mono.png> <logo.png> [options]
    python3 tools/render_boombox_icon.py <font.ttf> <master.png> <mono.png> <logo.png> [options]   (pip module bpy)

Options (defaults are the shipping values):
    --samples N        Cycles samples for the colour renders (default 128, denoised)
    --size N           master / monochrome size in px (default 1024)
    --logo-size N      corner logo size in px (default 192)

The model comes from tools/build_boombox.py (build_model), unchanged; only the render scene
differs: the letters glow amber (#FFB347) here, while the GLB ships them dark for the intro, and the
display is enlarged (ICON_DISPLAY) so the letters read at launcher sizes.

Outputs (all RGBA PNG on a transparent film):
    master  the boombox front-on with a slight downward tilt, its whole silhouette (handle and
            antenna included) filling MASTER_FILL of the canvas, centred. Source of the launcher icons.
    mono    flat white silhouette of the same framing; speaker cones and display glass are cut out
            so it still reads as a boombox when a launcher tints it (Android 13 themed icons).
    logo    the corner logo for the home top bar: the same pose, the silhouette filling LOGO_FILL of
            the width, centred, because the intro lands the 3D radio with its full extent = the
            logo's 26 dp and its centre on the logo's centre.
Exits non-zero if any output is missing afterwards.
"""
import math
import os
import sys
import time

import bpy  # must precede mathutils when bpy is the pip module
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_boombox as bb  # noqa: E402

MASTER_FILL = 0.66            # inside the 60-72 % band the PNG check enforces
LOGO_FILL = 0.98              # tiny margin so antialiased edges are not clipped
TILT_DEG = 9.0                # camera looks down this much
LENS_MM = 85.0
LETTER_EMISSION = 1.15        # Standard view transform: 1.0 shows #FFB347 exactly; a touch hotter
WORLD_STRENGTH = 0.9
# Icon pose only: a taller display and letters filling more of its width, so the lit letters still
# read as an amber band at 48 px. Applied to build_boombox's module constants before the build;
# the GLB (built by build_boombox.py itself) keeps the original values.
ICON_DISPLAY = {"DISPLAY_H": 0.34, "LETTER_MAX_HEIGHT": 0.17, "LETTER_FILL": 0.95}


def parse_args():
    argv = sys.argv
    args = argv[argv.index("--") + 1:] if "--" in argv else argv[1:]
    opts = {"--samples": 128, "--size": 1024, "--logo-size": 192}
    pos = []
    i = 0
    while i < len(args):
        if args[i] in opts:
            opts[args[i]] = int(args[i + 1])
            i += 2
        else:
            pos.append(args[i])
            i += 1
    if len(pos) != 4:
        sys.exit("usage: render_boombox_icon.py <font.ttf> <master.png> <mono.png> <logo.png> "
                 "[--samples N] [--size N] [--logo-size N]")
    return [os.path.abspath(p) for p in pos], opts


# ---------------------------------------------------------------- scene
def mesh_objects():
    return [o for o in bpy.data.objects if o.type == "MESH"]


def world_points():
    pts = []
    for o in mesh_objects():
        mw = o.matrix_world
        pts += [mw @ v.co for v in o.data.vertices]
    return pts


def light_letters():
    for m in bpy.data.materials:
        if m.name.startswith("LetterAmber"):
            bsdf = bb.principled(m)
            bsdf.inputs["Emission Color"].default_value = bb.hex_to_linear(bb.AMBER_HEX)
            bsdf.inputs["Emission Strength"].default_value = LETTER_EMISSION


def make_world():
    """Soft studio dome: dark floor, warm-grey horizon, bright overhead softbox band."""
    world = bpy.data.worlds.new("Studio")
    bpy.context.scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    coord = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    bg = nt.nodes.new("ShaderNodeBackground")
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(coord.outputs["Generated"], sep.inputs["Vector"])   # world Generated = view direction
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])
    els = ramp.color_ramp.elements
    els[0].position, els[0].color = 0.35, (0.012, 0.010, 0.009, 1)
    els[1].position, els[1].color = 1.0, (1.0, 0.97, 0.92, 1)
    mid = els.new(0.52)
    mid.color = (0.16, 0.14, 0.12, 1)
    band = els.new(0.80)
    band.color = (0.55, 0.53, 0.50, 1)
    bg.inputs["Strength"].default_value = WORLD_STRENGTH


def add_area_light(name, location, target, power, size, color=(1, 1, 1)):
    data = bpy.data.lights.new(name, type="AREA")
    data.energy = power
    data.size = size
    data.color = color
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    direction = Vector(target) - Vector(location)
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    return obj


def three_point_lights():
    # Blender: front is -Y, up is +Z. Key upper left front, fill lower right, rim behind above.
    add_area_light("Key", (-2.6, -3.4, 3.0), (0, 0, 0.1), 440, 2.2, (1.0, 0.96, 0.90))
    add_area_light("Fill", (3.2, -2.8, 0.6), (0, 0, 0), 160, 3.0, (0.92, 0.95, 1.0))
    add_area_light("Rim", (1.2, 3.2, 3.2), (0, 0, 0.3), 700, 1.6, (1.0, 0.92, 0.82))
    add_area_light("RimL", (-2.8, 2.6, 1.4), (0, 0, 0.2), 260, 1.2, (1.0, 0.92, 0.82))


def make_camera():
    data = bpy.data.cameras.new("Cam")
    data.lens = LENS_MM
    data.sensor_width = 36.0
    cam = bpy.data.objects.new("Cam", data)
    bpy.context.collection.objects.link(cam)
    bpy.context.scene.camera = cam
    return cam


def frame(cam, fill, pts):
    """Aim down TILT_DEG at the model, then set distance and lens shift so the projected
    silhouette's larger side is `fill` of the square frame and its bbox is centred."""
    scene = bpy.context.scene
    tilt = math.radians(TILT_DEG)
    centre = sum(pts, Vector()) / len(pts)
    view_dir = Vector((0, math.cos(tilt), -math.sin(tilt)))        # towards the model (+Y is back)
    cam.rotation_euler = (math.pi / 2 - tilt, 0, 0)
    cam.data.shift_x = cam.data.shift_y = 0.0
    dist = 8.0
    for _ in range(6):
        cam.location = centre - view_dir * dist
        bpy.context.view_layer.update()
        co = [world_to_camera_view(scene, cam, p) for p in pts]
        xs, ys = [c.x for c in co], [c.y for c in co]
        span = max(max(xs) - min(xs), max(ys) - min(ys))
        dist *= span / fill
    cam.location = centre - view_dir * dist
    bpy.context.view_layer.update()
    co = [world_to_camera_view(scene, cam, p) for p in pts]
    xs, ys = [c.x for c in co], [c.y for c in co]
    # Square frame: shift is in units of the frame width.
    cam.data.shift_x = (min(xs) + max(xs)) / 2 - 0.5
    cam.data.shift_y = (min(ys) + max(ys)) / 2 - 0.5
    bpy.context.view_layer.update()


def setup_render(size, samples, denoise):
    scene = bpy.context.scene
    r = scene.render
    r.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.use_denoising = denoise
    if denoise:
        try:
            scene.cycles.denoiser = "OPENIMAGEDENOISE"
        except TypeError:
            pass
    scene.cycles.max_bounces = 8
    scene.cycles.glossy_bounces = 4
    scene.cycles.transparent_max_bounces = 8
    r.resolution_x = r.resolution_y = size
    r.resolution_percentage = 100
    r.film_transparent = True
    r.image_settings.file_format = "PNG"
    r.image_settings.color_mode = "RGBA"
    r.image_settings.color_depth = "8"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.0
    scene.view_settings.gamma = 1.0


def render_to(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.context.scene.render.filepath = path
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    r = bpy.context.scene.render
    print("rendered %s (%dx%d, %d samples) in %.1f s"
          % (path, r.resolution_x, r.resolution_y, bpy.context.scene.cycles.samples, time.time() - t0),
          flush=True)


def flatten_for_mono():
    """Every surface flat white emission, except speaker cones and display glass (holdout)."""
    white = bpy.data.materials.new("MonoWhite")
    white.use_nodes = True
    nt = white.node_tree
    nt.nodes.clear()
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (1, 1, 1, 1)
    em.inputs["Strength"].default_value = 1.0
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    hole = bpy.data.materials.new("MonoHole")
    hole.use_nodes = True
    nt = hole.node_tree
    nt.nodes.clear()
    ho = nt.nodes.new("ShaderNodeHoldout")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(ho.outputs["Holdout"], out.inputs["Surface"])
    for o in mesh_objects():
        for slot in o.material_slots:
            name = slot.material.name if slot.material else ""
            slot.material = hole if name in ("Cream", "Glass") else white
    bpy.context.scene.world = None
    for o in [o for o in bpy.data.objects if o.type == "LIGHT"]:
        o.hide_render = True


def main():
    (font, master, mono, logo), opts = parse_args()
    for p in (master, mono, logo):
        if os.path.exists(p):
            os.remove(p)
    for name, value in ICON_DISPLAY.items():
        setattr(bb, name, value)
    bb.build_model(font)
    light_letters()
    make_world()
    three_point_lights()
    cam = make_camera()
    pts = world_points()

    setup_render(opts["--size"], opts["--samples"], denoise=True)
    frame(cam, MASTER_FILL, pts)
    render_to(master)

    setup_render(opts["--logo-size"], opts["--samples"], denoise=True)
    frame(cam, LOGO_FILL, pts)
    render_to(logo)

    flatten_for_mono()
    setup_render(opts["--size"], 32, denoise=False)
    frame(cam, MASTER_FILL, pts)
    render_to(mono)

    missing = [p for p in (master, mono, logo) if not os.path.isfile(p)]
    for p in missing:
        print("FAIL missing output " + p)
    if missing:
        sys.exit(1)
    print("render_boombox_icon: OK")


if __name__ == "__main__":
    main()
