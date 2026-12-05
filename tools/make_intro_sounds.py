"""Synthesize the three KUNT FM boombox-intro sounds (22.05 kHz mono 16-bit WAV).

Run from the repo root:  python3 tools/make_intro_sounds.py [out_dir]
Default out_dir is app/src/main/res/raw. Output is deterministic (fixed seed).
"""
import os
import sys
import wave

import numpy as np

SR = 22050
SEED = 4417
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
DEFAULT_OUT = os.path.join(ROOT, "app", "src", "main", "res", "raw")


def t_axis(seconds):
    return np.arange(int(round(seconds * SR))) / SR


def bandpass_noise(rng, n, lo, hi):
    """White noise band-passed with a smooth-edged FFT mask, normalised to peak 1."""
    spec = np.fft.rfft(rng.standard_normal(n))
    f = np.fft.rfftfreq(n, 1.0 / SR)
    edge = 150.0
    mask = np.clip((f - (lo - edge)) / (2 * edge), 0, 1) * np.clip(((hi + edge) - f) / (2 * edge), 0, 1)
    out = np.fft.irfft(spec * mask, n)
    return out / np.abs(out).max()


def hiss(rng):
    t = t_axis(1.60)
    noise = bandpass_noise(rng, len(t), 800.0, 5000.0)
    wobble = 1.0 + 0.18 * np.sin(2 * np.pi * 3.1 * t) + 0.08 * np.sin(2 * np.pi * 7.3 * t + 1.0)
    fade_in = np.clip(t / 0.15, 0, 1)
    fade_out = np.clip((t[-1] - t) / 0.25, 0, 1)
    env = np.sin(fade_in * np.pi / 2) * np.sin(fade_out * np.pi / 2)
    return 0.22 * noise * wobble * env


def tick(rng):
    t = t_axis(0.050)
    burst = np.zeros(len(t))
    nb = int(0.005 * SR)
    lead = int(0.0025 * SR)  # silent lead-in so the first 2 ms never click
    burst[lead:lead + nb] = rng.standard_normal(nb) * np.hanning(nb * 2)[nb:]  # 5 ms, tapering
    # 2-pole resonator at 2.2 kHz
    f0, r = 2200.0, 0.93
    a1, a2 = -2 * r * np.cos(2 * np.pi * f0 / SR), r * r
    y = np.zeros(len(t))
    for i in range(len(t)):
        y[i] = burst[i] - a1 * (y[i - 1] if i > 0 else 0) - a2 * (y[i - 2] if i > 1 else 0)
    y *= np.exp(-np.clip(t - lead / SR, 0, None) / 0.008)
    y *= np.clip((t[-1] - t) / 0.01, 0, 1)  # guarantee a silent tail
    return 0.55 * y / np.abs(y).max()


def chime(t, freq, start, amp, decay):
    tt = np.clip(t - start, 0, None)
    env = np.where(t >= start, np.minimum(tt / 0.006, 1.0) * np.exp(-tt / decay), 0.0)
    return amp * env * (np.sin(2 * np.pi * freq * tt) + 0.25 * np.sin(2 * np.pi * 2 * freq * tt))


def tuned(rng):
    t = t_axis(0.320)
    tt = np.clip(t - 0.0025, 0, None)  # silent 2.5 ms lead-in
    thump = 0.5 * np.minimum(tt / 0.003, 1.0) * np.exp(-tt / 0.080) * np.sin(2 * np.pi * 140.0 * tt)
    sig = thump + chime(t, 587.33, 0.020, 0.16, 0.090) + chime(t, 880.00, 0.085, 0.13, 0.090)
    sig *= np.clip((t[-1] - t) / 0.04, 0, 1)  # soft fade-out tail
    return sig * (0.7 / np.abs(sig).max())


def write_wav(path, samples):
    pcm = np.round(np.clip(samples, -1, 1) * 32767).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def main(out_dir):
    os.makedirs(out_dir, exist_ok=True)
    rng = np.random.default_rng(SEED)
    for name, fn in (("intro_hiss", hiss), ("intro_tick", tick), ("intro_tuned", tuned)):
        write_wav(os.path.join(out_dir, name + ".wav"), fn(rng))
        print("wrote", os.path.join(out_dir, name + ".wav"))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else DEFAULT_OUT)
