import { SignJWT, jwtVerify } from 'jose';

import type { UserRole } from './permissions';

export const TOKEN_TTL_SECONDS = 8 * 60 * 60;

/** Everything a request needs to establish tenant and role without a DB round trip. */
export interface AccessTokenClaims {
  /** User id. */
  sub: string;
  /** Organization id — the tenant this token is scoped to. */
  org: string;
  role: UserRole;
}

const key = (): Uint8Array => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not set');
  return new TextEncoder().encode(secret);
};

export const signAccessToken = (claims: AccessTokenClaims): Promise<string> =>
  new SignJWT({ org: claims.org, role: claims.role })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime(`${TOKEN_TTL_SECONDS}s`)
    .sign(key());

/** Returns null for anything not currently valid — bad signature, or expired. */
export const verifyAccessToken = async (
  token: string,
): Promise<AccessTokenClaims | null> => {
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ['HS256'] });
    const { sub, org, role } = payload as Partial<AccessTokenClaims>;

    if (!sub || !org || !role) return null;
    return { sub, org, role };
  } catch {
    return null;
  }
};
