"use client";

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import type {
  KeyAvatarConfig,
  KeyAvatarPaletteConfig,
} from "@/lib/key-avatar/key-avatar-config";
import {
  normalizeKeyAvatarWardrobe,
  type WardrobeSlotConfig,
  type WardrobeSlotId,
} from "@/lib/key-avatar/key-avatar-wardrobe";
import { prefersReducedMotionCached } from "@/lib/key-avatar/three-gpu-hygiene";
import { CoreSlotContent } from "./wardrobe-scene/wardrobe-core-slots";
import { LatticeSlotContent } from "./wardrobe-scene/wardrobe-lattice-slots";
import {
  AtmosphereSlotContent,
  DomeSlotContent,
  FieldSlotContent,
  OrbitalsSlotContent,
} from "./wardrobe-scene/wardrobe-field-dome-slots";

const prefersReducedMotion = prefersReducedMotionCached;

function slotPalette(
  base: KeyAvatarPaletteConfig,
  colorOverride: string | null,
): KeyAvatarPaletteConfig {
  if (!colorOverride) return base;
  return {
    ...base,
    primary: colorOverride,
    core: colorOverride,
    dome: colorOverride,
  };
}

/**
 * Luminous 3D Selection Ring displayed around whichever Wardrobe Slot is selected in `/key-studio`.
 */
function SlotSelectionHalo({ radius, color }: { radius: number; color: string }) {
  const ringRef = useRef<THREE.Mesh | null>(null);
  useFrame((clockState) => {
    if (!ringRef.current || prefersReducedMotion()) return;
    const t = clockState.clock.getElapsedTime();
    ringRef.current.rotation.z = t * 0.45;
    ringRef.current.scale.setScalar(1 + Math.sin(t * 4.0) * 0.025);
  });
  return (
    <mesh ref={ringRef} rotation={[Math.PI / 2, 0, 0]}>
      <torusGeometry args={[radius, 0.014, 10, 96]} />
      <meshBasicMaterial color={color} transparent opacity={0.78} />
    </mesh>
  );
}

/**
 * Shared transform + selection + explode wrapper for every Wardrobe Slot.
 */
function WardrobeSlotFrame({
  slotId,
  slot,
  explodeFactor,
  explodeRef,
  audioEnergyRef,
  selected,
  selectionRadius,
  onSelectSlot,
  children,
}: {
  slotId: WardrobeSlotId;
  slot: WardrobeSlotConfig;
  explodeFactor: number;
  explodeRef: React.MutableRefObject<number>;
  audioEnergyRef: React.MutableRefObject<number>;
  selected: boolean;
  selectionRadius: number;
  onSelectSlot?: (slotId: WardrobeSlotId) => void;
  children: React.ReactNode;
}) {
  const groupRef = useRef<THREE.Group | null>(null);

  useFrame(() => {
    if (!groupRef.current) return;
    const ex = explodeRef.current * explodeFactor;
    const audio = audioEnergyRef.current;
    const targetScale = slot.scale * (1 + ex * 0.25 + audio * 0.04);
    groupRef.current.scale.setScalar(targetScale);
    groupRef.current.position.set(
      slot.position[0],
      slot.position[1] + ex * 0.08,
      slot.position[2],
    );
    groupRef.current.rotation.set(slot.rotation[0], slot.rotation[1], slot.rotation[2]);
  });

  if (!slot.enabled || slot.variant === "none") return null;

  return (
    <group
      ref={groupRef}
      onClick={
        onSelectSlot
          ? (e) => {
              e.stopPropagation();
              onSelectSlot(slotId);
            }
          : undefined
      }
    >
      {children}
      {selected && <SlotSelectionHalo radius={selectionRadius} color="#f97316" />}
    </group>
  );
}

/* ─────────────────────────── MASTER 6-SLOT SCENE ─────────────────────────── */

export interface KeyWardrobeSceneProps {
  config: KeyAvatarConfig;
  palette: KeyAvatarPaletteConfig;
  explodeRef: React.MutableRefObject<number>;
  audioEnergyRef: React.MutableRefObject<number>;
  hot: boolean;
  selectedSlot?: WardrobeSlotId | null;
  onSelectSlot?: (slotId: WardrobeSlotId) => void;
  onClickPortal: () => void;
  onHoverPortal: (hovered: boolean) => void;
}

export function KeyWardrobeScene({
  config,
  palette,
  explodeRef,
  audioEnergyRef,
  hot,
  selectedSlot = null,
  onSelectSlot,
  onClickPortal,
  onHoverPortal,
}: KeyWardrobeSceneProps) {
  const wardrobe = useMemo(
    () => normalizeKeyAvatarWardrobe(config.wardrobe, config.renderStyle),
    [config.wardrobe, config.renderStyle],
  );

  return (
    <group>
      {/* SLOT 1: CORE / EPICENTER */}
      <WardrobeSlotFrame
        slotId="core"
        slot={wardrobe.core}
        explodeFactor={0.18}
        explodeRef={explodeRef}
        audioEnergyRef={audioEnergyRef}
        selected={selectedSlot === "core"}
        selectionRadius={1.15}
        onSelectSlot={onSelectSlot}
      >
        <CoreSlotContent
          variant={wardrobe.core.variant}
          palette={slotPalette(palette, wardrobe.core.colorOverride)}
          config={config}
          speed={wardrobe.core.speed}
          audioEnergyRef={audioEnergyRef}
          explodeRef={explodeRef}
          hot={hot}
          onClickPortal={onClickPortal}
          onHoverPortal={onHoverPortal}
        />
      </WardrobeSlotFrame>

      {/* SLOT 2: DIMENSIONAL LATTICE */}
      <WardrobeSlotFrame
        slotId="lattice"
        slot={wardrobe.lattice}
        explodeFactor={0.32}
        explodeRef={explodeRef}
        audioEnergyRef={audioEnergyRef}
        selected={selectedSlot === "lattice"}
        selectionRadius={1.48}
        onSelectSlot={onSelectSlot}
      >
        <LatticeSlotContent
          variant={wardrobe.lattice.variant}
          palette={slotPalette(palette, wardrobe.lattice.colorOverride)}
          opacity={wardrobe.lattice.opacity}
          speed={wardrobe.lattice.speed}
        />
      </WardrobeSlotFrame>

      {/* SLOT 3: ENERGY / WAVE FIELD */}
      <WardrobeSlotFrame
        slotId="field"
        slot={wardrobe.field}
        explodeFactor={0.42}
        explodeRef={explodeRef}
        audioEnergyRef={audioEnergyRef}
        selected={selectedSlot === "field"}
        selectionRadius={1.65}
        onSelectSlot={onSelectSlot}
      >
        <FieldSlotContent
          variant={wardrobe.field.variant}
          palette={slotPalette(palette, wardrobe.field.colorOverride)}
          config={config}
          opacity={wardrobe.field.opacity}
          speed={wardrobe.field.speed}
          audioEnergyRef={audioEnergyRef}
        />
      </WardrobeSlotFrame>

      {/* SLOT 4: OUTER DOME / ENCLOSURE */}
      <WardrobeSlotFrame
        slotId="dome"
        slot={wardrobe.dome}
        explodeFactor={0.56}
        explodeRef={explodeRef}
        audioEnergyRef={audioEnergyRef}
        selected={selectedSlot === "dome"}
        selectionRadius={1.92}
        onSelectSlot={onSelectSlot}
      >
        <DomeSlotContent
          variant={wardrobe.dome.variant}
          palette={slotPalette(palette, wardrobe.dome.colorOverride)}
          taste={config.taste}
          opacity={wardrobe.dome.opacity}
          speed={wardrobe.dome.speed}
          audioEnergyRef={audioEnergyRef}
        />
      </WardrobeSlotFrame>

      {/* SLOT 5: ORBITALS & SENTINELS */}
      <WardrobeSlotFrame
        slotId="orbitals"
        slot={wardrobe.orbitals}
        explodeFactor={0.68}
        explodeRef={explodeRef}
        audioEnergyRef={audioEnergyRef}
        selected={selectedSlot === "orbitals"}
        selectionRadius={2.05}
        onSelectSlot={onSelectSlot}
      >
        <OrbitalsSlotContent
          variant={wardrobe.orbitals.variant}
          palette={slotPalette(palette, wardrobe.orbitals.colorOverride)}
          opacity={wardrobe.orbitals.opacity}
          speed={wardrobe.orbitals.speed}
          count={wardrobe.orbitals.count}
        />
      </WardrobeSlotFrame>

      {/* SLOT 6: ATMOSPHERE & STARS */}
      <WardrobeSlotFrame
        slotId="atmosphere"
        slot={wardrobe.atmosphere}
        explodeFactor={0.82}
        explodeRef={explodeRef}
        audioEnergyRef={audioEnergyRef}
        selected={selectedSlot === "atmosphere"}
        selectionRadius={2.28}
        onSelectSlot={onSelectSlot}
      >
        <AtmosphereSlotContent
          variant={wardrobe.atmosphere.variant}
          palette={slotPalette(palette, wardrobe.atmosphere.colorOverride)}
          opacity={wardrobe.atmosphere.opacity}
          speed={wardrobe.atmosphere.speed}
        />
      </WardrobeSlotFrame>
    </group>
  );
}

