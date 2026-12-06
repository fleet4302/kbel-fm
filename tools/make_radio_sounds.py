"""Synthesize the KUNT FM radio sounds (22.05 kHz mono 16-bit WAV): six sweepers,
a static loop, a dial tick, power on/off and hourly time pips.

Run from the repo root:  python3 tools/make_radio_sounds.py [out_dir]
Default out_dir is app/src/main/res/raw. Output is deterministic: every sound
seeds its own RNG from its name, so adding or reordering sounds changes nothing else.
"""
import os
import sys
import wave
import zlib

import numpy as np

SR = 22050
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
DEFAULT_OUT = os.path.join(ROOT, "app", "src", "main", "res", "raw")
TWO_PI = 2 * np.pi


def rng_for(name, salt=0):
    return np.random.default_rng(zlib.crc32(name.encode()) + salt)


def t_axis(seconds):
    return np.arange(int(round(seconds * SR))) / SR


def fft_filter(x, lo, hi, edge=200.0):
    """Smooth-edged FFT band mask (lo=0 gives a low-pass)."""
    spec = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1.0 / SR)
    up = np.clip((f - (lo - edge)) / (2 * edge), 0, 1) if lo > 0 else 1.0
    down = np.clip(((hi + edge) - f) / (2 * edge), 0, 1)
    return np.fft.irfft(spec * up * down, len(x))


def norm(x):
    return x / np.abs(x).max()


def finish(x, peak, fade_in=0.004, fade_out=0.020):
    """Scale to a target peak and guarantee silent, click-free edges."""
    n = len(x)
    ni, no = int(fade_in * SR), int(fade_out * SR)
    x = x.copy()
    x[:ni] *= 0.5 - 0.5 * np.cos(np.pi * np.arange(ni) / ni)
    x[-no:] *= 0.5 + 0.5 * np.cos(np.pi * np.arange(no) / no)
    x[0] = x[-1] = 0.0
    return x * (peak / np.abs(x).max())


def smooth(x):
    return x * x * (3 - 2 * x)


def whoosh(rng, dur, rising):
    """Noise whoosh: low-passed noise layers whose balance sweeps dark->bright (or back)."""
    t = t_axis(dur)
    n = len(t)
    noise = rng.standard_normal(n)
    cutoffs = [250, 600, 1300, 2600, 4200]
    out = np.zeros(n)
    pos = (t / dur) if rising else (1 - t / dur)
    for i, c in enumerate(cutoffs):
        layer = norm(fft_filter(noise, 120, c, edge=100))
        centre = i / (len(cutoffs) - 1)
        out += layer * np.exp(-((pos - centre) ** 2) / (2 * 0.16 ** 2))
    env = np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 1.5
    return out * env


def sweeper_1(rng):  # rising filtered-noise whoosh
    return finish(whoosh(rng, 1.0, True), 0.55, 0.03, 0.15)


def sweeper_2(rng):  # falling whoosh with a low thump
    t = t_axis(0.9)
    w = whoosh(rng, 0.9, False) * 0.8
    tt = np.clip(t - 0.004, 0, None)
    f = 90 + 70 * np.exp(-tt / 0.06)
    thump = np.sin(TWO_PI * np.cumsum(f) / SR) * np.minimum(tt / 0.004, 1) * np.exp(-tt / 0.14)
    thump += 0.3 * np.sin(TWO_PI * np.cumsum(2 * f) / SR) * np.exp(-tt / 0.07)  # audible on phone speakers
    return finish(norm(w) * 0.65 + thump * 0.3, 0.6, 0.02, 0.12)


def warm_note(t, freq, start, dur, amp):
    tt = np.clip(t - start, 0, None)
    env = np.where(t >= start, np.minimum(tt / 0.012, 1) * np.exp(-tt / dur), 0.0)
    tone = np.zeros(len(t))
    for h, a in ((1, 1.0), (2, 0.35), (3, 0.16), (4, 0.07), (5, 0.03)):
        for det in (0.997, 1.003):  # gentle chorus
            tone += a * np.sin(TWO_PI * freq * h * det * tt) * 0.5
    return amp * env * tone


def sweeper_3(rng):  # three-note warm synth sting (C-E-G up, last note rings)
    t = t_axis(1.2)
    x = (warm_note(t, 261.63, 0.00, 0.14, 0.8) + warm_note(t, 329.63, 0.16, 0.14, 0.8)
         + warm_note(t, 392.00, 0.32, 0.30, 1.0) + warm_note(t, 523.25, 0.32, 0.30, 0.45))
    return finish(x, 0.5, 0.004, 0.2)


def sweeper_4(rng):  # reversed-cymbal swell into a click
    dur, hit = 1.1, 0.95
    t = t_axis(dur)
    n = len(t)
    noise = norm(fft_filter(rng.standard_normal(n), 1200, 4800, edge=300))
    swell = np.where(t < hit, (np.clip(t / hit, 0, 1)) ** 3, 0.0)
    swell *= np.clip((hit - t) / 0.012, 0, 1)  # brief dip so the click lands clean
    tt = np.clip(t - hit, 0, None)
    click = np.where(t >= hit, np.sin(TWO_PI * 900 * tt) * np.exp(-tt / 0.018) * np.minimum(tt / 0.002, 1), 0.0)
    return finish(noise * swell * 0.45 + click * 0.6, 0.55, 0.01, 0.1)


def sweeper_5(rng):  # short FM zap with a tail
    t = t_axis(0.8)
    f = 180 + 520 * np.exp(-t / 0.09)
    phase = TWO_PI * np.cumsum(f) / SR
    index = 4.0 * np.exp(-t / 0.10) + 0.3
    sig = np.sin(phase + index * np.sin(phase * 1.5))
    env = np.minimum(t / 0.006, 1) * (0.6 * np.exp(-t / 0.05) + 0.4 * np.exp(-t / 0.22))
    return finish(fft_filter(sig * env, 0, 3800), 0.55, 0.015, 0.12)


def pad_chord(t, freqs, start, hold, release, amp):
    tt = np.clip(t - start, 0, None)
    env = np.where(t >= start, np.minimum(tt / 0.04, 1), 0.0)
    env *= np.where(tt < hold, 1.0, np.exp(-(tt - hold) / release))
    x = np.zeros(len(t))
    for fr in freqs:
        for det in (0.997, 1.0, 1.003):
            x += np.sin(TWO_PI * fr * det * tt) + 0.3 * np.sin(TWO_PI * 2 * fr * det * tt)
    return amp * env * x / 9.0


def sweeper_6(rng):  # two-chord pad stab (Am -> Fmaj7, voiced high)
    t = t_axis(1.3)
    x = (pad_chord(t, (440.00, 523.25, 659.25), 0.00, 0.28, 0.10, 1.0)
         + pad_chord(t, (349.23, 440.00, 523.25, 659.25), 0.42, 0.20, 0.28, 1.0))
    return finish(x, 0.5, 0.01, 0.25)


def static_loop(rng):
    """Band-passed noise with slow flutter. Built in the frequency domain on exactly
    1.5 s, and the flutter has whole cycles, so the end flows seamlessly into the start."""
    n = int(1.5 * SR)
    t = np.arange(n) / SR
    noise = norm(fft_filter(rng.standard_normal(n), 500, 4200, edge=250))
    # cosines with whole cycles: periodic, and mirror-symmetric about the loop seam, which sits at the flutter minimum
    flutter = 1.0 - 0.22 * np.cos(TWO_PI * 3 * t / 1.5) - 0.10 * np.cos(TWO_PI * 8 * t / 1.5) \
        - 0.05 * np.cos(TWO_PI * 16 * t / 1.5)
    x = noise * flutter
    return x * (0.30 / np.abs(x).max())


def tick(rng):
    t = t_axis(0.040)
    tt = np.clip(t - 0.002, 0, None)
    body = np.sin(TWO_PI * 1150 * tt) * np.exp(-tt / 0.006)
    grit = fft_filter(rng.standard_normal(len(t)), 600, 3000) * np.exp(-tt / 0.002)
    x = np.minimum(tt / 0.0015, 1) * (body + 0.5 * norm(grit))
    return finish(x, 0.4, 0.002, 0.008)


def power_on(rng):  # low thump plus a rising hum that settles
    t = t_axis(0.45)
    tt = np.clip(t - 0.003, 0, None)
    thump = np.sin(TWO_PI * 110 * tt) * np.minimum(tt / 0.004, 1) * np.exp(-tt / 0.05)
    f = 340 - 140 * np.exp(-tt / 0.09)  # 200 Hz rising to settle near 340 Hz
    ph = TWO_PI * np.cumsum(f) / SR
    hum = (np.sin(ph) + 1.0 * np.sin(2 * ph) + 0.7 * np.sin(3 * ph)) * np.minimum(tt / 0.03, 1) * np.exp(-tt / 0.16)
    burst = norm(fft_filter(rng.standard_normal(len(t)), 800, 3500)) * np.exp(-tt / 0.008) * np.minimum(tt / 0.002, 1)
    return finish(0.25 * thump + 0.4 * hum + 0.4 * burst, 0.55, 0.003, 0.12)


def power_off(rng):  # click plus a falling hum
    t = t_axis(0.35)
    tt = np.clip(t - 0.002, 0, None)
    click = np.sin(TWO_PI * 1000 * tt) * np.exp(-tt / 0.004) * np.minimum(tt / 0.001, 1)
    f = 180 + 180 * np.exp(-tt / 0.10)  # 360 Hz falling to 180 Hz
    ph = TWO_PI * np.cumsum(f) / SR
    hum = (np.sin(ph) + 1.0 * np.sin(2 * ph) + 0.7 * np.sin(3 * ph)) * np.minimum(tt / 0.01, 1) * np.exp(-tt / 0.11)
    return finish(0.9 * click + 0.4 * hum, 0.55, 0.002, 0.1)


def pip(t, start, dur, amp=0.5):
    tt = t - start
    inside = (tt >= 0) & (tt < dur)
    ramp = 0.005
    env = np.clip(tt / ramp, 0, 1) * np.clip((dur - tt) / ramp, 0, 1)
    env = 0.5 - 0.5 * np.cos(np.pi * env)
    return np.where(inside, amp * env * np.sin(TWO_PI * 1000 * np.where(inside, tt, 0)), 0.0)


def pips(rng):
    """Three 0.1 s pips at 0.01, 1.01, 2.01 s (10 ms lead-in silence), then a 0.5 s pip
    at 3.01 s: one-per-second rhythm like a real time signal, 3.52 s total."""
    t = t_axis(3.52)
    x = pip(t, 0.01, 0.1) + pip(t, 1.01, 0.1) + pip(t, 2.01, 0.1) + pip(t, 3.01, 0.5)
    x[0] = x[-1] = 0.0
    return x


SOUNDS = [
    ("fx_sweeper_1", sweeper_1), ("fx_sweeper_2", sweeper_2), ("fx_sweeper_3", sweeper_3),
    ("fx_sweeper_4", sweeper_4), ("fx_sweeper_5", sweeper_5), ("fx_sweeper_6", sweeper_6),
    ("fx_static_loop", static_loop), ("fx_tick", tick), ("fx_power_on", power_on),
    ("fx_power_off", power_off), ("fx_pips", pips),
]


def write_wav(path, samples):
    pcm = np.round(np.clip(samples, -1, 1) * 32767).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def main(out_dir):
    os.makedirs(out_dir, exist_ok=True)
    for name, fn in SOUNDS:
        path = os.path.join(out_dir, name + ".wav")
        write_wav(path, fn(rng_for(name)))
        print("wrote", path)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else DEFAULT_OUT)
