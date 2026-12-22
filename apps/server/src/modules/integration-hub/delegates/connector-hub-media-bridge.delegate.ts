import { BadRequestException } from '@nestjs/common';
import type { ConnectorHubPolicy, MediaBridgeValidationInput, MediaBridgeValidationResult, MediaBridgeViolation } from '../connector-hub.types';
import { __kfNfLogger, MAX_TEXT_FIELD_LENGTH, MAX_PALETTE_COLORS, HEX_COLOR_RE, DRIVE_FILE_ID_RE, hasControlOrSpace, MEDIA_FORMAT_SPECS, isPlainRecord, truncateReflected, normalizeClaimText, isBlockedSsrfHost } from '../connector-hub.helpers';

export interface ConnectorHubMediaBridgeHost {
  getPolicy(businessId: string): Promise<ConnectorHubPolicy>;
}

export class ConnectorHubMediaBridgeDelegate {
  constructor(private readonly host: ConnectorHubMediaBridgeHost) {}

  async validateMediaBridgeAsset(
    businessId: string,
    input: MediaBridgeValidationInput,
  ): Promise<MediaBridgeValidationResult> {
    if (!isPlainRecord(input)) {
      throw new BadRequestException('Media bridge validation payload must be an object');
    }

    const policy = await this.host.getPolicy(businessId);
    const violations: MediaBridgeViolation[] = [];

    const spec =
      typeof input.targetFormat === 'string' &&
      Object.prototype.hasOwnProperty.call(MEDIA_FORMAT_SPECS, input.targetFormat)
        ? MEDIA_FORMAT_SPECS[input.targetFormat]
        : undefined;

    if (!spec) {
      violations.push({
        code: 'UNSUPPORTED_FORMAT',
        field: 'targetFormat',
        message: `Unsupported targetFormat "${truncateReflected(input.targetFormat)}"`,
      });
    }

    // Source validation (Drive ID or SSRF-safe HTTPS URL)
    if (input.sourceType === 'google_drive') {
      if (
        typeof input.sourceRef !== 'string' ||
        hasControlOrSpace(input.sourceRef) ||
        !DRIVE_FILE_ID_RE.test(input.sourceRef)
      ) {
        violations.push({
          code: 'INVALID_DRIVE_FILE_ID',
          field: 'sourceRef',
          message: 'Google Drive sourceRef must be a valid Drive file ID',
        });
      }
    } else if (input.sourceType === 'https_url') {
      if (
        typeof input.sourceRef !== 'string' ||
        input.sourceRef.length === 0 ||
        hasControlOrSpace(input.sourceRef)
      ) {
        violations.push({
          code: 'INVALID_SOURCE_URL',
          field: 'sourceRef',
          message: 'sourceRef must be a non-empty HTTPS URL without whitespace or control characters',
        });
      } else {
        let parsed: URL | null = null;
        try {
          parsed = new URL(input.sourceRef);
        } catch (__nfErr) { __kfNfLogger.warn(`[connector-hub.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
          violations.push({
            code: 'INVALID_SOURCE_URL',
            field: 'sourceRef',
            message: 'sourceRef is not a valid URL',
          });
        }
        if (parsed) {
          if (parsed.protocol !== 'https:') {
            violations.push({
              code: 'INSECURE_URL_SCHEME',
              field: 'sourceRef',
              message: 'Only https:// source URLs are permitted for the media bridge',
            });
          }
          if (parsed.username || parsed.password) {
            violations.push({
              code: 'URL_EMBEDDED_CREDENTIALS',
              field: 'sourceRef',
              message: 'Embedded credentials in sourceRef URLs are forbidden',
            });
          }
          if (parsed.port !== '' && parsed.port !== '443') {
            violations.push({
              code: 'SSRF_BLOCKED_HOST',
              field: 'sourceRef',
              message: 'Non-standard ports are forbidden for media bridge URLs (only default HTTPS port 443 allowed)',
            });
          }
          if (isBlockedSsrfHost(parsed.hostname)) {
            violations.push({
              code: 'SSRF_BLOCKED_HOST',
              field: 'sourceRef',
              message: 'Private, loopback, link-local, single-label, or internal hosts are forbidden',
            });
          }
        }
      }
    } else {
      violations.push({
        code: 'INVALID_SOURCE_TYPE',
        field: 'sourceType',
        message: 'sourceType must be "google_drive" or "https_url"',
      });
    }

    let computedAspectRatio: number | null = null;
    if (
      typeof input.widthPx !== 'number' ||
      typeof input.heightPx !== 'number' ||
      !Number.isFinite(input.widthPx) ||
      !Number.isFinite(input.heightPx) ||
      input.widthPx <= 0 ||
      input.heightPx <= 0
    ) {
      violations.push({
        code: 'INVALID_DIMENSIONS',
        field: 'widthPx/heightPx',
        message: 'widthPx and heightPx must be positive finite numbers',
      });
    } else {
      computedAspectRatio = Number((input.widthPx / input.heightPx).toFixed(4));
    }

    const normalizedMime =
      typeof input.mimeType === 'string'
        ? input.mimeType.trim().toLowerCase()
        : '';

    if (spec) {
      if (!spec.allowedMimeTypes.includes(normalizedMime)) {
        violations.push({
          code: 'UNSUPPORTED_MIME_TYPE',
          field: 'mimeType',
          message: `mimeType "${truncateReflected(normalizedMime)}" is not supported for ${input.targetFormat}`,
        });
      }

      if (
        typeof input.sizeBytes !== 'number' ||
        !Number.isFinite(input.sizeBytes) ||
        input.sizeBytes <= 0 ||
        input.sizeBytes > spec.maxSizeBytes
      ) {
        violations.push({
          code: 'FILE_SIZE_EXCEEDED',
          field: 'sizeBytes',
          message: `sizeBytes must be between 1 and ${spec.maxSizeBytes} bytes`,
        });
      }

      if (
        computedAspectRatio !== null &&
        (computedAspectRatio < spec.minAspectRatio ||
          computedAspectRatio > spec.maxAspectRatio)
      ) {
        violations.push({
          code: 'INVALID_ASPECT_RATIO',
          field: 'widthPx/heightPx',
          message: `Aspect ratio ${computedAspectRatio} outside allowed range [${spec.minAspectRatio}, ${spec.maxAspectRatio}] for ${input.targetFormat}`,
        });
      }

      const requiresDuration =
        spec.requiresDuration || normalizedMime.startsWith('video/');
      if (requiresDuration || input.durationSeconds !== undefined) {
        if (
          typeof input.durationSeconds !== 'number' ||
          !Number.isFinite(input.durationSeconds) ||
          input.durationSeconds <= 0
        ) {
          violations.push({
            code: 'DURATION_REQUIRED',
            field: 'durationSeconds',
            message: 'durationSeconds must be a positive finite number for video assets or when supplied',
          });
        } else if (
          spec.maxDurationSeconds !== undefined &&
          input.durationSeconds > spec.maxDurationSeconds
        ) {
          violations.push({
            code: 'DURATION_EXCEEDED',
            field: 'durationSeconds',
            message: `durationSeconds ${input.durationSeconds}s exceeds maximum ${spec.maxDurationSeconds}s for ${input.targetFormat}`,
          });
        }
      }
    }

    // Brand-locked prohibited claims check (NFKD/NFKC + invisible/combining/punctuation-safe)
    const textSources: Array<{ field: string; norm: { spaced: string; compact: string } }> = [];
    for (const [field, rawText] of [
      ['caption', input.caption],
      ['overlayText', input.overlayText],
    ] as const) {
      if (rawText === undefined) continue;
      if (typeof rawText !== 'string') {
        violations.push({
          code: 'TEXT_LENGTH_EXCEEDED',
          field,
          message: `${field} must be a string`,
        });
        continue;
      }
      if (rawText.length > MAX_TEXT_FIELD_LENGTH) {
        violations.push({
          code: 'TEXT_LENGTH_EXCEEDED',
          field,
          message: `${field} exceeds maximum length of ${MAX_TEXT_FIELD_LENGTH} characters`,
        });
        continue;
      }
      if (rawText.trim().length > 0) {
        textSources.push({ field, norm: normalizeClaimText(rawText) });
      }
    }

    for (const rawClaim of policy.brandMediaGuardrails.prohibitedClaims) {
      const claimNorm = normalizeClaimText(rawClaim);
      if (!claimNorm.spaced) continue;
      for (const src of textSources) {
        const matched =
          src.norm.spaced.includes(claimNorm.spaced) ||
          (claimNorm.compact.length >= 4 &&
            src.norm.compact.includes(claimNorm.compact));
        if (matched) {
          violations.push({
            code: 'PROHIBITED_BRAND_CLAIM',
            field: src.field,
            message: `Creative ${src.field} contains prohibited brand claim "${truncateReflected(rawClaim)}"`,
          });
        }
      }
    }

    // Brand palette enforcement — fail-closed when enforceBrandPalette === true
    if (policy.brandMediaGuardrails.enforceBrandPalette) {
      const allowedPalette = new Set(
        policy.brandMediaGuardrails.brandPaletteHexes.map((h) => h.toUpperCase()),
      );
      if (allowedPalette.size === 0) {
        violations.push({
          code: 'OFF_PALETTE_COLOR',
          field: 'dominantHexColors',
          message:
            'Brand palette enforcement is enabled, but no brandPaletteHexes are configured',
        });
      } else if (
        !Array.isArray(input.dominantHexColors) ||
        input.dominantHexColors.length === 0
      ) {
        violations.push({
          code: 'OFF_PALETTE_COLOR',
          field: 'dominantHexColors',
          message:
            'dominantHexColors must be a non-empty array when enforceBrandPalette is enabled',
        });
      } else if (input.dominantHexColors.length > MAX_PALETTE_COLORS) {
        violations.push({
          code: 'INVALID_HEX_COLOR',
          field: 'dominantHexColors',
          message: `dominantHexColors exceeds maximum of ${MAX_PALETTE_COLORS} entries`,
        });
      } else {
        for (const color of input.dominantHexColors) {
          if (typeof color !== 'string' || !HEX_COLOR_RE.test(color.trim())) {
            violations.push({
              code: 'INVALID_HEX_COLOR',
              field: 'dominantHexColors',
              message: 'dominantHexColors entries must be valid #RRGGBB hex codes',
            });
          } else if (!allowedPalette.has(color.trim().toUpperCase())) {
            violations.push({
              code: 'OFF_PALETTE_COLOR',
              field: 'dominantHexColors',
              message: `Color ${color.trim().toUpperCase()} is outside the business brand palette`,
            });
          }
        }
      }
    }

    return {
      valid: violations.length === 0,
      targetFormat:
        typeof input.targetFormat === 'string'
          ? truncateReflected(input.targetFormat)
          : 'unknown',
      computedAspectRatio,
      violations,
    };
  }
}
