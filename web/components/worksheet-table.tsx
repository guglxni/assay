import { AlertTriangle } from "lucide-react";
import { EmptyPanel, IllustrativeRate } from "@/components/shared";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { display, evidenceAnchor, label, money, shortFact, sourceLine, sourceName } from "@/lib/format";
import type { Fact, Worksheet } from "@/lib/types";

export type OpenFact = (id: string) => void;

export function FactLink({ id, openFact }: { id: string; openFact: OpenFact }) {
  return <a href={`#${evidenceAnchor(id)}`} className="text-link inline-flex min-h-8 items-center rounded px-1 font-mono text-xs"
    onClick={(event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      openFact(id);
    }}>{shortFact(id)}</a>;
}

export function WorksheetTable({ worksheet, facts, openFact }: { worksheet: Worksheet | null; facts: Fact[]; openFact: OpenFact }) {
  if (!worksheet) return <div className="surface"><EmptyPanel title="No pricing worksheet" detail="A worksheet appears when verified exposure is available for pricing." /></div>;
  const factLookup = new Map(facts.map((fact) => [shortFact(fact.fact_id), fact]));

  return (
    <div className="flex flex-col gap-4">
      {worksheet.referral_forced && <Alert>
        <AlertTriangle aria-hidden="true" /><AlertTitle>Pricing requires review</AlertTitle>
        <AlertDescription>The worksheet flagged this submission for referral.</AlertDescription>
      </Alert>}
      <section className="surface min-w-0" aria-labelledby="pricing-heading">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b p-4 sm:px-5">
          <div><h3 id="pricing-heading" className="text-lg font-medium">Pricing worksheet</h3>
            <p className="mt-1 text-xs text-muted-foreground">{[worksheet.lives == null ? null : `${display(worksheet.lives)} lives`, worksheet.rates_version ? `Rates ${worksheet.rates_version}` : null].filter(Boolean).join(" · ")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2"><strong className="text-xl">{money(worksheet.premium_inr)}</strong><IllustrativeRate /></div>
        </div>
        <Table className="assay-adaptive-table" role="table" aria-label="Illustrative pricing factors">
          <TableHeader role="rowgroup"><TableRow role="row"><TableHead scope="col" role="columnheader">Factor</TableHead><TableHead scope="col" role="columnheader">Value</TableHead><TableHead scope="col" role="columnheader">Fact</TableHead><TableHead scope="col" role="columnheader">Source · IST</TableHead><TableHead scope="col" role="columnheader">Basis</TableHead></TableRow></TableHeader>
          <TableBody role="rowgroup">
            {worksheet.rows.map((row, index) => {
              const fact = row.fact_id ? factLookup.get(shortFact(row.fact_id)) : undefined;
              const currency = /base[ _-]?rate|premium/i.test(row.factor) && typeof row.value === "number";
              return <TableRow role="row" key={`${row.factor}-${index}`}>
                <th scope="row" role="rowheader" className="px-4 py-2 text-left font-medium">{label(row.factor)}</th>
                <TableCell role="cell" className="whitespace-nowrap font-mono">{currency ? money(row.value as number) : display(row.value)}</TableCell>
                <TableCell role="cell" data-caption="Fact">{fact ? <FactLink id={fact.fact_id} openFact={openFact} /> : row.fact_id ? shortFact(row.fact_id) : "None"}</TableCell>
                <TableCell role="cell" className="whitespace-normal text-xs text-muted-foreground">{fact || row.fact_id
                  ? `${sourceLine(fact?.source ?? row.source, fact?.fetched_at)}${fact?.fetched_at ? " IST" : ""}`
                  : row.source ? sourceName(row.source) : "Rate table"}</TableCell>
                <TableCell role="cell" className="whitespace-normal"><div className="flex flex-wrap items-center gap-2">
                  <IllustrativeRate />{row.note && <span className="text-xs text-muted-foreground">{display(row.note)}</span>}
                </div></TableCell>
              </TableRow>;
            })}
          </TableBody>
        </Table>
        {worksheet.premium_unrounded != null && <div className="flex flex-wrap items-center gap-2 border-t p-4 text-xs text-muted-foreground sm:px-5">
          <span>Premium before rounding {money(worksheet.premium_unrounded)}</span><IllustrativeRate />
        </div>}
      </section>
    </div>
  );
}
