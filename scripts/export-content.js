#!/usr/bin/env node
// Packs the site content for a new server into one file:
//   npm run export-content            -> data/content-<date>.tar.gz
// It holds a clean copy of the database (pages, menu, header/footer, forms, media list) plus
// public/wp-content, public/_opt and data/opt-manifest.json (which picture has which fast copy). Left out on purpose: user accounts, sign-in sessions and log,
// form messages, page history, drafts, the email (SMTP) settings and every form's recipients,
// so the new owner starts with no one else's accounts or addresses.
// data/ is on the server's disk also under Docker. Restore on the new server, from the project folder:
//   tar -xzf content-<date>.tar.gz
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { ROOT, db } from '../src/db.js';

/** Folders and files packed next to the database (paths relative to the project folder). */
export function contentPaths(root = ROOT) {
  const paths = ['public/wp-content', 'public/_opt'];
  // Without this list the new server would serve the large originals instead of the fast WebP copies.
  if (fs.existsSync(path.join(root, 'data', 'opt-manifest.json'))) paths.push('data/opt-manifest.json');
  return paths;
}

export function cleanCopy(file) {
  const c = new DatabaseSync(file);
  c.exec(`
    DELETE FROM users; DELETE FROM sessions; DELETE FROM login_log;
    DELETE FROM form_submissions; DELETE FROM revisions;
    DELETE FROM settings WHERE key IN ('session_secret', 'mail', 'globals_draft', 'globals_draft_rev');
    UPDATE pages SET draft = NULL, draft_author = NULL, draft_updated_at = NULL;
  `);
  for (const f of c.prepare('SELECT id, settings FROM forms').all()) {
    const s = JSON.parse(f.settings || '{}');
    Object.assign(s, { to: [], cc: [], bcc: [] });
    c.prepare('UPDATE forms SET settings = ? WHERE id = ?').run(JSON.stringify(s), f.id);
  }
  c.exec('VACUUM');
  const ok = Object.values(c.prepare('PRAGMA integrity_check').get())[0] === 'ok';
  const pages = c.prepare('SELECT COUNT(*) n FROM pages').get().n;
  c.close();
  if (!ok) throw new Error('The cleaned copy failed its integrity check.');
  return pages;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'acpet-export-'));
  try {
    fs.mkdirSync(path.join(stage, 'data'));
    const seed = path.join(stage, 'data', 'cms.sqlite');
    db.prepare('VACUUM INTO ?').run(seed);
    db.close();
    const pages = cleanCopy(seed);
    const missing = ['public/wp-content', 'public/_opt'].filter((d) => !fs.existsSync(path.join(ROOT, d)));
    if (missing.length) throw new Error(`Missing ${missing.join(', ')}: run \`npm run import\` first.`);
    const out = path.join(ROOT, 'data', `content-${new Date().toISOString().slice(0, 10)}.tar.gz`);
    // tar ships with Linux, macOS and Windows 10+. The archive name is relative because GNU tar
    // (e.g. Git Bash) reads "D:\..." as a remote host.
    execFileSync('tar', ['-czf', path.relative(ROOT, out).split(path.sep).join('/'), ...contentPaths(), '-C', stage, 'data/cms.sqlite'], { stdio: 'inherit', cwd: ROOT });
    console.log(`Wrote ${out} (${pages} pages, ${(fs.statSync(out).size / 1048576).toFixed(0)} MB).`);
  } catch (err) {
    console.error(`Export failed: ${err.message}`);
    process.exitCode = 1;
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}
