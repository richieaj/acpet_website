// Password rules, two-factor (TOTP, RFC 6238) codes and encryption of stored secrets.
import crypto from 'node:crypto';

const COMMON = new Set([
  'password', 'password1', 'password12', 'password123', 'password1234', 'passw0rd', 'admin', 'admin123', 'admin1234',
  'administrator', 'welcome', 'welcome123', 'qwerty', 'qwerty123', 'qwertyuiop', 'letmein', '123456', '12345678',
  '123456789', '1234567890', '123456789012', 'iloveyou', 'abc123', 'changeme', 'secret', 'acpet', 'ashoka',
  'ashoka123', 'ashokauniversity', 'energy', 'india123', 'monkey', 'dragon', 'football', 'sunshine', 'princess',
]);

/** Returns a message explaining why the password is not allowed, or null when it is fine. */
export function checkPassword(password, username = '') {
  if (typeof password !== 'string') return 'Password is required';
  const pw = password;
  const lower = pw.toLowerCase();
  if (pw.length < 12) return 'Password must be at least 12 characters';
  if (COMMON.has(lower) || COMMON.has(lower.replace(/[^a-z]/g, ''))) return 'That password is too common';
  if (/^(.)\1+$/.test(pw)) return 'Password cannot be one repeated character';
  const user = String(username || '').trim().toLowerCase();
  if (user.length >= 3 && lower.includes(user)) return 'Password cannot contain your username';
  return null;
}

// ---------- TOTP ----------

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buf) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(str) {
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of String(str).replace(/[\s=]/g, '').toUpperCase()) {
    const i = B32.indexOf(ch);
    if (i === -1) throw new Error('Invalid base32');
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

export const newTotpSecret = () => base32Encode(crypto.randomBytes(20));

export function totp(secret, timeMs = Date.now(), step = 30) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(timeMs / 1000 / step)));
  const mac = crypto.createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const off = mac[mac.length - 1] & 15;
  return String((mac.readUInt32BE(off) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/**
 * The 30-second time step a code belongs to, or null when it is wrong. Accepts the current step and
 * one either side (phone clocks drift).
 */
export function totpStep(secret, code, timeMs = Date.now()) {
  const clean = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(clean)) return null;
  for (const d of [-1, 0, 1]) {
    const t = timeMs + d * 30_000;
    if (crypto.timingSafeEqual(Buffer.from(totp(secret, t)), Buffer.from(clean))) return Math.floor(t / 30_000);
  }
  return null;
}

export const verifyTotp = (secret, code, timeMs = Date.now()) => totpStep(secret, code, timeMs) !== null;

export function otpauthUrl(secret, account, issuer) {
  const i = encodeURIComponent(issuer);
  return `otpauth://totp/${i}:${encodeURIComponent(account)}?secret=${secret}&issuer=${i}`;
}

// ---------- encryption at rest (AES-256-GCM) ----------

const keyFrom = (secret) => crypto.createHash('sha256').update(`cms-seal:${secret}`).digest();

export function seal(text, secret) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', keyFrom(secret), iv);
  const data = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]).toString('base64');
}

export function unseal(sealed, secret) {
  const buf = Buffer.from(String(sealed), 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', keyFrom(secret), buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString('utf8');
}
