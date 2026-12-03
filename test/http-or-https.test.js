// The live site served by IP over plain http (Docker without SITE_DOMAIN) must still let staff sign in, and the
// same server behind https must keep its login cookie HTTPS-only. Own process: production mode stays here.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-http-'));
process.env.DB_PATH = path.join(tmp, 'test.sqlite');
process.env.ENV_FILE = path.join(tmp, 'none.env');
process.env.SESSION_SECRET = 'f'.repeat(64);
process.env.NODE_ENV = 'production';
process.env.TRUST_PROXY = '1'; // as in docker-compose.yml: Caddy in front
process.env.SETUP_TOKEN = 'correct-horse-battery-staple-setup';
delete process.env.COOKIE_SECURE;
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

const post = (url, body, proto) => fetch(`${base}${url}`, {
  method: 'POST',
  headers: { 'X-Requested-With': 'cms', 'Content-Type': 'application/json', 'X-Forwarded-Proto': proto },
  body: JSON.stringify(body),
});

test('sign-in works over plain http (by IP) and is HTTPS-only over https', async () => {
  const user = { username: 'owner', password: 'Monsoon-Tiger-42-river' };
  assert.equal((await post('/api/setup', { ...user, token: 'correct-horse-battery-staple-setup' }, 'http')).status, 200);

  const plain = await post('/api/login', user, 'http');
  assert.equal(plain.status, 200);
  const plainCookie = plain.headers.get('set-cookie') || '';
  assert.match(plainCookie, /connect\.sid|=/, 'a login cookie is sent over http');
  assert.doesNotMatch(plainCookie, /;\s*Secure/i, 'not HTTPS-only, or the browser would drop it on http');
  assert.equal(plain.headers.get('strict-transport-security'), null, 'no HSTS on plain http');
  const me = await (await fetch(`${base}/api/me`, { headers: { cookie: plainCookie.split(';')[0], 'X-Forwarded-Proto': 'http' } })).json();
  assert.equal(me.user?.username, 'owner', 'the http login keeps you signed in');

  const secure = await post('/api/login', user, 'https');
  assert.equal(secure.status, 200);
  assert.match(secure.headers.get('set-cookie') || '', /;\s*Secure/i, 'HTTPS-only over https');
  assert.match(secure.headers.get('strict-transport-security') || '', /max-age=/);
});
