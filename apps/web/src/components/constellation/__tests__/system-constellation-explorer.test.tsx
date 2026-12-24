import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import {
  SPATIAL_TOPOLOGY_SCHEMA,
  computeSpatialManifestHash,
  type SpatialTopologyManifest,
} from "@keyflow/shared";
import { SystemConstellationExplorer } from "../system-constellation-explorer";

function buildFixtureManifest(): SpatialTopologyManifest {
  const base: Omit<SpatialTopologyManifest, "contentHash"> = {
    schema: SPATIAL_TOPOLOGY_SCHEMA,
    summary: {
      zoneCount: 2,
      folderCount: 3,
      fileCount: 4,
      totalLines: 420,
      moduleCount: 3,
      moduleEdgeCount: 2,
      keyToolCount: 2,
      connectorCount: 2,
      engineCount: 1,
      webRouteCount: 2,
      prismaModelCount: 2,
      zoneStats: {
        server: { folders: 2, files: 3, lines: 320 },
        "web-app": { folders: 1, files: 1, lines: 100 },
      },
    },
    graphMetrics: {
      moduleCount: 3,
      totalModuleEdges: 2,
      cyclicSccCount: 0,
      maxSccSize: 0,
      circularityIndex: 0,
      lakosNccd: 1.0,
      forwardRefCount: 0,
      cyclicSccs: [],
    },
    modules: [
      {
        name: "key-cortex",
        sourcePath: "apps/server/src/modules/key-cortex",
        fileCount: 12,
        forwardRefs: 0,
        dependencies: ["crm"],
        dependents: [],
        inCycle: false,
        sccSize: 1,
      },
      {
        name: "crm",
        sourcePath: "apps/server/src/modules/crm",
        fileCount: 18,
        forwardRefs: 0,
        dependencies: ["key-connector"],
        dependents: ["key-cortex"],
        inCycle: false,
        sccSize: 1,
      },
      {
        name: "key-connector",
        sourcePath: "apps/server/src/modules/key-connector",
        fileCount: 9,
        forwardRefs: 0,
        dependencies: [],
        dependents: ["crm"],
        inCycle: false,
        sccSize: 1,
      },
    ],
    keyTools: [
      {
        name: "crm_create_contact",
        family: "crud",
        effectClass: "INTERNAL_WRITE",
        riskLevel: "low",
        riskTier: 2,
        manualEquivalentRoute: "/app/crm",
        targetModule: "crm",
        sourcePath: "apps/server/src/modules/ai/flow-tool-registry.ts",
      },
      {
        name: "fetch_business_summary",
        family: "read",
        effectClass: "READ",
        riskLevel: "low",
        riskTier: 1,
        manualEquivalentRoute: "/admin/cognition/constellation",
        targetModule: "key-cortex",
        sourcePath: "apps/server/src/modules/ai/flow-tool-registry.ts",
      },
    ],
    connectors: [
      {
        key: "whatsapp_business",
        name: "WhatsApp Business",
        kind: "EXTERNAL",
        category: "communication",
        authType: "api_key",
        capabilityCount: 4,
        targetModule: "crm",
        sourcePath:
          "apps/server/src/modules/key-connector/providers/catalog/external-providers.catalog.ts",
      },
      {
        key: "internal:crm",
        name: "CRM (Internal Organ)",
        kind: "INTERNAL",
        category: "internal",
        authType: "internal_bus",
        capabilityCount: 19,
        targetModule: "crm",
        sourcePath:
          "apps/server/src/modules/key-connector/providers/catalog/internal-providers.catalog.ts",
      },
    ],
    engines: [
      {
        ccaId: "CCA-001",
        engineId: "E01",
        name: "Declarative Entity Lifecycle State Machine Kernel",
        mechanism: "MECH:M01",
        status: "PROVEN",
        zeroAi: true,
        codePaths: ["packages/shared/src/deterministic/state-machine.ts"],
        proofPaths: ["apps/server/src/core/deterministic/phase-a-engines.spec.ts"],
      },
    ],
    webRoutes: [
      {
        route: "/app/crm",
        kind: "PAGE",
        sourcePath: "apps/web/src/app/app/crm/page.tsx",
      },
      {
        route: "/admin/cognition/constellation",
        kind: "PAGE",
        sourcePath: "apps/web/src/app/admin/cognition/constellation/page.tsx",
      },
    ],
    prismaModels: [
      {
        name: "Contact",
        sourcePath: "packages/db/prisma/schema.prisma",
        line: 120,
        fieldCount: 18,
        hasBusinessId: true,
      },
      {
        name: "CrmDeal",
        sourcePath: "packages/db/prisma/schema.prisma",
        line: 240,
        fieldCount: 14,
        hasBusinessId: true,
      },
    ],
    folders: [
      {
        path: "apps/server/src",
        parentPath: null,
        zone: "server",
        depth: 3,
        directFileCount: 1,
        totalFileCount: 3,
        totalLines: 320,
        subdirectories: ["apps/server/src/modules/crm"],
        files: [
          {
            name: "main.ts",
            path: "apps/server/src/main.ts",
            ext: ".ts",
            lines: 80,
            role: "source",
            symbols: [{ kind: "function", name: "bootstrap", line: 12 }],
            codeLayout: "  12 | async function bootstrap() {",
          },
        ],
      },
      {
        path: "apps/server/src/modules/crm",
        parentPath: "apps/server/src",
        zone: "server",
        depth: 5,
        directFileCount: 2,
        totalFileCount: 2,
        totalLines: 240,
        subdirectories: [],
        files: [
          {
            name: "crm.service.ts",
            path: "apps/server/src/modules/crm/crm.service.ts",
            ext: ".ts",
            lines: 180,
            role: "service",
            imports: ["@nestjs/common"],
            symbols: [{ kind: "class", name: "CrmService", line: 10 }],
            decorators: ["@Injectable()"],
            constitutionClauses: ["RULE-D-101"],
            codeLayout: "  10 | export class CrmService {",
          },
          {
            name: "crm.controller.ts",
            path: "apps/server/src/modules/crm/crm.controller.ts",
            ext: ".ts",
            lines: 60,
            role: "controller",
          },
        ],
      },
      {
        path: "apps/web/src/app",
        parentPath: null,
        zone: "web-app",
        depth: 4,
        directFileCount: 1,
        totalFileCount: 1,
        totalLines: 100,
        subdirectories: [],
        files: [
          {
            name: "page.tsx",
            path: "apps/web/src/app/page.tsx",
            ext: ".tsx",
            lines: 100,
            role: "ui-page",
          },
        ],
      },
    ],
    temporal: {
      headCommitSha: "5ba59b31ee",
      recentCommits: [
        {
          sha: "5ba59b31ee",
          dateIso: "2026-12-24T14:50:00Z",
          subject: "feat(constellation): 3D omnidirectional atlas",
        },
      ],
    },
  };
  return {
    ...base,
    contentHash: computeSpatialManifestHash(base),
  };
}

describe("SPATIAL-02B: 3D SystemConstellationExplorer UI", () => {
  it("renders 3D constellation, orbits camera, searches connectors, and runs SYNTH-01 synthesis", () => {
    const manifest = buildFixtureManifest();
    render(<SystemConstellationExplorer manifest={manifest} />);

    expect(screen.getByText("Omnidirectional System Constellation")).toBeTruthy();
    expect(
      screen.getByRole("img", { name: /Omnidirectional constellation centered on key-cortex/i }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Orbit 3D right" }));
    fireEvent.click(screen.getByRole("button", { name: /Run SYNTH-01 Context Synthesis/i }));
    expect(screen.getByText("SYNTH-01 Replicable Context Dossier")).toBeTruthy();

    const searchInput = screen.getByLabelText(
      /Search constellation nodes, tools, connectors, files, and models/i,
    );
    fireEvent.change(searchInput, { target: { value: "whatsapp" } });

    const listbox = screen.getByRole("listbox", { name: /Constellation search results/i });
    const connectorOption = within(listbox).getByRole("button", { name: /WhatsApp Business/i });
    fireEvent.click(connectorOption);

    expect(
      screen.getByRole("img", {
        name: /Omnidirectional constellation centered on WhatsApp Business/i,
      }),
    ).toBeTruthy();
  });

  it("drills down to a single file to display Code & Symbol Layout, clauses, and Temporal Pulse", () => {
    const manifest = buildFixtureManifest();
    render(<SystemConstellationExplorer manifest={manifest} />);

    fireEvent.click(screen.getByRole("button", { name: /Folders & Files/i }));
    expect(screen.getByText(/Monorepo Spatial Folder & File Tree/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /main\.ts/i }));
    const drawer = screen.getByLabelText(/Code layout inspector for main\.ts/i);
    expect(within(drawer).getByText("bootstrap")).toBeTruthy();
    expect(within(drawer).getByText(/async function bootstrap/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Temporal Pulse/i }));
    expect(screen.getByText(/feat\(constellation\): 3D omnidirectional atlas/i)).toBeTruthy();
  });
});
