(()=>{
const A=window.CompassApp;if(!A)return;
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)],d=()=>A.d;
const uid=()=>window.crypto&&crypto.randomUUID?crypto.randomUUID():"xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c=="x"?r:r&3|8).toString(16)});
const iso=x=>new Date(x.getTime()-x.getTimezoneOffset()*6e4).toISOString().slice(0,10),today=()=>iso(new Date()),pad=n=>String(n).padStart(2,"0");
const focusUrl=taskId=>{const url=new URL("focus.html",location.href);if(taskId)url.searchParams.set("task",taskId);return url.href};
const namedMotivators=()=>((d().rp&&d().rp.m)||[]).filter(x=>x.n&&x.n.trim());
const tasks=()=>((d().tasks)||[]).filter(x=>!x.deleted_at);
const ticks=()=>((d().task_ticks)||[]).filter(x=>!x.deleted_at);
const fmtMinutes=n=>`${Math.floor(n/60)} h ${n%60} min`;
const dayMask=()=>[6,0,1,2,3,4].reduce((mask,day)=>mask|(1<<day),0);
const taskDays=task=>Number(task.days_mask)||0;
const selectedTaskDate=()=>d().task_selected_date||today();
const dayName=date=>new Date(date+"T12:00:00").toLocaleDateString("en",{weekday:"long"});
const MESSAGE_KINDS={reminder_task:"Task reminder",reminder_gym:"Gym reminder",review_great:"Great day",review_good:"Good day",review_low:"Low completion",review_zero:"No activity",streak:"Streak milestone",comeback:"Comeback"};
const MESSAGE_TONES=["warm","coach","short"];
const MESSAGE_BODIES={
 reminder_task:["At {time}, {next_task} for {minutes} min.","Your {minutes}-minute block for {next_task} starts at {time}.","Begin {next_task} at {time}; focus for {minutes} min.","It is {time}. Start {next_task} for {minutes} min."],
 reminder_gym:["Gym starts at {time}. Your next set is the next small win.","Your gym block begins at {time}; show up for the first set.","At {time}, train with purpose. Every set compounds.","Gym time: {time}. Begin with one deliberate rep."],
 review_great:["Day complete: {done}/{total}. {streak} days in a row.","You completed the plan: {done}/{total}. Keep becoming that person.","A full day earned: {done}/{total}. Your streak is {streak}.","You showed up for every commitment today. {done}/{total}. Focus: {focus_minutes} min in {focus_sessions} sessions."],
 review_good:["Solid day: {done}/{total}. Tomorrow’s first win: {next_task}.","You moved forward: {percent}% complete. Start again with {next_task}.","Good work today. {done}/{total} done; keep the next step small.","Progress counts. {done}/{total} today, then one clear start tomorrow. Focus: {focus_minutes} min in {focus_sessions} sessions."],
 review_low:["{done}/{total} today. Make tomorrow’s first step 2 minutes: {next_task}.","A difficult day is data, not a verdict. Begin again with {next_task}.","You still took a step. Choose the smallest start for tomorrow.","Reset the plan, not your belief in yourself. {next_task} is enough to begin."],
 review_zero:["No boxes checked today. Choose one small action for tomorrow.","A blank day is a reset point. Start with {next_task}.","Today is over; the next choice is still yours. Make it small.","No progress recorded today. Tomorrow, begin with two minutes."],
 streak:["{streak} days in a row. Protect the routine that got you here.","A {streak}-day streak is built one ordinary choice at a time.","You have shown up {streak} days straight. Keep the next step simple.","{streak} consecutive days: consistency is becoming your default."],
 comeback:["Yesterday was a miss. Never miss twice: do the small version now.","Come back gently today. One action is enough to restart.","A missed day does not define the week. Begin again now.","Your return matters more than yesterday’s gap. Choose one small step."]
};
const TONE_OPENERS={
 warm:["{name}, you can do this: ","{name}, a gentle nudge: ","{name}, one kind reminder: ","{name}, take the next step: "],
 coach:["{name}: execute the plan. ","{name}: start now. ","{name}: stay consistent. ","{name}: take ownership. "],
 short:["{name} · ","{name} · ","{name} · ","{name} · "]
};
const defaultMessages=()=>Object.entries(MESSAGE_BODIES).flatMap(([kind,bodies])=>MESSAGE_TONES.flatMap(tone=>bodies.map((text,index)=>({id:uid(),kind,tone,text:TONE_OPENERS[tone][index]+text,active:1,updated_at:Date.now(),deleted_at:null}))));
function ensureMessages(){
 if(d().message_initialized)return;
 d().messages=defaultMessages();d().message_initialized=1;A.save();
}
const messageTone=()=>{const settings=d().settings||{};return settings.tone||d().tone||"warm"};
function interpolate(text,values){
 return String(text).replace(/\{([a-z_]+)\}/g,(_,key)=>values[key]===undefined?"":String(values[key]));
}
function selectMessage(kind,tone){
 const options=((d().messages)||[]).filter(row=>row.kind===kind&&row.tone===tone&&row.active!==0&&row.active!==false&&!row.deleted_at&&row.text);
 if(!options.length)return defaultMessages().filter(row=>row.kind===kind&&row.tone===tone)[0].text;
 const history=d()._lastMessages||{},key=kind+":"+tone,last=history[key];
 const eligible=options.filter(row=>row.id!==last),chosen=(eligible.length?eligible:options)[Math.floor(Math.random()*(eligible.length||options.length))];
 d()._lastMessages=history;history[key]=chosen.id;A.save();
 return chosen.text;
}
function messagePreview(text){
 return interpolate(text,{name:"Alex",done:8,total:10,percent:80,streak:3,best_streak:7,next_task:"Read 2 pages",time:"18:30",minutes:25,total_minutes:350,weakest_area:"Reading",missed:1,focus_minutes:25,focus_sessions:1});
}
const dueTasks=date=>{
 const weekDay=new Date(date+"T12:00:00").getDay(),all=tasks(),due=all.filter(t=>taskDays(t)&(1<<weekDay));
 const recovery=weekDay===5&&d().task_friday_any&&d().task_friday_any[date];
 return recovery?all:due;
};
const ticked=(taskId,motivatorId,date)=>ticks().find(t=>t.task_id===taskId&&t.motivator_id===motivatorId&&t.date===date);
const timeText=stamp=>stamp?new Date(Number(stamp)).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}):"Time not recorded";
const countTaskTicks=(date,taskId)=>ticks().filter(t=>t.date===date&&(!taskId||t.task_id===taskId));
const square=(count)=>{const lines=[[4,4,36,4],[36,4,36,36],[36,36,4,36],[4,36,4,4],[4,4,36,36],[4,36,36,4]];return`<svg class="task-square${count>=6?" full":""}" viewBox="0 0 40 40" aria-hidden="true"><rect class="task-square-bg" x="4" y="4" width="32" height="32" rx="3"/>${lines.slice(0,Math.min(6,count)).map(l=>`<line x1="${l[0]}" y1="${l[1]}" x2="${l[2]}" y2="${l[3]}"/>`).join("")}</svg>`};
function updateTick(taskId,motivatorId,date){
 const current=ticked(taskId,motivatorId,date),stamp=Date.now();
 if(current){current.deleted_at=stamp;current.updated_at=stamp}
 else{const row={id:uid(),task_id:taskId,motivator_id:motivatorId,date,at:stamp,updated_at:stamp,deleted_at:null};(d().task_ticks||(d().task_ticks=[])).push(row)}
 A.save();
}
function setTabs(){
 const active=d().life_tab||"tasks";
 return`<div class="seg life-tabs" role="tablist" aria-label="Zero to One sections"><button type="button" role="tab" data-life-tab="tasks" aria-selected="${active==="tasks"}">Tasks</button><button type="button" role="tab" data-life-tab="roadmap" aria-selected="${active==="roadmap"}">Roadmap</button></div>`;
}
function setupForm(){
 const dayNames=["Su","Mo","Tu","We","Th","Fr","Sa"];
 return`<section class="sec"><h2>Task setup</h2><p class="note">Scheduled tasks appear automatically on their selected days. Friday can be a recovery day or a planned task day.</p>
 <form id="task-create" class="card task-create"><label class="l" for="task-title">Task title</label><input class="in" id="task-title" maxlength="80" required placeholder="Read the Bible">
 <div class="task-fields"><div><label class="l" for="task-minutes">Minutes per motivator</label><input class="in" id="task-minutes" type="number" min="1" max="180" value="25" required></div><div><label class="l" for="task-time">Start time</label><input class="in" id="task-time" type="time" value="09:00" required></div></div>
 <fieldset class="task-days"><legend>Days of week</legend>${dayNames.map((name,day)=>`<label><input type="checkbox" name="task-day" value="${day}" ${dayMask()&(1<<day)?"checked":""}><span>${name}</span></label>`).join("")}</fieldset>
 <label class="task-remind"><input type="checkbox" id="task-remind" checked><span>Remind me before this task</span></label><button class="btn" type="submit">Add task</button></form>
 <div class="task-config-list">${tasks().map(t=>taskConfig(t,dayNames)).join("")||'<p class="note">No tasks yet.</p>'}</div></section>`;
}
function taskConfig(t,dayNames){
 return`<article class="card task-config" data-task-config="${A.E(t.id)}"><h3>${A.E(t.title)}</h3><p>${motiveCount(namedMotivators())} × ${t.minutes} min = ${fmtMinutes(motiveCount(namedMotivators())*Number(t.minutes))}</p><div class="task-fields"><div><label class="l">Title</label><input class="in" data-task-field="title" value="${A.E(t.title)}" maxlength="80"></div><div><label class="l">Minutes per motivator</label><input class="in" type="number" min="1" max="180" data-task-field="minutes" value="${t.minutes}"></div><div><label class="l">Start time</label><input class="in" type="time" data-task-field="start_time" value="${A.E(t.start_time||"09:00")}"></div></div>
 <fieldset class="task-days"><legend>Days</legend>${dayNames.map((name,day)=>`<label><input type="checkbox" data-task-day="${day}" ${taskDays(t)&(1<<day)?"checked":""}><span>${name}</span></label>`).join("")}</fieldset>
 <label class="task-remind"><input type="checkbox" data-task-field="remind" ${t.remind?"checked":""}><span>Reminder on</span></label><button class="btn sm o" type="button" data-task-delete="${A.E(t.id)}">Delete task</button></article>`;
}
function taskCard(task,date,motivators){
 const total=motiveCount(motivators)*Number(task.minutes),done=motivators.filter(m=>ticked(task.id,m.id||m.i,date)).length;
 const lines=countTaskTicks(date).filter(t=>{const m=motivators.find(x=>(x.id||x.i)===t.motivator_id);return !!m}).length;
 return`<article class="card task-card"><header><div><small>${A.E(task.start_time||"")}${task.remind?" · reminder on":""}</small><h3>${A.E(task.title)}</h3><p>${motiveCount(motivators)} × ${task.minutes} min = ${fmtMinutes(total)}</p></div><a class="btn sm o" href="${focusUrl(task.id)}">Focus</a></header>
 <div class="task-tick-list">${motivators.map(m=>{const id=m.id||m.i,checked=!!ticked(task.id,id,date),lineNo=countTaskTicks(date).filter(t=>t.motivator_id===id).length;return`<button type="button" class="task-tick${checked?" done":""}" data-task-tick="${A.E(task.id)}" data-motivator="${A.E(id)}" aria-pressed="${checked}" aria-label="${checked?"Untick":"Tick"} ${A.E(task.title)} for ${A.E(m.n)}"><span>${square(lineNo)}</span><b>${A.E(m.n)}</b><small>${checked?"Done":"Tap to tick"}</small></button>`}).join("")||'<p class="note">Add named motivators in Rep Dedications setup to track task ticks.</p>'}</div>
 <div class="prog" role="progressbar" aria-label="${A.E(task.title)} progress" aria-valuemin="0" aria-valuemax="${motiveCount(motivators)}" aria-valuenow="${done}"><i style="width:${motiveCount(motivators)?done/motiveCount(motivators)*100:0}%"></i></div><p class="note">${done}/${motiveCount(motivators)} motivators complete today</p></article>`;
}
function motiveCount(items){return items.length}
function drawTasks(date){
 const motivators=namedMotivators(),due=dueTasks(date).slice().sort((a,b)=>(a.start_time||"").localeCompare(b.start_time||""));
 const friday=new Date(date+"T12:00:00").getDay()===5,recovery=!!(d().task_friday_any&&d().task_friday_any[date]);
 const freeFriday=friday&&!due.length;
 const cards=due.map(task=>taskCard(task,date,motivators)).join("");
 return`<section class="sec task-day"><div class="task-day-head"><div><small>${dayName(date)}</small><h2>${date===today()?"Today":"Tasks"}</h2></div><input id="task-date" class="in" type="date" value="${date}" aria-label="Choose task date"></div>
 ${freeFriday?`<article class="card hatch task-free"><h3>Friday is free</h3><p>Keep it free, schedule a Friday task, or use this as a recovery day.</p><button class="btn o" type="button" data-friday-recovery>${recovery?"Stop recovery":"Train anyway"}</button></article>`:""}
 ${cards||(!freeFriday?'<article class="card"><h3>No tasks scheduled</h3><p>Tasks for this day appear automatically from your schedule. Use Setup to choose days.</p></article>':"")}
 </section>`;
}
function renderRoadmap(){
 A.generic();
 A.mn.innerHTML=setTabs()+A.mn.innerHTML;
}
function renderLife(){
 const active=d().life_tab||"tasks";
 if(active==="roadmap"){renderRoadmap();return}
 A.mn.innerHTML=A.hero("Zero to One","Tasks","Scheduled work, one clear block at a time.")+setTabs()+drawTasks(selectedTaskDate())+setupForm();
}
let taskEventsInstalled=false;
function taskSetupEvents(){
 const form=$("#task-create",A.mn);
 if(form)form.onsubmit=e=>{
  e.preventDefault();
  const title=$("#task-title",form).value.trim(),minutes=Number($("#task-minutes",form).value),start_time=$("#task-time",form).value;
  const days_mask=$$("input[name='task-day']:checked",form).reduce((mask,input)=>mask|(1<<Number(input.value)),0);
  $("#task-title",form).setCustomValidity("");
  if(!title||!Number.isInteger(minutes)||minutes<1||minutes>180||!/^([01]\d|2[0-3]):[0-5]\d$/.test(start_time)||!days_mask){$("#task-title",form).setCustomValidity(!days_mask?"Choose at least one day.":"");form.reportValidity();return}
  const stamp=Date.now();(d().tasks||(d().tasks=[])).push({id:uid(),title,minutes,start_time,days_mask,remind:$("#task-remind",form).checked?1:0,updated_at:stamp,deleted_at:null});
  A.save();renderLife();taskSetupEvents();
 };
 if(taskEventsInstalled)return;
 taskEventsInstalled=true;
 A.mn.addEventListener("change",e=>{
  const dateInput=e.target.closest("#task-date");if(dateInput){d().task_selected_date=dateInput.value||today();A.save();renderLife();taskSetupEvents();return}
  const config=e.target.closest("[data-task-config]");if(!config)return;
  const task=tasks().find(x=>x.id===config.dataset.taskConfig);if(!task)return;
  if(e.target.dataset.taskField){const field=e.target.dataset.taskField;let value=e.target.type==="checkbox"?(e.target.checked?1:0):e.target.value;if(field==="minutes"){value=Number(value);if(!Number.isInteger(value)||value<1||value>180){e.target.value=task.minutes;return}}
   task[field]=value
  }
  if(e.target.dataset.taskDay!==undefined){const mask=$$("[data-task-day]",config).reduce((value,input)=>value|(input.checked?1<<Number(input.dataset.taskDay):0),0);if(!mask){e.target.checked=true;return}task.days_mask=mask}
  task.updated_at=Date.now();A.save();renderLife();taskSetupEvents();
 });
 A.mn.addEventListener("click",e=>{
  const tick=e.target.closest("[data-task-tick]");if(tick){updateTick(tick.dataset.taskTick,tick.dataset.motivator,selectedTaskDate());renderLife();taskSetupEvents();return}
  const del=e.target.closest("[data-task-delete]");if(del){const task=tasks().find(x=>x.id===del.dataset.taskDelete);if(task&&confirm(`Delete “${task.title}”?`)){task.deleted_at=Date.now();task.updated_at=task.deleted_at;A.save();renderLife();taskSetupEvents()}return}
  const recovery=e.target.closest("[data-friday-recovery]");if(recovery){const date=selectedTaskDate();d().task_friday_any=d().task_friday_any||{};d().task_friday_any[date]=!d().task_friday_any[date];A.save();renderLife();taskSetupEvents()}
 });
}
const gymPlan=date=>{const r=d().rp;if(!r||!r.p||!r.p[date])return[];if(new Date(date+"T12:00:00").getDay()===5&&!r.p[date].any)return[];return(r.p[date].e||[])};
const gymTicks=date=>((d().rp&&d().rp.t)||[]).filter(t=>t.d===date);
const dayProgress=date=>{
 const motivators=namedMotivators(),plan=gymPlan(date),gymTotal=plan.length*motivators.length,gymDone=plan.reduce((sum,e)=>sum+motivators.filter(m=>gymTicks(date).some(t=>t.m===m.i&&t.e===e.e)).length,0);
 const due=dueTasks(date),taskTotal=due.length*motivators.length,taskDone=due.reduce((sum,t)=>sum+motivators.filter(m=>!!ticked(t.id,m.id||m.i,date)).length,0);
 const total=gymTotal+taskTotal,done=gymDone+taskDone;
 return{motivators,plan,gymTotal,gymDone,due,taskTotal,taskDone,total,done,pct:total?done/total:0};
};
function progressRing(label,done,total,tone){
 const pct=total?Math.round(done/total*100):0;
 return`<article class="card progress-ring-card"><div class="progress-ring ${tone}" role="img" aria-label="${label}: ${done} of ${total}"><div><b>${done}/${total}</b><small>${label}</small></div></div><p>${pct}%</p></article>`;
}
function nextAction(todayStats){
 const now=new Date(),current=pad(now.getHours())+":"+pad(now.getMinutes()),candidates=[];
 if(todayStats.gymTotal>todayStats.gymDone){const start=(d().gym_time||"18:00");candidates.push({type:"gym",time:start,title:"Rep Dedications",total:todayStats.gymTotal,done:todayStats.gymDone,url:A.pageUrl("reps")})}
 todayStats.due.forEach(task=>{const done=namedMotivators().filter(m=>!!ticked(task.id,m.id||m.i,today())).length;if(done<motiveCount(todayStats.motivators)){const total=motiveCount(todayStats.motivators)*Number(task.minutes);candidates.push({type:"task",taskId:task.id,time:task.start_time||"09:00",title:task.title,total,done:done*Number(task.minutes),detail:`${motiveCount(todayStats.motivators)} × ${task.minutes} min = ${fmtMinutes(total)}`,url:A.pageUrl("life")})}});
 candidates.sort((a,b)=>a.time.localeCompare(b.time));
 const next=candidates.find(x=>x.time>=current)||candidates[0];
 if(!next)return`<section class="sec"><article class="card next-card"><small>NEXT ACTION</small><h2>${todayStats.total&&todayStats.done===todayStats.total?"All planned work is done":"No scheduled actions"}</h2><p>${todayStats.total&&todayStats.done===todayStats.total?"You completed today’s planned work.":"Set task and gym times in Setup to see your next action here."}</p></article></section>`;
 return`<section class="sec"><article class="card next-card"><small>NEXT ACTION · ${A.E(next.time)}</small><h2>${A.E(next.title)}</h2><p>${next.type==="task"?A.E(next.detail):`${todayStats.gymDone}/${todayStats.gymTotal} gym ticks complete`}</p><div class="row"><a class="btn" href="${next.url}">${next.type==="task"?"Open Tasks":"Open Gym"}</a><a class="btn o" href="${focusUrl(next.taskId)}">Start focus</a></div></article></section>`;
}
function doneToday(){
 const items=[],date=today(),rp=(d().rp&&d().rp.t)||[];
 rp.filter(t=>t.d===date).forEach(t=>{const m=namedMotivators().find(x=>x.i===t.m),exercise=((d().rp&&d().rp.e)||[]).find(x=>x.i===t.e);if(m&&exercise)items.push({at:t.at||t.updated_at,title:`Gym · ${m.n} · ${exercise.n}`})});
 ticks().filter(t=>t.date===date).forEach(t=>{const task=tasks().find(x=>x.id===t.task_id),m=namedMotivators().find(x=>(x.id||x.i)===t.motivator_id),total=task?motiveCount(namedMotivators())*Number(task.minutes):0;if(task&&m)items.push({at:t.at||t.updated_at,title:`${task.title} · ${motiveCount(namedMotivators())} × ${task.minutes} min = ${fmtMinutes(total)} · ${m.n}`})});
 ((d().focus_sessions)||[]).filter(s=>!s.deleted_at&&s.finished_at&&new Date(s.finished_at).toISOString().slice(0,10)===date).forEach(s=>items.push({at:new Date(s.finished_at).getTime(),title:`Focus ${s.planned_min} min`}));
 items.sort((a,b)=>Number(a.at||0)-Number(b.at||0));
 return`<section class="sec"><h2>Done today</h2>${items.length?`<ul class="done-list">${items.map(x=>`<li><span>✓</span><b>${A.E(x.title)}</b><time>${A.E(timeText(x.at))}</time></li>`).join("")}</ul>`:'<p class="card">Completed items appear here with their time.</p>'}</section>`;
}
function streak(){
 let count=0,date=today();
 for(let i=0;i<366;i++){
  const stats=dayProgress(date),friday=new Date(date+"T12:00:00").getDay()===5,freeFriday=friday&&stats.due.length===0&&stats.gymTotal===0;
  if(freeFriday){date=iso(new Date(new Date(date+"T12:00:00").getTime()-86400000));continue}
  if(stats.total>0&&stats.done===stats.total){count++;date=iso(new Date(new Date(date+"T12:00:00").getTime()-86400000));continue}
  break;
 }
 return count;
}
function encouragement(){
 const stats=dayProgress(today()),tone=messageTone(),task=stats.due[0],minutes=task?Number(task.minutes):0,values={name:d().name||"Friend",done:stats.done,total:stats.total,percent:stats.total?Math.round(stats.done/stats.total*100):0,streak:streak(),best_streak:0,next_task:task?task.title:"your next action",time:task?task.start_time:"tomorrow",minutes,total_minutes:task?minutes*stats.motivators.length:0,weakest_area:"the next task",missed:0,focus_minutes:0,focus_sessions:0};
 const kind=stats.total===0||stats.done===0?"review_zero":stats.done===stats.total?"review_great":stats.done/stats.total>=.5?"review_good":"review_low";
 return interpolate(selectMessage(kind,tone),values);
}
function weekChart(){
 const start=new Date(today()+"T12:00:00");start.setDate(start.getDate()-6);
 return`<div class="week-bars" role="img" aria-label="Daily completion for the last seven days">${Array.from({length:7},(_,i)=>{const date=new Date(start);date.setDate(date.getDate()+i);const isoDate=iso(date),stats=dayProgress(isoDate),percent=Math.round(stats.pct*100),height=stats.total?Math.max(4,percent):0,color=stats.total&&percent===100?"#FEC700":stats.total?"#B46617":"var(--ln)";return`<div class="week-day"><div class="week-bar-track"><i style="height:${height}%;background:${color}"></i></div><small>${date.toLocaleDateString("en",{weekday:"short"})}</small><b>${stats.total?percent+"%":"—"}</b></div>`}).join("")}</div>`;
}
function messagePanelMarkup(kind="review_great",tone=messageTone()){
 const rows=((d().messages)||[]).filter(row=>!row.deleted_at&&row.kind===kind&&row.tone===tone);
 const examples={name:d().name||"Friend",done:8,total:10,percent:80,streak:3,best_streak:7,next_task:"Read 2 pages",time:"18:30",minutes:25,total_minutes:350,weakest_area:"Reading",missed:1,focus_minutes:25,focus_sessions:1};
 const preview=rows.find(row=>row.active!==0&&row.active!==false)||{text:selectMessage(kind,tone)};
 return`<section class="sec message-settings" id="message-settings"><h2>Messages</h2><p class="note">Choose the tone used by your reminders and daily review. Each kind has four defaults per tone.</p>
 <div class="message-controls"><div><label class="l" for="message-tone">Tone</label><select class="in" id="message-tone">${MESSAGE_TONES.map(value=>`<option value="${value}" ${tone===value?"selected":""}>${value}</option>`).join("")}</select></div><div><label class="l" for="message-kind">Preview kind</label><select class="in" id="message-kind">${Object.entries(MESSAGE_KINDS).map(([key,label])=>`<option value="${key}" ${kind===key?"selected":""}>${label}</option>`).join("")}</select></div></div>
 <article class="card message-preview-card"><small>PREVIEW</small><p id="message-preview">${A.E(interpolate(preview.text,examples))}</p></article>
 <form id="message-create" class="card"><h3>Add a message</h3><div class="message-controls"><label class="l">Kind<select class="in" name="kind">${Object.entries(MESSAGE_KINDS).map(([key,label])=>`<option value="${key}">${label}</option>`).join("")}</select></label><label class="l">Tone<select class="in" name="tone">${MESSAGE_TONES.map(value=>`<option value="${value}">${value}</option>`).join("")}</select></label></div><label class="l" for="message-new-text">Text</label><textarea class="in" id="message-new-text" name="text" maxlength="500" required placeholder="{name}, your next action is {next_task}."></textarea><button class="btn sm" type="submit">Add message</button><button class="btn sm o" type="button" data-message-reset>Reset all messages to defaults</button></form>
 <div class="message-list" id="message-list">${rows.map(row=>`<article class="card message-row" data-message-row="${A.E(row.id)}"><header><b>${A.E(MESSAGE_KINDS[row.kind]||row.kind)} · ${A.E(row.tone)}</b><label><input type="checkbox" data-message-active ${row.active!==0&&row.active!==false?"checked":""}> Active</label></header><textarea class="in" data-message-text maxlength="500" aria-label="Edit message">${A.E(row.text)}</textarea><p class="message-row-preview">${A.E(interpolate(row.text,examples))}</p><button class="btn sm o" type="button" data-message-delete>Delete</button></article>`).join("")||'<p class="card">No messages in this tone. Add one or reset defaults.</p>'}</div><p class="note" id="message-status" role="status" aria-live="polite"></p></section>`;
}
function mountMessages(){
 let panel=$("#message-settings",A.mn);if(!panel){A.mn.insertAdjacentHTML("beforeend",messagePanelMarkup());panel=$("#message-settings",A.mn)}
 if(panel.dataset.messagesBound)return;panel.dataset.messagesBound="true";
 panel.addEventListener("change",e=>{
  if(e.target.id==="message-tone"){const settings=d().settings||(d().settings={});settings.tone=e.target.value;A.save();panel.outerHTML=messagePanelMarkup($("#message-kind")?$("#message-kind").value:"review_great",e.target.value);mountMessages();return}
  if(e.target.id==="message-kind"){const tone=$("#message-tone",panel).value;panel.outerHTML=messagePanelMarkup(e.target.value,tone);mountMessages();return}
  const row=e.target.closest("[data-message-row]");if(!row)return;
  const message=(d().messages||[]).find(item=>item.id===row.dataset.messageRow);if(!message)return;
  if(e.target.hasAttribute("data-message-active"))message.active=e.target.checked?1:0;
  if(e.target.hasAttribute("data-message-text"))message.text=e.target.value.trim();
  message.updated_at=Date.now();A.save();
  const kind=$("#message-kind",panel).value,tone=$("#message-tone",panel).value;
  panel.outerHTML=messagePanelMarkup(kind,tone);mountMessages();
 });
 panel.addEventListener("submit",e=>{
  if(e.target.id!=="message-create")return;e.preventDefault();
  const data=new FormData(e.target),text=String(data.get("text")||"").trim();if(!text)return;
  (d().messages||(d().messages=[])).push({id:uid(),kind:String(data.get("kind")),tone:String(data.get("tone")),text,active:1,updated_at:Date.now(),deleted_at:null});
  A.save();const kind=$("#message-kind",panel).value,tone=$("#message-tone",panel).value;panel.outerHTML=messagePanelMarkup(kind,tone);mountMessages();
 });
 panel.addEventListener("click",e=>{
  if(e.target.closest("[data-message-reset]")){if(!confirm("Replace all custom messages with the default templates?"))return;(d().messages||[]).filter(x=>!x.deleted_at).forEach(x=>{x.deleted_at=Date.now();x.updated_at=x.deleted_at;x.active=0});d().messages.push(...defaultMessages());A.save();const kind=$("#message-kind",panel).value,tone=$("#message-tone",panel).value;panel.outerHTML=messagePanelMarkup(kind,tone);mountMessages();return}
  const button=e.target.closest("[data-message-delete]");if(!button)return;const row=button.closest("[data-message-row]"),message=(d().messages||[]).find(item=>item.id===row.dataset.messageRow);if(message){message.deleted_at=Date.now();message.updated_at=message.deleted_at;A.save();const kind=$("#message-kind",panel).value,tone=$("#message-tone",panel).value;panel.outerHTML=messagePanelMarkup(kind,tone);mountMessages()}
 });
}
function renderDashboard(){
 const date=today(),stats=dayProgress(date),name=d().name||"Welcome",goal=d().goal||"Keep your direction clear and your next step simple.";
 A.mn.innerHTML=`<section class="home dash-countdown"><div class="cw">${A.compass()}</div><div><small>BLUEPRINT COMPASS · TODAY</small><h1>One next action, every day.</h1><p>${A.E(goal)}</p>${A.tgt()?`<small>Horizon ends ${A.E(A.tgt())}</small>${A.tiles()}`:'<p>Set an optional horizon date in Settings to start a countdown.</p>'}<p class="note">${A.E(name)}</p></div></section>
 ${nextAction(stats)}
 <section class="sec"><h2>Today’s progress</h2><div class="ring-grid">${progressRing("Gym",stats.gymDone,stats.gymTotal,"gym")}${progressRing("Tasks",stats.taskDone,stats.taskTotal,"tasks")}</div></section>
 ${doneToday()}
 <section class="sec"><h2>Your last seven days</h2><article class="card"><div class="streak"><div><small>CURRENT STREAK</small><b>${streak()} days</b></div><div><small>TODAY</small><b>${stats.done}/${stats.total}</b></div></div>${weekChart()}<p class="encouragement">${A.E(encouragement())}</p></article></section>`;
}
function accountCard(){
 const status=($("#account-status")||{}).textContent||"Local-only mode. Sign in to sync across devices.";
 return`<h3>Account &amp; sync</h3><p id="account-status" role="status" aria-live="polite">${A.E(status)}</p><p id="sync-status" class="note" role="status" aria-live="polite">Checking sync status…</p>
 <div class="seg" id="account-mode" role="group" aria-label="Choose an account action"><button type="button" data-account-mode="signin" aria-pressed="true">Sign in</button><button type="button" data-account-mode="register" aria-pressed="false">Create account</button></div>
 <form id="account-form"><label class="l" for="account-username">Username</label><input class="in" id="account-username" name="username" autocomplete="username" minlength="3" maxlength="32" pattern="[A-Za-z0-9][A-Za-z0-9._-]{2,31}" required>
 <label class="l" for="account-password">Password</label><div class="row" style="align-items:center;flex-wrap:nowrap"><input class="in" id="account-password" name="password" type="password" autocomplete="current-password" minlength="8" maxlength="128" required style="flex:1;min-width:0"><button class="btn sm o" id="account-password-toggle" type="button" aria-pressed="false">Show password</button></div>
 <p class="note" id="account-mode-help">Your progress is stored on this device until you sign in.</p><div class="row"><button class="btn sm" id="account-submit" type="submit">Sign in</button></div></form>
 <button class="btn sm o" id="account-logout" type="button" hidden>Sign out</button>`;
}
function updateAccountCard(){
 const form=$("#account-form",A.mn),mode=$("#account-mode",A.mn),logout=$("#account-logout",A.mn),status=$("#account-status",A.mn),help=$("#account-mode-help",A.mn);
 if(!form)return;
 const user=A.account;form.hidden=!!user;if(mode)mode.hidden=!!user;if(logout)logout.hidden=!user;
 if(status)status.textContent=user?`Signed in as ${user.username}. Your profile syncs across devices.`:"Not signed in. Your progress is saved on this device.";
 if(help)help.textContent=accountMode==="register"?"Choose a username (3–32 letters, numbers, dots, underscores or hyphens) and a password of at least 8 characters. Creating an account uploads your local progress.":"Sign in to restore the profile connected to this account on this device.";
 const submit=$("#account-submit",A.mn);if(submit)submit.textContent=accountMode==="register"?"Create account":"Sign in";
 $$("#account-mode button",A.mn).forEach(button=>button.setAttribute("aria-pressed",String(button.dataset.accountMode===accountMode)));
 if($("#account-password",A.mn))$("#account-password",A.mn).autocomplete=accountMode==="register"?"new-password":"current-password";
}
let accountMode="signin";
function mountAccount(){
 const old=$("#account-status",A.mn),card=old&&old.closest("article");if(!card)return;
 card.innerHTML=accountCard();updateAccountCard();
 const form=$("#account-form",card),password=$("#account-password",card),toggle=$("#account-password-toggle",card);
 $$("#account-mode button",card).forEach(button=>button.onclick=()=>{accountMode=button.dataset.accountMode;updateAccountCard()});
 toggle.onclick=()=>{const visible=password.type==="password";password.type=visible?"text":"password";toggle.textContent=visible?"Hide password":"Show password";toggle.setAttribute("aria-pressed",String(visible))};
 form.onsubmit=async event=>{
  event.preventDefault();const button=$("#account-submit",card),username=$("#account-username",card).value.trim().toLowerCase(),secret=password.value;
  button.disabled=true;A.setAccountStatus(accountMode==="register"?"Creating your account and uploading local progress…":"Signing in and restoring your profile…");
  try{
   const result=await window.CompassSync.authenticate(accountMode,username,secret,A.d);
   A.setAccount(result.user);A.replaceData(result.data);updateAccountCard();
   A.setAccountStatus(`Signed in as ${result.user.username}. Your progress is syncing across devices.`);
  }catch(error){A.setAccountStatus(error.message,true)}
  finally{button.disabled=false}
 };
 $("#account-logout",card).onclick=async()=>{
  const button=$("#account-logout",card);button.disabled=true;
  try{await window.CompassSync.logout();A.setAccount(null);updateAccountCard();A.setAccountStatus("Signed out. Your progress remains saved on this device.")}
  catch(error){A.setAccountStatus(error.message,true)}
  finally{button.disabled=false}
 };
}
function mountReport(){
 if(!window.CompassReport)return;
 const grid=$(".grid",A.mn);if(!grid||$("[data-monthly-report]",grid))return;
 const card=document.createElement("article");card.className="card f";card.dataset.monthlyReport="";
 card.innerHTML='<h3>Monthly performance</h3><p>Generate a private report from the progress saved on this device.</p><div data-report-container></div>';
 grid.appendChild(card);window.CompassReport.mount($("[data-report-container]",card));
}
function install(){
 ensureMessages();
 if(A.PG==="life"){renderLife();taskSetupEvents()}
 if(A.PG==="index")renderDashboard();
 if(A.PG==="settings"){mountMessages();mountAccount();mountReport()}
 if(window.CompassSync){
  window.CompassSync.mount(A);
  window.CompassSync.check(A.d).then(result=>{if(result.user)A.setAccount(result.user);if(result.data!==A.d)A.replaceData(result.data);updateAccountCard()});
 }
 window.addEventListener("compass:sync",()=>{if(A.PG==="index")renderDashboard();else if(A.PG==="life"){renderLife();taskSetupEvents()}});
 A.mn.addEventListener("click",e=>{
  const tab=e.target.closest("[data-life-tab]");
  if(tab){d().life_tab=tab.dataset.lifeTab;A.save();renderLife();taskSetupEvents()}
 });
}
install();
})();
