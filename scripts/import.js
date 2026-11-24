#!/usr/bin/env node
// Imports the live site into the CMS database and mirrors its wp-content assets into ./public.
//
//   npm run import                    first import
//   npm run import -- --force         re-import (overwrites pages and global layout edited in the admin!)
//   npm run import -- --only=about-us,our-team   re-import just these pages; the shared header/footer and
//                                                every other page stay as they are, old versions go to History
//     add --layout=header,footer to also take the live site's shared header/footer (old one kept in History)
//   options: --max-pages=500 --max-mb=0 (0 = no limit) --no-assets --concurrency=4 --origin=https://...
import * as cheerio from 'cheerio';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  GLOBAL_KEYS, PUBLIC_DIR, addRevision, countUsers, db, getPageBySlug, getSetting, normalizeSlug, pageSnapshot, registerMedia, setSetting, tx,
  upsertPageBySlug,
} from '../src/db.js';
import { TITLE_PLACEHOLDER } from '../src/render.js';

const argv = Object.fromEntries(process.argv.slice(2).map((a) => {
  const [k, v] = a.replace(/^--/, '').split('=');
  return [k, v ?? true];
}));

const ORIGIN = String(argv.origin || process.env.SOURCE_ORIGIN || 'https://acpet.ashoka.edu.in').replace(/\/+$/, '');
const HOST = new URL(ORIGIN).host;
const MAX_PAGES = Number(argv['max-pages'] || 500);
const MAX_BYTES = Number(argv['max-mb'] || 0) * 1024 * 1024;
const CONCURRENCY = Number(argv.concurrency || 4);
// --only= takes slugs or full URLs; the homepage is "/" or "home".
const ONLY = argv.only && argv.only !== true
  ? String(argv.only).split(',').map((s) => s.trim()).filter(Boolean)
    .map((s) => (s === '/' || s === 'home' ? '' : pagePathOf(new URL(s, `${ORIGIN}/`).href)))
  : null;
if (ONLY?.includes(null)) {
  console.error('--only: every entry must be a page on the source site.');
  process.exit(1);
}
// With --only: which parts of the shared layout to replace with the live site's version.
const LAYOUT = argv.layout && argv.layout !== true ? String(argv.layout).split(',').map((s) => s.trim()) : [];
if (LAYOUT.some((k) => !['head', 'header', 'footer'].includes(k))) {
  console.error('--layout takes head, header and/or footer.');
  process.exit(1);
}
const UA = 'Mozilla/5.0 (compatible; ACPET-CMS-importer/1.0)';
const SKIP_TYPES = new Set(['attachment', 'nav_menu_item', 'wp_block', 'wp_template', 'wp_template_part',
  'wp_global_styles', 'wp_navigation', 'wp_font_family', 'wp_font_face']);

if (db.prepare('SELECT COUNT(*) AS n FROM pages').get().n > 0 && !argv.force && !ONLY) {
  console.error('Pages already exist. Re-importing overwrites admin edits; pass --force to continue.');
  process.exit(1);
}

// ---------- helpers ----------

async function fetchWithRetry(url, tries = 3) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow' });
      return res;
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    }
  }
  throw lastErr;
}

async function pool(items, size, worker) {
  let i = 0;
  const runners = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length) {
      const item = items[i++];
      try { await worker(item); } catch (err) { console.warn(`  ! ${item}: ${err.message}`); }
    }
  });
  await Promise.all(runners);
}

const originRe = new RegExp(`(?:https?:)?//${HOST.replace(/\./g, '\\.')}(?::\\d+)?(/?)`, 'gi');
const escapedOriginRe = new RegExp(`(?:https?:)?\\\\/\\\\/${HOST.replace(/\./g, '\\.')}(\\\\/)?`, 'gi');

// Make every same-site URL root-relative so the clone works on any host.
function localize(str) {
  return String(str || '')
    .replace(originRe, '/')
    .replace(escapedOriginRe, '\\/');
}

function pagePathOf(url) {
  let u;
  try { u = new URL(url, ORIGIN); } catch { return null; }
  if (u.host !== HOST || !/^https?:$/.test(u.protocol)) return null;
  if (u.search) return null;
  const p = decodeURIComponent(u.pathname);
  if (/^\/(wp-admin|wp-json|wp-content|wp-includes|feed|comments|xmlrpc|wp-login)/i.test(p)) return null;
  if (/\/(feed|embed|amp)\/?$/i.test(p)) return null;
  if (/\.[a-z0-9]{2,5}$/i.test(p) && !/\.(html?|php)$/i.test(p)) return null;
  return normalizeSlug(p);
}

function openTag(el) {
  const attrs = Object.entries(el.attribs || {})
    .map(([k, v]) => (v === '' ? ` ${k}` : ` ${k}="${String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`))
    .join('');
  return `<${el.name}${attrs}>`;
}

const isElement = (n) => n.type === 'tag' || n.type === 'script' || n.type === 'style';

function labelFor($, node, comments) {
  const comment = comments.reverse().find((c) => c.trim());
  if (comment) {
    const cleaned = comment.replace(/\b(starts?|begins?)\s*(from)?\s*(here)?\b/gi, '').replace(/[-–—]+/g, ' ').trim();
    if (cleaned) return cleaned.slice(0, 80);
  }
  if (node.name === 'script') return 'Script';
  if (node.name === 'style') return 'Styles';
  const cls = ($(node).attr('class') || '').split(/\s+/).filter(Boolean)[0];
  return cls ? `${node.name}.${cls}` : node.name;
}

// ---------- page splitting ----------

function splitPage(html) {
  const $ = cheerio.load(html);
  const h = (n) => $.html(n);

  const titleEl = $('head > title').first();
  const title = titleEl.text().replace(/\s+/g, ' ').trim();
  if (titleEl.length) titleEl.replaceWith(TITLE_PLACEHOLDER);
  const head = ($('head').html() || '').trim();

  const body = $('body');
  const bodyNodes = body.contents().toArray();
  const container = body.children('.ashoka-mainContainer').first();
  let nodes = bodyNodes;
  let containerOpen = '';
  let after = '';
  if (container.length) {
    const ci = bodyNodes.indexOf(container[0]);
    const before = bodyNodes.slice(0, ci).map(h).join('');
    if (before.trim()) console.warn('  ! content before main container ignored');
    after = bodyNodes.slice(ci + 1).map(h).join('');
    containerOpen = openTag(container[0]);
    nodes = container.contents().toArray();
  }

  let footerIdx = nodes.findIndex((n) => isElement(n) && (n.name === 'footer' || $(n).find('footer').length));
  if (footerIdx === -1) footerIdx = nodes.length;

  // The header region runs through the last <header> / sticky quick-links element before any page content.
  let headerEnd = -1;
  for (let i = 0; i < footerIdx; i++) {
    const n = nodes[i];
    if (!isElement(n)) continue;
    if (n.name === 'header' || $(n).hasClass('quickStickyLinksContainer')) headerEnd = i;
    else if (n.name !== 'script' && n.name !== 'style' && headerEnd !== -1) break;
  }
  // Keep the "header ends" comment with the header.
  let headerCut = headerEnd + 1;
  for (let j = headerEnd + 1; headerEnd >= 0 && j < footerIdx && !isElement(nodes[j]); j++) {
    const n = nodes[j];
    if (n.type === 'comment' && /header/i.test(n.data) && /end/i.test(n.data)) headerCut = j + 1;
    else if (!(n.type === 'text' && !n.data.trim())) break;
  }

  const header = nodes.slice(0, headerCut).map(h).join('');
  const footer = footerIdx < nodes.length ? h(nodes[footerIdx]) : '';
  const tail = nodes.slice(footerIdx + 1).map(h).join('');

  const blocks = [];
  let pending = [];
  let pendingComments = [];
  for (const n of nodes.slice(headerCut, footerIdx)) {
    if (!isElement(n)) {
      pending.push(n);
      if (n.type === 'comment') pendingComments.push(n.data);
      continue;
    }
    blocks.push({
      id: crypto.randomBytes(5).toString('hex'),
      label: labelFor($, n, pendingComments),
      type: n.name === 'script' ? 'script' : n.name === 'style' ? 'style' : 'section',
      html: [...pending, n].map(h).join(''),
    });
    pending = [];
    pendingComments = [];
  }
  if (pending.length) {
    const rest = pending.map(h).join('');
    if (blocks.length) blocks[blocks.length - 1].html += rest;
    else if (rest.trim()) blocks.push({ id: crypto.randomBytes(5).toString('hex'), label: 'Content', type: 'section', html: rest });
  }

  const links = $('a[href]').toArray().map((a) => $(a).attr('href'));

  const loc = (s) => localize(s);
  return {
    title,
    head: loc(head),
    header: loc(header),
    footer: loc(footer),
    tail: loc(tail),
    after: loc(after),
    containerOpen: loc(containerOpen),
    htmlAttrs: JSON.stringify($('html').attr() || {}),
    bodyAttrs: JSON.stringify(body.attr() || {}),
    blocks: blocks.map((b) => ({ ...b, html: loc(b.html) })),
    links,
  };
}

// ---------- discovery ----------

async function discoverFromRest() {
  const found = new Set();
  let types = {};
  try {
    const res = await fetchWithRetry(`${ORIGIN}/wp-json/wp/v2/types`);
    if (res.ok) types = await res.json();
  } catch { /* REST API unavailable: rely on crawling */ }
  for (const [slug, t] of Object.entries(types)) {
    if (SKIP_TYPES.has(slug) || !t.rest_base) continue;
    for (let page = 1; page < 50; page++) {
      const res = await fetchWithRetry(`${ORIGIN}/wp-json/${t.rest_namespace || 'wp/v2'}/${t.rest_base}?per_page=100&page=${page}&_fields=link,status`);
      if (!res.ok) break;
      const items = await res.json();
      if (!Array.isArray(items) || !items.length) break;
      for (const it of items) if (it.link) found.add(it.link);
      const totalPages = Number(res.headers.get('x-wp-totalpages') || 1);
      if (page >= totalPages) break;
    }
    console.log(`  REST ${slug}: ${found.size} urls so far`);
  }
  return [...found];
}

// ---------- assets ----------

const assetQueue = new Set();
const assetDone = new Set();
const skippedAssets = [];

function collectAssets(str) {
  const s = String(str || '');
  const add = (raw) => {
    let p = raw.replace(/&amp;/g, '&').split(/[?#]/)[0];
    p = p.replace(/[.,;]+$/, '');
    if (p.length > 13) assetQueue.add(p);
  };
  for (const m of s.matchAll(/\/wp-(?:content|includes)\/[^"'\s)<>\\]+/g)) add(m[0]);
  for (const m of s.matchAll(/\\\/wp-(?:content|includes)\\\/[^"'\s)<>]+/g)) add(m[0].replace(/\\\//g, '/'));
}

function diskPathFor(urlPath) {
  let decoded;
  try { decoded = decodeURIComponent(urlPath); } catch { decoded = urlPath; }
  const full = path.join(PUBLIC_DIR, ...decoded.split('/').filter(Boolean));
  if (!full.startsWith(PUBLIC_DIR + path.sep)) throw new Error('path escapes public dir');
  return full;
}

async function downloadAsset(urlPath) {
  if (assetDone.has(urlPath)) return;
  assetDone.add(urlPath);
  for (let attemptNo = 1; ; attemptNo++) {
    try {
      return await downloadAssetOnce(urlPath);
    } catch (err) {
      if (attemptNo >= 3) throw err;
      console.warn(`  ~ retrying ${urlPath} (${err.message})`);
    }
  }
}

async function downloadAssetOnce(urlPath) {
  const dest = diskPathFor(urlPath);
  if (fs.existsSync(dest) && !argv['refresh-assets']) {
    afterDownload(urlPath, dest, fs.statSync(dest).size);
    return;
  }
  const res = await fetchWithRetry(ORIGIN + urlPath);
  if (!res.ok) { skippedAssets.push(`${urlPath} (HTTP ${res.status})`); return; }
  const len = Number(res.headers.get('content-length') || 0);
  if (MAX_BYTES && len > MAX_BYTES) {
    skippedAssets.push(`${urlPath} (${(len / 1048576).toFixed(1)} MB > limit)`);
    await res.body?.cancel();
    return;
  }
  let buf = Buffer.from(await res.arrayBuffer());
  if (/\.css$/i.test(urlPath)) {
    const css = localize(buf.toString('utf8'));
    buf = Buffer.from(css, 'utf8');
    for (const m of css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)|@import\s+['"]([^'"]+)['"]/g)) {
      const ref = (m[1] || m[2] || '').trim();
      if (!ref || ref.startsWith('data:') || ref.startsWith('#')) continue;
      try {
        const abs = new URL(ref, ORIGIN + urlPath);
        if (abs.host === HOST) assetQueue.add(abs.pathname);
      } catch { /* ignore malformed */ }
    }
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, buf);
  afterDownload(urlPath, dest, buf.length);
}

function afterDownload(urlPath, _dest, size) {
  if (/^\/wp-content\/(uploads|themes)\//i.test(urlPath) && !/\.(css|js|map|php)$/i.test(urlPath)) {
    registerMedia(urlPath, size);
  }
}

// ---------- main ----------

async function main() {
  console.log(`Importing ${ORIGIN}`);
  const seeds = new Set(['', ...(ONLY || [])]);
  if (!ONLY) {
    for (const link of await discoverFromRest()) {
      const p = pagePathOf(link);
      if (p !== null) seeds.add(p);
    }
  }
  console.log(`Seed pages: ${seeds.size}`);

  const queue = [...seeds];
  const seen = new Set(queue);
  const results = new Map();

  while (queue.length && results.size < MAX_PAGES) {
    const batch = queue.splice(0, CONCURRENCY * 2);
    await pool(batch, CONCURRENCY, async (slug) => {
      if (results.size >= MAX_PAGES) return;
      const res = await fetchWithRetry(`${ORIGIN}/${slug ? `${slug}/` : ''}`);
      const finalPath = pagePathOf(res.url);
      if (!res.ok || !(res.headers.get('content-type') || '').includes('text/html')) {
        console.log(`  - /${slug} skipped (HTTP ${res.status})`);
        return;
      }
      if (finalPath !== null && finalPath !== slug) {
        // Redirect: import under the final path only once.
        if (seen.has(finalPath) && finalPath !== slug) return;
        seen.add(finalPath);
      }
      const key = finalPath ?? slug;
      const html = await res.text();
      if (!html.trim()) {
        console.log(`  - /${slug} skipped (empty response)`);
        return;
      }
      const parsed = splitPage(html);
      results.set(key, parsed);
      console.log(`  + /${key}  (${parsed.blocks.length} blocks)`);
      if (ONLY) return;
      for (const href of parsed.links) {
        const p = pagePathOf(href);
        if (p !== null && !seen.has(p)) { seen.add(p); queue.push(p); }
      }
    });
  }

  if (!results.has('')) throw new Error('Homepage could not be imported');
  // Overrides are judged against the live homepage's layout, the same way in both modes.
  const home = results.get('');
  if (ONLY) {
    const missing = ONLY.filter((s) => !results.has(s));
    if (missing.length) console.warn(`  ! not imported: ${missing.map((s) => `/${s}`).join(', ')}`);
    if (!ONLY.includes('')) results.delete(''); // fetched only for the comparison
    if (!results.size) throw new Error('No pages could be imported');
  }

  // Most common tail becomes the default for generated pages (search, 404).
  const tailCounts = new Map();
  for (const r of results.values()) tailCounts.set(r.tail, (tailCounts.get(r.tail) || 0) + 1);
  const defaultTail = ONLY ? getSetting('default_tail') : [...tailCounts.entries()].sort((a, b) => b[1] - a[1])[0][0];

  const layoutUpdates = ONLY ? LAYOUT.filter((k) => home[k] !== getSetting(k)) : [];
  if (ONLY) {
    for (const k of ['head', 'header', 'footer']) {
      if (home[k] !== getSetting(k) && !LAYOUT.includes(k)) {
        console.warn(`  ! the live ${k} differs from the stored shared ${k}; kept the stored one (pass --layout=${k} to update it)`);
      }
    }
  }

  tx(() => {
    if (layoutUpdates.length) {
      addRevision('globals', Object.fromEntries(GLOBAL_KEYS.map((k) => [k, getSetting(k, '')])), 'import');
      for (const k of layoutUpdates) setSetting(k, home[k]);
      console.log(`  updated the shared ${layoutUpdates.join(', ')} (old version kept in History)`);
    }
    for (const [slug] of results) {
      const existing = ONLY && getPageBySlug(slug);
      if (existing) {
        addRevision(`page:${existing.id}`, pageSnapshot(existing), 'import');
      }
    }
    if (!ONLY) {
      setSetting('head', home.head);
      setSetting('header', home.header);
      setSetting('footer', home.footer);
      setSetting('container_open', home.containerOpen);
      setSetting('html_attrs', home.htmlAttrs);
      setSetting('body_attrs', home.bodyAttrs);
      setSetting('default_tail', defaultTail);
      setSetting('source_origin', ORIGIN);
      setSetting('imported_at', new Date().toISOString());
    }
    for (const [slug, r] of results) {
      upsertPageBySlug({
        slug,
        title: r.title,
        status: 'published',
        blocks: r.blocks,
        tail: r.tail,
        after: r.after,
        head_override: r.head === home.head ? null : r.head,
        header_override: r.header === home.header ? null : r.header,
        footer_override: r.footer === home.footer ? null : r.footer,
        container_open: r.containerOpen === home.containerOpen ? null : r.containerOpen,
        source_url: `${ORIGIN}/${slug ? `${slug}/` : ''}`,
      });
    }
  });
  console.log(`Saved ${results.size} pages.`);

  if (argv['no-assets']) {
    console.log('Skipping assets (--no-assets). Missing files are redirected to the source site at runtime.');
  } else {
    const strings = [getSetting('head'), getSetting('header'), getSetting('footer'), defaultTail];
    for (const r of results.values()) strings.push(r.head, r.header, r.footer, r.tail, r.after, ...r.blocks.map((b) => b.html));
    strings.forEach(collectAssets);
    while (assetQueue.size) {
      const batch = [...assetQueue].filter((p) => !assetDone.has(p));
      assetQueue.clear();
      if (!batch.length) break;
      console.log(`Downloading ${batch.length} assets...`);
      await pool(batch, CONCURRENCY * 2, downloadAsset);
    }
    console.log(`Assets mirrored: ${assetDone.size - skippedAssets.length}`);
    if (skippedAssets.length) console.log(`Skipped ${skippedAssets.length}:\n  ${skippedAssets.slice(0, 50).join('\n  ')}`);
  }

  if (countUsers() === 0) console.log('\nNo admin user yet: run `npm start` and open /admin to create one.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
