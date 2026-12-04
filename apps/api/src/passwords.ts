// Password hashing with scrypt (built into Node). Stored as "scrypt:<salt>:<hash>", base64url.
import crypto from 'node:crypto';

const KEY_LENGTH = 32;

export function hashPassword(password: string, salt: Buffer = crypto.randomBytes(16)): string {
  const hash = crypto.scryptSync(password, salt, KEY_LENGTH);
  return ['scrypt', salt.toString('base64url'), hash.toString('base64url')].join(':');
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split(':');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64url');
  if (expected.length !== KEY_LENGTH) return false;
  const actual = crypto.scryptSync(password, Buffer.from(salt, 'base64url'), KEY_LENGTH);
  return crypto.timingSafeEqual(expected, actual);
}

/** Checked against when the email is unknown, so a wrong email takes as long as a wrong password. */
export const DUMMY_HASH = hashPassword(crypto.randomBytes(12).toString('hex'));
