"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";
import { CameraControls, Html, PerformanceMonitor } from "@react-three/drei";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
import { WebGLRecoveryHandler } from "@/components/ui/webgl-resilience";
import {
  ArrowLeft,
  ArrowRight,
  Compass,
  Grid2x2,
  Orbit,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { KeySpiritCoreGroup } from "@/components/ui/key-hologram-3d";
import { useKeyAvatarConfig } from "@/lib/key-avatar/key-avatar-config";
import {
  astrolabeDomainPositions,
  fibonacciSphereOffsets,
  octahedralDomainPositions,
  type Vec3,
} from "@/lib/key-avatar/key-geometry-math";
import {
  KEY_CAPACITY_DOMAINS,
  KEY_DOMAIN_RELATIONS,
  getRelatedDomains,
  type KeyDomainId,
  type KeyDomainNode,
  type KeySubCapacity,
} from "@/lib/navigation/key-capacity-graph";
import { fireSensory } from "@/lib/sensory/sensory-engine";
import { recordModuleLaunch } from "@/lib/telemetry/adaptive-ranking";
import {
  saveUiPreferences,
  useUiPreferences,
} from "@/lib/ui-preferences/ui-presentation-store";

export type ConstellationLayoutMode = "star-sphere" | "astrolabe";

export interface KeyCapacityConstellation3DProps {
  /** Optional close handler when rendered as an in-app overlay from KeyFloatingOrbWidget. */
  onClose?: () => void;
  /** Default 3D spatial layout (defaults to Mode B: 360° Geodesic Star-Sphere). */
  initialLayout?: ConstellationLayoutMode;
}

const DOMAIN_RADIUS = 4.35;
const SUB_BLOOM_RADIUS = 1.48;

/** Glowing curved 3D Bezier conduit with animated bidirectional energy pulse. */
function EnergyConduitArc({
  start,
  end,
  color,
  highlighted,
  dimmed,
  bowOut = 0.55,
  pulseSpeed = 0.42,
}: {
  start: Vec3;
  end: Vec3;
  color: string;
  highlighted: boolean;
  dimmed: boolean;
  bowOut?: number;
  pulseSpeed?: number;
}) {
  const pulseARef = useRef<THREE.Mesh | null>(null);
  const pulseBRef = useRef<THREE.Mesh | null>(null);

  const curve = useMemo(() => {
    const a = new THREE.Vector3(...start);
    const b = new THREE.Vector3(...end);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const normal = mid.lengthSq() > 0.01 ? mid.clone().normalize() : new THREE.Vector3(0, 1, 0);
    mid.addScaledVector(normal, bowOut);
    return new THREE.QuadraticBezierCurve3(a, mid, b);
  }, [start, end, bowOut]);

  const tubeGeo = useMemo(
    () => new THREE.TubeGeometry(curve, 36, highlighted ? 0.022 : 0.011, 8, false),
    [curve, highlighted],
  );

  useFrame((clockState) => {
    const t = clockState.clock.getElapsedTime();
    if (pulseARef.current) {
      const u = (t * (highlighted ? pulseSpeed : pulseSpeed * 0.48)) % 1;
      pulseARef.current.position.copy(curve.getPointAt(u));
    }
    if (pulseBRef.current) {
      const u = 1 - ((t * (highlighted ? pulseSpeed * 0.85 : pulseSpeed * 0.38) + 0.5) % 1);
      pulseBRef.current.position.copy(curve.getPointAt(u));
    }
  });

  const opacity = highlighted ? 0.85 : dimmed ? 0.12 : 0.34;

  return (
    <group>
      <mesh geometry={tubeGeo}>
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={highlighted ? 1.8 : 0.85}
          transparent
          opacity={opacity}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      {highlighted && (
        <>
          <mesh ref={pulseARef}>
            <sphereGeometry args={[0.055, 10, 10]} />
            <meshStandardMaterial color="#fffbeb" emissive={color} emissiveIntensity={2.6} toneMapped={false} />
          </mesh>
          <mesh ref={pulseBRef}>
            <sphereGeometry args={[0.042, 10, 10]} />
            <meshStandardMaterial color="#ecfeff" emissive={color} emissiveIntensity={2.2} toneMapped={false} />
          </mesh>
        </>
      )}
    </group>
  );
}

/** Interactive 3D Domain Star-Cluster + Fibonacci Sub-Capacity Halo. */
function DomainClusterNode({
  domain,
  position,
  subBloomRadius,
  pulseSpeed,
  portalRef,
  isFocused,
  isPartner,
  isDimmed,
  selectedSubId,
  onSelectDomain,
  onSelectSub,
}: {
  domain: KeyDomainNode;
  position: Vec3;
  subBloomRadius: number;
  pulseSpeed: number;
  portalRef: React.RefObject<HTMLElement | null>;
  isFocused: boolean;
  isPartner: boolean;
  isDimmed: boolean;
  selectedSubId: string | null;
  onSelectDomain: (id: KeyDomainId) => void;
  onSelectSub: (sub: KeySubCapacity) => void;
}) {
  const haloRef = useRef<THREE.Mesh | null>(null);
  const scaleRef = useRef(1);
  const groupRef = useRef<THREE.Group | null>(null);

  const subOffsets = useMemo(
    () => fibonacciSphereOffsets(domain.capacities.length, subBloomRadius),
    [domain.capacities.length, subBloomRadius],
  );

  useFrame((clockState, delta) => {
    const dt = Math.min(delta, 0.05);
    const targetScale = isFocused ? 1.28 : isPartner ? 1.05 : isDimmed ? 0.72 : 1.0;
    scaleRef.current += (targetScale - scaleRef.current) * Math.min(1, dt * 6);
    if (groupRef.current) {
      groupRef.current.scale.setScalar(scaleRef.current);
    }
    if (haloRef.current) {
      haloRef.current.rotation.z = clockState.clock.getElapsedTime() * (isFocused ? 0.7 : 0.35);
      haloRef.current.rotation.x = Math.PI / 3;
    }
  });

  return (
    <group position={[position[0], position[1], position[2]]}>
      <group ref={groupRef}>
        {/* Generous invisible raycast hit-sphere for easy mobile tap */}
        <mesh
          onClick={(e) => {
            e.stopPropagation();
            fireSensory("rune");
            onSelectDomain(domain.id);
          }}
        >
          <sphereGeometry args={[0.52, 12, 12]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>

        {/* Glowing Crystal Domain Core */}
        <mesh>
          <octahedronGeometry args={[0.26, 1]} />
          <meshStandardMaterial
            color={domain.glow}
            emissive={domain.color}
            emissiveIntensity={isFocused ? 2.6 : isDimmed ? 0.65 : 1.65}
            transparent
            opacity={isDimmed ? 0.45 : 0.96}
            toneMapped={false}
          />
        </mesh>

        {/* Gyroscopic Domain Halo Ring */}
        <mesh ref={haloRef}>
          <torusGeometry args={[0.42, 0.016, 12, 56]} />
          <meshStandardMaterial
            color={domain.color}
            emissive={domain.color}
            emissiveIntensity={isFocused ? 2.1 : 1.15}
            transparent
            opacity={isDimmed ? 0.25 : 0.88}
            toneMapped={false}
          />
        </mesh>

        {/* Crisp Glass Domain Label (anchored to stable external portal ref for React 19 safety) */}
        <Html portal={portalRef as React.RefObject<HTMLElement>} position={[0, -0.58, 0]} center distanceFactor={11} zIndexRange={[10, 0]}>
          <button
            type="button"
            onClick={() => {
              fireSensory("rune");
              onSelectDomain(domain.id);
            }}
            className={`pointer-events-auto whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-semibold tracking-wide backdrop-blur-xl transition-all ${
              isFocused
                ? "border-white/40 bg-black/80 text-white shadow-lg"
                : isDimmed
                  ? "border-white/10 bg-black/45 text-white/45"
                  : "border-white/20 bg-black/70 text-white/90 hover:border-white/40"
            }`}
            style={{
              boxShadow: isFocused ? `0 0 18px -2px ${domain.color}` : undefined,
            }}
          >
            {domain.label}
          </button>
        </Html>
      </group>

      {/* 3D Fibonacci Spherical Halo of Sub-Capacities (blooms when Domain is focused!) */}
      {isFocused &&
        domain.capacities.map((sub, idx) => {
          const offset = subOffsets[idx];
          const isSelected = selectedSubId === sub.id;
          return (
            <group key={sub.id}>
              <EnergyConduitArc
                start={[0, 0, 0]}
                end={offset}
                color={domain.color}
                highlighted={isSelected || true}
                dimmed={false}
                bowOut={0.18}
                pulseSpeed={pulseSpeed}
              />
              <group position={[offset[0], offset[1], offset[2]]}>
                <mesh
                  onClick={(e) => {
                    e.stopPropagation();
                    fireSensory("confirm");
                    onSelectSub(sub);
                  }}
                >
                  <sphereGeometry args={[0.32, 10, 10]} />
                  <meshBasicMaterial transparent opacity={0} depthWrite={false} />
                </mesh>
                <mesh scale={isSelected ? 1.35 : 1}>
                  <sphereGeometry args={[0.13, 18, 18]} />
                  <meshStandardMaterial
                    color="#fffbeb"
                    emissive={domain.color}
                    emissiveIntensity={isSelected ? 3.1 : 1.95}
                    toneMapped={false}
                  />
                </mesh>
                <Html portal={portalRef as React.RefObject<HTMLElement>} position={[0, -0.32, 0]} center distanceFactor={9.5} zIndexRange={[20, 0]}>
                  <button
                    type="button"
                    onClick={() => {
                      fireSensory("confirm");
                      onSelectSub(sub);
                    }}
                    className={`pointer-events-auto whitespace-nowrap rounded-lg border px-2 py-0.5 text-[10px] font-medium backdrop-blur-xl transition-all ${
                      isSelected
                        ? "border-white/50 bg-[hsl(24_95%_53%/0.92)] text-white shadow-md"
                        : "border-white/20 bg-black/80 text-white/90 hover:border-white/45"
                    }`}
                  >
                    {sub.label}
                  </button>
                </Html>
              </group>
            </group>
          );
        })}
    </group>
  );
}

/** 3D Scene for the 360° Multidirectional Geodesic Star-Sphere. */
function ConstellationScene({
  layoutMode,
  focusedDomainId,
  selectedSubId,
  portalRef,
  degraded,
  onDegradeChange,
  onSelectDomain,
  onSelectSub,
  onResetFocus,
}: {
  layoutMode: ConstellationLayoutMode;
  focusedDomainId: KeyDomainId | null;
  selectedSubId: string | null;
  portalRef: React.RefObject<HTMLElement | null>;
  degraded: boolean;
  onDegradeChange: (d: boolean) => void;
  onSelectDomain: (id: KeyDomainId) => void;
  onSelectSub: (sub: KeySubCapacity) => void;
  onResetFocus: () => void;
}) {
  const avatarConfig = useKeyAvatarConfig();
  const controlsRef = useRef<CameraControls | null>(null);
  const cst = avatarConfig.constellation;
  const domainRadius = cst.domainRadius || DOMAIN_RADIUS;
  const subBloomRadius = cst.subBloomRadius || SUB_BLOOM_RADIUS;

  const positions = useMemo(() => {
    const coords =
      layoutMode === "star-sphere"
        ? octahedralDomainPositions(domainRadius)
        : astrolabeDomainPositions(domainRadius, 0.34);
    const map = new Map<KeyDomainId, Vec3>();
    KEY_CAPACITY_DOMAINS.forEach((d, idx) => map.set(d.id, coords[idx]));
    return map;
  }, [layoutMode, domainRadius]);

  const relatedSet = useMemo(() => {
    if (!focusedDomainId) return new Set<KeyDomainId>();
    return new Set(getRelatedDomains(focusedDomainId).map((r) => r.partner.id));
  }, [focusedDomainId]);

  // Smooth CameraControls fly-to whenever focused domain or layout changes
  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    if (!focusedDomainId) {
      void controls.setLookAt(0, 2.4, 11.2, 0, 0, 0, true);
      return;
    }
    const target = positions.get(focusedDomainId);
    if (!target) return;
    const tVec = new THREE.Vector3(...target);
    const dir = tVec.clone().normalize();
    const camPos = tVec.clone().addScaledVector(dir, 5.4).add(new THREE.Vector3(0, 0.85, 0));
    void controls.setLookAt(camPos.x, camPos.y, camPos.z, tVec.x, tVec.y, tVec.z, true);
  }, [focusedDomainId, positions]);

  return (
    <group>
      <WebGLRecoveryHandler />
      <PerformanceMonitor
        onDecline={() => onDegradeChange(true)}
        onIncline={() => onDegradeChange(false)}
      />
      <CameraControls
        ref={controlsRef}
        makeDefault
        minDistance={3.2}
        maxDistance={18}
        smoothTime={0.45}
      />

      {/* Subtle 360° Geodesic Spherical Wireframe Shell for spatial orientation */}
      {cst.wireframeOpacity > 0 && (
        <mesh>
          <icosahedronGeometry args={[domainRadius, 2]} />
          <meshBasicMaterial
            color="#14e6cc"
            wireframe
            transparent
            opacity={cst.wireframeOpacity}
            depthWrite={false}
          />
        </mesh>
      )}
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[domainRadius, 0.008, 12, 128]} />
        <meshBasicMaterial color="#ff9b30" transparent opacity={0.14} depthWrite={false} />
      </mesh>

      {/* EXACT CENTER (0,0,0): Live Electric Volumetric Lotus of Life KEY Core */}
      <group scale={0.78}>
        <KeySpiritCoreGroup
          state={focusedDomainId ? "thinking" : "listening"}
          mood="amber"
          voiceLevel={0}
          outputLevel={0}
          exploded={Boolean(focusedDomainId)}
          config={avatarConfig}
          syncCamera={false}
          showPedestal={false}
          onSelectOrgan={(organ) => {
            if (organ === "nucleus") {
              onResetFocus();
            } else {
              onSelectDomain(organ);
            }
          }}
        />
      </group>

      {/* Primary Radial Conduits: KEY (0,0,0) -> Every Domain */}
      {KEY_CAPACITY_DOMAINS.map((domain) => {
        const pos = positions.get(domain.id)!;
        const isFocused = focusedDomainId === domain.id;
        return (
          <EnergyConduitArc
            key={`core-${domain.id}`}
            start={[0, 0, 0]}
            end={pos}
            color={domain.color}
            highlighted={isFocused}
            dimmed={Boolean(focusedDomainId) && !isFocused && !relatedSet.has(domain.id)}
            bowOut={0.25}
            pulseSpeed={cst.arcPulseSpeed}
          />
        );
      })}

      {/* Multidirectional Bidirectional Cross-Domain Relationship Arcs */}
      {KEY_DOMAIN_RELATIONS.map((rel) => {
        const a = positions.get(rel.from);
        const b = positions.get(rel.to);
        if (!a || !b) return null;
        const active = focusedDomainId === rel.from || focusedDomainId === rel.to;
        const fromDomain = KEY_CAPACITY_DOMAINS.find((d) => d.id === rel.from);
        return (
          <EnergyConduitArc
            key={`rel-${rel.from}-${rel.to}`}
            start={a}
            end={b}
            color={fromDomain?.color ?? "#14e6cc"}
            highlighted={active}
            dimmed={Boolean(focusedDomainId) && !active}
            bowOut={cst.arcBowOut}
            pulseSpeed={cst.arcPulseSpeed}
          />
        );
      })}

      {/* 6 Equidistant 3D Domain Star-Clusters */}
      {KEY_CAPACITY_DOMAINS.map((domain) => {
        const pos = positions.get(domain.id)!;
        const isFocused = focusedDomainId === domain.id;
        const isPartner = relatedSet.has(domain.id);
        const isDimmed = Boolean(focusedDomainId) && !isFocused && !isPartner;
        return (
          <DomainClusterNode
            key={domain.id}
            domain={domain}
            position={pos}
            subBloomRadius={subBloomRadius}
            pulseSpeed={cst.arcPulseSpeed}
            portalRef={portalRef}
            isFocused={isFocused}
            isPartner={isPartner}
            isDimmed={isDimmed}
            selectedSubId={selectedSubId}
            onSelectDomain={onSelectDomain}
            onSelectSub={onSelectSub}
          />
        );
      })}

      {!degraded && (
        <EffectComposer>
          <Bloom
            mipmapBlur
            intensity={avatarConfig.stage.bloomIntensity}
            luminanceThreshold={avatarConfig.stage.bloomThreshold}
            luminanceSmoothing={0.25}
          />
        </EffectComposer>
      )}
    </group>
  );
}

/**
 * Mode B — Full 360° Multidirectional Geodesic Star-Sphere Capacity Constellation
 * (with 1-tap Astrolabe toggle, Search-to-Fly-To, Glass Inspector & accessible 2D List fallback).
 */
export function KeyCapacityConstellation3D({
  onClose,
  initialLayout,
}: KeyCapacityConstellation3DProps) {
  const router = useRouter();
  const uiPrefs = useUiPreferences();
  const [layoutMode, setLayoutMode] = useState<ConstellationLayoutMode>(() => {
    if (initialLayout) return initialLayout;
    return uiPrefs.navigationMode === "spatial-astrolabe" ? "astrolabe" : "star-sphere";
  });
  const [view2D, setView2D] = useState(() => uiPrefs.navigationMode === "precision-2d");
  const [focusedDomainId, setFocusedDomainId] = useState<KeyDomainId | null>("finance");
  const [selectedSub, setSelectedSub] = useState<KeySubCapacity | null>(
    KEY_CAPACITY_DOMAINS[0].capacities[0],
  );
  const [query, setQuery] = useState("");
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [degraded, setDegraded] = useState(false);
  const portalOverlayRef = useRef<HTMLDivElement | null>(null);

  const focusedDomain = useMemo(
    () => KEY_CAPACITY_DOMAINS.find((d) => d.id === focusedDomainId) ?? null,
    [focusedDomainId],
  );

  const relatedPartners = useMemo(
    () => (focusedDomainId ? getRelatedDomains(focusedDomainId) : []),
    [focusedDomainId],
  );

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const hits: { domain: KeyDomainNode; sub?: KeySubCapacity }[] = [];
    for (const d of KEY_CAPACITY_DOMAINS) {
      if (d.label.toLowerCase().includes(q) || d.subtitle.toLowerCase().includes(q)) {
        hits.push({ domain: d });
      }
      for (const s of d.capacities) {
        if (s.label.toLowerCase().includes(q) || s.shortDesc.toLowerCase().includes(q)) {
          hits.push({ domain: d, sub: s });
        }
      }
    }
    return hits.slice(0, 6);
  }, [query]);

  const handleSelectDomain = useCallback((id: KeyDomainId) => {
    setFocusedDomainId(id);
    const dom = KEY_CAPACITY_DOMAINS.find((d) => d.id === id);
    setSelectedSub(dom?.capacities[0] ?? null);
  }, []);

  const handleLaunch = (id: string, href: string) => {
    fireSensory("confirm");
    recordModuleLaunch(id);
    setLaunchingId(id);
    onClose?.();
    // Use native browser navigation when rendered as a standalone page so the
    // browser progress bar engages immediately during first-load route compiles
    // instead of appearing frozen on a soft router.push().
    if (!onClose && typeof window !== "undefined") {
      window.location.assign(href);
      return;
    }
    router.push(href);
  };

  return (
    <div
      role="dialog"
      aria-label="KEY 360° Capacity Constellation"
      className="fixed inset-0 z-[90] flex flex-col bg-[hsl(20_14%_3%/0.96)] text-[hsl(30_20%_96%)] backdrop-blur-2xl"
    >
      {/* Top HUD Bar: Navigation + Search-to-Fly-To + Mode Switcher */}
      <header className="relative z-30 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[hsl(20_14%_5%/0.88)] px-3 py-2.5 sm:px-5 backdrop-blur-xl">
        <div className="flex items-center gap-2">
          {onClose ? (
            <button
              type="button"
              onClick={() => {
                fireSensory("detent");
                onClose();
              }}
              aria-label="Close Capacity Constellation"
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/[0.12] bg-white/[0.04] text-white hover:bg-white/[0.1]"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            <Link
              href="/key-studio"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.04] px-2.5 py-1.5 text-xs text-white hover:border-[hsl(24_95%_55%/0.45)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Studio</span>
            </Link>
          )}
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-[hsl(24_95%_62%)]" />
            <span className="font-mono text-xs font-semibold tracking-wider text-white">
              KEY 360° CONSTELLATION
            </span>
          </div>
        </div>

        {/* Instant Search-to-Fly-To */}
        <div className="relative flex-1 min-w-[180px] max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-white/40" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Fly to capacity (e.g. Invoicing, CRM)..."
            className="w-full rounded-xl border border-white/[0.1] bg-black/50 pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-[hsl(24_95%_55%/0.5)]"
          />
          {searchResults.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-1.5 z-40 rounded-2xl border border-white/[0.12] bg-[hsl(20_14%_6%/0.98)] p-1.5 shadow-2xl backdrop-blur-2xl">
              {searchResults.map((hit, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    fireSensory("rune");
                    setFocusedDomainId(hit.domain.id);
                    setSelectedSub(hit.sub ?? hit.domain.capacities[0] ?? null);
                    setQuery("");
                    setView2D(false);
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-xs hover:bg-white/[0.08]"
                >
                  <span className="font-medium text-white">
                    {hit.sub ? hit.sub.label : hit.domain.label}
                  </span>
                  <span className="font-mono text-[10px]" style={{ color: hit.domain.color }}>
                    {hit.domain.label.split(" ")[0]}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Layout & 2D Escape Hatch Controls */}
        <div className="flex items-center gap-1.5">
          {!view2D && (
            <button
              type="button"
              onClick={() => {
                fireSensory("tick");
                const next = layoutMode === "star-sphere" ? "astrolabe" : "star-sphere";
                setLayoutMode(next);
                saveUiPreferences({
                  navigationMode: next === "astrolabe" ? "spatial-astrolabe" : "spatial-360",
                });
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-white hover:border-[hsl(24_95%_55%/0.4)]"
            >
              {layoutMode === "star-sphere" ? (
                <>
                  <Orbit className="h-3.5 w-3.5 text-[hsl(173_60%_52%)]" />
                  <span className="hidden sm:inline">360° Sphere</span>
                </>
              ) : (
                <>
                  <Compass className="h-3.5 w-3.5 text-[hsl(24_95%_60%)]" />
                  <span className="hidden sm:inline">Astrolabe</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              fireSensory("detent");
              const next2D = !view2D;
              setView2D(next2D);
              saveUiPreferences({
                navigationMode: next2D
                  ? "precision-2d"
                  : layoutMode === "astrolabe"
                    ? "spatial-astrolabe"
                    : "spatial-360",
              });
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-white hover:border-white/30"
          >
            <Grid2x2 className="h-3.5 w-3.5" />
            <span>{view2D ? "3D View" : "2D List"}</span>
          </button>
          {!view2D && focusedDomainId && (
            <button
              type="button"
              onClick={() => {
                fireSensory("detent");
                setFocusedDomainId(null);
                setSelectedSub(null);
              }}
              aria-label="Zoom out to full 360° sphere"
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/[0.12] bg-white/[0.04] text-white/80 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </header>

      {/* Main Content: 3D Geodesic Star-Sphere + Capacity Inspector OR Accessible 2D List */}
      <div className="relative flex-1 flex flex-col lg:flex-row overflow-hidden">
        {view2D ? (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="mx-auto max-w-5xl grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {KEY_CAPACITY_DOMAINS.map((d) => (
                <div
                  key={d.id}
                  className="rounded-2xl border border-white/[0.1] bg-white/[0.03] p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-white">{d.label}</h2>
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                  </div>
                  <p className="text-xs text-[hsl(30_12%_60%)]">{d.subtitle}</p>
                  <div className="space-y-1.5 pt-1">
                    {d.capacities.map((sub) => (
                      <button
                        key={sub.id}
                        type="button"
                        disabled={launchingId === sub.id}
                        onClick={() => handleLaunch(sub.id, sub.href)}
                        className="flex w-full items-center justify-between rounded-xl border border-white/[0.07] bg-black/30 px-3 py-2 text-left text-xs text-white/90 hover:border-white/25 disabled:opacity-60"
                      >
                        <span>{launchingId === sub.id ? `Opening ${sub.label}…` : sub.label}</span>
                        <ArrowRight className="h-3.5 w-3.5 text-white/40" />
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            {/* 3D Interactive Stage */}
            <div className="relative flex-1 min-h-[55dvh]">
              {/* Stable external DOM portal container for Drei <Html> labels (prevents React 19 removeChild races) */}
              <div
                ref={portalOverlayRef}
                className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
              />
              <Canvas
                dpr={degraded ? 1 : [1, 2]}
                camera={{ position: [0, 2.4, 11.2], fov: 46 }}
                gl={{ alpha: true, antialias: !degraded, powerPreference: "high-performance" }}
              >
                <ConstellationScene
                  layoutMode={layoutMode}
                  focusedDomainId={focusedDomainId}
                  selectedSubId={selectedSub?.id ?? null}
                  portalRef={portalOverlayRef}
                  degraded={degraded}
                  onDegradeChange={setDegraded}
                  onSelectDomain={handleSelectDomain}
                  onSelectSub={(sub) => setSelectedSub(sub)}
                  onResetFocus={() => {
                    setFocusedDomainId(null);
                    setSelectedSub(null);
                  }}
                />
              </Canvas>

              {/* Domain Quick-Jump Pills (bottom-left on desktop, top-left on mobile) */}
              <div className="pointer-events-auto absolute bottom-3 left-3 right-3 lg:right-auto z-20 flex flex-wrap gap-1.5">
                {KEY_CAPACITY_DOMAINS.map((d) => {
                  const active = focusedDomainId === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => {
                        fireSensory("rune");
                        handleSelectDomain(d.id);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium backdrop-blur-xl transition-all ${
                        active
                          ? "border-white/45 bg-black/85 text-white"
                          : "border-white/[0.1] bg-black/55 text-white/70 hover:text-white"
                      }`}
                    >
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: d.color }} />
                      <span>{d.label.split(" ")[0]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right-Hand / Bottom Glass Capacity Inspector */}
            <aside className="relative z-20 w-full lg:w-[360px] border-t lg:border-t-0 lg:border-l border-white/[0.08] bg-[hsl(20_14%_5%/0.95)] p-4 flex flex-col gap-3.5 overflow-y-auto max-h-[38dvh] lg:max-h-none">
              {focusedDomain ? (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p
                        className="font-mono text-[10px] uppercase tracking-[0.2em]"
                        style={{ color: focusedDomain.color }}
                      >
                        {focusedDomain.label}
                      </p>
                      <h2 className="text-lg font-bold text-white mt-0.5">
                        {selectedSub ? selectedSub.label : focusedDomain.label}
                      </h2>
                      <p className="text-xs text-[hsl(30_12%_64%)] mt-1 leading-relaxed">
                        {selectedSub ? selectedSub.shortDesc : focusedDomain.subtitle}
                      </p>
                    </div>
                  </div>

                  {/* Primary Action Buttons */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={launchingId !== null}
                      onClick={() =>
                        handleLaunch(
                          selectedSub?.id ?? focusedDomain.id,
                          selectedSub?.href ?? focusedDomain.href,
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[hsl(24_95%_53%)] to-[hsl(24_95%_45%)] px-3 py-2.5 text-xs font-semibold text-white hover:brightness-110 transition-all shadow-md shadow-orange-500/20 disabled:opacity-60"
                    >
                      <span>{launchingId ? "Opening…" : "Open"}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const prompt = encodeURIComponent(
                          selectedSub?.keyPrompt ?? focusedDomain.keyPrompt,
                        );
                        handleLaunch(`ask-${selectedSub?.id ?? focusedDomain.id}`, `/app/key/chat?prompt=${prompt}`);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.04] px-3 py-2.5 text-xs font-semibold text-white hover:bg-white/[0.08]"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-[hsl(24_95%_62%)]" />
                      <span>Ask KEY</span>
                    </button>
                  </div>

                  {/* Sub-Capacities inside this Domain */}
                  <div className="space-y-1.5">
                    <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[hsl(30_12%_52%)]">
                      Sub-Capacities ({focusedDomain.capacities.length})
                    </p>
                    <div className="grid grid-cols-1 gap-1.5">
                      {focusedDomain.capacities.map((sub) => {
                        const active = selectedSub?.id === sub.id;
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => {
                              fireSensory("tick");
                              setSelectedSub(sub);
                            }}
                            className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition-all ${
                              active
                                ? "border-[hsl(24_95%_55%/0.5)] bg-[hsl(24_95%_55%/0.12)] text-white"
                                : "border-white/[0.07] bg-white/[0.02] text-white/80 hover:border-white/20"
                            }`}
                          >
                            <span className="font-medium">{sub.label}</span>
                            <ArrowRight className="h-3 w-3 opacity-50" />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Multidirectional Cross-Domain Relationships */}
                  {relatedPartners.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-white/[0.08]">
                      <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[hsl(173_60%_52%)]">
                        Linked Domains (360° Bidirectional)
                      </p>
                      <div className="space-y-1.5">
                        {relatedPartners.map(({ partner, label }) => (
                          <button
                            key={partner.id}
                            type="button"
                            onClick={() => {
                              fireSensory("rune");
                              handleSelectDomain(partner.id);
                            }}
                            className="flex w-full items-start gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] p-2 text-left hover:border-white/20"
                          >
                            <span
                              className="mt-1 h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: partner.color }}
                            />
                            <div className="min-w-0">
                              <div className="text-[11px] font-semibold text-white">
                                {partner.label}
                              </div>
                              <div className="text-[10px] text-[hsl(30_12%_58%)] leading-snug">
                                {label}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="my-auto text-center space-y-2 py-6">
                  <Sparkles className="mx-auto h-6 w-6 text-[hsl(24_95%_62%)]" />
                  <h2 className="text-sm font-bold text-white">KEY Core — Full 360° Overview</h2>
                  <p className="text-xs text-[hsl(30_12%_60%)] leading-relaxed">
                    Orbit freely in 360°, pinch to zoom, or tap any of the 6 domain star-clusters to fly in and bloom its sub-capacities.
                  </p>
                </div>
              )}
            </aside>
          </>
        )}
      </div>
    </div>
  );
}
