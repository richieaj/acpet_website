import { test } from 'node:test';
import assert from 'node:assert/strict';
import { internalSlug, linkedSlugs, menuPlaces, pageThumb, shortName, siteMap } from '../src/sitemap.js';

const HOSTS = ['acpet.ashoka.edu.in'];

test('internal links: pages on this site only, not files, anchors or other sites', () => {
  assert.equal(internalSlug('/about-us/'), 'about-us');
  assert.equal(internalSlug('/Projects/Coal/?x=1#top'), 'projects/coal');
  assert.equal(internalSlug('/'), '');
  assert.equal(internalSlug('https://acpet.ashoka.edu.in/careers', HOSTS), 'careers');
  assert.equal(internalSlug('https://www.edf.org/', HOSTS), null);
  for (const h of ['#top', 'mailto:a@b.in', 'tel:+91', '/wp-content/uploads/a.pdf', '/report.pdf', '/_opt/x.webp', 'javascript:void(0)', '']) assert.equal(internalSlug(h), null, h);
  assert.deepEqual(linkedSlugs('<a href="/a/">A</a><a href=\'/b\'>B</a><a href="/a/">again</a><a href="https://x.org/">x</a>'), ['a', 'b']);
});

test('thumbnail: the banner picture, else the first image; names come from the SEO title', () => {
  assert.equal(pageThumb('<section style="background-image: url(\'/wp-content/b.jpg\');"><img src="/c.png"></section>'), '/wp-content/b.jpg');
  assert.equal(pageThumb('<p>hi</p><img alt="" src="/c.png">'), '/c.png');
  assert.equal(pageThumb('<p>no pictures</p>'), null);
  assert.equal(shortName('About Us – Our Team | ACPET | People-centric Energy Transition'), 'Our Team');
  assert.equal(shortName('Climate Corps | ACPET'), 'Climate Corps');
  assert.equal(shortName(''), '(untitled)');
});

// The live header's shape, trimmed (see test/menu.test.js).
const item = (title, links) => `<li class="nav-item dropdown"><a class="nav-link megaMenuNavLink dropdown-toggle" href="#"><span>${title}</span></a><div class="dropdown-menu"><div class="megaMenuTriggerContainer"><ul>${links.map(([l, h]) => `<li><a href="${h}">${l}</a></li>`).join('')}</ul></div></div></li>`;
const HEADER = `<nav><div class="navbarCollapseMobile"><div class="d-flex"><div><a href="/partnerships/">Partnerships</a></div><div><ul class="navbar-nav">${item('About', [['Our Team', '/our-team/'], ['Projects', '/our-projects/']])}${item('Climate', [['Overview', '/climate-corps/'], ['Training', '/climate-corps/training/']])}</ul></div></div></div></nav><div class="quickStickyLinksContainer"><a href="/careers"><span class="quickStickyLinkText">Careers</span></a></div>`;

test('menu places: every page the header links to, with its path in the menu', () => {
  const { places, sections } = menuPlaces(HEADER);
  assert.deepEqual(sections, ['About', 'Climate', 'Top links', 'Side buttons']);
  assert.deepEqual(places.get('climate-corps/training').map((p) => p.label), ['Climate › Training']);
  assert.deepEqual(places.get('partnerships').map((p) => p.label), ['Top links › Partnerships']);
  assert.deepEqual(places.get('careers').map((p) => p.label), ['Side button › Careers']);
  assert.equal(menuPlaces('<header>no menu</header>').sections.length, 0);
  // Listed twice: it belongs to the section it leads, not the one where it is a late extra link.
  const twice = HEADER.replace('<li><a href="/our-projects/">Projects</a></li>', '<li><a href="/our-projects/">Projects</a></li><li><a href="/climate-corps/">Climate corps</a></li>');
  assert.deepEqual(menuPlaces(twice).places.get('climate-corps').map((p) => p.section), ['Climate', 'About']);
});

const page = (id, slug, title, html, extra = {}) => ({ id, slug, title, status: 'published', blocks: [{ id: 'b', type: 'section', html }], tail: '', after: '', draft: null, ...extra });

test('site map: links both ways, groups, parents and pages nothing links to', () => {
  const pages = [
    page(1, '', 'Home | ACPET', '<a href="/our-team/">team</a><a href="/climate-corps/">cc</a>'),
    page(2, 'our-team', 'About Us – Our Team | ACPET', '<img src="/t.jpg"><a href="/">home</a>'),
    page(3, 'our-projects', 'Projects | ACPET', '<a href="/projects/coal/">coal</a><a href="/gone/">old</a>'),
    page(4, 'projects/coal', 'Coal | ACPET', '<p>Coal transition.</p>'),
    page(5, 'climate-corps', 'Climate Corps | ACPET', '<a href="/climate-corps/training/">t</a>'),
    page(6, 'climate-corps/training', 'Training | ACPET', ''),
    page(7, 'lonely', 'Lonely | ACPET', ''),
    page(8, 'events', 'Events | ACPET', '', { status: 'draft', draft: { title: 'Events | ACPET', blocks: [{ id: 'x', type: 'section', html: '<section style="background-image:url(\'/e.png\')"><a href="/our-team/">t</a></section>' }] } }),
  ];
  const map = siteMap({ pages, header: HEADER, footer: '<a href="/lonely/">l</a>', thumbFor: (u) => `small:${u}` });
  const n = Object.fromEntries(map.pages.map((p) => [p.slug, p]));
  assert.deepEqual(map.sections, ['Home', 'About', 'Climate', 'Top links', 'Side buttons']);
  assert.equal(n[''].section, 'Home');
  assert.deepEqual(n['our-team'].menu, ['About › Our Team']);
  assert.deepEqual(n['our-team'].linkedFrom.sort(), [1, 8]);
  assert.deepEqual(n[''].linksTo.sort(), [2, 5]);
  assert.equal(n['our-team'].thumb, 'small:/t.jpg');
  assert.equal(n['our-team'].name, 'Our Team');
  // projects/coal is not in the menu: it sits under our-projects (which links to it) in the About group.
  assert.equal(n['projects/coal'].section, null);
  assert.equal(n['projects/coal'].group, 'About');
  assert.equal(n['climate-corps/training'].parent, 5);
  assert.deepEqual(n['our-projects'].broken, ['/gone/']);
  // In the footer only: not in any group, but not unreachable either.
  assert.equal(n.lonely.group, null);
  assert.equal(n.lonely.inFooter, true);
  // A hidden page shows what it will be once published (its draft).
  assert.equal(n.events.thumb, 'small:/e.png');
  assert.deepEqual(n.events.linksTo, [2]);
});
