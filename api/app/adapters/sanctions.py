"""Screen names locally against the OpenSanctions consolidated sanctions CSV."""

from __future__ import annotations

import csv
import re
import unicodedata
from functools import lru_cache
from pathlib import Path
from tempfile import NamedTemporaryFile
from threading import Lock
from typing import Literal, TypedDict
from urllib.parse import quote

import httpx
from rapidfuzz import fuzz
from tenacity import retry, retry_if_exception, stop_after_attempt, wait_random_exponential

from .. import faults
from ..config import settings

DATASET = "sanctions"
LICENSE_NOTE = "OpenSanctions data is CC BY-NC 4.0 (non-commercial use only)."
DATA_URL = f"https://data.opensanctions.org/datasets/latest/{DATASET}/targets.simple.csv"
VERSION = r"[0-9]{14}-[a-z0-9]+"
COLUMNS = ("id", "schema", "name", "aliases", "dataset")
SCHEMAS = {"Person": "person", "Company": "company", "Organization": "company",
           "LegalEntity": "company", "PublicBody": "company"}
COMPANY_SUFFIX = re.compile(r"(?: (?:private limited|pvt ltd|pvt limited|private ltd|pvt|ltd|limited|llp|llc|inc|plc|gmbh))+$")
MIN_SCORE = 92
_cache_lock = Lock()

Kind = Literal["company", "person"]


class Hit(TypedDict):
    query: str
    matched_name: str
    dataset: str
    entity_id: str
    score: float
    url: str


class Screening(list[Hit]):
    """List of hits with metadata that also distinguishes skips from zero hits."""

    def __init__(self, *, version: str | None = None, note: str | None = None):
        super().__init__()
        self.version = version
        self.note = note


def _normalize(name: str, kind: Kind) -> str:
    cleaned = re.sub(r"[\W_]+", " ", unicodedata.normalize("NFKC", name).casefold()).strip()
    return COMPANY_SUFFIX.sub("", cleaned) if kind == "company" else cleaned


def _retryable(error: BaseException) -> bool:
    if isinstance(error, httpx.HTTPStatusError):
        status = error.response.status_code
        return status == 429 or status >= 500
    return isinstance(error, httpx.TransportError)


@retry(stop=stop_after_attempt(3), wait=wait_random_exponential(multiplier=0.5, max=2),
       retry=retry_if_exception(_retryable), reraise=True)
def _download(cache_dir: Path) -> Path:
    if faults.active("sanctions_timeout"):
        raise httpx.ReadTimeout("injected timeout")
    with httpx.stream("GET", DATA_URL, follow_redirects=True, timeout=15.0) as response:
        response.raise_for_status()
        version = re.fullmatch(rf"/artifacts/{DATASET}/({VERSION})/targets\.simple\.csv", response.url.path)
        if response.status_code != 200 or response.url.host != "data.opensanctions.org" or not version:
            raise ValueError("unexpected OpenSanctions CSV response")

        rows = csv.DictReader((line + "\n" for line in response.iter_lines()), strict=True)
        if not set(COLUMNS).issubset(rows.fieldnames or []):
            raise ValueError("unexpected OpenSanctions CSV columns")
        cache_dir.mkdir(parents=True, exist_ok=True)
        dest = cache_dir / f"{version[1]}.csv"
        with NamedTemporaryFile(mode="w", encoding="utf-8", newline="", dir=cache_dir, delete=False) as temp:
            tmp_path = Path(temp.name)
            try:
                # Keep only fields needed for name matching and evidence.
                writer = csv.DictWriter(temp, fieldnames=COLUMNS, extrasaction="ignore")
                writer.writeheader()
                count = 0
                for row in rows:
                    if None in row or any(row[k] is None for k in COLUMNS):
                        raise ValueError("incomplete OpenSanctions CSV row")
                    if row["schema"] in SCHEMAS and row["id"] and row["name"]:
                        writer.writerow(row)
                        count += 1
                if not count:
                    raise ValueError("OpenSanctions CSV has no screenable entities")
                temp.close()
                tmp_path.replace(dest)
            finally:
                tmp_path.unlink(missing_ok=True)
    return dest


@lru_cache(maxsize=1)
def _load(path: Path, modified_ns: int) -> dict[str, list[tuple[str, str, str, str]]]:
    entries: dict[str, list[tuple[str, str, str, str]]] = {"company": [], "person": []}
    with path.open(encoding="utf-8", newline="") as file:
        rows = csv.DictReader(file, strict=True)
        if not set(COLUMNS).issubset(rows.fieldnames or []):
            raise ValueError("unexpected OpenSanctions cache columns")
        for row in rows:
            if None in row or any(row[k] is None for k in COLUMNS):
                raise ValueError("incomplete OpenSanctions cache row")
            kind = SCHEMAS.get(row["schema"])
            if kind is None:
                continue
            aliases = next(csv.reader([row["aliases"]], delimiter=";"))
            for name in dict.fromkeys([row["name"], *aliases]):
                cleaned = _normalize(name, kind)
                if cleaned:
                    entries[kind].append((cleaned, name, row["id"], row["dataset"] or DATASET))
    if not any(entries.values()):
        raise ValueError("OpenSanctions cache has no screenable entities")
    return entries


def screen(names: list[str], kind: Kind) -> Screening:
    """Return possible matches, plus the release used or a visible reason for skipping."""
    if settings.offline:
        return Screening(note="Sanctions screening skipped (ASSAY_OFFLINE=1).")
    queries = [(name, cleaned) for name in names if (cleaned := _normalize(name, kind))]
    if not queries:
        return Screening(note="Sanctions screening skipped because no name was available.")

    try:
        cache_dir = settings.sanctions_cache_dir
        with _cache_lock:
            path = max((p for p in cache_dir.glob("*.csv") if re.fullmatch(VERSION, p.stem)), default=None)
            if path is None:
                path = _download(cache_dir)
            entries = _load(path, path.stat().st_mtime_ns)[kind]
    except httpx.HTTPStatusError as exc:
        return Screening(note=f"Sanctions screening unavailable (OpenSanctions HTTP {exc.response.status_code}).")
    except httpx.TimeoutException:
        return Screening(note="Sanctions screening unavailable (OpenSanctions download timed out).")
    except httpx.HTTPError:
        return Screening(note="Sanctions screening unavailable (OpenSanctions download failed).")
    except (OSError, ValueError, csv.Error, KeyError):
        return Screening(note="Sanctions screening unavailable (OpenSanctions data or cache could not be read).")

    result = Screening(version=path.stem)
    for query, cleaned in queries:
        best: dict[str, Hit] = {}
        for candidate, name, entity_id, dataset in entries:
            score = 100.0 if cleaned == candidate else fuzz.token_set_ratio(cleaned, candidate, score_cutoff=MIN_SCORE)
            if score and (entity_id not in best or score > best[entity_id]["score"]):
                best[entity_id] = {"query": query, "matched_name": name, "dataset": dataset, "entity_id": entity_id,
                                   "score": score, "url": f"https://www.opensanctions.org/entities/{quote(entity_id, safe='')}/"}
        result.extend(best.values())
    return result
