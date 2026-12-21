import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { env } from '../env.js';

/**
 * AES-256-GCM for small secrets at rest (Betel+ session tokens).
 * Key: BETEL_TOKEN_KEY (base64 of 32 bytes, or any string ≥ 16 chars which is hashed with SHA-256).
 * Without it, a derived dev key is used and a warning is printed (configure it in production!).
 */
let warned = false;
function key(): Buffer {
  const raw = env.betelTokenKey;
  if (raw && raw.length >= 16) {
    const b = Buffer.from(raw, 'base64');
    return b.length === 32 ? b : createHash('sha256').update(raw).digest();
  }
  if (!warned && !env.isTest) {
    warned = true;
    console.warn('[env] BETEL_TOKEN_KEY no definido: usando una clave derivada de desarrollo para cifrar los tokens de Betel+ (configúrala en producción).');
  }
  return createHash('sha256').update(`pandi-dev-betel-token-key:${env.mockJwtSecret}`).digest();
}

export function seal(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${ct.toString('base64url')}`;
}

/** Returns null when the value can't be decrypted (wrong key, tampered). */
export function unseal(sealed: string | null | undefined): string | null {
  if (!sealed) return null;
  const [v, iv, tag, ct] = sealed.split('.');
  if (v !== 'v1' || !iv || !tag || !ct) return null;
  try {
    const d = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}
