"""Build-time warm-up: downloads the docling and RapidOCR (PP-OCRv6) models into the image.

Kept as a file because Azure Container Registry's build scanner cannot parse multi-line inline Python.
"""

import sys
import tempfile
from pathlib import Path

sys.path.insert(0, "/app")

import torch  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402

from app.adapters import documents  # noqa: E402

assert torch.version.cuda is None, "CPU-only torch expected"
with tempfile.TemporaryDirectory() as tmp:
    pdf = Path(tmp) / "warmup.pdf"
    image = Image.new("RGB", (240, 100), "white")
    ImageDraw.Draw(image).text((12, 32), "Assay OCR warmup", fill="black")
    image.save(pdf, "PDF")
    documents._converter().convert(pdf)
assert documents.OCR_ENGINE == "rapidocr-onnxruntime-ppocrv6-small", documents.OCR_ENGINE
print("OCR warm-up done:", documents.OCR_ENGINE)
