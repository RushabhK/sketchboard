"""Writing exported diagrams to disk (PNG, JPEG, SVG, PDF, .excalidraw) and the clipboard."""

from __future__ import annotations

import base64
import io
import logging
import re
from pathlib import Path
from typing import Literal

from PIL import Image

from .storage import atomic_write_bytes, atomic_write_text

log = logging.getLogger(__name__)

ExportKind = Literal["png", "jpeg", "svg", "pdf", "excalidraw"]

EXTENSIONS: dict[str, str] = {
    "png": ".png",
    "jpeg": ".jpg",
    "svg": ".svg",
    "pdf": ".pdf",
    "excalidraw": ".excalidraw",
}
FILE_TYPES: dict[str, str] = {
    "png": "PNG image (*.png)",
    "jpeg": "JPEG image (*.jpg;*.jpeg)",
    "svg": "SVG image (*.svg)",
    "pdf": "PDF document (*.pdf)",
    "excalidraw": "Excalidraw diagram (*.excalidraw)",
}


class ExportError(RuntimeError):
    pass


def decode_b64(data: str) -> bytes:
    """Accepts raw base64 or a data: URL."""
    if data.startswith("data:"):
        data = data.split(",", 1)[1]
    try:
        return base64.b64decode(data, validate=True)
    except ValueError as exc:
        raise ExportError("Invalid image data") from exc


def with_extension(path: Path, kind: str) -> Path:
    ext = EXTENSIONS[kind]
    if kind == "jpeg" and path.suffix.lower() in {".jpg", ".jpeg"}:
        return path
    return path if path.suffix.lower() == ext else path.with_name(path.name + ext)


def png_to_jpeg(png: bytes, quality: int = 92) -> bytes:
    """Flatten onto white (JPEG has no alpha) and encode."""
    with Image.open(io.BytesIO(png)) as img:
        img.load()
        rgba = img.convert("RGBA")
    background = Image.new("RGB", rgba.size, (255, 255, 255))
    background.paste(rgba, mask=rgba.getchannel("A"))
    out = io.BytesIO()
    background.save(out, "JPEG", quality=quality, optimize=True)
    return out.getvalue()


def validate_png(png: bytes) -> None:
    try:
        with Image.open(io.BytesIO(png)) as img:
            if img.format != "PNG":
                raise ExportError("Expected PNG data")
            img.verify()
    except ExportError:
        raise
    except Exception as exc:
        raise ExportError(f"Invalid PNG data: {exc}") from exc


# Excalidraw inlines the (subset) fonts it used as base64 woff2 @font-face rules.
_FONT_FACE = re.compile(r"@font-face\s*{[^}]*}", re.S)
_FACE_FAMILY = re.compile(r"font-family:\s*['\"]?([^;'\"]+)['\"]?\s*;")
_FACE_SRC = re.compile(
    r"url\(\s*['\"]?data:font/(?:woff2|woff|ttf|otf)[^;,]*;base64,([A-Za-z0-9+/=]+)"
)


def _register_embedded_fonts(svg: str) -> None:
    """Register the SVG's embedded fonts (e.g. Excalifont) with svglib/reportlab, so the
    PDF keeps the hand-drawn look. Best effort: anything unusable falls back to Helvetica."""
    import hashlib
    import tempfile

    from fontTools.ttLib import TTFont
    from svglib.fonts import get_global_font_map

    seen: set[str] = set()
    for rule in _FONT_FACE.findall(svg):
        family_match, src_match = _FACE_FAMILY.search(rule), _FACE_SRC.search(rule)
        if not family_match or not src_match:
            continue
        family = family_match.group(1).strip()
        if family in seen:
            continue
        try:
            data = base64.b64decode(src_match.group(1))
            font = TTFont(io.BytesIO(data))
            if "glyf" not in font:  # reportlab only embeds TrueType outlines
                continue
            font.flavor = None
            digest = hashlib.sha1(data).hexdigest()[:10]
            ttf = Path(tempfile.gettempdir()) / f"sketchboard-{digest}.ttf"
            if not ttf.exists():
                font.save(str(ttf))
            get_global_font_map().register_font(
                family, str(ttf), rlgFontName=f"SB-{family}-{digest}"
            )
            seen.add(family)
        except Exception as exc:
            log.info("Embedded font %s not usable for PDF: %s", family, exc)


def svg_to_pdf_vector(svg: str) -> bytes:
    """Vector PDF via svglib + reportlab. The page is the SVG's own size (diagram bounds)."""
    from reportlab.graphics import renderPDF
    from svglib.svglib import svg2rlg

    _register_embedded_fonts(svg)
    cleaned = _FONT_FACE.sub("", svg)  # huge base64 rules slow svglib's CSS parser
    drawing = svg2rlg(io.BytesIO(cleaned.encode("utf-8")))
    if drawing is None or not drawing.width or not drawing.height:
        raise ExportError("SVG could not be converted")
    out = io.BytesIO()
    renderPDF.drawToFile(drawing, out, autoSize=1)
    pdf = out.getvalue()
    if not pdf.startswith(b"%PDF"):
        raise ExportError("PDF renderer produced no output")
    return pdf


def png_to_pdf_raster(png: bytes, scale: float) -> bytes:
    """Raster fallback: one page sized to the diagram, image at `scale` px per pt."""
    with Image.open(io.BytesIO(png)) as img:
        img.load()
        rgba = img.convert("RGBA")
    page = Image.new("RGB", rgba.size, (255, 255, 255))
    page.paste(rgba, mask=rgba.getchannel("A"))
    out = io.BytesIO()
    page.save(out, "PDF", resolution=72.0 * max(scale, 1.0))
    return out.getvalue()


def write_export(
    path: Path,
    kind: ExportKind,
    *,
    text: str | None = None,
    png_b64: str | None = None,
    raster_scale: float = 2.0,
) -> tuple[Path, str]:
    """Write one export. Returns (final path, method) where method notes PDF fallback."""
    path = with_extension(Path(path), kind)
    method: str = kind
    if kind == "png":
        png = decode_b64(_require(png_b64, "png data"))
        validate_png(png)
        atomic_write_bytes(path, png)
    elif kind == "jpeg":
        atomic_write_bytes(path, png_to_jpeg(decode_b64(_require(png_b64, "png data"))))
    elif kind in ("svg", "excalidraw"):
        atomic_write_text(path, _require(text, f"{kind} text"))
    elif kind == "pdf":
        try:
            pdf = svg_to_pdf_vector(_require(text, "svg text"))
            method = "pdf-vector"
        except Exception as exc:
            if not png_b64:
                raise ExportError(f"Vector PDF failed and no raster fallback: {exc}") from exc
            log.warning("Vector PDF failed (%s); falling back to raster", exc)
            pdf = png_to_pdf_raster(decode_b64(png_b64), raster_scale)
            method = "pdf-raster"
        atomic_write_bytes(path, pdf)
    else:
        raise ExportError(f"Unknown export kind: {kind}")
    return path, method


def _require(value: str | None, what: str) -> str:
    if not value:
        raise ExportError(f"Missing {what}")
    return value


def copy_png_to_clipboard(png: bytes) -> None:
    """Put PNG bytes on the macOS general pasteboard."""
    validate_png(png)
    from AppKit import NSPasteboard, NSPasteboardTypePNG
    from Foundation import NSData

    pasteboard = NSPasteboard.generalPasteboard()
    pasteboard.clearContents()
    if not pasteboard.setData_forType_(
        NSData.dataWithBytes_length_(png, len(png)), NSPasteboardTypePNG
    ):
        raise ExportError("Could not write to the clipboard")
