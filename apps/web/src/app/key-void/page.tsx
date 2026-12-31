import type { Metadata } from "next";
import { KeyVoidLyricsOS } from "@/components/key/void/key-void-lyrics-os";

export const metadata: Metadata = {
  title: "KEYFLOWOS — Talk to KEY",
  description: "Talk or type anything to KEY in KEYFLOWOS with live synced lyrics, real-time form filling, and instant deep links.",
};

export default function PublicKeyVoidPreviewPage() {
  return (
    <div className="h-dvh w-full max-w-full overflow-hidden bg-black p-0 sm:p-3">
      <KeyVoidLyricsOS fullViewport />
    </div>
  );
}
