// Access keys (src/keys.js): a key stands in for a sign-in, within its limits, and only a person signed in manages keys.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-keys-'));
process.env.DB_PATH = path.join(tmp, 'test.sqlite');
process.env.ENV_FILE = path.join(tmp, 'none.env');
process.env.SESSION_SECRET = 'k'.repeat(64);
delete process.env.NODE_ENV;
delete process.env.SETUP_TOKEN;
delete process.env.S3_BUCKET;

const { default: app } = await import('../src/server.js');
const { db } = await import('../src/db.js');
const { keyRefusal } = await import('../src/keys.js');

let server;
let base;
let cookie;
before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const user = { username: 'owner', password: 'Monsoon-Tiger-42-river' };
  const setup = await call('POST', '/api/setup', { body: user, ui: true });
  assert.equal(setup.status, 200);
  cookie = setup.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); db.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

// ui: as the admin screens send it (cookie + header); key: as Claude or a script sends it.
function call(method, url, { body, ui, key } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (ui) { headers['X-Requested-With'] = 'cms'; if (cookie) headers.cookie = cookie; }
  if (key) headers.Authorization = `Bearer ${key}`;
  return fetch(`${base}${url}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
}
const makeKey = async (opts) => (await call('POST', '/api/keys', { body: opts, ui: true })).json();

test('a drafts-only key edits drafts but cannot publish, delete or manage accounts', async () => {
  const k = await makeKey({ name: 'Claude laptop', days: 90 });
  assert.match(k.key, /^acpet_[\w-]{40,}$/);
  assert.equal(k.can_publish, 0);

  const me = await (await call('GET', '/api/me', { key: k.key })).json();
  assert.equal(me.user.username, 'owner (key: Claude laptop)');
  assert.equal(me.user.key.canPublish, false);

  const page = await (await call('POST', '/api/pages', { body: { title: 'Key test' }, key: k.key })).json();
  assert.equal(page.status, 'draft', 'a new page starts hidden');
  const draft = await call('PUT', `/api/pages/${page.id}/draft`, { body: { rev: page.draft_rev, page: { title: 'Key test 2' } }, key: k.key });
  assert.equal(draft.status, 200);
  const saved = await (await call('GET', `/api/pages/${page.id}`, { key: k.key })).json();
  assert.equal(saved.page.draft.title, 'Key test 2');
  assert.equal(saved.page.draft_author, 'owner (key: Claude laptop)', 'the change shows which key made it');

  for (const [method, url] of [['POST', `/api/pages/${page.id}/publish`], ['PUT', `/api/pages/${page.id}`], ['DELETE', `/api/pages/${page.id}`],
    ['GET', '/api/users'], ['GET', '/api/keys'], ['POST', '/api/keys'], ['GET', '/api/mail'], ['GET', '/api/submissions'], ['GET', '/api/login-log'],
    ['PUT', '/api/me/password'], ['POST', '/api/globals/publish']]) {
    const r = await call(method, url, { body: method === 'GET' ? undefined : {}, key: k.key });
    assert.equal(r.status, 403, `${method} ${url} is refused`);
  }
  assert.equal((await call('GET', `/api/pages/${page.id}`, { ui: true })).status, 200);
  assert.equal((await (await call('GET', `/api/pages/${page.id}`, { ui: true })).json()).page.status, 'draft', 'still hidden');
});

test('a publishing key can publish, still cannot delete', async () => {
  const k = await makeKey({ name: 'Trusted', days: 30, canPublish: true });
  const page = await (await call('POST', '/api/pages', { body: { title: 'Live by key' }, key: k.key })).json();
  const pub = await call('POST', `/api/pages/${page.id}/publish`, { body: { rev: page.draft_rev }, key: k.key });
  assert.equal(pub.status, 200);
  assert.equal((await pub.json()).status, 'published');
  assert.equal((await call('DELETE', `/api/pages/${page.id}`, { key: k.key })).status, 403);
  assert.equal((await call('GET', '/api/users', { key: k.key })).status, 403);
});

test('wrong, cancelled and expired keys are refused; only the hash is stored', async () => {
  assert.equal((await call('GET', '/api/pages', { key: 'acpet_nope' })).status, 401);
  assert.equal((await call('GET', '/api/pages', { key: 'not-even-close' })).status, 401);

  const k = await makeKey({ name: 'Short-lived', days: 30 });
  assert.equal((await call('GET', '/api/pages', { key: k.key })).status, 200);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM access_keys WHERE hash = ? OR hint = ?').get(k.key, k.key).n, 0, 'the key itself is not in the database');

  db.prepare("UPDATE access_keys SET expires_at = datetime('now', '-1 minute') WHERE id = ?").run(k.id);
  assert.equal((await call('GET', '/api/pages', { key: k.key })).status, 401, 'expired');
  db.prepare("UPDATE access_keys SET expires_at = datetime('now', '+1 day') WHERE id = ?").run(k.id);

  assert.equal((await call('DELETE', `/api/keys/${k.id}`, { ui: true })).status, 200);
  assert.equal((await call('GET', '/api/pages', { key: k.key })).status, 401, 'cancelled');
});

test('keys are listed for people signed in, and need a name and a known lifetime', async () => {
  const list = await (await call('GET', '/api/keys', { ui: true })).json();
  assert.ok(list.length >= 2);
  assert.ok(list.every((k) => !('hash' in k) && !('key' in k)), 'the list never carries the key or its hash');
  assert.equal((await call('POST', '/api/keys', { body: { name: '' }, ui: true })).status, 400);
  assert.equal((await call('POST', '/api/keys', { body: { name: 'x', days: 5000 }, ui: true })).status, 400);
  assert.equal((await call('GET', '/api/keys')).status, 401, 'signed out');
});

test('removing a user cancels their keys', async () => {
  assert.equal((await call('POST', '/api/users', { body: { username: 'helper', password: 'Second-Person-77-lake' }, ui: true })).status, 200);
  const helper = db.prepare("SELECT id FROM users WHERE username = 'helper'").get();
  const key = 'acpet_' + 'z'.repeat(43);
  const { createKey } = await import('../src/keys.js');
  const made = createKey(helper.id, { name: 'Helper key' });
  assert.equal((await call('GET', '/api/pages', { key: made.key })).status, 200);
  assert.equal((await call('DELETE', `/api/users/${helper.id}`, { ui: true })).status, 200);
  assert.equal((await call('GET', '/api/pages', { key: made.key })).status, 401);
  assert.equal((await call('GET', '/api/pages', { key })).status, 401);
});

test('keyRefusal: the rules in one place', () => {
  assert.equal(keyRefusal('GET', '/pages', false), null);
  assert.equal(keyRefusal('PUT', '/menu', false), null);
  assert.equal(keyRefusal('POST', '/media', false), null);
  assert.equal(keyRefusal('DELETE', '/pages/3/draft', false), null);
  assert.ok(keyRefusal('POST', '/pages/3/publish', false));
  assert.equal(keyRefusal('POST', '/pages/3/publish', true), null);
  assert.ok(keyRefusal('DELETE', '/media/4', true));
  assert.ok(keyRefusal('GET', '/forms/2/submissions.csv', true));
  assert.ok(keyRefusal('PUT', '/users/1', true));
});
