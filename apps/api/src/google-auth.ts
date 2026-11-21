import { OAuth2Client } from "google-auth-library";
import { redactDiagnosticText } from "../../../packages/diagnostic-core/src/index.ts";

export interface VerifiedGoogleIdentity { subject: string; displayName: string }
export type GoogleCredentialVerifier = (credential: string, nonce: string) => Promise<VerifiedGoogleIdentity>;

/** Public OAuth client identifiers are configuration, never a client secret. */
export function configuredGoogleClientId(value: string | undefined): string | null {
  return typeof value === "string" && value === value.trim() && /^[A-Za-z0-9_-]{1,200}\.apps\.googleusercontent\.com$/.test(value) ? value : null;
}

/**
 * The official verifier owns signature checks and Google's rotating certificate
 * cache. Constructor injection is for local signed-token tests only; production
 * callers use the fixed Google endpoints. No access/refresh token is requested.
 */
export function createGoogleCredentialVerifier(clientId: string, options: { client?: OAuth2Client; now?: () => number } = {}): GoogleCredentialVerifier {
  if (!configuredGoogleClientId(clientId)) throw new TypeError("Google authentication is not configured.");
  const client = options.client ?? new OAuth2Client({ clientId, transporterOptions: { timeout: 3_500, retry: false } });
  const now = options.now ?? Date.now;
  return async (credential, nonce) => {
    try {
      // This untrusted header is only an algorithm allowlist, never identity.
      const parts = credential.split(".");
      if (parts.length !== 3 || parts.some(part => !/^[A-Za-z0-9_-]+$/.test(part))) throw new Error();
      const header: unknown = JSON.parse(Buffer.from(parts[0]!, "base64url").toString("utf8"));
      if (!header || typeof header !== "object" || Array.isArray(header)
        || !("alg" in header) || header.alg !== "RS256" || !("kid" in header)
        || typeof header.kid !== "string" || header.kid.length < 1 || header.kid.length > 256) throw new Error();
      const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
      const payload = ticket.getPayload();
      const verified = payload as unknown as Record<string, unknown> | undefined;
      if (!verified || verified.aud !== clientId || !["accounts.google.com", "https://accounts.google.com"].includes(verified.iss as string)
        || typeof verified.exp !== "number" || !Number.isFinite(verified.exp) || verified.exp * 1_000 <= now()
        || typeof verified.iat !== "number" || !Number.isFinite(verified.iat) || verified.iat * 1_000 > now() + 30_000
        || typeof verified.sub !== "string" || verified.sub !== verified.sub.trim() || !/^[A-Za-z0-9_-]{1,255}$/.test(verified.sub)
        || typeof verified.nonce !== "string" || verified.nonce !== nonce) throw new Error();
      const name = typeof verified.name === "string" ? verified.name : "Google account";
      const displayName = redactDiagnosticText(name).text.replace(/[\p{C}]/gu, "").trim().slice(0, 120) || "Google account";
      return { subject: verified.sub, displayName };
    } catch {
      // Library errors can contain the original JWT. Never propagate them.
      throw new Error("The Google credential could not be verified.");
    }
  };
}
