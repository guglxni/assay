# REUSED: open source and outside work used in this project

The ContextCon Build rules allow open source libraries if you disclose what you reused. Update this file the moment you add a dependency.

| Library or resource | Link | License | What we used it for |
| --- | --- | --- | --- |
| FastAPI | https://github.com/fastapi/fastapi | MIT | API and middleware |
| Next.js | https://github.com/vercel/next.js | MIT | Frontend |
| shadcn/ui | https://github.com/shadcn-ui/ui | MIT | UI components |
| docling | https://github.com/docling-project/docling | MIT | Parsing PDFs, spreadsheets and emails |
| crawl4ai | https://github.com/unclecode/crawl4ai | Apache-2.0 | Fetching company websites (add the attribution line its README asks for) |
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
| x402 (if used) | https://github.com/coinbase/x402 | see repo | Testnet premium payment |

## Written before 11:00 AM

- `docs/`: planning documents (allowed by the rules). No code.

## Data and APIs

- Crustdata API (company identify, enrich, person search, web search, watcher)
- GLEIF LEI data (if used)
- An LLM chosen by the user through LiteLLM (bring your own key); the model used for the demo is named in the README's "Models and tools"

## Frontend (web/, npm)

| Package | Licence | Use |
| --- | --- | --- |
| next, react, react-dom | MIT | App Router frontend |
| tailwindcss, @tailwindcss/postcss, tw-animate-css | MIT | Styling |
| radix-ui (shadcn/ui primitives), class-variance-authority (Apache-2.0), lucide-react (ISC) | MIT / Apache-2.0 / ISC | Components and icons |
| swr | MIT | Data fetching |
| react-markdown | MIT | Rendering the quote letter |
| geist | OFL-1.1 | Fonts |
| eslint, eslint-config-next, typescript (Apache-2.0), @types/* | MIT / Apache-2.0 | Lint and typecheck |
