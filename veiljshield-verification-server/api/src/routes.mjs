import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { db, publicKey, audit, transaction } from './database.mjs';
import { config } from './config.mjs';
import { authenticated, administrator, buildToken } from './auth.mjs';
import { ApiError, now, token, digest, positive, string, username, password, md5, hashVerifier, javaHash } from './security.mjs';

export const api = Router();
const page = req => Math.max(0, Math.min(1000000, Number.parseInt(req.query.offset, 10) || 0));
const need = (table, id) => {
  const allowed = new Set(['apps','users','roles','grants','cards']);
  if (!allowed.has(table)) throw new Error('Invalid table');
  const row = db.prepare('SELECT * FROM ' + table + ' WHERE id=?').get(positive(id));
  if (!row) throw new ApiError(404, '记录不存在');
  return row;
};
const future = value => {
  const time = Date.parse(value);
  if (!Number.isFinite(time) || time <= now() || time > now() + 36500 * 86400000) throw new ApiError(400, '到期时间不正确');
  return time;
};
const safeUser = row => { const { password_hash, ...user } = row; return user; };
const roleView = row => ({ id: row.id, app_id: row.app_id, name: row.name, constants: JSON.parse(row.constants), hash: javaHash(row.name), app_name: row.app_name });
const grantList = userId => db.prepare(`SELECT g.id,g.user_id,g.role_id,g.expires_at,g.disabled,g.hwid,
  u.username,r.name AS role_name,a.name AS app_name,a.id AS app_id FROM grants g
  JOIN users u ON u.id=g.user_id JOIN roles r ON r.id=g.role_id JOIN apps a ON a.id=r.app_id
  WHERE (? IS NULL OR g.user_id=?) ORDER BY g.id DESC LIMIT 500`).all(userId, userId);
const createGrant = (userId, roleId, until) => {
  db.prepare(`INSERT INTO grants(user_id,role_id,expires_at) VALUES(?,?,?)
    ON CONFLICT(user_id,role_id) DO UPDATE SET expires_at=excluded.expires_at,disabled=0`).run(userId, roleId, until);
};
function appMetadata(id) {
  const app = need('apps', id);
  const roles = db.prepare('SELECT * FROM roles WHERE app_id=? ORDER BY id').all(app.id);
  return { software_id: app.id, name: app.name, version: app.version, check_hwid: !!app.check_hwid,
    public_key: publicKey, signature_algorithm: 'Ed25519',
    roles: roles.map(role => ({ rank_name: role.name, hash: javaHash(role.name), magic_key: role.class_key })),
    verification_server: config.publicOrigin + '/' };
}
// The existing Java helper uses these exact two headers, not verify-token.
api.post('/admin/software-information', buildToken, (req, res) => {
  if (req.get('veiljshield-uid') && Number(req.get('veiljshield-uid')) !== req.user.id) throw new ApiError(403, '构建账户不匹配');
  res.json({ code: 0, entity: appMetadata(req.body.software_id) });
});
api.use(authenticated);
api.get('/me/grants', (req, res) => res.json({ items: grantList(req.user.id) }));
api.post('/me/redeem', (req, res) => {
  const raw = string(req.body.code, '卡密', 10, 100).trim();
  transaction(() => {
    const card = db.prepare('SELECT * FROM cards WHERE hash=?').get(digest(raw));
    if (!card || card.redeemed_by || card.expires_at < now()) throw new ApiError(400, '卡密无效、已使用或已过期');
    const existing = db.prepare('SELECT expires_at FROM grants WHERE user_id=? AND role_id=?').get(req.user.id, card.role_id);
    const until = Math.max(now(), existing?.expires_at || 0) + card.days * 86400000;
    createGrant(req.user.id, card.role_id, until);
    db.prepare('UPDATE cards SET redeemed_by=?,redeemed_at=? WHERE id=? AND redeemed_by IS NULL').run(req.user.id, now(), card.id);
    audit(req, 'card.redeem', card.id);
  });
  res.json({ ok: true, items: grantList(req.user.id) });
});
api.use(administrator);
api.get('/overview', (req, res) => {
  const count = (sql, ...params) => db.prepare(sql).get(...params).n;
  const since = now() - 7 * 86400000;
  const counts = db.prepare("SELECT strftime('%Y-%m-%d',created_at/1000,'unixepoch') AS day, COUNT(*) AS count FROM audit WHERE action='client.login' AND created_at>=? GROUP BY day").all(since);
  const trend = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(now() - (6 - i) * 86400000).toISOString().slice(0,10);
    return { day, count: counts.find(x => x.day === day)?.count || 0 };
  });
  res.json({ apps: count('SELECT COUNT(*) AS n FROM apps'), users: count('SELECT COUNT(*) AS n FROM users'),
    activeGrants: count('SELECT COUNT(*) AS n FROM grants WHERE disabled=0 AND expires_at>?', now()),
    online: count('SELECT COUNT(*) AS n FROM client_sessions WHERE revoked=0 AND expires_at>? AND last_seen>?', now(), now()-5*60000),
    loginsToday: count("SELECT COUNT(*) AS n FROM audit WHERE action='client.login' AND created_at>=?", Date.parse(new Date().toISOString().slice(0,10)+'T00:00:00Z')),
    trend, recent: db.prepare('SELECT a.*,u.username FROM audit a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 7').all() });
});
api.get('/apps', (req, res) => {
  const items = db.prepare('SELECT * FROM apps ORDER BY id DESC').all().map(app => ({ ...app,
    roles: db.prepare('SELECT * FROM roles WHERE app_id=? ORDER BY id').all(app.id).map(roleView) }));
  res.json({ items });
});
api.post('/apps', (req, res) => {
  const name = string(req.body.name, '软件名称', 1, 80), version = string(req.body.version || '1.0.0', '版本号', 1, 40);
  const appId = Number(db.prepare('INSERT INTO apps(name,version,created_at) VALUES(?,?,?)').run(name, version, now()).lastInsertRowid);
  db.prepare('INSERT INTO roles(app_id,name,class_key) VALUES(?,?,?)').run(appId, '基础用户组', randomBytes(16).toString('base64'));
  audit(req, 'app.create', appId, name); res.status(201).json({ id: appId });
});
api.patch('/apps/:id', (req, res) => {
  const app = need('apps', req.params.id), body = req.body;
  const name = body.name === undefined ? app.name : string(body.name, '软件名称', 1, 80);
  const status = body.status ?? app.status;
  if (!['active','maintenance','stopped'].includes(status)) throw new ApiError(400, '软件状态不正确');
  const version = body.version === undefined ? app.version : string(body.version, '版本号', 1, 40);
  const min = body.min_version === undefined ? app.min_version : string(body.min_version, '最低版本', 0, 40);
  if (min && !/^\d+(\.\d+){0,3}$/.test(min)) throw new ApiError(400, '最低版本请使用数字与点');
  if (body.check_hwid !== undefined && typeof body.check_hwid !== 'boolean') throw new ApiError(400, '绑定设置格式错误');
  db.prepare('UPDATE apps SET name=?,status=?,version=?,min_version=?,check_hwid=? WHERE id=?')
    .run(name,status,version,min,body.check_hwid === undefined ? app.check_hwid : Number(body.check_hwid),app.id);
  audit(req, 'app.update', app.id, status); res.json({ ok: true });
});
api.get('/apps/:id/integration', (req, res) => res.json(appMetadata(req.params.id)));
api.post('/apps/:id/roles', (req, res) => {
  const app = need('apps', req.params.id), name = string(req.body.name, '用户组名称', 1, 80);
  if (db.prepare('SELECT id FROM roles WHERE app_id=? AND name=?').get(app.id, name)) throw new ApiError(409, '用户组已存在');
  const collision = db.prepare('SELECT name FROM roles WHERE app_id=?').all(app.id).find(x => javaHash(x.name) === javaHash(name));
  if (collision) throw new ApiError(409, '该名称与现有用户组哈希冲突，请换一个名称');
  db.prepare('INSERT INTO roles(app_id,name,class_key) VALUES(?,?,?)').run(app.id,name,randomBytes(16).toString('base64'));
  audit(req, 'role.create', app.id, name); res.status(201).json({ ok: true });
});
api.put('/roles/:id/constants', (req, res) => {
  const role = need('roles', req.params.id), constants = req.body.constants;
  if (!Array.isArray(constants) || constants.length > 200 || constants.some(v => typeof v !== 'string' || Buffer.byteLength(v,'utf8') > 32767) || Buffer.byteLength(JSON.stringify(constants)) > 150000) throw new ApiError(400, '云常量格式或长度不正确');
  db.prepare('UPDATE roles SET constants=? WHERE id=?').run(JSON.stringify(constants), role.id);
  audit(req,'role.constants',role.id); res.json({ ok: true });
});
api.get('/users', (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.slice(0,40) : '';
  res.json({ items: db.prepare('SELECT id,username,is_admin,disabled,created_at FROM users WHERE username LIKE ? ORDER BY id DESC LIMIT 200 OFFSET ?').all('%'+search+'%',page(req)),
    total: db.prepare('SELECT COUNT(*) AS n FROM users WHERE username LIKE ?').get('%'+search+'%').n });
});
api.post('/users', async (req, res) => {
  const name = username(req.body.username), pass = password(req.body.password);
  const hash = await hashVerifier(md5(pass));
  if (db.prepare('SELECT id FROM users WHERE username=?').get(name)) throw new ApiError(409, '用户名已存在');
  const id = Number(db.prepare('INSERT INTO users(username,password_hash,created_at) VALUES(?,?,?)').run(name,hash,now()).lastInsertRowid);
  audit(req, 'user.create',id); res.status(201).json({ id });
});
api.patch('/users/:id', (req, res) => {
  const user = need('users', req.params.id);
  if (user.is_admin || user.id === req.user.id) throw new ApiError(400, '管理员账号不支持在此封禁');
  if (typeof req.body.disabled !== 'boolean') throw new ApiError(400, '账号状态格式错误');
  db.prepare('UPDATE users SET disabled=? WHERE id=?').run(Number(req.body.disabled),user.id);
  if (req.body.disabled) { db.prepare('DELETE FROM web_sessions WHERE user_id=?').run(user.id); db.prepare('UPDATE client_sessions SET revoked=1 WHERE user_id=?').run(user.id); }
  audit(req,'user.status',user.id,String(req.body.disabled)); res.json({ ok: true });
});
api.get('/grants', (req,res) => res.json({ items: grantList(null) }));
api.post('/grants', (req,res) => {
  const user = need('users',req.body.user_id), role = need('roles',req.body.role_id);
  const until = future(req.body.expires_at);createGrant(user.id,role.id,until);
  audit(req,'grant.create',user.id,role.name);res.status(201).json({ ok: true });
});
api.patch('/grants/:id', (req,res) => {
  const grant = need('grants',req.params.id);
  if (typeof req.body.disabled !== 'boolean') throw new ApiError(400,'授权状态格式错误');
  db.prepare('UPDATE grants SET disabled=? WHERE id=?').run(Number(req.body.disabled),grant.id);
  audit(req,'grant.status',grant.id,String(req.body.disabled));res.json({ ok: true });
});
api.post('/grants/:id/reset-hwid', (req,res) => {
  const grant = need('grants',req.params.id);
  db.prepare('UPDATE grants SET hwid=NULL WHERE id=?').run(grant.id);
  const role = need('roles',grant.role_id);
  db.prepare('UPDATE client_sessions SET revoked=1 WHERE user_id=? AND app_id=?').run(grant.user_id,role.app_id);
  audit(req,'grant.reset_hwid',grant.id);res.json({ ok: true });
});
api.get('/cards', (req,res) => res.json({ items:db.prepare(`SELECT c.id,c.prefix,c.days,c.expires_at,c.redeemed_at,c.created_at,r.name AS role_name,a.name AS app_name,u.username
  FROM cards c JOIN roles r ON r.id=c.role_id JOIN apps a ON a.id=r.app_id LEFT JOIN users u ON u.id=c.redeemed_by ORDER BY c.id DESC LIMIT 200 OFFSET ?`).all(page(req)) }));
api.post('/cards', (req,res) => {
  const role = need('roles',req.body.role_id), count = positive(req.body.count,'数量'), days = positive(req.body.days,'天数');
  if (count>100 || days>36500) throw new ApiError(400,'每批最多 100 张，天数最多 36500');
  const expires = future(req.body.expires_at), codes = [];
  transaction(() => {
    for (let i=0;i<count;i++) {
      const code = 'VJ-'+randomBytes(18).toString('hex').toUpperCase().match(/.{1,6}/g).join('-');
      db.prepare('INSERT INTO cards(hash,prefix,role_id,days,expires_at,created_at) VALUES(?,?,?,?,?,?)')
        .run(digest(code),code.slice(0,11),role.id,days,expires,now());codes.push(code);
    }
    audit(req,'card.create',role.id,String(count));
  });
  res.status(201).json({ codes, message:'卡密仅显示一次，请立即保存' });
});
api.get('/sessions', (req,res) => res.json({ items: db.prepare(`SELECT s.hash AS id,s.last_seen,s.expires_at,s.hwid,s.version,s.revoked,u.username,a.name AS app_name FROM client_sessions s
  JOIN users u ON u.id=s.user_id JOIN apps a ON a.id=s.app_id WHERE s.expires_at>? ORDER BY s.last_seen DESC LIMIT 200 OFFSET ?`).all(now(),page(req)) }));
api.delete('/sessions/:id', (req,res) => {
  const id = string(req.params.id,'会话标识',64,64);
  db.prepare('UPDATE client_sessions SET revoked=1 WHERE hash=?').run(id);audit(req,'session.revoke',id.slice(0,12));res.json({ ok:true });
});
api.get('/audit', (req,res) => res.json({ items: db.prepare('SELECT a.*,u.username FROM audit a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 100 OFFSET ?').all(page(req)) }));
api.post('/access-tokens', (req,res) => {
  const raw=token(),expires=now()+7*86400000;
  db.prepare("INSERT INTO web_sessions(hash,user_id,csrf,kind,expires_at) VALUES(?,?,?,'build',?)").run(digest(raw),req.user.id,token(),expires);
  audit(req,'build_token.create',req.user.id);res.status(201).json({ token:raw,user_id:req.user.id,expires_at:expires });
});
api.delete('/access-tokens', (req,res) => {
  db.prepare("DELETE FROM web_sessions WHERE user_id=? AND kind='build'").run(req.user.id);audit(req,'build_token.revoke',req.user.id);res.json({ ok:true });
});
api.get('/settings', (req,res) => res.json({ publicKey,publicOrigin:config.publicOrigin,sourceUrl:config.sourceUrl,license:'AGPL-3.0-only',registration:config.registration,heartbeatMinutes:4,clientSessionMinutes:config.clientMinutes }));
