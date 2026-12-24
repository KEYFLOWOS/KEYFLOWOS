import * as fs from "node:fs";
import * as path from "node:path";
import { AlertTriangle } from "lucide-react";
import { parseSpatialTopologyManifest, type SpatialTopologyManifest } from "@keyflow/shared";
import { SystemConstellationExplorer } from "@/components/constellation/system-constellation-explorer";

function loadSpatialManifest(): { manifest: SpatialTopologyManifest | null; error: string | null } {
  const candidates = [
    path.resolve(process.cwd(), "packages", "shared", "self-model", "SPATIAL-TOPOLOGY-MANIFEST.json"),
    path.resolve(process.cwd(), "..", "..", "packages", "shared", "self-model", "SPATIAL-TOPOLOGY-MANIFEST.json"),
    path.resolve("/app", "packages", "shared", "self-model", "SPATIAL-TOPOLOGY-MANIFEST.json"),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      try {
        const raw = JSON.parse(fs.readFileSync(candidate, "utf8")) as unknown;
        return { manifest: parseSpatialTopologyManifest(raw), error: null };
      } catch (err) {
        return {
          manifest: null,
          error: err instanceof Error ? err.message : "Failed to validate spatial topology manifest",
        };
      }
    }
  }

  return {
    manifest: null,
    error:
      "SPATIAL-TOPOLOGY-MANIFEST.json not found on disk. Run `node scripts/architecture/compile-spatial-topology.mjs` to build the spatial self-model.",
  };
}

export default function AdminSystemConstellationPage() {
  const { manifest, error } = loadSpatialManifest();

  if (!manifest) {
    return (
      <div className="p-6 max-w-2xl">
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 space-y-2">
          <div className="flex items-center gap-2 text-amber-300 font-semibold text-sm">
            <AlertTriangle className="h-4 w-4" />
            <span>Spatial Topology Manifest Unavailable (Fail-Closed D-141)</span>
          </div>
          <p className="text-xs text-muted-foreground">{error}</p>
        </div>
      </div>
    );
  }

  return <SystemConstellationExplorer manifest={manifest} />;
}
