import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('starter content: database and large files are put in place once, never over existing content', async () => {
  const { applySeed } = await import('../src/seed.js');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'seed-'));
  const data = path.join(root, 'data');
  fs.mkdirSync(path.join(root, 'seed', 'large'), { recursive: true });
  fs.writeFileSync(path.join(root, 'seed', 'cms.sqlite'), 'DB');
  fs.writeFileSync(path.join(root, 'seed', 'large', 'a.part00'), 'hello ');
  fs.writeFileSync(path.join(root, 'seed', 'large', 'a.part01'), 'world');
  fs.writeFileSync(path.join(root, 'seed', 'large', 'large.json'), JSON.stringify([{ path: 'public/v/a.mp4', size: 11, parts: ['a.part00', 'a.part01'] }]));
  const dbPath = path.join(data, 'cms.sqlite');
  const ctx = process.env.NODE_TEST_CONTEXT;
  delete process.env.NODE_TEST_CONTEXT;
  try {
    assert.deepEqual(applySeed({ root, dbPath, dataDir: data }), ['database', 'public/v/a.mp4']);
    assert.equal(fs.readFileSync(path.join(root, 'public/v/a.mp4'), 'utf8'), 'hello world');
    fs.writeFileSync(dbPath, 'EDITED');
    assert.deepEqual(applySeed({ root, dbPath, dataDir: data }), [], 'second start: nothing to do');
    assert.equal(fs.readFileSync(dbPath, 'utf8'), 'EDITED', 'an existing database is never replaced');
    fs.writeFileSync(path.join(root, 'seed', 'large', 'large.json'), JSON.stringify([{ path: 'public/v/b.mp4', size: 99, parts: ['a.part00'] }]));
    assert.throws(() => applySeed({ root, dbPath, dataDir: data }), /wrong size/);
    assert.equal(fs.existsSync(path.join(root, 'public/v/b.mp4')), false, 'no half file left behind');
  } finally {
    if (ctx !== undefined) process.env.NODE_TEST_CONTEXT = ctx;
  }
});
