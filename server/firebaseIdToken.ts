import crypto from 'node:crypto';

const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const DEFAULT_CERT_TTL_MS = 60 * 60 * 1000;
const CLOCK_SKEW_SEC = 300;

export interface VerifiedFirebaseToken {
  uid: string;
  email?: string;
  emailVerified: boolean;
  exp: number;
  iat: number;
}

interface JwtHeader {
  alg?: unknown;
  kid?: unknown;
  typ?: unknown;
}

interface JwtPayload {
  aud?: unknown;
  iss?: unknown;
  sub?: unknown;
  exp?: unknown;
  iat?: unknown;
  auth_time?: unknown;
  email?: unknown;
  email_verified?: unknown;
}

let cachedCerts: Record<string, string> | null = null;
let cachedCertsExpiresAt = 0;

function decodeBase64UrlJson<T>(segment: string): T | null {
  if (!segment || !/^[A-Za-z0-9_-]+$/.test(segment)) return null;
  try {
    const jsonStr = Buffer.from(segment, 'base64url').toString('utf8');
    const parsed = JSON.parse(jsonStr);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as T;
  } catch {
    return null;
  }
}

export function extractBearerToken(authorizationHeader: unknown): string | null {
  if (typeof authorizationHeader !== 'string') return null;
  const match = authorizationHeader.match(/^Bearer\s+([A-Za-z0-9._-]+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  return token.length > 0 && token.length <= 8192 ? token : null;
}

export function verifyFirebaseIdTokenWithCerts(
  token: string,
  projectId: string,
  certs: Record<string, string>,
  nowSec = Math.floor(Date.now() / 1000)
): VerifiedFirebaseToken {
  if (!projectId || typeof projectId !== 'string') {
    throw new Error('Firebase project ID is not configured');
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed token');
  }

  const [headerSeg, payloadSeg, sigSeg] = parts;
  const header = decodeBase64UrlJson<JwtHeader>(headerSeg);
  const payload = decodeBase64UrlJson<JwtPayload>(payloadSeg);
  if (!header || !payload) {
    throw new Error('Invalid token encoding');
  }

  if (header.alg !== 'RS256') {
    throw new Error('Unsupported token algorithm');
  }
  if (typeof header.kid !== 'string' || !header.kid.trim()) {
    throw new Error('Missing token key ID');
  }

  const certPem = certs[header.kid];
  if (!certPem || typeof certPem !== 'string') {
    throw new Error('Unknown signing key');
  }

  let signature: Buffer;
  try {
    signature = Buffer.from(sigSeg, 'base64url');
  } catch {
    throw new Error('Invalid signature encoding');
  }
  if (signature.length === 0) {
    throw new Error('Empty signature');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerSeg}.${payloadSeg}`);
  verifier.end();
  const isValidSig = verifier.verify(certPem, signature);
  if (!isValidSig) {
    throw new Error('Invalid token signature');
  }

  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  if (payload.aud !== projectId) {
    throw new Error('Invalid token audience');
  }
  if (payload.iss !== expectedIssuer) {
    throw new Error('Invalid token issuer');
  }
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) {
    throw new Error('Invalid token subject');
  }
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
    throw new Error('Invalid token expiration');
  }
  if (payload.exp <= nowSec - 60) {
    throw new Error('Token expired');
  }
  if (typeof payload.iat !== 'number' || !Number.isFinite(payload.iat) || payload.iat > nowSec + CLOCK_SKEW_SEC) {
    throw new Error('Invalid token issued-at timestamp');
  }
  if (
    typeof payload.auth_time === 'number' &&
    (!Number.isFinite(payload.auth_time) || payload.auth_time > nowSec + CLOCK_SKEW_SEC)
  ) {
    throw new Error('Invalid token auth_time');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    emailVerified: payload.email_verified === true,
    exp: payload.exp,
    iat: payload.iat
  };
}

async function fetchFirebasePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && now < cachedCertsExpiresAt) {
    return cachedCerts;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(FIREBASE_CERTS_URL, {
      method: 'GET',
      signal: controller.signal
    });
    if (!res.ok) {
      throw new Error(`Failed to fetch Firebase certificates (${res.status})`);
    }
    const json = (await res.json()) as Record<string, string>;
    if (!json || typeof json !== 'object' || Object.keys(json).length === 0) {
      throw new Error('Empty Firebase certificate response');
    }

    const cacheControl = res.headers.get('cache-control') || '';
    const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
    const maxAgeSec = maxAgeMatch ? Math.min(86400, Math.max(60, parseInt(maxAgeMatch[1], 10))) : null;
    const ttlMs = maxAgeSec ? maxAgeSec * 1000 : DEFAULT_CERT_TTL_MS;

    cachedCerts = json;
    cachedCertsExpiresAt = Date.now() + ttlMs;
    return json;
  } finally {
    clearTimeout(timer);
  }
}

export async function verifyFirebaseIdToken(
  token: string,
  projectId: string
): Promise<VerifiedFirebaseToken> {
  const certs = await fetchFirebasePublicCerts(false);
  try {
    return verifyFirebaseIdTokenWithCerts(token, projectId, certs);
  } catch (err) {
    if (err instanceof Error && err.message === 'Unknown signing key') {
      const freshCerts = await fetchFirebasePublicCerts(true);
      return verifyFirebaseIdTokenWithCerts(token, projectId, freshCerts);
    }
    throw err;
  }
}
