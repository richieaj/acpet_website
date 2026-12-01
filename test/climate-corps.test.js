import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as cheerio from 'cheerio';
import { assemble, pageText } from '../src/render.js';
import { ALL, ASSETS, MENU_FIT_CSS, MENU_ITEM, withClimateCorpsMenu } from '../scripts/add-climate-corps.js';
import { menuError, readMenu, writeMenu } from '../src/menu.js';
import { ASSET_DIR, PAGES } from '../scripts/climate-corps/shared.js';

const rendered = ALL.map((p) => {
  const blocks = p.blocks();
  const page = { title: p.title, blocks, tail: '', after: '' };
  return { ...p, blocks, page, $: cheerio.load(assemble(page, {})) };
});
const slugs = new Set(Object.values(PAGES).map((p) => `/${p.slug}/`));

test('climate corps: four pages, each in its own place under /climate-corps/', () => {
  assert.equal(rendered.length, 4);
  assert.equal(new Set(rendered.map((p) => p.slug)).size, 4);
  for (const p of rendered) assert.match(p.slug, /^climate-corps(\/[a-z-]+)?$/);
});

for (const p of rendered) {
  const { $ } = p;
  const name = `/${p.slug}/`;

  test(`${name}: blocks the editor can hold, no scripts`, () => {
    assert.equal(new Set(p.blocks.map((b) => b.id)).size, p.blocks.length);
    for (const b of p.blocks) {
      assert.ok(['section', 'style'].includes(b.type), b.id);
      assert.equal(cheerio.load(b.html, null, false).root().children().length, 1, b.id);
    }
    assert.equal($('script').length, 0);
  });

  test(`${name}: one h1, breadcrumbs back to Climate Corps, ACPET-style headings`, () => {
    assert.equal($('h1').length, 1);
    assert.equal($('.breadCrumbsList li').last().text().trim(), PAGES[p.key].name);
    if (p.key !== 'fellowship') assert.equal($('.breadCrumbsList a[href="/climate-corps/"]').length, 1);
    for (const h2 of $('section.cc h2').toArray()) assert.equal($(h2).find('span').length, 1, $(h2).text());
    assert.ok(pageText(p.page).length > 2000);
  });

  test(`${name}: section links to all four pages, with this one marked as current`, () => {
    const bar = $('nav.programLinksContainer');
    assert.equal(bar.length, 1);
    assert.deepEqual(bar.find('ul a').toArray().map((a) => $(a).attr('href')), [...slugs]);
    const current = bar.find('[aria-current="page"]');
    assert.equal(current.length, 1);
    assert.equal(current.attr('href'), name);
    assert.ok(current.parent().hasClass('active'));
    assert.equal(bar.find('button.dropdown-toggle').text(), current.text(), 'the phone dropdown shows the current page');
  });

  test(`${name}: tabs and accordions point at panels that exist; ids are unique`, () => {
    for (const el of $('[data-bs-target]').toArray()) {
      const target = $(el).attr('data-bs-target');
      assert.equal($(target).length, 1, target);
      assert.equal($(el).attr('aria-controls'), target.slice(1));
    }
    for (const el of $('[data-bs-parent]').toArray()) assert.equal($($(el).attr('data-bs-parent')).length, 1);
    const ids = $('[id]').toArray().map((e) => $(e).attr('id'));
    assert.equal(new Set(ids).size, ids.length, 'duplicate id');
  });

  test(`${name}: links go to the other Climate Corps pages or open other sites safely`, () => {
    for (const a of $('a').toArray()) {
      const href = $(a).attr('href');
      assert.match(href, /^(\/|https:\/\/|mailto:)/, href);
      assert.ok($(a).text().trim() || $(a).attr('aria-label') || $(a).find('img[alt]').length, href);
      if (/^https?:/.test(href)) assert.equal($(a).attr('rel'), 'noopener', href);
      else if (href.startsWith('/climate-corps')) assert.ok(slugs.has(href), `broken internal link ${href}`);
    }
  });

  test(`${name}: the programme's own artwork, not icon-font clipart; every picture accounted for`, () => {
    assert.equal($('.cc-item i, .cc-benefits i, .cc-stat i, .cc-timeline h3 i').length, 0);
    assert.ok($('img.cc-art').length >= 4);
    for (const img of $('img').toArray()) {
      const src = $(img).attr('src');
      assert.ok($(img).is('[alt]'), src);
      if (src.startsWith(ASSET_DIR)) assert.ok(fs.existsSync(`${ASSETS}/${src.slice(ASSET_DIR.length + 1)}`), `missing ${src}`);
      if ($(img).hasClass('cc-art') || $(img).hasClass('cc-face')) assert.equal($(img).attr('alt'), '', src);
    }
    for (const q of $('.cc-quote').toArray()) assert.equal($(q).find('img.cc-face').length, 1);
    for (const i of $('i.fa-solid, i.fa-brands').toArray()) assert.ok($(i).attr('aria-hidden') === 'true', $.html(i));
  });
}

test('climate corps: colours scoped to the pages\' own sections', () => {
  const css = rendered[0].$('style').text();
  for (const c of ['#009934', '#22C55E', '#0D3862']) assert.ok(css.includes(c), c);
  const selectors = css.replace(/@media[^{]+\{/g, '').match(/(^|\})\s*([^{}@]+)\{/g).map((s) => s.replace(/^\}?\s*|\{$/g, ''));
  for (const s of selectors) for (const part of s.split(',')) assert.match(part.trim(), /^\.cc/, part);
});

// The live header's shape, trimmed to one dropdown (see test/menu.test.js).
const HEADER = '<nav class="navbar navbar-expand-xl"><div class="collapse navbar-collapse navbarCollapseMobile"><div class="d-flex flex-column w-100"><div class="ms-lg-auto"><a href="/partnerships/" class="d-none d-lg-inline-block">Partnerships</a></div><div class="ms-lg-auto"><ul class="navbar-nav ms-auto">'
  + '<li class="nav-item dropdown dropdown-mega position-static"><a class="nav-link megaMenuNavLink dropdown-toggle" href="#" data-bs-toggle="dropdown" data-bs-auto-close="outside"><span>About</span> Us</a><div class="dropdown-menu"><div class="megaMenuContent"><div class="contentHeader"><span>About</span> Us</div><div class="megaMenuDesc">Who we are.</div></div><div class="megaMenuTriggerContainer"><ul><li><a href="/about-us/">About ACPET</a></li></ul></div><div class="megaMenuTriggerContainer"><ul><li><a href="/our-team/">Our Team</a></li></ul></div><img src="/img/team.jpg" alt="" class="megaMenuImg"></div></li>'
  + '</ul></div></div></div></nav>';

test('climate corps: a dropdown in the main menu, in the theme\'s own markup, added once', () => {
  const once = withClimateCorpsMenu(HEADER, readMenu, writeMenu);
  const twice = withClimateCorpsMenu(once, readMenu, writeMenu);
  assert.equal(twice, once, 'running the script again changes nothing');
  const menu = readMenu(once);
  assert.equal(menuError(menu), null);
  assert.deepEqual(menu.main.map((m) => m.label), ['About Us', 'Climate Corps']);
  const cc = menu.main[1];
  assert.deepEqual(cc.links.map((l) => l.href), [...slugs]);
  assert.equal(cc.image, MENU_ITEM.image);
  assert.equal(cc.description, MENU_ITEM.description);
  const $ = cheerio.load(once, null, false);
  const li = $('ul.navbar-nav > li').last();
  assert.equal(li.attr('class'), $('ul.navbar-nav > li').first().attr('class'), 'copies the existing dropdown markup');
  assert.equal(li.find('a.megaMenuNavLink[data-bs-toggle="dropdown"]').length, 1);
  assert.equal(withClimateCorpsMenu('<header>no menu</header>', readMenu, writeMenu), null);
  assert.match(MENU_FIT_CSS, /min-width:1200px\) and \(max-width:1300px/);
});

test('climate corps: every picture in the assets folder is used, and the main page links to all three', () => {
  const html = rendered.map((p) => p.$.html()).join('');
  for (const f of fs.readdirSync(ASSETS)) assert.ok(html.includes(`${ASSET_DIR}/${f}`), `unused asset ${f}`);
  const main = rendered.find((p) => p.key === 'fellowship').$;
  for (const k of ['host', 'fellow', 'training']) assert.ok(main(`a[href="/${PAGES[k].slug}/"]`).length, k);
});
