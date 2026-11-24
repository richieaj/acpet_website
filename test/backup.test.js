// Runs the real backup script against a throwaway database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';

const script = path.resolve(import.meta.dirname, '..', 'scripts', 'backup.js');

test('backup makes a readable copy and keeps only the newest BACKUP_KEEP', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-backup-'));
  const out = path.join(tmp, 'backups');
  const env = { ...process.env, DB_PATH: path.join(tmp, 'live.sqlite'), ENV_FILE: path.join(tmp, 'none.env'),
    BACKUP_DIR: out, BACKUP_KEEP: '2', BACKUP_BUCKET: '' };
  try {
    for (let i = 0; i < 3; i++) execFileSync(process.execPath, [script], { env, stdio: 'pipe' });
    const files = fs.readdirSync(out);
    assert.equal(files.length, 2);
    const copy = new DatabaseSync(path.join(out, files[0]), { readOnly: true });
    assert.ok(copy.prepare("SELECT name FROM sqlite_master WHERE name = 'pages'").get());
    copy.close();
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('backup refuses to upload into the public image bucket', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-backup-'));
  const env = { ...process.env, DB_PATH: path.join(tmp, 'live.sqlite'), ENV_FILE: path.join(tmp, 'none.env'),
    BACKUP_DIR: path.join(tmp, 'b'), BACKUP_BUCKET: 'site-images', S3_BUCKET: 'site-images' };
  try {
    assert.throws(() => execFileSync(process.execPath, [script], { env, stdio: 'pipe' }), /must not be the image bucket/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
