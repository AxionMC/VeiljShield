import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { config } from './config.mjs';
import { db, getUser, audit } from './database.mjs';
import { ApiError, token, digest, equal, now, username, password, md5, hashVerifier, verifyVerifier } from './security.mjs';
const cookieName = 'veilj_session';
const options = { httpOnly: true, secure: config.secureCookie, sameSite: 'lax', path: '/', maxAge: config.sessionHours * 3600000 };
export const loginLimit = rateLimit({ windowMs: 15 * 60000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: '请求过于频繁，请稍后再试' } });
export function originCheck(req, res, next) {
  const origin = req.get('origin');
  if (origin && origin !== config.publicOrigin) return next(new ApiError(403, '来源校验失败'));
  next();
}
export function session(req, res, next) {
  const raw = (req.headers.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
  if (raw && raw.length < 200) {
    const found = db.prepare('SELECT * FROM web_sessions WHERE hash=? AND expires_at>? AND kind=?').get(digest(raw), now(), 'web');
    if (found) {
      const user = getUser(found.user_id);
      if (user && !user.disabled) { req.user = user; req.session = found; }
    }
  }
  next();
}
export function authenticated(req, res, next) {
  if (!req.user) return next(new ApiError(401, '请先登录', 'UNAUTHORIZED'));
  if (!['GET','HEAD','OPTIONS'].includes(req.method) && !equal(req.get('x-csrf-token') || '', req.session.csrf)) return next(new ApiError(403, '页面令牌已失效，请刷新后重试', 'CSRF_FAILED'));
  next();
}
export function administrator(req, res, next) {
  if (!req.user?.is_admin) return next(new ApiError(403, '需要管理员权限'));
  next();
}
export function buildToken(req, res, next) {
  if (req.user?.is_admin && req.method === 'GET') return next();
  const raw = req.get('veiljshield-api-token') || req.get('verify-token') || req.get('authorization')?.replace(/^Bearer /, '');
  const record = raw && raw.length < 200 ? db.prepare("SELECT * FROM web_sessions WHERE hash=? AND expires_at>? AND kind='build'").get(digest(raw), now()) : null;
  const user = record && getUser(record.user_id);
  if (!user?.is_admin || user.disabled) return next(new ApiError(401, '构建访问令牌无效'));
  req.user = user; next();
}
function establish(req, res, user) {
  const raw = token(), csrf = token();
  db.prepare("INSERT INTO web_sessions(hash,user_id,csrf,kind,expires_at) VALUES(?,?,?,'web',?)")
    .run(digest(raw), user.id, csrf, now() + options.maxAge);
  res.cookie(cookieName, raw, options);
  res.json({ user: getUser(user.id), csrf });
}
export const auth = Router();
auth.get('/settings', (req, res) => res.json({ registration: config.registration, sourceUrl: config.sourceUrl, license: 'AGPL-3.0-only' }));
auth.get('/me', (req, res) => res.json({ user: req.user || null, csrf: req.session?.csrf || null }));
auth.post('/login', loginLimit, async (req, res) => {
  const name = username(req.body.username), pass = password(req.body.password);
  const user = db.prepare('SELECT * FROM users WHERE username=?').get(name);
  // Perform a real scrypt even for an unknown user to reduce username timing leakage.
  const encoded = user?.password_hash || 'scrypt$00000000000000000000000000000000$' + '0'.repeat(128);
  const valid = await verifyVerifier(md5(pass), encoded);
  if (!valid || !user || user.disabled) { audit(req, 'web.login_denied', name); throw new ApiError(401, '用户名或密码错误，或账号不可用'); }
  if (req.session) db.prepare('DELETE FROM web_sessions WHERE hash=?').run(req.session.hash);
  req.user = user; audit(req, 'web.login', user.id); establish(req, res, user);
});
auth.post('/register', loginLimit, async (req, res) => {
  if (!config.registration) throw new ApiError(403, '暂未开放注册');
  const name = username(req.body.username), pass = password(req.body.password);
  const hash = await hashVerifier(md5(pass));
  if (db.prepare('SELECT id FROM users WHERE username=?').get(name)) throw new ApiError(409, '该用户名已存在');
  const id = db.prepare('INSERT INTO users(username,password_hash,created_at) VALUES(?,?,?)').run(name, hash, now()).lastInsertRowid;
  const user = getUser(Number(id)); req.user = user; audit(req, 'web.register', id); establish(req, res, user);
});
auth.post('/logout', authenticated, (req, res) => {
  db.prepare('DELETE FROM web_sessions WHERE hash=?').run(req.session.hash);
  res.clearCookie(cookieName, { ...options, maxAge: undefined }); res.json({ ok: true });
});
auth.post('/password', authenticated, async (req, res) => {
  const current = password(req.body.currentPassword), next = password(req.body.newPassword);
  const user = db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id);
  if (!await verifyVerifier(md5(current), user.password_hash)) throw new ApiError(400, '当前密码不正确');
  db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(await hashVerifier(md5(next)), user.id);
  db.prepare('DELETE FROM web_sessions WHERE user_id=?').run(user.id);
  db.prepare('DELETE FROM client_sessions WHERE user_id=?').run(user.id);
  audit(req, 'user.password_change', user.id); res.clearCookie(cookieName, { ...options, maxAge: undefined }); res.json({ ok: true });
});
