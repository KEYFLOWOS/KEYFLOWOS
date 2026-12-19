"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";

interface OpenComposerOptions {
  contentType?: "social" | "email" | "multi";
  body?: string;
  subject?: string;
  channel?: "email" | "whatsapp" | "sms" | "call";
  contactId?: string;
}

export function useOpenComposer() {
  const router = useRouter();

  return useCallback((opts?: OpenComposerOptions) => {
    const params = new URLSearchParams();
    params.set("tab", "social");
    params.set("compose", "true");
    if (opts?.contentType) params.set("contentType", opts.contentType);
    if (opts?.channel) params.set("channel", opts.channel);
    if (opts?.contactId) params.set("contactId", opts.contactId);
    if (opts?.body) {
      try { sessionStorage.setItem("kf_composer_body", opts.body); } catch (__nfErr) { console.warn(`[use-open-composer] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));}
    }
    if (opts?.subject) {
      try { sessionStorage.setItem("kf_composer_subject", opts.subject); } catch (__nfErr) { console.warn(`[use-open-composer] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));}
    }
    router.push(`/app/marketing?${params.toString()}`);
  }, [router]);
}
