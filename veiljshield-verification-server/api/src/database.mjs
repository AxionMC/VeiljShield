import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, existsSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes, generateKeyPairSync, createPrivateKey, createPublicKey } from 'node:crypto';
import { config } from './config.mjs';
import { hashVerifier, md5, now } from './security.mjs';

mkdirSync(config.dataDir, { recursive: true, mode: 0o700 });
function secretFile(name, generate) {
  const path = join(config.dataDir, name);
  if (!existsSync(path)) writeFileSync(path, generate(), { mode: 0o600, flag: 'wx' });
  return readFileSync(path);
}
export const masterKey = secretFile('master.key', () => randomBytes(32));
if (masterKey.length !== 32) throw new Error('Invalid master.key; restore the original data volume');
export const signingKey = createPrivateKey(secretFile('ed25519-private.pem', () => {
  return generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' });
}));
export const publicKey = createPublicKey(signingKey).export({ type: 'spki', format: 'der' }).toString('base64');
export const db = new DatabaseSync(join(config.dataDir, 'verification.sqlite'));
try { chmodSync(join(config.dataDir, 'verification.sqlite'), 0o600); } catch { /* Some mounted Windows volumes do not expose POSIX permissions. */ }
db.exec(`
  PRAGMA journal_mode=WAL;
  PRAGMA foreign_keys=ON;
  PRAGMA busy_timeout=5000;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL, is_admin INTEGER NOT NULL DEFAULT 0,
    disabled INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS apps (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, version TEXT NOT NULL DEFAULT '1.0.0',
    status TEXT NOT NULL DEFAULT 'active', check_hwid INTEGER NOT NULL DEFAULT 1,
    min_version TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS roles (
    id INTEGER PRIMARY KEY, app_id INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE,
    name TEXT NOT NULL, constants TEXT NOT NULL DEFAULT '[]', class_key TEXT NOT NULL,
    UNIQUE(app_id,name)
  );
  CREATE TABLE IF NOT EXISTS grants (
    id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL, disabled INTEGER NOT NULL DEFAULT 0,
    hwid TEXT, UNIQUE(user_id,role_id)
  );
  CREATE TABLE IF NOT EXISTS web_sessions (
    hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    csrf TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'web', expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS client_sessions (
    hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    app_id INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE,
    sealed_state TEXT NOT NULL, expires_at INTEGER NOT NULL,
    last_seen INTEGER NOT NULL, hwid TEXT, version TEXT NOT NULL DEFAULT '', revoked INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS cards (
    id INTEGER PRIMARY KEY, hash TEXT NOT NULL UNIQUE, prefix TEXT NOT NULL,
    role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    days INTEGER NOT NULL, expires_at INTEGER NOT NULL,
    redeemed_by INTEGER REFERENCES users(id), redeemed_at INTEGER, created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS audit (
    id INTEGER PRIMARY KEY, user_id INTEGER, action TEXT NOT NULL,
    target TEXT NOT NULL DEFAULT '', ip TEXT NOT NULL DEFAULT '',
    detail TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS grants_user ON grants(user_id);
  CREATE INDEX IF NOT EXISTS sessions_expiry ON client_sessions(expires_at);
  CREATE INDEX IF NOT EXISTS audit_created ON audit(created_at);
  PRAGMA user_version=1;
`);
const adminExists = db.prepare('SELECT id FROM users WHERE is_admin=1').get();
if (!adminExists) {
  db.prepare('INSERT INTO users(username,password_hash,is_admin,created_at) VALUES(?,?,1,?)')
    .run(config.adminUsername, await hashVerifier(md5(config.adminPassword)), now());
  console.log('Initial administrator created. Password is never printed.');
}
export const getUser = id => db.prepare('SELECT id,username,is_admin,disabled,created_at FROM users WHERE id=?').get(id);
export const audit = (req, action, target = '', detail = '') => {
  db.prepare('INSERT INTO audit(user_id,action,target,ip,detail,created_at) VALUES(?,?,?,?,?,?)')
    .run(req.user?.id ?? null, action, String(target), req.ip || '', String(detail).slice(0, 500), now());
};
export function transaction(operation) {
  db.exec('BEGIN IMMEDIATE');
  try { const result = operation(); db.exec('COMMIT'); return result; }
  catch (error) { db.exec('ROLLBACK'); throw error; }
}
export function prune() {
  const time = now();
  db.prepare('DELETE FROM web_sessions WHERE expires_at<?').run(time);
  db.prepare('DELETE FROM client_sessions WHERE expires_at<?').run(time);
  db.prepare('DELETE FROM audit WHERE created_at<?').run(time - 90 * 86400000);
}
