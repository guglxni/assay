FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    HOME=/home/assay \
    ASSAY_DB_PATH=/var/lib/assay/assay.db \
    ASSAY_SIGNING_KEY_PATH=/var/lib/assay/ed25519.key

RUN apt-get update \
    && apt-get install -y --no-install-recommends libgomp1 tesseract-ocr \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --uid 10001 --user-group assay \
    && install -d -o assay -g assay /var/lib/assay

WORKDIR /app
COPY requirements.txt requirements-heavy.txt requirements-ci.txt ./

# Keep the PyTorch wheels on the CPU build when resolving docling's dependencies.
RUN python -m pip install --index-url https://download.pytorch.org/whl/cpu 'torch<3' torchvision \
    && python -m pip freeze | grep -E '^(torch|torchvision)==' > /tmp/torch-cpu.txt \
    && grep '^en_core_web_sm @ ' requirements-ci.txt > /tmp/spacy-model.txt \
    && python -m pip install -c /tmp/torch-cpu.txt \
        -r requirements.txt -r requirements-heavy.txt -r /tmp/spacy-model.txt \
    && rm /tmp/torch-cpu.txt /tmp/spacy-model.txt

COPY app/ ./app/
COPY guidelines.yaml rates.yaml ./
COPY tests/fixtures/ ./tests/fixtures/

# A scanned page exercises the same Docling and RapidOCR setup as an upload.
RUN python -c '\
from pathlib import Path; \
import tempfile; \
import torch; \
from PIL import Image, ImageDraw; \
from app.adapters import documents; \
assert torch.version.cuda is None; \
tmp = tempfile.TemporaryDirectory(); \
pdf = Path(tmp.name) / "warmup.pdf"; \
image = Image.new("RGB", (240, 100), "white"); \
ImageDraw.Draw(image).text((12, 32), "Assay OCR warmup", fill="black"); \
image.save(pdf, "PDF"); \
documents._converter().convert(pdf); \
assert documents.OCR_ENGINE == "rapidocr-onnxruntime-ppocrv6-small"; \
tmp.cleanup()' \
    && chown -R assay:assay "$HOME/.cache"

USER assay
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
