#!/usr/bin/env node
// Makes a safe, consistent copy of the database while the site keeps running, checks the copy,
// keeps the newest BACKUP_KEEP copies locally and, if BACKUP_BUCKET is set, uploads it to S3.
//   npm run backup
// Copying cms.sqlite by hand while the server runs can give a broken copy; this uses VACUUM INTO.
// .env is not included on purpose: back it up separately, never next to the database.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ROOT, db } from '../src/db.js';

const dir = path.resolve(process.env.BACKUP_DIR || path.join(ROOT, 'data', 'backups'));
const keep = Math.max(1, Number(process.env.BACKUP_KEEP) || 14);
const bucket = process.env.BACKUP_BUCKET || '';

try {
  if (bucket && bucket === process.env.S3_BUCKET) {
    throw new Error('BACKUP_BUCKET must not be the image bucket (S3_BUCKET): CloudFront could serve the backup to anyone.');
  }
  fs.mkdirSync(dir, { recursive: true });
  const name = `cms-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`;
  const file = path.join(dir, name);
  db.prepare('VACUUM INTO ?').run(file);

  const copy = new DatabaseSync(file, { readOnly: true });
  const check = copy.prepare('PRAGMA integrity_check').get();
  const pages = copy.prepare('SELECT COUNT(*) AS n FROM pages').get().n;
  copy.close();
  if (Object.values(check)[0] !== 'ok') throw new Error(`Backup ${file} failed its integrity check.`);
  console.log(`Saved ${file} (${pages} pages, ${(fs.statSync(file).size / 1024).toFixed(0)} KB).`);

  if (bucket) {
    const { S3Client, PutObjectCommand } = await import('@aws-sdk/client-s3');
    const key = `${(process.env.BACKUP_PREFIX ?? 'cms-backups/').replace(/^\/+/, '')}${name}`;
    const { s3Options } = await import('../src/cdn.js');
    const client = new S3Client(s3Options());
    await client.send(new PutObjectCommand({
      Bucket: bucket, Key: key, Body: fs.readFileSync(file),
      // AWS only; Google Cloud Storage and the other S3-compatible stores encrypt by default.
      ...(process.env.S3_ENDPOINT ? {} : { ServerSideEncryption: 'AES256' }),
    }));
    console.log(`Uploaded to s3://${bucket}/${key}`);
  }

  const old = fs.readdirSync(dir).filter((f) => /^cms-.*\.sqlite$/.test(f)).sort().reverse().slice(keep);
  for (const f of old) fs.rmSync(path.join(dir, f));
  if (old.length) console.log(`Removed ${old.length} older local backup(s); keeping the newest ${keep}.`);
} catch (err) {
  console.error(`Backup failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  db.close();
}
