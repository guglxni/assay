import type { FactState, Source } from "@/lib/types";

export const applicant = "Dexters Logistics Pvt. Ltd.";
// Captured Pune clean run in NOTES.md (13:35), with provenance from its ledger.
export const cleanPremium = 1082300;
export const fetchedAt = "2026-12-19T08:40:48.062222Z";
export const record = {
  id: "rec_01MA6QCAQ777EHKWYD5BHAKW2P",
  quoteId: "q_5f646a613b859e68",
  sha256: "6e158812dc325c79c777807924d522e8d14e0ec2a5464b33b58f1a73a28b377d",
  signatureStart: "cKXkCXfc8G",
};

type SampleFact = {
  label: string;
  claim: string;
  state: FactState;
  observed?: string;
  source?: Source;
  fetchedAt: string;
};

export const facts: SampleFact[] = [
  { label: "Headcount", claim: "120", observed: "141", state: "verified", fetchedAt },
  { label: "Legal name", claim: applicant, observed: applicant, state: "verified", fetchedAt },
  { label: "Domain", claim: "dexters.co.in", observed: "dexters.co.in", state: "verified", fetchedAt },
  { label: "Head office", claim: "Pune", observed: "Pune", state: "verified", fetchedAt },
  { label: "Industry", claim: "Logistics and express distribution", observed: "Transportation, Logistics, Supply Chain and Storage", state: "verified", fetchedAt },
  { label: "Founded", claim: "2010", observed: "2010", state: "verified", fetchedAt },
  { label: "Office", claim: "Mumbai", observed: "Mumbai", state: "unverifiable", source: "crustdata_web", fetchedAt: "2026-12-19T08:40:52.985745Z" },
  { label: "Office", claim: "Nagpur", observed: "Nagpur", state: "unverifiable", source: "crustdata_web", fetchedAt: "2026-12-19T08:40:58.633685Z" },
];

export const headcountScenarios = {
  210: {
    premium: 1964200,
    state: "differs",
    status: "The proposal’s 210 differs from Crustdata’s 141. The email says 120.",
    question: "The email and the proposal form give different headcounts (120 and 210). Which is the number of employees to cover?",
  },
  120: {
    premium: 1122400,
    state: "verified",
    status: "The answer of 120 is within tolerance of Crustdata’s 141.",
    question: "We could not confirm the Nashik office from public data. Can you confirm its address and staff?",
  },
} as const;
