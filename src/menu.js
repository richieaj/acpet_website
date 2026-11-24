// Reads the site menu out of the shared header HTML and writes changes back into it.
//
// The header is the theme's own markup. Writing never builds it from scratch: every item is a copy of
// an existing item of the same kind (top link, mega-menu item, menu link, sticky button), so classes,
// data attributes, the mobile menu and the dropdown script keep working. Anything the menu editor does
// not know about is left exactly as it was.
import * as cheerio from 'cheerio';
import { cleanHref } from '../admin/widgets.js';

const NAV = '.navbarCollapseMobile';
const TOP = `${NAV} .d-flex > div:first-child`; // "Academic Courses | Student Engagement | Partnerships"
const MAIN = `${NAV} ul.navbar-nav`;
const STICKY = '.quickStickyLinksContainer';

const text = ($el) => $el.text().replace(/\s+/g, ' ').trim();
const newTab = ($a) => $a.attr('target') === '_blank';
const linkOf = ($, a) => ({ label: text($(a)), href: $(a).attr('href') || '', newTab: newTab($(a)) });

/** The menu as plain data, or null when the header does not have the expected structure. */
export function readMenu(html) {
  const $ = cheerio.load(html || '', null, false);
  if (!$(MAIN).length) return null;
  return {
    top: $(TOP).children('a').toArray().map((a) => linkOf($, a)),
    main: $(MAIN).children('li').toArray().map((li, from) => {
      const $li = $(li);
      const $toggle = $li.children('a').first();
      return {
        from, // which item's markup to keep when writing back
        label: text($toggle),
        newTab: newTab($toggle),
        href: $toggle.attr('href') && $toggle.attr('href') !== '#' ? $toggle.attr('href') : '',
        description: text($li.find('.megaMenuDesc').first()),
        image: $li.find('img.megaMenuImg').attr('src') || '',
        links: $li.find('.megaMenuTriggerContainer a').toArray().map((a) => linkOf($, a)),
      };
    }),
    sticky: $(STICKY).children('a').toArray().map((a) => ({ label: text($(a).find('.quickStickyLinkText').first()) || text($(a)), href: $(a).attr('href') || '', newTab: newTab($(a)) })),
  };
}

/** Checks menu data from the editor. Returns an error message, or null when it is fine. */
export function menuError(menu) {
  if (!menu || !Array.isArray(menu.top) || !Array.isArray(menu.main) || !Array.isArray(menu.sticky)) return 'Menu data is incomplete';
  const links = [...menu.top, ...menu.sticky, ...menu.main.flatMap((m) => (Array.isArray(m.links) ? m.links : [null]))];
  if (links.length > 400 || menu.main.length > 20) return 'Too many menu items';
  for (const l of links) {
    if (!l || typeof l.label !== 'string' || !l.label.trim() || l.label.length > 120) return 'Every menu link needs a name (up to 120 characters)';
    if (!cleanHref('url', l.href)) return `"${l.label}" needs a valid link`;
  }
  for (const m of menu.main) {
    if (typeof m.label !== 'string' || !m.label.trim() || m.label.length > 80) return 'Every main menu item needs a name (up to 80 characters)';
    if (m.href && !cleanHref('url', m.href)) return `"${m.label}" has an invalid link`;
    if (typeof (m.description ?? '') !== 'string' || (m.description || '').length > 600) return `The description of "${m.label}" is too long`;
    if (m.image && !cleanHref('url', m.image)) return `The picture of "${m.label}" is not a valid address`;
    if (!m.links.length && !m.href) return `"${m.label}" needs either a link of its own or links in its dropdown`;
  }
  return null;
}

function setLink($a, { label, href, newTab: tab }) {
  $a.attr('href', cleanHref('url', href));
  if (tab) $a.attr('target', '_blank').attr('rel', 'noopener'); else $a.removeAttr('target');
  if (!tab && $a.attr('rel') === 'noopener') $a.removeAttr('rel');
  return label;
}

// The theme shows the first word of a menu title in a <span> (styled in red).
function setTitle($, $el, label) {
  const [first, ...rest] = label.trim().split(/\s+/);
  $el.empty().append($('<span>').text(first)).append(rest.length ? ` ${rest.join(' ')}` : '');
}

/** The header HTML with the menu replaced by `menu` (see readMenu). Throws if the header is not recognised. */
export function writeMenu(html, menu) {
  const $ = cheerio.load(html || '', null, false);
  const $main = $(MAIN);
  if (!$main.length) throw new Error('The header does not contain the expected menu');

  // Top links: copies of the first one.
  const $top = $(TOP);
  const topTpl = $top.children('a').first().clone();
  if ($top.length && topTpl.length) {
    $top.children('a').remove();
    for (const l of menu.top) {
      const $a = topTpl.clone();
      $a.text(setLink($a, l));
      $top.append($a);
    }
  }

  // Main items: each keeps the markup of the item it came from (from = its index when read);
  // new items copy the first dropdown item. Items without links become a plain top-bar link.
  const originals = $main.children('li').toArray().map((li) => $(li).clone());
  const megaTpl = originals.find(($li) => $li.find('.dropdown-menu').length) || originals[0];
  $main.children('li').remove();
  for (const item of menu.main) {
    const $li = (Number.isInteger(item.from) && originals[item.from] ? originals[item.from] : megaTpl).clone();
    const $toggle = $li.children('a').first();
    setTitle($, $toggle, item.label);
    if (!item.links.length) {
      // A plain link: no dropdown.
      $li.find('.dropdown-menu').remove();
      $li.attr('class', 'nav-item');
      $toggle.removeAttr('data-bs-toggle').removeAttr('data-bs-auto-close').removeAttr('aria-expanded').removeClass('dropdown-toggle');
      setLink($toggle, { label: item.label, href: item.href, newTab: item.newTab });
      $main.append($li);
      continue;
    }
    if (!$li.find('.dropdown-menu').length) { $main.append($li); continue; } // shape not recognised: keep as it was
    $li.attr('class', megaTpl.attr('class'));
    $toggle.attr('class', megaTpl.children('a').first().attr('class'));
    for (const a of ['data-bs-toggle', 'data-bs-auto-close']) if (megaTpl.children('a').first().attr(a)) $toggle.attr(a, megaTpl.children('a').first().attr(a));
    $toggle.attr('href', item.href ? cleanHref('url', item.href) : '#');
    // Panel title and description.
    const $head = $li.find('.contentHeader').first();
    if ($head.length) setTitle($, $head, item.label);
    let $desc = $li.find('.megaMenuDesc').first();
    if (item.description?.trim()) {
      if (!$desc.length && $head.length) { $desc = $('<div class="megaMenuDesc"></div>'); $head.after($desc); }
      $desc.text(item.description.trim());
    } else $desc.remove();
    if (item.image) $li.find('img.megaMenuImg').attr('src', cleanHref('url', item.image));
    // Links over the two columns: the first gets the larger half.
    const $lists = $li.find('.megaMenuTriggerContainer ul');
    const linkTpl = $lists.find('li').first().clone();
    if (!$lists.length || !linkTpl.length) continue;
    $lists.empty();
    const half = $lists.length > 1 ? Math.ceil(item.links.length / 2) : item.links.length;
    item.links.forEach((l, i) => {
      const $item = linkTpl.clone();
      const $a = $item.find('a').first();
      $a.text(setLink($a, l));
      $lists.eq(i < half ? 0 : 1).append($item);
    });
    $main.append($li);
  }

  // Sticky buttons (e.g. Careers): copies of the first one, keeping its icons.
  const $sticky = $(STICKY);
  const stickyTpl = $sticky.children('a').first().clone();
  if ($sticky.length && stickyTpl.length) {
    $sticky.children('a').remove();
    for (const l of menu.sticky) {
      const $a = stickyTpl.clone();
      const label = setLink($a, l);
      const $t = $a.find('.quickStickyLinkText').first();
      if ($t.length) $t.text(label); else $a.text(label);
      $sticky.append($a);
    }
  }
  return $.html();
}
