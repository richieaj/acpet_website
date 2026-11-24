// Runs the real importer against a tiny fake site on localhost.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';

const script = path.resolve(import.meta.dirname, '..', 'scripts', 'import.js');
const run = promisify(execFile);

const site = { header: 'menu v1', footer: 'footer v1',
  pages: { '': 'home v1 <a href="/a/">A</a> <a href="/b/">B</a>', a: 'page a v1', b: 'page b v1' } };
const html = (body) => `<!doctype html><html><head><title>T</title></head><body>
<header><nav>${site.header}</nav></header><section><p>${body}</p></section><footer>${site.footer}</footer></body></html>`;

test('--only re-imports just the named pages and keeps local edits elsewhere', async () => {
  const server = http.createServer((req, res) => {
    const slug = req.url.replace(/^\/|\/$/g, '');
    if (!(slug in site.pages)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(html(site.pages[slug]));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-import-'));
  const env = { ...process.env, DB_PATH: path.join(tmp, 'cms.sqlite'), ENV_FILE: path.join(tmp, 'none.env') };
  const importer = (...args) => run(process.execPath, [script, `--origin=${origin}`, '--no-assets', ...args], { env });
  let db;
  try {
    await importer();
    db = new DatabaseSync(env.DB_PATH);
    db.prepare("UPDATE pages SET blocks = '[]' WHERE slug = 'b'").run(); // a local admin edit
    db.close();

    site.header = 'menu v2';
    site.footer = 'footer v2';
    site.pages.a = 'page a v2';
    site.pages.b = 'page b v2';
    await assert.rejects(importer(), /--force/); // a plain re-import still refuses
    await importer('--only=a', '--layout=header');

    db = new DatabaseSync(env.DB_PATH, { readOnly: true });
    const page = (slug) => db.prepare('SELECT * FROM pages WHERE slug = ?').get(slug);
    const setting = (k) => db.prepare('SELECT value FROM settings WHERE key = ?').get(k).value;
    assert.match(page('a').blocks, /page a v2/);
    assert.equal(page('a').header_override, null);
    assert.equal(page('a').footer_override, null, 'differs only from the stored footer, so no per-page copy');
    assert.equal(page('b').blocks, '[]', 'pages not named are untouched');
    assert.match(page('').blocks, /home v1/);
    assert.match(setting('header'), /menu v2/);
    assert.match(setting('footer'), /footer v1/, 'only the layout parts named in --layout change');
    const scopes = db.prepare("SELECT scope FROM revisions WHERE author = 'import'").all().map((r) => r.scope);
    assert.deepEqual(scopes.sort(), ['globals', `page:${page('a').id}`]);
    db.close();
  } finally {
    server.close();
    try { db?.close(); } catch { /* already closed */ }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
