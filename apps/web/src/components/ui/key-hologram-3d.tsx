"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, PerformanceMonitor } from "@react-three/drei";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
import { WebGLRecoveryHandler } from "@/components/ui/webgl-resilience";
import {
  isExtendedEditionStyle,
  KeyExtendedEditionAssembly,
} from "@/components/ui/key-hologram-editions";
import { KeyGltfHybridAssembly } from "@/components/ui/key-gltf-hybrid-assembly";
import { KeyWardrobeScene } from "@/components/ui/key-wardrobe-scene";
import type { WardrobeSlotId } from "@/lib/key-avatar/key-avatar-wardrobe";
import type { LatticeMood } from "@/components/ui/key-lattice-field";
import type { KeyNpcState } from "@/components/ui/key-hologram-entity";
import { fireSensory } from "@/lib/sensory/sensory-engine";
import { prefersReducedMotionCached } from "@/lib/key-avatar/three-gpu-hygiene";
import {
  MOOD_PALETTES,
  OBSIDIAN_VOID_KEYHOLE_CONFIG,
  useKeyAvatarConfig,
  type KeyAvatarConfig,
  type KeyAvatarOrbitalsConfig,
  type KeyAvatarPaletteConfig,
} from "@/lib/key-avatar/key-avatar-config";
import { PHI } from "@/lib/key-avatar/key-geometry-math";
import {
  GeodesicRiftAssembly,
  PureWaveRiftAssembly,
  SacredGeometryRuneNode,
  SingularityVaultDoorAssembly,
} from "./hologram-3d/hologram-3d-rifts";
import {
  CameraRigSync,
  KeyholePortalEpicenter,
  SacredPedestal,
  VolumetricPenteract5D,
  VolumetricSeedOfLifeOuterDome,
} from "./hologram-3d/hologram-3d-core-rings";

export type KeyOrganId =
  | "nucleus"
  | "finance"
  | "people"
  | "temporal"
  | "marketing"
  | "operations"
  | "governance";

export interface KeyHologram3DProps {
  /** Pixel size of the square 3D holographic viewport (ignored if fullBleed is true). */
  size?: number;
  /** Fill parent container 100% (used by /key-studio). */
  fullBleed?: boolean;
  /** Living AI-NPC state (modulates 5D penteract fold speed, orbital velocity & portal pulse). */
  state?: KeyNpcState;
  /** Harmonic palette mood (used unless config.useCustomPalette is true). */
  mood?: LatticeMood;
  /** Allow pinch/scroll zoom in addition to full 360° 3D orbit rotation. */
  enableZoom?: boolean;
  /** Live user voice / microphone input amplitude (0..1) for biophysical reactivity. */
  voiceLevel?: number;
  /** Live KEY TTS / audio output amplitude (0..1) for speaking resonance. */
  outputLevel?: number;
  /** Optional 60fps mutable telemetry ref (zero React re-renders) for real-time FFT audio reactivity. */
  audioTelemetryRef?: { readonly current: { inputLevel: number; outputLevel: number } };
  /** Smoothly expands the Seed of Life dome, orbitals, sentinels & 5D penteract into Exploded View. */
  exploded?: boolean;
  /** Optional explicit config override (defaults to live stored KeyAvatarConfig layer). */
  config?: KeyAvatarConfig;
  /** Optional named built-in avatar preset shorthand (e.g. `"obsidian-void-keyhole"`). */
  preset?: "obsidian-void-keyhole";
  /** Currently selected Wardrobe Slot in `/key-studio` (renders luminous selection ring). */
  selectedSlot?: WardrobeSlotId | null;
  /** Fired when user taps a 3D Wardrobe Slot in `/key-studio`. */
  onSelectSlot?: (slot: WardrobeSlotId) => void;
  /** Temporarily disables OrbitControls while user is finger-sculpting a selected slot. */
  disableOrbitControls?: boolean;
  /** Callback when a user clicks the Keyhole Portal epicenter or an orbital sentinel node. */
  onSelectOrgan?: (organ: KeyOrganId) => void;
  /** Additional container classes. */
  className?: string;
}


const prefersReducedMotion = prefersReducedMotionCached;

const ORGAN_CYCLE: readonly KeyOrganId[] = [
  "finance",
  "people",
  "temporal",
  "marketing",
  "operations",
  "governance",
];

export function KeySpiritCoreGroup({
  state,
  mood,
  voiceLevel,
  outputLevel,
  audioTelemetryRef,
  exploded,
  config,
  syncCamera = true,
  showPedestal = true,
  selectedSlot = null,
  onSelectSlot,
  onSelectOrgan,
}: {
  state: KeyNpcState;
  mood: LatticeMood;
  voiceLevel: number;
  outputLevel: number;
  audioTelemetryRef?: { readonly current: { inputLevel: number; outputLevel: number } };
  exploded: boolean;
  config: KeyAvatarConfig;
  syncCamera?: boolean;
  showPedestal?: boolean;
  selectedSlot?: WardrobeSlotId | null;
  onSelectSlot?: (slot: WardrobeSlotId) => void;
  onSelectOrgan?: (organ: KeyOrganId) => void;
}) {
  const palette: KeyAvatarPaletteConfig = config.useCustomPalette
    ? config.palette
    : (MOOD_PALETTES[mood] ?? MOOD_PALETTES.amber);

  const hoverRootRef = useRef<THREE.Group | null>(null);
  const orbitalGroupRefs = useRef<(THREE.Group | null)[]>([]);
  const [hovered, setHovered] = useState<KeyOrganId | null>(null);
  const [pulseSeq, setPulseSeq] = useState(0);
  const explodeRef = useRef(0);
  const pulseRef = useRef(0);
  const lastPulseSeqRef = useRef(0);
  const audioEnergyRef = useRef(0);

  const orbitals = useMemo(() => {
    const count = Math.max(1, Math.min(6, Math.round(config.orbitals.count)));
    return Array.from({ length: count }, (_, idx) => {
      const azimuth = (idx * Math.PI * 2) / count;
      const sign = idx % 2 === 0 ? 1 : -1;
      return {
        id: `orb-${idx}`,
        euler: [Math.PI / 3, azimuth, 0] as [number, number, number],
        speed: sign * (0.34 - idx * 0.03),
        sentinels: [
          {
            id: ORGAN_CYCLE[(idx * 2) % ORGAN_CYCLE.length],
            angle: (idx * Math.PI) / 3,
            isPrimary: idx < 2,
          },
          {
            id: ORGAN_CYCLE[(idx * 2 + 1) % ORGAN_CYCLE.length],
            angle: (idx * Math.PI) / 3 + Math.PI,
            isPrimary: idx < 2,
          },
        ],
      };
    });
  }, [config.orbitals.count]);

  const speedMult =
    state === "thinking"
      ? 1.75
      : state === "speaking"
        ? 1.4
        : state === "listening"
          ? 1.2
          : state === "confirmed"
            ? 1.6
            : 1.0;

  useFrame((clockState, delta) => {
    const reduced = prefersReducedMotion();
    const t = reduced ? 0 : clockState.clock.getElapsedTime() * speedMult;
    const dt = Math.min(delta, 0.05);

    const targetExplode = exploded ? 1 : 0;
    explodeRef.current += (targetExplode - explodeRef.current) * Math.min(1, dt * 6.5);
    const ex = explodeRef.current * config.stage.explodeSpread;

    if (pulseSeq !== lastPulseSeqRef.current) {
      lastPulseSeqRef.current = pulseSeq;
      pulseRef.current = 1;
    }
    if (pulseRef.current > 0.001) {
      pulseRef.current *= Math.pow(0.08, dt);
    }

    const liveIn = audioTelemetryRef?.current?.inputLevel ?? 0;
    const liveOut = audioTelemetryRef?.current?.outputLevel ?? 0;
    const audioEnergy = Math.max(voiceLevel, outputLevel, liveIn, liveOut);
    audioEnergyRef.current = audioEnergy;
    const dynamicScale = 1 + audioEnergy * 0.1 + pulseRef.current * 0.07;

    if (hoverRootRef.current) {
      const amp = config.stage.hoverAmplitude;
      hoverRootRef.current.position.x = Math.sin(t * 0.48) * (amp * 0.78);
      hoverRootRef.current.position.y = Math.sin(t * 0.48 * PHI) * amp + 0.08;
      hoverRootRef.current.position.z = Math.cos(t * 0.31) * (amp * 0.55);
      hoverRootRef.current.scale.setScalar(dynamicScale);
    }

    const orbitalScale = 1 + ex * 0.28;
    for (let i = 0; i < orbitals.length; i += 1) {
      const grp = orbitalGroupRefs.current[i];
      if (!grp) continue;
      grp.scale.setScalar(orbitalScale);
      grp.rotation.z = t * orbitals[i].speed * config.orbitals.orbitSpeed * (1 + audioEnergy * 0.9);
    }
  });

  const handleOrganClick = useCallback(
    (organ: KeyOrganId) => {
      setPulseSeq((n) => n + 1);
      fireSensory(organ === "nucleus" ? "confirm" : "rune");
      onSelectOrgan?.(organ);
    },
    [onSelectOrgan],
  );

  const orbCfg: KeyAvatarOrbitalsConfig = config.orbitals;

  return (
    <group>
      {syncCamera && <CameraRigSync distance={config.stage.cameraDistance} fov={config.stage.fov} />}
      <ambientLight intensity={0.4} />
      <pointLight position={[0, 0, 0]} intensity={3.0} color={palette.core} distance={7} />
      <pointLight position={[3.6, 3.2, 4.2]} intensity={1.15} color={palette.primary} />
      <pointLight position={[-3.6, -2.2, -3.2]} intensity={0.9} color={palette.secondary} />

      {showPedestal && config.stage.pedestalEnabled && (
        <SacredPedestal palette={palette} y={config.stage.pedestalY} />
      )}

      <group ref={hoverRootRef}>
        {config.wardrobe ? (
          <KeyWardrobeScene
            config={config}
            palette={palette}
            explodeRef={explodeRef}
            audioEnergyRef={audioEnergyRef}
            hot={hovered === "nucleus"}
            selectedSlot={selectedSlot}
            onSelectSlot={onSelectSlot}
            onClickPortal={() => handleOrganClick("nucleus")}
            onHoverPortal={(h) => setHovered(h ? "nucleus" : null)}
          />
        ) : config.renderStyle === "custom-glb-hybrid" ? (
          <KeyGltfHybridAssembly
            forge={config.forge}
            palette={palette}
            sing={config.singularity}
            explodeSpread={config.stage.explodeSpread}
            explodeRef={explodeRef}
            audioEnergyRef={audioEnergyRef}
            hot={hovered === "nucleus"}
            onClickPortal={() => handleOrganClick("nucleus")}
            onHoverPortal={(h) => setHovered(h ? "nucleus" : null)}
          />
        ) : isExtendedEditionStyle(config.renderStyle) ? (
          <KeyExtendedEditionAssembly
            style={config.renderStyle}
            palette={palette}
            sing={config.singularity}
            taste={config.taste}
            explodeSpread={config.stage.explodeSpread}
            explodeRef={explodeRef}
            audioEnergyRef={audioEnergyRef}
            hot={hovered === "nucleus"}
            onClickPortal={() => handleOrganClick("nucleus")}
            onHoverPortal={(h) => setHovered(h ? "nucleus" : null)}
          />
        ) : config.renderStyle === "pure-wave-rift" ? (
          <PureWaveRiftAssembly
            palette={palette}
            sing={config.singularity}
            taste={config.taste}
            explodeSpread={config.stage.explodeSpread}
            explodeRef={explodeRef}
            audioEnergyRef={audioEnergyRef}
            hot={hovered === "nucleus"}
            onClickPortal={() => handleOrganClick("nucleus")}
            onHoverPortal={(h) => setHovered(h ? "nucleus" : null)}
          />
        ) : config.renderStyle === "geodesic-rift" ? (
          <>
            <GeodesicRiftAssembly
              palette={palette}
              sing={config.singularity}
              domeCfg={config.dome}
              explodeSpread={config.stage.explodeSpread}
              explodeRef={explodeRef}
              audioEnergyRef={audioEnergyRef}
              hot={hovered === "nucleus"}
              onClickPortal={() => handleOrganClick("nucleus")}
              onHoverPortal={(h) => setHovered(h ? "nucleus" : null)}
            />

            {orbCfg.enabled &&
              orbitals.map((orb, orbIdx) => {
                const ringColor =
                  orbIdx % 3 === 0
                    ? palette.primary
                    : orbIdx % 3 === 1
                      ? palette.secondary
                      : palette.core;
                return (
                  <group key={orb.id} rotation={orb.euler}>
                    <group
                      ref={(el) => {
                        orbitalGroupRefs.current[orbIdx] = el;
                      }}
                    >
                      <mesh>
                        <torusGeometry args={[orbCfg.radius, orbCfg.tubeRadius, 16, 144]} />
                        <meshStandardMaterial
                          color={ringColor}
                          emissive={ringColor}
                          emissiveIntensity={1.65}
                          transparent
                          opacity={0.85}
                          toneMapped={false}
                        />
                      </mesh>

                      {orb.sentinels.map((sentinel, sIdx) => {
                        const sx = Math.cos(sentinel.angle) * orbCfg.radius;
                        const sy = Math.sin(sentinel.angle) * orbCfg.radius;
                        const runeIndex = orbIdx * 2 + sIdx;
                        const isHot = hovered === sentinel.id;
                        return (
                          <group
                            key={`${orb.id}-${sIdx}`}
                            position={[sx, sy, 0]}
                            scale={isHot ? 1.32 : 1}
                            onPointerOver={(e) => {
                              e.stopPropagation();
                              setHovered(sentinel.id);
                              fireSensory("detent");
                            }}
                            onPointerOut={() => setHovered(null)}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOrganClick(sentinel.id);
                            }}
                          >
                            <SacredGeometryRuneNode
                              runeIndex={runeIndex}
                              radius={orbCfg.sentinelRadius}
                              haloRadius={orbCfg.haloRadius}
                              showHalo={orbCfg.showHalos}
                              primaryColor={sIdx === 0 ? palette.primary : palette.secondary}
                              secondaryColor={sIdx === 0 ? palette.secondary : palette.core}
                              ivoryColor={palette.ivory}
                              hot={isHot}
                            />
                          </group>
                        );
                      })}
                    </group>
                  </group>
                );
              })}
          </>
        ) : config.renderStyle === "singularity-door" ? (
          <SingularityVaultDoorAssembly
            palette={palette}
            sing={config.singularity}
            domeCfg={config.dome}
            explodeSpread={config.stage.explodeSpread}
            explodeRef={explodeRef}
            audioEnergyRef={audioEnergyRef}
            hot={hovered === "nucleus"}
            onClickPortal={() => handleOrganClick("nucleus")}
            onHoverPortal={(h) => setHovered(h ? "nucleus" : null)}
            onClickSentinel={(organ) => handleOrganClick(organ)}
          />
        ) : (
          <>
            <KeyholePortalEpicenter
              palette={palette}
              cfg={config.portal}
              hot={hovered === "nucleus"}
              onClick={() => handleOrganClick("nucleus")}
              onHoverChange={(h) => setHovered(h ? "nucleus" : null)}
            />

            <VolumetricPenteract5D
              palette={palette}
              cfg={config.penteract}
              speedMult={speedMult}
              explodeSpread={config.stage.explodeSpread}
              explodeRef={explodeRef}
            />

            {orbCfg.enabled &&
              orbitals.map((orb, orbIdx) => (
                <group key={orb.id} rotation={orb.euler}>
                  <group
                    ref={(el) => {
                      orbitalGroupRefs.current[orbIdx] = el;
                    }}
                  >
                    <mesh>
                      <torusGeometry args={[orbCfg.radius, orbCfg.tubeRadius, 20, 144]} />
                      <meshStandardMaterial
                        color={orbIdx === 0 ? palette.primary : palette.secondary}
                        emissive={orbIdx === 0 ? palette.primary : palette.secondary}
                        emissiveIntensity={1.9}
                        toneMapped={false}
                      />
                    </mesh>

                    {orb.sentinels.map((sentinel, sIdx) => {
                      const sx = Math.cos(sentinel.angle) * orbCfg.radius;
                      const sy = Math.sin(sentinel.angle) * orbCfg.radius;
                      const isHot = hovered === sentinel.id && sentinel.isPrimary;
                      const r = sentinel.isPrimary ? orbCfg.sentinelRadius : orbCfg.sentinelRadius * 0.8;
                      return (
                        <group
                          key={`${orb.id}-${sIdx}`}
                          position={[sx, sy, 0]}
                          scale={isHot ? 1.32 : 1}
                          onPointerOver={(e) => {
                            e.stopPropagation();
                            setHovered(sentinel.id);
                            fireSensory("detent");
                          }}
                          onPointerOut={() => setHovered(null)}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOrganClick(sentinel.id);
                          }}
                        >
                          <mesh>
                            <sphereGeometry args={[r, 20, 20]} />
                            <meshStandardMaterial
                              color={palette.ivory}
                              emissive={sentinel.isPrimary ? palette.primary : palette.secondary}
                              emissiveIntensity={isHot ? 3.2 : 2.15}
                              toneMapped={false}
                            />
                          </mesh>
                          {orbCfg.showHalos && (
                            <mesh rotation={[Math.PI / 3, sIdx === 0 ? 0.5 : -0.5, 0]}>
                              <torusGeometry
                                args={[
                                  sentinel.isPrimary ? orbCfg.haloRadius : orbCfg.haloRadius * 0.82,
                                  0.011,
                                  12,
                                  36,
                                ]}
                              />
                              <meshStandardMaterial
                                color={sentinel.isPrimary ? palette.secondary : palette.primary}
                                emissive={sentinel.isPrimary ? palette.secondary : palette.primary}
                                emissiveIntensity={1.5}
                                toneMapped={false}
                              />
                            </mesh>
                          )}
                        </group>
                      );
                    })}
                  </group>
                </group>
              ))}

            <VolumetricSeedOfLifeOuterDome
              palette={palette}
              cfg={config.dome}
              explodeSpread={config.stage.explodeSpread}
              explodeRef={explodeRef}
            />
          </>
        )}
      </group>
    </group>
  );
}

/**
 * Canonical 3D/5D Holographic KEY Spirit Orb powered by the portable KeyAvatarConfig layer.
 * Every visual parameter can be tuned live at runtime via `/key-studio` without redeploys.
 */
export function KeyHologram3D({
  size = 240,
  fullBleed = false,
  state = "idle",
  mood = "amber",
  enableZoom = true,
  voiceLevel = 0,
  outputLevel = 0,
  audioTelemetryRef,
  exploded = false,
  config: configOverride,
  preset,
  selectedSlot = null,
  onSelectSlot,
  disableOrbitControls = false,
  onSelectOrgan,
  className = "",
}: KeyHologram3DProps) {
  const resolvedOverride =
    configOverride ?? (preset === "obsidian-void-keyhole" ? OBSIDIAN_VOID_KEYHOLE_CONFIG : undefined);
  const activeConfig = useKeyAvatarConfig(resolvedOverride);
  const [degraded, setDegraded] = useState(false);
  const isCompactMobile = typeof window !== "undefined" && window.innerWidth < 768;
  const maxDpr = degraded ? 1 : isCompactMobile ? 1.25 : 1.75;
  const enablePostFx = !degraded && !isCompactMobile;

  return (
    <div
      aria-hidden="true"
      style={
        fullBleed
          ? { width: "100%", height: "100%", touchAction: "none" }
          : {
              width: `${size}px`,
              height: `${size}px`,
              touchAction: "none",
              WebkitMaskImage:
                "radial-gradient(closest-side, black 44%, rgba(0,0,0,0.72) 64%, transparent 90%)",
              maskImage:
                "radial-gradient(closest-side, black 44%, rgba(0,0,0,0.72) 64%, transparent 90%)",
            }
      }
      className={`relative shrink-0 select-none overflow-hidden cursor-grab active:cursor-grabbing ${className}`}
    >
      <Canvas
        frameloop={prefersReducedMotionCached() ? "demand" : "always"}
        dpr={[1, maxDpr]}
        camera={{ position: [0, 0.35, activeConfig.stage.cameraDistance], fov: activeConfig.stage.fov }}
        gl={{ alpha: true, premultipliedAlpha: true, antialias: !degraded, powerPreference: "high-performance" }}
        style={{ width: "100%", height: "100%", display: "block", background: "transparent" }}
        onCreated={({ gl }) => {
          gl.setClearColor(0x000000, 0);
        }}
      >
        <WebGLRecoveryHandler />
        <PerformanceMonitor
          onDecline={() => setDegraded(true)}
          onIncline={() => setDegraded(false)}
        />
        <KeySpiritCoreGroup
          state={state}
          mood={mood}
          voiceLevel={voiceLevel}
          outputLevel={outputLevel}
          audioTelemetryRef={audioTelemetryRef}
          exploded={exploded}
          config={activeConfig}
          selectedSlot={selectedSlot}
          onSelectSlot={onSelectSlot}
          onSelectOrgan={onSelectOrgan}
        />
        <OrbitControls
          enabled={!disableOrbitControls}
          enablePan={false}
          enableZoom={enableZoom}
          enableRotate
          enableDamping
          dampingFactor={0.06}
          minDistance={2.2}
          maxDistance={9.5}
          rotateSpeed={0.85}
          zoomSpeed={0.75}
        />
        {enablePostFx && (
          <EffectComposer>
            <Bloom
              mipmapBlur
              intensity={activeConfig.stage.bloomIntensity}
              luminanceThreshold={activeConfig.stage.bloomThreshold}
              luminanceSmoothing={0.25}
            />
          </EffectComposer>
        )}
      </Canvas>
    </div>
  );
}

