// Loads secrets and settings from a .env file before anything else reads process.env.
// ENV_FILE can point outside the project (recommended on servers); values already set in the
// environment win over the file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = process.env.ENV_FILE || path.join(ROOT, '.env');
if (fs.existsSync(file)) process.loadEnvFile(file);

export const IS_PROD = process.env.NODE_ENV === 'production';
// HTTPS-only cookies and HSTS: on in production, or when forced for an HTTPS test setup.
export const SECURE = process.env.COOKIE_SECURE === '1' || (IS_PROD && process.env.COOKIE_SECURE !== '0');
