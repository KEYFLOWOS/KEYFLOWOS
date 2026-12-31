import { Suspense } from "react";
import type { Metadata } from "next";
import { BrandSetupStudioShell } from "@/components/brand-setup/brand-setup-studio-shell";

export const metadata: Metadata = {
  title: "KEYFLOWOS — Brand, Logo, Socials & Google Workspace Setup",
  description:
    "Create or upload your logo, generate branding, connect Google Workspace and Meta/TikTok/WhatsApp channels, configure website SEO and pixels, and launch ongoing campaigns & ads.",
};

export default function BrandSetupPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-black" />}>
      <BrandSetupStudioShell />
    </Suspense>
  );
}
