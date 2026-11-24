// A SETUP_TOKEN in .env is required even if NODE_ENV=production was forgotten on the server.
// Runs in its own process (node --test isolates files), so production mode does not leak into other tests.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-setup-dev-'));
process.env.DB_PATH = path.join(tmp, 'test.sqlite');
process.env.ENV_FILE = path.join(tmp, 'none.env');
process.env.SESSION_SECRET = 'e'.repeat(64);
delete process.env.NODE_ENV;
process.env.COOKIE_SECURE = '0';
process.env.SETUP_TOKEN = 'correct-horse-battery-staple-setup';
delete process.env.TRUST_PROXY;
delete process.env.S3_BUCKET;

const { default: app } = await import('../src/server.js');
const { db } = await import('../src/db.js');

let server;
let base;
before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); db.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const setup = (body) => fetch(`${base}/api/setup`, {
  method: 'POST',
  headers: { 'X-Requested-With': 'cms', 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'owner', password: 'Monsoon-Tiger-42-river', ...body }),
});

test('first admin needs the setup key whenever one is set, even outside production', async () => {
  const me = await (await fetch(`${base}/api/me`)).json();
  assert.equal(me.needsSetup, true);
  assert.equal(me.setupKey, true);
  assert.equal((await setup({})).status, 403);
  assert.equal((await setup({ token: 'wrong' })).status, 403);
  assert.equal((await setup({ token: ['correct-horse-battery-staple-setup'] })).status, 403);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM users').get().n, 0);
  assert.equal((await setup({ token: 'correct-horse-battery-staple-setup' })).status, 200);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM users').get().n, 1);
});
