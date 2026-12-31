"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Shield } from "lucide-react";
import { canOpenOwnerConsole } from "@/lib/workspace";
import { KeyAvatarStudio } from "./key-avatar-studio";

const emptySubscribe = () => () => {};
const getServerSnapshot = () => false;

/**
 * Founder / Owner Console Gate for `/key-studio`.
 * Keeps the 3D avatar & UI development studio strictly private to Admin Mode
 * (`canOpenOwnerConsole()`), so regular users only see the finished KeyFlowOS product.
 */
export function KeyStudioAdminGate() {
  const router = useRouter();
  const allowed = useSyncExternalStore(emptySubscribe, canOpenOwnerConsole, getServerSnapshot);

  useEffect(() => {
    if (!allowed) {
      router.replace("/admin/login");
    }
  }, [allowed, router]);

  if (!allowed) {
    return (
      <div className="min-h-dvh w-full bg-[#000000] text-white flex flex-col items-center justify-center gap-3 p-6 text-center">
        <Shield className="h-8 w-8 text-[hsl(24_95%_62%)]" />
        <p className="text-sm font-medium">Owner Console Access Required</p>
        <p className="text-xs text-white/60">Redirecting to Admin Mode sign-in…</p>
      </div>
    );
  }

  return <KeyAvatarStudio />;
}
