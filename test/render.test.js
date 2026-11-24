import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as cheerio from 'cheerio';
import { disableScripts } from '../src/render.js';

// What a browser would see: the type attribute of every <script> element after parsing.
const types = (html) => {
  const $ = cheerio.load(html);
  return $('script').toArray().map((el) => $(el).attr('type') ?? null);
};

test('disableScripts makes every script inert, even with tricky attributes', () => {
  const cases = [
    '<script src="https://cdnjs.cloudflare.com/x.js"></script>',
    '<script src="https://cdnjs.cloudflare.com/x.js" data-x=">"></script>',
    "<script data-x='>' src=x></script>",
    '<script type="module" type="text/cms-disabled">alert(1)</script>',
    '<script data-a=" type=module" type="module">alert(1)</script>',
    '<SCRIPT\nsrc=x\n>alert(1)</SCRIPT>',
    '<script/src=x>alert(1)</script>',
    '<script src=x data-q=a"b>alert(1)</script>',
  ];
  for (const html of cases) {
    const out = disableScripts(html);
    assert.deepEqual(types(out), ['text/cms-disabled'], `still runnable: ${html} -> ${out}`);
  }
});

test('disableScripts remembers the original type and keeps other attributes and content', () => {
  const out = disableScripts('<p>hi</p><script type="module" src="/a.js" defer>go()</script><script>x()</script>');
  const $ = cheerio.load(out);
  const [a, b] = $('script').toArray().map((el) => $(el));
  assert.equal(a.attr('data-cms-type'), 'module');
  assert.equal(a.attr('src'), '/a.js');
  assert.notEqual(a.attr('defer'), undefined);
  assert.equal(a.text(), 'go()');
  assert.equal(b.attr('data-cms-type'), '');
  assert.match(out, /^<p>hi<\/p>/);
  assert.equal(disableScripts('<div>no scripts</div><scripts>'), '<div>no scripts</div><scripts>');
});

test('a cut never splits a letter that takes two code units (e.g. 𝐇)', async () => {
  const { safeSlice } = await import('../src/render.js');
  const t = 'ab𝐇𝐲cd';
  assert.equal(safeSlice(t, 3, 6), '𝐇𝐲', 'a start inside 𝐇 moves back to its first half');
  assert.equal(safeSlice(t, 2, 5), '𝐇', 'an end inside 𝐲 moves back before it');
  assert.equal(safeSlice('plain text', 2, 6), 'ain ');
});

test('known CDN files get an integrity hash; tags that already have one are left alone', async () => {
  const { addSri } = await import('../src/render.js');
  const fa = '<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.6.0/css/all.min.css">';
  const out = addSri(`${fa}\n<script src="https://cdnjs.cloudflare.com/ajax/libs/aos/2.3.4/aos.js"></script>`);
  assert.match(out, /all\.min\.css" integrity="sha384-h\/hnnw1Bi4nbpD6kE7nYfCXzovi622sY5WBxww8ARKwpdLj5kUWjRuyiXaD1U2JT" crossorigin="anonymous">/);
  assert.match(out, /aos\.js" integrity="sha384-n1AULnKdMJlK1oQCLNDL9qZsDgXtH6jRYFCpBtWFc\+a9Yve0KSoMn575rk755NJZ" crossorigin="anonymous"><\/script>/);
  const has = '<script src="https://cdnjs.cloudflare.com/ajax/libs/aos/2.3.4/aos.js" integrity="sha384-x" crossorigin="anonymous"></script>';
  assert.equal(addSri(has), has);
  assert.equal(addSri('<link href="https://example.org/a.css">'), '<link href="https://example.org/a.css">');
});
