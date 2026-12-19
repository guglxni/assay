"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useState } from "react";
import { Activity, ChevronRight, ClipboardList, PanelTop, ShieldCheck, ShieldPlus } from "lucide-react";
import { cn } from "cn";
import { SettingsSheet } from "@/components/settings-sheet";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useHealth } from "@/lib/data";
import { number } from "@/lib/format";

const nav = [
  { href: "/", label: "Submissions", icon: ClipboardList },
  { href: "/chaos", label: "Failure tests", icon: Activity },
  { href: "/verify", label: "Verify a record", icon: ShieldCheck },
];
const SettingsContext = createContext<() => void>(() => {});
export const useOpenSettings = () => useContext(SettingsContext);

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const health = useHealth();
  const current = nav.find((item) => pathname === item.href) ?? nav[0];
  const subpage = pathname === "/new" ? "New submission" : pathname.endsWith("/letter") ? "Quote letter"
    : pathname.startsWith("/s/") ? "Underwriting run" : null;
  const system = health.isLoading ? "Checking API" : health.data?.demo ? "Demo mode"
    : health.data?.data.ok ? "API connected" : "API unavailable";
  const credits = health.data?.data.credits_remaining;

  return (
    <SettingsContext.Provider value={() => setSettingsOpen(true)}>
      <TooltipProvider delayDuration={200}>
        <a href="#main-content" className="print-hidden sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:p-3">Skip to content</a>
        <div className="workspace-layout min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
          <aside className="print-hidden hidden border-r bg-card lg:col-start-1 lg:row-span-2 lg:flex lg:flex-col">
            <Link href="/" aria-label="Assay home" className="flex h-16 items-center gap-3 px-5">
              <Brand />
            </Link>
            <nav aria-label="Workspace" className="flex flex-col gap-1 px-3 pt-7">
              {nav.map(({ href, label, icon: Icon }) => (
                <Link key={href} href={href} aria-current={current.href === href ? "page" : undefined}
                  className={cn("flex min-h-10 items-center gap-3 rounded-md px-3 text-sm font-medium hover:bg-muted", current.href === href ? "bg-secondary text-secondary-foreground" : "text-muted-foreground")}>
                  <Icon className="size-4" aria-hidden="true" />{label}
                </Link>
              ))}
            </nav>
            <div className="sticky top-[calc(100dvh-5.5rem)] mt-auto border-t px-5 py-4 text-xs text-muted-foreground">
              <div className="flex items-center gap-2">
                <span aria-hidden="true" className={cn("size-2 rounded-full", system === "API connected" ? "bg-emerald-600" : "bg-amber-600")} />
                <span>{system}</span>
              </div>
              {credits != null && <p className="mt-1.5 pl-4">{number(credits)} Crustdata credits</p>}
            </div>
          </aside>
          <header className="print-hidden border-b bg-card lg:col-start-2 lg:row-start-1">
            <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
              <Link href="/" aria-label="Assay home" className="flex items-center gap-2 lg:hidden"><Brand /></Link>
              <div className="hidden items-center gap-2 text-sm text-muted-foreground lg:flex">
                <PanelTop className="size-4" aria-hidden="true" />
                {subpage ? <><Link className="text-link" href={current.href}>{current.label}</Link><ChevronRight className="size-3.5" aria-hidden="true" /><span>{subpage}</span></> : <span>{current.label}</span>}
              </div>
              <SettingsSheet open={settingsOpen} onOpenChange={setSettingsOpen} />
            </div>
            <nav aria-label="Workspace" className="flex gap-1 overflow-x-auto px-2 pb-2 sm:px-5 lg:hidden">
              {nav.map(({ href, label, icon: Icon }) => (
                <Link key={href} href={href} aria-current={current.href === href ? "page" : undefined}
                  className={cn("flex min-h-10 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium sm:px-3 sm:text-sm", current.href === href ? "bg-secondary text-secondary-foreground" : "text-muted-foreground")}>
                  <Icon className="size-4" aria-hidden="true" />{label}
                </Link>
              ))}
            </nav>
          </header>
          <main id="main-content" className="workspace-main min-w-0 lg:col-start-2 lg:row-start-2">
            <div className="workspace-content mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">{children}</div>
          </main>
        </div>
      </TooltipProvider>
    </SettingsContext.Provider>
  );
}

function Brand() {
  return <>
    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground"><ShieldPlus className="size-5" aria-hidden="true" /></span>
    <span className="text-xl font-semibold tracking-tight">Assay</span>
  </>;
}
