# RESEARCH: papers and sources, and what each changes in Assay

Every link below was opened while writing this suite.

| Source | What it found | What it changes in Assay | Step |
| --- | --- | --- | --- |
| [FActScore, Min et al. 2023](https://arxiv.org/abs/2305.14251) | Split long text into atomic facts and score the share supported by a reliable source; ChatGPT scored 58% on biographies; automated estimator error under 2%; `pip install factscore` | Claims are atomic; the "verified N of M" score; quote letter sentences must each map to a fact | intake, compare, issue |
| [SAFE, Wei et al. 2024](https://arxiv.org/abs/2403.18802) | An LLM splits text into facts and checks each with search queries; about 72% agreement with human annotators, over 20 times cheaper | Search-based verifier for facts Crustdata lacks, with lower confidence weight | verify (fallback) |
| [Peeters, Steiner, Bizer 2023](https://arxiv.org/abs/2310.11244) | Zero-shot LLM entity matchers rival fine-tuned models and can explain decisions | LLM only for ambiguous company candidates; explanation stored in the merge log | resolve |
| [Ditto, Li et al. 2020](https://arxiv.org/abs/2004.00584) | 96.5% F1 matching two company datasets (789K and 412K records) | The benchmark to quote; roadmap for bulk matching | resolve |
| [Crosato, Domenech, Liberati 2024](https://ideas.repec.org/a/spr/annopr/v342y2024i3d10.1007_s10479-023-05306-5.html) | Corporate website data adds value for predicting SME default where accounting data mispredicts | Company website (crawl4ai) and web signals enter verification and modifiers | verify, price |
| [Hatzesberger and Nonneman 2025](https://arxiv.org/abs/2506.18942v1) | LLM features from unstructured text improve claim cost models; RAG extracts structured data from reports | Supports extracting rating facts from free-text submissions | intake |
| [Halawi et al. 2024](https://arxiv.org/abs/2402.18563) | Retrieval plus aggregation nears crowd forecasters | Stretch: stated likelihood of loss with retrieved evidence | decide |
| [MCP Security Bench, Zhang et al. 2025](https://arxiv.org/abs/2510.15994) | 12 attack types on MCP agents; stronger agents more vulnerable | Documents and pages are untrusted; injected PDF test in the chaos suite | all, testing |
| [FrugalGPT, Chen, Zaharia, Zou 2023](https://arxiv.org/abs/2305.05176) | LLM cascades matched GPT-4 at up to 98% lower cost in their experiments | Rules and cache first, LLM only where language is needed; report cost per submission | all |

## Demand and context sources

| Source | Fact used |
| --- | --- |
| [Rough Notes on Verisk analyses](https://roughnotes.com/commercial-lines-premium-leakage-plugging-holes-better-data/) | $4.5B (commercial property) and $6.4B (commercial auto) four-year premium leakage; employee count and revenue often inaccurate in casualty lines |
| [Business Standard on the IRDAI annual report](https://www.business-standard.com/finance/personal-finance/health-insurance-claims-rejection-up-19-10-in-fy24-irdai-report-124122700754_1.html) | About Rs 26,000 crore of health claims disallowed or repudiated in FY24, 11% of claims (context for healthcare, not a claim about Assay) |
| [Forrester on AP automation in 2026](https://www.forrester.com/blogs/whats-new-for-accounts-payable-invoice-automation-in-2026) | Agentic AI for exception handling and fraud detection named as a differentiator (context) |
| ContextCon Build Builder Handbook (PDF given on the day) | Sample request, judging criteria, rules, Pibit.ai as the underwriting example, Crustdata endpoints |

## How to talk about research in the demo

Say what each paper changed, in one sentence each, not what it is. Example: "FActScore is why every claim is atomic and why the quote letter cannot contain a sentence we cannot trace to a source."
