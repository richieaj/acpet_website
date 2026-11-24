#!/usr/bin/env node
// Builds WebP copies of every image and optimized theme CSS. Safe to re-run: unchanged files are skipped.
//   npm run optimize
import { getSetting, getPage, listPages } from '../src/db.js';
import { optimizeAll } from '../src/optimize.js';

const html = [getSetting('head', ''), ...listPages().map((p) => getPage(p.id).head_override || '')];
await optimizeAll(html);
console.log('Done. Restart the server (or save any page) to serve the optimized files.');
