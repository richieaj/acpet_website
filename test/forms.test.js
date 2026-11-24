// Forms: definitions, rendering, validation, mail tags, CSV, mail delivery.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-forms-'));
process.env.DB_PATH = path.join(tmp, 'test.sqlite');
process.env.MAIL_TRANSPORT = 'json';
for (const k of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM']) delete process.env[k];

const { db } = await import('../src/db.js');
const F = await import('../src/forms.js');
after(() => { db.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const contact = () => ({
  name: 'Contact',
  fields: [
    { type: 'text', label: 'Your Name', required: true },
    { type: 'email', label: 'Your Email', required: true },
    { type: 'select', label: 'Topic', options: ['Research', 'Media'] },
    { type: 'checkboxes', label: 'Interests', options: ['a', 'b', 'c'] },
    { type: 'textarea', label: 'Message', required: true },
  ],
  settings: { to: ['team@example.org'], replyTo: 'your-email', autoReply: { enabled: false } },
});

test('field names come from labels, stay unique, and never change once given', () => {
  const f = F.normalizeForm({ name: 'X', fields: [
    { type: 'text', label: 'Your Name' }, { type: 'text', label: 'Your Name' }, { type: 'text', label: 'आपका नाम' },
  ] });
  assert.deepEqual(f.fields.map((x) => x.name), ['your-name', 'your-name-2', 'field-3']);
  const renamed = F.normalizeForm({ name: 'X', fields: [{ ...f.fields[0], label: 'Full name' }] });
  assert.equal(renamed.fields[0].name, 'your-name');
});

test('bad form settings are refused with a clear message', () => {
  assert.throws(() => F.normalizeForm({ ...contact(), settings: { to: ['not-an-email'] } }), /email address/i);
  assert.throws(() => F.normalizeForm({ name: 'X', fields: [{ type: 'select', label: 'Pick' }] }), /option/i);
  assert.throws(() => F.normalizeForm({ ...contact(), settings: { replyTo: 'your-name' } }), /email field/i);
  assert.throws(() => F.normalizeForm({ name: '', fields: [] }), /name/i);
  assert.throws(() => F.normalizeForm({ name: 'X', fields: [{ type: 'file', label: 'CV' }] }), /type/i);
});

test('messages get Contact Form 7 defaults', () => {
  const f = F.normalizeForm(contact());
  assert.equal(f.settings.messages.success, 'Thank you for your message. It has been sent.');
  assert.equal(f.settings.button, 'Send');
  assert.equal(f.settings.body, '[all-fields]');
});

test('rendering escapes text and never shows recipients or the auto reply', () => {
  const def = contact();
  def.fields[0].label = '<script>alert(1)</script>';
  def.fields[0].placeholder = '"><img src=x onerror=alert(1)>';
  def.fields[2].options = ['<b>x</b>', 'y'];
  def.settings.autoReply = { enabled: true, to: 'your-email', subject: 'Secret subject', body: 'Secret reply' };
  const id = F.createForm(def, 'test');
  const html = F.renderForm(F.getForm(id), { token: 'tok' });
  assert.ok(!html.includes('<script>alert'));
  assert.ok(!html.includes('<img src=x'));
  assert.ok(!html.includes('<b>x</b>'));
  assert.ok(!html.includes('team@example.org'));
  assert.ok(!html.includes('Secret reply'));
  assert.match(html, /name="_hp"/);
  assert.match(html, /name="_t" value="tok"/);
  assert.match(html, new RegExp(`action="/form/${id}"`));
  assert.ok(!F.renderForm(F.getForm(id), { edit: true }).includes('name="_t"'));
});

test('two copies of one form on a page get different element ids', () => {
  const id = F.createForm(contact(), 'test');
  const ids = (h) => [...h.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  const a = ids(F.renderForm(F.getForm(id), { instance: 1 }));
  const b = ids(F.renderForm(F.getForm(id), { instance: 2 }));
  assert.ok(a.length > 3);
  assert.equal(a.filter((x) => b.includes(x)).length, 0);
});

test('submissions are checked against the form, not trusted', () => {
  const form = F.normalizeForm(contact());
  const ok = { 'your-name': ' Asha ', 'your-email': 'asha@example.org', topic: 'Media', interests: 'a', message: 'Hi', evil: 'x' };
  let r = F.validateSubmission(form, ok);
  assert.deepEqual(r.errors, {});
  assert.equal(r.values['your-name'], 'Asha');
  assert.ok(!('evil' in r.values));
  assert.deepEqual(F.validateSubmission(form, { ...ok, interests: ['a', 'b'] }).values.interests, ['a', 'b']);
  assert.ok(F.validateSubmission(form, { ...ok, interests: ['a', 'zzz'] }).errors.interests);
  assert.ok(F.validateSubmission(form, { ...ok, 'your-name': '' }).errors['your-name']);
  assert.ok(F.validateSubmission(form, { ...ok, 'your-email': 'nope' }).errors['your-email']);
  assert.ok(F.validateSubmission(form, { ...ok, topic: 'Other' }).errors.topic);
  r = F.validateSubmission(form, { ...ok, 'your-name': 'x'.repeat(10000) });
  assert.equal(r.values['your-name'].length, 400);
});

test('every field type validates its own way', () => {
  const form = F.normalizeForm({ name: 'T', fields: [
    { type: 'tel', label: 'Phone' }, { type: 'number', label: 'Age', min: 1, max: 120 },
    { type: 'url', label: 'Site' }, { type: 'date', label: 'Day' },
    { type: 'radio', label: 'Size', options: ['S', 'M'] }, { type: 'acceptance', label: 'I agree', required: true },
  ] });
  const good = { phone: '+91 98765 43210', age: '30', site: 'https://example.org', day: '2026-11-24', size: 'M', 'i-agree': '1' };
  assert.deepEqual(F.validateSubmission(form, good).errors, {});
  const bad = F.validateSubmission(form, { phone: 'call me', age: '300', site: 'javascript:alert(1)', day: '2026-13-45', size: 'XL' }).errors;
  assert.deepEqual(Object.keys(bad).sort(), ['age', 'day', 'i-agree', 'phone', 'site', 'size']);
});

test('mail tags fill in values; unknown tags stay', () => {
  const form = F.normalizeForm(contact());
  const values = { 'your-name': 'Asha', 'your-email': 'a@b.org', topic: 'Media', interests: ['a', 'b'], message: 'Hello' };
  assert.equal(F.fillTags('[your-name] at [page] on [date] [nope]', form, values, { page: '/contact-us/', date: '24 Nov 2026' }),
    'Asha at /contact-us/ on 24 Nov 2026 [nope]');
  assert.equal(F.fillTags('[all-fields]', form, values, {}),
    'Your Name: Asha\nYour Email: a@b.org\nTopic: Media\nInterests: a, b\nMessage: Hello');
});

test('CSV export is safe to open in Excel', () => {
  const form = F.normalizeForm(contact());
  const csv = F.submissionsCsv(form, [{ created_at: '2026-11-24 10:00:00', page: '/x/', mail: 'sent',
    data: JSON.stringify({ 'your-name': '=1+1', message: 'a, "b"' }) }]);
  assert.match(csv, /'=1\+1/);
  assert.match(csv, /"a, ""b"""/);
});

test('a form used on a page cannot be deleted', () => {
  const id = F.createForm(contact(), 'test');
  db.prepare("INSERT INTO pages (slug, title, blocks) VALUES ('uses-form', 'Uses form', ?)")
    .run(JSON.stringify([{ id: 'b1', html: `<div data-cms-form="${id}"></div>` }]));
  assert.throws(() => F.deleteForm(id), (e) => e.status === 409 && e.pages[0].slug === 'uses-form');
  const free = F.createForm(contact(), 'test');
  F.deleteForm(free);
  assert.equal(F.getForm(free), null);
});

test('saving a form keeps the previous version in History', () => {
  const id = F.createForm(contact(), 'test');
  F.updateForm(id, { ...F.getForm(id), name: 'Renamed' }, 'test');
  const rev = db.prepare('SELECT data FROM revisions WHERE scope = ?').get(`form:${id}`);
  assert.equal(JSON.parse(rev.data).name, 'Contact');
  assert.equal(F.getForm(id).name, 'Renamed');
});

test('form tokens: too fast, fine, expired, forged', () => {
  const now = Date.now();
  assert.equal(F.checkToken(5, F.formToken(5, now - 1000, 's'), 's', now), 'fast');
  assert.equal(F.checkToken(5, F.formToken(5, now - 60000, 's'), 's', now), 'ok');
  assert.equal(F.checkToken(5, F.formToken(5, now - 2 * 86400000, 's'), 's', now), 'expired');
  assert.equal(F.checkToken(5, F.formToken(6, now - 60000, 's'), 's', now), 'bad');
  assert.equal(F.checkToken(5, 'junk', 's', now), 'bad');
});

// ---------- mail ----------

const M = await import('../src/mail.js');
const { getSetting } = await import('../src/db.js');

function submission(formId, values) {
  return Number(db.prepare('INSERT INTO form_submissions (form_id, data, page) VALUES (?, ?, ?)')
    .run(formId, JSON.stringify(values), '/contact-us/').lastInsertRowid);
}
const mailOf = (id) => db.prepare('SELECT mail FROM form_submissions WHERE id = ?').get(id).mail;

test('without mail settings a submission is kept and marked "not set up"', async () => {
  const id = F.createForm(contact(), 'test');
  const sid = submission(id, { 'your-name': 'A' });
  await M.deliverSubmission(F.getForm(id), sid, { 'your-name': 'A' }, { page: '/x/' });
  assert.equal(mailOf(sid), 'not set up');
  assert.equal(M.sentMail.length, 0);
});

test('mail settings: password stored sealed and never handed back', () => {
  assert.throws(() => M.setMailSettings({ host: 'smtp.example.org', port: 587, from: 'nope' }), /email address/i);
  M.setMailSettings({ host: 'smtp.example.org', port: 587, user: 'web', password: 'Sup3r-Secret', from: 'web@example.org', fromName: 'ACPET' });
  const s = M.getMailSettings();
  assert.equal(s.hasPassword, true);
  assert.ok(!JSON.stringify(s).includes('Sup3r-Secret'));
  assert.ok(!String(getSetting('mail')).includes('Sup3r-Secret'));
  M.setMailSettings({ ...s, password: '' });
  assert.equal(M.getMailSettings().hasPassword, true, 'an empty password keeps the stored one');
  assert.equal(M.mailReady(), true);
});

test('staff mail: tags filled, Reply-To is the visitor, no header injection', async () => {
  const def = contact();
  def.settings.subject = 'Hi\r\nBcc: spy@evil.example [your-name]';
  def.settings.cc = ['cc@example.org'];
  const id = F.createForm(def, 'test');
  const values = { 'your-name': 'Asha\r\nBcc: spy@evil.example', 'your-email': 'asha@example.org', message: 'Hello' };
  const sid = submission(id, values);
  M.sentMail.length = 0;
  await M.deliverSubmission(F.getForm(id), sid, values, { page: '/contact-us/' });
  assert.equal(M.sentMail.length, 1);
  const m = M.sentMail[0];
  assert.ok(!/[\r\n]/.test(m.subject));
  assert.deepEqual(m.to, ['team@example.org']);
  assert.deepEqual(m.cc, ['cc@example.org']);
  assert.equal(m.replyTo, 'asha@example.org');
  assert.match(m.from, /web@example\.org/);
  assert.match(m.text, /Your Name: Asha/);
  assert.equal(mailOf(sid), 'sent');
  const row = db.prepare('SELECT mail_to FROM form_submissions WHERE id = ?').get(sid);
  assert.equal(row.mail_to, 'To: team@example.org; CC: cc@example.org', 'who it went to is kept with the message');
});

test('auto reply only when turned on, and only to a valid address', async () => {
  const def = contact();
  def.settings.autoReply = { enabled: true, to: 'your-email', subject: 'Thanks [your-name]', body: 'We got: [message]' };
  const id = F.createForm(def, 'test');
  M.sentMail.length = 0;
  const v = { 'your-name': 'Ravi', 'your-email': 'ravi@example.org', message: 'Hi' };
  await M.deliverSubmission(F.getForm(id), submission(id, v), v, {});
  assert.equal(M.sentMail.length, 2);
  assert.deepEqual(M.sentMail[1].to, ['ravi@example.org']);
  assert.equal(M.sentMail[1].subject, 'Thanks Ravi');
  assert.match(db.prepare('SELECT mail_to FROM form_submissions ORDER BY id DESC').get().mail_to, /Automatic reply: ravi@example.org/);
  M.sentMail.length = 0;
  const bad = { ...v, 'your-email': 'not-an-email' };
  await M.deliverSubmission(F.getForm(id), submission(id, bad), bad, {});
  assert.equal(M.sentMail.length, 1, 'no auto reply to an invalid address');
  const off = F.createForm(contact(), 'test');
  M.sentMail.length = 0;
  await M.deliverSubmission(F.getForm(off), submission(off, v), v, {});
  assert.equal(M.sentMail.length, 1, 'no auto reply when it is off');
});

test('a form with no recipients still saves, marked as having none', async () => {
  const id = F.createForm({ ...contact(), settings: {} }, 'test');
  const sid = submission(id, {});
  await M.deliverSubmission(F.getForm(id), sid, {}, {});
  assert.equal(mailOf(sid), 'no recipients');
});

// ---------- moving the Contact Form 7 form ----------

const { migrateCf7, stripRecaptcha } = await import('../src/cf7.js');
const cf7Block = fs.readFileSync(new URL('./fixtures/cf7-contact-block.html', import.meta.url), 'utf8');

test('the Contact Form 7 form becomes a form with the same fields, and the page keeps only a marker', () => {
  const r = migrateCf7(cf7Block);
  assert.ok(r);
  const f = F.normalizeForm(r.form);
  assert.deepEqual(f.fields.map((x) => [x.name, x.type, x.required, x.placeholder, x.hideLabel]), [
    ['your-name', 'text', true, 'Your Name', true],
    ['subject', 'tel', true, 'Phone Number', true],
    ['your-email', 'email', false, 'Your Email', true],
    ['message', 'textarea', true, 'Message', true],
  ]);
  assert.equal(f.fields[3].maxlength, 2000);
  assert.equal(f.settings.button, 'Send Message');
  assert.equal(f.settings.replyTo, 'your-email');
  const out = r.html('42');
  assert.match(out, /<div data-cms-form="42" data-cms-widget="form"><\/div>/);
  assert.ok(!out.includes('<form'));
  assert.ok(!out.includes('g-recaptcha'));
  assert.ok(!out.includes('_wpcf7_ak_'), 'Akismet fields go with the old form');
  assert.match(out, /\.wpcf7-form-control\.wpcf7-submit \{/, 'the page keeps the old form\'s own styles');
  // Everything outside the old form is untouched, byte for byte.
  const start = cf7Block.indexOf('<div class="wpcf7 no-js"');
  assert.equal(out.slice(0, start), cf7Block.slice(0, start));
  assert.ok(out.endsWith(cf7Block.slice(cf7Block.lastIndexOf('</div>\n                            </div>'))));
  assert.equal(migrateCf7(out), null, 'running it again changes nothing');
});

test('the reCAPTCHA script is removed, nothing else', () => {
  const html = '<p>a</p>\n <script src="https://www.google.com/recaptcha/enterprise.js" async="" defer=""></script>\n<!--end-->';
  assert.equal(stripRecaptcha(html), '<p>a</p>\n \n<!--end-->');
  assert.equal(stripRecaptcha('<script src="/x.js"></script>'), '<script src="/x.js"></script>');
});

test('npm run secrets keeps the saved mail password working', async () => {
  const { execFileSync } = await import('node:child_process');
  const { DatabaseSync } = await import('node:sqlite');
  const { seal, unseal } = await import('../src/security.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-secrets-'));
  const dbFile = path.join(dir, 'db.sqlite');
  const d = new DatabaseSync(dbFile);
  d.exec('CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT)');
  d.prepare('INSERT INTO settings VALUES (?, ?)').run('session_secret', 'old-dev-key');
  d.prepare('INSERT INTO settings VALUES (?, ?)').run('mail', JSON.stringify({ host: 'smtp.example.org', from: 'a@b.org', pass: seal('Mail-Pass-1', 'old-dev-key') }));
  d.close();
  const env = { ...process.env, DB_PATH: dbFile, ENV_FILE: path.join(dir, 'secret.env') };
  delete env.SESSION_SECRET;
  execFileSync(process.execPath, [new URL('../scripts/secrets.js', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')], { env, stdio: 'pipe' });
  const next = fs.readFileSync(env.ENV_FILE, 'utf8').match(/SESSION_SECRET=(\w+)/)[1];
  const d2 = new DatabaseSync(dbFile);
  const mail = JSON.parse(d2.prepare("SELECT value FROM settings WHERE key = 'mail'").get().value);
  d2.close();
  assert.equal(unseal(mail.pass, next), 'Mail-Pass-1');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a new field placed above an existing one never takes its name', () => {
  const f = F.normalizeForm({ name: 'X', fields: [
    { type: 'text', label: 'Your Name' }, // new, added above
    { type: 'text', label: 'Your Name', name: 'your-name' }, // existing: mail tags and old answers use this name
  ] });
  assert.deepEqual(f.fields.map((x) => x.name), ['your-name-2', 'your-name']);
});

test('content export: the clean copy keeps pages and forms but no accounts, messages, mail settings or recipients', async () => {
  const { cleanCopy } = await import('../scripts/export-content.js');
  const { setSetting } = await import('../src/db.js');
  db.prepare("INSERT INTO users (username, password_hash) VALUES ('export-test', 'x')").run();
  setSetting('mail', '{"host":"smtp.example.org"}');
  const id = F.createForm({ name: 'Export test', fields: [{ type: 'email', label: 'Email', required: true }], settings: { to: 'owner@example.org', bcc: 'b@example.org' } });
  db.prepare("INSERT INTO form_submissions (form_id, data, ip) VALUES (?, '{}', '1.2.3.4')").run(id);
  const file = path.join(tmp, 'export.sqlite');
  db.prepare('VACUUM INTO ?').run(file);
  cleanCopy(file);
  const { DatabaseSync } = await import('node:sqlite');
  const c = new DatabaseSync(file, { readOnly: true });
  const n = (sql) => c.prepare(sql).get().n;
  assert.equal(n('SELECT COUNT(*) n FROM users'), 0);
  assert.equal(n('SELECT COUNT(*) n FROM form_submissions'), 0);
  assert.equal(n("SELECT COUNT(*) n FROM settings WHERE key = 'mail'"), 0);
  const s = JSON.parse(c.prepare('SELECT settings FROM forms WHERE id = ?').get(id).settings);
  assert.deepEqual([s.to, s.cc, s.bcc], [[], [], []]);
  assert.ok(s.subject);
  c.close();
});

test('content export packs the optimised-picture list, so a new server serves the fast copies', async () => {
  const { contentPaths } = await import('../scripts/export-content.js');
  const root = fs.mkdtempSync(path.join(tmp, 'root-'));
  assert.deepEqual(contentPaths(root), ['public/wp-content', 'public/_opt']);
  fs.mkdirSync(path.join(root, 'data'));
  fs.writeFileSync(path.join(root, 'data', 'opt-manifest.json'), '{}');
  assert.deepEqual(contentPaths(root), ['public/wp-content', 'public/_opt', 'data/opt-manifest.json']);
});
