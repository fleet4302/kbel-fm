"""Checks for the synthesized radio sounds. Run from repo root:
    python3 tools/tests/test_radio_sounds.py
Exits non-zero on any failure; prints one line per check."""
import os
import subprocess
import sys
import tempfile
import wave

import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
RAW = os.path.join(ROOT, "app", "src", "main", "res", "raw")
GEN = os.path.join(ROOT, "tools", "make_radio_sounds.py")
SWEEPERS = ["fx_sweeper_%d" % i for i in range(1, 7)]
# name -> (min duration s, max duration s, peak limit)
SPECS = {n: (0.6, 1.4, 0.8) for n in SWEEPERS}
SPECS.update({
    "fx_static_loop": (1.48, 1.52, 0.5),
    "fx_tick": (0.0, 0.05, 0.8),
    "fx_power_on": (0.0, 0.5, 0.8),
    "fx_power_off": (0.0, 0.4, 0.8),
    "fx_pips": (3.45, 3.55, 0.8),
})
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


durations = {}
audio = {}
total = 0
for name, (mind, maxd, peak_limit) in SPECS.items():
    path = os.path.join(RAW, name + ".wav")
    if not os.path.isfile(path):
        check(name + " exists", False, "missing " + path)
        continue
    total += os.path.getsize(path)
    (ch, sr, sw, n), data = load(path)
    audio[name] = data.astype(np.float64) / 32768.0
    check(name + " is mono 22050 Hz 16-bit", (ch, sr, sw) == (1, 22050, 2), str((ch, sr, sw)))
    dur = n / sr
    durations[name] = dur
    check(name + " duration %.2f-%.2f s" % (mind, maxd), mind <= dur <= maxd, "%.4f s" % dur)
    peak = np.abs(data.astype(np.int32)).max() / 32768.0
    check(name + " peak <= %.1f" % peak_limit, 0 < peak <= peak_limit, "%.3f" % peak)
    if name != "fx_static_loop":
        k = int(0.002 * sr)
        edge = max(np.abs(data[:k].astype(np.int32)).max(), np.abs(data[-k:].astype(np.int32)).max()) / 32768.0
        check(name + " first/last 2 ms < 0.02", edge < 0.02, "%.4f" % edge)
    check(name + " raw name is valid", all(c.islower() or c.isdigit() or c == "_" for c in name))

CENTROID_NAMES = SWEEPERS + ["fx_power_on", "fx_power_off"]
for name, x in audio.items():
    spec = np.abs(np.fft.rfft(x)) ** 2
    f = np.fft.rfftfreq(len(x), 1.0 / 22050)
    e = spec.sum()
    lo, hi = spec[f < 150].sum() / e, spec[f > 6000].sum() / e
    cen = (f * spec).sum() / e
    rms = np.sqrt(np.mean(x ** 2))
    check(name + " energy below 150 Hz <= 0.40", lo <= 0.40, "%.3f" % lo)
    check(name + " energy above 6 kHz <= 0.25", hi <= 0.25, "%.3f" % hi)
    if name in CENTROID_NAMES:
        check(name + " spectral centroid 400-4500 Hz", 400 <= cen <= 4500, "%.0f Hz" % cen)
    check(name + " RMS >= 0.03", rms >= 0.03, "%.3f" % rms)

ds = sorted(durations[n] for n in SWEEPERS if n in durations)
gaps = [b - a for a, b in zip(ds, ds[1:])]
check("sweeper durations at least 0.05 s apart", len(ds) == 6 and all(g >= 0.05 for g in gaps),
      "min gap %.3f s" % (min(gaps) if gaps else -1))

if "fx_static_loop" in audio:
    x = audio["fx_static_loop"]
    k = int(0.050 * 22050)
    rh, rt = np.sqrt(np.mean(x[:k] ** 2)), np.sqrt(np.mean(x[-k:] ** 2))
    check("static loop first/last 50 ms RMS within 10%", abs(rh - rt) <= 0.10 * max(rh, rt),
          "%.4f vs %.4f" % (rh, rt))
    jump = abs(x[0] - x[-1])
    check("static loop join jump <= 0.05", jump <= 0.05, "%.4f" % jump)

if "fx_pips" in audio:
    x = audio["fx_pips"]
    sr = 22050

    def seg_rms(a, b):
        return np.sqrt(np.mean(x[int(a * sr):int(b * sr)] ** 2))

    ok = all(seg_rms(s + 0.02, s + 0.09) > 0.15 for s in (0.0, 1.0, 2.0)) and seg_rms(3.05, 3.45) > 0.15
    gaps_quiet = all(seg_rms(a, b) < 0.01 for a, b in ((0.13, 0.98), (1.13, 1.98), (2.13, 2.98)))
    check("fx_pips: three short pips 1 s apart then a long pip, silence between", ok and gaps_quiet)
    onsets = [np.argmax(np.abs(x[int(a * sr):int(b * sr)]) > 0.05) / sr + a
              for a, b in ((0.0, 0.5), (1.0, 1.5), (2.0, 2.5), (3.0, 3.4))]
    check("fx_pips short pips onset ~1 s apart", all(abs(b - a - 1.0) <= 0.02 for a, b in zip(onsets[:3], onsets[1:3])),
          str(["%.3f" % o for o in onsets]))
    check("fx_pips long pip onset 1.0 s after third short pip (+-20 ms)", abs(onsets[3] - onsets[2] - 1.0) <= 0.02,
          "%.3f s" % (onsets[3] - onsets[2]))
    seg = x[int(0.01 * sr):int(0.09 * sr)]
    spec = np.abs(np.fft.rfft(seg * np.hanning(len(seg)), 8192))
    peak_hz = np.argmax(spec) * sr / 8192
    check("fx_pips pitch is 1 kHz", abs(peak_hz - 1000) < 20, "%.0f Hz" % peak_hz)

check("combined size < 600000 bytes", 0 < total < 600000, "%d bytes" % total)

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
