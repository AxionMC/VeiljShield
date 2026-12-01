import { reactive } from 'vue';
export const auth=reactive({user:null,csrf:null,settings:{registration:false,sourceUrl:'',license:'AGPL-3.0-only'}});
export async function request(path,{method='GET',body}={}) {
  const response=await fetch('/api'+path,{method,credentials:'same-origin',headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...(!['GET','HEAD'].includes(method)&&auth.csrf?{'X-CSRF-Token':auth.csrf}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const data=await response.json().catch(()=>({error:'服务返回了无法解析的响应'}));
  if(!response.ok){const error=new Error(data.error||'请求失败，请稍后重试');error.status=response.status;if(response.status===401){auth.user=null;auth.csrf=null;}throw error;}
  return data;
}
export async function restore(){const[settings,session]=await Promise.all([request('/auth/settings'),request('/auth/me')]);auth.settings=settings;auth.user=session.user;auth.csrf=session.csrf;}
export async function login(body,register=false){const result=await request('/auth/'+(register?'register':'login'),{method:'POST',body});auth.user=result.user;auth.csrf=result.csrf;}
export const date=value=>value?new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value)):'—';
export const short=value=>value?value.slice(0,18)+(value.length>18?'…':''):'未绑定';
export const activeGrant=row=>!row.disabled&&row.expires_at>Date.now();
const names={'web.login':'登录控制台','web.register':'注册账户','web.login_denied':'登录被拒绝','client.login':'客户端登录','client.verified':'设备验证完成','client.risk_report':'客户端风险上报','app.create':'创建软件','app.update':'更新软件','user.create':'创建用户','user.status':'更新账号状态','role.create':'创建用户组','role.constants':'更新云常量','grant.create':'分配授权','grant.status':'更新授权状态','grant.reset_hwid':'重置设备绑定','card.create':'生成卡密','card.redeem':'激活卡密','session.revoke':'撤销会话','build_token.create':'创建接入令牌','build_token.revoke':'撤销接入令牌','user.password_change':'修改密码'};
export const eventName=value=>names[value]||value;
