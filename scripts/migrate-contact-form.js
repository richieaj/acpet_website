#!/usr/bin/env node
// One-off: moves the WordPress Contact Form 7 form(s) to the site's own Forms, so the contact page works
// without WordPress. Safe to run again: pages already moved are skipped. Back up first: npm run backup
//   node scripts/migrate-contact-form.js
import { addRevision, db, pageSnapshot, tx } from '../src/db.js';
import { createForm, listForms } from '../src/forms.js';
import { migrateCf7, stripRecaptcha } from '../src/cf7.js';

const pages = db.prepare("SELECT * FROM pages WHERE blocks LIKE '%wpcf7%' OR blocks LIKE '%recaptcha%'").all();
let changed = 0;
tx(() => {
  for (const row of pages) {
    const blocks = JSON.parse(row.blocks);
    let formId = null;
    const next = blocks.map((b) => {
      let html = stripRecaptcha(b.html);
      const found = migrateCf7(html);
      if (found) {
        formId ??= listForms().find((f) => f.name === found.form.name)?.id ?? createForm(found.form, 'migration');
        html = found.html(formId);
      }
      return html === b.html ? b : { ...b, html };
    });
    if (next.every((b, i) => b === blocks[i])) continue;
    addRevision(`page:${row.id}`, pageSnapshot({ ...row, blocks }), 'migration');
    db.prepare("UPDATE pages SET blocks = ?, updated_at = datetime('now') WHERE id = ?").run(JSON.stringify(next), row.id);
    changed++;
    console.log(`/${row.slug}${row.slug ? '/' : ''}: ${formId ? `contact form moved to form #${formId}` : 'reCAPTCHA script removed'}`);
  }
});
console.log(changed ? `Done: ${changed} page(s) changed (old versions kept in History).` : 'Nothing to move.');
console.log('Next: set where its emails go (admin → Forms → Contact us → Email) and the mail settings (Forms → Email settings).');
