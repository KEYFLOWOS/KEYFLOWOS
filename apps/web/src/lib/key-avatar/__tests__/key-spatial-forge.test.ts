import { describe, expect, it } from "vitest";
import {
  GLB_JSON_CHUNK_TYPE,
  GLB_MAGIC,
  MAX_GLB_BYTES,
  validateGlbBuffer,
} from "../key-spatial-forge";

function makeSyntheticGlb(jsonPayload: Record<string, unknown>, version = 2): ArrayBuffer {
  const jsonText = JSON.stringify(jsonPayload);
  const encoder = new TextEncoder();
  const rawJson = encoder.encode(jsonText);
  // Pad JSON chunk to 4-byte alignment
  const paddedLen = Math.ceil(rawJson.length / 4) * 4;
  const totalLen = 20 + paddedLen;
  const buf = new ArrayBuffer(totalLen);
  const view = new DataView(buf);
  view.setUint32(0, GLB_MAGIC, true);
  view.setUint32(4, version, true);
  view.setUint32(8, totalLen, true);
  view.setUint32(12, paddedLen, true);
  view.setUint32(16, GLB_JSON_CHUNK_TYPE, true);
  const bytes = new Uint8Array(buf, 20, paddedLen);
  bytes.fill(0x20);
  bytes.set(rawJson, 0);
  return buf;
}

describe("KEY Spatial Forge — GLB Security & Mobile Guardrails (SPF-01)", () => {
  it("accepts a valid self-contained glTF 2.0 binary buffer and reports mesh/material counts", () => {
    const glb = makeSyntheticGlb({
      asset: { version: "2.0" },
      meshes: [{ name: "BrainKey" }],
      materials: [{ name: "GoldObsidian" }, { name: "TealGlow" }],
    });

    const res = validateGlbBuffer(glb);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.meshCount).toBe(1);
    expect(res.materialCount).toBe(2);
    expect(res.mobileOptimal).toBe(true);
  });

  it("rejects non-GLB binary payloads (invalid magic header)", () => {
    const fake = new ArrayBuffer(64);
    const res = validateGlbBuffer(fake);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toMatch(/missing glTF binary header/i);
  });

  it("rejects glTF version !== 2", () => {
    const v1 = makeSyntheticGlb({ asset: { version: "1.0" } }, 1);
    const res = validateGlbBuffer(v1);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toMatch(/Unsupported glTF version 1/i);
  });

  it("blocks external HTTP/HTTPS/file URIs inside GLB JSON chunks (anti-SSRF guardrail)", () => {
    const evil = makeSyntheticGlb({
      asset: { version: "2.0" },
      images: [{ uri: "https://evil.example/steal.png" }],
    });
    const res = validateGlbBuffer(evil);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toMatch(/Blocked external URI/i);
  });

  it("rejects buffers exceeding the 10 MB safety ceiling", () => {
    const huge = new ArrayBuffer(MAX_GLB_BYTES + 16);
    const res = validateGlbBuffer(huge);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toMatch(/exceeds the 10 MB/i);
  });
});
