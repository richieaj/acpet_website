// Widget catalogue for the editor's left panel. Each widget is plain markup in the site's own style
// (Bootstrap 5 classes and the theme's acpet-* buttons), so it looks like the rest of the site.
//
//   ask:   what the editor asks for before inserting ('image', 'video', 'embed', 'html', 'columns')
//   block: inserts a new section rather than an item inside one
//   html:  builds the markup from the answer

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Column layouts as Bootstrap spans (12 = full width). Tablets and desktops use the split; phones stack.
export const COLUMN_PRESETS = {
  '1': [12],
  '½ ½': [6, 6],
  '⅓ ⅓ ⅓': [4, 4, 4],
  '¼ ¼ ¼ ¼': [3, 3, 3, 3],
  '⅔ ⅓': [8, 4],
  '⅓ ⅔': [4, 8],
  '6 × ⅙': [2, 2, 2, 2, 2, 2],
};

export const columnsHtml = (spans) => `<div class="row g-4">${spans.map((n) => `<div class="col-12 col-md-${n}"></div>`).join('')}</div>`;

export const WIDGET_GROUPS = ['Layout', 'Basic', 'Content', 'Media', 'Interactive', 'People & lists', 'Site'];

export const WIDGETS = [
  { id: 'section', name: 'Section', group: 'Layout', icon: '▭', block: true, hint: 'A new empty section to fill with widgets',
    html: () => '<section class="container py-5"></section>' },
  { id: 'columns', name: 'Columns', group: 'Layout', icon: '▥', ask: 'columns', hint: 'Side-by-side columns; phones stack them',
    html: (spans) => columnsHtml(spans || [6, 6]) },
  { id: 'spacer', name: 'Spacer', group: 'Layout', icon: '↕', hint: 'Empty space; set its height in Style',
    html: () => '<div class="cms-spacer" style="height:48px" aria-hidden="true"></div>' },
  { id: 'divider', name: 'Divider', group: 'Layout', icon: '―', hint: 'A horizontal line',
    html: () => '<hr class="my-4">' },
  { id: 'heading', name: 'Heading', group: 'Basic', icon: 'H', type: true,
    html: () => '<h2>Your heading</h2>' },
  { id: 'text', name: 'Text', group: 'Basic', icon: '¶', type: true,
    html: () => '<p>Write your text here.</p>' },
  { id: 'image', name: 'Image', group: 'Basic', icon: '▣', ask: 'image',
    html: (m) => `<img class="img-fluid" src="${esc(m.url)}" alt="${esc(m.alt || '')}">` },
  { id: 'button', name: 'Button', group: 'Basic', icon: '⬭', hint: 'A link styled as the site\'s red button',
    html: () => '<a class="acpet-red-btn d-inline-block" href="#">Learn more</a>' },
  { id: 'icon', name: 'Icon', group: 'Basic', icon: '★', ask: 'icon', hint: 'An icon from Font Awesome; size and colour it in Style',
    html: (ic) => `<div class="cms-icon fs-1"><i class="${esc(iconClass(ic.name, ic.style))}" aria-hidden="true"></i></div>` },
  { id: 'links', name: 'Link list', group: 'Basic', icon: '☰', hint: 'A list of links',
    html: () => '<ul class="list-unstyled"><li class="mb-2"><a href="#">First link</a></li><li class="mb-2"><a href="#">Second link</a></li><li class="mb-2"><a href="#">Third link</a></li></ul>' },
  { id: 'video', name: 'Video', group: 'Media', icon: '▶', ask: 'video', hint: 'A video file, or a YouTube or Vimeo link',
    html: (v) => (v.file
      ? `<video class="w-100" src="${esc(v.file)}" controls playsinline></video>`
      : `<div class="ratio ratio-16x9"><iframe src="${esc(v.embed)}" title="Video" allowfullscreen loading="lazy"></iframe></div>`) },
  { id: 'embed', name: 'Embed', group: 'Media', icon: '⧉', ask: 'embed', hint: 'A map, form, chart or any page that allows embedding',
    html: (v) => (v.code ? v.code : `<div class="ratio ratio-16x9"><iframe src="${esc(v.url)}" title="Embedded content" loading="lazy" allowfullscreen></iframe></div>`) },
  { id: 'html', name: 'Custom HTML', group: 'Media', icon: '</>', ask: 'html', hint: 'Your own HTML code',
    html: (code) => code },
  { id: 'form', name: 'Form', group: 'Interactive', icon: '✉', ask: 'form', hint: 'A contact or other form built on the Forms page. Works inside a Popup too',
    html: (f) => formMarkerHtml(f.id, f.html) },
  { id: 'popup', name: 'Popup', group: 'Interactive', icon: '❐', hint: 'A window that opens over the page: from any link or button, or when the page loads',
    html: () => popupHtml(`popup-${Math.random().toString(36).slice(2, 8)}`, 'Popup') },
  { id: 'slider', name: 'Image slider', group: 'Interactive', icon: '⇆', ask: 'images', hint: 'Pictures that slide, with arrows, dots and autoplay',
    html: (imgs) => sliderHtml(uid('slider'), imgs) },
  { id: 'gallery', name: 'Gallery', group: 'Media', icon: '▦', ask: 'images', hint: 'A grid of pictures that open large when clicked',
    html: (imgs) => galleryHtml(uid('gallery'), imgs) },
  { id: 'logos', name: 'Logo strip', group: 'Media', icon: '⋯', ask: 'images', hint: 'Partner logos scrolling past continuously',
    html: (imgs) => logosHtml(imgs) },
  { id: 'tabs', name: 'Tabs', group: 'Interactive', icon: '⊟', hint: 'Content split into tabs',
    html: () => tabsHtml(uid('tabs')) },
  { id: 'accordion', name: 'Accordion / FAQ', group: 'Interactive', icon: '☷', hint: 'Questions or headings that open to show more',
    html: () => accordionHtml(uid('acc')) },
  { id: 'counter', name: 'Counter', group: 'Interactive', icon: '#', hint: 'A number that counts up when it comes into view',
    html: () => counterHtml() },
  { id: 'progress', name: 'Progress bar', group: 'Interactive', icon: '▰', hint: 'A labelled bar showing a percentage',
    html: () => progressHtml() },
  { id: 'countdown', name: 'Countdown', group: 'Interactive', icon: '⏱', hint: 'Days, hours, minutes and seconds to a date',
    html: () => countdownHtml(new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 16)) },
  { id: 'timeline', name: 'Timeline', group: 'Interactive', icon: '┆', hint: 'Dated milestones, one under another',
    html: () => timelineHtml() },
  { id: 'iconbox', name: 'Icon boxes', group: 'Content', icon: '◈', hint: 'Icons with a title and text, side by side',
    html: () => iconBoxesHtml() },
  { id: 'card', name: 'Cards', group: 'Content', icon: '▤', ask: 'images', hint: 'Picture, title, text and button; one card per picture chosen',
    html: (imgs) => cardsHtml(imgs) },
  { id: 'iconlist', name: 'Icon list', group: 'Content', icon: '✓', hint: 'A list with an icon before each line',
    html: () => iconListHtml() },
  { id: 'cta', name: 'Call to action', group: 'Content', icon: '➜', hint: 'A coloured banner with a heading and a button',
    html: () => ctaHtml() },
  { id: 'quote', name: 'Quote', group: 'Content', icon: '❝', hint: 'A quote or testimonial with who said it',
    html: () => quoteHtml() },
  { id: 'alert', name: 'Notice', group: 'Content', icon: '!', hint: 'A coloured notice box: information, good news, attention or important',
    html: () => alertHtml() },
  { id: 'flip', name: 'Flip box', group: 'Content', icon: '⟲', hint: 'A box that turns over to show more when pointed at or tapped',
    html: () => flipHtml() },
  { id: 'team', name: 'Team members', group: 'People & lists', icon: '☺', ask: 'images', hint: 'Photo, name, role, short bio and contact links; one per photo chosen',
    html: (imgs) => teamCardsHtml(imgs) },
  { id: 'logogrid', name: 'Logo grid', group: 'People & lists', icon: '▦', ask: 'images', hint: 'Partner logos in a tidy grid',
    html: (imgs) => logoGridHtml(imgs) },
  { id: 'reports', name: 'Report cards', group: 'People & lists', icon: '▥', ask: 'images', hint: 'Cover, date, title and authors, like the Reports page; one per cover chosen',
    html: (imgs) => reportCardsHtml(imgs) },
  { id: 'news', name: 'News cards', group: 'People & lists', icon: '☰', hint: 'Outlet, headline and authors, like the Media Coverage page',
    html: () => newsCardsHtml() },
  { id: 'document', name: 'Document', group: 'Media', icon: '⎙', ask: 'file', hint: 'A download card for a PDF or other file',
    html: (m) => documentHtml(m) },
  { id: 'social', name: 'Social icons', group: 'Site', icon: '@', hint: 'Links to ACPET\'s social media pages',
    html: () => socialHtml() },
  { id: 'share', name: 'Share buttons', group: 'Site', icon: '⇪', hint: 'Share this page on LinkedIn, X, Facebook, WhatsApp or by email',
    html: () => shareHtml() },
  { id: 'breadcrumbs', name: 'Breadcrumbs', group: 'Site', icon: '›', hint: 'Home › … › this page, in the site\'s style',
    html: () => breadcrumbsHtml() },
  { id: 'search', name: 'Search box', group: 'Site', icon: '⌕', hint: 'Searches the whole site',
    html: () => searchHtml() },
  { id: 'table', name: 'Table', group: 'Site', icon: '▦', hint: 'Rows and columns; add or remove them in the Content tab',
    html: () => tableHtml() },
];

const uid = (p) => `${p}-${Math.random().toString(36).slice(2, 8)}`;

// Bootstrap needs a popup directly in <body>: inside the theme's animated sections it would open behind its
// backdrop, clipped. This moves it there as the page loads (scripts never run in the editor).
export const POPUP_MOVER = '<script data-popup-mover>document.body.appendChild(document.currentScript.parentNode);</script>';

// A Bootstrap 5 modal (the site loads Bootstrap). The editor shows it inline; visitors see it when opened.
export const popupHtml = (id, name) => `<div class="modal fade cms-popup" id="${esc(id)}" tabindex="-1" aria-labelledby="${esc(id)}-title" aria-hidden="true" data-popup-name="${esc(name)}"><div class="modal-dialog modal-dialog-centered modal-lg"><div class="modal-content"><div class="modal-header border-0"><h2 class="modal-title h4" id="${esc(id)}-title">Popup title</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button></div><div class="modal-body"><p>Write your text here, or drop widgets in.</p></div></div></div>${POPUP_MOVER}</div>`;

// "Open when the page loads": a one-line script kept inside the popup (scripts only run on the live page).
export const popupAutoScript = (id) => `<script data-popup-autoshow>document.addEventListener('DOMContentLoaded',function(){var m=document.getElementById('${String(id).replace(/[^a-z0-9-]/gi, '')}');if(m&&window.bootstrap)bootstrap.Modal.getOrCreateInstance(m).show();});</script>`;

// ---------- columns: one Bootstrap span per device ----------
// Phone = col-N, tablet = col-md-N, desktop = col-xl-N (the editor's 1200px desktop breakpoint).
const INFIX = { m: '', t: 'md', d: 'xl' };
// Where each device reads its span from when it has none of its own (Bootstrap is mobile-first).
const FALLBACK = { m: [''], t: ['md', 'sm', ''], d: ['xl', 'lg', 'md', 'sm', ''] };
const spanRe = (infix) => new RegExp(`(?:^|\\s)col-${infix ? `${infix}-` : ''}(\\d{1,2}|auto)(?=\\s|$)`);

export const isColumn = (className) => /(?:^|\s)col(?:-(?:sm|md|lg|xl|xxl))?(?:-(?:\d{1,2}|auto))?(?=\s|$)/.test(className || '');

/** The column span a device shows (1–12), following Bootstrap's mobile-first fallback; null = auto/equal. */
export function columnSpan(className, bp) {
  for (const infix of FALLBACK[bp]) {
    const m = spanRe(infix).exec(className || '');
    if (m) return m[1] === 'auto' ? null : Number(m[1]);
  }
  return bp === 'm' ? 12 : null;
}

/** className with the device's span set to n (1–12). */
export function withColumnSpan(className, bp, n) {
  const infix = INFIX[bp];
  const cls = String(className || '').replace(new RegExp(`(^|\\s)col-${infix ? `${infix}-` : ''}(\\d{1,2}|auto)(?=\\s|$)`, 'g'), '$1').replace(/\s+/g, ' ').trim();
  return `${cls} col-${infix ? `${infix}-` : ''}${Math.min(12, Math.max(1, Math.round(n)))}`.trim();
}

// ---------- icons (Font Awesome 6, as loaded by the site) ----------

const STYLE_CLASS = { s: 'fa-solid', r: 'fa-regular', b: 'fa-brands' };
const STYLE_OF = { 'fa-solid': 's', fas: 's', fa: 's', 'fa-regular': 'r', far: 'r', 'fa-brands': 'b', fab: 'b' };
// fa-* classes that change how an icon looks rather than which icon it is.
const MODIFIER = /^fa-(solid|regular|brands|light|thin|duotone|sharp|fw|2xs|xs|sm|lg|xl|2xl|\d{1,2}x|spin|spin-pulse|spin-reverse|pulse|beat|beat-fade|fade|bounce|flip|shake|border|pull-left|pull-right|inverse|rotate-\d+|rotate-by|flip-horizontal|flip-vertical|flip-both|stack|stack-1x|stack-2x|ul|li|width-auto)$/;

export const iconClass = (name, style = 's') => `${STYLE_CLASS[style] || STYLE_CLASS.s} fa-${String(name).replace(/[^a-z0-9-]/g, '')}`;

/** The icon a class list shows: { name, style } or null. */
export function readIcon(className) {
  const tokens = String(className || '').split(/\s+/);
  const style = tokens.map((t) => STYLE_OF[t]).find(Boolean);
  const name = tokens.find((t) => t.startsWith('fa-') && !MODIFIER.test(t));
  return style && name ? { name: name.slice(3), style } : null;
}

/** className showing another icon; other classes (sizes, spacing) stay. */
export function withIcon(className, name, style) {
  const keep = String(className || '').split(/\s+/).filter((t) => t && !STYLE_OF[t] && !(t.startsWith('fa-') && !MODIFIER.test(t)));
  return [iconClass(name, style), ...keep].join(' ');
}

// ---------- links ----------

/**
 * A link address from what was typed, or null if it is not one: site paths, #anchors, web
 * addresses, email and phone. Anything else (javascript:, data:…) is refused.
 */
export function cleanHref(kind, value) {
  const v = String(value || '').trim();
  if (!v) return null;
  if (kind === 'email') return /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(v.replace(/^mailto:/i, '')) ? `mailto:${v.replace(/^mailto:/i, '')}` : null;
  if (kind === 'phone') { const d = v.replace(/^tel:/i, '').replace(/[^\d+]/g, ''); return d.length >= 5 ? `tel:${d}` : null; }
  if (/^[/#]/.test(v) && !v.startsWith('//')) return v;
  if (/^https?:\/\/\S+$/i.test(v)) return v;
  if (/^(mailto|tel):\S+$/i.test(v)) return v;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(v)) return `https://${v}`;
  return null;
}

// ---------- interactive and media widgets ----------
// All use Bootstrap 5 (already on the site) through its data attributes, so they need no scripts,
// except the counter and countdown, which carry a one-line script that only runs on the live page.
// data-cms-widget marks the root, so the editor can offer "+ Add item" and keep ids and indexes right.

const img = (m, extra = '') => `<img src="${esc(m.url)}" alt="${esc(m.alt || '')}"${extra}>`;

export const slideHtml = (m, active) => `<div class="carousel-item${active ? ' active' : ''}">${img(m, ' class="d-block w-100"')}</div>`;
const dotHtml = (id, i) => `<button type="button" data-bs-target="#${id}" data-bs-slide-to="${i}"${i ? '' : ' class="active" aria-current="true"'} aria-label="Slide ${i + 1}"></button>`;
const arrows = (id) => `<button class="carousel-control-prev" type="button" data-bs-target="#${id}" data-bs-slide="prev"><span class="carousel-control-prev-icon" aria-hidden="true"></span><span class="visually-hidden">Previous</span></button><button class="carousel-control-next" type="button" data-bs-target="#${id}" data-bs-slide="next"><span class="carousel-control-next-icon" aria-hidden="true"></span><span class="visually-hidden">Next</span></button>`;

// Every slide gets the same shape (--cms-ratio) and its picture fills it, so pictures of different sizes don't make the slider jump.
export const SLIDER_CSS = '.cms-slider .carousel-item img{width:100%;aspect-ratio:var(--cms-ratio,16/9);object-fit:cover}.cms-slider.cms-fit-whole .carousel-item img{object-fit:contain;background:#000}';
export const SLIDER_RATIOS = [['16/9', 'Wide 16:9'], ['3/1', 'Banner 3:1'], ['4/3', '4:3'], ['1/1', 'Square']];
export const sliderHtml = (id, imgs) => `<div id="${id}" class="carousel slide cms-slider" data-cms-widget="slider" data-bs-ride="carousel" data-bs-interval="5000" style="--cms-ratio:16/9"><style>${SLIDER_CSS}</style><div class="carousel-indicators">${imgs.map((_, i) => dotHtml(id, i)).join('')}</div><div class="carousel-inner">${imgs.map((m, i) => slideHtml(m, i === 0)).join('')}</div>${arrows(id)}</div>`;

export const galleryItemHtml = (m) => `<div class="col-6 col-md-4"><a href="#" class="d-block" data-bs-toggle="modal">${img(m, ' class="img-fluid w-100" style="aspect-ratio:1/1;object-fit:cover"')}</a></div>`;
// The lightbox (a modal with a slider) is rebuilt from the grid by the editor (syncGallery), so only the grid is edited.
export const galleryHtml = (id, imgs) => `<div class="cms-gallery" data-cms-widget="gallery" data-gallery="${id}"><div class="row g-3">${imgs.map(galleryItemHtml).join('')}</div><div class="modal fade" id="${id}-m" tabindex="-1" aria-label="Gallery" aria-hidden="true"><div class="modal-dialog modal-dialog-centered modal-xl"><div class="modal-content bg-dark border-0"><button type="button" class="btn-close btn-close-white ms-auto m-2" data-bs-dismiss="modal" aria-label="Close"></button><div id="${id}-c" class="carousel slide"><div class="carousel-inner"></div>${arrows(`${id}-c`)}</div></div></div>${POPUP_MOVER}</div></div>`;

// Logos scroll by a CSS animation over the list shown twice (the copy is hidden from screen readers).
export const LOGOS_CSS = '.cms-logos{overflow:hidden}.cms-logos-track{display:flex;gap:48px;align-items:center;width:max-content;animation:cms-logos 30s linear infinite}.cms-logos-track img{height:64px;width:auto;max-width:none}@keyframes cms-logos{to{transform:translateX(-50%)}}@media (prefers-reduced-motion:reduce){.cms-logos-track{animation:none;flex-wrap:wrap;width:auto}}';
export const logosHtml = (imgs) => `<div class="cms-logos py-3" data-cms-widget="logos"><style>${LOGOS_CSS}</style><div class="cms-logos-track">${imgs.map((m) => img(m)).join('')}${imgs.map((m) => img({ url: m.url }, ' aria-hidden="true"')).join('')}</div></div>`;

export const tabsHtml = (id) => `<div data-cms-widget="tabs"><ul class="nav nav-tabs" role="tablist">${[1, 2].map((n) => `<li class="nav-item" role="presentation"><button class="nav-link${n === 1 ? ' active' : ''}" id="${id}-${n}-tab" data-bs-toggle="tab" data-bs-target="#${id}-${n}" type="button" role="tab" aria-controls="${id}-${n}" aria-selected="${n === 1}">Tab ${n}</button></li>`).join('')}</ul><div class="tab-content pt-3">${[1, 2].map((n) => `<div class="tab-pane fade${n === 1 ? ' show active' : ''}" id="${id}-${n}" role="tabpanel" aria-labelledby="${id}-${n}-tab" tabindex="0"><p>Content of tab ${n}.</p></div>`).join('')}</div></div>`;

export const accordionHtml = (id) => `<div class="accordion" id="${id}" data-cms-widget="accordion">${[1, 2, 3].map((n) => `<div class="accordion-item"><h3 class="accordion-header" id="${id}-h${n}"><button class="accordion-button${n === 1 ? '' : ' collapsed'}" type="button" data-bs-toggle="collapse" data-bs-target="#${id}-c${n}" aria-expanded="${n === 1}" aria-controls="${id}-c${n}">Question ${n}</button></h3><div id="${id}-c${n}" class="accordion-collapse collapse${n === 1 ? ' show' : ''}" aria-labelledby="${id}-h${n}" data-bs-parent="#${id}"><div class="accordion-body"><p>The answer.</p></div></div></div>`).join('')}</div>`;

// Counts from 0 to the number written in the element (prefix/suffix such as "+" or "%" kept) once visible.
const COUNTER_JS = "(function(s){var e=s.parentNode.querySelector('[data-count]'),t=e.textContent,m=t.match(/[\\d,.]+/);if(!m||!('IntersectionObserver' in window))return;var n=parseFloat(m[0].replace(/,/g,'')),d=(m[0].split('.')[1]||'').length;new IntersectionObserver(function(x,o){if(!x[0].isIntersecting)return;o.disconnect();var t0=performance.now();(function f(now){var p=Math.min(1,(now-t0)/1500);e.textContent=t.replace(m[0],(n*p).toLocaleString('en-IN',{minimumFractionDigits:d,maximumFractionDigits:d}));if(p<1)requestAnimationFrame(f)})(t0)}).observe(e)})(document.currentScript)";
export const counterHtml = () => `<div class="cms-counter text-center" data-cms-widget="counter"><div class="display-5 fw-bold" data-count>250+</div><div class="text-muted">People reached</div><script>${COUNTER_JS}</script></div>`;

export const progressHtml = (label = 'Progress', value = 75) => `<div class="cms-progress mb-3" data-cms-widget="progress"><div class="d-flex justify-content-between mb-1"><span>${esc(label)}</span><span data-progress-label>${value}%</span></div><div class="progress" role="progressbar" aria-label="${esc(label)}" aria-valuenow="${value}" aria-valuemin="0" aria-valuemax="100"><div class="progress-bar" style="width:${value}%;background:#c4122f"></div></div></div>`;

const COUNTDOWN_JS = "(function(s){var r=s.parentNode,end=new Date(r.getAttribute('data-date')).getTime();function u(){var l=Math.max(0,end-Date.now())/1e3,v={d:l/86400,h:l/3600%24,m:l/60%60,s:l%60};for(var k in v){var e=r.querySelector('[data-cd='+k+']');if(e)e.textContent=String(Math.floor(v[k])).padStart(2,'0')}if(l>0)setTimeout(u,1000)}u()})(document.currentScript)";
export const countdownHtml = (date) => `<div class="cms-countdown text-center" data-cms-widget="countdown" data-date="${esc(date)}"><div class="d-flex gap-4 justify-content-center">${[['d', 'Days'], ['h', 'Hours'], ['m', 'Minutes'], ['s', 'Seconds']].map(([k, l]) => `<div><div class="display-6 fw-bold" data-cd="${k}">00</div><div class="small text-muted">${l}</div></div>`).join('')}</div><script>${COUNTDOWN_JS}</script></div>`;

export const TIMELINE_CSS = '.cms-timeline{position:relative;padding-left:28px;border-left:2px solid #c4122f}.cms-tl-item{position:relative;padding-bottom:24px}.cms-tl-item::before{content:"";position:absolute;left:-36px;top:4px;width:14px;height:14px;border-radius:50%;background:#fff;border:3px solid #c4122f}.cms-tl-date{font-weight:700;color:#c4122f}';
export const timelineItemHtml = (date, title) => `<div class="cms-tl-item"><div class="cms-tl-date">${esc(date)}</div><h3 class="h5">${esc(title)}</h3><p>Describe what happened.</p></div>`;
export const timelineHtml = () => `<div class="cms-timeline" data-cms-widget="timeline"><style>${TIMELINE_CSS}</style>${timelineItemHtml('2024', 'First milestone')}${timelineItemHtml('2025', 'Next milestone')}</div>`;

// ---------- content widgets ----------
// Repeating ones (cards, lists, rows) are data-cms-widget roots, so "+ Add" copies the last item.
// Report, news and breadcrumb widgets reuse the theme's own markup inside the containers its CSS is scoped to.

const RED = '#c4122f';
const fa = (cls, extra = '') => `<i class="${cls}"${extra} aria-hidden="true"></i>`;
const pick = (imgs, i) => imgs?.[i] || imgs?.[0] || { url: '', alt: '' };

const iconBoxHtml = (icon, title) => `<div class="col-12 col-md-4"><div class="cms-iconbox text-center p-4 h-100"><div class="cms-icon fs-1 mb-3" style="color:${RED}">${fa(icon)}</div><h3 class="h5">${title}</h3><p>Describe this point in a sentence or two.</p></div></div>`;
export const iconBoxesHtml = () => `<div class="row g-4" data-cms-widget="cards">${iconBoxHtml('fa-solid fa-bolt', 'First point')}${iconBoxHtml('fa-solid fa-leaf', 'Second point')}${iconBoxHtml('fa-solid fa-users', 'Third point')}</div>`;

const cardHtml = (m) => `<div class="col-12 col-md-4"><div class="card h-100 shadow-sm">${img(m, ' class="card-img-top" style="aspect-ratio:3/2;object-fit:cover"')}<div class="card-body"><h3 class="h5 card-title">Card title</h3><p class="card-text">A short description of this card.</p><a class="acpet-red-btn d-inline-block" href="#">Read more</a></div></div></div>`;
export const cardsHtml = (imgs) => `<div class="row g-4" data-cms-widget="cards">${imgs.map(cardHtml).join('')}</div>`;

const teamHtml = (m) => `<div class="col-12 col-md-4"><div class="cms-team text-center h-100">${img(m, ' class="rounded-circle mb-3" style="width:160px;height:160px;object-fit:cover"')}<h3 class="h5 mb-1">Full name</h3><div class="text-muted mb-2">Role or title</div><p class="small">A short biography.</p><div class="d-flex gap-3 justify-content-center fs-5"><a href="mailto:name@ashoka.edu.in" aria-label="Email" style="color:${RED}">${fa('fa-solid fa-envelope')}</a><a href="https://www.linkedin.com/" target="_blank" rel="noopener" aria-label="LinkedIn" style="color:${RED}">${fa('fa-brands fa-linkedin')}</a></div></div></div>`;
export const teamCardsHtml = (imgs) => `<div class="row g-4" data-cms-widget="cards">${imgs.map(teamHtml).join('')}</div>`;

const iconItem = (text) => `<li class="d-flex gap-2 mb-2">${fa('fa-solid fa-circle-check mt-1', ` style="color:${RED}"`)}<span>${text}</span></li>`;
export const iconListHtml = () => `<ul class="list-unstyled cms-iconlist" data-cms-widget="iconlist">${['First point', 'Second point', 'Third point'].map(iconItem).join('')}</ul>`;

export const ctaHtml = () => `<div class="cms-cta text-center text-white p-5 rounded" style="background:${RED}"><h2 class="text-white">Work with us</h2><p class="lead text-white">One or two lines on why the reader should act now.</p><a class="btn btn-light btn-lg" href="#">Get in touch</a></div>`;

export const quoteHtml = () => `<figure class="cms-quote p-4 border-start border-4 bg-light" style="border-color:${RED} !important"><blockquote class="blockquote"><p>A short quote or testimonial goes here.</p></blockquote><figcaption class="blockquote-footer mb-0">Name, <cite>Role or organisation</cite></figcaption></figure>`;

export const ALERTS = [['info', 'Information', 'fa-solid fa-circle-info'], ['success', 'Good news', 'fa-solid fa-circle-check'], ['warning', 'Attention', 'fa-solid fa-triangle-exclamation'], ['danger', 'Important', 'fa-solid fa-circle-exclamation']];
export const alertHtml = () => `<div class="alert alert-info d-flex gap-3 align-items-start" role="note" data-cms-widget="alert">${fa('fa-solid fa-circle-info fs-4 mt-1')}<div><strong>Please note:</strong> write your notice here.</div></div>`;

// Turns on hover, on tap (phones treat a tap as hover) and when focused with the keyboard.
export const FLIP_CSS = '.cms-flip{perspective:1000px;min-height:240px}.cms-flip-inner{position:relative;min-height:inherit;transition:transform .6s;transform-style:preserve-3d}.cms-flip:hover .cms-flip-inner,.cms-flip:focus-within .cms-flip-inner{transform:rotateY(180deg)}.cms-flip-front,.cms-flip-back{position:absolute;inset:0;-webkit-backface-visibility:hidden;backface-visibility:hidden;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;padding:24px;border-radius:8px}.cms-flip-front{background:#f4f4f4}.cms-flip-back{background:' + RED + ';color:#fff;transform:rotateY(180deg)}.cms-flip-back a:not(.btn),.cms-flip-back h3,.cms-flip-back p{color:#fff}@media (prefers-reduced-motion:reduce){.cms-flip-inner{transition:none}}';
export const flipHtml = () => `<div class="cms-flip" data-cms-widget="flip" tabindex="0"><style>${FLIP_CSS}</style><div class="cms-flip-inner"><div class="cms-flip-front"><div class="cms-icon fs-1 mb-3" style="color:${RED}">${fa('fa-solid fa-lightbulb')}</div><h3 class="h5">Front title</h3><p>Point at this box to see more.</p></div><div class="cms-flip-back"><h3 class="h5">Back title</h3><p>The details shown on the back.</p><a class="btn btn-light btn-sm" href="#">Learn more</a></div></div></div>`;

const logoCell = (m) => `<div class="col-6 col-md-3 d-flex align-items-center justify-content-center p-3">${img(m, ' class="img-fluid" style="max-height:80px;object-fit:contain"')}</div>`;
export const logoGridItemHtml = logoCell;
export const logoGridHtml = (imgs) => `<div class="row g-3 align-items-center" data-cms-widget="logogrid">${imgs.map(logoCell).join('')}</div>`;

const reportItem = (m) => `<div class="col-md-6 col-12 highlightHeight px-3"><div class="highlightsBoxRepeat row p-3 gx-2"><div class="highlightImageSection col-4"><a href="#" target="_blank">${img(m, ' class="img-fluid h-100"')}</a></div><div class="highlightDescriptionSection col-8"><div class="highlightsDate">Month Year</div><div class="highlightsHeader"><a href="#" target="_blank">Report title</a></div><div class="highlightsText">Author names</div></div></div></div>`;
export const reportCardsHtml = (imgs) => `<div class="highlightSectionContainer publicationContainer" data-cms-widget="reports"><div class="highlightsRepeaterContainer"><div class="row gx-4">${imgs.map(reportItem).join('')}</div></div></div>`;

const newsItem = () => '<div class="col-lg-4 col-md-6 col-12 mb-4"><div class="infoSessionRepeat"><div class="infoDateTitle"><div class="date">Publication name</div><a href="#" target="_blank" class="title text-decoration-none">Article headline - 1 January 2026</a></div><div class="infoTimeLocation"><div class="time">Author names</div></div></div></div>';
export const newsCardsHtml = () => `<div class="informationSessionsContainer" data-cms-widget="news"><div class="infoSessionRepeaterContainer"><div class="row">${newsItem()}${newsItem()}${newsItem()}</div></div></div>`;

export const SOCIAL = [['LinkedIn', 'fa-brands fa-linkedin', 'https://www.linkedin.com/company/ashoka-centre-for-a-people-centric-energy-transition-acpet/'], ['YouTube', 'fa-brands fa-youtube', 'https://www.youtube.com/@acpetindia'], ['X', 'fa-brands fa-x-twitter', 'https://x.com/'], ['Instagram', 'fa-brands fa-instagram', 'https://www.instagram.com/']];
export const socialHtml = () => `<div class="cms-social d-flex gap-3 fs-3" data-cms-widget="social">${SOCIAL.map(([n, ic, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener" aria-label="${n}" style="color:${RED}">${fa(ic)}</a>`).join('')}</div>`;

// Share links need this page's address, which only the live page knows, so a one-line script fills them in.
const SHARE = [['LinkedIn', 'fa-brands fa-linkedin', 'https://www.linkedin.com/sharing/share-offsite/?url={u}'], ['X', 'fa-brands fa-x-twitter', 'https://twitter.com/intent/tweet?url={u}&text={t}'], ['Facebook', 'fa-brands fa-facebook', 'https://www.facebook.com/sharer/sharer.php?u={u}'], ['WhatsApp', 'fa-brands fa-whatsapp', 'https://wa.me/?text={t}%20{u}'], ['Email', 'fa-solid fa-envelope', 'mailto:?subject={t}&body={u}']];
const SHARE_JS = "(function(s){var u=encodeURIComponent(location.href),t=encodeURIComponent(document.title);s.parentNode.querySelectorAll('a[data-share]').forEach(function(a){a.href=a.getAttribute('data-share').split('{u}').join(u).split('{t}').join(t)})})(document.currentScript)";
export const shareHtml = () => `<div class="cms-share d-flex flex-wrap align-items-center gap-2 my-3" data-cms-widget="share"><span class="fw-bold me-1">Share:</span>${SHARE.map(([n, ic, u]) => `<a class="btn btn-outline-secondary btn-sm" href="#" data-share="${esc(u)}" target="_blank" rel="noopener" aria-label="Share on ${n}">${fa(ic)}</a>`).join('')}<script>${SHARE_JS}</script></div>`;

export const breadcrumbsHtml = () => `<div class="programLinksBreadCrumbsContainer" data-cms-widget="breadcrumbs"><div class="bannerBreadCrumbs"><div class="breadCrumbsList"><ul><li><a href="/" aria-label="Home"><img src="/wp-content/themes/ACPET/images/icons/iconHome.svg" alt="Home"></a></li><li><a href="/">ACPET Home</a></li><li>This page</li></ul></div></div></div>`;

// The page keeps only this marker; the server puts the form (from the Forms page) inside it on every visit.
export function formMarkerHtml(id, inner = '') {
  if (!/^[1-9]\d{0,9}$/.test(String(id))) throw new Error('bad form id');
  return `<div data-cms-form="${id}" data-cms-widget="form">${inner}</div>`;
}

export const searchHtml = () => '<form class="cms-search d-flex gap-2" action="/" method="get" role="search" data-cms-widget="search"><input class="form-control" type="search" name="s" placeholder="Search the site" aria-label="Search the site" required><button class="acpet-red-btn border-0" type="submit">Search</button></form>';

export const tableHtml = (cols = 3, rows = 3) => `<div class="table-responsive" data-cms-widget="table"><table class="table table-bordered table-striped align-middle"><thead><tr>${Array.from({ length: cols }, (_, i) => `<th scope="col">Heading ${i + 1}</th>`).join('')}</tr></thead><tbody>${Array.from({ length: rows }, () => `<tr>${'<td>Text</td>'.repeat(cols)}</tr>`).join('')}</tbody></table></div>`;

const DOC_ICONS = { pdf: 'fa-file-pdf', doc: 'fa-file-word', docx: 'fa-file-word', xls: 'fa-file-excel', xlsx: 'fa-file-excel', csv: 'fa-file-csv', ppt: 'fa-file-powerpoint', pptx: 'fa-file-powerpoint', zip: 'fa-file-zipper' };
const sizeText = (b) => (!b ? '' : b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`);
export const documentHtml = (m) => {
  let file = String(m.url).split('/').pop() || 'document';
  try { file = decodeURIComponent(file); } catch { /* a stray % in the name: keep it as is */ }
  const ext = file.includes('.') ? file.split('.').pop().toLowerCase() : '';
  const name = file.slice(0, ext ? -(ext.length + 1) : undefined).split('-').join(' ').split('_').join(' ');
  return `<div class="cms-doc d-flex align-items-center gap-3 p-3 border rounded" data-cms-widget="document">${fa(`fa-solid ${DOC_ICONS[ext] || 'fa-file'} fs-1`, ` style="color:${RED}"`)}<div class="flex-grow-1"><div class="fw-bold">${esc(name)}</div><div class="small text-muted">${[ext.toUpperCase(), sizeText(m.size)].filter(Boolean).join(' · ')}</div></div><a class="acpet-red-btn d-inline-block" href="${esc(m.url)}" target="_blank" rel="noopener">Download</a></div>`;
};
