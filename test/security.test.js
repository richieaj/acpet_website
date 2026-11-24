import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { checkPassword, totp, verifyTotp, newTotpSecret, otpauthUrl, seal, unseal } from '../src/security.js';

test('password rules', () => {
  assert.match(checkPassword('admin123', 'admin'), /12/);
  assert.match(checkPassword('password1234', 'x'), /common/);
  assert.match(checkPassword('ravindra-is-great', 'ravindra'), /username/);
  assert.match(checkPassword('aaaaaaaaaaaaaa', 'x'), /common|repeat/);
  assert.equal(checkPassword('Monsoon-Tiger-42-river', 'admin'), null);
});

// RFC 6238 test vectors (SHA-1, secret "12345678901234567890"), last 6 digits.
const RFC_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
test('totp matches RFC 6238', () => {
  assert.equal(totp(RFC_SECRET, 59 * 1000), '287082');
  assert.equal(totp(RFC_SECRET, 1111111109 * 1000), '081804');
  assert.equal(totp(RFC_SECRET, 2000000000 * 1000), '279037');
});

test('verifyTotp accepts one step of clock drift only', () => {
  const now = 1111111109 * 1000;
  assert.equal(verifyTotp(RFC_SECRET, '081804', now), true);
  assert.equal(verifyTotp(RFC_SECRET, '081804', now + 30_000), true);
  assert.equal(verifyTotp(RFC_SECRET, '081804', now + 90_000), false);
  assert.equal(verifyTotp(RFC_SECRET, '', now), false);
  assert.equal(verifyTotp(RFC_SECRET, '08180', now), false);
  assert.equal(verifyTotp(RFC_SECRET, ' 081 804 ', now), true);
});

test('new secrets are base32 and work in otpauth links', () => {
  const s = newTotpSecret();
  assert.match(s, /^[A-Z2-7]{32}$/);
  assert.equal(otpauthUrl(s, 'admin', 'ACPET Admin'), `otpauth://totp/ACPET%20Admin:admin?secret=${s}&issuer=ACPET%20Admin`);
});

test('seal/unseal round trip and reject tampering or the wrong key', () => {
  const key = crypto.randomBytes(32).toString('hex');
  const sealed = seal('top secret', key);
  assert.notEqual(sealed, 'top secret');
  assert.equal(unseal(sealed, key), 'top secret');
  assert.throws(() => unseal(sealed, crypto.randomBytes(32).toString('hex')));
  const bad = sealed.slice(0, -2) + (sealed.endsWith('A') ? 'BB' : 'AA');
  assert.throws(() => unseal(bad, key));
});
