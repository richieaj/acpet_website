// How the site's pages hang together, for the admin's Pages screen and map: where each page sits in the
// menu, which pages link to it and which it links to, plus a thumbnail and a short preview of its text.
// Pure functions over page rows and the shared header/footer HTML, so they can be tested without a database.
import { readMenu } from './menu.js';
import { pageText } from './render.js';

// The same rule as normalizeSlug in db.js; repeated here so the map can be worked out without opening the database.
const normalizeSlug = (s) => String(s || '').trim().replace(/^\/+|\/+$/g, '').replace(/\/{2,}/g, '/').toLowerCase();

const HREF = /\bhref\s*=\s*["']([^"']+)["']/gi;

/**
 * The page slug an href points at on this site ("" for the homepage), or null for other sites, files,
 * anchors, email and phone links. hosts: this site's own host names, so absolute links to it count too.
 */
export function internalSlug(href, hosts = []) {
  const v = String(href || '').trim();
  if (!v || /^(#|mailto:|tel:|javascript:|data:)/i.test(v)) return null;
  let path;
  try {
    const u = new URL(v, 'http://this.site');
    if (u.host !== 'this.site' && !hosts.includes(u.host)) return null;
    path = decodeURIComponent(u.pathname);
  } catch {
    return null;
  }
  // Pictures and documents live under /wp-content and /_opt; anything with a file extension is a file.
  if (/^\/(wp-content|wp-includes|_opt|admin|api|form)\//.test(path) || /\.[a-z0-9]{2,5}$/i.test(path)) return null;
  return normalizeSlug(path);
}

/** Every internal page slug the HTML links to (each once). */
export function linkedSlugs(html, hosts = []) {
  const out = new Set();
  for (const m of String(html || '').matchAll(HREF)) {
    const slug = internalSlug(m[1].replace(/&amp;/g, '&'), hosts);
    if (slug !== null) out.add(slug);
  }
  return [...out];
}

/** The picture that best stands for a page: its banner background, else its first image. */
export function pageThumb(html) {
  const s = String(html || '');
  const bg = s.match(/background-image\s*:\s*url\(\s*(?:&quot;|["'])?([^"')&]+?\.(?:jpe?g|png|webp|gif))/i);
  if (bg) return bg[1];
  const img = s.match(/<img\b[^>]*?\bsrc=["']([^"']+?\.(?:jpe?g|png|webp|gif))["']/i);
  return img ? img[1] : null;
}

/** A page's short name, from its SEO title: "About Us – Our Team | ACPET | …" → "Our Team". */
export const shortName = (title) => (String(title || '').split(' | ')[0].split(' – ').pop().trim() || '(untitled)');

/** Where each page appears in the shared header: "Climate Corps › Training", "Top links", "Side buttons". */
export function menuPlaces(header, hosts = []) {
  const menu = readMenu(header || '');
  const places = new Map(); // slug -> [{ section, label, order }]
  if (!menu) return { places, sections: [] };
  const add = (href, place) => {
    const slug = internalSlug(href, hosts);
    if (slug === null) return;
    if (!places.has(slug)) places.set(slug, []);
    places.get(slug).push(place);
  };
  // order: position in the whole menu; pos: position within its section (0 = the section's own or first link).
  let order = 0;
  menu.main.forEach((item) => {
    if (item.href) add(item.href, { section: item.label, label: item.label, order: order++, pos: 0 });
    item.links.forEach((l, i) => add(l.href, { section: item.label, label: `${item.label} › ${l.label}`, order: order++, pos: i + 1 }));
  });
  menu.top.forEach((l, i) => add(l.href, { section: 'Top links', label: `Top links › ${l.label}`, order: order++, pos: i + 1 }));
  menu.sticky.forEach((l, i) => add(l.href, { section: 'Side buttons', label: `Side button › ${l.label}`, order: order++, pos: i + 1 }));
  // A page listed in several places belongs to the section it leads (Climate Corps › Overview), not one where
  // it is an extra link near the end (About Us › Climate Corps).
  for (const list of places.values()) list.sort((a, b) => a.pos - b.pos || a.order - b.order);
  const sections = [...menu.main.map((m) => m.label), ...(menu.top.length ? ['Top links'] : []), ...(menu.sticky.length ? ['Side buttons'] : [])];
  return { places, sections };
}

/**
 * The whole map. pages: rows with id, slug, title, status, blocks (parsed), tail, after, header_override,
 * footer_override, draft (parsed or null), updated_at, draft_author, draft_updated_at. Content is the draft
 * where there is one (what Publish will put live), so new pages show what they will become.
 * thumbFor(url): the small copy of a picture to show, if there is one.
 */
export function siteMap({ pages, header = '', footer = '', hosts = [], thumbFor = (u) => u }) {
  const { places, sections } = menuPlaces(header, hosts);
  const footerSlugs = new Set(linkedSlugs(footer, hosts));
  const bySlug = new Map(pages.map((p) => [normalizeSlug(p.slug), p]));
  const nodes = pages.map((p) => {
    const view = p.draft ? { ...p, ...p.draft } : p;
    const html = [...(view.blocks || []).map((b) => b.html), view.tail, view.after, view.header_override, view.footer_override].filter(Boolean).join('\n');
    const thumb = pageThumb((view.blocks || []).map((b) => b.html).join('\n'));
    const text = pageText(view);
    const slug = normalizeSlug(p.slug);
    // The nearest page above this one in the address: projects/x sits under projects, if there is one.
    let parent = null;
    for (let s = slug; s.includes('/');) { s = s.slice(0, s.lastIndexOf('/')); if (bySlug.has(s)) { parent = bySlug.get(s).id; break; } }
    return {
      id: p.id, slug, title: view.title || '', name: shortName(view.title), status: p.status,
      updated_at: p.updated_at, draft: !!p.draft, draft_author: p.draft_author || null, draft_updated_at: p.draft_updated_at || null,
      thumb: thumb ? thumbFor(thumb) : null,
      excerpt: text.length > 170 ? `${text.slice(0, 170).replace(/\s+\S*$/, '')}…` : text,
      menu: (places.get(slug) || []).map((m) => m.label),
      section: slug === '' ? 'Home' : (places.get(slug) || [])[0]?.section || null,
      menuOrder: (places.get(slug) || [])[0]?.order ?? null,
      inFooter: footerSlugs.has(slug),
      parent,
      linksTo: linkedSlugs(html, hosts).filter((s) => s !== slug && bySlug.has(s)).map((s) => bySlug.get(s).id),
      broken: linkedSlugs(html, hosts).filter((s) => !bySlug.has(s)).map((s) => `/${s}${s ? '/' : ''}`),
    };
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  for (const n of nodes) n.linkedFrom = [];
  for (const n of nodes) for (const t of n.linksTo) byId.get(t).linkedFrom.push(n.id);
  // A page outside the menu belongs with its parent page, or else with the first menu page that links to it.
  for (const n of nodes) {
    if (n.section) continue;
    const via = (n.parent && byId.get(n.parent)) || n.linkedFrom.map((id) => byId.get(id)).find((m) => m.section && m.section !== 'Home');
    n.via = via ? via.id : null;
  }
  for (const n of nodes) {
    let up = n; const seen = new Set();
    while (!up.section && up.via && !seen.has(up.id)) { seen.add(up.id); up = byId.get(up.via); }
    n.group = n.section || (up.section && up.section !== 'Home' ? up.section : null);
  }
  return { pages: nodes, sections: ['Home', ...sections] };
}
