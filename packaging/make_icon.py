"""Draws the Sketchboard app icon and builds packaging/Sketchboard.icns (macOS iconutil)."""

from __future__ import annotations

import math
import random
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

HERE = Path(__file__).parent
S = 4096  # supersampled canvas, downscaled to 1024 for smooth edges
VIOLET = (105, 101, 219)
INK = (30, 30, 30)


def wobbly(
    points: list[tuple[float, float]], amp: float, rng: random.Random
) -> list[tuple[float, float]]:
    return [(x + rng.uniform(-amp, amp), y + rng.uniform(-amp, amp)) for x, y in points]


def rough_line(
    d: ImageDraw.ImageDraw,
    a: tuple[float, float],
    b: tuple[float, float],
    w: int,
    rng: random.Random,
) -> None:
    # Two slightly different passes, like Excalidraw's "architect" roughness.
    for _ in range(2):
        steps = 12
        pts = [
            (a[0] + (b[0] - a[0]) * t / steps, a[1] + (b[1] - a[1]) * t / steps)
            for t in range(steps + 1)
        ]
        d.line(wobbly(pts, S * 0.002, rng), fill=INK, width=w, joint="curve")


def rough_rect(
    d: ImageDraw.ImageDraw, x0: float, y0: float, x1: float, y1: float, w: int, rng: random.Random
) -> None:
    for a, b in [
        ((x0, y0), (x1, y0)),
        ((x1, y0), (x1, y1)),
        ((x1, y1), (x0, y1)),
        ((x0, y1), (x0, y0)),
    ]:
        rough_line(d, a, b, w, rng)


def draw() -> Image.Image:
    rng = random.Random(7)
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    # macOS icon grid: 824/1024 body with a soft shadow.
    m = S * 100 / 1024
    body = (m, m, S - m, S - m)
    radius = S * 185 / 1024
    shadow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle(
        (body[0], body[1] + S * 0.012, body[2], body[3] + S * 0.012), radius, fill=(0, 0, 0, 90)
    )
    img.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(S * 0.012)))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle(body, radius, fill=VIOLET)
    # White board
    p = S * 0.2
    d.rounded_rectangle((p, p, S - p, S - p), S * 0.06, fill=(255, 255, 255))
    w = int(S * 0.016)
    # Two boxes joined by an arrow, plus a database-ish ellipse: a tiny system diagram.
    bx0, by0 = S * 0.28, S * 0.32
    rough_rect(d, bx0, by0, bx0 + S * 0.17, by0 + S * 0.12, w, rng)
    d.rectangle((bx0 + w, by0 + w, bx0 + S * 0.17 - w, by0 + S * 0.12 - w), fill=(165, 216, 255))
    rough_rect(d, bx0, by0, bx0 + S * 0.17, by0 + S * 0.12, w, rng)
    cx0, cy0 = S * 0.56, S * 0.32
    d.rectangle((cx0 + w, cy0 + w, cx0 + S * 0.16 - w, cy0 + S * 0.12 - w), fill=(178, 242, 187))
    rough_rect(d, cx0, cy0, cx0 + S * 0.16, cy0 + S * 0.12, w, rng)
    ay = by0 + S * 0.06
    rough_line(d, (bx0 + S * 0.18, ay), (cx0 - S * 0.015, ay), w, rng)
    head = S * 0.035
    rough_line(d, (cx0 - S * 0.015, ay), (cx0 - S * 0.015 - head, ay - head * 0.7), w, rng)
    rough_line(d, (cx0 - S * 0.015, ay), (cx0 - S * 0.015 - head, ay + head * 0.7), w, rng)
    # Database cylinder below
    ex, ey, ew, eh = S * 0.41, S * 0.56, S * 0.18, S * 0.05
    d.rectangle((ex, ey + eh / 2, ex + ew, ey + S * 0.14), fill=(255, 236, 153))
    d.ellipse(
        (ex, ey + S * 0.14 - eh / 2, ex + ew, ey + S * 0.14 + eh / 2),
        fill=(255, 236, 153),
        outline=INK,
        width=w,
    )
    d.rectangle((ex + w, ey + eh / 2, ex + ew - w, ey + S * 0.14), fill=(255, 236, 153))
    rough_line(d, (ex, ey + eh / 2), (ex, ey + S * 0.14), w, rng)
    rough_line(d, (ex + ew, ey + eh / 2), (ex + ew, ey + S * 0.14), w, rng)
    d.ellipse((ex, ey, ex + ew, ey + eh), fill=(255, 236, 153), outline=INK, width=w)
    # Connector from the left box down to the DB
    rough_line(d, (bx0 + S * 0.085, by0 + S * 0.13), (ex - S * 0.01, ey + S * 0.07), w, rng)
    # Pencil stroke accent
    t = [i / 40 for i in range(41)]
    curve = [(S * 0.27 + S * 0.46 * u, S * 0.76 + S * 0.018 * math.sin(u * math.pi * 3)) for u in t]
    d.line(curve, fill=VIOLET, width=int(w * 1.2), joint="curve")
    return img.resize((1024, 1024), Image.Resampling.LANCZOS)


def main() -> None:
    icon = draw()
    icon.save(HERE / "icon-1024.png")
    with tempfile.TemporaryDirectory() as tmp:
        iconset = Path(tmp) / "Sketchboard.iconset"
        iconset.mkdir()
        for size in (16, 32, 128, 256, 512):
            icon.resize((size, size), Image.Resampling.LANCZOS).save(
                iconset / f"icon_{size}x{size}.png"
            )
            icon.resize((size * 2, size * 2), Image.Resampling.LANCZOS).save(
                iconset / f"icon_{size}x{size}@2x.png"
            )
        subprocess.run(
            ["iconutil", "-c", "icns", str(iconset), "-o", str(HERE / "Sketchboard.icns")],
            check=True,
        )
    print("wrote", HERE / "Sketchboard.icns")


if __name__ == "__main__":
    main()
