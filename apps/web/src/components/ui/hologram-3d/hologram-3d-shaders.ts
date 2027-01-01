import * as THREE from "three";
import type {
  KeyAvatarPaletteConfig,
  KeyAvatarSingularityConfig,
} from "@/lib/key-avatar/key-avatar-config";
import { cuboctahedralSpherePositions } from "@/lib/key-avatar/key-geometry-math";
import type { KeyOrganId } from "../key-hologram-3d";

export const UP_AXIS = new THREE.Vector3(0, 1, 0);

export const ORGAN_CYCLE: readonly KeyOrganId[] = [
  "finance",
  "people",
  "temporal",
  "marketing",
  "operations",
  "governance",
];

export const SEED_DOME_MERIDIANS: readonly [number, number, number][] = [
  [0, 0, 0],
  [0, Math.PI / 3, 0],
  [0, (2 * Math.PI) / 3, 0],
  [Math.PI / 2, 0, 0],
  [Math.PI / 3, Math.PI / 6, Math.PI / 4],
  [-Math.PI / 3, Math.PI / 6, -Math.PI / 4],
];

export function writeStrutMatrix(
  dummy: THREE.Object3D,
  a: THREE.Vector3,
  b: THREE.Vector3,
  radius: number,
  mid: THREE.Vector3,
  dir: THREE.Vector3,
  quat: THREE.Quaternion,
) {
  mid.addVectors(a, b).multiplyScalar(0.5);
  dir.subVectors(b, a);
  const len = dir.length();
  if (len < 1e-5) {
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    return;
  }
  dir.divideScalar(len);
  quat.setFromUnitVectors(UP_AXIS, dir);
  dummy.position.copy(mid);
  dummy.quaternion.copy(quat);
  dummy.scale.set(radius, len, radius);
  dummy.updateMatrix();
}

/**
 * Crisp Animated Electromagnetic Spiral Filament Shader:
 * Drives razor-sharp 3D sacred-geometry tubes (Torus/Lotus of Life spirals,
 * 3D Seed of Life interlocking circles, Vector Equilibrium edges) with flowing
 * brand-coloured magnetic current pulses and gentle 5D harmonic wave undulation.
 * Zero cloudy blur — 100% crisp, high-definition 3D linework rotatable in 360°.
 */
export function createSpiralMagneticFilamentMaterial(
  colorA: string,
  colorB: string,
  ivoryColor: string,
  meltAmount: number,
  coronaIntensity: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
      uIvory: { value: new THREE.Color(ivoryColor) },
      uMelt: { value: meltAmount },
      uCorona: { value: coronaIntensity },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uAudio;
      uniform float uMelt;
      varying vec2 vUv;
      varying vec3 vPos;
      void main() {
        vUv = uv;
        float t = uTime * (1.0 + uAudio * 0.9);
        // Gentle harmonic radial breathing along spherical direction (preserves razor-thin tube cross-section!)
        vec3 radialDir = normalize(position + vec3(0.0001));
        float wave = sin(uv.x * 18.8495 - t * 2.6 + position.y * 3.8) * 0.022 * (0.4 + uMelt);
        float wave2 = cos(uv.x * 12.5663 + t * 1.9 + position.x * 3.5) * 0.014 * (0.4 + uMelt);
        vec3 displaced = position + radialDir * (wave + wave2);
        vPos = displaced;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uAudio;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform vec3 uIvory;
      uniform float uCorona;
      varying vec2 vUv;
      varying vec3 vPos;
      void main() {
        float t = uTime * (1.0 + uAudio * 1.1);
        // Crisp travelling electromagnetic current pulses along each sacred-geometry line
        float pulse1 = pow(max(0.0, 0.5 + 0.5 * sin(vUv.x * 18.8495 - t * 3.4 + vPos.y * 3.0)), 6.0);
        float pulse2 = pow(max(0.0, 0.5 + 0.5 * cos(vUv.x * 12.5663 + t * 2.4 - vPos.x * 3.0)), 5.0);
        float blend = clamp(0.5 + 0.5 * sin(vUv.x * 6.28318 + t * 0.8 + vPos.z * 1.8), 0.0, 1.0);
        vec3 base = mix(uColorA, uColorB, blend);
        vec3 col = mix(base, uIvory, clamp(pulse1 * 0.72, 0.0, 0.85)) * (0.68 + pulse1 * 0.95 + pulse2 * 0.45) * (0.65 + uCorona * 0.32);
        float alpha = clamp(0.46 + pulse1 * 0.48 + pulse2 * 0.2, 0.0, 0.96);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Generates a single mathematical 3D Horn-Torus / Lotus-of-Life spiral meridian curve
 * sweeping 360° from pole to pole with golden twist around the central axis.
 */
export function buildTorusLotusSpiralCurve(
  meridianIndex: number,
  totalMeridians: number,
  majorRadius: number,
  twistTurns: number,
): THREE.CatmullRomCurve3 {
  const basePhi = (meridianIndex / totalMeridians) * Math.PI * 2;
  const pts: THREE.Vector3[] = [];
  const segments = 64;
  for (let i = 0; i < segments; i += 1) {
    const theta = (i / segments) * Math.PI * 2;
    const phi = basePhi + theta * twistTurns;
    // Horn-Torus (Lotus of Life): R_major == R_minor => tight sacred vortex through center,
    // widened slightly by innerClearance so the 3D Keyhole Singularity sits cleanly inside!
    const r = majorRadius * (0.64 + 0.48 * Math.cos(theta));
    const y = majorRadius * 0.94 * Math.sin(theta);
    pts.push(new THREE.Vector3(r * Math.cos(phi), y, r * Math.sin(phi)));
  }
  return new THREE.CatmullRomCurve3(pts, true, "centripetal");
}

/**
 * Builds a true 3D sculpted beveled Keyhole ExtrudeGeometry centered at (0,0,0).
 */
export function buildSculptedKeyholeGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const headR = 0.24;
  const headY = 0.21;
  const neckHalfW = 0.095;
  const baseHalfW = 0.185;
  const baseY = -0.44;
  const joinAngle = Math.asin(neckHalfW / headR);
  const startAngle = -Math.PI / 2 + joinAngle;
  const endAngle = (3 * Math.PI) / 2 - joinAngle;

  shape.absarc(0, headY, headR, startAngle, endAngle, false);
  shape.lineTo(-baseHalfW, baseY);
  shape.lineTo(baseHalfW, baseY);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.032,
    bevelSegments: 5,
    curveSegments: 36,
  });
  geom.translate(0, 0, -0.11);
  return geom;
}

/**
 * 12 equidistant cuboctahedral normal directions for a true 3D spherical Seed/Flower of Life.
 */
export const SPHERICAL_SEED_NORMALS: readonly [number, number, number][] = [
  [1, 1, 0],
  [-1, 1, 0],
  [1, -1, 0],
  [-1, -1, 0],
  [1, 0, 1],
  [-1, 0, 1],
  [1, 0, -1],
  [-1, 0, -1],
  [0, 1, 1],
  [0, -1, 1],
  [0, 1, -1],
  [0, -1, -1],
];

export const SEED_PETAL_ANGLES: readonly number[] = [
  0,
  Math.PI / 3,
  (2 * Math.PI) / 3,
  Math.PI,
  (4 * Math.PI) / 3,
  (5 * Math.PI) / 3,
];


/**
 * Custom GLSL 4D/5D Flickering Magnetic Soul Black-Hole Keyhole Event-Horizon Shader.
 * Pure pitch-black gravitational singularity warped into a Keyhole silhouette with
 * continuous flickering, wavy magnetic plasma & 4D/5D dimensional phase-echo silhouettes.
 */
export function createBlackHoleKeyholeMaterial(
  palette: KeyAvatarPaletteConfig,
  sing: KeyAvatarSingularityConfig,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    uniforms: {
      uTime: { value: 0 },
      uPrimary: { value: new THREE.Color(palette.primary) },
      uSecondary: { value: new THREE.Color(palette.secondary) },
      uCore: { value: new THREE.Color(palette.core) },
      uIvory: { value: new THREE.Color(palette.ivory) },
      uMelt: { value: sing.meltAmount },
      uCorona: { value: sing.coronaIntensity },
      uAudio: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform vec3 uCore;
      uniform vec3 uIvory;
      uniform float uMelt;
      uniform float uCorona;
      uniform float uAudio;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 4; i++) {
          v += amp * noise(p);
          p = p * 2.06 + vec2(1.7, 9.2);
          amp *= 0.5;
        }
        return v;
      }

      float smin(float a, float b, float k) {
        float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
        return mix(b, a, h) - k * h * (1.0 - h);
      }

      float sdTrapezoid(vec2 p, float r1, float r2, float he) {
        vec2 k1 = vec2(r2, he);
        vec2 k2 = vec2(r2 - r1, 2.0 * he);
        p.x = abs(p.x);
        vec2 ca = vec2(p.x - min(p.x, (p.y < 0.0) ? r1 : r2), abs(p.y) - he);
        vec2 cb = p - k1 + k2 * clamp(dot(k1 - p, k2) / dot(k2, k2), 0.0, 1.0);
        float s = (cb.x < 0.0 && ca.y < 0.0) ? -1.0 : 1.0;
        return s * sqrt(min(dot(ca, ca), dot(cb, cb)));
      }

      float sdKeyhole(vec2 p) {
        float head = length(p - vec2(0.0, 0.16)) - 0.195;
        float stem = sdTrapezoid(p - vec2(0.0, -0.16), 0.15, 0.08, 0.245);
        return smin(head, stem, 0.042);
      }

      void main() {
        vec2 p = (vUv - 0.5) * 2.25;
        float r = length(p);
        float angle = atan(p.y, p.x);

        // Living 4D/5D flickering magnetic soul turbulence
        float t = uTime * (0.85 + uAudio * 1.15);
        float flicker = 0.88 + 0.12 * sin(t * 7.3) * cos(t * 4.1 + r * 5.0);
        vec2 swirlUv = vec2(
          p.x * cos(r * 2.6 - t * 1.1) - p.y * sin(r * 2.6 - t * 1.1),
          p.x * sin(r * 2.6 - t * 1.1) + p.y * cos(r * 2.6 - t * 1.1)
        );
        float n1 = fbm(swirlUv * 3.8 + vec2(t * 0.45, -t * 0.36));
        float n2 = fbm(p * 6.2 - vec2(sin(t * 0.7) * 0.4, t * 1.05));
        float meltDisp = (n1 - 0.5) * 0.045 * uMelt + (n2 - 0.5) * 0.025 * uMelt;

        float d = sdKeyhole(p) + meltDisp;

        // 4D/5D phase-shifted dimensional echo silhouettes flickering around the keyhole soul
        vec2 echoShiftA = vec2(sin(t * 1.3) * 0.032, cos(t * 1.7) * 0.026);
        vec2 echoShiftB = vec2(-cos(t * 1.1) * 0.038, sin(t * 1.9) * 0.024);
        float dEchoA = sdKeyhole((p - echoShiftA) * 0.91) + meltDisp * 1.35;
        float dEchoB = sdKeyhole((p - echoShiftB) * 0.83) - meltDisp * 1.1;
        float echoRimA = exp(-abs(dEchoA) * 32.0) * (0.45 + 0.55 * sin(t * 3.4 + angle * 2.0));
        float echoRimB = exp(-abs(dEchoB) * 26.0) * (0.35 + 0.45 * cos(t * 2.7 - angle * 3.0));

        // Hardened pure pitch-black gravitational singularity inside the keyhole
        float insideMask = 1.0 - smoothstep(-0.011, 0.008, d);

        // Razor-sharp incandescent white-gold photon ring tightly hugging the keyhole rim
        float photonRing = exp(-abs(d) * 48.0) * (1.4 + n2 * 0.65) * flicker;

        // Wavy magnetic ferrofluid plasma wisps & supernova accretion corona
        float outerD = max(0.0, d);
        float magWaves = pow(max(0.0, 0.5 + 0.5 * sin(angle * 5.0 - t * 2.6 + n1 * 6.5)), 2.8);
        float corona = exp(-outerD * 7.8) * (0.45 + 0.75 * n1) * flicker;
        float plasmaTendrils = magWaves * exp(-outerD * 4.6) * 0.52;

        // Soul color gradient: incandescent white-gold rim -> molten solar amber -> electric cyan magnetic currents
        vec3 rimCol = mix(uPrimary, uIvory, clamp(photonRing * 0.92, 0.0, 1.0));
        vec3 coronaCol = mix(uSecondary, uPrimary, clamp(exp(-outerD * 3.8) + n2 * 0.35, 0.0, 1.0));
        vec3 echoCol = mix(uSecondary, uCore, 0.45);
        vec3 light = (
          rimCol * photonRing * 1.9 +
          coronaCol * (corona + plasmaTendrils) * 1.05 +
          echoCol * (echoRimA * 0.52 + echoRimB * 0.38)
        ) * uCorona;

        // Clean radial fade inside the central sanctum sphere
        float edgeFade = 1.0 - smoothstep(0.68, 1.02, r);
        light *= edgeFade;

        // Pure pitch-black opaque event horizon inside the keyhole
        vec3 finalCol = mix(light, vec3(0.0, 0.0, 0.0), insideMask);
        float glowAlpha = clamp(length(light) * 0.8, 0.0, 0.96);
        float finalAlpha = max(insideMask, glowAlpha) * edgeFade;

        if (finalAlpha < 0.004) discard;
        gl_FragColor = vec4(finalCol, finalAlpha);
      }
    `,
  });
}

/**
 * Single-Pass Analytical Ray-Sphere Intersection GLSL Shader for the 13-Sphere Crystal Dome
 * (1 central sanctum sphere + 12 equidistant 3D Cuboctahedral spheres).
 *
 * Eliminates WebGL triangle depth-sorting pops & disappearing/reappearing overlapping lines
 * completely: every ray-sphere hit and vesica-piscis rim is solved analytically in ONE pass!
 */
export function createAnalyticalCrystalDomeMaterial(
  palette: KeyAvatarPaletteConfig,
  tintOpacity: number,
): THREE.ShaderMaterial {
  const dirs = cuboctahedralSpherePositions(1.0).map(([x, y, z]) => new THREE.Vector3(x, y, z));
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPrimary: { value: new THREE.Color(palette.primary) },
      uSecondary: { value: new THREE.Color(palette.secondary) },
      uIvory: { value: new THREE.Color(palette.ivory) },
      uOpacity: { value: tintOpacity },
      uCentralR: { value: 1.02 },
      uSubR: { value: 0.96 },
      uOffset: { value: 0.92 },
      uDirs: { value: dirs },
    },
    vertexShader: `
      varying vec3 vLocalPos;
      varying vec3 vLocalCam;
      void main() {
        vLocalPos = position;
        vLocalCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform vec3 uIvory;
      uniform float uOpacity;
      uniform float uCentralR;
      uniform float uSubR;
      uniform float uOffset;
      uniform vec3 uDirs[12];
      varying vec3 vLocalPos;
      varying vec3 vLocalCam;

      // Closed-form analytical ray-sphere intersection: returns vec2(tNear, tFar), or (-1,-1) if miss
      vec2 intersectSphere(vec3 ro, vec3 rd, vec3 center, float radius) {
        vec3 oc = ro - center;
        float b = dot(oc, rd);
        float c = dot(oc, oc) - radius * radius;
        float h = b * b - c;
        if (h < 0.0) return vec2(-1.0);
        h = sqrt(h);
        return vec2(-b - h, -b + h);
      }

      // Accumulates crisp unbroken optical-crystal Fresnel rim for one analytical sphere
      vec4 evalSphereGlass(vec3 ro, vec3 rd, vec3 center, float radius, float weight, float isCenter) {
        vec2 hit = intersectSphere(ro, rd, center, radius);
        if (hit.y <= 0.0) return vec4(0.0);

        float t = hit.x > 0.0 ? hit.x : hit.y;
        vec3 p = ro + rd * t;
        vec3 n = normalize(p - center);
        float ndv = abs(dot(n, -rd));

        // Ultra-crisp continuous optical glass silhouette (zero polygon seams, zero disappearing lines!)
        float sharpRim = pow(1.0 - ndv, isCenter > 0.5 ? 5.6 : 6.4);
        float glassBody = pow(1.0 - ndv, 2.2) * 0.085;

        // Subtle cyan/gold optical chromatic dispersion along the crystal edge
        float wave = 0.5 + 0.5 * sin(p.y * 2.4 - uTime * 0.65 + atan(p.z, p.x) * 2.0);
        vec3 tint = mix(uPrimary, uSecondary, wave * 0.36);
        vec3 col = mix(tint, uIvory, clamp(sharpRim * 0.82, 0.0, 1.0));
        float intensity = (sharpRim * 0.95 + glassBody) * weight;
        return vec4(col * intensity, intensity);
      }

      void main() {
        vec3 ro = vLocalCam;
        vec3 rd = normalize(vLocalPos - vLocalCam);

        vec3 accCol = vec3(0.0);
        float accAlpha = 0.0;
        float hitCount = 0.0;

        // 1. Central sanctum sphere framing the Black-Hole Keyhole
        vec4 cHit = evalSphereGlass(ro, rd, vec3(0.0), uCentralR, 1.15, 1.0);
        accCol += cHit.rgb;
        accAlpha += cHit.a;
        if (cHit.a > 0.02) hitCount += 1.0;

        // 2. All 12 equidistant 3D Cuboctahedral intersecting crystal spheres evaluated in ONE pass
        for (int i = 0; i < 12; i++) {
          vec3 center = uDirs[i] * uOffset;
          vec4 sHit = evalSphereGlass(ro, rd, center, uSubR, 0.42, 0.0);
          accCol += sHit.rgb;
          accAlpha += sHit.a;
          if (sHit.a > 0.14) hitCount += 1.0;
        }

        // Subtle vesica-piscis luminosity boost where multiple crystal rims intersect cleanly
        float vesicaBoost = 1.0 + clamp((hitCount - 1.0) * 0.09, 0.0, 0.32);
        vec3 finalCol = accCol * vesicaBoost * (0.65 + uOpacity * 0.7);
        float finalAlpha = clamp(accAlpha * (0.58 + uOpacity * 0.65), 0.0, 0.88);

        if (finalAlpha < 0.004) discard;
        gl_FragColor = vec4(finalCol, finalAlpha);
      }
    `,
  });
}


export function createElectricLotusMaterial(
  colorHex: string,
  rimHex: string,
  baseOpacity: number,
  speed: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
      uRimColor: { value: new THREE.Color(rimHex) },
      uOpacity: { value: baseOpacity },
      uSpeed: { value: speed },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uSpeed;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        // Subtle electromagnetic breathing ripple along the lotus field
        float wave = sin(position.y * 6.0 - uTime * (2.6 + uSpeed * 4.0) + position.x * 4.0) * 0.012;
        vec3 displaced = position + normal * wave;
        vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        vWorldPos = displaced;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform vec3 uRimColor;
      uniform float uOpacity;
      uniform float uSpeed;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        float ndv = abs(dot(normalize(vNormal), normalize(vViewDir)));
        float fresnel = pow(1.0 - ndv, 3.6);
        // Travelling electromagnetic plasma currents & harmonic interference shimmer
        float t = uTime * (1.8 + abs(uSpeed) * 6.0);
        float surgeA = sin(vWorldPos.y * 7.5 - t * 2.1 + atan(vWorldPos.z, vWorldPos.x) * 3.0);
        float surgeB = cos(vWorldPos.x * 6.0 + vWorldPos.z * 6.0 + t * 1.6);
        float current = pow(clamp(0.5 + 0.5 * (surgeA * 0.65 + surgeB * 0.35), 0.0, 1.0), 3.0);
        // Very transparent glass core, surging neon-electric filaments at edges & wave crests
        vec3 col = mix(uColor, uRimColor, clamp(fresnel * 0.7 + current * 0.6, 0.0, 1.0));
        float alpha = clamp((fresnel * 0.68 + current * 0.32 * (0.25 + fresnel)) * uOpacity, 0.0, 0.68);
        gl_FragColor = vec4(col * (1.05 + current * 0.85), alpha);
      }
    `,
  });
}

export function createElectricFilamentMaterial(
  colorHex: string,
  accentHex: string,
  baseOpacity: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
      uAccent: { value: new THREE.Color(accentHex) },
      uOpacity: { value: baseOpacity },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vPos;
      void main() {
        vUv = uv;
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform vec3 uAccent;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vPos;
      void main() {
        // Surging bi-directional electric pulses travelling continuously around each Lotus torus ring
        float p1 = pow(0.5 + 0.5 * sin(vUv.x * 12.56637 - uTime * 3.8 + vPos.y * 2.2), 5.0);
        float p2 = pow(0.5 + 0.5 * sin(vUv.x * 6.28318 + uTime * 2.4 - vPos.x * 1.8), 4.0);
        float surge = clamp(p1 * 0.75 + p2 * 0.5, 0.0, 1.0);
        vec3 col = mix(uColor, uAccent, surge);
        float alpha = clamp(uOpacity * (0.32 + surge * 0.95), 0.0, 0.92);
        gl_FragColor = vec4(col * (1.1 + surge * 1.45), alpha);
      }
    `,
  });
}
