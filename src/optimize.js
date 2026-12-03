// Builds optimized copies of images and theme CSS under public/_opt and records them in a manifest.
// Originals are never modified: page content keeps referencing them, and perf.js swaps in the
// optimized URLs when HTML is served.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { PUBLIC_DIR, ROOT } from './db.js';

const OPT_DIR = path.join(PUBLIC_DIR, '_opt');
const MANIFEST = path.join(ROOT, 'data', 'opt-manifest.json');
const MAX_WIDTH = 1920;
const QUALITY = 78;
const MIN_SVG_BYTES = 100 * 1024; // SVGs below this are kept as vectors

let manifest = null;
const listeners = new Set();

export function onManifestChange(fn) { listeners.add(fn); }

export function getManifest() {
  if (!manifest) {
    try { manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')); } catch { manifest = {}; }
    manifest.images ||= {};
    manifest.css ||= {};
  }
  return manifest;
}

function saveManifest() {
  fs.writeFileSync(MANIFEST, JSON.stringify(manifest));
  for (const fn of listeners) fn();
}

function diskPath(urlPath) {
  const full = path.join(PUBLIC_DIR, ...decodeURIComponent(urlPath).split('/').filter(Boolean));
  if (!full.startsWith(PUBLIC_DIR + path.sep)) throw new Error('path escapes public dir');
  return full;
}

function fingerprint(stat) {
  return crypto.createHash('sha1').update(`${stat.size}:${stat.mtimeMs}`).digest('hex').slice(0, 8);
}

function optUrlFor(urlPath, hash, ext) {
  const rel = decodeURIComponent(urlPath).replace(/^\/+/, '').replace(/\.[^./]+$/, '');
  return { url: `/_opt/${rel.split('/').map(encodeURIComponent).join('/')}.${hash}.${ext}`, file: path.join(OPT_DIR, ...rel.split('/')) + `.${hash}.${ext}` };
}

const IMAGE_RE = /\.(png|jpe?g|webp|svg)$/i;

// The image library recognises formats by content, so a TIFF or HEIF file renamed .jpg would reach
// other decoders. Only files whose first bytes match their extension are decoded.
export function contentMatchesExt(file, head) {
  const ext = path.extname(file).slice(1).toLowerCase();
  if (ext === 'png') return head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (ext === 'jpg' || ext === 'jpeg') return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  if (ext === 'webp') return head.toString('latin1', 0, 4) === 'RIFF' && head.toString('latin1', 8, 12) === 'WEBP';
  if (ext === 'svg') return /^(﻿)?\s*</.test(head.toString('utf8'));
  return false;
}

function readHead(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(64);
    return buf.subarray(0, fs.readSync(fd, buf, 0, 64, 0));
  } finally {
    fs.closeSync(fd);
  }
}

/** Optimize one image. Returns the optimized URL, or null when the original is already best. */
export async function optimizeImage(urlPath, { save = true } = {}) {
  if (!IMAGE_RE.test(urlPath)) return null;
  const m = getManifest();
  let src;
  try { src = diskPath(urlPath); } catch { return null; }
  if (!fs.existsSync(src)) return null;
  const stat = fs.statSync(src);
  const hash = fingerprint(stat);
  const existing = m.images[urlPath];
  if (existing && existing.hash === hash) return existing.url;
  const isSvg = /\.svg$/i.test(urlPath);
  if (isSvg && stat.size < MIN_SVG_BYTES) return null;

  if (!contentMatchesExt(src, readHead(src))) {
    m.images[urlPath] = { hash, url: null, error: 'content does not match the file extension' };
    if (save) saveManifest();
    return null;
  }

  const { url, file } = optUrlFor(urlPath, hash, 'webp');
  try {
    // sharp's default pixel limit (about 268 megapixels) stays on, so a tiny file cannot expand into gigabytes.
    let img = sharp(src, { density: isSvg ? 144 : 72, animated: false }).rotate();
    const meta = await img.metadata();
    if ((meta.width || 0) > MAX_WIDTH) img = img.resize({ width: MAX_WIDTH, withoutEnlargement: true });
    const buf = await img.webp({ quality: QUALITY, effort: 5, alphaQuality: 90 }).toBuffer();
    if (buf.length >= stat.size * 0.9) {
      m.images[urlPath] = { hash, url: null };
    } else {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, buf);
      m.images[urlPath] = { hash, url, from: stat.size, to: buf.length };
    }
  } catch (err) {
    m.images[urlPath] = { hash, url: null, error: err.message };
  }
  if (save) saveManifest();
  return m.images[urlPath].url;
}

function cssMin(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{};,>])\s*/g, '$1')
    .replace(/;}/g, '}')
    .trim();
}

/** Optimized copy of a same-site stylesheet: @imports lifted out (loaded as <link>), images swapped, minified. */
export async function optimizeCss(urlPath, { save = true } = {}) {
  const m = getManifest();
  let src;
  try { src = diskPath(urlPath); } catch { return null; }
  if (!fs.existsSync(src)) return null;
  const stat = fs.statSync(src);
  const hash = fingerprint(stat);
  const imgHashes = [];
  let css = fs.readFileSync(src, 'utf8');
  const imports = [];
  css = css.replace(/@import\s+(?:url\()?\s*["']?([^"')]+)["']?\s*\)?\s*;/g, (_all, href) => { imports.push(href); return ''; });

  const refs = [...css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map((x) => x[1]).filter((r) => !/^(data:|https?:|#)/.test(r));
  const resolved = new Map();
  for (const ref of new Set(refs)) {
    const abs = new URL(ref, `http://x${urlPath}`).pathname;
    const opt = await optimizeImage(abs, { save: false });
    imgHashes.push(m.images[abs]?.hash || '');
    // The optimized CSS lives elsewhere, so every relative reference becomes root-relative.
    resolved.set(ref, opt || abs);
  }
  const key = `${hash}-${crypto.createHash('sha1').update(imgHashes.join()).digest('hex').slice(0, 6)}`;
  if (m.css[urlPath]?.key === key) return m.css[urlPath];
  css = css.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g, (all, q, ref) => (resolved.has(ref) ? `url(${q}${resolved.get(ref)}${q})` : all));
  const { url, file } = optUrlFor(urlPath, key, 'css');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, cssMin(css));
  m.css[urlPath] = { key, url, imports };
  if (save) saveManifest();
  return m.css[urlPath];
}

/** Fresh copies of the stylesheets already in use whose file changed since (e.g. a theme fix that came with
 * `git pull`). Run when the server starts; unchanged files are skipped, so it costs nothing. Returns those refreshed. */
export async function refreshStylesheets() {
  const before = Object.fromEntries(Object.entries(getManifest().css).map(([u, c]) => [u, c.key]));
  for (const url of Object.keys(before)) await optimizeCss(url);
  return Object.keys(before).filter((u) => getManifest().css[u]?.key !== before[u]);
}

/** Optimize every image under wp-content plus every same-site stylesheet referenced in the given HTML. */
export async function optimizeAll(htmlStrings = [], log = console.log) {
  getManifest();
  const files = [];
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (IMAGE_RE.test(e.name)) files.push('/' + path.relative(PUBLIC_DIR, full).split(path.sep).map(encodeURIComponent).join('/'));
    }
  };
  walk(path.join(PUBLIC_DIR, 'wp-content'));
  log(`Optimizing ${files.length} images…`);
  let i = 0;
  const workers = Array.from({ length: 4 }, async () => {
    while (i < files.length) {
      const f = files[i++];
      await optimizeImage(f, { save: false });
      if (i % 50 === 0) log(`  ${i}/${files.length}`);
    }
  });
  await Promise.all(workers);
  const sheets = new Set();
  for (const html of htmlStrings) {
    for (const x of String(html || '').matchAll(/href=["'](\/wp-content\/[^"'?#]+\.css)/g)) sheets.add(x[1]);
  }
  for (const s of sheets) await optimizeCss(s, { save: false });
  saveManifest();
  const imgs = Object.values(manifest.images).filter((x) => x.url);
  const before = imgs.reduce((a, x) => a + x.from, 0);
  const after = imgs.reduce((a, x) => a + x.to, 0);
  log(`Images: ${imgs.length} optimized, ${(before / 1048576).toFixed(0)} MB -> ${(after / 1048576).toFixed(0)} MB. Stylesheets: ${sheets.size}.`);
}
