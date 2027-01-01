"use client";

import type { KeyAvatarRenderStyle } from "@/lib/key-avatar/key-avatar-config";
import {
  buildSculptedKeyholeGeometry,
  buildRevolvedKeyholeGeometry,
  buildInfallingToroidalStreamGeometry,
  createInfallingMagneticStreamMaterial,
  createGlassAuroraFieldMaterial,
} from "./hologram-editions/keyhole-and-stream-shaders";
import {
  buildFullereneLiquidGlassDomeGeometry,
  create3DDimensionalWaveShellMaterial,
  createTesseractCrystalCageMaterial,
  createOmniscientEyeIrisMaterial,
} from "./hologram-editions/crystal-and-eye-shaders";
import {
  createCelestialHaloMaterial,
  createSentientBrainMaterial,
} from "./hologram-editions/celestial-and-brain-shaders";
import {
  LatticeStruts,
  RevolvedKeyholeCore,
  SculptedKeyholeCore,
  type ExtendedEditionProps,
} from "./hologram-editions/edition-primitives";
import {
  SriMeruYantraAssembly,
  VectorEquilibrium64Assembly,
  MetatronPlatonicAssembly,
  BiophysicalGenomeAssembly,
  CelestialAstrolabeAssembly,
} from "./hologram-editions/sacred-and-genome-editions";
import {
  CrystalGeodesicRiftAssembly,
  SigilDiamondSealAssembly,
  OmniscientEyeKeyholeAssembly,
  Celestial5DMajestyAssembly,
  SentientBrainKeyLotusAssembly,
} from "./hologram-editions/rift-and-sentient-editions";

export type { ExtendedEditionProps };
export {
  buildSculptedKeyholeGeometry,
  RevolvedKeyholeCore,
  SculptedKeyholeCore,
  LatticeStruts,
  buildRevolvedKeyholeGeometry,
  buildInfallingToroidalStreamGeometry,
  createInfallingMagneticStreamMaterial,
  createGlassAuroraFieldMaterial,
  buildFullereneLiquidGlassDomeGeometry,
  create3DDimensionalWaveShellMaterial,
  createTesseractCrystalCageMaterial,
  createOmniscientEyeIrisMaterial,
  createCelestialHaloMaterial,
  createSentientBrainMaterial,
};

export function isExtendedEditionStyle(
  style: KeyAvatarRenderStyle,
): style is ExtendedEditionProps["style"] {
  return (
    style === "sentient-brain-key-lotus" ||
    style === "celestial-5d-majesty" ||
    style === "omniscient-eye-keyhole" ||
    style === "crystal-geodesic-rift" ||
    style === "sigil-diamond-seal" ||
    style === "sri-meru-yantra" ||
    style === "vector-equilibrium-64" ||
    style === "metatron-platonic" ||
    style === "biophysical-genome" ||
    style === "celestial-astrolabe"
  );
}

export function KeyExtendedEditionAssembly(props: ExtendedEditionProps) {
  switch (props.style) {
    case "sentient-brain-key-lotus":
      return <SentientBrainKeyLotusAssembly {...props} />;
    case "celestial-5d-majesty":
      return <Celestial5DMajestyAssembly {...props} />;
    case "omniscient-eye-keyhole":
      return <OmniscientEyeKeyholeAssembly {...props} />;
    case "crystal-geodesic-rift":
      return <CrystalGeodesicRiftAssembly {...props} />;
    case "sigil-diamond-seal":
      return <SigilDiamondSealAssembly {...props} />;
    case "sri-meru-yantra":
      return <SriMeruYantraAssembly {...props} />;
    case "vector-equilibrium-64":
      return <VectorEquilibrium64Assembly {...props} />;
    case "metatron-platonic":
      return <MetatronPlatonicAssembly {...props} />;
    case "biophysical-genome":
      return <BiophysicalGenomeAssembly {...props} />;
    case "celestial-astrolabe":
      return <CelestialAstrolabeAssembly {...props} />;
  }
}
