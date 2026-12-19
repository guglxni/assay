import type { Metadata } from "next";
import { Familjen_Grotesk } from "next/font/google";
import { GeistMono } from "geist/font/mono";
import { Shell } from "@/components/shell";
import "./globals.css";

const familjen = Familjen_Grotesk({
  subsets: ["latin"],
  variable: "--font-familjen",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Assay", template: "%s | Assay" },
  description: "Group health underwriting workspace.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${familjen.variable} ${GeistMono.variable}`}>
      <body><Shell>{children}</Shell></body>
    </html>
  );
}
