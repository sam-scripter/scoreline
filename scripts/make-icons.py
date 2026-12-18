"""
make-icons.py: draws Scoreline's app icons (home screen, browser tab, Apple devices).

Run from the repo root:  python3 scripts/make-icons.py   (needs: pip install cairocffi)
Writes:
  web/src/app/icon.png          browser tab icon        (Next.js file convention)
  web/src/app/apple-icon.png    iPhone/iPad home screen (Next.js file convention)
  web/public/icons/icon-192.png, icon-512.png           install icons (manifest)
  web/public/icons/maskable-512.png                     Android adaptive icon (manifest)

The mark: the home / draw / away probability bar the whole site is built on,
in the brand colours, on the dark ink background. No text, so it reads at 16 px.
"""
import math
from pathlib import Path
import cairocffi as cairo

ROOT = Path(__file__).resolve().parent.parent
INK = (0x0F / 255, 0x17 / 255, 0x2A / 255)
HOME, DRAW, AWAY = (0x3B/255, 0x82/255, 0xF6/255), (0x94/255, 0xA3/255, 0xB8/255), (0xF9/255, 0x73/255, 0x16/255)
LIME = (0xC8/255, 0xF5/255, 0x6A/255)


def rounded_rect(ctx, x, y, w, h, r):
    ctx.new_sub_path()
    ctx.arc(x + w - r, y + r, r, -math.pi / 2, 0)
    ctx.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    ctx.arc(x + r, y + h - r, r, math.pi / 2, math.pi)
    ctx.arc(x + r, y + r, r, math.pi, 3 * math.pi / 2)
    ctx.close_path()


def draw(size: int, path: Path, *, corner: float, safe: float) -> None:
    """corner: background rounding (0 = square, for maskable/Apple, which round it themselves).
    safe: fraction of the icon the mark may use (Android crops maskable icons to a circle)."""
    surface = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size)
    ctx = cairo.Context(surface)
    rounded_rect(ctx, 0, 0, size, size, corner * size) if corner else ctx.rectangle(0, 0, size, size)
    ctx.set_source_rgb(*INK)
    ctx.fill()

    # The probability bar: three pills, 55% / 20% / 25%, with small gaps.
    width = size * safe
    left = (size - width) / 2
    h = size * 0.10 * safe / 0.8          # bar thickness
    gap = size * 0.03 * safe / 0.8
    r = h * 0.55                          # the lime dot's radius
    # Centre the bar and the dot above it together, as one group.
    group = 2 * r + h * 0.7 + h
    y = (size - group) / 2 + 2 * r + h * 0.7
    x = left
    for share, colour in ((0.55, HOME), (0.20, DRAW), (0.25, AWAY)):
        w = (width - 2 * gap) * share
        rounded_rect(ctx, x, y, w, h, min(w, h) / 2)  # never round more than half the shorter side
        ctx.set_source_rgb(*colour)
        ctx.fill()
        x += w + gap

    # A lime tick above the favourite: "the model's pick".
    ctx.arc(left + (width - 2 * gap) * 0.55 * 0.5, y - h * 0.7 - r, r, 0, 2 * math.pi)
    ctx.set_source_rgb(*LIME)
    ctx.fill()

    path.parent.mkdir(parents=True, exist_ok=True)
    surface.write_to_png(str(path))
    print("wrote", path.relative_to(ROOT))


app, icons = ROOT / "web/src/app", ROOT / "web/public/icons"
draw(64, app / "icon.png", corner=0.22, safe=0.80)
draw(180, app / "apple-icon.png", corner=0, safe=0.70)       # iOS rounds the corners itself
draw(192, icons / "icon-192.png", corner=0.22, safe=0.80)
draw(512, icons / "icon-512.png", corner=0.22, safe=0.80)
draw(512, icons / "maskable-512.png", corner=0, safe=0.60)   # mark inside Android's safe circle
