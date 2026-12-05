import json
import math
import os
import struct

# Procedural glTF 2.0 (.glb) 3D Sculptor for the KUNT FM Broadcast Crest
# Theme-agnostic luxury studio materials: Brushed Gold, Smoked Chrome, Warm Ivory, Ruby Signal Jewel

def add_torus(verts, norms, indices, R, r, seg_u=64, seg_v=18, rx=0.0, ry=0.0, rz=0.0, ox=0.0, oy=0.0, oz=0.0):
    base = len(verts) // 3
    cx, sx = math.cos(rx), math.sin(rx)
    cy, sy = math.cos(ry), math.sin(ry)
    cz, sz = math.cos(rz), math.sin(rz)

    def xform(x, y, z):
        # Rotate X -> Y -> Z
        y1, z1 = y * cx - z * sx, y * sx + z * cx
        x2, z2 = x * cy + z1 * sy, -x * sy + z1 * cy
        x3, y3 = x2 * cz - y1 * sz, x2 * sz + y1 * cz
        return x3, y3, z2

    for i in range(seg_u + 1):
        u = (i / seg_u) * math.tau
        cu, su = math.cos(u), math.sin(u)
        for j in range(seg_v + 1):
            v = (j / seg_v) * math.tau
            cv, sv = math.cos(v), math.sin(v)
            px = (R + r * cv) * cu
            py = (R + r * cv) * su
            pz = r * sv
            nx, ny, nz = cv * cu, cv * su, sv
            px, py, pz = xform(px, py, pz)
            nx, ny, nz = xform(nx, ny, nz)
            verts.extend([px + ox, py + oy, pz + oz])
            norms.extend([nx, ny, nz])

    stride = seg_v + 1
    for i in range(seg_u):
        for j in range(seg_v):
            a = base + i * stride + j
            b = base + (i + 1) * stride + j
            c = base + (i + 1) * stride + (j + 1)
            d = base + i * stride + (j + 1)
            indices.extend([a, b, c, a, c, d])


def add_box(verts, norms, indices, sx, sy, sz, rz=0.0, ox=0.0, oy=0.0, oz=0.0):
    cz, s_z = math.cos(rz), math.sin(rz)
    hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
    faces = [
        ((0, 0, 1),  [(-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz)]),
        ((0, 0, -1), [(hx, -hy, -hz), (-hx, -hy, -hz), (-hx, hy, -hz), (hx, hy, -hz)]),
        ((1, 0, 0),  [(hx, -hy, hz), (hx, -hy, -hz), (hx, hy, -hz), (hx, hy, hz)]),
        ((-1, 0, 0), [(-hx, -hy, -hz), (-hx, -hy, hz), (-hx, hy, hz), (-hx, hy, -hz)]),
        ((0, 1, 0),  [(-hx, hy, hz), (hx, hy, hz), (hx, hy, -hz), (-hx, hy, -hz)]),
        ((0, -1, 0), [(-hx, -hy, -hz), (hx, -hy, -hz), (hx, -hy, hz), (-hx, -hy, hz)]),
    ]
    for (nx, ny, nz), pts in faces:
        base = len(verts) // 3
        rnx, rny = nx * cz - ny * s_z, nx * s_z + ny * cz
        for x, y, z in pts:
            rx = x * cz - y * s_z + ox
            ry = x * s_z + y * cz + oy
            verts.extend([rx, ry, z + oz])
            norms.extend([rnx, rny, nz])
        indices.extend([base, base + 1, base + 2, base, base + 2, base + 3])


def add_sphere(verts, norms, indices, r, seg_u=24, seg_v=14, ox=0.0, oy=0.0, oz=0.0):
    base = len(verts) // 3
    for i in range(seg_v + 1):
        phi = (i / seg_v) * math.pi
        sp, cp = math.sin(phi), math.cos(phi)
        for j in range(seg_u + 1):
            theta = (j / seg_u) * math.tau
            st, ct = math.sin(theta), math.cos(theta)
            nx, ny, nz = sp * ct, cp, sp * st
            verts.extend([nx * r + ox, ny * r + oy, nz * r + oz])
            norms.extend([nx, ny, nz])
    stride = seg_u + 1
    for i in range(seg_v):
        for j in range(seg_u):
            a = base + i * stride + j
            b = base + (i + 1) * stride + j
            c = base + (i + 1) * stride + (j + 1)
            d = base + i * stride + (j + 1)
            indices.extend([a, b, c, a, c, d])


def build_mesh_parts():
    # 4 PBR material buckets
    gold = ([], [], [])
    chrome = ([], [], [])
    ivory = ([], [], [])
    ruby = ([], [], [])

    # 1. Outer precision brushed-gold broadcast bezel
    add_torus(*gold, R=0.82, r=0.028, seg_u=64, seg_v=16)
    # 2. Angled sculptural acoustic orbit arc
    add_torus(*gold, R=0.98, r=0.012, seg_u=64, seg_v=12, rx=math.radians(64), ry=math.radians(18))
    # 3. Inner smoked-chrome dial track
    add_torus(*chrome, R=0.71, r=0.018, seg_u=56, seg_v=14, oz=-0.03)

    # 4. 12 radial precision frequency ticks
    for i in range(12):
        a = (i / 12.0) * math.tau
        cardinal = (i % 3 == 0)
        bucket = gold if cardinal else chrome
        add_box(
            *bucket,
            sx=0.095 if cardinal else 0.052,
            sy=0.018 if cardinal else 0.010,
            sz=0.024,
            rz=a,
            ox=math.cos(a) * 0.765,
            oy=math.sin(a) * 0.765,
            oz=0.015
        )

    # 5. Sculpted architectural 3D "K" monogram in warm ivory + gold accent bar
    # Vertical spine of K
    add_box(*ivory, sx=0.095, sy=0.58, sz=0.075, ox=-0.16, oy=0.0, oz=0.02)
    # Upper diagonal leg of K
    add_box(*ivory, sx=0.38, sy=0.09, sz=0.075, rz=math.radians(44), ox=0.05, oy=0.14, oz=0.02)
    # Lower diagonal leg of K
    add_box(*ivory, sx=0.40, sy=0.09, sz=0.075, rz=math.radians(-44), ox=0.06, oy=-0.13, oz=0.02)
    # Subtle horizontal gold broadcast wave bar beneath monogram
    add_box(*gold, sx=0.34, sy=0.024, sz=0.04, ox=0.0, oy=-0.42, oz=0.02)

    # 6. Glowing ruby On-Air signal jewel at 12 o'clock
    add_sphere(*ruby, r=0.048, ox=0.0, oy=0.56, oz=0.03)

    return [
        ("BrushedGold", gold, [0.88, 0.72, 0.38, 1.0], 0.92, 0.25, [0.22, 0.16, 0.06]),
        ("SmokedChrome", chrome, [0.28, 0.30, 0.33, 1.0], 0.95, 0.20, [0.02, 0.02, 0.03]),
        ("WarmIvory", ivory, [0.95, 0.93, 0.89, 1.0], 0.18, 0.28, [0.16, 0.15, 0.13]),
        ("TallyRuby", ruby, [0.95, 0.22, 0.22, 1.0], 0.10, 0.15, [0.85, 0.15, 0.15]),
    ]


def export_glb(out_path):
    parts = build_mesh_parts()
    bin_buf = bytearray()
    buffer_views = []
    accessors = []
    materials = []
    primitives = []

    def append_chunk(data_bytes, target):
        while len(bin_buf) % 4 != 0:
            bin_buf.append(0)
        offset = len(bin_buf)
        bin_buf.extend(data_bytes)
        idx = len(buffer_views)
        buffer_views.append({
            "buffer": 0,
            "byteOffset": offset,
            "byteLength": len(data_bytes),
            "target": target
        })
        return idx

    nodes = []
    meshes = []
    for mat_idx, (name, (verts, norms, indices), base_col, metallic, roughness, emissive) in enumerate(parts):
        materials.append({
            "name": name,
            "pbrMetallicRoughness": {
                "baseColorFactor": base_col,
                "metallicFactor": metallic,
                "roughnessFactor": roughness
            },
            "emissiveFactor": emissive
        })

        v_bytes = struct.pack(f"<{len(verts)}f", *verts)
        n_bytes = struct.pack(f"<{len(norms)}f", *norms)
        i_bytes = struct.pack(f"<{len(indices)}I", *indices)

        v_bv = append_chunk(v_bytes, 34962)
        n_bv = append_chunk(n_bytes, 34962)
        i_bv = append_chunk(i_bytes, 34963)

        xs = verts[0::3]
        ys = verts[1::3]
        zs = verts[2::3]

        v_acc = len(accessors)
        accessors.append({
            "bufferView": v_bv,
            "componentType": 5126,
            "count": len(verts) // 3,
            "type": "VEC3",
            "min": [min(xs), min(ys), min(zs)],
            "max": [max(xs), max(ys), max(zs)]
        })
        n_acc = len(accessors)
        accessors.append({
            "bufferView": n_bv,
            "componentType": 5126,
            "count": len(norms) // 3,
            "type": "VEC3"
        })
        i_acc = len(accessors)
        accessors.append({
            "bufferView": i_bv,
            "componentType": 5125,
            "count": len(indices),
            "type": "SCALAR"
        })

        mesh_idx = len(meshes)
        meshes.append({
            "name": f"{name}Mesh",
            "primitives": [{
                "attributes": {"POSITION": v_acc, "NORMAL": n_acc},
                "indices": i_acc,
                "material": mat_idx
            }]
        })
        nodes.append({"name": name, "mesh": mesh_idx})

    while len(bin_buf) % 4 != 0:
        bin_buf.append(0)

    gltf = {
        "asset": {"version": "2.0", "generator": "KUNT FM 3D Crest Generator"},
        "scene": 0,
        "scenes": [{"nodes": list(range(len(nodes)))}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": materials,
        "bufferViews": buffer_views,
        "accessors": accessors,
        "buffers": [{"byteLength": len(bin_buf)}]
    }

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_buf)
    header = struct.pack("<4sII", b"glTF", 2, total_len)
    json_chunk = struct.pack("<I4s", len(json_bytes), b"JSON") + json_bytes
    bin_chunk = struct.pack("<I4s", len(bin_buf), b"BIN\x00") + bytes(bin_buf)

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "wb") as f:
        f.write(header)
        f.write(json_chunk)
        f.write(bin_chunk)

    print(f"GLB_EXPORTED={out_path} BYTES={os.path.getsize(out_path)}")


if __name__ == "__main__":
    out = os.path.abspath(
        os.path.join(os.path.dirname(__file__), "..", "app", "src", "main", "assets", "kunt_fm_logo.glb")
    )
    export_glb(out)
