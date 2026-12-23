import type { Metadata } from "next";
import { KeyAvatarStudio } from "@/components/key-studio/key-avatar-studio";

export const metadata: Metadata = {
  title: "KEY 3D Layer Studio — KeyFlowOS",
  description: "Live interactive customization layer for the 3D/5D KEY Spirit Orb.",
};

export default function KeyStudioPage() {
  return <KeyAvatarStudio />;
}
