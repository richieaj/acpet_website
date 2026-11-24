// Sending form emails over the client's SMTP service (Amazon SES, Microsoft 365, Google Workspace…).
import nodemailer from 'nodemailer';
import { db, getSessionSecret, getSetting, setSetting } from './db.js';
import { seal, unseal } from './security.js';
import { fillTags, isEmail } from './forms.js';

// MAIL_TRANSPORT=json (tests): nothing leaves the machine; each message is kept here instead.
export const sentMail = [];

const oneLine = (s) => String(s ?? '').replace(/[\r\n]+/g, ' ').trim();
const stored = () => { try { return JSON.parse(getSetting('mail') || '{}'); } catch { return {}; } };
const fromEnv = () => !!process.env.SMTP_HOST;

function config() {
  if (fromEnv()) {
    const e = process.env;
    return { host: e.SMTP_HOST, port: Number(e.SMTP_PORT) || 587, secure: Number(e.SMTP_PORT) === 465 ? 'tls' : 'starttls',
      user: e.SMTP_USER || '', pass: e.SMTP_PASS || '', from: e.SMTP_FROM || '', fromName: e.SMTP_FROM_NAME || '' };
  }
  const s = stored();
  let pass = '';
  if (s.pass) { try { pass = unseal(s.pass, getSessionSecret()); } catch { pass = ''; } }
  return { host: s.host || '', port: s.port || 587, secure: s.secure === 'tls' ? 'tls' : 'starttls',
    user: s.user || '', pass, from: s.from || '', fromName: s.fromName || '' };
}

/** What the admin may see: never the password. */
export function getMailSettings() {
  const c = config();
  return { host: c.host, port: c.port, secure: c.secure, user: c.user, from: c.from, fromName: c.fromName,
    hasPassword: !!c.pass, fromEnv: fromEnv() };
}

export function setMailSettings(input = {}) {
  const host = oneLine(input.host).slice(0, 200);
  const port = Number(input.port) || 587;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('The port must be a number from 1 to 65535.');
  const from = oneLine(input.from).slice(0, 254);
  if (from && !isEmail(from)) throw new Error('"Send from" must be an email address.');
  if (host && !/^[a-z0-9.-]+$/i.test(host)) throw new Error('The server name can only contain letters, digits, dots and dashes.');
  const old = stored();
  const next = { host, port, secure: input.secure === 'tls' ? 'tls' : 'starttls',
    user: oneLine(input.user).slice(0, 200), from, fromName: oneLine(input.fromName).slice(0, 100) };
  // An empty password field keeps the stored one; staff never see it again after saving.
  next.pass = input.password ? seal(String(input.password), getSessionSecret()) : (input.clearPassword ? '' : old.pass || '');
  setSetting('mail', JSON.stringify(next));
}

export const mailReady = () => { const c = config(); return !!(c.host && c.from); };

function transport(c) {
  if (process.env.MAIL_TRANSPORT === 'json') return nodemailer.createTransport({ jsonTransport: true });
  return nodemailer.createTransport({
    host: c.host, port: c.port, secure: c.secure === 'tls', requireTLS: c.secure !== 'tls',
    auth: c.user ? { user: c.user, pass: c.pass } : undefined,
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 10000,
  });
}

/** Plain-text email; every header value is forced onto one line. */
export async function sendMail({ to, cc = [], bcc = [], replyTo, subject, text }) {
  const c = config();
  if (!c.host || !c.from) throw new Error('Email is not set up');
  const list = (a) => (Array.isArray(a) ? a : [a]).map(oneLine).filter(isEmail);
  const msg = {
    from: c.fromName ? { name: oneLine(c.fromName), address: c.from } : c.from,
    to: list(to), cc: list(cc), bcc: list(bcc),
    replyTo: replyTo && isEmail(oneLine(replyTo)) ? oneLine(replyTo) : undefined,
    subject: oneLine(subject).slice(0, 300),
    text: String(text ?? ''),
  };
  if (!msg.to.length && !msg.cc.length && !msg.bcc.length) throw new Error('No valid recipient');
  const info = await transport(c).sendMail(msg);
  if (process.env.MAIL_TRANSPORT === 'json') {
    sentMail.push({ ...msg, from: typeof msg.from === 'string' ? msg.from : `${msg.from.name} <${msg.from.address}>` });
  }
  return info;
}

const today = () => new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });

/** Emails staff (and the visitor, if the auto reply is on) and records the result. Never throws. */
export async function deliverSubmission(form, submissionId, values, meta = {}) {
  const s = form.settings;
  const m = { date: today(), ...meta };
  let status;
  const sentTo = [];
  try {
    if (!mailReady()) status = 'not set up';
    else if (!s.to.length && !s.cc.length && !s.bcc.length) status = 'no recipients';
    else {
      await sendMail({
        to: s.to, cc: s.cc, bcc: s.bcc,
        replyTo: s.replyTo ? values[s.replyTo] : undefined,
        subject: fillTags(s.subject, form, values, m),
        text: fillTags(s.body, form, values, m),
      });
      status = 'sent';
      sentTo.push(...[['To', s.to], ['CC', s.cc], ['BCC', s.bcc]].filter(([, a]) => a.length).map(([k, a]) => `${k}: ${a.join(', ')}`));
    }
  } catch (err) {
    status = `failed: ${oneLine(err.message).slice(0, 200)}`;
  }
  // The auto reply goes out even when the staff copy could not; the visitor still deserves it.
  const ar = s.autoReply;
  if (ar?.enabled && mailReady() && isEmail(values[ar.to])) {
    try {
      await sendMail({ to: values[ar.to], replyTo: s.to[0], subject: fillTags(ar.subject, form, values, m), text: fillTags(ar.body, form, values, m) });
      sentTo.push(`Automatic reply: ${values[ar.to]}`);
    } catch (err) {
      status += `; auto reply failed: ${oneLine(err.message).slice(0, 200)}`;
    }
  }
  db.prepare('UPDATE form_submissions SET mail = ?, mail_to = ? WHERE id = ?').run(status, sentTo.join('; ') || null, submissionId);
}
