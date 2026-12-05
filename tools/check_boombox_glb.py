"""Check the KUNT FM boombox GLB against the startup-intro budget and shared names.

Usage: python tools/check_boombox_glb.py <file.glb>
Exits 0 and prints "OK tris=<n> bytes=<n>" when every check passes; otherwise
prints one "FAIL ..." line per problem and exits 1. Standard library only.
"""
import json
import os
import struct
import sys

MAX_BYTES = 400_000
MAX_TRIS = 25_000
LETTER_NODES = ["Letter_K", "Letter_U", "Letter_N", "Letter_T", "Letter_F", "Letter_M"]
REQUIRED_NODES = ["Boombox", "Body", "GrilleL", "GrilleR", "Handle", "KnobTune", "KnobVol",
                  "Antenna", "Display"] + LETTER_NODES
REQUIRED_MATERIALS = ["Walnut", "Cream", "Brass", "Glass", "LetterAmber"]

GLB_MAGIC = 0x46546C67  # "glTF"
CHUNK_JSON = 0x4E4F534A  # "JSON"


def read_gltf_json(path):
    """Return the parsed JSON chunk of a GLB file; raise ValueError if malformed."""
    with open(path, "rb") as f:
        data = f.read()
    if len(data) < 20:
        raise ValueError("file too short to be a GLB")
    magic, version, length = struct.unpack_from("<III", data, 0)
    if magic != GLB_MAGIC:
        raise ValueError("bad GLB magic")
    if version != 2:
        raise ValueError(f"unsupported GLB version {version}")
    if length != len(data):
        raise ValueError(f"header length {length} != file size {len(data)}")
    chunk_len, chunk_type = struct.unpack_from("<II", data, 12)
    if chunk_type != CHUNK_JSON:
        raise ValueError("first chunk is not JSON")
    return json.loads(data[20:20 + chunk_len].decode("utf-8"))


def triangle_count(gltf):
    """Summed index count / 3 over every primitive (non-indexed: vertex count / 3)."""
    accessors = gltf.get("accessors", [])
    total = 0
    for mesh in gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            if "indices" in prim:
                total += accessors[prim["indices"]]["count"]
            else:
                total += accessors[prim["attributes"]["POSITION"]]["count"]
    return total // 3


def node_materials(gltf, node):
    """Material indices used by a node's mesh."""
    if "mesh" not in node:
        return set()
    prims = gltf["meshes"][node["mesh"]].get("primitives", [])
    return {p["material"] for p in prims if "material" in p}


def check(path):
    """Return (problems, tris, size)."""
    if not os.path.isfile(path):
        return [f"file not found: {path}"], 0, 0
    size = os.path.getsize(path)
    try:
        gltf = read_gltf_json(path)
    except (ValueError, UnicodeDecodeError, json.JSONDecodeError) as e:
        return [f"not a valid GLB: {e}"], 0, size

    problems = []
    if size >= MAX_BYTES:
        problems.append(f"file size {size} >= {MAX_BYTES}")

    nodes_by_name = {n.get("name"): n for n in gltf.get("nodes", [])}
    for name in REQUIRED_NODES:
        if name not in nodes_by_name:
            problems.append(f"missing node {name}")

    material_names = [m.get("name") for m in gltf.get("materials", [])]
    for name in REQUIRED_MATERIALS:
        if name not in material_names:
            problems.append(f"missing material {name}")

    tris = triangle_count(gltf)
    if tris >= MAX_TRIS:
        problems.append(f"triangles {tris} >= {MAX_TRIS}")

    letter_mats = []
    for name in LETTER_NODES:
        node = nodes_by_name.get(name)
        if node is None:
            continue
        mats = node_materials(gltf, node)
        if len(mats) != 1:
            problems.append(f"{name} uses {len(mats)} materials, expected exactly 1")
            continue
        letter_mats.append(mats.pop())
    if len(letter_mats) == len(LETTER_NODES) and len(set(letter_mats)) != len(LETTER_NODES):
        problems.append(f"letter nodes share material indices {letter_mats}")

    return problems, tris, size


def main(argv):
    if len(argv) != 2:
        print("usage: check_boombox_glb.py <file.glb>")
        return 2
    problems, tris, size = check(argv[1])
    for p in problems:
        print("FAIL " + p)
    if problems:
        return 1
    print(f"OK tris={tris} bytes={size}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
