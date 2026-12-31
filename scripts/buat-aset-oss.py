#!/usr/bin/env python3
"""Membuat aset branding open-source Pantau Akun Muse secara deterministik.

Semua data pada gambar adalah demo fiktif (alice@example.com, dst.).
Maskot "Panta" dan logo radar di berkas ini orisinal untuk proyek ini;
bukan logo Muse/Meta.

Kenapa Python + Pillow, bukan Bun/TypeScript: menggambar raster + GIF
membutuhkan encoder gambar. Pillow tersedia di mesin pengembang dan
menghasilkan PNG/GIF tanpa dependensi baru di package.json, sehingga
tidak ada konvensi runtime lain yang masuk ke repo. Script ini berdiri
sendiri (di luar Biome, yang hanya memeriksa TypeScript/Svelte).

Regenerasi (dari root repo):
    python3 scripts/buat-aset-oss.py

Keluaran:
    docs/assets/logo.svg, mascot.svg, banner.png, social-preview.png,
    screenshot-dashboard.png, demo.gif
    static/icon.svg, icon-192.png, icon-512.png, icon-maskable-512.png
"""

from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "docs" / "assets"
STATIC = ROOT / "static"

NAME = "Pantau Akun Muse"
TAGLINE = (
    "Watch every Muse account you own — quota, resets, "
    "and alerts in one mobile-first dashboard."
)

# --- Palet (selaras theme_color PWA yang sudah ada: #0f766e) ---
INK = (9, 36, 33)
INK_SOFT = (38, 66, 61)
TEAL = (15, 118, 110)
TEAL_DARK = (9, 74, 68)
TEAL_DEEP = (6, 47, 44)
MINT = (94, 234, 212)
MINT_SOFT = (204, 251, 241)
CREAM = (250, 250, 249)
PAPER = (255, 255, 255)
GREY = (100, 116, 110)
LINE = (226, 232, 229)
AMBER = (245, 158, 11)
AMBER_BG = (255, 251, 235)
CORAL = (239, 68, 68)
GREEN = (22, 163, 74)

FONT_BOLD_CANDIDATES = [
    "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
]
FONT_REG_CANDIDATES = [
    "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
]


def _font_path(candidates: list[str]) -> str:
    for c in candidates:
        if Path(c).exists():
            return c
    raise SystemExit(f"Font tidak ditemukan, dicari: {candidates}")


BOLD = _font_path(FONT_BOLD_CANDIDATES)
REG = _font_path(FONT_REG_CANDIDATES)


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(BOLD if bold else REG, size)


# ---------------------------------------------------------------- helpers
def lerp(a: tuple, b: tuple, t: float) -> tuple:
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def gradient(w: int, h: int, top: tuple, bottom: tuple, diagonal: bool = True) -> Image.Image:
    """Gradasi: buat kecil lalu perbesar (deterministik, cepat).

    Rentang kanal teal gelap sempit sehingga gradasi tampil sebagai
    faset diagonal halus — disengaja sebagai bahasa visual aset ini,
    dan menjaga ukuran PNG/GIF tetap kecil.
    """
    small = Image.new("RGB", (64, 64))
    px = small.load()
    for y in range(64):
        for x in range(64):
            t = (x + y) / 126 if diagonal else y / 63
            px[x, y] = lerp(top, bottom, t)
    return small.resize((w, h), Image.BICUBIC)


def rr(d: ImageDraw.ImageDraw, box, radius, **kw):
    # Pillow menolak radius yang melebihi setengah sisi terpendek.
    max_r = max(0, int(min(box[2] - box[0], box[3] - box[1]) // 2) - 1)
    d.rounded_rectangle(box, radius=max(0, min(radius, max_r)), **kw)


def text_w(d, s, f) -> float:
    return d.textlength(s, font=f)


def wrap(d, s, f, max_w) -> list[str]:
    lines, cur = [], ""
    for word in s.split():
        trial = f"{cur} {word}".strip()
        if text_w(d, trial, f) <= max_w or not cur:
            cur = trial
        else:
            lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines


def draw_text_block(d, xy, s, f, fill, max_w, leading=1.28):
    x, y = xy
    for line in wrap(d, s, f, max_w):
        d.text((x, y), line, font=f, fill=fill)
        y += f.size * leading
    return y


def pill(d, x, y, label, f, bg, fg, pad_x=18, pad_y=8):
    w = text_w(d, label, f) + pad_x * 2
    h = f.size + pad_y * 2
    rr(d, [x, y, x + w, y + h], h // 2, fill=bg)
    d.text((x + pad_x, y + pad_y - 2), label, font=f, fill=fg)
    return w, h


def radar_rings(d, cx, cy, radii, color, width, alpha_img=None):
    for r in radii:
        d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=color, width=width)


def sweep(d_img: Image.Image, cx, cy, r, angle_deg, color=(94, 234, 212, 90)):
    """Wedge sapuan radar transparan di atas gambar RGBA."""
    overlay = Image.new("RGBA", d_img.size, (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    od.pieslice([cx - r, cy - r, cx + r, cy + r], start=angle_deg - 55,
                end=angle_deg, fill=color)
    d_img.alpha_composite(overlay)


# ---------------------------------------------------------------- logo
def draw_logo_mark(img: Image.Image, x, y, size, radius_ratio=0.24, full_bleed=False):
    """Mark radar/kuota: cincin radar, sapuan, titik akun, busur kuota."""
    s = size
    tile = gradient(s, s, (13, 108, 100), (9, 72, 66)).convert("RGBA")
    mask = Image.new("L", (s, s), 0)
    md = ImageDraw.Draw(mask)
    if full_bleed:
        md.rectangle([0, 0, s, s], fill=255)
    else:
        md.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * radius_ratio), fill=255)
    tile.putalpha(mask)

    d = ImageDraw.Draw(tile)
    cx = cy = s / 2
    # busur kuota luar (mint, ~72%)
    r_out = s * 0.375
    d.arc([cx - r_out, cy - r_out, cx + r_out, cy + r_out], start=-90, end=170,
          fill=MINT, width=max(4, int(s * 0.045)))
    # cincin radar
    for r, col, wdt in [(0.30, (153, 246, 228), 0.028), (0.205, (153, 246, 228), 0.028)]:
        rr_ = s * r
        d.ellipse([cx - rr_, cy - rr_, cx + rr_, cy + rr_], outline=col,
                  width=max(3, int(s * wdt)))
    # sapuan
    sweep(tile, cx, cy, s * 0.30, -38, color=(94, 234, 212, 110))
    d = ImageDraw.Draw(tile)
    # garis sapuan
    ang = math.radians(-38)
    d.line([cx, cy, cx + s * 0.30 * math.cos(ang), cy + s * 0.30 * math.sin(ang)],
           fill=MINT, width=max(3, int(s * 0.03)))
    # titik-titik akun yang terpantau
    for dx, dy, r, col in [(-0.17, -0.13, 0.045, AMBER), (0.20, 0.10, 0.04, PAPER),
                           (-0.08, 0.20, 0.035, MINT)]:
        px, py, pr = cx + s * dx, cy + s * dy, s * r
        d.ellipse([px - pr, py - pr, px + pr, py + pr], fill=col)
    # pusat
    pr = s * 0.065
    d.ellipse([cx - pr, cy - pr, cx + pr, cy + pr], fill=PAPER)
    pr = s * 0.032
    d.ellipse([cx - pr, cy - pr, cx + pr, cy + pr], fill=TEAL_DARK)

    img.alpha_composite(tile, (int(x), int(y)))


LOGO_SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-labelledby="title desc">
  <title id="title">Pantau Akun Muse</title>
  <desc id="desc">Radar quota mark: concentric radar rings, a sweep, watched-account dots, and an outer quota arc.</desc>
  <defs>
    <linearGradient id="tile" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0d6c64"/>
      <stop offset="1" stop-color="#094842"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="123" fill="url(#tile)"/>
  <!-- outer quota arc (~72%) -->
  <path d="M 256 64 A 192 192 0 1 1 67 289" fill="none" stroke="#5eead4" stroke-width="23" stroke-linecap="round"/>
  <!-- radar rings -->
  <circle cx="256" cy="256" r="154" fill="none" stroke="#99f6e4" stroke-width="14"/>
  <circle cx="256" cy="256" r="105" fill="none" stroke="#99f6e4" stroke-width="14"/>
  <!-- sweep -->
  <path d="M 256 256 L 256 102 A 154 154 0 0 1 377 161 Z" fill="#5eead4" opacity="0.35"/>
  <line x1="256" y1="256" x2="377" y2="161" stroke="#5eead4" stroke-width="15" stroke-linecap="round"/>
  <!-- watched accounts -->
  <circle cx="169" cy="189" r="23" fill="#f59e0b"/>
  <circle cx="358" cy="307" r="20" fill="#ffffff"/>
  <circle cx="215" cy="358" r="18" fill="#5eead4"/>
  <!-- centre -->
  <circle cx="256" cy="256" r="33" fill="#ffffff"/>
  <circle cx="256" cy="256" r="16" fill="#094a44"/>
</svg>
"""

# ---------------------------------------------------------------- mascot
# "Panta" — penjaga kuota orisinal: badan kubah teal, mata lensa radar,
# antena berujung titik peringatan, perut pengukur kuota.
MASCOT_SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480" role="img" aria-labelledby="title desc">
  <title id="title">Panta, the Pantau Akun Muse mascot</title>
  <desc id="desc">An original friendly radar guardian with one big lens eye, an antenna, and a quota gauge on its belly.</desc>
  <defs>
    <linearGradient id="body" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#14b8a6"/>
      <stop offset="1" stop-color="#0f766e"/>
    </linearGradient>
  </defs>
  <!-- radar rings behind -->
  <circle cx="240" cy="238" r="196" fill="none" stroke="#99f6e4" stroke-width="10" stroke-dasharray="4 26" stroke-linecap="round"/>
  <circle cx="240" cy="238" r="158" fill="none" stroke="#ccfbf1" stroke-width="10"/>
  <!-- antenna -->
  <path d="M240 96 Q244 56 282 42" fill="none" stroke="#094a44" stroke-width="14" stroke-linecap="round"/>
  <circle cx="292" cy="40" r="22" fill="#f59e0b"/>
  <circle cx="285" cy="33" r="7" fill="#fffbeb"/>
  <!-- feet -->
  <ellipse cx="176" cy="424" rx="46" ry="20" fill="#094a44"/>
  <ellipse cx="304" cy="424" rx="46" ry="20" fill="#094a44"/>
  <!-- arms -->
  <path d="M112 292 Q64 316 58 362" fill="none" stroke="#0f766e" stroke-width="34" stroke-linecap="round"/>
  <path d="M368 292 Q424 262 428 206" fill="none" stroke="#0f766e" stroke-width="34" stroke-linecap="round"/>
  <circle cx="58" cy="368" r="24" fill="#14b8a6"/>
  <circle cx="428" cy="198" r="24" fill="#14b8a6"/>
  <!-- side pods (ears) -->
  <circle cx="104" cy="238" r="34" fill="#094a44"/>
  <circle cx="104" cy="238" r="16" fill="#5eead4"/>
  <circle cx="376" cy="238" r="34" fill="#094a44"/>
  <circle cx="376" cy="238" r="16" fill="#5eead4"/>
  <!-- body dome -->
  <path d="M104 400 L104 246 A136 136 0 0 1 376 246 L376 400 Q376 424 352 424 L128 424 Q104 424 104 400 Z" fill="url(#body)"/>
  <!-- belly panel -->
  <rect x="160" y="316" width="160" height="82" rx="41" fill="#f0fdfa"/>
  <!-- quota gauge on belly -->
  <path d="M196 372 A48 48 0 0 1 284 372" fill="none" stroke="#ccfbf1" stroke-width="17" stroke-linecap="round"/>
  <path d="M196 372 A48 48 0 0 1 262 330" fill="none" stroke="#f59e0b" stroke-width="17" stroke-linecap="round"/>
  <circle cx="240" cy="372" r="10" fill="#094a44"/>
  <!-- big radar-lens eye -->
  <circle cx="240" cy="218" r="72" fill="#ffffff"/>
  <circle cx="240" cy="218" r="72" fill="none" stroke="#094a44" stroke-width="8"/>
  <circle cx="240" cy="218" r="46" fill="none" stroke="#99f6e4" stroke-width="8"/>
  <path d="M240 218 L240 172 A46 46 0 0 1 276 192 Z" fill="#5eead4" opacity="0.55"/>
  <circle cx="240" cy="218" r="24" fill="#0f766e"/>
  <circle cx="240" cy="218" r="11" fill="#062f2c"/>
  <circle cx="252" cy="204" r="8" fill="#ffffff"/>
  <!-- blush + smile -->
  <ellipse cx="152" cy="292" rx="22" ry="12" fill="#fda4af" opacity="0.85"/>
  <ellipse cx="328" cy="292" rx="22" ry="12" fill="#fda4af" opacity="0.85"/>
  <path d="M220 296 Q240 314 260 296" fill="none" stroke="#062f2c" stroke-width="9" stroke-linecap="round"/>
</svg>
"""


def draw_mascot(img: Image.Image, cx, cy, size, wave=0.0, blink=False):
    """Versi raster Panta. size = lebar badan; wave 0..1 mengangkat tangan kanan."""
    u = size / 480.0  # satuan mengikuti viewBox SVG

    def X(v):
        return cx + (v - 240) * u

    def Y(v):
        return cy + (v - 240) * u

    def S(v):
        return v * u

    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    # cincin radar putus-putus di belakang
    for i in range(28):
        a = math.radians(i * 360 / 28)
        px, py = X(240) + S(196) * math.cos(a), Y(238) + S(196) * math.sin(a)
        r = S(6)
        d.ellipse([px - r, py - r, px + r, py + r], fill=(153, 246, 228, 255))
    d.ellipse([X(240 - 158), Y(238 - 158), X(240 + 158), Y(238 + 158)],
              outline=(204, 251, 241, 255), width=max(2, int(S(10))))
    # antena
    d.line([X(240), Y(96), X(262), Y(58), X(282), Y(42)], fill=TEAL_DARK + (255,),
           width=max(3, int(S(14))), joint="curve")
    for (vx, vy, vr, col) in [(292, 40, 22, AMBER), (285, 33, 7, (255, 251, 235))]:
        d.ellipse([X(vx - vr), Y(vy - vr), X(vx + vr), Y(vy + vr)], fill=col + (255,))
    # kaki
    for vx in (176, 304):
        d.ellipse([X(vx - 46), Y(404), X(vx + 46), Y(444)], fill=TEAL_DARK + (255,))
    # lengan kiri turun, kanan melambai sesuai `wave`
    d.line([X(112), Y(292), X(72), Y(330), X(58), Y(362)], fill=TEAL + (255,),
           width=max(4, int(S(34))), joint="curve")
    hand_y = 262 - wave * 64
    d.line([X(368), Y(292), X(412), Y(292 - wave * 40), X(428), Y(hand_y - 56)],
           fill=TEAL + (255,), width=max(4, int(S(34))), joint="curve")
    for (vx, vy) in [(58, 368), (428, hand_y - 64)]:
        r = S(24)
        d.ellipse([X(vx) - r, Y(vy) - r, X(vx) + r, Y(vy) + r], fill=(20, 184, 166, 255))
    # pod samping
    for vx in (104, 376):
        d.ellipse([X(vx - 34), Y(204), X(vx + 34), Y(272)], fill=TEAL_DARK + (255,))
        d.ellipse([X(vx - 16), Y(222), X(vx + 16), Y(254)], fill=MINT + (255,))
    # badan kubah (gradasi vertikal)
    body_mask = Image.new("L", img.size, 0)
    bm = ImageDraw.Draw(body_mask)
    bm.pieslice([X(104), Y(110), X(376), Y(382)], start=180, end=360, fill=255)
    bm.rounded_rectangle([X(104), Y(246), X(376), Y(424)], radius=S(24), fill=255)
    body_grad = gradient(img.width, img.height, (20, 184, 166), TEAL, diagonal=False)
    layer.paste(body_grad, (0, 0), body_mask)
    d = ImageDraw.Draw(layer)
    # panel perut + pengukur kuota
    rr(d, [X(160), Y(316), X(320), Y(398)], S(41), fill=(240, 253, 250, 255))
    d.arc([X(192), Y(324), X(288), Y(420)], start=180, end=360,
          fill=MINT_SOFT + (255,), width=max(3, int(S(17))))
    d.arc([X(192), Y(324), X(288), Y(420)], start=180, end=292,
          fill=AMBER + (255,), width=max(3, int(S(17))))
    d.ellipse([X(230), Y(362), X(250), Y(382)], fill=TEAL_DARK + (255,))
    # mata lensa radar
    if blink:
        d.arc([X(186), Y(196), X(294), Y(252)], start=15, end=165,
              fill=TEAL_DEEP + (255,), width=max(3, int(S(11))))
    else:
        d.ellipse([X(168), Y(146), X(312), Y(290)], fill=PAPER + (255,),
                  outline=TEAL_DARK + (255,), width=max(2, int(S(8))))
        d.ellipse([X(194), Y(172), X(286), Y(264)], outline=(153, 246, 228, 255),
                  width=max(2, int(S(8))))
        d.pieslice([X(194), Y(172), X(286), Y(264)], start=-90, end=-38,
                   fill=MINT + (140,))
        d.ellipse([X(216), Y(194), X(264), Y(242)], fill=TEAL + (255,))
        d.ellipse([X(229), Y(207), X(251), Y(229)], fill=TEAL_DEEP + (255,))
        d.ellipse([X(244), Y(196), X(260), Y(212)], fill=PAPER + (255,))
    # rona + senyum
    for vx in (152, 328):
        d.ellipse([X(vx - 22), Y(280), X(vx + 22), Y(304)], fill=(253, 164, 175, 215))
    d.arc([X(216), Y(282), X(264), Y(320)], start=25, end=155,
          fill=TEAL_DEEP + (255,), width=max(3, int(S(9))))
    img.alpha_composite(layer)


# ---------------------------------------------------------------- dashboard
# (label, email fiktif, % kuota tersisa, teks reset, warna status)
ACCOUNTS = [
    ("Alice — Work", "alice@example.com", 72, "Resets in 3d 4h", GREEN),
    ("Bob — Personal", "bob@example.com", 34, "Resets in 2h 14m", AMBER),
    ("Carol — Team", "carol@example.com", 9, "Resets tomorrow", CORAL),
    ("Dave — Lab", "dave@example.com", 58, "Resets in 5d 1h", TEAL),
]


def quota_bar(d, x, y, w, h, pct, color, animate=1.0):
    rr(d, [x, y, x + w, y + h], h // 2, fill=(231, 240, 237))
    fill_w = w * pct / 100 * animate
    if fill_w >= 4:
        # radius tidak boleh melebihi setengah lebar (Pillow menolaknya)
        rr(d, [x, y, x + fill_w, y + h], max(1, min(h // 2, int(fill_w // 2) - 1)),
           fill=color)


def account_card(d, x, y, w, account, scale=1.0, highlight=False, animate=1.0):
    label, email, pct, reset, color = account
    h = int(118 * scale)
    bg = AMBER_BG if highlight else PAPER
    border = AMBER if highlight else LINE
    rr(d, [x, y, x + w, y + h], int(24 * scale), fill=bg, outline=border,
       width=max(2, int(3 * scale)) if highlight else 2)
    pad = int(26 * scale)
    # avatar inisial
    av = int(56 * scale)
    d.ellipse([x + pad, y + pad - int(6 * scale), x + pad + av, y + pad - int(6 * scale) + av],
              fill=TEAL if not highlight else AMBER)
    initial = label[0]
    f_av = font(int(30 * scale), bold=True)
    tw = text_w(d, initial, f_av)
    d.text((x + pad + (av - tw) / 2, y + pad - int(6 * scale) + int(9 * scale)),
           initial, font=f_av, fill=PAPER)
    tx = x + pad + av + int(18 * scale)
    d.text((tx, y + int(18 * scale)), label, font=font(int(27 * scale), bold=True), fill=INK)
    d.text((tx, y + int(52 * scale)), email, font=font(int(22 * scale)), fill=GREY)
    pct_s = f"{pct}%"
    f_pct = font(int(34 * scale), bold=True)
    d.text((x + w - pad - text_w(d, pct_s, f_pct), y + int(16 * scale)),
           pct_s, font=f_pct, fill=color)
    left_s = "quota left"
    f_left = font(int(19 * scale))
    d.text((x + w - pad - text_w(d, left_s, f_left), y + int(58 * scale)),
           left_s, font=f_left, fill=GREY)
    bar_y = y + h - int(34 * scale)
    quota_bar(d, x + pad, bar_y, w - pad * 2 - int(190 * scale), int(14 * scale),
              pct, color, animate)
    f_reset = font(int(20 * scale))
    d.text((x + w - pad - text_w(d, reset, f_reset), bar_y - int(6 * scale)),
           reset, font=f_reset, fill=GREY)
    return h


def draw_phone(img, x, y, w, h, variant="dashboard", animate=1.0):
    """Mockup ponsel mobile-first. variant: dashboard | alert | peer.

    Selalu digambar pada kanvas desain 940px lalu di-resize ke ukuran
    tujuan, supaya tata letak identik di screenshot maupun GIF.
    """
    design_w = 680
    design_h = max(400, round(design_w * h / w))
    canvas = Image.new("RGBA", (design_w + 40, design_h + 48), (0, 0, 0, 0))
    _draw_phone_canvas(canvas, 0, 0, design_w, design_h, variant, animate)
    scaled = canvas.resize((int(w + 40 * w / design_w), int(h + 48 * h / design_h)),
                           Image.LANCZOS)
    img.alpha_composite(scaled, (int(x), int(y)))


def _draw_phone_canvas(img, x, y, w, h, variant="dashboard", animate=1.0):
    d = ImageDraw.Draw(img)
    # bayangan + bingkai
    rr(d, [x + 14, y + 22, x + w + 14, y + h + 22], 64, fill=(4, 30, 27, 90))
    rr(d, [x, y, x + w, y + h], 64, fill=INK)
    inset = 14
    sx, sy, sw, sh = x + inset, y + inset, w - inset * 2, h - inset * 2
    # layar
    screen = Image.new("RGBA", (int(sw), int(sh)), (0, 0, 0, 0))
    sd = ImageDraw.Draw(screen)
    rr(sd, [0, 0, sw - 1, sh - 1], 52, fill=(247, 250, 249, 255))
    # header aplikasi
    header_h = 148
    hdr = gradient(int(sw), header_h, TEAL, TEAL_DEEP).convert("RGBA")
    hdr_mask = Image.new("L", (int(sw), header_h), 0)
    ImageDraw.Draw(hdr_mask).rounded_rectangle(
        [0, 0, sw - 1, header_h + 52], radius=52, fill=255)
    hdr.putalpha(hdr_mask)
    screen.alpha_composite(hdr, (0, 0))
    sd = ImageDraw.Draw(screen)
    # notch
    rr(sd, [sw / 2 - 62, 16, sw / 2 + 62, 40], 12, fill=INK)
    draw_logo_mark(screen, 34, 58, 62, radius_ratio=0.3)
    sd = ImageDraw.Draw(screen)
    sd.text((112, 62), "Pantau Muse", font=font(33, bold=True), fill=PAPER)
    sd.text((112, 104), "4 accounts · all watched", font=font(22), fill=MINT_SOFT)
    # lonceng
    bx, by = sw - 78, 66
    sd.ellipse([bx, by, bx + 52, by + 52], fill=(255, 255, 255, 40))
    sd.pieslice([bx + 13, by + 10, bx + 39, by + 38], start=180, end=360, fill=PAPER)
    sd.rectangle([bx + 13, by + 24, bx + 39, by + 36], fill=PAPER)
    sd.ellipse([bx + 22, by + 38, bx + 30, by + 46], fill=PAPER)
    if variant == "alert":
        sd.ellipse([bx + 34, by - 4, bx + 56, by + 18], fill=CORAL)
        sd.text((bx + 40, by - 2), "1", font=font(17, bold=True), fill=PAPER)

    content_x, content_w = 30, sw - 60
    cy = header_h + 30
    if variant == "alert":
        # banner peringatan
        pop = 0.92 + 0.08 * animate
        bh = int(150 * pop)
        rr(sd, [content_x, cy, content_x + content_w, cy + bh], 28,
           fill=AMBER_BG, outline=AMBER, width=3)
        sd.ellipse([content_x + 24, cy + 26, content_x + 84, cy + 86], fill=AMBER)
        sd.text((content_x + 43, cy + 34), "!", font=font(40, bold=True), fill=PAPER)
        sd.text((content_x + 104, cy + 24), "Low quota alert",
                font=font(30, bold=True), fill=INK)
        draw_text_block(sd, (content_x + 104, cy + 64),
                        "carol@example.com is at 9% — resets tomorrow.",
                        font(23), INK_SOFT, content_w - 130, leading=1.25)
        cy += bh + 26
        sd.text((content_x, cy), "Needs attention", font=font(26, bold=True), fill=INK)
        cy += 48
        cy += account_card(sd, content_x, cy, content_w, ACCOUNTS[2],
                           scale=1.25, highlight=True, animate=animate) + 20
        for acc in (ACCOUNTS[0], ACCOUNTS[1], ACCOUNTS[3]):
            cy += account_card(sd, content_x, cy, content_w, acc,
                               scale=1.25, animate=animate) + 20
    elif variant == "peer":
        sd.text((content_x, cy), "Watching each other", font=font(30, bold=True), fill=INK)
        sd.text((content_x, cy + 44), "Every account keeps an eye on the rest.",
                font=font(23), fill=GREY)
        cy += 110
        # jaringan akun
        net_h = 430
        rr(sd, [content_x, cy, content_x + content_w, cy + net_h], 28,
           fill=PAPER, outline=LINE, width=2)
        cx, cyy = content_x + content_w / 2, cy + net_h / 2
        nodes = []
        for i, acc in enumerate(ACCOUNTS):
            a = math.radians(-90 + i * 90 + 18)
            nodes.append((cx + 185 * math.cos(a), cyy + 145 * math.sin(a), acc))
        for i in range(len(nodes)):
            for j in range(i + 1, len(nodes)):
                sd.line([nodes[i][:2], nodes[j][:2]], fill=(153, 246, 228), width=4)
        # denyut berjalan di garis
        for i in range(len(nodes)):
            x1, y1, _ = nodes[i]
            x2, y2, _ = nodes[(i + 1) % len(nodes)]
            t = (animate + i * 0.25) % 1.0
            px, py = x1 + (x2 - x1) * t, y1 + (y2 - y1) * t
            sd.ellipse([px - 9, py - 9, px + 9, py + 9], fill=AMBER)
        draw_logo_mark(screen, cx - 44, cyy - 44, 88)
        sd = ImageDraw.Draw(screen)
        for nx, ny, acc in nodes:
            sd.ellipse([nx - 40, ny - 40, nx + 40, ny + 40], fill=TEAL,
                       outline=PAPER, width=5)
            f_i = font(36, bold=True)
            sd.text((nx - text_w(sd, acc[0][0], f_i) / 2, ny - 24),
                    acc[0][0], font=f_i, fill=PAPER)
            f_p = font(22, bold=True)
            label = f"{acc[2]}%"
            rr(sd, [nx - 34, ny + 44, nx + 34, ny + 44 + 36], 18, fill=acc[4])
            sd.text((nx - text_w(sd, label, f_p) / 2, ny + 49),
                    label, font=f_p, fill=PAPER)
        cy += net_h + 26
        for acc in ACCOUNTS[:3]:
            cy += account_card(sd, content_x, cy, content_w, acc,
                               scale=1.25, animate=animate) + 20
    else:  # dashboard
        sd.text((content_x, cy), "Your accounts", font=font(30, bold=True), fill=INK)
        f_add = font(23, bold=True)
        pill_w = text_w(sd, "+ Add account", f_add) + 44
        pill(sd, content_x + content_w - pill_w, cy - 4, "+ Add account",
             f_add, TEAL, PAPER, pad_x=22, pad_y=10)
        cy += 58
        for acc in ACCOUNTS:
            cy += account_card(sd, content_x, cy, content_w, acc,
                               scale=1.25, animate=animate) + 20
        # ringkasan reset berikutnya
        rr(sd, [content_x, cy + 4, content_x + content_w, cy + 118], 28,
           fill=TEAL_DEEP)
        sd.text((content_x + 28, cy + 24), "Next reset", font=font(22), fill=MINT)
        sd.text((content_x + 28, cy + 54), "bob@example.com · in 2h 14m",
                font=font(27, bold=True), fill=PAPER)
        # grafik pemakaian 7 hari (demo)
        gy = cy + 148
        rr(sd, [content_x, gy, content_x + content_w, gy + 196], 28,
           fill=PAPER, outline=LINE, width=2)
        sd.text((content_x + 28, gy + 22), "Usage this week",
                font=font(25, bold=True), fill=INK)
        sd.text((content_x + content_w - 150, gy + 26), "all accounts",
                font=font(21), fill=GREY)
        heights = [0.42, 0.58, 0.5, 0.74, 0.66, 0.88, 0.61]
        bw = (content_w - 56 - 6 * 18) / 7
        for i, frac in enumerate(heights):
            bx = content_x + 28 + i * (bw + 18)
            bh = max(10.0, 92 * frac * animate)
            rr(sd, [bx, gy + 168 - bh, bx + bw, gy + 168], 10,
               fill=AMBER if i == 5 else TEAL)
        sd.text((content_x + 28, gy + 168 + 6), "Mon", font=font(18), fill=GREY)
        sd.text((content_x + content_w - 62, gy + 168 + 6), "Sun",
                font=font(18), fill=GREY)

    # bilah navigasi bawah
    nav_y = sh - 96
    sd.rectangle([0, nav_y, sw, sh], fill=PAPER)
    sd.line([0, nav_y, sw, nav_y], fill=LINE, width=2)
    tabs = [("Home", variant == "dashboard"), ("Alerts", variant == "alert"),
            ("Peers", variant == "peer"), ("Settings", False)]
    for i, (label, active) in enumerate(tabs):
        tx = sw * (i + 0.5) / 4
        col = TEAL if active else GREY
        sd.ellipse([tx - 13, nav_y + 16, tx + 13, nav_y + 42], outline=col, width=4)
        if active:
            sd.ellipse([tx - 5, nav_y + 24, tx + 5, nav_y + 34], fill=col)
        f_t = font(20, bold=active)
        sd.text((tx - text_w(sd, label, f_t) / 2, nav_y + 50), label, font=f_t, fill=col)

    img.alpha_composite(screen, (int(sx), int(sy)))


# ---------------------------------------------------------------- scenes
def bg_with_radar(w, h, sweep_angle=-38):
    img = gradient(w, h, TEAL_DARK, TEAL_DEEP).convert("RGBA")
    d = ImageDraw.Draw(img)
    cx, cy = int(w * 0.86), int(h * 0.16)
    for r in (int(h * 0.28), int(h * 0.46), int(h * 0.66)):
        d.ellipse([cx - r, cy - r, cx + r, cy + r],
                  outline=(45, 150, 140), width=max(3, h // 160))
    sweep(img, cx, cy, int(h * 0.66), sweep_angle, color=(94, 234, 212, 46))
    d = ImageDraw.Draw(img)
    for dx, dy, r, col in [(-0.34, 0.30, 10, AMBER), (0.06, 0.52, 8, MINT),
                           (-0.52, 0.62, 7, PAPER)]:
        px, py = cx + dx * h, cy + dy * h
        d.ellipse([px - r, py - r, px + r, py + r], fill=col)
    return img


def feature_chips(d, x, y, labels, f):
    for label in labels:
        w, h = pill(d, x, y, label, f, (17, 94, 86), MINT_SOFT,
                    pad_x=22, pad_y=11)
        x += w + 18
    return y + h


def make_banner() -> Image.Image:
    W, H = 1600, 500
    SS = 2
    img = bg_with_radar(W * SS, H * SS)
    d = ImageDraw.Draw(img)
    draw_logo_mark(img, 90 * SS, 92 * SS, 150 * SS)
    d = ImageDraw.Draw(img)
    d.text((272 * SS, 104 * SS), NAME, font=font(76 * SS, bold=True), fill=PAPER)
    draw_text_block(d, (276 * SS, 196 * SS), TAGLINE, font(33 * SS),
                    MINT_SOFT, 880 * SS, leading=1.32)
    feature_chips(d, 276 * SS, 356 * SS,
                  ["Self-hostable", "Mobile-first PWA", "Open source"],
                  font(26 * SS, bold=True))
    draw_mascot(img, 1375 * SS, 252 * SS, 392 * SS, wave=0.85)
    return img.convert("RGB").resize((W, H), Image.LANCZOS)


def make_social() -> Image.Image:
    W, H = 1280, 640
    SS = 2
    img = bg_with_radar(W * SS, H * SS)
    d = ImageDraw.Draw(img)
    draw_logo_mark(img, 84 * SS, 76 * SS, 118 * SS)
    d = ImageDraw.Draw(img)
    d.text((228 * SS, 88 * SS), NAME, font=font(58 * SS, bold=True), fill=PAPER)
    d.text((232 * SS, 158 * SS), "Quota radar for your Muse accounts",
           font=font(29 * SS), fill=MINT)
    draw_text_block(d, (88 * SS, 268 * SS), TAGLINE, font(36 * SS),
                    MINT_SOFT, 700 * SS, leading=1.35)
    feature_chips(d, 88 * SS, 470 * SS,
                  ["Self-hostable", "Open source"], font(26 * SS, bold=True))
    draw_mascot(img, 1028 * SS, 318 * SS, 436 * SS, wave=0.85)
    return img.convert("RGB").resize((W, H), Image.LANCZOS)


def make_screenshot() -> Image.Image:
    W, H = 1600, 1100
    SS = 2
    img = gradient(W * SS, H * SS, (240, 253, 250), (204, 251, 241)).convert("RGBA")
    d = ImageDraw.Draw(img)
    # lingkaran radar dekoratif kanan atas
    cx, cy = int(W * SS * 0.94), int(H * SS * 0.02)
    for r in (300, 520, 760):
        d.ellipse([cx - r * SS // 2, cy - r * SS // 2, cx + r * SS // 2, cy + r * SS // 2],
                  outline=(153, 246, 228), width=4 * SS)
    # ponsel
    draw_phone(img, 150 * SS, 70 * SS, 470 * SS, 960 * SS, "dashboard")
    # teks kanan
    d = ImageDraw.Draw(img)
    tx = 760 * SS
    draw_logo_mark(img, tx, 120 * SS, 84 * SS)
    d = ImageDraw.Draw(img)
    d.text((tx + 104 * SS, 132 * SS), NAME, font=font(44 * SS, bold=True), fill=INK)
    y = draw_text_block(d, (tx, 244 * SS),
                        "Every account, one glance: quota left, reset "
                        "countdowns, and a nudge before you run dry.",
                        font(32 * SS), INK_SOFT, 680 * SS, leading=1.35)
    bullets = [
        ("Quota at a glance", "Per-account bars with reset times — no tab-hopping."),
        ("Low-quota alerts", "Get warned while there is still time to switch."),
        ("Accounts watch each other", "Peer monitoring, so one sleepy account "
                                      "never goes unnoticed."),
    ]
    y += 34 * SS
    for title, body in bullets:
        d.ellipse([tx, y + 6 * SS, tx + 34 * SS, y + 40 * SS], fill=TEAL)
        d.line([tx + 9 * SS, y + 23 * SS, tx + 15 * SS, y + 30 * SS,
                tx + 26 * SS, y + 15 * SS], fill=PAPER, width=5 * SS, joint="curve")
        d.text((tx + 54 * SS, y), title, font=font(31 * SS, bold=True), fill=INK)
        y = draw_text_block(d, (tx + 54 * SS, y + 44 * SS), body,
                            font(26 * SS), GREY, 540 * SS, leading=1.3)
        y += 30 * SS
    d.text((tx, H * SS - 92 * SS), "Demo data — fictional accounts only.",
           font=font(23 * SS), fill=GREY)
    draw_mascot(img, 1386 * SS, 906 * SS, 300 * SS, wave=0.7)
    return img.convert("RGB").resize((W, H), Image.LANCZOS)


# ---------------------------------------------------------------- gif
def gif_scene(variant: str, t: float, frame: int) -> Image.Image:
    """Satu frame GIF 880x550 (digambar 2x). t = progres adegan 0..1."""
    W, H, SS = 880, 550, 2
    ease = 1 - (1 - t) ** 3
    img = bg_with_radar(W * SS, H * SS, sweep_angle=-90 + frame * 9)
    d = ImageDraw.Draw(img)
    # judul adegan
    titles = {
        "dashboard": ("1 · One dashboard", "Quota and resets for every account you own."),
        "alert": ("2 · Low-quota alert", "A nudge before an account runs dry."),
        "peer": ("3 · Peer watch",
                 "Accounts watch each other, so none goes unnoticed."),
    }
    title, sub = titles[variant]
    draw_logo_mark(img, 56 * SS, 48 * SS, 64 * SS)
    d = ImageDraw.Draw(img)
    d.text((140 * SS, 50 * SS), NAME, font=font(30 * SS, bold=True), fill=PAPER)
    d.text((140 * SS, 92 * SS), title, font=font(38 * SS, bold=True), fill=MINT)
    draw_text_block(d, (60 * SS, 168 * SS), sub, font(26 * SS), MINT_SOFT,
                    400 * SS, leading=1.35)
    blink = frame % 24 in (0, 1)
    draw_mascot(img, 215 * SS, 405 * SS, 300 * SS,
                wave=0.5 + 0.5 * math.sin(frame * 0.55), blink=blink)
    # ponsel meluncur masuk dari kanan
    slide = int((1 - ease) * 90 * SS)
    draw_phone(img, 548 * SS + slide, 12 * SS, 272 * SS, 526 * SS,
               variant, animate=ease if variant != "peer" else t)
    return img.convert("RGB").resize((W, H), Image.LANCZOS)


def make_gif(path: Path):
    frames: list[Image.Image] = []
    per_scene = 16
    frame_no = 0
    for variant in ("dashboard", "alert", "peer"):
        for i in range(per_scene):
            t = i / (per_scene - 1)
            frames.append(gif_scene(variant, t, frame_no))
            frame_no += 1
    # tahan frame terakhir tiap adegan terasa lewat durasi per-frame
    durations = [110] * len(frames)
    for idx in (per_scene - 1, per_scene * 2 - 1, per_scene * 3 - 1):
        durations[idx] = 650
    frames = [f.quantize(colors=160, method=Image.Quantize.MEDIANCUT,
                         dither=Image.Dither.NONE) for f in frames]
    frames[0].save(path, save_all=True, append_images=frames[1:],
                   duration=durations, loop=0, optimize=True)


# ---------------------------------------------------------------- icons
def make_icons():
    (STATIC / "icon.svg").write_text(LOGO_SVG, encoding="utf-8")
    for name, size, maskable in [("icon-192.png", 192, False),
                                 ("icon-512.png", 512, False),
                                 ("icon-maskable-512.png", 512, True)]:
        SS = 2
        img = Image.new("RGBA", (size * SS, size * SS), (0, 0, 0, 0))
        if maskable:
            # full-bleed, mark diperkecil ke zona aman maskable
            bg = gradient(size * SS, size * SS, (13, 108, 100), (9, 72, 66)).convert("RGBA")
            img.alpha_composite(bg)
            inner = int(size * SS * 0.78)
            draw_logo_mark(img, (size * SS - inner) // 2, (size * SS - inner) // 2,
                           inner, radius_ratio=0.5)
        else:
            draw_logo_mark(img, 0, 0, size * SS)
        icon = img.resize((size, size), Image.LANCZOS)
        icon.quantize(colors=256, method=Image.Quantize.FASTOCTREE).save(
            STATIC / name, optimize=True)


def main():
    ASSETS.mkdir(parents=True, exist_ok=True)
    (ASSETS / "logo.svg").write_text(LOGO_SVG, encoding="utf-8")
    (ASSETS / "mascot.svg").write_text(MASCOT_SVG, encoding="utf-8")
    make_banner().save(ASSETS / "banner.png", optimize=True)
    make_social().save(ASSETS / "social-preview.png", optimize=True)
    make_screenshot().save(ASSETS / "screenshot-dashboard.png", optimize=True)
    make_gif(ASSETS / "demo.gif")
    make_icons()
    for p in sorted(ASSETS.iterdir()):
        print(f"docs/assets/{p.name}  {p.stat().st_size} bytes")
    for name in ("icon.svg", "icon-192.png", "icon-512.png", "icon-maskable-512.png"):
        p = STATIC / name
        print(f"static/{name}  {p.stat().st_size} bytes")


if __name__ == "__main__":
    main()
