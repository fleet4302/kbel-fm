"""Build the KBEL FM startup-intro boombox procedurally and export it as GLB.

Run either way:
    blender --background --python tools/build_boombox.py -- <font.ttf> <out.glb>
    python3 tools/build_boombox.py <font.ttf> <out.glb>          (pip module bpy)

Blender is Z-up with the front facing -Y; the glTF exporter converts that to
Y-up with the front facing +Z. The body is 2.0 units wide and centred on the
origin. Node and material names are shared with the intro code (see the
startup-intro shared names) and must not change.
"""
import math
import os
import sys

import bpy  # must precede bmesh/mathutils when bpy is the pip module
import bmesh
import numpy as np
from mathutils import Matrix, Vector

# ---------------------------------------------------------------- dimensions
BODY_W, BODY_H, BODY_D = 2.0, 1.02, 0.42
BODY_BEVEL = 0.07
FRONT_Y = -BODY_D / 2                    # front face of the body (Blender -Y is the front)
TOP_Z = BODY_H / 2

SPEAKER_X = 0.64                         # speaker centres at +-SPEAKER_X
SPEAKER_Z = -0.04
GRILLE_R = 0.245                         # cream cone radius
RIM_R_IN, RIM_R_OUT = 0.238, 0.29       # brass rim ring

DISPLAY_W, DISPLAY_H = 0.62, 0.28
DISPLAY_Z = 0.12
GLASS_T = 0.012                          # glass slab thickness in front of the body
GLASS_FRONT_Y = FRONT_Y - GLASS_T
BEZEL = 0.026                            # brass frame width around the glass
BEZEL_T = 0.02

LETTERS = "KBELFM"
WORD_SPLIT = 4                           # word gap goes before LETTERS[WORD_SPLIT] ("KBEL" | "FM")
LETTER_PROUD = 0.004                     # letter front face sits this far in front of the glass
LETTER_FILL = 0.86                       # word width as a fraction of the display width
LETTER_MAX_HEIGHT = 0.13                 # cap height limit on the display
LETTER_GAP = 0.012                       # gap between letters
WORD_GAP = 0.055                         # wider gap between T and F

KNOB_Z = -0.27
KNOB_X = 0.15
KNOB_R = 0.068

RING_SEGMENTS = 40

# ---------------------------------------------------------------- materials
WALNUT_DARK_HEX = "#341A0C"              # grain colours (sRGB, written straight into the 8-bit texture)
WALNUT_LIGHT_HEX = "#7A4726"
AMBER_HEX = "#FFB347"


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_srgb(hex_str):
    h = hex_str.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))


def hex_to_linear(hex_str):
    return tuple(srgb_to_linear(c) for c in hex_to_srgb(hex_str)) + (1.0,)


def parse_args():
    argv = sys.argv
    args = argv[argv.index("--") + 1:] if "--" in argv else argv[1:]
    if len(args) != 2:
        sys.exit("usage: build_boombox.py <font.ttf> <out.glb>")
    return os.path.abspath(args[0]), os.path.abspath(args[1])


def principled(mat):
    mat.use_nodes = True
    return next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def make_material(name, color, metallic, roughness):
    mat = bpy.data.materials.new(name)
    mat.use_backface_culling = True       # exported as doubleSided: false
    bsdf = principled(mat)
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    return mat


def wood_grain_pixels(size=256, seed=7):
    """Tileable walnut grain: stretched along U, wavy rings across V. Returns RGBA float array."""
    rng = np.random.default_rng(seed)
    u, v = np.meshgrid(np.arange(size) / size, np.arange(size) / size)
    warp = np.zeros_like(u)
    for _ in range(6):                    # integer frequencies keep the texture tileable
        fu, fv = rng.integers(1, 4), rng.integers(1, 6)
        warp += rng.uniform(0.01, 0.03) * np.sin(2 * np.pi * (fu * u + fv * v + rng.random()))
    rings = 0.5 + 0.5 * np.sin(2 * np.pi * (17 * v + 2.0 * warp))
    rings = rings ** 2.5
    fine = 0.5 + 0.5 * np.sin(2 * np.pi * (61 * v + 5 * warp + 0.2 * np.sin(2 * np.pi * 9 * u)))
    t = np.clip(0.2 + 0.55 * rings + 0.25 * fine, 0, 1)
    dark, light = np.array(hex_to_srgb(WALNUT_DARK_HEX)), np.array(hex_to_srgb(WALNUT_LIGHT_HEX))
    rgb = dark + (light - dark) * t[..., None]
    rgba = np.concatenate([rgb, np.ones((size, size, 1))], axis=2)
    return rgba.astype(np.float32).ravel()


def make_walnut():
    mat = make_material("Walnut", (1.0, 1.0, 1.0, 1.0), 0.0, 0.22)
    img = bpy.data.images.new("WalnutGrain", 256, 256, alpha=False, float_buffer=False)
    img.pixels.foreach_set(wood_grain_pixels())
    img.file_format = "JPEG"
    img.pack()
    tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = img
    mat.node_tree.links.new(tex.outputs["Color"], principled(mat).inputs["Base Color"])
    return mat


def make_letter_materials():
    """One LetterAmber instance per letter: dark amber body, #FFB347 emission at strength 0."""
    base = make_material("LetterAmber", hex_to_linear("#5A3510"), 0.0, 0.35)
    bsdf = principled(base)
    bsdf.inputs["Emission Color"].default_value = hex_to_linear(AMBER_HEX)
    bsdf.inputs["Emission Strength"].default_value = 0.0
    base["emissive_hex"] = AMBER_HEX      # exported as material extras; strength 0 zeroes emissiveFactor
    mats = [base]
    for _ in LETTERS[1:]:
        m = base.copy()                   # named LetterAmber.001, .002, ...
        m["emissive_hex"] = AMBER_HEX
        mats.append(m)
    return mats


# ---------------------------------------------------------------- geometry
def new_bmesh():
    return bmesh.new()


def finish_part(bm, faces, material_index, sharp_deg=40.0):
    """Orient a closed part outward, assign its material and mark sharp edges by angle."""
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    face_set = set(faces)
    for f in faces:
        f.material_index = material_index
        f.smooth = True
    limit = math.radians(sharp_deg)
    for f in faces:
        for e in f.edges:
            linked = [lf for lf in e.link_faces if lf in face_set]
            if len(linked) == 2 and linked[0].normal.angle(linked[1].normal, 0.0) > limit:
                e.smooth = False


def add_box(bm, size, center, material_index, bevel=0.0, segments=3):
    before = set(bm.faces)
    matrix = Matrix.Translation(center) @ Matrix.Diagonal(Vector(size).to_4d())
    geom = bmesh.ops.create_cube(bm, size=1.0, matrix=matrix)
    verts = geom["verts"]
    if bevel > 0:
        edges = list({e for v in verts for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=verts + edges, offset=bevel, segments=segments,
                        affect="EDGES", profile=0.5)
    faces = [f for f in bm.faces if f not in before]   # bmesh ops clobber face tags, so diff sets
    finish_part(bm, faces, material_index)
    return faces


def add_lathe(bm, profile, center, axis, material_index, segments=RING_SEGMENTS, sharp_deg=40.0):
    """Revolve a closed (r, d) profile around `axis` through `center`.

    The profile must start and end on the axis (r == 0) so the result is closed;
    d is the distance along the axis. Returns the new faces.
    """
    axis = Vector(axis).normalized()
    ref = Vector((0, 0, 1)) if abs(axis.z) < 0.9 else Vector((1, 0, 0))
    e1 = axis.cross(ref).normalized()
    e2 = axis.cross(e1).normalized()
    center = Vector(center)
    rings = []
    for r, d in profile:
        if r < 1e-9:
            rings.append([bm.verts.new(center + axis * d)])
        else:
            ring = []
            for i in range(segments):
                a = 2 * math.pi * i / segments
                ring.append(bm.verts.new(center + axis * d + (e1 * math.cos(a) + e2 * math.sin(a)) * r))
            rings.append(ring)
    faces = []
    for ra, rb in zip(rings, rings[1:]):
        for i in range(segments):
            j = (i + 1) % segments
            if len(ra) == 1 and len(rb) == 1:
                continue
            if len(ra) == 1:
                faces.append(bm.faces.new((ra[0], rb[i], rb[j])))
            elif len(rb) == 1:
                faces.append(bm.faces.new((ra[i], rb[0], ra[j])))
            else:
                faces.append(bm.faces.new((ra[i], rb[i], rb[j], ra[j])))
    finish_part(bm, faces, material_index, sharp_deg)
    return faces


def add_tube_path(bm, points, radius, material_index, sides=12):
    """Closed tube (capped) through a polyline of points; used for the handle."""
    pts = [Vector(p) for p in points]
    rings = []
    for k, p in enumerate(pts):
        if k == 0:
            tangent = (pts[1] - pts[0]).normalized()
        elif k == len(pts) - 1:
            tangent = (pts[-1] - pts[-2]).normalized()
        else:
            tangent = ((pts[k + 1] - p).normalized() + (p - pts[k - 1]).normalized()).normalized()
        side = Vector((0, 1, 0))          # the handle lies in the XZ plane
        up = tangent.cross(side).normalized()
        rings.append([bm.verts.new(p + (side * math.cos(2 * math.pi * i / sides)
                                        + up * math.sin(2 * math.pi * i / sides)) * radius)
                      for i in range(sides)])
    faces = []
    for ra, rb in zip(rings, rings[1:]):
        for i in range(sides):
            j = (i + 1) % sides
            faces.append(bm.faces.new((ra[i], rb[i], rb[j], ra[j])))
    faces.append(bm.faces.new(rings[0]))
    faces.append(bm.faces.new(list(reversed(rings[-1]))))
    finish_part(bm, faces, material_index, sharp_deg=50.0)
    return faces


def box_uvs(bm, faces, scale):
    """Planar box projection with the grain running along X."""
    uv = bm.loops.layers.uv.verify()
    for f in faces:
        n = f.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for loop in f.loops:
            co = loop.vert.co
            if ax == 1:          # front / back
                loop[uv].uv = (co.x * scale, co.z * scale)
            elif ax == 2:        # top / bottom
                loop[uv].uv = (co.x * scale, co.y * scale)
            else:                # sides: grain runs front-to-back
                loop[uv].uv = (co.y * scale, co.z * scale)


def object_from_bmesh(name, bm, materials, parent):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for m in materials:
        mesh.materials.append(m)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    return obj


# ---------------------------------------------------------------- parts
def build_body(root, walnut, brass):
    bm = new_bmesh()
    add_box(bm, (BODY_W, BODY_D, BODY_H), (0, 0, 0), 0, bevel=BODY_BEVEL, segments=4)
    box_uvs(bm, list(bm.faces), 0.5)
    # Brass bezel around the display: four bars proud of the body front.
    bw, bh = DISPLAY_W + 2 * BEZEL, DISPLAY_H + 2 * BEZEL
    y = FRONT_Y - BEZEL_T / 2 + 0.002
    for size, cx, cz in (((bw, BEZEL_T, BEZEL), 0, DISPLAY_Z + (bh - BEZEL) / 2),
                         ((bw, BEZEL_T, BEZEL), 0, DISPLAY_Z - (bh - BEZEL) / 2),
                         ((BEZEL, BEZEL_T, DISPLAY_H), -(bw - BEZEL) / 2, DISPLAY_Z),
                         ((BEZEL, BEZEL_T, DISPLAY_H), (bw - BEZEL) / 2, DISPLAY_Z)):
        add_box(bm, size, (cx, y, cz), 1, bevel=0.004, segments=1)
    # Brass trim strip along the lower front and piano keys on top.
    add_box(bm, (BODY_W - 2 * BODY_BEVEL - 0.1, 0.012, 0.022),
            (0, FRONT_Y - 0.004, -BODY_H / 2 + 0.085), 1, bevel=0.004, segments=1)
    for k in range(5):
        add_box(bm, (0.085, 0.13, 0.03), (-0.26 + k * 0.105, FRONT_Y + 0.12, TOP_Z + 0.012),
                1, bevel=0.008, segments=2)
    return object_from_bmesh("Body", bm, [walnut, brass], root)


def grille_profile():
    """Cream cone: concentric ring relief (flat ridge, groove) around a dust-cap dome."""
    cap = 0.07
    prof = [(0.0, -0.05)]
    for i in range(6):                            # dust cap
        r = cap * i / 5
        prof.append((r, 0.04 * math.cos(r / cap * math.pi / 2) + 0.014))
    ridges = 8
    step = (GRILLE_R - cap) / ridges
    for i in range(ridges):
        r0 = cap + i * step
        base = 0.014 + 0.006 * (1 - i / ridges)
        prof += [(r0 + 0.15 * step, base - 0.006),     # groove floor
                 (r0 + 0.35 * step, base),             # ridge
                 (r0 + 0.85 * step, base)]
    prof.append((GRILLE_R, 0.004))
    prof.append((GRILLE_R, -0.05))
    prof.append((0.0, -0.05))
    return prof


def rim_profile():
    a, b = RIM_R_IN, RIM_R_OUT
    mid = (a + b) / 2
    pts = [(0.0, -0.02), (a, -0.02), (a, 0.018)]
    for i in range(1, 8):                         # rounded crown
        ang = math.pi * i / 8
        pts.append((mid - math.cos(ang) * (b - a) / 2, 0.018 + math.sin(ang) * 0.016))
    pts += [(b, 0.018), (b, -0.02), (0.0, -0.02)]
    # The two axis points close the solid; the inner disc is hidden behind the cone.
    return pts


def build_grille(name, x, root, cream, brass):
    bm = new_bmesh()
    center = (x, FRONT_Y, SPEAKER_Z)
    axis = (0, -1, 0)
    add_lathe(bm, grille_profile(), center, axis, 0, sharp_deg=70.0)
    add_lathe(bm, rim_profile(), center, axis, 1, sharp_deg=60.0)
    return object_from_bmesh(name, bm, [cream, brass], root)


def build_knob(name, x, root, brass):
    r = KNOB_R
    prof = [(0.0, -0.01), (r, -0.01), (r, 0.012), (r * 0.97, 0.016), (r * 0.9, 0.018),
            (r * 0.9, 0.034), (r * 0.82, 0.045), (r * 0.7, 0.05), (r * 0.2, 0.05),
            (r * 0.17, 0.047), (0.0, 0.047)]
    bm = new_bmesh()
    add_lathe(bm, prof, (x, FRONT_Y, KNOB_Z), (0, -1, 0), 0, segments=32, sharp_deg=35.0)
    # Pointer notch on the face.
    add_box(bm, (0.008, 0.006, r * 0.5), (x, FRONT_Y - 0.051, KNOB_Z + r * 0.42), 0)
    return object_from_bmesh(name, bm, [brass], root)


def build_handle(root, brass):
    hx, base, top, rad = 0.62, TOP_Z - 0.02, TOP_Z + 0.27, 0.028
    corner = 0.09
    pts = [(-hx, 0, base)]
    for i in range(7):
        a = math.pi / 2 * i / 6
        pts.append((-hx + corner * (1 - math.cos(a)), 0, top - corner * (1 - math.sin(a))))
    for i in range(7):
        a = math.pi / 2 * i / 6
        pts.append((hx - corner * (1 - math.sin(a)), 0, top - corner * (1 - math.cos(a))))
    pts.append((hx, 0, base))
    bm = new_bmesh()
    add_tube_path(bm, pts, rad, 0)
    for sx in (-hx, hx):                      # mounting blocks
        add_box(bm, (0.1, 0.09, 0.05), (sx, 0, TOP_Z + 0.005), 0, bevel=0.012, segments=2)
    return object_from_bmesh("Handle", bm, [brass], root)


def build_antenna(root, brass):
    base = Vector((0.86, 0.1, TOP_Z - 0.01))
    direction = Vector((-math.sin(math.radians(32)), 0.22, math.cos(math.radians(32)))).normalized()
    bm = new_bmesh()
    add_lathe(bm, [(0, -0.02), (0.045, -0.02), (0.045, 0.02), (0.03, 0.045), (0, 0.045)],
              base, (0, 0, 1), 0, segments=24)            # swivel base
    start, radius = 0.03, 0.017
    for length in (0.23, 0.22, 0.21, 0.20):               # telescoping sections
        add_lathe(bm, [(0, 0), (radius, 0), (radius, length), (0, length)],
                  base + direction * start, direction, 0, segments=12, sharp_deg=30.0)
        start += length - 0.02
        radius *= 0.72
    tip = base + direction * (start + 0.02)
    ball = [(0.0, -0.022)] + [(0.022 * math.sin(math.pi * i / 6), -0.022 * math.cos(math.pi * i / 6))
                              for i in range(1, 6)] + [(0.0, 0.022)]
    add_lathe(bm, ball, tip, direction, 0, segments=12, sharp_deg=80.0)
    return object_from_bmesh("Antenna", bm, [brass], root)


def build_display(root, glass):
    bm = new_bmesh()
    add_box(bm, (DISPLAY_W, GLASS_T + 0.002, DISPLAY_H), (0, FRONT_Y - GLASS_T / 2 + 0.001, DISPLAY_Z),
            0, bevel=0.003, segments=1)
    return object_from_bmesh("Display", bm, [glass], root)


def build_letters(root, font_path, materials):
    font = bpy.data.fonts.load(font_path)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    meshes = []
    for ch in LETTERS:
        curve = bpy.data.curves.new(f"Glyph_{ch}", type="FONT")
        curve.body = ch
        curve.font = font
        curve.size = 1.0
        curve.resolution_u = 4
        curve.extrude = 0.5                   # rescaled below to the final slab depth
        tmp = bpy.data.objects.new(f"Glyph_{ch}", curve)
        bpy.context.collection.objects.link(tmp)
        depsgraph.update()
        mesh = bpy.data.meshes.new_from_object(tmp.evaluated_get(depsgraph))
        bpy.data.objects.remove(tmp)
        bpy.data.curves.remove(curve)
        meshes.append(mesh)

    cap = max(max(v.co.y for v in m.vertices) - min(v.co.y for v in m.vertices) for m in meshes)
    raw_widths = [max(v.co.x for v in m.vertices) - min(v.co.x for v in m.vertices) for m in meshes]
    gaps = [WORD_GAP if i + 1 == WORD_SPLIT else LETTER_GAP for i in range(len(LETTERS) - 1)]
    # Fit the word to the display width, never taller than the cap-height limit.
    s = min(LETTER_MAX_HEIGHT / cap, (DISPLAY_W * LETTER_FILL - sum(gaps)) / sum(raw_widths))
    height = cap * s
    widths = [w * s for w in raw_widths]
    x = -(sum(widths) + sum(gaps)) / 2
    depth = 0.006                             # slab from inside the glass to LETTER_PROUD in front
    for i, (ch, mesh) in enumerate(zip(LETTERS, meshes)):
        xs = [v.co.x for v in mesh.vertices]
        ys = [v.co.y for v in mesh.vertices]
        zs = [v.co.z for v in mesh.vertices]
        x0, y0 = min(xs), min(ys)
        z0, z1 = min(zs), max(zs)
        # Glyph space: X right, Y up, Z out of the face -> Blender X right, Z up, -Y front.
        mesh.transform(Matrix.Translation((-x0, -y0, -z1)))           # front face at z = 0
        mesh.transform(Matrix.Diagonal((s, s, depth / (z1 - z0), 1)))
        mesh.transform(Matrix.Rotation(math.radians(90), 4, "X"))     # glyph +Z -> -Y
        mesh.name = f"Letter_{ch}"
        mesh.materials.clear()
        mesh.materials.append(materials[i])
        for p in mesh.polygons:
            p.use_smooth = False
        obj = bpy.data.objects.new(f"Letter_{ch}", mesh)
        bpy.context.collection.objects.link(obj)
        obj.parent = root
        obj.location = (x, GLASS_FRONT_Y - LETTER_PROUD, DISPLAY_Z - height / 2)
        x += widths[i] + (gaps[i] if i < len(gaps) else 0)


def build_model(font_path):
    """Reset Blender to an empty scene and build the boombox in it. Returns the `Boombox` root.

    Also used by tools/render_boombox_icon.py, which renders this same model.
    """
    bpy.ops.wm.read_factory_settings(use_empty=True)
    walnut = make_walnut()
    cream = make_material("Cream", hex_to_linear("#EADCC0"), 0.0, 0.6)
    brass = make_material("Brass", hex_to_linear("#D4A84A"), 1.0, 0.25)
    glass = make_material("Glass", hex_to_linear("#0B0E10"), 0.0, 0.08)
    letters = make_letter_materials()

    root = bpy.data.objects.new("Boombox", None)
    bpy.context.collection.objects.link(root)
    build_body(root, walnut, brass)
    build_grille("GrilleL", -SPEAKER_X, root, cream, brass)
    build_grille("GrilleR", SPEAKER_X, root, cream, brass)
    build_handle(root, brass)
    build_knob("KnobTune", -KNOB_X, root, brass)
    build_knob("KnobVol", KNOB_X, root, brass)
    build_antenna(root, brass)
    build_display(root, glass)
    build_letters(root, font_path, letters)
    return root


def build(font_path, out_path):
    build_model(font_path)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=out_path, export_format="GLB", export_apply=True,
                              export_extras=True, export_image_format="JPEG",
                              export_jpeg_quality=80)
    print(f"wrote {out_path}")


if __name__ == "__main__":
    build(*parse_args())
