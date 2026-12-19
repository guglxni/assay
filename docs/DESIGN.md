# DESIGN: visual system for Assay

The product should look like a tool an underwriter trusts at 6 PM on a Friday: calm, dense, every number traceable. Not a chat window.

## Principles

1. Evidence first. Every number sits next to its source and date.
2. States are visible at a glance through color and a word, never color alone.
3. The decision is the largest thing on the screen; the reasons are one click away.
4. Nothing moves unless the pipeline moved.

## Color tokens (Tailwind)

| Token | Use | Tailwind class |
| --- | --- | --- |
| verified | fact badge | `bg-emerald-50 text-emerald-700 ring-emerald-200` |
| differs | fact badge | `bg-rose-50 text-rose-700 ring-rose-200` |
| unverifiable | fact badge | `bg-zinc-100 text-zinc-600 ring-zinc-200` |
| stale | fact badge | `bg-amber-50 text-amber-700 ring-amber-200` |
| conflicting | fact badge | `bg-violet-50 text-violet-700 ring-violet-200` |
| decision quote | banner | `bg-emerald-600 text-white` |
| decision refer | banner | `bg-amber-500 text-white` |
| decision decline | banner | `bg-rose-600 text-white` |
| surface | panels | `bg-white` on `bg-zinc-50`, borders `border-zinc-200` |

Each badge shows an icon and the state word (check, x, question mark, clock, split arrows) so it reads without color.

## Type and spacing

- Font: the Next.js default Geist or Inter; numbers in tabular figures (`tabular-nums`).
- Sizes: page title 24, section 16 semibold, table 14, captions 12.
- Spacing on a 4 px grid; tables use 8 px vertical padding.
- Money in Indian format: Rs 10,66,500 (use `Intl.NumberFormat('en-IN')`).

## Components (shadcn/ui)

Table, Badge, Card, Tabs, Sheet (side panel for a source), Dialog (override with reason), Progress (pipeline steps), Tooltip (rule text), Button, Textarea, Alert (fallback used), Skeleton (loading).

## Microcopy rules

- Say "Could not verify" rather than "Unknown".
- Say "Crustdata, fetched 19 Dec 2026, 12:04" rather than "source: API".
- Every rate shows the tag "Illustrative rate".
- No em dashes anywhere in UI strings.

## Settings panel

A Sheet from the right, opened by a gear icon in the header. Two fields (model, key), a status line, and a "Forget key" text button. Microcopy: "Your key stays in this browser tab and is sent only with your requests. Assay never stores it." Errors say what to do: "The provider rejected this key. Check it in Settings."

## Accessibility

Contrast at least 4.5:1 for text; focus rings on all interactive cells; tables keyboard-navigable; state conveyed by word and icon as well as color.
