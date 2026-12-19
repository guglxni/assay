import type { Metadata } from "next";
import { SubmissionsList } from "@/components/submission-list";

export const metadata: Metadata = { title: "Submission queue" };

export default function DashboardPage() {
  return <SubmissionsList />;
}
