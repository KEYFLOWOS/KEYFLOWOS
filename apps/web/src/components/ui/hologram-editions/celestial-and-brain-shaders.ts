import * as THREE from "three";
import type { KeyAvatarPaletteConfig } from "@/lib/key-avatar/key-avatar-config";

/**
 * Ephemeral Celestial Halo Filament Shader for the Celestial 5D Majesty edition.
 */
export function createCelestialHaloMaterial(
  colorA: string,
  colorB: string,
  ivoryColor: string,
  coronaIntensity: number,
  phaseOffset: number,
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
      uCorona: { value: coronaIntensity },
      uPhase: { value: phaseOffset },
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
      uniform float uAudio;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform vec3 uIvory;
      uniform float uCorona;
      uniform float uPhase;
      varying vec2 vUv;

      void main() {
        float t = uTime * (0.7 + uAudio * 0.9);
        float crest1 = pow(max(0.0, 0.5 + 0.5 * sin(vUv.x * 12.5663 - t * 1.8 + uPhase)), 7.0);
        float crest2 = pow(max(0.0, 0.5 + 0.5 * cos(vUv.x * 6.28318 + t * 1.1 - uPhase)), 4.0);
        float hue = clamp(0.5 + 0.5 * sin(vUv.x * 6.28318 + t * 0.45 + uPhase), 0.0, 1.0);
        vec3 base = mix(uColorA, uColorB, hue);
        vec3 col = mix(base, uIvory, clamp(crest1 * 0.82, 0.0, 0.92))
          * (0.45 + crest1 * 1.45 + crest2 * 0.45)
          * (0.68 + uCorona * 0.28);
        float alpha = clamp(0.28 + crest1 * 0.65 + crest2 * 0.22, 0.0, 0.95);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Sentient 3D Cortical Brain Hemisphere Shader with gyri/sulci displacement and neural fire.
 */
export function createSentientBrainMaterial(
  palette: KeyAvatarPaletteConfig,
  coronaIntensity: number,
  hemiSign: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    uniforms: {
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uHemi: { value: hemiSign },
      uPrimary: { value: new THREE.Color(palette.primary) },
      uSecondary: { value: new THREE.Color(palette.secondary) },
      uCore: { value: new THREE.Color(palette.core) },
      uIvory: { value: new THREE.Color(palette.ivory) },
      uCorona: { value: coronaIntensity },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uAudio;
      uniform float uHemi;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      varying float vFold;

      float gyriPattern(vec3 p) {
        float g1 = sin(p.x * 11.5 + sin(p.y * 8.0 + p.z * 7.0) * 1.4);
        float g2 = cos(p.y * 13.0 + cos(p.z * 9.5 - p.x * 6.5) * 1.3);
        float g3 = sin(p.z * 12.0 - sin(p.x * 9.0 + p.y * 7.5) * 1.2);
        return (g1 + g2 + g3) / 3.0;
      }

      void main() {
        vec3 p = position;
        p.x *= 0.96;
        p.y *= 1.04;
        p.z *= 1.12;
        if (p.x * uHemi < 0.0) {
          p.x *= 0.42;
        }
        float fold = gyriPattern(p * 1.55);
        vFold = fold;
        float breath = 1.0 + sin(uTime * 1.4 + uHemi) * 0.015 + uAudio * 0.05;
        vec3 displaced = (p + normalize(position + vec3(0.0001)) * fold * 0.048) * breath;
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
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      varying float vFold;

      void main() {
        vec3 n = normalize(vNormal);
        vec3 v = normalize(vViewDir);
        float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
        float t = uTime * (1.2 + uAudio * 1.5);

        float fresnel = pow(1.0 - ndv, 2.6);
        float crest = smoothstep(-0.35, 0.55, vFold);
        float sulcus = 1.0 - smoothstep(-0.55, -0.05, vFold);

        float waveA = pow(max(0.0, 0.5 + 0.5 * sin(vLocalPos.y * 14.0 - t * 3.2 + vLocalPos.z * 9.0)), 8.0);
        float waveB = pow(max(0.0, 0.5 + 0.5 * cos(vLocalPos.x * 16.0 + t * 2.4 - vLocalPos.y * 10.0)), 7.0);
        float spark = (waveA * 1.3 + waveB * 0.9) * (0.45 + sulcus * 1.25);

        vec3 baseCortex = mix(vec3(0.03, 0.07, 0.11), uSecondary * 0.55, crest * 0.72 + fresnel * 0.5);
        vec3 neuralFire = mix(uPrimary, uCore, clamp(waveA, 0.0, 1.0)) * spark * 1.65
          + uIvory * pow(spark, 2.2) * 0.85;
        vec3 rimGlow = mix(uSecondary, uIvory, 0.65) * fresnel * 0.95;

        vec3 col = (baseCortex + neuralFire + rimGlow) * (0.76 + uCorona * 0.24);
        float alpha = clamp(0.72 + fresnel * 0.24 + spark * 0.18, 0.0, 0.96);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}
