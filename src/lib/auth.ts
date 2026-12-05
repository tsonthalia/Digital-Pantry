export const SESSION_COOKIE_NAME = "pantry_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 90; // 90 days

const TOKEN_PREFIX = "v1";

export function isAuthEnabled(): boolean {
  return Boolean(process.env.PANTRY_ACCESS_PASSWORD?.trim());
}

export function isInviteOnly(): boolean {
  return Boolean(process.env.PANTRY_INVITE_CODE?.trim());
}

export async function verifyInviteCode(candidate: string): Promise<boolean> {
  const configured = process.env.PANTRY_INVITE_CODE?.trim();
  if (!configured) return true;
  const [candHash, expectedHash] = await Promise.all([
    sha256Hex(candidate.trim().toLowerCase()),
    sha256Hex(configured.toLowerCase()),
  ]);
  return constantTimeEqual(candHash, expectedHash);
}

function getSigningSecret(): string {
  const explicit = process.env.PANTRY_AUTH_SECRET?.trim();
  if (explicit) return explicit;
  const password = process.env.PANTRY_ACCESS_PASSWORD?.trim() ?? "";
  return `digital-pantry-signing-v1:${password}`;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return toHex(new Uint8Array(digest));
}

async function hmacSha256Hex(message: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return toHex(new Uint8Array(sig));
}

export async function verifyPassword(candidate: string): Promise<boolean> {
  const configured = process.env.PANTRY_ACCESS_PASSWORD?.trim();
  if (!configured) return true;
  const [candHash, expectedHash] = await Promise.all([
    sha256Hex(candidate),
    sha256Hex(configured),
  ]);
  return constantTimeEqual(candHash, expectedHash);
}

export async function createSessionToken(nowMs: number = Date.now()): Promise<string> {
  const expSeconds = Math.floor(nowMs / 1000) + SESSION_MAX_AGE_SECONDS;
  const payload = `${TOKEN_PREFIX}.${expSeconds}`;
  const sig = await hmacSha256Hex(payload, getSigningSecret());
  return `${payload}.${sig}`;
}

export async function verifySessionToken(
  token: string | undefined | null,
  nowMs: number = Date.now()
): Promise<boolean> {
  if (!isAuthEnabled()) return true;
  if (!token) return false;

  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [prefix, expStr, providedSig] = parts;
  if (prefix !== TOKEN_PREFIX) return false;

  const expSeconds = Number.parseInt(expStr, 10);
  if (!Number.isFinite(expSeconds) || expSeconds < Math.floor(nowMs / 1000)) {
    return false;
  }

  const expectedSig = await hmacSha256Hex(`${prefix}.${expStr}`, getSigningSecret());
  return constantTimeEqual(providedSig, expectedSig);
}
