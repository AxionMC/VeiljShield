import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { randomBytes } from 'node:crypto';
import { db, masterKey, audit, transaction } from './database.mjs';
import { config } from './config.mjs';
import { now, token, digest, md5, verifyVerifier, seal, unseal, javaHash, ApiError } from './security.mjs';
import { base64, exchange, crypt, signed, magicCounter, constantBytes } from './protocol-crypto.mjs';
const result = (res, code, message) => res.json({ code, message });
const permission = (userId,appId) => db.prepare(`SELECT g.*,r.name,r.constants,r.class_key FROM grants g JOIN roles r ON r.id=g.role_id
  WHERE g.user_id=? AND r.app_id=? ORDER BY r.id`).all(userId,appId);
const live = grants => grants.filter(g=>!g.disabled && g.expires_at>now());
const loginLimit = rateLimit({ windowMs:15*60000,limit:40,standardHeaders:'draft-8',legacyHeaders:false,message:{code:99,message:'登录过于频繁'} });
export const legacy = Router();
legacy.post('/login',loginLimit,async(req,res)=>{
  const b=req.body;
  if (typeof b.username!=='string' || b.username.length>40 || typeof b.password!=='string' || b.password.length>128) return result(res,4,'账号或密码错误');
  const appId=Number(b.software_id);
  if(!Number.isSafeInteger(appId)) return result(res,6,'软件不存在');
  const app=db.prepare('SELECT * FROM apps WHERE id=?').get(appId);
  if(!app || app.status==='stopped') return result(res,6,'软件已停止服务');
  if(app.status==='maintenance')return result(res,9,'软件维护中');
  const user=db.prepare('SELECT * FROM users WHERE username=?').get(b.username);
  const hashed=b.e==='true';
  const verifier=hashed ? b.password.toLowerCase() : md5(b.password);
  if(hashed && !/^[a-f0-9]{32}$/.test(verifier))return result(res,4,'账号或密码错误');
  const fallback='scrypt$00000000000000000000000000000000$'+'0'.repeat(128);
  if(!await verifyVerifier(verifier,user?.password_hash || fallback) || !user) return result(res,4,'账号或密码错误');
  if(user.disabled)return result(res,5,'账号已封禁');
  const grants=permission(user.id,app.id),active=live(grants);
  if(!active.length)return result(res,grants.some(g=>g.disabled)?7:8,'没有有效订阅');
  let state;
  try {state=exchange(b);} catch {return result(res,99,'密钥交换失败');}
  const raw=token(),time=now();
  db.prepare(`INSERT INTO client_sessions(hash,user_id,app_id,sealed_state,expires_at,last_seen) VALUES(?,?,?,?,?,?)`)
    .run(digest(raw),user.id,app.id,seal(masterKey,state),time+config.clientMinutes*60000,time);
  req.user=user;audit(req,'client.login',app.id);
  res.json({code:0,entity:signed({uid:user.id,jwt:raw,n:state.nonce,p:state.p,
    roles:active.map(g=>({rank_name:g.name,expired_date:new Date(g.expires_at).toISOString().slice(0,-1)}))})});
});
function versionBelow(version,min){
  if(!min)return false;
  if(typeof version!=='string'||!/^\d+(\.\d+){0,3}$/.test(version))return true;
  const left=version.split('.').map(Number),right=min.split('.').map(Number);
  for(let i=0;i<Math.max(left.length,right.length);i++){if((left[i]||0)!==(right[i]||0))return (left[i]||0)<(right[i]||0);}
  return false;
}
legacy.post('/heartbeat',(req,res)=>{
  const raw=req.get('verify-token');
  if(!raw || raw.length>200)return result(res,2,'会话无效');
  const session=db.prepare('SELECT * FROM client_sessions WHERE hash=?').get(digest(raw));
  if(!session || session.revoked || session.expires_at<now())return result(res,2,'会话过期');
  const user=db.prepare('SELECT * FROM users WHERE id=?').get(session.user_id);
  const app=db.prepare('SELECT * FROM apps WHERE id=?').get(session.app_id);
  if(!user || user.disabled || !app || app.status==='stopped')return result(res,1,'账号或软件不可用');
  if(app.status==='maintenance')return result(res,9,'软件维护中');
  let reply;
  try {
    reply=transaction(()=>{
      const state=unseal(masterKey,session.sealed_state);
      const payload=JSON.parse(crypt(state,base64(req.body.data,180000)).toString('utf8'));
      if(!payload || Array.isArray(payload) || typeof payload!=='object' || !Number.isSafeInteger(payload.t) || Math.abs(now()-payload.t)>60000)throw new ApiError(400,'请求时间无效');
      const grants=live(permission(user.id,app.id));
      if(!grants.length)throw new ApiError(403,'订阅已失效');
      const initial=Object.hasOwn(payload,'+'),suspicion=Object.hasOwn(payload,'-'),heartbeat=Object.hasOwn(payload,'_');
      if([initial,suspicion,heartbeat].filter(Boolean).length!==1)throw new ApiError(400,'未知消息类型');
      if(!initial && !state.ready)throw new ApiError(401,'请先完成设备验证');
      let data={t:now()};
      if(initial){
        if(typeof payload.h!=='string'||payload.h.length<1||payload.h.length>512)throw new ApiError(400,'机器码无效');
        if(versionBelow(payload.v,app.min_version))throw new ApiError(426,'版本过低');
        const known=grants.filter(g=>g.hwid).map(g=>g.hwid);
        if(app.check_hwid && known.some(h=>h!==payload.h))throw new ApiError(409,'机器码不匹配');
        if(app.check_hwid)for(const grant of grants)if(!grant.hwid)db.prepare('UPDATE grants SET hwid=? WHERE id=?').run(payload.h,grant.id);
        state.ready=true;state.magic=randomBytes(16).toString('base64');
        const magic=Buffer.from(state.magic,'base64'),counter=magicCounter(magic);
        data={t:now(),h:payload.h,m:state.magic,
          c:grants.map(g=>({h:String(javaHash(g.name)),e:crypt(state,constantBytes(JSON.parse(g.constants)),counter).toString('base64')})),
          k:grants.map(g=>({h:String(javaHash(g.name)),e:crypt(state,Buffer.from(g.class_key,'base64'),counter).toString('base64')}))};
        session.hwid=payload.h;session.version=typeof payload.v==='string'?payload.v.slice(0,40):'';
        audit({...req,user},'client.verified',app.id);
      }else{
        const bound=grants.filter(g=>g.hwid).map(g=>g.hwid);
        if(app.check_hwid && bound.some(h=>h!==session.hwid))throw new ApiError(409,'机器码已变更');
        if(versionBelow(session.version,app.min_version))throw new ApiError(426,'版本过低');
      }
      if(suspicion){data.b=true;audit({...req,user},'client.risk_report',app.id,typeof payload.r==='string'?payload.r:'客户端主动上报');}
      const envelope=signed(data),encrypted=crypt(state,Buffer.from(JSON.stringify(data),'utf8'));
      db.prepare('UPDATE client_sessions SET sealed_state=?,last_seen=?,expires_at=?,hwid=?,version=?,revoked=? WHERE hash=?')
        .run(seal(masterKey,state),now(),now()+config.clientMinutes*60000,session.hwid||null,session.version||'',suspicion?1:0,session.hash);
      return {code:0,entity:{data:encrypted.toString('base64'),signature:envelope.signature}};
    });
  }catch(error){
    db.prepare('UPDATE client_sessions SET revoked=1 WHERE hash=?').run(session.hash);
    const code=error.status===409?3:error.status===426?4:error.status===403?8:99;
    return result(res,code,'验证失败，请重新登录或联系管理员');
  }
  res.json(reply);
});
