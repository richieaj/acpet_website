// Access keys: a long random key that stands in for a sign-in, for scripts and Claude (docs/ACCESS-KEYS.md).
// Sent as "Authorization: Bearer acpet_…". Only a SHA-256 of it is stored, so a copy of the database
// does not hand out working keys. A key acts as the user who made it, with two limits:
//   - never: users, keys, passwords, two-step sign-in, mail settings, visitors' form messages, deleting
//     anything other than a draft. Those stay with a person signed in.
//   - a "drafts only" key (the default) can also not make anything live: it saves drafts, creates hidden
//     pages and uploads files, and a person publishes.
import crypto from 'node:crypto';
import { db } from './db.js';

export const MAX_KEYS = 10;
export const KEY_DAYS = [30, 90, 365];
const PREFIX = 'acpet_';

const digest = (key) => crypto.createHash('sha256').update(String(key)).digest('hex');

export const bearerKey = (req) => {
  const m = /^Bearer\s+(\S+)$/i.exec(req.get('Authorization') || '');
  return m ? m[1] : null;
};

// Returns { key, row } — the key itself is shown once and never stored.
export function createKey(userId, { name, days = 90, canPublish = false } = {}) {
  const clean = String(name || '').trim().slice(0, 60);
  if (!clean) throw new Error('Give the key a name, such as "Claude on my laptop"');
  if (!KEY_DAYS.includes(Number(days))) throw new Error(`A key lasts ${KEY_DAYS.join(', ')} days`);
  if (db.prepare('SELECT COUNT(*) AS n FROM access_keys').get().n >= MAX_KEYS) throw new Error(`Maximum of ${MAX_KEYS} keys. Cancel one before making another.`);
  const key = PREFIX + crypto.randomBytes(32).toString('base64url');
  const info = db.prepare(`INSERT INTO access_keys (user_id, name, hash, hint, can_publish, expires_at)
    VALUES (?, ?, ?, ?, ?, datetime('now', ?))`).run(userId, clean, digest(key), key.slice(-4), canPublish ? 1 : 0, `+${Number(days)} days`);
  return { key, row: getKey(Number(info.lastInsertRowid)) };
}

export function listKeys() {
  return db.prepare(`SELECT k.id, k.name, k.hint, k.can_publish, k.created_at, k.expires_at, k.last_used_at, k.last_used_ip,
    u.username, k.expires_at <= datetime('now') AS expired
    FROM access_keys k JOIN users u ON u.id = k.user_id ORDER BY k.id DESC`).all();
}

export const getKey = (id) => listKeys().find((k) => k.id === id) || null;

export const deleteKey = (id) => db.prepare('DELETE FROM access_keys WHERE id = ?').run(id).changes > 0;

// The key's user, or null when it is wrong, cancelled or expired.
export function userForKey(key, ip) {
  if (!key || !key.startsWith(PREFIX)) return null;
  const row = db.prepare(`SELECT k.id AS key_id, k.name AS key_name, k.can_publish, u.id, u.username, u.created_at
    FROM access_keys k JOIN users u ON u.id = k.user_id
    WHERE k.hash = ? AND k.expires_at > datetime('now')`).get(digest(key));
  if (!row) return null;
  db.prepare("UPDATE access_keys SET last_used_at = datetime('now'), last_used_ip = ? WHERE id = ?").run(ip || null, row.key_id);
  // username carries the key's name, so drafts and History show which key made a change.
  return {
    id: row.id, username: `${row.username} (key: ${row.key_name})`, created_at: row.created_at, twoFactor: false,
    mustChangePassword: false, key: { id: row.key_id, name: row.key_name, canPublish: !!row.can_publish },
  };
}

const NEVER = /^\/(users|keys|me\/|login-log|mail|submissions|forms\/[^/]+\/submissions)/;
// What a drafts-only key may change: nothing here is seen by visitors until a person publishes.
const DRAFT_WRITES = [
  ['PUT', /^\/pages\/\d+\/draft$/], ['DELETE', /^\/pages\/\d+\/draft$/], ['POST', /^\/pages$/],
  ['PUT', /^\/globals\/draft$/], ['DELETE', /^\/globals\/draft$/], ['PUT', /^\/menu$/],
  ['POST', /^\/media$/], ['POST', /^\/render-edit$/], ['POST', /^\/forms\/preview$/],
];

// null when allowed, otherwise the reason it is refused.
export function keyRefusal(method, path, canPublish) {
  if (NEVER.test(path)) return 'Access keys cannot use this. Sign in to the admin to do it.';
  if (method === 'GET' || method === 'HEAD') return null;
  const draftWrite = DRAFT_WRITES.some(([m, re]) => m === method && re.test(path));
  if (method === 'DELETE' && !draftWrite) return 'Access keys cannot delete. Sign in to the admin to do it.';
  if (!canPublish && !draftWrite) return 'This key can only save drafts. Publish from the admin, or make a key that can publish.';
  return null;
}

// Enough for any real editing session; stops a runaway script.
const PER_MINUTE = 300;
const hits = new Map();
export function keyRateLimited(keyId, now = Date.now()) {
  const minute = Math.floor(now / 60000);
  const h = hits.get(keyId);
  if (!h || h.minute !== minute) { hits.set(keyId, { minute, n: 1 }); return false; }
  return ++h.n > PER_MINUTE;
}
