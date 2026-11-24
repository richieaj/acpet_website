// Assembles a full HTML document from the global shell and a page's blocks.
// In edit mode every editable region is wrapped in comment markers and body scripts are
// neutralised so the admin editor can work on a static DOM and serialise it back.

export const TITLE_PLACEHOLDER = '<!--cms:title-->';
const ICON_LINKS = '<link rel="icon" href="/favicon.png" sizes="192x192">\n<link rel="icon" href="/favicon.ico" sizes="32x32">\n<link rel="apple-touch-icon" href="/apple-touch-icon.png">';

export function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function attrString(json) {
  if (!json) return '';
  let attrs;
  try { attrs = JSON.parse(json); } catch { return ''; }
  return Object.entries(attrs || {})
    .map(([k, v]) => (v === '' ? ` ${k}` : ` ${k}="${escapeHtml(v)}"`))
    .join('');
}

function closingTagFor(openTag) {
  const m = /^<\s*([a-zA-Z0-9-]+)/.exec(openTag || '');
  return m ? `</${m[1]}>` : '';
}

// Turn <script> into an inert data block, remembering the original type so the editor can restore it.
// Attributes are read the way the browser's HTML tokenizer reads them, so a ">" inside a quoted value
// (e.g. data-x=">") or a second type attribute cannot leave the script runnable.
export function disableScripts(html) {
  const s = String(html || '');
  const open = /<script(?=[\s/>])/gi;
  const ws = (c) => c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f';
  let out = '';
  let from = 0;
  let m;
  while ((m = open.exec(s))) {
    let j = m.index + 7;
    const kept = [];
    let original = null;
    while (j < s.length && s[j] !== '>') {
      if (ws(s[j]) || s[j] === '/') { j++; continue; }
      const start = j++;
      while (j < s.length && !ws(s[j]) && !'/>='.includes(s[j])) j++;
      const name = s.slice(start, j).toLowerCase();
      let k = j;
      while (k < s.length && ws(s[k])) k++;
      let value = '';
      if (s[k] === '=') {
        k++;
        while (k < s.length && ws(s[k])) k++;
        if (s[k] === '"' || s[k] === "'") {
          const close = s.indexOf(s[k], k + 1);
          value = s.slice(k + 1, close === -1 ? s.length : close);
          j = close === -1 ? s.length : close + 1;
        } else {
          j = k;
          while (j < s.length && !ws(s[j]) && s[j] !== '>') j++;
          value = s.slice(k, j);
        }
      }
      if (name === 'type') original ??= value;
      else kept.push(s.slice(start, j));
    }
    if (j >= s.length) break; // an unclosed tag never becomes a script element
    out += `${s.slice(from, m.index)}<script${kept.map((a) => ` ${a}`).join('')} type="text/cms-disabled" data-cms-type="${escapeHtml(original ?? '')}">`;
    from = j + 1;
    open.lastIndex = from;
  }
  return out + s.slice(from);
}

// Integrity hashes for CDN files the site loads without one, so a tampered CDN copy is refused.
// shortcut: exact URLs only; a file the staff add later needs its hash added here (or in the tag).
const SRI = {
  'https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css': 'sha384-QWTKZyjpPEjISv5WaRU9OFeRpok6YctnYmDr5pNlyT2bRjXh0JMhjY6hW+ALEwIH',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.6.0/css/all.min.css': 'sha384-h/hnnw1Bi4nbpD6kE7nYfCXzovi622sY5WBxww8ARKwpdLj5kUWjRuyiXaD1U2JT',
  'https://cdnjs.cloudflare.com/ajax/libs/aos/2.3.4/aos.js': 'sha384-n1AULnKdMJlK1oQCLNDL9qZsDgXtH6jRYFCpBtWFc+a9Yve0KSoMn575rk755NJZ',
};
export function addSri(html) {
  return html.replace(/<(link|script)\b[^>]*>/gi, (tag) => {
    if (/\bintegrity=/i.test(tag)) return tag;
    const url = tag.match(/\b(?:href|src)=["']([^"']+)["']/i)?.[1];
    if (!SRI[url]) return tag;
    const cors = /\bcrossorigin\b/i.test(tag) ? '' : ' crossorigin="anonymous"';
    return tag.replace(/\s*\/?>$/, (end) => ` integrity="${SRI[url]}"${cors}${end.trim() === '/>' ? ' />' : '>'}`);
  });
}

/**
 * @param page      page row (blocks already parsed)
 * @param settings  global settings map
 * @param opts      { edit, base, header, footer } — header/footer override the stored values (editor preview)
 */
export function assemble(page, settings, opts = {}) {
  const edit = !!opts.edit;
  const region = (name, html) => (edit ? `<!--cms:${name}-->${disableScripts(html)}<!--/cms-->` : (html || ''));

  let head = page.head_override ?? settings.head ?? '';
  const titleTag = `<title>${escapeHtml(page.title)}</title>`;
  head = head.includes(TITLE_PLACEHOLDER) ? head.replace(TITLE_PLACEHOLDER, titleTag) : `${titleTag}\n${head}`;
  // Site icon (files in public/), unless the head set in the admin already declares its own.
  if (!/rel=["']?(shortcut )?icon\b/i.test(head)) head += `\n${ICON_LINKS}`;
  if (edit) {
    head = `<base href="${escapeHtml(opts.base || '/')}">\n${head}\n<link rel="stylesheet" href="/admin-assets/frame.css">`;
  }

  const header = opts.header ?? page.header_override ?? settings.header ?? '';
  const footer = opts.footer ?? page.footer_override ?? settings.footer ?? '';
  const containerOpen = page.container_open ?? settings.container_open ?? '';
  const blocks = (page.blocks || []).map((b) => region(`block:${b.id}`, b.html)).join('');

  return addSri(`<!doctype html>
<html${attrString(settings.html_attrs) || ' lang="en"'}>
<head>
${head}
</head>
<body${attrString(settings.body_attrs)}>
${containerOpen}${region('header', header)}${blocks}${region('footer', footer)}${region('tail', page.tail)}${closingTagFor(containerOpen)}${region('after', page.after)}
</body>
</html>`);
}

// Plain-text view of a page, used by site search.
export function pageText(page) {
  return (page.blocks || [])
    .filter((b) => b.type !== 'script' && b.type !== 'style')
    .map((b) => b.html)
    .join(' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#8217;|&rsquo;/g, "'")
    .replace(/&#8211;|&ndash;/g, '-')
    .replace(/&[a-z0-9#]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Cuts text without splitting a letter stored as two halves (emoji, or styled letters like 𝐇),
// which would show as a "�" in search results.
const isLow = (c) => c >= 0xdc00 && c <= 0xdfff;
export function safeSlice(text, start, end) {
  let s = Math.max(0, start);
  let e = Math.min(text.length, end);
  if (s > 0 && isLow(text.charCodeAt(s))) s--;
  if (e < text.length && isLow(text.charCodeAt(e))) e--;
  return text.slice(s, e);
}
