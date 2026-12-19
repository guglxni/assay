# REPOS: open source to use, with verified links

Every link here was opened while writing this suite. Install with pip or npm; clone only if you want to read the source. Add each one you use to REUSED.md.

| Repo | License | Use it for | Install | Clone (optional) |
| --- | --- | --- | --- | --- |
| [fastapi/fastapi](https://github.com/fastapi/fastapi) | MIT | Middleware and API | `pip install "fastapi[standard]"` | `gh repo clone fastapi/fastapi` |
| [vercel/next.js](https://github.com/vercel/next.js) | MIT | Frontend framework | `npx create-next-app@latest web` (see nextjs.org/docs) | `gh repo clone vercel/next.js` |
| [shadcn-ui/ui](https://github.com/shadcn-ui/ui) | MIT | UI components (table, badge, card, tabs, dialog, sheet) | follow https://ui.shadcn.com/docs | `gh repo clone shadcn-ui/ui` |
| [docling-project/docling](https://github.com/docling-project/docling) | MIT (models have their own licenses) | Parse PDF, XLSX, EML into Markdown or JSON, offline | `pip install docling` | `gh repo clone docling-project/docling` |
| [unclecode/crawl4ai](https://github.com/unclecode/crawl4ai) | Apache-2.0 (asks for attribution) | Fetch the company's site as clean Markdown with citations | `pip install -U crawl4ai && crawl4ai-setup` | `gh repo clone unclecode/crawl4ai` |
| [searxng/searxng](https://github.com/searxng/searxng) | AGPL-3.0 | Self-hosted metasearch fallback on Azure (run the container; do not modify its code) | container `docker.io/searxng/searxng:latest` | `gh repo clone searxng/searxng` |
| [encode/httpx](https://github.com/encode/httpx) | BSD-3-Clause | Async HTTP client with strict timeouts | `pip install httpx` | `gh repo clone encode/httpx` |
| [jd/tenacity](https://github.com/jd/tenacity) | Apache-2.0 | Retries with exponential and jittered backoff | `pip install tenacity` | `gh repo clone jd/tenacity` |
| [rapidfuzz/RapidFuzz](https://github.com/rapidfuzz/RapidFuzz) | MIT | Name similarity (token_set_ratio, Jaro-Winkler) for entity resolution | `pip install rapidfuzz` | `gh repo clone rapidfuzz/RapidFuzz` |
| [pyca/cryptography](https://github.com/pyca/cryptography) | Apache-2.0 or BSD-3-Clause | Ed25519 signing of decision records ([Ed25519 docs](https://cryptography.io/en/latest/hazmat/primitives/asymmetric/ed25519/)) | `pip install cryptography` | `gh repo clone pyca/cryptography` |
| [coinbase/x402](https://github.com/coinbase/x402) | see its LICENSE file | Stretch: testnet premium payment | `pip install x402` | `gh repo clone coinbase/x402` |

## Read but do not add today

| Repo | Why not today |
| --- | --- |
| [moj-analytical-services/splink](https://github.com/moj-analytical-services/splink) (MIT) | Bulk record linkage; Assay resolves one applicant at a time. Mention as the roadmap for member lists |
| [getzep/graphiti](https://github.com/getzep/graphiti) (Apache-2.0) | Temporal knowledge graph; adds a database and an LLM dependency |
| [onyx-dot-app/onyx](https://github.com/onyx-dot-app/onyx) (Community Edition MIT) | Company search across apps; heavy stack |
| [allenai/scispacy](https://github.com/allenai/scispacy) (Apache-2.0) | Medical NER and UMLS linking; no medical records in scope |
| [anthropics/rattle](https://github.com/anthropics/rattle) (Apache-2.0) | Research preview language for verified programs; not maintained, not for deployment, no fit |
| [guglxni/care-loop](https://github.com/guglxni/care-loop) | Your earlier chronic care project; rules require today's code and it solves a different problem |

## gh CLI notes

```bash
gh auth status                       # check you are signed in
gh repo create assay --public --clone
gh repo view --web                   # open it to check it is public
git log --reverse --format='%h %ad %s' --date=iso | head -3   # first commit must be after 11:00 AM
```
