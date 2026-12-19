import { QuoteLetter } from "@/components/quote-letter";

export const metadata = { title: "Quote letter" };

export default async function LetterPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <QuoteLetter id={id} />;
}
