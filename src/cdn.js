// Optional S3 + CloudFront delivery for media. Local files stay the source of truth: files are copied
// to S3, recorded in data/cdn-manifest.json, and only recorded files are served from the CDN URL.
// Without S3_BUCKET and CDN_URL configured, nothing here does anything.
import fs from 'node:fs';
import path from 'node:path';
import { PUBLIC_DIR, ROOT, mimeFor } from './db.js';

const MANIFEST = path.join(ROOT, 'data', 'cdn-manifest.json');
const MEDIA_RE = /\.(jpe?g|png|gif|webp|svg|avif|ico|mp4|webm|mov|m4v|ogv|mp3|wav|ogg|m4a|pdf|docx?|xlsx?|pptx?|csv|zip)$/i;

const cfg = () => ({
  bucket: process.env.S3_BUCKET || '',
  region: process.env.S3_REGION || 'ap-south-1',
  cdnUrl: (process.env.CDN_URL || '').replace(/\/+$/, ''),
});

export const cdnEnabled = () => !!(cfg().bucket && cfg().cdnUrl);
export const cdnUrl = () => (cdnEnabled() ? cfg().cdnUrl : '');
export const isMediaPath = (p) => MEDIA_RE.test(p);

/** S3 object key for a site path such as /wp-content/uploads/a%20b.jpg, or null if it cannot be decoded. */
export function keyFor(urlPath) {
  try { return decodeURIComponent(urlPath).replace(/^\/+/, ''); } catch { return null; }
}

const encodeKey = (key) => key.split('/').map(encodeURIComponent).join('/');

/** Point media URLs in HTML at the CDN, but only for files isSynced(key) confirms are uploaded. */
export function rewriteForCdn(html, base, isSynced) {
  if (!base) return html;
  const root = base.replace(/\/+$/, '');
  // A site path starts right after a quote, paren, space, comma, = or ; (the end of &quot;).
  return html.replace(/(?<=["'(\s,=;])\/(?:_opt|wp-content)\/[^"'\s)<>?#,&]+/g, (p) => {
    if (!isMediaPath(p)) return p;
    const key = keyFor(p);
    return key && isSynced(key) ? `${root}/${encodeKey(key)}` : p;
  });
}

// ---------- manifest of uploaded files ----------

let manifest = null;
function getManifest() {
  if (!manifest) {
    try { manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')); } catch { manifest = {}; }
  }
  return manifest;
}
const saveManifest = () => fs.writeFileSync(MANIFEST, JSON.stringify(getManifest()));
export const isSynced = (key) => !!getManifest()[key];

/** HTML for visitors with media served from the CDN (no-op when the CDN is not configured). */
export const toCdn = (html) => rewriteForCdn(html, cdnUrl(), isSynced);

// ---------- S3 ----------

/**
 * S3 client settings. S3_ENDPOINT points the same code at an S3-compatible store instead of AWS:
 * Google Cloud Storage (https://storage.googleapis.com, HMAC keys), Cloudflare R2, MinIO.
 * Those stores reject the AWS SDK's newer default checksums, so only required ones are sent.
 */
export function s3Options() {
  const region = process.env.S3_REGION || 'ap-south-1';
  const endpoint = process.env.S3_ENDPOINT || '';
  if (!endpoint) return { region };
  return { region, endpoint, forcePathStyle: true, requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED' };
}

let clientPromise = null;
async function s3() {
  // Loaded lazily so the site runs without the AWS SDK being touched when the CDN is off.
  clientPromise ||= import('@aws-sdk/client-s3').then((m) => ({ m, client: new m.S3Client(s3Options()) }));
  return clientPromise;
}

function localFile(urlPath) {
  const key = keyFor(urlPath);
  if (!key) return null;
  const full = path.join(PUBLIC_DIR, ...key.split('/'));
  return full.startsWith(PUBLIC_DIR + path.sep) ? { key, full } : null;
}

/** Upload one public file to S3 if it changed since the last upload. Returns true when it is on the CDN. */
export async function syncFile(urlPath, { save = true } = {}) {
  if (!cdnEnabled() || !urlPath || !isMediaPath(urlPath)) return false;
  const f = localFile(urlPath);
  if (!f || !fs.existsSync(f.full)) return false;
  const stat = fs.statSync(f.full);
  const stamp = `${stat.size}:${Math.round(stat.mtimeMs)}`;
  const m = getManifest();
  if (m[f.key] === stamp) return true;
  const { m: sdk, client } = await s3();
  await client.send(new sdk.PutObjectCommand({
    Bucket: cfg().bucket,
    Key: f.key,
    Body: fs.createReadStream(f.full),
    ContentLength: stat.size,
    ContentType: mimeFor(f.key),
    // Optimized copies have a content hash in their name; originals can change under the same name.
    CacheControl: f.key.startsWith('_opt/') ? 'public, max-age=31536000, immutable' : 'public, max-age=604800',
    // S3 cannot send the sandbox CSP the site adds; "attachment" still lets <img> show the SVG but a
    // direct visit downloads it instead of running any script inside it on the CDN address.
    ...(/\.svg$/i.test(f.key) ? { ContentDisposition: 'attachment' } : {}),
  }));
  m[f.key] = stamp;
  if (save) saveManifest();
  return true;
}

/** Delete a file from S3 and stop serving it from the CDN. */
export async function removeFile(urlPath) {
  if (!cdnEnabled() || !urlPath) return;
  const key = keyFor(urlPath);
  const m = getManifest();
  if (!key || !m[key]) return;
  delete m[key];
  saveManifest(); // stop pointing pages at it before the delete, so pages never link a missing file
  const { m: sdk, client } = await s3();
  await client.send(new sdk.DeleteObjectCommand({ Bucket: cfg().bucket, Key: key }));
}

/** Upload every media file under public/wp-content and public/_opt that is new or changed. */
export async function syncAll(log = console.log) {
  if (!cdnEnabled()) throw new Error('Set S3_BUCKET and CDN_URL (see .env.example) first.');
  const files = [];
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (MEDIA_RE.test(e.name)) files.push('/' + path.relative(PUBLIC_DIR, full).split(path.sep).map(encodeURIComponent).join('/'));
    }
  };
  walk(path.join(PUBLIC_DIR, 'wp-content'));
  walk(path.join(PUBLIC_DIR, '_opt'));
  log(`Checking ${files.length} files…`);
  let i = 0;
  let failed = 0;
  const workers = Array.from({ length: 6 }, async () => {
    while (i < files.length) {
      const f = files[i++];
      try { await syncFile(f, { save: false }); } catch (err) { failed++; log(`  failed ${f}: ${err.message}`); }
      if (i % 100 === 0) { saveManifest(); log(`  ${i}/${files.length}`); }
    }
  });
  await Promise.all(workers);
  saveManifest();
  log(`Done: ${Object.keys(getManifest()).length} files on the CDN${failed ? `, ${failed} failed (run again to retry)` : ''}.`);
  return failed;
}
