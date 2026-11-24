#!/usr/bin/env node
// Uploads every image, video and document (and their optimized copies) to S3 so pages serve them
// from CloudFront. Safe to re-run: only new or changed files are uploaded.
//   npm run cdn:sync
import { syncAll } from '../src/cdn.js';

try {
  const failed = await syncAll();
  console.log('Restart the server (or save any page) so pages pick up the CDN addresses.');
  process.exit(failed ? 1 : 0);
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
