import bpy
import math
import os

# Reset scene cleanly
bpy.ops.wm.read_factory_settings(use_empty=True)

# Output path (source asset only; the app embeds it as base64 in assets/kunt_fm_logo_data.js)
output_glb = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "kunt_fm_logo.glb")
)
os.makedirs(os.path.dirname(output_glb), exist_ok=True)

def make_pbr_material(name, base_color, metallic, roughness, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat

# Theme-agnostic luxury studio materials (reflect any theme's lighting naturally)
mat_brushed_gold = make_pbr_material(
    "BrushedGold",
    base_color=(0.86, 0.70, 0.40, 1.0),
    metallic=0.92,
    roughness=0.26,
    emission=(0.86, 0.68, 0.36, 1.0),
    emission_strength=0.12
)
mat_smoked_chrome = make_pbr_material(
    "SmokedChrome",
    base_color=(0.24, 0.26, 0.28, 1.0),
    metallic=0.95,
    roughness=0.20
)
mat_warm_ivory = make_pbr_material(
    "WarmIvory",
    base_color=(0.94, 0.92, 0.88, 1.0),
    metallic=0.18,
    roughness=0.32,
    emission=(0.95, 0.92, 0.86, 1.0),
    emission_strength=0.18
)
mat_tally_ruby = make_pbr_material(
    "TallyRuby",
    base_color=(0.92, 0.22, 0.22, 1.0),
    metallic=0.10,
    roughness=0.15,
    emission=(0.95, 0.24, 0.24, 1.0),
    emission_strength=0.85
)

# Parent empty for clean centering
root = bpy.data.objects.new("KuntFmEmblem", None)
bpy.context.collection.objects.link(root)

# 1. Outer precision broadcast tuning bezel (sleek chamfered torus)
bpy.ops.mesh.primitive_torus_add(
    major_radius=0.82,
    minor_radius=0.026,
    major_segments=64,
    minor_segments=16,
    location=(0, 0, 0)
)
outer_ring = bpy.context.active_object
outer_ring.name = "OuterTuningRing"
outer_ring.data.materials.append(mat_brushed_gold)
bpy.ops.object.shade_smooth()
outer_ring.parent = root

# 2. Inner dark smoked-chrome dial track
bpy.ops.mesh.primitive_torus_add(
    major_radius=0.72,
    minor_radius=0.016,
    major_segments=56,
    minor_segments=14,
    location=(0, 0, -0.04)
)
inner_ring = bpy.context.active_object
inner_ring.name = "InnerTrackRing"
inner_ring.data.materials.append(mat_smoked_chrome)
bpy.ops.object.shade_smooth()
inner_ring.parent = root

# 3. 12 subtle radial analog dial ticks around the bezel
for i in range(12):
    angle = (i / 12.0) * math.tau
    is_cardinal = (i % 3 == 0)
    tick_len = 0.085 if is_cardinal else 0.045
    r = 0.77
    bpy.ops.mesh.primitive_cube_add(
        size=1.0,
        location=(math.cos(angle) * r, math.sin(angle) * r, 0.01)
    )
    tick = bpy.context.active_object
    tick.name = f"DialTick_{i:02d}"
    tick.scale = (tick_len * 0.5, 0.010 if is_cardinal else 0.006, 0.012)
    tick.rotation_euler = (0, 0, angle)
    tick.data.materials.append(mat_brushed_gold if is_cardinal else mat_smoked_chrome)
    tick.parent = root

# 4. Sculpted 3D Beveled "KUNT" Wordmark in the center of the crest
bpy.ops.object.text_add(location=(0, 0.04, 0.0))
text_main = bpy.context.active_object
text_main.name = "KuntWordmark"
text_main.data.body = "KUNT"
text_main.data.align_x = 'CENTER'
text_main.data.align_y = 'CENTER'
text_main.data.size = 0.36
text_main.data.space_character = 1.12
text_main.data.extrude = 0.045
text_main.data.bevel_depth = 0.010
text_main.data.bevel_resolution = 3
text_main.data.materials.append(mat_warm_ivory)
bpy.ops.object.convert(target='MESH')
text_main = bpy.context.active_object
bpy.ops.object.shade_smooth()
text_main.parent = root

# 5. Subtle "FM" sub-plate underneath KUNT
bpy.ops.object.text_add(location=(0, -0.25, 0.01))
text_fm = bpy.context.active_object
text_fm.name = "FmSubmark"
text_fm.data.body = "FM"
text_fm.data.align_x = 'CENTER'
text_fm.data.align_y = 'CENTER'
text_fm.data.size = 0.16
text_fm.data.space_character = 1.38
text_fm.data.extrude = 0.025
text_fm.data.bevel_depth = 0.005
text_fm.data.bevel_resolution = 2
text_fm.data.materials.append(mat_brushed_gold)
bpy.ops.object.convert(target='MESH')
text_fm = bpy.context.active_object
bpy.ops.object.shade_smooth()
text_fm.parent = root

# 6. Recessed broadcast signal ruby jewel at 12 o'clock
bpy.ops.mesh.primitive_uv_sphere_add(
    segments=20,
    ring_count=12,
    radius=0.042,
    location=(0, 0.56, 0.02)
)
jewel = bpy.context.active_object
jewel.name = "OnAirJewel"
jewel.data.materials.append(mat_tally_ruby)
bpy.ops.object.shade_smooth()
jewel.parent = root

# 7. Angled acoustic orbit arc around the crest (sculptural 3D depth)
bpy.ops.mesh.primitive_torus_add(
    major_radius=0.96,
    minor_radius=0.010,
    major_segments=64,
    minor_segments=12,
    location=(0, 0, 0)
)
orbit = bpy.context.active_object
orbit.name = "AcousticOrbit"
orbit.rotation_euler = (math.radians(64), math.radians(18), 0)
orbit.data.materials.append(mat_brushed_gold)
bpy.ops.object.shade_smooth()
orbit.parent = root

# Export clean GLB for Three.js GLTFLoader
bpy.ops.export_scene.gltf(
    filepath=output_glb,
    export_format='GLB',
    export_apply=True,
    export_materials='EXPORT',
    export_yup=True
)
print(f"EXPORTED_GLB={output_glb} SIZE={os.path.getsize(output_glb)}")
