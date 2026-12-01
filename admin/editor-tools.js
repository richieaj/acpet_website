// DOM-free helpers for the visual editor (alignment, repeated items, starter sections, free layout).

export const ALIGNS = ['start', 'center', 'end'];
const ALIGN_RE = /^text-(start|center|end|left|right)$/;

export function currentAlign(className) {
  const m = String(className || '').split(/\s+/).map((c) => /^text-(start|center|end)$/.exec(c)).find(Boolean);
  return m ? m[1] : null;
}

// Bootstrap alignment classes; choosing the current alignment again removes it.
export function withAlign(className, align) {
  const was = currentAlign(className);
  const kept = String(className || '').split(/\s+/).filter((c) => c && !ALIGN_RE.test(c));
  if (was !== align) kept.push(`text-${align}`);
  return kept.join(' ');
}

// The ancestor of el (or el) that repeats among its siblings, e.g. one column of a gallery row.
export function repeatingItem(el, stop) {
  if (el.closest?.('.cms-free')) return null;
  for (let n = el; n && n !== stop && n.parentElement; n = n.parentElement) {
    if (!n.className) continue;
    const twin = [...n.parentElement.children].some((s) => s !== n && s.tagName === n.tagName && s.className === n.className);
    const gridCol = /(^|\s)col(-|\s|$)/.test(n.className) && /(^|\s)row(\s|$)/.test(n.parentElement.className || '');
    if (twin || gridCol) return n;
  }
  return null;
}

// ---------- section reordering ----------

/** Where a dragged item lands among the other items: how many of their midpoints lie above y. */
export const dropSlot = (mids, y) => mids.filter((m) => m < y).length;

/**
 * How far each other item slides while one is dragged: items the dragged one has passed move by its
 * height into the gap it left (down if they were above it, up if they were below it).
 */
export function dragShifts(otherWasAbove, slot, height) {
  return otherWasAbove.map((above, j) => (above && j >= slot ? height : !above && j < slot ? -height : 0));
}

/**
 * Whether a dragged item goes before or after the neighbour under the pointer: by the left/right half
 * when items sit side by side (gallery rows, card grids), else by the top/bottom half.
 */
export function dropBefore(rect, x, y, sideBySide) {
  return sideBySide ? x < rect.left + rect.width / 2 : y < rect.top + rect.height / 2;
}

/** Final index when an item at `from` is dropped before (or after) the item at `over`. */
export function dropIndex(from, over, after) {
  let to = after ? over + 1 : over;
  if (from < to) to -= 1;
  return to;
}

/**
 * The column a dragged item stands for, or null. When the item is the only thing in its column (or is the
 * column), dragging it onto another column of the same row swaps the two columns, e.g. picture left, text right.
 * isRow(n): n lays its children side by side; shown(n): n's visible element children; stop(n): never climb past n.
 */
export function swapColumn(item, { isRow, shown, stop }) {
  let c = item;
  for (let p = c.parentElement; p; p = c.parentElement) {
    if (stop(p)) return null;
    const kids = shown(p);
    if (isRow(p) && kids.length > 1) return kids.includes(c) ? c : null;
    if (kids.length !== 1) return null;
    c = p;
  }
  return null;
}

export function moveItem(arr, from, to) {
  const out = arr.slice();
  out.splice(to, 0, out.splice(from, 1)[0]);
  return out;
}

// ---------- undo / redo ----------

/** Undo/redo over serialised editor states; the newest recorded state is the current one. */
export function createHistory(limit = 100) {
  let past = [];
  let future = [];
  return {
    reset(state) { past = [state]; future = []; },
    /** Adds a state after an edit; returns false when nothing changed. */
    record(state) {
      if (state === past[past.length - 1]) return false;
      past.push(state);
      if (past.length > limit + 1) past.shift();
      future = [];
      return true;
    },
    undo() {
      if (past.length < 2) return null;
      future.push(past.pop());
      return past[past.length - 1];
    },
    redo() {
      if (!future.length) return null;
      past.push(future.pop());
      return past[past.length - 1];
    },
    get canUndo() { return past.length > 1; },
    get canRedo() { return future.length > 0; },
  };
}

export function readingOrder(items) {
  return [...items].sort((a, b) => a.y - b.y || a.x - b.x);
}

export function clampPct(n, min = 0, max = 100) {
  return Math.round(Math.min(max, Math.max(min, n)) * 10) / 10;
}

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Per-breakpoint position properties. Tablet falls back to desktop; phones stack unless arranged (.cms-free-m).
export const BP = {
  d: { x: '--x', y: '--y', w: '--w', h: '--h' },
  t: { x: '--tx', y: '--ty', w: '--tw', h: '--th' },
  m: { x: '--mx', y: '--my', w: '--mw', h: '--mh' },
};
export const bpFor = (device) => (device === 'mobile' ? 'm' : device === 'tablet' ? 't' : 'd');

// Measured rects of a stacked section and its items -> percentages for an arranged layout of the same look.
export function snapshot(box, items) {
  return {
    h: clampPct((box.height / box.width) * 100, 1, 1000),
    items: items.map((r) => ({
      x: clampPct(((r.left - box.left) / box.width) * 100),
      y: clampPct(((r.top - box.top) / box.height) * 100),
      w: clampPct((r.width / box.width) * 100, 5, 100),
    })),
  };
}

// Self-contained so a free layout section needs nothing from the shared head. Phones stack items in DOM order.
// Converted sections (.cms-free-own) keep their own background; --ih keeps a piece's original height as a minimum.
// Box rules are !important because converted sections keep their theme classes (e.g. Bootstrap's py-5,
// which is itself !important); the grey background has zero specificity so a theme background wins.
export const FREE_CSS = `.cms-free{position:relative!important;height:0!important;min-height:0!important;padding:0 0 var(--h,40%)!important;box-sizing:content-box!important}
:where(.cms-free:not(.cms-free-own)){background:#eef1f5 center/cover no-repeat}
.cms-free>style{display:none}
.cms-free>.cms-free-item{position:absolute!important;left:var(--x,10%)!important;top:var(--y,10%)!important;width:var(--w,40%)!important;margin:0!important;box-sizing:border-box!important;height:auto!important;min-height:var(--ih,0)!important}
.cms-free>img.cms-free-item{height:auto}
@media (min-width: 768px) and (max-width: 1199.98px){.cms-free{padding-bottom:var(--th,var(--h,40%))!important}.cms-free>.cms-free-item{left:var(--tx,var(--x,10%))!important;top:var(--ty,var(--y,10%))!important;width:var(--tw,var(--w,40%))!important}}
@media (max-width: 767.98px){.cms-free:not(.cms-free-m){height:auto!important;padding:32px 16px!important;display:flex;flex-direction:column;gap:12px}.cms-free:not(.cms-free-m)>.cms-free-item{position:static!important;width:auto!important;max-width:100%;min-height:0!important}.cms-free.cms-free-m{padding-bottom:var(--mh,120%)!important}.cms-free.cms-free-m>.cms-free-item{left:var(--mx,var(--x,10%))!important;top:var(--my,var(--y,10%))!important;width:var(--mw,var(--w,40%))!important}}`;

// ---------- converting an existing section to free placement ----------

// Kept whole: these are one visual piece even when they contain other elements.
const ATOMIC = new Set(['A', 'BUTTON', 'IMG', 'PICTURE', 'VIDEO', 'AUDIO', 'IFRAME', 'SVG', 'svg', 'FIGURE', 'UL', 'OL', 'DL', 'TABLE', 'FORM', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'P', 'LABEL', 'SELECT', 'INPUT', 'TEXTAREA', 'HR']);

/**
 * Whether conversion looks inside an element (a layout wrapper such as a container, row or column)
 * rather than keeping it as one piece. Anything with its own visible box (background, border, shadow),
 * its own text, or a meaningful tag stays whole, so cards keep their frame.
 */
export function isWrapper({ tag, ownText, elementChildren, hasBox }) {
  return !ATOMIC.has(tag) && !ownText && elementChildren > 0 && !hasBox;
}

// Text properties copied onto a piece when removing its wrappers changed how it looks.
export const TEXT_PROPS = ['color', 'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'text-align', 'text-transform'];

export const freeItemStyle = (x, y, w) => `--x:${x}%;--y:${y}%;--w:${w}%`;

export const STARTERS = [
  {
    id: 'centered', name: 'Centered text', needsImage: false,
    html: () => '\n<section class="container py-5 text-center">\n  <h2>Your heading</h2>\n  <p>Double-click to write your text.</p>\n</section>\n',
  },
  {
    id: 'text-image', name: 'Text + image', needsImage: true,
    html: (src, alt) => `\n<section class="container py-5">\n  <div class="row align-items-center g-4">\n    <div class="col-md-6">\n      <h2>Your heading</h2>\n      <p>Double-click to write your text.</p>\n    </div>\n    <div class="col-md-6"><img class="img-fluid" src="${esc(src)}" alt="${esc(alt)}"></div>\n  </div>\n</section>\n`,
  },
  {
    // Takes a list of { url, alt }: several images can be picked at once.
    id: 'gallery', name: 'Image gallery', multiImage: true,
    html: (images) => `\n<section class="container py-5">\n  <div class="row g-3">\n${images.map((m) => `    <div class="col-md-4"><img class="img-fluid" src="${esc(m.url)}" alt="${esc(m.alt)}"></div>\n`).join('')}  </div>\n</section>\n`,
  },
  {
    // Takes the picked media item; the button text names the file type so visitors know what they get.
    id: 'download', name: 'Download', needsFile: true,
    html: (url) => {
      const ext = (String(url).match(/\.(\w+)$/)?.[1] || 'file').toUpperCase();
      return `\n<section class="container py-5 text-center">\n  <h2>Your heading</h2>\n  <p>Double-click to describe the document.</p>\n  <a class="btn btn-primary" href="${esc(url)}" download>Download ${esc(ext)}</a>\n</section>\n`;
    },
  },
  {
    id: 'free', name: 'Free layout', needsImage: false,
    html: () => `\n<section class="cms-free" style="--h:40%">\n<style>${FREE_CSS}</style>\n<h2 class="cms-free-item" style="${freeItemStyle(8, 25, 50)}">Your heading</h2>\n<p class="cms-free-item" style="${freeItemStyle(8, 50, 40)}">Drag me anywhere. Double-click to write your text.</p>\n</section>\n`,
  },
];

// ---------- per-element styles (Style tab) ----------
//
// Styles set in the Style tab live in a style map per region (section, header or footer):
//   { "<cms id>": { d: {prop: value}, t: {...}, m: {...}, hide: ['d'|'t'|'m'] } }
// The map is kept as JSON on a <style data-cms-styles> element inside the region, whose text is the
// CSS built from it, so drafts, undo, history and copying a section all carry the styles along.
// d (desktop) applies on every screen unless t (tablet) or m (phone) set their own value, like the
// free layout's breakpoints. Elements are matched by their data-cms attribute.

export const STYLE_MEDIA = { t: '(min-width: 768px) and (max-width: 1199.98px)', m: '(max-width: 767.98px)' };
const HIDE_MEDIA = { d: '(min-width: 1200px)', ...STYLE_MEDIA };

// Every property the Style tab can set, and what its values may look like.
const LEN = /^-?\d+(\.\d+)?(px|%|em|rem|vw|vh)?$|^auto$|^0$/;
const COLOR = /^#[0-9a-f]{3,8}$|^(rgb|hsl)a?\([\d\s.,%/]+\)$|^transparent$/i;
const STYLE_RULES = {
  color: COLOR,
  'background-color': COLOR,
  'border-color': COLOR,
  'font-size': LEN,
  'font-weight': /^[1-9]00$|^normal$|^bold$/,
  'font-style': /^(normal|italic)$/,
  'text-align': /^(left|center|right|justify)$/,
  'line-height': /^\d+(\.\d+)?(px|em|rem|%)?$|^normal$/,
  'letter-spacing': LEN,
  'text-transform': /^(none|uppercase|lowercase|capitalize)$/,
  'text-decoration': /^(none|underline|line-through)$/,
  'margin-top': LEN, 'margin-right': LEN, 'margin-bottom': LEN, 'margin-left': LEN,
  'padding-top': LEN, 'padding-right': LEN, 'padding-bottom': LEN, 'padding-left': LEN,
  width: LEN, 'max-width': LEN, height: LEN, 'min-height': LEN,
  'border-width': LEN,
  'border-style': /^(none|solid|dashed|dotted|double)$/,
  'border-radius': /^\d+(\.\d+)?(px|%)$|^0$/,
  'box-shadow': /^none$|^(-?\d+(\.\d+)?(px)?\s+){2,4}rgba?\([\d\s.,%]+\)$/,
  'object-fit': /^(cover|contain|fill|none|scale-down)$/,
  'aspect-ratio': /^auto$|^\d+(\.\d+)?\s*\/\s*\d+(\.\d+)?$/,
  opacity: /^(0(\.\d+)?|1(\.0+)?)$/,
  // Free placement of single items (see withFreePlacement).
  position: /^(static|relative|absolute)$/,
  left: LEN,
  top: LEN,
  'z-index': /^-?\d{1,4}$/,
  'overflow-x': /^(visible|clip|hidden)$/,
  // Which part of a cropped picture shows (the reframe tool): "x% y%".
  'object-position': /^\d{1,3}(\.\d+)?% \d{1,3}(\.\d+)?%$/,
  'background-position': /^\d{1,3}(\.\d+)?% \d{1,3}(\.\d+)?%$/,
};
export const STYLE_PROPS = Object.keys(STYLE_RULES);

// Choices offered in the Style tab.
export const SHADOWS = {
  None: 'none',
  Soft: '0 2px 8px rgba(0,0,0,.10)',
  Medium: '0 6px 20px rgba(0,0,0,.14)',
  Strong: '0 14px 40px rgba(0,0,0,.22)',
};
// The site theme's own colours (from child-theme.css), then neutrals.
export const SWATCHES = ['#c4122f', '#ad001d', '#0d3862', '#55565a', '#000000', '#ffffff', '#f8f9f8', '#ededed'];

/** The value if prop is allowed and value looks right, else null. Keeps CSS (and </style>) out of values. */
export function cleanStyleValue(prop, value) {
  const v = String(value ?? '').trim();
  return STYLE_RULES[prop] && v.length <= 80 && STYLE_RULES[prop].test(v) ? v : null;
}

export const cssId = (id) => String(id).replace(/[^a-z0-9_-]/gi, '');
const sel = (id) => `[data-cms="${cssId(id)}"][data-cms="${cssId(id)}"]`;

/** CSS for a style map. Hidden elements stay visible but faded inside the editor (html.cms-editing). */
export function cssFromMap(map) {
  const out = [];
  const media = { t: [], m: [] };
  const decls = (props) => Object.entries(props || {})
    .map(([p, v]) => [p, cleanStyleValue(p, v)])
    .filter(([, v]) => v != null)
    .map(([p, v]) => `${p}:${v}!important`)
    .join(';');
  for (const [id, entry] of Object.entries(map || {})) {
    // A desktop placement that phones (and maybe tablets) skip is only emitted for the bigger screens,
    // so the skipped devices keep the item exactly as the theme draws it (no width:auto guesswork).
    const flow = (bp) => entry?.[bp]?.position === 'static';
    const scope = entry?.d?.position === 'absolute' && flow('m') ? (flow('t') ? 1200 : 768) : 0;
    for (const bp of ['d', 't', 'm']) {
      let props = { ...entry?.[bp] };
      if (scope) {
        if (bp === 'd') {
          const placed = Object.fromEntries(PLACE_PROPS.filter((p) => p in props).map((p) => [p, props[p]]));
          PLACE_PROPS.forEach((p) => delete props[p]);
          const d = decls(placed);
          if (d) out.push(`@media (min-width: ${scope}px){${sel(id)}{${d}}}`);
        } else if (flow(bp)) {
          delete props.position;
          if (props.width === 'auto') delete props.width;
        }
      }
      const decl = decls(props);
      if (!decl) continue;
      (bp === 'd' ? out : media[bp]).push(`${sel(id)}{${decl}}`);
    }
    for (const bp of entry?.hide || []) {
      if (!HIDE_MEDIA[bp]) continue;
      out.push(`@media ${HIDE_MEDIA[bp]}{html:not(.cms-editing) ${sel(id)}{display:none!important}html.cms-editing ${sel(id)}{opacity:.35!important;outline:1px dashed #8a5300!important}}`);
    }
  }
  for (const bp of ['t', 'm']) if (media[bp].length) out.push(`@media ${STYLE_MEDIA[bp]}{${media[bp].join('')}}`);
  return out.join('\n');
}

/** The value an element shows on a device: its own, else the one it inherits (phone ← tablet ← desktop). */
export function effectiveStyle(entry, bp, prop) {
  const order = bp === 'm' ? ['m', 't', 'd'] : bp === 't' ? ['t', 'd'] : ['d'];
  for (const b of order) if (entry?.[b]?.[prop] != null) return { value: entry[b][prop], from: b };
  return null;
}

/** A copy of map with prop set (or removed when value is empty/invalid) for one element and device. */
export function withStyle(map, id, bp, prop, value) {
  const next = structuredClone(map || {});
  const entry = next[id] || (next[id] = {});
  const v = value === '' || value == null ? null : cleanStyleValue(prop, value);
  if (v == null) { if (entry[bp]) delete entry[bp][prop]; } else (entry[bp] || (entry[bp] = {}))[prop] = v;
  if (entry[bp] && !Object.keys(entry[bp]).length) delete entry[bp];
  if (entry.hide && !entry.hide.length) delete entry.hide;
  if (!Object.keys(entry).length) delete next[id];
  return next;
}

/** A copy of map with the element hidden or shown on one device. */
export function withHidden(map, id, bp, hidden) {
  const next = structuredClone(map || {});
  const entry = next[id] || (next[id] = {});
  const set = new Set(entry.hide || []);
  if (hidden) set.add(bp); else set.delete(bp);
  if (set.size) entry.hide = [...set].sort(); else delete entry.hide;
  if (!Object.keys(entry).length) delete next[id];
  return next;
}

/** Reads a style map from its JSON, dropping anything malformed. */
export function parseStyleMap(json) {
  try {
    const m = JSON.parse(json || '{}');
    return m && typeof m === 'object' && !Array.isArray(m) ? m : {};
  } catch { return {}; }
}

// ---------- free placement of single items ----------
// An item placed freely is position:absolute inside its section: left and width in % of the section
// (they follow the screen width), top in px (a section's height follows its content, so % would drift).
// Placing it on desktop places it on desktops only; tablets and phones keep it in normal flow unless arranged too.

// Height is included: resizing a placed picture sets it, and phones (in flow) keep the theme's own size.
const PLACE_PROPS = ['position', 'left', 'top', 'width', 'height', 'z-index'];

/** Whether the item is placed freely on this device (its own setting or one it inherits). */
export const isFreePlaced = (entry, bp) => effectiveStyle(entry, bp, 'position')?.value === 'absolute';

/** Map with the item placed freely on bp at x% from the left, y px from the top, w% wide. */
// Pictures and media pass px (width in pixels) so they keep their shape on every screen; text boxes
// use % of the section so they reflow with it.
export function withFreePlacement(map, id, bp, { x, y, w, px = null }) {
  let next = map;
  const width = px != null ? `${Math.max(8, Math.round(px))}px` : `${clampPct(w, 2, 100)}%`;
  for (const [p, v] of [['position', 'absolute'], ['left', `${clampPct(x, -50, 100)}%`], ['top', `${Math.round(y)}px`], ['width', width]]) {
    next = withStyle(next, id, bp, p, v);
  }
  // Tablets and phones stay in normal flow unless they have their own placement: desktop positions
  // rarely fit narrower screens (items would overflow sideways or overlap).
  if (bp === 'd') {
    for (const b of ['t', 'm']) {
      if (next[id]?.[b]?.position !== 'absolute') next = withStyle(withStyle(next, id, b, 'position', 'static'), id, b, 'width', 'auto');
    }
  }
  return next;
}

/** Map with the item back in normal flow on bp. */
export function withoutFreePlacement(map, id, bp) {
  let next = map;
  for (const p of PLACE_PROPS) next = withStyle(next, id, bp, p, '');
  if (bp === 'd') {
    // Drop the phone/tablet "normal flow" overrides that only existed because desktop was placed.
    for (const b of ['t', 'm']) {
      if (next[id]?.[b]?.position === 'static') { next = withStyle(withStyle(next, id, b, 'position', ''), id, b, 'width', ''); }
    }
  } else if (isFreePlaced(next[id], bp)) {
    // Still placed through desktop (or tablet): say "normal flow" for this device explicitly.
    next = withStyle(withStyle(next, id, bp, 'position', 'static'), id, bp, 'width', 'auto');
  }
  return next;
}

// ---------- reframing a cropped picture ----------
// A picture shown with object-fit/background-size "cover" is bigger than its frame; object-position
// (or background-position) x% y% picks which part shows: 0% = left/top edge, 100% = right/bottom edge.

/** How far a covering picture overflows its frame, in px: [x, y]. */
export function coverOverflow(natW, natH, boxW, boxH) {
  if (!natW || !natH) return [0, 0];
  const s = Math.max(boxW / natW, boxH / natH);
  return [natW * s - boxW, natH * s - boxH];
}

/** The new position % after dragging the picture by delta px (dragging right shows more of its left). */
export const shiftFocus = (pct, delta, overflow) => (overflow > 0.5 ? clampPct(pct - (delta / overflow) * 100) : pct);

// --- alignment guides while dragging (like Wix/Figma) ---

/**
 * Where a dragged box should snap, and which guide lines to show.
 * rect: the box where the pointer would put it; frame: the section it is placed in; others: boxes to line up with
 * (all {left, top, width, height}, same coordinates). Its left edge, centre or right edge snaps to the section's
 * edges and centre or to the other boxes' edges and centres when within tol px; the same for top, middle, bottom.
 * Returns { dx, dy } to add to the move, and lines [{ axis: 'x'|'y', at, from, to, centre }] (centre: the section's middle).
 */
export function snapGuides(rect, frame, others = [], tol = 6) {
  const pts = (r, axis) => {
    const a = axis === 'x' ? r.left : r.top;
    const s = axis === 'x' ? r.width : r.height;
    return [a, a + s / 2, a + s];
  };
  const span = (r, axis) => (axis === 'x' ? [r.top, r.top + r.height] : [r.left, r.left + r.width]);
  const out = { dx: 0, dy: 0, lines: [] };
  for (const axis of ['x', 'y']) {
    // The section's centre first: on a tie it wins, as it is what people line up with most.
    const targets = [{ at: pts(frame, axis)[1], r: frame, centre: true }, ...[0, 2].map((i) => ({ at: pts(frame, axis)[i], r: frame }))];
    for (const o of others) for (const at of pts(o, axis)) targets.push({ at, r: o });
    let best = null;
    for (const t of targets) for (const p of pts(rect, axis)) {
      const d = t.at - p;
      if (Math.abs(d) <= tol && (!best || Math.abs(d) < Math.abs(best.d) - 0.01)) best = { d, t };
    }
    if (!best) continue;
    out[axis === 'x' ? 'dx' : 'dy'] = best.d;
    // Every target the snapped box now touches gets a line, spanning both boxes.
    const moved = axis === 'x' ? { ...rect, left: rect.left + best.d } : { ...rect, top: rect.top + best.d };
    const seen = new Set();
    for (const t of targets) {
      if (seen.has(Math.round(t.at)) || !pts(moved, axis).some((p) => Math.abs(p - t.at) < 0.5)) continue;
      seen.add(Math.round(t.at));
      const [a1, a2] = span(t.r, axis);
      const [b1, b2] = span(moved, axis);
      out.lines.push({ axis, at: t.at, from: Math.min(a1, b1), to: Math.max(a2, b2), centre: !!t.centre });
    }
  }
  return out;
}
