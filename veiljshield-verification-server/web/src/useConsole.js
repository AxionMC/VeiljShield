import{computed,onMounted,reactive,ref,watch}from'vue';
import{auth,restore,login,request}from'./api.js';
export const nav=[{id:'overview',label:'控制台概览',icon:'dashboard',group:'工作空间'},{id:'apps',label:'软件管理',icon:'apps'},{id:'grants',label:'订阅授权',icon:'shield'},{id:'cards',label:'卡密中心',icon:'ticket'},{id:'users',label:'用户管理',icon:'users'},{id:'sessions',label:'在线会话',icon:'activity',group:'运行与接入'},{id:'audit',label:'审计日志',icon:'audit'},{id:'integration',label:'客户端接入',icon:'code'},{id:'settings',label:'系统设置',icon:'settings'}];
export const descriptions={overview:'每一次连接，都在你的掌握之中。',apps:'统一管理软件状态、版本与用户组。',grants:'为用户分配访问权限，管理订阅和设备绑定。',cards:'创建一次性激活卡，为授权提供灵活的交付方式。',users:'管理用户账号与访问状态。',sessions:'查看客户端会话，并及时撤销异常连接。',audit:'重要操作留痕，让每一次变更都有据可查。',integration:'将你的 Java 客户端连接到玄枢盾。',settings:'服务信息、账户设置与开源许可。',my:'查看你的订阅，使用卡密激活新的授权。'};
export function useConsole(){
 const ready=ref(false),busy=ref(false),sending=ref(false),mobile=ref(false),page=ref('overview'),search=ref(''),offset=ref(0);
 const authMode=ref(location.hash==='#/register'?'register':'login'),credentials=reactive({username:'',password:''});
 const toast=ref(''),error=ref(''),modal=ref(null),form=reactive({}),freshCodes=ref([]);
 const data=reactive({overview:null,apps:[],users:[],grants:[],cards:[],sessions:[],audit:[],settings:null,totalUsers:0});
 const admin=computed(()=>!!auth.user?.is_admin),current=computed(()=>nav.find(n=>n.id===page.value)||{label:'我的授权',icon:'shield'});
 const roles=computed(()=>data.apps.flatMap(app=>app.roles.map(role=>({...role,app_name:app.name}))));
 const rows=computed(()=>{const list=data[page.value]||[];if(!Array.isArray(list))return[];if(!search.value||['users','audit'].includes(page.value))return list;const q=search.value.toLocaleLowerCase();return list.filter(row=>JSON.stringify(row).toLocaleLowerCase().includes(q));});
 const buttonLabel=computed(()=>({apps:'创建软件',users:'添加用户',grants:'分配授权',cards:'生成卡密'}[page.value]));
 function notify(message){toast.value=message;setTimeout(()=>{if(toast.value===message)toast.value='';},4500);}
 function caught(e){error.value=e.message||'操作失败，请稍后再试';}
 let requestId=0;
 async function loadPage(){
  if(!auth.user)return;const id=++requestId,selected=page.value;busy.value=true;error.value='';
  try{
   if(!admin.value){const result=await request('/me/grants');if(id===requestId)data.grants=result.items;return;}
   const path=selected==='overview'?'/overview':['integration','settings'].includes(selected)?'/settings':'/'+selected+'?offset='+offset.value+(selected==='users'?'&search='+encodeURIComponent(search.value):'');
   const[apps,result]=await Promise.all([request('/apps'),request(path)]);
   if(id!==requestId)return;data.apps=apps.items;
   if(selected==='overview')data.overview=result;else if(['integration','settings'].includes(selected))data.settings=result;else{data[selected]=result.items;if(selected==='users')data.totalUsers=result.total;}
   if(selected==='grants'){const users=await request('/users');if(id===requestId)data.users=users.items;}
  }catch(e){if(id===requestId)caught(e);}finally{if(id===requestId)busy.value=false;}
 }
 async function signIn(){sending.value=true;error.value='';try{await login({...credentials},authMode.value==='register');credentials.password='';page.value=auth.user.is_admin?'overview':'my';history.replaceState(null,'',location.pathname);await loadPage();}catch(e){caught(e);}finally{sending.value=false;}}
 async function signOut(){try{await request('/auth/logout',{method:'POST'});auth.user=null;auth.csrf=null;modal.value=null;freshCodes.value=[];Object.assign(data,{overview:null,apps:[],users:[],grants:[],cards:[],sessions:[],audit:[],settings:null});requestId++;}catch(e){caught(e);}}
 function navigate(id){page.value=id;mobile.value=false;}
 function openModal(kind,target=null){
  Object.keys(form).forEach(k=>delete form[k]);
  const titles={apps:'创建新的软件',users:'添加用户账号',grants:'分配订阅授权',cards:'生成激活卡密',role:'添加用户组',constants:'编辑云常量',editApp:'软件设置',password:'修改登录密码',redeem:'激活授权'};
  Object.assign(form,{name:'',version:'1.0.0',username:'',password:'',user_id:data.users[0]?.id||'',role_id:roles.value[0]?.id||'',expires_at:new Date(Date.now()+30*86400000).toISOString().slice(0,10),count:10,days:30,constants:'',code:''});
  if(kind==='editApp')Object.assign(form,target,{check_hwid:!!target.check_hwid});if(kind==='constants')form.constants=target.constants.join('\n');
  modal.value={kind,title:titles[kind],target};
 }
 async function submitModal(){
  if(!modal.value)return;sending.value=true;error.value='';const{kind,target}=modal.value;
  try{
   let url,method='POST',body={...form};
   if(kind==='apps')url='/apps';if(kind==='users')url='/users';
   if(kind==='grants'){url='/grants';body={user_id:Number(form.user_id),role_id:Number(form.role_id),expires_at:new Date(form.expires_at+'T23:59:59Z').toISOString()};}
   if(kind==='cards'){url='/cards';body={role_id:Number(form.role_id),count:Number(form.count),days:Number(form.days),expires_at:new Date(form.expires_at+'T23:59:59Z').toISOString()};}
   if(kind==='role'){url='/apps/'+target.id+'/roles';body={name:form.name};}
   if(kind==='constants'){url='/roles/'+target.id+'/constants';method='PUT';body={constants:form.constants?form.constants.split('\n'):[]};}
   if(kind==='editApp'){url='/apps/'+target.id;method='PATCH';body={name:form.name,version:form.version,status:form.status,min_version:form.min_version,check_hwid:form.check_hwid};}
   if(kind==='password'){url='/auth/password';body={currentPassword:form.currentPassword,newPassword:form.newPassword};}
   if(kind==='redeem'){url='/me/redeem';body={code:form.code.trim()};}
   const result=await request(url,{method,body});if(kind==='cards')freshCodes.value=result.codes;
   if(kind==='password'){auth.user=null;auth.csrf=null;}
   modal.value=null;notify(kind==='cards'?'卡密已生成，仅显示一次，请立即保存':'操作已保存');await loadPage();
  }catch(e){caught(e);}finally{sending.value=false;}
 }
 function confirmAction(operation){modal.value={kind:'confirm',title:operation.title,operation};}
 async function executeConfirm(){const operation=modal.value?.operation;modal.value=null;if(!operation)return;try{await request(operation.url,{method:operation.method,body:operation.body});notify('操作已保存');await loadPage();}catch(e){caught(e);}}
 function paginate(delta){offset.value=Math.max(0,offset.value+delta);loadPage();}
 async function copy(value){try{await navigator.clipboard.writeText(value);notify('已复制到剪贴板');}catch{notify('请手动选择并复制内容');}}
 function downloadCodes(){const blob=new Blob([freshCodes.value.join('\n')],{type:'text/plain;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='veiljshield-cards.txt';a.click();URL.revokeObjectURL(url);}
 watch(page,()=>{search.value='';offset.value=0;loadPage();});
 onMounted(async()=>{try{await restore();if(auth.user){page.value=admin.value?'overview':'my';await loadPage();}}catch(e){caught(e);}finally{ready.value=true;}});
 return{ready,busy,sending,mobile,page,search,offset,authMode,credentials,toast,error,modal,form,freshCodes,data,admin,current,roles,rows,buttonLabel,notify,caught,loadPage,signIn,signOut,navigate,openModal,submitModal,confirmAction,executeConfirm,paginate,copy,downloadCodes};
}
