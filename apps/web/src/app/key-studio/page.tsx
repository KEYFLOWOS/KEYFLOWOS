import type { Metadata } from "next";
import { KeyStudioAdminGate } from "@/components/key-studio/key-studio-admin-gate";

export const metadata: Metadata = {
  title: "KEY 3D Layer Studio — KeyFlowOS",
  description: "Live interactive customization layer for the 3D/5D KEY Spirit Orb.",
};

export default function KeyStudioPage() {
  return <KeyStudioAdminGate />;
}
