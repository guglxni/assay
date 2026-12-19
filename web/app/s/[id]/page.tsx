import { RunView } from "@/components/run-view";

export const metadata = { title: "Underwriting run" };

export default async function SubmissionPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { id } = await params;
  const { tab } = await searchParams;
  return <RunView key={id} id={id} initialTab={typeof tab === "string" ? tab : undefined} />;
}
