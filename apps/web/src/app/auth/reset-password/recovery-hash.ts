/**
 * Pure helper extracted for testability + Next.js 16 route-export compliance.
 */
export function parseRecoveryHash(hash: string | undefined | null):
  | { status: "ready"; token: string }
  | { status: "invalid"; error: string } {
  const raw = (hash ?? "").startsWith("#") ? (hash ?? "").slice(1) : (hash ?? "");
  const params = new URLSearchParams(raw);
  const errDesc = params.get("error_description");
  if (errDesc) {
    return { status: "invalid", error: decodeURIComponent(errDesc.replace(/\+/g, " ")) };
  }
  const token = params.get("access_token");
  const type = params.get("type");
  if (!token || type !== "recovery") {
    return {
      status: "invalid",
      error: "This reset link is invalid or has expired. Request a new one from the sign-in page.",
    };
  }
  return { status: "ready", token };
}
