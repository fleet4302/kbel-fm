"""Checks for the synthesized intro sounds. Run from repo root:
    python3 tools/tests/test_intro_sounds.py
Exits non-zero on any failure; prints one line per check."""
import os
import subprocess
import sys
import tempfile
import wave

import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
RAW = os.path.join(ROOT, "app", "src", "main", "res", "raw")
GEN = os.path.join(ROOT, "tools", "make_intro_sounds.py")
# name -> (max duration s, peak limit, min duration s)
SPECS = {
    "intro_hiss": (1.62, 0.5, 1.58),
    "intro_tick": (0.06, 0.8, 0.0),
    "intro_tuned": (0.35, 0.8, 0.0),
}
failures = 0


def check(label, ok, detail=""):
    global failures
    print(("PASS " if ok else "FAIL ") + label + (" - " + detail if detail else ""))
    if not ok:
        failures += 1


def load(path):
    with wave.open(path, "rb") as w:
        meta = (w.getnchannels(), w.getframerate(), w.getsampwidth(), w.getnframes())
        data = np.frombuffer(w.readframes(w.getnframes()), dtype="<i2")
    return meta, data


total = 0
for name, (maxd, peak_limit, mind) in SPECS.items():
    path = os.path.join(RAW, name + ".wav")
    if not os.path.isfile(path):
        check(name + " exists", False, "missing " + path)
        continue
    total += os.path.getsize(path)
    (ch, sr, sw, n), data = load(path)
    check(name + " is mono 22050 Hz 16-bit", (ch, sr, sw) == (1, 22050, 2), str((ch, sr, sw)))
    dur = n / sr
    check(name + " duration", mind <= dur <= maxd, "%.4f s" % dur)
    peak = np.abs(data.astype(np.int32)).max() / 32768.0
    check(name + " peak <= %.1f" % peak_limit, 0 < peak <= peak_limit, "%.3f" % peak)
    k = int(0.002 * sr)
    edge = max(np.abs(data[:k].astype(np.int32)).max(), np.abs(data[-k:].astype(np.int32)).max()) / 32768.0
    check(name + " first/last 2 ms < 0.02", edge < 0.02, "%.4f" % edge)
    check(name + " raw name is valid", all(c.islower() or c.isdigit() or c == "_" for c in name))
check("combined size < 120 KB", 0 < total < 120 * 1024, "%d bytes" % total)

if os.path.isfile(GEN):
    with tempfile.TemporaryDirectory() as a, tempfile.TemporaryDirectory() as b:
        for d in (a, b):
            subprocess.run([sys.executable, GEN, d], check=True, stdout=subprocess.DEVNULL)
        same = True
        for name in SPECS:
            fa, fb = (os.path.join(d, name + ".wav") for d in (a, b))
            if not (os.path.isfile(fa) and os.path.isfile(fb)) or open(fa, "rb").read() != open(fb, "rb").read():
                same = False
        check("generator output is byte-identical across runs", same)
        repo_same = all(
            os.path.isfile(os.path.join(RAW, n + ".wav"))
            and open(os.path.join(a, n + ".wav"), "rb").read() == open(os.path.join(RAW, n + ".wav"), "rb").read()
            for n in SPECS
        )
        check("committed files match generator output", repo_same)
else:
    check("generator exists", False, GEN)

sys.exit(1 if failures else 0)
