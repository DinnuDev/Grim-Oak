"""Grim Oak original score + SFX, synthesized with physically-flavoured models and convolution reverb."""
import numpy as np, os, subprocess, wave
from scipy.signal import fftconvolve, butter, sosfilt, lfilter

SR = 44100
OUT = "/home/claude/grimoak/web/audio"
TMP = "/tmp/go_wav"
os.makedirs(OUT, exist_ok=True); os.makedirs(TMP, exist_ok=True)
rng = np.random.default_rng(3)
NOTE = {"C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "F": 5, "F#": 6, "Gb": 6, "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11}


def midi(n): return 12 * (int(n[-1]) + 1) + NOTE[n[:-1]]
def hz(m): return 440 * 2 ** ((m - 69) / 12)
def T(d): return np.arange(int(d * SR)) / SR


def bp(x, lo, hi, order=2):
    sos = butter(order, [max(20, lo) / (SR / 2), min(SR / 2 - 200, hi) / (SR / 2)], "band", output="sos"); return sosfilt(sos, x)
def lp(x, f, order=2):
    sos = butter(order, min(f, SR / 2 - 200) / (SR / 2), "low", output="sos"); return sosfilt(sos, x)
def hp(x, f, order=2):
    sos = butter(order, f / (SR / 2), "high", output="sos"); return sosfilt(sos, x)


def adsr(n, a, d, s, r, hold=None):
    t = np.arange(n) / SR
    hold = n / SR - r if hold is None else hold
    e = np.minimum(1, t / max(a, 1e-4))
    e = np.where(t > a, 1 - (1 - s) * np.minimum(1, (t - a) / max(d, 1e-4)), e)
    e = e * np.clip(1 - (t - hold) / max(r, 1e-4), 0, 1)
    return e


# ------------------------------------------------------------------ instruments
def piano(f, dur, vel=0.8):
    n = int((dur + 1.8) * SR); t = np.arange(n) / SR
    B = 0.00035 * (f / 261) ** 0.5
    out = np.zeros(n)
    for k in range(1, 16):
        fk = k * f * np.sqrt(1 + B * k * k)
        if fk > 16000: break
        amp = vel ** (1 + k * 0.08) / k ** 1.15
        tau = 3.2 * (261 / f) ** 0.45 / (1 + 0.35 * k)
        for det in (-0.0007, 0.0006):
            out += amp * 0.5 * np.sin(2 * np.pi * fk * (1 + det) * t + rng.uniform(0, 6.28)) * (np.exp(-t / tau) * 0.75 + 0.25 * np.exp(-t / (tau * 4)))
    ham = lp(rng.normal(0, 1, n), 2500) * np.exp(-t / 0.012) * 0.25 * vel
    out = out + ham
    rel = np.clip(1 - (t - dur) / 0.45, 0, 1)                    # damper
    out *= np.where(t > dur, rel, 1) * np.minimum(1, t / 0.002)
    return out * 0.32


def strings(f, dur, vel=0.6, voices=7, bright=2600, att=0.35):
    n = int((dur + 0.8) * SR); t = np.arange(n) / SR
    out = np.zeros(n)
    for v in range(voices):
        det = 1 + rng.uniform(-0.006, 0.006)
        vib = 1 + 0.0035 * np.sin(2 * np.pi * rng.uniform(4.8, 6.0) * t + rng.uniform(0, 6))
        ph = np.cumsum(f * det * vib) / SR + rng.uniform()
        out += 2 * (ph % 1) - 1
    out = lp(out / voices, bright) + lp(rng.normal(0, 1, n), 3000) * 0.012
    out = bp(out, 60, 8000)
    return out * adsr(n, att, 0.3, 0.85, 0.6, hold=dur) * vel * 0.5


def cello(f, dur, vel=0.7):
    n = int((dur + 0.5) * SR); t = np.arange(n) / SR
    vib = 1 + 0.006 * np.sin(2 * np.pi * 5.2 * t) * np.minimum(1, t / 0.4)
    ph = np.cumsum(f * vib) / SR
    x = 2 * (ph % 1) - 1
    body = bp(x, 180, 320) * 1.2 + bp(x, 500, 760) * 0.8 + bp(x, 1300, 1800) * 0.35 + lp(x, 400) * 0.6
    bow = bp(rng.normal(0, 1, n), 1000, 5000) * 0.02
    return (body + bow) * adsr(n, 0.12, 0.2, 0.8, 0.35, hold=dur) * vel * 0.55


def musicbox(f, vel=0.6):
    n = int(2.4 * SR); t = np.arange(n) / SR
    out = sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t / d) for r, a, d in ((1, 1, 1.4), (2.76, 0.45, 0.4), (5.4, 0.22, 0.15), (8.93, 0.1, 0.06)))
    out += hp(rng.normal(0, 1, n), 4000) * np.exp(-t / 0.004) * 0.3
    return out * vel * 0.25


def choir(f, dur, vel=0.4, vowel="oo"):
    n = int((dur + 1.0) * SR); t = np.arange(n) / SR
    out = np.zeros(n)
    for v in range(5):
        vib = 1 + 0.004 * np.sin(2 * np.pi * rng.uniform(4.5, 5.5) * t + v)
        ph = np.cumsum(f * (1 + rng.uniform(-0.005, 0.005)) * vib) / SR
        out += 2 * (ph % 1) - 1
    F = {"oo": (300, 870, 2240), "ah": (700, 1220, 2600)}[vowel]
    y = bp(out, F[0] * 0.8, F[0] * 1.2) + 0.5 * bp(out, F[1] * 0.85, F[1] * 1.15) + 0.2 * bp(out, F[2] * 0.9, F[2] * 1.1)
    y += lp(rng.normal(0, 1, n), 1800) * 0.01
    return y * adsr(n, 0.8, 0.5, 0.9, 1.0, hold=dur) * vel * 0.5


def bell(f, vel=0.5, dur=4.0):
    n = int(dur * SR); t = np.arange(n) / SR
    parts = ((0.5, 0.5, 3), (1, 1, 2.4), (1.19, 0.6, 1.6), (1.56, 0.4, 1.2), (2, 0.5, 1.0), (2.51, 0.3, 0.7), (3.01, 0.2, 0.5))
    return sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t / d) for r, a, d in parts) * vel * 0.2


def timp(f, vel=0.8):
    n = int(1.6 * SR); t = np.arange(n) / SR
    fr = f * (1 + 0.15 * np.exp(-t / 0.05))
    x = np.sin(2 * np.pi * np.cumsum(fr) / SR) * np.exp(-t / 0.55) + 0.5 * np.sin(2 * np.pi * np.cumsum(fr * 1.5) / SR) * np.exp(-t / 0.25)
    x += lp(rng.normal(0, 1, n), 600) * np.exp(-t / 0.03) * 0.5
    return x * vel * 0.5


# ------------------------------------------------------------------ mixing
def reverb(st, seconds=2.6, mix=0.3, damp=4500, pre=0.02):
    n = int(seconds * SR); t = np.arange(n) / SR
    out = st.copy()
    for ch in range(2):
        ir = rng.normal(0, 1, n) * np.exp(-t / (seconds / 6.5))
        ir = lp(ir, damp); ir[: int(pre * SR)] = 0
        ir /= np.sqrt((ir ** 2).sum())
        out[:, ch] = st[:, ch] * (1 - mix * 0.4) + fftconvolve(st[:, ch], ir)[: len(st)] * mix
    return out


def place(buf, x, t0, gain=1.0, pan=0.0):
    s = int(t0 * SR); e = min(len(buf), s + len(x))
    if s >= len(buf): return
    l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    buf[s:e, 0] += x[: e - s] * gain * l; buf[s:e, 1] += x[: e - s] * gain * r


def master(buf, target=-16.0):
    rms = np.sqrt((buf ** 2).mean()) + 1e-9
    g = 10 ** (target / 20) / rms
    y = np.tanh(buf * g * 1.05) / 1.05
    return y / max(1.0, np.abs(y).max() / 0.97)


def wrap_loop(buf, L):
    out = buf[:L].copy(); tail = buf[L:]
    out[: len(tail)] += tail[: L]
    return out


def write(name, buf, kbps=128, mono=False):
    wav = f"{TMP}/{name}.wav"
    data = (np.clip(buf, -1, 1) * 32767).astype(np.int16)
    if data.ndim == 1: data = np.stack([data, data], 1)
    with wave.open(wav, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(data.tobytes())
    args = ["ffmpeg", "-y", "-loglevel", "error", "-i", wav]
    if mono: args += ["-ac", "1"]
    subprocess.run(args + ["-c:a", "libmp3lame", "-b:a", f"{kbps}k", f"{OUT}/{name}.mp3"], check=True)
    print(f"{name}: {len(buf) / SR:.1f}s")


def chord_notes(root, kind, octave=3):
    base = midi(root + str(octave))
    iv = {"m": (0, 3, 7), "M": (0, 4, 7), "7": (0, 4, 7, 10), "m7": (0, 3, 7, 10), "dim": (0, 3, 6), "sus": (0, 5, 7)}[kind]
    return [base + i for i in iv]


# ================================================================== TRACKS
def title_track():
    bpm = 84; beat = 60 / bpm; bar = 3 * beat
    mel = ["A4 - D5", "F5 - E5", "D5 - A4", "Bb4 - -", "G4 - Bb4", "D5 - C5", "Bb4 A4 G4", "A4 - -",
           "A4 - D5", "F5 - A5", "G5 F5 E5", "F5 - -", "E5 - D5", "C#5 - E5", "D5 - -", "D5 - -"]
    chords = [("D", "m"), ("D", "m"), ("D", "m"), ("G", "m"), ("G", "m"), ("Eb", "M"), ("A", "7"), ("A", "7"),
              ("D", "m"), ("F", "M"), ("C", "M"), ("F", "M"), ("G", "m"), ("A", "7"), ("D", "m"), ("D", "m")]
    passes = 2
    L = int(16 * bar * passes * SR)
    buf = np.zeros((L + 6 * SR, 2))
    for p in range(passes):
        t0 = p * 16 * bar
        for i, (bars, (r, k)) in enumerate(zip(mel, chords)):
            tb = t0 + i * bar
            notes = chord_notes(r, k, 3)
            # strings pad
            for j, m in enumerate(notes[:3]):
                place(buf, strings(hz(m), bar * 1.02, 0.35, bright=2000), tb, 0.55, pan=-0.4 + j * 0.4)
            # cello root on 1
            place(buf, cello(hz(notes[0] - 12), beat * 2.6, 0.7), tb, 0.6, pan=-0.2)
            # piano oom-pah-pah on 2, 3
            for b in (1, 2):
                for m in notes[1:3]:
                    place(buf, piano(hz(m + 12), beat * 0.8, 0.45), tb + b * beat, 0.35, pan=0.25)
            # melody: music box first pass, strings+music box second
            for b, tok in enumerate(bars.split()):
                if tok == "-": continue
                f = hz(midi(tok))
                place(buf, musicbox(f * 2, 0.7), tb + b * beat, 0.6, pan=0.1)
                if p == 1:
                    dur = beat * (3 - b if bars.split()[b + 1:] and all(x == "-" for x in bars.split()[b + 1:]) else 1) * 1.05
                    place(buf, strings(f, dur, 0.55, voices=5, bright=3500, att=0.15), tb + b * beat, 0.65, pan=-0.1)
    buf = reverb(buf, 3.4, 0.38)
    write("music_title", master(wrap_loop(buf, L), -18))


def explore_track():
    bpm = 60; beat = 1.0; bar = 4
    prog = [("D", "m"), ("D", "m"), ("Bb", "M"), ("Bb", "M"), ("G", "m"), ("G", "m"), ("A", "sus"), ("A", "7")] * 2
    L = int(len(prog) * bar * SR)
    buf = np.zeros((L + 6 * SR, 2))
    motif = [("A4", 0, 1.5), ("F4", 1.5, 0.5), ("E4", 2, 1), ("D4", 3, 1)]
    motif2 = [("D5", 0, 1), ("C5", 1, 0.5), ("A4", 1.5, 2.5)]
    for i, (r, k) in enumerate(prog):
        tb = i * bar
        notes = chord_notes(r, k, 2)
        place(buf, piano(hz(notes[0]), 3.6, 0.5), tb, 0.6, pan=-0.3)
        place(buf, piano(hz(notes[0] + 12), 3.0, 0.35), tb + 2, 0.4, pan=-0.2)
        for j, m in enumerate(notes):
            place(buf, strings(hz(m + 12), bar * 1.05, 0.22, voices=6, bright=1400, att=1.2), tb, 0.45, pan=-0.5 + j * 0.33)
        if i % 4 in (1, 3):
            mt = motif if (i // 4) % 2 == 0 else motif2
            for (nn, ob, d) in mt:
                tr = 0 if r in ("D", "A") else (-4 if r == "Bb" else -2)
                place(buf, piano(hz(midi(nn) + 12 + tr * 0), d * 0.95, 0.42), tb + ob, 0.45, pan=0.3)
        if i % 8 == 6:
            place(buf, bell(hz(midi("A5")), 0.4), tb + 1, 0.25, pan=0.6)
    drone = np.zeros(L + 6 * SR)
    t = np.arange(len(drone)) / SR
    drone = lp(np.sin(2 * np.pi * hz(midi("D2")) * t) + 0.4 * np.sin(2 * np.pi * hz(midi("A2")) * t), 300) * (0.6 + 0.4 * np.sin(2 * np.pi * t / 16))
    place(buf, drone * 0.06, 0, 1.0)
    buf = reverb(buf, 4.0, 0.42, damp=3500)
    write("music_explore", master(wrap_loop(buf, L), -21))


def tension_track():
    bpm = 104; beat = 60 / bpm; bar = 4 * beat
    nb = 12
    L = int(nb * bar * SR)
    buf = np.zeros((L + 5 * SR, 2))
    for i in range(nb):
        tb = i * bar
        for e in range(8):
            m = midi("D2") + (1 if e % 4 == 3 else 0) + (0 if i % 4 < 2 else (3 if i % 4 == 2 else 1))
            place(buf, cello(hz(m), beat * 0.42, 0.8), tb + e * beat / 2, 0.55, pan=-0.2)
        place(buf, timp(hz(midi("D2")), 0.9), tb, 0.8)
        if i % 2 == 1: place(buf, timp(hz(midi("D2")), 0.6), tb + 2.5 * beat, 0.6)
        if i % 4 == 0:
            for j, m in enumerate(("D4", "Eb4", "Ab4")):
                place(buf, strings(hz(midi(m)), bar * 4, 0.25, voices=6, bright=3000, att=1.5), tb, 0.4, pan=-0.5 + j * 0.5)
        if i % 4 == 2:
            n = int(bar * SR); t = np.arange(n) / SR
            gl = np.sin(2 * np.pi * np.cumsum(hz(midi("A6")) * (1 + 0.06 * t / bar)) / SR) * adsr(n, 0.8, 0.4, 0.6, 0.6) * 0.04
            place(buf, gl, tb, 1.0, pan=0.6)
    buf = reverb(buf, 2.4, 0.3)
    write("music_tension", master(wrap_loop(buf, L), -19))


def ending_track():
    bpm = 70; beat = 60 / bpm; bar = 4 * beat
    prog = [("D", "M", "F#5 E5 D5 A4"), ("A", "M", "C#5 - E5 -"), ("B", "m", "D5 C#5 B4 F#4"), ("G", "M", "G4 - B4 -"),
            ("D", "M", "A4 D5 F#5 A5"), ("E", "m", "G5 F#5 E5 -"), ("A", "M", "E5 - C#5 -"), ("D", "M", "D5 - - -"),
            ("G", "M", "B4 D5 G5 -"), ("A", "M", "A5 - E5 -"), ("D", "M", "F#5 - D5 -"), ("D", "M", "D5 - - -")]
    L = int((len(prog) * bar + 4) * SR)
    buf = np.zeros((L + 4 * SR, 2))
    for i, (r, k, mel) in enumerate(prog):
        tb = i * bar
        notes = chord_notes(r, k, 3)
        for j, m in enumerate(notes):
            place(buf, strings(hz(m), bar * 1.05, 0.3, bright=2400, att=0.6), tb, 0.5, pan=-0.4 + j * 0.4)
            place(buf, choir(hz(m + 12), bar, 0.3, "ah" if i > 3 else "oo"), tb, 0.35, pan=0.4 - j * 0.4)
        place(buf, cello(hz(notes[0] - 12), bar * 0.95, 0.6), tb, 0.5)
        for b, nn in enumerate(mel.split()):
            if nn == "-": continue
            place(buf, piano(hz(midi(nn)), beat * 1.6, 0.6), tb + b * beat, 0.6, pan=0.2)
            for a, m in enumerate(notes):
                place(buf, piano(hz(m), beat * 0.6, 0.28), tb + b * beat + 0.5 * beat + a * 0.04, 0.3, pan=-0.2)
    place(buf, bell(hz(midi("D5")), 0.7, 6), len(prog) * bar, 0.6)
    buf = reverb(buf, 3.8, 0.42)
    write("music_ending", master(buf[:L], -17))


def ambience():
    d = 24.0; n = int(d * SR); t = np.arange(n) / SR
    # wind: slowly modulated filtered noise, stereo, seamless by crossfading ends
    st = np.zeros((n, 2))
    for ch in range(2):
        x = rng.normal(0, 1, n)
        mod = 0.5 + 0.5 * np.sin(2 * np.pi * t / d * 3 + ch) * np.sin(2 * np.pi * t / d * 5 + 1)
        y = lp(x, 500) * (0.4 + 0.6 * mod) + bp(x, 700, 1400) * 0.25 * mod ** 3
        st[:, ch] = y
    fade = int(2 * SR); w = np.linspace(0, 1, fade)[:, None]
    st[:fade] = st[:fade] * w + st[-fade:] * (1 - w); st = st[:-fade]
    write("amb_wind", master(st, -26), kbps=96)
    # fire crackle
    n = int(12 * SR); st = np.zeros((n, 2)); t = np.arange(n) / SR
    roar = lp(rng.normal(0, 1, n), 300) * (0.8 + 0.2 * np.sin(2 * np.pi * 0.3 * t))
    st[:, 0] += roar; st[:, 1] += roar
    for _ in range(420):
        p = rng.integers(0, n - 2000); L = rng.integers(40, 600)
        c = hp(rng.normal(0, 1, L), 1500) * np.exp(-np.arange(L) / (L / 4)) * rng.uniform(0.5, 3)
        st[p:p + L, rng.integers(0, 2)] += c
    write("amb_fire", master(st, -24), kbps=96)


# ================================================================== SFX
def sfx():
    def S(name, x, gain=-14):
        if x.ndim == 1: x = np.stack([x, x], 1)
        write("sfx_" + name, master(reverb(x, 0.9, 0.12, damp=6000), gain), kbps=96)

    def env(n, tau): return np.exp(-np.arange(n) / SR / tau)

    for i in range(2):
        n = int(0.16 * SR); x = rng.normal(0, 1, n)
        S(f"step_grass{i}", hp(bp(x, 900 + 300 * i, 6000), 800) * env(n, 0.04) * (np.random.default_rng(i).random(n) > 0.3), -22)
        n = int(0.18 * SR); tt = np.arange(n) / SR
        S(f"step_wood{i}", (np.sin(2 * np.pi * (180 + 30 * i) * tt) * env(n, 0.04) + bp(x[:n] if len(x) >= n else rng.normal(0, 1, n), 300, 2500) * env(n, 0.015)), -21)
        n = int(0.14 * SR); x = rng.normal(0, 1, n)
        S(f"step_stone{i}", bp(x, 1200 + 400 * i, 7000) * env(n, 0.012) + np.sin(2 * np.pi * 900 * np.arange(n) / SR) * env(n, 0.01) * 0.3, -22)
    # door creak + thump
    n = int(1.1 * SR); t = np.arange(n) / SR
    fr = 520 + 180 * np.sin(2 * np.pi * 1.3 * t) + 60 * rng.normal(0, 1, n).cumsum() / np.sqrt(np.arange(1, n + 1)) * 0.1
    ph = np.cumsum(fr) / SR; creak = (2 * (ph % 1) - 1) * (np.random.default_rng(9).random(n) < 0.6)
    creak = bp(creak, 400, 3000) * adsr(n, 0.05, 0.2, 0.7, 0.3, hold=0.7)
    S("door", creak * 0.5 + np.concatenate([np.zeros(int(0.85 * SR)), timp(90, 0.4)[: n - int(0.85 * SR)]]), -16)
    n = int(0.5 * SR); x = np.zeros(n)
    for k in range(5):
        p = int(k * 0.08 * SR); L = int(0.05 * SR)
        x[p:p + L] += bp(rng.normal(0, 1, L), 2000, 7000) * env(L, 0.008) + np.sin(2 * np.pi * 2300 * np.arange(L) / SR) * env(L, 0.02) * 0.5
    S("locked", x, -18)
    n = int(0.6 * SR); x = np.zeros(n)
    for k, f in enumerate((1800, 2600)):
        p = int(k * 0.18 * SR); L = int(0.3 * SR); tt = np.arange(L) / SR
        x[p:p + L] += (np.sin(2 * np.pi * f * tt) + 0.6 * np.sin(2 * np.pi * f * 2.7 * tt)) * env(L, 0.05) + bp(rng.normal(0, 1, L), 1500, 6000) * env(L, 0.006)
    S("unlock", x, -17)
    n = int(1.6 * SR); t = np.arange(n) / SR; x = rng.normal(0, 1, n)
    grind = bp(x, 200, 1200) * (0.6 + 0.4 * np.sin(2 * np.pi * 9 * t)) * adsr(n, 0.1, 0.2, 0.9, 0.4) + lp(x, 120) * 0.8
    S("gate", grind + np.concatenate([np.zeros(n - int(1.5 * SR)), timp(70, 0.8)[: int(1.5 * SR)]]), -15)
    n = int(0.4 * SR); t = np.arange(n) / SR
    S("pickup", bp(rng.normal(0, 1, n), 1500, 6000) * env(n, 0.05) * 0.4 + (np.sin(2 * np.pi * 1320 * t) * env(n, 0.15) + np.concatenate([np.zeros(int(0.07 * SR)), np.sin(2 * np.pi * 1980 * t[: n - int(0.07 * SR)]) * env(n - int(0.07 * SR), 0.2)])) * 0.35, -17)
    n = int(0.25 * SR)
    S("drop", timp(140, 0.6)[:n] + bp(rng.normal(0, 1, n), 400, 3000) * env(n, 0.02), -18)
    n = int(0.45 * SR); t = np.arange(n) / SR; x = rng.normal(0, 1, n)
    S("push", bp(x, 120, 900) * (0.5 + 0.5 * (np.random.default_rng(2).random(n) > 0.7)) * adsr(n, 0.02, 0.1, 0.8, 0.12), -16)
    n = int(0.35 * SR)
    S("lever", timp(110, 0.7)[:n] + bp(rng.normal(0, 1, n), 1000, 5000) * env(n, 0.01) * 2, -17)
    n = int(0.5 * SR); t = np.arange(n) / SR
    S("plate", bp(rng.normal(0, 1, n), 300, 3000) * env(n, 0.01) * 2 + lp(rng.normal(0, 1, n), 150) * env(n, 0.2) * 3, -18)
    n = int(1.2 * SR); t = np.arange(n) / SR; x = rng.normal(0, 1, n)
    scratch = bp(x, 2000, 8000) * (t < 0.18) * (0.5 + 0.5 * np.sin(2 * np.pi * 40 * t))
    whoosh = bp(x, 300, 2500) * np.where(t > 0.15, np.exp(-(t - 0.15) / 0.3) * np.minimum(1, (t - 0.15) / 0.03), 0)
    S("match", scratch + whoosh * 0.8, -16)
    n = int(1.4 * SR); t = np.arange(n) / SR
    S("ignite", bp(rng.normal(0, 1, n), 150, 1800) * adsr(n, 0.15, 0.3, 0.5, 0.7) * 1.5 + lp(rng.normal(0, 1, n), 100) * adsr(n, 0.2, 0.4, 0.4, 0.6) * 3, -15)
    n = int(0.5 * SR); x = np.zeros(n)
    for k in range(3):
        p = int(k * 0.07 * SR); L = int(0.12 * SR)
        x[p:p + L] += bp(rng.normal(0, 1, L), 300, 2500) * env(L, 0.02) + np.sin(2 * np.pi * (220 + 40 * k) * np.arange(L) / SR) * env(L, 0.03)
    S("shutter", x, -16)
    n = int(0.9 * SR); t = np.arange(n) / SR
    S("mirror", sum(a * np.sin(2 * np.pi * f * t) * env(n, d) for f, a, d in ((2637, 1, 0.4), (3951, 0.6, 0.25), (5274, 0.4, 0.15), (7040, 0.2, 0.08))) * 0.5, -19)
    n = int(1.6 * SR); t = np.arange(n) / SR
    chime = sum(bell(hz(midi(m)), 0.6, 1.6)[:n] for m in ("D6", "A6"))
    S("sensor", chime + np.sin(2 * np.pi * 110 * t) * adsr(n, 0.3, 0.3, 0.6, 0.6) * 0.2, -16)
    n = int(1.4 * SR); t = np.arange(n) / SR; x = rng.normal(0, 1, n)
    f0 = 70 + 25 * np.sin(2 * np.pi * 3 * t)
    voice = 2 * ((np.cumsum(f0) / SR) % 1) - 1
    growl = (bp(voice + x * 0.6, 200, 500) + 0.6 * bp(voice + x * 0.3, 700, 1100)) * (0.6 + 0.4 * np.abs(np.sin(2 * np.pi * 11 * t))) * adsr(n, 0.15, 0.3, 0.8, 0.5)
    S("growl", growl, -16)
    n = int(1.3 * SR); t = np.arange(n) / SR
    scr = 2 * ((np.cumsum(1800 * np.exp(-t * 1.8) + 300) / SR) % 1) - 1
    S("dissolve", bp(scr, 800, 5000) * adsr(n, 0.02, 0.3, 0.5, 0.6) * 0.5 + hp(rng.normal(0, 1, n), 2500) * np.exp(-t / 0.5) * 0.7, -15)
    n = int(0.6 * SR); t = np.arange(n) / SR
    S("hurt", timp(60, 0.9)[:n] + bp(rng.normal(0, 1, n), 400, 1500) * adsr(n, 0.01, 0.1, 0.5, 0.3) * 0.8, -14)
    n = int(1.0 * SR); x = np.zeros(n)
    for p in (0, 0.22):
        L = int(0.3 * SR); tt = np.arange(L) / SR
        x[int(p * SR):int(p * SR) + L] += np.sin(2 * np.pi * (55 + 30 * np.exp(-tt / 0.03)) * tt) * env(L, 0.08) * (1 if p == 0 else 0.7)
    S("heartbeat", lp(x, 200), -14)
    n = int(2.4 * SR); buf = np.zeros(n)
    for k, m in enumerate(("D5", "F#5", "A5", "D6")):
        s = int(k * 0.14 * SR); b = bell(hz(midi(m)), 0.5, 2.0)[: n - s]; buf[s:s + len(b)] += b
    S("rescue", buf, -14)
    n = int(3.0 * SR); t = np.arange(n) / SR
    S("death", timp(45, 1.0)[:n] if len(timp(45)) >= n else np.concatenate([timp(45, 1.0), np.zeros(n - len(timp(45)))]) +
      choir(hz(midi("D3")), 2.0, 0.6)[:n] * 0.6, -13)
    n = int(1.6 * SR); buf = np.zeros(n)
    for k, m in enumerate(("A5", "D6", "F6", "A6", "D7")):
        s = int(k * 0.09 * SR); b = musicbox(hz(midi(m)), 0.8)[: n - s]; buf[s:s + len(b)] += b
    S("secret", buf, -14)
    n = int(0.9 * SR); x = np.zeros(n)
    for k in range(6):
        s = int(k * 0.12 * SR); L = int(0.1 * SR); tt = np.arange(L) / SR
        f = 400 + 200 * k + rng.uniform(-50, 50)
        x[s:s + L] += np.sin(2 * np.pi * f * (1 + 2 * tt) * tt) * env(L, 0.03)
    S("refill", bp(x, 200, 3000), -17)
    n = int(0.08 * SR); t = np.arange(n) / SR
    S("ui", np.sin(2 * np.pi * 1500 * t) * env(n, 0.02) + bp(rng.normal(0, 1, n), 2000, 8000) * env(n, 0.004), -22)
    n = int(0.6 * SR); t = np.arange(n) / SR
    S("hollow_near", lp(rng.normal(0, 1, n), 300) * adsr(n, 0.2, 0.1, 0.8, 0.3) + bp(rng.normal(0, 1, n), 2000, 4000) * 0.05 * np.sin(2 * np.pi * 7 * t) ** 2, -20)
    n = int(1.5 * SR)
    S("page", bp(rng.normal(0, 1, n), 1500, 7000) * (adsr(n, 0.05, 0.1, 0.4, 0.3, hold=0.4) * (0.5 + 0.5 * np.sin(2 * np.pi * 14 * np.arange(n) / SR))), -21)
    n = int(0.12 * SR); t = np.arange(n) / SR
    for nm, f in (("blip_hi", 880), ("blip_lo", 330)):
        S(nm, np.sign(np.sin(2 * np.pi * f * t)) * env(n, 0.05) * 0.4, -20)


if __name__ == "__main__":
    import sys
    which = sys.argv[1:] or ["sfx", "amb", "title", "explore", "tension", "ending"]
    if "sfx" in which: sfx()
    if "amb" in which: ambience()
    if "title" in which: title_track()
    if "explore" in which: explore_track()
    if "tension" in which: tension_track()
    if "ending" in which: ending_track()
