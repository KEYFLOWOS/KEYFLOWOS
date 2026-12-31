/**
 * Multi-Provider 3D .GLB Forge Router (`SPF-02+`)
 *
 * Supports:
 *   - Cloud Image/Text-to-3D providers when API keys are configured in env:
 *       - Tripo3D (`TRIPO3D_API_KEY`)
 *       - Meshy   (`MESHY_API_KEY`)
 *       - Rodin   (`RODIN_API_KEY`)
 *   - Built-in Zero-Cost Binary glTF 2.0 Procedural Synthesizer (`key-procedural-glb-v1`)
 *     as instant fallback (<15ms, $0, <40 KB, zero SSRF).
 */

export type KeyForgeProviderId = "auto" | "tripo3d" | "meshy" | "rodin" | "procedural";

export interface KeyForgeProviderAvailability {
  tripo3d: boolean;
  meshy: boolean;
  rodin: boolean;
  procedural: true;
  activeDefault: Exclude<KeyForgeProviderId, "auto">;
}

export function getKeyForgeProviderAvailability(
  env: Record<string, string | undefined> = process.env,
): KeyForgeProviderAvailability {
  const tripo3d = Boolean(env.TRIPO3D_API_KEY?.trim());
  const meshy = Boolean(env.MESHY_API_KEY?.trim());
  const rodin = Boolean(env.RODIN_API_KEY?.trim());
  const activeDefault: Exclude<KeyForgeProviderId, "auto"> = tripo3d
    ? "tripo3d"
    : meshy
      ? "meshy"
      : rodin
        ? "rodin"
        : "procedural";

  return { tripo3d, meshy, rodin, procedural: true, activeDefault };
}

export function selectKeyForgeProvider(
  requested: KeyForgeProviderId = "auto",
  availability: KeyForgeProviderAvailability = getKeyForgeProviderAvailability(),
): Exclude<KeyForgeProviderId, "auto"> {
  if (requested === "procedural") return "procedural";
  if (requested === "tripo3d" && availability.tripo3d) return "tripo3d";
  if (requested === "meshy" && availability.meshy) return "meshy";
  if (requested === "rodin" && availability.rodin) return "rodin";
  return availability.activeDefault;
}
