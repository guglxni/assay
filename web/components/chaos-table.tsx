import { copyText, label } from "@/lib/format";
import type { ChaosResult } from "@/lib/types";
import { VerificationBadge } from "@/components/record-panel";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function ChaosTable({ result }: { result: ChaosResult }) {
  return (
    <section className="surface min-w-0" aria-labelledby="failure-results">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 sm:px-5">
        <h2 id="failure-results" className="font-semibold">Failure test results</h2>
        <VerificationBadge valid={result.passed === result.total} validLabel={`${result.passed} of ${result.total} passed`}
          invalidLabel={`${result.passed} of ${result.total} passed`} />
      </div>
      <Table tabIndex={0} aria-label="Failure test results">
        <TableHeader><TableRow>
          <TableHead scope="col">Case</TableHead><TableHead scope="col">Injected</TableHead><TableHead scope="col">Expected behaviour</TableHead>
          <TableHead scope="col">Result</TableHead><TableHead scope="col">Detail</TableHead>
        </TableRow></TableHeader>
        <TableBody>
          {result.results.map((row, index) => (
            <TableRow key={`${row.case}-${index}`}>
              <TableCell className="min-w-36 font-medium whitespace-normal">{label(row.case)}</TableCell>
              <TableCell className="min-w-44 whitespace-normal">{copyText(row.injected ?? "") || "Unavailable"}</TableCell>
              <TableCell className="min-w-52 whitespace-normal">{copyText(row.expected ?? "") || "Unavailable"}</TableCell>
              <TableCell><VerificationBadge valid={row.passed} validLabel="Pass" invalidLabel="Fail" /></TableCell>
              <TableCell className="min-w-48 whitespace-normal text-muted-foreground">{copyText(row.detail ?? "") || "Unavailable"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}
