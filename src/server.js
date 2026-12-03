import { IS_PROD, SECURE } from './env.js';
import express from 'express';
import session from 'express-session';
import multer from 'multer';
import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  DRAFT_FIELDS, GLOBAL_KEYS, PUBLIC_DIR, ROOT, UPLOADS_DIR, addRevision, clearDraft, clearGlobalsDraft, countUsers,
  createPage, db, deletePage, getGlobalsDraft, getPage, getPageBySlug, getRevision, getSessionSecret, getSetting,
  getSettings, listMedia, listPages, listRevisions, normalizeSlug, pageSnapshot, registerMedia, setDraft,
  setGlobalsDraft, setSetting, tx, updatePage,
} from './db.js';
import compression from 'compression';
import { assemble, escapeHtml, pageText, safeSlice } from './render.js';
import { optimizeHtml } from './perf.js';
import { menuError, readMenu, writeMenu } from './menu.js';
import { siteMap } from './sitemap.js';
import { PAGE_TEMPLATES, templateFor } from './templates.js';
import { getManifest, onManifestChange, optimizeImage, refreshStylesheets } from './optimize.js';
import { checkPassword, newTotpSecret, otpauthUrl, seal, totpStep, unseal, verifyTotp } from './security.js';
import { removeFile, syncFile } from './cdn.js';
import {
  FORM_SCRIPT, checkToken, createForm, normalizeForm, deleteForm, formToken, formUsage, getForm, listForms, renderForm, submissionsCsv,
  updateForm, validateSubmission,
} from './forms.js';
import { deliverSubmission, getMailSettings, mailReady, sendMail, setMailSettings } from './mail.js';
import { bearerKey, createKey, deleteKey, keyRateLimited, keyRefusal, listKeys, userForKey } from './keys.js';

const PORT = Number(process.env.PORT || 3000);
const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB || 500);
const SECRET = getSessionSecret();
const app = express();
app.disable('x-powered-by');
// Only trust X-Forwarded-For when a reverse proxy really sits in front (TRUST_PROXY=1); otherwise
// anyone could fake their IP and dodge the login limits.
app.set('trust proxy', process.env.TRUST_PROXY ? (Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY) : false);
app.use(compression());

app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  });
  if (SECURE === true || (SECURE === 'auto' && req.secure)) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
});

// The admin may only run its own code and CodeMirror; the page preview (an inline frame of this
// document) still needs site styles, fonts, images and embedded videos from other hosts.
const ADMIN_CSP = [
  "default-src 'self'",
  // Only the pinned CodeMirror folder: all of cdnjs would include libraries known to bypass a CSP.
  "script-src 'self' https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/",
  "style-src 'self' 'unsafe-inline' https:",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "font-src 'self' data: https:",
  "frame-src 'self' https:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

// Rendered public pages are cached in memory and dropped whenever content changes.
const pageCache = new Map();
const clearPageCache = () => pageCache.clear();
onManifestChange(clearPageCache);

// ---------- sessions (stored in SQLite so logins survive restarts) ----------

class SqliteStore extends session.Store {
  get(sid, cb) {
    const row = db.prepare('SELECT data, expires FROM sessions WHERE sid = ?').get(sid);
    if (!row) return cb(null, null);
    if (row.expires < Date.now()) { this.destroy(sid, () => {}); return cb(null, null); }
    cb(null, JSON.parse(row.data));
  }
  set(sid, sess, cb) {
    const expires = sess.cookie?.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + 86400000;
    db.prepare('INSERT INTO sessions (sid, data, expires) VALUES (?, ?, ?) ON CONFLICT(sid) DO UPDATE SET data = excluded.data, expires = excluded.expires')
      .run(sid, JSON.stringify(sess), expires);
    cb?.(null);
  }
  destroy(sid, cb) {
    db.prepare('DELETE FROM sessions WHERE sid = ?').run(sid);
    cb?.(null);
  }
  touch(sid, sess, cb) { this.set(sid, sess, cb); }
}
db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now());

app.use(session({
  name: 'cms.sid',
  store: new SqliteStore(),
  secret: SECRET,
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    httpOnly: true,
    sameSite: 'strict',
    secure: SECURE,
    maxAge: 7 * 24 * 3600 * 1000,
  },
}));

// ---------- admin SPA ----------

const adminHeaders = (res) => res.set({ 'Content-Security-Policy': ADMIN_CSP, 'Cache-Control': 'no-cache' });
app.use('/admin-assets', express.static(path.join(ROOT, 'admin'), { index: false, setHeaders: adminHeaders }));
app.get(['/admin', '/admin/*'], (_req, res) => { adminHeaders(res); res.sendFile(path.join(ROOT, 'admin', 'index.html')); });

// ---------- API ----------

const api = express.Router();
// Signed-out visitors may only send small bodies; the 25 MB page-content limit applies after sign-in.
const smallJson = express.json({ limit: '100kb' });
// Express 4 does not catch rejected promises: without this a throwing async route hangs the request and can stop the server.
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);
api.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

// Every user is a full admin; the site is capped at this many so logins stay few and accountable.
const MAX_ADMINS = 5;

// Limits: 5 wrong passwords for one username from one IP lock that pair for 15 minutes; 20 failures
// from one IP block that IP. The lock is per pair so a stranger cannot lock a real admin out from
// another network; strong passwords and 2FA carry the weight against guessing spread over many IPs.
const LOCK_MINUTES = 15;
function loginBlocked(username, ip) {
  const window = `-${LOCK_MINUTES} minutes`;
  const ipFails = db.prepare("SELECT COUNT(*) n FROM login_log WHERE ip = ? AND ok = 0 AND created_at > datetime('now', ?)").get(ip, window).n;
  if (ipFails >= 20) return `Too many failed sign-ins from your network. Try again in ${LOCK_MINUTES} minutes.`;
  const userFails = db.prepare(`SELECT COUNT(*) n FROM login_log WHERE username = ? AND ip = ? AND ok = 0 AND created_at > datetime('now', ?)
    AND id > COALESCE((SELECT MAX(id) FROM login_log WHERE username = ? AND ip = ? AND ok = 1), 0)`).get(username, ip, window, username, ip).n;
  if (userFails >= 5) return `This account is locked for ${LOCK_MINUTES} minutes after too many wrong passwords.`;
  return null;
}

// Behind a proxy without TRUST_PROXY every visitor shares the proxy's IP, so one attacker's failures would block everyone.
let proxyWarned = !!process.env.TRUST_PROXY;
function warnProxy(req) {
  if (proxyWarned || !req.get('X-Forwarded-For')) return;
  proxyWarned = true;
  console.warn('Warning: requests arrive through a proxy (X-Forwarded-For) but TRUST_PROXY is not set. Set TRUST_PROXY=1 so sign-in limits apply per visitor.');
}

// On the live site the first admin can only be created with SETUP_TOKEN from .env, so a stranger who
// reaches a fresh install first cannot claim it. A token that is set is always required, so a server
// where NODE_ENV=production was forgotten is still protected.
const needsSetupKey = () => IS_PROD || !!process.env.SETUP_TOKEN;
function setupRefused(req) {
  if (!needsSetupKey()) return null;
  const want = process.env.SETUP_TOKEN || '';
  if (!want) return 'Setup is disabled: set SETUP_TOKEN in the server\'s .env, restart, and enter it here.';
  const got = Buffer.from(typeof req.body?.token === 'string' ? req.body.token : '');
  const ok = got.length === Buffer.byteLength(want) && crypto.timingSafeEqual(got, Buffer.from(want));
  return ok ? null : 'Setup key is wrong';
}
const logLogin = (username, ip, ok, note = null) => db.prepare('INSERT INTO login_log (username, ip, ok, note) VALUES (?, ?, ?, ?)').run(username, ip, ok ? 1 : 0, note).lastInsertRowid;

function currentUser(req) {
  if (!req.session.userId) return null;
  const u = db.prepare('SELECT id, username, created_at, totp_secret FROM users WHERE id = ?').get(req.session.userId);
  if (!u) return null;
  const { totp_secret, ...user } = u;
  return { ...user, twoFactor: !!totp_secret, mustChangePassword: !!req.session.weakPassword };
}

// A weak password still signs in, but only to change it: everything else is refused until then.
const WEAK_ALLOWED = new Set(['/me', '/me/password', '/logout']);
function requireAuth(req, res, next) {
  // An access key (src/keys.js) replaces the sign-in for this one request; it never touches the session.
  if (bearerKey(req)) {
    const user = userForKey(bearerKey(req), req.ip);
    if (!user) return res.status(401).json({ error: 'Access key is wrong, cancelled or expired' });
    if (keyRateLimited(user.key.id)) return res.status(429).json({ error: 'Too many requests with this key. Wait a minute.' });
    const refused = keyRefusal(req.method, req.path, user.key.canPublish);
    if (refused) return res.status(403).json({ error: refused });
    req.user = user;
    return next();
  }
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: 'Not logged in' });
  if (user.mustChangePassword && !WEAK_ALLOWED.has(req.path)) return res.status(403).json({ error: 'Please change your password first.' });
  req.user = user;
  next();
}

// State-changing requests must be JSON or multipart sent by our own UI (SameSite=strict cookie covers the rest).
// A request with an access key carries no cookie, so another site cannot forge it and the header is not needed.
api.use((req, res, next) => {
  if (['POST', 'PUT', 'DELETE'].includes(req.method) && req.get('X-Requested-With') !== 'cms' && !bearerKey(req)) {
    return res.status(403).json({ error: 'Missing X-Requested-With header' });
  }
  if (req.method !== 'GET') res.on('finish', clearPageCache);
  next();
});

api.get('/me', (req, res) => {
  const needsSetup = countUsers() === 0;
  // With an access key this answers "does my key work, and what may it do?".
  const user = bearerKey(req) ? userForKey(bearerKey(req), req.ip) : currentUser(req);
  res.json({ user, needsSetup, setupKey: needsSetup && needsSetupKey(), imported: !!getSetting('imported_at') });
});

api.post('/setup', smallJson, wrap(async (req, res) => {
  if (countUsers() > 0) return res.status(400).json({ error: 'Setup already done' });
  const refused = setupRefused(req);
  if (refused) return res.status(403).json({ error: refused });
  const { username, password } = req.body || {};
  if (!String(username || '').trim()) return res.status(400).json({ error: 'Username is required' });
  const weak = checkPassword(password, username);
  if (weak) return res.status(400).json({ error: weak });
  const hash = await bcrypt.hash(password, 12);
  // Checked again after the slow hash: several simultaneous setup requests must not each create an admin.
  if (countUsers() > 0) return res.status(400).json({ error: 'Setup already done' });
  const info = db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)').run(String(username).trim(), hash);
  req.session.regenerate(() => {
    req.session.userId = Number(info.lastInsertRowid);
    res.json({ ok: true });
  });
}));

// Compared against when the username does not exist, so both cases take the same time.
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 12);

api.post('/login', smallJson, wrap(async (req, res) => {
  warnProxy(req);
  const { password, code } = req.body || {};
  const username = String(req.body?.username || '').trim().slice(0, 100);
  const blocked = loginBlocked(username, req.ip);
  if (blocked) return res.status(429).json({ error: blocked });
  // Counted as a failure before the slow password check, so a burst of parallel guesses cannot all
  // slip in under the limit; the entry is corrected below once the outcome is known.
  const attempt = logLogin(username, req.ip, false, 'wrong password');
  const forget = () => db.prepare('DELETE FROM login_log WHERE id = ?').run(attempt);
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  const passOk = await bcrypt.compare(String(password || ''), user?.password_hash || DUMMY_HASH);
  if (!user || !passOk) return res.status(401).json({ error: 'Invalid username or password' });
  if (user.totp_secret) {
    if (!code) { forget(); return res.status(401).json({ error: 'Enter the 6-digit code from your authenticator app', needCode: true }); }
    let secret;
    try { secret = unseal(user.totp_secret, SECRET); } catch {
      forget();
      return res.status(500).json({ error: 'Two-factor key cannot be read (the server key changed). Ask another admin to turn off two-factor for you.' });
    }
    // Each 30-second code works once, and never an older one after a newer one: the last used step is
    // stored with the user (survives restarts), and the conditional update lets only one parallel request win.
    const step = totpStep(secret, code);
    const fresh = step !== null && db.prepare('UPDATE users SET totp_last_step = ? WHERE id = ? AND (totp_last_step IS NULL OR totp_last_step < ?)')
      .run(step, user.id, step).changes === 1;
    if (!fresh) {
      db.prepare("UPDATE login_log SET note = 'wrong 2FA code' WHERE id = ?").run(attempt);
      return res.status(401).json({ error: 'That code is not right. Check your authenticator app and try again.', needCode: true });
    }
  }
  db.prepare('UPDATE login_log SET ok = 1, note = NULL WHERE id = ?').run(attempt);
  const weak = !!checkPassword(password, username);
  req.session.regenerate(() => {
    req.session.userId = user.id;
    if (weak) req.session.weakPassword = true;
    res.json({ ok: true, mustChangePassword: weak });
  });
}));

api.post('/logout', smallJson, (req, res) => req.session.destroy(() => res.json({ ok: true })));

api.use(requireAuth);
api.use(express.json({ limit: '25mb' }));

// --- pages ---

function invalidateSearch() { searchIndex = null; }

// Applies the editable fields in body on top of base. Returns the result, or { error } for bad input.
function mergePageFields(base, body, keys, pageId) {
  const next = { ...base };
  for (const k of keys) if (k in body) next[k] = body[k];
  if ('slug' in body) {
    next.slug = normalizeSlug(body.slug);
    const clash = getPageBySlug(next.slug);
    if (clash && clash.id !== pageId) return { error: `URL /${next.slug} is used by another page` };
  }
  if (!Array.isArray(next.blocks)) return { error: 'blocks must be an array' };
  for (const k of keys) {
    if (k === 'blocks' || k === 'slug') continue;
    const nullable = k.endsWith('_override') || k === 'container_open';
    if (typeof next[k] !== 'string' && !(nullable && next[k] == null)) return { error: `${k} must be text` };
  }
  return next;
}

const draftOf = (p) => Object.fromEntries(DRAFT_FIELDS.map((k) => [k, p[k]]));
const draftInfo = (p) => ({ draft_rev: p.draft_rev, draft_author: p.draft_author, draft_updated_at: p.draft_updated_at });

// The editor sends the draft revision it started from. A mismatch means someone else saved, published
// or discarded in between; the editor then asks whether to load their version or overwrite it (force).
function staleDraft(res, body, current, who) {
  if (body.force || Number(body.rev) === current) return false;
  res.status(409).json({ error: 'conflict', ...who });
  return true;
}

api.get('/pages', (_req, res) => res.json(listPages()));

// Pages screen and map: each page's thumbnail, preview text, place in the menu and links in and out (src/sitemap.js).
api.get('/sitemap', (req, res) => {
  const rows = db.prepare('SELECT * FROM pages ORDER BY slug = \'\' DESC, slug').all()
    .map((r) => ({ ...r, blocks: JSON.parse(r.blocks || '[]'), draft: r.draft ? JSON.parse(r.draft) : null }));
  const hosts = [req.get('host')];
  try { hosts.push(new URL(getSetting('source_origin')).host); } catch { /* no source site recorded */ }
  const images = getManifest().images || {};
  // The small WebP copy where there is one, so the screen does not load dozens of full-size originals.
  const thumbFor = (url) => {
    let key = url;
    try { key = decodeURIComponent(url).split('/').map(encodeURIComponent).join('/'); } catch { /* keep as written */ }
    return images[url]?.url || images[key]?.url || url;
  };
  res.json(siteMap({ pages: rows, header: getSetting('header', ''), footer: getSetting('footer', ''), hosts, thumbFor }));
});

api.get('/pages/:id', (req, res) => {
  const page = getPage(req.params.id);
  if (!page) return res.status(404).json({ error: 'Page not found' });
  const s = getSettings();
  const gd = getGlobalsDraft();
  res.json({ page, globals: { header: s.header || '', footer: s.footer || '', head: s.head || '', draft: gd.data, draft_rev: gd.rev, draft_author: gd.author } });
});

api.put('/pages/:id/draft', (req, res) => {
  const page = getPage(req.params.id);
  if (!page) return res.status(404).json({ error: 'Page not found' });
  const body = req.body || {};
  if (staleDraft(res, body, page.draft_rev, draftInfo(page))) return;
  const next = mergePageFields(page.draft ?? draftOf(page), body.page || {}, DRAFT_FIELDS, page.id);
  if (next.error) return res.status(400).json(next);
  setDraft(page.id, draftOf(next), req.user.username);
  res.json(draftInfo(getPage(page.id)));
});

api.delete('/pages/:id/draft', (req, res) => {
  const page = getPage(req.params.id);
  if (!page) return res.status(404).json({ error: 'Page not found' });
  clearDraft(page.id);
  res.json(draftInfo(getPage(page.id)));
});

// Publish: the draft becomes the live page (the previous live version goes to History) and the page
// becomes visible. With { globals: true } pending header/footer changes go live too.
api.post('/pages/:id/publish', (req, res) => {
  const page = getPage(req.params.id);
  if (!page) return res.status(404).json({ error: 'Page not found' });
  const body = req.body || {};
  if (staleDraft(res, body, page.draft_rev, draftInfo(page))) return;
  const gd = getGlobalsDraft();
  const globals = body.globals && gd.data ? gd.data : null;
  const clash = globals && globalsClash(gd);
  if (clash) return res.status(409).json({ error: clash });
  if (page.draft?.slug != null) {
    const clash = getPageBySlug(page.draft.slug);
    if (clash && clash.id !== page.id) return res.status(400).json({ error: `URL /${page.draft.slug} is used by another page` });
  }
  tx(() => {
    if (page.draft || page.status !== 'published') {
      addRevision(`page:${page.id}`, pageSnapshot(page), req.user.username);
      updatePage(page.id, { ...pageSnapshot(page), ...(page.draft || {}), status: 'published' });
    }
    if (page.draft) clearDraft(page.id);
    if (globals) applyGlobalsDraft(gd, req.user.username);
  });
  invalidateSearch();
  res.json(getPage(page.id));
});

// Pending header/footer edits whose live version changed meanwhile cannot be published (they were made on an older copy).
function globalsClash(gd) {
  const changed = Object.keys(gd.data || {}).filter((k) => getSetting(k, '') !== gd.base[k]);
  return changed.length ? `The shared ${changed.join(' and ')} was changed elsewhere after these edits began. Discard the draft and make the edits again.` : null;
}

// Inside a transaction: the header/footer draft goes live, the previous version goes to History.
function applyGlobalsDraft(gd, author) {
  addRevision('globals', Object.fromEntries(GLOBAL_KEYS.map((k) => [k, getSetting(k, '')])), author);
  for (const [k, v] of Object.entries(gd.data)) setSetting(k, v);
  clearGlobalsDraft();
}

// Hides a page from visitors right away. Its content and any draft stay as they are.
api.post('/pages/:id/unpublish', (req, res) => {
  const page = getPage(req.params.id);
  if (!page) return res.status(404).json({ error: 'Page not found' });
  if (page.slug === '') return res.status(400).json({ error: 'The homepage cannot be hidden' });
  updatePage(page.id, { ...pageSnapshot(page), status: 'draft' });
  invalidateSearch();
  res.json(getPage(page.id));
});

// The starting layouts "New page" offers (src/templates.js).
api.get('/page-templates', (_req, res) => res.json(PAGE_TEMPLATES.map(({ id, name, description }) => ({ id, name, description }))));

api.post('/pages', (req, res) => {
  const { title, slug, from, template, name } = req.body || {};
  const clean = normalizeSlug(slug ?? title ?? '').replace(/[^a-z0-9/_-]+/g, '-');
  if (getPageBySlug(clean)) return res.status(400).json({ error: `A page with URL /${clean} already exists` });
  let base = { blocks: [], tail: getSetting('default_tail', '') };
  const tpl = !from && template ? templateFor(template) : null;
  if (template && !from && !tpl) return res.status(400).json({ error: 'Unknown page layout' });
  // name: the page's short name for its heading and breadcrumbs ("Events"); the title is the longer SEO title.
  if (tpl) base.blocks = tpl.blocks(String(name || title || clean).slice(0, 120));
  if (from) {
    const src = getPage(from);
    if (!src) return res.status(404).json({ error: 'Source page not found' });
    base = pageSnapshot(src);
    base.blocks = base.blocks.map((b) => ({ ...b, id: crypto.randomBytes(5).toString('hex') }));
  }
  const page = createPage({ ...base, slug: clean, title: title || clean, status: 'draft', source_url: null });
  invalidateSearch();
  res.json(page);
});

api.put('/pages/:id', (req, res) => {
  const existing = getPage(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Page not found' });
  const next = mergePageFields(pageSnapshot(existing), req.body || {}, [...DRAFT_FIELDS, 'status'], existing.id);
  if (next.error) return res.status(400).json(next);
  tx(() => {
    addRevision(`page:${existing.id}`, pageSnapshot(existing), req.user.username);
    updatePage(existing.id, next);
  });
  invalidateSearch();
  res.json(getPage(existing.id));
});

api.delete('/pages/:id', (req, res) => {
  const page = getPage(req.params.id);
  if (!page) return res.status(404).json({ error: 'Page not found' });
  if (page.slug === '') return res.status(400).json({ error: 'The homepage cannot be deleted' });
  deletePage(page.id);
  invalidateSearch();
  res.json({ ok: true });
});

api.get('/pages/:id/revisions', (req, res) => res.json(listRevisions(`page:${req.params.id}`)));

api.post('/revisions/:id/restore', (req, res) => {
  const rev = getRevision(req.params.id);
  if (!rev) return res.status(404).json({ error: 'Revision not found' });
  if (rev.scope.startsWith('page:')) {
    const id = Number(rev.scope.slice(5));
    const page = getPage(id);
    if (!page) return res.status(404).json({ error: 'Page no longer exists' });
    // An old version comes back as the draft; nothing changes for visitors until it is published.
    setDraft(id, { ...draftOf({ ...rev.data, slug: (page.draft ?? page).slug }), blocks: rev.data.blocks || [] }, req.user.username);
  } else if (rev.scope.startsWith('form:')) {
    // Forms have no drafts: like any form save, the old version is live at once (and the current one goes to History).
    try {
      if (!updateForm(Number(rev.scope.slice(5)), rev.data, req.user.username)) return res.status(404).json({ error: 'Form no longer exists' });
    } catch (err) { return res.status(400).json({ error: err.message }); }
  } else if (rev.scope === 'globals') {
    // Like pages: the old version comes back as the shared header/footer draft, live only once published.
    const data = Object.fromEntries(GLOBAL_KEYS.filter((k) => typeof rev.data[k] === 'string' && rev.data[k] !== getSetting(k, '')).map((k) => [k, rev.data[k]]));
    if (Object.keys(data).length) setGlobalsDraft(data, req.user.username);
  }
  invalidateSearch();
  res.json({ ok: true });
});

// Block library: every block on every page, for "add block from another page".
api.get('/blocks', (_req, res) => {
  const rows = db.prepare('SELECT id, slug, title, blocks FROM pages ORDER BY slug').all();
  res.json(rows.map((r) => ({
    pageId: r.id, slug: r.slug, title: r.title,
    blocks: JSON.parse(r.blocks).map((b) => ({ id: b.id, label: b.label, type: b.type, html: b.html })),
  })));
});

// --- editor preview ---

api.post('/render-edit', (req, res) => {
  const { page, header, footer } = req.body || {};
  if (!page) return res.status(400).json({ error: 'page required' });
  const base = `${req.protocol}://${req.get('host')}/`;
  res.type('html').send(withForms(optimizeHtml(assemble(page, getSettings(), { edit: true, base, header, footer }), { edit: true }), { edit: true }));
});

// --- forms ---

const formRow = (f) => {
  const counts = db.prepare('SELECT COUNT(*) total, SUM(read = 0) unread FROM form_submissions WHERE form_id = ?').get(f.id);
  return { ...f, usage: formUsage(f.id), total: counts.total, unread: counts.unread || 0 };
};
const formError = (res, err) => {
  if (err.status === 409) return res.status(409).json({ error: err.message, pages: err.pages });
  return res.status(400).json({ error: err.message });
};

api.get('/forms', (_req, res) => res.json(listForms().map(formRow)));
api.post('/forms', (req, res) => {
  try { res.json({ id: createForm(req.body, req.user.username) }); } catch (err) { formError(res, err); }
});
api.get('/forms/:id', (req, res) => {
  const f = getForm(req.params.id);
  if (!f) return res.status(404).json({ error: 'Form not found' });
  res.json({ ...formRow(f), revisions: listRevisions(`form:${f.id}`) });
});
api.put('/forms/:id', (req, res) => {
  try {
    const f = updateForm(req.params.id, req.body, req.user.username);
    if (!f) return res.status(404).json({ error: 'Form not found' });
    res.json(formRow(f));
  } catch (err) { formError(res, err); }
});
api.delete('/forms/:id', (req, res) => {
  try { deleteForm(req.params.id); res.json({ ok: true }); } catch (err) { formError(res, err); }
});
// How the form looks on the site, for the form editor's preview.
api.post('/forms/preview', (req, res) => {
  try {
    res.json({ html: renderForm({ id: 0, ...normalizeForm(req.body) }, { edit: true }) });
  } catch (err) { formError(res, err); }
});
// The saved form as the editor shows it (cannot be sent), for a freshly placed Form widget.
api.get('/forms/:id/render', (req, res) => {
  const f = getForm(req.params.id);
  if (!f) return res.status(404).json({ error: 'Form not found' });
  res.json({ id: f.id, name: f.name, html: renderForm(f, { edit: true }) });
});
api.get('/forms/:id/submissions', (req, res) => {
  res.json(db.prepare('SELECT id, form_id, data, page, mail, mail_to, read, created_at FROM form_submissions WHERE form_id = ? ORDER BY id DESC LIMIT 5000')
    .all(Number(req.params.id)).map((r) => ({ ...r, data: JSON.parse(r.data) })));
});
api.get('/forms/:id/submissions.csv', (req, res) => {
  const f = getForm(req.params.id);
  if (!f) return res.status(404).json({ error: 'Form not found' });
  const rows = db.prepare('SELECT data, page, mail, created_at FROM form_submissions WHERE form_id = ? ORDER BY id').all(f.id);
  const file = `${f.name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'form'}-submissions.csv`;
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${file}"` });
  res.send(`﻿${submissionsCsv(f, rows)}`); // the BOM makes Excel read Hindi and other non-English text correctly
});
// For the "Messages" count in the admin menu.
api.get('/submissions/unread', (_req, res) => res.json({ unread: db.prepare('SELECT COUNT(*) n FROM form_submissions WHERE read = 0').get().n }));
// Messages: everything sent through any form, newest first. ?form=ID, ?unread=1, ?q=words
api.get('/submissions', (req, res) => {
  const where = [];
  const args = [];
  if (/^\d+$/.test(String(req.query.form || ''))) { where.push('form_id = ?'); args.push(Number(req.query.form)); }
  if (req.query.unread === '1') where.push('read = 0');
  const q = String(req.query.q || '').trim().slice(0, 100);
  if (q) { where.push("data LIKE ? ESCAPE '\\'"); args.push(`%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`); }
  const rows = db.prepare(`SELECT id, form_id, data, page, mail, mail_to, read, created_at FROM form_submissions
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY id DESC LIMIT 1000`).all(...args)
    .map((r) => ({ ...r, data: JSON.parse(r.data) }));
  const forms = listForms().map((f) => ({ id: f.id, name: f.name, fields: f.fields.map(({ name, label, type }) => ({ name, label, type })) }));
  const unread = db.prepare('SELECT COUNT(*) n FROM form_submissions WHERE read = 0').get().n;
  res.json({ rows, forms, unread });
});
api.put('/submissions/:id', (req, res) => {
  db.prepare('UPDATE form_submissions SET read = ? WHERE id = ?').run(req.body?.read ? 1 : 0, Number(req.params.id));
  res.json({ ok: true });
});
api.delete('/submissions/:id', (req, res) => {
  db.prepare('DELETE FROM form_submissions WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});
api.get('/mail', (_req, res) => res.json({ ...getMailSettings(), ready: mailReady() }));
api.put('/mail', (req, res) => {
  try { setMailSettings(req.body || {}); res.json({ ...getMailSettings(), ready: mailReady() }); } catch (err) { formError(res, err); }
});
api.post('/mail/test', wrap(async (req, res) => {
  const to = String(req.body?.to || '').trim();
  try {
    await sendMail({ to, subject: 'Test email from the website', text: 'If you can read this, the website can send email.' });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: `Could not send: ${err.message}` });
  }
}));

// --- global layout ---

// The live shared layout, plus the unpublished draft of it (from this page, the menu editor or a page editor).
api.get('/globals', (_req, res) => {
  const gd = getGlobalsDraft();
  res.json({ ...Object.fromEntries(GLOBAL_KEYS.map((k) => [k, getSetting(k, '')])), draft: gd.data || null, draft_rev: gd.rev, draft_pending: !!gd.data, draft_author: gd.author || null, draft_updated_at: gd.updated_at || null });
});

api.get('/globals/revisions', (_req, res) => res.json(listRevisions('globals')));

// Shared layout edits (page editor, menu editor, Header, footer & head) wait here until published.
const DRAFT_GLOBALS = ['header', 'footer', 'head', 'default_tail'];
api.put('/globals/draft', (req, res) => {
  const body = req.body || {};
  const gd = getGlobalsDraft();
  if (staleDraft(res, body, gd.rev, { draft_rev: gd.rev, draft_author: gd.author, draft_updated_at: gd.updated_at })) return;
  const data = {};
  for (const k of DRAFT_GLOBALS) {
    if (k in (body.data || {})) {
      if (typeof body.data[k] !== 'string') return res.status(400).json({ error: `${k} must be text` });
      data[k] = body.data[k];
    }
  }
  res.json({ draft_rev: setGlobalsDraft(data, req.user.username) });
});

api.delete('/globals/draft', (_req, res) => {
  clearGlobalsDraft();
  res.json({ draft_rev: getGlobalsDraft().rev });
});

// Publishes pending header/footer edits on their own (e.g. from the menu editor).
api.post('/globals/publish', (req, res) => {
  const gd = getGlobalsDraft();
  if (staleDraft(res, req.body || {}, gd.rev, { draft_rev: gd.rev, draft_author: gd.author, draft_updated_at: gd.updated_at })) return;
  if (!gd.data) return res.status(400).json({ error: 'There are no unpublished header or footer changes' });
  const clash = globalsClash(gd);
  if (clash) return res.status(409).json({ error: clash });
  tx(() => applyGlobalsDraft(gd, req.user.username));
  invalidateSearch();
  res.json({ ok: true, draft_rev: getGlobalsDraft().rev });
});

// --- menu: the shared header's navigation as plain data (src/menu.js) ---

// The header the menu editor works on: the unpublished draft if there is one.
const workingHeader = () => getGlobalsDraft().data?.header ?? getSetting('header', '');

api.get('/menu', (_req, res) => {
  const gd = getGlobalsDraft();
  const menu = readMenu(workingHeader());
  if (!menu) return res.status(422).json({ error: 'The header does not have the usual menu layout, so it can only be edited as code (Header, footer & head).' });
  const custom = db.prepare('SELECT COUNT(*) AS n FROM pages WHERE header_override IS NOT NULL').get().n;
  res.json({ menu, draft: !!gd.data?.header, draft_rev: gd.rev, draft_author: gd.author || null, pagesWithOwnHeader: custom });
});

api.put('/menu', (req, res) => {
  const body = req.body || {};
  const gd = getGlobalsDraft();
  if (staleDraft(res, body, gd.rev, { draft_rev: gd.rev, draft_author: gd.author, draft_updated_at: gd.updated_at })) return;
  const error = menuError(body.menu);
  if (error) return res.status(400).json({ error });
  let header;
  try { header = writeMenu(workingHeader(), body.menu); } catch (err) { return res.status(422).json({ error: err.message }); }
  res.json({ draft_rev: setGlobalsDraft({ header }, req.user.username) });
});

// --- media ---

const ALLOWED_UPLOAD = /\.(jpe?g|png|gif|webp|svg|avif|ico|mp4|webm|mov|m4v|ogv|mp3|wav|ogg|m4a|pdf|docx?|xlsx?|pptx?|csv|txt|zip|woff2?|ttf|otf)$/i;

const upload = multer({
  storage: multer.diskStorage({
    destination(_req, _file, cb) {
      const d = new Date();
      const dir = path.join(UPLOADS_DIR, String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'));
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename(_req, file, cb) {
      const ext = path.extname(file.originalname).toLowerCase();
      const base = path.basename(file.originalname, path.extname(file.originalname))
        .normalize('NFKD').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'file';
      cb(null, `${base}-${crypto.randomBytes(3).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024, files: 50 },
  fileFilter(_req, file, cb) {
    if (ALLOWED_UPLOAD.test(file.originalname)) cb(null, true);
    else cb(new Error(`File type not allowed: ${file.originalname}`));
  },
});

function urlForDiskPath(p) {
  return '/' + path.relative(PUBLIC_DIR, p).split(path.sep).map(encodeURIComponent).join('/');
}

// thumb: the small WebP copy, so the library and pickers do not load hundreds of full-size originals.
api.get('/media', (req, res) => {
  const opt = getManifest().images || {};
  res.json(listMedia({ q: req.query.q || '', type: req.query.type || '' }).map((m) => (opt[m.url] ? { ...m, thumb: opt[m.url].url } : m)));
});

api.post('/media', (req, res, next) => {
  upload.array('files')(req, res, (err) => wrap(async () => {
    if (err) return res.status(400).json({ error: err.message });
    const items = (req.files || []).map((f) => registerMedia(urlForDiskPath(f.path), f.size));
    // Make the fast WebP copy right away so the new image is served optimized from the first view.
    for (const item of items) {
      const opt = await optimizeImage(item.url).catch(() => null);
      // CDN copies are best-effort: if S3 fails the site keeps serving the file itself.
      for (const u of [item.url, opt]) await syncFile(u).catch((e) => console.error(`CDN upload failed for ${u}: ${e.message}`));
    }
    res.json(items);
  })(req, res, next));
});

api.put('/media/:id', (req, res) => {
  db.prepare('UPDATE media SET alt = ? WHERE id = ?').run(String(req.body?.alt ?? ''), req.params.id);
  res.json(db.prepare('SELECT * FROM media WHERE id = ?').get(req.params.id));
});

function mediaUsage(url) {
  const needles = [url, decodeURIComponent(url)];
  const pages = db.prepare('SELECT id, slug, title, blocks, tail, after, head_override, header_override, footer_override FROM pages').all();
  const used = pages.filter((p) => needles.some((n) => [p.blocks, p.tail, p.after, p.head_override, p.header_override, p.footer_override].some((v) => v && v.includes(n))))
    .map((p) => ({ id: p.id, slug: p.slug, title: p.title }));
  const globals = GLOBAL_KEYS.filter((k) => needles.some((n) => (getSetting(k, '') || '').includes(n)));
  return { pages: used, globals };
}

api.get('/media/:id/usage', (req, res) => {
  const m = db.prepare('SELECT * FROM media WHERE id = ?').get(req.params.id);
  if (!m) return res.status(404).json({ error: 'Not found' });
  res.json(mediaUsage(m.url));
});

api.delete('/media/:id', wrap(async (req, res) => {
  const m = db.prepare('SELECT * FROM media WHERE id = ?').get(req.params.id);
  if (!m) return res.status(404).json({ error: 'Not found' });
  const disk = path.join(PUBLIC_DIR, ...decodeURIComponent(m.url).split('/').filter(Boolean));
  if (disk.startsWith(PUBLIC_DIR + path.sep) && fs.existsSync(disk)) fs.unlinkSync(disk);
  db.prepare('DELETE FROM media WHERE id = ?').run(m.id);
  const opt = getManifest().images[m.url]?.url;
  for (const u of [m.url, opt]) await removeFile(u).catch((e) => console.error(`CDN delete failed for ${u}: ${e.message}`));
  res.json({ ok: true });
}));

// Register files that were copied into public/wp-content/uploads by hand.
api.post('/media/rescan', (_req, res) => {
  let added = 0;
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (ALLOWED_UPLOAD.test(entry.name)) {
        const url = urlForDiskPath(full);
        if (!db.prepare('SELECT 1 FROM media WHERE url = ?').get(url)) added++;
        registerMedia(url, fs.statSync(full).size);
      }
    }
  };
  walk(UPLOADS_DIR);
  res.json({ added });
});

// --- users ---

api.get('/users', (_req, res) => res.json(db.prepare('SELECT id, username, created_at FROM users ORDER BY id').all()));

api.post('/users', wrap(async (req, res) => {
  const { password } = req.body || {};
  const username = String(req.body?.username || '').trim();
  if (!username) return res.status(400).json({ error: 'Username is required' });
  if (countUsers() >= MAX_ADMINS) return res.status(400).json({ error: `Maximum of ${MAX_ADMINS} admins reached. Delete one before adding another.` });
  const weak = checkPassword(password, username);
  if (weak) return res.status(400).json({ error: weak });
  if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) return res.status(400).json({ error: 'Username taken' });
  const hash = await bcrypt.hash(password, 12);
  // Checked again after the slow hash so simultaneous requests cannot exceed the admin cap.
  if (countUsers() >= MAX_ADMINS) return res.status(400).json({ error: `Maximum of ${MAX_ADMINS} admins reached. Delete one before adding another.` });
  if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) return res.status(400).json({ error: 'Username taken' });
  db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)').run(username, hash);
  res.json({ ok: true });
}));

api.delete('/users/:id', (req, res) => {
  if (Number(req.params.id) === req.user.id) return res.status(400).json({ error: 'You cannot delete yourself' });
  db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

api.put('/me/password', wrap(async (req, res) => {
  const { current, password } = req.body || {};
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!(await bcrypt.compare(String(current || ''), user.password_hash))) return res.status(400).json({ error: 'Current password is wrong' });
  const weak = checkPassword(password, user.username);
  if (weak) return res.status(400).json({ error: weak });
  if (password === current) return res.status(400).json({ error: 'Choose a different password from your current one' });
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await bcrypt.hash(password, 12), user.id);
  // Sign out every other session of this user; keep this one.
  for (const row of db.prepare('SELECT sid, data FROM sessions').all()) {
    if (row.sid !== req.sessionID && JSON.parse(row.data).userId === user.id) db.prepare('DELETE FROM sessions WHERE sid = ?').run(row.sid);
  }
  delete req.session.weakPassword;
  res.json({ ok: true });
}));

// --- two-factor sign-in (authenticator app codes) ---

api.post('/me/2fa/start', (req, res) => {
  // Replacing a working key must go through /disable, which asks for the password.
  if (req.user.twoFactor) return res.status(400).json({ error: 'Two-factor is already on. Turn it off first to set up a new device.' });
  const secret = newTotpSecret();
  req.session.pendingTotp = secret;
  res.json({ secret, url: otpauthUrl(secret, req.user.username, 'ACPET Admin') });
});

api.post('/me/2fa/enable', (req, res) => {
  const secret = req.session.pendingTotp;
  if (!secret) return res.status(400).json({ error: 'Start the setup again' });
  if (!verifyTotp(secret, req.body?.code)) return res.status(400).json({ error: 'That code is not right. Check the time on your phone and try the newest code.' });
  db.prepare('UPDATE users SET totp_secret = ?, totp_last_step = NULL WHERE id = ?').run(seal(secret, SECRET), req.user.id);
  delete req.session.pendingTotp;
  res.json({ ok: true });
});

api.post('/me/2fa/disable', wrap(async (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!(await bcrypt.compare(String(req.body?.password || ''), user.password_hash))) return res.status(400).json({ error: 'Password is wrong' });
  db.prepare('UPDATE users SET totp_secret = NULL, totp_last_step = NULL WHERE id = ?').run(user.id);
  res.json({ ok: true });
}));

// --- access keys (src/keys.js); only a person signed in can see, make or cancel them ---

api.get('/keys', (_req, res) => res.json(listKeys()));

api.post('/keys', (req, res) => {
  const { name, days, canPublish } = req.body || {};
  try {
    const { key, row } = createKey(req.user.id, { name, days: Number(days) || 90, canPublish: !!canPublish });
    res.json({ ...row, key });
  } catch (err) { res.status(400).json({ error: err.message }); }
});

api.delete('/keys/:id', (req, res) => {
  if (!deleteKey(Number(req.params.id))) return res.status(404).json({ error: 'Key not found' });
  res.json({ ok: true });
});

api.get('/login-log', (_req, res) => res.json(db.prepare('SELECT username, ip, ok, note, created_at FROM login_log ORDER BY id DESC LIMIT 100').all()));

api.use((err, _req, res, _next) => {
  // Bad requests (malformed JSON, body too large) keep their own status; real faults are logged
  // here and answered without internal details such as SQL errors or file paths.
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? 'Server error' : err.message });
});

app.use('/api', api);

// ---------- public site ----------

// Optimized files carry a content hash in their name, so they can be cached forever.
app.use('/_opt', express.static(path.join(PUBLIC_DIR, '_opt'), { index: false, immutable: true, maxAge: '365d' }));
app.use(express.static(PUBLIC_DIR, {
  index: false,
  maxAge: '7d',
  setHeaders(res, file) {
    // An uploaded SVG opened directly must not run scripts on this site (it could act as a signed-in admin).
    if (/\.svg$/i.test(file)) res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox");
  },
}));

// Assets that were not mirrored (e.g. imported with --no-assets) fall back to the source site.
app.get(/^\/wp-(content|includes)\//, (req, res) => {
  const origin = process.env.ASSET_FALLBACK_ORIGIN ?? getSetting('source_origin');
  let host = '';
  try { host = new URL(origin).host; } catch { /* no or bad origin: plain 404 */ }
  // Once this site takes over the source's address, a redirect there would point at itself, forever.
  if (host && host !== req.get('host')) return res.redirect(302, origin + req.originalUrl);
  res.status(404).end();
});

let searchIndex = null;
function search(q) {
  if (!searchIndex) {
    searchIndex = db.prepare("SELECT id FROM pages WHERE status = 'published'").all()
      .map(({ id }) => getPage(id))
      .map((p) => ({ slug: p.slug, title: p.title, text: pageText(p) }));
  }
  // Capped and de-duplicated: each term scans every page, so 100 one-letter terms would tie up the server.
  const terms = [...new Set(q.toLowerCase().split(/\s+/).filter(Boolean))].slice(0, 8);
  if (!terms.length) return [];
  return searchIndex
    .map((p) => {
      const hay = `${p.title} ${p.text}`.toLowerCase();
      const score = terms.reduce((s, t) => s + (hay.split(t).length - 1) + (p.title.toLowerCase().includes(t) ? 10 : 0), 0);
      return { ...p, score, hit: terms.every((t) => hay.includes(t)) };
    })
    .filter((p) => p.hit)
    .sort((a, b) => b.score - a.score)
    .slice(0, 50)
    .map((p) => {
      const i = p.text.toLowerCase().indexOf(terms[0]);
      const start = Math.max(0, i - 80);
      return { ...p, snippet: (start ? '…' : '') + safeSlice(p.text, start, start + 240) + '…' };
    });
}

function shellPage(title, html) {
  return { title, blocks: [{ id: 'generated', type: 'section', html }], tail: getSetting('default_tail', ''), after: '' };
}

function renderSearch(q) {
  const results = search(q);
  const list = results.length
    ? results.map((r) => `<li class="mb-4"><a href="/${r.slug}${r.slug ? '/' : ''}" class="fs-5 fw-semibold text-decoration-none">${escapeHtml(r.title)}</a><p class="text-muted mb-0 mt-1">${escapeHtml(r.snippet)}</p></li>`).join('')
    : '<li>No results found.</li>';
  const html = `<section class="container py-5" style="min-height:50vh"><h1 class="h2 mb-4">Search results for &ldquo;${escapeHtml(q)}&rdquo;</h1><ul class="list-unstyled">${list}</ul></section>`;
  return optimizeHtml(assemble(shellPage(`Search: ${q}`, html), getSettings()));
}

function render404() {
  const html = '<section class="container py-5 text-center" style="min-height:50vh"><h1 class="display-5 mb-3">Page not found</h1><p class="mb-4">The page you are looking for does not exist or has moved.</p><a href="/" class="btn btn-danger">Back to home</a></section>';
  return optimizeHtml(assemble(shellPage('Page not found', html), getSettings()));
}

// ---------- forms on pages ----------

// The marker stays and the form goes inside it, so spacing or classes set on the widget in the editor still apply.
const FORM_MARKER = /(<div data-cms-form="(\d+)"[^>]*>)<\/div>/g;

/**
 * Swaps each form marker for the form itself. Done per request, after the page cache, so every visitor
 * gets a fresh anti-spam token and a changed form shows everywhere at once.
 */
function withForms(html, { edit = false } = {}) {
  if (!html.includes('data-cms-form="')) return html;
  const cache = new Map();
  let n = 0;
  const out = html.replace(FORM_MARKER, (_m, open, id) => {
    if (!cache.has(id)) cache.set(id, getForm(id));
    const form = cache.get(id);
    if (!form) return edit ? `${open}<p class="cms-form-missing">This form was deleted. Remove this block or choose another form.</p></div>` : '';
    n++;
    const token = edit ? '' : formToken(form.id, Date.now(), SECRET);
    return `${open}${renderForm(form, { edit, token, instance: n })}</div>`;
  });
  if (!n || edit) return out;
  const i = out.lastIndexOf('</body>');
  return i < 0 ? out + FORM_SCRIPT : out.slice(0, i) + FORM_SCRIPT + out.slice(i);
}

const FORM_WINDOW_MINUTES = 10;
const FORM_MAX_PER_WINDOW = 5;
const formBody = [express.urlencoded({ extended: false, limit: '32kb' }), express.json({ limit: '32kb' })];

// Where "Back" goes after a form posted without JavaScript: the page it came from, never another site.
function backPath(req) {
  try {
    const u = new URL(req.get('referer') || '');
    if (u.host === req.get('host')) return u.pathname + u.search;
  } catch { /* no or bad referer */ }
  return '/';
}

app.post('/form/:id', formBody, (req, res) => {
  const form = /^\d+$/.test(req.params.id) ? getForm(req.params.id) : null;
  const wantsJson = (req.get('accept') || '').includes('application/json');
  const back = backPath(req);
  const reply = (status, body) => {
    if (wantsJson) return res.status(status).json(body);
    const errs = Object.values(body.errors || {});
    const list = errs.length ? `<ul class="text-start d-inline-block">${[...new Set(errs)].map((e) => `<li>${escapeHtml(e)}</li>`).join('')}</ul>` : '';
    const html = `<section class="container py-5 text-center" style="min-height:50vh"><p class="fs-5 mb-3">${escapeHtml(body.message)}</p>${list}<p><a href="${escapeHtml(back)}" class="btn btn-danger">Back</a></p></section>`;
    res.status(status).send(optimizeHtml(assemble(shellPage(form ? form.name : 'Form', html), getSettings())));
  };
  if (!form) return reply(404, { ok: false, message: 'This form no longer exists.' });
  const body = req.body || {};
  const msg = form.settings.messages;

  // Bots: the hidden field is filled, or the form came back faster than a person types. Look normal, keep nothing.
  const token = checkToken(form.id, body._t, SECRET);
  if ((body._hp && String(body._hp).length) || token === 'fast') return reply(200, { ok: true, message: msg.success });
  if (token !== 'ok') return reply(400, { ok: false, message: 'This page was open too long. Please reload it and send the form again.' });

  const recent = db.prepare(`SELECT COUNT(*) n FROM form_submissions WHERE ip = ? AND created_at > datetime('now', ?)`)
    .get(req.ip, `-${FORM_WINDOW_MINUTES} minutes`).n;
  if (recent >= FORM_MAX_PER_WINDOW) return reply(429, { ok: false, message: 'Too many messages from your network. Please try again in a few minutes.' });

  const { values, errors } = validateSubmission(form, body);
  if (Object.keys(errors).length) return reply(422, { ok: false, message: msg.invalid, errors });

  const page = back.split('?')[0];
  const id = Number(db.prepare('INSERT INTO form_submissions (form_id, data, page, ip) VALUES (?, ?, ?, ?)')
    .run(form.id, JSON.stringify(values), page, req.ip).lastInsertRowid);
  // Not awaited: a slow mail server must not keep the visitor waiting. The result is stored on the submission.
  deliverSubmission(form, id, values, { page });
  reply(200, { ok: true, message: msg.success });
});

app.get('*', (req, res) => {
  if (typeof req.query.s === 'string') return res.send(renderSearch(req.query.s.trim().slice(0, 200)));
  let slug;
  try { slug = normalizeSlug(decodeURIComponent(req.path)); } catch { return res.status(400).end(); }
  const page = getPageBySlug(slug);
  const canView = page && (page.status === 'published' || currentUser(req));
  if (!canView) return res.status(404).send(render404());
  if (slug && !req.path.endsWith('/')) {
    const qs = req.originalUrl.slice(req.path.length);
    // Built from the cleaned slug, never the raw path: "//evil.example" would send visitors to another site.
    return res.redirect(301, `/${slug.split('/').map(encodeURIComponent).join('/')}/${qs}`);
  }
  res.set('Cache-Control', 'no-cache');
  // ?preview=draft shows a signed-in admin the page with its unpublished changes (and pending header/footer).
  if (req.query.preview === 'draft' && currentUser(req)) {
    res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
    const view = { ...page, ...(page.draft || {}) };
    return res.send(withForms(optimizeHtml(assemble(view, { ...getSettings(), ...(getGlobalsDraft().data || {}) }))));
  }
  if (page.status !== 'published') return res.send(withForms(optimizeHtml(assemble(page, getSettings()))));
  let html = pageCache.get(slug);
  if (!html) {
    html = optimizeHtml(assemble(page, getSettings()));
    pageCache.set(slug, html);
  }
  res.send(withForms(html));
});

export default app;

// Tests import the app without starting a listener.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  app.listen(PORT, () => {
    console.log(`Site:  http://localhost:${PORT}/`);
    console.log(`Admin: http://localhost:${PORT}/admin`);
    // A theme stylesheet changed by an update is served from a fresh fast copy, without running `npm run optimize`.
    refreshStylesheets()
      .then((done) => done.length && console.log(`Stylesheets refreshed: ${done.join(', ')}`))
      .catch((err) => console.warn(`Stylesheets not refreshed: ${err.message}`));
    if (!getSetting('imported_at')) console.log('No content imported yet: run `npm run import` first.');
    if (countUsers() === 0 && !needsSetupKey()) {
      console.warn('Warning: no admin exists yet and no SETUP_TOKEN is set, so anyone who opens /admin first can create one. Set NODE_ENV=production and SETUP_TOKEN in .env on a public server.');
    }
  });
}
