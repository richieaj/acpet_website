// Admin panel: page list, visual page editor, media library, global layout and users.

import { ALIGNS, currentAlign, withAlign, repeatingItem, readingOrder, clampPct, freeItemStyle, STARTERS, FREE_CSS, BP, bpFor, snapshot, createHistory, dropSlot, dragShifts, dropIndex, moveItem, dropBefore, isWrapper, TEXT_PROPS, cssFromMap, withStyle, withHidden, effectiveStyle, parseStyleMap, SHADOWS, SWATCHES, withFreePlacement, withoutFreePlacement, isFreePlaced, coverOverflow, shiftFocus, swapColumn, snapGuides } from './editor-tools.js';
import { WIDGETS, WIDGET_GROUPS, COLUMN_PRESETS, columnSpan, withColumnSpan, isColumn, iconClass, readIcon, withIcon, cleanHref, popupAutoScript, slideHtml, galleryItemHtml, SLIDER_CSS, SLIDER_RATIOS, logoGridItemHtml, ALERTS } from './widgets.js';

// ---------- tiny DOM + API helpers ----------

const PROPS = new Set(['value', 'checked', 'selected', 'disabled', 'multiple', 'hidden']);

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (PROPS.has(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const qs = (sel, root = document) => root.querySelector(sel);

// Every password box gets a Show/Hide button, wherever and whenever it appears.
function addPasswordToggle(input) {
  input.dataset.toggle = '';
  const btn = h('button', { type: 'button', class: 'pw-toggle', 'aria-pressed': 'false', 'aria-label': 'Show password', title: 'Show password' }, 'Show');
  btn.addEventListener('click', (e) => {
    e.preventDefault(); // a button inside a <label> must not also act on the label
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.textContent = show ? 'Hide' : 'Show';
    btn.setAttribute('aria-pressed', String(show));
    btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    btn.title = btn.getAttribute('aria-label');
    input.focus();
  });
  const wrap = h('span', { class: 'pw-wrap' });
  input.replaceWith(wrap);
  wrap.append(input, btn);
}
new MutationObserver(() => {
  document.querySelectorAll('input[type="password"]:not([data-toggle])').forEach(addPasswordToggle);
}).observe(document.body, { childList: true, subtree: true });
// Leaving a screen with a password showing would leave it readable: hide them all before a form is sent.
document.addEventListener('submit', (e) => {
  e.target.querySelectorAll?.('input[data-toggle][type="text"]').forEach((i) => i.nextElementSibling?.click());
}, true);

async function api(path, { method = 'GET', body } = {}) {
  const headers = { 'X-Requested-With': 'cms' };
  let payload = body;
  if (body && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`/api${path}`, { method, headers, body: payload, credentials: 'same-origin' });
  const isJson = (res.headers.get('content-type') || '').includes('json');
  const data = isJson ? await res.json() : await res.text();
  if (res.status === 401 && path !== '/login') {
    leaveGuard = null;
    renderAuth(false);
    throw new Error('Session expired, please log in again');
  }
  if (!res.ok) {
    const err = new Error(res.status === 409 && data?.error === 'conflict' ? 'Someone else changed this page' : (isJson && data.error) || res.statusText);
    Object.assign(err, { status: res.status, data });
    throw err;
  }
  return data;
}

// "#abc", "#aabbcc" or "rgb(a)(…)" as "#aabbcc" for <input type="color">; transparent reads as white.
function toHex(color) {
  const c = String(color || '').trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(c)) return c;
  if (/^#[0-9a-f]{3}$/.test(c)) return `#${[...c.slice(1)].map((x) => x + x).join('')}`;
  const m = c.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+))?/);
  if (!m || m[4] === '0') return '#ffffff';
  return `#${m.slice(1, 4).map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
}

// Page fields a draft holds (matches DRAFT_FIELDS in src/db.js).
const DRAFT_FIELDS = ['title', 'slug', 'blocks', 'tail', 'after', 'head_override', 'header_override', 'footer_override', 'container_open'];

function toast(msg, isError = false) {
  const t = h('div', { class: `toast${isError ? ' err' : ''}` }, msg);
  qs('#toast-root').append(t);
  setTimeout(() => t.remove(), isError ? 6000 : 2500);
}

async function attempt(fn) {
  try { return await fn(); } catch (err) { toast(err.message, true); return undefined; }
}

// A Publish button says where things stand at a glance: "Publish" while there is something to put live,
// "Publishing…" while it goes out, then "Published ✓", greyed out, until the next change.
// state: 'pending' | 'busy' | 'live'. label: the wording for 'pending' (e.g. "Publish page").
function setPublishState(btn, state, label = 'Publish') {
  btn.disabled = state !== 'pending';
  btn.classList.toggle('published', state === 'live');
  btn.textContent = state === 'live' ? 'Published ✓' : state === 'busy' ? 'Publishing…' : label;
  btn.title = state === 'live' ? 'Everything here is live. Make a change to publish again.'
    : state === 'busy' ? 'Putting your changes live…' : 'Put the changes on the live site';
}

const fmtSize = (n) => (n == null ? '' : n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const fmtDate = (s) => (s ? new Date(`${s.replace(' ', 'T')}Z`).toLocaleString() : '');
const fileName = (url) => decodeURIComponent(url.split('/').pop() || url);
const pageUrl = (slug) => (slug ? `/${slug}/` : '/');
// Names of the shared layout parts in a draft, for dialogs: "the header and footer".
const LAYOUT_PARTS = { header: 'header', footer: 'footer', head: 'head code (CSS and meta tags)', default_tail: 'scripts for new pages' };
const layoutParts = (keys) => {
  const names = keys.map((k) => LAYOUT_PARTS[k] || k);
  return `the shared ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] || 'layout'}`;
};
const newId = () => Math.random().toString(16).slice(2, 12);

// ---------- modals ----------

function modal({ title, body, wide = false, actions = [], onClose }) {
  const root = qs('#modal-root');
  // Escape closes the dialog on top (the editor's own Escape handling stays for when no dialog is open).
  const onKey = (e) => {
    if (!back.isConnected) return document.removeEventListener('keydown', onKey, true); // removed by a screen change
    if (e.key === 'Escape' && root.lastElementChild === back) { e.stopPropagation(); close(); }
  };
  const close = () => { if (!back.isConnected) return; back.remove(); document.removeEventListener('keydown', onKey, true); onClose?.(); };
  document.addEventListener('keydown', onKey, true);
  const footer = actions.length
    ? h('footer', null, actions.map((a) => h('button', {
      class: a.primary ? 'primary' : a.danger ? 'danger' : '',
      onclick: async () => { if ((await a.onClick?.(close)) !== false && a.close !== false) close(); },
    }, a.label)))
    : null;
  const back = h('div', { class: 'modal-back', onmousedown: (e) => { if (e.target === back) close(); } },
    h('div', { class: `modal${wide ? ' wide' : ''}` },
      h('header', null, h('h2', null, title), h('button', { class: 'ghost', onclick: close, 'aria-label': 'Close' }, '✕')),
      h('div', { class: 'body' }, body),
      footer));
  root.append(back);
  return { close, el: back };
}

function confirmDialog(text, okLabel = 'OK', danger = false) {
  return new Promise((resolve) => {
    let ok = false;
    modal({
      title: 'Please confirm',
      body: h('p', null, text),
      actions: [
        { label: 'Cancel' },
        { label: okLabel, primary: !danger, danger, onClick: () => { ok = true; } },
      ],
      onClose: () => resolve(ok),
    });
  });
}

function promptDialog(title, value = '') {
  return new Promise((resolve) => {
    let result = null;
    const input = h('input', { value });
    const m = modal({
      title,
      body: input,
      actions: [{ label: 'Cancel' }, { label: 'OK', primary: true, onClick: () => { result = input.value; } }],
      onClose: () => resolve(result),
    });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { result = input.value; m.close(); } });
    setTimeout(() => input.select(), 0);
  });
}

function codeEditor(container, value, mode = 'htmlmixed') {
  if (window.CodeMirror) {
    const cm = window.CodeMirror(container, { value, mode, lineNumbers: true, lineWrapping: true, tabSize: 2 });
    setTimeout(() => cm.refresh(), 30);
    return { getValue: () => cm.getValue(), focus: () => cm.focus(), onChange: (fn) => cm.on('change', fn) };
  }
  const ta = h('textarea', { value, spellcheck: 'false' });
  container.append(ta);
  return { getValue: () => ta.value, focus: () => ta.focus(), onChange: (fn) => ta.addEventListener('input', fn) };
}

function openCodeModal(title, value, note) {
  return new Promise((resolve) => {
    let result = null;
    const wrap = h('div', { class: 'code-wrap' });
    const body = h('div', { style: { height: '100%', display: 'flex', flexDirection: 'column', gap: '8px' } },
      note ? h('div', { class: 'muted small' }, note) : null, wrap);
    const m = modal({
      title, body, wide: true,
      actions: [{ label: 'Cancel' }, { label: 'Apply', primary: true, onClick: () => { result = ed.getValue(); } }],
      onClose: () => resolve(result),
    });
    wrap.style.flex = '1';
    wrap.style.minHeight = '0';
    const ed = codeEditor(wrap, value);
    m.el.querySelector('.CodeMirror')?.style.setProperty('height', '100%');
  });
}

// ---------- media browser (library page + picker) ----------

function mediaThumb(m) {
  // Loaded only when scrolled into view: the library has hundreds of full-size pictures.
  if (m.mime?.startsWith('image/')) return h('div', { class: 'media-thumb' }, h('img', { src: m.thumb || m.url, alt: '', loading: 'lazy', decoding: 'async' }));
  if (m.mime?.startsWith('video/')) {
    return h('div', { class: 'media-thumb' }, h('video', { src: m.url, muted: true, preload: 'metadata', style: { width: '100%', height: '100%', objectFit: 'cover' } }));
  }
  return h('div', { class: 'media-thumb' }, (m.url.split('.').pop() || 'file').slice(0, 5));
}

// multiple: clicking ticks files (numbered in the order clicked) and onPick gets the list.
function mediaBrowser({ type = '', onPick, multiple = false } = {}) {
  const state = { q: '', type, items: [] };
  const chosen = [];
  const grid = h('div', { class: 'media-grid' });
  const count = h('span', { class: 'muted small' });
  const fileInput = h('input', { type: 'file', multiple: true, hidden: true, onchange: () => uploadFiles(fileInput.files) });
  const addBtn = h('button', { class: 'primary', disabled: true, onclick: () => onPick(chosen.slice()) }, 'Add selected');
  const clearBtn = h('button', { disabled: true, onclick: () => { chosen.length = 0; draw(); } }, 'Clear selection');
  const pickBar = multiple ? h('div', { class: 'row pick-bar' },
    h('span', { class: 'grow muted small' }, 'Click images to select them; they are added in the order you click.'), clearBtn, addBtn) : null;

  function toggle(m) {
    const i = chosen.findIndex((c) => c.id === m.id);
    if (i === -1) chosen.push(m); else chosen.splice(i, 1);
    draw();
  }

  function draw() {
    grid.replaceChildren(...state.items.slice(0, 600).map((m) => {
      const n = chosen.findIndex((c) => c.id === m.id) + 1;
      return h('div', {
        class: `media-item${n ? ' sel' : ''}`, title: decodeURIComponent(m.url),
        role: multiple ? 'checkbox' : 'button', 'aria-checked': multiple ? String(!!n) : null, tabindex: '0',
        onclick: () => (multiple ? toggle(m) : onPick ? onPick(m) : mediaDetails(m, load)),
        onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click(); } },
      }, n ? h('span', { class: 'pick-num' }, String(n)) : null, mediaThumb(m), h('div', { class: 'media-name' }, fileName(m.url)));
    }));
    if (state.items.length > 600) grid.append(h('p', { class: 'muted' }, 'Showing first 600 — refine the search.'));
    addBtn.disabled = !chosen.length;
    clearBtn.disabled = !chosen.length;
    addBtn.textContent = chosen.length ? `Add ${chosen.length} selected` : 'Add selected';
  }

  async function load() {
    state.items = await api(`/media?q=${encodeURIComponent(state.q)}&type=${state.type}`);
    count.textContent = `${state.items.length} files`;
    draw();
  }

  async function uploadFiles(files) {
    if (!files?.length) return;
    const fd = new FormData();
    for (const f of files) fd.append('files', f);
    toast(`Uploading ${files.length} file(s)…`);
    const added = await attempt(() => api('/media', { method: 'POST', body: fd }));
    fileInput.value = '';
    if (!added) return;
    toast('Upload complete');
    if (multiple) chosen.push(...added.filter((a) => !chosen.some((c) => c.id === a.id)));
    else if (onPick && added.length === 1) return onPick(added[0]);
    load();
  }

  let timer;
  const search = h('input', { placeholder: 'Search files…', oninput: (e) => { clearTimeout(timer); timer = setTimeout(() => { state.q = e.target.value; load(); }, 250); } });
  const typeSel = h('select', { onchange: (e) => { state.type = e.target.value; load(); } },
    [['', 'All types'], ['image', 'Images'], ['video', 'Videos'], ['audio', 'Audio'], ['document', 'Documents']]
      .map(([v, l]) => h('option', { value: v, selected: v === type }, l)));
  const drop = h('div', {
    class: 'dropzone',
    ondragover: (e) => { e.preventDefault(); drop.classList.add('over'); },
    ondragleave: () => drop.classList.remove('over'),
    ondrop: (e) => { e.preventDefault(); drop.classList.remove('over'); uploadFiles(e.dataTransfer.files); },
  }, 'Drop files here or ', h('button', { class: 'sm', onclick: () => fileInput.click() }, 'choose files'),
  h('div', { class: 'small', style: { marginTop: '4px' } }, 'Images, videos, audio, PDFs and office documents'));

  const el = h('div', { class: 'stack' },
    h('div', { class: 'row wrap' }, h('div', { class: 'grow', style: { minWidth: '200px' } }, search), h('div', { style: { width: '160px' } }, typeSel), count,
      onPick ? null : h('button', { onclick: async () => { const r = await attempt(() => api('/media/rescan', { method: 'POST' })); if (r) { toast(`${r.added} new file(s) found`); load(); } } }, 'Rescan uploads folder')),
    drop, fileInput, pickBar, grid);
  load().catch((e) => toast(e.message, true));
  return el;
}

function mediaDetails(m, reload) {
  const usage = h('div', { class: 'small muted' }, 'Checking where this file is used…');
  const alt = h('input', { value: m.alt || '' });
  const isImg = m.mime?.startsWith('image/');
  const isVid = m.mime?.startsWith('video/');
  const body = h('div', { class: 'stack' },
    isImg ? h('img', { src: m.url, class: 'preview-img', style: { maxHeight: '300px' } }) : null,
    isVid ? h('video', { src: m.url, controls: true, style: { width: '100%', maxHeight: '300px' } }) : null,
    h('label', { class: 'field' }, h('span', null, 'URL'),
      h('div', { class: 'row' }, h('input', { value: m.url, readonly: true }),
        h('button', { onclick: () => { navigator.clipboard.writeText(location.origin + m.url); toast('Copied'); } }, 'Copy'))),
    h('div', { class: 'small muted' }, `${m.mime || ''} · ${fmtSize(m.size)} · added ${fmtDate(m.created_at)}`),
    isImg ? h('label', { class: 'field' }, h('span', null, 'Default alt text (used when picking this image)'), alt) : null,
    usage);
  api(`/media/${m.id}/usage`).then((u) => {
    const where = [...u.pages.map((p) => h('a', { href: `#/edit/${p.id}` }, p.title || pageUrl(p.slug))), ...u.globals.map((g) => h('span', null, `global ${g}`))];
    usage.replaceChildren(where.length ? h('span', null, 'Used on: ', where.flatMap((w, i) => (i ? [', ', w] : [w]))) : 'Not referenced by any page.');
  }).catch(() => { usage.textContent = ''; });
  modal({
    title: fileName(m.url), body,
    actions: [
      { label: 'Delete file', danger: true, onClick: async () => {
        if (!(await confirmDialog('Delete this file permanently? Pages that use it will show a broken image/link.', 'Delete', true))) return false;
        if (await attempt(() => api(`/media/${m.id}`, { method: 'DELETE' }))) { toast('Deleted'); reload(); }
      } },
      { label: 'Save', primary: true, onClick: async () => { if (isImg) await attempt(() => api(`/media/${m.id}`, { method: 'PUT', body: { alt: alt.value } })); reload(); } },
    ],
  });
}

// Resolves to the chosen item (or, with multiple, a list in click order), or null when cancelled.
function pickMedia(type = '', { multiple = false } = {}) {
  return new Promise((resolve) => {
    let picked = null;
    const m = modal({
      title: multiple ? 'Choose images' : 'Choose a file', wide: true,
      body: mediaBrowser({ type, multiple, onPick: (item) => { picked = item; m.close(); } }),
      onClose: () => resolve(picked),
    });
  });
}

// Icon picker: searchable Font Awesome icons. Resolves { name, style } or null.
async function pickIcon(current) {
  const { ICONS } = await import('./icons.js');
  return new Promise((resolve) => {
    let picked = null;
    let style = current?.style === 'b' ? 'b' : 'all';
    const q = h('input', { type: 'search', placeholder: 'Search icons: phone, email, download, leaf…', 'aria-label': 'Search icons' });
    const grid = h('div', { class: 'icon-grid', role: 'listbox', 'aria-label': 'Icons' });
    const note = h('div', { class: 'small muted' });
    const styles = h('div', { class: 'st-seg' }, [['all', 'All'], ['s', 'Solid'], ['r', 'Outline'], ['b', 'Brands']].map(([k, label]) =>
      h('button', { class: `sm${style === k ? ' active' : ''}`, 'data-k': k, onclick: (e) => { style = k; styles.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === e.currentTarget)); draw(); } }, label)));
    const draw = () => {
      const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const hits = [];
      for (const [name, label, st, terms] of ICONS) {
        if (style !== 'all' && !st.includes(style)) continue;
        const hay = `${name} ${label.toLowerCase()} ${terms}`;
        if (words.every((w) => hay.includes(w))) hits.push([name, label, style === 'all' ? st[0] : style]);
      }
      const shown = hits.slice(0, 240);
      grid.replaceChildren(...shown.map(([name, label, s]) => h('button', {
        class: `icon-cell${current?.name === name ? ' active' : ''}`, role: 'option', title: label, 'aria-label': label,
        onclick: () => { picked = { name, style: s }; m.close(); },
      }, h('i', { class: iconClass(name, s), 'aria-hidden': 'true' }))));
      note.textContent = hits.length > shown.length ? `Showing ${shown.length} of ${hits.length}. Type more to narrow it down.` : `${hits.length} icons`;
    };
    q.addEventListener('input', draw);
    const m = modal({
      title: 'Choose an icon', wide: true,
      body: h('div', { class: 'stack' }, h('div', { class: 'row wrap' }, q, styles), grid, note),
      onClose: () => resolve(picked),
    });
    draw();
    q.focus();
  });
}

// Link picker: a page on this site, an uploaded file, a web address, email, phone, or one of the
// page's popups ([{ id, name }]). Resolves { href, newTab } or null.
function pickLink(current = {}, popups = []) {
  const field = (label, input) => h('label', { class: 'field' }, h('span', null, label), input);
  return new Promise((resolve) => {
    let result = null;
    const href = current.href || '';
    const kindOf = (v) => (/^#popup-/.test(v) ? 'popup' : /^mailto:/i.test(v) ? 'email' : /^tel:/i.test(v) ? 'phone' : /^\/wp-content\/|\.(pdf|docx?|xlsx?|pptx?|zip)$/i.test(v) ? 'file' : /^\//.test(v) && pagesCache.some((p) => pageUrl(p.slug) === v) ? 'page' : 'url');
    let kind = href ? kindOf(href) : 'page';
    const pageSel = h('select', { 'aria-label': 'Page' }, pagesCache.map((p) => h('option', { value: pageUrl(p.slug), selected: pageUrl(p.slug) === href }, `${p.title || '(untitled)'} — ${pageUrl(p.slug)}`)));
    const fileOut = h('code', { class: 'small' }, kind === 'file' ? href : 'No file chosen');
    let fileUrl = kind === 'file' ? href : '';
    const url = h('input', { value: kind === 'url' ? href : '', placeholder: 'https://… or /page/ or #section', 'aria-label': 'Web address' });
    const email = h('input', { type: 'email', value: kind === 'email' ? href.replace(/^mailto:/i, '') : '', placeholder: 'name@example.com', 'aria-label': 'Email address' });
    const phone = h('input', { type: 'tel', value: kind === 'phone' ? href.replace(/^tel:/i, '') : '', placeholder: '+91 …', 'aria-label': 'Phone number' });
    const popupSel = h('select', { 'aria-label': 'Popup' }, popups.map((p) => h('option', { value: `#${p.id}`, selected: `#${p.id}` === href }, p.name)));
    const newTab = h('input', { type: 'checkbox', checked: !!current.newTab });
    const newTabLabel = h('label', { class: 'check', hidden: kind === 'popup' }, newTab, 'Open in a new tab'); // not for popups
    const panes = {
      page: field('Page', pageSel),
      file: h('div', { class: 'row wrap' }, h('button', { class: 'sm', onclick: async () => { const m = await pickMedia(''); if (m) { fileUrl = m.url; fileOut.textContent = m.url; } } }, 'Choose or upload a file…'), fileOut),
      url: field('Web address', url),
      email: field('Email address', email),
      phone: field('Phone number', phone),
      popup: popups.length ? field('Open this popup', popupSel) : h('p', { class: 'muted small' }, 'This page has no popups yet. Add one from the Popup widget first.'),
    };
    const body = h('div');
    const tabs = h('div', { class: 'st-seg' }, [['page', 'Page'], ['file', 'File'], ['url', 'Web address'], ['email', 'Email'], ['phone', 'Phone'], ...(popups.length || kind === 'popup' ? [['popup', 'Popup']] : [])].map(([k, label]) =>
      h('button', { class: `sm${kind === k ? ' active' : ''}`, onclick: (e) => { kind = k; newTabLabel.hidden = k === 'popup'; tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === e.currentTarget)); body.replaceChildren(panes[k]); } }, label)));
    body.replaceChildren(panes[kind]);
    const m = modal({
      title: 'Link to',
      body: h('div', { class: 'stack' }, tabs, body, newTabLabel),
      actions: [{ label: 'Cancel' }, { label: 'Apply link', primary: true, onClick: () => {
        const value = { page: pageSel.value, file: fileUrl, url: url.value, email: email.value, phone: phone.value, popup: popupSel.value }[kind];
        const clean = cleanHref(['page', 'file', 'popup'].includes(kind) ? 'url' : kind, value);
        if (!clean) { toast(kind === 'file' ? 'Choose a file first' : 'That does not look like a valid link', true); return false; }
        result = { href: clean, newTab: newTab.checked };
      } }],
      onClose: () => resolve(result),
    });
  });
}

// Sets href and new-tab on a link element. A "#popup-…" link opens that popup (Bootstrap's data API).
function applyLink(a, { href, newTab }) {
  a.setAttribute('href', href);
  if (/^#popup-/.test(href)) { a.setAttribute('data-bs-toggle', 'modal'); a.setAttribute('data-bs-target', href); newTab = false; } else if (a.getAttribute('data-bs-toggle') === 'modal') { a.removeAttribute('data-bs-toggle'); a.removeAttribute('data-bs-target'); }
  if (newTab) { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener'); } else { a.removeAttribute('target'); if (a.getAttribute('rel') === 'noopener') a.removeAttribute('rel'); }
}

// ---------- auth ----------

// Sign-in screens: campus photo with the centre's name beside the form (the photo hides on phones).
function authLayout(form) {
  return h('div', { class: 'auth' },
    h('aside', { class: 'auth-art', 'aria-hidden': 'true' },
      h('div', { class: 'auth-art-text' },
        h('span', { class: 'auth-mark' }),
        h('strong', null, 'Centre for a People-centric Energy Transition'),
        h('span', null, 'Ashoka University'))),
    h('main', { class: 'auth-main' }, form,
      h('p', { class: 'auth-foot' }, `© ${new Date().getFullYear()} ACPET, Ashoka University`)));
}

function renderAuth(setup, needKey = false) {
  const err = h('div', { class: 'error' });
  const key = h('input', { name: 'setup-key', type: 'password', autocomplete: 'off', required: true });
  const user = h('input', { name: 'username', autocomplete: 'username', required: true });
  const pass = h('input', { name: 'password', type: 'password', autocomplete: setup ? 'new-password' : 'current-password', required: true, minlength: setup ? 12 : null });
  const code = h('input', { name: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', pattern: '[0-9 ]{6,7}', maxlength: 7, placeholder: '123 456' });
  const codeField = h('label', { class: 'field', hidden: true }, h('span', null, 'Code from your authenticator app'), code);
  const form = h('form', {
    class: 'stack',
    onsubmit: async (e) => {
      e.preventDefault();
      err.textContent = '';
      const res = await fetch(`/api/${setup ? 'setup' : 'login'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'cms' },
        body: JSON.stringify({ username: user.value, password: pass.value, code: code.value || undefined, token: needKey ? key.value : undefined }),
      }).catch(() => null);
      const data = res ? await res.json().catch(() => ({})) : { error: 'Cannot reach the server' };
      if (res?.ok) return boot();
      if (data.needCode) { codeField.hidden = false; code.focus(); }
      err.textContent = data.error || 'Sign-in failed';
    },
  },
  h('h1', null, setup ? 'Create admin account' : 'Welcome back'),
  h('p', { class: 'muted' }, setup ? 'No users exist yet. This account will have full access.' : 'Sign in to manage the ACPET website.'),
  needKey && h('label', { class: 'field' }, h('span', null, 'Setup key (SETUP_TOKEN from the server\'s .env)'), key),
  h('label', { class: 'field' }, h('span', null, 'Username'), user),
  h('label', { class: 'field' }, h('span', null, setup ? 'Password (12+ characters)' : 'Password'), pass),
  codeField,
  err,
  h('button', { class: 'primary', type: 'submit', style: { width: '100%' } }, setup ? 'Create account' : 'Sign in'));
  qs('#app').replaceChildren(authLayout(form));
  user.focus();
}

// Signed in with a password that no longer meets the rules: it must be replaced before anything else.
function renderForcePassword() {
  const err = h('div', { class: 'error' });
  const cur = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  const next = h('input', { type: 'password', autocomplete: 'new-password', required: true, minlength: 12 });
  const again = h('input', { type: 'password', autocomplete: 'new-password', required: true });
  const form = h('form', {
    class: 'stack',
    onsubmit: async (e) => {
      e.preventDefault();
      if (next.value !== again.value) { err.textContent = 'The new passwords do not match'; return; }
      try {
        await api('/me/password', { method: 'PUT', body: { current: cur.value, password: next.value } });
        toast('Password changed');
        boot();
      } catch (ex) { err.textContent = ex.message; }
    },
  },
  h('h1', null, 'Choose a stronger password'),
  h('p', { class: 'muted' }, 'Your password is too easy to guess. Pick a new one with at least 12 characters, for example three or four unrelated words.'),
  h('label', { class: 'field' }, h('span', null, 'Current password'), cur),
  h('label', { class: 'field' }, h('span', null, 'New password'), next),
  h('label', { class: 'field' }, h('span', null, 'New password again'), again),
  err,
  h('button', { class: 'primary', type: 'submit', style: { width: '100%' } }, 'Change password'),
  h('button', { type: 'button', class: 'ghost', style: { width: '100%' }, onclick: async () => { await api('/logout', { method: 'POST' }); boot(); } }, 'Log out'));
  qs('#app').replaceChildren(authLayout(form));
  cur.focus();
}

// ---------- shell + routing ----------

let me = null;
let leaveGuard = null;
let currentHash = location.hash;

const NAV = [['pages', 'Pages'], ['menu', 'Menu'], ['media', 'Media library'], ['layout', 'Header, footer & head'], ['messages', 'Messages'], ['forms', 'Forms'], ['users', 'Users']];

function renderShell(active) {
  const main = h('main', { class: 'main' });
  qs('#app').replaceChildren(h('div', { class: 'shell' },
    h('nav', { class: 'nav' },
      h('div', { class: 'brand' }, 'ACPET admin', h('small', null, me?.username)),
      // Only shown on phones (CSS); the menu closes by itself because every route redraws the shell.
      h('button', { class: 'ghost nav-toggle', 'aria-expanded': 'false', onclick: (e) => {
        const open = e.currentTarget.parentElement.classList.toggle('open');
        e.currentTarget.setAttribute('aria-expanded', String(open));
        e.currentTarget.textContent = open ? 'Close' : 'Menu';
      } }, 'Menu'),
      NAV.map(([k, label]) => h('a', { href: `#/${k}`, class: k === active ? 'on' : '', 'data-nav': k }, label)),
      h('div', { class: 'spacer' }),
      h('a', { href: '/', target: '_blank' }, 'View site ↗'),
      h('a', { href: '#', onclick: async (e) => { e.preventDefault(); await api('/logout', { method: 'POST' }); boot(); } }, 'Log out')),
    main));
  // New form messages, shown next to "Messages" on every screen.
  api('/submissions/unread').then(({ unread }) => {
    if (unread) qs('[data-nav="messages"]')?.append(h('span', { class: 'nav-count', 'aria-label': `${unread} unread` }, String(unread)));
  }).catch(() => {});
  return main;
}

async function route() {
  // A dialog belongs to the screen it was opened on.
  qs('#modal-root')?.replaceChildren();
  const [name = 'pages', arg, sub] = location.hash.replace(/^#\/?/, '').split('/');
  window.onbeforeunload = null;
  try {
    if (name === 'edit' && arg) await viewEditor(arg);
    else if (name === 'media') viewMedia(renderShell('media'));
    else if (name === 'menu') await viewMenu(renderShell('menu'));
    else if (name === 'layout') await viewLayout(renderShell('layout'));
    else if (name === 'users') await viewUsers(renderShell('users'));
    else if (name.startsWith('messages')) await viewMessages(renderShell('messages'));
    else if (name === 'forms' && arg === 'mail') await viewMail(renderShell('forms'));
    else if (name === 'forms' && arg && sub === 'submissions') await viewSubmissions(renderShell('forms'), arg);
    else if (name === 'forms' && arg) await viewFormEditor(renderShell('forms'), arg);
    else if (name === 'forms') await viewForms(renderShell('forms'));
    else await viewPages(renderShell('pages'));
  } catch (err) {
    toast(err.message, true);
  }
}

window.addEventListener('hashchange', async () => {
  if (leaveGuard && !(await leaveGuard())) {
    history.replaceState(null, '', currentHash || '#/pages');
    return;
  }
  leaveGuard = null;
  currentHash = location.hash;
  route();
});

async function boot() {
  const info = await api('/me');
  me = info.user;
  if (info.needsSetup) return renderAuth(true, info.setupKey);
  if (!me) return renderAuth(false);
  if (me.mustChangePassword) return renderForcePassword();
  if (!info.imported) toast('No content imported yet: run "npm run import" in the project folder.', true);
  currentHash = location.hash;
  route();
}

// ---------- pages ----------

// Pages as cards (picture, name, SEO title, where it is used) grouped like the menu, or as a map of how
// they link to each other. The data comes from /api/sitemap (src/sitemap.js).
async function viewPages(main) {
  // An admin newer than the server it talks to (the server was not restarted after an update): say so, not "Not Found".
  const map = await api('/sitemap').catch((err) => {
    if (err.status !== 404) throw err;
    main.replaceChildren(h('div', { class: 'card', style: { maxWidth: '560px' } },
      h('h2', null, 'The site needs a restart'),
      h('p', null, 'The admin was updated but the website server is still running the old version, so the Pages screen cannot load yet.'),
      h('p', null, 'Stop the server (Ctrl+C in its window) and start it again with "npm start", then reload this page.'),
      h('button', { class: 'primary', onclick: () => location.reload() }, 'Reload')));
    return null;
  });
  if (!map) return;
  const pages = map.pages;
  pagesCache = pages; // the link pickers use this list; keep it as fresh as this screen
  const byId = new Map(pages.map((p) => [p.id, p]));
  const OTHER = 'Not in the menu';
  const groups = [...map.sections, OTHER];
  const st = { view: readPref('cms-pages-view') === 'map' ? 'map' : 'cards', q: '', sel: null };

  // Pages in a group, menu order first, each followed by the pages that hang off it (sub-pages and pages only it links to).
  const inGroup = (g) => {
    const mine = pages.filter((p) => (p.group || OTHER) === g);
    const kids = (p) => mine.filter((c) => !c.section && c.via === p.id);
    const top = mine.filter((p) => p.section || !p.via || !mine.some((m) => m.id === p.via))
      .sort((a, b) => (a.menuOrder ?? 1e9) - (b.menuOrder ?? 1e9) || a.name.localeCompare(b.name));
    const out = [];
    const walk = (p, depth) => { out.push({ p, depth }); kids(p).forEach((c) => walk(c, depth + 1)); };
    top.forEach((p) => walk(p, 0));
    return out;
  };
  const matches = (p) => !st.q || `${p.name} ${p.title} ${p.slug} ${p.menu.join(' ')}`.toLowerCase().includes(st.q);
  const unreachable = (p) => p.slug !== '' && !p.menu.length && !p.inFooter && !p.linkedFrom.length;

  const badges = (p) => [
    h('span', { class: `badge ${p.status === 'draft' ? 'draft' : ''}` }, p.status === 'draft' ? 'Hidden' : 'Live'),
    p.draft ? h('span', { class: 'badge draft', title: `Saved by ${p.draft_author || 'someone'}, ${fmtDate(p.draft_updated_at)}` }, 'Unpublished changes') : null,
    unreachable(p) ? h('span', { class: 'badge warn', title: 'Not in the menu or footer, and no page links here: visitors cannot find it.' }, 'Nothing links here') : null,
    p.broken.length ? h('span', { class: 'badge warn', title: `Links to pages that do not exist: ${p.broken.join(', ')}` }, `${p.broken.length} broken link${p.broken.length > 1 ? 's' : ''}`) : null,
  ];
  // Where the page is used, in words.
  const usedIn = (p) => [
    p.slug === '' ? 'Homepage' : null,
    ...p.menu.map((m) => `Menu: ${m}`),
    p.inFooter ? 'Footer' : null,
    p.linkedFrom.length ? `Linked from ${p.linkedFrom.length} page${p.linkedFrom.length > 1 ? 's' : ''}` : null,
  ].filter(Boolean);

  async function remove(p) {
    const uses = [...p.menu.map((m) => `the menu (${m})`), p.inFooter ? 'the footer' : null, p.linkedFrom.length ? `${p.linkedFrom.length} other page(s)` : null].filter(Boolean);
    const warn = uses.length ? ` It is linked from ${uses.join(', ')}: those links will stop working.` : '';
    if (!(await confirmDialog(`Delete "${p.name}"?${warn} Its history is deleted too.`, 'Delete', true))) return;
    if (await attempt(() => api(`/pages/${p.id}`, { method: 'DELETE' }))) { toast('Page deleted'); route(); }
  }
  const actions = (p) => h('div', { class: 'actions' },
    h('a', { class: 'btn sm primary', href: `#/edit/${p.id}` }, 'Edit'),
    h('a', { class: 'btn sm', href: pageUrl(p.slug), target: '_blank', title: 'Open the live page in a new tab' }, 'View ↗'),
    h('button', { class: 'sm', onclick: () => newPageDialog(pages, p) }, 'Duplicate'),
    p.slug ? h('button', { class: 'sm ghost danger', 'aria-label': `Delete ${p.name}`, title: 'Delete', onclick: () => remove(p) }, '✕') : null);
  const thumb = (p, cls) => (p.thumb
    ? h('img', { class: cls, src: p.thumb, alt: '', loading: 'lazy' })
    : h('div', { class: `${cls} empty`, 'aria-hidden': 'true' }, p.name.slice(0, 1)));

  // --- cards ---
  const card = (p, depth) => h('article', { class: `page-card${depth ? ' sub' : ''}` },
    h('a', { href: `#/edit/${p.id}`, class: 'pc-thumb', 'aria-label': `Edit ${p.name}` }, thumb(p, 'pc-img')),
    h('div', { class: 'pc-body' },
      h('div', { class: 'pc-name' }, depth ? h('span', { class: 'muted', 'aria-hidden': 'true' }, '↳ ') : null, h('a', { href: `#/edit/${p.id}` }, p.name)),
      h('div', { class: 'pc-seo', title: 'SEO title: shown in the browser tab and in Google results' }, p.title || '(no SEO title)'),
      h('code', { class: 'pc-url' }, pageUrl(p.slug)),
      h('div', { class: 'row wrap pc-badges' }, badges(p)),
      h('div', { class: 'pc-used small muted' }, usedIn(p).join(' · ') || 'Not used anywhere yet'),
      actions(p)));
  const drawCards = () => h('div', { class: 'stack' }, groups.map((g) => {
    const list = inGroup(g).filter(({ p }) => matches(p));
    if (!list.length) return null;
    return h('section', { class: 'page-group' },
      h('h2', null, g, h('span', { class: 'muted small' }, ` ${list.length}`)),
      g === OTHER ? h('p', { class: 'muted small' }, 'These pages are not in the menu. Visitors reach them through the footer or links on other pages; a page marked "Nothing links here" cannot be found at all.') : null,
      h('div', { class: 'page-grid' }, list.map(({ p, depth }) => card(p, depth))));
  }));

  // --- map: a column per menu section; click a page to see what it links to and what links to it ---
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('class', 'map-lines');
  svg.setAttribute('aria-hidden', 'true');
  const detail = h('aside', { class: 'map-detail card pad' });
  const mapEl = h('div', { class: 'map' });
  const nodeEls = new Map();
  const select = (id) => { st.sel = st.sel === id ? null : id; paintMap(); };
  const drawMap = () => {
    nodeEls.clear();
    const cols = groups.map((g) => {
      const list = inGroup(g);
      if (!list.length) return null;
      return h('div', { class: 'map-col' },
        h('div', { class: 'map-col-head' }, g, h('span', { class: 'muted' }, ` ${list.length}`)),
        list.map(({ p, depth }) => {
          const el = h('button', { class: `map-node${unreachable(p) ? ' alone' : ''}${p.status === 'draft' ? ' hidden-page' : ''}`, style: { marginLeft: `${depth * 14}px` }, title: `${p.title}\n${pageUrl(p.slug)}`, onclick: () => select(p.id) },
            thumb(p, 'mn-img'), h('span', { class: 'mn-name' }, p.name));
          nodeEls.set(p.id, el);
          return el;
        }));
    });
    mapEl.replaceChildren(h('div', { class: 'map-cols' }, cols), svg);
    paintMap();
  };
  const linkList = (ids, empty) => (ids.length
    ? h('ul', { class: 'map-links' }, ids.map((id) => h('li', null, h('button', { class: 'link-btn', onclick: () => select(id) }, byId.get(id).name))))
    : h('p', { class: 'muted small' }, empty));
  function paintMap() {
    const p = st.sel && byId.get(st.sel);
    const ins = new Set(p ? p.linkedFrom : []);
    const outs = new Set(p ? p.linksTo : []);
    for (const [id, el] of nodeEls) {
      const page = byId.get(id);
      el.classList.toggle('sel', id === st.sel);
      el.classList.toggle('in', ins.has(id));
      el.classList.toggle('out', outs.has(id));
      el.classList.toggle('dim', (!!p && id !== st.sel && !ins.has(id) && !outs.has(id)) || !matches(page));
    }
    detail.replaceChildren(...(p ? [
      thumb(p, 'md-img'),
      h('h2', null, p.name),
      h('div', { class: 'small muted' }, p.title),
      h('code', null, pageUrl(p.slug)),
      h('div', { class: 'row wrap', style: { gap: '6px' } }, badges(p)),
      h('div', { class: 'small' }, usedIn(p).join(' · ') || 'Not used anywhere yet'),
      actions(p),
      h('h3', null, h('span', { class: 'key in' }), `Linked from other pages (${p.linkedFrom.length})`), linkList(p.linkedFrom, p.menu.length || p.inFooter ? 'Only the menu or footer links here.' : 'No page links here.'),
      h('h3', null, h('span', { class: 'key out' }), `Links to other pages (${p.linksTo.length})`), linkList(p.linksTo, 'This page does not link to other pages.'),
      p.broken.length ? h('div', null, h('h3', null, 'Broken links'), h('ul', { class: 'map-links' }, p.broken.map((b) => h('li', null, h('code', null, b))))) : null,
    ] : [h('p', { class: 'muted' }, 'Click a page to see which pages link to it (blue) and which pages it links to (green).'),
      h('p', { class: 'small muted' }, 'Columns follow the menu. Indented pages hang off the page above them. A red outline means nothing links to that page.')]));
    // Lines are drawn after layout, from each linking page to the selected one and from it to each page it links to.
    requestAnimationFrame(() => {
      svg.replaceChildren();
      if (!p || !nodeEls.get(p.id)?.isConnected) return;
      const box = mapEl.getBoundingClientRect();
      svg.setAttribute('width', mapEl.scrollWidth);
      svg.setAttribute('height', mapEl.scrollHeight);
      const at = (el) => { const r = el.getBoundingClientRect(); return { l: r.left - box.left + mapEl.scrollLeft, r: r.right - box.left + mapEl.scrollLeft, y: r.top - box.top + mapEl.scrollTop + r.height / 2 }; };
      const line = (a, b, kind) => {
        const A = at(a); const B = at(b);
        const right = B.l >= A.r;
        const x1 = right ? A.r : A.l; const x2 = right ? B.l : B.r;
        const bend = Math.max(40, Math.abs(x2 - x1) / 2) * (right ? 1 : -1);
        const path = document.createElementNS(svgNS, 'path');
        path.setAttribute('d', `M${x1},${A.y} C${x1 + bend},${A.y} ${x2 - bend},${B.y} ${x2},${B.y}`);
        path.setAttribute('class', kind);
        svg.append(path);
      };
      const me = nodeEls.get(p.id);
      ins.forEach((id) => nodeEls.get(id) && line(nodeEls.get(id), me, 'in'));
      outs.forEach((id) => nodeEls.get(id) && line(me, nodeEls.get(id), 'out'));
    });
  }
  mapEl.addEventListener('scroll', () => st.sel && paintMap());

  // --- screen ---
  const body = h('div');
  const viewBtns = [['cards', 'Cards'], ['map', 'Map']].map(([k, label]) => h('button', { class: 'sm', 'data-v': k, onclick: () => { st.view = k; writePref('cms-pages-view', k); draw(); } }, label));
  const filter = h('input', { type: 'search', placeholder: 'Find a page…', 'aria-label': 'Find a page', style: { width: '200px' } });
  filter.addEventListener('input', () => { st.q = filter.value.trim().toLowerCase(); if (st.view === 'map') paintMap(); else draw(); });
  function draw() {
    viewBtns.forEach((b) => b.classList.toggle('active', b.dataset.v === st.view));
    if (st.view === 'map') { body.replaceChildren(h('div', { class: 'map-wrap' }, mapEl, detail)); drawMap(); } else body.replaceChildren(drawCards());
  }
  const live = pages.filter((p) => p.status !== 'draft').length;
  const pending = pages.filter((p) => p.draft).length;
  const lost = pages.filter(unreachable).length;
  main.append(
    h('div', { class: 'head' },
      h('div', null, h('h1', null, 'Pages'), h('div', { class: 'muted' }, [`${live} live`, pages.length - live ? `${pages.length - live} hidden` : null, pending ? `${pending} with unpublished changes` : null, lost ? `${lost} that nothing links to` : null].filter(Boolean).join(' · '))),
      h('div', { class: 'row wrap' }, filter, h('div', { class: 'seg', role: 'group', 'aria-label': 'Show pages as' }, viewBtns), h('button', { class: 'primary', onclick: () => newPageDialog(pages) }, '+ New page'))),
    body);
  draw();
}

function slugify(s) {
  return s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9/]+/g, '-').replace(/^-+|-+$/g, '');
}

// New page in three plain steps: what to start from, its name (SEO title and address follow by themselves),
// and, if wanted, where it goes in the menu. from: a page to duplicate (skips the choice of layout).
async function newPageDialog(pages, from = null) {
  const layouts = await api('/page-templates').catch(() => []);
  const home = pages.find((p) => p.slug === '');
  const suffix = home?.title?.includes('|') ? home.title : 'ACPET';
  const nameOf = (p) => (p.name || (p.title || '').split(' | ')[0].split(' – ').pop() || pageUrl(p.slug));
  const st = { start: from ? 'copy' : 'standard', copyId: from?.id ?? pages[0]?.id, seoTouched: false, slugTouched: false };

  // 1. Start from: a tile per layout, plus "Copy a page".
  const copySel = h('select', { 'aria-label': 'Page to copy' }, pages.map((p) => h('option', { value: p.id, selected: p.id === st.copyId }, `${nameOf(p)} — ${pageUrl(p.slug)}`)));
  const copyThumb = h('div', { class: 'np-copy-thumb' });
  const showCopy = () => { const p = pages.find((x) => String(x.id) === copySel.value); copyThumb.replaceChildren(p?.thumb ? h('img', { src: p.thumb, alt: '' }) : h('span', { class: 'muted small' }, 'No picture')); };
  copySel.addEventListener('change', () => { st.copyId = Number(copySel.value); showCopy(); });
  showCopy();
  const tiles = h('div', { class: 'np-tiles', role: 'radiogroup', 'aria-label': 'Start from' });
  const drawTiles = () => tiles.replaceChildren(...[...layouts, { id: 'copy', name: 'Copy a page', description: 'Start from an existing page, with all its sections.' }].map((t) => h('button', {
    type: 'button', class: `np-tile${st.start === t.id ? ' on' : ''}`, role: 'radio', 'aria-checked': String(st.start === t.id),
    onclick: () => { st.start = t.id; drawTiles(); copyRow.hidden = t.id !== 'copy'; },
  }, h('div', { class: `np-art np-art-${t.id}`, 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('strong', null, t.name), h('span', { class: 'small muted' }, t.description))));
  drawTiles();
  const copyRow = h('div', { class: 'row', style: { gap: '12px' }, hidden: st.start !== 'copy' }, copyThumb, h('label', { class: 'field grow' }, h('span', null, 'Page to copy'), copySel));

  // 2. Name; the SEO title and address follow it until changed by hand.
  const name = h('input', { value: from ? `${nameOf(from)} (copy)` : '', placeholder: 'e.g. Events', 'aria-label': 'Page name' });
  const seo = h('input', { 'aria-label': 'SEO title' });
  const slug = h('input', { 'aria-label': 'Web address' });
  const slugNote = h('div', { class: 'small' });
  const sync = () => {
    if (!st.seoTouched) seo.value = name.value.trim() ? `${name.value.trim()} | ${suffix}` : '';
    if (!st.slugTouched) slug.value = slugify(name.value);
    const s = slugify(slug.value);
    const taken = pages.find((p) => p.slug === s);
    slugNote.className = `small ${taken ? 'np-bad' : 'muted'}`;
    slugNote.textContent = !s ? 'The address is made from the name.' : taken ? `Already used by "${nameOf(taken)}". Choose another address.` : `The page will be at ${location.host}/${s}/`;
  };
  name.addEventListener('input', sync);
  seo.addEventListener('input', () => { st.seoTouched = true; });
  slug.addEventListener('input', () => { st.slugTouched = true; sync(); });
  sync();

  // 3. Menu: as a link in one of the dropdowns, as a new main item, or not yet.
  let menu = null;
  try { menu = await api('/menu'); } catch { /* header not in the usual shape: the Menu screen says so */ }
  const where = h('select', { 'aria-label': 'Add to the menu' },
    h('option', { value: '' }, 'Not yet (I can add it later in Menu)'),
    (menu?.menu.main || []).map((m, i) => (m.links.length ? h('option', { value: `in:${i}` }, `In the "${m.label}" dropdown`) : null)),
    menu ? h('option', { value: 'main' }, 'As a new item on the main menu bar') : null,
    menu ? h('option', { value: 'top' }, 'In the small links above the menu') : null);

  const step = (n, title, ...kids) => h('section', { class: 'np-step' }, h('h3', null, h('span', { class: 'np-num' }, n), title), ...kids);
  const body = h('div', { class: 'stack' },
    from ? null : step(1, 'Start from', tiles, copyRow),
    step(from ? 1 : 2, 'Name the page',
      h('label', { class: 'field' }, h('span', null, 'Page name (shown as its heading and in the menu)'), name),
      h('details', { class: 'advanced' }, h('summary', null, 'SEO title and web address (filled in for you)'),
        h('label', { class: 'field' }, h('span', null, 'SEO title: shown in the browser tab and in Google'), seo),
        h('label', { class: 'field' }, h('span', null, 'Web address, e.g. events or projects/new-project'), slug)),
      slugNote),
    menu ? step(from ? 2 : 3, 'Add it to the menu?', where, h('p', { class: 'small muted' }, 'The menu link waits with the page: both go live together when you press Publish in the page editor.')) : null);

  async function addToMenu(page) {
    const link = { label: name.value.trim(), href: pageUrl(page.slug), newTab: false };
    const m = structuredClone(menu.menu);
    if (where.value === 'main') m.main.push({ label: link.label, href: link.href, newTab: false, description: '', image: '', links: [] });
    else if (where.value === 'top') m.top.push(link);
    else m.main[Number(where.value.slice(3))].links.push(link);
    try {
      await api('/menu', { method: 'PUT', body: { rev: menu.draft_rev, menu: m } });
      return true;
    } catch (err) {
      toast(`The page was made, but could not be added to the menu (${err.message}). Add it in Menu.`, true);
      return false;
    }
  }

  modal({
    title: from ? `Duplicate "${nameOf(from)}"` : 'New page',
    wide: true,
    body,
    actions: [{ label: 'Cancel' }, {
      label: 'Create page', primary: true,
      onClick: async () => {
        if (!name.value.trim()) { toast('Give the page a name', true); name.focus(); return false; }
        const s = slugify(slug.value);
        if (!s) { toast('The page needs a web address', true); return false; }
        if (pages.some((p) => p.slug === s)) { toast(`/${s}/ is already used by another page`, true); return false; }
        const copy = st.start === 'copy' ? st.copyId : null;
        const page = await attempt(() => api('/pages', { method: 'POST', body: { title: seo.value.trim() || name.value.trim(), name: name.value.trim(), slug: s, from: copy, template: copy ? null : st.start } }));
        if (!page) return false;
        pagesCache = [...pagesCache, page];
        const inMenu = where.value && menu ? await addToMenu(page) : false;
        toast(inMenu ? 'Page created and added to the menu draft. Edit it, then Publish to put both live.' : 'Page created. It stays hidden until you Publish.');
        location.hash = `#/edit/${page.id}`;
      },
    }],
  });
  setTimeout(() => name.focus(), 0);
}

// ---------- media page ----------

function viewMedia(main) {
  main.append(
    h('div', { class: 'head' }, h('div', null, h('h1', null, 'Media library'), h('div', { class: 'muted' }, 'Images, videos and documents for your pages.'))),
    h('div', { class: 'card pad' }, mediaBrowser()));
}

// ---------- menu ----------

// Edits the site menu (in the shared header) as lists: main menu items with their dropdowns, the small
// links above them and the sticky buttons. Saves as a draft; Publish puts it on every page.
async function viewMenu(main) {
  const res = await api('/menu');
  if (!pagesCache.length) pagesCache = await api('/pages').catch(() => []);
  const st = { menu: res.menu, rev: res.draft_rev, draft: res.draft, dirty: false };
  const body = h('div');
  const status = h('span', { class: 'badge', style: { textTransform: 'none' } });
  const dirtyEl = h('span', { class: 'dirty small', style: { color: 'var(--warn)' } });
  const discardBtn = h('button', { class: 'danger', onclick: () => discard() }, 'Discard draft');
  const publishBtn = h('button', { class: 'primary', onclick: () => publish() }, 'Publish');
  const changed = () => { st.dirty = true; drawTop(); };
  leaveGuard = () => (st.dirty ? confirmDialog('You have menu changes that are not saved yet. Leave without saving them?', 'Leave without saving', true) : true);

  const drawTop = () => {
    status.textContent = st.draft ? 'Draft — not live yet' : 'Live';
    status.className = `badge${st.draft ? ' draft' : ''}`;
    dirtyEl.textContent = st.dirty ? '● unsaved changes' : '';
    discardBtn.hidden = !st.draft;
    setPublishState(publishBtn, st.draft || st.dirty ? 'pending' : 'live');
  };
  // A short page name for a new menu link: "About Us – Our Team | ACPET | …" → "Our Team".
  const nameFor = (href) => {
    const p = pagesCache.find((x) => pageUrl(x.slug) === href);
    return p ? (p.title || '').split(' | ')[0].split(' – ').pop().trim() || 'New link' : 'New link';
  };
  const move = (list, i, d) => { const j = i + d; if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; changed(); draw(); };
  const remove = async (list, i, what) => { if (await confirmDialog(`Remove ${what}?`, 'Remove', true)) { list.splice(i, 1); changed(); draw(); } };
  const linkChip = (obj, prop = 'href', tabProp = 'newTab') => h('button', { class: 'sm link-chip', title: 'Choose where it goes', onclick: async () => {
    const link = await pickLink({ href: obj[prop] || '', newTab: !!obj[tabProp] });
    if (!link) return;
    obj[prop] = link.href;
    obj[tabProp] = link.newTab;
    changed();
    draw();
  } }, obj[prop] ? `🔗 ${obj[prop]}${obj[tabProp] ? ' ↗' : ''}` : '🔗 Choose link…');
  const tools = (list, i, what) => [
    h('button', { class: 'sm ghost', title: 'Move up', 'aria-label': `Move ${what} up`, disabled: i === 0, onclick: () => move(list, i, -1) }, '↑'),
    h('button', { class: 'sm ghost', title: 'Move down', 'aria-label': `Move ${what} down`, disabled: i === list.length - 1, onclick: () => move(list, i, 1) }, '↓'),
    h('button', { class: 'sm ghost danger', title: 'Remove', 'aria-label': `Remove ${what}`, onclick: () => remove(list, i, what) }, '✕')];
  const labelInput = (obj, placeholder, prop = 'label') => {
    const input = h('input', { value: obj[prop] || '', placeholder, 'aria-label': placeholder });
    input.addEventListener('input', () => { obj[prop] = input.value; changed(); });
    return input;
  };
  const linkRows = (list, what) => h('div', { class: 'menu-links' }, list.map((l, i) => h('div', { class: 'menu-row' },
    labelInput(l, 'Link name'), linkChip(l), ...tools(list, i, `"${l.label}"`))));
  const addLink = (list) => async () => {
    const link = await pickLink({});
    if (!link) return;
    list.push({ label: nameFor(link.href), href: link.href, newTab: link.newTab });
    changed();
    draw();
  };

  function itemCard(item, i) {
    const list = st.menu.main;
    const dropdown = item.links.length > 0;
    const desc = h('textarea', { rows: 2, placeholder: 'Short text shown in the dropdown (optional)', 'aria-label': 'Description' }, item.description || '');
    desc.value = item.description || '';
    desc.addEventListener('input', () => { item.description = desc.value; changed(); });
    return h('div', { class: 'menu-item card pad' },
      h('div', { class: 'menu-row' }, h('strong', { class: 'menu-num' }, String(i + 1)), labelInput(item, 'Menu title'), ...tools(list, i, `"${item.label}"`)),
      dropdown
        ? h('div', { class: 'stack', style: { marginTop: '10px' } },
          h('div', { class: 'menu-row' }, h('span', { class: 'small muted', style: { width: '120px' } }, 'Dropdown text'), desc),
          h('div', { class: 'menu-row' }, h('span', { class: 'small muted', style: { width: '120px' } }, 'Picture'),
            item.image ? h('img', { src: item.image, alt: '', class: 'menu-thumb' }) : h('span', { class: 'small muted' }, 'none'),
            h('button', { class: 'sm', onclick: async () => { const m = await pickMedia('image'); if (m) { item.image = m.url; changed(); draw(); } } }, 'Change…')),
          h('div', { class: 'menu-row' }, h('span', { class: 'small muted', style: { width: '120px' } }, 'Title links to'), linkChip(item),
            item.href ? h('button', { class: 'sm ghost', onclick: () => { item.href = ''; changed(); draw(); } }, 'Only open the dropdown') : h('span', { class: 'small muted' }, 'Clicking the title opens the dropdown')),
          h('div', { class: 'small muted' }, 'Links in the dropdown (shown in two columns):'),
          linkRows(item.links, 'link'),
          h('button', { class: 'sm', onclick: addLink(item.links) }, '+ Add link'))
        : h('div', { class: 'stack', style: { marginTop: '10px' } },
          h('div', { class: 'menu-row' }, h('span', { class: 'small muted', style: { width: '120px' } }, 'Links to'), linkChip(item)),
          h('button', { class: 'sm', onclick: async () => {
            const link = await pickLink({});
            if (!link) return;
            item.links.push({ label: nameFor(link.href), href: link.href, newTab: link.newTab });
            changed();
            draw();
          } }, '+ Turn into a dropdown (add a link)')));
  }

  function draw() {
    const m = st.menu;
    // h() drops nulls; replaceChildren would print them as "null".
    body.replaceChildren(h('div', null,
      res.pagesWithOwnHeader ? h('p', { class: 'small', style: { color: 'var(--warn)' } }, `${res.pagesWithOwnHeader} page(s) have their own copy of the header and will not show these changes.`) : null,
      h('h2', null, 'Main menu'),
      h('p', { class: 'muted small' }, 'The items across the top of every page. Items with links open a dropdown; an item without links is a plain link.'),
      ...m.main.map(itemCard),
      h('div', { class: 'row wrap', style: { margin: '8px 0 24px' } },
        h('button', { onclick: async () => {
          const link = await pickLink({});
          if (!link) return;
          m.main.push({ label: nameFor(link.href), href: link.href, newTab: link.newTab, description: '', image: '', links: [] });
          changed();
          draw();
        } }, '+ Add a page to the menu'),
        h('button', { onclick: () => { m.main.push({ label: 'New menu', href: '', description: '', image: '', links: [{ label: 'Home', href: '/', newTab: false }] }); changed(); draw(); } }, '+ Add a dropdown menu')),
      h('div', { class: 'card pad', style: { marginBottom: '16px' } },
        h('h2', null, 'Small links above the menu'),
        h('p', { class: 'muted small' }, 'Shown on computers above the main menu (e.g. Academic Courses).'),
        linkRows(m.top, 'link'),
        h('button', { class: 'sm', onclick: addLink(m.top) }, '+ Add link')),
      h('div', { class: 'card pad' },
        h('h2', null, 'Sticky buttons'),
        h('p', { class: 'muted small' }, 'Buttons that stay at the side of the screen while scrolling (e.g. Careers).'),
        linkRows(m.sticky, 'button'),
        h('button', { class: 'sm', onclick: addLink(m.sticky) }, '+ Add button'))));
  }

  async function save() {
    try {
      let out;
      try {
        out = await api('/menu', { method: 'PUT', body: { rev: st.rev, menu: st.menu } });
      } catch (err) {
        if (err.status !== 409) throw err;
        if (!(await confirmDialog(`${err.data?.draft_author || 'Someone'} changed the header while you were editing. Keep your menu and overwrite their header changes?`, 'Keep mine (overwrite)', true))) return false;
        out = await api('/menu', { method: 'PUT', body: { rev: st.rev, menu: st.menu, force: true } });
      }
      st.rev = out.draft_rev;
      st.draft = true;
      st.dirty = false;
      drawTop();
      toast('Menu saved as a draft. Publish to show it on the site.');
      return true;
    } catch (err) {
      toast(err.message, true);
      return false;
    }
  }
  async function publish() {
    if (st.dirty && !(await save())) return;
    if (!st.draft) return toast('Nothing to publish: the menu is already live.');
    if (!(await confirmDialog('Publish the menu? It changes the header on every page straight away.', 'Publish'))) return;
    setPublishState(publishBtn, 'busy');
    if (await attempt(() => api('/globals/publish', { method: 'POST', body: { rev: st.rev } }))) { st.dirty = false; toast('Menu published'); route(); } else drawTop();
  }
  async function discard() {
    if (!(await confirmDialog('Throw away all unpublished changes to the shared header, footer and head code, including any made in a page editor or on the Header, footer & head page? The live menu stays as it is.', 'Discard draft', true))) return;
    if (await attempt(() => api('/globals/draft', { method: 'DELETE' }))) { st.dirty = false; toast('Draft discarded'); route(); }
  }

  main.append(
    h('div', { class: 'head' },
      h('div', null, h('h1', null, 'Menu'), h('div', { class: 'row', style: { gap: '8px' } }, status, dirtyEl)),
      h('div', { class: 'row wrap' },
        h('button', { onclick: async () => { if (st.dirty && !(await save())) return; window.open('/?preview=draft', '_blank'); } }, 'Preview ↗'),
        discardBtn,
        h('button', { onclick: () => save() }, 'Save draft'),
        publishBtn)),
    body);
  drawTop();
  draw();
}

// ---------- global layout ----------

async function viewLayout(main) {
  const g = await api('/globals');
  const tabs = [
    ['header', 'Header & menu', 'Logo, navigation and mega menu — shared by every page. Tip: the Menu page edits the menu as simple lists, and the header can also be edited visually inside any page editor.'],
    ['footer', 'Footer', 'Footer shown on every page.'],
    ['head', 'Head (CSS / meta)', 'Stylesheets, fonts and meta tags. <!--cms:title--> marks where each page\'s title is inserted.'],
    ['default_tail', 'Scripts for new pages', 'Scripts added after the footer on newly created pages, search results and the 404 page.'],
  ];
  const live = Object.fromEntries(tabs.map(([k]) => [k, g[k] ?? '']));
  // Work on the draft where there is one, so changes from the menu or page editors are not lost.
  const values = { ...live, ...Object.fromEntries(Object.entries(g.draft || {}).filter(([k]) => k in live)) };
  const st = { rev: g.draft_rev, draft: g.draft || null, dirty: false };
  let active = 'header';
  let editor;
  const holder = h('div', { style: { height: '60vh' } });
  const note = h('p', { class: 'muted' });
  const tabBar = h('div', { class: 'row wrap' });
  const status = h('span', { class: 'badge', style: { textTransform: 'none' } });
  const dirtyEl = h('span', { class: 'dirty small', style: { color: 'var(--warn)' } });
  const who = h('div', { class: 'small muted', style: { marginTop: '6px', maxWidth: '640px' } });
  const discardBtn = h('button', { class: 'danger', onclick: () => discard() }, 'Discard draft');
  const publishBtn = h('button', { class: 'primary', onclick: () => publish() }, 'Publish');
  leaveGuard = () => (st.dirty ? confirmDialog('You have header/footer changes that are not saved yet. Leave without saving them?', 'Leave without saving', true) : true);

  const drawTop = () => {
    status.textContent = st.draft ? 'Draft — not live yet' : 'Live';
    status.className = `badge${st.draft ? ' draft' : ''}`;
    dirtyEl.textContent = st.dirty ? '● unsaved changes' : '';
    discardBtn.hidden = !st.draft;
    setPublishState(publishBtn, st.draft || st.dirty ? 'pending' : 'live');
    who.textContent = st.draft
      ? `Unpublished changes to ${layoutParts(Object.keys(st.draft))}${g.draft_author ? ` (last saved by ${g.draft_author})` : ''}. They show in Preview and in the page editors, and go live with the next Publish here, in the Menu or in any page editor.`
      : 'Changes are saved as a draft first. Visitors see them only after Publish.';
    tabBar.querySelectorAll('button').forEach((b) => b.classList.toggle('changed', values[b.dataset.k] !== live[b.dataset.k]));
  };
  const show = (key) => {
    if (editor) values[active] = editor.getValue();
    active = key;
    tabBar.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.k === key));
    note.textContent = tabs.find((t) => t[0] === key)[2];
    holder.replaceChildren();
    editor = codeEditor(holder, values[key] || '');
    editor.onChange(() => { if (!st.dirty) { st.dirty = true; drawTop(); } });
    holder.querySelector('.CodeMirror')?.style.setProperty('height', '100%');
  };
  tabs.forEach(([k, label]) => tabBar.append(h('button', { 'data-k': k, onclick: () => show(k) }, label)));

  async function save() {
    values[active] = editor.getValue();
    // Only parts that differ from the live site, or are already in the draft, go into it.
    const data = Object.fromEntries(tabs.map(([k]) => k).filter((k) => values[k] !== live[k] || (st.draft && k in st.draft)).map((k) => [k, values[k]]));
    if (!Object.keys(data).length) { st.dirty = false; drawTop(); toast('No changes to save: this is what the live site uses.'); return true; }
    try {
      let out;
      try {
        out = await api('/globals/draft', { method: 'PUT', body: { rev: st.rev, data } });
      } catch (err) {
        if (err.status !== 409) throw err;
        if (!(await confirmDialog(`${err.data?.draft_author || 'Someone'} saved header/footer changes while you were editing (in the menu, a page editor or here). Keep your version and overwrite theirs?`, 'Keep mine (overwrite)', true))) return false;
        out = await api('/globals/draft', { method: 'PUT', body: { rev: st.rev, data, force: true } });
      }
      st.rev = out.draft_rev;
      st.draft = { ...(st.draft || {}), ...data };
      st.dirty = false;
      drawTop();
      toast('Saved as a draft. Publish to show it on the site.');
      return true;
    } catch (err) {
      toast(err.message, true);
      return false;
    }
  }
  async function publish() {
    if (st.dirty && !(await save())) return;
    if (!st.draft) return toast('Nothing to publish: the live site already uses this.');
    if (!(await confirmDialog(`Publish ${layoutParts(Object.keys(st.draft))}? It changes every page straight away. The current version is kept in History.`, 'Publish'))) return;
    setPublishState(publishBtn, 'busy');
    if (await attempt(() => api('/globals/publish', { method: 'POST', body: { rev: st.rev } }))) { st.dirty = false; toast('Published'); route(); } else drawTop();
  }
  async function discard() {
    if (!(await confirmDialog(`Throw away the unpublished changes to ${layoutParts(Object.keys(st.draft || {}))}, including any made in the menu or a page editor? The live site stays as it is.`, 'Discard draft', true))) return;
    if (await attempt(() => api('/globals/draft', { method: 'DELETE' }))) { st.dirty = false; toast('Draft discarded'); route(); }
  }

  const revs = h('div', { class: 'small' });
  const loadRevs = async () => {
    const list = await api('/globals/revisions');
    revs.replaceChildren(...(list.length ? list.slice(0, 15).map((r) => h('div', { class: 'row', style: { marginBottom: '4px' } },
      h('span', { class: 'grow' }, `${fmtDate(r.created_at)} · ${r.author || ''}`),
      h('button', { class: 'sm', onclick: async () => {
        if (st.dirty && !(await confirmDialog('Opening an old version replaces your unsaved changes here. Continue?', 'Continue', true))) return;
        if (!(await confirmDialog('Bring back this version as a draft? You can check it with Preview, then Publish it. The live site does not change until then.', 'Open as draft'))) return;
        if (await attempt(() => api(`/revisions/${r.id}/restore`, { method: 'POST' }))) { st.dirty = false; toast('Opened as a draft. Publish to make it live.'); route(); }
      } }, 'Open as draft'))) : [h('span', { class: 'muted' }, 'No earlier versions yet.')]));
  };
  main.append(
    h('div', { class: 'head' },
      h('div', null, h('h1', null, 'Header, footer & head'), h('div', { class: 'row', style: { gap: '8px' } }, status, dirtyEl), who),
      h('div', { class: 'row wrap' },
        h('button', { onclick: async () => { if (st.dirty && !(await save())) return; window.open('/?preview=draft', '_blank'); } }, 'Preview ↗'),
        discardBtn,
        h('button', { onclick: () => save() }, 'Save draft'),
        publishBtn)),
    h('div', { class: 'card pad stack' }, tabBar, note, holder),
    h('div', { class: 'card pad', style: { marginTop: '16px' } }, h('h2', null, 'History'), h('p', { class: 'small muted' }, 'Each Publish keeps the version it replaced.'), revs));
  show(active);
  drawTop();
  loadRevs();
}

// ---------- users ----------

// ---------- forms ----------

const FIELD_TYPE_NAMES = {
  text: 'Text (one line)', email: 'Email', tel: 'Phone', number: 'Number', url: 'Web address', date: 'Date',
  textarea: 'Paragraph (several lines)', select: 'Dropdown', radio: 'Choose one (radio buttons)',
  checkboxes: 'Choose several (tick boxes)', acceptance: 'Single tick box ("I agree…")',
};
const CHOICE_TYPES = new Set(['select', 'radio', 'checkboxes']);
const mailStatus = (s) => (s === 'sent' ? 'Emailed' : s === 'not set up' ? 'Saved (email not set up)' : s === 'no recipients' ? 'Saved (no recipients)' : s ? `Email failed: ${s.replace(/^failed: /, '')}` : 'Sending…');

async function mailBanner() {
  const m = await api('/mail');
  if (m.ready) return null;
  return h('div', { class: 'card pad notice-warn' },
    h('strong', null, 'Email is not set up yet. '),
    'Form submissions are saved here but not emailed. ',
    h('a', { href: '#/forms/mail' }, 'Set up email'));
}

async function viewForms(main) {
  const forms = await api('/forms');
  const add = async (def) => {
    const r = await attempt(() => api('/forms', { method: 'POST', body: def }));
    if (r) location.hash = `#/forms/${r.id}`;
  };
  const blank = { name: 'New form', fields: [
    { type: 'text', label: 'Your name', required: true },
    { type: 'email', label: 'Your email', required: true },
    { type: 'textarea', label: 'Message', required: true },
  ], settings: { replyTo: 'your-email' } };
  main.append(
    h('div', { class: 'head' },
      h('div', null, h('h1', null, 'Forms'), h('div', { class: 'muted' }, 'Contact and other forms. Place one on a page with the Form widget in the page editor.')),
      h('div', { class: 'row' },
        h('a', { class: 'btn', href: '#/forms/mail' }, 'Email settings'),
        h('button', { class: 'primary', onclick: async () => {
          const name = (await promptDialog('Name of the new form', 'New form'))?.trim();
          if (name) add({ ...blank, name });
        } }, '+ New form'))),
    (await mailBanner()) || '',
    h('div', { class: 'card', style: { marginTop: '16px' } }, forms.length ? h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'Form'), h('th', null, 'Used on'), h('th', null, 'Submissions'), h('th', null, ''))),
      h('tbody', null, forms.map((f) => h('tr', null,
        h('td', null, h('a', { href: `#/forms/${f.id}` }, f.name), h('div', { class: 'muted small' }, `${f.fields.length} fields · to ${f.settings.to.join(', ') || 'nobody yet'}`)),
        h('td', { class: 'small' }, f.usage.length ? f.usage.map((p, i) => [i ? ', ' : '', h('a', { href: `#/edit/${p.id}` }, p.title || pageUrl(p.slug))]) : h('span', { class: 'muted' }, 'Not on any page')),
        h('td', null, h('a', { href: `#/forms/${f.id}/submissions` }, `${f.total}`), f.unread ? h('span', { class: 'badge draft', style: { marginLeft: '6px' } }, `${f.unread} new`) : null),
        h('td', null, h('div', { class: 'actions' },
          h('a', { class: 'btn sm', href: `#/forms/${f.id}` }, 'Edit'),
          h('button', { class: 'sm', onclick: () => add({ name: `${f.name} (copy)`, fields: f.fields, settings: f.settings }) }, 'Duplicate'),
          h('button', { class: 'sm danger', onclick: async () => {
            if (f.usage.length) return toast(`Remove the form from ${f.usage.map((p) => p.title || pageUrl(p.slug)).join(', ')} first.`, true);
            const lost = f.total ? ` Its ${f.total} saved submission${f.total > 1 ? 's' : ''} will be deleted too.` : '';
            if (!(await confirmDialog(`Delete the form "${f.name}"?${lost} This cannot be undone.`, 'Delete', true))) return;
            if (await attempt(() => api(`/forms/${f.id}`, { method: 'DELETE' }))) { toast('Form deleted'); route(); }
          } }, 'Delete')))))))
      : h('p', { class: 'muted', style: { padding: '24px', margin: 0 } }, 'No forms yet. Click "+ New form".')));
}

async function viewFormEditor(main, id) {
  const [form, globals] = await Promise.all([api(`/forms/${id}`), api('/globals')]);
  const st = { name: form.name, fields: structuredClone(form.fields), settings: structuredClone(form.settings), dirty: false };
  st.settings.autoReply ||= { enabled: false };
  st.settings.messages ||= {};
  leaveGuard = () => (st.dirty ? confirmDialog('This form has changes that are not saved yet. Leave without saving them?', 'Leave without saving', true) : true);

  const dirtyEl = h('span', { class: 'dirty small', style: { color: 'var(--warn)' } });
  const touch = () => { st.dirty = true; dirtyEl.textContent = '● unsaved changes'; schedulePreview(); };
  const input = (obj, key, props = {}) => {
    const el = h(props.multiline ? 'textarea' : 'input', { value: obj[key] ?? '', rows: props.rows || 4, ...props.attrs });
    el.addEventListener('input', () => { obj[key] = props.number ? (el.value === '' ? undefined : Number(el.value)) : el.value; touch(); });
    return el;
  };
  const check = (obj, key, label, after) => {
    const el = h('input', { type: 'checkbox', checked: !!obj[key] });
    el.addEventListener('change', () => { obj[key] = el.checked; touch(); after?.(); });
    return h('label', { class: 'check small' }, el, label);
  };
  const field = (label, control, hint) => h('label', { class: 'field' }, h('span', null, label), control, hint ? h('span', { class: 'muted small' }, hint) : null);
  const emailFieldSelect = (obj, key, emptyLabel) => {
    const sel = h('select', null, h('option', { value: '' }, emptyLabel),
      st.fields.filter((f) => f.type === 'email').map((f) => h('option', { value: f.name || '', selected: obj[key] === f.name }, f.label || f.name)));
    sel.addEventListener('change', () => { obj[key] = sel.value; touch(); });
    return sel;
  };

  // Preview: the form drawn with the site's own styles, as visitors will see it.
  const preview = h('iframe', { class: 'form-preview', title: 'Preview of the form' });
  let timer;
  const schedulePreview = () => { clearTimeout(timer); timer = setTimeout(drawPreview, 300); };
  async function drawPreview() {
    try {
      const r = await api('/forms/preview', { method: 'POST', body: { name: st.name, fields: st.fields, settings: st.settings } });
      preview.srcdoc = `<!doctype html><html><head><base href="/">${globals.head || ''}<style>body{padding:24px;background:#fff}</style></head><body><div class="container" style="max-width:720px">${r.html}</div></body></html>`;
    } catch (err) {
      preview.srcdoc = `<p style="font:14px sans-serif;color:#b42318;padding:24px">${err.message.replace(/</g, '&lt;')}</p>`;
    }
  }

  // --- Fields tab ---
  const fieldsBox = h('div', { class: 'stack' });
  const drawFields = () => {
    fieldsBox.replaceChildren(...st.fields.map((f, i) => {
      const type = h('select', null, Object.entries(FIELD_TYPE_NAMES).map(([k, v]) => h('option', { value: k, selected: f.type === k }, v)));
      type.addEventListener('change', () => {
        f.type = type.value;
        if (CHOICE_TYPES.has(f.type) && !f.options?.length) f.options = ['Option 1', 'Option 2'];
        touch(); drawFields();
      });
      const move = (d) => { const j = i + d; if (j < 0 || j >= st.fields.length) return; [st.fields[i], st.fields[j]] = [st.fields[j], st.fields[i]]; touch(); drawFields(); };
      const width = h('select', null, h('option', { value: 'full', selected: f.width !== 'half' }, 'Full width'), h('option', { value: 'half', selected: f.width === 'half' }, 'Half width'));
      width.addEventListener('change', () => { f.width = width.value; touch(); });
      const opts = h('textarea', { rows: 4, value: (f.options || []).join('\n') });
      opts.addEventListener('input', () => { f.options = opts.value.split('\n'); touch(); });
      return h('div', { class: 'card pad stack form-field-card' },
        h('div', { class: 'row' },
          h('strong', { class: 'grow' }, `${i + 1}. ${f.label || FIELD_TYPE_NAMES[f.type]}`),
          f.name ? h('code', { class: 'small', title: 'Use this tag in emails' }, `[${f.name}]`) : h('span', { class: 'muted small' }, 'new'),
          h('button', { class: 'sm', disabled: i === 0, onclick: () => move(-1), 'aria-label': 'Move up' }, '↑'),
          h('button', { class: 'sm', disabled: i === st.fields.length - 1, onclick: () => move(1), 'aria-label': 'Move down' }, '↓'),
          h('button', { class: 'sm danger', onclick: async () => {
            if (!(await confirmDialog(`Remove the field "${f.label || f.name}"? Answers already saved keep it.`, 'Remove', true))) return;
            st.fields.splice(i, 1); touch(); drawFields();
          } }, 'Remove')),
        h('div', { class: 'grid2' },
          field('Type', type),
          field(f.type === 'acceptance' ? 'Text next to the tick box' : 'Label', input(f, 'label')),
          f.type === 'acceptance' || CHOICE_TYPES.has(f.type) && f.type !== 'select' ? null : field('Placeholder (grey text inside the box)', input(f, 'placeholder')),
          field('Width', width),
          ['text', 'textarea', 'tel', 'email', 'url'].includes(f.type) ? field('Most characters allowed', input(f, 'maxlength', { number: true, attrs: { type: 'number', min: 1 } })) : null,
          f.type === 'number' ? field('Smallest number', input(f, 'min', { number: true, attrs: { type: 'number' } })) : null,
          f.type === 'number' ? field('Largest number', input(f, 'max', { number: true, attrs: { type: 'number' } })) : null),
        CHOICE_TYPES.has(f.type) ? field('Options, one per line', opts) : null,
        field('Help text under the field (optional)', input(f, 'help')),
        h('div', { class: 'row wrap', style: { gap: '18px' } },
          check(f, 'required', 'Required'),
          f.type === 'acceptance' ? null : check(f, 'hideLabel', 'Hide the label (show only the placeholder)')));
    }));
  };
  const addField = h('select', { 'aria-label': 'Add a field' }, h('option', { value: '' }, '+ Add a field…'),
    Object.entries(FIELD_TYPE_NAMES).map(([k, v]) => h('option', { value: k }, v)));
  addField.addEventListener('change', () => {
    const type = addField.value;
    if (!type) return;
    st.fields.push({ type, label: type === 'acceptance' ? 'I agree to be contacted about my message.' : FIELD_TYPE_NAMES[type].replace(/ \(.*\)$/, ''),
      ...(CHOICE_TYPES.has(type) ? { options: ['Option 1', 'Option 2'] } : {}) });
    addField.value = '';
    touch(); drawFields();
    fieldsBox.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  drawFields();

  // --- Email tab ---
  const list = (key) => {
    const el = h('input', { value: (st.settings[key] || []).join(', '), placeholder: 'name@example.org, another@example.org' });
    el.addEventListener('input', () => { st.settings[key] = el.value.split(/[,;\s]+/).filter(Boolean); touch(); });
    return el;
  };
  const tags = () => h('div', { class: 'small muted' }, 'Tags you can use: ',
    ['[all-fields]', '[page]', '[date]', ...st.fields.filter((f) => f.name).map((f) => `[${f.name}]`)].map((t) => [h('code', null, t), ' ']),
    st.fields.some((f) => !f.name) ? '(new fields get their tag when you save)' : '');
  const emailTab = () => h('div', { class: 'stack' },
    field('Send to', list('to'), 'Who receives each submission. Separate several addresses with commas.'),
    h('div', { class: 'grid2' }, field('CC', list('cc')), field('BCC (hidden copy)', list('bcc'))),
    field('Subject', input(st.settings, 'subject')),
    field('Message', input(st.settings, 'body', { multiline: true, rows: 8 })),
    tags(),
    field('Reply to', emailFieldSelect(st.settings, 'replyTo', 'Nobody (replies go to the sender address)'),
      'Pressing Reply on the email writes back to the person who filled in the form.'));

  const autoTab = () => h('div', { class: 'stack' },
    h('p', { class: 'muted' }, 'An email sent back to the visitor after they submit, for example to confirm you received their message.'),
    check(st.settings.autoReply, 'enabled', 'Send an automatic reply', () => {
      // With one email field there is only one sensible choice: pick it.
      const emails = st.fields.filter((f) => f.type === 'email' && f.name);
      if (st.settings.autoReply.enabled && !st.settings.autoReply.to && emails.length === 1) st.settings.autoReply.to = emails[0].name;
      showTab('auto');
    }),
    st.settings.autoReply.enabled ? [
      field('Send it to the address in', emailFieldSelect(st.settings.autoReply, 'to', 'Choose the email field…')),
      field('Subject', input(st.settings.autoReply, 'subject')),
      field('Message', input(st.settings.autoReply, 'body', { multiline: true, rows: 8 })),
      tags(),
    ] : null);

  const msgTab = () => h('div', { class: 'stack' },
    field('Button text', input(st.settings, 'button')),
    field('After sending', input(st.settings.messages, 'success')),
    field('When a field is not filled in correctly', input(st.settings.messages, 'invalid')),
    field('When something goes wrong', input(st.settings.messages, 'failed')));

  const tabBody = h('div');
  const tabBar = h('div', { class: 'row wrap' });
  const TABS = [['fields', 'Fields'], ['email', 'Email'], ['auto', 'Automatic reply'], ['messages', 'Messages & button']];
  let current = 'fields';
  function showTab(k) {
    current = k;
    tabBar.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.k === k));
    if (k === 'fields') tabBody.replaceChildren(fieldsBox, h('div', { style: { marginTop: '12px' } }, addField));
    else tabBody.replaceChildren(h('div', { class: 'card pad' }, k === 'email' ? emailTab() : k === 'auto' ? autoTab() : msgTab()));
  }
  TABS.forEach(([k, label]) => tabBar.append(h('button', { 'data-k': k, onclick: () => showTab(k) }, label)));

  const nameEl = input(st, 'name', { attrs: { class: 'form-name', 'aria-label': 'Form name' } });
  async function save() {
    const saved = await attempt(() => api(`/forms/${id}`, { method: 'PUT', body: { name: st.name, fields: st.fields, settings: st.settings } }));
    if (!saved) return;
    st.fields = structuredClone(saved.fields);
    st.settings = structuredClone(saved.settings);
    st.dirty = false;
    dirtyEl.textContent = '';
    toast(saved.usage.length ? `Saved. Live on ${saved.usage.length} page${saved.usage.length > 1 ? 's' : ''}.` : 'Saved');
    drawFields();
    showTab(current);
  }
  main.append(
    h('div', { class: 'head' },
      h('div', { class: 'grow' }, h('a', { href: '#/forms', class: 'small' }, '← Forms'), nameEl,
        h('div', { class: 'muted small' }, form.usage.length ? `On ${form.usage.map((p) => p.title || pageUrl(p.slug)).join(', ')}. Saving updates it there at once.` : 'Not on any page yet: add it with the Form widget in the page editor.')),
      h('div', { class: 'row' }, dirtyEl,
        h('button', { onclick: async () => {
          const fresh = await attempt(() => api(`/forms/${id}`));
          if (!fresh) return;
          modal({ title: 'History', body: fresh.revisions.length
            ? h('div', { class: 'stack' }, h('p', { class: 'muted small' }, 'Each save keeps the version it replaced. Bringing one back makes it live at once; the current version is kept here too.'),
              fresh.revisions.map((r) => h('div', { class: 'row' }, h('span', { class: 'grow' }, `${fmtDate(r.created_at)}${r.author ? ` · replaced by ${r.author}` : ''}`),
                h('button', { class: 'sm', onclick: async () => {
                  if (st.dirty && !(await confirmDialog('Your unsaved changes will be lost. Continue?', 'Continue', true))) return;
                  if (!(await confirmDialog('Bring back this version? It goes live on every page with this form at once.', 'Bring back'))) return;
                  if (await attempt(() => api(`/revisions/${r.id}/restore`, { method: 'POST' }))) { st.dirty = false; qs('#modal-root').replaceChildren(); toast('Earlier version brought back'); route(); }
                } }, 'Bring back'))))
            : h('p', { class: 'muted' }, 'No earlier versions yet. Each Save keeps the version it replaces.'),
          actions: [{ label: 'Close' }] });
        } }, 'History'),
        h('a', { class: 'btn', href: `#/forms/${id}/submissions` }, `Submissions (${form.total})`),
        h('button', { class: 'primary', onclick: save }, 'Save'))),
    (await mailBanner()) || '',
    h('div', { class: 'form-editor' },
      h('div', { class: 'stack' }, tabBar, tabBody),
      h('div', { class: 'form-preview-wrap' }, h('div', { class: 'muted small' }, 'Preview'), preview)));
  showTab('fields');
  drawPreview();
}

const showValue = (v) => (Array.isArray(v) ? v.join(', ') : v ?? '');

// One message in full: every answer, where it was sent from, and who it was emailed to. Opening it marks it read.
async function openSubmission(r, form, after) {
  const fields = form?.fields || [];
  const extra = Object.keys(r.data).filter((k) => !fields.some((f) => f.name === k));
  const reply = fields.find((f) => f.type === 'email' && /@/.test(r.data[f.name] || ''));
  modal({ title: `${form?.name || 'Deleted form'}, ${fmtDate(r.created_at)}`, wide: true,
    body: h('div', { class: 'stack' },
      h('dl', { class: 'sub-dl' },
        fields.map((f) => [h('dt', null, f.label || f.name), h('dd', null, showValue(r.data[f.name]) || '—')]),
        extra.map((k) => [h('dt', null, `${k} (field since removed)`), h('dd', null, showValue(r.data[k]))])),
      h('dl', { class: 'sub-dl sub-meta muted small' },
        h('dt', null, 'Form'), h('dd', null, form?.name || 'Deleted form'),
        h('dt', null, 'Sent from page'), h('dd', null, r.page ? h('a', { href: r.page, target: '_blank' }, r.page) : 'unknown'),
        h('dt', null, 'Received'), h('dd', null, fmtDate(r.created_at)),
        h('dt', null, 'Email'), h('dd', null, mailStatus(r.mail)),
        r.mail_to ? [h('dt', null, 'Emailed to'), h('dd', null, r.mail_to)] : null),
      reply ? h('p', null, h('a', { class: 'btn', href: `mailto:${encodeURIComponent(r.data[reply.name])}` }, `Reply to ${r.data[reply.name]}`)) : null),
    actions: [{ label: 'Close' }] });
  if (!r.read) {
    await attempt(() => api(`/submissions/${r.id}`, { method: 'PUT', body: { read: true } }));
    r.read = 1;
    const count = qs('[data-nav="messages"] .nav-count');
    if (count) { const n = Number(count.textContent) - 1; if (n > 0) count.textContent = String(n); else count.remove(); }
    after?.();
  }
}

// Rows of messages; `formOf(r)` gives each row's form, `columns` the answers shown in the list.
function submissionRows(rows, formOf, { showForm, columns }) {
  const tbody = h('tbody');
  const draw = () => tbody.replaceChildren(...rows.map((r) => {
    const form = formOf(r);
    const preview = (columns || (form?.fields || []).slice(0, 2)).map((f) => showValue(r.data[f.name])).filter(Boolean);
    return h('tr', { class: r.read ? 'click' : 'unread click', onclick: (e) => { if (!e.target.closest('button')) openSubmission(r, form, draw); } },
      h('td', { class: 'small nowrap' }, r.read ? '' : h('span', { class: 'badge draft' }, 'new'), ' ', fmtDate(r.created_at)),
      showForm ? h('td', { class: 'small' }, form?.name || h('span', { class: 'muted' }, 'Deleted form')) : null,
      columns ? columns.map((f) => h('td', { class: 'small' }, showValue(r.data[f.name]).slice(0, 80)))
        : h('td', { class: 'small' }, preview.join(' · ').slice(0, 120)),
      h('td', { class: 'small muted' }, mailStatus(r.mail)),
      h('td', null, h('div', { class: 'actions' },
        h('button', { class: 'sm', onclick: () => openSubmission(r, form, draw) }, 'Open'),
        h('button', { class: 'sm danger', onclick: async () => {
          if (!(await confirmDialog('Delete this message? This cannot be undone.', 'Delete', true))) return;
          if (await attempt(() => api(`/submissions/${r.id}`, { method: 'DELETE' }))) { rows.splice(rows.indexOf(r), 1); draw(); }
        } }, 'Delete'))));
  }));
  draw();
  return tbody;
}

async function viewMessages(main) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const formSel = h('select', { 'aria-label': 'Form' });
  const unreadOnly = h('input', { type: 'checkbox', checked: params.get('unread') === '1' });
  const search = h('input', { type: 'search', placeholder: 'Search names, emails, messages…', value: params.get('q') || '' });
  const list = h('div', { class: 'card', style: { marginTop: '16px' } });
  const sub = h('div', { class: 'muted' });
  const load = async () => {
    const qs2 = new URLSearchParams();
    if (formSel.value) qs2.set('form', formSel.value);
    if (unreadOnly.checked) qs2.set('unread', '1');
    if (search.value.trim()) qs2.set('q', search.value.trim());
    const res = await attempt(() => api(`/submissions?${qs2}`));
    if (!res) return;
    if (!formSel.options.length) {
      formSel.append(h('option', { value: '' }, 'All forms'), ...res.forms.map((f) => h('option', { value: f.id, selected: params.get('form') === String(f.id) }, f.name)));
    }
    const byId = new Map(res.forms.map((f) => [f.id, f]));
    sub.textContent = `${res.unread} unread in total. Everything sent through the website's forms, newest first.${res.rows.length === 1000 ? ' Showing the newest 1,000.' : ''}`;
    list.replaceChildren(res.rows.length ? h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'Received'), h('th', null, 'Form'), h('th', null, 'From'), h('th', null, 'Email'), h('th', null, ''))),
      submissionRows(res.rows, (r) => byId.get(r.form_id), { showForm: true }))
      : h('p', { class: 'muted', style: { padding: '24px', margin: 0 } }, formSel.value || unreadOnly.checked || search.value ? 'No messages match.' : 'No messages yet.'));
  };
  let t;
  search.addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 300); });
  formSel.addEventListener('change', load);
  unreadOnly.addEventListener('change', load);
  main.append(
    h('div', { class: 'head' }, h('div', null, h('h1', null, 'Messages'), sub), h('a', { class: 'btn', href: '#/forms' }, 'Forms')),
    h('div', { class: 'row wrap' }, formSel, h('div', { class: 'grow', style: { minWidth: '220px' } }, search), h('label', { class: 'check small', style: { whiteSpace: 'nowrap' } }, unreadOnly, 'Unread only')),
    list);
  await load();
}

async function viewSubmissions(main, id) {
  const [form, rows] = await Promise.all([api(`/forms/${id}`), api(`/forms/${id}/submissions`)]);
  const cols = form.fields.slice(0, 3);
  const tbody = submissionRows(rows, () => form, { columns: cols });
  main.append(
    h('div', { class: 'head' },
      h('div', null, h('a', { href: '#/forms', class: 'small' }, '← Forms'), h('h1', null, `${form.name}: submissions`),
        h('div', { class: 'muted' }, `${rows.length} saved. Messages people send through this form.`)),
      h('div', { class: 'row' },
        h('a', { class: 'btn', href: `#/forms/${id}` }, 'Edit form'),
        rows.length ? h('a', { class: 'btn primary', href: `/api/forms/${id}/submissions.csv` }, 'Download for Excel (CSV)') : null)),
    h('div', { class: 'card' }, rows.length ? h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'Received'), cols.map((f) => h('th', null, f.label || f.name)), h('th', null, 'Email'), h('th', null, ''))),
      tbody) : h('p', { class: 'muted', style: { padding: '24px', margin: 0 } }, 'Nothing yet.')));
}

async function viewMail(main) {
  const m = await api('/mail');
  const v = { ...m, password: '' };
  const inp = (key, attrs = {}) => {
    const el = h('input', { value: v[key] ?? '', disabled: m.fromEnv, ...attrs });
    el.addEventListener('input', () => { v[key] = el.value; });
    return el;
  };
  const sec = h('select', { disabled: m.fromEnv },
    h('option', { value: 'starttls', selected: v.secure !== 'tls' }, 'STARTTLS (usually port 587)'),
    h('option', { value: 'tls', selected: v.secure === 'tls' }, 'TLS (usually port 465)'));
  sec.addEventListener('change', () => { v.secure = sec.value; });
  const testTo = h('input', { type: 'email', placeholder: 'your@email.address' });
  const status = h('span', { class: `badge${m.ready ? '' : ' draft'}` }, m.ready ? 'Ready' : 'Not set up');
  main.append(
    h('div', { class: 'head' }, h('div', null, h('a', { href: '#/forms', class: 'small' }, '← Forms'), h('h1', null, 'Email settings'),
      h('div', { class: 'muted' }, 'The mail account the website sends form emails from. Ask whoever runs your email (Amazon SES, Microsoft 365, Google Workspace) for these SMTP details.')), status),
    m.fromEnv ? h('div', { class: 'card pad', style: { marginBottom: '16px' } }, 'These settings come from the server\'s .env file (SMTP_HOST and the others), so they are changed there, not here.') : '',
    h('div', { class: 'row wrap', style: { alignItems: 'stretch' } },
      h('div', { class: 'card pad stack grow', style: { minWidth: '300px' } },
        h('h2', null, 'Mail server'),
        h('label', { class: 'field' }, h('span', null, 'SMTP server'), inp('host', { placeholder: 'email-smtp.ap-south-1.amazonaws.com' })),
        h('div', { class: 'grid2' },
          h('label', { class: 'field' }, h('span', null, 'Port'), inp('port', { type: 'number', min: 1, max: 65535 })),
          h('label', { class: 'field' }, h('span', null, 'Security'), sec)),
        h('label', { class: 'field' }, h('span', null, 'Username'), inp('user', { autocomplete: 'off' })),
        h('label', { class: 'field' }, h('span', null, 'Password'), inp('password', { type: 'password', autocomplete: 'new-password', placeholder: m.hasPassword ? 'saved (leave empty to keep it)' : '' })),
        h('label', { class: 'field' }, h('span', null, 'Send from (address)'), inp('from', { type: 'email', placeholder: 'website@acpet.ashoka.edu.in' })),
        h('label', { class: 'field' }, h('span', null, 'Sender name'), inp('fromName', { placeholder: 'ACPET website' })),
        m.fromEnv ? null : h('button', { class: 'primary', onclick: async () => {
          if (await attempt(() => api('/mail', { method: 'PUT', body: v }))) { toast('Email settings saved'); route(); }
        } }, 'Save')),
      h('div', { class: 'card pad stack grow', style: { minWidth: '260px' } },
        h('h2', null, 'Send a test email'),
        h('p', { class: 'muted small' }, 'Save first, then check the settings work.'),
        testTo,
        h('button', { onclick: async () => {
          if (await attempt(() => api('/mail/test', { method: 'POST', body: { to: testTo.value } }))) toast(`Test email sent to ${testTo.value}`);
        } }, 'Send test email'))));
}

async function viewUsers(main) {
  const users = await api('/users');
  const nu = h('input', { placeholder: 'username' });
  const np = h('input', { type: 'password', placeholder: 'password (12+ characters)', autocomplete: 'new-password' });
  const cur = h('input', { type: 'password', autocomplete: 'current-password' });
  const next = h('input', { type: 'password', autocomplete: 'new-password' });
  main.append(
    h('div', { class: 'head' }, h('div', null, h('h1', null, 'Users'), h('div', { class: 'muted' }, 'Everyone listed here can edit the whole site.'))),
    h('div', { class: 'card' }, h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'Username'), h('th', null, 'Created'), h('th', null, ''))),
      h('tbody', null, users.map((u) => h('tr', null, h('td', null, u.username, u.id === me.id ? h('span', { class: 'muted' }, ' (you)') : null),
        h('td', { class: 'muted small' }, fmtDate(u.created_at)),
        h('td', null, h('div', { class: 'actions' }, u.id === me.id ? null : h('button', { class: 'sm danger', onclick: async () => {
          if (!(await confirmDialog(`Remove user ${u.username}?`, 'Remove', true))) return;
          if (await attempt(() => api(`/users/${u.id}`, { method: 'DELETE' }))) route();
        } }, 'Remove')))))))),
    h('div', { class: 'row wrap', style: { marginTop: '16px', alignItems: 'stretch' } },
      h('div', { class: 'card pad stack grow', style: { minWidth: '260px' } }, h('h2', null, 'Add user'), nu, np,
        h('button', { class: 'primary', onclick: async () => {
          if (await attempt(() => api('/users', { method: 'POST', body: { username: nu.value, password: np.value } }))) { toast('User added'); route(); }
        } }, 'Add user')),
      h('div', { class: 'card pad stack grow', style: { minWidth: '260px' } }, h('h2', null, 'Change my password'),
        h('label', { class: 'field' }, h('span', null, 'Current password'), cur),
        h('label', { class: 'field' }, h('span', null, 'New password'), next),
        h('button', { onclick: async () => {
          if (await attempt(() => api('/me/password', { method: 'PUT', body: { current: cur.value, password: next.value } }))) { toast('Password changed'); cur.value = ''; next.value = ''; }
        } }, 'Change password')),
      twoFactorCard()),
    await accessKeysCard(),
    await signInLog());
}

// Access keys (src/keys.js): let Claude or a script edit through the API without a password.
async function accessKeysCard() {
  const card = h('div', { class: 'card', style: { marginTop: '16px' } });
  const keys = await api('/keys').catch(() => []);
  const name = h('input', { placeholder: 'Name, e.g. Claude on my laptop', maxlength: 60, style: { flex: '2 1 220px', width: 'auto' } });
  const level = h('select', { style: { flex: '1 1 200px', width: 'auto' } }, h('option', { value: '' }, 'Drafts only: a person publishes'), h('option', { value: '1' }, 'Can also publish'));
  const days = h('select', { style: { flex: '1 1 140px', width: 'auto' } }, [30, 90, 365].map((d) => h('option', { value: d, selected: d === 90 }, `Lasts ${d} days`)));
  const create = async () => {
    const k = await attempt(() => api('/keys', { method: 'POST', body: { name: name.value, days: days.value, canPublish: !!level.value } }));
    if (!k) return;
    const code = h('code', { class: 'setup-key' }, k.key);
    const copy = () => {
      // The clipboard API needs https; on plain http fall back to selecting the key and the old copy command.
      if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(k.key).then(() => toast('Key copied'));
      getSelection().selectAllChildren(code);
      toast(document.execCommand('copy') ? 'Key copied' : 'Press Ctrl+C to copy the selected key');
    };
    card.replaceChildren(h('div', { class: 'stack', style: { padding: '14px' } }, h('h2', null, `Key "${k.name}" made`),
      h('p', null, h('strong', null, 'Copy it now. '), 'It is shown only this once; if it is lost, cancel it and make a new one.'),
      code,
      h('div', { class: 'row' }, h('button', { class: 'primary', onclick: copy }, 'Copy key'), h('button', { onclick: () => route() }, 'Done')),
      h('p', { class: 'muted small' }, 'Give Claude the key together with the site address. Keep it out of emails and shared documents: anyone with it can edit the site until it expires or is cancelled.')));
  };
  card.append(
    h('div', { style: { padding: '14px 14px 0' } }, h('h2', null, 'Access keys'),
      h('p', { class: 'muted small' }, 'For Claude or a script to edit the site without your password. A key acts as the user who made it, but can never manage users, keys, passwords or mail settings, read form messages, or delete anything. "Drafts only" keys cannot make anything live.')),
    h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'Name'), h('th', null, 'Can'), h('th', null, 'Made by'), h('th', null, 'Expires'), h('th', null, 'Last used'), h('th', null, ''))),
      h('tbody', null, keys.length ? keys.map((k) => h('tr', null,
        h('td', null, k.name, h('span', { class: 'muted small' }, ` …${k.hint}`)),
        h('td', null, k.can_publish ? h('span', { class: 'badge warn' }, 'Publish') : h('span', { class: 'badge' }, 'Drafts only')),
        h('td', { class: 'small' }, k.username),
        h('td', { class: 'small' }, k.expired ? h('span', { class: 'badge draft' }, 'Expired') : fmtDate(k.expires_at)),
        h('td', { class: 'small muted' }, k.last_used_at ? `${fmtDate(k.last_used_at)}${k.last_used_ip ? ` · ${k.last_used_ip}` : ''}` : 'Never'),
        h('td', null, h('div', { class: 'actions' }, h('button', { class: 'sm danger', onclick: async () => {
          if (!(await confirmDialog(`Cancel the key "${k.name}"? Anything using it stops working at once.`, 'Cancel key', true))) return;
          if (await attempt(() => api(`/keys/${k.id}`, { method: 'DELETE' }))) { toast('Key cancelled'); route(); }
        } }, 'Cancel key'))))) : h('tr', null, h('td', { colspan: 6, class: 'muted' }, 'No keys yet.')))),
    h('div', { class: 'row wrap', style: { alignItems: 'center', padding: '14px' } }, name, level, days, h('button', { class: 'primary', onclick: create }, 'Make key')));
  return card;
}

function twoFactorCard() {
  const card = h('div', { class: 'card pad stack grow', style: { minWidth: '260px' } });
  const draw = () => {
    if (me.twoFactor) {
      const pw = h('input', { type: 'password', autocomplete: 'current-password', placeholder: 'your password' });
      card.replaceChildren(h('h2', null, 'Two-step sign-in'),
        h('p', null, h('span', { class: 'badge' }, 'On'), ' Signing in needs a code from your authenticator app.'),
        pw,
        h('button', { class: 'danger', onclick: async () => {
          if (await attempt(() => api('/me/2fa/disable', { method: 'POST', body: { password: pw.value } }))) { me.twoFactor = false; toast('Two-step sign-in turned off'); draw(); }
        } }, 'Turn off'));
      return;
    }
    card.replaceChildren(h('h2', null, 'Two-step sign-in'),
      h('p', { class: 'muted' }, 'Recommended. Sign-in also asks for a code from your phone.'),
      h('button', { class: 'primary', onclick: start }, 'Set up'));
  };
  async function start() {
    const s = await attempt(() => api('/me/2fa/start', { method: 'POST' }));
    if (!s) return;
    const code = h('input', { inputmode: 'numeric', autocomplete: 'one-time-code', placeholder: '6-digit code', maxlength: 7 });
    card.replaceChildren(h('h2', null, 'Set up two-step sign-in'),
      h('ol', { class: 'steps' },
        h('li', null, 'Install Google Authenticator, Microsoft Authenticator or a similar app on your phone.'),
        h('li', null, 'In the app, add an account and choose "Enter a setup key". Account: ', h('strong', null, me.username), '. Key:',
          h('code', { class: 'setup-key' }, s.secret.replace(/(.{4})/g, '$1 ').trim())),
        h('li', null, 'On a phone with the app, you can tap ', h('a', { href: s.url }, 'this link'), ' instead.'),
        h('li', null, 'Type the 6-digit code the app shows:')),
      code,
      h('div', { class: 'row' },
        h('button', { class: 'primary', onclick: async () => {
          if (await attempt(() => api('/me/2fa/enable', { method: 'POST', body: { code: code.value } }))) { me.twoFactor = true; toast('Two-step sign-in is on'); draw(); }
        } }, 'Turn on'),
        h('button', { onclick: draw }, 'Cancel')));
    code.focus();
  }
  draw();
  return card;
}

async function signInLog() {
  const rows = await api('/login-log').catch(() => []);
  return h('div', { class: 'card', style: { marginTop: '16px' } },
    h('div', { style: { padding: '14px 14px 0' } }, h('h2', null, 'Recent sign-ins'),
      h('p', { class: 'muted small' }, '5 wrong passwords lock an account for 15 minutes.')),
    h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'When'), h('th', null, 'Username'), h('th', null, 'Result'), h('th', null, 'IP address'))),
      h('tbody', null, rows.length ? rows.map((r) => h('tr', null,
        h('td', { class: 'small' }, fmtDate(r.created_at)),
        h('td', null, r.username),
        h('td', null, r.ok ? h('span', { class: 'badge' }, 'Signed in') : h('span', { class: 'badge draft' }, r.note || 'Failed')),
        h('td', { class: 'small muted' }, r.ip || ''))) : h('tr', null, h('td', { colspan: 4, class: 'muted' }, 'No sign-ins recorded yet.')))));
}

// ---------- visual page editor ----------

const DEVICES = { desktop: 1440, laptop: 1200, tablet: 820, mobile: 390 };
const INLINE_TAGS = new Set(['A', 'B', 'STRONG', 'I', 'EM', 'U', 'SPAN', 'BR', 'SMALL', 'SUP', 'SUB', 'MARK', 'S', 'CODE', 'ABBR']);
const TEXT_TAGS = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'A', 'SPAN', 'BUTTON', 'LABEL', 'BLOCKQUOTE', 'FIGCAPTION', 'STRONG', 'EM', 'SMALL']);
const NO_CHILDREN = new Set(['IMG', 'VIDEO', 'IFRAME', 'SOURCE', 'BR', 'HR', 'INPUT', 'AUDIO', 'PICTURE', 'svg']);

const STARTER_THUMBS = {
  centered: '<i class="ln w60 c"></i><i class="ln w80 c"></i><i class="ln w70 c"></i>',
  'text-image': '<div class="two"><div><i class="ln w80"></i><i class="ln w60"></i><i class="ln w70"></i></div><b class="pic"></b></div>',
  gallery: '<div class="three"><b class="pic"></b><b class="pic"></b><b class="pic"></b></div>',
  download: '<i class="ln w60 c"></i><i class="ln w80 c"></i><b class="pic" style="width:34%;min-height:12px;margin:4px auto 0"></b>',
  free: '<i class="ln w40 abs" style="left:10%;top:22%"></i><b class="pic abs" style="right:10%;bottom:14%;width:30%;height:40%"></b><i class="ln w30 abs" style="left:24%;top:62%"></i>',
};

// Per-browser editor preferences; storage can be unavailable (private mode), so never let it throw.
const readPref = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const writePref = (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };

function escText(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/ /g, '&nbsp;');
}

// Removes editor-only attributes from a cloned node and re-enables scripts.
function cleanNode(el) {
  for (const e of [el, ...el.querySelectorAll('*')]) {
    e.removeAttribute('data-cms-hover');
    e.removeAttribute('data-cms-sel');
    e.removeAttribute('data-cms-drag');
    e.removeAttribute('data-cms-shift');
    e.removeAttribute('data-cms-moving');
    if (e.hasAttribute('data-cms-ce')) { e.removeAttribute('contenteditable'); e.removeAttribute('data-cms-ce'); }
    // A placed form is stored as its empty marker; the server fills it in on every visit.
    if (e.hasAttribute('data-cms-form')) e.replaceChildren();
    if (e.hasAttribute('data-cms-added')) {
      for (const a of e.getAttribute('data-cms-added').split(' ')) e.removeAttribute(a);
      e.removeAttribute('data-cms-added');
    }
    if (e.tagName === 'SCRIPT' && e.getAttribute('type') === 'text/cms-disabled') {
      const t = e.getAttribute('data-cms-type');
      if (t) e.setAttribute('type', t); else e.removeAttribute('type');
      e.removeAttribute('data-cms-type');
    }
  }
  return el;
}

// The preview shows optimized images (see src/perf.js); content must keep the original URLs.
let optReverse = {};
let optReverseRe = null;

function setOptMap(map) {
  optReverse = map || {};
  const keys = Object.keys(optReverse).sort((a, b) => b.length - a.length);
  optReverseRe = keys.length ? new RegExp(keys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g') : null;
}

// Undo the preview-only attributes that were inserted as text, e.g. inside disabled scripts.
const ADDED_TEXT_RE = / (?:loading="lazy" decoding="async" data-cms-added="loading decoding"|loading="lazy" data-cms-added="loading"|preload="none" data-cms-added="preload")/g;

function restoreOriginals(html) {
  let out = html.replace(ADDED_TEXT_RE, '');
  if (optReverseRe) out = out.replace(optReverseRe, (u) => optReverse[u]);
  return out;
}

function nodeHtml(n) {
  if (n.nodeType === 1) return restoreOriginals(cleanNode(n.cloneNode(true)).outerHTML);
  if (n.nodeType === 3) return escText(n.data);
  // Commented-out markup gets the same preview-only additions as text (e.g. an old <iframe> in a comment).
  if (n.nodeType === 8) return restoreOriginals(`<!--${n.data}-->`);
  return '';
}

function describe(el) {
  const cls = [...el.classList].filter((c) => !c.startsWith('cms-'))[0];
  return el.tagName.toLowerCase() + (el.id ? `#${el.id}` : cls ? `.${cls}` : '');
}

async function viewEditor(id) {
  const res = await api(`/pages/${id}`);
  // Work on the saved draft when there is one; the live version stays as it is until Publish.
  const { draft, draft_rev: _r, draft_author: _a, draft_updated_at: _u, ...livePage } = res.page;
  const page = { ...livePage, ...(draft || {}) };
  const globals = { ...res.globals, ...(res.globals.draft || {}) };
  const st = {
    page,
    live: res.page,
    rev: res.page.draft_rev,
    hasDraft: !!res.page.draft,
    globalsRev: res.globals.draft_rev,
    hasGlobalsDraft: !!res.globals.draft,
    globalsParts: Object.keys(res.globals.draft || {}),
    globals,
    header: page.header_override ?? globals.header,
    footer: page.footer_override ?? globals.footer,
    globalDirty: { header: false, footer: false },
    regions: {},
    baseline: {},
    broken: new Set(),
    dirty: false,
    publishing: false, // while true the Publish button keeps saying "Publishing…"
    sel: null,
    ce: null,
    hover: null,
    device: localStorage.getItem('cms-device') || 'desktop',
    reveal: false,
  };

  // --- layout ---
  const dirtyEl = h('span', { class: 'dirty' });
  const titleEl = h('span', { class: 'title' });
  const deviceBtns = Object.keys(DEVICES).map((d) => h('button', { class: 'sm', 'data-d': d, onclick: () => { st.device = d; writePref('cms-device', d); layoutFrame(); renderInspector(); } }, d));
  const revealBtn = h('button', { class: 'sm', title: 'Show modals, collapsed menus and hidden tabs so they can be edited', onclick: () => { st.reveal = !st.reveal; revealBtn.classList.toggle('active', st.reveal); frameDoc()?.documentElement.classList.toggle('cms-reveal', st.reveal); } }, 'Reveal hidden');
  const saveBtn = h('button', { title: 'Save your changes without putting them live (Ctrl+S)', onclick: () => save() }, 'Save draft');
  const publishBtn = h('button', { class: 'primary', title: 'Put the changes on the live site', onclick: () => publish() }, 'Publish');
  const discardBtn = h('button', { class: 'sm danger', title: 'Throw away all changes that are not live yet', onclick: () => discard() }, 'Discard draft');
  const stateEl = h('span', { class: 'badge', style: { textTransform: 'none' } });
  const undoBtn = h('button', { class: 'sm', title: 'Undo (Ctrl+Z)', 'aria-label': 'Undo', onclick: () => undo() }, '↶ Undo');
  const redoBtn = h('button', { class: 'sm', title: 'Redo (Ctrl+Y)', 'aria-label': 'Redo', onclick: () => redo() }, '↷ Redo');
  // Side panels can be hidden to give the preview more room; the choice is remembered per browser.
  let editorEl;
  const panelBtns = {};
  const handles = {};
  const PANEL_NAMES = { left: 'widgets and sections panel', right: 'settings panel' };
  const setPanel = (side, hidden) => {
    editorEl.classList.toggle(`hide-${side}`, hidden);
    panelBtns[side].classList.toggle('active', !hidden);
    panelBtns[side].setAttribute('aria-pressed', String(!hidden));
    // The handle on the panel's edge points the way the panel will move.
    const label = `${hidden ? 'Show' : 'Hide'} the ${PANEL_NAMES[side]}`;
    handles[side].setAttribute('aria-label', label);
    handles[side].title = label;
    handles[side].setAttribute('aria-expanded', String(!hidden));
    handles[side].replaceChildren(h('span', { 'aria-hidden': 'true' }, (side === 'left') === hidden ? '›' : '‹'),
      hidden ? h('span', { class: 'panel-handle-name', 'aria-hidden': 'true' }, side === 'left' ? 'Widgets' : 'Settings') : '');
    writePref(`cms-hide-${side}`, hidden ? '1' : '');
  };
  for (const [side, label] of [['left', 'Sections'], ['right', 'Inspector']]) {
    const toggle = () => setPanel(side, !editorEl.classList.contains(`hide-${side}`));
    // Phones stack the panels under the page, so there the top bar keeps a button for each.
    panelBtns[side] = h('button', { class: 'sm panel-btn', title: `Show or hide the ${label.toLowerCase()} panel`, onclick: toggle }, label);
    handles[side] = h('button', { class: `panel-handle ${side}`, onclick: toggle });
  }
  const top = h('div', { class: 'ed-top' },
    h('button', { onclick: () => { location.hash = '#/pages'; } }, '← Pages'),
    titleEl, stateEl, dirtyEl, h('div', { class: 'grow' }), panelBtns.left, panelBtns.right, undoBtn, redoBtn,
    h('div', { class: 'row' }, deviceBtns), revealBtn,
    h('button', { class: 'sm', onclick: () => pageSettings() }, 'Page settings'),
    h('button', { class: 'sm', onclick: () => showHistory() }, 'History'),
    h('button', { class: 'sm', title: 'Open the page with your changes, as visitors will see it after Publish', onclick: () => preview() }, 'Preview ↗'),
    h('div', { class: 'ed-actions' }, discardBtn, saveBtn, publishBtn));
  const blocksEl = h('div', { class: 'ed-side' });
  const iframe = h('iframe', { title: 'Page preview' });
  const frameBox = h('div', { style: { position: 'relative', flex: 'none' } }, iframe);
  const canvas = h('div', { class: 'ed-canvas' }, frameBox);
  const insp = h('div', { class: 'ed-side right' });
  editorEl = h('div', { class: 'editor' }, top, h('div', { class: 'ed-body' }, blocksEl, canvas, insp, handles.left, handles.right));
  qs('#app').replaceChildren(editorEl);
  setPanel('left', readPref('cms-hide-left') === '1');
  setPanel('right', readPref('cms-hide-right') === '1');

  const frameDoc = () => iframe.contentDocument;

  function updateTop() {
    titleEl.textContent = `${st.page.title || '(untitled)'} — ${pageUrl(st.page.slug)}`;
    const pending = st.hasDraft || st.hasGlobalsDraft;
    stateEl.textContent = st.live.status === 'draft' ? 'Hidden page' : pending ? 'Draft — not live yet' : 'Live';
    stateEl.className = `badge ${st.live.status === 'draft' || pending ? 'draft' : ''}`;
    dirtyEl.textContent = st.dirty ? '● unsaved changes' : '';
    discardBtn.hidden = !pending;
    if (!st.publishing) setPublishState(publishBtn, pending || st.dirty || st.live.status === 'draft' ? 'pending' : 'live', st.live.status === 'draft' ? 'Publish page' : 'Publish');
    deviceBtns.forEach((b) => b.classList.toggle('active', b.dataset.d === st.device));
    undoBtn.disabled = !hist.canUndo && !st.dirty;
    redoBtn.disabled = !hist.canRedo;
  }
  function markDirty() {
    if (!st.dirty) { st.dirty = true; updateTop(); }
    scheduleCommit();
  }

  // --- undo / redo: every edit ends in a snapshot of the page state; undo puts an earlier one back ---
  const hist = createHistory(100);
  let savedSig = null;
  let commitTimer = null;
  const sigOf = () => {
    const { id: _id, created_at: _c, updated_at: _u, ...page } = st.page;
    return JSON.stringify({ page, header: st.header, footer: st.footer });
  };
  // Typing and slider moves come in bursts, so they are recorded as one step once they pause.
  function scheduleCommit() {
    clearTimeout(commitTimer);
    commitTimer = setTimeout(commitNow, 500);
  }
  function commitNow() {
    clearTimeout(commitTimer);
    // Not while typing (the typing session becomes one step when it ends) or while a section is mid-drag.
    if (st.ce || st.dragging) { scheduleCommit(); return; }
    collect();
    hist.record(sigOf());
    st.dirty = sigOf() !== savedSig;
    updateTop();
  }
  function restore(sig) {
    const { page, header, footer } = JSON.parse(sig);
    st.page = { id: st.page.id, created_at: st.page.created_at, updated_at: st.page.updated_at, ...page };
    st.header = header;
    st.footer = footer;
    st.globalDirty = {
      header: st.page.header_override == null && header !== st.globals.header,
      footer: st.page.footer_override == null && footer !== st.globals.footer,
    };
    st.dirty = sig !== savedSig;
    updateTop();
    renderBlocks();
    renderFrame();
  }
  function undo() {
    stopInlineEdit();
    commitNow();
    const s = hist.undo();
    if (s) restore(s);
  }
  function redo() {
    stopInlineEdit();
    commitNow();
    const s = hist.redo();
    if (s) restore(s);
  }
  // Ctrl+Z / Ctrl+Y (and Ctrl+Shift+Z). Returns true when handled.
  function undoKey(e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return false;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return true; }
    if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); return true; }
    return false;
  }

  leaveGuard = () => (st.dirty ? confirmDialog('You have changes that are not saved yet. Leave without saving them?', 'Leave without saving', true) : true);
  window.onbeforeunload = (e) => { if (st.dirty) { e.preventDefault(); e.returnValue = ''; } };

  // Scale a full-width desktop render down to fit the canvas.
  function layoutFrame() {
    const w = DEVICES[st.device];
    const avail = canvas.clientWidth - 24;
    const hAvail = canvas.clientHeight - 24;
    const scale = Math.min(1, avail / w);
    iframe.style.width = `${w}px`;
    iframe.style.height = `${hAvail / scale}px`;
    iframe.style.transform = `scale(${scale})`;
    iframe.style.transformOrigin = '0 0';
    frameBox.style.width = `${w * scale}px`;
    frameBox.style.height = `${hAvail}px`;
    st.scale = scale;
    uiScale();
    updateTop();
    setTimeout(placeHandle, 250); // after the width transition re-lays out the page
  }

  // The preview is shrunk to fit; editor buttons inside it are scaled back up so they stay readable.
  function uiScale() {
    // Also runs while the preview is still loading, when its document has no root element yet.
    frameDoc()?.documentElement?.style.setProperty('--cms-ui', String(1 / (st.scale || 1)));
  }

  // What "drag to move" on the selection moves: an image in a gallery moves its whole tile. Whole
  // sections (the top level of a section) move with the section grip instead; free layout has its own drag.
  // An element alone in its box (e.g. a card's inner wrapper) climbs to the nearest level that has neighbours.
  function movableFor(el) {
    if (!el?.isConnected || el.closest('.cms-free') || el.closest('[data-cms-ui]') || !regionOf(el) || isFreeEl(el)) return null;
    const top = regionTop(el);
    const hasNeighbours = (n) => [...n.parentElement.children].some((c) => c !== n && !['STYLE', 'SCRIPT', 'TEMPLATE'].includes(c.tagName));
    let item = el.tagName === 'IMG' ? repeatingItem(el, top) || el : el;
    // In the shared header and footer a menu entry moves as a whole: its link together with its dropdown.
    if (!regionOf(el).startsWith('block:')) { const li = el.closest('li'); if (li && top.contains(li)) item = li; }
    // Never climbs out of a column: the heading alone in a column moves, not the column.
    const inColumn = (n) => isColumn(n.parentElement?.getAttribute('class')) && n.parentElement.parentElement?.classList.contains('row');
    while (item && item !== top && !hasNeighbours(item) && !inColumn(item)) item = item.parentElement;
    return item && item !== top ? item : null;
  }

  function placeMove() {
    const doc = frameDoc();
    const mv = doc?.getElementById('cms-move');
    if (!mv) return;
    const item = st.ce ? null : movableFor(st.sel);
    if (!item) { mv.style.display = 'none'; return; }
    const r = item.getBoundingClientRect();
    mv.style.display = 'block';
    // Header and footer items only trade places with their neighbours (see dropTargetAt); say which way.
    mv.textContent = sharedRegion(item) ? (sideBySideOf(item.parentElement) ? '⇆ Drag left or right' : '⇅ Drag up or down') : '⠿ Drag to move';
    // Just above the item, so it never covers the text being clicked (inside only when there is no room above).
    const h = mv.getBoundingClientRect().height || 24;
    const above = r.top + doc.defaultView.scrollY - h - 2;
    mv.style.top = `${above >= 0 ? above : r.top + doc.defaultView.scrollY + 4}px`;
    mv.style.left = `${r.left + doc.defaultView.scrollX}px`;
  }

  function placeHandle() {
    placeMove();
    const doc = frameDoc();
    const hd = doc?.getElementById('cms-resize');
    if (!hd) return;
    const el = st.sel;
    placeSize();
    // Free layout sections keep their own width handle; everything else uses the resize handles.
    const on = el?.isConnected && el.classList.contains('cms-free-item') && el.parentElement?.classList.contains('cms-free')
      && doc.defaultView.getComputedStyle(el).position === 'absolute';
    hd.style.display = on ? 'block' : 'none';
    if (!on) return;
    const r = el.getBoundingClientRect();
    hd.style.left = `${r.right + doc.defaultView.scrollX - 6}px`;
    hd.style.top = `${r.top + doc.defaultView.scrollY}px`;
    hd.style.height = `${r.height}px`;
  }
  new ResizeObserver(layoutFrame).observe(canvas);

  // --- regions: comment markers placed by the server around every editable area ---

  function serializeRegion(key) {
    let n = st.regions[key]?.nextSibling;
    let out = '';
    while (n && !(n.nodeType === 8 && n.data === '/cms')) { out += nodeHtml(n); n = n.nextSibling; }
    return n ? out : null;
  }

  // Find the marker-delimited region an element lives in: climb to the level where markers are siblings.
  function regionOf(el) {
    const parents = new Set(Object.values(st.regions).map((c) => c.parentNode));
    let n = el;
    while (n && !parents.has(n.parentNode)) n = n.parentNode;
    for (let p = n; p; p = p.previousSibling) {
      if (p.nodeType === 8) {
        if (p.data === '/cms') return null;
        if (p.data.startsWith('cms:')) return p.data.slice(4);
      }
    }
    return null;
  }

  function applyRegion(key, html) {
    if (key === 'header' || key === 'footer') {
      st[key] = html;
      if (st.page[`${key}_override`] == null) st.globalDirty[key] = true;
      else st.page[`${key}_override`] = html;
    } else if (key === 'tail' || key === 'after') st.page[key] = html;
    else if (key.startsWith('block:')) {
      const b = st.page.blocks.find((x) => x.id === key.slice(6));
      if (b) b.html = html;
    }
  }

  // Copy edits from the live preview DOM back into state (only regions that actually changed).
  function collect() {
    if (!frameDoc()) return;
    stopInlineEdit();
    for (const key of Object.keys(st.regions)) {
      const cur = serializeRegion(key);
      if (cur == null || cur === st.baseline[key]) continue;
      applyRegion(key, cur);
      st.baseline[key] = cur;
      st.dirty = true;
    }
    updateTop();
  }

  async function renderFrame() {
    const scroll = frameDoc()?.scrollingElement?.scrollTop || 0;
    const html = await api('/render-edit', { method: 'POST', body: { page: st.page, header: st.header, footer: st.footer } });
    st.sel = null;
    st.ce = null;
    renderInspector();
    await new Promise((resolve) => { iframe.onload = resolve; iframe.srcdoc = html; });
    setupFrame();
    const restore = () => { if (frameDoc()?.scrollingElement) frameDoc().scrollingElement.scrollTop = scroll; };
    restore();
    setTimeout(restore, 300);
  }

  function setupFrame() {
    const doc = frameDoc();
    doc.documentElement.classList.toggle('cms-reveal', st.reveal);
    try { setOptMap(JSON.parse(doc.getElementById('cms-optmap')?.textContent || '{}')); } catch { setOptMap({}); }
    st.regions = {};
    st.broken.clear();
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_COMMENT);
    while (walker.nextNode()) {
      const c = walker.currentNode;
      if (c.data.startsWith('cms:')) st.regions[c.data.slice(4)] = c;
    }
    // Older free layout sections get the current CSS; it is saved the next time that section changes.
    doc.querySelectorAll('.cms-free > style').forEach((el) => { if (el.textContent !== FREE_CSS) el.textContent = FREE_CSS; });
    // Lets style-map CSS fade elements hidden on this device instead of hiding them from the editor.
    doc.documentElement.classList.add('cms-editing');
    const reIded = fixDuplicateIds();
    for (const key of Object.keys(st.regions)) {
      st.baseline[key] = serializeRegion(key);
      if (st.baseline[key] == null) st.broken.add(key);
      else if (reIded.has(key)) st.baseline[key] = ''; // so the fixed ids are saved with the next save
    }
    if (st.broken.size) toast(`Some sections contain HTML the browser restructures; edit them with "Code": ${[...st.broken].join(', ')}`, true);

    // Editor-only controls live at body level, outside the cms markers, so they are never saved.
    const addBar = Object.assign(doc.createElement('div'), { id: 'cms-addbar', textContent: '+ Add section here' });
    const handle = Object.assign(doc.createElement('div'), { id: 'cms-resize', title: 'Drag to resize' });
    const grip = Object.assign(doc.createElement('div'), { id: 'cms-grip', textContent: '⠿ Move section', title: 'Drag up or down to move this section' });
    const moveEl = Object.assign(doc.createElement('div'), { id: 'cms-move', textContent: '⠿ Drag to move', title: 'Drag to move this item anywhere on the page' });
    const dropLine = Object.assign(doc.createElement('div'), { id: 'cms-dropline' });
    const dropBox = Object.assign(doc.createElement('div'), { id: 'cms-dropbox' });
    // Resize handles on the selection: right edge (width), bottom edge (height), corner (both).
    const sizeHandles = [['e', 'Drag to change the width'], ['s', 'Drag to change the height'], ['se', 'Drag to change width and height']].map(([dir, title]) => {
      const n = Object.assign(doc.createElement('div'), { className: `cms-size-h cms-size-${dir}`, title });
      n.dataset.dir = dir;
      return n;
    });
    const sizeTip = Object.assign(doc.createElement('div'), { id: 'cms-size-tip' });
    for (const ui of [addBar, handle, grip, moveEl, dropLine, dropBox, ...sizeHandles, sizeTip]) { ui.setAttribute('data-cms-ui', ''); doc.body.append(ui); }
    uiScale();
    let addAt = -1;
    let gripKey = null;
    const isUi = (t) => t.nodeType === 1 && t.closest('[data-cms-ui]');
    const win = doc.defaultView;

    // The visible elements of a section (its top-level nodes between the markers) and their box in page coordinates.
    function blockBox(key) {
      const els = [];
      let top = Infinity;
      let bottom = -Infinity;
      let left = Infinity;
      let right = -Infinity;
      for (let n = st.regions[key]?.nextSibling; n && !(n.nodeType === 8 && n.data === '/cms'); n = n.nextSibling) {
        if (n.nodeType !== 1 || ['STYLE', 'SCRIPT', 'LINK'].includes(n.tagName)) continue;
        const r = n.getBoundingClientRect();
        if (!r.height) continue;
        els.push(n);
        top = Math.min(top, r.top + win.scrollY);
        bottom = Math.max(bottom, r.bottom + win.scrollY);
        left = Math.min(left, r.left + win.scrollX);
        right = Math.max(right, r.right + win.scrollX);
      }
      return els.length ? { key, els, top, bottom, left, right } : null;
    }

    function showAddBar(target) {
      const key = regionOf(target);
      const idx = key?.startsWith('block:') ? st.page.blocks.findIndex((b) => `block:${b.id}` === key) : -1;
      const box = idx === -1 ? null : blockBox(key);
      if (!box) { addBar.style.display = 'none'; grip.style.display = 'none'; gripKey = null; return; }
      addAt = idx + 1;
      addBar.style.top = `${box.bottom}px`;
      addBar.style.display = 'block';
      gripKey = key;
      // Top-right corner, where it rarely covers the text people click on.
      grip.style.display = 'block';
      grip.style.top = `${Math.max(box.top, win.scrollY) + 8}px`;
      grip.style.left = `${Math.max(box.left, Math.min(box.right, doc.documentElement.clientWidth) - grip.offsetWidth / (st.scale || 1) - 8)}px`;
    }

    doc.addEventListener('mouseover', (e) => {
      if (isUi(e.target) || st.dragging) return;
      st.hover?.removeAttribute('data-cms-hover');
      st.hover = e.target.nodeType === 1 && e.target !== doc.body && e.target !== doc.documentElement ? e.target : null;
      st.hover?.setAttribute('data-cms-hover', '');
      if (st.hover) showAddBar(st.hover);
    });
    doc.addEventListener('mouseleave', () => {
      if (st.dragging) return;
      st.hover?.removeAttribute('data-cms-hover');
      st.hover = null;
      addBar.style.display = 'none';
      grip.style.display = 'none';
    });

    // Section drag: the grabbed section follows the pointer and the sections it passes slide out of its way.
    // Elements are only marked with data-cms-drag / data-cms-shift (styled by frame.css, stripped by
    // cleanNode); their own style attributes are never touched, so nothing from the drag can be saved.
    let sd = null;
    const root = doc.documentElement;
    function restoreTemp() {
      doc.querySelectorAll('[data-cms-drag], [data-cms-shift]').forEach((el) => { el.removeAttribute('data-cms-drag'); el.removeAttribute('data-cms-shift'); });
      root.style.removeProperty('--cms-dy');
      root.style.removeProperty('--cms-gap');
    }
    function sectionMove(clientY) {
      const dy = clientY + win.scrollY - sd.startY;
      root.style.setProperty('--cms-dy', `${dy}px`);
      // The leading edge decides, so a tall section only has to cross half of the one it passes.
      sd.slot = dropSlot(sd.mids, dy < 0 ? sd.me.top + dy : sd.me.bottom + dy);
      const shifts = dragShifts(sd.above, sd.slot, 1);
      sd.others.forEach((o, j) => o.els.forEach((el) => {
        if (shifts[j]) el.setAttribute('data-cms-shift', shifts[j] > 0 ? 'down' : 'up'); else el.removeAttribute('data-cms-shift');
      }));
    }
    function startSectionDrag(e) {
      const boxes = st.page.blocks.map((b) => blockBox(`block:${b.id}`)).filter(Boolean);
      const k = boxes.findIndex((b) => b.key === gripKey);
      if (k === -1) return;
      stopInlineEdit();
      commitNow();
      st.dragging = true;
      const me = boxes[k];
      const others = boxes.filter((_b, j) => j !== k);
      sd = {
        me, others, startY: e.clientY + win.scrollY, lastY: e.clientY, slot: k, height: me.bottom - me.top,
        mids: others.map((o) => (o.top + o.bottom) / 2), above: others.map((_o, j) => j < k), start: k,
      };
      root.style.setProperty('--cms-gap', `${sd.height}px`);
      for (const el of me.els) el.setAttribute('data-cms-drag', '');
      addBar.style.display = 'none';
      grip.textContent = '⠿ Moving…';
      // Keep scrolling while the pointer rests near the top or bottom edge of the preview.
      const tick = () => {
        if (!sd) return;
        const edge = 70;
        const step = sd.lastY < edge ? -14 : sd.lastY > win.innerHeight - edge ? 14 : 0;
        if (step) { win.scrollBy(0, step); sectionMove(sd.lastY); }
        sd.raf = win.requestAnimationFrame(tick);
      };
      sd.raf = win.requestAnimationFrame(tick);
    }
    function endSectionDrag(commit) {
      win.cancelAnimationFrame(sd.raf);
      const { slot, start, others, me } = sd;
      sd = null;
      restoreTemp();
      st.dragging = false;
      grip.textContent = '⠿ Move section';
      grip.style.display = 'none';
      if (!commit || slot === start) return;
      const id = me.key.slice(6);
      moveBlock(id, slot < others.length ? others[slot].key.slice(6) : null);
    }

    // Item drag ("Drag to move").
    let md = null;
    // The item stays put (faded) while a blue line shows where it will land: anywhere in any section,
    // including other columns and free layouts.
    function itemMove(x, y, shift) {
      // Over another column of the same row, an item that fills its own column swaps the two columns.
      // Shift turns this off, to drop the item inside the other column instead.
      const other = md.col && !shift && shownKids(md.col.parentElement).find((c) => { const r = c.getBoundingClientRect(); return c !== md.col && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; });
      md.target = other ? { swap: other, rect: other.getBoundingClientRect(), inside: true } : dropTargetAt(x, y, md.item);
      showDrop(md.target);
      const edge = 40;
      if (y < edge) win.scrollBy(0, -16); else if (y > win.innerHeight - edge) win.scrollBy(0, 16);
    }
    function endItemDrag(keep) {
      const md0 = md;
      const { item, target } = md;
      md = null;
      st.dragging = false;
      item.removeAttribute('data-cms-moving');
      showDrop(null);
      const same = !target || (!target.free && !target.swap && (target.before === item || target.before === item.nextSibling) && target.parent === item.parentElement);
      // Recorded at once (not after the usual pause) so Undo is ready the moment the item lands.
      if (keep && target?.swap) { swapNodes(md0.col, target.swap); markDirty(); commitNow(); select(item); } else if (keep && !same) { placeAt(target, item); markDirty(); commitNow(); select(item); } else placeHandle();
    }

    // Free layout: drag items to move them, drag the handle to resize. Positions are % of the section.
    let drag = null;
    doc.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if (st.repos && (e.target === st.repos.el || st.repos.el.contains(e.target))) {
        e.preventDefault();
        try { e.target.setPointerCapture(e.pointerId); } catch { /* optional */ }
        startReframeDrag(e);
        return;
      }
      if (e.target.classList?.contains('cms-size-h')) {
        e.preventDefault();
        try { e.target.setPointerCapture(e.pointerId); } catch { /* optional */ }
        startResize(e, e.target.dataset.dir);
        return;
      }
      if (e.target === moveEl) {
        e.preventDefault();
        const item = movableFor(st.sel);
        if (!item) return;
        try { moveEl.setPointerCapture(e.pointerId); } catch { /* optional */ }
        stopInlineEdit();
        commitNow();
        st.dragging = true;
        md = { item, target: null, col: swapColumn(item, { isRow: (n) => n.classList.contains('row') || sideBySideOf(n), shown: shownKids, stop: (n) => n === doc.body || n.hasAttribute('data-cms-widget') || n.classList.contains('cms-free') || !regionOf(n)?.startsWith('block:') }) };
        item.setAttribute('data-cms-moving', '');
        return;
      }
      if (e.target === grip) {
        e.preventDefault();
        try { grip.setPointerCapture(e.pointerId); } catch { /* capture is a nicety; the drag works without it */ }
        startSectionDrag(e);
        return;
      }
      const onHandle = e.target === handle;
      // A single item placed freely in a normal section: moves and resizes through its style map.
      const placed = onHandle ? (isFreeEl(st.sel) ? st.sel : null) : [...doc.elementsFromPoint(e.clientX, e.clientY)].find((n) => n.hasAttribute?.('data-cms') && isFreeEl(n));
      if (placed && !(st.ce && st.ce.contains(e.target))) {
        e.target.setPointerCapture?.(e.pointerId);
        const box = placed.offsetParent || placed.parentElement;
        drag = { item: placed, placed: true, onHandle, x0: e.clientX, y0: e.clientY, moved: false, box: box.getBoundingClientRect(), start: placeOf(placed, box), r: placed.getBoundingClientRect() };
        return;
      }
      const item = onHandle ? st.sel : e.target.closest?.('.cms-free > .cms-free-item');
      if (!item || (st.ce && st.ce.contains(e.target)) || doc.defaultView.getComputedStyle(item).position !== 'absolute') return;
      e.target.setPointerCapture(e.pointerId);
      drag = { item, onHandle, x0: e.clientX, y0: e.clientY, moved: false, box: item.parentElement.getBoundingClientRect(), r: item.getBoundingClientRect() };
    }, true);
    doc.addEventListener('pointermove', (e) => {
      if (st.repos?.drag) { e.preventDefault(); reframeMove(e); return; }
      if (rs) { e.preventDefault(); resizeMove(e); return; }
      if (sd) { e.preventDefault(); sd.lastY = e.clientY; sectionMove(e.clientY); return; }
      if (md) { e.preventDefault(); itemMove(e.clientX, e.clientY, e.shiftKey); return; }
      if (!drag) return;
      const dx = e.clientX - drag.x0;
      const dy = e.clientY - drag.y0;
      if (!drag.moved && Math.hypot(dx, dy) < 3) return;
      e.preventDefault();
      const { item, box, r } = drag;
      if (!drag.moved) { drag.moved = true; stopInlineEdit(); select(item); }
      if (drag.placed) {
        const { start } = drag;
        if (drag.onHandle) {
          const inPx = String(effectiveStyle(entryOf(item), bpFor(st.device), 'width')?.value || '').endsWith('px');
          setStyle(item, 'width', inPx ? `${Math.max(8, Math.round(start.pw + dx))}px` : `${clampPct(start.w + (dx / box.width) * 100, 2, 100)}%`);
          // Pictures scale both ways, so their shape (e.g. a circle) stays the same.
          if (inPx && keepsPixels(item) && start.pw) setStyle(item, 'height', `${Math.max(8, Math.round((start.pw + dx) * (start.ph / start.pw)))}px`);
        }
        else {
          const s = snapTo(drag, dx, dy, e.altKey);
          // Two decimals (not clampPct's one), so a snapped item is centred to the pixel on wide sections.
          setStyle(item, 'left', `${+Math.min(100, Math.max(-50, start.x + ((dx + s.dx) / box.width) * 100)).toFixed(2)}%`);
          setStyle(item, 'top', `${Math.round(start.y + dy + s.dy)}px`);
        }
        placeHandle();
        return;
      }
      const v = BP[bpFor(st.device)];
      if (drag.onHandle) item.style.setProperty(v.w, `${clampPct(((r.width + dx) / box.width) * 100, 5, 100)}%`);
      else {
        const s = snapTo(drag, dx, dy, e.altKey);
        item.style.setProperty(v.x, `${clampPct(((r.left - box.left + dx + s.dx) / box.width) * 100, 0, 95)}%`);
        item.style.setProperty(v.y, `${clampPct(((r.top - box.top + dy + s.dy) / box.height) * 100, 0, 95)}%`);
      }
      placeHandle();
    });
    doc.addEventListener('pointerup', (e) => {
      if (st.repos?.drag) { st.repos.drag = null; markDirty(); renderInspector(); return; }
      if (rs) { endResize(); return; }
      if (sd) { sectionMove(e.clientY); endSectionDrag(true); return; }
      if (md) { itemMove(e.clientX, e.clientY, e.shiftKey); endItemDrag(true); return; }
      if (!drag) return;
      showGuides([]);
      if (drag.moved && drag.placed) { renderInspector(); drag = null; return; }
      if (drag.moved) {
        if (bpFor(st.device) === 'd') sortFree(drag.item.parentElement);
        markDirty();
        renderInspector();
      }
      drag = null;
    });

    doc.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.target === addBar) { addBlock(addAt); return; }
      if (isUi(e.target)) return;
      if (st.ce && st.ce.contains(e.target)) return;
      stopInlineEdit();
      if (e.target === doc.body || e.target === doc.documentElement) return;
      select(e.target);
    }, true);
    doc.addEventListener('dblclick', (e) => { e.preventDefault(); if (!isUi(e.target)) startInlineEdit(e.target); }, true);
    doc.addEventListener('submit', (e) => e.preventDefault(), true);
    doc.addEventListener('input', () => { markDirty(); placeHandle(); });
    doc.addEventListener('pointercancel', () => { if (sd) endSectionDrag(false); if (md) endItemDrag(false); showGuides([]); });
    doc.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { if (sd) endSectionDrag(false); if (md) endItemDrag(false); stopInlineEdit(); }
      if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); save(); }
      // While typing, Ctrl+Z is the browser's own letter-by-letter undo; the typing session is one step afterwards.
      else if (!st.ce && !sd && !md) undoKey(e);
    });
  }

  // Alignment guides while dragging an item: its edges and centre snap to the section's centre and edges, to the
  // page's content column and to other placed items, and a line shows each match (red: the section's centre).
  // Holding Alt moves it freely.
  function snapTo(d, dx, dy, free) {
    const doc = frameDoc();
    const rect = { left: d.r.left + dx, top: d.r.top + dy, width: d.r.width, height: d.r.height };
    if (free) { showGuides([]); return { dx: 0, dy: 0 }; }
    const sec = d.item.offsetParent || d.item.parentElement;
    const others = [...sec.querySelectorAll('[data-cms], .cms-free-item')]
      .filter((n) => n !== d.item && !d.item.contains(n) && !n.contains(d.item) && doc.defaultView.getComputedStyle(n).position === 'absolute')
      .map((n) => n.getBoundingClientRect()).filter((b) => b.width && b.height);
    // The theme's content column (.container): lining text up with the rest of the page.
    const col = [...sec.querySelectorAll('.container')].find((c) => !c.contains(d.item) && c.getBoundingClientRect().width);
    if (col) {
      const b = col.getBoundingClientRect();
      const cs = doc.defaultView.getComputedStyle(col);
      const l = b.left + parseFloat(cs.paddingLeft);
      others.push({ left: l, top: b.top, width: b.right - parseFloat(cs.paddingRight) - l, height: b.height });
    }
    const s = snapGuides(rect, d.box, others, 6 / (st.scale || 1));
    showGuides(s.lines);
    return s;
  }

  function showGuides(lines) {
    const doc = frameDoc();
    if (!doc?.body) return;
    doc.querySelectorAll('.cms-guide').forEach((n) => n.remove());
    for (const l of lines) {
      const n = doc.createElement('div');
      n.className = `cms-guide${l.centre ? ' cms-guide-centre' : ''}`;
      n.setAttribute('data-cms-ui', '');
      Object.assign(n.style, l.axis === 'x'
        ? { left: `${l.at}px`, top: `${l.from}px`, height: `${l.to - l.from}px` }
        : { top: `${l.at}px`, left: `${l.from}px`, width: `${l.to - l.from}px` });
      n.dataset.axis = l.axis;
      if (l.centre) n.dataset.label = l.axis === 'x' ? 'Centre' : 'Middle';
      doc.body.append(n);
    }
  }

  // DOM order follows reading order so phones (which stack items) read top to bottom, left to right.
  function sortFree(section) {
    const items = [...section.children].filter((c) => c.classList.contains('cms-free-item'))
      .map((el) => ({ el, x: parseFloat(el.style.getPropertyValue('--x')) || 0, y: parseFloat(el.style.getPropertyValue('--y')) || 0 }));
    for (const { el } of readingOrder(items)) section.append(el);
  }

  // --- selection + inline text editing ---

  function select(el) {
    if (el?.closest?.('[data-cms-ui]')) return; // the editor's own badges and handles are never page content
    if (st.repos && st.repos.el !== el) stopReframe();
    st.sel?.removeAttribute('data-cms-sel');
    st.sel = el;
    el?.setAttribute('data-cms-sel', '');
    renderInspector();
  }

  function startInlineEdit(el) {
    if (!el || el.nodeType !== 1 || ['IMG', 'VIDEO', 'IFRAME', 'SOURCE', 'svg'].includes(el.tagName) || el.closest('[data-cms-ui]')) return;
    stopInlineEdit();
    select(el);
    st.ce = el;
    el.setAttribute('contenteditable', 'true');
    el.setAttribute('data-cms-ce', '');
    el.focus();
    renderInspector();
  }

  function stopInlineEdit() {
    if (!st.ce) return;
    st.ce.removeAttribute('contenteditable');
    st.ce.removeAttribute('data-cms-ce');
    st.ce = null;
    renderInspector();
    scheduleCommit();
  }

  function exec(cmd, arg) {
    frameDoc().execCommand(cmd, false, arg);
    markDirty();
  }

  // --- per-element styles: a style map per region, kept on a <style data-cms-styles> inside it ---

  function regionNodes(key) {
    const out = [];
    for (let n = st.regions[key]?.nextSibling; n && !(n.nodeType === 8 && n.data === '/cms'); n = n.nextSibling) out.push(n);
    return out;
  }
  const styleElOf = (key) => regionNodes(key).find((n) => n.nodeType === 1 && n.tagName === 'STYLE' && n.hasAttribute('data-cms-styles'));
  const readMap = (key) => parseStyleMap(styleElOf(key)?.getAttribute('data-map'));

  // Writes the map and its CSS, dropping entries for elements no longer in the region (unless prune is
  // false: a copy being prepared is not in the page yet).
  function writeMap(key, map, prune = true) {
    const present = new Set();
    for (const n of regionNodes(key)) {
      if (n.nodeType !== 1) continue;
      for (const e of [n, ...n.querySelectorAll('[data-cms]')]) if (e.hasAttribute('data-cms')) present.add(e.getAttribute('data-cms'));
    }
    const kept = prune ? Object.fromEntries(Object.entries(map).filter(([id]) => present.has(id))) : map;
    let styleEl = styleElOf(key);
    if (!Object.keys(kept).length) { styleEl?.remove(); return; }
    if (!styleEl) {
      styleEl = frameDoc().createElement('style');
      styleEl.setAttribute('data-cms-styles', '');
      st.regions[key].after(styleEl);
    }
    styleEl.setAttribute('data-map', JSON.stringify(kept));
    styleEl.textContent = cssFromMap(kept);
  }

  function cmsIdOf(el) {
    if (!el.hasAttribute('data-cms')) el.setAttribute('data-cms', newId().slice(0, 8));
    return el.getAttribute('data-cms');
  }

  function setStyle(el, prop, value, bp = bpFor(st.device)) {
    const key = regionOf(el);
    if (!key) return toast('This part of the page cannot be styled here.', true);
    writeMap(key, withStyle(readMap(key), cmsIdOf(el), bp, prop, value));
    placeHandle();
    markDirty();
  }

  function setHidden(el, bp, hidden) {
    const key = regionOf(el);
    if (!key) return;
    writeMap(key, withHidden(readMap(key), cmsIdOf(el), bp, hidden));
    markDirty();
  }

  // Copies get their own ids (and a copy of the original's styles), so restyling one leaves the other alone.
  function reIdCopy(copy, key) {
    if (!key) return;
    const map = readMap(key);
    let changed = false;
    for (const e of [copy, ...copy.querySelectorAll('[data-cms]')]) {
      const old = e.getAttribute('data-cms');
      if (!old) continue;
      const id = newId().slice(0, 8);
      e.setAttribute('data-cms', id);
      if (map[old]) { map[id] = structuredClone(map[old]); changed = true; }
    }
    if (changed) writeMap(key, map, false);
  }

  // A section copied within a page brings the same ids twice; give the later copies new ones.
  function fixDuplicateIds() {
    const seen = new Set();
    const touched = new Set();
    for (const e of frameDoc().querySelectorAll('[data-cms]')) {
      const id = e.getAttribute('data-cms');
      if (!seen.has(id)) { seen.add(id); continue; }
      const key = regionOf(e);
      if (!key) continue;
      const map = readMap(key);
      const fresh = newId().slice(0, 8);
      e.setAttribute('data-cms', fresh);
      if (map[id]) { map[fresh] = map[id]; delete map[id]; }
      writeMap(key, map);
      touched.add(key);
    }
    return touched;
  }

  // --- drop targets: where a dragged widget or item lands (shared by the widget panel and "Drag to move") ---

  // Inline pieces of text are never targets; the drop climbs to the block around them.
  const INLINE = new Set(['SPAN', 'A', 'STRONG', 'EM', 'B', 'I', 'U', 'SMALL', 'SUP', 'SUB', 'BR', 'FONT', 'MARK', 'CODE', 'ABBR', 'TIME', 'LABEL', 'svg', 'path', 'use', 'g', 'circle', 'rect']);
  const HOLDS_NOT = new Set([...NO_CHILDREN, ...TEXT_TAGS, 'UL', 'OL', 'TABLE', 'TBODY', 'THEAD', 'TR', 'SELECT', 'TEXTAREA']);
  const SKIP = new Set(['STYLE', 'SCRIPT', 'TEMPLATE', 'LINK']);
  // A widget's own root is never a box to drop into (its parts are wired together); its content areas still are.
  // Nor are forms, video/map frames (.ratio) or icons, even ones from before widgets were marked.
  const canHold = (n) => !HOLDS_NOT.has(n.tagName) && n.tagName !== 'FORM' && !n.matches('.ratio, .cms-icon, .cms-doc') && !n.hasAttribute('data-cms-widget') && ![...n.childNodes].some((c) => c.nodeType === 3 && c.data.trim());
  function sideBySideOf(parent) {
    const cs = frameDoc().defaultView.getComputedStyle(parent);
    return (cs.display.includes('flex') && !cs.flexDirection.startsWith('column'))
      || (cs.display.includes('grid') && cs.gridTemplateColumns.trim().split(/\s+/).length > 1);
  }
  // An element's visible children, leaving out the editor's own handles and scripts/styles.
  const shownKids = (n) => [...(n?.children || [])].filter((c) => !SKIP.has(c.tagName) && !c.hasAttribute('data-cms-ui') && c.getBoundingClientRect().height);
  // Two elements trade places (used to swap columns).
  function swapNodes(a, b) {
    const mark = a.ownerDocument.createComment('');
    a.replaceWith(mark);
    b.replaceWith(a);
    mark.replaceWith(b);
  }
  // Widgets that hold content of their own (a popup, tab panels, accordion panels, flip sides, cards) take new widgets
  // inside. All other widgets are lists of their own items (steps, logos, slides, rows…): a new widget goes after them.
  const CONTENT_WIDGETS = new Set(['popup', 'tabs', 'accordion', 'flip', 'cards']);
  function outsideListWidget(el) {
    // Also document cards, search boxes and video/map frames made before they were marked as widgets.
    const root = el?.closest?.('[data-cms-widget], .cms-doc, .cms-search, .ratio');
    return root && !CONTENT_WIDGETS.has(root.dataset.cmsWidget) ? root : el;
  }
  // Before or after one element, in its parent.
  function relativeTo(n, x, y) {
    const side = sideBySideOf(n.parentElement);
    const rect = n.getBoundingClientRect();
    const before = dropBefore(rect, x, y, side);
    return { parent: n.parentElement, before: before ? n : n.nextSibling, rect, side, edge: before ? 'start' : 'end' };
  }

  // The shared header and footer (theirs is the theme's markup, which the menu scripts and the Menu screen read).
  const sharedRegion = (el) => { const r = regionOf(el); return r === 'header' || r === 'footer'; };

  /** Where a drop at (x, y) in the preview goes, or null. moving = the element being moved, if any. */
  function dropTargetAt(x, y, moving) {
    const doc = frameDoc();
    // A header or footer item only trades places with its neighbours (main menu items left or right, links in a
    // dropdown up or down), so the menu keeps the shape its dropdowns depend on.
    if (moving && sharedRegion(moving)) {
      const sibs = shownKids(moving.parentElement).filter((c) => c !== moving);
      if (!sibs.length) return null;
      const dist = (c) => { const r = c.getBoundingClientRect(); return Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)); };
      return relativeTo(sibs.reduce((a, b) => (dist(b) < dist(a) ? b : a)), x, y);
    }
    for (let n of doc.elementsFromPoint(x, y)) {
      if (n.closest('[data-cms-ui]') || (moving && (n === moving || moving.contains(n)))) continue;
      while (n.parentElement && INLINE.has(n.tagName)) n = n.parentElement;
      n = outsideListWidget(n);
      if (n === doc.body || n === doc.documentElement || (moving && moving.contains(n))) continue;
      if (!regionOf(n)?.startsWith('block:')) continue;
      const free = n.closest('.cms-free');
      if (free) return { free, x, y, rect: free.getBoundingClientRect() };
      let box = n;
      // Between columns: drop into the column under the pointer (or the nearest one).
      if (n.classList.contains('row')) {
        const cols = [...n.children].filter((c) => isColumn(c.getAttribute('class')));
        if (cols.length) box = cols.find((c) => { const r = c.getBoundingClientRect(); return x >= r.left && x <= r.right; }) || cols[cols.length - 1];
      }
      if (!canHold(box)) return relativeTo(box, x, y);
      const kids = [...box.children].filter((c) => !SKIP.has(c.tagName) && c !== moving && !c.hasAttribute('data-cms-ui') && c.getBoundingClientRect().height);
      if (!kids.length) return { parent: box, before: null, rect: box.getBoundingClientRect(), inside: true };
      // Inside a box with content: next to the child nearest the pointer.
      const dist = (c) => { const r = c.getBoundingClientRect(); return Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)); };
      return relativeTo(kids.reduce((a, b) => (dist(b) < dist(a) ? b : a)), x, y);
    }
    return null;
  }

  // Blue line (or box, for an empty container or a free layout) showing where a drop lands.
  function showDrop(t) {
    const doc = frameDoc();
    const line = doc?.getElementById('cms-dropline');
    const box = doc?.getElementById('cms-dropbox');
    if (!line || !box) return;
    line.style.display = 'none';
    box.style.display = 'none';
    if (!t) return;
    const sx = doc.defaultView.scrollX;
    const sy = doc.defaultView.scrollY;
    const r = t.rect;
    box.toggleAttribute('data-swap', !!t.swap);
    if (t.free || t.inside) {
      Object.assign(box.style, { display: 'block', left: `${r.left + sx}px`, top: `${r.top + sy}px`, width: `${r.width}px`, height: `${r.height}px` });
      return;
    }
    const at = t.edge === 'start' ? 0 : 1;
    Object.assign(line.style, t.side
      ? { display: 'block', left: `${r.left + sx + r.width * at - 2}px`, top: `${r.top + sy}px`, width: '4px', height: `${r.height}px` }
      : { display: 'block', left: `${r.left + sx}px`, top: `${r.top + sy + r.height * at - 2}px`, width: `${r.width}px`, height: '4px' });
  }

  // Moves the style-map entries of node (and everything in it) when it lands in another region.
  function carryStyles(node, from, to) {
    if (!from || !to || from === to) return;
    const ids = [node, ...node.querySelectorAll('[data-cms]')].map((e) => e.getAttribute?.('data-cms')).filter(Boolean);
    const src = readMap(from);
    const dst = readMap(to);
    let moved = false;
    for (const id of ids) if (src[id]) { dst[id] = src[id]; delete src[id]; moved = true; }
    if (moved) { writeMap(to, dst); writeMap(from, src); }
  }

  /** Puts node at drop target t (a new widget, or an element being moved). */
  function placeAt(t, node) {
    const from = node.isConnected ? regionOf(node) : null;
    if (t.free) {
      const r = t.rect;
      node.classList.add('cms-free-item');
      const x = clampPct(((t.x - r.left) / r.width) * 100, 0, 90);
      const y = clampPct(((t.y - r.top) / r.height) * 100, 0, 90);
      const v = BP[bpFor(st.device)];
      node.style.setProperty(v.x, `${x}%`);
      node.style.setProperty(v.y, `${y}%`);
      if (!node.style.getPropertyValue(v.w)) node.style.setProperty(v.w, node.tagName === 'IMG' ? '30%' : '40%');
      t.free.append(node);
    } else {
      // Leaving a free layout: back to normal flow.
      if (node.classList.contains('cms-free-item')) {
        node.classList.remove('cms-free-item');
        for (const p of ['--x', '--y', '--w', '--tx', '--ty', '--tw', '--mx', '--my', '--mw', '--ih']) node.style.removeProperty(p);
        if (!node.getAttribute('style')) node.removeAttribute('style');
      }
      t.parent.insertBefore(node, t.before);
    }
    carryStyles(node, from, regionOf(node));
  }

  // --- widgets ---

  // Asks for whatever the widget needs (an image, a video, code…). Returns the answer, or null if cancelled.
  async function askFor(w) {
    if (w.ask === 'image') return pickMedia('image');
    if (w.ask === 'icon') return pickIcon();
    if (w.ask === 'images') {
      const picked = await pickMedia('image', { multiple: true });
      return picked?.length ? picked.map((m) => ({ url: m.url, alt: m.alt || '' })) : null;
    }
    if (w.ask === 'columns') return chooseColumns();
    if (w.ask === 'html') {
      const code = await openCodeModal('Custom HTML', '<div>\n  \n</div>', 'Any HTML. Scripts only run on the live page, not in this editor.');
      return code?.trim() ? code : null;
    }
    if (w.ask === 'embed') {
      const v = (await promptDialog('Paste a link or embed code (Google Map, form, chart…). For Google Maps use Share → Embed a map → Copy HTML.', ''))?.trim();
      if (!v) return null;
      if (v.startsWith('<')) return { code: v };
      try { const u = new URL(v); if (!/^https?:$/.test(u.protocol)) throw new Error(); return { url: u.href }; } catch { toast('That is not a web link or embed code', true); return null; }
    }
    if (w.ask === 'video') return chooseVideo();
    if (w.ask === 'file') return pickMedia('');
    if (w.ask === 'form') return chooseForm();
    return true;
  }

  // Pick one of the forms from the Forms page; returns { id, html } (the form as the editor shows it).
  async function chooseForm() {
    const forms = await attempt(() => api('/forms'));
    if (!forms) return null;
    return new Promise((resolve) => {
      let picked = null;
      const m = modal({
        title: 'Choose a form',
        body: h('div', { class: 'stack' },
          forms.length ? h('div', { class: 'stack' }, forms.map((f) => h('button', { class: 'form-pick', onclick: async () => {
            picked = await attempt(() => api(`/forms/${f.id}/render`));
            m.close();
          } }, h('strong', null, f.name), h('span', { class: 'muted small' }, ` ${f.fields.length} fields`)))) : h('p', { class: 'muted' }, 'There are no forms yet.'),
          h('p', { class: 'small' }, h('a', { href: '/admin#/forms', target: '_blank' }, 'Create or change forms on the Forms page ↗'), h('span', { class: 'muted' }, ', then choose it here.'))),
        actions: [{ label: 'Cancel' }],
        onClose: () => resolve(picked),
      });
    });
  }

  function chooseColumns() {
    return new Promise((resolve) => {
      let done = false;
      const m = modal({
        title: 'Columns',
        body: h('div', { class: 'stack' },
          h('p', { class: 'muted' }, 'Pick a layout. Phones show the columns one under another; you can change that per device later.'),
          h('div', { class: 'col-presets' }, Object.entries(COLUMN_PRESETS).map(([name, spans]) => h('button', { class: 'col-preset', 'aria-label': `${spans.length} columns, ${name}`, onclick: () => { done = true; m.close(); resolve(spans); } },
            h('span', { class: 'col-preset-bars', 'aria-hidden': 'true' }, spans.map((n) => h('span', { style: { flexGrow: String(n) } }))),
            h('span', { class: 'small' }, name))))),
        onClose: () => { if (!done) resolve(null); },
      });
    });
  }

  function chooseVideo() {
    return new Promise((resolve) => {
      let done = false;
      const url = h('input', { placeholder: 'https://www.youtube.com/watch?v=…', 'aria-label': 'YouTube or Vimeo link' });
      const finish = (v) => { done = true; m.close(); resolve(v); };
      const m = modal({
        title: 'Video',
        body: h('div', { class: 'stack' },
          h('button', { onclick: async () => { const v = await pickMedia('video'); if (v) finish({ file: v.url }); } }, 'Choose or upload a video file…'),
          h('div', { class: 'muted small' }, 'or paste a YouTube or Vimeo link:'),
          url),
        actions: [{ label: 'Cancel' }, { label: 'Add video', primary: true, onClick: () => {
          const v = url.value.trim();
          if (!/^https?:\/\//.test(v)) { toast('Paste a full link starting with https://', true); return false; }
          finish({ embed: videoEmbed(v) });
        } }],
        onClose: () => { if (!done) resolve(null); },
      });
    });
  }

  // Default spot when a widget is clicked rather than dragged: next to (or inside) the selection,
  // else at the end of the last section.
  function defaultTarget() {
    const el = outsideListWidget(st.sel);
    if (el?.isConnected && regionOf(el)?.startsWith('block:')) {
      const free = el.closest('.cms-free');
      if (free) { const r = free.getBoundingClientRect(); return { free, x: r.left + r.width * 0.1, y: r.top + r.height * 0.1, rect: r }; }
      if (canHold(el) && !el.classList.contains('row')) return { parent: el, before: null };
      return { parent: el.parentElement, before: el.nextSibling };
    }
    const last = [...st.page.blocks].reverse().find((b) => b.type === 'section');
    const top = last && firstElementOf(`block:${last.id}`);
    return top && canHold(top) ? { parent: top, before: null } : null;
  }

  async function addWidget(w, target) {
    const answer = await askFor(w);
    if (answer == null) return;
    if (w.block) {
      const i = target?.parent ? st.page.blocks.findIndex((b) => `block:${b.id}` === regionOf(target.parent)) : selectedBlockIndex();
      const at = i === -1 ? st.page.blocks.length : i + 1;
      blockOp((bl) => bl.splice(at, 0, { id: newId(), label: 'New section', type: 'section', html: w.html(answer) }));
      return;
    }
    const t = target || defaultTarget();
    if (!t) return toast('Add a section first, then put widgets in it', true);
    const tpl = frameDoc().createElement('template');
    tpl.innerHTML = w.html(answer).trim();
    const node = tpl.content.firstElementChild;
    if (!node) return;
    if (t.free ? !t.free.isConnected : !t.parent?.isConnected) return toast('That spot is no longer on the page', true);
    commitNow();
    placeAt(t, node);
    syncWidget(node);
    markDirty();
    if (w.type) startInlineEdit(node); else select(node);
    if (w.type) {
      const range = frameDoc().createRange();
      range.selectNodeContents(node);
      frameDoc().getSelection().removeAllRanges();
      frameDoc().getSelection().addRange(range);
    }
    node.scrollIntoView({ block: 'nearest' });
  }

  // Dragging a widget tile from the left panel onto the preview. A click without movement adds it to the default spot.
  function tileDrag(e, w) {
    if (e.button !== 0) return;
    const x0 = e.clientX;
    const y0 = e.clientY;
    let dragging = false;
    let target = null;
    let ghost = null;
    const toFrame = (cx, cy) => {
      const r = iframe.getBoundingClientRect();
      if (cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) return null;
      return { x: (cx - r.left) / st.scale, y: (cy - r.top) / st.scale, r };
    };
    // From the press on, the preview ignores the pointer, so this page keeps getting every move and the
    // release even when the pointer jumps straight onto the preview.
    iframe.style.pointerEvents = 'none';
    const move = (ev) => {
      if (!dragging) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
        dragging = true;
        stopInlineEdit();
        ghost = h('div', { class: 'widget-ghost' }, `${w.icon}  ${w.name}`);
        document.body.append(ghost);
      }
      ghost.style.transform = `translate(${ev.clientX + 12}px, ${ev.clientY + 12}px)`;
      const p = toFrame(ev.clientX, ev.clientY);
      target = p ? dropTargetAt(p.x, p.y, null) : null;
      showDrop(target);
      // Scroll the preview when dragging near its top or bottom edge.
      if (p) {
        const edge = 60;
        const dy = ev.clientY < p.r.top + edge ? -18 : ev.clientY > p.r.bottom - edge ? 18 : 0;
        if (dy) frameDoc().defaultView.scrollBy(0, dy / st.scale);
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('keydown', esc);
      iframe.style.pointerEvents = '';
      ghost?.remove();
      showDrop(null);
      if (!dragging) addWidget(w, null);
      else if (target) addWidget(w, target);
    };
    const esc = (ev) => { if (ev.key === 'Escape') { target = null; up(); } };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('keydown', esc);
  }

  function renderWidgetPanel() {
    const search = h('input', { type: 'search', placeholder: 'Search widgets…', 'aria-label': 'Search widgets', value: st.widgetQuery || '' });
    const list = h('div');
    const draw = () => {
      const q = search.value.trim().toLowerCase();
      st.widgetQuery = search.value;
      list.replaceChildren(...WIDGET_GROUPS.map((g, gi) => {
        const ws = WIDGETS.filter((w) => w.group === g && `${w.name} ${w.hint || ''}`.toLowerCase().includes(q));
        if (!ws.length) return null;
        // Each group opens and closes; the choice is remembered. Layout and Basic start open. A search shows every match.
        const saved = readPref(`cms-wgroup-${g}`);
        const open = q ? true : saved == null ? gi < 2 : saved === '1';
        const box = h('details', { class: 'widget-group', open });
        box.addEventListener('toggle', () => { if (!search.value.trim()) writePref(`cms-wgroup-${g}`, box.open ? '1' : '0'); });
        box.append(h('summary', null, h('span', null, g), h('span', { class: 'widget-count' }, String(ws.length))));
        box.append(h('div', { class: 'widget-grid' }, ws.map((w) => h('button', {
          class: 'widget-tile', title: `${w.hint || w.name}. Drag onto the page, or click to add it next to the selected item.`,
          onpointerdown: (e) => { e.preventDefault(); tileDrag(e, w); },
          onmousedown: (e) => e.preventDefault(), // no text selection while dragging
          onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); addWidget(w, null); } },
        }, h('span', { class: 'widget-icon', 'aria-hidden': 'true' }, w.icon), h('span', { class: 'widget-name' }, w.name)))));
        return box;
      }).filter(Boolean)); // replaceChildren would print an empty group as the text "null"
      if (!list.children.length) list.append(h('p', { class: 'muted small' }, 'No widget matches.'));
    };
    search.addEventListener('input', draw);
    draw();
    return [search, list, h('p', { class: 'muted small', style: { marginTop: '12px' } }, 'Drag a widget onto the page. A blue line shows where it will go. Or select something on the page and click a widget to add it there.')];
  }

  // --- inspector ---

  function field(label, input, ...extra) {
    return h('label', { class: 'field', style: { marginBottom: '8px' } }, h('span', null, label), extra.length ? h('div', { class: 'row' }, input, ...extra) : input);
  }

  function boundInput(el, attr, opts = {}) {
    const input = h(opts.textarea ? 'textarea' : 'input', { value: el.getAttribute(attr) ?? '', placeholder: opts.placeholder || '' });
    input.addEventListener('input', () => {
      const v = opts.transform ? opts.transform(input.value) : input.value;
      if (v === '' && opts.removeEmpty) el.removeAttribute(attr); else el.setAttribute(attr, v);
      markDirty();
    });
    return input;
  }

  function bgUrl(el) {
    const inline = /url\((['"]?)(.*?)\1\)/.exec(el.style.backgroundImage || '');
    if (inline) return inline[2];
    const computed = /url\((['"]?)(.*?)\1\)/.exec(el.ownerDocument.defaultView.getComputedStyle(el).backgroundImage || '');
    return computed ? computed[2] : null;
  }

  function videoEmbed(url) {
    const yt = /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/.exec(url);
    if (yt) return `https://www.youtube.com/embed/${yt[1]}`;
    const vm = /vimeo\.com\/(\d+)/.exec(url);
    if (vm) return `https://player.vimeo.com/video/${vm[1]}`;
    return url;
  }

  function mediaSection(el) {
    const out = [];
    const tag = el.tagName;
    if (tag === 'IMG') {
      const preview = h('img', { src: el.currentSrc || el.src, class: 'preview-img' });
      const item = repeatingItem(el, regionTop(el));
      out.push(h('h3', null, 'Image'), preview,
        h('div', { class: 'row wrap' },
          h('button', { class: 'primary', onclick: async () => {
            const m = await pickMedia('image');
            if (!m) return;
            setImage(el, m);
            markDirty();
            renderInspector();
          } }, 'Replace image…'),
          item ? h('button', { title: 'Add one or more images in the same style, right after this one', onclick: async () => {
            const picked = await pickMedia('image', { multiple: true });
            if (!picked?.length) return;
            let after = item;
            let last = null;
            for (const m of picked) {
              el.setAttribute('data-cms-t', '');
              const copy = cloneClean(item);
              el.removeAttribute('data-cms-t');
              const img = copy.matches('[data-cms-t]') ? copy : copy.querySelector('[data-cms-t]');
              img.removeAttribute('data-cms-t');
              img.setAttribute('alt', m.alt || '');
              setImage(img, m);
              after.after(copy);
              after = copy;
              last = img;
            }
            markDirty();
            select(last);
            toast(`${picked.length} image${picked.length > 1 ? 's' : ''} added. Drag ⠿ to rearrange.`);
          } }, '+ Add images like this') : null),
        field('Alt text (for accessibility & SEO)', boundInput(el, 'alt')));
    }
    if (tag === 'A') {
      const listId = 'cms-pages-list';
      const href = boundInput(el, 'href');
      href.setAttribute('list', listId);
      const nt = h('input', { type: 'checkbox', checked: el.getAttribute('target') === '_blank', onchange: (e) => {
        if (e.target.checked) { el.setAttribute('target', '_blank'); el.setAttribute('rel', 'noopener'); } else el.removeAttribute('target');
        markDirty();
      } });
      out.push(h('h3', null, 'Link'),
        field('Link URL', href, h('button', { class: 'sm', title: 'Link to an uploaded file (e.g. PDF)', onclick: async () => {
          const m = await pickMedia('');
          if (m) { el.setAttribute('href', m.url); markDirty(); renderInspector(); }
        } }, 'File…')),
        h('datalist', { id: listId }, pagesCache.map((p) => h('option', { value: pageUrl(p.slug) }, p.title))),
        h('label', { class: 'check' }, nt, 'Open in new tab'),
        h('div', { class: 'row wrap', style: { marginTop: '8px' } },
          h('button', { class: 'sm', onclick: async () => {
            const link = await pickLink({ href: el.getAttribute('href') || '', newTab: el.getAttribute('target') === '_blank' }, pagePopups());
            if (link) { applyLink(el, link); markDirty(); renderInspector(); }
          } }, 'Choose link…'),
          h('button', { class: 'sm danger', title: 'Keep the text or picture, drop the link', onclick: () => unlinkEl(el) }, 'Remove link')));
    }
    if (tag === 'IFRAME') {
      out.push(h('h3', null, 'Embedded video / iframe'),
        field('Source URL (paste a YouTube or Vimeo link)', boundInput(el, 'src', { transform: videoEmbed })));
    }
    if (tag === 'VIDEO' || tag === 'AUDIO' || tag === 'SOURCE') {
      const media = tag === 'SOURCE' ? el.parentElement : el;
      const source = tag === 'SOURCE' ? el : el.querySelector('source');
      const target = source && !el.getAttribute('src') ? source : el;
      out.push(h('h3', null, tag === 'AUDIO' ? 'Audio' : 'Video'),
        field('File URL', boundInput(target, 'src'), h('button', { class: 'sm', onclick: async () => {
          const m = await pickMedia(media.tagName === 'AUDIO' ? 'audio' : 'video');
          if (!m) return;
          target.setAttribute('src', m.url);
          if (target.tagName === 'SOURCE' && m.mime) target.setAttribute('type', m.mime);
          media.load?.();
          markDirty();
          renderInspector();
        } }, 'Choose…')));
      if (media.tagName === 'VIDEO') {
        out.push(field('Poster image', boundInput(media, 'poster', { removeEmpty: true }), h('button', { class: 'sm', onclick: async () => {
          const m = await pickMedia('image');
          if (m) { media.setAttribute('poster', m.url); markDirty(); renderInspector(); }
        } }, 'Choose…')));
      }
      out.push(h('div', { class: 'row wrap' }, ['controls', 'autoplay', 'muted', 'loop'].map((a) => h('label', { class: 'check' },
        h('input', { type: 'checkbox', checked: media.hasAttribute(a), onchange: (e) => { if (e.target.checked) media.setAttribute(a, ''); else media.removeAttribute(a); markDirty(); } }), a))));
    }
    const bg = tag !== 'IMG' ? bgUrl(el) : null;
    if (bg || el.style.backgroundImage) {
      out.push(h('h3', null, 'Background image'), h('img', { src: bg, class: 'preview-img' }),
        h('div', { class: 'row' },
          h('button', { class: 'primary', onclick: async () => {
            const m = await pickMedia('image');
            if (!m) return;
            el.style.backgroundImage = `url('${m.url}')`;
            markDirty();
            renderInspector();
          } }, 'Replace background…'),
          el.style.backgroundImage ? h('button', { class: 'sm danger', onclick: () => { el.style.backgroundImage = ''; if (!el.getAttribute('style')) el.removeAttribute('style'); markDirty(); renderInspector(); } }, 'Remove') : null));
    } else if (!['IMG', 'VIDEO', 'IFRAME', 'SOURCE', 'AUDIO', 'A', 'SPAN', 'BR'].includes(tag)) {
      out.push(h('button', { class: 'sm', style: { marginTop: '8px' }, onclick: async () => {
        const m = await pickMedia('image');
        if (!m) return;
        el.style.backgroundImage = `url('${m.url}')`;
        el.style.backgroundSize = el.style.backgroundSize || 'cover';
        el.style.backgroundPosition = el.style.backgroundPosition || 'center';
        markDirty();
        renderInspector();
      } }, '+ Background image'));
    }
    return out;
  }

  function contentSection(el) {
    if (['IMG', 'VIDEO', 'IFRAME', 'SOURCE', 'BR', 'HR', 'INPUT'].includes(el.tagName) || notText(el)) return [];
    const onlyInline = [...el.children].every((c) => INLINE_TAGS.has(c.tagName));
    if (onlyInline && el.innerHTML.length < 5000) {
      const ta = h('textarea', { value: el.children.length ? el.innerHTML : el.textContent, rows: 4 });
      ta.addEventListener('input', () => {
        if (el.children.length || /<[a-z]/i.test(ta.value)) el.innerHTML = ta.value; else el.textContent = ta.value;
        markDirty();
      });
      return [h('h3', null, 'Text'), ta, h('div', { class: 'muted small' }, 'Tip: double-click text in the page to type directly.')];
    }
    return [];
  }

  function attributesSection(el) {
    const rows = [...el.attributes].filter((a) => !a.name.startsWith('data-cms') && a.name !== 'contenteditable');
    const name = h('input', { placeholder: 'name' });
    const value = h('input', { placeholder: 'value' });
    return [h('h3', null, 'All attributes'),
      ...rows.map((a) => {
        const input = h('input', { value: a.value });
        input.addEventListener('input', () => { el.setAttribute(a.name, input.value); markDirty(); });
        return h('div', { class: 'attr-row' }, h('span', { class: 'name', title: a.name }, a.name), input,
          h('button', { class: 'sm ghost', title: 'Remove', onclick: () => { el.removeAttribute(a.name); markDirty(); renderInspector(); } }, '✕'));
      }),
      h('div', { class: 'attr-row' }, name, value, h('button', { class: 'sm', title: 'Add attribute', onclick: () => {
        try { el.setAttribute(name.value.trim(), value.value); markDirty(); renderInspector(); } catch { toast('Invalid attribute name', true); }
      } }, '+'))];
  }

  function renderInspector() {
    const el = st.sel;
    placeHandle();
    if (!el || !el.isConnected) {
      insp.replaceChildren(h('div', { class: 'insp-empty' },
        h('strong', null, 'Click anything in the page to edit it.'), h('br'),
        'Double-click text to type directly. Images, videos, links and backgrounds get their own controls here. Use the list on the left to reorder, copy or add sections.'));
      return;
    }
    const chain = [];
    for (let p = el; p && p !== frameDoc().body; p = p.parentElement) chain.unshift(p);
    const region = regionOf(el);
    const media = NO_CHILDREN.has(el.tagName);
    const free = el.closest('.cms-free');
    const align = currentAlign(el.getAttribute('class'));
    const main = h('div', { class: 'insp-group' },
      !media && !notText(el) ? h('button', { class: 'sm', onclick: () => startInlineEdit(el) }, 'Edit text') : null,
      !media && el.tagName !== 'svg' && !notText(el) ? h('div', { class: 'row', role: 'group', 'aria-label': 'Text alignment' },
        h('span', { class: 'small muted' }, 'Align'),
        ALIGNS.map((a) => h('button', { class: `sm${align === a ? ' active' : ''}`, 'aria-pressed': String(align === a), title: `Align ${a === 'start' ? 'left' : a === 'end' ? 'right' : 'center'}`, onclick: () => {
          const cls = withAlign(el.getAttribute('class'), a);
          if (cls) el.setAttribute('class', cls); else el.removeAttribute('class');
          markDirty();
          renderInspector();
        } }, a === 'start' ? '⇤ Left' : a === 'end' ? 'Right ⇥' : '↔ Center'))) : null,
      h('div', { class: 'row wrap' },
        h('span', { class: 'small muted' }, 'Add'),
        h('button', { class: 'sm', onclick: () => addText('h2', 'Your heading') }, '+ Heading'),
        h('button', { class: 'sm', onclick: () => addText('p', 'Write your text here.') }, '+ Text'),
        h('button', { class: 'sm', onclick: () => addImage() }, '+ Image')));
    const freeCtl = free && (el === free || el.parentElement === free) ? freeControls(free, el) : [];
    const secTop = region?.startsWith('block:') && !free ? regionTop(el) : null;
    const toFree = secTop && secTop.nodeType === 1 ? h('div', { class: 'insp-group' },
      h('button', { class: 'sm', title: 'Let every piece of this section be dragged anywhere, including to the screen edges', onclick: async () => {
        const ok = await confirmDialog('Turn on free placement for this section? Each heading, text, image and card becomes a piece you can drag anywhere, starting exactly where it is now. Phones stack the pieces automatically. Ctrl+Z undoes this.', 'Turn on');
        if (ok && el.isConnected) convertToFree(el);
      } }, '⤢ Free layout for the whole section')) : null;
    const arrange = h('div', { class: 'row wrap insp-group' },
      h('button', { class: 'sm', title: 'Make a copy right after this one (e.g. another card)', onclick: () => {
        const copy = cloneClean(el);
        el.after(copy);
        markDirty();
        select(copy);
      } }, 'Duplicate'),
      h('button', { class: 'sm', title: 'Move before the previous item', onclick: () => { const p = el.previousElementSibling; if (p) { p.before(el); markDirty(); } } }, '↑ Move up'),
      h('button', { class: 'sm', title: 'Move after the next item', onclick: () => { const n = el.nextElementSibling; if (n) { n.after(el); markDirty(); } } }, '↓ Move down'),
      h('button', { class: 'sm danger', onclick: () => { const parent = el.parentElement; el.remove(); markDirty(); select(parent && parent !== frameDoc().body ? parent : null); } }, 'Delete'));
    const tools = h('div', { class: 'row wrap', style: { marginBottom: '8px' } },
      el.parentElement && el.parentElement !== frameDoc().body ? h('button', { class: 'sm', onclick: () => select(el.parentElement) }, 'Parent') : null,
      el.firstElementChild ? h('button', { class: 'sm', onclick: () => select(el.firstElementChild) }, 'First child') : null,
      h('button', { class: 'sm', onclick: async () => {
        const html = await openCodeModal(`Edit HTML: ${describe(el)}`, nodeHtml(el));
        if (html == null) return;
        const tpl = frameDoc().createElement('template');
        tpl.innerHTML = html;
        const first = tpl.content.firstElementChild;
        el.replaceWith(tpl.content);
        markDirty();
        select(first && first.isConnected ? first : null);
      } }, 'Edit HTML'));
    const fmt = st.ce ? h('div', { class: 'row wrap', style: { marginBottom: '8px' } },
      h('button', { class: 'sm', onmousedown: (e) => { e.preventDefault(); exec('bold'); } }, h('b', null, 'B')),
      h('button', { class: 'sm', onmousedown: (e) => { e.preventDefault(); exec('italic'); } }, h('i', null, 'I')),
      h('button', { class: 'sm', onmousedown: (e) => { e.preventDefault(); exec('underline'); } }, h('u', null, 'U')),
      h('button', { class: 'sm', onmousedown: async (e) => {
        e.preventDefault();
        const sel = frameDoc().getSelection();
        const range = sel.rangeCount ? sel.getRangeAt(0) : null;
        const link = await pickLink({}, pagePopups());
        if (!link || !range) return;
        st.ce?.focus();
        sel.removeAllRanges();
        sel.addRange(range);
        exec('createLink', link.href);
        const a = sel.anchorNode?.parentElement?.closest('a') || (sel.anchorNode?.nodeType === 1 ? sel.anchorNode.querySelector('a') : null);
        if (a) applyLink(a, link);
      } }, 'Link'),
      h('button', { class: 'sm', onmousedown: (e) => { e.preventDefault(); exec('unlink'); } }, 'Unlink'),
      h('button', { class: 'sm', onmousedown: (e) => { e.preventDefault(); exec('removeFormat'); } }, 'Clear'),
      h('button', { class: 'sm primary', onclick: () => stopInlineEdit() }, 'Done'),
      // Colour for the selected words only; the Style tab colours the whole element.
      h('div', { class: 'st-swatches', style: { width: '100%' }, title: 'Colour the selected words' },
        h('span', { class: 'small muted' }, 'Colour'),
        SWATCHES.map((c) => h('button', { class: 'st-swatch', style: { background: c }, 'aria-label': `Colour selected words ${c}`, onmousedown: (e) => { e.preventDefault(); exec('styleWithCSS', true); exec('foreColor', c); } })),
        (() => {
          const pick = h('input', { type: 'color', class: 'st-color', value: '#c4122f', 'aria-label': 'Pick any colour for the selected words' });
          // The picker takes focus, so remember the selection and put it back before colouring.
          let range = null;
          pick.addEventListener('mousedown', () => { const s = frameDoc().getSelection(); range = s.rangeCount ? s.getRangeAt(0) : null; });
          pick.addEventListener('change', () => {
            if (!range) return;
            st.ce?.focus();
            const s = frameDoc().getSelection();
            s.removeAllRanges();
            s.addRange(range);
            exec('styleWithCSS', true);
            exec('foreColor', pick.value);
          });
          return pick;
        })())) : null;

    const advanced = h('details', { class: 'advanced', open: readPref('cms-advanced') === '1' },
      h('summary', null, 'Advanced (for developers)'),
      h('div', { class: 'crumbs' }, chain.slice(-6).map((p) => h('button', { class: p === el ? 'active' : '', onclick: () => select(p) }, describe(p)))),
      tools,
      ...attributesSection(el));
    advanced.addEventListener('toggle', () => writePref('cms-advanced', advanced.open ? '1' : '0'));

    const tab = st.inspTab || readPref('cms-insp-tab') || 'content';
    const tabs = h('div', { class: 'insp-tabs', role: 'tablist' }, [['content', 'Content'], ['style', 'Style'], ['advanced', 'Advanced']].map(([k, label]) =>
      h('button', { role: 'tab', 'aria-selected': String(tab === k), class: tab === k ? 'active' : '', onclick: () => { st.inspTab = k; writePref('cms-insp-tab', k); renderInspector(); } }, label)));
    const bodies = {
      content: [...popupSection(el), ...widgetSection(el), ...reframeSection(el), main, ...placementSection(el), ...columnsSection(el), toFree, ...iconSection(el), ...mediaSection(el), ...linkSection(el), ...freeCtl, ...contentSection(el), arrange],
      style: styleSection(el),
      advanced: [visibilitySection(el), classSection(el), advanced],
    };

    // h() skips null children; replaceChildren would print them as "null".
    insp.replaceChildren(h('div', null,
      h('div', { class: 'insp-title' }, friendlyName(el)),
      h('div', { class: 'small muted', style: { marginBottom: '8px' } }, region ? `In: ${regionLabel(region)}` : ''),
      st.ce ? h('div', { class: 'small', style: { color: 'var(--ok)', marginBottom: '6px' } }, 'Typing mode — click outside or press Esc when done.') : null,
      fmt, tabs, h('div', { role: 'tabpanel' }, ...bodies[tab])));
  }

  // --- interactive widgets (data-cms-widget): items, settings, and keeping Bootstrap's ids in step ---

  const WIDGET_KIND = {
    slider: { name: 'Image slider', item: ':scope > .carousel-inner > .carousel-item', noun: 'slide', images: true },
    gallery: { name: 'Gallery', item: ':scope > .row > div', noun: 'picture', images: true },
    logos: { name: 'Logo strip', item: ':scope > .cms-logos-track > img:not([aria-hidden])', noun: 'logo', images: true },
    tabs: { name: 'Tabs', item: ':scope > .nav-tabs > .nav-item', noun: 'tab' },
    accordion: { name: 'Accordion', item: ':scope > .accordion-item', noun: 'question' },
    timeline: { name: 'Timeline', item: ':scope > .cms-tl-item', noun: 'milestone' },
    counter: { name: 'Counter' },
    progress: { name: 'Progress bar' },
    countdown: { name: 'Countdown' },
    cards: { name: 'Cards', item: ':scope > div', noun: 'card' },
    iconlist: { name: 'Icon list', item: ':scope > li', noun: 'item' },
    logogrid: { name: 'Logo grid', item: ':scope > div', noun: 'logo', images: true },
    reports: { name: 'Report cards', item: ':scope > .highlightsRepeaterContainer > .row > div', noun: 'report' },
    news: { name: 'News cards', item: ':scope > .infoSessionRepeaterContainer > .row > div', noun: 'item' },
    social: { name: 'Social icons', item: ':scope > a', noun: 'icon' },
    breadcrumbs: { name: 'Breadcrumbs', item: ':scope > .bannerBreadCrumbs > .breadCrumbsList > ul > li', noun: 'step' },
    table: { name: 'Table', item: ':scope > table > tbody > tr', noun: 'row' },
    alert: { name: 'Notice' },
    flip: { name: 'Flip box' },
    share: { name: 'Share buttons' },
    form: { name: 'Form' },
    document: { name: 'Document' },
    search: { name: 'Search box' },
  };
  const itemsOf = (root) => [...root.querySelectorAll(WIDGET_KIND[root.dataset.cmsWidget]?.item || ':scope > none')];
  // The tab pane that goes with a tab (and its button), found through the button's target.
  const paneOf = (li) => { const t = li.querySelector('[data-bs-target]')?.getAttribute('data-bs-target'); return t ? li.closest('[data-cms-widget]').querySelector(`[id="${t.slice(1)}"]`) : null; };

  // Fresh ids for copied nodes, with every reference inside them (targets, aria) pointing at the new ids.
  function reIdGroup(nodes) {
    const map = new Map();
    for (const n of nodes) for (const e of [n, ...n.querySelectorAll('[id]')]) if (e.id) map.set(e.id, `${e.id.replace(/-[a-z0-9]{4}$/, '')}-${newId().slice(0, 4)}`);
    for (const n of nodes) {
      for (const e of [n, ...n.querySelectorAll('*')]) {
        for (const a of ['id', 'data-bs-target', 'aria-controls', 'aria-labelledby', 'href']) {
          const v = e.getAttribute(a);
          if (!v) continue;
          const key = v.startsWith('#') ? v.slice(1) : v;
          if (map.has(key)) e.setAttribute(a, (v.startsWith('#') ? '#' : '') + map.get(key));
        }
      }
    }
  }

  // Rebuilds the parts that follow the items: slider dots, the gallery's lightbox, the logos' second copy.
  function syncWidget(root) {
    const kind = root?.dataset?.cmsWidget;
    const doc = frameDoc();
    if (kind === 'slider') {
      // Sliders made before slides had a fixed shape get the rule here.
      if (!root.querySelector(':scope > style')) { const st = doc.createElement('style'); st.textContent = SLIDER_CSS; root.prepend(st); }
      const items = itemsOf(root);
      if (items.length && !items.some((i) => i.classList.contains('active'))) items[0].classList.add('active');
      const active = items.findIndex((i) => i.classList.contains('active'));
      root.querySelector('.carousel-indicators')?.replaceChildren(...items.map((_, i) => {
        const b = doc.createElement('button');
        Object.entries({ type: 'button', 'data-bs-target': `#${root.id}`, 'data-bs-slide-to': String(i), 'aria-label': `Slide ${i + 1}` }).forEach(([k, v]) => b.setAttribute(k, v));
        if (i === active) { b.className = 'active'; b.setAttribute('aria-current', 'true'); }
        return b;
      }));
    } else if (kind === 'gallery') {
      // The lightbox is the gallery's modal and the slider inside it, whatever their ids are now.
      const modal = root.querySelector('.modal');
      const car = modal?.querySelector('.carousel');
      if (!modal || !car) return;
      const imgs = itemsOf(root).map((d) => d.querySelector('img')).filter(Boolean);
      imgs.forEach((im, i) => {
        im.setAttribute('data-bs-target', `#${car.id}`);
        im.setAttribute('data-bs-slide-to', String(i));
        im.closest('a')?.setAttribute('data-bs-target', `#${modal.id}`);
      });
      const tpl = doc.createElement('template');
      tpl.innerHTML = imgs.map((im, i) => slideHtml({ url: im.getAttribute('src'), alt: im.getAttribute('alt') }, i === 0)).join('');
      tpl.content.querySelectorAll('img').forEach((im) => im.setAttribute('style', 'max-height:85vh;object-fit:contain'));
      car.querySelector('.carousel-inner')?.replaceChildren(tpl.content);
    } else if (kind === 'logos') {
      const track = root.querySelector('.cms-logos-track');
      track?.querySelectorAll('img[aria-hidden]').forEach((im) => im.remove());
      for (const im of itemsOf(root)) {
        const copy = im.cloneNode(false);
        copy.setAttribute('aria-hidden', 'true');
        copy.setAttribute('alt', '');
        copy.removeAttribute('data-cms');
        copy.removeAttribute('data-cms-sel');
        track.append(copy);
      }
    }
  }

  async function addWidgetItem(root) {
    const kind = root.dataset.cmsWidget;
    const k = WIDGET_KIND[kind];
    const items = itemsOf(root);
    const last = items.at(-1);
    let added = [];
    if (k.images) {
      const picked = await pickMedia('image', { multiple: true });
      if (!picked?.length || !root.isConnected) return;
      const tpl = frameDoc().createElement('template');
      // Each new item goes after the one added before it, so they keep the order they were picked in.
      let anchor = last;
      for (const m of picked) {
        tpl.innerHTML = kind === 'slider' ? slideHtml(m, false) : kind === 'gallery' ? galleryItemHtml(m) : kind === 'logogrid' ? logoGridItemHtml(m) : '';
        const node = kind === 'logos' ? Object.assign(frameDoc().createElement('img'), { src: m.url, alt: m.alt || '' }) : tpl.content.firstElementChild;
        if (kind === 'logos') root.querySelector('.cms-logos-track').append(node); else (anchor ? anchor.after(node) : (kind === 'logogrid' ? root : root.querySelector(kind === 'slider' ? '.carousel-inner' : '.row')).append(node));
        anchor = node;
        added.push(node);
      }
    } else if (last) {
      const copy = last.cloneNode(true);
      copy.querySelectorAll('[data-cms-sel]').forEach((n) => n.removeAttribute('data-cms-sel'));
      copy.removeAttribute('data-cms-sel');
      const group = [copy];
      if (kind === 'tabs') {
        const pane = paneOf(last)?.cloneNode(true);
        if (pane) { pane.classList.remove('active', 'show'); paneOf(last).after(pane); group.push(pane); }
        const btn = copy.querySelector('.nav-link');
        btn?.classList.remove('active');
        btn?.setAttribute('aria-selected', 'false');
      }
      if (kind === 'accordion') {
        copy.querySelector('.accordion-collapse')?.classList.remove('show');
        copy.querySelector('.accordion-button')?.classList.add('collapsed');
        copy.querySelector('.accordion-button')?.setAttribute('aria-expanded', 'false');
      }
      reIdGroup(group);
      reIdCopy(copy, regionOf(last));
      last.after(copy);
      added = [copy];
    }
    syncWidget(root);
    markDirty();
    select(added[0]?.querySelector?.('.nav-link, .accordion-button, h3, img') || added[0] || root);
  }

  function removeWidgetItem(root, item) {
    const kind = root.dataset.cmsWidget;
    if (itemsOf(root).length <= 1) return toast(`A ${WIDGET_KIND[kind].name.toLowerCase()} needs at least one ${WIDGET_KIND[kind].noun}.`, true);
    if (kind === 'tabs') {
      const wasActive = item.querySelector('.nav-link')?.classList.contains('active');
      paneOf(item)?.remove();
      item.remove();
      if (wasActive) {
        const first = itemsOf(root)[0];
        first.querySelector('.nav-link')?.classList.add('active');
        paneOf(first)?.classList.add('active', 'show');
      }
    } else item.remove();
    syncWidget(root);
    markDirty();
    select(root);
  }

  function moveWidgetItem(root, item, dir) {
    const items = itemsOf(root);
    const i = items.indexOf(item);
    const other = items[i + dir];
    if (!other) return;
    if (dir < 0) other.before(item); else other.after(item);
    if (root.dataset.cmsWidget === 'tabs') {
      const p = paneOf(item);
      const q = paneOf(other);
      if (p && q) { if (dir < 0) q.before(p); else q.after(p); }
    }
    syncWidget(root);
    markDirty();
    renderInspector();
  }

  // Content tab: the widget's items and settings, from anywhere inside it.
  function widgetSection(el) {
    const root = el.closest('[data-cms-widget]');
    const k = WIDGET_KIND[root?.dataset.cmsWidget];
    if (!k) return [];
    const kind = root.dataset.cmsWidget;
    const items = itemsOf(root);
    const item = items.find((it) => it === el || it.contains(el) || (kind === 'tabs' && paneOf(it)?.contains(el)));
    const out = [h('h3', { style: { margin: '4px 0 8px' } }, k.name)];
    if (el !== root) out.push(h('button', { class: 'sm', style: { marginBottom: '8px' }, onclick: () => select(root) }, `Select the whole ${k.name.toLowerCase()}`));
    if (k.item) {
      out.push(h('div', { class: 'row wrap insp-group' },
        h('button', { class: 'sm primary', onclick: () => addWidgetItem(root) }, `+ Add ${k.noun}${k.images ? 's' : ''}`),
        h('span', { class: 'small muted' }, `${items.length} ${k.noun}${items.length === 1 ? '' : 's'}`)));
      if (item) {
        out.push(h('div', { class: 'row wrap insp-group' },
          h('span', { class: 'small muted' }, `This ${k.noun}:`),
          h('button', { class: 'sm', 'aria-label': `Move this ${k.noun} earlier`, onclick: () => moveWidgetItem(root, item, -1) }, '↑'),
          h('button', { class: 'sm', 'aria-label': `Move this ${k.noun} later`, onclick: () => moveWidgetItem(root, item, 1) }, '↓'),
          h('button', { class: 'sm danger', onclick: () => removeWidgetItem(root, item) }, 'Remove')));
      }
    }
    const check = (label, on, set) => { const box = h('input', { type: 'checkbox', checked: on }); box.addEventListener('change', () => { set(box.checked); markDirty(); renderInspector(); }); return h('label', { class: 'check' }, box, label); };
    if (kind === 'slider') {
      const secs = h('input', { type: 'number', class: 'st-num', min: 1, max: 60, value: Math.round(Number(root.getAttribute('data-bs-interval') || 5000) / 1000), 'aria-label': 'Seconds per slide' });
      secs.addEventListener('change', () => { root.setAttribute('data-bs-interval', String(Math.max(1, Number(secs.value) || 5) * 1000)); markDirty(); });
      out.push(h('div', { class: 'insp-group' },
        check('Play automatically', root.getAttribute('data-bs-ride') === 'carousel', (v) => (v ? root.setAttribute('data-bs-ride', 'carousel') : root.removeAttribute('data-bs-ride'))),
        h('div', { class: 'row' }, secs, h('span', { class: 'small muted' }, 'seconds per slide')),
        check('Arrows', !root.querySelector('.carousel-control-prev')?.classList.contains('d-none'), (v) => root.querySelectorAll('.carousel-control-prev, .carousel-control-next').forEach((b) => b.classList.toggle('d-none', !v))),
        check('Dots', !root.querySelector('.carousel-indicators')?.classList.contains('d-none'), (v) => root.querySelector('.carousel-indicators')?.classList.toggle('d-none', !v))));
      const ratio = root.style.getPropertyValue('--cms-ratio').replace(/\s/g, '') || '16/9';
      out.push(h('div', { class: 'row wrap insp-group' }, h('span', { class: 'small muted' }, 'Slide shape'), h('div', { class: 'st-seg' }, SLIDER_RATIOS.map(([r, label]) =>
        h('button', { class: `sm${ratio === r ? ' active' : ''}`, onclick: () => { root.style.setProperty('--cms-ratio', r); syncWidget(root); markDirty(); renderInspector(); } }, label)))),
        h('div', { class: 'insp-group' }, check('Show the whole picture (bars at the sides instead of cropping)', root.classList.contains('cms-fit-whole'), (v) => { root.classList.toggle('cms-fit-whole', v); syncWidget(root); })),
        h('p', { class: 'small muted' }, 'Every slide has the same shape. To choose which part of a cropped picture shows, select it and use "Move the picture inside its frame".'));
    }
    if (kind === 'gallery') {
      const now = items[0]?.className.match(/col-md-(\d+)/)?.[1];
      out.push(h('div', { class: 'row wrap insp-group' }, h('span', { class: 'small muted' }, 'Per row'), h('div', { class: 'st-seg' }, [['2', '6'], ['3', '4'], ['4', '3'], ['6', '2']].map(([n, span]) =>
        h('button', { class: `sm${now === span ? ' active' : ''}`, onclick: () => { items.forEach((d) => { d.className = d.className.replace(/col-md-\d+/, `col-md-${span}`); }); markDirty(); renderInspector(); } }, n)))));
    }
    if (kind === 'accordion') {
      out.push(h('div', { class: 'insp-group' }, check('Only one open at a time', !!root.querySelector('.accordion-collapse[data-bs-parent]'), (v) => root.querySelectorAll('.accordion-collapse').forEach((c) => (v ? c.setAttribute('data-bs-parent', `#${root.id}`) : c.removeAttribute('data-bs-parent'))))));
    }
    if (kind === 'progress') {
      const bar = root.querySelector('.progress-bar');
      const val = h('input', { type: 'number', class: 'st-num', min: 0, max: 100, value: parseFloat(bar?.style.width) || 0, 'aria-label': 'Percentage' });
      val.addEventListener('change', () => {
        const v = Math.min(100, Math.max(0, Math.round(Number(val.value) || 0)));
        bar.style.width = `${v}%`;
        root.querySelector('.progress')?.setAttribute('aria-valuenow', String(v));
        const label = root.querySelector('[data-progress-label]');
        if (label) label.textContent = `${v}%`;
        markDirty();
      });
      out.push(h('div', { class: 'row insp-group' }, val, h('span', { class: 'small muted' }, '% filled. Edit the label text on the page.')));
    }
    if (kind === 'countdown') {
      const date = h('input', { type: 'datetime-local', value: root.getAttribute('data-date') || '', 'aria-label': 'Count down to' });
      date.addEventListener('change', () => { if (date.value) { root.setAttribute('data-date', date.value); markDirty(); } });
      out.push(field('Count down to (visitor\'s local time)', date), h('p', { class: 'small muted' }, 'The numbers update on the live page; here they show 00.'));
    }
    if (kind === 'table') {
      const rows = () => [...root.querySelectorAll(':scope > table > * > tr')];
      const cols = rows()[0]?.children.length || 0;
      const addCol = () => { for (const r of rows()) { const c = frameDoc().createElement(r.parentElement.tagName === 'THEAD' ? 'th' : 'td'); if (c.tagName === 'TH') c.setAttribute('scope', 'col'); c.textContent = c.tagName === 'TH' ? 'Heading' : 'Text'; r.append(c); } markDirty(); renderInspector(); };
      const dropCol = () => { if (cols <= 1) return toast('A table needs at least one column.', true); rows().forEach((r) => r.lastElementChild?.remove()); markDirty(); renderInspector(); };
      out.push(h('div', { class: 'row wrap insp-group' },
        h('button', { class: 'sm primary', onclick: addCol }, '+ Add column'),
        h('button', { class: 'sm', onclick: dropCol }, 'Remove last column'),
        h('span', { class: 'small muted' }, `${cols} column${cols === 1 ? '' : 's'}`)),
        h('p', { class: 'small muted' }, 'Double-click a cell to type in it. The first row is the heading row.'));
    }
    if (kind === 'alert') {
      const now = ALERTS.find(([v]) => root.classList.contains(`alert-${v}`))?.[0];
      out.push(h('div', { class: 'row wrap insp-group' }, h('span', { class: 'small muted' }, 'Kind'), h('div', { class: 'st-seg' }, ALERTS.map(([v, label, icon]) =>
        h('button', { class: `sm${now === v ? ' active' : ''}`, onclick: () => {
          ALERTS.forEach(([x]) => root.classList.remove(`alert-${x}`));
          root.classList.add(`alert-${v}`);
          const i = root.querySelector(':scope > i');
          if (i) i.className = `${icon} fs-4 mt-1`;
          markDirty(); renderInspector();
        } }, label)))));
    }
    if (kind === 'form') {
      const id = root.getAttribute('data-cms-form');
      out.push(h('p', { class: 'small muted' }, 'The fields, emails and messages are set on the Forms page. Changes there show on every page with this form.'),
        h('div', { class: 'row wrap insp-group' },
          h('a', { class: 'btn sm primary', href: `/admin#/forms/${id}`, target: '_blank' }, 'Edit this form ↗'),
          h('button', { class: 'sm', onclick: async () => {
            const f = await chooseForm();
            if (!f) return;
            root.setAttribute('data-cms-form', String(f.id));
            root.innerHTML = f.html;
            markDirty(); renderInspector();
          } }, 'Use another form')));
    }
    if (kind === 'flip') out.push(h('p', { class: 'small muted' }, 'Here both sides show next to each other. Visitors see the front; it turns over when they point at it, tap it or reach it with the keyboard.'));
    if (kind === 'counter') out.push(h('p', { class: 'small muted' }, 'Double-click the number on the page to change it (e.g. 250+, 98%, 1,200). On the live page it counts up to it when scrolled into view.'));
    return out;
  }

  // --- popups ---

  const pagePopups = () => [...(frameDoc()?.querySelectorAll('.cms-popup[id]') || [])].map((m) => ({ id: m.id, name: m.getAttribute('data-popup-name') || m.id }));

  // Content tab: a popup's name, size and "open when the page loads"; inside one, a way back to it.
  function popupSection(el) {
    const pop = el.closest('.cms-popup');
    if (!pop) return [];
    if (pop !== el) return [h('div', { class: 'row wrap insp-group' }, h('button', { class: 'sm', onclick: () => select(pop) }, 'Select popup'), h('span', { class: 'small muted' }, 'This is inside a popup.'))];
    const name = h('input', { value: pop.getAttribute('data-popup-name') || '', 'aria-label': 'Popup name' });
    name.addEventListener('input', () => { pop.setAttribute('data-popup-name', name.value.trim() || pop.id); markDirty(); });
    const dialog = pop.querySelector('.modal-dialog');
    const sizes = { Small: 'modal-sm', Medium: '', Large: 'modal-lg', 'Extra large': 'modal-xl' };
    const now = Object.values(sizes).find((c) => c && dialog?.classList.contains(c)) || '';
    const auto = pop.querySelector('script[data-popup-autoshow]');
    const autoBox = h('input', { type: 'checkbox', checked: !!auto });
    autoBox.addEventListener('change', () => {
      if (autoBox.checked) {
        const tpl = frameDoc().createElement('template');
        tpl.innerHTML = popupAutoScript(pop.id); // inserted this way the script does not run in the editor
        pop.append(tpl.content);
      } else pop.querySelector('script[data-popup-autoshow]')?.remove();
      markDirty();
    });
    return [h('div', { class: 'insp-group', style: { alignItems: 'stretch' } },
      field('Popup name (only shown here)', name),
      h('div', { class: 'row wrap' }, h('span', { class: 'small muted' }, 'Size'), h('div', { class: 'st-seg' }, Object.entries(sizes).map(([label, cls]) =>
        h('button', { class: `sm${now === cls ? ' active' : ''}`, onclick: () => {
          Object.values(sizes).forEach((c) => c && dialog.classList.remove(c));
          if (cls) dialog.classList.add(cls);
          markDirty();
          renderInspector();
        } }, label)))),
      h('label', { class: 'check' }, autoBox, 'Open when the page loads'),
      h('p', { class: 'small muted', style: { margin: 0 } }, 'To open it from a button, link or picture: select that, then Content → Make this a link… (or Choose link…) → Popup. Drop widgets into it like a section.'))];
  }

  // --- links on anything ---

  function unlinkEl(a) {
    const first = a.firstElementChild;
    a.replaceWith(...a.childNodes);
    markDirty();
    select(first || null);
  }

  // Wraps el in a link: text gets a normal link inside it; images, cards and boxes are wrapped whole
  // by a link that adds no box of its own (display:contents), so the layout and colours stay the same.
  function linkEl(el, link) {
    const doc = frameDoc();
    const a = doc.createElement('a');
    applyLink(a, link);
    const textOnly = TEXT_TAGS.has(el.tagName) && [...el.children].every((c) => INLINE_TAGS.has(c.tagName));
    if (textOnly) { a.append(...el.childNodes); el.append(a); } else {
      a.setAttribute('style', 'display:contents;color:inherit;text-decoration:none');
      el.before(a);
      a.append(el);
    }
    markDirty();
    renderInspector();
  }

  // Content tab: the link on or around the selection, or a button to add one.
  function linkSection(el) {
    if (el.tagName === 'A' || isLayout(el) || el.classList.contains('cms-free') || el.classList.contains('cms-popup') || el === regionTop(el)) return [];
    const region = regionOf(el);
    const around = el.parentElement?.closest('a');
    if (around && regionOf(around) === region) {
      return [h('h3', null, 'Link'), h('div', { class: 'small', style: { marginBottom: '6px' } }, 'Links to ', h('code', null, around.getAttribute('href') || '(nothing)')),
        h('div', { class: 'row wrap insp-group' },
          h('button', { class: 'sm', onclick: async () => {
            const link = await pickLink({ href: around.getAttribute('href') || '', newTab: around.getAttribute('target') === '_blank' }, pagePopups());
            if (link) { applyLink(around, link); markDirty(); renderInspector(); }
          } }, 'Change link…'),
          h('button', { class: 'sm danger', onclick: () => { unlinkEl(around); select(el); } }, 'Remove link'))];
    }
    if (el.querySelector('a')) return [h('h3', null, 'Link'), h('p', { class: 'small muted' }, 'This already contains links. Select a link inside it to change it.')];
    return [h('h3', null, 'Link'), h('div', { class: 'insp-group' }, h('button', { class: 'sm', title: 'Clicking this on the site opens a page, file, email or phone number', onclick: async () => {
      const link = await pickLink({}, pagePopups());
      if (link && el.isConnected) linkEl(el, link);
    } }, '🔗 Make this a link…'))];
  }

  // --- icons ---

  // The Font Awesome element the selection shows: itself, or the icon inside an Icon widget.
  function iconOf(el) {
    if (readIcon(el.getAttribute('class'))) return el;
    if (el.classList.contains('cms-icon')) return [...el.querySelectorAll('i, span')].find((n) => readIcon(n.getAttribute('class'))) || null;
    return null;
  }

  function iconSection(el) {
    const icon = iconOf(el);
    if (!icon) return [];
    const now = readIcon(icon.getAttribute('class'));
    return [h('h3', null, 'Icon'), h('div', { class: 'row insp-group' },
      h('span', { class: 'icon-now', 'aria-hidden': 'true' }, h('i', { class: iconClass(now.name, now.style) })),
      h('button', { class: 'sm', onclick: async () => {
        const next = await pickIcon(now);
        if (!next || !icon.isConnected) return;
        icon.setAttribute('class', withIcon(icon.getAttribute('class'), next.name, next.style));
        markDirty();
        renderInspector();
      } }, 'Change icon…'),
      h('span', { class: 'small muted' }, 'Size and colour: Style tab'))];
  }

  // --- reframing: drag a cropped picture (or a background picture) to choose which part shows ---

  // The picture to reframe: an <img>, or an element with a background picture. { el, prop, url } or null.
  function framable(el) {
    if (!el || el.closest('[data-cms-ui]') || !regionOf(el)) return null;
    if (el.tagName === 'IMG') return { el, prop: 'object-position', url: el.currentSrc || el.src };
    const url = bgUrl(el);
    return url ? { el, prop: 'background-position', url } : null;
  }

  async function startReframe(el) {
    const f = framable(el);
    if (!f) return;
    const win = frameDoc().defaultView;
    if (f.prop === 'object-position' && win.getComputedStyle(el).objectFit !== 'cover') setStyle(el, 'object-fit', 'cover');
    if (f.prop === 'background-position' && win.getComputedStyle(el).backgroundSize !== 'cover') {
      return toast('This background is not cropped, so there is nothing to move.', true);
    }
    // Natural size of the picture, to know how far it can move.
    const img = f.prop === 'object-position' ? el : await new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = f.url; });
    if (!img?.naturalWidth) return toast('Could not read the picture size.', true);
    st.repos = { ...f, natW: img.naturalWidth, natH: img.naturalHeight, drag: null };
    el.setAttribute('data-cms-repos', '');
    const [ox, oy] = overflowOf();
    if (ox < 1 && oy < 1) toast('The whole picture already shows. Give it a frame first (Style → Size → Frame, or a shape) to crop it.');
    renderInspector();
  }

  function stopReframe() {
    st.repos?.el.removeAttribute('data-cms-repos');
    st.repos = null;
  }

  const overflowOf = () => {
    const { el, natW, natH } = st.repos;
    return coverOverflow(natW, natH, el.clientWidth, el.clientHeight);
  };

  // Current position in % ("50% 50%" by default; px values from the theme count as centred).
  function focusOf() {
    const v = frameDoc().defaultView.getComputedStyle(st.repos.el)[st.repos.prop === 'object-position' ? 'objectPosition' : 'backgroundPosition'];
    const [x, y] = v.split(/\s+/).map((p) => (p.endsWith('%') ? parseFloat(p) : 50));
    return [Number.isFinite(x) ? x : 50, Number.isFinite(y) ? y : 50];
  }

  function startReframeDrag(e) {
    st.repos.drag = { x0: e.clientX, y0: e.clientY, start: focusOf(), over: overflowOf() };
  }

  function reframeMove(e) {
    const { drag, el, prop } = st.repos;
    const x = shiftFocus(drag.start[0], e.clientX - drag.x0, drag.over[0]);
    const y = shiftFocus(drag.start[1], e.clientY - drag.y0, drag.over[1]);
    setStyle(el, prop, `${x}% ${y}%`);
  }

  // Content tab: the reframe button, or the controls while reframing.
  function reframeSection(el) {
    if (!framable(el)) return [];
    if (st.repos?.el !== el) {
      return [h('div', { class: 'insp-group' }, h('button', { class: 'sm', title: 'Choose which part of the picture shows inside its frame', onclick: () => startReframe(el) }, '✥ Move the picture inside its frame'))];
    }
    const device = { d: 'desktop', t: 'tablet', m: 'phone' }[bpFor(st.device)];
    return [h('div', { class: 'insp-group reframe-on' },
      h('strong', null, 'Drag the picture to choose what shows'),
      h('div', { class: 'small muted' }, `Saved for ${device}${device === 'desktop' ? ' (tablets and phones follow unless changed there)' : ' only'}.`),
      h('div', { class: 'row wrap' },
        h('button', { class: 'sm', onclick: () => { setStyle(el, st.repos.prop, ''); renderInspector(); } }, 'Reset to centre'),
        h('button', { class: 'sm primary', onclick: () => { stopReframe(); renderInspector(); } }, 'Done')))];
  }

  // --- resize handles: drag the selection's edges to set its width and height (per device) ---

  let rs = null; // the resize in progress
  const isColumnEl = (el) => isColumn(el.getAttribute('class')) && el.parentElement?.classList.contains('row');

  // Which handles the element gets: columns change width only (snapping to the 12-column grid),
  // whole sections change height only, everything else both.
  function sizeDirs(el) {
    if (!el?.isConnected || st.ce || st.repos || el.closest('[data-cms-ui]') || el.closest('.cms-free') || el.classList.contains('cms-popup') || !regionOf(el)?.startsWith('block:')) return [];
    if (['SCRIPT', 'STYLE', 'BR', 'SOURCE', 'TEMPLATE'].includes(el.tagName)) return [];
    const doc = frameDoc();
    if (doc.defaultView.getComputedStyle(el).display === 'inline' && !['IMG', 'svg', 'VIDEO', 'IFRAME'].includes(el.tagName)) return [];
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return [];
    if (isColumnEl(el)) return ['e'];
    if (el === regionTop(el)) return ['s'];
    return ['e', 's', 'se'];
  }

  function placeSize() {
    const doc = frameDoc();
    if (!doc) return;
    const dirs = rs ? [] : sizeDirs(st.sel);
    const sx = doc.defaultView.scrollX;
    const sy = doc.defaultView.scrollY;
    const r = dirs.length ? st.sel.getBoundingClientRect() : null;
    for (const n of doc.querySelectorAll('.cms-size-h')) {
      const d = n.dataset.dir;
      if (!dirs.includes(d)) { n.style.display = 'none'; continue; }
      n.style.display = 'block';
      // Centred on the edge or corner (the handles are scaled around their centre).
      // On a whole section the bottom handle sits left of centre, clear of the "+ Add section here" bar.
      const x = d === 's' ? r.left + r.width * (st.sel === regionTop(st.sel) ? 0.25 : 0.5) : r.right;
      const y = d === 'e' ? r.top + r.height / 2 : r.bottom;
      n.style.left = `${x + sx - n.offsetWidth / 2}px`;
      n.style.top = `${y + sy - n.offsetHeight / 2}px`;
    }
  }

  function startResize(e, dir) {
    const el = st.sel;
    if (!sizeDirs(el).includes(dir)) return;
    commitNow();
    const win = frameDoc().defaultView;
    const r = el.getBoundingClientRect();
    // Widths in % are of the space the element sits in (its section when placed freely).
    const box = win.getComputedStyle(el).position === 'absolute' ? (el.offsetParent || el.parentElement) : el.parentElement;
    const bs = win.getComputedStyle(box);
    const inner = box.clientWidth - parseFloat(bs.paddingLeft) - parseFloat(bs.paddingRight);
    rs = { el, dir, x0: e.clientX, y0: e.clientY, w: r.width, h: r.height, ratio: r.height / r.width, inner: inner || r.width, rowW: isColumnEl(el) ? el.parentElement.clientWidth : 0, media: keepsPixels(el) };
    if (isColumnEl(el)) {
      // Spans as shown now (a column with no span for this device is measured).
      const bp = bpFor(st.device);
      const spanOf = (c) => columnSpan(c.getAttribute('class'), bp) ?? Math.max(1, Math.round((c.getBoundingClientRect().width / rs.rowW) * 12));
      const next = el.nextElementSibling && isColumnEl(el.nextElementSibling) ? el.nextElementSibling : null;
      Object.assign(rs, { startSpan: spanOf(el), next, nextStart: next ? spanOf(next) : 0 });
    }
    st.dragging = true;
    placeSize();
  }

  function resizeMove(e) {
    const { el, dir, media } = rs;
    const dx = e.clientX - rs.x0;
    const dy = e.clientY - rs.y0;
    let w = Math.max(8, rs.w + (dir.includes('e') ? dx : 0));
    let hgt = Math.max(8, rs.h + (dir.includes('s') ? dy : 0));
    let label;
    if (isColumnEl(el)) {
      // The column next to it gives or takes the difference, so the row still adds up to 12.
      const bp = bpFor(st.device);
      const { startSpan, next, nextStart } = rs;
      let span = Math.min(12, Math.max(1, Math.round((w / rs.rowW) * 12)));
      if (next) span = Math.min(span, startSpan + nextStart - 1);
      const cls = withColumnSpan(el.getAttribute('class'), bp, span);
      if (cls !== el.getAttribute('class')) {
        el.setAttribute('class', cls);
        if (next) next.setAttribute('class', withColumnSpan(next.getAttribute('class'), bp, nextStart - (span - startSpan)));
        markDirty();
      }
      label = `${span}/12${next ? ` · next column ${nextStart - (span - startSpan)}/12` : ''}`;
    } else if (media) {
      // Pictures keep their proportions: never stretched, and never wider than the space they are in
      // (the theme caps them there, which would squash a wider one).
      if (dir === 's') w = hgt / rs.ratio;
      w = Math.min(w, rs.inner);
      hgt = w * rs.ratio;
      setStyle(el, 'width', `${Math.round(w)}px`);
      setStyle(el, 'height', `${Math.round(hgt)}px`);
      label = `${Math.round(w)} × ${Math.round(hgt)} px`;
    } else {
      if (dir.includes('e')) setStyle(el, 'width', `${clampPct((w / rs.inner) * 100, 5, 100)}%`);
      // A minimum height, so text inside is never cut off.
      if (dir.includes('s')) setStyle(el, 'min-height', `${Math.round(hgt)}px`);
      label = `${dir.includes('e') ? `${Math.round(clampPct((w / rs.inner) * 100, 5, 100))}% wide` : ''}${dir === 'se' ? ' · ' : ''}${dir.includes('s') ? `at least ${Math.round(hgt)} px tall` : ''}`;
    }
    const tip = frameDoc().getElementById('cms-size-tip');
    tip.textContent = label;
    tip.style.display = 'block';
    tip.style.left = `${e.clientX + 14}px`;
    tip.style.top = `${e.clientY + 14}px`;
    placeHandle();
  }

  function endResize() {
    rs = null;
    st.dragging = false;
    const tip = frameDoc()?.getElementById('cms-size-tip');
    if (tip) tip.style.display = 'none';
    markDirty();
    renderInspector();
  }

  // --- free placement of a single item (drag anywhere in its section) ---

  const entryOf = (el) => { const key = regionOf(el); return key && el.hasAttribute('data-cms') ? readMap(key)[el.getAttribute('data-cms')] : null; };
  // Placed freely on the device being edited, and the page shows it that way.
  const isFreeEl = (el) => !!el?.isConnected && !el.closest('.cms-free') && isFreePlaced(entryOf(el), bpFor(st.device))
    && frameDoc().defaultView.getComputedStyle(el).position === 'absolute';

  // Where the item is now, relative to the box it is positioned in: x and w in %, y in px.
  function placeOf(el, box) {
    const r = el.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    return { x: ((r.left - b.left) / b.width) * 100, y: r.top - b.top, w: (r.width / b.width) * 100, pw: r.width, ph: r.height };
  }
  // Pictures keep their pixel size when placed (a % width would squash them on narrower screens).
  const keepsPixels = (el) => ['IMG', 'PICTURE', 'VIDEO', 'svg'].includes(el.tagName);

  function makeFree(el) {
    const key = regionOf(el);
    const top = regionTop(el);
    if (!key || !top || el === top) return;
    const bp = bpFor(st.device);
    // The section becomes the box the item is placed in (unless something inside it already is one),
    // and keeps its current height so it does not shrink when the item leaves the flow.
    let box = el.offsetParent;
    if (!box || !top.contains(box)) {
      setStyle(top, 'position', 'relative', 'd');
      box = top;
    }
    // The kept height is for the device being arranged only; other devices keep their natural height.
    const secEntry = readMap(key)[top.getAttribute('data-cms')];
    if (!secEntry?.[bp]?.['min-height']) setStyle(top, 'min-height', `${Math.round(top.getBoundingClientRect().height)}px`, bp);
    if (bp === 'd') for (const b of ['t', 'm']) if (!secEntry?.[b]?.['min-height']) setStyle(top, 'min-height', 'auto', b);
    // Something dragged past the section's edge is cut off rather than making the page scroll sideways.
    setStyle(top, 'overflow-x', 'clip', 'd');
    const p = placeOf(el, box);
    writeMap(key, withFreePlacement(readMap(key), cmsIdOf(el), bp, { ...p, px: keepsPixels(el) ? p.pw : null }));
    if (frameDoc().defaultView.getComputedStyle(el).position !== 'absolute') toast('This item could not be placed freely here.', true);
    markDirty();
    renderInspector();
  }

  function makeInFlow(el) {
    const key = regionOf(el);
    if (!key) return;
    writeMap(key, withoutFreePlacement(readMap(key), cmsIdOf(el), bpFor(st.device)));
    markDirty();
    renderInspector();
  }

  // Content tab: "In flow" or "Free (drag anywhere)", for the device being edited.
  function placementSection(el) {
    const top = regionTop(el);
    if (!regionOf(el)?.startsWith('block:') || !top || el === top || el.closest('.cms-free') || el.closest('.cms-popup') || isLayout(el)) return [];
    const bp = bpFor(st.device);
    const device = { d: 'desktop', t: 'tablet', m: 'phone' }[bp];
    const free = isFreePlaced(entryOf(el), bp);
    const out = [h('h3', null, `Placement on ${device}`), h('div', { class: 'st-seg', style: { marginBottom: '8px' } },
      h('button', { class: `sm${free ? '' : ' active'}`, 'aria-pressed': String(!free), onclick: () => free && makeInFlow(el) }, 'In flow'),
      h('button', { class: `sm${free ? ' active' : ''}`, 'aria-pressed': String(free), title: 'Drag it anywhere in its section', onclick: () => !free && makeFree(el) }, '⤢ Free (drag anywhere)'))];
    if (free) {
      const z = Number(effectiveStyle(entryOf(el), bp, 'z-index')?.value || 0);
      const where = bp === 'd' ? ' Only desktops use this placement; tablets and phones show it in normal order (switch to Tablet or Mobile to arrange those too).' : bp === 't' ? ' Only tablets use this placement.' : ' Only phones use this placement.';
      out.push(h('div', { class: 'small muted', style: { marginBottom: '8px' } }, `Drag it to move it; drag its right edge to change the width.${where}`),
        h('div', { class: 'row wrap insp-group' },
          h('button', { class: 'sm', title: 'Show it above things it overlaps', onclick: () => { setStyle(el, 'z-index', String(z + 1)); renderInspector(); } }, 'Bring forward'),
          h('button', { class: 'sm', title: 'Show it behind things it overlaps', onclick: () => { setStyle(el, 'z-index', String(z - 1)); renderInspector(); } }, 'Send backward')));
    } else if (bp !== 'd' && isFreePlaced(entryOf(el), 'd')) {
      out.push(h('div', { class: 'small muted', style: { marginBottom: '8px' } }, `Placed freely on desktops; ${device}s show it in normal order. Choose Free to arrange it for ${device}s too.`));
    }
    return out;
  }

  // Content tab: columns. Widths are Bootstrap spans (12 = full width), set per device.
  function columnsSection(el) {
    const bp = bpFor(st.device);
    const device = { d: 'desktop', t: 'tablet', m: 'phone' }[bp];
    const colsOf = (row) => [...row.children].filter((c) => isColumn(c.getAttribute('class')));
    const isRow = (n) => n?.classList?.contains('row') && colsOf(n).length > 0;
    const setSpan = (col, n) => col.setAttribute('class', withColumnSpan(col.getAttribute('class'), bp, n));
    const addColumn = (row, after) => {
      const ref = after || colsOf(row).at(-1);
      const col = frameDoc().createElement('div');
      col.className = ref ? (ref.getAttribute('class') || 'col') : 'col-12 col-md-6';
      ref ? ref.after(col) : row.append(col);
      markDirty();
      select(col);
    };
    const out = [];
    const col = isColumn(el.getAttribute('class')) && isRow(el.parentElement) ? el : null;
    const row = isRow(el) ? el : col ? el.parentElement : null;
    if (!row) {
      const inCol = el.parentElement?.closest('[class*="col"]');
      if (inCol && isColumn(inCol.getAttribute('class')) && isRow(inCol.parentElement) && regionOf(inCol) === regionOf(el)) {
        out.push(h('div', { class: 'row wrap insp-group' },
          h('button', { class: 'sm', onclick: () => select(inCol) }, 'Select column'),
          h('button', { class: 'sm', onclick: () => select(inCol.parentElement) }, 'Select columns row')));
      }
      return out;
    }
    const cols = colsOf(row);
    out.push(h('h3', { style: { margin: '4px 0 8px' } }, `Columns on ${device}`));
    if (col) {
      const span = columnSpan(col.getAttribute('class'), bp);
      const sel = h('select', { 'aria-label': `Column width on ${device}` },
        h('option', { value: '', disabled: true, selected: span == null }, 'Equal share'),
        [12, 9, 8, 6, 4, 3, 2].map((n) => h('option', { value: n, selected: span === n }, `${{ 12: 'Full width', 9: '¾', 8: '⅔', 6: '½', 4: '⅓', 3: '¼', 2: '⅙' }[n]} (${n}/12)`)));
      sel.addEventListener('change', () => { setSpan(col, Number(sel.value)); markDirty(); renderInspector(); });
      out.push(field('This column\'s width', sel));
    }
    const same = Object.entries(COLUMN_PRESETS).filter(([, spans]) => spans.length === cols.length);
    if (same.length) {
      out.push(h('div', { class: 'col-presets small-presets' }, same.map(([name, spans]) => h('button', {
        class: 'col-preset', title: `Set these columns to ${name} on ${device}`,
        onclick: () => { cols.forEach((c, i) => setSpan(c, spans[i])); markDirty(); renderInspector(); },
      }, h('span', { class: 'col-preset-bars', 'aria-hidden': 'true' }, spans.map((n) => h('span', { style: { flexGrow: String(n) } }))), h('span', { class: 'small' }, name)))));
    }
    if (bp !== 'm' && cols.length > 1) {
      out.push(h('button', { class: 'sm', title: 'Show the columns one under another on this device', onclick: () => { cols.forEach((c) => setSpan(c, 12)); markDirty(); renderInspector(); } }, `Stack on ${device}`));
    }
    out.push(h('div', { class: 'row wrap insp-group', style: { marginTop: '8px' } },
      h('button', { class: 'sm', onclick: () => addColumn(row, col) }, '+ Add column'),
      col ? h('button', { class: 'sm', onclick: () => select(row) }, 'Select columns row') : null,
      bp === 'd' ? null : h('span', { class: 'small muted' }, bp === 'm' ? 'Phones stack columns unless you choose a layout here.' : 'Empty settings follow the phone layout.')));
    return out;
  }

  // Advanced tab: hide the element on some screen sizes.
  function visibilitySection(el) {
    const key = regionOf(el);
    if (!key) return null;
    const hidden = new Set(readMap(key)[el.getAttribute('data-cms')]?.hide || []);
    return h('div', { class: 'insp-group' },
      h('h3', { style: { margin: '4px 0 0' } }, 'Show on'),
      h('div', { class: 'row wrap' }, [['d', 'Desktop'], ['t', 'Tablet'], ['m', 'Phone']].map(([bp, label]) => {
        const box = h('input', { type: 'checkbox', checked: !hidden.has(bp) });
        box.addEventListener('change', () => { setHidden(el, bp, !box.checked); renderInspector(); });
        return h('label', { class: 'check' }, box, label);
      })),
      h('div', { class: 'small muted' }, 'Hidden items show faded here in the editor, so you can still select them.'));
  }

  // Advanced tab: the element's CSS classes (Bootstrap utilities, theme classes).
  function classSection(el) {
    const input = h('input', { value: el.getAttribute('class') || '', placeholder: 'e.g. text-center mb-4', 'aria-label': 'CSS classes' });
    input.addEventListener('change', () => {
      const v = input.value.replace(/\s+/g, ' ').trim();
      if (v) el.setAttribute('class', v); else el.removeAttribute('class');
      markDirty();
    });
    return h('div', { class: 'insp-group', style: { alignItems: 'stretch' } }, h('h3', { style: { margin: '4px 0 0' } }, 'CSS classes'), input);
  }

  // A columns row or one of its columns: layout boxes, not text.
  function isLayout(el) {
    const kidsAreCols = (n) => n?.classList?.contains('row') && [...n.children].some((c) => isColumn(c.getAttribute('class')));
    return kidsAreCols(el) || (isColumn(el.getAttribute('class')) && kidsAreCols(el.parentElement));
  }

  // Boxes that hold layout or media rather than text: no text editing, alignment or text box for them.
  const notText = (el) => el.classList.contains('cms-popup') || isLayout(el) || el.classList.contains('cms-spacer') || el.classList.contains('ratio') || el.classList.contains('cms-icon') || !!readIcon(el.getAttribute('class'));

  function friendlyName(el) {
    if (el.classList.contains('cms-free')) return 'Free layout section';
    if (WIDGET_KIND[el.dataset.cmsWidget]) return WIDGET_KIND[el.dataset.cmsWidget].name;
    if (/^H[1-6]$/.test(el.tagName)) return 'Heading';
    if (el.tagName === 'TR') return 'Table row';
    if (el.tagName === 'TD' || el.tagName === 'TH') return 'Table cell';
    if (isLayout(el)) return el.classList.contains('row') ? 'Columns' : 'Column';
    if (el.classList.contains('cms-spacer')) return 'Spacer';
    if (el.classList.contains('cms-icon') || readIcon(el.getAttribute('class'))) return 'Icon';
    if (el.classList.contains('cms-popup')) return `Popup: ${el.getAttribute('data-popup-name') || el.id}`;
    if (el.classList.contains('ratio')) return el.querySelector('iframe[src*="youtube"], iframe[src*="vimeo"]') ? 'Video' : 'Embed';
    if (el.tagName === 'A' && /\b(acpet-red-btn|acpet-white-btn|outline-btn|btn)\b/.test(el.className)) return 'Button';
    return ({ IMG: 'Image', P: 'Text', A: 'Link', HR: 'Divider', SECTION: 'Section', VIDEO: 'Video', IFRAME: 'Embedded video', UL: 'List', OL: 'List', LI: 'List item', BUTTON: 'Button' })[el.tagName] || 'Box';
  }

  // Layout controls for the device being previewed: desktop, tablet (follows desktop until changed) or phone (stacks until arranged).
  // --- Style tab: colours, text, spacing, size, borders and shape, per device ---

  function styleSection(el) {
    const bp = bpFor(st.device);
    const key = regionOf(el);
    if (!key) return [h('p', { class: 'muted small' }, 'This part of the page cannot be styled here.')];
    const entry = readMap(key)[el.getAttribute('data-cms')];
    const media = ['IMG', 'VIDEO', 'IFRAME', 'PICTURE'].includes(el.tagName);
    const computed = frameDoc().defaultView.getComputedStyle(el);
    const own = (prop) => entry?.[bp]?.[prop];
    const shown = (prop) => effectiveStyle(entry, bp, prop)?.value;
    const redraw = () => renderInspector();

    // One control row: label, the control, and a reset button when this device has its own value.
    const row = (label, prop, control, props = [prop]) => h('div', { class: 'st-row' },
      h('span', { class: 'st-label' }, label),
      control,
      props.some(own) ? h('button', { class: 'sm ghost st-reset', title: bp === 'd' ? 'Remove this style' : 'Use the desktop value again', 'aria-label': `Reset ${label}`, onclick: () => { props.forEach((p) => setStyle(el, p, '')); redraw(); } }, '↺') : null);

    // Values this device inherits (from desktop or tablet) show as grey hints, not as its own values.
    const hint = (prop, fallback) => { const v = shown(prop); return v != null ? String(parseFloat(v)) : fallback; };
    const colorCtl = (prop) => {
      const now = shown(prop);
      const input = h('input', { type: 'color', class: 'st-color', value: now ? toHex(now) : '#c4122f', title: 'Any colour', 'aria-label': 'Pick any colour' });
      input.addEventListener('input', () => setStyle(el, prop, input.value));
      input.addEventListener('change', redraw);
      return h('div', { class: 'st-swatches' },
        SWATCHES.map((c) => h('button', { class: `st-swatch${now && toHex(now) === c ? ' active' : ''}`, style: { background: c }, title: c, 'aria-label': `Colour ${c}`, onclick: () => { setStyle(el, prop, c); redraw(); } })),
        input);
    };
    const numberCtl = (prop, unit, fallback, { min = 0, max = 2000, step = 1 } = {}) => {
      const v = own(prop);
      const input = h('input', { type: 'number', class: 'st-num', min, max, step, value: v != null ? parseFloat(v) : '', placeholder: hint(prop, fallback ?? ''), 'aria-label': prop });
      input.addEventListener('change', () => { setStyle(el, prop, input.value === '' ? '' : `${input.value}${unit}`); redraw(); });
      return h('div', { class: 'row st-num-wrap' }, input, unit ? h('span', { class: 'small muted' }, unit) : null);
    };
    // Clicking the device's own choice again removes it; any other click sets it for this device.
    const choiceCtl = (prop, options) => h('div', { class: 'st-seg' }, Object.entries(options).map(([label, value]) =>
      h('button', { class: `sm${shown(prop) === value ? ' active' : ''}`, 'aria-pressed': String(shown(prop) === value), onclick: () => { setStyle(el, prop, own(prop) === value ? '' : value); redraw(); } }, label)));
    const sizeCtl = (prop) => {
      const v = own(prop) || '';
      const inherited = shown(prop) || '';
      const num = parseFloat(v);
      const unit = h('select', { class: 'st-unit', 'aria-label': `${prop} unit` }, ['%', 'px'].map((u) => h('option', { value: u, selected: (v || inherited).endsWith(u) }, u)));
      const input = h('input', { type: 'number', class: 'st-num', min: 0, value: Number.isFinite(num) ? num : '', placeholder: inherited ? String(parseFloat(inherited)) : 'auto', 'aria-label': prop });
      const apply = () => { setStyle(el, prop, input.value === '' ? '' : `${input.value}${unit.value}`); redraw(); };
      input.addEventListener('change', apply);
      unit.addEventListener('change', apply);
      return h('div', { class: 'row st-num-wrap' }, input, unit);
    };
    // Four sides, e.g. margin-top/right/bottom/left.
    const sidesCtl = (base) => h('div', { class: 'st-sides' }, ['top', 'right', 'bottom', 'left'].map((side) => {
      const prop = `${base}-${side}`;
      const v = own(prop);
      const input = h('input', { type: 'number', class: 'st-num', value: v != null ? parseFloat(v) : '', placeholder: hint(prop, String(parseFloat(computed.getPropertyValue(prop)) || 0)), title: side, 'aria-label': `${base} ${side}` });
      input.addEventListener('change', () => { setStyle(el, prop, input.value === '' ? '' : `${input.value}px`); redraw(); });
      return h('label', { class: 'st-side' }, input, h('span', null, side[0].toUpperCase()));
    }));
    const group = (title, ...kids) => h('details', { class: 'st-group', open: readPref(`cms-st-${title}`) !== '0', ontoggle: (e) => writePref(`cms-st-${title}`, e.target.open ? '1' : '0') },
      h('summary', null, title), ...kids);

    // Shapes: circles also need a square frame, so the picture is cropped rather than squashed.
    const radius = shown('border-radius');
    const shape = (label, r, extra = {}) => h('button', { class: `sm${radius === r ? ' active' : ''}`, onclick: () => {
      const off = own('border-radius') === r;
      setStyle(el, 'border-radius', off ? '' : r);
      for (const [p, v] of Object.entries(extra)) setStyle(el, p, off ? '' : v);
      // Leaving the circle also lets the picture go back to its own proportions.
      if (!off && r !== '50%' && media && own('aspect-ratio') === '1 / 1' && own('object-fit') === 'cover') { setStyle(el, 'aspect-ratio', ''); setStyle(el, 'object-fit', ''); }
      redraw();
    } }, label);
    const circleExtra = media ? { 'aspect-ratio': '1 / 1', 'object-fit': 'cover' } : {};

    const deviceName = { d: 'Desktop', t: 'Tablet', m: 'Phone' }[bp];
    const devices = h('div', { class: 'st-devices' },
      h('div', { class: 'st-seg' }, [['desktop', 'Desktop'], ['tablet', 'Tablet'], ['mobile', 'Phone']].map(([d, label]) =>
        h('button', { class: `sm${bpFor(st.device) === bpFor(d) ? ' active' : ''}`, onclick: () => { st.device = d; writePref('cms-device', d); layoutFrame(); updateTop(); renderInspector(); } }, label))),
      h('div', { class: 'small muted' }, bp === 'd'
        ? 'Styles set here apply on every screen. Switch to Tablet or Phone to change just those.'
        : `Only for ${deviceName.toLowerCase()}s. Empty fields follow the ${bp === 'm' ? 'tablet or desktop' : 'desktop'} value.`));

    return [
      devices,
      !media ? group('Text',
        row('Colour', 'color', colorCtl('color')),
        row('Size', 'font-size', numberCtl('font-size', 'px', parseFloat(computed.fontSize))),
        row('Weight', 'font-weight', choiceCtl('font-weight', { Regular: '400', Medium: '500', Semibold: '600', Bold: '700' })),
        row('Style', 'font-style', choiceCtl('font-style', { Italic: 'italic' })),
        row('Align', 'text-align', choiceCtl('text-align', { Left: 'left', Center: 'center', Right: 'right', Justify: 'justify' })),
        row('Line height', 'line-height', numberCtl('line-height', '', '', { step: 0.1, max: 5 })),
        row('Letter spacing', 'letter-spacing', numberCtl('letter-spacing', 'px', 0, { min: -5, max: 40, step: 0.5 })),
        row('Case', 'text-transform', choiceCtl('text-transform', { Aa: 'none', AA: 'uppercase', 'Aa Bb': 'capitalize' }))) : null,
      group('Background',
        row('Colour', 'background-color', colorCtl('background-color'))),
      group('Spacing',
        row('Outside', 'margin', sidesCtl('margin'), ['margin-top', 'margin-right', 'margin-bottom', 'margin-left']),
        row('Inside', 'padding', sidesCtl('padding'), ['padding-top', 'padding-right', 'padding-bottom', 'padding-left']),
        h('div', { class: 'small muted' }, 'Pixels. Outside = space around it, inside = space between its edge and its content.')),
      group('Size',
        row('Width', 'width', sizeCtl('width')),
        row('Max width', 'max-width', sizeCtl('max-width')),
        row('Height', 'height', sizeCtl('height')),
        media ? row('Frame', 'aspect-ratio', choiceCtl('aspect-ratio', { Original: 'auto', Square: '1 / 1', '4:3': '4 / 3', '16:9': '16 / 9' })) : null,
        media ? row('Fit', 'object-fit', choiceCtl('object-fit', { Fill: 'cover', 'Show all': 'contain' })) : null),
      group('Border & shape',
        row('Shape', 'border-radius', h('div', { class: 'st-seg' }, shape('Square', '0px'), shape('Rounded', '12px'), shape(media ? 'Circle' : 'Pill', media ? '50%' : '999px', circleExtra)), ['border-radius', ...Object.keys(circleExtra)]),
        row('Corners', 'border-radius', numberCtl('border-radius', 'px', 0, { max: 999 })),
        row('Border', 'border-style', choiceCtl('border-style', { None: 'none', Solid: 'solid', Dashed: 'dashed', Dotted: 'dotted' })),
        row('Thickness', 'border-width', numberCtl('border-width', 'px', 0, { max: 40 })),
        row('Colour', 'border-color', colorCtl('border-color'))),
      group('Effects',
        row('Shadow', 'box-shadow', choiceCtl('box-shadow', SHADOWS)),
        row('Opacity', 'opacity', numberCtl('opacity', '', '1', { min: 0, max: 1, step: 0.05 }))),
    ];
  }

  function freeControls(free, el) {
    const bp = bpFor(st.device);
    const v = BP[bp];
    const items = [...free.children].filter((c) => c.classList.contains('cms-free-item'));
    const phoneCustom = free.classList.contains('cms-free-m');
    const tabletCustom = !!free.style.getPropertyValue('--th') || items.some((i) => ['--tx', '--ty', '--tw'].some((p) => i.style.getPropertyValue(p)));
    const done = () => { markDirty(); renderInspector(); };
    const clear = (props) => { free.style.removeProperty(props.h); items.forEach((i) => [props.x, props.y, props.w].forEach((p) => i.style.removeProperty(p))); };
    const out = [h('h3', null, el === free ? 'Free layout' : 'Placement')];
    const note = (text) => out.push(h('div', { class: 'muted small', style: { marginBottom: '8px' } }, text));
    if (bp === 'd') note('Desktop layout. Drag items to place them. Tablets follow this layout and phones stack automatically. Switch to tablet or mobile in the top bar to adjust those.');
    if (bp === 't') {
      note(tabletCustom ? 'Tablet layout (custom). Changes here only affect tablets.' : 'Tablets follow the desktop layout. Drag items here to adjust tablets only.');
      if (tabletCustom) out.push(h('button', { class: 'sm', onclick: () => { clear(BP.t); done(); } }, 'Reset tablet to desktop layout'));
    }
    if (bp === 'm') {
      note(phoneCustom ? 'Phone layout (custom). Changes here only affect phones.' : 'Phones show these items automatically, stacked top to bottom.');
      out.push(phoneCustom
        ? h('button', { class: 'sm', onclick: () => { clear(BP.m); free.classList.remove('cms-free-m'); done(); } }, 'Reset phone to automatic')
        : h('button', { class: 'sm primary', onclick: () => {
          // Start from what the phone shows now, so nothing jumps when it switches to free placement.
          const s = snapshot(free.getBoundingClientRect(), items.map((i) => i.getBoundingClientRect()));
          items.forEach((i, n) => { i.style.setProperty(v.x, `${s.items[n].x}%`); i.style.setProperty(v.y, `${s.items[n].y}%`); i.style.setProperty(v.w, `${s.items[n].w}%`); });
          free.style.setProperty(v.h, `${s.h}%`);
          free.classList.add('cms-free-m');
          done();
        } }, 'Arrange for phone (drag freely)'));
    }
    if (bp !== 'm' || phoneCustom) {
      out.push(el === free ? field('Height', slider(free, v.h, 20, bp === 'm' ? 300 : 100, '--h')) : field('Width', slider(el, v.w, 5, 100, '--w')));
    }
    out.push(h('button', { class: 'sm', title: 'Go back to a normal section layout', onclick: () => turnOffFree(free) }, '✕ Turn off free placement'));
    return out;
  }

  function slider(el, prop, min, max, fallback) {
    const now = parseFloat(el.style.getPropertyValue(prop)) || parseFloat(el.style.getPropertyValue(fallback)) || 40;
    const out = h('span', { class: 'small' }, `${now}%`);
    const input = h('input', { type: 'range', min, max, step: 1, value: now });
    input.addEventListener('input', () => {
      el.style.setProperty(prop, `${input.value}%`);
      out.textContent = `${input.value}%`;
      placeHandle();
      markDirty();
    });
    return h('div', { class: 'row' }, input, out);
  }

  // The element at the top of el's section, i.e. the level where the cms markers are siblings.
  function regionTop(el) {
    const parents = new Set(Object.values(st.regions).map((c) => c.parentNode));
    let n = el;
    while (n && !parents.has(n.parentNode)) n = n.parentNode;
    return n;
  }

  // A copy of node for inserting into the same region.
  function cloneClean(node) {
    const copy = node.cloneNode(true);
    for (const e of [copy, ...copy.querySelectorAll('[data-cms-sel],[data-cms-hover]')]) {
      e.removeAttribute('data-cms-sel');
      e.removeAttribute('data-cms-hover');
    }
    reIdCopy(copy, regionOf(node));
    // A copied slider, gallery, tabs or accordion gets its own ids, or both copies would drive the same items.
    for (const w of [copy, ...copy.querySelectorAll('[data-cms-widget]')].filter((n) => n.dataset?.cmsWidget)) { reIdGroup([w]); syncWidget(w); }
    // A copied popup gets its own id, or its links and auto-open would point at the original.
    for (const p of [copy, ...copy.querySelectorAll('.cms-popup')].filter((n) => n.classList?.contains('cms-popup'))) {
      const old = p.id;
      const id = `popup-${newId().slice(0, 6)}`;
      p.id = id;
      p.setAttribute('aria-labelledby', `${id}-title`);
      p.querySelector(`[id="${old}-title"]`)?.setAttribute('id', `${id}-title`);
      const auto = p.querySelector('script[data-popup-autoshow]');
      if (auto) auto.textContent = auto.textContent.replace(old, id);
    }
    return copy;
  }

  function setImage(img, m) {
    img.setAttribute('src', m.url);
    img.removeAttribute('srcset');
    img.removeAttribute('sizes');
    img.closest('picture')?.querySelectorAll('source').forEach((s) => s.remove());
    if (m.alt && !img.getAttribute('alt')) img.setAttribute('alt', m.alt);
  }

  // Turns the section around el into a free layout section in place. Every visible piece keeps its
  // current spot (as % of the section) and can then be dragged anywhere, up to the screen edges.
  async function convertToFree(el) {
    const doc = frameDoc();
    const win = doc.defaultView;
    const sec = regionTop(el);
    if (!sec || sec.classList.contains('cms-free')) return;
    stopInlineEdit();
    // Keep the section as it is now, so "Turn off free placement" can bring the original layout back.
    collect();
    const block = st.page.blocks.find((b) => `block:${b.id}` === regionOf(sec));
    if (block) block.preFree = block.html;
    el.setAttribute('data-cms-t', '');
    // Measured at the narrowest width of each layout: text wraps the most there, so wider screens
    // only gain space and the absolutely placed pieces never overlap. The preview is resized back after.
    // A new frame width only reaches the page inside on the next rendered frame, so wait for it.
    const at = async (w) => {
      iframe.style.width = `${w}px`;
      // Background tabs draw rarely, so each wait also ends on a short timer.
      for (let i = 0; i < 20 && win.innerWidth !== w; i++) await new Promise((r) => { win.requestAnimationFrame(r); setTimeout(r, 50); });
    };
    await at(DEVICES.laptop);
    const pieces = [];
    const keep = [];
    const walk = (node) => {
      for (const c of [...node.children]) {
        if (['STYLE', 'SCRIPT', 'TEMPLATE', 'LINK'].includes(c.tagName) || c.hasAttribute('data-cms-ui')) { keep.push(c); continue; }
        const cs = win.getComputedStyle(c);
        const r = c.getBoundingClientRect();
        // Hidden things (modals, collapsed menus) and empty spacers are kept as they are, not placed.
        if (cs.display === 'none' || cs.position === 'fixed' || !r.width || !r.height) { keep.push(c); continue; }
        const ownText = [...c.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
        const hasBox = !/^(rgba\(0, 0, 0, 0\)|transparent)$/.test(cs.backgroundColor) || cs.backgroundImage !== 'none' || cs.boxShadow !== 'none'
          || ['top', 'right', 'bottom', 'left'].some((s) => parseFloat(cs.getPropertyValue(`border-${s}-width`)) > 0 && cs.getPropertyValue(`border-${s}-style`) !== 'none');
        if (isWrapper({ tag: c.tagName, ownText, elementChildren: c.children.length, hasBox })) walk(c);
        else pieces.push({ el: c, r });
      }
    };
    walk(sec);
    if (!pieces.length) { el.removeAttribute('data-cms-t'); layoutFrame(); toast('Nothing in this section can be placed freely.', true); return; }

    // Tablet layout, from how the section looks on the narrowest tablet (pieces hidden there follow desktop).
    await at(768);
    const tBox = sec.getBoundingClientRect();
    const tRects = pieces.map((p) => p.el.getBoundingClientRect());
    const tSnap = snapshot(tBox, tRects.map((r) => (r.width && r.height ? r : { left: tBox.left, top: tBox.top, width: tBox.width })));
    await at(DEVICES.laptop);

    // Remember how each piece's text looks now; styles that came from removed wrappers are copied back after.
    const before = new Map();
    let budget = 600;
    for (const p of pieces) {
      for (const n of [p.el, ...p.el.querySelectorAll('*')]) {
        if (budget-- <= 0) break;
        const cs = win.getComputedStyle(n);
        before.set(n, TEXT_PROPS.map((k) => cs.getPropertyValue(k)));
      }
    }
    const box = sec.getBoundingClientRect();
    const snap = snapshot(box, pieces.map((p) => p.r));
    const placed = readingOrder(pieces.map((p, i) => ({ ...snap.items[i], t: tRects[i].width && tRects[i].height ? tSnap.items[i] : null, el: p.el })));
    const css = doc.createElement('style');
    css.textContent = FREE_CSS;
    for (const { el: piece, x, y, w, t } of placed) {
      piece.classList.add('cms-free-item');
      piece.style.setProperty('--x', `${x}%`);
      piece.style.setProperty('--y', `${y}%`);
      piece.style.setProperty('--w', `${w}%`);
      if (t) { piece.style.setProperty('--tx', `${t.x}%`); piece.style.setProperty('--ty', `${t.y}%`); piece.style.setProperty('--tw', `${t.w}%`); }
    }
    sec.replaceChildren(css, ...placed.map((p) => p.el), ...keep);
    sec.classList.add('cms-free', 'cms-free-own');
    sec.style.setProperty('--h', `${snap.h}%`);
    sec.style.setProperty('--th', `${tSnap.h}%`);
    // Pieces that were stretched by their old row (e.g. equal-height cards) keep that height as a minimum.
    for (const p of pieces) {
      if (p.el.getBoundingClientRect().height < p.r.height - 2) p.el.style.setProperty('--ih', `${Math.round(p.r.height)}px`);
    }
    for (const [n, vals] of before) {
      const cs = win.getComputedStyle(n);
      TEXT_PROPS.forEach((k, i) => { if (cs.getPropertyValue(k) !== vals[i]) n.style.setProperty(k, vals[i]); });
    }
    // If text now wraps a little differently, grow the section so nothing spills out of it.
    const now = sec.getBoundingClientRect();
    const bottom = Math.max(...placed.map((p) => p.el.getBoundingClientRect().bottom)) - now.top;
    if (bottom > now.height) sec.style.setProperty('--h', `${clampPct(((bottom + 16) / now.width) * 100, 1, 1000)}%`);

    layoutFrame();
    const target = doc.querySelector('[data-cms-t]');
    target?.removeAttribute('data-cms-t');
    markDirty();
    select(target?.closest('.cms-free-item') || sec);
    toast('Free placement on: drag anything anywhere. Phones stack the pieces automatically (switch to Mobile to arrange them by hand).');
  }

  // Ends free placement for a section: either the layout saved when it was turned on comes back, or
  // the pieces (with any edits) stay and simply stack top to bottom in reading order.
  function turnOffFree(free) {
    const key = regionOf(free);
    const block = key?.startsWith('block:') ? st.page.blocks.find((b) => `block:${b.id}` === key) : null;
    const stack = () => {
      for (const s of free.querySelectorAll(':scope > style')) if (s.textContent.includes('.cms-free{')) s.remove();
      const vars = ['--x', '--y', '--w', '--tx', '--ty', '--tw', '--mx', '--my', '--mw', '--ih'];
      const items = [...free.querySelectorAll(':scope > .cms-free-item')];
      for (const it of items) {
        it.classList.remove('cms-free-item');
        vars.forEach((v) => it.style.removeProperty(v));
        if (!it.getAttribute('class')) it.removeAttribute('class');
        if (!it.getAttribute('style')) it.removeAttribute('style');
      }
      const own = free.classList.contains('cms-free-own');
      // A converted section lost its centred column when it was converted; put the pieces back in one.
      if (own && items.length) {
        const col = free.ownerDocument.createElement('div');
        col.className = 'container';
        items[0].before(col);
        col.append(...items);
      }
      free.classList.remove('cms-free', 'cms-free-own', 'cms-free-m');
      ['--h', '--th', '--mh'].forEach((v) => free.style.removeProperty(v));
      if (!free.getAttribute('style')) free.removeAttribute('style');
      // A section made from the Free layout starter has no layout classes of its own: give it the usual centred column.
      if (!own && !free.getAttribute('class')) free.setAttribute('class', 'container py-5');
      if (block) delete block.preFree;
      markDirty();
      select(free);
      toast('Free placement off. The pieces now stack top to bottom.');
    };
    const restore = () => {
      blockOp(() => { block.html = block.preFree; delete block.preFree; });
      toast('Original layout restored.');
    };
    modal({
      title: 'Turn off free placement',
      body: h('div', { class: 'stack' },
        block?.preFree
          ? h('p', null, h('strong', null, 'Restore original layout'), ' puts this section back exactly as it was before free placement was turned on. Text or image changes made since then are lost.')
          : null,
        h('p', null, h('strong', null, 'Keep my changes'), ' keeps everything you edited but stops the free positioning: the pieces stack top to bottom in the normal page flow.'),
        h('p', { class: 'muted small' }, 'Either way, Ctrl+Z undoes it.')),
      actions: [
        { label: 'Cancel' },
        { label: 'Keep my changes', onClick: stack },
        ...(block?.preFree ? [{ label: 'Restore original layout', primary: true, onClick: restore }] : []),
      ],
    });
  }

  // Text-like elements get new content after them; containers get it inside, at the end.
  function placeNew(node) {
    const el = st.sel;
    const free = el.closest('.cms-free');
    if (free) {
      node.classList.add('cms-free-item');
      node.setAttribute('style', freeItemStyle(10, 10, node.tagName === 'IMG' ? 30 : 40));
      free.append(node);
    } else if (NO_CHILDREN.has(el.tagName) || TEXT_TAGS.has(el.tagName) || el.hasAttribute('data-cms-widget') || (el.children.length === 0 && el.textContent.trim())) el.after(node);
    else el.append(node);
    markDirty();
    return node;
  }

  function addText(tag, text) {
    const node = placeNew(Object.assign(frameDoc().createElement(tag), { textContent: text }));
    startInlineEdit(node);
    const range = frameDoc().createRange();
    range.selectNodeContents(node);
    frameDoc().getSelection().removeAllRanges();
    frameDoc().getSelection().addRange(range);
  }

  async function addImage() {
    const target = st.sel;
    const m = await pickMedia('image');
    if (!m || !target?.isConnected) return;
    st.sel = target;
    const img = frameDoc().createElement('img');
    img.className = 'img-fluid';
    setImage(img, m);
    if (!img.hasAttribute('alt')) img.setAttribute('alt', '');
    select(placeNew(img));
  }

  function regionLabel(key) {
    if (key === 'header') return st.page.header_override == null ? 'Header (shared by all pages)' : 'Header (this page only)';
    if (key === 'footer') return st.page.footer_override == null ? 'Footer (shared by all pages)' : 'Footer (this page only)';
    if (key === 'tail') return 'Page scripts';
    if (key === 'after') return 'After page';
    const b = st.page.blocks.find((x) => `block:${x.id}` === key);
    return b ? `Section: ${b.label}` : key;
  }

  // --- block list (left) ---

  function firstElementOf(key) {
    let n = st.regions[key]?.nextSibling;
    while (n && !(n.nodeType === 8 && n.data === '/cms')) {
      if (n.nodeType === 1) return n;
      n = n.nextSibling;
    }
    return null;
  }

  function focusRegion(key) {
    const el = firstElementOf(key);
    if (!el) return;
    el.scrollIntoView({ block: 'start', behavior: 'smooth' });
    if (el.tagName !== 'SCRIPT' && el.tagName !== 'STYLE') select(el);
  }

  async function editRegionCode(key, label) {
    collect();
    const current = key.startsWith('block:') ? st.page.blocks.find((b) => `block:${b.id}` === key)?.html
      : key === 'header' || key === 'footer' ? st[key] : st.page[key];
    const note = key === 'header' || key === 'footer' ? (st.page[`${key}_override`] == null ? 'Shared by every page: changes here apply site-wide.' : 'Custom for this page only.') : null;
    const html = await openCodeModal(`Code: ${label}`, current || '', note);
    if (html == null || html === current) return;
    applyRegion(key, html);
    markDirty();
    renderFrame();
  }

  function blockOp(fn) {
    commitNow(); // edits made before this change stay a separate undo step
    fn(st.page.blocks);
    hist.record(sigOf());
    st.dirty = sigOf() !== savedSig;
    updateTop();
    renderBlocks();
    renderFrame();
  }

  // Move a section by block id; before = id of the section it goes in front of (null = to the end).
  function moveBlock(id, beforeId) {
    blockOp((bl) => {
      const from = bl.findIndex((b) => b.id === id);
      const [moved] = bl.splice(from, 1);
      const at = beforeId == null ? bl.length : bl.findIndex((b) => b.id === beforeId);
      bl.splice(at, 0, moved);
    });
  }

  function selectedBlockIndex() {
    const key = st.sel && regionOf(st.sel);
    return key?.startsWith('block:') ? st.page.blocks.findIndex((b) => `block:${b.id}` === key) : -1;
  }

  async function addBlock(at) {
    const insertAt = at ?? (() => { const i = selectedBlockIndex(); return i === -1 ? st.page.blocks.length : i + 1; })();
    const library = await api('/blocks');
    const list = h('div', { class: 'lib-list' });
    const pageSel = h('select', { onchange: () => showPage() }, library.map((p, i) => h('option', { value: i, selected: p.pageId === st.page.id }, p.title || pageUrl(p.slug))));
    let m;
    const insert = (block) => {
      blockOp((blocks) => blocks.splice(insertAt, 0, { ...block, id: newId() }));
      m.close();
    };
    function showPage() {
      const p = library[pageSel.value];
      list.replaceChildren(...p.blocks.filter((b) => b.type !== 'script').map((b) => h('button', { onclick: () => insert({ label: b.label, type: b.type, html: b.html }) }, `+ ${b.label}`)));
      if (!list.children.length) list.append(h('p', { class: 'muted' }, 'This page has no sections.'));
    }
    showPage();
    m = modal({
      title: 'Add a section',
      body: h('div', { class: 'stack' },
        h('p', { class: 'muted' }, `Inserted ${insertAt === st.page.blocks.length ? 'at the end of the page' : insertAt === 0 ? 'at the top of the page' : `after section ${insertAt}`}. Pick a starting point, then click anything in it to change it.`),
        h('div', { class: 'starter-grid' }, STARTERS.map((s) => h('button', { class: 'starter', onclick: async () => {
          let html = s.multiImage ? null : s.html();
          if (s.multiImage) {
            const imgs = await pickMedia('image', { multiple: true });
            if (!imgs?.length) return toast('Choose at least one image to add this section', true);
            html = s.html(imgs.map((i) => ({ url: i.url, alt: i.alt || '' })));
          } else if (s.needsImage) {
            const img = await pickMedia('image');
            if (!img) return toast('Choose an image to add this section', true);
            html = s.html(img.url, img.alt || '');
          } else if (s.needsFile) {
            const file = await pickMedia('');
            if (!file) return toast('Choose a file to add this section', true);
            html = s.html(file.url);
          }
          insert({ label: s.name, type: 'section', html });
        } }, h('div', { class: `thumb thumb-${s.id}`, 'aria-hidden': 'true', html: STARTER_THUMBS[s.id] }), h('span', null, s.name)))),
        h('h3', null, 'Or copy a section from another page'),
        h('label', { class: 'field' }, h('span', null, 'Page'), pageSel),
        list,
        h('details', { class: 'advanced' }, h('summary', null, 'Advanced'),
          h('button', { onclick: async () => {
            const html = await openCodeModal('Custom HTML section', '<section class="container py-5">\n\n</section>');
            if (html != null) insert({ label: 'Custom HTML', type: /^\s*<script/i.test(html) ? 'script' : 'section', html });
          } }, '+ Custom HTML'))),
    });
  }

  function regionRow(key, label, meta, extra = []) {
    return h('div', { class: 'blk global' },
      h('div', { class: 'lbl', onclick: () => focusRegion(key) }, label),
      meta ? h('div', { class: 'meta' }, meta) : null,
      h('div', { class: 'tools' }, h('button', { onclick: () => editRegionCode(key, label) }, 'Code'), ...extra));
  }

  function overrideButton(key) {
    const isGlobal = st.page[`${key}_override`] == null;
    return h('button', {
      title: isGlobal ? 'Give this page its own copy so edits do not affect other pages' : 'Discard this page\'s copy and use the shared version',
      onclick: async () => {
        collect();
        if (isGlobal) {
          st.page[`${key}_override`] = st[key];
          st.globalDirty[key] = false;
        } else {
          if (!(await confirmDialog(`Use the shared ${key} on this page? This page's custom ${key} will be removed when you save.`, 'Use shared'))) return;
          st.page[`${key}_override`] = null;
          st[key] = st.globals[key];
        }
        markDirty();
        renderBlocks();
        renderFrame();
      },
    }, isGlobal ? 'Make page-specific' : 'Use shared');
  }

  function renderBlocks() {
    const tab = st.leftTab || readPref('cms-left-tab') || 'widgets';
    const tabs = h('div', { class: 'insp-tabs', role: 'tablist', style: { marginTop: 0 } }, [['widgets', 'Widgets'], ['structure', 'Structure']].map(([k, label]) =>
      h('button', { role: 'tab', 'aria-selected': String(tab === k), class: tab === k ? 'active' : '', onclick: () => { st.leftTab = k; writePref('cms-left-tab', k); renderBlocks(); } }, label)));
    if (tab === 'widgets') { blocksEl.replaceChildren(tabs, ...renderWidgetPanel()); return; }
    // Rows can be dragged to reorder; the arrow buttons stay for keyboard users.
    let dragFrom = -1;
    const clearMarks = () => blocksEl.querySelectorAll('.drop-before, .drop-after').forEach((r) => r.classList.remove('drop-before', 'drop-after'));
    const rows = st.page.blocks.map((b, i) => h('div', {
      class: 'blk',
      draggable: 'true',
      title: 'Drag to reorder',
      ondragstart: (e) => { dragFrom = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', b.id); e.currentTarget.classList.add('dragging'); },
      ondragend: (e) => { e.currentTarget.classList.remove('dragging'); clearMarks(); dragFrom = -1; },
      ondragover: (e) => {
        if (dragFrom === -1) return;
        e.preventDefault();
        const r = e.currentTarget.getBoundingClientRect();
        clearMarks();
        e.currentTarget.classList.add(e.clientY > r.top + r.height / 2 ? 'drop-after' : 'drop-before');
      },
      ondrop: (e) => {
        if (dragFrom === -1) return;
        e.preventDefault();
        const after = e.currentTarget.classList.contains('drop-after');
        clearMarks();
        const to = dropIndex(dragFrom, i, after);
        if (to !== dragFrom) blockOp((bl) => { const next = moveItem(bl, dragFrom, to); bl.splice(0, bl.length, ...next); });
      },
    },
      h('div', { class: 'lbl', title: b.label, onclick: () => focusRegion(`block:${b.id}`) }, h('span', { class: 'grip', 'aria-hidden': 'true' }, '⠿ '), `${i + 1}. ${b.label}`),
      h('div', { class: 'meta' }, b.type === 'script' ? 'script (runs on the live page)' : b.type === 'style' ? 'styles' : 'section'),
      h('div', { class: 'tools' },
        h('button', { title: 'Move up', disabled: i === 0, onclick: () => blockOp((bl) => bl.splice(i - 1, 0, bl.splice(i, 1)[0])) }, '↑'),
        h('button', { title: 'Move down', disabled: i === st.page.blocks.length - 1, onclick: () => blockOp((bl) => bl.splice(i + 1, 0, bl.splice(i, 1)[0])) }, '↓'),
        h('button', { title: 'Duplicate', onclick: () => blockOp((bl) => bl.splice(i + 1, 0, { ...bl[i], id: newId(), label: `${bl[i].label} (copy)` })) }, 'Copy'),
        h('button', { title: 'Rename', onclick: async () => { const name = await promptDialog('Section name (only shown in the admin)', b.label); if (name) { b.label = name; markDirty(); renderBlocks(); } } }, 'Rename'),
        h('button', { onclick: () => editRegionCode(`block:${b.id}`, b.label) }, 'Code'),
        h('button', { class: 'danger', title: 'Delete', onclick: async () => {
          if (await confirmDialog(`Delete section "${b.label}" from this page?`, 'Delete', true)) blockOp((bl) => bl.splice(i, 1));
        } }, '✕'))));
    blocksEl.replaceChildren(
      tabs,
      regionRow('header', 'Header & menu', st.page.header_override == null ? 'shared by all pages' : 'this page only', [overrideButton('header')]),
      ...rows,
      h('button', { class: 'primary', style: { width: '100%', margin: '4px 0 10px' }, onclick: () => addBlock() }, '+ Add section'),
      regionRow('footer', 'Footer', st.page.footer_override == null ? 'shared by all pages' : 'this page only', [overrideButton('footer')]),
      regionRow('tail', 'Page scripts', 'carousels, menus, counters'),
      ...(st.page.after ? [regionRow('after', 'After page', null)] : []));
  }

  // --- page settings, history, save ---

  function pageSettings() {
    const title = h('input', { value: st.page.title });
    const slug = h('input', { value: st.page.slug, disabled: st.page.slug === '' });
    const visibility = st.live.status === 'draft'
      ? h('p', { class: 'muted small' }, 'Hidden: only admins can see this page. It becomes visible when you press Publish page.')
      : h('div', { class: 'row' },
        h('span', { class: 'grow muted small' }, 'Published: visitors can see this page.'),
        st.page.slug === '' ? null : h('button', { class: 'sm danger', onclick: () => unpublish() }, 'Unpublish (hide)'));
    const custom = h('input', { type: 'checkbox', checked: st.page.head_override != null });
    const headWrap = h('div', { style: { height: '220px', display: st.page.head_override != null ? 'block' : 'none' } });
    let headEd = null;
    custom.addEventListener('change', () => {
      headWrap.style.display = custom.checked ? 'block' : 'none';
      if (custom.checked && !headEd) headEd = codeEditor(headWrap, st.page.head_override ?? st.globals.head);
    });
    modal({
      title: 'Page settings',
      wide: false,
      body: h('div', { class: 'stack' },
        field('Title (browser tab / search engines)', title),
        field(st.page.slug === '' ? 'URL (homepage)' : 'URL path', slug),
        field('Visibility', visibility),
        h('label', { class: 'check' }, custom, 'Custom <head> for this page (extra CSS / meta)'),
        headWrap),
      actions: [{ label: 'Cancel' }, {
        label: 'Apply', primary: true,
        onClick: () => {
          collect();
          st.page.title = title.value;
          if (st.page.slug !== '') st.page.slug = slugify(slug.value);
          st.page.head_override = custom.checked ? (headEd ? headEd.getValue() : st.page.head_override ?? st.globals.head) : null;
          markDirty();
          updateTop();
          toast('Applied. Save the draft, then Publish to make it live.');
        },
      }],
    });
    if (custom.checked) headEd = codeEditor(headWrap, st.page.head_override ?? st.globals.head);
  }

  async function showHistory() {
    const revs = await api(`/pages/${st.page.id}/revisions`);
    modal({
      title: 'Page history',
      body: revs.length ? h('div', null, revs.map((r) => h('div', { class: 'row', style: { marginBottom: '6px' } },
        h('span', { class: 'grow' }, `${fmtDate(r.created_at)} · ${r.author || ''}`),
        h('button', { class: 'sm', onclick: async () => {
          if (!(await confirmDialog('Open this version as a draft? Your unsaved edits are lost. Nothing changes on the live site until you Publish.', 'Open as draft'))) return;
          if (await attempt(() => api(`/revisions/${r.id}/restore`, { method: 'POST' }))) {
            st.dirty = false;
            toast('Older version opened as a draft. Publish to make it live.');
            qs('#modal-root').replaceChildren();
            viewEditor(st.page.id);
          }
        } }, 'Open as draft')))) : h('p', { class: 'muted' }, 'No earlier versions yet. A version is stored every time you publish.'),
    });
  }

  // Someone else saved, published or discarded since this editor loaded. Returns true to overwrite.
  async function confirmOverwrite(info) {
    const who = info.draft_author ? `${info.draft_author}${info.draft_updated_at ? ` (${fmtDate(info.draft_updated_at)})` : ''}` : 'Someone else';
    const keepMine = await confirmDialog(`${who} changed this page while you were editing. Keep your version and overwrite theirs, or cancel and reload the page to see their changes?`, 'Keep mine (overwrite)', true);
    return keepMine;
  }

  // Sends a draft; on a conflict asks whether to overwrite. Returns the response, or null if the user backed off.
  async function sendDraft(path, body) {
    try {
      return await api(path, { method: 'PUT', body });
    } catch (err) {
      if (err.status !== 409) throw err;
      if (!(await confirmOverwrite(err.data || {}))) return null;
      return api(path, { method: 'PUT', body: { ...body, force: true } });
    }
  }

  // Saves the draft (page and, if changed here, the shared header/footer). Returns true on success.
  async function save() {
    collect();
    saveBtn.disabled = true;
    try {
      const body = Object.fromEntries(DRAFT_FIELDS.map((k) => [k, st.page[k]]));
      const saved = await sendDraft(`/pages/${st.page.id}/draft`, { rev: st.rev, page: body });
      if (!saved) return false;
      st.rev = saved.draft_rev;
      st.hasDraft = true;
      const g = {};
      if (st.page.header_override == null && st.globalDirty.header) g.header = st.header;
      if (st.page.footer_override == null && st.globalDirty.footer) g.footer = st.footer;
      if (Object.keys(g).length) {
        const gs = await sendDraft('/globals/draft', { rev: st.globalsRev, data: g });
        if (!gs) return false;
        st.globalsRev = gs.draft_rev;
        st.hasGlobalsDraft = true;
        st.globalsParts = [...new Set([...st.globalsParts, ...Object.keys(g)])];
        Object.assign(st.globals, g);
      }
      st.globalDirty = { header: false, footer: false };
      savedSig = sigOf();
      hist.record(savedSig);
      st.dirty = false;
      updateTop();
      renderBlocks();
      toast('Draft saved. Visitors still see the live version until you Publish.');
      return true;
    } catch (err) {
      toast(err.message, true);
      return false;
    } finally {
      saveBtn.disabled = false;
    }
  }

  async function publish() {
    if (st.dirty && !(await save())) return;
    const shared = st.hasGlobalsDraft
      ? ` This includes unpublished changes to ${layoutParts(st.globalsParts)}, which appear on every page.`
      : '';
    const what = st.live.status === 'draft' ? 'Publish this page? It becomes visible to visitors.' : 'Publish your changes? Visitors will see them straight away.';
    if (!(await confirmDialog(what + shared, 'Publish'))) return;
    st.publishing = true;
    setPublishState(publishBtn, 'busy');
    try {
      let res;
      try {
        res = await api(`/pages/${st.page.id}/publish`, { method: 'POST', body: { rev: st.rev, globals: st.hasGlobalsDraft } });
      } catch (err) {
        if (err.status !== 409 || err.data?.error !== 'conflict') throw err;
        toast('Someone else changed this page. Reloading it so you can see the latest version.', true);
        return viewEditor(st.page.id);
      }
      toast(`Published. ${pageUrl(res.slug)} is live.`);
      viewEditor(st.page.id); // reopens with nothing pending, so the button shows "Published ✓"
    } catch (err) {
      toast(err.message, true);
    } finally {
      st.publishing = false;
      updateTop();
    }
  }

  async function discard() {
    const shared = st.hasGlobalsDraft ? ` Unpublished changes to ${layoutParts(st.globalsParts)} are thrown away too.` : '';
    if (!(await confirmDialog(`Throw away all changes that are not live yet?${shared} The live page stays as it is.`, 'Discard draft', true))) return;
    if (st.hasDraft && !(await attempt(() => api(`/pages/${st.page.id}/draft`, { method: 'DELETE' })))) return;
    if (st.hasGlobalsDraft && !(await attempt(() => api('/globals/draft', { method: 'DELETE' })))) return;
    st.dirty = false;
    toast('Draft discarded');
    viewEditor(st.page.id);
  }

  async function preview() {
    if (st.dirty && !(await save())) return;
    window.open(`${pageUrl(st.live.slug)}?preview=draft`, '_blank');
  }

  async function unpublish() {
    if (!(await confirmDialog('Hide this page from visitors now? You can publish it again at any time.', 'Unpublish', true))) return;
    const res = await attempt(() => api(`/pages/${st.page.id}/unpublish`, { method: 'POST' }));
    if (!res) return;
    st.live.status = res.status;
    qs('#modal-root').replaceChildren();
    updateTop();
    toast('Page hidden from visitors');
  }

  document.onkeydown = (e) => {
    if (!location.hash.startsWith('#/edit/')) return;
    if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); save(); return; }
    // Text boxes, code editors and open dialogs keep their own Ctrl+Z.
    const t = e.target;
    const typing = t.closest?.('input, textarea, select, [contenteditable], .CodeMirror') || qs('#modal-root').children.length;
    if (!typing) undoKey(e);
  };

  if (!pagesCache.length) pagesCache = await api('/pages').catch(() => []);
  savedSig = sigOf();
  hist.reset(savedSig);
  updateTop();
  layoutFrame();
  renderBlocks();
  renderInspector();
  await renderFrame();
}

let pagesCache = [];

boot().catch((err) => {
  qs('#app').replaceChildren(h('div', { class: 'boot' }, `Could not load admin: ${err.message}`));
});
