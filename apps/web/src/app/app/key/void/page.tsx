import type { Metadata } from "next";
import { KeyVoidLyricsOS } from "@/components/key/void/key-void-lyrics-os";

export const metadata: Metadata = {
  title: "KEYFLOWOS — Talk to KEY",
  description: "Talk or type anything to KEY in KEYFLOWOS with live synced lyrics, real-time form filling, and instant deep links.",
};

export default function KeyVoidPage() {
  return <KeyVoidLyricsOS />;
}
