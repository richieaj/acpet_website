import './env.js'; // must run first: DB_PATH and secrets may come from .env
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { applySeed } from './seed.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PUBLIC_DIR = path.join(ROOT, 'public');
export const UPLOADS_DIR = path.join(PUBLIC_DIR, 'wp-content', 'uploads');
const DATA_DIR = path.join(ROOT, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_FILE = process.env.DB_PATH || path.join(DATA_DIR, 'cms.sqlite');
// A fresh copy of the code starts with the site's content (seed/, see src/seed.js); existing content is never replaced.
const seeded = applySeed({ root: ROOT, dbPath: DB_FILE, dataDir: DATA_DIR });
if (seeded.length) console.log(`Starter content put in place: ${seeded.join(', ')}`);

export const db = new DatabaseSync(DB_FILE);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT
  );

  -- A page is the site shell (global head/header/footer) plus an ordered list of blocks.
  -- *_override columns are NULL when the page uses the global value.
  CREATE TABLE IF NOT EXISTS pages (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    slug            TEXT NOT NULL UNIQUE,
    title           TEXT NOT NULL DEFAULT '',
    status          TEXT NOT NULL DEFAULT 'published',
    blocks          TEXT NOT NULL DEFAULT '[]',
    tail            TEXT NOT NULL DEFAULT '',
    after           TEXT NOT NULL DEFAULT '',
    head_override   TEXT,
    header_override TEXT,
    footer_override TEXT,
    container_open  TEXT,
    source_url      TEXT,
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS revisions (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    scope      TEXT NOT NULL,
    data       TEXT NOT NULL,
    author     TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS revisions_scope ON revisions(scope, id);

  CREATE TABLE IF NOT EXISTS media (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    url        TEXT NOT NULL UNIQUE,
    mime       TEXT,
    size       INTEGER,
    alt        TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    sid     TEXT PRIMARY KEY,
    data    TEXT NOT NULL,
    expires INTEGER NOT NULL
  );

  -- Every sign-in attempt: drives lockouts and the "Recent sign-ins" list.
  CREATE TABLE IF NOT EXISTS login_log (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    username   TEXT NOT NULL,
    ip         TEXT,
    ok         INTEGER NOT NULL,
    note       TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS login_log_user ON login_log(username, created_at);
  CREATE INDEX IF NOT EXISTS login_log_ip ON login_log(ip, created_at);

  -- Forms built in the admin; pages hold only <div data-cms-form="ID"></div>.
  CREATE TABLE IF NOT EXISTS forms (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL,
    fields     TEXT NOT NULL DEFAULT '[]',
    settings   TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  -- Saved before any email is tried, so a mail failure never loses a message.
  CREATE TABLE IF NOT EXISTS form_submissions (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    form_id    INTEGER NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
    data       TEXT NOT NULL,
    page       TEXT,
    ip         TEXT,
    mail       TEXT,
    read       INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS form_submissions_form ON form_submissions(form_id, id);
  CREATE INDEX IF NOT EXISTS form_submissions_ip ON form_submissions(ip, created_at);

  -- Access keys let a script (or Claude) use the admin API without a password (src/keys.js).
  -- Only a SHA-256 of the key is kept; hint is its last 4 characters, to tell keys apart.
  CREATE TABLE IF NOT EXISTS access_keys (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name         TEXT NOT NULL,
    hash         TEXT NOT NULL UNIQUE,
    hint         TEXT NOT NULL,
    can_publish  INTEGER NOT NULL DEFAULT 0,
    created_at   TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at   TEXT NOT NULL,
    last_used_at TEXT,
    last_used_ip TEXT
  );
`);
// Two-factor secret, encrypted with SESSION_SECRET (see security.js seal); NULL when 2FA is off.
if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'totp_secret')) {
  db.exec('ALTER TABLE users ADD COLUMN totp_secret TEXT');
}
// Last 30-second 2FA step used to sign in, so a code (or an older one) cannot be replayed.
if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'totp_last_step')) {
  db.exec('ALTER TABLE users ADD COLUMN totp_last_step INTEGER');
}
// Drafts: unpublished edits of a page, as JSON of DRAFT_FIELDS. draft_rev goes up on every draft
// save, discard and publish, so an editor working from an older state can be told before it overwrites.
for (const [col, type] of [['draft', 'TEXT'], ['draft_rev', 'INTEGER NOT NULL DEFAULT 0'], ['draft_author', 'TEXT'], ['draft_updated_at', 'TEXT']]) {
  if (!db.prepare('PRAGMA table_info(pages)').all().some((c) => c.name === col)) db.exec(`ALTER TABLE pages ADD COLUMN ${col} ${type}`);
}
// Who a form message was emailed to ("To: …; CC: …; Automatic reply: …"), shown in Messages.
if (!db.prepare('PRAGMA table_info(form_submissions)').all().some((c) => c.name === 'mail_to')) {
  db.exec('ALTER TABLE form_submissions ADD COLUMN mail_to TEXT');
}
db.prepare("DELETE FROM login_log WHERE created_at < datetime('now', '-90 days')").run();

export function tx(fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

// ---------- settings ----------

export function getSetting(key, fallback = null) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

export function setSetting(key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, value);
}

export function getSettings() {
  const out = {};
  for (const row of db.prepare('SELECT key, value FROM settings').all()) out[row.key] = row.value;
  return out;
}

// The key that signs login cookies and encrypts 2FA secrets lives outside the database (.env), so a
// copied database cannot be used to forge logins. Development falls back to a key in the database.
export function getSessionSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  // The live site without SESSION_SECRET in .env: a key made once and kept in its own file next to the
  // database (never inside it, and not in the database backups), so the site starts with no setup.
  if (process.env.NODE_ENV === 'production') {
    const file = path.join(path.dirname(DB_FILE), '.session-secret');
    if (!fs.existsSync(file)) {
      fs.writeFileSync(file, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
      console.warn(`SESSION_SECRET is not set; made one and saved it in ${file}. Keep a copy of that file with your backups of .env.`);
    }
    return (process.env.SESSION_SECRET = fs.readFileSync(file, 'utf8').trim());
  }
  let secret = getSetting('session_secret');
  if (!secret) {
    secret = crypto.randomBytes(32).toString('hex');
    setSetting('session_secret', secret);
  }
  console.warn('Warning: SESSION_SECRET is not set; using a development key stored in the database. Run `npm run secrets`.');
  return secret;
}

// Keys of the site shell that the admin can edit under "Global layout".
export const GLOBAL_KEYS = ['head', 'header', 'footer', 'default_tail', 'container_open', 'html_attrs', 'body_attrs'];

// ---------- pages ----------

function hydrate(row) {
  if (!row) return null;
  return { ...row, blocks: JSON.parse(row.blocks || '[]'), draft: row.draft ? JSON.parse(row.draft) : null };
}

// The live content of a page, as stored in a revision.
export function pageSnapshot(p) {
  const { id, created_at, updated_at, draft, draft_rev, draft_author, draft_updated_at, ...rest } = p;
  return rest;
}

// What a page draft holds. Visibility (status) is not drafted: Publish and Unpublish change it directly.
export const DRAFT_FIELDS = ['title', 'slug', 'blocks', 'tail', 'after', 'head_override', 'header_override', 'footer_override', 'container_open'];

export function setDraft(id, draft, author) {
  db.prepare(`UPDATE pages SET draft = ?, draft_rev = draft_rev + 1, draft_author = ?, draft_updated_at = datetime('now')
    WHERE id = ?`).run(JSON.stringify(draft), author || null, id);
}

export function clearDraft(id) {
  db.prepare('UPDATE pages SET draft = NULL, draft_rev = draft_rev + 1, draft_author = NULL, draft_updated_at = NULL WHERE id = ?').run(id);
}

// Unpublished header/footer edits: { data: {header?, footer?}, base: live values when drafting began, rev, author, updated_at }.
export function getGlobalsDraft() {
  return JSON.parse(getSetting('globals_draft', 'null')) || { data: null, base: {}, rev: Number(getSetting('globals_draft_rev', '0')) };
}

export function setGlobalsDraft(data, author) {
  const cur = getGlobalsDraft();
  const base = { ...cur.base };
  for (const k of Object.keys(data)) if (!(k in base)) base[k] = getSetting(k, '');
  const rev = cur.rev + 1;
  setSetting('globals_draft', JSON.stringify({ data: { ...cur.data, ...data }, base, rev, author: author || null, updated_at: new Date().toISOString() }));
  setSetting('globals_draft_rev', String(rev));
  return rev;
}

export function clearGlobalsDraft() {
  const rev = getGlobalsDraft().rev + 1;
  db.prepare("DELETE FROM settings WHERE key = 'globals_draft'").run();
  setSetting('globals_draft_rev', String(rev));
}

export function normalizeSlug(slug) {
  return String(slug || '')
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .replace(/\/{2,}/g, '/')
    .toLowerCase();
}

export function listPages() {
  return db.prepare('SELECT id, slug, title, status, updated_at, draft_author, draft_updated_at FROM pages ORDER BY slug = \'\' DESC, slug').all();
}

export function getPage(id) {
  return hydrate(db.prepare('SELECT * FROM pages WHERE id = ?').get(id));
}

export function getPageBySlug(slug) {
  return hydrate(db.prepare('SELECT * FROM pages WHERE slug = ?').get(normalizeSlug(slug)));
}

const PAGE_FIELDS = ['slug', 'title', 'status', 'blocks', 'tail', 'after', 'head_override', 'header_override',
  'footer_override', 'container_open', 'source_url'];

function pageParams(page) {
  return PAGE_FIELDS.map((f) => {
    if (f === 'blocks') return JSON.stringify(page.blocks || []);
    if (f === 'slug') return normalizeSlug(page.slug);
    const v = page[f];
    if (v === undefined) return f.endsWith('_override') || f === 'container_open' || f === 'source_url' ? null : '';
    return v;
  });
}

export function createPage(page) {
  const cols = PAGE_FIELDS.join(', ');
  const marks = PAGE_FIELDS.map(() => '?').join(', ');
  const info = db.prepare(`INSERT INTO pages (${cols}) VALUES (${marks})`).run(...pageParams({ status: 'published', ...page }));
  return getPage(Number(info.lastInsertRowid));
}

export function upsertPageBySlug(page) {
  const existing = getPageBySlug(page.slug);
  if (!existing) return createPage(page);
  updatePage(existing.id, page);
  return getPage(existing.id);
}

export function updatePage(id, page) {
  const sets = PAGE_FIELDS.map((f) => `${f} = ?`).join(', ');
  db.prepare(`UPDATE pages SET ${sets}, updated_at = datetime('now') WHERE id = ?`).run(...pageParams(page), id);
}

export function deletePage(id) {
  db.prepare('DELETE FROM pages WHERE id = ?').run(id);
  db.prepare('DELETE FROM revisions WHERE scope = ?').run(`page:${id}`);
}

// ---------- revisions ----------

const MAX_REVISIONS = 50;

export function addRevision(scope, data, author) {
  db.prepare('INSERT INTO revisions (scope, data, author) VALUES (?, ?, ?)').run(scope, JSON.stringify(data), author || null);
  db.prepare(`DELETE FROM revisions WHERE scope = ? AND id NOT IN
    (SELECT id FROM revisions WHERE scope = ? ORDER BY id DESC LIMIT ${MAX_REVISIONS})`).run(scope, scope);
}

export function listRevisions(scope) {
  return db.prepare('SELECT id, scope, author, created_at FROM revisions WHERE scope = ? ORDER BY id DESC').all(scope);
}

export function getRevision(id) {
  const row = db.prepare('SELECT * FROM revisions WHERE id = ?').get(id);
  return row ? { ...row, data: JSON.parse(row.data) } : null;
}

// ---------- media ----------

const MIME = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  avif: 'image/avif', ico: 'image/x-icon', bmp: 'image/bmp',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', m4v: 'video/mp4', ogv: 'video/ogg',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4',
  pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  csv: 'text/csv', txt: 'text/plain', zip: 'application/zip',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', eot: 'application/vnd.ms-fontobject',
  css: 'text/css', js: 'text/javascript', json: 'application/json',
};

export function mimeFor(file) {
  const ext = path.extname(file).slice(1).toLowerCase();
  return MIME[ext] || 'application/octet-stream';
}

export function registerMedia(url, size) {
  db.prepare(`INSERT INTO media (url, mime, size) VALUES (?, ?, ?)
    ON CONFLICT(url) DO UPDATE SET size = excluded.size`).run(url, mimeFor(url), size ?? null);
  return db.prepare('SELECT * FROM media WHERE url = ?').get(url);
}

export function listMedia({ q = '', type = '' } = {}) {
  let sql = 'SELECT * FROM media WHERE 1 = 1';
  const params = [];
  if (q) { sql += ' AND (url LIKE ? OR alt LIKE ?)'; params.push(`%${q}%`, `%${q}%`); }
  if (type === 'image' || type === 'video' || type === 'audio') { sql += ' AND mime LIKE ?'; params.push(`${type}/%`); }
  else if (type === 'document') { sql += " AND (mime LIKE 'application/%' OR mime LIKE 'text/%') AND mime NOT IN ('text/css','text/javascript','application/json')"; }
  sql += ' ORDER BY id DESC';
  return db.prepare(sql).all(...params);
}

// ---------- users ----------

export function countUsers() {
  return db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
}
