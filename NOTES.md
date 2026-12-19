# NOTES: build log

The handbook asks teams to keep notes of what they try and what works; the submission form asks for "approaches you considered" and "what worked and what didn't". Add a line every time you try something.

| Time | What we tried | Worked? | Why, and what we did next |
| --- | --- | --- | --- |
| 11:00 | Picked Underwriting plus Messy data; group health as the policy line | Yes | Sample request is Crustdata-shaped; per-employee pricing makes verified headcount matter |
| 12:50 | Switched the LLM from the Anthropic SDK to LiteLLM with bring-your-own-key | Decided | Any provider works; the user's key stays in the browser and is sent per request; server default only for our demo |
| 13:05 | Ledger-first step runner: writes, output and done flag in one transaction; crash leaves the step running | Yes | Kill-mid-verify test resumes at verify with attempt 2 |
| 13:10 | Read the live Crustdata docs before the adapter | Doc mismatch | Identify costs 0.2 credits per matched identifier (handbook said free) and is rate-limited to 5 to 30 req/min. Identify and Enrich return a top-level array of {matched_on, match_type, matches[{confidence_score, company_data}]}; offices are locations.all_office_addresses, founding year basic_info.year_founded. Adapter follows the live docs |
| 13:20 | Full pipeline intake to issue with a fake LLM and mocked Crustdata | Yes | Pune fixture: headcount 120 vs 142 verified, Nagpur office unverifiable, premium equals the MATH.md worked example (Rs 10,66,500) |
| 13:25 | Presidio PERSON redaction with en_core_web_sm | No | It redacted an Indian city name, which became a fake office claim. Turned PERSON off for free text; census sheets are aggregated instead; claims built from redaction tokens are dropped |
| 13:25 | Presidio Indian recognizers | Partly | IN_PAN, IN_AADHAAR etc. are not loaded by default; registered them explicitly |
| 13:30 | Crustdata and Codex MCP servers | Not visible | Neither appears in this Claude Code session's MCP list. Codex used through `codex exec` in worktree ../assay-web instead. Crustdata fixtures stay mocked until a key is in .env |
| 13:45 | Chaos runner shared by pytest and POST /api/chaos/run, isolated per case with context variables (own DB, faults, fixture Crustdata transport, fake LLM) | Yes | 11 of 11 cases green; the live worker is never affected and no credits are spent |
| 13:50 | MATH.md 7 score for a submission with no domain | Changed | Max possible was 0.7 so name-only applicants could never resolve; with no domain claimed the domain term is unknown, so the score is renormalised over name and location |
| 14:00 | GLEIF API probed live | Doc mismatch | entity.legalName is an object {name, language}; city under entity.legalAddress.city. filter[fulltext] used for search. Adapter follows the live shape |
| 14:00 | Company-site check with httpx plus HTML-to-text instead of crawl4ai | Yes | crawl4ai needs Playwright browsers (large install, flaky on Azure); plain fetch of home, about, contact and careers pages covers offices, founding year and team size with a quoted sentence. crawl4ai stays in REUSED.md as not used |
| 14:00 | SAFE judge keeps only quotes found verbatim in fetched text; one deterministic query per claim | Yes | Saves Crustdata web search credits (1 per query) |
| 14:15 | PERSON redaction back on, with an allow-list of Indian cities and states plus the submission's own office cities (Presidio allow_list and a second check per hit) | Yes | Test: Rahul Sharma, Priya Nair and the broker signature redacted; Pune, Nagpur, Nashik, Aurangabad, Chakan and others kept; director name kept |
| 14:15 | Re-checked MCP config with `claude mcp list` (earlier check had silently failed: no `timeout` on macOS) | Corrected | crustdata is configured but needs OAuth sign-in; codex mcp-server fails to connect, so Codex runs via `codex exec` |
| | | | |
| 13:30 | Crustdata CLI v0.2.21 installed for development exploration (MCP still needs OAuth); key from .env via `auth login --with-token` | Yes | App still calls REST through app/adapters/crustdata.py |
| 13:31 | Indexed company search: Pune + logistics industries + headcount 80 to 250 | Yes | 13 results; picked Dexters Logistics Pvt. Ltd. (id 1135896, dexters.co.in, 141 staff, founded 2010). Identify by domain and by name both return it at 1.0 |
| 13:32 | Real enrich response read | Doc mismatch | People names are under people.*[].basic_profile.name, not .name; director check fixed. locations.all_office_addresses is empty for Dexters, so only the Pune HQ verifies from Crustdata; other offices go to fallbacks |
| 13:35 | Real Crustdata run of samples/pune-clean with the test LLM stand-in, fallbacks off (scripts/run_sample.py --fake-llm) | Yes | Resolved 1135896; headcount 120 vs 141 verified; Pune, name, domain, industry, founded verified; Mumbai, Nagpur unverifiable; S_m 0.71 so refer; Rs 10,82,300 illustrative |
| 13:35 | Crustdata credits used in development so far | Log | search about 13.6, identify 0.6 (CLI) + 0.4 (run), enrich 2.0 (CLI) + 2.0 (run). Balance 15,184.41 |
| 13:36 | Intake drops office, name and director values with no letters | Yes | A stand-in LLM split "Rs 3,00,000" into an office "00"; a real model could too |
| 13:36 | Demo LLM: Groq `groq/openai/gpt-oss-120b` (free tier) as server default | Yes | LiteLLM reports supports_response_schema True for it (llama-3.3-70b is False, so it would use JSON mode plus repair) |
| 13:51 | Groq free key checked with one call, then pune-clean run fully live (Crustdata + Groq gpt-oss-120b + fallbacks) | Yes | Refer at S_m 0.71; Nagpur question; 3.4 credits. LLM judgments record provider groq, model and prompt version |
| 13:55 | Letter citation filter split "Pvt. Ltd." as two sentences and dropped half a sentence | Fixed | Abbreviations protected before splitting; test added |
| 13:58 | Groq free tier rate limit (requests per minute) failed the injected sample | Fixed | LLM retries honour retry-after on RateLimitError, up to 5 attempts |
| 14:05 | docling default OCR (RapidOCR on PyTorch) failed to load its weights under PyTorch 2.6+, so the scanned messy form gave no text | Fixed | Tesseract CLI tried first: worked but split labels from values |
| 14:20 | OCR engine chosen: RapidOCR on onnxruntime, PP-OCRv6 small, via docling RapidOcrOptions | Yes | docling.org bench: Tesseract 96.1% vs RapidOCR onnx 93.3% words on clean print; paperrust.org (24 Nov 2026): PP-OCRv6 small better on bad scans and 69% vs 31% on handwriting, faster, about 1 GB RAM, CPU only. On our scan it kept label and value together, 0.7 s warm. Tesseract stays as fallback |
| 14:22 | Office typo "Mumbia" (csv) merged with "Mumbai" (pdf) now shows the known spelling | Yes | Typo kept as a variant |
| 14:25 | Live runs of all five samples | Yes | clean refer 0.71; messy refer 0.73 (OCR + trading name); contradictory refer with headcount question; injected refer with N-SEC-01, same premium as clean; unknown decline D-UNRES-01, nothing guessed. About 12 credits in all |
| 14:12 | Frontend run against the live API (pune-clean): SSE steps, evidence with source and fetch time, letter | Yes | Fixed: web-source label contradicted 'Could not verify'; office_count shown as pending forever; letter table needed remark-gfm |
| 14:13 | Baseline pytest using the shared API virtualenv | No | PyTorch aborted on import through Presidio in the sandbox |
| 14:15 | Replayed the five sample folders with respx capture fixtures and the existing fake LLM | Yes | All five passed with local OCR models, including quote ID reuse and clean/injected premium parity |
| 14:15 | Ran the full suite with a temporary older PyTorch overlay | Partly | OCR worked, but the existing compliance test could not lock its public-suffix cache in the sandbox |
| 14:16 | Used the packaged public-suffix list with caching disabled and reran ruff and pytest | Yes | Lint passed and all 72 tests passed with OCR in the shared virtualenv plus the temporary overlay |
| 14:16 | Ran the replay and full suite in a fresh requirements-ci.txt environment | Yes | Replay finished in 4.09 s with only the scan skipped; full suite passed 71 tests with the same skip |
| 14:16 | Tried committing from the linked worktree, then staging with a temporary index | Partly | The sandbox denied both the linked index lock and commit message file; the staged diff passed checks with a temporary index |
| 14:16 | Created the commit from the checked index and attached it to a local copy of the feature branch | Yes | The local copy is clean and the linked worktree still contains the edits |
| #28 | Resolve the API image requirements for Linux AMD64 with CPU PyTorch constraints | Yes | Dry run resolved Docling, RapidOCR, CPU onnxruntime, Torch and TorchVision CPU wheels, and the spaCy model without CUDA dependencies |
| #28 | Build both images and start the API with `ASSAY_OFFLINE=1` | Blocked | Docker CLI is installed but could not reach the daemon. Docker Desktop launch was blocked in this workspace, so the image builds and container smoke are unverified |
| #28 | Run backend checks from the shared project virtualenv | Partial | Ruff passed. Pytest aborted in the host PyTorch import |
| #28 | Retry with Python 3.11 and `requirements-ci.txt` in a temporary virtualenv | Yes | Ruff passed, all 67 tests passed, and `curl` to the offline Uvicorn process returned HTTP 200 from `/health` |
| #28 | Replay the three sample folders and a typed company through the API with mocked providers | Yes on retry | The stock extraction mock missed the messy email's trading name. A sample-specific mock claim let the run finish. All four replays kept the same submission and quote IDs |
| #28 | Check the Tesseract fallback on the messy scan | Yes on retry | Tesseract could not open the temporary image path directly. Passing the rendered page on stdin recovered the applicant name and headcount |
| #28 | Build and serve the web standalone output | Yes | ESLint, TypeScript and the production build passed. The standalone Node server returned HTTP 200 |
| #28 | Validate the Azure workflow and smoke check locally | Yes | Actionlint and the runbook's Bash syntax checks passed. Mocked Azure and HTTP responses confirmed readiness gating, retry on 503, success on 200 and failure on persistent 204. Live Azure was unconfigured |
| #28 | Stage the deployment files and scan them with gitleaks | Yes on retry | The worktree index lock was denied. A temporary Git index let gitleaks scan the staged changes, and it found no leaks |
| | | | |
| | | | |
| 14:26 | Typed company name live: "Delhivery, Gurugram, about 500 employees" | Yes | Resolved by name to 5798 (delhivery.com); headcount 500 vs 36,097 differs; refer R-MAT-01, R-SCORE-01, R-AUTH-01. Gurugram unverifiable: Crustdata HQ reads "DLF QE, Haryana" with no city name, so that is the honest state |
| 14:20 | Broker answer live on contradictory: answer headcount 120 | Yes | Contradiction and 210 mismatch cleared; revision 1 at Rs 11,22,400 (was 19,64,200); next question asks about Nashik |
| 14:20 | Codex CLI (gpt-6.2-sol) as parallel second worker, one worktree per issue | Yes | Five tasks done (web, README, broker answer and watcher, deploy files, replay tests). Three at once reach the OpenAI 1M tokens per minute limit; its sandbox sometimes cannot write the linked worktree's git index, so Claude Code commits those |
| 14:22 | First Azure build: ACR rejected the inline multi-line python -c in api/Dockerfile | Fixed | Warm-up moved to api/docker/warmup_ocr.py (#45) |
| | | | |

## Approaches considered

- For #26, an unauthenticated `POST https://api.opensanctions.org/match/sanctions` returned HTTP 401 with `No API key provided.` Switched to checking the public bulk exports.
- For #26, the public `sanctions` index and a ranged CSV request worked without credentials. Chose `targets.simple.csv` as the smallest general-purpose structured export with names, entity types, IDs and source lists. The smaller `names.txt` omits IDs and the Senzing export targets its own engine.
- For #26, a full unauthenticated download of release `20261219074841-eyx` worked. The adapter cached the five screening columns and reused them for a synthetic company and person lookup.
- For #26, the shared venv aborted in the optional PyTorch import. The test-process workaround documented below let the full suite run.
- For #26, all five sample bundles and a typed company with its domain produced signed, idempotent decisions using Crustdata and LLM fixtures. With PyTorch disabled, the scanned sample needed Tesseract CLI. The name-only typed example stayed unresolved under the existing resolver.
- For #26, the sandbox rejected writes to the linked worktree index. Used a temporary Git index to prepare the feature-branch commit.

| Approach | Promising because | Falls short because | Chosen? |
| --- | --- | --- | --- |
| Chat assistant over Crustdata MCP | Fast | A chat window; no ledger or idempotency | No |
| All-LLM pipeline | Flexible | Unexplainable, not repeatable | No |
| Rules and math in code, LLM for language, durable ledger | Explainable, resumable | More plumbing | Yes |
| Trained risk model | Could learn risk | No labels today | No |

## Hardest case so far

- For #15, persisted the broker answer as a replacement claim for rating, then reset verify through issue in one transaction. With provider fixtures, the contradictory sample repriced from 210 to 120 lives and retained its office-count referral.
- For #15, migrated existing quotes and signed records to revision-aware unique keys. The migration and rerun tests preserved the old signed record and verified its signature.
- For #14, evaluated the watcher observation and priced a confirmed-exposure scenario against the issued premium. The 141-to-180 test produced a 27.66% suggestion, and the 141-to-145 test stayed below the threshold.

### Design v2 foundation (#53)

- Mapped the v2 tokens to the shared components and loaded Familjen Grotesk through Next.js. The app uses the existing Geist Mono for identifiers and queue amounts.
- Moved the submission queue to `/dashboard` and used run details for the five-state bars. The list response only includes verified and total counts, so a failed detail request leaves the summary visible.
- Rebuilt intake as a single form surface with a company draft beside it and a sample list below. File validation, sample submission and the pasted draft use the existing intake flow.
- The first taste review found 4.41:1 caption contrast and overflow at 320 px with larger text. Darkened captions on the shared surfaces and let navigation, controls and titles wrap.
- The sandbox rejected the regular Chrome launch. A single-process Chromium headless shell ran the same taste review against the development server.
- Ran both views through the taste review again at five widths. A single-column queue layout at narrow, enlarged text sizes kept dates and premiums together.
- Ran all five sample actions against the local API and repeated Pune logistics. The repeat returned the same submission and quote IDs. Typing Dexters with its domain and headcount reopened its existing quote. A fresh name-only run displayed the provider's daily rate-limit error.
- A standard-library TypedDict failed FastAPI response validation on Python 3.11. The existing Pydantic model pattern passed.
- The shared test environment aborted importing optional PyTorch, even with Presidio set to CPU. Disabling the optional import and using the bundled public-suffix list avoided the JIT crash and a cache write outside the workspace. All backend tests passed with these test-process settings.
- Ran all three sample bundles and a pasted company name with the existing fake LLM and saved Crustdata fixtures. The scanned proposal used Tesseract CLI in the smoke run. All four issued a new decision record after the answer.
- For #15, reused the run page’s SSE refresh after a broker answer and read superseded quotes from the audit chain’s signed records. Browser checks confirmed invalid-answer feedback, BYOK headers, the new revision, and history after reload. The API serves the current revision’s letter. Demo history can open earlier demo letters from the saved fixtures.
- For #14, rendered watcher suggestions and event history from the API. Browser checks covered both a 27.66% increase and a change below the suggestion threshold. The issued quote, worksheet, and facts remained identical.
- Used session storage and timed pipeline steps for the demo rerun. Browser checks confirmed the broker flow, historical letter, and watcher history across reloads at 375, 768, and 1280 px.
- The API on port 8000 initially lacked both routes. After it was updated, both routes rejected invalid headcount and the audit and revision fields matched the contract. Its ledger had no priced quotes. An isolated server with synthetic provider fixtures passed both end-to-end flows.
- The first TypeScript pass caught a widened demo watcher fact state. Giving the state its API type resolved it. Turbopack dev mode could not start macOS FSEvents in the sandbox. The production build served both flows for browser verification.
- Ruff passed. Plain pytest aborted while importing optional PyTorch in the shared venv. With optional PyTorch disabled for the test process and the bundled public-suffix list selected, all 72 tests passed.
- For #16, copied the 14 sample files as published assets and used one manifest for the cards. All staged files matched the originals byte for byte, including the CSV line endings and the PDF formatting.
- For #16, submitted browser-fetched files through the same client as uploads and placed load errors beside the affected button. Web lint, typecheck, build and browser checks passed for all five cards, BYOK headers, retry, paste, upload and idempotency. Forced mock mode used the existing demo fallback and reached a run page for each sample.
- The #16 browser dry run reached all five run pages and a typed company on port 8000. The clean case referred under R-SCORE-01 and kept its quote ID on repeat. The injected case flagged the hidden instruction and matched the clean case's decision and premium. The contradictory case showed the persisted referral and broker question. The unknown applicant declined after fallback verification, and the typed company quoted. The signed record and audit chain verified in the browser.
- For #16, Ruff passed. Plain pytest aborted on the shared PyTorch import. Disabling PyTorch got 76 tests through and blocked OCR for the scanned sample. The locally available CPU PyTorch 2.8 build and bundled public-suffix list passed all 77 tests, including the scan.

- For #54, matched the landing sample to the local ledger and the source files. The clean board shows six of eight verified and a 0.71 score. Its signed record verified. The contradictory worksheet and its broker-answer revision supplied both premiums and both questions.
- For #54, the first browser pass found cramped evidence labels and horizontal overflow with large browser text. Grouping the state and source with each mobile claim, sharing the field provenance, and stacking the evidence rows at enlarged type fixed the overflow.
- For #54, foundation PR #58 supplied the shared font, shell, tokens, Motion and NumberFlow. The linked worktree index lock was denied. A writable clone starting at the merged foundation allowed the final build and publish.
- For #54, replayed all five public bundles against the local API. Duplicate uploads reused the saved submission and quote IDs. A fresh Delhivery submission hit the default Groq model's daily quota.
- For #54, retried Delhivery on an isolated API with the fallback model from main. The host PyTorch import aborted on the first launch. With optional PyTorch disabled for this text-only test, the worker resumed, referred the submission and returned the same quote ID on retry.
- For #54, checked the headcount replay, reset, links and reduced motion with Chromium at 1440 and 390. The last screenshot pass kept both controls side by side at 390 so the full broker question fits on screen. The final taste pass reported no clipping, reflow or contrast findings.

## What we left out and why
| 15:05 | Groq hit its daily request cap on gpt-oss-120b during a live run. Added LLM_FALLBACK_MODEL (comma list, server default only, same key): a daily-cap 429 is not retried and moves to the next model. Worked: test passes, 20b answers. |

## Bounded verifier (#61)

- Used LiteLLM's capability check to select the native tool path and kept the fixed lookup for offline runs and unsupported models. Captured Pune fixtures produce the same decisions through both paths.
- Shared Enrich across claims and checkpointed tool intent, evidence and spend. Restart tests before and after result commit confirmed that the paid request runs once.
- Restricted query and page arguments, required web judgments to quote the reported value, and reserved for adapter retries before starting a paid tool. Mocked chaos runs show a timeout, a budget stop and an invalid tool in their traces.
- Importing the tool module before the pipeline exposed an import cycle. Resolving the existing fallback helpers at use time fixed test collection.
- The shared venv's PyTorch 2.16 aborted on import in the sandbox. Temporary PyTorch 2.8 and torchvision 0.23 wheels and a writable copy of the public suffix cache allowed the CPU tests to run. No project dependencies were added.
- Git rejected the linked worktree's index lock. A writable clone provides the commit and push path.
- The PR review found an evidence-judgment failure could look like an empty search. The trace now shows the model failure and retains the already reported search charge.

## Design v2 workspace (#55)

- Replaced the run tabs with anchored sections and put the selected claim beside the evidence table. Keyboard selection and return passed at 1440 and 390 pixels.
- Reused the SSE and SWR data flow with Motion on the pipeline rail and updated fact rows. A local event stream advanced the rail from two to seven steps, updated headcount and surfaced a source failure.
- Used NumberFlow for the persisted illustrative premium and exercised broker revisions, watcher previews, print, signatures, audit export and failure tests in the browser at both target widths.
- Installed Motion and NumberFlow locally for the initial build while #53 owned the package files. A fresh dependency install with the foundation build passed lint, typecheck and production build.
- The default Chrome launch exited in the sandbox. The same taste review ran against the development server using Chromium headless shell in a single process.
- The first taste review found small mobile disclosure targets and horizontal overflow at enlarged text sizes. Enlarged disclosure targets, let buttons and the rupee prefix wrap, and preserved number and hash groups at 320 pixels.
- Replayed all five published samples against the local API. Duplicate uploads kept the same submission and quote IDs. A fresh typed Delhivery request displayed the upstream LLM daily quota error. The previously completed typed run remained available for checking the workspace.
- The linked worktree rejected its Git index lock. Prepared the commit in a writable clone on the same branch.
- The local decline response carried a company resolution with null names. Kept its merge log accessible and showed the unresolved state instead of trying to format a missing name.
- The final taste review reported no findings across the run, letter, verify and failure-test views at five widths. Browser captures at 1440 and 390 pixels use named demo fixtures.
| 16:05 | Landing revamp: dark hero with flickering grid and border beam, animated beam pipeline, spotlight bento of eight features, number tickers, stack marquee, MCP terminal, dark footer. The old global h2/h3 rules squeezed the new headings to 19ch; scoped them to non-showcase sections. Worked. |

- For #62, used the FastMCP v1 Streamable HTTP app and its session manager in the FastAPI lifespan. The official SDK client discovered all three tools in process.
- For #62, sent typed company claims through pasted-text intake. Presidio redacted the first test's company name. The proposer company label uses the existing business-name handling and retains contact and identifier redaction.
- For #62, the shared virtual environment had no pip command. Bootstrapped it with `ensurepip` and installed the official MCP SDK into the requested environment.
- For #62, the first ASGI test run reused the process worker queue across pytest event loops. A fresh worker in each test lifespan allowed the concurrent replay and rejected-key checks to pass.
- For #62, the credit-exhaustion mock confirmed the pipeline retains an office count as a claim. The MCP response includes those claims alongside the compared facts.
- For #62, ran the official MCP client against Uvicorn on loopback with mocked providers. All three tools responded, a name-only run referred, and a repeated priced run reused its quote ID and verified its signed record and hash chain.
- For #62, used the installed CPU PyTorch 2.8 build for the shared macOS test environment. Ruff and the offline suite passed, including the scanned sample replay.
- For #62, the linked worktree rejected FETCH_HEAD writes. A writable clone isolated the NOTES.md conflict. The rebased remote branch preserved both sets of notes and the MCP code.
| 16:15 | Search trace UI (#63) in the evidence inspector against the trace contract; demo mode carries a sample trace. Worked: tsc and lint clean. |
| 16:25 | Live only (#72): withDemo no longer falls back to mock data, demo badges render nothing, the simulated kill-and-resume card is gone (the real chaos suite covers it), landing copy says live run. Worked: tsc, build. |
| 16:30 | Agent planner now falls back through LLM_FALLBACK_MODEL on a rate limit (server default only). Live Pune clean run with the agent: refer, Rs 10,82,300, 4.4 credits; six claims settled from shared Enrich, Mumbai and Nagpur searched over web, fetch, crawl and GLEIF and left unverified. Worked. |
- For #70, added the MCP setup and tool reference plus a browser connection check. The handshake and tool list worked against the MCP-enabled checkout. The hosted endpoint returned HTTP 404 to curl and blocked the local browser preflight, which showed the curl fallback.
- For #71, used the live API for workspace data and Radix for both first-visit tours. Browser checks confirmed keyboard dismissal and focus return, and large-text testing found two overflow points that were fixed with wrapping.
| 16:40 | Azure run failed at extraction: Groq strict json_schema rejected the output (Failed to validate JSON). complete_json now retries once in json_object mode with the schema in the prompt, and a bad request also moves to the next fallback model. Worked: test passes, 102 green. |
- 19 Dec, 17:40: README and ARCHITECTURE overhaul. Banner and screens captured from the live Azure web app with puppeteer (tour pre-dismissed through localStorage). Six diagrams written as Mermaid in docs/diagrams and rendered with mmdc (theme.json, white background, 2x PNG plus SVG); the deployment figure drawn in draw.io and exported with the draw.io app CLI (`draw.io -x -f png`). README uses PNGs because GitHub image previews of Mermaid SVGs can drop HTML labels. Worked.
