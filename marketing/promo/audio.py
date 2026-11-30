"""Original score + sound design for the Chardikala Fitness promo v2 (58 s, 120 BPM, A minor, bhangra feel:
dhol chaal in triplets, tumbi-style plucked riff, claps). Everything is synthesised here, so there are no
licensing questions. Writes promo.wav. If coach_audio.wav exists it is mixed in during the Train scene."""
import os
import numpy as np
from scipy import signal
from scipy.io import wavfile

SR = 44100
SH = 4.0                     # everything after the features moved 4 s later than v1
DUR = 54.0 + SH
N = int(SR * DUR)
rng = np.random.default_rng(3)
L = np.zeros(N); Rt = np.zeros(N); SL = np.zeros(N); SRr = np.zeros(N)
ML = np.zeros(N); MR = np.zeros(N); KICKS = []

def mhz(m): return 440.0 * 2 ** ((m - 69) / 12)
def tt(n): return np.arange(n) / SR
def S(t): return int(round(t * SR))

def add(x, t, gain=1.0, pan=0.0, send=0.0, bus="main"):
    i = S(t)
    if i >= N or i < 0: return
    x = x[..., : N - i]
    if x.ndim == 1:
        l = x * gain * np.sqrt(0.5 * (1 - pan)); r = x * gain * np.sqrt(0.5 * (1 + pan))
    else:
        l = x[0] * gain; r = x[1] * gain
    (ML if bus == "music" else L)[i:i + len(l)] += l
    (MR if bus == "music" else Rt)[i:i + len(r)] += r
    if send: SL[i:i + len(l)] += l * send; SRr[i:i + len(r)] += r * send

def lp(x, f, o=2): return signal.sosfilt(signal.butter(o, min(f, SR / 2.2), "low", fs=SR, output="sos"), x)
def hp(x, f, o=2): return signal.sosfilt(signal.butter(o, f, "high", fs=SR, output="sos"), x)
def bp(x, lo, hi, o=2): return signal.sosfilt(signal.butter(o, [lo, hi], "band", fs=SR, output="sos"), x)
def sweep_filter(x, f0, f1, q=0.6, curve=1.5):
    out = np.zeros_like(x); B = 256; zi = None; nb = (len(x) + B - 1) // B
    for b in range(nb):
        f = f0 * (f1 / f0) ** ((b / max(1, nb - 1)) ** curve)
        sos = signal.butter(2, [f / (1 + q), min(f * (1 + q), SR / 2.3)], "band", fs=SR, output="sos")
        if zi is None: zi = np.zeros((sos.shape[0], 2))
        out[b * B:(b + 1) * B], zi = signal.sosfilt(sos, x[b * B:(b + 1) * B], zi=zi)
    return out
def saw(f, n, ph=0.0): return 2 * ((tt(n) * f + ph) % 1.0) - 1

# ---------- instruments ----------
def kick(g=1.0):
    n = S(0.4); t = tt(n); f = 48 + 100 * np.exp(-t * 40)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 8) + 0.3 * np.exp(-t * 300) * rng.standard_normal(n)
    return np.tanh(x * 1.5) * g
def dagga(g=1.0):   # dhol bass side: deep, boomy, slight pitch drop, skin noise
    n = S(0.6); t = tt(n); f = 70 + 45 * np.exp(-t * 18)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 5.5)
    x += 0.25 * lp(rng.standard_normal(n), 900) * np.exp(-t * 25)
    return np.tanh(x * 1.8) * g
def tilli(g=1.0):   # dhol treble side: sharp cane crack with a ringing skin
    n = S(0.18); t = tt(n)
    x = bp(rng.standard_normal(n), 1800, 7000) * np.exp(-t * 55)
    x += 0.6 * np.sin(2 * np.pi * 520 * t) * np.exp(-t * 35) + 0.3 * np.sin(2 * np.pi * 870 * t) * np.exp(-t * 45)
    return x * g
def clap():
    n = S(0.3); x = np.zeros(n)
    for k, off in enumerate([0, 0.012, 0.024]):
        i = S(off); x[i:] += rng.standard_normal(n - i) * np.exp(-tt(n - i) * (60 if k < 2 else 15))
    return bp(x, 900, 3500) * 1.5
def hat(open_=False):
    n = S(0.25 if open_ else 0.05); return hp(rng.standard_normal(n), 7500) * np.exp(-tt(n) * (12 if open_ else 80))
def boom(length=2.5, big=1.0):
    n = S(length); t = tt(n); f = 30 + 70 * np.exp(-t * 6)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 1.6) * 1.3 + lp(rng.standard_normal(n), 5000) * np.exp(-t * 2.4) * 0.4 + np.exp(-t * 60) * rng.standard_normal(n) * 0.5
    return np.tanh(x * 1.2) * big
def chime(base=81):
    n = S(3.0); t = tt(n); x = np.zeros(n)
    for m, a in [(base, 1), (base + 7, 0.6), (base + 12, 0.45), (base + 19, 0.25)]:
        f = mhz(m); x += a * (np.sin(2 * np.pi * f * t) + 0.3 * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-t * 4)) * np.exp(-t * 1.2)
    return x * 0.22
def riser(length, f0=300, f1=7000):
    n = S(length); t = tt(n)
    return (sweep_filter(rng.standard_normal(n), f0, f1) * 0.9 + np.sin(2 * np.pi * np.cumsum(120 * (16 ** (t / length))) / SR) * 0.22) * (t / length) ** 2.2
def whoosh(length=0.55, f0=400, f1=4000):
    n = S(length); t = tt(n); x = sweep_filter(rng.standard_normal(n), f0, f1, 0.6, 1.0) * np.sin(np.pi * t / length) ** 2
    return np.vstack([x * np.linspace(1, .25, n), x * np.linspace(.25, 1, n)]) * 0.9
def rev_cymbal(length=1.0):
    n = S(length); return (hp(rng.standard_normal(n), 3000) * np.exp(-tt(n) * 3))[::-1] * 0.6
def pop(f=900):
    n = S(0.12); t = tt(n); fr = f * (1 + 0.6 * (1 - np.exp(-t * 60)))
    return np.sin(2 * np.pi * np.cumsum(fr) / SR) * np.exp(-t * 38) * 0.6
def tick(f=2400):
    n = S(0.03); t = tt(n); return np.sin(2 * np.pi * f * t) * np.exp(-t * 200) * 0.5
def heartbeat():
    n = S(0.5); t = tt(n); one = np.sin(2 * np.pi * 52 * t) * np.exp(-t * 18); x = one.copy(); i = S(0.17); x[i:] += 0.7 * one[: n - i]
    return np.tanh(x * 1.5)

_tumbi = {}
def tumbi(m, length=0.5):
    """Karplus-Strong plucked string, bright and twangy like a tumbi."""
    key = (m, length)
    if key in _tumbi: return _tumbi[key]
    n = S(length); f = mhz(m); p = int(SR / f)
    buf = rng.uniform(-1, 1, p); out = np.zeros(n)
    for i in range(n):
        out[i] = buf[i % p]
        buf[i % p] = 0.5 * (buf[i % p] + buf[(i + 1) % p]) * 0.996
    out = hp(out, 300) * np.exp(-tt(n) * 3)
    out = out + 0.4 * np.tanh(out * 3)          # metallic edge
    _tumbi[key] = out / (np.max(np.abs(out)) + 1e-9) * 0.5
    return _tumbi[key]

def pad_chord(notes, length, cutoff=1800):
    n = S(length); x = np.zeros(n); xr = np.zeros(n)
    for m in notes:
        for d, ph in [(-0.12, 0.1), (0.0, 0.5), (0.11, 0.8)]:
            f = mhz(m + d); x += saw(f, n, ph); xr += saw(f * 1.002, n, ph + 0.33)
    a = np.minimum(1, tt(n) / 0.25) * np.minimum(1, (length - tt(n)) / 0.2)
    return np.vstack([lp(x, cutoff) * a, lp(xr, cutoff) * a]) * 0.04
def bass_note(m, length, cutoff=700):
    n = S(length); t = tt(n); x = 0.6 * saw(mhz(m), n) + 0.7 * np.sin(2 * np.pi * mhz(m) * t)
    return lp(x, cutoff, 3) * np.minimum(1, t / 0.005) * np.minimum(1, (length - t) / 0.02) * 0.7

CH = {"Am": [57, 60, 64], "F": [53, 57, 60], "C": [55, 60, 64], "G": [55, 59, 62]}
ROOT = {"Am": 45, "F": 41, "C": 48, "G": 43}
PROG = ["Am", "F", "C", "G"]
def chord_at(t): return PROG[int(t // 2) % 4]
TRIP = 0.5 / 3

def dhol(a, b, full=True, g=1.0):
    """Bhangra chaal: triplet feel, dagga on 1 and 3, tilli cracks, ghost notes."""
    for k, s in enumerate(np.arange(a, b - 1e-6, 0.5)):
        beat = k % 4
        if beat in (0, 2):
            add(dagga(0.9 * g), s, 1.0, send=0.15); add(tilli(0.5 * g), s, 1.0, pan=0.15)
        else:
            add(tilli(0.85 * g), s, 1.0, pan=0.15, send=0.1)
            if full: add(dagga(0.45 * g), s + TRIP, 1.0)
        add(tilli(0.55 * g), s + 2 * TRIP, 1.0, pan=0.2)
        if full and beat == 3: add(tilli(0.35 * g), s + TRIP, 1.0, pan=0.2)

RIFF = [69, None, 72, 69, None, 76, 74, None, 72, 69, 67, 69]   # triplet eighths per bar
def tumbi_riff(a, b, g=0.32):
    for bar in np.arange(a, b - 1e-6, 2.0):
        shift = {"Am": 0, "F": -4, "C": 3, "G": -2}[chord_at(bar)]
        for k, m in enumerate(RIFF):
            if m is None: continue
            s = bar + k * (2.0 / 12)
            add(tumbi(m + (0 if shift == 0 else (shift if k % 3 == 0 else 0))), s, g, pan=0.35 * np.sin(k), send=0.3, bus="music")

def groove(a, b, claps=True, riff=True, kickon=True, pad=True, bass=True):
    dhol(a, b)
    for s in np.arange(a, b - 1e-6, 1.0):
        if kickon: add(kick(0.9), s, 0.8); KICKS.append(s)
    if claps:
        for s in np.arange(a + 0.5, b - 1e-6, 1.0): add(clap(), s, 0.42, send=0.35)
    for s in np.arange(a + 0.25, b - 1e-6, 0.5): add(hat(True), s, 0.08, pan=-0.3)
    for bar in np.arange(a, b - 1e-6, 2.0):
        ch = chord_at(bar)
        if pad: add(pad_chord(CH[ch], 2.05, 2200), bar, 1.0, send=0.5, bus="music")
        if bass:
            for k, s in enumerate(np.arange(bar, bar + 2 - 1e-6, 0.5)):
                add(bass_note(ROOT[ch] + (12 if k % 4 == 3 else 0), 0.42, 800), s, 0.6, bus="music")
    if riff: tumbi_riff(a, b)

# ---------- arrangement ----------
# 0-6 cold open: drone, heartbeat, a lone tumbi note per line
n = S(10.5); t = tt(n)
add(lp(saw(55, n) + saw(55.3, n, .4) + 0.5 * saw(82.4, n, .2), 220) * 0.1 * np.minimum(1, t / 1.5) * np.minimum(1, (10.5 - t) / 0.4), 0, send=0.3)
for b in np.arange(0.0, 5.0, 1.0): add(heartbeat(), b, 0.8)
for s, m in [(0.35, 69), (2.0, 72), (3.55, 76)]:
    add(tumbi(m, 1.0), s, 0.5, send=0.6); add(tumbi(m - 12, 1.0), s + 0.02, 0.3, send=0.5)
add(riser(1.2, 300, 5000), 4.8, 0.45, send=0.3); add(rev_cymbal(1.0), 5.0, 0.6)

HITS = [(6, .8), (10, 1.0), (14, 1.0), (34 + SH, .9), (40 + SH, .55), (46 + SH, 1.0), (50 + SH, 1.0)]
for h, big in HITS: add(boom(3.0 if h in (10, 50 + SH) else 2.0, big), h, 0.85, send=0.5)
add(chime(81), 10.05, 1.0, send=0.8); add(chime(76), 50.05 + SH, 1.1, send=0.9)

# 6-10 "your turn": warm pad, slow tumbi melody, soft dhol taps
for bar in (6, 8): add(pad_chord(CH[chord_at(bar)], 2.05, 1300), bar, 1.0, send=0.6, bus="music")
for k, (s, m) in enumerate([(6.0, 76), (6.5, 74), (7.0, 72), (7.5, 69), (8.0, 72), (8.5, 74), (9.0, 76), (9.25, 79)]):
    add(tumbi(m, 0.8), s, 0.4, pan=0.2, send=0.5, bus="music")
for s in np.arange(6, 10, 1.0): add(dagga(0.5), s, 1.0)
add(riser(1.5, 200, 8000), 8.5, 0.5, send=0.3); add(rev_cymbal(1.0), 9.0, 0.7)

# 10-14 logo + classic dhol build that speeds up into the drop
for bar in (10, 12): add(pad_chord(CH[chord_at(bar)], 2.05, 1600), bar, 1.1, send=0.6, bus="music")
s = 11.0
while s < 13.85:
    p = (s - 11) / 2.85
    add(tilli(0.4 + 0.5 * p), s, 1.0, pan=0.2, send=0.2)
    if int(round((s - 11) / 0.125)) % 2 == 0: add(dagga(0.4 + 0.5 * p), s, 1.0)
    s += 0.25 if p < 0.35 else (TRIP if p < 0.7 else 0.0625)
add(riser(2.0, 300, 9000), 11.85, 0.55, send=0.3); add(whoosh(0.5), 13.5, 0.55)

# 14-38 main bhangra groove (hero + features)
groove(14, 38)
# 38-40.5 breath, then a hit on every beat word
add(pad_chord(CH["C"], 2.6, 3000), 38, 1.3, send=0.7, bus="music"); add(dagga(1.0), 39.0, 1.0); add(clap(), 40.0, 0.5, send=0.5)
add(riser(0.5, 500, 6000), 40.0, 0.4)
for k, s in enumerate(np.arange(40.5, 44 - 1e-6, 0.5)):
    add(dagga(1.0), s, 1.0); add(tilli(0.9), s, 1.0); add(clap(), s, 0.4, send=0.4); KICKS.append(s)
    add(tumbi([69, 72, 76, 79, 81, 84, 88][k], 0.5), s, 0.45, send=0.4, bus="music")
add(pad_chord(CH["G"], 3.5, 2600), 40.5, 1.0, send=0.5, bus="music")
add(riser(1.0, 400, 9000), 43.0, 0.5, send=0.3)
# 44-50 offer: lighter groove, ticks on each list item
groove(44, 50, claps=False, kickon=False)
for i in range(5): add(pop(1100), 45.3 + i * 0.22, 0.35, pan=-0.3); add(pop(1400), 46.5 + i * 0.25, 0.35, pan=0.3)
add(riser(1.5, 300, 9000), 48.5, 0.5, send=0.3); add(rev_cymbal(1.0), 49.0, 0.6); add(whoosh(0.6, 300, 3500), 49.5, 0.5)
# 50-54 call to action: everything in
groove(50, 54); add(pop(800), 51.0, 0.4)
# 54-58 end card: held chord, last tumbi flourish
add(pad_chord([45, 57, 60, 64, 69], 4.0, 2200), 54, 1.3, send=0.9, bus="music"); add(bass_note(33, 3.0, 300), 54, 0.6, bus="music")
for k, m in enumerate([81, 79, 76, 72, 69]): add(tumbi(m, 1.2), 54.1 + k * TRIP, 0.4, send=0.7, bus="music")

# UI sound design synced to picture
for s in (16.0, 16.45, 16.9): add(pop(900), s, 0.45, pan=0.3)
add(chime(93) * 0.5, 17.4, 0.5, send=0.5)
FEAT = [20, 24, 26, 28, 30, 32, 34, 36]
for i, a in enumerate(FEAT):
    if i: add(whoosh(0.5), a - 0.2, 0.5)
    add(pop(1000 + 70 * i), a + (1.0 if i == 0 else 0.4), 0.45, pan=0.3)
add(whoosh(0.6, 300, 3000), 19.6, 0.5); add(whoosh(0.5, 500, 5000), 20.35, 0.45)   # video card flies in
for k in range(4): add(tick(3200), 28.65 + k * 0.15, 0.25)                         # meal scanner tags
add(chime(88) * 0.5, 29.5, 0.45, send=0.5)                                          # calories land
add(chime(88) * 0.6, 33.25, 0.6, send=0.5)                                          # score hits 100
for k in range(30): add(tick(3000 + rng.integers(-400, 400)), 34.3 + k * 0.037, 0.12)
add(whoosh(0.7, 200, 2500), 37.5, 0.6)

# ---------- mix ----------
shape = 1 - 0.55 * np.exp(-tt(S(0.4)) * 9); duck = np.ones(N)
for s in KICKS:
    i = S(s); m = min(len(shape), N - i); duck[i:i + m] = np.minimum(duck[i:i + m], shape[:m])
# leave room for the coach's voice during the Train video (20.5-24 s)
tv = np.arange(N) / SR
voice_dip = 1 - 0.45 * np.clip((tv - 20.4) / 0.3, 0, 1) * np.clip((24.0 - tv) / 0.3, 0, 1)
L += ML * duck * voice_dip; Rt += MR * duck * voice_dip
SL += ML * duck * 0.3; SRr += MR * duck * 0.3
if os.path.exists("coach_audio.wav"):
    sr2, ca = wavfile.read("coach_audio.wav"); ca = ca.astype(float) / 32768
    if ca.ndim > 1: ca = ca.mean(axis=1)
    ca = ca[: S(3.4)] * np.minimum(1, np.arange(min(len(ca), S(3.4))) / (0.05 * SR))
    add(ca, 20.55, 1.3)

def ir(seed, secs=2.6):
    r = np.random.default_rng(seed); n = S(secs); return lp(r.standard_normal(n) * np.exp(-tt(n) * 2.8), 6000) * 0.035
L += signal.fftconvolve(SL, ir(11))[:N]; Rt += signal.fftconvolve(SRr, ir(12))[:N]
mix = np.vstack([hp(L, 25), hp(Rt, 25)])
mix = mix / (np.max(np.abs(mix)) + 1e-9) * 1.6
mix = np.tanh(mix) / np.tanh(1.6)
fade = np.ones(N); fn = S(1.2); fade[-fn:] = np.linspace(1, 0, fn) ** 2; mix *= fade
mix *= 10 ** (-1.0 / 20) / np.max(np.abs(mix))
wavfile.write("promo.wav", SR, (mix.T * 32767).astype(np.int16))
print("ok", mix.shape[1] / SR)
