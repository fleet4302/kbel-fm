"""Check rendered / generated icon PNGs. Standard library only (runs on Blender's bundled Python).

Usage:
    python tools/check_icon_pngs.py [--size N] [--fill MIN MAX] [--circle D] file.png [more options and files ...]

Options are sticky: each applies to every file after it until changed ("--size 0", "--fill 0 0",
"--circle 0" switch a check off). Every file must exist, be a PNG with an alpha channel and
contain some opaque pixels. Then, when set:
    --size N        the image is exactly N x N px
    --fill MIN MAX  the subject's bounding box (pixels with alpha > ALPHA_MIN), larger side,
                    is MIN..MAX of the canvas side, and its centre is within 2 % of the canvas centre
    --circle D      every subject pixel lies inside the centred circle of diameter D x canvas side
                    (adaptive-icon safe zone: D = 66/108 = 0.611)
Prints one line per file and exits 1 if any check fails.
"""
import struct
import sys
import zlib

ALPHA_MIN = 8                 # of 255: ignores the faintest antialiasing fringe
CENTRE_TOL = 0.02


def read_png(path):
    """Return (width, height, channels, rows) for an 8-bit non-interlaced PNG; rows are bytes."""
    with open(path, "rb") as f:
        data = f.read()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("not a PNG")
    pos, idat, ihdr = 8, [], None
    while pos < len(data):
        length, ctype = struct.unpack(">I4s", data[pos:pos + 8])
        body = data[pos + 8:pos + 8 + length]
        if ctype == b"IHDR":
            ihdr = struct.unpack(">IIBBBBB", body)
        elif ctype == b"IDAT":
            idat.append(body)
        elif ctype == b"IEND":
            break
        pos += 12 + length
    w, h, depth, ctype, _, _, interlace = ihdr
    channels = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[ctype]
    if depth != 8 or interlace:
        raise ValueError("only 8-bit non-interlaced PNGs are supported (depth %d, interlace %d)" % (depth, interlace))
    raw = zlib.decompress(b"".join(idat))
    stride = w * channels
    rows, prev, p = [], bytearray(stride), 0
    for _ in range(h):
        ftype = raw[p]
        line = bytearray(raw[p + 1:p + 1 + stride])
        p += 1 + stride
        for i in range(stride):
            a = line[i - channels] if i >= channels else 0
            b = prev[i]
            c = prev[i - channels] if i >= channels else 0
            if ftype == 1:
                line[i] = (line[i] + a) & 255
            elif ftype == 2:
                line[i] = (line[i] + b) & 255
            elif ftype == 3:
                line[i] = (line[i] + (a + b) // 2) & 255
            elif ftype == 4:
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                pred = a if pa <= pb and pa <= pc else (b if pb <= pc else c)
                line[i] = (line[i] + pred) & 255
        rows.append(bytes(line))
        prev = line
    return w, h, ctype, channels, rows


def check(path, size, fill, circle):
    try:
        w, h, ctype, channels, rows = read_png(path)
    except FileNotFoundError:
        return ["missing"], ""
    except Exception as e:  # noqa: BLE001
        return ["unreadable: %s" % e], ""
    problems = []
    if ctype not in (4, 6):
        return ["no alpha channel (PNG colour type %d)" % ctype], "%dx%d" % (w, h)
    if size and (w != size or h != size):
        problems.append("size %dx%d, expected %dx%d" % (w, h, size, size))
    x0, y0, x1, y1 = w, h, -1, -1
    cx, cy = (w - 1) / 2.0, (h - 1) / 2.0
    max_r2 = 0.0
    for y, row in enumerate(rows):
        alphas = row[channels - 1::channels]
        xs = [x for x, a in enumerate(alphas) if a > ALPHA_MIN]
        if not xs:
            continue
        y0, y1 = min(y0, y), max(y1, y)
        x0, x1 = min(x0, xs[0]), max(x1, xs[-1])
        if circle:
            dy2 = (y - cy) ** 2
            max_r2 = max(max_r2, dy2 + (xs[0] - cx) ** 2, dy2 + (xs[-1] - cx) ** 2)
    if x1 < 0:
        return problems + ["fully transparent"], "%dx%d" % (w, h)
    bw, bh = x1 - x0 + 1, y1 - y0 + 1
    frac = max(bw / w, bh / h)
    off = max(abs((x0 + x1) / 2 - cx) / w, abs((y0 + y1) / 2 - cy) / h)
    info = "%dx%d bbox x%d-%d y%d-%d (%dx%d) fill %.3f centre off %.3f" % (w, h, x0, x1, y0, y1, bw, bh, frac, off)
    if fill:
        lo, hi = fill
        if not lo <= frac <= hi:
            problems.append("fill %.3f outside %.2f-%.2f" % (frac, lo, hi))
        if off > CENTRE_TOL:
            problems.append("subject off-centre by %.3f of the canvas" % off)
    if circle:
        reach = (max_r2 ** 0.5 + 0.5) / w * 2       # outermost pixel edge as a fraction of the side
        info += " reach %.3f" % reach
        if reach > circle:
            problems.append("subject reaches a %.3f circle, outside the %.3f safe circle" % (reach, circle))
    return problems, info


def main(argv):
    size, fill, circle = 0, None, 0.0
    failures, files, i = 0, 0, 0
    while i < len(argv):
        a = argv[i]
        if a == "--size":
            size = int(argv[i + 1]); i += 2; continue
        if a == "--fill":
            lo, hi = float(argv[i + 1]), float(argv[i + 2])
            fill = (lo, hi) if hi > 0 else None
            i += 3; continue
        if a == "--circle":
            circle = float(argv[i + 1]); i += 2; continue
        problems, info = check(a, size, fill, circle)
        files += 1
        if problems:
            failures += 1
            print("FAIL %s: %s  [%s]" % (a, "; ".join(problems), info))
        else:
            print("ok   %s  [%s]" % (a, info))
        i += 1
    if not files:
        sys.exit(__doc__)
    print("check_icon_pngs: %s" % ("PASS" if not failures else "%d of %d failed" % (failures, files)))
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
