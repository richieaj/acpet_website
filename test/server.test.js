// End-to-end checks of the real server against a throwaway database.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-test-'));
process.env.DB_PATH = path.join(tmp, 'test.sqlite');
process.env.ENV_FILE = path.join(tmp, 'none.env');
process.env.SESSION_SECRET = 'a'.repeat(64);
delete process.env.NODE_ENV;
delete process.env.TRUST_PROXY;
delete process.env.S3_BUCKET;
process.env.MAIL_TRANSPORT = 'json';
process.env.SMTP_HOST = 'smtp.example.org';
process.env.SMTP_FROM = 'web@example.org';

const { default: app } = await import('../src/server.js');
const { db } = await import('../src/db.js');
const { totp } = await import('../src/security.js');
const bcrypt = (await import('bcryptjs')).default;

let server;
let base;
before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); db.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

// Minimal client with its own cookie jar.
function client() {
  let cookie = '';
  return async (p, { method = 'GET', body, headers = {} } = {}) => {
    const res = await fetch(base + p, {
      method,
      headers: { 'X-Requested-With': 'cms', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'manual',
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const data = (res.headers.get('content-type') || '').includes('json') ? await res.json() : await res.text();
    return { status: res.status, headers: res.headers, data };
  };
}

const STRONG = 'Monsoon-Tiger-42-river';

test('setup refuses a weak first password', async () => {
  const c = client();
  const weak = await c('/api/setup', { method: 'POST', body: { username: 'owner', password: 'admin123' } });
  assert.equal(weak.status, 400);
  const ok = await c('/api/setup', { method: 'POST', body: { username: 'owner', password: STRONG } });
  assert.equal(ok.status, 200);
});

test('security headers on site and admin; SVGs cannot run scripts', async () => {
  const c = client();
  const page = await c('/no-such-page/');
  assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(page.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.equal(page.headers.get('strict-transport-security'), null); // only on HTTPS / production
  const admin = await c('/admin');
  assert.match(admin.headers.get('content-security-policy'), /frame-ancestors 'self'/);
  assert.match(admin.headers.get('content-security-policy'), /script-src 'self' https:\/\/cdnjs\.cloudflare\.com/);
  // Its own SVG, so the test also passes on a fresh clone without the site's content.
  const { PUBLIC_DIR } = await import('../src/db.js');
  const dir = fs.mkdtempSync(path.join(PUBLIC_DIR, 'svg-test-'));
  fs.writeFileSync(path.join(dir, 'x.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  try {
    const svg = await c(`/${path.basename(dir)}/x.svg`);
    assert.equal(svg.status, 200);
    assert.match(svg.headers.get('content-security-policy'), /sandbox/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const api = await c('/api/me');
  assert.equal(api.headers.get('cache-control'), 'no-store');
});

test('5 wrong passwords lock the account, even for the right password', async () => {
  const c = client();
  for (let i = 0; i < 5; i++) assert.equal((await c('/api/login', { method: 'POST', body: { username: 'owner', password: 'nope' } })).status, 401);
  const locked = await c('/api/login', { method: 'POST', body: { username: 'owner', password: STRONG } });
  assert.equal(locked.status, 429);
  assert.match(locked.data.error, /locked/);
  db.prepare("DELETE FROM login_log WHERE username = 'owner'").run();
});

test('a faked X-Forwarded-For does not dodge the per-IP limit', async () => {
  const c = client();
  for (let i = 0; i < 20; i++) {
    await c('/api/login', { method: 'POST', body: { username: `guess${i}`, password: 'x' }, headers: { 'X-Forwarded-For': `10.0.0.${i}` } });
  }
  const r = await c('/api/login', { method: 'POST', body: { username: 'owner', password: STRONG }, headers: { 'X-Forwarded-For': '10.9.9.9' } });
  assert.equal(r.status, 429);
  db.prepare('DELETE FROM login_log').run();
});

test('a weak existing password must be changed before anything else', async () => {
  db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)').run('old', bcrypt.hashSync('admin123', 4));
  const c = client();
  const login = await c('/api/login', { method: 'POST', body: { username: 'old', password: 'admin123' } });
  assert.equal(login.status, 200);
  assert.equal(login.data.mustChangePassword, true);
  assert.equal((await c('/api/me')).data.user.mustChangePassword, true);
  assert.equal((await c('/api/pages')).status, 403);
  assert.equal((await c('/api/me/password', { method: 'PUT', body: { current: 'admin123', password: 'short' } })).status, 400);
  assert.equal((await c('/api/me/password', { method: 'PUT', body: { current: 'admin123', password: STRONG } })).status, 200);
  assert.equal((await c('/api/pages')).status, 200);
});

test('two-factor: setup, then sign-in needs the code', async () => {
  const c = client();
  assert.equal((await c('/api/login', { method: 'POST', body: { username: 'owner', password: STRONG } })).status, 200);
  const { data: start } = await c('/api/me/2fa/start', { method: 'POST' });
  assert.equal((await c('/api/me/2fa/enable', { method: 'POST', body: { code: '000000' } })).status, 400);
  assert.equal((await c('/api/me/2fa/enable', { method: 'POST', body: { code: totp(start.secret) } })).status, 200);
  const stored = db.prepare("SELECT totp_secret FROM users WHERE username = 'owner'").get().totp_secret;
  assert.ok(stored && !stored.includes(start.secret), 'secret is stored encrypted');

  const d = client();
  const noCode = await d('/api/login', { method: 'POST', body: { username: 'owner', password: STRONG } });
  assert.equal(noCode.status, 401);
  assert.equal(noCode.data.needCode, true);
  assert.equal((await d('/api/me')).data.user, null);
  const wrong = await d('/api/login', { method: 'POST', body: { username: 'owner', password: STRONG, code: '123456' } });
  assert.equal(wrong.status, 401);
  const ok = await d('/api/login', { method: 'POST', body: { username: 'owner', password: STRONG, code: totp(start.secret) } });
  assert.equal(ok.status, 200);
  assert.equal((await d('/api/me')).data.user.twoFactor, true);
  const log = (await d('/api/login-log')).data;
  assert.ok(log.some((r) => r.note === 'wrong 2FA code'));
  assert.equal((await d('/api/me/2fa/start', { method: 'POST' })).status, 400, 'a live key cannot be swapped without the password');
});

test('no more than 5 admins can be created', async () => {
  const c = client();
  assert.equal((await c('/api/login', { method: 'POST', body: { username: 'old', password: STRONG } })).status, 200);
  const before = (await c('/api/users')).data.length;
  for (let i = before; i < 5; i++) {
    assert.equal((await c('/api/users', { method: 'POST', body: { username: `admin${i}`, password: STRONG } })).status, 200);
  }
  const over = await c('/api/users', { method: 'POST', body: { username: 'onemore', password: STRONG } });
  assert.equal(over.status, 400);
  assert.match(over.data.error, /Maximum of 5 admins/);
  assert.equal((await c('/api/users')).data.length, 5);
});

test('a burst of parallel guesses cannot get past the 5-attempt limit', async () => {
  db.prepare('DELETE FROM login_log').run();
  const burst = await Promise.all(Array.from({ length: 12 }, (_, i) => client()('/api/login', { method: 'POST', body: { username: 'old', password: `guess-${i}` } })));
  assert.equal(burst.filter((r) => r.status === 401).length, 5);
  assert.equal(burst.filter((r) => r.status === 429).length, 7);
  db.prepare('DELETE FROM login_log').run();
});

test('a two-factor code works only once', async () => {
  const secret = (await import('../src/security.js')).unseal(db.prepare("SELECT totp_secret FROM users WHERE username = 'owner'").get().totp_secret, process.env.SESSION_SECRET);
  let code = totp(secret);
  // The earlier test may have signed in during this same 30-second step; that code is already spent.
  if ((await client()('/api/login', { method: 'POST', body: { username: 'owner', password: STRONG, code } })).status !== 200) {
    code = totp(secret, Date.now() + 30_000);
    assert.equal((await client()('/api/login', { method: 'POST', body: { username: 'owner', password: STRONG, code } })).status, 200);
  }
  assert.equal((await client()('/api/login', { method: 'POST', body: { username: 'owner', password: STRONG, code } })).status, 401);
  // A code from an earlier step is refused too, once a newer one has been used.
  const older = totp(secret, Date.now() - 30_000);
  assert.equal((await client()('/api/login', { method: 'POST', body: { username: 'owner', password: STRONG, code: older } })).status, 401);
  db.prepare('DELETE FROM login_log').run();
});

test('wrong passwords from another network do not lock the real admin out', async () => {
  db.prepare('DELETE FROM login_log').run();
  for (let i = 0; i < 10; i++) db.prepare('INSERT INTO login_log (username, ip, ok, note) VALUES (?, ?, 0, ?)').run('old', '203.0.113.9', 'wrong password');
  const r = await client()('/api/login', { method: 'POST', body: { username: 'old', password: STRONG } });
  assert.equal(r.status, 200);
  db.prepare('DELETE FROM login_log').run();
});

test('search ignores repeated words and caps how many it uses', async () => {
  const many = Array(100).fill('e').concat(Array.from({ length: 50 }, (_, i) => `w${i}`)).join(' ');
  const t = Date.now();
  const r = await client()(`/?s=${encodeURIComponent(many)}`);
  assert.equal(r.status, 200);
  assert.ok(Date.now() - t < 2000);
});

test('the image optimizer only decodes files whose content matches the extension', async () => {
  const { contentMatchesExt } = await import('../src/optimize.js');
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
  const webp = Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1');
  const tiff = Buffer.from([0x49, 0x49, 0x2a, 0x00]);
  const svg = Buffer.from('<?xml version="1.0"?><svg/>');
  assert.equal(contentMatchesExt('a.png', png), true);
  assert.equal(contentMatchesExt('a.JPG', jpg), true);
  assert.equal(contentMatchesExt('a.webp', webp), true);
  assert.equal(contentMatchesExt('a.svg', svg), true);
  assert.equal(contentMatchesExt('a.jpg', tiff), false, 'TIFF renamed .jpg');
  assert.equal(contentMatchesExt('a.png', svg), false, 'SVG renamed .png');
  assert.equal(contentMatchesExt('a.svg', png), false);
  assert.equal(contentMatchesExt('a.gif', png), false);
});

test('bad input is refused cleanly: no crash, no internals, no oversized bodies before sign-in', async () => {
  const anon = client();
  const malformed = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'X-Requested-With': 'cms', 'Content-Type': 'application/json' }, body: '{"username": ' });
  assert.equal(malformed.status, 400);
  const huge = await anon('/api/login', { method: 'POST', body: { username: 'x', password: 'A'.repeat(300_000) } });
  assert.equal(huge.status, 413);

  const c = client();
  assert.equal((await c('/api/login', { method: 'POST', body: { username: 'old', password: STRONG } })).status, 200);
  const arr = await c('/api/me/password', { method: 'PUT', body: { current: STRONG, password: ['Another-Strong-Pass-99'] } });
  assert.equal(arr.status, 400);
  const page = (await c('/api/pages', { method: 'POST', body: { title: 'Redirect me', slug: 'evil.example' } })).data;
  const bad = await c(`/api/pages/${page.id}`, { method: 'PUT', body: { title: { a: 1 } } });
  assert.equal(bad.status, 400);
  assert.doesNotMatch(JSON.stringify(bad.data), /SQLite/);

  // A page whose address looks like a host name must not turn "//host" into a redirect to that host.
  await c(`/api/pages/${page.id}`, { method: 'PUT', body: { slug: 'evil.example', status: 'published' } });
  const red = await anon('//evil.example');
  assert.equal(red.status, 301);
  assert.equal(red.headers.get('location'), '/evil.example/');
});

test('drafts stay private until published; stale editors are stopped; publish keeps History', async () => {
  const c = client();
  const other = client();
  const anon = client();
  for (const x of [c, other]) assert.equal((await x('/api/login', { method: 'POST', body: { username: 'old', password: STRONG } })).status, 200);
  db.prepare("INSERT INTO settings (key, value) VALUES ('header', '<header>menu v1</header>') ON CONFLICT(key) DO UPDATE SET value = excluded.value").run();

  // A new page is hidden; saving a draft does not show it, publishing does.
  const page = (await c('/api/pages', { method: 'POST', body: { title: 'Draft test', slug: 'draft-test' } })).data;
  let rev = (await c(`/api/pages/${page.id}`)).data.page.draft_rev;
  const block = (text) => [{ id: 'b1', type: 'section', label: 'S', html: `<p>${text}</p>` }];
  const saved = await c(`/api/pages/${page.id}/draft`, { method: 'PUT', body: { rev, page: { blocks: block('first words') } } });
  assert.equal(saved.status, 200);
  rev = saved.data.draft_rev;
  assert.equal((await anon('/draft-test/')).status, 404);
  assert.match((await c('/draft-test/?preview=draft')).data, /first words/);
  assert.equal((await anon('/draft-test/?preview=draft')).status, 404, 'visitors cannot preview');

  // Someone working from an older state is stopped, and can overwrite on purpose.
  const stale = await other(`/api/pages/${page.id}/draft`, { method: 'PUT', body: { rev: rev - 1, page: { blocks: block('theirs') } } });
  assert.equal(stale.status, 409);
  assert.equal(stale.data.draft_author, 'old');
  assert.equal((await c(`/api/pages/${page.id}/publish`, { method: 'POST', body: { rev: rev - 1 } })).status, 409);

  // Header edits wait in the shared draft and go live with the page.
  const g = (await c(`/api/pages/${page.id}`)).data.globals;
  assert.equal((await c('/api/globals/draft', { method: 'PUT', body: { rev: g.draft_rev, data: { header: '<header>menu v2</header>' } } })).status, 200);
  assert.match((await anon('/evil.example/')).data, /menu v1/);
  assert.match((await c('/draft-test/?preview=draft')).data, /menu v2/);

  const pub = await c(`/api/pages/${page.id}/publish`, { method: 'POST', body: { rev, globals: true } });
  assert.equal(pub.status, 200);
  assert.equal(pub.data.status, 'published');
  assert.equal(pub.data.draft, null);
  const live = await anon('/draft-test/');
  assert.match(live.data, /first words/);
  assert.match(live.data, /menu v2/);
  assert.equal((await c('/api/globals/revisions')).data.length > 0, true);

  // Edit again, publish, then restore the first version: it comes back as a draft only.
  rev = (await c(`/api/pages/${page.id}`)).data.page.draft_rev;
  rev = (await c(`/api/pages/${page.id}/draft`, { method: 'PUT', body: { rev, page: { blocks: block('second words') } } })).data.draft_rev;
  await c(`/api/pages/${page.id}/publish`, { method: 'POST', body: { rev } });
  const revs = (await c(`/api/pages/${page.id}/revisions`)).data;
  const firstPublished = revs[0]; // the live version before the latest publish
  assert.equal((await c(`/api/revisions/${firstPublished.id}/restore`, { method: 'POST' })).status, 200);
  assert.match((await anon('/draft-test/')).data, /second words/, 'restore does not change the live page');
  assert.match((await c('/draft-test/?preview=draft')).data, /first words/);

  // Discard throws the draft away; unpublish hides the page at once.
  assert.equal((await c(`/api/pages/${page.id}/draft`, { method: 'DELETE' })).status, 200);
  assert.equal((await c(`/api/pages/${page.id}`)).data.page.draft, null);
  assert.equal((await c(`/api/pages/${page.id}/unpublish`, { method: 'POST' })).status, 200);
  assert.equal((await anon('/draft-test/')).status, 404);
  const list = (await c('/api/pages')).data.find((p) => p.id === page.id);
  assert.equal(list.status, 'draft');
});

test('a header draft is refused if the live header changed after it began', async () => {
  const c = client();
  assert.equal((await c('/api/login', { method: 'POST', body: { username: 'old', password: STRONG } })).status, 200);
  const page = (await c('/api/pages', { method: 'POST', body: { title: 'Header race', slug: 'header-race' } })).data;
  const g = (await c(`/api/pages/${page.id}`)).data.globals;
  await c('/api/globals/draft', { method: 'PUT', body: { rev: g.draft_rev, data: { header: '<header>draft</header>' } } });
  // The live header changing outside the draft (as `npm run import -- --layout=header` does).
  db.prepare("UPDATE settings SET value = ? WHERE key = 'header'").run('<header>changed by an import</header>');
  const rev = (await c(`/api/pages/${page.id}`)).data.page.draft_rev;
  const pub = await c(`/api/pages/${page.id}/publish`, { method: 'POST', body: { rev, globals: true } });
  assert.equal(pub.status, 409);
  assert.match(pub.data.error, /header was changed elsewhere/);
  await c('/api/globals/draft', { method: 'DELETE' });
});

// Puts shared layout parts live the way the admin does: draft, then publish.
async function publishLayout(c, data) {
  const rev = (await c('/api/globals')).data.draft_rev;
  const saved = await c('/api/globals/draft', { method: 'PUT', body: { rev, data } });
  assert.equal(saved.status, 200);
  assert.equal((await c('/api/globals/publish', { method: 'POST', body: { rev: saved.data.draft_rev } })).status, 200);
}

test('header, footer & head: saved as a draft, previewed, published, restored as a draft', async () => {
  const c = client();
  const anon = client();
  assert.equal((await c('/api/login', { method: 'POST', body: { username: 'old', password: STRONG } })).status, 200);
  await c('/api/globals/draft', { method: 'DELETE' });
  assert.equal((await c('/api/globals', { method: 'PUT', body: { footer: '<footer>x</footer>' } })).status, 404, 'no way to skip the draft');

  const before = (await c('/api/globals')).data;
  const head = `${before.head}<meta name="layout-test" content="v2">`;
  const saved = await c('/api/globals/draft', { method: 'PUT', body: { rev: before.draft_rev, data: { head, default_tail: '<script>/*t*/</script>', container_open: 'x' } } });
  assert.equal(saved.status, 200);
  const g = (await c('/api/globals')).data;
  assert.deepEqual(Object.keys(g.draft).sort(), ['default_tail', 'head'], 'only the editable parts are taken');
  assert.equal(g.head, before.head, 'live head unchanged');
  assert.doesNotMatch((await anon('/evil.example/')).data, /layout-test/);
  assert.match((await c('/evil.example/?preview=draft')).data, /layout-test/);
  assert.equal((await c('/api/globals/draft', { method: 'PUT', body: { rev: before.draft_rev, data: { head } } })).status, 409, 'a stale editor is stopped');

  assert.equal((await c('/api/globals/publish', { method: 'POST', body: { rev: saved.data.draft_rev } })).status, 200);
  assert.match((await anon('/evil.example/')).data, /layout-test/);
  assert.equal((await c('/api/globals')).data.draft, null);

  // The version that publish replaced comes back as a draft; visitors keep the published one.
  const prev = (await c('/api/globals/revisions')).data[0];
  assert.equal((await c(`/api/revisions/${prev.id}/restore`, { method: 'POST' })).status, 200);
  assert.match((await anon('/evil.example/')).data, /layout-test/);
  assert.doesNotMatch((await c('/evil.example/?preview=draft')).data, /layout-test/);
  assert.ok('head' in (await c('/api/globals')).data.draft);
  await c('/api/globals/draft', { method: 'DELETE' });
});

test('menu editor: read, save as a draft, publish', async () => {
  const c = client();
  const anon = client();
  assert.equal((await c('/api/login', { method: 'POST', body: { username: 'old', password: STRONG } })).status, 200);
  await c('/api/globals/draft', { method: 'DELETE' });
  const header = '<header><nav><div class="collapse navbarCollapseMobile"><div class="d-flex"><div class="top"><a href="/a/" class="ms-3">Alpha</a></div>'
    + '<div><ul class="navbar-nav"><li class="nav-item"><a class="nav-link megaMenuNavLink" href="/home/">Home</a></li></ul></div></div></div></nav></header>';
  await publishLayout(c, { header });

  const got = await c('/api/menu');
  assert.equal(got.status, 200);
  assert.deepEqual(got.data.menu.top.map((l) => l.label), ['Alpha']);
  const menu = got.data.menu;
  menu.top.push({ label: 'Beta', href: '/b/' });
  menu.main.push({ label: 'News Room', href: '/news/', links: [] });

  assert.equal((await c('/api/menu', { method: 'PUT', body: { rev: got.data.draft_rev, menu: { ...menu, top: [{ label: 'x', href: 'javascript:1' }] } } })).status, 400);
  const saved = await c('/api/menu', { method: 'PUT', body: { rev: got.data.draft_rev, menu } });
  assert.equal(saved.status, 200);
  assert.doesNotMatch((await anon('/evil.example/')).data, /Beta/, 'visitors do not see the draft');
  assert.match((await c('/evil.example/?preview=draft')).data, /Beta/);
  assert.equal((await c('/api/menu', { method: 'PUT', body: { rev: got.data.draft_rev, menu } })).status, 409, 'a stale editor is stopped');

  assert.equal((await c('/api/globals/publish', { method: 'POST', body: { rev: saved.data.draft_rev } })).status, 200);
  const live = (await anon('/evil.example/')).data;
  assert.match(live, /Beta/);
  assert.match(live, /<span>News<\/span> Room/);
  assert.equal((await c('/api/menu')).data.draft, false);
});

test('a missing file redirects to the source site, but never to this site itself', async () => {
  const c = client();
  db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('source_origin', 'https://old.example.org')").run();
  const away = await c('/wp-content/uploads/none.pdf');
  assert.equal(away.status, 302);
  assert.equal(away.headers.get('location'), 'https://old.example.org/wp-content/uploads/none.pdf');
  db.prepare("UPDATE settings SET value = ? WHERE key = 'source_origin'").run(base);
  assert.equal((await c('/wp-content/uploads/none.pdf')).status, 404);
  db.prepare("DELETE FROM settings WHERE key = 'source_origin'").run();
});

test('forms: shown on pages, checked, saved, emailed; spam and floods refused', async () => {
  const F = await import('../src/forms.js');
  const { sentMail } = await import('../src/mail.js');
  const { getSessionSecret } = await import('../src/db.js');
  const c = client();
  const anon = client();
  assert.equal((await c('/api/login', { method: 'POST', body: { username: 'old', password: STRONG } })).status, 200);

  const def = { name: 'Enquiry', fields: [
    { type: 'text', label: 'Your Name', required: true },
    { type: 'email', label: 'Your Email', required: true },
    { type: 'checkboxes', label: 'Topics', options: ['Coal', 'Solar'] },
  ], settings: { to: ['hidden-team@example.org'], replyTo: 'your-email' } };
  assert.equal((await anon('/api/forms', { method: 'POST', body: def })).status, 401);
  const made = await c('/api/forms', { method: 'POST', body: def });
  assert.equal(made.status, 200);
  const id = made.data.id;
  const gone = (await c('/api/forms', { method: 'POST', body: { ...def, name: 'Gone' } })).data.id;

  const blocks = (html) => JSON.stringify([{ id: 'b1', type: 'section', html }]);
  db.prepare("INSERT INTO pages (slug, title, blocks) VALUES ('enquire', 'Enquire', ?)")
    .run(blocks(`<section><div data-cms-form="${id}"></div><div data-cms-form="${gone}"></div></section>`));
  assert.equal((await c(`/api/forms/${gone}`, { method: 'DELETE' })).status, 409, 'in use');
  db.prepare('UPDATE pages SET blocks = ? WHERE slug = ?')
    .run(blocks(`<section><div data-cms-form="${id}"></div><div data-cms-form="${gone}"></div><div data-cms-form="${id}"></div></section>`), 'enquire');
  db.prepare('DELETE FROM forms WHERE id = ?').run(gone); // removed another way: the page must still render
  const page = (await anon('/enquire/')).data;
  assert.equal((page.match(/data-cms-form-id=/g) || []).length, 2);
  assert.equal((page.match(/window\.cmsForms=1/g) || []).length, 1, 'script once per page');
  assert.ok(!page.includes('hidden-team@example.org'));
  assert.ok(!page.includes(`data-cms-form="${gone}"`));
  const token = page.match(/name="_t" value="([^"]+)"/)[1];
  assert.equal(F.checkToken(id, token, getSessionSecret()), 'fast', 'a fresh token is issued per request');

  const old = (ms) => F.formToken(id, Date.now() - ms, getSessionSecret());
  // A real browser form post (the test client would JSON-encode the body).
  const raw = async (path, body, headers = {}) => {
    const r = await fetch(base + path, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers } });
    return { status: r.status, data: (r.headers.get('content-type') || '').includes('json') ? await r.json() : await r.text() };
  };
  const post = (body) => raw(`/form/${id}`, new URLSearchParams(body).toString(), { Accept: 'application/json', Referer: `${base}/enquire/` });
  const count = () => db.prepare('SELECT COUNT(*) n FROM form_submissions WHERE form_id = ?').get(id).n;
  const good = { 'your-name': 'Asha', 'your-email': 'asha@example.org', _hp: '', _t: old(60000) };

  // Spam: honeypot filled or sent too fast looks like success but is not saved.
  assert.equal((await post({ ...good, _hp: 'http://spam' })).data.ok, true);
  assert.equal((await post({ ...good, _t: old(500) })).data.ok, true);
  assert.equal(count(), 0);
  assert.equal((await post({ ...good, _t: old(2 * 86400000) })).status, 400, 'a day-old page asks to reload');
  assert.equal((await post({ ...good, _t: 'forged.token' })).status, 400);

  const bad = await post({ ...good, 'your-email': 'nope' });
  assert.equal(bad.status, 422);
  assert.ok(bad.data.errors['your-email']);

  sentMail.length = 0;
  const ok = await post(good);
  assert.equal(ok.status, 200);
  assert.equal(ok.data.ok, true);
  assert.equal(count(), 1);
  for (let i = 0; i < 50 && !sentMail.length; i++) await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(sentMail[0].to, ['hidden-team@example.org']);
  assert.equal(sentMail[0].replyTo, 'asha@example.org');
  assert.equal(db.prepare('SELECT page FROM form_submissions WHERE form_id = ?').get(id).page, '/enquire/');

  // Without JavaScript: a normal form post, checkboxes as repeated keys, answered with a page.
  const plain = await raw(`/form/${id}`, `your-name=Ravi&your-email=ravi%40example.org&topics=Coal&topics=Solar&_hp=&_t=${encodeURIComponent(old(60000))}`, { Referer: `${base}/enquire/` });
  assert.equal(plain.status, 200);
  assert.match(plain.data, /Thank you for your message/);
  assert.match(plain.data, /href="\/enquire\/"/);
  assert.equal(JSON.parse(db.prepare('SELECT data FROM form_submissions ORDER BY id DESC').get().data).topics.join(), 'Coal,Solar');
  const offsite = await raw(`/form/${id}`, new URLSearchParams(good).toString(), { Referer: 'https://evil.example/x' });
  assert.ok(!offsite.data.includes('evil.example'), 'the way back never leaves this site');

  assert.equal((await raw('/form/99999', 'a=1')).status, 404);

  // Admin: list with counts, submissions, CSV, read flag, delete refused while used.
  const row = (await c('/api/forms')).data.find((f) => f.id === id);
  assert.equal(row.unread, 3);
  assert.equal(row.usage[0].slug, 'enquire');
  const subs = (await c(`/api/forms/${id}/submissions`)).data;
  assert.equal(subs.length, 3);
  assert.equal((await c(`/api/submissions/${subs[0].id}`, { method: 'PUT', body: { read: true } })).status, 200);
  assert.equal((await c('/api/forms')).data.find((f) => f.id === id).unread, 2);
  db.prepare('UPDATE form_submissions SET data = ? WHERE id = ?').run(JSON.stringify({ 'your-name': '=HYPERLINK("x")' }), subs[0].id);
  const csv = await c(`/api/forms/${id}/submissions.csv`);
  assert.match(csv.headers.get('content-disposition'), /attachment/);
  assert.match(csv.data, /'=HYPERLINK/);
  assert.equal((await anon(`/api/forms/${id}/submissions.csv`)).status, 401);
  const del = await c(`/api/forms/${id}`, { method: 'DELETE' });
  assert.equal(del.status, 409);
  assert.equal(del.data.pages[0].slug, 'enquire');
  assert.equal((await c(`/api/submissions/${subs[0].id}`, { method: 'DELETE' })).status, 200);

  // Mail settings never return the password; a test email goes out.
  const mail = (await c('/api/mail')).data;
  assert.equal(mail.fromEnv, true);
  assert.ok(!('pass' in mail) && !('password' in mail));
  sentMail.length = 0;
  assert.equal((await c('/api/mail/test', { method: 'POST', body: { to: 'me@example.org' } })).status, 200);
  assert.deepEqual(sentMail[0].to, ['me@example.org']);

  // Messages: one inbox for every form, newest first, with the form's name and field labels; filters.
  const other = (await c('/api/forms', { method: 'POST', body: { ...def, name: 'Feedback' } })).data.id;
  db.prepare('INSERT INTO form_submissions (form_id, data, page, read) VALUES (?, ?, ?, 0)').run(other, JSON.stringify({ 'your-name': 'Meera Inbox' }), '/feedback/');
  const inbox = (await c('/api/submissions')).data;
  assert.equal(inbox.rows[0].form_id, other, 'newest first');
  assert.equal(inbox.forms.find((f) => f.id === other).name, 'Feedback');
  assert.ok(inbox.forms.find((f) => f.id === other).fields.some((f) => f.label === 'Your Name'));
  assert.ok(inbox.rows.some((r) => r.form_id === id) && inbox.rows.some((r) => r.form_id === other));
  assert.ok((await c(`/api/submissions?form=${other}`)).data.rows.every((r) => r.form_id === other));
  assert.equal((await c('/api/submissions?q=Meera')).data.rows.length, 1);
  assert.ok((await c('/api/submissions?unread=1')).data.rows.every((r) => !r.read));
  assert.equal(inbox.unread, db.prepare('SELECT COUNT(*) n FROM form_submissions WHERE read = 0').get().n);
  assert.equal((await c('/api/submissions/unread')).data.unread, inbox.unread);
  assert.equal((await anon('/api/submissions')).status, 401);

  // History: an earlier version can be brought back (live at once, like any form save).
  const before = (await c(`/api/forms/${id}`)).data;
  assert.equal((await c(`/api/forms/${id}`, { method: 'PUT', body: { ...before, name: 'Renamed by mistake' } })).status, 200);
  const hist = (await c(`/api/forms/${id}`)).data.revisions;
  assert.equal((await c(`/api/revisions/${hist[0].id}/restore`, { method: 'POST' })).status, 200);
  assert.equal((await c(`/api/forms/${id}`)).data.name, 'Enquiry');

  // Flood: the 6th submission from one network within 10 minutes is refused.
  const recent = db.prepare("SELECT COUNT(*) n FROM form_submissions WHERE ip IS NOT NULL AND created_at > datetime('now', '-10 minutes')").get().n;
  for (let i = recent; i < 5; i++) assert.equal((await post(good)).status, 200);
  const flood = await post(good);
  assert.equal(flood.status, 429);
  assert.ok(flood.data.message);
});

test('new page from a layout: theme sections with its name; the site map knows where every page is used', async () => {
  const c = client();
  assert.equal((await c('/api/login', { method: 'POST', body: { username: 'old', password: STRONG } })).status, 200);
  const layouts = (await c('/api/page-templates')).data;
  assert.deepEqual(layouts.map((t) => t.id), ['standard', 'text', 'blank']);
  assert.equal((await c('/api/pages', { method: 'POST', body: { title: 'X', slug: 'x-layout', template: 'nope' } })).status, 400);

  const made = await c('/api/pages', { method: 'POST', body: { title: 'Annual Events | ACPET', name: 'Annual <Events>', slug: 'annual-events', template: 'standard' } });
  assert.equal(made.status, 200);
  assert.equal(made.data.status, 'draft');
  const html = made.data.blocks.map((b) => b.html).join('');
  assert.deepEqual(made.data.blocks.map((b) => b.label), ['Banner', 'Breadcrumbs', 'Introduction']);
  assert.match(html, /<h1>Annual &lt;Events&gt;<\/h1>/, 'the name is escaped');
  assert.match(html, /Annual <span>&lt;Events&gt;<\/span>/, 'last word highlighted, as in the theme');
  assert.equal(new Set(made.data.blocks.map((b) => b.id)).size, 3);

  // The map lists it, hidden and reachable from nothing yet; a page linking to it changes that.
  let map = (await c('/api/sitemap')).data;
  let node = map.pages.find((p) => p.slug === 'annual-events');
  assert.equal(node.status, 'draft');
  assert.equal(node.name, 'Annual Events');
  assert.deepEqual(node.linkedFrom, []);
  const linker = (await c('/api/pages', { method: 'POST', body: { title: 'Linker', slug: 'linker-page' } })).data;
  const rev = (await c(`/api/pages/${linker.id}`)).data.page.draft_rev;
  await c(`/api/pages/${linker.id}/draft`, { method: 'PUT', body: { rev, page: { blocks: [{ id: 'l', type: 'section', label: 'S', html: '<a href="/annual-events/">events</a>' }] } } });
  map = (await c('/api/sitemap')).data;
  node = map.pages.find((p) => p.slug === 'annual-events');
  assert.deepEqual(node.linkedFrom, [linker.id]);
  assert.equal((await client()('/api/sitemap')).status, 401, 'signed-in admins only');
});
