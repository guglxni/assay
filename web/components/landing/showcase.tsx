"use client";

import Link from "next/link";
import { forwardRef, useRef, type ReactNode } from "react";
import { MotionConfig } from "motion/react";
import {
  ArrowRight, Bot, Building2, Database, FileSpreadsheet, FileText, Fingerprint, Globe, KeyRound,
  Landmark, Mail, MessageSquareQuote, PenLine, ScanLine, ScanText, Search, ShieldAlert, ShieldCheck, Workflow,
} from "lucide-react";
import { AnimatedBeam } from "@/components/ui/animated-beam";
import { AnimatedShinyText } from "@/components/ui/animated-shiny-text";
import { BlurFade } from "@/components/ui/blur-fade";
import { BorderBeam } from "@/components/ui/border-beam";
import { FlickeringGrid } from "@/components/ui/flickering-grid";
import { Marquee } from "@/components/ui/marquee";
import { NumberTicker } from "@/components/ui/number-ticker";
import { ShimmerButton } from "@/components/ui/shimmer-button";
import { AnimatedSpan, Terminal, TypingAnimation } from "@/components/ui/terminal";
import SpotlightCard from "@/components/SpotlightCard";
import { cn } from "@/lib/utils";

const REPO = "https://github.com/guglxni/assay";
const API = "https://assay-api.delightfulmeadow-f5d3a6d4.centralindia.azurecontainerapps.io";
const MINT = "#6EE7B7";

export function MotionRoot({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

function GithubMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

function Logo({ className }: { className?: string }) {
  return (
    <Link href="/" aria-label="Assay home" className={cn("inline-flex items-center gap-2 text-[22px] font-medium tracking-[-0.02em]", className)}>
      <span className="grid size-8 place-items-center rounded-[9px] bg-[#0E5A4A] text-white"><ScanLine size={18} strokeWidth={1.8} aria-hidden /></span>
      Assay
    </Link>
  );
}

const nav = [
  ["Product", "#features"],
  ["How it works", "#pipeline"],
  ["Evidence", "#evidence"],
  ["For agents", "/agents"],
  ["Stack", "#stack"],
] as const;

function Nav() {
  return (
    <header className="relative z-20 mx-auto flex w-full max-w-[1240px] items-center justify-between gap-6 px-6 py-5 md:px-10">
      <Logo className="text-white" />
      <nav aria-label="Landing" className="hidden items-center gap-7 text-[15px] text-white/70 md:flex">
        {nav.map(([label, href]) => (
          <a key={href} href={href} className="transition-colors duration-200 hover:text-white">{label}</a>
        ))}
      </nav>
      <div className="flex items-center gap-3">
        <a href={REPO} aria-label="Source on GitHub" className="hidden size-9 place-items-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white sm:grid">
          <GithubMark />
        </a>
        <Link href="/dashboard" className="rounded-full bg-white px-4 py-2 text-[14px] font-medium text-[#07110E] transition-colors duration-200 hover:bg-[#D7F5E8]">
          Open workspace
        </Link>
      </div>
    </header>
  );
}

const traceSteps = [
  { tool: "crustdata_identify", note: "dexters.co.in, match 1.00" },
  { tool: "crustdata_enrich", note: "headcount.total 141" },
  { tool: "compare", note: "120 vs 141, within 20%" },
] as const;

const heroClaims = [
  { field: "Headcount", value: "120", state: "Verified", tone: "ok" },
  { field: "Legal name", value: "Dexters Logistics Pvt. Ltd.", state: "Verified", tone: "ok" },
  { field: "Head office", value: "Pune", state: "Verified", tone: "ok" },
  { field: "Office", value: "Mumbai", state: "Could not verify", tone: "muted" },
] as const;

function HeroCard() {
  return (
    <div className="relative overflow-hidden rounded-[18px] border border-white/10 bg-[#0B1713]/90 p-5 shadow-[0_40px_120px_-40px_rgba(16,185,129,0.35)] backdrop-blur md:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[13px] text-white/50">Submission from broker email, PDF and sheet</p>
          <p className="mt-1 text-[19px] font-medium tracking-[-0.01em] text-white">Dexters Logistics Pvt. Ltd.</p>
        </div>
        <span className="rounded-full border border-amber-300/30 bg-amber-300/10 px-3 py-1 text-[13px] text-amber-200">Refer</span>
      </div>
      <ul className="mt-5 divide-y divide-white/[0.07] rounded-xl border border-white/[0.07] bg-white/[0.02]">
        {heroClaims.map((c, i) => (
          <BlurFade key={c.field + c.value} delay={0.5 + i * 0.12} inView>
            <li className="flex items-center justify-between gap-3 px-4 py-3 text-[14px]">
              <span className="min-w-0"><span className="text-white/45">{c.field}</span> <span className="ml-2 text-white">{c.value}</span></span>
              <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-[12px]",
                c.tone === "ok" ? "bg-emerald-400/10 text-emerald-300" : "bg-white/[0.06] text-white/55")}>
                {c.tone === "ok" ? "✓ " : "– "}{c.state}
              </span>
            </li>
          </BlurFade>
        ))}
      </ul>
      <div className="mt-4 rounded-xl border border-white/[0.07] bg-black/30 p-4 font-mono text-[12.5px] leading-6">
        <p className="mb-1 font-sans text-[12px] text-white/45">Search trace for headcount</p>
        {traceSteps.map((s, i) => (
          <BlurFade key={s.tool} delay={1.1 + i * 0.18} inView>
            <p className="flex gap-3"><span className="text-white/30">{i + 1}</span><span className="text-emerald-300">{s.tool}</span><span className="truncate text-white/60">{s.note}</span></p>
          </BlurFade>
        ))}
      </div>
      <div className="mt-4 flex items-end justify-between">
        <div>
          <p className="text-[12px] text-white/45">Illustrative annual premium</p>
          <p className="text-[26px] font-medium tracking-[-0.02em] text-white">Rs 10,82,300</p>
        </div>
        <p className="text-right text-[12px] text-white/40">Live run on Azure,<br />Crustdata data fetched 14:10 IST</p>
      </div>
      <BorderBeam size={120} duration={9} colorFrom={MINT} colorTo="#0E5A4A" />
    </div>
  );
}

export function DarkHero() {
  return (
    <section data-showcase className="relative isolate overflow-hidden bg-[#07110E] text-white" aria-labelledby="hero-title">
      <FlickeringGrid className="absolute inset-0 -z-10 [mask-image:radial-gradient(900px_circle_at_70%_30%,white,transparent)]"
        squareSize={4} gridGap={6} color={MINT} maxOpacity={0.18} flickerChance={0.08} />
      <div aria-hidden className="absolute -top-40 left-1/2 -z-10 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(14,90,74,0.55),transparent)] blur-2xl" />
      <Nav />
      <div className="mx-auto grid max-w-[1240px] items-center gap-12 px-6 pb-20 pt-10 md:px-10 lg:grid-cols-[1.2fr_1fr] lg:pb-28 lg:pt-16">
        <div>
          <BlurFade delay={0.05}>
            <a href="#features" className="group inline-flex rounded-full border border-white/10 bg-white/[0.04] px-1 py-1 text-[13px] transition-colors hover:border-white/20">
              <AnimatedShinyText className="mx-0 inline-flex items-center gap-2 px-3 text-white/70">
                Agentic verifier, MCP server, signed decisions <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" aria-hidden />
              </AnimatedShinyText>
            </a>
          </BlurFade>
          <h1 id="hero-title" className="mt-6 text-[clamp(2.6rem,4.7vw,4.4rem)] font-medium leading-[1.02] tracking-[-0.035em]">
            <BlurFade delay={0.12}><span className="block">Every broker claim,</span></BlurFade>
            <BlurFade delay={0.22}><span className="block">checked before you</span></BlurFade>
            <BlurFade delay={0.32}><span className="block bg-gradient-to-r from-[#A7F3D0] via-[#6EE7B7] to-[#34D399] bg-clip-text text-transparent">price it.</span></BlurFade>
          </h1>
          <BlurFade delay={0.45}>
            <p className="mt-6 max-w-[34rem] text-[18px] leading-[1.55] text-white/65">
              Assay reads a messy broker submission, checks every claim against Crustdata and open sources, prices group health cover on verified exposure, and signs the decision it made.
            </p>
          </BlurFade>
          <BlurFade delay={0.55}>
            <div className="mt-9 flex flex-wrap items-center gap-4">
              <Link href="/new#samples" aria-label="Run a live example submission">
                <ShimmerButton background="#0E5A4A" shimmerColor="#A7F3D0" className="px-6 py-3 text-[15px] font-medium">
                  Run a live example <ArrowRight size={16} className="ml-2" aria-hidden />
                </ShimmerButton>
              </Link>
              <a href="#pipeline" className="inline-flex items-center gap-2 rounded-full px-4 py-3 text-[15px] text-white/75 transition-colors hover:text-white">
                See how it works <ArrowRight size={15} aria-hidden />
              </a>
            </div>
          </BlurFade>
        </div>
        <BlurFade delay={0.3} offset={14}>
          <HeroCard />
        </BlurFade>
      </div>
      <Stats />
    </section>
  );
}

const stats = [
  { value: 5, label: "fact states, each with its rule" },
  { value: 7, label: "persisted pipeline steps that resume after a crash" },
  { value: 8, label: "failure cases in the chaos suite" },
  { value: 0, label: "prices, states or decisions written by a model" },
];

function Stats() {
  return (
    <div className="border-t border-white/[0.07]">
      <dl className="mx-auto grid max-w-[1240px] grid-cols-2 gap-px px-6 md:grid-cols-4 md:px-10">
        {stats.map((s) => (
          <div key={s.label} className="py-8 pr-6">
            <dt className="sr-only">{s.label}</dt>
            <dd className="text-[44px] font-medium leading-none tracking-[-0.03em] text-white">
              {s.value === 0 ? <span>0</span> : <NumberTicker value={s.value} className="text-white" />}
            </dd>
            <p aria-hidden className="mt-3 max-w-[15rem] text-[14px] leading-snug text-white/55">{s.label}</p>
          </div>
        ))}
      </dl>
    </div>
  );
}

const Node = forwardRef<HTMLDivElement, { icon: ReactNode; label: string; sub?: string; strong?: boolean }>(
  function Node({ icon, label, sub, strong }, ref) {
    return (
      <div ref={ref} className={cn("relative z-10 flex items-center gap-3 rounded-xl border bg-white px-3.5 py-2.5 shadow-[0_1px_0_rgba(18,20,23,0.04)]",
        strong ? "border-[#0E5A4A] bg-[#0E5A4A] px-5 py-4 text-white" : "border-[#E3E1DB] text-[#121417]")}>
        <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", strong ? "bg-white/15" : "bg-[#E3EFEB] text-[#0E5A4A]")}>{icon}</span>
        <span className="min-w-0">
          <span className={cn("block font-medium leading-tight", strong ? "text-[17px]" : "text-[14px]")}>{label}</span>
          {sub && <span className={cn("block text-[12px] leading-tight", strong ? "text-white/70" : "text-[#6E737B]")}>{sub}</span>}
        </span>
      </div>
    );
  });

export function Pipeline() {
  const box = useRef<HTMLDivElement>(null);
  const in0 = useRef<HTMLDivElement>(null); const in1 = useRef<HTMLDivElement>(null);
  const in2 = useRef<HTMLDivElement>(null); const in3 = useRef<HTMLDivElement>(null);
  const s0 = useRef<HTMLDivElement>(null); const s1 = useRef<HTMLDivElement>(null);
  const s2 = useRef<HTMLDivElement>(null); const s3 = useRef<HTMLDivElement>(null);
  const o0 = useRef<HTMLDivElement>(null); const o1 = useRef<HTMLDivElement>(null); const o2 = useRef<HTMLDivElement>(null);
  const core = useRef<HTMLDivElement>(null);
  const beam = { containerRef: box, gradientStartColor: "#34D399", gradientStopColor: "#0E5A4A", pathColor: "#0E5A4A", pathOpacity: 0.12 };
  const inputs = [
    { icon: <Mail size={16} aria-hidden />, label: "Broker email", sub: ".eml with attachments" },
    { icon: <FileText size={16} aria-hidden />, label: "Proposal form", sub: "PDF, scans read by OCR" },
    { icon: <FileSpreadsheet size={16} aria-hidden />, label: "Location sheet", sub: "XLSX or CSV" },
    { icon: <PenLine size={16} aria-hidden />, label: "Pasted text", sub: "or a company name" },
  ];
  const sources = [
    { icon: <Building2 size={16} aria-hidden />, label: "Crustdata", sub: "identify, enrich, jobs, web" },
    { icon: <Search size={16} aria-hidden />, label: "SearXNG and crawl4ai", sub: "open web fallback" },
    { icon: <Landmark size={16} aria-hidden />, label: "GLEIF", sub: "legal entity records" },
    { icon: <ShieldAlert size={16} aria-hidden />, label: "OpenSanctions", sub: "screening, bulk data" },
  ];
  const outputs = [
    { icon: <FileText size={16} aria-hidden />, label: "Quote letter", sub: "rates labelled illustrative" },
    { icon: <Fingerprint size={16} aria-hidden />, label: "Signed record", sub: "Ed25519, SHA-256 chain" },
    { icon: <MessageSquareQuote size={16} aria-hidden />, label: "Broker question", sub: "a draft, never sent" },
  ];
  return (
    <section data-showcase id="pipeline" className="bg-[#F7F6F2] py-24 md:py-32" aria-labelledby="pipeline-title">
      <div className="mx-auto max-w-[1240px] px-6 md:px-10">
        <BlurFade inView>
          <h2 id="pipeline-title" className="max-w-[44rem] text-[clamp(2rem,3.6vw,3.2rem)] font-medium leading-[1.05] tracking-[-0.03em] text-[#121417]">
            From a messy submission to a decision you can check.
          </h2>
          <p className="mt-5 max-w-[40rem] text-[18px] leading-[1.55] text-[#3D424A]">
            Seven steps, each written to the ledger before the next one starts. Claims go out to the sources, evidence comes back, and code decides.
          </p>
        </BlurFade>
        <div ref={box} className="relative mt-14 grid grid-cols-1 items-center gap-6 rounded-[22px] border border-[#E3E1DB] bg-white/60 p-6 md:grid-cols-[1fr_1.1fr_1fr] md:gap-10 md:p-10">
          <div className="flex flex-col gap-3">
            <Node ref={in0} {...inputs[0]} /><Node ref={in1} {...inputs[1]} /><Node ref={in2} {...inputs[2]} /><Node ref={in3} {...inputs[3]} />
          </div>
          <div className="flex flex-col items-center gap-6">
            <div className="grid w-full grid-cols-2 gap-3">
              <Node ref={s0} {...sources[0]} /><Node ref={s1} {...sources[1]} /><Node ref={s2} {...sources[2]} /><Node ref={s3} {...sources[3]} />
            </div>
            <Node ref={core} strong icon={<Workflow size={18} aria-hidden />} label="Assay" sub="extract, resolve, verify, compare, price, decide, issue" />
          </div>
          <div className="flex flex-col gap-3">
            <Node ref={o0} {...outputs[0]} /><Node ref={o1} {...outputs[1]} /><Node ref={o2} {...outputs[2]} />
          </div>
          <div aria-hidden className="pointer-events-none absolute inset-0 hidden md:block">
            <AnimatedBeam {...beam} fromRef={in0} toRef={core} curvature={-30} duration={4} />
            <AnimatedBeam {...beam} fromRef={in1} toRef={core} curvature={-10} duration={4} delay={0.3} />
            <AnimatedBeam {...beam} fromRef={in2} toRef={core} curvature={10} duration={4} delay={0.6} />
            <AnimatedBeam {...beam} fromRef={in3} toRef={core} curvature={30} duration={4} delay={0.9} />
            <AnimatedBeam {...beam} fromRef={core} toRef={s0} duration={3.4} delay={0.6} />
            <AnimatedBeam {...beam} fromRef={core} toRef={s1} duration={3.4} delay={0.85} reverse />
            <AnimatedBeam {...beam} fromRef={core} toRef={s2} duration={3.4} delay={1.1} />
            <AnimatedBeam {...beam} fromRef={core} toRef={s3} duration={3.4} delay={1.35} reverse />
            <AnimatedBeam {...beam} fromRef={core} toRef={o0} curvature={-20} duration={4} delay={1.2} />
            <AnimatedBeam {...beam} fromRef={core} toRef={o1} duration={4} delay={1.5} />
            <AnimatedBeam {...beam} fromRef={core} toRef={o2} curvature={20} duration={4} delay={1.8} />
          </div>
        </div>
      </div>
    </section>
  );
}

type Feature = { icon: ReactNode; title: string; body: string; span?: string; visual?: ReactNode };

const states = [
  ["Verified", "bg-emerald-400/10 text-emerald-300"],
  ["Differs", "bg-orange-400/10 text-orange-300"],
  ["Could not verify", "bg-white/[0.06] text-white/60"],
  ["Stale", "bg-yellow-400/10 text-yellow-200"],
  ["Conflicting", "bg-pink-400/10 text-pink-300"],
] as const;

const features: Feature[] = [
  {
    icon: <Bot size={18} aria-hidden />, span: "md:col-span-2",
    title: "An agent that searches, inside a budget",
    body: "For each claim a tool-calling agent picks its next lookup across Crustdata, the open web, GLEIF and page crawls. It stops after six steps or when the credit budget runs out, and every step is saved with its source and cost. No evidence means unverified, never a guess.",
    visual: (
      <div className="mt-5 grid gap-1.5 font-mono text-[12px]">
        {["crustdata_identify", "crustdata_enrich", "crustdata_web_search", "crawl_page"].map((t, i) => (
          <div key={t} className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-black/25 px-3 py-2">
            <span><span className="text-white/30">{i + 1}</span> <span className="text-emerald-300">{t}</span></span>
            <span className="text-white/40">{["1 credit", "4 credits", "web", "settled"][i]}</span>
          </div>
        ))}
      </div>
    ),
  },
  {
    icon: <ShieldCheck size={18} aria-hidden />,
    title: "Five fact states",
    body: "Every claim lands in one state, set by a written rule and a tolerance, with the source, path and fetch time beside it.",
    visual: <div className="mt-5 flex flex-wrap gap-1.5">{states.map(([s, c]) => <span key={s} className={cn("rounded-full px-2.5 py-1 text-[12px]", c)}>{s}</span>)}</div>,
  },
  {
    icon: <ScanText size={18} aria-hidden />,
    title: "Reads scans on a CPU",
    body: "docling parses email, PDF and sheets. Scanned pages go through RapidOCR with PP-OCRv6 on onnxruntime, with Tesseract as a fallback.",
  },
  {
    icon: <ShieldAlert size={18} aria-hidden />,
    title: "Sanctions screening",
    body: "Directors and the company are screened against OpenSanctions bulk data, and a hit sends the case to an underwriter.",
  },
  {
    icon: <Fingerprint size={18} aria-hidden />, span: "md:col-span-2",
    title: "A signed decision record",
    body: "The decision, the rules that fired and a snapshot of every source are hashed and signed with Ed25519. Anyone can verify the record later, and the audit export carries the whole hash chain.",
    visual: (
      <div className="mt-5 rounded-lg border border-white/[0.06] bg-black/25 p-3 font-mono text-[12px] leading-6 text-white/55">
        <p><span className="text-white/35">sha256</span> 6e158812dc325c79c777807924d522e8…</p>
        <p><span className="text-white/35">signature</span> Ed25519 cKXkCXfc8G…</p>
        <p><span className="text-emerald-300">✓ verified</span> against the public key</p>
      </div>
    ),
  },
  {
    icon: <Globe size={18} aria-hidden />,
    title: "An MCP server",
    body: "Other agents can call Assay: verify company claims, get a quote, export the audit trail, all over MCP at /mcp.",
  },
  {
    icon: <KeyRound size={18} aria-hidden />,
    title: "Bring your own model",
    body: "Pick any LiteLLM provider and paste your key. It stays in your browser session and is never stored or logged.",
  },
  {
    icon: <Database size={18} aria-hidden />,
    title: "Crash-safe by design",
    body: "Each step persists before the next runs, so a crash resumes where it stopped. The same submission always returns the same quote id.",
  },
];

export function Features() {
  return (
    <section data-showcase id="features" className="relative overflow-hidden bg-[#07110E] py-24 text-white md:py-32" aria-labelledby="features-title">
      <div aria-hidden className="absolute right-[-200px] top-[-200px] h-[600px] w-[600px] rounded-full bg-[radial-gradient(closest-side,rgba(14,90,74,0.45),transparent)] blur-2xl" />
      <div className="relative mx-auto max-w-[1240px] px-6 md:px-10">
        <BlurFade inView>
          <h2 id="features-title" className="max-w-[46rem] text-[clamp(2rem,3.6vw,3.2rem)] font-medium leading-[1.05] tracking-[-0.03em]">
            Everything an underwriter needs to trust the number.
          </h2>
          <p className="mt-5 max-w-[40rem] text-[18px] leading-[1.55] text-white/60">
            The model reads documents and writes the words. Prices, thresholds, states and decisions come from code and the guidelines file.
          </p>
        </BlurFade>
        <div className="mt-14 grid gap-4 md:grid-cols-4">
          {features.map((f, i) => (
            <BlurFade key={f.title} inView delay={0.04 * i} className={f.span}>
              <SpotlightCard theme="dark" spotlightColor="rgba(110, 231, 183, 0.16)"
                className="h-full rounded-[18px] border border-white/[0.08] bg-white/[0.03] p-6">
                <span className="grid size-9 place-items-center rounded-lg bg-emerald-400/10 text-emerald-300">{f.icon}</span>
                <h3 className="mt-5 text-[19px] font-medium tracking-[-0.01em]">{f.title}</h3>
                <p className="mt-2 text-[15px] leading-[1.55] text-white/60">{f.body}</p>
                {f.visual}
              </SpotlightCard>
            </BlurFade>
          ))}
        </div>
      </div>
    </section>
  );
}

const layers: { layer: string; items: string[] }[] = [
  { layer: "Interface", items: ["Next.js App Router", "React", "TypeScript", "Tailwind CSS", "shadcn/ui", "Magic UI", "React Bits", "Motion", "NumberFlow"] },
  { layer: "API", items: ["FastAPI", "Server-Sent Events", "Idempotency keys", "MCP Python SDK"] },
  { layer: "Pipeline", items: ["Python 3.11", "SQLite WAL ledger", "httpx", "tenacity", "Pydantic", "Presidio"] },
  { layer: "Documents", items: ["docling", "RapidOCR PP-OCRv6", "onnxruntime", "Tesseract"] },
  { layer: "Evidence", items: ["Crustdata API", "SearXNG", "crawl4ai", "GLEIF", "OpenSanctions"] },
  { layer: "Models and trust", items: ["LiteLLM", "Groq gpt-oss", "Ed25519", "SHA-256"] },
  { layer: "Delivery", items: ["Azure Container Apps", "GitHub Actions", "OIDC", "gitleaks"] },
];

export function Stack() {
  const all = layers.flatMap((l) => l.items);
  const half = Math.ceil(all.length / 2);
  return (
    <section data-showcase id="stack" className="overflow-hidden bg-[#F7F6F2] py-24 md:py-32" aria-labelledby="stack-title">
      <div className="mx-auto max-w-[1240px] px-6 md:px-10">
        <BlurFade inView>
          <h2 id="stack-title" className="max-w-[40rem] text-[clamp(2rem,3.6vw,3.2rem)] font-medium leading-[1.05] tracking-[-0.03em] text-[#121417]">
            Built in a day on open source.
          </h2>
          <p className="mt-5 max-w-[40rem] text-[18px] leading-[1.55] text-[#3D424A]">Every library is listed with its licence in REUSED.md.</p>
        </BlurFade>
      </div>
      <div className="relative mt-12" aria-hidden>
        <Marquee pauseOnHover className="[--duration:42s]">
          {all.slice(0, half).map((t) => <Chip key={t}>{t}</Chip>)}
        </Marquee>
        <Marquee reverse pauseOnHover className="[--duration:48s]">
          {all.slice(half).map((t) => <Chip key={t}>{t}</Chip>)}
        </Marquee>
        <div className="pointer-events-none absolute inset-y-0 left-0 w-1/6 bg-gradient-to-r from-[#F7F6F2]" />
        <div className="pointer-events-none absolute inset-y-0 right-0 w-1/6 bg-gradient-to-l from-[#F7F6F2]" />
      </div>
      <div className="mx-auto mt-14 max-w-[1240px] px-6 md:px-10">
        <dl className="grid gap-x-10 gap-y-6 border-t border-[#E3E1DB] pt-8 sm:grid-cols-2 lg:grid-cols-4">
          {layers.map((l) => (
            <div key={l.layer}>
              <dt className="text-[14px] font-medium text-[#121417]">{l.layer}</dt>
              <dd className="mt-1.5 text-[14px] leading-relaxed text-[#6E737B]">{l.items.join(", ")}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function Chip({ children }: { children: ReactNode }) {
  return <span className="mx-1.5 rounded-full border border-[#E3E1DB] bg-white px-4 py-2 text-[15px] text-[#3D424A]">{children}</span>;
}

export function Mcp() {
  return (
    <section data-showcase id="mcp" className="bg-[#07110E] py-24 text-white md:py-32" aria-labelledby="mcp-title">
      <div className="mx-auto grid max-w-[1240px] items-center gap-12 px-6 md:px-10 lg:grid-cols-[1fr_1.15fr]">
        <BlurFade inView>
          <h2 id="mcp-title" className="text-[clamp(2rem,3.6vw,3.2rem)] font-medium leading-[1.05] tracking-[-0.03em]">Let your own agent ask Assay.</h2>
          <p className="mt-5 max-w-[34rem] text-[18px] leading-[1.55] text-white/60">
            Assay runs as an MCP server. Add it to Claude Code or any MCP client and call the same pipeline, with the same idempotency keys and the same signed records.
          </p>
          <ul className="mt-7 grid gap-3 text-[15px] text-white/75">
            {[["verify_company_claims", "check claims and get every state with its source"], ["get_quote", "decision, illustrative premium and quote id"], ["audit_export", "the signed record and its hash chain"]].map(([t, d]) => (
              <li key={t} className="flex gap-3"><code className="shrink-0 rounded-md bg-white/[0.06] px-2 py-0.5 font-mono text-[13px] text-emerald-300">{t}</code><span className="text-white/55">{d}</span></li>
            ))}
          </ul>
          <Link href="/agents" className="mt-8 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-[15px] font-medium text-[#07110E] transition-colors hover:bg-[#D7F5E8]">
            Connect your agent <ArrowRight size={15} aria-hidden />
          </Link>
        </BlurFade>
        <BlurFade inView delay={0.1}>
          <Terminal startOnView className="max-w-none border-white/10 bg-[#0B1713] text-white/80">
            <TypingAnimation className="text-white">{`$ claude mcp add --transport http assay ${API.replace("https://", "")}/mcp`}</TypingAnimation>
            <AnimatedSpan className="text-emerald-300">✓ assay connected, 3 tools</AnimatedSpan>
            <TypingAnimation className="text-white">{"> Check Dexters Logistics, dexters.co.in, 120 staff"}</TypingAnimation>
            <AnimatedSpan className="text-white/60">verify_company_claims</AnimatedSpan>
            <AnimatedSpan><span>headcount 120 <span className="text-emerald-300">verified</span> <span className="text-white/40">crustdata headcount.total 141</span></span></AnimatedSpan>
            <AnimatedSpan><span>domain dexters.co.in <span className="text-emerald-300">verified</span></span></AnimatedSpan>
            <AnimatedSpan className="text-white/60">get_quote</AnimatedSpan>
            <AnimatedSpan><span>refer, Rs 10,82,300 <span className="text-white/40">illustrative, q_5f646a613b859e68</span></span></AnimatedSpan>
            <AnimatedSpan className="text-white/35">Same calls, same quote id as the REST API</AnimatedSpan>
          </Terminal>
        </BlurFade>
      </div>
    </section>
  );
}

export function ClosingCta() {
  return (
    <section data-showcase className="bg-[#F7F6F2] px-6 py-24 md:px-10 md:py-32" aria-labelledby="cta-title">
      <BlurFade inView>
        <div className="relative mx-auto max-w-[1240px] overflow-hidden rounded-[28px] bg-[#0E5A4A] px-8 py-16 text-white md:px-16 md:py-20">
          <FlickeringGrid className="absolute inset-0 [mask-image:linear-gradient(to_left,white,transparent_70%)]" squareSize={4} gridGap={6} color="#A7F3D0" maxOpacity={0.22} flickerChance={0.06} />
          <div className="relative max-w-[40rem]">
            <h2 id="cta-title" className="text-[clamp(2rem,3.8vw,3.4rem)] font-medium leading-[1.04] tracking-[-0.03em]">Try it on a real company.</h2>
            <p className="mt-4 text-[18px] leading-[1.55] text-white/75">Type any company name, or run one of five ready-made broker submissions against live Crustdata data, and watch every claim get checked.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/new#samples" className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-[15px] font-medium text-[#07110E] transition-colors hover:bg-[#D7F5E8]">Run it live <ArrowRight size={16} aria-hidden /></Link>
              <Link href="/verify" className="inline-flex items-center gap-2 rounded-full border border-white/30 px-6 py-3 text-[15px] text-white transition-colors hover:bg-white/10">Verify a record</Link>
            </div>
          </div>
        </div>
      </BlurFade>
    </section>
  );
}

export function DarkFooter() {
  return (
    <footer className="bg-[#07110E] text-white/60">
      <div className="mx-auto grid max-w-[1240px] gap-10 px-6 py-14 md:grid-cols-[1.4fr_1fr_1fr_1fr] md:px-10">
        <div>
          <Logo className="text-white" />
          <p className="mt-4 max-w-[22rem] text-[14px] leading-relaxed">Every company fact is fetched live from Crustdata and open sources. The broker documents in the examples are test files we wrote, so no real personal data is stored. Rates are illustrative, not an offer of insurance. Built for ContextCon Build, Bengaluru, 19 December 2026.</p>
        </div>
        <FooterCol title="Product" links={[["Workspace", "/dashboard"], ["New submission", "/new"], ["For agents", "/agents"], ["Verify a record", "/verify"], ["Failure tests", "/chaos"]]} />
        <FooterCol title="Evidence" links={[["Crustdata", "https://crustdata.com"], ["GLEIF", "https://www.gleif.org"], ["OpenSanctions (CC BY-NC)", "https://www.opensanctions.org"]]} />
        <FooterCol title="Code" links={[["GitHub", REPO], ["API docs", `${API}/docs`], ["MCP endpoint", `${API}/mcp`]]} />
      </div>
    </footer>
  );
}

function FooterCol({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <p className="text-[14px] font-medium text-white">{title}</p>
      <ul className="mt-3 grid gap-2 text-[14px]">
        {links.map(([l, h]) => <li key={l}><a href={h} className="inline-flex items-center gap-2 transition-colors hover:text-white">{h === REPO && <GithubMark size={15} />}{l}</a></li>)}
      </ul>
    </div>
  );
}
