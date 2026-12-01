import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentAlign, withAlign, repeatingItem, readingOrder, clampPct, STARTERS, FREE_CSS, bpFor, BP, snapshot, swapColumn } from '../admin/editor-tools.js';

// Minimal element stand-ins: repeatingItem only reads tagName, className, parentElement, children, closest.
function el(tagName, className = '', kids = []) {
  const node = { tagName, className, parentElement: null, children: kids, closest: (sel) => (sel === '.cms-free' ? findFree(node) : null) };
  kids.forEach((k) => { k.parentElement = node; });
  return node;
}
function findFree(n) {
  for (let p = n; p; p = p.parentElement) if (p.className.split(' ').includes('cms-free')) return p;
  return null;
}

test('withAlign adds, switches and toggles off', () => {
  assert.equal(withAlign('container py-5', 'center'), 'container py-5 text-center');
  assert.equal(withAlign('a text-center', 'center'), 'a');
  assert.equal(withAlign('a text-start', 'end'), 'a text-end');
  assert.equal(withAlign('', 'start'), 'text-start');
  assert.equal(currentAlign('x text-end y'), 'end');
  assert.equal(currentAlign('x'), null);
});

test('repeatingItem finds the repeated column, not a lone image', () => {
  const img = el('IMG');
  const col = el('DIV', 'col-md-4', [img]);
  const row = el('DIV', 'row', [col, el('DIV', 'col-md-4'), el('DIV', 'col-md-4')]);
  const section = el('SECTION', 'container', [row]);
  assert.equal(repeatingItem(img, section), col);

  const lone = el('IMG');
  const wrap = el('DIV', 'pic', [lone]);
  const box = el('DIV', 'media', [wrap, el('DIV', 'pic other')]);
  assert.equal(repeatingItem(lone, el('SECTION', '', [box])), null);
});

test('repeatingItem treats a single grid column as repeatable (new gallery)', () => {
  const img = el('IMG', 'img-fluid');
  const col = el('DIV', 'col-md-4', [img]);
  const section = el('SECTION', 'container py-5', [el('DIV', 'row g-3', [col])]);
  assert.equal(repeatingItem(img, section), col);
});

test('repeatingItem ignores free layout sections', () => {
  const img = el('IMG', 'cms-free-item');
  el('SECTION', 'cms-free', [img, el('IMG', 'cms-free-item')]);
  assert.equal(repeatingItem(img, null), null);
});

test('readingOrder sorts top to bottom, then left to right', () => {
  const out = readingOrder([{ y: 50, x: 0 }, { y: 10, x: 60 }, { y: 10, x: 5 }]);
  assert.deepEqual(out, [{ y: 10, x: 5 }, { y: 10, x: 60 }, { y: 50, x: 0 }]);
});

test('clampPct clamps and rounds', () => {
  assert.equal(clampPct(-3), 0);
  assert.equal(clampPct(120), 100);
  assert.equal(clampPct(12.345), 12.3);
  assert.equal(clampPct(2, 5, 100), 5);
});

test('starter sections', () => {
  assert.deepEqual(STARTERS.map((s) => s.id), ['centered', 'text-image', 'gallery', 'download', 'free']);
  const dl = STARTERS.find((s) => s.id === 'download').html('/uploads/a "b".pdf');
  assert.match(dl, /href="\/uploads\/a &quot;b&quot;\.pdf" download>Download PDF<\/a>/);
  const free = STARTERS.find((s) => s.id === 'free').html();
  assert.equal(free.match(/<style>/g).length, 1);
  assert.match(free, /class="cms-free-item"/);
  assert.match(free, /max-width: 767\.98px/);
  const gallery = STARTERS.find((s) => s.id === 'gallery').html([{ url: '/a "b".jpg', alt: 'x<y' }, { url: '/c.jpg', alt: '' }]);
  assert.match(gallery, /src="\/a &quot;b&quot;.jpg"/);
  assert.match(gallery, /alt="x&lt;y"/);
  assert.equal(gallery.match(/<img /g).length, 2, 'one tile per picked image, in order');
  assert.ok(gallery.indexOf('/a &quot;') < gallery.indexOf('/c.jpg'));
});

test('editor devices map to breakpoints', () => {
  assert.equal(bpFor('desktop'), 'd');
  assert.equal(bpFor('laptop'), 'd');
  assert.equal(bpFor('tablet'), 't');
  assert.equal(bpFor('mobile'), 'm');
  assert.deepEqual(BP.m, { x: '--mx', y: '--my', w: '--mw', h: '--mh' });
});

test('free layout CSS: phones stack unless arranged, tablet falls back to desktop', () => {
  assert.match(FREE_CSS, /\.cms-free:not\(\.cms-free-m\)/);
  assert.match(FREE_CSS, /left:var\(--mx,var\(--x/);
  assert.match(FREE_CSS, /left:var\(--tx,var\(--x/);
  assert.match(FREE_CSS, /min-width: 768px\) and \(max-width: 1199\.98px/);
});

test('free layout CSS wins over theme padding and keeps theme backgrounds', () => {
  assert.match(FREE_CSS, /\.cms-free\{[^}]*padding:0 0 var\(--h,40%\)!important/);
  assert.match(FREE_CSS, /:where\(\.cms-free:not\(\.cms-free-own\)\)\{background/);
  assert.match(FREE_CSS, /height:auto!important;min-height:var\(--ih,0\)/);
  assert.match(FREE_CSS, /box-sizing:border-box!important/);
});

test('converting a section: wrappers are opened, real pieces stay whole', async () => {
  const { isWrapper } = await import('../admin/editor-tools.js');
  assert.equal(isWrapper({ tag: 'DIV', ownText: false, elementChildren: 2, hasBox: false }), true, 'plain row/column');
  assert.equal(isWrapper({ tag: 'DIV', ownText: false, elementChildren: 3, hasBox: true }), false, 'a card keeps its frame');
  assert.equal(isWrapper({ tag: 'DIV', ownText: true, elementChildren: 1, hasBox: false }), false, 'text box');
  assert.equal(isWrapper({ tag: 'A', ownText: false, elementChildren: 1, hasBox: false }), false, 'linked image stays a link');
  assert.equal(isWrapper({ tag: 'H2', ownText: false, elementChildren: 1, hasBox: false }), false);
  assert.equal(isWrapper({ tag: 'DIV', ownText: false, elementChildren: 0, hasBox: false }), false, 'empty spacer');
});

test('snapshot turns the stacked phone layout into percentages of the section', () => {
  const box = { left: 0, top: 100, width: 400, height: 216 };
  const items = [{ left: 16, top: 132, width: 368 }, { left: 16, top: 184, width: 368 }];
  assert.deepEqual(snapshot(box, items), { h: 54, items: [{ x: 4, y: 14.8, w: 92 }, { x: 4, y: 38.9, w: 92 }] });
});

test('undo/redo history', async () => {
  const { createHistory } = await import('../admin/editor-tools.js');
  const hist = createHistory(3);
  hist.reset('a');
  assert.equal(hist.canUndo, false);
  assert.equal(hist.record('a'), false, 'no change, no step');
  hist.record('b');
  hist.record('c');
  assert.equal(hist.undo(), 'b');
  assert.equal(hist.undo(), 'a');
  assert.equal(hist.undo(), null);
  assert.equal(hist.redo(), 'b');
  hist.record('x');
  assert.equal(hist.canRedo, false, 'a new edit clears redo');
  for (const s of ['1', '2', '3', '4']) hist.record(s);
  const seen = [];
  for (let s; (s = hist.undo());) seen.push(s);
  assert.deepEqual(seen, ['3', '2', '1'], 'only the newest steps are kept');
});

test('section drag maths', async () => {
  const { dropSlot, dragShifts, dropIndex, moveItem } = await import('../admin/editor-tools.js');
  // Other sections' midpoints at 100, 300, 500; dragging with its centre at 350 lands after the second.
  assert.equal(dropSlot([100, 300, 500], 350), 2);
  assert.equal(dropSlot([100, 300, 500], 50), 0);
  // Dragging the 2nd of 4 (others: 1st above, 3rd and 4th below) down past the 3rd: only the 3rd moves up.
  assert.deepEqual(dragShifts([true, false, false], 2, 200), [0, -200, 0]);
  // Dragging it up past the 1st: the 1st moves down.
  assert.deepEqual(dragShifts([true, false, false], 0, 200), [200, 0, 0]);
  assert.deepEqual(dragShifts([true, false, false], 1, 200), [0, 0, 0], 'back in place: nothing moves');
  assert.equal(dropIndex(0, 2, false), 1);
  assert.equal(dropIndex(0, 2, true), 2);
  assert.equal(dropIndex(3, 0, false), 0);
  assert.equal(dropIndex(3, 1, true), 2);
  assert.deepEqual(moveItem(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moveItem(['a', 'b', 'c', 'd'], 3, 1), ['a', 'd', 'b', 'c']);
});

test('item drop side: left/right in a row, top/bottom in a column', async () => {
  const { dropBefore } = await import('../admin/editor-tools.js');
  const r = { left: 100, top: 100, width: 200, height: 100 };
  assert.equal(dropBefore(r, 150, 190, true), true);
  assert.equal(dropBefore(r, 250, 110, true), false);
  assert.equal(dropBefore(r, 250, 110, false), true);
  assert.equal(dropBefore(r, 150, 190, false), false);
});

import { cssFromMap, cleanStyleValue, withStyle, withHidden, effectiveStyle, parseStyleMap, SHADOWS } from '../admin/editor-tools.js';

test('style values are allow-listed so nothing can break out of the <style> element', () => {
  assert.equal(cleanStyleValue('color', '#c4122f'), '#c4122f');
  assert.equal(cleanStyleValue('font-size', '18px'), '18px');
  assert.equal(cleanStyleValue('border-radius', '50%'), '50%');
  assert.equal(cleanStyleValue('aspect-ratio', '1 / 1'), '1 / 1');
  for (const s of Object.values(SHADOWS)) assert.equal(cleanStyleValue('box-shadow', s), s, s);
  for (const bad of ['red;}</style><script>alert(1)</script>', 'url(x)', 'expression(1)', '#c4122f;color:red']) {
    assert.equal(cleanStyleValue('color', bad), null, bad);
  }
  assert.equal(cleanStyleValue('position', 'fixed'), null, 'properties outside the list are refused');
});

test('style maps become CSS: desktop for all screens, tablet and phone override, hidden fades in the editor', () => {
  let map = withStyle({}, 'ab12', 'd', 'color', '#0d3862');
  map = withStyle(map, 'ab12', 'm', 'font-size', '14px');
  map = withHidden(map, 'ab12', 't', true);
  const css = cssFromMap(map);
  assert.match(css, /^\[data-cms="ab12"\]\[data-cms="ab12"\]\{color:#0d3862!important\}/);
  assert.match(css, /@media \(max-width: 767\.98px\)\{\[data-cms="ab12"\]\[data-cms="ab12"\]\{font-size:14px!important\}\}/);
  assert.match(css, /html:not\(\.cms-editing\) \[data-cms="ab12"\]\[data-cms="ab12"\]\{display:none!important\}/);
  assert.equal(effectiveStyle(map.ab12, 'm', 'color').from, 'd', 'phones inherit desktop');
  assert.equal(effectiveStyle(map.ab12, 'm', 'font-size').value, '14px');
  assert.equal(effectiveStyle(map.ab12, 't', 'font-size'), null);
  // Clearing values removes the entry entirely.
  map = withStyle(withStyle(withHidden(map, 'ab12', 't', false), 'ab12', 'd', 'color', ''), 'ab12', 'm', 'font-size', '');
  assert.deepEqual(map, {});
  // Tampered maps cannot inject CSS either.
  assert.equal(cssFromMap({ 'x"]{}*{': { d: { color: 'red}*{x' } } }), '');
  assert.deepEqual(parseStyleMap('not json'), {});
});

import { withFreePlacement, withoutFreePlacement, isFreePlaced } from '../admin/editor-tools.js';

test('free placement: desktop only by default, tablets and phones stay in flow; turning off cleans up', () => {
  let map = withFreePlacement({}, 'a1', 'd', { x: 12.34, y: 80.4, w: 40 });
  assert.deepEqual(map.a1.d, { position: 'absolute', left: '12.3%', top: '80px', width: '40%' });
  assert.deepEqual(map.a1.t, { position: 'static', width: 'auto' });
  assert.deepEqual(map.a1.m, { position: 'static', width: 'auto' });
  assert.ok(isFreePlaced(map.a1, 'd'));
  assert.ok(!isFreePlaced(map.a1, 't'), 'tablet stays in flow');
  assert.ok(!isFreePlaced(map.a1, 'm'), 'phone stays in flow');
  assert.match(cssFromMap(map), /left:12\.3%!important/);

  // Arranging phones and tablets too replaces their in-flow overrides.
  map = withFreePlacement(map, 'a1', 'm', { x: 5, y: 10, w: 90 });
  assert.ok(isFreePlaced(map.a1, 'm'));
  map = withFreePlacement(map, 'a1', 't', { x: 1, y: 2, w: 50 });
  assert.ok(isFreePlaced(map.a1, 't'));
  // Back to normal flow on tablet only, desktop untouched.
  map = withoutFreePlacement(map, 'a1', 't');
  assert.ok(!isFreePlaced(map.a1, 't'));
  assert.ok(isFreePlaced(map.a1, 'd'));
  // Everything off: nothing left over.
  map = withoutFreePlacement(withoutFreePlacement(map, 'a1', 'm'), 'a1', 'd');
  map = withoutFreePlacement(map, 'a1', 't');
  assert.ok(!isFreePlaced(map.a1, 'd') && !isFreePlaced(map.a1, 't') && !isFreePlaced(map.a1, 'm'));
  assert.ok(!map.a1 || !Object.values(map.a1).some((v) => v.position === 'absolute'));
});

test('free placement CSS: phones never get placement rules, so they keep the theme look', () => {
  const map = withFreePlacement(withStyle({}, 'p1', 'd', 'color', '#0d3862'), 'p1', 'd', { x: 50, y: 20, w: 25 });
  const css = cssFromMap(map);
  assert.match(css, /@media \(min-width: 1200px\)\{\[data-cms="p1"\]\[data-cms="p1"\]\{position:absolute!important;left:50%!important;top:20px!important;width:25%!important\}\}/);
  assert.match(css, /^\[data-cms="p1"\]\[data-cms="p1"\]\{color:#0d3862!important\}/m, 'other desktop styles still apply everywhere');
  assert.doesNotMatch(css, /width:auto|position:static/, 'no tablet/phone overrides needed');
  // Tablets arranged on their own: the desktop placement then covers tablets and up; tablets override it.
  assert.match(cssFromMap(withFreePlacement(map, 'p1', 't', { x: 1, y: 1, w: 50 })), /@media \(min-width: 768px\)\{\[data-cms="p1"\]/);
  // Phones arranged on their own: normal per-device output.
  assert.match(cssFromMap(withFreePlacement(map, 'p1', 'm', { x: 5, y: 5, w: 90 })), /@media \(max-width: 767\.98px\)\{\[data-cms="p1"\]\[data-cms="p1"\]\{position:absolute/);
});

test('free placement keeps pictures at their pixel width', () => {
  const map = withFreePlacement({}, 'i1', 'd', { x: 10, y: 0, w: 12.5, px: 160.4 });
  assert.equal(map.i1.d.width, '160px');
});

test('a resized placed picture keeps its theme size on phones', () => {
  let map = withFreePlacement({}, 'i2', 'd', { x: 10, y: 0, px: 173 });
  map = withStyle(map, 'i2', 'd', 'height', '173px');
  const css = cssFromMap(map);
  assert.match(css, /@media \(min-width: 1200px\)\{[^}]*height:173px/);
  assert.doesNotMatch(css.replace(/@media \(min-width: 1200px\)\{[^}]*\}\}/, ''), /height/);
});

import { coverOverflow, shiftFocus } from '../admin/editor-tools.js';

test('reframing: dragging a covering picture moves the visible part, within its edges', () => {
  // A 1600x900 photo in a 160x160 circle: scaled to 284x160, so 124px to spare sideways, none vertically.
  const [ox, oy] = coverOverflow(1600, 900, 160, 160);
  assert.equal(Math.round(ox), 124);
  assert.equal(Math.round(oy), 0);
  assert.equal(shiftFocus(50, ox / 2, ox), 0, 'dragging right by half the spare width shows the left edge');
  assert.equal(shiftFocus(50, -620, ox), 100, 'never past the right edge');
  assert.equal(shiftFocus(50, 40, oy), 50, 'no spare height: nothing to move');
  assert.equal(cleanStyleValue('object-position', '12.5% 80%'), '12.5% 80%');
  assert.equal(cleanStyleValue('object-position', 'url(x) 1%'), null);
});

test('dragging the only thing in a column moves the whole column (so two columns can swap places)', () => {
  // section > row > [colA > wrap > img, colB > (h2, p)]
  const img = el('IMG');
  const wrap = el('DIV', 'img-wrap', [img]);
  const colA = el('DIV', 'col-lg-6', [wrap]);
  const h2 = el('H2'); const p = el('P');
  const colB = el('DIV', 'col-lg-6', [h2, p]);
  const row = el('DIV', 'row', [colA, colB]);
  el('SECTION', '', [row]);
  const opts = { isRow: (n) => n.className.split(' ').includes('row'), shown: (n) => n.children, stop: () => false };
  assert.equal(swapColumn(img, opts), colA, 'a picture alone in its column carries the column');
  assert.equal(swapColumn(colB, opts), colB, 'a selected column is the column');
  assert.equal(swapColumn(h2, opts), null, 'a heading next to other text moves on its own');
  assert.equal(swapColumn(row, opts), null, 'a row is not inside a row');
  assert.equal(swapColumn(img, { ...opts, stop: (n) => n === wrap }), null, 'never climbs out of a widget');
});

test('dragging snaps to the centre and edges of the section and of other items, with a guide line for each', async () => {
  const { snapGuides } = await import('../admin/editor-tools.js');
  const frame = { left: 0, top: 0, width: 1000, height: 400 };
  // 200 wide box at 397: its centre (497) is 3 px off the section's centre → snaps to 500.
  const a = snapGuides({ left: 397, top: 50, width: 200, height: 40 }, frame);
  assert.equal(a.dx, 3);
  assert.equal(a.dy, 0, 'nothing near vertically');
  assert.deepEqual(a.lines, [{ axis: 'x', at: 500, from: 0, to: 400, centre: true }]);
  // Middle of the section vertically too: both lines.
  const b = snapGuides({ left: 400, top: 182, width: 200, height: 40 }, frame);
  assert.equal(b.dy, -2);
  assert.deepEqual(b.lines.map((l) => [l.axis, l.at, l.centre]), [['x', 500, true], ['y', 200, true]]);
  // Too far: no snap, no lines.
  assert.deepEqual(snapGuides({ left: 380, top: 50, width: 200, height: 40 }, frame), { dx: 0, dy: 0, lines: [] });
  // Left edge lines up with another item's left edge.
  const c = snapGuides({ left: 104, top: 300, width: 50, height: 20 }, frame, [{ left: 100, top: 20, width: 300, height: 30 }]);
  assert.equal(c.dx, -4);
  assert.deepEqual(c.lines, [{ axis: 'x', at: 100, from: 20, to: 320, centre: false }]);
  // The nearest target wins.
  assert.equal(snapGuides({ left: 3, top: 300, width: 50, height: 20 }, frame, [{ left: 5, top: 0, width: 10, height: 10 }]).dx, 2);
});
