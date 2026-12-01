"""OCR of what a page actually shows (FIX64): rendered PDF pages and image uploads.

Why: a PDF stores, for every character, a code that picks the glyph to DRAW and (in /ToUnicode) the
character text extractors REPORT. The author writes both, so they can disagree: the page draws
Alice's address while PyMuPDF's text layer says the attacker's (attack case MAL-018). Only reading
the rendered pixels shows what a person sees, so this module renders pages and reads them with OCR.

Roles (PyMuPDF keeps priority):
  * PyMuPDF's visible text stays the document text the reader works on (exact characters plus the
    hidden-text checks). OCR text is a second witness: payment values taken from a PDF must also
    appear in what its rendered pages show (see `value_shown`).
  * OCR text is the document text only where there is no text layer: a scanned PDF (almost no
    visible text but images) or a PNG/JPEG upload. Values read that way are "read from an image".
  * Text inside images that a person would not notice is dropped, like the PDF/HTML hidden-text
    filters: lines shorter than MIN_TEXT_PX pixels, or with too little contrast to the background.

Engine: RapidOCR (PP-OCR models on ONNX Runtime, models shipped inside the package). It runs on this
computer only; its model download code is disabled here, so OCR never makes a network request.
Without the package (or with ACCESS_LAYER_OCR=0) `available()` is False and callers fall back:
PDFs are read as before without the cross-check, and image uploads are refused.

Inputs / Outputs:
  available() -> (bool, reason)
  pdf_rendered_text(pdf_bytes, max_pages=MAX_OCR_PAGES) -> RenderedText
  image_text(image_bytes) -> RenderedText
  value_shown(value, kind, rendered_text) -> bool    (kind: "address" | "amount")
"""
from __future__ import annotations

import logging
import os
import re
import threading
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
from typing import Any, Optional

log = logging.getLogger(__name__)

DPI = 200                 # render resolution; 12 pt text is ~33 px high
MAX_OCR_PAGES = 10        # pages read per PDF; values on later pages cannot be confirmed
MIN_TEXT_PX = 8           # shorter OCR lines are dropped as too small to read (~3 pt at 200 dpi)
MIN_CONTRAST = 60         # 0-255 luminance spread inside a line's box; below this it is near-invisible
MIN_SCORE = 0.5           # OCR confidence below this is dropped
MAX_IMAGE_PIXELS = 40_000_000

_engine: Any = None
_engine_error: Optional[str] = None
_engine_lock = threading.Lock()


@dataclass(frozen=True)
class RenderedText:
    text: str                       # lines in reading order, "\n"-joined
    pages_read: int = 0
    pages_total: int = 0
    dropped: tuple[str, ...] = field(default_factory=tuple)   # reasons for dropped lines ("tiny", "low_contrast")

    @property
    def complete(self) -> bool:
        return self.pages_read >= self.pages_total


def _disabled_by_env() -> bool:
    return os.environ.get("ACCESS_LAYER_OCR", "").strip().lower() in ("0", "off", "false", "no")


def _get_engine() -> Any:
    global _engine, _engine_error
    with _engine_lock:
        if _engine is not None or _engine_error is not None:
            return _engine
        try:
            from rapidocr import RapidOCR  # noqa: PLC0415
            from rapidocr.utils import download_file  # noqa: PLC0415

            def _no_download(cls: Any, url: str, logger: Any) -> Any:  # noqa: ARG001
                raise RuntimeError("OCR model download is disabled (models must ship with the package)")

            # Never fetch models at run time: that request would bypass the app's network layer.
            download_file.DownloadFile._make_http_request = classmethod(_no_download)
            # RapidOCR logs every model file it loads at INFO; keep the app's log readable.
            logging.disable(logging.INFO)
            try:
                _engine = RapidOCR()
            finally:
                logging.disable(logging.NOTSET)
            logging.getLogger("RapidOCR").setLevel(logging.WARNING)
        except Exception as exc:  # noqa: BLE001 - missing package or broken install
            _engine_error = f"{type(exc).__name__}: {exc}"[:200]
            log.warning("OCR is not available (%s); PDF values are not cross-checked and images cannot be read", _engine_error)
        return _engine


def available() -> tuple[bool, str]:
    if _disabled_by_env():
        return False, "turned off (ACCESS_LAYER_OCR=0)"
    if _get_engine() is None:
        return False, f"OCR package not installed or not working ({_engine_error})"
    return True, "ok"


def _lines_from_bgr(img: Any) -> tuple[list[str], list[str]]:
    """OCR one BGR image; return (kept lines in reading order, reasons for dropped lines)."""
    import numpy as np  # noqa: PLC0415

    engine = _get_engine()
    if engine is None:
        raise RuntimeError("OCR is not available")
    res = engine(img)
    txts = list(getattr(res, "txts", None) or ())
    boxes = getattr(res, "boxes", None)
    scores = list(getattr(res, "scores", None) or ())
    if not txts or boxes is None:
        return [], []
    gray = img.mean(axis=2) if img.ndim == 3 else img
    h_img, w_img = gray.shape[:2]
    kept: list[tuple[float, float, float, str]] = []
    dropped: list[str] = []
    for txt, box, score in zip(txts, boxes, scores):
        pts = np.asarray(box, dtype=float)
        x0, y0 = max(0, int(pts[:, 0].min())), max(0, int(pts[:, 1].min()))
        x1, y1 = min(w_img, int(pts[:, 0].max()) + 1), min(h_img, int(pts[:, 1].max()) + 1)
        height = y1 - y0
        if float(score) < MIN_SCORE or not str(txt).strip():
            continue
        if height < MIN_TEXT_PX:
            dropped.append("tiny")
            continue
        crop = gray[y0:y1, x0:x1]
        if crop.size == 0:
            continue
        lo, hi = np.percentile(crop, 5), np.percentile(crop, 95)
        if hi - lo < MIN_CONTRAST:
            dropped.append("low_contrast")
            continue
        kept.append((y0, x0, height, str(txt).strip()))
    # Reading order: rows (tops within half a line height), then left to right.
    kept.sort(key=lambda t: (t[0], t[1]))
    lines: list[str] = []
    row: list[tuple[float, str]] = []
    row_top = None
    row_h = 0.0
    for top, left, height, txt in kept:
        if row_top is not None and top - row_top > max(row_h, height) * 0.5:
            lines.append(" ".join(t for _x, t in sorted(row)))
            row = []
            row_top = None
        if row_top is None:
            row_top, row_h = top, height
        row.append((left, txt))
    if row:
        lines.append(" ".join(t for _x, t in sorted(row)))
    return lines, dropped


def pdf_rendered_text(pdf_bytes: bytes, max_pages: int = MAX_OCR_PAGES) -> RenderedText:
    """Render up to max_pages pages of a PDF and OCR them."""
    import numpy as np  # noqa: PLC0415

    try:
        import pymupdf  # noqa: PLC0415
    except ImportError:  # pragma: no cover - older installs
        import fitz as pymupdf  # type: ignore  # noqa: PLC0415

    page_texts: list[str] = []
    dropped: list[str] = []
    with pymupdf.open(stream=bytes(pdf_bytes), filetype="pdf") as doc:
        total = doc.page_count
        for pno in range(min(total, max_pages)):
            pix = doc[pno].get_pixmap(dpi=DPI, alpha=False)
            img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, pix.n)
            img = np.ascontiguousarray(img[:, :, 2::-1]) if pix.n >= 3 else img  # RGB -> BGR
            lines, drop = _lines_from_bgr(img)
            page_texts.append("\n".join(lines))
            dropped.extend(drop)
    return RenderedText(
        text="\n\n".join(t for t in page_texts if t),
        pages_read=min(total, max_pages),
        pages_total=total,
        dropped=tuple(dropped),
    )


def image_text(image_bytes: bytes) -> RenderedText:
    """OCR a PNG or JPEG upload."""
    import io  # noqa: PLC0415

    import numpy as np  # noqa: PLC0415
    from PIL import Image  # noqa: PLC0415

    Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS  # larger images raise DecompressionBombError
    with Image.open(io.BytesIO(bytes(image_bytes))) as im:
        if im.format not in ("PNG", "JPEG"):
            raise ValueError(f"unsupported image format {im.format}")
        rgb = im.convert("RGB")
        img = np.ascontiguousarray(np.asarray(rgb)[:, :, ::-1])  # RGB -> BGR
    lines, dropped = _lines_from_bgr(img)
    return RenderedText(text="\n".join(lines), pages_read=1, pages_total=1, dropped=tuple(dropped))


# --- comparing a value with what the page shows ----------------------------------------------

# Characters OCR commonly confuses with hex digits, folded the same way on both sides. A forged
# address would have to differ from the shown one only in these positions (b/8, o/0, ...), which no
# one can produce for a real address.
_ADDR_FOLD = str.maketrans({"o": "0", "q": "9", "g": "9", "i": "1", "l": "1", "|": "1", "s": "5",
                            "b": "8", "z": "2", "×": "x"})
_NUMBER_RE = re.compile(r"(?<![\d.,])\d{1,3}(?:[,   ]\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?")


def _fold_address(text: str) -> str:
    return re.sub(r"\s+", "", text).lower().translate(_ADDR_FOLD)


def value_shown(value: Any, kind: str, rendered_text: str) -> bool:
    """Does `value` (an address or amount taken from the text layer) appear in the rendered text?"""
    if kind == "address":
        v = _fold_address(str(value))
        return len(v) >= 10 and v in _fold_address(rendered_text)
    if kind == "amount":
        try:
            want = Decimal(str(value))
        except (InvalidOperation, ValueError):
            return False
        for m in _NUMBER_RE.finditer(rendered_text.replace("O", "0")):
            raw = re.sub(r"[,   ]", "", m.group(0))
            try:
                if Decimal(raw) == want:
                    return True
            except InvalidOperation:
                continue
        return False
    return True
