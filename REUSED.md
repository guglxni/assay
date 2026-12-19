# REUSED: open source and outside work used in this project

The ContextCon Build rules allow open source libraries if you disclose what you reused. Update this file the moment you add a dependency.

| Library or resource | Link | License | What we used it for |
| --- | --- | --- | --- |
| FastAPI | https://github.com/fastapi/fastapi | MIT | API and middleware |
| MCP Python SDK | https://github.com/modelcontextprotocol/python-sdk | MIT | FastMCP Streamable HTTP server and local test client |
| Next.js | https://github.com/vercel/next.js | MIT | Frontend |
| shadcn/ui | https://github.com/shadcn-ui/ui | MIT | UI components |
| docling | https://github.com/docling-project/docling | MIT | Parsing PDFs, spreadsheets and emails |
| RapidOCR | https://github.com/RapidAI/RapidOCR | Apache-2.0 | OCR for scanned PDFs through docling (PP-OCRv6 small models) |
| onnxruntime | https://github.com/microsoft/onnxruntime | MIT | CPU inference backend for RapidOCR |
| Tesseract | https://github.com/tesseract-ocr/tesseract | Apache-2.0 | OCR fallback (system binary) |
| PyTorch and TorchVision | https://github.com/pytorch/pytorch and https://github.com/pytorch/vision | BSD-3-Clause | CPU wheels for Docling inference in the API image |
| crawl4ai (planned, not used) | https://github.com/unclecode/crawl4ai | Apache-2.0 | Replaced by a plain httpx fetch of the company site (see NOTES.md 14:00) |
| httpx | https://github.com/encode/httpx | BSD-3-Clause | HTTP client |
| tenacity | https://github.com/jd/tenacity | Apache-2.0 | Retries |
| RapidFuzz | https://github.com/rapidfuzz/RapidFuzz | MIT | Name matching |
| cryptography | https://github.com/pyca/cryptography | Apache-2.0 or BSD-3-Clause | Ed25519 signatures |
| SearXNG (container, unmodified) | https://github.com/searxng/searxng | AGPL-3.0 | Self-hosted search fallback |
| LiteLLM | https://github.com/BerriAI/litellm | MIT (core; the `enterprise/` folder is separately licensed and not used) | One adapter for any LLM provider, bring your own key |
| respx | https://github.com/lundberg/respx | BSD-3-Clause | Mocking Crustdata HTTP in tests and the chaos suite |
| pytest, pytest-asyncio | https://github.com/pytest-dev/pytest | MIT, Apache-2.0 | Tests |
| Ruff | https://github.com/astral-sh/ruff | MIT | Lint in CI |
| python-dotenv | https://github.com/theskumar/python-dotenv | BSD-3-Clause | Loading .env |
| Pydantic | https://github.com/pydantic/pydantic | MIT | Schemas and validation |
| Microsoft Presidio (analyzer, anonymizer) | https://github.com/microsoft/presidio | MIT | PII redaction at intake |
| spaCy and en_core_web_sm | https://github.com/explosion/spaCy | MIT | NLP engine for Presidio |
| pypdf | https://github.com/py-pdf/pypdf | BSD-3-Clause | PDF text layer when docling is not installed |
| openpyxl | https://foss.heptapod.net/openpyxl/openpyxl | MIT | Reading .xlsx location sheets |
| PyYAML | https://github.com/yaml/pyyaml | MIT | guidelines.yaml and rates.yaml |
| ReportLab (dev, sample generation only) | https://www.reportlab.com/opensource/ | BSD-3-Clause | Making the synthetic proposal PDFs |
| Pillow | https://github.com/python-pillow/Pillow | MIT-CMU (HPND) | Generating scan-like PDFs for samples and the API image's OCR warmup |
| x402 (if used) | https://github.com/coinbase/x402 | see repo | Testnet premium payment |

## Written before 11:00 AM

- `docs/`: planning documents (allowed by the rules). No code.

## Data and APIs

- Crustdata API (company identify, enrich, person search, web search, watcher)
- GLEIF LEI data via api.gleif.org (CC0), legal name and registered city fallback
- [OpenSanctions Consolidated Sanctions](https://www.opensanctions.org/datasets/sanctions/), `targets.simple.csv` (CC BY-NC 4.0, non-commercial use only), runtime data for local company and decision-maker screening
- An LLM chosen by the user through LiteLLM (bring your own key); the model used for the demo is named in the README's "Models and tools"

## Development tools (not shipped)

| Tool | Source | Use |
| --- | --- | --- |
| Crustdata CLI v0.2.21 | https://docs.crustdata.com/for-agents/cli | Exploring real responses to build fixtures in api/tests/fixtures |
| Groq (free tier) via LiteLLM | https://console.groq.com | Demo server-default LLM, `groq/openai/gpt-oss-120b`; users can bring any LiteLLM model |
## Frontend (web/, npm)

| Package | Licence | Use |
| --- | --- | --- |
| next, react, react-dom | MIT | App Router frontend |
| tailwindcss, @tailwindcss/postcss, tw-animate-css | MIT | Styling |
| radix-ui (shadcn/ui primitives), class-variance-authority (Apache-2.0), lucide-react (ISC) | MIT / Apache-2.0 / ISC | Components and icons |
| swr | MIT | Data fetching |
| react-markdown, remark-gfm | MIT | Rendering the quote letter (GFM tables) |
| geist | OFL-1.1 | Geist Mono for identifiers and amounts |
| [Familjen Grotesk](https://github.com/Familjen-Sthlm/familjen-grotesk) | OFL-1.1 | Landing and workspace typeface, self-hosted through Next.js font optimization |
| [motion](https://github.com/motiondivision/motion) | MIT | Headcount evidence and broker question transitions on the landing page, plus run-view motion |
| [@number-flow/react](https://github.com/barvian/number-flow) | MIT | Indian-formatted premium transitions for the landing replay and run views |
| eslint, eslint-config-next, typescript (Apache-2.0), @types/* | MIT / Apache-2.0 | Lint and typecheck |

## Container images and deployment

| Tool or resource | Source | Licence | Use |
| --- | --- | --- | --- |
| Official Python image (Debian slim) | https://github.com/docker-library/python | PSF-2.0 for Python, Debian component licences vary | API runtime |
| Official Node.js image (Alpine) | https://github.com/nodejs/docker-node | MIT for Node.js, Alpine component licences vary | Build and serve the standalone web app |
| Azure Login | https://github.com/Azure/login | MIT | GitHub Actions OIDC authentication |
| Azure CLI | https://github.com/Azure/azure-cli | MIT | ACR login and Container Apps updates |

## Workspace UI (#55)

| Package | Licence | Use |
| --- | --- | --- |
| [motion](https://github.com/motiondivision/motion) | MIT | Pipeline progress and fact updates |
| [@number-flow/react](https://github.com/barvian/number-flow) | MIT | Changes to the illustrative premium |
| Magic UI (animated-beam, border-beam, marquee, number-ticker, blur-fade, shimmer-button, terminal, flickering-grid, animated-shiny-text, dot-pattern) | MIT | Landing page motion components, installed through the shadcn registry |
| React Bits (SpotlightCard) | MIT + Commons Clause | Feature tiles on the landing page |
| clsx | MIT | Class name joining for the cn helper |
| tailwind-merge | MIT | Tailwind class merging for the cn helper |
