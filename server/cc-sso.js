// One-click sign-in from ALAYA Control Center (control.alaya.business).
// The Control Center signs a 60-second, single-use EdDSA token; this checks it with the Control Center's
// public key (fetched from its JWKS URL and cached). No shared secret is needed.

import crypto from 'node:crypto';

const ISSUER = 'https://control.alaya.business';
const JWKS_URL = process.env.CC_SSO_JWKS_URL || ISSUER + '/api/sso/jwks';
let jwksCache = { at: 0, keys: [] };
const usedJti = new Map(); // jti -> exp (seconds)

async function controlCenterKeys(force) {
  if (!force && jwksCache.keys.length && Date.now() - jwksCache.at < 3600e3) return jwksCache.keys;
  const r = await fetch(JWKS_URL, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('jwks ' + r.status);
  const keys = ((await r.json()).keys || []).filter(k => k.kty === 'OKP' && k.crv === 'Ed25519');
  jwksCache = { at: Date.now(), keys };
  return keys;
}

/** Returns { email, role } of the Control Center user when the token is valid for `audience`, otherwise null. */
export async function verifyControlCenterToken(token, audience) {
  try {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return null;
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (header.alg !== 'EdDSA') return null;
    let keys = await controlCenterKeys(false);
    if (!keys.some(k => k.kid === header.kid)) keys = await controlCenterKeys(true);
    const jwk = keys.find(k => k.kid === header.kid);
    if (!jwk) return null;
    const pub = crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: jwk.x }, format: 'jwk' });
    if (!crypto.verify(null, Buffer.from(parts[0] + '.' + parts[1]), pub, Buffer.from(parts[2], 'base64url'))) return null;
    const now = Math.floor(Date.now() / 1000);
    for (const [k, exp] of usedJti) if (exp < now) usedJti.delete(k);
    if (claims.iss !== ISSUER || claims.aud !== audience || !claims.jti || !(claims.exp > now) || claims.exp > now + 120 || usedJti.has(claims.jti)) return null;
    usedJti.set(claims.jti, claims.exp);
    const email = String(claims.email || claims.sub || '').toLowerCase();
    return email ? { email, role: String(claims.role || '') } : null;
  } catch (e) { return null; }
}

