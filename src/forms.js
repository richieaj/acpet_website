// Forms built in the admin: definitions, the HTML the site shows, and checking what visitors send.
import crypto from 'node:crypto';
import { addRevision, db } from './db.js';
import { escapeHtml } from './render.js';

export const FIELD_TYPES = ['text', 'email', 'tel', 'number', 'url', 'date', 'textarea', 'select', 'radio', 'checkboxes', 'acceptance'];
const CHOICE = new Set(['select', 'radio', 'checkboxes']);
const TEXT_MAX = 400;
const TEXTAREA_MAX = 5000;

export const DEFAULT_MESSAGES = {
  success: 'Thank you for your message. It has been sent.',
  invalid: 'One or more fields have an error. Please check and try again.',
  failed: 'There was an error trying to send your message. Please try again later.',
};

const EMAIL_RE = /^[^\s@<>,;:"()[\]\\]+@[^\s@<>,;:"()[\]\\]+\.[^\s@<>,;:"()[\]\\]+$/;
export const isEmail = (s) => typeof s === 'string' && s.length <= 254 && EMAIL_RE.test(s);

const str = (v, max = 2000) => (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, max);
const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? undefined : Number(v));
const slugify = (label) => str(label, 200).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
const addresses = (v) => (Array.isArray(v) ? v : str(v).split(/[,;\s]+/)).map((a) => str(a, 254).trim()).filter(Boolean);
// Reserved for the form's own hidden fields.
const RESERVED = new Set(['_hp', '_t']);

/** Cleans a form sent by the admin. Throws Error with a message staff can act on. */
export function normalizeForm(input = {}) {
  const name = str(input.name, 200).trim();
  if (!name) throw new Error('Give the form a name.');
  const raw = Array.isArray(input.fields) ? input.fields : [];
  if (raw.length > 100) throw new Error('A form can have at most 100 fields.');
  // An existing name is kept (mail tags and old submissions use it), so existing names are claimed first;
  // a new field gets one from its label that no other field has.
  const keeps = (f) => /^[a-z0-9][a-z0-9_-]{0,59}$/.test(f?.name || '') && !RESERVED.has(f.name);
  const used = new Set();
  const kept = raw.map((f) => (keeps(f) && !used.has(f.name) ? (used.add(f.name), f.name) : null));
  const fields = raw.map((f, i) => {
    const type = str(f?.type, 20);
    if (!FIELD_TYPES.includes(type)) throw new Error(`Field ${i + 1}: unknown type "${type}".`);
    const label = str(f.label, 300).trim();
    let fname = kept[i];
    if (!fname) {
      const base = (keeps(f) ? f.name : slugify(label)) || `field-${i + 1}`;
      fname = base;
      for (let n = 2; used.has(fname); n++) fname = `${base}-${n}`;
      used.add(fname);
    }
    const field = {
      name: fname, type, label,
      hideLabel: !!f.hideLabel,
      placeholder: str(f.placeholder, 300),
      required: !!f.required,
      help: str(f.help, 500),
      width: f.width === 'half' ? 'half' : 'full',
    };
    if (CHOICE.has(type)) {
      field.options = (Array.isArray(f.options) ? f.options : str(f.options, 20000).split('\n'))
        .map((o) => str(o, 300).trim()).filter(Boolean).slice(0, 200);
      if (!field.options.length) throw new Error(`"${label || fname}" needs at least one option.`);
    }
    if (type === 'text' || type === 'textarea' || type === 'tel' || type === 'email' || type === 'url') {
      const cap = type === 'textarea' ? TEXTAREA_MAX : TEXT_MAX;
      const m = num(f.maxlength);
      if (m !== undefined && m > 0) field.maxlength = Math.min(Math.floor(m), cap);
    }
    if (type === 'number') {
      if (num(f.min) !== undefined) field.min = num(f.min);
      if (num(f.max) !== undefined) field.max = num(f.max);
    }
    if (!label && type !== 'acceptance' && !field.placeholder) field.label = fname;
    if (type === 'acceptance' && !label) throw new Error(`Field ${i + 1}: write the text people tick to agree.`);
    return field;
  });

  const s = input.settings || {};
  const emailFields = new Set(fields.filter((f) => f.type === 'email').map((f) => f.name));
  const settings = { to: addresses(s.to), cc: addresses(s.cc), bcc: addresses(s.bcc) };
  for (const a of [...settings.to, ...settings.cc, ...settings.bcc]) {
    if (!isEmail(a)) throw new Error(`"${a}" is not an email address.`);
  }
  if ([...settings.to, ...settings.cc, ...settings.bcc].length > 20) throw new Error('At most 20 recipients in total.');
  settings.subject = str(s.subject, 300).replace(/[\r\n]+/g, ' ') || `New message from the website: ${name}`;
  settings.body = str(s.body, 20000) || '[all-fields]';
  settings.replyTo = str(s.replyTo, 60);
  if (settings.replyTo && !emailFields.has(settings.replyTo)) throw new Error('"Reply to" must be one of the form\'s email fields.');
  const ar = s.autoReply || {};
  settings.autoReply = {
    enabled: !!ar.enabled,
    to: str(ar.to, 60),
    subject: str(ar.subject, 300).replace(/[\r\n]+/g, ' ') || 'Thank you for contacting us',
    body: str(ar.body, 20000) || 'Thank you for your message. We will get back to you soon.\n\n[all-fields]',
  };
  if (settings.autoReply.enabled && !emailFields.has(settings.autoReply.to)) {
    throw new Error('Choose which email field receives the automatic reply.');
  }
  settings.button = str(s.button, 100).trim() || 'Send';
  const m = s.messages || {};
  settings.messages = Object.fromEntries(Object.entries(DEFAULT_MESSAGES).map(([k, d]) => [k, str(m[k], 500).trim() || d]));
  return { name, fields, settings };
}

// ---------- storage ----------

const parse = (row) => row && { ...row, fields: JSON.parse(row.fields), settings: JSON.parse(row.settings) };

export const listForms = () => db.prepare('SELECT * FROM forms ORDER BY name COLLATE NOCASE, id').all().map(parse);
export const getForm = (id) => parse(db.prepare('SELECT * FROM forms WHERE id = ?').get(Number(id))) || null;

export function createForm(def, _author) {
  const f = normalizeForm(def);
  const r = db.prepare('INSERT INTO forms (name, fields, settings) VALUES (?, ?, ?)')
    .run(f.name, JSON.stringify(f.fields), JSON.stringify(f.settings));
  return Number(r.lastInsertRowid);
}

export function updateForm(id, def, author) {
  const old = getForm(id);
  if (!old) return null;
  const f = normalizeForm(def);
  addRevision(`form:${old.id}`, { name: old.name, fields: old.fields, settings: old.settings }, author);
  db.prepare("UPDATE forms SET name = ?, fields = ?, settings = ?, updated_at = datetime('now') WHERE id = ?")
    .run(f.name, JSON.stringify(f.fields), JSON.stringify(f.settings), old.id);
  return getForm(old.id);
}

/** Pages (live or draft) that place this form. */
export function formUsage(id) {
  const re = new RegExp(`data-cms-form=\\\\?"${Number(id)}\\\\?"`);
  return db.prepare(`SELECT id, slug, title, blocks, tail, after, header_override, footer_override, draft FROM pages`).all()
    .filter((p) => [p.blocks, p.tail, p.after, p.header_override, p.footer_override, p.draft].some((v) => v && re.test(v)))
    .map(({ id: pid, slug, title }) => ({ id: pid, slug, title }));
}

/** Also deletes its submissions. Refused while a page uses it. */
export function deleteForm(id) {
  const pages = formUsage(id);
  if (pages.length) {
    const err = new Error('This form is used on a page. Remove it from these pages first.');
    err.status = 409;
    err.pages = pages;
    throw err;
  }
  db.prepare('DELETE FROM forms WHERE id = ?').run(Number(id));
}

// ---------- anti-spam token ----------

const sign = (id, ts, secret) => crypto.createHmac('sha256', String(secret)).update(`form:${Number(id)}.${ts}`).digest('base64url');
export const formToken = (id, ts, secret) => `${ts}.${sign(id, ts, secret)}`;

/** 'ok' | 'fast' (under 3 s: a bot) | 'expired' (over a day) | 'bad' */
export function checkToken(id, token, secret, now = Date.now()) {
  const [ts, mac] = str(token, 200).split('.');
  if (!/^\d{10,16}$/.test(ts || '') || !mac) return 'bad';
  const want = Buffer.from(sign(id, ts, secret));
  const got = Buffer.from(mac);
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return 'bad';
  const age = now - Number(ts);
  if (age < 3000) return 'fast';
  if (age > 86400000) return 'expired';
  return 'ok';
}

// ---------- rendering ----------

const attr = (k, v) => (v === undefined || v === '' || v === false ? '' : v === true ? ` ${k}` : ` ${k}="${escapeHtml(String(v))}"`);

function control(f, id, describedBy) {
  const common = `${attr('id', id)}${attr('name', f.name)}${attr('required', f.required)}${attr('aria-describedby', describedBy)}`
    + `${f.hideLabel ? attr('aria-label', f.label || f.placeholder) : ''}`;
  const cls = 'wpcf7-form-control form-control';
  if (f.type === 'textarea') {
    return `<textarea class="${cls}" rows="5"${common}${attr('maxlength', f.maxlength || TEXTAREA_MAX)}${attr('placeholder', f.placeholder)}></textarea>`;
  }
  if (f.type === 'select') {
    return `<select class="${cls} form-select"${common}><option value="">${escapeHtml(f.placeholder || 'Choose…')}</option>`
      + f.options.map((o) => `<option>${escapeHtml(o)}</option>`).join('') + '</select>';
  }
  const extra = f.type === 'number' ? `${attr('min', f.min)}${attr('max', f.max)}` : attr('maxlength', f.maxlength || TEXT_MAX);
  return `<input class="${cls}" type="${f.type}"${common}${extra}${attr('placeholder', f.placeholder)}>`;
}

function fieldHtml(f, prefix) {
  const id = `${prefix}-${f.name}`;
  const help = f.help ? `<div class="form-text" id="${id}-help">${escapeHtml(f.help)}</div>` : '';
  const err = `<div class="invalid-feedback" data-err-for="${escapeHtml(f.name)}"></div>`;
  const col = f.width === 'half' ? 'col-md-6' : 'col-12';
  const star = f.required ? ' <span class="text-danger" aria-hidden="true">*</span>' : '';
  let inner;
  if (f.type === 'radio' || f.type === 'checkboxes') {
    const t = f.type === 'radio' ? 'radio' : 'checkbox';
    inner = `<fieldset${attr('aria-describedby', help ? `${id}-help` : '')}><legend class="form-label fs-6${f.hideLabel ? ' visually-hidden' : ''}">${escapeHtml(f.label)}${star}</legend>`
      + f.options.map((o, i) => `<div class="form-check"><input class="form-check-input" type="${t}" id="${id}-${i}"${attr('name', f.name)}${attr('value', o)}${attr('required', f.required && t === 'radio')}><label class="form-check-label" for="${id}-${i}">${escapeHtml(o)}</label></div>`).join('')
      + `${err}</fieldset>${help}`;
  } else if (f.type === 'acceptance') {
    inner = `<div class="form-check"><input class="form-check-input" type="checkbox" value="1" id="${id}"${attr('name', f.name)}${attr('required', f.required)}${attr('aria-describedby', help ? `${id}-help` : '')}><label class="form-check-label" for="${id}">${escapeHtml(f.label)}${star}</label>${err}</div>${help}`;
  } else {
    const label = f.label && !f.hideLabel ? `<label class="form-label" for="${id}">${escapeHtml(f.label)}${star}</label>` : '';
    inner = `${label}${control(f, id, help ? `${id}-help` : '')}${err}${help}`;
  }
  return `<div class="${col} form-group mb-3" data-field="${escapeHtml(f.name)}">${inner}</div>`;
}

/** The form as the site shows it. edit: shown in the editor, cannot be sent. */
export function renderForm(form, { edit = false, token = '', instance = 1 } = {}) {
  const prefix = `cmsf${form.id}-${instance}`;
  const hidden = edit ? '' : `<div class="cms-form-hp" aria-hidden="true" style="position:absolute;left:-10000px;top:auto;width:1px;height:1px;overflow:hidden"><label>Leave this empty<input type="text" name="_hp" tabindex="-1" autocomplete="off"></label></div><input type="hidden" name="_t" value="${escapeHtml(token)}">`;
  return `<div class="wpcf7 cms-form" data-cms-form-id="${form.id}">`
    + `<form class="wpcf7-form cms-form-el" action="/form/${form.id}" method="post" aria-label="${escapeHtml(form.name)}"${edit ? ' onsubmit="return false"' : ''}>`
    + hidden
    + `<div class="row">${form.fields.map((f) => fieldHtml(f, prefix)).join('')}</div>`
    + `<div class="text-center mt-4"><input class="wpcf7-form-control wpcf7-submit acpet-red-btn border-0" type="submit" value="${escapeHtml(form.settings.button)}"></div>`
    + '<div class="cms-form-msg mt-3 text-center" role="status" aria-live="polite"></div>'
    + '</form></div>';
}

/** Sends forms in place with fetch; without JavaScript the browser posts normally. Added once per page. */
export const FORM_SCRIPT = `<script>(function(){if(window.cmsForms)return;window.cmsForms=1;document.addEventListener('submit',function(e){var f=e.target;if(!f.classList||!f.classList.contains('cms-form-el')||!window.fetch)return;e.preventDefault();var b=f.querySelector('[type=submit]'),m=f.querySelector('.cms-form-msg');f.querySelectorAll('.is-invalid').forEach(function(x){x.classList.remove('is-invalid')});f.querySelectorAll('[data-err-for]').forEach(function(x){x.textContent='';x.style.display=''});b.disabled=true;m.className='cms-form-msg mt-3 text-center';m.textContent='Sending…';fetch(f.action,{method:'POST',headers:{'Accept':'application/json','Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(new FormData(f)).toString()}).then(function(r){return r.json()}).then(function(j){m.textContent=j.message||'';m.classList.add(j.ok?'text-success':'text-danger');if(j.ok){f.reset();return}var first;Object.keys(j.errors||{}).forEach(function(n){var w=f.querySelector('[data-field="'+n+'"]');if(!w)return;w.querySelectorAll('input,select,textarea').forEach(function(x){x.classList.add('is-invalid');first=first||x});var t=w.querySelector('[data-err-for]');if(t){t.textContent=j.errors[n];t.style.display='block'}});if(first)first.focus()}).catch(function(){m.textContent='Could not reach the server. Please try again.';m.classList.add('text-danger')}).then(function(){b.disabled=false})})})();</script>`;

// ---------- checking a submission ----------

const clean = (v, max) => str(Array.isArray(v) ? v[0] : v, max * 2).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
const MSG = {
  required: 'Please fill out this field.',
  email: 'Please enter an email address.',
  tel: 'Please enter a phone number.',
  number: 'Please enter a number.',
  url: 'Please enter a web address starting with https://',
  date: 'Please enter a date.',
  option: 'Please choose one of the options.',
};

function validDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Only the form's own fields are kept; each is checked against its type and options. */
export function validateSubmission(form, body = {}) {
  const values = {};
  const errors = {};
  for (const f of form.fields) {
    const raw = body[f.name];
    if (f.type === 'checkboxes') {
      const list = (Array.isArray(raw) ? raw : raw == null || raw === '' ? [] : [raw]).slice(0, 200).map((v) => clean(v, 300));
      if (list.some((v) => !f.options.includes(v))) errors[f.name] = MSG.option;
      else if (f.required && !list.length) errors[f.name] = MSG.required;
      values[f.name] = [...new Set(list)];
      continue;
    }
    if (f.type === 'acceptance') {
      const on = clean(raw, 10) !== '';
      if (f.required && !on) errors[f.name] = MSG.required;
      values[f.name] = on ? 'Yes' : 'No';
      continue;
    }
    const v = clean(raw, f.type === 'textarea' ? (f.maxlength || TEXTAREA_MAX) : (f.maxlength || TEXT_MAX));
    values[f.name] = v;
    if (!v) { if (f.required) errors[f.name] = MSG.required; continue; }
    if (f.type === 'email' && !isEmail(v)) errors[f.name] = MSG.email;
    if (f.type === 'tel' && !/^[0-9+()\-.\s/]{5,30}$/.test(v)) errors[f.name] = MSG.tel;
    if (f.type === 'number') {
      const n = Number(v);
      if (!Number.isFinite(n)) errors[f.name] = MSG.number;
      else if (f.min !== undefined && n < f.min) errors[f.name] = `Please enter ${f.min} or more.`;
      else if (f.max !== undefined && n > f.max) errors[f.name] = `Please enter ${f.max} or less.`;
    }
    if (f.type === 'url') {
      let ok = false;
      try { ok = /^https?:$/.test(new URL(v).protocol); } catch { /* not a URL */ }
      if (!ok) errors[f.name] = MSG.url;
    }
    if (f.type === 'date' && !validDate(v)) errors[f.name] = MSG.date;
    if ((f.type === 'select' || f.type === 'radio') && !f.options.includes(v)) errors[f.name] = MSG.option;
  }
  return { values, errors };
}

// ---------- mail tags and export ----------

const show = (v) => (Array.isArray(v) ? v.join(', ') : v ?? '');

export function fillTags(template, form, values, meta = {}) {
  const all = form.fields.map((f) => `${f.label || f.name}: ${show(values[f.name])}`).join('\n');
  return String(template).replace(/\[([a-z0-9_-]+)\]/g, (tag, name) => {
    if (name === 'all-fields') return all;
    if (name === 'page') return meta.page ?? '';
    if (name === 'date') return meta.date ?? '';
    if (form.fields.some((f) => f.name === name)) return show(values[name]);
    return tag;
  });
}

// A cell starting with = + - @ would run as a formula in Excel.
const cell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function submissionsCsv(form, rows) {
  const head = ['Date', 'Page', ...form.fields.map((f) => f.label || f.name), 'Email'];
  const lines = rows.map((r) => {
    const d = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
    return [r.created_at, r.page, ...form.fields.map((f) => show(d[f.name])), r.mail];
  });
  return `${[head, ...lines].map((l) => l.map(cell).join(',')).join('\r\n')}\r\n`;
}
