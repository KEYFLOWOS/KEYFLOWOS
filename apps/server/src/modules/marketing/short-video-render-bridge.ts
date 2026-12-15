/**
 * B08 — Bounded Off-Critical-Path Short-Video Render Job Bridge (Benchmark-001 Workflow #9).
 *
 * Bridges deterministic FFmpeg render specifications into a strictly bounded, resource-capped
 * render job payload safe for off-critical-path worker execution (enforcing max duration,
 * resolution bounds, shell-injection-free argument arrays, and Non-PHI caption checks).
 *
 * Zero LLM calls (`llmCalls: 0`).
 */
import { scanForPhiViolation, type WorkspaceComplianceMode } from '@keyflow/shared';

export type ShortVideoAspect = '9:16' | '1:1' | '16:9';

export interface ShortVideoRenderRequest {
  readonly businessId: string;
  readonly assetId: string;
  readonly aspectRatio: ShortVideoAspect;
  readonly durationSec: number;
  readonly headlineOverlay: string;
  readonly sourceMediaUrl: string;
  readonly complianceMode: WorkspaceComplianceMode;
}

export interface BoundedRenderJobSpec {
  readonly accepted: boolean;
  readonly rejectionReasons: readonly string[];
  readonly widthPx: number;
  readonly heightPx: number;
  readonly maxBitrateKbps: number;
  readonly maxOutputMb: number;
  readonly ffmpegArgs: readonly string[];
  readonly runsOffCriticalPath: true;
  readonly llmCalls: 0;
}

const ASPECT_DIMENSIONS: Record<ShortVideoAspect, { w: number; h: number }> = {
  '9:16': { w: 1080, h: 1920 },
  '1:1': { w: 1080, h: 1080 },
  '16:9': { w: 1920, h: 1080 },
};

const MAX_SHORT_VIDEO_SEC = 90;

export function buildBoundedShortVideoRenderJob(req: ShortVideoRenderRequest): BoundedRenderJobSpec {
  const rejectionReasons: string[] = [];
  const dims = ASPECT_DIMENSIONS[req.aspectRatio] ?? ASPECT_DIMENSIONS['9:16'];

  if (!Number.isFinite(req.durationSec) || req.durationSec <= 0 || req.durationSec > MAX_SHORT_VIDEO_SEC) {
    rejectionReasons.push(`durationSec must be within (0, ${MAX_SHORT_VIDEO_SEC}]`);
  }
  if (!/^https:\/\/[a-z0-9.-]+\//i.test(req.sourceMediaUrl)) {
    rejectionReasons.push('sourceMediaUrl must be a valid HTTPS URL');
  }
  // Reject shell metacharacters so worker argv stays injection-proof.
  if (/[`$;&|<>]/.test(req.headlineOverlay) || /[`$;&|<>]/.test(req.sourceMediaUrl)) {
    rejectionReasons.push('Unsafe control or shell characters rejected in media spec');
  }

  const phiScan = scanForPhiViolation({ headlineOverlay: req.headlineOverlay }, req.complianceMode);
  if (!phiScan.allowed) {
    rejectionReasons.push('NON_PHI_BOUNDARY_VIOLATION: clinical/PHI markers detected in video caption');
  }

  const accepted = rejectionReasons.length === 0;
  const ffmpegArgs = accepted
    ? [
        '-y',
        '-i',
        req.sourceMediaUrl,
        '-t',
        String(Math.round(req.durationSec)),
        '-vf',
        `scale=${dims.w}:${dims.h}:force_original_aspect_ratio=decrease,pad=${dims.w}:${dims.h}:(ow-iw)/2:(oh-ih)/2`,
        '-c:v',
        'libx264',
        '-b:v',
        '3500k',
        '-movflags',
        '+faststart',
        `render_${req.assetId}.mp4`,
      ]
    : [];

  return {
    accepted,
    rejectionReasons,
    widthPx: dims.w,
    heightPx: dims.h,
    maxBitrateKbps: 3500,
    maxOutputMb: 45,
    ffmpegArgs,
    runsOffCriticalPath: true,
    llmCalls: 0,
  };
}
