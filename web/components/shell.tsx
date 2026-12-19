"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useState } from "react";
import { Activity, ChevronRight, ListFilter, Plug, ShieldCheck, ShieldPlus } from "lucide-react";
import { cn } from "cn";
import { SettingsSheet } from "@/components/settings-sheet";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useHealth } from "@/lib/data";
import { number } from "@/lib/format";

const navigation = [
  { href: "/dashboard", label: "Submissions", icon: ListFilter },
  { href: "/chaos", label: "Failure tests", icon: Activity },
  { href: "/verify", label: "Verify record", icon: ShieldCheck },
  { href: "/agents", label: "For agents", icon: Plug },
];

const SettingsContext = createContext<() => void>(() => {});
export const useOpenSettings = () => useContext(SettingsContext);

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <TooltipProvider delayDuration={200}>
      {pathname === "/" ? children : <Workspace pathname={pathname}>{children}</Workspace>}
    </TooltipProvider>
  );
}

function Workspace({ pathname, children }: { pathname: string; children: React.ReactNode }) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const health = useHealth();
  const current = navigation.find((item) => pathname === item.href) ?? navigation[0];
  const subpage = pathname === "/new" ? "New submission" : pathname.endsWith("/letter") ? "Quote letter"
    : pathname.startsWith("/s/") ? "Underwriting run" : null;
  const system = health.isLoading ? "Checking API" : health.data?.demo ? "Demo mode"
    : health.data?.data.ok ? "API connected" : "API unavailable";
  const balance: unknown = health.data?.data.credits_remaining;
  const credits = typeof balance === "object" && balance && "account" in balance
    ? (balance as { account?: { credits?: unknown } }).account?.credits
    : balance;

  return (
    <SettingsContext.Provider value={() => setSettingsOpen(true)}>
      <a href="#main-content" className="print-hidden sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:p-3">Skip to content</a>
      <div className="workspace-layout min-h-dvh lg:grid lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
        <aside className="print-hidden hidden border-r bg-card lg:col-start-1 lg:row-span-2 lg:block">
          <div className="sticky top-0 flex h-dvh flex-col">
            <div className="flex h-16 shrink-0 items-center px-6"><Brand /></div>
            <WorkspaceNav current={current.href} pathname={pathname} className="mt-6 flex-col px-3" />
            <div className="mt-auto border-t px-6 py-5 text-xs text-muted-foreground">
              <Connection status={system} />
              {typeof credits === "number" && <p className="mt-1 pl-3.5">{number(credits)} Crustdata credits</p>}
            </div>
          </div>
        </aside>
        <header className="print-hidden border-b lg:col-start-2 lg:row-start-1">
          <div className="flex min-h-16 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2 sm:px-6 lg:px-8">
            <div className="lg:hidden"><Brand /></div>
            <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-2 text-sm text-muted-foreground lg:flex">
              {subpage ? <>
                <Link className="text-link" href={current.href}>{current.label}</Link>
                <ChevronRight className="size-3.5" aria-hidden="true" />
                <span aria-current="page">{subpage}</span>
              </> : <span aria-current="page">{current.label}</span>}
            </nav>
            <div className="flex max-w-full items-center gap-2">
              <div className="text-xs text-muted-foreground lg:hidden"><Connection status={system} /></div>
              <SettingsSheet open={settingsOpen} onOpenChange={setSettingsOpen} />
            </div>
          </div>
          <WorkspaceNav current={current.href} pathname={pathname} className="px-3 pb-2 sm:px-5 lg:hidden" />
        </header>
        <main id="main-content" tabIndex={-1} className="workspace-main min-w-0 lg:col-start-2 lg:row-start-2">
          <div className="workspace-content mx-auto max-w-[86rem] px-4 py-7 sm:px-6 sm:py-10 lg:px-8 xl:px-12">{children}</div>
        </main>
      </div>
    </SettingsContext.Provider>
  );
}

function WorkspaceNav({ current, pathname, className }: { current: string; pathname: string; className: string }) {
  return (
    <nav aria-label="Workspace" className={cn("flex flex-wrap gap-1", className)}>
      {navigation.map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}
          className={cn("workspace-nav-link flex min-h-10 items-center gap-1.5 rounded-md px-2 text-sm font-[460] hover:bg-muted lg:gap-2.5 lg:px-3 lg:text-base",
            current === href ? "bg-secondary text-primary hover:bg-secondary" : "text-[var(--ink-2)]")}>
          <Icon className="size-4 shrink-0" aria-hidden="true" />{label}
        </Link>
      ))}
    </nav>
  );
}

function Connection({ status }: { status: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden="true" className={cn("size-1.5 rounded-full",
        status === "API connected" ? "bg-[var(--state-verified)]" :
        status === "API unavailable" ? "bg-destructive" : "bg-[var(--state-stale)]")} />
      {status}
    </span>
  );
}

function Brand() {
  return (
    <Link href="/" aria-label="Assay home" className="inline-flex items-center gap-2 rounded-md text-[1.35rem] font-medium tracking-tight">
      <ShieldPlus className="size-5 text-primary" aria-hidden="true" />
      Assay
    </Link>
  );
}
