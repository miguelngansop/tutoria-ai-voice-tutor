"""Hero background: a printed page coming alive.

The concept is the product thesis, not a stock "AI" trope: lines of printed text
sit at rest on the app's own paper white; a slow wave crosses them, and where it
passes the letters lift off the line, drift as particles tinted the brand green,
then settle back into text. The book becomes something that answers, and returns
to being a book.

Everything is periodic over the 5s loop, so the last frame flows into the first.

Palette is read from the app, not invented:
  canvas #f7f7f4 · ink #1a1a1a · brand #1e3a2f · emerald #16a34a · line #eceae5
"""
import numpy as np
from PIL import Image, ImageFilter
import subprocess, sys, math

W, H = 1920, 1080
FPS, DUR = 30, 5.0
N = int(FPS * DUR)                     # 150 frames, exactly one loop

CANVAS  = np.array([0xf7, 0xf7, 0xf4], np.float32)
TEXT    = np.array([0xc7, 0xc4, 0xba], np.float32)   # resting type: present, never competing with the headline
BRAND   = np.array([0x1e, 0x3a, 0x2f], np.float32)   # forest green
EMERALD = np.array([0x16, 0xa3, 0x4a], np.float32)

rng = np.random.default_rng(7)

# ---- Lay out a page of text -------------------------------------------------
# Particles are letter-sized marks packed into words, words into justified lines.
LINE_H, GLYPH, GAP = 30.0, 5.2, 13.0
MARGIN_X, MARGIN_Y = 90.0, 70.0

hx, hy, line_ix = [], [], []
y = MARGIN_Y
row = 0
while y < H - MARGIN_Y:
    x = MARGIN_X
    # A ragged right edge reads as real text; a flush block reads as a bar chart.
    line_end = W - MARGIN_X - rng.uniform(0, 260)
    while x < line_end:
        word = rng.integers(3, 11)      # letters per word
        if x + word * GLYPH > line_end:
            break
        for _ in range(int(word)):
            hx.append(x); hy.append(y); line_ix.append(row)
            x += GLYPH
        x += GAP
    y += LINE_H
    row += 1

hx = np.array(hx, np.float32); hy = np.array(hy, np.float32)
line_ix = np.array(line_ix, np.float32)
P = hx.size
print(f"{P} particles · {row} lines · {N} frames", file=sys.stderr)

# Per-particle character so the swarm never moves as one body.
phase = rng.uniform(0, 2 * np.pi, P).astype(np.float32)
lift  = rng.uniform(0.6, 1.0, P).astype(np.float32)
swirl = rng.uniform(-1, 1, P).astype(np.float32)
# Only a minority of letters ever leave the line. When every glyph lifts, the page
# reads as an explosion; when a few do, it reads as a page being understood.
liftable = (rng.random(P) < 0.3).astype(np.float32)

MW, MH = 4, 7          # a letter-sized mark
def marks(acc, xs, ys, wts):
    """Draw each particle as a small rectangle — a letter, not a point. A splatted
    point loses almost all its alpha to the blur, which is what made the brand
    colour invisible in the first pass."""
    xi = xs.astype(np.int32); yi = ys.astype(np.int32)
    ok = (xi >= 0) & (xi < W - MW) & (yi >= 0) & (yi < H - MH) & (wts > 0.01)
    for x, y, w in zip(xi[ok], yi[ok], wts[ok]):
        acc[y:y + MH, x:x + MW] += w

frames = []
for i in range(N):
    t = i / N                                    # 0..1, one full loop

    # A wave sweeping left→right, wrapping seamlessly. Each line is nudged
    # slightly out of phase so the page reads as text being *scanned*, not as a
    # curtain being pulled.
    head = (t * (W + 900.0)) - 450.0
    dist = hx - (head - line_ix * 7.0)
    exc = np.exp(-(dist / 130.0) ** 2).astype(np.float32)   # a ribbon, not a curtain

    # Displacement: rise, drift right, and curl. Amplitude follows excitation, so
    # a particle is exactly home when the wave is far away — that is what makes
    # the loop invisible.
    a = exc * lift * liftable
    ang = phase + t * 2 * np.pi
    px = hx + a * (11.0 * np.cos(ang) + 13.0 * swirl)
    py = hy - a * (14.0 + 7.0 * np.sin(ang * 1.3))

    ink   = np.zeros((H, W), np.float32)   # resting type
    glow  = np.zeros((H, W), np.float32)   # excited, brand-tinted

    marks(ink,  px, py, (1.0 - exc * liftable) * 0.62)
    marks(glow, px, py, exc * liftable * 0.85)

    ink_b  = np.asarray(Image.fromarray((np.clip(ink, 0, 1) * 255).astype(np.uint8))
                        .filter(ImageFilter.GaussianBlur(1.0)), np.float32) / 255.0
    glow_b = np.asarray(Image.fromarray((np.clip(glow, 0, 1) * 255).astype(np.uint8))
                        .filter(ImageFilter.GaussianBlur(1.8)), np.float32) / 255.0

    out = np.empty((H, W, 3), np.float32)
    out[:] = CANVAS
    # Resting type darkens the paper; excited marks add brand colour and light.
    out = out * (1 - ink_b[..., None] * 0.80) + TEXT * (ink_b[..., None] * 0.80)
    mix = 0.5 + 0.5 * math.sin(t * 2 * math.pi)          # brand ↔ emerald, periodic
    tint = BRAND * (1 - mix) + EMERALD * mix
    out = out * (1 - glow_b[..., None] * 0.75) + tint * (glow_b[..., None] * 0.75)

    frames.append(np.clip(out, 0, 255).astype(np.uint8).tobytes())
    if i % 25 == 0:
        print(f"  frame {i}/{N}", file=sys.stderr)

# ---- Encode -----------------------------------------------------------------
def encode(path, extra):
    p = subprocess.Popen(
        ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
         "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", *extra, path],
        stdin=subprocess.PIPE)
    for f in frames:
        p.stdin.write(f)
    p.stdin.close(); p.wait()
    return p.returncode

out_dir = sys.argv[1]
encode(f"{out_dir}/hero.mp4",
       ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "26",
        "-movflags", "+faststart", "-an"])
encode(f"{out_dir}/hero.webm",
       ["-c:v", "libvpx-vp9", "-pix_fmt", "yuv420p", "-crf", "38", "-b:v", "0", "-an"])
print("done", file=sys.stderr)
