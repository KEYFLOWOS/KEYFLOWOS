import { describe, it, expect } from "vitest";
import {
  computeEndOfTurnDebounceMs,
  isAcousticEcho,
  mergeTranscriptChunk,
} from "../voice-turn-controller";

describe("voice-turn-controller", () => {
  it("merges fragmented speech chunks into ONE clean utterance", () => {
    let buf = "";
    buf = mergeTranscriptChunk(buf, "Invoice");
    buf = mergeTranscriptChunk(buf, "Marcus Grant");
    buf = mergeTranscriptChunk(buf, "3400 for brand design");
    expect(buf).toBe("Invoice Marcus Grant 3400 for brand design");
  });

  it("deduplicates Android Chrome cumulative re-emissions without repeating words", () => {
    let buf = "";
    buf = mergeTranscriptChunk(buf, "invoice");
    buf = mergeTranscriptChunk(buf, "invoice marcus");
    buf = mergeTranscriptChunk(buf, "invoice marcus 3400");
    expect(buf).toBe("invoice marcus 3400");
  });

  it("deduplicates partial sliding-window overlaps cleanly", () => {
    const merged = mergeTranscriptChunk("Wait make it three thousand", "three thousand eight hundred and add VAT");
    expect(merged).toBe("Wait make it three thousand eight hundred and add VAT");
  });

  it("drops exact repeated tails from double-fired final events", () => {
    const merged = mergeTranscriptChunk("Open my store", "my store");
    expect(merged).toBe("Open my store");
  });

  it("uses smart silence windows: fast for commands, patient on trailing conjunctions", () => {
    expect(computeEndOfTurnDebounceMs("Approve")).toBe(650);
    expect(computeEndOfTurnDebounceMs("undo")).toBe(650);
    expect(computeEndOfTurnDebounceMs("Invoice Marcus 3400 and")).toBe(1700);
    expect(computeEndOfTurnDebounceMs("Wait")).toBe(1700);
    expect(computeEndOfTurnDebounceMs("Show my unpaid invoices")).toBe(1200);
  });

  it("blocks acoustic echo while KEY is speaking, during reverb tail, and on matching phrases", () => {
    expect(
      isAcousticEcho({
        transcript: "anything",
        lastKeySpokenText: "Hello",
        msSinceKeyFinishedSpeaking: 0,
        isKeyCurrentlySpeaking: true,
      }),
    ).toBe(true);

    expect(
      isAcousticEcho({
        transcript: "store",
        lastKeySpokenText: "Opening your store",
        msSinceKeyFinishedSpeaking: 250,
        isKeyCurrentlySpeaking: false,
      }),
    ).toBe(true);

    expect(
      isAcousticEcho({
        transcript: "boost sales with a weekend promo",
        lastKeySpokenText: "Boost sales with a weekend promo. Launch it on your virtual presence.",
        msSinceKeyFinishedSpeaking: 1200,
        isKeyCurrentlySpeaking: false,
      }),
    ).toBe(true);

    // Genuine user reply right after reverb tail is accepted
    expect(
      isAcousticEcho({
        transcript: "Invoice Marcus 3800 instead",
        lastKeySpokenText: "Boost sales with a weekend promo. Launch it on your virtual presence.",
        msSinceKeyFinishedSpeaking: 1200,
        isKeyCurrentlySpeaking: false,
      }),
    ).toBe(false);
  });
});
