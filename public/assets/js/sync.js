(()=>{
const STORAGE_KEY="bc1",ACCOUNT_KEY="bc.account",MAX_BATCH=500;
const uuid=()=>window.crypto&&crypto.randomUUID?crypto.randomUUID():"xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==="x"?r:r&3|8).toString(16)});
const textEncoder=new TextEncoder();
let activeUser=null,timer=0,running=false,app=null;
const readLocal=()=>{try{return JSON.parse(localStorage.getItem(STORAGE_KEY)||"{}")||{}}catch{return{}}};
const saveLocal=data=>{try{localStorage.setItem(STORAGE_KEY,JSON.stringify(data))}catch(error){setStatus("offline","Local storage could not save your changes.")}};
function setStatus(state,message){
 const dot=document.querySelector("#sync-status-dot");
 if(dot){dot.dataset.state=state;dot.title=message;dot.setAttribute("aria-label",message)}
 const status=document.querySelector("#sync-status");
 if(status)status.textContent=message;
}
async function request(path,options={}){
 const response=await fetch(path,{credentials:"same-origin",...options,headers:{"content-type":"application/json",...(options.headers||{})}});
 let body={};try{body=await response.json()}catch{}
 if(!response.ok){const error=body.error&&typeof body.error==="object"?body.error.message:body.error;const err=new Error(error||"Request failed. Please try again.");err.status=response.status;throw err}
 return body;
}
const cleanData=row=>{const result={};for(const [key,value] of Object.entries(row||{}))if(!["id","updated_at","deleted_at"].includes(key))result[key]=value;return result};
function ensureSync(data){
 if(!data._sync||typeof data._sync!=="object")data._sync={cursor:0,outbox:[],snapshot:{},settingsId:uuid()};
 if(!Array.isArray(data._sync.outbox))data._sync.outbox=[];
 if(!data._sync.snapshot||typeof data._sync.snapshot!=="object")data._sync.snapshot={};
 if(!data._sync.settingsId)data._sync.settingsId=uuid();
 return data._sync;
}
function rowsFrom(data){
 const rows=[],rp=data.rp||{m:[],e:[],t:[],p:{}};
 const add=(table,source,recordData,preferredId)=>{
  if(!source.id)source.id=preferredId||uuid();
  if(!Number.isSafeInteger(source.updated_at))source.updated_at=Number(source.at)||0;
  if(source.deleted_at===undefined)source.deleted_at=null;
  rows.push({table,id:String(source.id).toLowerCase(),updated_at:source.updated_at,deleted_at:source.deleted_at,data:recordData,source});
 };
 const metadata=ensureSync(data);
 const settingsData={
  gym_time:data.gym_time||"18:00",
  daily_review_time:data.daily_review_time||"21:00",
  remind_before_min:Number.isInteger(data.remind_before_min)?data.remind_before_min:10,
  tone:(data.settings&&data.settings.tone)||data.tone||"warm",
  timezone:data.timezone||"Africa/Algiers",
  task_friday_any:data.task_friday_any||{},
  paused_until:data.settings&&data.settings.paused_until||null,
  profile:{name:data.name||"",stage:data.stage||"",goal:data.goal||"",start:data.start||"",date:data.date||"",roadmap_progress:data.ck||{}},
  focus_default_minutes:data.settings&&data.settings.focus_default_minutes||25,
  focus_scene:data.settings&&data.settings.focus_scene||"bear",
  focus_volume:data.settings&&data.settings.focus_volume===undefined?0.5:data.settings.focus_volume,
  focus_auto_tick:data.settings&&data.settings.focus_auto_tick!==undefined?data.settings.focus_auto_tick:1,
  focus_end_ping:data.settings&&data.settings.focus_end_ping||0,
  focus_unlocked:data.settings&&data.settings.focus_unlocked||[]
 };
 add("settings",metadata,settingsData,metadata.settingsId);
 rp.m=Array.isArray(rp.m)?rp.m:[];rp.e=Array.isArray(rp.e)?rp.e:[];rp.t=Array.isArray(rp.t)?rp.t:[];rp.p=rp.p||{};
 rp.m.forEach(row=>add("motivators",row,{local_key:row.i,name:row.n||""}));
 rp.e.forEach(row=>add("exercises",row,{local_key:row.i,name:row.n||"",default_reps:Number(row.r)||10}));
 for(const [date,plan] of Object.entries(rp.p)){
  if(!plan||!Array.isArray(plan.e))continue;
  if(plan.e.length)plan.e.forEach(item=>add("gym_plan",item,{date,exercise_id:item.e,reps_override:item.r||null,train_anyway:plan.any?1:0}));
  else if(plan.any)add("gym_plan",plan,{date,exercise_id:null,reps_override:null,train_anyway:1,marker:"train_anyway"});
 }
 rp.t.forEach(row=>add("gym_ticks",row,{motivator:row.m,exercise:row.e,date:row.d,reps:Number(row.r)||0,at:row.at||row.updated_at||0}));
 (Array.isArray(data.tasks)?data.tasks:[]).forEach(row=>add("tasks",row,cleanData(row)));
 (Array.isArray(data.task_ticks)?data.task_ticks:[]).forEach(row=>add("task_ticks",row,cleanData(row)));
 (Array.isArray(data.messages)?data.messages:[]).forEach(row=>add("messages",row,cleanData(row),row.id));
 (Array.isArray(data.library_state)?data.library_state:[]).forEach(row=>add("library_state",row,cleanData(row)));
 return rows;
}
const rowKey=row=>`${row.table}:${row.id}`;
const normalized=row=>({table:row.table,id:row.id,updated_at:row.updated_at,deleted_at:row.deleted_at===undefined?null:row.deleted_at,data:row.data,...(row.table==="messages"?{tone:row.data.tone||null}:{})});
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function collectChanges(data,force=false){
 const sync=ensureSync(data),current=rowsFrom(data),currentKeys=new Set(),snapshot=sync.snapshot;
 const queued=new Map(sync.outbox.map(change=>[rowKey(change),change]));
 for(const row of current){
  const key=rowKey(row),prior=snapshot[key],canonical={table:row.table,id:row.id,deleted_at:row.deleted_at,data:row.data};
  currentKeys.add(key);
  const previous=prior&&{table:prior.table,id:prior.id,deleted_at:prior.deleted_at,data:prior.data};
  if(force||!prior||!same(canonical,previous)){
   const stamp=Math.max(Date.now(),Number(prior&&prior.updated_at||0)+1,Number(row.updated_at)||0);
   row.updated_at=stamp;row.source.updated_at=stamp;
   const change=normalized(row),old=queued.get(key);
   if(!old||change.updated_at>=old.updated_at)queued.set(key,change);
   snapshot[key]=change;
  }else if(prior){
   row.updated_at=prior.updated_at;row.source.updated_at=prior.updated_at;
  }
 }
 for(const [key,prior] of Object.entries(snapshot)){
  if(currentKeys.has(key)||prior.deleted_at!==null)continue;
  const stamp=Math.max(Date.now(),Number(prior.updated_at||0)+1),deleted={...prior,updated_at:stamp,deleted_at:stamp};
  queued.set(key,deleted);snapshot[key]=deleted;
 }
 sync.outbox=[...queued.values()].sort((a,b)=>a.updated_at-b.updated_at);
 saveLocal(data);
 return sync.outbox;
}
function updateArray(items,row,fields){
 const index=items.findIndex(item=>String(item.id||"").toLowerCase()===row.id);
 if(row.deleted_at!==null){if(index>=0)items.splice(index,1);return}
 const value={...(index>=0?items[index]:{}),...fields,id:row.id,updated_at:row.updated_at,deleted_at:null};
 if(index>=0)items[index]=value;else items.push(value);
}
function applyChange(data,row){
 const sync=ensureSync(data),key=rowKey(row),local=sync.snapshot[key];
 if(local&&local.updated_at>=row.updated_at)return false;
 const value=row.data||{};
 if(row.table==="settings"){
  const profile=value.profile||{};
  for(const keyName of ["name","stage","goal","start","date"])if(profile[keyName]!==undefined)data[keyName]=profile[keyName];
  if(profile.roadmap_progress)data.ck=profile.roadmap_progress;
  data.task_friday_any=value.task_friday_any||{};
  data.gym_time=value.gym_time||"18:00";data.daily_review_time=value.daily_review_time||"21:00";data.remind_before_min=Number(value.remind_before_min)||10;data.timezone=value.timezone||"Africa/Algiers";
  data.settings={...(data.settings||{}),tone:value.tone||"warm",paused_until:value.paused_until||null,focus_default_minutes:value.focus_default_minutes||25,focus_scene:value.focus_scene||"bear",focus_volume:value.focus_volume===undefined?0.5:value.focus_volume,focus_auto_tick:value.focus_auto_tick===undefined?1:value.focus_auto_tick,focus_end_ping:value.focus_end_ping||0,focus_unlocked:value.focus_unlocked||[],id:row.id,updated_at:row.updated_at,deleted_at:row.deleted_at};
  sync.settingsId=row.id;
 }else if(row.table==="motivators"){
  data.rp=data.rp||{m:[],e:[],t:[],p:{}};
  const keyId=value.local_key||row.id,items=data.rp.m||(data.rp.m=[]),index=items.findIndex(item=>item.id===row.id||item.i===keyId);
  if(row.deleted_at!==null){if(index>=0)items.splice(index,1)}else{const item={...(index>=0?items[index]:{}),i:keyId,id:row.id,n:value.name||"",updated_at:row.updated_at,deleted_at:null};if(index>=0)items[index]=item;else items.push(item)}
 }else if(row.table==="exercises"){
  data.rp=data.rp||{m:[],e:[],t:[],p:{}};
  const keyId=value.local_key||row.id,items=data.rp.e||(data.rp.e=[]),index=items.findIndex(item=>item.id===row.id||item.i===keyId);
  if(row.deleted_at!==null){if(index>=0)items.splice(index,1)}else{const item={...(index>=0?items[index]:{}),i:keyId,id:row.id,n:value.name||"",r:Number(value.default_reps)||10,updated_at:row.updated_at,deleted_at:null};if(index>=0)items[index]=item;else items.push(item)}
 }else if(row.table==="gym_plan"){
  data.rp=data.rp||{m:[],e:[],t:[],p:{}};
  const plan=data.rp.p[value.date]||(data.rp.p[value.date]={e:[],any:0}),items=plan.e,index=items.findIndex(item=>item.id===row.id||item.e===value.exercise_id);
  if(value.marker==="train_anyway"){plan.any=row.deleted_at===null?1:0;sync.snapshot[key]=normalized(row);return true}
  plan.any=value.train_anyway?1:0;
  if(row.deleted_at!==null){if(index>=0)items.splice(index,1)}else{const item={...(index>=0?items[index]:{}),id:row.id,e:value.exercise_id,r:value.reps_override||0};if(index>=0)items[index]=item;else items.push(item)}
 }else if(row.table==="gym_ticks"){
  data.rp=data.rp||{m:[],e:[],t:[],p:{}};
  const items=data.rp.t||(data.rp.t=[]),index=items.findIndex(item=>item.id===row.id);
  if(row.deleted_at!==null){if(index>=0)items.splice(index,1)}else{const item={...(index>=0?items[index]:{}),id:row.id,m:value.motivator,e:value.exercise,d:value.date,r:value.reps,at:value.at||row.updated_at,updated_at:row.updated_at,deleted_at:null};if(index>=0)items[index]=item;else items.push(item)}
 }else if(row.table==="tasks")updateArray(data.tasks||(data.tasks=[]),row,value);
 else if(row.table==="task_ticks")updateArray(data.task_ticks||(data.task_ticks=[]),row,value);
 else if(row.table==="messages"){
  const message={...value,tone:row.tone||value.tone};updateArray(data.messages||(data.messages=[]),{...row,data:message},message);
 }
 else if(row.table==="library_state")updateArray(data.library_state||(data.library_state=[]),row,value);
 sync.snapshot[key]=normalized(row);
 return true;
}
function clearAccountData(data){
 const prefs={};for(const key of ["theme","size","calm","sc"])if(key in data)prefs[key]=data[key];
 const sync=ensureSync(data);return{...prefs,_sync:{cursor:0,outbox:[],snapshot:{},settingsId:sync.settingsId}};
}
function setCurrentUser(user){
 activeUser=user||null;
 if(user){localStorage.setItem(ACCOUNT_KEY,user.id);setStatus("synced",`Signed in as ${user.username}. Syncing enabled.`)}
 else{localStorage.removeItem(ACCOUNT_KEY);setStatus(navigator.onLine?"offline":"offline","Local-only mode. Sign in to sync across devices.")}
 if(app&&app.setAccount)app.setAccount(user||null);
}
async function syncNow(data){
 if(!activeUser||running)return false;
 if(!navigator.onLine){setStatus("offline","Offline. Changes are saved on this device and will sync when reconnected.");return false}
 const sync=ensureSync(data);running=true;setStatus(sync.outbox.length?"pending":"synced",sync.outbox.length?"Syncing pending changes…":"Checking for updates…");
 try{
  const sent=sync.outbox.slice(0,MAX_BATCH),response=await request("/api/sync",{method:"POST",body:JSON.stringify({since:Number(sync.cursor)||0,changes:sent})});
  const before=JSON.stringify(data);
  for(const row of response.changes||[])applyChange(data,row);
  const sentKeys=new Map(sent.map(row=>[rowKey(row),row.updated_at]));
  sync.outbox=sync.outbox.filter(row=>!(sentKeys.has(rowKey(row))&&row.updated_at<=sentKeys.get(rowKey(row))));
  sync.cursor=Math.max(Number(sync.cursor)||0,Number(response.cursor)||0);
  if(JSON.stringify(data)!==before)window.dispatchEvent(new CustomEvent("compass:sync"));
  saveLocal(data);
  setStatus(sync.outbox.length?"pending":"synced",sync.outbox.length?"Some changes are still waiting to sync.":"All changes synced.");
  if(sync.outbox.length)timer=setTimeout(()=>syncNow(data),2000);
  return true;
 }catch(error){
  setStatus(navigator.onLine?"pending":"offline",navigator.onLine?`Sync pending: ${error.message}`:"Offline. Changes are saved locally.");
  return false;
 }finally{running=false}
}
function enqueue(data,force=false){
 if(!activeUser)return;
 collectChanges(data,force);
 const sync=ensureSync(data);
 if(!navigator.onLine){setStatus("offline","Offline. Changes are saved on this device and will sync when reconnected.");return}
 if(sync.outbox.length){setStatus("pending","Changes waiting to sync.");clearTimeout(timer);timer=setTimeout(()=>syncNow(data),2000)}
}
async function authenticate(mode,username,password,data){
 const existingId=localStorage.getItem(ACCOUNT_KEY),userId=mode==="register"?uuid():undefined;
 const userResponse=await request(mode==="register"?"/api/register":"/api/login",{method:"POST",body:JSON.stringify({...(userId?{id:userId}:{}),username,password})});
 const user=userResponse.user;if(!user)throw new Error("The server did not return an account.");
 setCurrentUser(user);
 let profile=data;
 const sameAccount=existingId===user.id;
 if(mode==="login"&&!sameAccount)profile=clearAccountData(data);
 ensureSync(profile);
 if(mode==="register"||sameAccount)collectChanges(profile,true);
 const original=app&&app.d===data?data:null;
 if(app&&app.replaceData&&profile!==data)app.replaceData(profile);
 await syncNow(profile);
 if(original&&app&&app.replaceData)app.replaceData(profile);
 return{user,data:profile};
}
async function check(data){
 try{
  const response=await request("/api/me"),user=response.user;
  if(!user)throw new Error("The server did not return an account.");
  const oldId=localStorage.getItem(ACCOUNT_KEY),sameAccount=oldId===user.id;
  activeUser=user;
  if(app&&app.setAccount)app.setAccount(user);
  let profile=data;if(!sameAccount)profile=clearAccountData(data);
  ensureSync(profile);
  if(sameAccount)collectChanges(profile);
  if(app&&app.replaceData&&profile!==data)app.replaceData(profile);
  await syncNow(profile);
  if(app&&app.replaceData)app.replaceData(profile);
  return{user,data:profile};
 }catch(error){
  if(error.status===401){activeUser=null;setStatus(navigator.onLine?"offline":"offline","Local-only mode. Sign in to sync across devices.");return{user:null,data}}
  setStatus(navigator.onLine?"pending":"offline",navigator.onLine?`Sync unavailable: ${error.message}`:"Offline. Changes are saved locally.");
  return{user:null,data,error};
 }
}
async function logout(){
 await request("/api/logout",{method:"POST",body:"{}"});setCurrentUser(null);
 if(app&&app.replaceData)app.replaceData(app.d);
}
function mount(application){
 app=application;
 const dot=document.querySelector("#sync-status-dot");
 if(dot)dot.hidden=false;
 window.addEventListener("online",()=>{if(app)syncNow(app.d)});
 window.addEventListener("offline",()=>setStatus("offline","Offline. Changes are saved locally."));
 window.addEventListener("focus",()=>{if(app&&activeUser)syncNow(app.d)});
}
window.CompassSync={mount,check,authenticate,logout,enqueue,syncNow,setStatus,get user(){return activeUser}};
})();
