from __future__ import annotations

import base64
import io
from pathlib import Path

import pytest
from PIL import Image

from sketchboard.export import ExportError, png_to_jpeg, with_extension, write_export

SVG = """<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
<style class="style-fonts">
@font-face { font-family: Excalifont; src: url(data:font/woff2;base64,AAAA); }
</style>
<rect x="10" y="10" width="180" height="80" fill="#a5d8ff" stroke="#1e1e1e"/>
<text x="100" y="55" font-family="Excalifont, Segoe UI Emoji" text-anchor="middle">API</text>
</svg>"""


def png_b64(size: tuple[int, int] = (40, 20), color: tuple[int, ...] = (255, 0, 0, 128)) -> str:
    buf = io.BytesIO()
    Image.new("RGBA", size, color).save(buf, "PNG")
    return base64.b64encode(buf.getvalue()).decode()


def test_png_export(tmp_path: Path) -> None:
    path, _ = write_export(tmp_path / "out", "png", png_b64=png_b64())
    assert path.name == "out.png"
    with Image.open(path) as img:
        assert img.format == "PNG"
        assert img.size == (40, 20)


def test_png_accepts_data_url(tmp_path: Path) -> None:
    path, _ = write_export(tmp_path / "a.png", "png", png_b64="data:image/png;base64," + png_b64())
    assert path.read_bytes().startswith(b"\x89PNG")


def test_png_rejects_garbage(tmp_path: Path) -> None:
    with pytest.raises(ExportError):
        write_export(tmp_path / "a.png", "png", png_b64=base64.b64encode(b"nope").decode())
    assert not (tmp_path / "a.png").exists()


def test_jpeg_export_has_white_background(tmp_path: Path) -> None:
    transparent = png_b64(color=(0, 0, 0, 0))
    path, _ = write_export(tmp_path / "pic.jpeg", "jpeg", png_b64=transparent)
    assert path.name == "pic.jpeg"
    with Image.open(path) as img:
        assert img.format == "JPEG"
        r, g, b = img.convert("RGB").getpixel((5, 5))  # type: ignore[misc]
        assert min(r, g, b) > 245


def test_jpeg_conversion_is_rgb() -> None:
    data = png_to_jpeg(base64.b64decode(png_b64()))
    with Image.open(io.BytesIO(data)) as img:
        assert img.mode == "RGB"


def test_svg_and_excalidraw_export(tmp_path: Path) -> None:
    svg, _ = write_export(tmp_path / "d", "svg", text=SVG)
    raw, _ = write_export(tmp_path / "d", "excalidraw", text='{"type":"excalidraw"}')
    assert svg.name == "d.svg" and svg.read_text() == SVG
    assert raw.name == "d.excalidraw"


def test_pdf_vector_export(tmp_path: Path) -> None:
    path, method = write_export(tmp_path / "d.pdf", "pdf", text=SVG, png_b64=png_b64())
    assert method == "pdf-vector"
    data = path.read_bytes()
    assert data.startswith(b"%PDF")
    # Page fitted to the diagram: 200x100 CSS px = 150x75 pt at 96 dpi.
    assert b"/MediaBox [ 0 0 150 75 ]" in data


def test_pdf_falls_back_to_raster(tmp_path: Path) -> None:
    path, method = write_export(tmp_path / "d.pdf", "pdf", text="<not-svg", png_b64=png_b64())
    assert method == "pdf-raster"
    assert path.read_bytes().startswith(b"%PDF")


def test_pdf_without_fallback_raises(tmp_path: Path) -> None:
    with pytest.raises(ExportError):
        write_export(tmp_path / "d.pdf", "pdf", text="<not-svg")


def test_with_extension() -> None:
    assert with_extension(Path("a.JPG"), "jpeg").name == "a.JPG"
    assert with_extension(Path("a.png"), "svg").name == "a.png.svg"
    assert with_extension(Path("a.excalidraw"), "excalidraw").name == "a.excalidraw"
