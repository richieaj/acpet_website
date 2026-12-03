#!/usr/bin/env node
// Refreshes the starter content in seed/ from this copy of the site, so it can be committed with the code
// (see src/seed.js for how it is used):
//   npm run seed:update
// The database copy keeps pages, menu, forms, media list, drafts, history and staff accounts. Left out:
// sign-in sessions, the sign-in log, visitor form messages, access keys and the development key.
// Files over 95 MB (GitHub refuses files over 100 MB) are stored in seed/large in 90 MB pieces;
// add their paths to .gitignore so the originals are not committed as well.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ROOT, db } from '../src/db.js';

const SEED = path.join(ROOT, 'seed');
const LARGE = path.join(SEED, 'large');
const LIMIT = 95 * 1024 * 1024;
const PIECE = 90 * 1024 * 1024;

fs.mkdirSync(SEED, { recursive: true });

// Database: a consistent copy taken while the site may be running, then cleaned.
const dbOut = path.join(SEED, 'cms.sqlite');
fs.rmSync(dbOut, { force: true });
db.exec(`VACUUM INTO '${dbOut.replaceAll("'", "''")}'`);
const c = new DatabaseSync(dbOut);
c.exec(`
  DELETE FROM sessions; DELETE FROM login_log; DELETE FROM form_submissions; DELETE FROM access_keys;
  DELETE FROM settings WHERE key = 'session_secret';
`);
c.exec('VACUUM');
c.close();
console.log(`Database: ${(fs.statSync(dbOut).size / 1e6).toFixed(1)} MB`);

const manifest = path.join(ROOT, 'data', 'opt-manifest.json');
if (fs.existsSync(manifest)) fs.copyFileSync(manifest, path.join(SEED, 'opt-manifest.json'));

// Large files, in pieces.
fs.rmSync(LARGE, { recursive: true, force: true });
fs.mkdirSync(LARGE, { recursive: true });
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  return e.isDirectory() ? walk(p) : [p];
});
const list = [];
for (const file of walk(path.join(ROOT, 'public'))) {
  const size = fs.statSync(file).size;
  if (size <= LIMIT) continue;
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  const base = rel.replaceAll('/', '__');
  const parts = [];
  const fd = fs.openSync(file, 'r');
  try {
    for (let at = 0, i = 0; at < size; at += PIECE, i++) {
      const buf = Buffer.alloc(Math.min(PIECE, size - at));
      fs.readSync(fd, buf, 0, buf.length, at);
      const name = `${base}.part${String(i).padStart(2, '0')}`;
      fs.writeFileSync(path.join(LARGE, name), buf);
      parts.push(name);
    }
  } finally {
    fs.closeSync(fd);
  }
  list.push({ path: rel, size, parts });
  console.log(`Large file in ${parts.length} pieces: ${rel}`);
}
fs.writeFileSync(path.join(LARGE, 'large.json'), `${JSON.stringify(list, null, 2)}\n`);
console.log('Done. Commit seed/ with the code.');
