// Speed-oriented rewrites applied to public HTML at serve time (never in the editor, never stored):
// fast CDN for jQuery, optimized images/CSS from the manifest, lazy media, font and CDN preconnects.
import { getManifest } from './optimize.js';
import { cdnUrl, toCdn } from './cdn.js';

const CDN_SWAP = [
  // cdn-script.com serves the exact same jQuery file as cdnjs, but takes 20+ seconds to respond.
  [/https?:\/\/cdn-script\.com\/ajax\/libs\//g, 'https://cdnjs.cloudflare.com/ajax/libs/'],
];

const PRECONNECT = [
  '<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>',
  '<link rel="preconnect" href="https://cdnjs.cloudflare.com" crossorigin>',
  '<link rel="preconnect" href="https://fonts.googleapis.com">',
  '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
];

const EAGER_IMAGES = 4; // logo + first banner images load immediately

function imageFor(images, url) {
  if (images[url]) return images[url].url;
  try {
    const canonical = decodeURIComponent(url).split('/').map(encodeURIComponent).join('/');
    return images[canonical]?.url || null;
  } catch {
    return null;
  }
}

// In edit mode the editor serialises the preview DOM back into content, so everything added here
// must be reversible: swapped image URLs are listed in a JSON map the editor uses to restore the
// originals, and added attributes are named in data-cms-added so the editor strips them.
export function optimizeHtml(html, { edit = false } = {}) {
  const { images, css } = getManifest();
  const reverse = {};
  const added = (attrs) => (edit ? ` data-cms-added="${attrs}"` : '');
  let out = html;
  for (const [re, to] of CDN_SWAP) out = out.replace(re, to);

  const fontLinks = new Set();
  out = out.replace(/(<link\b[^>]*?href=["'])(\/wp-content\/[^"'?#]+\.css)[^"']*(["'][^>]*>)/g, (all, a, href, b) => {
    const c = css[href];
    if (!c) return all;
    c.imports.forEach((i) => fontLinks.add(i));
    return a + c.url + b;
  });

  out = out.replace(/\/wp-content\/[^"'\s)<>]+?\.(?:png|jpe?g|webp|svg)(?=["'\s)<>?#,]|&quot;|$)/gi, (u) => {
    const opt = imageFor(images, u);
    if (!opt) return u;
    reverse[opt] = u;
    return opt;
  });

  let n = 0;
  out = out.replace(/<img\b(?![^>]*\bloading=)/gi, (tag) => (++n <= EAGER_IMAGES ? tag : `<img loading="lazy" decoding="async"${added('loading decoding')}`));
  out = out.replace(/<iframe\b(?![^>]*\bloading=)/gi, `<iframe loading="lazy"${added('loading')}`);
  out = out.replace(/<video\b(?![^>]*\bpreload=)/gi, `<video preload="none"${added('preload')}`);

  // Off-screen slides never scroll into view, so lazy images in sliders would slide in blank.
  // Runs before the page's own scripts start the sliders, which copy these images for looping.
  if (!edit) out = out.replace(/<\/body>/i, `<script>document.querySelectorAll('.owl-carousel img[loading="lazy"],.carousel img[loading="lazy"]').forEach(function(i){i.loading='eager'})</script></body>`);

  let headExtra = PRECONNECT.join('') + (cdnUrl() && !edit ? `<link rel="preconnect" href="${cdnUrl()}">` : '') + [...fontLinks].map((f) => `<link rel="stylesheet" href="${f}">`).join('');
  if (edit) headExtra += `<script type="application/json" id="cms-optmap">${JSON.stringify(reverse).replace(/</g, '\\u003c')}</script>`;
  out = out.replace(/<head>/i, `<head>${headExtra}`);
  // Visitors get media from the CDN; the editor keeps local URLs so saved content never depends on it.
  return edit ? out : toCdn(out);
}
