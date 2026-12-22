/**
 * V1-GENOME-SURFACES-REVENUE, web half (plan id FU-GENOME-SURFACES-REVENUE; owner rulings D-233, D-234). For a member
 * without revenue read the server serves the genome composites (genome integrity, executive readiness, stage; the KEY
 * genome's overall, integrity, readiness and confidence) as null, named in withheldForRevenue, and leaves the money
 * DNA keys (business, financial, sales) out of the DNA score maps. Every web surface renders that as withheld:
 * no throw, the word "Withheld", and no "null", "NaN", "undefined" or invented 0% for a withheld field.
 *
 * Ported from pkt/V1-FU-GENOME-SURFACES-REVENUE (aa1b5544c), less the two v2 components main deleted, plus the
 * surfaces RND-M-GENOME-SURFACES-REVENUE section 1.3 lists as missed:
 *
 *   GWS-01  the command-center health strip renders withheld composites as withheld (not mounted; must still hold)
 *   GWS-02  the command-center genome and KEY genome cards (v1, v2) do the same
 *   GWS-03  the genome orb shows the withheld state (no integrity number, no stage position, no readiness)
 *   GWS-04  a revenue reader's numbers are rendered as before
 *   GWS-05  the DNA sections list shows a withheld integrity as withheld, not "Integrity: %"
 *   GWS-06  the genome hub hero
 *   GWS-07  the profile genome overview, and its DNA icon is not graded from a withheld integrity
 *   GWS-08  the executive brief panel (Intelligence)
 *   GWS-09  the profile reports panel
 *   GWS-10  the constitution panel, its active version and its staleness figures
 *   GWS-11  the KEY chat genome chip does not say "Genome 0%"
 *   GWS-12  the pillar bars (KEY chat history, onboarding genome step) show a withheld Business pillar as withheld
 *   GWS-13  the genome chat panel's "saved" toast does not say "Genome Integrity is now null%"
 *   GWS-14  a revenue reader's hero, overview, pillar bars and toast are unchanged
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, waitFor, fireEvent } from "@testing-library/react";

const state = vi.hoisted(() => ({
  genome: null as unknown,
  brief: null as unknown,
  constitution: null as unknown,
  version: null as unknown,
  staleness: null as unknown,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/genome",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), message: vi.fn(), warning: vi.fn(), info: vi.fn() }),
  Toaster: () => null,
}));
vi.mock("@/lib/workspace", () => ({ getStoredBusinessId: () => "biz_1" }));
vi.mock("@/lib/api/intelligence", () => ({
  getExecutiveBrief: async () => ({ data: state.brief }),
}));
vi.mock("@/lib/api/business-genome", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/business-genome")>()),
  getGenome: async () => ({ data: state.genome }),
  getGenomeRecommendations: async () => ({ data: [] }),
  getConstitution: async () => ({ data: state.constitution }),
  getLatestConstitutionVersion: async () => ({ data: state.version }),
  getConstitutionVersions: async () => ({ data: state.version ? [state.version] : [] }),
  getConstitutionStaleness: async () => ({ data: state.staleness }),
}));
vi.mock("@/components/key/chat/key-chat-store", () => ({
  useKeyChat: () => ({ sessions: [], activeSessionId: null, status: "idle" }),
}));
vi.mock("@/components/key/chat/use-key-chat-actions", () => ({
  useKeyChatActions: () => ({
    loadSessions: async () => undefined,
    selectSession: async () => undefined,
    createNewSession: async () => undefined,
    deleteSession: async () => undefined,
    sendMessage: async () => undefined,
  }),
}));
vi.mock("@/contexts/genome-context", () => ({
  useGenome: () => ({ genome: state.genome, loading: false, error: null, refresh: () => undefined }),
}));
vi.mock("@/app/app/profile/components/blueprint-onboarding-chat", () => ({
  BlueprintOnboardingChat: () => null,
  BlueprintOnboardingCTA: () => null,
}));

import { CommandHealthStrip } from "@/app/app/command-center/components/command-health-strip";
import { CommandGenomeCard } from "@/app/app/command-center/components/command-genome-card";
import { CommandKeyGenomeCard } from "@/app/app/command-center/components/command-key-genome-card";
import { CommandKeyGenomeCardV2 } from "@/app/app/command-center/components-v2/command-key-genome-card-v2";
import { GenomeOrb } from "@/components/genome/genome-orb";
import { DnaSectionsList } from "@/app/app/profile/components/business-genome/dna-sections-list";
import { GenomeHero } from "@/app/app/genome/components/genome-hero";
import { GenomeOverview } from "@/app/app/profile/components/business-genome/genome-overview";
import { ExecutiveBriefPanel } from "@/app/app/intelligence/components/executive-brief-panel";
import { GenomeReportsPanel } from "@/app/app/profile/components/business-genome/genome-reports-panel";
import { ConstitutionPanel } from "@/app/app/profile/components/business-genome/constitution-panel";
import { KeyGenomeChip } from "@/components/key/chat/key-genome-chip";
import { KeyChatHistory } from "@/components/key/chat/key-chat-history";
import { GenomeChatStep } from "@/app/app/onboarding/components/genome-chat-step";
import * as genomeChatPanel from "@/app/app/profile/components/business-genome/genome-chat-panel";
import type { CommandCenterGenome, CommandCenterHealth, CommandCenterKeyGenome } from "@/lib/api/business-command-center";
import type { DnaSectionScore, GenomeIntegrityResult } from "@/lib/api/business-genome";
import type { BusinessExecutiveBrief } from "@/lib/api/intelligence";

afterEach(() => {
  cleanup();
  state.genome = null;
  state.brief = null;
  state.constitution = null;
  state.version = null;
  state.staleness = null;
});

const counts = {
  criticalCount: 0, highPriorityCount: 0, pendingApprovalCount: 0, approvedAwaitingExecutionCount: 0, urgentTemporalCount: 0,
  pendingGenomeProposalCount: 0, assetRiskCount: 0, constitutionStale: false, blockedModuleCount: 0, lowReadinessModuleCount: 0,
  missingBlockingFactCount: 0,
};
const WITHHELD_HEALTH = {
  ...counts, genomeIntegrity: null, executiveReadinessScore: null, genomeStage: null,
  keyGenomeOverall: null, keyGenomeReadiness: null, keyGenomeConfidence: null,
  withheldForRevenue: ["genomeIntegrity", "executiveReadinessScore", "genomeStage"],
} satisfies CommandCenterHealth;
const WHOLE_HEALTH = {
  ...counts, genomeIntegrity: 57, executiveReadinessScore: 61, genomeStage: "REVENUE_ENGINE",
  keyGenomeOverall: 47, keyGenomeReadiness: 44, keyGenomeConfidence: 61,
} satisfies CommandCenterHealth;
const WITHHELD_KEY_GENOME = {
  overall: null, integrity: null, readiness: null, confidence: null, computedAt: new Date().toISOString(),
  sections: [], weakestSections: [], withheldForRevenue: ["overall", "integrity", "readiness", "confidence"],
} satisfies CommandCenterKeyGenome;
const WITHHELD_GENOME_CARD = {
  integrity: null, readiness: null, stage: null, pendingProposals: [], weakestSections: [], withheldForRevenue: ["genomeIntegrity"],
} satisfies CommandCenterGenome;

const FOUNDER_SECTION: DnaSectionScore = {
  key: "founder", label: "Founder DNA", integrity: 100, confidence: 100, summary: "", fieldsCaptured: 4, fieldsTotal: 4,
  missingFields: [], recommendation: "",
};
const MARKET_SECTION: DnaSectionScore = { ...FOUNDER_SECTION, key: "market", label: "Market DNA", integrity: 70, confidence: 70 };

/** What GET blueprint genome serves a member without revenue read: composites null, no money DNA key. */
const WITHHELD_GENOME = {
  genomeIntegrity: null, executiveReadinessScore: null, genomeStage: null, threePillarMinimumMet: false,
  genomeDnaScores: { founder: 100, market: 70 }, genomeDnaConfidence: { founder: 100, market: 70 }, readinessBreakdown: {},
  dnaSections: [FOUNDER_SECTION, MARKET_SECTION],
  withheldForRevenue: ["genomeIntegrity", "executiveReadinessScore", "genomeStage"],
} satisfies GenomeIntegrityResult;
/** What a revenue reader is served. */
const WHOLE_GENOME = {
  genomeIntegrity: 57, executiveReadinessScore: 61, genomeStage: "REVENUE_ENGINE", threePillarMinimumMet: false,
  genomeDnaScores: { founder: 100, business: 40, market: 70 }, genomeDnaConfidence: { founder: 100, business: 40, market: 70 },
  readinessBreakdown: {}, dnaSections: [FOUNDER_SECTION, MARKET_SECTION],
} satisfies GenomeIntegrityResult;

const WITHHELD_BRIEF = {
  businessId: "biz_1", generatedAt: new Date().toISOString(), summary: "Summary.", genomeIntegrity: null,
  executiveReadinessScore: null, genomeStage: null, insights: [], topPriorities: [],
  withheldForRevenue: ["genomeIntegrity", "executiveReadinessScore", "genomeStage"],
} satisfies BusinessExecutiveBrief;

/** A withheld field is said to be withheld; nothing prints a null, NaN, undefined or an invented zero. */
function expectWithheld(text: string) {
  expect(text).toMatch(/Withheld/);
  expect(text).not.toMatch(/null|NaN|undefined/);
}

describe("V1-GENOME-SURFACES-REVENUE: the withheld genome state on every web surface", () => {
  it("GWS-01 the health strip renders withheld composites as withheld", () => {
    const { container } = render(<CommandHealthStrip health={WITHHELD_HEALTH} />);
    expectWithheld(container.textContent ?? "");
    expect(container.textContent).not.toMatch(/\b0%/);
  });

  it("GWS-02 the genome and KEY genome cards render withheld scores as withheld", () => {
    for (const node of [
      <CommandGenomeCard key="g" genome={WITHHELD_GENOME_CARD} />,
      <CommandKeyGenomeCard key="k" keyGenome={WITHHELD_KEY_GENOME} />,
      <CommandKeyGenomeCardV2 key="k2" keyGenome={WITHHELD_KEY_GENOME} />,
    ]) {
      const { container } = render(node);
      expectWithheld(container.textContent ?? "");
      expect(container.textContent).not.toMatch(/\b0%/);
      cleanup();
    }
  });

  it("GWS-03 the genome orb renders the withheld state", () => {
    const { container } = render(<GenomeOrb genome={{ ...WITHHELD_GENOME, threePillarMinimumMet: true }} />);
    const text = container.textContent ?? "";
    expectWithheld(text);
    expect(text).not.toMatch(/\b0%/);
    expect(text).not.toMatch(/Unknown/);
  });

  it("GWS-04 a revenue reader's numbers are rendered as before", () => {
    const { container } = render(<CommandHealthStrip health={WHOLE_HEALTH} />);
    const text = container.textContent ?? "";
    expect(text).toMatch(/57%/);
    expect(text).toMatch(/61%/);
    expect(text).toMatch(/REVENUE ENGINE/);
    expect(text).not.toMatch(/Withheld/);
  });

  it("GWS-05 the DNA sections list renders a withheld integrity as withheld", () => {
    // No section rows, as in the branch's case: a row nests a <button> in a <button> (pre-existing, outside this packet).
    const { container } = render(<DnaSectionsList genome={{ ...WITHHELD_GENOME, dnaSections: [] }} onUpdate={() => undefined} />);
    expectWithheld(container.textContent ?? "");
    expect(container.textContent).not.toMatch(/Integrity: %/);
  });

  it("GWS-06 the genome hub hero renders the withheld state, and its brief line", async () => {
    state.brief = WITHHELD_BRIEF;
    const { container } = render(<GenomeHero genome={WITHHELD_GENOME} onDnaClick={() => undefined} />);
    await waitFor(() => expect(container.textContent).toMatch(/Executive Readiness/));
    const text = container.textContent ?? "";
    expectWithheld(text);
    expect(text).not.toMatch(/\b0%/);
  });

  it("GWS-07 the profile genome overview renders the withheld state; its DNA icon is not graded", async () => {
    state.brief = WITHHELD_BRIEF;
    const { container } = render(<GenomeOverview genome={WITHHELD_GENOME} onSectionClick={() => undefined} />);
    await waitFor(() => expect(container.textContent).toMatch(/Executive Readiness/));
    const text = container.textContent ?? "";
    expectWithheld(text);
    expect(text).not.toMatch(/\b0%/);
    // scoreColor(0) is the warning grade: a withheld integrity must not be coloured as a low one.
    expect(container.innerHTML).not.toMatch(/--kf-warning, 30 90% 55%/);
  });

  it("GWS-08 the executive brief panel renders the withheld state", () => {
    const { container } = render(<ExecutiveBriefPanel brief={WITHHELD_BRIEF} />);
    const text = container.textContent ?? "";
    expectWithheld(text);
    expect(text).not.toMatch(/\b0%/);
  });

  it("GWS-09 the profile reports panel renders the withheld state", async () => {
    state.constitution = { version: 1, generatedAt: new Date().toISOString(), genomeIntegrity: null, withheldForRevenue: ["genomeIntegrity"] };
    const { container } = render(
      <GenomeReportsPanel genome={WITHHELD_GENOME} onOpenConstitution={() => undefined} onOpenDnaSections={() => undefined} />,
    );
    await waitFor(() => expect(container.textContent).toMatch(/Genome Integrity/));
    const text = container.textContent ?? "";
    expectWithheld(text);
    expect(text).not.toMatch(/\b0%/);
  });

  it("GWS-10 the constitution panel renders the active version and the staleness figures as withheld", async () => {
    state.version = {
      id: "v1", businessId: "biz_1", version: 1, status: "ACTIVE", content: { sections: {} }, summary: null,
      sourceGenomeIntegrity: null, sourceExecutiveReadiness: null, sourceGenomeStage: null,
      generatedAt: new Date().toISOString(), createdAt: new Date().toISOString(),
    };
    state.staleness = {
      stale: true, reason: "The genome changed since this version.", currentGenomeIntegrity: null, constitutionGenomeIntegrity: null,
      currentExecutiveReadiness: null, constitutionExecutiveReadiness: null, currentGenomeStage: null, constitutionGenomeStage: null,
    };
    const { container } = render(<ConstitutionPanel genome={WITHHELD_GENOME} />);
    await waitFor(() => expect(container.textContent).toMatch(/Active Version/));
    await waitFor(() => expect(container.textContent).toMatch(/Current Integrity/));
    const text = container.textContent ?? "";
    expectWithheld(text);
    expect(text).not.toMatch(/\b0%/);
  });

  it("GWS-11 the KEY chat genome chip does not show a withheld integrity as 0%", async () => {
    state.genome = WITHHELD_GENOME;
    const { container } = render(<KeyGenomeChip surface="page" />);
    await waitFor(() => expect(container.textContent).toMatch(/Genome/));
    // Let the getGenome promise settle into state before reading the chip.
    await new Promise((resolve) => setTimeout(resolve, 0));
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/\b0%/);
    expect(text).not.toMatch(/null|NaN|undefined/);
  });

  it("GWS-12 the pillar bars show a withheld Business pillar as withheld, not a bar at 0", async () => {
    state.genome = WITHHELD_GENOME;
    const history = render(<KeyChatHistory />);
    await waitFor(() => expect(history.container.textContent).toMatch(/Founder/));
    expectWithheld(history.container.textContent ?? "");
    history.unmount();

    const step = render(<GenomeChatStep onComplete={() => undefined} />);
    const text = step.container.textContent ?? "";
    expectWithheld(text);
    expect(text).not.toMatch(/Business\s*0%/);
    expect(text).toMatch(/Founder\s*100%/);
  });

  it("GWS-13 the genome chat panel's saved toast does not print a withheld integrity", () => {
    const message = genomeChatPanel.savedToGenomeMessage("Founder DNA", WITHHELD_GENOME);
    expect(message).toMatch(/Saved to Founder DNA/);
    expect(message).not.toMatch(/null|NaN|undefined|\b0%/);
  });

  it("GWS-14 a revenue reader's hero, overview, pillar bars and toast are unchanged", async () => {
    state.brief = { ...WITHHELD_BRIEF, genomeIntegrity: 57, executiveReadinessScore: 61, genomeStage: "REVENUE_ENGINE", withheldForRevenue: undefined };
    state.genome = WHOLE_GENOME;
    const hero = render(<GenomeHero genome={WHOLE_GENOME} onDnaClick={() => undefined} />);
    await waitFor(() => expect(hero.container.textContent).toMatch(/Executive Readiness: 61%/));
    expect(hero.container.textContent).toMatch(/REVENUE ENGINE/);
    expect(hero.container.textContent).not.toMatch(/Withheld/);
    hero.unmount();

    const overview = render(<GenomeOverview genome={WHOLE_GENOME} onSectionClick={() => undefined} />);
    await waitFor(() => expect(overview.container.textContent).toMatch(/Executive Readiness: 61%/));
    expect(overview.container.textContent).not.toMatch(/Withheld/);
    overview.unmount();

    const step = render(<GenomeChatStep onComplete={() => undefined} />);
    expect(step.container.textContent).toMatch(/Business\s*40%/);
    expect(step.container.textContent).not.toMatch(/Withheld/);
    step.unmount();

    expect(genomeChatPanel.savedToGenomeMessage("Founder DNA", WHOLE_GENOME)).toMatch(/Genome Integrity is now 57%/);
  });

  it("GWS-15 (FU-GENOME-WEB-MINORS): constitution version history shows Withheld for a withheld version, never —%", async () => {
    state.version = {
      id: "v1", businessId: "biz_1", version: 1, status: "ACTIVE", content: { sections: {} }, summary: null,
      sourceGenomeIntegrity: null, sourceExecutiveReadiness: null, sourceGenomeStage: null,
      generatedAt: new Date().toISOString(), createdAt: new Date().toISOString(),
    };
    state.staleness = null;
    const { container, getByRole } = render(<ConstitutionPanel genome={WITHHELD_GENOME} />);
    await waitFor(() => expect(container.textContent).toMatch(/Active Version/));
    fireEvent.click(getByRole("button", { name: /Version History/i }));
    await waitFor(() => expect(container.textContent).toMatch(/Version History/));
    const text = container.textContent ?? "";
    expect(text).toMatch(/Genome Withheld/);
    expect(text).toMatch(/Readiness Withheld/);
    expect(text).not.toMatch(/—%/);
  });

  it("GWS-16 (FU-GENOME-WEB-MINORS): compact GenomeOrb uses compact withheld typography and accessible label", () => {
    const { container } = render(<GenomeOrb genome={WITHHELD_GENOME} compact />);
    const label = container.querySelector("[aria-label='Genome integrity withheld']");
    expect(label).not.toBeNull();
    expect(label?.textContent).toBe("Withheld");
    expect(label?.className).toContain("text-[9px]");
    expect(container.textContent ?? "").not.toMatch(/\b0%/);
  });
});
