import type { Metadata } from "next";
import { ViralStudioClient } from "./components/viral-studio-client";

export const metadata: Metadata = {
  title: "Viral Growth Studio — KEYFLOWOS",
  description:
    "Phone-first 15-second autonomous viral marketing studio powered by Trend Radar, Thompson Sampling, Safe-Zone FFmpeg assembly, and Constitutional Brand Governance.",
};

export default function ViralMarketingStudioPage() {
  return <ViralStudioClient />;
}
