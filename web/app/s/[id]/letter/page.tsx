import { QuoteLetter } from "@/components/quote-letter";

export const metadata = { title: "Quote letter" };

export default async function LetterPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ revision?: string | string[] }>;
}) {
  const { id } = await params;
  const { revision } = await searchParams;
  const number = typeof revision === "string" && /^\d+$/.test(revision) ? Number(revision) : undefined;
  return <QuoteLetter id={id} revision={number} />;
}
