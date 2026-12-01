import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { config } from './config.mjs';
import { db, prune } from './database.mjs';
import { auth, session, originCheck } from './auth.mjs';
import { api } from './routes.mjs';
import { legacy } from './legacy.mjs';
import { ApiError } from './security.mjs';
const app=express();
app.disable('x-powered-by');
app.set('trust proxy',config.trustProxy);
app.use(helmet({contentSecurityPolicy:false}));
app.use(express.json({limit:'192kb',strict:true}));
app.use(express.urlencoded({extended:false,limit:'192kb',parameterLimit:32}));
app.use((req,res,next)=>{res.set('Cache-Control','no-store');next();});
app.get('/healthz',(req,res)=>{db.prepare('SELECT 1').get();res.json({status:'ok'});});
app.use('/api',rateLimit({windowMs:60000,limit:300,standardHeaders:'draft-8',legacyHeaders:false,message:{error:'请求过于频繁'}}));
app.use('/api/auth',originCheck,session,auth);
app.use('/api/verify',legacy);
app.use('/api',originCheck,session,api);
app.use((req,res)=>res.status(404).json({error:'接口不存在'}));
app.use((error,req,res,next)=>{
  if(res.headersSent)return next(error);
  if(error instanceof ApiError)return res.status(error.status).json({error:error.message,code:error.code});
  if(error.type==='entity.too.large')return res.status(413).json({error:'请求内容过大'});
  if(error instanceof SyntaxError && 'body' in error)return res.status(400).json({error:'JSON 格式不正确'});
  // Never include request bodies, passwords, tokens or internal stack traces in an HTTP response.
  console.error('Request failed:',error.code || error.name);
  res.status(500).json({error:'服务暂时不可用'});
});
const server=app.listen(config.port,'0.0.0.0',()=>console.log('VeilJ Shield verification API listening on '+config.port));
server.requestTimeout=30000;server.headersTimeout=15000;
const timer=setInterval(prune,10*60000);timer.unref();
let stopping=false;
function shutdown(){if(stopping)return;stopping=true;clearInterval(timer);server.close(()=>{db.close();process.exit(0);});setTimeout(()=>process.exit(1),10000).unref();}
process.on('SIGTERM',shutdown);process.on('SIGINT',shutdown);
