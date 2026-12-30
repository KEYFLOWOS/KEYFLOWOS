import * as THREE from "three";

/**
 * Pure procedural Three.js geometry & GLSL shader factories for the sculpted/revolved
 * Keyhole Singularity cores, toroidal magnetic streams, and refractive Glass-Aurora shell.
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
 * Vertically-revolved LatheGeometry for a smooth 360° rounded keyhole silhouette.
 */
export function buildRevolvedKeyholeGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  const headY = 0.21;
  const headR = 0.235;
  const neckR = 0.086;
  const baseR = 0.19;
  const baseY = -0.44;

  // 1. Bottom center -> smoothly rounded base bevel
  pts.push(new THREE.Vector2(0.0, baseY));
  pts.push(new THREE.Vector2(baseR * 0.78, baseY));
  pts.push(new THREE.Vector2(baseR * 0.94, baseY + 0.012));
  pts.push(new THREE.Vector2(baseR, baseY + 0.036));
  pts.push(new THREE.Vector2(baseR * 0.985, baseY + 0.07));

  // 2. Smoothly tapered conical stem up toward the spherical head
  const neckY = headY - Math.sqrt(headR * headR - neckR * neckR);
  const stemSteps = 10;
  for (let i = 1; i <= stemSteps; i += 1) {
    const f = i / stemSteps;
    const y = baseY + 0.07 + (neckY - 0.035 - (baseY + 0.07)) * f;
    const r = baseR * 0.985 + (neckR * 1.06 - baseR * 0.985) * f;
    pts.push(new THREE.Vector2(r, y));
  }

  // 3. Smooth organic neck fillet into the upper sphere
  pts.push(new THREE.Vector2(neckR, neckY - 0.01));
  pts.push(new THREE.Vector2(neckR * 1.03, neckY + 0.012));

  // 4. Spherical upper keyhole head sweeping smoothly over the north pole
  const startTheta = Math.asin(Math.max(-1, Math.min(1, (neckY + 0.018 - headY) / headR)));
  const headSteps = 28;
  for (let i = 0; i <= headSteps; i += 1) {
    const theta = startTheta + (Math.PI / 2 - startTheta) * (i / headSteps);
    const r = Math.max(0, Math.cos(theta) * headR);
    const y = headY + Math.sin(theta) * headR;
    pts.push(new THREE.Vector2(r, y));
  }

  const geom = new THREE.LatheGeometry(pts, 64);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Sculptural tapered 3D toroidal magnetic dipole stream plunging into (0, 0, 0).
 */
export function buildInfallingToroidalStreamGeometry(
  streamIndex: number,
  totalStreams: number,
  archRadius: number,
  twistRad: number,
): THREE.BufferGeometry {
  const basePhi = (streamIndex / totalStreams) * Math.PI * 2;
  const tubularSegs = 84;
  const radialSegs = 10;

  const spine: THREE.Vector3[] = [];
  for (let i = 0; i <= tubularSegs; i += 1) {
    const u = i / tubularSegs;
    const theta = (u - 0.5) * Math.PI;
    const cosT = Math.cos(theta);
    const rRadial = archRadius * cosT * cosT;
    const y = archRadius * 0.92 * Math.sin(theta) * (0.42 + 0.58 * cosT);
    const phi = basePhi + (u - 0.5) * twistRad;
    spine.push(new THREE.Vector3(rRadial * Math.cos(phi), y, rRadial * Math.sin(phi)));
  }

  const curve = new THREE.CatmullRomCurve3(spine, false, "centripetal");
  const frames = curve.computeFrenetFrames(tubularSegs, false);

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const P = new THREE.Vector3();
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();
  const vPos = new THREE.Vector3();
  const vNorm = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i += 1) {
    const u = i / tubularSegs;
    curve.getPointAt(u, P);
    N.copy(frames.normals[i]);
    B.copy(frames.binormals[i]);

    const archFactor = Math.sin(u * Math.PI);
    const radius = 0.005 + 0.033 * Math.pow(archFactor, 0.85);

    for (let j = 0; j <= radialSegs; j += 1) {
      const v = j / radialSegs;
      const angle = v * Math.PI * 2;
      const sinA = Math.sin(angle);
      const cosA = -Math.cos(angle);

      vNorm.set(
        cosA * N.x + sinA * B.x,
        cosA * N.y + sinA * B.y,
        cosA * N.z + sinA * B.z,
      ).normalize();

      vPos.copy(P).addScaledVector(vNorm, radius);
      positions.push(vPos.x, vPos.y, vPos.z);
      normals.push(vNorm.x, vNorm.y, vNorm.z);
      uvs.push(u, v);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i += 1) {
    for (let j = 0; j < radialSegs; j += 1) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geom.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  return geom;
}

/**
 * Solid sculptural toroidal magnetic stream shader absorbing cleanly into the keyhole core.
 */
export function createInfallingMagneticStreamMaterial(
  colorA: string,
  colorB: string,
  ivoryColor: string,
  coronaIntensity: number,
  phaseOffset: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    uniforms: {
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uIntegrity: { value: 0.85 },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
      uIvory: { value: new THREE.Color(ivoryColor) },
      uCorona: { value: coronaIntensity },
      uPhase: { value: phaseOffset },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uAudio;
      uniform float uIntegrity;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform vec3 uIvory;
      uniform float uCorona;
      uniform float uPhase;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;

      void main() {
        float t = uTime * (1.0 + uAudio * 1.15 + uIntegrity * 0.25);
        float ndv = clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);

        float fresnel = pow(1.0 - ndv, 2.2);
        float coreShade = 0.45 + 0.55 * ndv;

        float distFromSink = sin(vUv.x * 3.14159265);
        float horizonFlare = exp(-pow((distFromSink - 0.22) * 7.0, 2.0)) * 1.15;
        float absorbMask = smoothstep(0.03, 0.20, distFromSink);

        float flowA = pow(max(0.0, 0.5 + 0.5 * sin(vUv.x * 18.8495 - t * 3.4 + uPhase)), 5.0);
        float flowB = pow(max(0.0, 0.5 + 0.5 * sin(vUv.x * 12.5663 - t * 2.2 - uPhase)), 3.0);

        vec3 baseCol = mix(uColorA, uColorB, clamp(0.5 + 0.5 * sin(vUv.x * 6.28318 + t * 0.65 + uPhase), 0.0, 1.0));
        vec3 lit = baseCol * (coreShade * 0.72 + fresnel * 1.15 + flowB * 0.45)
          + mix(baseCol, uIvory, 0.75) * (flowA * 1.15 + horizonFlare * 0.95);

        vec3 finalCol = lit * absorbMask * (0.68 + uCorona * 0.24);
        float alpha = clamp(absorbMask * (0.86 + fresnel * 0.14), 0.0, 0.98);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(finalCol, alpha);
      }
    `,
  });
}

/**
 * Refractive-glass Aurora Borealis holo-glow shell shader with 6-fold Seed-of-Life standing waves.
 */
export function createGlassAuroraFieldMaterial(
  primaryColor: string,
  secondaryColor: string,
  coreColor: string,
  ivoryColor: string,
  coronaIntensity: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    uniforms: {
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uIntegrity: { value: 0.85 },
      uPrimary: { value: new THREE.Color(primaryColor) },
      uSecondary: { value: new THREE.Color(secondaryColor) },
      uCore: { value: new THREE.Color(coreColor) },
      uIvory: { value: new THREE.Color(ivoryColor) },
      uCorona: { value: coronaIntensity },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uAudio;
      varying vec3 vLocalPos;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float t = uTime * (0.9 + uAudio * 0.8);
        vec3 d = normalize(position + vec3(0.0001));
        float az = atan(d.z, d.x);
        float el = asin(clamp(d.y, -1.0, 1.0));
        float geoBreath = sin(az * 6.0 - t * 1.618) * cos(el * 6.0 + t * 1.0) * 0.022 * (1.0 + uAudio * 0.8);
        vec3 displaced = position + d * geoBreath;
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
      uniform float uIntegrity;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform vec3 uCore;
      uniform vec3 uIvory;
      uniform float uCorona;
      varying vec3 vLocalPos;
      varying vec3 vNormal;
      varying vec3 vViewDir;

      void main() {
        vec3 n = normalize(vNormal);
        vec3 v = normalize(vViewDir);
        vec3 d = normalize(vLocalPos + vec3(0.0001));
        float az = atan(d.z, d.x);
        float el = asin(clamp(d.y, -1.0, 1.0));
        float t = uTime * (0.85 + uAudio * 0.95 + uIntegrity * 0.2);

        float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
        float glassFresnel = pow(1.0 - ndv, 2.8);
        vec3 lightDir = normalize(vec3(0.45, 0.78, 0.55));
        float spec = pow(max(0.0, dot(n, normalize(lightDir + v))), 42.0);

        float prog1 = pow(max(0.0, 0.5 + 0.5 * cos(az * 6.0 - t * 1.61803 + el * 3.0)), 4.0);
        float prog2 = pow(max(0.0, 0.5 + 0.5 * cos(el * 12.0 - t * 2.61803 + sin(az * 3.0) * 1.4)), 5.0);
        float seedLattice = pow(
          max(0.0, 0.5 + 0.5 * cos(az * 6.0 + sin(el * 4.0 + t * 0.8)) * cos(el * 6.0 - t * 1.0)),
          3.5
        );

        float curtain = pow(max(0.0, 0.5 + 0.5 * sin(az * 4.0 + sin(el * 3.0 - t * 0.95) * 1.7 + t * 1.1)), 2.4);
        float colorShift = clamp(0.5 + 0.5 * sin(az * 2.0 + el * 2.5 + t * 0.6), 0.0, 1.0);
        vec3 auroraCol = mix(uSecondary, uPrimary, colorShift);
        auroraCol = mix(auroraCol, uCore, clamp(prog2 * 0.65, 0.0, 0.7));

        vec3 glassBody = auroraCol * (curtain * 0.42 + prog1 * 0.36 + seedLattice * 0.34)
          + mix(auroraCol, uIvory, 0.72) * (glassFresnel * 1.25 + prog2 * 0.45)
          + uIvory * spec * 1.35;

        float centerWindow = 0.28 + 0.72 * pow(1.0 - ndv, 1.15);
        vec3 finalCol = glassBody * centerWindow * (0.72 + uCorona * 0.25) * (1.0 + uAudio * 0.35);
        float alpha = clamp(
          (glassFresnel * 0.62 + spec * 0.48 + (curtain * 0.22 + seedLattice * 0.18 + prog2 * 0.16) * centerWindow),
          0.0,
          0.78
        );

        if (alpha < 0.004) discard;
        gl_FragColor = vec4(finalCol, alpha);
      }
    `,
  });
}
