import { copyText, label } from "@/lib/format";
import type { ChaosResult } from "@/lib/types";
import { VerificationBadge } from "@/components/record-panel";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function ChaosTable({ result }: { result: ChaosResult }) {
  return (
    <section className="assay-panel min-w-0" aria-labelledby="failure-results">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 sm:px-5">
        <h2 id="failure-results" className="text-lg font-medium">Results</h2>
        <VerificationBadge valid={result.passed === result.total} validLabel={`${result.passed} of ${result.total} passed`}
          invalidLabel={`${result.passed} of ${result.total} passed`} />
      </div>
      <Table className="assay-adaptive-table" role="table" aria-label="Failure test results">
        <TableHeader role="rowgroup"><TableRow role="row">
          <TableHead scope="col" role="columnheader">Case</TableHead><TableHead scope="col" role="columnheader">Injected</TableHead><TableHead scope="col" role="columnheader">Expected behaviour</TableHead>
          <TableHead scope="col" role="columnheader">Result</TableHead><TableHead scope="col" role="columnheader">Detail</TableHead>
        </TableRow></TableHeader>
        <TableBody role="rowgroup">
          {result.results.map((row, index) => (
            <TableRow role="row" key={`${row.case}-${index}`}>
              <th scope="row" role="rowheader" className="px-4 py-3 text-left font-medium">{label(row.case)}</th>
              <TableCell role="cell" data-caption="Injected" className="whitespace-normal align-top">{copyText(row.injected ?? "") || "Unavailable"}</TableCell>
              <TableCell role="cell" data-caption="Expected behaviour" className="whitespace-normal align-top">{copyText(row.expected ?? "") || "Unavailable"}</TableCell>
              <TableCell role="cell" className="align-top"><VerificationBadge valid={row.passed} validLabel="Pass" invalidLabel="Fail" /></TableCell>
              <TableCell role="cell" data-caption="Detail" className="whitespace-normal align-top text-muted-foreground">{copyText(row.detail ?? "") || "Unavailable"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}
