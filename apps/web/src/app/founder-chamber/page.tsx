import type { Metadata } from "next";
import { FounderChamberShell } from "@/components/founder-chamber/founder-chamber-shell";

export const metadata: Metadata = {
  title: "Founder Sovereign Chamber — KEYFLOWOS",
  robots: { index: false, follow: false },
};

export default function FounderChamberPage() {
  return <FounderChamberShell />;
}
