import { describe, expect, it } from 'bun:test';
import crypto from 'node:crypto';
import {
  extractBearerToken,
  verifyFirebaseIdTokenWithCerts
} from '../server/firebaseIdToken';

const PROJECT_ID = 'demo-jtt-project';
const KEY_ID = 'test-key-1';

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
});

function signJwt(header: Record<string, unknown>, payload: Record<string, unknown>): string {
  const h = Buffer.from(JSON.stringify(header)).toString('base64url');
  const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${h}.${p}`);
  signer.end();
  const sig = signer.sign(privateKey).toString('base64url');
  return `${h}.${p}.${sig}`;
}

describe('firebaseIdToken server verifier', () => {
  const nowSec = 1_800_000_000;
  const certs = { [KEY_ID]: publicKey };

  it('extracts valid Bearer tokens and rejects missing or malformed Authorization headers', () => {
    expect(extractBearerToken('Bearer abc.def.ghi')).toBe('abc.def.ghi');
    expect(extractBearerToken('bearer token_123-xyz')).toBe('token_123-xyz');
    expect(extractBearerToken('Basic dXNlcjpwYXNz')).toBeNull();
    expect(extractBearerToken('Bearer ')).toBeNull();
    expect(extractBearerToken('Bearer bad token with spaces')).toBeNull();
    expect(extractBearerToken(undefined)).toBeNull();
  });

  it('verifies a valid Firebase ID token with matching RS256 signature and claims', () => {
    const token = signJwt(
      { alg: 'RS256', kid: KEY_ID, typ: 'JWT' },
      {
        aud: PROJECT_ID,
        iss: `https://securetoken.google.com/${PROJECT_ID}`,
        sub: 'coach-uid-42',
        email: 'coach@example.com',
        email_verified: true,
        iat: nowSec - 60,
        auth_time: nowSec - 60,
        exp: nowSec + 3600
      }
    );

    const verified = verifyFirebaseIdTokenWithCerts(token, PROJECT_ID, certs, nowSec);
    expect(verified.uid).toBe('coach-uid-42');
    expect(verified.email).toBe('coach@example.com');
    expect(verified.emailVerified).toBe(true);
  });

  it('rejects expired, tampered, wrong-audience, wrong-issuer, or unknown-kid tokens', () => {
    const expired = signJwt(
      { alg: 'RS256', kid: KEY_ID },
      {
        aud: PROJECT_ID,
        iss: `https://securetoken.google.com/${PROJECT_ID}`,
        sub: 'coach-uid-42',
        iat: nowSec - 7200,
        exp: nowSec - 120
      }
    );
    expect(() => verifyFirebaseIdTokenWithCerts(expired, PROJECT_ID, certs, nowSec)).toThrow(
      'Token expired'
    );

    const wrongAud = signJwt(
      { alg: 'RS256', kid: KEY_ID },
      {
        aud: 'other-project',
        iss: `https://securetoken.google.com/${PROJECT_ID}`,
        sub: 'coach-uid-42',
        iat: nowSec - 30,
        exp: nowSec + 3600
      }
    );
    expect(() => verifyFirebaseIdTokenWithCerts(wrongAud, PROJECT_ID, certs, nowSec)).toThrow(
      'Invalid token audience'
    );

    const wrongIss = signJwt(
      { alg: 'RS256', kid: KEY_ID },
      {
        aud: PROJECT_ID,
        iss: 'https://evil.example.com',
        sub: 'coach-uid-42',
        iat: nowSec - 30,
        exp: nowSec + 3600
      }
    );
    expect(() => verifyFirebaseIdTokenWithCerts(wrongIss, PROJECT_ID, certs, nowSec)).toThrow(
      'Invalid token issuer'
    );

    const valid = signJwt(
      { alg: 'RS256', kid: KEY_ID },
      {
        aud: PROJECT_ID,
        iss: `https://securetoken.google.com/${PROJECT_ID}`,
        sub: 'coach-uid-42',
        iat: nowSec - 30,
        exp: nowSec + 3600
      }
    );
    const tamperedParts = valid.split('.');
    const forgedPayload = Buffer.from(
      JSON.stringify({
        aud: PROJECT_ID,
        iss: `https://securetoken.google.com/${PROJECT_ID}`,
        sub: 'admin-uid-99',
        iat: nowSec - 30,
        exp: nowSec + 3600
      })
    ).toString('base64url');
    const tampered = `${tamperedParts[0]}.${forgedPayload}.${tamperedParts[2]}`;
    expect(() => verifyFirebaseIdTokenWithCerts(tampered, PROJECT_ID, certs, nowSec)).toThrow(
      'Invalid token signature'
    );

    const unknownKid = signJwt(
      { alg: 'RS256', kid: 'other-key' },
      {
        aud: PROJECT_ID,
        iss: `https://securetoken.google.com/${PROJECT_ID}`,
        sub: 'coach-uid-42',
        iat: nowSec - 30,
        exp: nowSec + 3600
      }
    );
    expect(() => verifyFirebaseIdTokenWithCerts(unknownKid, PROJECT_ID, certs, nowSec)).toThrow(
      'Unknown signing key'
    );
  });
});
