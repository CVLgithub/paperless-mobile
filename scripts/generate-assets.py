#!/usr/bin/env python3
"""Generates the app icons and splash image (document glyph on #0671e3).

Run from mobile/: python3 scripts/generate-assets.py  (needs Pillow)
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ACCENT = (6, 113, 227)
ACCENT_LIGHT = (52, 150, 255)
WHITE = (255, 255, 255)
LINE = (6, 113, 227)
OUT = Path(__file__).resolve().parent.parent / "assets"
SS = 4  # supersampling


def gradient(size: int) -> Image.Image:
    img = Image.new("RGB", (size, size), ACCENT)
    px = img.load()
    for y in range(size):
        t = y / (size - 1)
        r = round(ACCENT_LIGHT[0] * (1 - t) + ACCENT[0] * t)
        g = round(ACCENT_LIGHT[1] * (1 - t) + ACCENT[1] * t)
        b = round(ACCENT_LIGHT[2] * (1 - t) + ACCENT[2] * t)
        for x in range(size):
            px[x, y] = (r, g, b)
    return img


def glyph(size: int, scale: float, paper=WHITE, lines=LINE, shadow=True) -> Image.Image:
    """Document sheet with folded corner and text lines, centred, RGBA."""
    s = size * SS
    layer = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    w = s * scale * 0.72
    h = w * 1.28
    x0 = (s - w) / 2
    y0 = (s - h) / 2
    fold = w * 0.28
    r = w * 0.08
    body = [
        (x0 + r, y0), (x0 + w - fold, y0), (x0 + w, y0 + fold), (x0 + w, y0 + h - r),
        (x0 + w - r, y0 + h), (x0 + r, y0 + h), (x0, y0 + h - r), (x0, y0 + r),
    ]
    if shadow:
        sh = Image.new("RGBA", (s, s), (0, 0, 0, 0))
        ImageDraw.Draw(sh).polygon([(px, py + s * 0.015) for px, py in body], fill=(0, 0, 0, 70))
        sh = sh.filter(ImageFilter.GaussianBlur(s * 0.02))
        layer = Image.alpha_composite(layer, sh)
    d = ImageDraw.Draw(layer)
    d.polygon(body, fill=paper)
    for cx, cy in [(x0 + r, y0 + r), (x0 + r, y0 + h - r), (x0 + w - r, y0 + h - r)]:
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=paper)
    d.rectangle([x0 + r, y0, x0 + w - fold, y0 + r], fill=paper)
    # folded corner
    if lines is not None:
        fold_col = tuple(min(255, c + 40) for c in lines[:3]) + (255,)
        d.polygon([(x0 + w - fold, y0), (x0 + w - fold, y0 + fold), (x0 + w, y0 + fold)], fill=fold_col)
        lh = h * 0.045
        lx0 = x0 + w * 0.18
        for i, frac in enumerate([0.62, 0.64, 0.64, 0.42]):
            ly = y0 + h * (0.40 + i * 0.13)
            d.rounded_rectangle([lx0, ly, lx0 + w * frac, ly + lh], radius=lh / 2, fill=lines)
    else:
        # monochrome: cut the fold and the lines out of the sheet
        d.polygon([(x0 + w - fold, y0), (x0 + w - fold, y0 + fold), (x0 + w, y0 + fold)], fill=(0, 0, 0, 0))
        lh = h * 0.045
        lx0 = x0 + w * 0.18
        for i, frac in enumerate([0.62, 0.64, 0.64, 0.42]):
            ly = y0 + h * (0.40 + i * 0.13)
            d.rounded_rectangle([lx0, ly, lx0 + w * frac, ly + lh], radius=lh / 2, fill=(0, 0, 0, 0))
    return layer.resize((size, size), Image.LANCZOS)


def icon(size: int, scale: float) -> Image.Image:
    base = gradient(size).convert("RGBA")
    return Image.alpha_composite(base, glyph(size, scale)).convert("RGB")


def splash(size: int) -> Image.Image:
    """Rounded accent tile with the glyph on transparent background."""
    s = size * SS
    tile = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    mask = Image.new("L", (s, s), 0)
    ImageDraw.Draw(mask).rounded_rectangle([s * 0.1, s * 0.1, s * 0.9, s * 0.9], radius=s * 0.18, fill=255)
    grad = gradient(s).convert("RGBA")
    tile.paste(grad, (0, 0), mask)
    tile = tile.resize((size, size), Image.LANCZOS)
    return Image.alpha_composite(tile, glyph(size, 0.62))


def main() -> None:
    OUT.mkdir(exist_ok=True)
    icon(1024, 0.78).save(OUT / "icon.png")
    splash(512).save(OUT / "splash-icon.png")
    icon(48, 0.86).save(OUT / "favicon.png")
    # Android adaptive icon: 108dp canvas, safe zone 66dp → glyph smaller
    Image.alpha_composite(Image.new("RGBA", (1024, 1024), (0, 0, 0, 0)), glyph(1024, 0.55)).save(OUT / "android-icon-foreground.png")
    gradient(1024).save(OUT / "android-icon-background.png")
    glyph(1024, 0.55, paper=(0, 0, 0, 255), lines=None, shadow=False).save(OUT / "android-icon-monochrome.png")
    for p in sorted(OUT.glob("*.png")):
        with Image.open(p) as im:
            print(f"{p.name}: {im.size[0]}x{im.size[1]} {im.mode}")


if __name__ == "__main__":
    main()
