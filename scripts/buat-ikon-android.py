#!/usr/bin/env python3
"""Membuat ikon launcher + splash Android dari ikon PWA yang sudah ada.

Sumber artwork: static/icon-512.png (sudut membulat) dan
static/icon-maskable-512.png (full-bleed), hasil scripts/buat-aset-oss.py.
Python + Pillow mengikuti preseden script aset tersebut; tidak ada
dependensi baru di package.json.

Regenerasi (dari root repo):
    python3 scripts/buat-ikon-android.py

Keluaran: android/app/src/main/res/mipmap-*/ic_launcher*.png dan
android/app/src/main/res/drawable*/splash.png
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "android" / "app" / "src" / "main" / "res"
TEAL = (15, 118, 110, 255)  # #0f766e, selaras theme_color PWA

DENSITIES = {  # nama folder: (launcher px, foreground adaptif px)
    "mdpi": (48, 108),
    "hdpi": (72, 162),
    "xhdpi": (96, 216),
    "xxhdpi": (144, 324),
    "xxxhdpi": (192, 432),
}
SPLASH_PORT = {
    "mdpi": (320, 480),
    "hdpi": (480, 800),
    "xhdpi": (720, 1280),
    "xxhdpi": (960, 1600),
    "xxxhdpi": (1280, 1920),
}


def circle_mask(size: int) -> Image.Image:
    mask = Image.new("L", (size * 4, size * 4), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size * 4, size * 4), fill=255)
    return mask.resize((size, size), Image.LANCZOS)


def main() -> None:
    rounded = Image.open(ROOT / "static" / "icon-512.png").convert("RGBA")
    full_bleed = Image.open(ROOT / "static" / "icon-maskable-512.png").convert("RGBA")

    for density, (launcher, foreground) in DENSITIES.items():
        folder = RES / f"mipmap-{density}"
        folder.mkdir(parents=True, exist_ok=True)
        rounded.resize((launcher, launcher), Image.LANCZOS).save(
            folder / "ic_launcher.png"
        )
        round_icon = full_bleed.resize((launcher, launcher), Image.LANCZOS)
        round_icon.putalpha(circle_mask(launcher))
        round_icon.save(folder / "ic_launcher_round.png")
        # Foreground adaptif: artwork di zona aman tengah (~66% kanvas),
        # latar diisi warna ic_launcher_background oleh sistem.
        canvas = Image.new("RGBA", (foreground, foreground), (0, 0, 0, 0))
        inner = round(foreground * 0.66)
        art = rounded.resize((inner, inner), Image.LANCZOS)
        offset = (foreground - inner) // 2
        canvas.alpha_composite(art, (offset, offset))
        canvas.save(folder / "ic_launcher_foreground.png")
        print(f"mipmap-{density}: launcher {launcher}px, foreground {foreground}px")

    for density, (width, height) in SPLASH_PORT.items():
        for orientation, size in (("port", (width, height)), ("land", (height, width))):
            folder = RES / f"drawable-{orientation}-{density}"
            folder.mkdir(parents=True, exist_ok=True)
            splash = Image.new("RGBA", size, TEAL)
            icon_size = min(size) // 3
            icon = rounded.resize((icon_size, icon_size), Image.LANCZOS)
            splash.alpha_composite(
                icon, ((size[0] - icon_size) // 2, (size[1] - icon_size) // 2)
            )
            splash.convert("RGB").save(folder / "splash.png")
    # drawable/splash.png adalah fallback tanpa kualifikasi densitas.
    fallback = Image.new("RGBA", (480, 320), TEAL)
    icon = rounded.resize((106, 106), Image.LANCZOS)
    fallback.alpha_composite(icon, ((480 - 106) // 2, (320 - 106) // 2))
    fallback.convert("RGB").save(RES / "drawable" / "splash.png")
    print("splash: port/land semua densitas + fallback")


if __name__ == "__main__":
    main()
