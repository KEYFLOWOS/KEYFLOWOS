import * as THREE from "three";
import type {
  KeyAvatarPaletteConfig,
  KeyAvatarSingularityConfig,
} from "@/lib/key-avatar/key-avatar-config";
import { PHI } from "@/lib/key-avatar/key-geometry-math";

/**
 * Single merged BufferGeometry for a 3D Buckminsterfullerene (Truncated Icosahedron:
 * 12 pentagons + 20 hexagons, 60 vertices, 90 great-circle curved struts).
 */
export function buildFullereneLiquidGlassDomeGeometry(radius: number): THREE.BufferGeometry {
  const icoVerts: THREE.Vector3[] = [];
  const raw: [number, number, number][] = [
    [0, 1, PHI], [0, -1, PHI], [0, 1, -PHI], [0, -1, -PHI],
    [1, PHI, 0], [-1, PHI, 0], [1, -PHI, 0], [-1, -PHI, 0],
    [PHI, 0, 1], [-PHI, 0, 1], [PHI, 0, -1], [-PHI, 0, -1],
  ];
  for (const [x, y, z] of raw) {
    icoVerts.push(new THREE.Vector3(x, y, z).normalize());
  }

  const c60Verts: THREE.Vector3[] = [];
  for (let i = 0; i < icoVerts.length; i += 1) {
    for (let j = 0; j < icoVerts.length; j += 1) {
      if (i === j) continue;
      if (icoVerts[i].distanceTo(icoVerts[j]) < 1.15) {
        const p = icoVerts[i]
          .clone()
          .multiplyScalar(2 / 3)
          .addScaledVector(icoVerts[j], 1 / 3)
          .normalize()
          .multiplyScalar(radius);
        c60Verts.push(p);
      }
    }
  }

  const edges: [THREE.Vector3, THREE.Vector3][] = [];
  const maxEdgeLen = radius * 0.44;
  for (let i = 0; i < c60Verts.length; i += 1) {
    for (let j = i + 1; j < c60Verts.length; j += 1) {
      if (c60Verts[i].distanceTo(c60Verts[j]) < maxEdgeLen) {
        edges.push([c60Verts[i], c60Verts[j]]);
      }
    }
  }

  const tubularSegs = 8;
  const radialSegs = 8;
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  const P = new THREE.Vector3();
  const T = new THREE.Vector3();
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();
  const nextP = new THREE.Vector3();
  const vNorm = new THREE.Vector3();
  const vPos = new THREE.Vector3();

  let vertexOffset = 0;
  const stride = radialSegs + 1;

  for (const [a, b] of edges) {
    for (let i = 0; i <= tubularSegs; i += 1) {
      const u = i / tubularSegs;
      P.lerpVectors(a, b, u).normalize().multiplyScalar(radius);
      const uNext = Math.min(1, u + 0.02);
      const uPrev = Math.max(0, u - 0.02);
      nextP.lerpVectors(a, b, uNext).normalize().multiplyScalar(radius);
      T.lerpVectors(a, b, uPrev).normalize().multiplyScalar(radius);
      T.subVectors(nextP, T).normalize();

      N.copy(P).normalize();
      B.crossVectors(T, N).normalize();
      N.crossVectors(B, T).normalize();

      const endFlare = Math.pow(Math.abs(u * 2 - 1), 2.4);
      const rTube = 0.023 + 0.024 * endFlare;

      for (let j = 0; j <= radialSegs; j += 1) {
        const angle = (j / radialSegs) * Math.PI * 2;
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        vNorm.set(
          cosA * N.x + sinA * B.x,
          cosA * N.y + sinA * B.y,
          cosA * N.z + sinA * B.z,
        ).normalize();
        vPos.copy(P).addScaledVector(vNorm, rTube);
        positions.push(vPos.x, vPos.y, vPos.z);
        normals.push(vNorm.x, vNorm.y, vNorm.z);
      }
    }

    for (let i = 0; i < tubularSegs; i += 1) {
      for (let j = 0; j < radialSegs; j += 1) {
        const i0 = vertexOffset + i * stride + j;
        const i1 = vertexOffset + (i + 1) * stride + j;
        const i2 = vertexOffset + (i + 1) * stride + (j + 1);
        const i3 = vertexOffset + i * stride + (j + 1);
        indices.push(i0, i1, i3);
        indices.push(i1, i2, i3);
      }
    }

    vertexOffset += (tubularSegs + 1) * stride;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geom.setIndex(indices);
  return geom;
}

/**
 * 3D Volumetric Undulating 5D Dimensional-Wave Shell Shader.
 */
export function create3DDimensionalWaveShellMaterial(
  palette: KeyAvatarPaletteConfig,
  sing: KeyAvatarSingularityConfig,
  layerPhase: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uPrimary: { value: new THREE.Color(palette.primary) },
      uSecondary: { value: new THREE.Color(palette.secondary) },
      uCore: { value: new THREE.Color(palette.core) },
      uIvory: { value: new THREE.Color(palette.ivory) },
      uMelt: { value: sing.meltAmount },
      uCorona: { value: sing.coronaIntensity },
      uPhase: { value: layerPhase },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uAudio;
      uniform float uMelt;
      uniform float uPhase;
      varying vec3 vLocalPos;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float t = uTime * (1.0 + uAudio * 1.1);
        vec3 d = normalize(position + vec3(0.0001));
        float az = atan(d.z, d.x);
        float el = asin(clamp(d.y, -1.0, 1.0));
        float w1 = sin(az * 6.0 + el * 4.0 + t * 2.1 + uPhase) * 0.042 * (0.55 + uMelt);
        float w2 = cos(az * 10.0 - el * 6.0 - t * 2.8 - uPhase) * 0.024 * (0.55 + uMelt);
        vec3 displaced = position + d * (w1 + w2);
        vLocalPos = displaced;
        vec4 mv = modelViewMatrix * vec4(displaced, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uAudio;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform vec3 uCore;
      uniform vec3 uIvory;
      uniform float uCorona;
      uniform float uPhase;
      varying vec3 vLocalPos;
      varying vec3 vNormal;
      varying vec3 vViewDir;

      void main() {
        vec3 d = normalize(vLocalPos + vec3(0.0001));
        float az = atan(d.z, d.x);
        float el = asin(clamp(d.y, -1.0, 1.0));
        float t = uTime * (1.0 + uAudio * 1.2);

        float ndv = clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
        float frontClear = smoothstep(0.24, 0.62, 1.0 - ndv);
        float limb = pow(1.0 - ndv, 1.8) * frontClear;
        if (limb < 0.004) discard;

        float rippleA = pow(max(0.0, 0.5 + 0.5 * cos(el * 9.0 + sin(az * 6.0 + t * 2.0 + uPhase) * 1.9 - t * 3.0)), 12.0);
        float rippleB = pow(max(0.0, 0.5 + 0.5 * cos(az * 8.0 - cos(el * 6.0 - t * 1.7) * 1.7 + t * 2.4 + uPhase)), 11.0);
        float flicker = 0.9 + 0.1 * sin(t * 6.0 + az * 3.0 + uPhase);

        vec3 colA = mix(uIvory, uCore, clamp(0.45 + 0.45 * sin(el * 3.0 + t), 0.0, 1.0));
        vec3 colB = mix(uPrimary, uSecondary, clamp(0.5 + 0.5 * sin(az * 2.0 + el * 2.0 + t * 0.9 + uPhase), 0.0, 1.0));
        vec3 col = (colA * rippleA * 1.95 + colB * rippleB * 1.75) * limb * 1.65 * flicker * uCorona;
        float alpha = clamp((rippleA * 0.72 + rippleB * 0.62) * limb * 1.25, 0.0, 0.92);
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * 4D Tesseract hyper-folding diamond-crystal fullerene cage shader.
 */
export function createTesseractCrystalCageMaterial(
  palette: KeyAvatarPaletteConfig,
  phaseOffset: number,
  opacityMult: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uPhase: { value: phaseOffset },
      uOpacity: { value: opacityMult },
      uIvory: { value: new THREE.Color(palette.ivory) },
      uDome: { value: new THREE.Color(palette.dome) },
      uPrimary: { value: new THREE.Color(palette.primary) },
      uSecondary: { value: new THREE.Color(palette.secondary) },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uAudio;
      uniform float uPhase;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying float vWDepth;

      void main() {
        float t = uTime * (0.52 + uAudio * 0.45);
        vec3 p = position;
        float w = sin(length(p.xy) * 1.4 - t * 0.9 + uPhase) * 0.45;

        float axw = sin(t * 0.72 + uPhase) * 0.52;
        float cx = cos(axw), sx = sin(axw);
        float x1 = p.x * cx - w * sx;
        float w1 = p.x * sx + w * cx;

        float ayw = cos(t * 0.56 - uPhase) * 0.46;
        float cy = cos(ayw), sy = sin(ayw);
        float y2 = p.y * cy - w1 * sy;
        float w2 = p.y * sy + w1 * cy;

        float proj = 3.6 / (3.6 - clamp(w2, -1.2, 1.2));
        vec3 folded = vec3(x1, y2, p.z) * proj;
        vWDepth = clamp(0.5 + w2 * 0.45, 0.0, 1.0);

        vec4 mv = modelViewMatrix * vec4(folded, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uIvory;
      uniform vec3 uDome;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform float uOpacity;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying float vWDepth;

      void main() {
        vec3 n = normalize(vNormal);
        vec3 v = normalize(vViewDir);
        float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);

        float fresnel = pow(1.0 - ndv, 4.4);
        float razorPolish = pow(1.0 - ndv, 12.0);
        vec3 prism = mix(uSecondary, uPrimary, vWDepth);
        vec3 col = mix(uDome, uIvory, clamp(fresnel * 0.65 + razorPolish, 0.0, 1.0)) * (fresnel * 0.58 + razorPolish * 1.15)
          + prism * fresnel * 0.42;

        float alpha = clamp((0.012 + fresnel * 0.24 + razorPolish * 0.34) * uOpacity, 0.0, 0.44);
        if (alpha < 0.003) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Omnidirectional 3D curved-sphere Eye Iris & recessed parallax Keyhole Pupil shader.
 */
export function createOmniscientEyeIrisMaterial(
  palette: KeyAvatarPaletteConfig,
  sing: KeyAvatarSingularityConfig,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    side: THREE.FrontSide,
    uniforms: {
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uBlink: { value: 0 },
      uDilation: { value: 1.0 },
      uGaze: { value: new THREE.Vector2(0, 0) },
      uPrimary: { value: new THREE.Color(palette.primary) },
      uSecondary: { value: new THREE.Color(palette.secondary) },
      uCore: { value: new THREE.Color(palette.core) },
      uIvory: { value: new THREE.Color(palette.ivory) },
      uCorona: { value: sing.coronaIntensity },
    },
    vertexShader: `
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uAudio;
      uniform float uBlink;
      uniform float uDilation;
      uniform vec2 uGaze;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform vec3 uCore;
      uniform vec3 uIvory;
      uniform float uCorona;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;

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
        vec2 q = p / uDilation;
        float head = length(q - vec2(0.0, 0.13)) - 0.165;
        float stem = sdTrapezoid(q - vec2(0.0, -0.145), 0.12, 0.065, 0.21);
        return smin(head, stem, 0.032) * uDilation;
      }

      void main() {
        vec3 n = normalize(vViewNormal);
        vec3 v = normalize(vViewDir);
        float ndv = clamp(dot(n, v), 0.0, 1.0);
        float t = uTime * (1.0 + uAudio * 1.15);

        vec3 refr = refract(-v, n, 0.74);
        vec2 irisUv = (n.xy - uGaze * 0.42) * 1.08 + refr.xy * 0.14;
        vec2 pupilUv = (n.xy - uGaze * 0.48) * 1.08 + refr.xy * 0.28;

        float rIris = length(irisUv);
        float angle = atan(irisUv.y, irisUv.x);

        float openHeight = mix(0.76, 0.012, clamp(uBlink, 0.0, 1.0));
        float arch = max(0.0, openHeight * (1.0 - clamp(n.x * n.x * 1.08, 0.0, 1.0)));
        float lidDist = abs(n.y) - arch;
        float insideEye = 1.0 - smoothstep(-0.018, 0.018, lidDist);
        float lidRim = exp(-abs(lidDist) * 46.0) * smoothstep(0.99, 0.65, abs(n.x));

        float dKey = sdKeyhole(pupilUv);
        float inPupil = 1.0 - smoothstep(-0.008, 0.008, dKey);
        float pupilRim = exp(-abs(dKey) * 82.0) * 1.35;

        float irisMask = smoothstep(0.0, 0.032, dKey) * (1.0 - smoothstep(0.68, 0.84, rIris));
        float f1 = pow(max(0.0, 0.5 + 0.5 * sin(angle * 36.0 + sin(rIris * 16.0 - t * 2.2) * 1.5)), 2.2);
        float f2 = pow(max(0.0, 0.5 + 0.5 * cos(angle * 60.0 - rIris * 22.0 + t * 1.6)), 3.0);
        float collarette = exp(-pow((rIris - 0.36) * 11.0, 2.0));
        float limbalRing = exp(-pow((rIris - 0.74) * 15.0, 2.0));

        float sphereShade = 0.42 + 0.58 * pow(ndv, 0.65);

        vec3 irisCol = mix(uPrimary, uCore, clamp(collarette * 0.8 + f1 * 0.35, 0.0, 1.0));
        irisCol = mix(irisCol, uSecondary, smoothstep(0.32, 0.7, rIris));
        irisCol *= (0.42 + f1 * 0.88 + f2 * 0.55 + collarette * 0.68) * sphereShade;
        irisCol += uIvory * pupilRim * 1.2 + uSecondary * limbalRing * 0.8;

        float corneaFresnel = pow(1.0 - ndv, 4.4);
        vec3 corneaRim = mix(uSecondary, uIvory, 0.65) * corneaFresnel * 0.75;

        vec3 eyeInterior = mix(irisCol * irisMask, vec3(0.0), inPupil);
        vec3 lidGlow = mix(uPrimary, uIvory, 0.62) * lidRim * (0.95 + uBlink * 0.85);
        vec3 closedLid = vec3(0.008, 0.008, 0.012) + corneaRim * 0.45;

        vec3 finalCol = mix(closedLid, eyeInterior, insideEye) + lidGlow + corneaRim;
        finalCol *= (0.8 + uCorona * 0.2);

        float edgeAlpha = smoothstep(0.0, 0.12, ndv);
        gl_FragColor = vec4(finalCol, clamp(edgeAlpha, 0.0, 1.0));
      }
    `,
  });
}
