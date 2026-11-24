// Moving a WordPress Contact Form 7 form to the site's own forms (see scripts/migrate-contact-form.js).
import * as cheerio from 'cheerio';

const START = /<div class="wpcf7[\s"]/;

// The end of the <div> that opens at `start`, counting nested divs.
function divEnd(html, start) {
  const re = /<div\b|<\/div>/gi;
  re.lastIndex = start;
  let depth = 0;
  for (let m; (m = re.exec(html));) {
    depth += m[0].toLowerCase() === '</div>' ? -1 : 1;
    if (depth === 0) return m.index + m[0].length;
  }
  return -1;
}

function fieldFrom($, el) {
  const $el = $(el);
  const tag = el.tagName.toLowerCase();
  const cls = $el.attr('class') || '';
  const placeholder = $el.attr('placeholder') || '';
  let type = tag === 'textarea' ? 'textarea' : tag === 'select' ? 'select' : ($el.attr('type') || 'text');
  if (cls.includes('wpcf7-email')) type = 'email';
  if (cls.includes('wpcf7-tel')) type = 'tel';
  // The live form asks for a phone number in a plain text box; keep its name, check it as a phone number.
  if (type === 'text' && /phone|mobile/i.test(placeholder)) type = 'tel';
  if (!['text', 'email', 'tel', 'number', 'url', 'date', 'textarea', 'select'].includes(type)) return null;
  const field = {
    name: $el.attr('name'),
    type,
    label: placeholder || $el.attr('name'),
    hideLabel: !!placeholder,
    placeholder,
    required: $el.attr('aria-required') === 'true' || cls.includes('wpcf7-validates-as-required'),
  };
  const max = Number($el.attr('maxlength'));
  if (max > 0 && type !== 'select') field.maxlength = max;
  if (type === 'select') field.options = $el.find('option').map((_, o) => $(o).text().trim()).get().filter(Boolean);
  return field;
}

/**
 * Finds a Contact Form 7 form in some HTML. Returns null when there is none, or
 * { form, html(id) }: the form definition, and the HTML with the old form replaced by the marker for form `id`.
 * Only the old form's own markup changes; its <style> rules stay on the page.
 */
export function migrateCf7(html) {
  const m = START.exec(html);
  if (!m) return null;
  const start = m.index;
  const end = divEnd(html, start);
  if (end < 0) return null;
  const old = html.slice(start, end);
  const $ = cheerio.load(old, null, false);
  const fields = $('.wpcf7-form-control-wrap').map((_, w) => $(w).find('input, textarea, select').get(0)).get()
    .map((el) => fieldFrom($, el)).filter(Boolean);
  if (!fields.length) return null;
  const button = $('input[type="submit"], button[type="submit"]').first();
  const styles = $('style').map((_, s) => $.html(s)).get().join('\n');
  const email = fields.find((f) => f.type === 'email');
  const form = {
    name: 'Contact us',
    fields,
    settings: {
      subject: 'Website contact form: [your-name]',
      replyTo: email ? email.name : '',
      button: (button.attr('value') || button.text() || 'Send').trim(),
    },
  };
  return {
    form,
    html: (id) => `${html.slice(0, start)}${styles ? `${styles}\n` : ''}<div data-cms-form="${Number(id)}" data-cms-widget="form"></div>${html.slice(end)}`,
  };
}

/** Removes the Google reCAPTCHA script tag the old form needed. */
export const stripRecaptcha = (html) => html.replace(/<script\b[^>]*\bsrc="https:\/\/www\.google\.com\/recaptcha\/[^"]*"[^>]*><\/script>/gi, '');
