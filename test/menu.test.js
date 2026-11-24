import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as cheerio from 'cheerio';
import { readMenu, writeMenu, menuError } from '../src/menu.js';

// The same shape as the live site's header (trimmed: two menu items, one with an overview link).
const item = (title, desc, links, href = '#') => `<li class="nav-item dropdown dropdown-mega position-static"><a class="nav-link megaMenuNavLink dropdown-toggle" href="${href}" data-bs-toggle="dropdown" data-bs-auto-close="outside"><span>${title.split(' ')[0]}</span> ${title.split(' ').slice(1).join(' ')}</a><div class="dropdown-menu"><div class="mega-content"><div class="container-fluid"><div class="row"><div class="col-12 col-xl-3"><div class="megaMenuContent"><div class="contentHeader"><span>${title.split(' ')[0]}</span> ${title.split(' ').slice(1).join(' ')}</div>${desc ? `<div class="megaMenuDesc">${desc}</div>` : ''}</div></div><div class="col-12 col-xl-6"><div class="row"><div class="col-12 col-md-6"><div class="megaMenuTriggerContainer"><ul>${links.slice(0, Math.ceil(links.length / 2)).map(([l, h]) => `<li><a href="${h}">${l}</a></li>`).join('')}</ul></div></div><div class="col-12 col-md-6"><div class="megaMenuTriggerContainer"><ul>${links.slice(Math.ceil(links.length / 2)).map(([l, h]) => `<li><a href="${h}">${l}</a></li>`).join('')}</ul></div></div></div></div><div class="col-12 col-xl-3"><img src="/img/team.jpg" alt="Mega Menu Image" class="img-fluid d-none d-xl-block megaMenuImg"></div></div></div></div></div></li>`;
const HEADER = `<header class="headerContainer sticky-top"><nav class="navbar navbar-expand-xl"><div class="container-fluid"><a class="navbar-brand" href="/"><img src="/logo.png" alt="ACPET"></a><div class="collapse navbar-collapse navbarCollapseMobile"><div class="d-flex flex-column w-100"><div class="ms-lg-auto me-lg-5 mb-lg-4"><a href="/academic-courses/" class="d-none d-lg-inline-block ms-lg-3 text-dark">
      Academic Courses</a><a href="/partnerships/" class="d-none d-lg-inline-block ms-lg-3 text-dark">Partnerships</a></div><div class="ms-lg-auto me-lg-4 mt-lg-1"><ul class="navbar-nav ms-auto">${item('About Us', 'Who we are.', [['About ACPET', '/about-us/'], ['Our Team', '/our-team/'], ['Gallery', '/gallery/']])}${item('Energy Transition Dialogues', '', [['Overview', '/energy-overview/']], '/energy-overview/')}</ul></div></div></div></div></nav></header><div class="quickStickyLinksContainer"><a href="/careers" class="quickStickyLink"><span class="quickStickyLinkIcon"><img src="/i.svg" alt=""></span><span class="quickStickyLinkText">Careers</span></a></div>`;

test('reads the menu the header shows', () => {
  const m = readMenu(HEADER);
  assert.deepEqual(m.top.map((l) => l.label), ['Academic Courses', 'Partnerships']);
  assert.equal(m.main.length, 2);
  assert.equal(m.main[0].label, 'About Us');
  assert.equal(m.main[0].description, 'Who we are.');
  assert.equal(m.main[0].image, '/img/team.jpg');
  assert.deepEqual(m.main[0].links.map((l) => l.href), ['/about-us/', '/our-team/', '/gallery/']);
  assert.equal(m.main[1].href, '/energy-overview/');
  assert.deepEqual(m.sticky, [{ label: 'Careers', href: '/careers', newTab: false }]);
  assert.equal(readMenu('<header>no menu</header>'), null);
});

test('writes changes back into the same markup', () => {
  const m = readMenu(HEADER);
  m.top.push({ label: 'Research', href: '/reports/', newTab: false });
  m.main[0].links.push({ label: 'Honorary Fellow', href: '/honorary-fellow/' });
  m.main[0].description = 'People & places';
  [m.main[0], m.main[1]] = [m.main[1], m.main[0]]; // reorder
  m.main.push({ label: 'Careers & Jobs', href: '/careers/', description: '', image: '', links: [] }); // plain top-bar link
  m.main.push({ label: 'New Menu', href: '', description: 'Fresh', image: '', links: [{ label: 'One', href: '/one/' }] });
  m.sticky[0].label = 'Jobs';
  assert.equal(menuError(m), null);
  const out = writeMenu(HEADER, m);
  const $ = cheerio.load(out, null, false);
  const again = readMenu(out);

  assert.deepEqual(again.top.map((l) => l.label), ['Academic Courses', 'Partnerships', 'Research']);
  assert.equal($('.navbarCollapseMobile .d-flex > div:first-child a').last().attr('class'), 'd-none d-lg-inline-block ms-lg-3 text-dark', 'copies the existing link classes');
  assert.deepEqual(again.main.map((x) => x.label), ['Energy Transition Dialogues', 'About Us', 'Careers & Jobs', 'New Menu']);
  assert.equal(again.main[0].href, '/energy-overview/', 'reordered items keep their own data');
  assert.equal(again.main[1].links.length, 4);
  const cols = $('ul.navbar-nav > li').eq(1).find('.megaMenuTriggerContainer ul');
  assert.deepEqual([cols.eq(0).children().length, cols.eq(1).children().length], [2, 2], 'links split over the two columns');
  assert.equal($('ul.navbar-nav > li').eq(1).find('.megaMenuDesc').text(), 'People & places');
  assert.equal($('ul.navbar-nav > li').eq(1).find('.contentHeader').html(), '<span>About</span> Us');

  const plain = $('ul.navbar-nav > li').eq(2);
  assert.equal(plain.attr('class'), 'nav-item');
  assert.equal(plain.find('.dropdown-menu').length, 0);
  assert.equal(plain.children('a').attr('href'), '/careers/');
  assert.equal(plain.children('a').attr('data-bs-toggle'), undefined);

  const fresh = $('ul.navbar-nav > li').eq(3);
  assert.equal(fresh.find('.dropdown-menu').length, 1, 'new dropdown items copy an existing one');
  assert.equal(fresh.find('.megaMenuDesc').text(), 'Fresh');
  assert.equal(fresh.children('a').attr('href'), '#');

  assert.equal($('.quickStickyLinkText').text(), 'Jobs');
  assert.equal($('.quickStickyLinkIcon img').length, 1, 'sticky button keeps its icon');
  assert.equal($('a.navbar-brand').length, 1, 'the rest of the header is untouched');
});

test('bad menu data is refused, and text is never treated as HTML', () => {
  const m = readMenu(HEADER);
  assert.match(menuError({ ...m, top: [{ label: 'x', href: 'javascript:alert(1)' }] }), /valid link/);
  assert.match(menuError({ ...m, top: [{ label: ' ', href: '/x/' }] }), /needs a name/);
  assert.match(menuError({ ...m, main: [{ label: 'Empty', href: '', links: [] }] }), /link of its own/);
  assert.match(menuError(null), /incomplete/);
  m.top[0].label = '<img src=x onerror=alert(1)>';
  const out = writeMenu(HEADER, m);
  assert.doesNotMatch(out, /<img src=x/);
  assert.match(out, /&lt;img src=x/);
});
