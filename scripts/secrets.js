#!/usr/bin/env node
// Creates the secrets file (.env, or the file named by ENV_FILE) with a fresh SESSION_SECRET and
// removes the old development key from the database. Existing two-factor secrets are re-encrypted.
// Everyone is signed out once, because login cookies were signed with the old key.
//   npm run secrets
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, db, getSetting } from '../src/db.js';
import { seal, unseal } from '../src/security.js';

const file = process.env.ENV_FILE || path.join(ROOT, '.env');
const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
if (/^SESSION_SECRET=./m.test(text)) {
  console.log(`SESSION_SECRET is already set in ${file}. Nothing to do.`);
  process.exit(0);
}

const next = crypto.randomBytes(32).toString('hex');
const old = getSetting('session_secret');
const users = db.prepare('SELECT id, username, totp_secret FROM users WHERE totp_secret IS NOT NULL').all();
for (const u of users) {
  try {
    db.prepare('UPDATE users SET totp_secret = ? WHERE id = ?').run(seal(unseal(u.totp_secret, old), next), u.id);
  } catch {
    db.prepare('UPDATE users SET totp_secret = NULL WHERE id = ?').run(u.id);
    console.log(`Two-factor for ${u.username} could not be moved and was turned off; set it up again.`);
  }
}

// The forms' mail password (admin → Forms → Email settings) is encrypted with the same key.
const mail = (() => { try { return JSON.parse(getSetting('mail') || 'null'); } catch { return null; } })();
if (mail?.pass) {
  try {
    mail.pass = seal(unseal(mail.pass, old), next);
  } catch {
    mail.pass = '';
    console.log('The saved mail password could not be moved; enter it again in Forms → Email settings.');
  }
  db.prepare("UPDATE settings SET value = ? WHERE key = 'mail'").run(JSON.stringify(mail));
}

fs.writeFileSync(file, `${text}${text && !text.endsWith('\n') ? '\n' : ''}SESSION_SECRET=${next}\n`, { mode: 0o600 });
db.prepare("DELETE FROM settings WHERE key = 'session_secret'").run();
db.prepare('DELETE FROM sessions').run();
// mode 0o600 only applies on Linux/macOS; Windows ignores it.
const perms = process.platform === 'win32' ? 'on Windows, restrict who can read it in the file\'s Security settings' : 'readable only by you';
console.log(`Wrote SESSION_SECRET to ${file} (${perms}). Everyone has been signed out once.`);
console.log('Keep this file private and back it up separately from the database.');
