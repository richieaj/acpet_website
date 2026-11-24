import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyFor, rewriteForCdn, isMediaPath } from '../src/cdn.js';

test('keyFor decodes and strips the leading slash', () => {
  assert.equal(keyFor('/wp-content/uploads/2026/11/My%20Photo.jpg'), 'wp-content/uploads/2026/11/My Photo.jpg');
  assert.equal(keyFor('/_opt/wp-content/a.1234.webp'), '_opt/wp-content/a.1234.webp');
  assert.equal(keyFor('/bad%E0%A4'), null);
});

test('isMediaPath: images, video and documents only', () => {
  assert.equal(isMediaPath('/wp-content/uploads/a.JPG'), true);
  assert.equal(isMediaPath('/wp-content/uploads/a.pdf'), true);
  assert.equal(isMediaPath('/wp-content/themes/x/style.css'), false);
  assert.equal(isMediaPath('/wp-content/themes/x/app.js'), false);
});

test('rewriteForCdn swaps only files that are on the CDN', () => {
  const synced = new Set(['_opt/wp-content/uploads/a.1.webp', 'wp-content/uploads/b c.png', 'wp-content/v.mp4']);
  const html = [
    '<img src="/_opt/wp-content/uploads/a.1.webp" srcset="/wp-content/uploads/b%20c.png 2x, /wp-content/uploads/missing.png 3x">',
    '<div style="background-image:url(&quot;/_opt/wp-content/uploads/a.1.webp&quot;)"></div>',
    "<div style=\"background:url('/wp-content/uploads/b%20c.png')\"></div>",
    '<link href="/wp-content/themes/t/style.css" rel="stylesheet">',
    '<a href="/about-us/">About</a><video src="/wp-content/v.mp4"></video>',
  ].join('');
  const out = rewriteForCdn(html, 'https://d1.cloudfront.net/', (k) => synced.has(k));
  assert.match(out, /src="https:\/\/d1\.cloudfront\.net\/_opt\/wp-content\/uploads\/a\.1\.webp"/);
  assert.match(out, /srcset="https:\/\/d1\.cloudfront\.net\/wp-content\/uploads\/b%20c\.png 2x, \/wp-content\/uploads\/missing\.png 3x"/);
  assert.match(out, /url\(&quot;https:\/\/d1\.cloudfront\.net\/_opt\/wp-content\/uploads\/a\.1\.webp&quot;\)/);
  assert.match(out, /url\('https:\/\/d1\.cloudfront\.net\/wp-content\/uploads\/b%20c\.png'\)/);
  assert.match(out, /href="\/wp-content\/themes\/t\/style\.css"/);
  assert.match(out, /href="\/about-us\/"/);
  assert.match(out, /<video src="https:\/\/d1\.cloudfront\.net\/wp-content\/v\.mp4">/);
});

test('rewriteForCdn is a no-op without a CDN URL', () => {
  const html = '<img src="/wp-content/uploads/b.png">';
  assert.equal(rewriteForCdn(html, '', () => true), html);
});

test('s3Options: plain AWS by default; a custom endpoint (Google Cloud Storage, R2, MinIO) uses path-style and only required checksums', async () => {
  const { s3Options } = await import('../src/cdn.js');
  const saved = { ...process.env };
  try {
    delete process.env.S3_ENDPOINT;
    process.env.S3_REGION = 'ap-south-1';
    assert.deepEqual(s3Options(), { region: 'ap-south-1' });
    process.env.S3_ENDPOINT = 'https://storage.googleapis.com';
    process.env.S3_REGION = 'auto';
    assert.deepEqual(s3Options(), {
      region: 'auto', endpoint: 'https://storage.googleapis.com', forcePathStyle: true,
      requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED',
    });
  } finally {
    process.env = saved;
  }
});
