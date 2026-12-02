"""Grim Oak sprite atlas: original top-down 3/4 art painted procedurally (64px cells, 3x supersampled)."""
import json, math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageChops

S = 3                     # supersample
T = 64                    # tile size
OUT = "/home/claude/grimoak/web/art"
R = random.Random(7)
NR = np.random.default_rng(7)
SPR = {}                  # name -> Image (final size)


def canvas(w=T, h=T):
    im = Image.new("RGBA", (w * S, h * S), (0, 0, 0, 0))
    return im, ImageDraw.Draw(im)


def fin(im, name, outline=None, w=None, h=None, blur=0.0):
    if outline:
        a = im.split()[3]
        grown = a.filter(ImageFilter.MaxFilter(2 * S + 1 if S % 2 else 2 * S + 1))
        ol = Image.new("RGBA", im.size, outline + (0,))
        ol.putalpha(grown)
        ol.alpha_composite(im)
        im = ol
    if blur: im = im.filter(ImageFilter.GaussianBlur(blur))
    W, H = im.size
    out = im.resize((W // S, H // S), Image.LANCZOS)
    SPR[name] = out
    return out


def P(*a):  # scale coords
    return [v * S for v in a]


def noise_tex(w, h, base, var, scale=1.0, seed=0):
    rng = np.random.default_rng(seed)
    n = rng.normal(0, 1, (h, w))
    from scipy.ndimage import gaussian_filter
    n = gaussian_filter(n, scale) * (3 if scale > 1 else 1)
    n = n / (np.abs(n).max() + 1e-6)
    arr = np.clip(np.array(base, float)[None, None, :] + n[..., None] * np.array(var, float)[None, None, :], 0, 255)
    return Image.fromarray(np.dstack([arr, np.full((h, w), 255)]).astype(np.uint8), "RGBA")


def shade(c, k):
    return tuple(int(max(0, min(255, v * k))) for v in c[:3]) + ((c[3],) if len(c) == 4 else ())


def ell(d, cx, cy, rx, ry, fill, outline=None, width=1):
    d.ellipse(P(cx - rx, cy - ry, cx + rx, cy + ry), fill=fill, outline=outline, width=width * S if outline else 0)


def rect(d, x0, y0, x1, y1, fill, r=0, outline=None, width=1):
    if x1 <= x0 or y1 <= y0: return
    r = min(r, (x1 - x0) / 2, (y1 - y0) / 2)
    if r:
        d.rounded_rectangle(P(x0, y0, x1, y1), r * S, fill=fill, outline=outline, width=width * S if outline else 0)
    else:
        d.rectangle(P(x0, y0, x1, y1), fill=fill, outline=outline, width=width * S if outline else 0)


def poly(d, pts, fill, outline=None, width=1):
    d.polygon([(x * S, y * S) for x, y in pts], fill=fill, outline=outline, width=width * S if outline else 0)


def line(d, pts, fill, width=1):
    d.line([(x * S, y * S) for x, y in pts], fill=fill, width=int(width * S), joint="curve")


def gradient_v(w, h, c0, c1):
    t = np.linspace(0, 1, h)[:, None, None]
    a = np.array(c0, float); b = np.array(c1, float)
    arr = a + (b - a) * t
    arr = np.repeat(arr, w, axis=1)
    if arr.shape[2] == 3: arr = np.dstack([arr, np.full((h, w), 255)])
    return Image.fromarray(arr.astype(np.uint8), "RGBA")


def tex_mask(tex, mask):
    t = tex.copy(); t.putalpha(ImageChops.multiply(t.split()[3], mask)); return t


# ===================================================================== FLOORS
def floors():
    from scipy.ndimage import gaussian_filter
    W = T * S
    for v in range(3):  # grass
        im = noise_tex(W, W, (52, 74, 46), (14, 18, 10), 2.0, seed=10 + v)
        d = ImageDraw.Draw(im)
        for _ in range(170):
            x, y = R.uniform(0, W), R.uniform(0, W)
            c = R.choice([(70, 98, 58), (44, 64, 40), (84, 110, 64), (60, 86, 50)])
            l = R.uniform(4, 10) * S
            d.line([(x, y), (x + R.uniform(-3, 3) * S, y - l)], fill=c, width=S)
        if v == 2:
            for _ in range(4):
                x, y = R.uniform(8, 56), R.uniform(8, 56)
                ell(d, x, y, 1.6, 1.6, (200, 190, 150))
        fin(im, f"grass{v}")
    for v in range(2):  # dirt
        im = noise_tex(W, W, (86, 68, 50), (16, 12, 10), 1.5, seed=20 + v)
        d = ImageDraw.Draw(im)
        for _ in range(26):
            x, y = R.uniform(2, 62), R.uniform(2, 62); r = R.uniform(0.8, 2.4)
            ell(d, x, y, r, r * 0.8, (110, 96, 80)); ell(d, x - 0.4, y - 0.4, r * 0.5, r * 0.4, (130, 118, 100))
        fin(im, f"dirt{v}")
    for v in range(3):  # cobble
        im = Image.new("RGBA", (W, W), (40, 38, 42, 255)); d = ImageDraw.Draw(im)
        rows = 4
        for r in range(rows):
            off = (r % 2) * 8
            y0 = r * 16
            x = -off
            while x < 64:
                w = R.uniform(13, 19)
                c = R.choice([(92, 90, 96), (84, 82, 88), (100, 96, 98), (78, 78, 86)])
                rect(d, x + 1, y0 + 1, x + w - 1, y0 + 15, c, r=4)
                rect(d, x + 2, y0 + 2, x + w - 3, y0 + 6, shade(c, 1.15), r=3)
                x += w
        fin(im, f"cobble{v}")
    for v in range(2):  # wood planks
        base = [(98, 66, 42), (90, 60, 38), (104, 72, 46), (84, 56, 36)]
        im = Image.new("RGBA", (W, W), (30, 20, 14, 255)); d = ImageDraw.Draw(im)
        for r in range(4):
            c = base[(r + v) % 4]
            rect(d, 0, r * 16 + 0.6, 64, r * 16 + 15.4, c)
            for k in range(6):
                y = r * 16 + R.uniform(3, 13)
                line(d, [(0, y), (64, y + R.uniform(-1, 1))], shade(c, R.uniform(0.85, 1.12)), 0.6)
            jx = R.uniform(10, 54)
            line(d, [(jx, r * 16), (jx, r * 16 + 16)], (34, 22, 14), 1)
            ell(d, jx + 2, r * 16 + 8, 0.6, 0.6, (40, 28, 18))
        fin(im, f"wood{v}")
    for v in range(2):  # flagstone
        im = Image.new("RGBA", (W, W), (34, 34, 40, 255)); d = ImageDraw.Draw(im)
        slabs = [(0, 0, 30, 26), (31, 0, 63, 20), (0, 27, 22, 63), (23, 27, 63, 44), (31, 21, 63, 26), (23, 45, 63, 63)]
        for (x0, y0, x1, y1) in slabs:
            c = R.choice([(76, 76, 84), (70, 70, 78), (82, 80, 86)])
            rect(d, x0 + 1, y0 + 1, x1 - 1, y1 - 1, c, r=2)
            line(d, [(x0 + 2, y0 + 2), (x1 - 2, y0 + 2)], shade(c, 1.18), 1)
        im = Image.alpha_composite(im, tex_mask(noise_tex(W, W, (0, 0, 0), (40, 40, 40), 1.2, seed=40 + v), Image.new("L", (W, W), 40)))
        fin(im, f"flag{v}")
    im = noise_tex(W, W, (110, 28, 32), (14, 4, 4), 0.8, seed=50); d = ImageDraw.Draw(im)
    for y in range(0, 64, 4): line(d, [(0, y), (64, y)], (96, 22, 26), 0.5)
    fin(im, "carpet0")
    im = Image.new("RGBA", (W, W), (20, 34, 48, 255)); d = ImageDraw.Draw(im)  # bridge (planks across)
    for i in range(8):
        c = R.choice([(96, 72, 48), (88, 64, 42), (102, 76, 50)])
        rect(d, i * 8 + 0.5, 2, i * 8 + 7.5, 62, c, r=1)
        line(d, [(i * 8 + 2, 4), (i * 8 + 2, 60)], shade(c, 1.15), 0.6)
    rect(d, 0, 0, 64, 3, (60, 42, 28)); rect(d, 0, 61, 64, 64, (60, 42, 28))
    fin(im, "bridge0")
    for f in range(2):  # water
        im = noise_tex(W, W, (24, 44, 62), (6, 10, 14), 2.5, seed=60 + f); d = ImageDraw.Draw(im)
        for k in range(7):
            y = (k * 10 + f * 5) % 64; x = R.uniform(0, 50)
            line(d, [(x, y), (x + 10, y + 0.5), (x + 16, y)], (70, 110, 140, 160), 0.8)
        fin(im, f"water{f}")


# ===================================================================== WALLS
WALL_STYLES = {
    'stone_wall': dict(top=(70, 70, 80), face=(88, 86, 96), mortar=(42, 40, 48), kind='stone'),
    'brick_wall': dict(top=(76, 54, 48), face=(118, 62, 50), mortar=(56, 40, 36), kind='brick'),
    'wood_wall': dict(top=(66, 46, 32), face=(96, 66, 42), mortar=(40, 28, 20), kind='wood'),
    'hosp_wall': dict(top=(112, 118, 112), face=(150, 172, 156), mortar=(104, 116, 108), kind='tile'),
}


def wall_face(d, st, x0=0, y0=20, x1=64, y1=64):
    k = st['kind']
    rect(d, x0, y0, x1, y1, st['mortar'])
    if k == 'brick':
        for r, y in enumerate(range(y0, y1, 8)):
            off = 8 if r % 2 else 0
            for x in range(x0 - off, x1, 16):
                c = shade(st['face'], R.uniform(0.85, 1.12))
                rect(d, max(x0, x + 1), y + 1, min(x1, x + 15), y + 7, c)
    elif k == 'stone':
        y = y0
        while y < y1:
            h = R.choice([10, 12, 14]); x = x0 - R.uniform(0, 10)
            while x < x1:
                w = R.uniform(14, 24); c = shade(st['face'], R.uniform(0.82, 1.1))
                rect(d, max(x0, x + 1), y + 1, min(x1, x + w - 1), min(y1, y + h - 1), c, r=3)
                x += w
            y += h
    elif k == 'tile':
        for y in range(y0, y1, 8):
            for x in range(x0, x1, 8):
                c = shade(st['face'], R.uniform(0.94, 1.05)) if y < y0 + 30 else shade((176, 178, 168), R.uniform(0.94, 1.04))
                rect(d, x + 0.6, y + 0.6, x + 7.4, y + 7.4, c)
        rect(d, x0, y0 + 29, x1, y0 + 32, (90, 110, 96))
    else:
        for x in range(x0, x1, 12):
            c = shade(st['face'], R.uniform(0.85, 1.1))
            rect(d, x + 0.5, y0, x + 11.5, y1, c)
            line(d, [(x + 3, y0 + 2), (x + 3, y1 - 2)], shade(c, 1.12), 0.6)
    # bottom shadow & top lip
    rect(d, x0, y1 - 3, x1, y1, (0, 0, 0, 70))


def walls():
    for nm, st in WALL_STYLES.items():
        im, d = canvas()
        rect(d, 0, 0, 64, 64, st['top'])
        for _ in range(14):
            x, y = R.uniform(0, 60), R.uniform(0, 60)
            rect(d, x, y, x + R.uniform(4, 12), y + R.uniform(2, 6), shade(st['top'], R.uniform(0.85, 1.12)), r=1)
        rect(d, 0, 0, 64, 2, shade(st['top'], 1.25))
        fin(im, nm + "_top")
        im, d = canvas()
        rect(d, 0, 0, 64, 20, st['top']); rect(d, 0, 0, 64, 2, shade(st['top'], 1.25))
        rect(d, 0, 17, 64, 20, shade(st['top'], 0.7))
        wall_face(d, st)
        fin(im, nm + "_front")
    # windows (stone/brick/wood faces) shut / open
    for nm, st in WALL_STYLES.items():
        for state in ('shut', 'open'):
            im, d = canvas()
            rect(d, 0, 0, 64, 20, st['top']); rect(d, 0, 0, 64, 2, shade(st['top'], 1.25)); rect(d, 0, 17, 64, 20, shade(st['top'], 0.7))
            wall_face(d, st)
            rect(d, 16, 24, 48, 58, (40, 32, 26))
            if state == 'open':
                g = gradient_v(30 * S, 32 * S, (120, 150, 200), (60, 80, 130)); im.alpha_composite(g, (17 * S, 25 * S))
                line(d, [(32, 25), (32, 57)], (40, 32, 26), 2); line(d, [(17, 41), (47, 41)], (40, 32, 26), 2)
                ell(d, 40, 32, 3, 3, (230, 236, 255))
                rect(d, 8, 24, 16, 58, (70, 48, 30)); rect(d, 48, 24, 56, 58, (70, 48, 30))
            else:
                for i in range(4):
                    c = shade((96, 66, 40), R.uniform(0.9, 1.1))
                    rect(d, 17 + i * 7.7, 25, 17 + i * 7.7 + 7, 57, c)
                line(d, [(32, 25), (32, 57)], (40, 26, 16), 1.2)
                ell(d, 31, 41, 1, 1, (180, 160, 90)); ell(d, 33, 41, 1, 1, (180, 160, 90))
            fin(im, f"window_{st['kind']}_{state}")
    # boarded window
    st = WALL_STYLES['wood_wall']
    im, d = canvas(); rect(d, 0, 0, 64, 20, st['top']); rect(d, 0, 17, 64, 20, shade(st['top'], 0.7)); wall_face(d, st)
    rect(d, 16, 24, 48, 58, (20, 18, 22))
    for (a, b) in [((12, 30), (52, 38)), ((12, 46), (52, 40)), ((14, 54), (50, 50))]:
        line(d, [a, b], (120, 88, 56), 6); line(d, [a, b], (140, 104, 66), 2)
        ell(d, a[0] + 3, a[1] + (b[1] - a[1]) * 0.08, 1, 1, (60, 60, 60))
    fin(im, "boarded")
    # fireplace: unlit + 3 lit frames
    for f in range(4):
        im, d = canvas(); st = WALL_STYLES['stone_wall']
        rect(d, 0, 0, 64, 20, st['top']); rect(d, 0, 17, 64, 20, shade(st['top'], 0.7)); wall_face(d, st)
        rect(d, 6, 22, 58, 28, (110, 100, 96)); rect(d, 6, 22, 58, 24, (140, 130, 124))
        poly(d, [(14, 64), (14, 36), (20, 30), (44, 30), (50, 36), (50, 64)], (18, 12, 12))
        line(d, [(18, 58), (46, 60)], (70, 44, 26), 3); line(d, [(20, 61), (44, 57)], (80, 50, 30), 3)
        if f > 0:
            rng = random.Random(f)
            for k in range(7):
                cx = 32 + rng.uniform(-10, 10); h = rng.uniform(10, 22)
                poly(d, [(cx - 5, 60), (cx + rng.uniform(-3, 3), 60 - h), (cx + 5, 60)], (255, 140, 40, 220))
            for k in range(5):
                cx = 32 + rng.uniform(-7, 7); h = rng.uniform(6, 13)
                poly(d, [(cx - 3, 60), (cx, 60 - h), (cx + 3, 60)], (255, 230, 140))
        fin(im, f"fireplace{f}")
    # hedges & tree base
    im, d = canvas()
    for _ in range(60):
        x, y = R.uniform(4, 60), R.uniform(4, 60); r = R.uniform(6, 11)
        ell(d, x, y, r, r, R.choice([(30, 58, 34), (36, 66, 38), (26, 50, 30)]))
    for _ in range(40):
        x, y = R.uniform(4, 60), R.uniform(4, 50); ell(d, x, y, 2, 2, (60, 98, 56))
    fin(im, "hedge_top")
    im2, d2 = canvas(); im2.alpha_composite(im.copy()); rect(d2, 0, 40, 64, 64, (20, 40, 24));
    for _ in range(30):
        x = R.uniform(0, 64); line(d2, [(x, 64), (x + R.uniform(-2, 2), 42)], (28, 52, 30), 1.2)
    fin(im2, "hedge_front")


def tree():
    # trunk tile + big canopy overlay (128x128, anchored on tile centre)
    im, d = canvas()
    ell(d, 32, 50, 18, 8, (0, 0, 0, 90))
    rect(d, 24, 18, 40, 52, (58, 42, 32), r=4)
    for k in range(5): line(d, [(26 + k * 3, 20), (26 + k * 3 + R.uniform(-1, 1), 50)], (44, 32, 24), 0.8)
    poly(d, [(22, 52), (16, 58), (28, 54)], (52, 38, 28)); poly(d, [(42, 52), (50, 58), (36, 54)], (52, 38, 28))
    fin(im, "tree_trunk")
    for v in range(2):
        im, d = canvas(128, 128)
        rng = random.Random(30 + v)
        cols = [(24, 40, 30), (30, 50, 34), (20, 34, 28), (36, 58, 38)]
        for k in range(46):
            a = rng.uniform(0, 6.283); r = rng.uniform(0, 40)
            cx, cy = 64 + math.cos(a) * r, 56 + math.sin(a) * r * 0.85
            rr = rng.uniform(12, 22)
            ell(d, cx, cy, rr, rr, rng.choice(cols))
        for k in range(50):
            a = rng.uniform(0, 6.283); r = rng.uniform(0, 44)
            cx, cy = 58 + math.cos(a) * r, 48 + math.sin(a) * r * 0.85
            ell(d, cx, cy, rng.uniform(3, 6), rng.uniform(3, 6), (58, 86, 56, 200))
        fin(im, f"canopy{v}", blur=0)
    # the great dead oak (2x2 tiles -> 128x160 sprite)
    im, d = canvas(160, 190)
    ell(d, 80, 170, 54, 14, (0, 0, 0, 110))
    poly(d, [(54, 176), (62, 120), (60, 70), (74, 40), (88, 40), (98, 70), (96, 120), (108, 176)], (54, 44, 38))
    for k in range(9):
        x = 62 + k * 4.5; line(d, [(x, 172), (x + R.uniform(-4, 4), 60)], (40, 32, 28), 1.2)
    def branch(x, y, a, L, w, depth):
        if depth == 0 or L < 6: return
        x2, y2 = x + math.cos(a) * L, y + math.sin(a) * L
        line(d, [(x, y), (x2, y2)], (60, 50, 44), w)
        for da in (-0.5, 0.45):
            branch(x2, y2, a + da + R.uniform(-0.2, 0.2), L * 0.7, w * 0.65, depth - 1)
    for a in (-2.5, -1.9, -1.2, -0.6):
        branch(80, 50, a, 40, 8, 5)
    for (x, a) in [(56, 2.8), (104, 0.3)]:
        line(d, [(x, 172), (x + math.cos(a) * 22, 178)], (54, 44, 38), 7)
    fin(im, "oak")
    # blossom variant for the best ending
    im2 = im.copy(); d2 = ImageDraw.Draw(im2)
    for k in range(60):
        x, y = R.uniform(10, 150), R.uniform(0, 90)
        if im.getpixel((int(x * S), int(y * S)))[3] > 0 or R.random() < 0.3:
            ell(d2, x, y, 2.2, 2.2, (250, 240, 250)); ell(d2, x, y, 0.8, 0.8, (255, 220, 120))
    fin(im2, "oak_bloom")


# ===================================================================== PROPS
def props():
    # table
    im, d = canvas(); ell(d, 32, 54, 26, 6, (0, 0, 0, 80))
    rect(d, 6, 18, 58, 46, (110, 76, 48), r=3); rect(d, 6, 18, 58, 22, (134, 96, 62), r=3)
    for y in (26, 34, 42): line(d, [(8, y), (56, y)], (96, 64, 40), 0.7)
    rect(d, 10, 46, 14, 56, (70, 46, 30)); rect(d, 50, 46, 54, 56, (70, 46, 30))
    ell(d, 20, 28, 4, 3, (210, 200, 180)); ell(d, 20, 27, 2.5, 1.8, (120, 90, 60))
    rect(d, 40, 26, 46, 34, (170, 170, 190), r=2)
    fin(im, "table", outline=(20, 14, 10))
    # barrel
    im, d = canvas(); ell(d, 32, 56, 18, 5, (0, 0, 0, 90))
    rect(d, 14, 16, 50, 56, (104, 70, 44), r=10)
    for x in (20, 26, 32, 38, 44): line(d, [(x, 18), (x, 54)], (84, 56, 36), 0.8)
    for y in (24, 46): rect(d, 13, y, 51, y + 3, (70, 70, 76))
    ell(d, 32, 18, 18, 6, (124, 86, 54)); ell(d, 32, 18, 14, 4, (96, 64, 40))
    fin(im, "barrel", outline=(22, 14, 10))
    # crate (pushable box)
    for nm, base in (("box", (138, 98, 58)), ("box_secret", (96, 70, 46))):
        im, d = canvas(); ell(d, 32, 58, 26, 5, (0, 0, 0, 100))
        rect(d, 6, 22, 58, 58, shade(base, 0.8), r=2)
        rect(d, 6, 8, 58, 26, base, r=2)
        if nm == "box":
            line(d, [(8, 24), (56, 56)], shade(base, 0.62), 3); line(d, [(8, 56), (56, 24)], shade(base, 0.62), 3)
            rect(d, 6, 22, 58, 26, shade(base, 0.6))
            for x in (10, 30, 50): line(d, [(x, 10), (x + 4, 24)], shade(base, 1.12), 0.8)
        else:  # looks like a bookcase
            for r, y in enumerate((28, 38, 48)):
                rect(d, 8, y, 56, y + 2, shade(base, 0.55))
                x = 10
                while x < 54:
                    w = R.uniform(2.5, 5); c = R.choice([(120, 40, 40), (50, 70, 110), (70, 90, 60), (150, 120, 60)])
                    rect(d, x, y - 8, x + w, y, c); x += w + 0.6
        fin(im, nm, outline=(24, 16, 10))
    # shelf (wall-like, tall)
    im, d = canvas(); rect(d, 2, 0, 62, 64, (70, 48, 30)); rect(d, 2, 0, 62, 10, (92, 64, 40))
    for y in (24, 40, 56):
        rect(d, 4, y, 60, y + 3, (52, 34, 20))
        x = 6
        while x < 58:
            w = R.uniform(3, 6); c = R.choice([(110, 46, 40), (60, 80, 110), (80, 100, 70), (160, 130, 70), (90, 70, 110)])
            if R.random() < 0.2: ell(d, x + 4, y - 5, 4, 5, (150, 160, 170)); x += 9; continue
            rect(d, x, y - R.uniform(9, 13), x + w, y, c); x += w + 0.5
    fin(im, "shelf")
    # counter
    im, d = canvas(); rect(d, 0, 20, 64, 58, (88, 58, 38)); rect(d, 0, 14, 64, 26, (120, 86, 56))
    ell(d, 18, 18, 5, 3, (190, 190, 200)); rect(d, 38, 12, 44, 20, (60, 90, 60), r=2)
    fin(im, "counter", outline=(22, 14, 10))
    # pew
    im, d = canvas(); ell(d, 32, 54, 30, 5, (0, 0, 0, 80))
    rect(d, 0, 14, 64, 26, (78, 50, 34), r=2); rect(d, 0, 30, 64, 48, (96, 64, 42), r=2); rect(d, 0, 30, 64, 34, (118, 82, 54))
    fin(im, "pew", outline=(20, 12, 8))
    # altar
    im, d = canvas(); ell(d, 32, 56, 30, 6, (0, 0, 0, 100))
    rect(d, 0, 16, 64, 56, (150, 146, 150)); rect(d, 0, 12, 64, 22, (196, 192, 196))
    rect(d, 0, 22, 64, 40, (150, 40, 44)); rect(d, 0, 38, 64, 41, (200, 160, 70))
    fin(im, "altar", outline=(30, 28, 32))
    # bed
    im, d = canvas(); rect(d, 8, 4, 56, 60, (90, 60, 40), r=3); rect(d, 11, 6, 53, 18, (220, 214, 200), r=4)
    rect(d, 10, 18, 54, 58, (120, 60, 64), r=3); fin(im, "bed", outline=(22, 14, 10))
    # grave
    im, d = canvas(); ell(d, 32, 56, 18, 5, (0, 0, 0, 100))
    rect(d, 18, 16, 46, 56, (104, 104, 112), r=12); rect(d, 18, 40, 46, 56, (86, 86, 94))
    line(d, [(32, 22), (32, 36)], (60, 60, 68), 2); line(d, [(26, 27), (38, 27)], (60, 60, 68), 2)
    fin(im, "grave", outline=(26, 26, 30))
    # coffin
    im, d = canvas(); ell(d, 32, 58, 22, 5, (0, 0, 0, 100))
    poly(d, [(22, 4), (42, 4), (50, 18), (44, 60), (20, 60), (14, 18)], (82, 54, 38))
    poly(d, [(24, 7), (40, 7), (46, 18), (41, 56), (23, 56), (18, 18)], (100, 68, 46))
    line(d, [(32, 14), (32, 30)], (180, 160, 100), 1.6); line(d, [(27, 19), (37, 19)], (180, 160, 100), 1.6)
    fin(im, "coffin", outline=(20, 12, 8))
    # well
    im, d = canvas(); ell(d, 32, 56, 26, 6, (0, 0, 0, 100))
    ell(d, 32, 40, 24, 16, (110, 108, 114)); ell(d, 32, 36, 18, 11, (20, 30, 40)); ell(d, 32, 37, 14, 8, (30, 50, 70))
    rect(d, 8, 6, 12, 40, (80, 56, 36)); rect(d, 52, 6, 56, 40, (80, 56, 36)); rect(d, 6, 4, 58, 9, (100, 70, 44))
    fin(im, "well", outline=(24, 22, 26))
    # millstone
    im, d = canvas(); ell(d, 32, 54, 28, 7, (0, 0, 0, 100)); ell(d, 32, 34, 28, 22, (128, 122, 116))
    ell(d, 32, 32, 24, 18, (148, 142, 134)); ell(d, 32, 32, 6, 5, (60, 50, 40))
    for a in range(8): line(d, [(32 + math.cos(a * .785) * 8, 32 + math.sin(a * .785) * 6), (32 + math.cos(a * .785) * 22, 32 + math.sin(a * .785) * 16)], (120, 114, 108), 1)
    fin(im, "millstone", outline=(30, 28, 26))
    # rocks
    im, d = canvas(); ell(d, 32, 54, 26, 6, (0, 0, 0, 100))
    for (x, y, r) in [(24, 38, 14), (42, 42, 12), (34, 28, 10)]:
        ell(d, x, y, r, r * 0.8, (98, 96, 100)); ell(d, x - 3, y - 4, r * 0.5, r * 0.35, (130, 128, 132))
    fin(im, "rocks", outline=(28, 26, 30))
    # fence
    im, d = canvas();
    for x in (10, 32, 54): rect(d, x - 3, 14, x + 3, 56, (110, 84, 56), r=1); poly(d, [(x - 3, 14), (x, 9), (x + 3, 14)], (110, 84, 56))
    rect(d, 0, 22, 64, 27, (96, 72, 48)); rect(d, 0, 40, 64, 45, (96, 72, 48))
    fin(im, "fence", outline=(28, 20, 14))
    # pillar
    im, d = canvas(); ell(d, 32, 58, 24, 6, (0, 0, 0, 110))
    rect(d, 14, 6, 50, 58, (120, 118, 126));
    for x in (20, 26, 32, 38, 44): line(d, [(x, 10), (x, 54)], (100, 98, 106), 1)
    rect(d, 10, 2, 54, 10, (150, 148, 156)); rect(d, 10, 52, 54, 60, (110, 108, 116))
    fin(im, "pillar", outline=(30, 30, 36))
    # stairs
    for nm, down in (("stairs_down", True), ("stairs_up", False)):
        im, d = canvas(); rect(d, 0, 0, 64, 64, (30, 30, 36))
        for i in range(6):
            k = (1 - i / 7) if down else (0.45 + i / 10)
            rect(d, 4, 4 + i * 10, 60, 12 + i * 10, shade((120, 118, 126), k))
        fin(im, nm)


def doors():
    for state in ("closed", "open"):
        im, d = canvas()
        rect(d, 0, 0, 64, 64, (40, 30, 24))
        if state == "closed":
            rect(d, 8, 6, 56, 64, (96, 62, 38));
            for x in (16, 24, 32, 40, 48): line(d, [(x, 8), (x, 62)], (74, 46, 28), 1)
            rect(d, 8, 18, 56, 22, (60, 60, 66)); rect(d, 8, 46, 56, 50, (60, 60, 66))
            ell(d, 48, 36, 2.4, 2.4, (200, 170, 80))
        else:
            rect(d, 8, 6, 56, 64, (12, 10, 10)); rect(d, 8, 6, 14, 64, (96, 62, 38))
        rect(d, 0, 0, 64, 6, (70, 66, 72)); rect(d, 0, 0, 8, 64, (70, 66, 72)); rect(d, 56, 0, 64, 64, (70, 66, 72))
        fin(im, f"door_{state}")
    im, d = canvas(); rect(d, 22, 26, 42, 44, (150, 140, 60), r=3); ell(d, 32, 26, 7, 8, None, outline=(160, 160, 170), width=3)
    ell(d, 32, 34, 2.5, 2.5, (40, 30, 10)); fin(im, "padlock", outline=(30, 24, 10))
    for state in ("closed", "open"):
        im, d = canvas()
        rect(d, 0, 0, 6, 64, (60, 60, 66)); rect(d, 58, 0, 64, 64, (60, 60, 66))
        if state == "closed":
            for x in range(9, 58, 7): rect(d, x, 4, x + 3, 64, (78, 80, 90)); rect(d, x, 4, x + 1, 64, (120, 122, 134))
            rect(d, 6, 14, 58, 18, (70, 72, 82)); rect(d, 6, 44, 58, 48, (70, 72, 82))
        else:
            for x in (8, 12): rect(d, x, 4, x + 3, 64, (78, 80, 90))
            for x in (49, 53): rect(d, x, 4, x + 3, 64, (78, 80, 90))
        rect(d, 0, 0, 64, 5, (90, 90, 100))
        fin(im, f"gate_{state}")


def lights():
    # lamp post off/on
    for on in (0, 1):
        im, d = canvas(64, 128)
        ell(d, 32, 122, 12, 4, (0, 0, 0, 110))
        rect(d, 29, 40, 35, 122, (40, 42, 48)); rect(d, 25, 112, 39, 122, (50, 52, 58))
        poly(d, [(20, 26), (44, 26), (40, 44), (24, 44)], (60, 62, 70))
        rect(d, 24, 28, 40, 42, (255, 220, 140) if on else (40, 44, 56))
        if on: rect(d, 27, 30, 37, 40, (255, 248, 210))
        poly(d, [(18, 26), (46, 26), (32, 16)], (50, 52, 60)); ell(d, 32, 15, 2, 2, (50, 52, 60))
        fin(im, f"lamp{on}", outline=(14, 14, 18))
    # brazier 3 frames
    for f in range(3):
        im, d = canvas(64, 96)
        ell(d, 32, 90, 18, 5, (0, 0, 0, 110))
        line(d, [(22, 60), (16, 90)], (50, 46, 44), 3); line(d, [(42, 60), (48, 90)], (50, 46, 44), 3); line(d, [(32, 60), (32, 90)], (50, 46, 44), 3)
        poly(d, [(12, 50), (52, 50), (44, 64), (20, 64)], (70, 64, 60))
        rng = random.Random(f + 5)
        for k in range(8):
            cx = 32 + rng.uniform(-12, 12); h = rng.uniform(14, 34)
            poly(d, [(cx - 6, 52), (cx + rng.uniform(-4, 4), 52 - h), (cx + 6, 52)], (255, 130, 40, 230))
        for k in range(5):
            cx = 32 + rng.uniform(-8, 8); h = rng.uniform(8, 18)
            poly(d, [(cx - 3, 52), (cx, 52 - h), (cx + 3, 52)], (255, 236, 150))
        fin(im, f"brazier{f}", outline=(16, 12, 10))
    # candle 3 frames (candelabra)
    for f in range(3):
        im, d = canvas()
        ell(d, 32, 58, 12, 3, (0, 0, 0, 100))
        rect(d, 28, 44, 36, 58, (150, 120, 60)); rect(d, 22, 56, 42, 60, (150, 120, 60))
        for x, h in ((24, 18), (32, 24), (40, 18)):
            rect(d, x - 3, 44 - h, x + 3, 44, (232, 224, 206))
            fl = 4 + (f + x) % 3
            poly(d, [(x - 2.5, 44 - h), (x + ((f + x) % 3 - 1) * 0.8, 44 - h - 3 * fl / 2), (x + 2.5, 44 - h)], (255, 190, 70))
            ell(d, x, 44 - h - 2, 1.2, 1.6, (255, 250, 220))
        fin(im, f"candle{f}", outline=(20, 16, 10))
    # lantern (lit/unlit) - placeable object & held
    for lit in (0, 1):
        im, d = canvas()
        ell(d, 32, 58, 12, 4, (0, 0, 0, 110))
        rect(d, 22, 26, 42, 54, (40, 40, 46), r=3)
        rect(d, 25, 29, 39, 51, (255, 200, 110) if lit else (70, 80, 96))
        if lit: ell(d, 32, 40, 4, 6, (255, 250, 220))
        for x in (25, 32, 39): line(d, [(x, 29), (x, 51)], (40, 40, 46), 1.2)
        poly(d, [(20, 26), (44, 26), (32, 16)], (54, 54, 60)); ell(d, 32, 13, 4, 4, None, outline=(54, 54, 60), width=2)
        rect(d, 20, 52, 44, 56, (54, 54, 60))
        fin(im, f"lantern{lit}", outline=(12, 12, 14))
    # flashlight (pointing right; renderer rotates)
    im, d = canvas(); ell(d, 32, 44, 18, 4, (0, 0, 0, 100))
    rect(d, 12, 28, 40, 38, (60, 64, 76), r=3); poly(d, [(40, 26), (50, 22), (50, 44), (40, 40)], (90, 96, 110))
    rect(d, 49, 22, 52, 44, (250, 246, 210)); rect(d, 18, 30, 30, 32, (110, 116, 130)); rect(d, 24, 36, 28, 38, (200, 60, 50))
    fin(im, "flashlight", outline=(14, 14, 18))
    # mirror on a stand: "/" and "\" orientations
    for nm, flip in (("mirror_s", False), ("mirror_b", True)):
        im, d = canvas(); ell(d, 32, 56, 18, 5, (0, 0, 0, 110))
        rect(d, 29, 40, 35, 56, (70, 50, 34)); rect(d, 20, 54, 44, 58, (70, 50, 34))
        pts = [(14, 46), (20, 52), (50, 18), (44, 12)]
        if flip: pts = [(64 - x, y) for x, y in pts]
        poly(d, pts, (150, 120, 60))
        inner = [(18, 46), (21, 49), (47, 19), (44, 16)]
        if flip: inner = [(64 - x, y) for x, y in inner]
        poly(d, inner, (196, 214, 236))
        a, b = ((26, 38), (38, 24)) if not flip else ((38, 38), (26, 24))
        line(d, [a, b], (255, 255, 255, 200), 1.2)
        fin(im, nm, outline=(14, 12, 10))
    # pressure plate up/down
    for down in (0, 1):
        im, d = canvas(); rect(d, 8, 8, 56, 56, (50, 48, 54), r=4)
        rect(d, 12, 12 + down * 2, 52, 52, (120, 110, 90) if not down else (90, 84, 70), r=3)
        if not down: rect(d, 12, 12, 52, 16, (150, 140, 116), r=3)
        for k in range(4): ell(d, 16 + k * 0 + (k % 2) * 32, 16 + (k // 2) * 32, 1.5, 1.5, (60, 56, 50))
        fin(im, f"plate{down}")
    # light sensor ("Eye") off/on: stone pedestal with an eye
    for on in (0, 1):
        im, d = canvas(); ell(d, 32, 58, 20, 5, (0, 0, 0, 110))
        rect(d, 16, 30, 48, 58, (110, 108, 118)); rect(d, 12, 26, 52, 32, (140, 138, 148))
        ell(d, 32, 20, 16, 12, (90, 88, 100))
        ell(d, 32, 20, 12, 7, (240, 230, 200) if on else (40, 40, 50))
        ell(d, 32, 20, 5, 5, (230, 160, 40) if on else (70, 70, 84)); ell(d, 32, 20, 2, 2, (20, 14, 10))
        fin(im, f"sensor{on}", outline=(26, 26, 30))
    # lever off/on
    for on in (0, 1):
        im, d = canvas(); ell(d, 32, 56, 16, 4, (0, 0, 0, 110))
        rect(d, 18, 40, 46, 56, (80, 80, 90), r=2)
        tip = (44, 18) if on else (20, 18)
        line(d, [(32, 46), tip], (110, 84, 54), 4); ell(d, tip[0], tip[1], 5, 5, (180, 40, 40) if not on else (60, 170, 70))
        fin(im, f"lever{on}", outline=(16, 16, 18))
    # fusebox
    for fixed in (0, 1):
        im, d = canvas(); ell(d, 32, 58, 16, 4, (0, 0, 0, 110))
        rect(d, 16, 10, 48, 56, (70, 86, 80), r=2); rect(d, 20, 14, 44, 30, (40, 50, 46))
        ell(d, 26, 22, 3, 3, (90, 255, 140) if fixed else (80, 30, 30)); ell(d, 38, 22, 3, 3, (255, 210, 80) if fixed else (60, 50, 40))
        line(d, [(22, 40), (42, 40)], (200, 200, 60), 2); line(d, [(32, 36), (28, 46)], (200, 200, 60), 2)
        if not fixed: line(d, [(18, 50), (30, 34)], (40, 40, 40), 1)
        fin(im, f"fusebox{fixed}", outline=(14, 18, 16))
    # great lantern (off/on) 64x96
    for on in (0, 1):
        im, d = canvas(64, 96)
        ell(d, 32, 90, 26, 6, (0, 0, 0, 120))
        rect(d, 14, 70, 50, 90, (90, 84, 60))
        poly(d, [(10, 30), (54, 30), (48, 72), (16, 72)], (50, 46, 40))
        poly(d, [(16, 34), (48, 34), (44, 68), (20, 68)], (255, 214, 120) if on else (60, 70, 90))
        if on: ell(d, 32, 52, 8, 12, (255, 252, 226))
        for x in (24, 32, 40): line(d, [(x, 34), (x - (x - 32) * 0.1, 68)], (50, 46, 40), 1.4)
        poly(d, [(6, 30), (58, 30), (32, 6)], (70, 64, 50)); ell(d, 32, 6, 3, 3, (180, 150, 70))
        fin(im, f"greatlantern{on}", outline=(14, 12, 10))
    # arcade cabinet & dartboard
    im, d = canvas(64, 96); ell(d, 32, 92, 22, 5, (0, 0, 0, 110))
    poly(d, [(12, 20), (52, 20), (52, 92), (12, 92)], (50, 30, 80)); rect(d, 16, 28, 48, 54, (20, 30, 24))
    for y in range(30, 52, 4): line(d, [(18, y), (46, y)], (40, 140, 70, 120), 0.8)
    rect(d, 14, 58, 50, 66, (80, 60, 110)); ell(d, 24, 62, 2.5, 2.5, (220, 60, 60)); ell(d, 36, 62, 2, 2, (240, 220, 60))
    rect(d, 12, 10, 52, 22, (220, 150, 40)); fin(im, "arcade", outline=(14, 10, 20))
    im, d = canvas(); ell(d, 32, 30, 22, 22, (30, 30, 30))
    for i, r in enumerate((20, 15, 10, 5)): ell(d, 32, 30, r, r, [(200, 180, 150), (180, 40, 40), (40, 120, 60), (200, 40, 40)][i])
    ell(d, 32, 30, 2, 2, (30, 30, 30)); rect(d, 30, 52, 34, 62, (70, 50, 34))
    fin(im, "dartboard", outline=(14, 12, 10))


def items():
    def icon(nm, draw_fn):
        im, d = canvas(); draw_fn(d); fin(im, nm, outline=(16, 14, 12))
    def key(col):
        def f(d):
            ell(d, 20, 32, 9, 9, col); ell(d, 20, 32, 4, 4, (0, 0, 0, 0))
            rect(d, 27, 30, 52, 35, col); rect(d, 44, 35, 48, 42, col); rect(d, 38, 35, 41, 40, col)
            line(d, [(16, 26), (22, 24)], (255, 255, 255, 140), 1)
        return f
    icon("key_gold", key((214, 176, 70))); icon("key_iron", key((130, 134, 146))); icon("key_silver", key((210, 214, 226)))
    icon("key_bronze", key((176, 110, 60)))
    icon("matches", lambda d: (rect(d, 14, 22, 50, 46, (190, 60, 40), r=2), rect(d, 14, 22, 50, 28, (230, 200, 120), r=2),
                               [line(d, [(20 + k * 5, 18), (20 + k * 5, 30)], (230, 210, 170), 1.2) for k in range(4)],
                               [ell(d, 20 + k * 5, 17, 1.6, 2, (170, 40, 30)) for k in range(4)]))
    icon("fuse", lambda d: (rect(d, 18, 22, 46, 42, (230, 226, 214), r=4), rect(d, 12, 26, 18, 38, (180, 160, 80)),
                            rect(d, 46, 26, 52, 38, (180, 160, 80)), line(d, [(22, 32), (42, 32)], (120, 120, 130), 1.5)))
    icon("oil", lambda d: (rect(d, 18, 20, 44, 52, (70, 90, 60), r=4), rect(d, 26, 12, 34, 20, (90, 90, 96)),
                           line(d, [(44, 26), (52, 18)], (90, 90, 96), 3), ell(d, 31, 36, 6, 8, (200, 170, 70))))
    icon("crowbar", lambda d: (line(d, [(14, 52), (46, 14)], (150, 40, 40), 4), line(d, [(46, 14), (52, 18)], (150, 40, 40), 4),
                               line(d, [(14, 52), (10, 48)], (150, 40, 40), 4)))
    icon("note", lambda d: (poly(d, [(16, 12), (46, 14), (48, 52), (18, 50)], (226, 214, 180)),
                            [line(d, [(21, 20 + k * 6), (42, 21 + k * 6)], (100, 90, 80), 0.8) for k in range(5)]))
    # hearts
    for nm, fill in (("heart_full", (210, 40, 50)), ("heart_empty", (50, 30, 36))):
        im, d = canvas(); ell(d, 23, 26, 11, 11, fill); ell(d, 41, 26, 11, 11, fill); poly(d, [(13, 31), (51, 31), (32, 54)], fill)
        if nm == "heart_full": ell(d, 21, 22, 4, 3, (255, 160, 160))
        fin(im, nm, outline=(20, 8, 10))


# ===================================================================== CHARACTERS
SKIN = (226, 184, 150)


def person(d, dirn, frame, cfg):
    """3/4 top-down chibi. dirn: 0=down,1=left,2=right,3=up. frame 0 stand, 1/2 step."""
    c = cfg
    bob = [0, -1, -1][frame]
    step = [0, 1, -1][frame]
    ell(d, 32, 58, 13, 4, (0, 0, 0, 100))
    # legs
    lc = c.get('legs', (50, 44, 40))
    if dirn in (0, 3):
        rect(d, 25, 46 + bob, 30, 57 + (step if step > 0 else 0), lc, r=2)
        rect(d, 34, 46 + bob, 39, 57 + (-step if step < 0 else 0), lc, r=2)
    else:
        rect(d, 29 + step * 3, 46 + bob, 34 + step * 3, 57, lc, r=2)
        rect(d, 30 - step * 3, 46 + bob, 35 - step * 3, 57, shade(lc, 0.8), r=2)
    # body / coat / robe
    bc = c['body']
    if c.get('robe'):
        poly(d, [(20, 32 + bob), (44, 32 + bob), (48, 58), (16, 58)], bc)
        poly(d, [(26, 32 + bob), (38, 32 + bob), (40, 58), (24, 58)], shade(bc, 1.12))
    else:
        rect(d, 21, 30 + bob, 43, 50 + bob, bc, r=6)
        if c.get('apron'): rect(d, 25, 36 + bob, 39, 50 + bob, (220, 214, 200), r=2)
        if c.get('scarf'): rect(d, 22, 30 + bob, 42, 34 + bob, c['scarf'], r=2)
    # arms
    ac = shade(bc, 0.85)
    if dirn == 0 or dirn == 3:
        rect(d, 16, 32 + bob, 22, 46 + bob - step, ac, r=3); rect(d, 42, 32 + bob, 48, 46 + bob + step, ac, r=3)
        ell(d, 19, 46 + bob - step, 3, 3, SKIN); ell(d, 45, 46 + bob + step, 3, 3, SKIN)
    else:
        sx = 1 if dirn == 2 else -1
        rect(d, 29 - step * 2, 33 + bob, 35 - step * 2, 46 + bob, ac, r=3)
        ell(d, 32 - step * 2, 46 + bob, 3, 3, SKIN)
    # head
    hy = 21 + bob
    hair = c['hair']
    if c.get('hood'):
        ell(d, 32, hy, 14, 14, c['hood'])
        if dirn != 3: ell(d, 32 + (0 if dirn == 0 else (-4 if dirn == 1 else 4)), hy + 3, 8, 8, (24, 20, 22))
        if dirn != 3:
            ex = 32 + (0 if dirn == 0 else (-5 if dirn == 1 else 5))
            for o in ((-3, 0), (3, 0)) if dirn == 0 else ((0, 0),):
                ell(d, ex + o[0], hy + 4, 1.2, 1.2, c.get('eyes', (220, 200, 160)))
        return
    ell(d, 32, hy, 12, 12, SKIN)
    if dirn == 3:
        ell(d, 32, hy - 1, 12.5, 12, hair)
    else:
        ell(d, 32, hy - 5, 12.5, 8, hair)
        if dirn == 1: ell(d, 38, hy, 7, 10, hair)
        if dirn == 2: ell(d, 26, hy, 7, 10, hair)
        if c.get('long'): rect(d, 20, hy - 4, 24, hy + 12, hair, r=2); rect(d, 40, hy - 4, 44, hy + 12, hair, r=2)
        ex = {0: 0, 1: -4, 2: 4}[dirn]
        eyes = [(-4, 0), (4, 0)] if dirn == 0 else [(-2 if dirn == 1 else 2, 0)]
        for (ox, oy) in eyes:
            ell(d, 32 + ex + ox, hy + 2, 1.5, 1.9, (30, 24, 24))
        if c.get('beard') and dirn != 3: ell(d, 32 + ex, hy + 8, 7, 5, c['beard'])
    if c.get('hat'):
        ell(d, 32, hy - 7, 15, 5, c['hat']); ell(d, 32, hy - 11, 9, 6, shade(c['hat'], 1.1))
    if c.get('cap'): ell(d, 32, hy - 8, 12, 6, c['cap'])



def hospital():
    W = T * S
    for v in range(2):  # linoleum checker
        im = Image.new("RGBA", (W, W), (0, 0, 0, 255)); d = ImageDraw.Draw(im)
        for i in range(4):
            for j in range(4):
                c = (162, 158, 146) if (i + j + v) % 2 == 0 else (118, 124, 118)
                rect(d, i * 16, j * 16, i * 16 + 16, j * 16 + 16, shade(c, R.uniform(0.95, 1.03)))
        for _ in range(8):
            x, y = R.uniform(0, 60), R.uniform(0, 60); ell(d, x, y, R.uniform(1, 2.5), R.uniform(0.6, 1.4), (120, 114, 100, 40))
        fin(im, f"lino{v}")
    im, d = canvas(); ell(d, 32, 60, 22, 4, (0, 0, 0, 110))      # cabinet (tall)
    rect(d, 10, 2, 54, 60, (170, 176, 182)); rect(d, 10, 2, 54, 12, (196, 202, 206))
    line(d, [(32, 14), (32, 58)], (120, 126, 132), 1.2); rect(d, 27, 30, 30, 38, (90, 94, 100)); rect(d, 34, 30, 37, 38, (90, 94, 100))
    rect(d, 14, 16, 30, 26, (150, 200, 220, 160)); rect(d, 34, 16, 50, 26, (150, 200, 220, 160))
    for x in (17, 21, 25, 38, 43): rect(d, x, 19, x + 2, 25, R.choice([(200, 60, 60), (240, 240, 230), (90, 140, 200)]))
    fin(im, "cabinet", outline=(30, 32, 36))
    im, d = canvas(); ell(d, 32, 56, 28, 5, (0, 0, 0, 90))       # desk
    rect(d, 2, 22, 62, 50, (104, 80, 60)); rect(d, 2, 18, 62, 28, (128, 100, 74))
    rect(d, 8, 12, 24, 22, (60, 64, 70)); rect(d, 10, 13, 22, 20, (120, 160, 150)); rect(d, 34, 18, 52, 24, (232, 226, 210))
    ell(d, 46, 15, 4, 3, (200, 60, 50)); fin(im, "desk", outline=(24, 18, 12))
    im, d = canvas(); ell(d, 32, 56, 18, 4, (0, 0, 0, 100))      # wheelchair
    ell(d, 20, 42, 12, 12, None, outline=(70, 72, 80), width=3); ell(d, 44, 42, 12, 12, None, outline=(70, 72, 80), width=3)
    rect(d, 20, 22, 44, 40, (60, 90, 120), r=3); rect(d, 20, 12, 44, 24, (50, 76, 104), r=3); line(d, [(22, 12), (22, 6)], (90, 92, 100), 2)
    line(d, [(42, 12), (42, 6)], (90, 92, 100), 2); fin(im, "wheelchair", outline=(20, 22, 28))
    im, d = canvas(); ell(d, 32, 58, 22, 4, (0, 0, 0, 100))      # gurney
    rect(d, 12, 4, 52, 58, (150, 156, 166), r=3); rect(d, 14, 6, 50, 56, (226, 226, 220), r=3)
    rect(d, 14, 26, 50, 56, (196, 208, 214), r=2); ell(d, 32, 14, 9, 6, (240, 240, 236))
    fin(im, "gurney", outline=(40, 42, 50))
    for on in (0, 1):                                            # wall light switch on a little plinth
        im, d = canvas(); ell(d, 32, 56, 12, 3, (0, 0, 0, 100)); rect(d, 26, 30, 38, 56, (120, 124, 120))
        rect(d, 20, 10, 44, 34, (222, 218, 204), r=3); rect(d, 28, 16, 36, 28, (180, 176, 164), r=2)
        rect(d, 29, 17 if on else 22, 35, 23 if on else 27, (90, 200, 110) if on else (200, 70, 60), r=1)
        fin(im, f"switch{on}", outline=(30, 30, 30))
    for on in (0, 1):                                            # hanging ceiling lamp, seen from above
        im, d = canvas(); 
        line(d, [(32, 0), (32, 22)], (40, 40, 44), 1.5)
        ell(d, 32, 32, 16, 11, (70, 90, 80)); ell(d, 32, 31, 12, 8, (250, 246, 220) if on else (60, 66, 70))
        if on: ell(d, 32, 31, 6, 4, (255, 255, 250))
        fin(im, f"ceiling{on}", outline=(16, 18, 18))


def characters():
    wren = dict(body=(58, 54, 64), hair=(64, 46, 34), legs=(40, 38, 44), scarf=(150, 40, 44))   # Thomas Warden
    for dirn, dn in enumerate(("down", "left", "right", "up")):
        for f in range(3):
            im, d = canvas(); person(d, dirn, f, wren); fin(im, f"wren_{dn}{f}", outline=(16, 10, 10))
    cast = {
        "maeve": dict(body=(84, 70, 96), hair=(200, 200, 206), legs=(60, 50, 60), scarf=(120, 90, 130), long=True),
        "bram": dict(body=(120, 84, 60), hair=(70, 50, 40), beard=(80, 56, 42), apron=True, legs=(50, 40, 34)),
        "pip": dict(body=(70, 110, 140), hair=(200, 150, 70), legs=(60, 60, 70), cap=(140, 60, 50)),
        "ilse": dict(body=(40, 40, 52), hair=(40, 40, 52), robe=True, hood=(230, 226, 220), eyes=(60, 50, 50)),
        "cole": dict(body=(70, 72, 60), hair=(90, 80, 70), beard=(110, 100, 90), hat=(54, 46, 40), legs=(44, 40, 36)),
        "hale": dict(body=(170, 160, 140), hair=(130, 120, 110), apron=False, legs=(80, 70, 60), cap=(200, 196, 186), beard=(160, 150, 140)),
        "helen": dict(body=(96, 64, 116), hair=(52, 36, 30), legs=(50, 46, 56), long=True, scarf=(200, 190, 210)),
        "helen_child": dict(body=(200, 120, 140), hair=(70, 46, 34), legs=(240, 236, 230), long=True),
        "susan": dict(body=(230, 230, 224), hair=(140, 84, 46), legs=(70, 70, 80), long=True, scarf=(90, 140, 170)),
        "patient": dict(body=(168, 190, 204), hair=(150, 146, 140), legs=(168, 190, 204)),
        "nurse": dict(body=(236, 236, 232), hair=(90, 60, 40), legs=(236, 236, 232), cap=(250, 250, 250)),
    }
    for nm, cfg in cast.items():
        for f in range(2):
            im, d = canvas(); person(d, 0, 0, cfg)
            out = fin(im, f"{nm}_tmp", outline=(16, 10, 10))
            # huddled (scared): squashed + slight shake / happy: normal
            if f == 0:
                sq = out.resize((T, int(T * 0.82)), Image.LANCZOS); h = Image.new("RGBA", (T, T)); h.alpha_composite(sq, (0, T - sq.height))
                SPR[f"{nm}_scared"] = h
            else:
                SPR[f"{nm}_saved"] = out
        del SPR[f"{nm}_tmp"]
    monk = dict(body=(66, 58, 56), hair=(0, 0, 0), robe=True, hood=(70, 62, 58), eyes=(210, 190, 150))
    abbot = dict(body=(40, 34, 40), hair=(0, 0, 0), robe=True, hood=(120, 30, 34), eyes=(255, 120, 60))
    for nm, cfg in (("monk", monk), ("abbot", abbot)):
        for f in range(2):
            im, d = canvas(); person(d, 0, f, cfg); fin(im, f"{nm}{f}", outline=(12, 8, 8))
    # the Hollow: smoky shape with long arms (eyes drawn by renderer, glowing)
    for f in range(3):
        im, d = canvas()
        rng = random.Random(f * 3 + 1)
        for k in range(26):
            a = rng.uniform(0, 6.283); r = rng.uniform(0, 12)
            ell(d, 32 + math.cos(a) * r, 34 + math.sin(a) * r * 1.1, rng.uniform(7, 12), rng.uniform(8, 13), (10, 8, 14, 230))
        for side in (-1, 1):
            pts = [(32 + side * 10, 34)]
            for k in range(1, 5):
                pts.append((32 + side * (10 + k * 4.5), 34 + k * 5 + math.sin(f * 1.7 + k + side) * 3))
            line(d, pts, (12, 8, 16, 230), 4)
            tx, ty = pts[-1]
            for c in (-1, 0, 1): line(d, [(tx, ty), (tx + side * 4, ty + 5 + c * 2)], (12, 8, 16, 230), 1.5)
        for k in range(6):
            x = 32 + rng.uniform(-14, 14)
            line(d, [(x, 48), (x + rng.uniform(-3, 3), 60)], (10, 8, 14, 160), 3)
        fin(im, f"hollow{f}", blur=1.2)


def pack():
    names = sorted(SPR, key=lambda n: (-SPR[n].height, n))
    W = 1024
    x = y = rowh = 0
    pos = {}
    for n in names:
        im = SPR[n]
        if x + im.width > W: x = 0; y += rowh + 2; rowh = 0
        pos[n] = (x, y, im.width, im.height); x += im.width + 2; rowh = max(rowh, im.height)
    H = y + rowh
    H = 1 << (H - 1).bit_length()
    atlas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    for n, (x, y, w, h) in pos.items(): atlas.alpha_composite(SPR[n], (x, y))
    atlas.save(f"{OUT}/atlas.png", optimize=True)
    open(f"{OUT}/atlas.js", "w").write("window.GO_ATLAS=" + json.dumps(pos, separators=(',', ':')) + ";\n")
    print("atlas", atlas.size, len(pos), "sprites")
    return atlas


if __name__ == "__main__":
    floors(); walls(); tree(); props(); hospital(); doors(); lights(); items(); characters()
    a = pack()
