#!/usr/bin/env python3
"""Membuat aset branding open-source Musang Online secara deterministik.

Semua data pada gambar adalah demo fiktif (alice@example.com, dst.).
Maskot musang (civet) penjaga malam dan logo wajah musang di berkas ini orisinal;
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

NAME = "Musang Online"
TAGLINE = (
    "Muse you musti liat, Muse watcher — multi-account Muse quota watch: "
    "weekly usage, additional tokens, reset countdowns & mutual alerts."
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
FUR = (146, 104, 64)       # cokelat musang
FUR_DARK = (84, 56, 36)    # topeng musang
FUR_LIGHT = (237, 220, 196)  # krem wajah/perut
NOSE = (43, 30, 24)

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
    """Mark Musang Online: wajah musang (civet) bermata awas + busur kuota."""
    s = size
    tile = gradient(s, s, (13, 108, 100), (6, 47, 44)).convert("RGBA")
    mask = Image.new("L", (s, s), 0)
    md = ImageDraw.Draw(mask)
    if full_bleed:
        md.rectangle([0, 0, s, s], fill=255)
    else:
        md.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * radius_ratio), fill=255)
    tile.putalpha(mask)
    d = ImageDraw.Draw(tile)
    cx = cy = s / 2
    # bintang malam
    for dx, dy, r in [(-0.36, -0.34, 0.016), (0.34, -0.38, 0.02), (0.40, 0.30, 0.014),
                      (-0.40, 0.24, 0.014)]:
        px, py, pr = cx + s * dx, cy + s * dy, s * r
        d.ellipse([px - pr, py - pr, px + pr, py + pr], fill=MINT_SOFT)
    # busur kuota luar (mint, ~72%)
    r_out = s * 0.415
    d.arc([cx - r_out, cy - r_out, cx + r_out, cy + r_out], start=-90, end=170,
          fill=MINT, width=max(4, int(s * 0.04)))
    # telinga runcing
    for sign in (-1, 1):
        ex = cx + sign * s * 0.21
        d.polygon([(ex - s * 0.11, cy - s * 0.16), (ex + sign * s * 0.05, cy - s * 0.40),
                   (ex + s * 0.12, cy - s * 0.13)], fill=FUR_DARK)
        d.polygon([(ex - s * 0.045, cy - s * 0.19), (ex + sign * s * 0.035, cy - s * 0.32),
                   (ex + s * 0.06, cy - s * 0.17)], fill=(253, 186, 190))
    # wajah
    fw, fh = s * 0.62, s * 0.56
    d.ellipse([cx - fw / 2, cy - fh / 2, cx + fw / 2, cy + fh / 2], fill=FUR)
    # topeng gelap khas musang melintasi mata
    d.chord([cx - fw / 2, cy - fh * 0.34, cx + fw / 2, cy + fh * 0.30],
            start=0, end=180, fill=FUR_DARK)
    d.rectangle([cx - fw / 2, cy - fh * 0.34, cx + fw / 2, cy - fh * 0.02], fill=FUR_DARK)
    # moncong krem runcing
    d.polygon([(cx - s * 0.17, cy + s * 0.02), (cx + s * 0.17, cy + s * 0.02),
               (cx, cy + s * 0.30)], fill=FUR_LIGHT)
    d.ellipse([cx - s * 0.055, cy + s * 0.13, cx + s * 0.055, cy + s * 0.21], fill=NOSE)
    d.arc([cx - s * 0.07, cy + s * 0.16, cx, cy + s * 0.27], start=20, end=160,
          fill=FUR_DARK, width=max(2, int(s * 0.016)))
    d.arc([cx, cy + s * 0.16, cx + s * 0.07, cy + s * 0.27], start=20, end=160,
          fill=FUR_DARK, width=max(2, int(s * 0.016)))
    # mata amber besar bermata awas + kilau
    for sign in (-1, 1):
        ex, ey, er = cx + sign * s * 0.155, cy - s * 0.085, s * 0.075
        d.ellipse([ex - er, ey - er, ex + er, ey + er], fill=AMBER)
        pr = er * 0.52
        d.ellipse([ex - pr, ey - pr, ex + pr, ey + pr], fill=NOSE)
        hr = er * 0.30
        d.ellipse([ex + er * 0.18 - hr, ey - er * 0.42 - hr,
                   ex + er * 0.18 + hr, ey - er * 0.42 + hr], fill=PAPER)
    img.alpha_composite(tile, (int(x), int(y)))


LOGO_SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-labelledby="title desc">
  <title id="title">Musang Online</title>
  <desc id="desc">A wide-eyed civet (musang) night-watchman face with a dark mask, amber eyes, and an outer quota arc.</desc>
  <defs>
    <linearGradient id="tile" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0d6c64"/>
      <stop offset="1" stop-color="#062f2c"/>
    </linearGradient>
    <clipPath id="face"><ellipse cx="256" cy="256" rx="159" ry="143"/></clipPath>
  </defs>
  <rect width="512" height="512" rx="123" fill="url(#tile)"/>
  <circle cx="72" cy="82" r="8" fill="#ccfbf1"/>
  <circle cx="430" cy="62" r="10" fill="#ccfbf1"/>
  <circle cx="461" cy="410" r="7" fill="#ccfbf1"/>
  <circle cx="51" cy="379" r="7" fill="#ccfbf1"/>
  <!-- outer quota arc (~72%) -->
  <path d="M 256 44 A 212 212 0 1 1 47 293" fill="none" stroke="#5eead4" stroke-width="20" stroke-linecap="round"/>
  <!-- pointy ears -->
  <polygon points="92,174 123,51 210,189" fill="#543824"/>
  <polygon points="420,174 389,51 302,189" fill="#543824"/>
  <polygon points="125,159 141,92 187,169" fill="#fdbabe"/>
  <polygon points="387,159 371,92 325,169" fill="#fdbabe"/>
  <!-- face -->
  <ellipse cx="256" cy="256" rx="159" ry="143" fill="#926840"/>
  <g clip-path="url(#face)">
    <rect x="97" y="159" width="318" height="92" fill="#543824"/>
  </g>
  <!-- cream muzzle -->
  <polygon points="169,266 343,266 256,410" fill="#eddcc4"/>
  <ellipse cx="256" cy="343" rx="28" ry="20" fill="#2b1e18"/>
  <path d="M220 368 A36 28 0 0 0 256 392" fill="none" stroke="#543824" stroke-width="8" stroke-linecap="round"/>
  <path d="M292 368 A36 28 0 0 1 256 392" fill="none" stroke="#543824" stroke-width="8" stroke-linecap="round"/>
  <!-- wide amber eyes -->
  <circle cx="177" cy="212" r="38" fill="#f59e0b"/>
  <circle cx="335" cy="212" r="38" fill="#f59e0b"/>
  <circle cx="177" cy="212" r="20" fill="#2b1e18"/>
  <circle cx="335" cy="212" r="20" fill="#2b1e18"/>
  <circle cx="190" cy="196" r="11" fill="#ffffff"/>
  <circle cx="348" cy="196" r="11" fill="#ffffff"/>
</svg>
"""

# ---------------------------------------------------------------- mascot
# Musang penjaga malam orisinal: topeng gelap, mata amber awas,
# ekor bergaris melengkung, perut pengukur kuota.
MASCOT_SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480" role="img" aria-labelledby="title desc">
  <title id="title">Musang, the Musang Online mascot</title>
  <desc id="desc">An original friendly civet night-watchman with a dark mask, wide amber eyes, a striped curling tail, and a quota gauge on its belly.</desc>
  <defs>
    <linearGradient id="fur" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#a87c4f"/>
      <stop offset="1" stop-color="#926840"/>
    </linearGradient>
  </defs>
  <!-- night sky dots + moon -->
  <circle cx="52" cy="70" r="6" fill="#99f6e4"/>
  <circle cx="110" cy="38" r="4" fill="#ccfbf1"/>
  <circle cx="428" cy="52" r="5" fill="#99f6e4"/>
  <path d="M412 96 A34 34 0 1 1 412 164 A27 27 0 1 0 412 96 Z" fill="#fde68a"/>
  <!-- striped curling tail -->
  <path d="M330 402 Q452 392 438 268 Q430 196 372 186" fill="none" stroke="#926840" stroke-width="52" stroke-linecap="round"/>
  <path d="M392 386 Q430 366 436 322" fill="none" stroke="#543824" stroke-width="52" stroke-dasharray="26 44" stroke-linecap="round"/>
  <path d="M438 268 Q430 196 372 186" fill="none" stroke="#543824" stroke-width="52" stroke-dasharray="24 52" stroke-linecap="round"/>
  <!-- feet -->
  <ellipse cx="168" cy="434" rx="50" ry="20" fill="#543824"/>
  <ellipse cx="296" cy="434" rx="50" ry="20" fill="#543824"/>
  <!-- arms: left down, right waving -->
  <path d="M128 300 Q76 330 66 378" fill="none" stroke="#926840" stroke-width="38" stroke-linecap="round"/>
  <circle cx="64" cy="386" r="26" fill="#543824"/>
  <path d="M336 296 Q398 262 404 196" fill="none" stroke="#926840" stroke-width="38" stroke-linecap="round"/>
  <circle cx="406" cy="186" r="27" fill="#543824"/>
  <!-- body -->
  <path d="M116 420 L116 282 A116 116 0 0 1 348 282 L348 420 Q348 444 324 444 L140 444 Q116 444 116 420 Z" fill="url(#fur)"/>
  <!-- belly -->
  <ellipse cx="232" cy="366" rx="76" ry="66" fill="#eddcc4"/>
  <!-- quota gauge on belly -->
  <path d="M188 392 A48 48 0 0 1 276 392" fill="none" stroke="#ccfbf1" stroke-width="16" stroke-linecap="round"/>
  <path d="M188 392 A48 48 0 0 1 254 350" fill="none" stroke="#f59e0b" stroke-width="16" stroke-linecap="round"/>
  <circle cx="232" cy="392" r="10" fill="#543824"/>
  <!-- ears -->
  <polygon points="118,168 142,58 216,140" fill="#543824"/>
  <polygon points="346,168 322,58 248,140" fill="#543824"/>
  <polygon points="145,150 158,92 196,138" fill="#fdbabe"/>
  <polygon points="319,150 306,92 268,138" fill="#fdbabe"/>
  <!-- head -->
  <ellipse cx="232" cy="212" rx="128" ry="112" fill="url(#fur)"/>
  <!-- dark civet mask -->
  <path d="M104 196 A128 112 0 0 1 360 196 L360 232 A128 60 0 0 1 104 232 Z" fill="#543824"/>
  <!-- cream muzzle -->
  <polygon points="166,238 298,238 232,332" fill="#eddcc4"/>
  <ellipse cx="232" cy="292" rx="24" ry="17" fill="#2b1e18"/>
  <path d="M202 312 A30 24 0 0 0 232 330" fill="none" stroke="#543824" stroke-width="8" stroke-linecap="round"/>
  <path d="M262 312 A30 24 0 0 1 232 330" fill="none" stroke="#543824" stroke-width="8" stroke-linecap="round"/>
  <!-- whiskers -->
  <path d="M150 282 L96 272 M152 300 L102 304 M314 282 L368 272 M312 300 L362 304" stroke="#eddcc4" stroke-width="5" stroke-linecap="round"/>
  <!-- wide amber eyes -->
  <circle cx="172" cy="202" r="31" fill="#f59e0b"/>
  <circle cx="292" cy="202" r="31" fill="#f59e0b"/>
  <circle cx="172" cy="202" r="16" fill="#2b1e18"/>
  <circle cx="292" cy="202" r="16" fill="#2b1e18"/>
  <circle cx="183" cy="189" r="9" fill="#ffffff"/>
  <circle cx="303" cy="189" r="9" fill="#ffffff"/>
  <!-- blush -->
  <ellipse cx="132" cy="262" rx="20" ry="11" fill="#fda4af" opacity="0.8"/>
  <ellipse cx="332" cy="262" rx="20" ry="11" fill="#fda4af" opacity="0.8"/>
</svg>
"""


def draw_mascot(img: Image.Image, cx, cy, size, wave=0.0, blink=False):
    """Versi raster musang penjaga malam. size = lebar badan; wave 0..1."""
    u = size / 480.0

    def X(v):
        return cx + (v - 240) * u

    def Y(v):
        return cy + (v - 240) * u

    def S(v):
        return v * u

    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    # bintang + bulan sabit
    for vx, vy, vr, col in [(52, 70, 6, (153, 246, 228)), (110, 38, 4, MINT_SOFT),
                            (428, 52, 5, (153, 246, 228))]:
        d.ellipse([X(vx - vr), Y(vy - vr), X(vx + vr), Y(vy + vr)], fill=col + (255,))
    d.ellipse([X(378), Y(96), X(446), Y(164)], fill=(253, 230, 138, 255))
    d.ellipse([X(398), Y(88), X(458), Y(156)], fill=(0, 0, 0, 0))
    # ekor bergaris melengkung (segmen cokelat/gelap bergantian)
    tail_pts = [(330, 402), (400, 396), (436, 340), (438, 268), (416, 212), (372, 186)]
    for i in range(len(tail_pts) - 1):
        col = FUR if i % 2 == 0 else FUR_DARK
        d.line([X(tail_pts[i][0]), Y(tail_pts[i][1]),
                X(tail_pts[i + 1][0]), Y(tail_pts[i + 1][1])],
               fill=col + (255,), width=max(4, int(S(52))), joint="curve")
        vx, vy = tail_pts[i + 1]
        r = S(26)
        d.ellipse([X(vx) - r, Y(vy) - r, X(vx) + r, Y(vy) + r], fill=col + (255,))
    # kaki
    for vx in (168, 296):
        d.ellipse([X(vx - 50), Y(414), X(vx + 50), Y(454)], fill=FUR_DARK + (255,))
    # lengan
    d.line([X(128), Y(300), X(88), Y(340), X(66), Y(378)], fill=FUR + (255,),
           width=max(4, int(S(38))), joint="curve")
    hand_y = 262 - wave * 76
    d.line([X(336), Y(296), X(392), Y(296 - wave * 44), X(404), Y(hand_y - 66)],
           fill=FUR + (255,), width=max(4, int(S(38))), joint="curve")
    for vx, vy in [(64, 386), (406, hand_y - 76)]:
        r = S(26)
        d.ellipse([X(vx) - r, Y(vy) - r, X(vx) + r, Y(vy) + r], fill=FUR_DARK + (255,))
    # badan
    body_mask = Image.new("L", img.size, 0)
    bm = ImageDraw.Draw(body_mask)
    bm.pieslice([X(116), Y(166), X(348), Y(398)], start=180, end=360, fill=255)
    bm.rounded_rectangle([X(116), Y(282), X(348), Y(444)], radius=S(24), fill=255)
    body_grad = gradient(img.width, img.height, (168, 124, 79), FUR, diagonal=False)
    layer.paste(body_grad, (0, 0), body_mask)
    d = ImageDraw.Draw(layer)
    # perut + pengukur kuota
    d.ellipse([X(156), Y(300), X(308), Y(432)], fill=FUR_LIGHT + (255,))
    d.arc([X(184), Y(344), X(280), Y(440)], start=180, end=360,
          fill=MINT_SOFT + (255,), width=max(3, int(S(16))))
    d.arc([X(184), Y(344), X(280), Y(440)], start=180, end=292,
          fill=AMBER + (255,), width=max(3, int(S(16))))
    d.ellipse([X(222), Y(382), X(242), Y(402)], fill=FUR_DARK + (255,))
    # telinga
    for pts, inner in [([(118, 168), (142, 58), (216, 140)], [(145, 150), (158, 92), (196, 138)]),
                       ([(346, 168), (322, 58), (248, 140)], [(319, 150), (306, 92), (268, 138)])]:
        d.polygon([(X(a), Y(b)) for a, b in pts], fill=FUR_DARK + (255,))
        d.polygon([(X(a), Y(b)) for a, b in inner], fill=(253, 186, 190, 255))
    # kepala
    head_mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(head_mask).ellipse([X(104), Y(100), X(360), Y(324)], fill=255)
    head_grad = gradient(img.width, img.height, (168, 124, 79), FUR, diagonal=False)
    layer.paste(head_grad, (0, 0), head_mask)
    d = ImageDraw.Draw(layer)
    # topeng gelap (dipotong bentuk kepala)
    mask_layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    md = ImageDraw.Draw(mask_layer)
    md.rectangle([X(104), Y(150), X(360), Y(238)], fill=FUR_DARK + (255,))
    mask_layer.putalpha(Image.composite(mask_layer.split()[3],
                                        Image.new("L", img.size, 0), head_mask))
    layer.alpha_composite(mask_layer)
    d = ImageDraw.Draw(layer)
    # moncong krem + hidung + senyum + kumis
    d.polygon([(X(166), Y(238)), (X(298), Y(238)), (X(232), Y(332))], fill=FUR_LIGHT + (255,))
    d.ellipse([X(208), Y(275), X(256), Y(309)], fill=NOSE + (255,))
    d.arc([X(202), Y(298), X(232), Y(334)], start=25, end=155,
          fill=FUR_DARK + (255,), width=max(3, int(S(8))))
    d.arc([X(232), Y(298), X(262), Y(334)], start=25, end=155,
          fill=FUR_DARK + (255,), width=max(3, int(S(8))))
    for a, b, c, e in [(150, 282, 96, 272), (152, 300, 102, 304),
                       (314, 282, 368, 272), (312, 300, 362, 304)]:
        d.line([X(a), Y(b), X(c), Y(e)], fill=FUR_LIGHT + (255,),
               width=max(2, int(S(5))))
    # mata amber awas / kedip
    if blink:
        for vx in (172, 292):
            d.arc([X(vx - 30), Y(184), X(vx + 30), Y(224)], start=15, end=165,
                  fill=FUR_LIGHT + (255,), width=max(3, int(S(10))))
    else:
        for vx in (172, 292):
            d.ellipse([X(vx - 31), Y(171), X(vx + 31), Y(233)], fill=AMBER + (255,))
            d.ellipse([X(vx - 16), Y(186), X(vx + 16), Y(218)], fill=NOSE + (255,))
            d.ellipse([X(vx + 2), Y(180), X(vx + 20), Y(198)], fill=PAPER + (255,))
    for vx in (132, 332):
        d.ellipse([X(vx - 20), Y(251), X(vx + 20), Y(273)], fill=(253, 164, 175, 205))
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
    sd.text((112, 62), "Musang Online", font=font(33, bold=True), fill=PAPER)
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
    d.text((232 * SS, 158 * SS), "Muse you musti liat, Muse watcher",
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
        "peer": ("3 · Mutual watch",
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
