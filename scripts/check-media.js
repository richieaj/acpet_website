#!/usr/bin/env node
// Lists media-library files missing from public/ (e.g. content not unpacked) and how many are on the CDN.
//   npm run check-media        (Docker: docker compose exec app npm run check-media)
import fs from 'node:fs';
import path from 'node:path';
import { PUBLIC_DIR, db } from '../src/db.js';
import { cdnEnabled, isSynced, keyFor } from '../src/cdn.js';

const rows = db.prepare('SELECT url FROM media').all();
const missing = rows.filter(({ url }) => !fs.existsSync(path.join(PUBLIC_DIR, ...decodeURIComponent(url).split('/').filter(Boolean))));
const theme = fs.existsSync(path.join(PUBLIC_DIR, 'wp-content', 'themes'));
console.log(`${rows.length - missing.length} of ${rows.length} media files present; theme files ${theme ? 'present' : 'MISSING'}.`);
if (cdnEnabled()) {
  const onCdn = rows.filter(({ url }) => isSynced(keyFor(url))).length;
  console.log(`${onCdn} of ${rows.length} served from the CDN${onCdn < rows.length ? ' (run `npm run cdn:sync` to upload the rest)' : ''}.`);
} else {
  console.log('CDN not configured: files are served by this server (set S3_BUCKET and CDN_URL to use one).');
}
for (const { url } of missing.slice(0, 50)) console.log(`  missing: ${url}`);
if (missing.length > 50) console.log(`  ...and ${missing.length - 50} more`);
db.close();
process.exitCode = missing.length || !theme ? 1 : 0;
