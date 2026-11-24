import { test } from 'node:test';
import assert from 'node:assert/strict';
import { optimizeHtml } from '../src/perf.js';

const page = '<html><head></head><body><div class="owl-carousel">'
  + '<img src="/a.png"><img src="/b.png"><img src="/c.png"><img src="/d.png"><img src="/e.png">'
  + '</div><script>startSliders()</script></body></html>';

test('visitor pages load slider images eagerly; the editor gets no extra script', () => {
  const visitor = optimizeHtml(page);
  assert.match(visitor, /<img loading="lazy"[^>]*src="\/e.png"/, 'images are still marked lazy in the HTML');
  assert.match(visitor, /\.owl-carousel img\[loading="lazy"\],\.carousel img\[loading="lazy"\][^<]*<\/script><\/body>/,
    'covers Owl and Bootstrap sliders and runs last, just before </body>');
  assert.doesNotMatch(optimizeHtml(page, { edit: true }), /owl-carousel img\[/);
});
