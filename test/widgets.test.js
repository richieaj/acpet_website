import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as cheerio from 'cheerio';
import { WIDGETS, WIDGET_GROUPS, COLUMN_PRESETS, columnsHtml, columnSpan, withColumnSpan, isColumn, documentHtml, formMarkerHtml } from '../admin/widgets.js';

const answers = { image: { url: '/a "b".jpg', alt: 'x<y' }, video: { embed: 'https://www.youtube.com/embed/abc' }, embed: { url: 'https://maps.example/e' }, html: '<p>hi</p>', columns: [4, 8], icon: { name: 'star', style: 's' }, images: [{ url: '/a.jpg', alt: 'A' }, { url: '/b.jpg', alt: 'B' }], file: { url: '/uploads/Annual_Report-2025%22x.pdf', size: 2621440 }, form: { id: 3, html: '<form></form>' } };

test('every widget builds one element, in a known group, with values escaped', () => {
  for (const w of WIDGETS) {
    assert.ok(WIDGET_GROUPS.includes(w.group), w.id);
    const html = w.html(answers[w.ask]);
    const $ = cheerio.load(html, null, false);
    assert.equal($.root().children().length, 1, `${w.id} -> ${html}`);
  }
  const img = WIDGETS.find((w) => w.id === 'image').html(answers.image);
  assert.match(img, /src="\/a &quot;b&quot;.jpg" alt="x&lt;y"/);
  assert.match(WIDGETS.find((w) => w.id === 'video').html({ file: '/v.mp4' }), /<video class="w-100" src="\/v.mp4" controls/);
});

test('column presets add up to a full row; phones stack', () => {
  for (const [name, spans] of Object.entries(COLUMN_PRESETS)) assert.equal(spans.reduce((a, b) => a + b, 0), 12, name);
  assert.equal(columnsHtml([6, 6]), '<div class="row g-4"><div class="col-12 col-md-6"></div><div class="col-12 col-md-6"></div></div>');
});

test('column spans per device follow Bootstrap and can be set per device', () => {
  assert.equal(columnSpan('col-12 col-md-6', 'm'), 12);
  assert.equal(columnSpan('col-12 col-md-6', 't'), 6);
  assert.equal(columnSpan('col-12 col-md-6', 'd'), 6, 'desktop falls back to the tablet span');
  assert.equal(columnSpan('col-md-4 col-lg-3', 'd'), 3);
  assert.equal(columnSpan('col', 'd'), null);
  let c = withColumnSpan('col-12 col-md-6 p-3', 'd', 4);
  assert.equal(c, 'col-12 col-md-6 p-3 col-xl-4');
  assert.equal(columnSpan(c, 'd'), 4);
  assert.equal(columnSpan(c, 't'), 6, 'tablet unchanged');
  c = withColumnSpan(c, 'm', 6);
  assert.equal(c, 'col-md-6 p-3 col-xl-4 col-6');
  assert.equal(withColumnSpan('col-md-6', 't', 20), 'col-md-12', 'clamped to 12');
  assert.ok(isColumn('col-12 col-md-6'));
  assert.ok(isColumn('col'));
  assert.ok(!isColumn('collapse'));
  assert.ok(!isColumn('cols-x'));
});

import { iconClass, readIcon, withIcon, cleanHref } from '../admin/widgets.js';

test('icons: read and swap Font Awesome classes, keeping sizes and spacing', () => {
  assert.equal(iconClass('star', 's'), 'fa-solid fa-star');
  assert.equal(iconClass('linkedin', 'b'), 'fa-brands fa-linkedin');
  assert.equal(iconClass('x"><script>', 'b'), 'fa-brands fa-xscript');
  assert.deepEqual(readIcon('fa-solid fa-folder-open me-2'), { name: 'folder-open', style: 's' });
  assert.deepEqual(readIcon('fa fa-download'), { name: 'download', style: 's' }, 'old fa syntax');
  assert.deepEqual(readIcon('fa-brands fa-2x fa-linkedin'), { name: 'linkedin', style: 'b' }, 'size classes are not the icon');
  assert.equal(readIcon('cms-icon fs-1'), null);
  assert.equal(withIcon('fa fa-download fa-lg me-2', 'file-pdf', 'r'), 'fa-regular fa-file-pdf fa-lg me-2');
});

test('links: only real addresses are accepted', () => {
  assert.equal(cleanHref('url', '/about-us/'), '/about-us/');
  assert.equal(cleanHref('url', '#team'), '#team');
  assert.equal(cleanHref('url', 'https://ashoka.edu.in/x?y=1'), 'https://ashoka.edu.in/x?y=1');
  assert.equal(cleanHref('url', 'ashoka.edu.in'), 'https://ashoka.edu.in');
  assert.equal(cleanHref('email', 'acpet@ashoka.edu.in'), 'mailto:acpet@ashoka.edu.in');
  assert.equal(cleanHref('phone', '+91 (130) 230-0000'), 'tel:+911302300000');
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', '//evil.example', 'not a link', '']) assert.equal(cleanHref('url', bad), null, bad);
  assert.equal(cleanHref('email', 'nope'), null);
});

import { popupHtml, popupAutoScript } from '../admin/widgets.js';

test('popups are Bootstrap modals with escaped names; the auto-open script only takes a safe id', () => {
  const $ = cheerio.load(popupHtml('popup-ab12', 'News "x"<y>'), null, false);
  const m = $('.modal.cms-popup');
  assert.equal(m.attr('id'), 'popup-ab12');
  assert.equal(m.attr('data-popup-name'), 'News "x"<y>');
  assert.equal(m.attr('aria-labelledby'), 'popup-ab12-title');
  assert.equal($('#popup-ab12-title').length, 1);
  assert.equal($('[data-bs-dismiss="modal"]').length, 1);
  assert.match(popupAutoScript("x');alert(1);//"), /getElementById\('xalert1'\)/);
});

test('a popup moves itself into <body> on the live page', () => {
  const $ = cheerio.load(popupHtml('popup-x1', 'A'), null, false);
  assert.match($('.cms-popup > script[data-popup-mover]').html(), /document\.body\.appendChild\(document\.currentScript\.parentNode\)/);
});

test('interactive widgets: Bootstrap markup whose ids and targets line up', () => {
  const imgs = [{ url: '/a.jpg', alt: 'A' }, { url: '/b.jpg', alt: 'B' }];
  let $ = cheerio.load(WIDGETS.find((w) => w.id === 'slider').html(imgs), null, false);
  const id = $('.carousel').attr('id');
  assert.equal($('.carousel-item').length, 2);
  assert.equal($('.carousel-item.active').length, 1);
  assert.deepEqual($('.carousel-indicators button').toArray().map((b) => $(b).attr('data-bs-slide-to')), ['0', '1']);
  assert.ok($('[data-bs-slide]').toArray().every((b) => $(b).attr('data-bs-target') === `#${id}`));
  // Slides share one shape, so pictures of different sizes don't change the slider's height.
  assert.match($('.carousel').attr('style'), /--cms-ratio:16\/9/);
  assert.match($('.carousel > style').html(), /aspect-ratio:var\(--cms-ratio[^}]*object-fit:cover/);

  $ = cheerio.load(WIDGETS.find((w) => w.id === 'tabs').html(), null, false);
  for (const b of $('[data-bs-toggle="tab"]').toArray()) {
    const pane = $($(b).attr('data-bs-target'));
    assert.equal(pane.length, 1);
    assert.equal(pane.attr('aria-labelledby'), $(b).attr('id'));
  }
  $ = cheerio.load(WIDGETS.find((w) => w.id === 'accordion').html(), null, false);
  for (const b of $('[data-bs-toggle="collapse"]').toArray()) assert.equal($($(b).attr('data-bs-target')).length, 1);

  $ = cheerio.load(WIDGETS.find((w) => w.id === 'logos').html(imgs), null, false);
  assert.equal($('.cms-logos-track img').length, 4, 'shown twice for the endless scroll');
  assert.equal($('.cms-logos-track img[aria-hidden]').length, 2);
  $ = cheerio.load(WIDGETS.find((w) => w.id === 'gallery').html(imgs), null, false);
  assert.equal($('.row img').length, 2);
  assert.equal($('.modal script[data-popup-mover]').length, 1, 'the lightbox moves itself into <body> like a popup');
});

test('content widgets: one item per picture, theme containers, safe document and share links', () => {
  const two = answers.images;
  const build = (id, a) => cheerio.load(WIDGETS.find((w) => w.id === id).html(a), null, false);
  assert.equal(build('card', two)('[data-cms-widget="cards"] > div .card').length, 2);
  assert.equal(build('team', two)('[data-cms-widget="cards"] > div img.rounded-circle').length, 2);
  assert.equal(build('logogrid', two)('[data-cms-widget="logogrid"] > div img').length, 2);
  // The theme styles report cards only inside these containers.
  assert.equal(build('reports', two)('.highlightSectionContainer > .highlightsRepeaterContainer > .row > div .highlightsBoxRepeat').length, 2);
  assert.equal(build('news')('.informationSessionsContainer > .infoSessionRepeaterContainer > .row > div').length, 3);
  assert.equal(build('breadcrumbs')('.programLinksBreadCrumbsContainer > .bannerBreadCrumbs > .breadCrumbsList > ul > li').length, 3);

  let $ = build('table');
  assert.equal($('thead th').length, 3);
  assert.equal($('tbody tr').length, 3);
  assert.ok($('tbody tr').toArray().every((r) => $(r).children('td').length === 3));

  $ = cheerio.load(documentHtml(answers.file), null, false);
  assert.equal($('.fw-bold').text(), 'Annual Report 2025"x');
  assert.equal($('.small').text(), 'PDF · 2.5 MB');
  assert.ok($('i').hasClass('fa-file-pdf'));
  assert.equal($('a').attr('href'), answers.file.url);
  assert.match(documentHtml({ url: '/x/<b>.docx' }), /&lt;b&gt;/);
  assert.match(documentHtml({ url: '/x/100%.pdf' }), />100% *</);

  $ = build('share');
  assert.equal($('a[data-share]').length, 5);
  assert.ok($('a[data-share]').toArray().every((a) => $(a).attr('href') === '#' && /^(https:|mailto:)/.test($(a).attr('data-share'))));
  assert.doesNotThrow(() => new Function($('script').html()));

  $ = build('search');
  assert.equal($('form').attr('action'), '/');
  assert.equal($('input').attr('name'), 's');
});

test('a form widget stores only a marker for the form', () => {
  assert.equal(formMarkerHtml(7), '<div data-cms-form="7" data-cms-widget="form"></div>');
  assert.equal(formMarkerHtml('12', '<form></form>'), '<div data-cms-form="12" data-cms-widget="form"><form></form></div>');
  assert.throws(() => formMarkerHtml('7"><script>'));
  assert.throws(() => formMarkerHtml(0));
});

test('a document card and a search box are widgets, so nothing gets dropped inside them', () => {
  const doc = WIDGETS.find((w) => w.id === 'document').html({ url: '/x.pdf', size: 10 });
  const search = WIDGETS.find((w) => w.id === 'search').html();
  assert.match(doc, /^<div class="cms-doc[^>]* data-cms-widget="document"/);
  assert.match(search, /^<form [^>]*data-cms-widget="search"/);
});
