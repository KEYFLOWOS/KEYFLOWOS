import { describe, it, expect } from "vitest";
import {
  extractSpeakableSentences,
  pickNaturalVoice,
  stripStreamControlTags,
} from "../voice-tts-queue";

describe("voice-tts-queue", () => {
  it("extracts completed sentences incrementally while holding incomplete tails", () => {
    const step1 = extractSpeakableSentences("You have 14 contacts.");
    expect(step1.readySentences).toEqual(["You have 14 contacts."]);
    expect(step1.remainder).toBe("");

    const step2 = extractSpeakableSentences("You have 14 contacts. Two invoices are still");
    expect(step2.readySentences).toEqual(["You have 14 contacts."]);
    expect(step2.remainder.trim()).toBe("Two invoices are still");

    const step3 = extractSpeakableSentences(step2.remainder + " unpaid for TT$6,800.", false);
    expect(step3.readySentences).toEqual(["Two invoices are still unpaid for TT$6,800."]);
    expect(step3.remainder).toBe("");
  });

  it("flushes trailing unpunctuated text cleanly when stream ends", () => {
    const flushed = extractSpeakableSentences("Opening your store now", true);
    expect(flushed.readySentences).toEqual(["Opening your store now"]);
    expect(flushed.remainder).toBe("");
  });

  it("strips internal [[LINK:...]] control tags before speaking", () => {
    expect(stripStreamControlTags("You have 14 contacts. [[LINK:/app/crm/contacts|Open CRM]]")).toBe(
      "You have 14 contacts.",
    );
  });

  it("prefers natural neural browser voices over robotic defaults", () => {
    const mockVoices = [
      { name: "Microsoft David Desktop", lang: "en-US" },
      { name: "Microsoft Aria Online (Natural) - English (United States)", lang: "en-US" },
      { name: "Google US English", lang: "en-US" },
    ] as SpeechSynthesisVoice[];
    expect(pickNaturalVoice(mockVoices)?.name).toContain("Aria Online (Natural)");
  });
});
