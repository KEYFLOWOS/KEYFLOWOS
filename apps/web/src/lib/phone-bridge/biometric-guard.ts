/**
 * Cross-device Biometric / Passkey availability & on-device photo compression helpers.
 *
 * Works across:
 *  - Phones: iPhone FaceID/TouchID, Android Fingerprint
 *  - Laptops/Desktops: MacBook TouchID, Windows Hello
 *  - Tablets: iPad FaceID/TouchID
 */

export interface BiometricSupportStatus {
  readonly webAuthnSupported: boolean;
  readonly platformAuthenticatorAvailable: boolean;
}

/**
 * Checks whether the current device supports hardware-backed platform authenticators
 * (FaceID, TouchID, Android Biometrics, Windows Hello) via WebAuthn.
 */
export async function checkBiometricSupport(): Promise<BiometricSupportStatus> {
  if (typeof window === "undefined") {
    return { webAuthnSupported: false, platformAuthenticatorAvailable: false };
  }

  const PublicKeyCred = (
    window as unknown as {
      PublicKeyCredential?: {
        isUserVerifyingPlatformAuthenticatorAvailable?: () => Promise<boolean>;
      };
    }
  ).PublicKeyCredential;

  if (!PublicKeyCred) {
    return { webAuthnSupported: false, platformAuthenticatorAvailable: false };
  }

  try {
    const available =
      typeof PublicKeyCred.isUserVerifyingPlatformAuthenticatorAvailable === "function"
        ? await PublicKeyCred.isUserVerifyingPlatformAuthenticatorAvailable()
        : false;
    return {
      webAuthnSupported: true,
      platformAuthenticatorAvailable: Boolean(available),
    };
  } catch (__nfErr) { console.warn(`[biometric-guard] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    return { webAuthnSupported: true, platformAuthenticatorAvailable: false };
  }
}

/**
 * Computes scaled target dimensions preserving aspect ratio for on-device photo compression
 * (cuts 5MB mobile camera photos down to ~150-250KB before upload over cellular links).
 */
export function computeScaledDimensions(
  width: number,
  height: number,
  maxEdge = 1280,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 0, height: 0 };
  const longest = Math.max(width, height);
  if (longest <= maxEdge) return { width, height };
  const ratio = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  };
}
