import { resolve } from 'node:path';

function integer(name, fallback, min, max) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(name + ' is invalid');
  return value;
}
export const config = Object.freeze({
  port: integer('PORT', 3000, 1, 65535),
  dataDir: resolve(process.env.DATA_DIR || './data'),
  adminUsername: process.env.ADMIN_USERNAME || 'admin',
  adminPassword: process.env.ADMIN_PASSWORD || '',
  publicOrigin: (process.env.PUBLIC_ORIGIN || 'http://localhost:8694').replace(/\/$/, ''),
  sourceUrl: process.env.SOURCE_CODE_URL || '',
  secureCookie: process.env.COOKIE_SECURE === 'true',
  registration: process.env.ALLOW_REGISTRATION !== 'false',
  trustProxy: integer('TRUST_PROXY_HOPS', 0, 0, 3),
  sessionHours: integer('ADMIN_SESSION_HOURS', 8, 1, 72),
  clientMinutes: integer('CLIENT_SESSION_MINUTES', 30, 5, 1440),
});
if (!/^[\p{L}\p{N}_.-]{3,40}$/u.test(config.adminUsername)) throw new Error('ADMIN_USERNAME must contain 3-40 valid username characters');
if (config.adminPassword.length < 16 || config.adminPassword.length > 128) throw new Error('ADMIN_PASSWORD must contain 16-128 characters');
const origin = new URL(config.publicOrigin);
if (!['http:', 'https:'].includes(origin.protocol) || origin.origin !== config.publicOrigin) throw new Error('PUBLIC_ORIGIN must be an HTTP(S) origin without path, credentials, query or fragment');
if (process.env.NODE_ENV === 'production' && origin.protocol === 'https:' && !config.secureCookie) {
  throw new Error('Set COOKIE_SECURE=true when PUBLIC_ORIGIN uses HTTPS');
}

if (process.env.NODE_ENV === 'production' && !config.sourceUrl) {
  throw new Error('SOURCE_CODE_URL must point to the corresponding source of this deployment');
}
if (config.sourceUrl) {
  const source = new URL(config.sourceUrl);
  if (!['http:', 'https:'].includes(source.protocol) || source.username || source.password) {
    throw new Error('SOURCE_CODE_URL must be an HTTP(S) URL without credentials');
  }
}
