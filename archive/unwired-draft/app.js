(()=>{
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)],E=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"})[c]);
const K="bc1";let d={},onSave=()=>{};try{d=JSON.parse(localStorage.getItem(K))||{}}catch(e){}
const rawSave=()=>{try{localStorage.setItem(K,JSON.stringify(d))}catch(e){}},save=()=>{rawSave();onSave()},g=(k,v)=>d[k]===undefined?v:d[k],st=(k,v)=>{d[k]=v;(d._t||(d._t={}))[k]=Date.now();save()};
const TD=new Date(Date.now()-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10),PG=document.body.dataset.p,R=document.documentElement;
const ap=()=>{R.dataset.t=g("theme","auto");R.dataset.s=g("size","m");document.body.classList.toggle("calm",g("calm","0")==="1")};ap();
if(!g("start")){d.start=TD;rawSave()}
const LOGO='<svg viewBox="-50 -50 100 100" aria-hidden="true"><circle r="46" fill="#02462E" stroke="#FEC700" stroke-width="4"/><g transform="rotate(35)"><path d="M0-34 8 0H-8Z" fill="#FEC700"/><path d="M0 34 8 0H-8Z" fill="#F3ECCF"/></g><line data-sh x1="0" y1="9" x2="0" y2="-41" stroke="#fff" stroke-width="2.2" stroke-linecap="round" style="transition:transform .3s cubic-bezier(.3,1.7,.5,1)"/><circle r="4" fill="#02462E" stroke="#FEC700" stroke-width="2"/></svg>';
/* countdown to the end of the Master’s */
const tgt=()=>g("date","2028-06-29");
const left=()=>{const now=new Date(),t=new Date(tgt()+"T23:59:59");if(t<=now)return null;let m=(t.getFullYear()-now.getFullYear())*12+t.getMonth()-now.getMonth(),a=new Date(now);a.setMonth(a.getMonth()+m);if(a>t){m--;a=new Date(now);a.setMonth(a.getMonth()+m)}const ms=t-a;return{m,d:Math.floor(ms/864e5),h:Math.floor(ms%864e5/36e5),mi:Math.floor(ms%36e5/6e4),s:Math.floor(ms%6e4/1e3),tot:Math.ceil((t-now)/864e5),hrs:Math.floor((t-now)/36e5)}};
const p2=n=>String(n).padStart(2,"0");
const tiles=()=>`<div class="cd">${[["m","Months"],["d","Days"],["h","Hours"],["mi","Minutes"],["s","Seconds"]].map(x=>`<div><b data-cd="${x[0]}">0</b><span>${x[1]}</span></div>`).join("")}</div>`;
let sa=null,ls=0;const tick=()=>{const L=left(),nn=Math.floor(Date.now()/1000);if(sa===null){sa=new Date().getSeconds()*6;ls=nn}else if(nn>ls){sa+=6*(nn-ls);ls=nn}$$("[data-sh]").forEach(e=>e.style.transform=`rotate(${sa}deg)`);const sd=$('[data-cd="s"]');if(sd){sd.style.animation="none";void sd.offsetWidth;sd.style.animation="tk .45s ease-out"}$$("[data-cd]").forEach(e=>{const k=e.dataset.cd;e.textContent=L?(k=="m"||k=="d"?L[k]:p2(L[k])):0});
const smt=L?`${L.m} mo · ${L.d} d · ${p2(L.h)}:${p2(L.mi)}:${p2(L.s)}`:"Date reached";$$("[data-sm]").forEach(e=>e.textContent=smt);
const a=new Date(g("start")+"T00:00:00"),t=new Date(tgt()+"T23:59:59"),p=Math.max(0,Math.min(100,(Date.now()-a)/(t-a)*100));
$$("[data-tp]").forEach(e=>e.style.width=p+"%");$$("[data-tpt]").forEach(e=>e.textContent=Math.round(p)+"% of your time used · "+(L?L.tot.toLocaleString():0)+" days left");
const x=$("#cdx");if(x&&L)x.textContent=`${L.tot.toLocaleString()} days · ${Math.floor(L.tot/7).toLocaleString()} weeks · ${L.hrs.toLocaleString()} hours remain`};
/* shell */
const NAV=[["index","Today","◎"],["skills","Skills","▲"],["general","General","✦"],["gym","Gym","▣"],["settings","Settings","⚙"]];
const link=n=>`<a href="${n[0]}.html" ${PG==n[0]?'aria-current="page"':""}><span>${n[2]}</span>${n[1]}</a>`;
$("#app").innerHTML=`<aside class="side" id="sd" aria-label="Main"><a class="brand" href="index.html">${LOGO}<span>Blueprint<br>Compass</span></a>
<div class="cdm"><small style="color:inherit;opacity:.8">Master’s ends ${E(tgt())} <i class="sdot" data-sy></i></small><b data-sm>–</b><div class="prog"><i data-tp></i></div></div>
<nav>${NAV.map(link).join("")}</nav></aside>
<div class="strip">${LOGO}<b data-sm>–</b><i class="sdot" data-sy></i></div>
<main class="pg" id="mn"></main>
<nav class="tab" aria-label="Main">${NAV.map(link).join("")}</nav>`;
const mn=$("#mn"),body=document.body,so=()=>body.classList.toggle("so",innerWidth>=1000);so();addEventListener("resize",so);
const prof=()=>{};
const hero=(k,t)=>`<header class="ph"><h1>${t}</h1></header>`;
/* compass dial */
const compass=()=>{let t="";for(let i=0;i<72;i++){const l=i%9==0?14:i%3==0?9:5;t+=`<line x1="0" y1="-92" x2="0" y2="${-92+l}" transform="rotate(${i*5})" stroke-width="${i%9==0?2.5:1.2}"/>`}
return`<svg class="cmp" viewBox="-110 -110 220 220" role="img" aria-label="Compass showing your route alignment" stroke="#02462E" fill="#02462E"><circle r="100" fill="none" stroke-width="4"/><circle r="70" fill="none" stroke-width="1" opacity=".4"/>${t}<g font-family="Anton,Impact,sans-serif" font-size="16" stroke="none" text-anchor="middle"><text y="-72">N</text><text y="82">S</text><text x="76" y="6">E</text><text x="-76" y="6">W</text></g><g id="nd" style="transition:transform 1.8s cubic-bezier(.2,.8,.2,1);transform:rotate(-180deg)"><path d="M0-62 10 0H-10Z" stroke="none"/><path d="M0 62 10 0H-10Z" fill="#fff" stroke="none"/><circle r="6" fill="#FEC700" stroke-width="2"/></g><line data-sh x1="0" y1="18" x2="0" y2="-92" stroke="#fff" stroke-width="2" stroke-linecap="round" style="transition:transform .3s cubic-bezier(.3,1.7,.5,1)"/><circle r="3.5" fill="#fff" stroke="none"/></svg>`};
/* dashboard: the action engine */
const SK=["autocad","revit","excel","robot"],EN=D.eng,MINS=[10,15,25],BUN=["with music you love on","with a drink you enjoy","in your favorite spot","with a timer running"];
const MSG=["Done. That’s a vote for who you’re becoming.","Clean. The next one is already waiting.","You showed up. That’s the whole game.","One more brick in the house.","Small, finished, real. Keep the chain.","That’s proof, not planning.","Momentum beats motivation.","Another step shipped.","You did it before you felt like it. That’s discipline.","Your future self just got a head start.","Finished beats perfect.","The needle just moved.","Count it. It happened."];
let ES=g("e",null),ui={},TM=null,lastAng=-180;
const sv=()=>st("e",ES),isoD=o=>{const t=new Date(TD+"T12:00:00");t.setDate(t.getDate()+o);return t.toISOString().slice(0,10)};
const rec=(k=TD)=>ES.d[k]||(ES.d[k]={l:{},p:{},n:0,a:0,u:0}),gy=k=>d.rp&&d.rp.t&&d.rp.t.some(t=>t.d==k)?1:0,tot=k=>{const r=ES.d[k];return(r?r.n+r.a+r.u:0)+gy(k)};
const chainN=()=>{let n=0,o=tot(TD)?0:-1;while(tot(isoD(o))>0){n++;o--}return n};
const progE=()=>{const t=SK.reduce((a,k)=>a+EN.sk[k].t.length,0),n=SK.reduce((a,k)=>a+Math.min(ES.idx[k],EN.sk[k].t.length),0);return n/t};
const mkT=(k,S,T)=>({k,l:S.l,t:T[0],s:T[1],d:T[2],i:S.i,a:S.a||""});
const initE=k=>{ES={ord:[k,...SK.filter(x=>x!=k)],pos:0,cnt:0,idx:{autocad:0,revit:0,excel:0,robot:0},pi:{english:0,trading:0,career:0},votes:{},d:{},log:[],born:TD,lvl:0,ok:0,mute:0,cur:null,ca:null};sv()};
function pickNow(){for(let t=0;t<4;t++){const k=ES.ord[(ES.pos+t)%4],S=EN.sk[k];if(ES.idx[k]<S.t.length){if(t){ES.pos+=t;ES.cnt=0}return mkT(k,S,S.t[ES.idx[k]])}}const k=ES.ord[ES.pos%4],S=EN.sk[k],T=S.t[ES.idx[k]%S.t.length];return mkT(k,S,[T[0]+" (round 2: faster, new project)",T[1],T[2]])}
function pickAlso(){const r=rec(),h=new Date().getHours(),wd=new Date().getDay();
for(const L of EN.life){if(wd==5&&L.id=="workout")continue;if(h>=L.h&&(L.x===undefined||h<L.x)&&!r.l[L.id])return{k:"l",id:L.id,l:"Daily life",t:L.t,s:L.s,d:L.d,i:L.i}}
if(wd!=5)for(const k of ["english",...([1,2,6].includes(wd)?["trading"]:[]),"career"]){if(!r.p[k]){const P=EN.par[k],T=P.t[ES.pi[k]%P.t.length];return{k:"p",id:k,l:P.l,t:T[0],s:T[1],d:T[2],i:P.i,n:P.n}}}
return null}
function ensureE(){if(!ES.cur)ES.cur=pickNow();if(ES.ca&&ES.ca.date!=TD)ES.ca=null;if(!ES.ca){const a=pickAlso();if(a){a.date=TD;ES.ca=a}}sv()}
function upcoming(n){const s={idx:{...ES.idx},pos:ES.pos,cnt:ES.cnt},o=[];s.idx[ES.cur.k]++;s.cnt++;if(s.cnt>=2){s.cnt=0;s.pos++}for(let i=0;i<n;i++){let k=null;for(let t=0;t<4;t++){const q=ES.ord[(s.pos+t)%4];if(s.idx[q]<EN.sk[q].t.length){k=q;s.pos+=t;if(t)s.cnt=0;break}}if(!k)break;o.push(EN.sk[k].l+": "+EN.sk[k].t[s.idx[k]][0]);s.idx[k]++;s.cnt++;if(s.cnt>=2){s.cnt=0;s.pos++}}return o}
const cueTxt=t=>{const h=new Date().getHours();return`After ${h<12?"my morning routine":h<17?"my next free gap":h<20?"dinner":"my evening routine"}, I will ${t.charAt(0).toLowerCase()+t.slice(1)}.`};
function cardE(w,c){const u=ui[w]||"idle",now=w=="now",v=ES.votes[c.i]||0,b2=(a,l,x="")=>`<button class="btn ${x}" data-a="${a}" data-w="${w}">${l}</button>`;let b;
if(c.sm)b=`<p class="st"><b>Smaller:</b> ${c.a?`Open ${E(c.a)} and look at it for 30 seconds.`:"Do just the first 30 seconds."}</p><div class="row">${b2("done","Done · 30 sec")}</div>`;
else if(u=="idle")b=`<p class="st"><b>2-minute start:</b> ${E(c.s)}</p><p class="st"><b>Done when:</b> ${E(c.d)}</p>${c.n?`<p class="cue">${E(c.n)}</p>`:""}<div class="row">${b2("start","Start · 2 min")}${b2("done","Done")}${b2("small","Make it smaller","o")}</div><p class="cue">${E(cueTxt(c.t))} Pair it ${BUN[(c.t.length+new Date().getDate())%4]}.</p>`;
else if(u=="run")b=`<div class="tmr" id="tm-${w}">02:00</div><p class="st">Just these two minutes. Nothing else counts.</p><div class="row">${b2("done","Done")}${b2("stop","Stop","o")}</div>`;
else if(u=="ask")b=`<p class="st"><b>Two minutes done. You showed up.</b> Keep going for ${MINS[ES.lvl||0]} more?</p><div class="row">${b2("more",MINS[ES.lvl||0]+" more")}${b2("done","Done")}${b2("stop","Stop here","o")}</div>`;
else b=`<div class="tmr" id="tm-${w}">00:00</div><p class="st">Finish it, then mark it done.</p><div class="row">${b2("done","Done")}${b2("stop","Stop","o")}</div>`;
return`<article class="${now?"now":"also"}" id="c-${w}"><small>${now?"SKILL":"GENERAL"} · ${E(c.l)}</small><h2>${E(c.t)}</h2>${b}<p class="idn">${E(c.i)} · ${v} vote${v==1?"":"s"}</p></article>`}
const cur=w=>w=="now"?ES.cur:ES.ca;
function paintE(w){const el=$("#c-"+w);if(el&&cur(w))el.outerHTML=cardE(w,cur(w))}
function startTm(w,sec,ph){clearInterval(TM&&TM.iv);let l=sec;const draw=()=>{const x=$("#tm-"+w);if(x)x.textContent=p2(Math.floor(l/60))+":"+p2(l%60)};TM={iv:setInterval(()=>{if(--l<=0){clearInterval(TM.iv);try{navigator.vibrate([150,80,150])}catch(x){}const c=cur(w);if(ph=="two"){if(c&&!c.up){c.up=1;rec().u++}ui[w]="ask"}else ui[w]="more";sv();paintE(w)}else draw()},1e3)};draw()}
const chime=()=>{if(ES.mute)return;try{const A=new(window.AudioContext||window.webkitAudioContext)(),o=A.createOscillator(),q=A.createGain();o.connect(q);q.connect(A.destination);o.frequency.setValueAtTime(660,A.currentTime);o.frequency.setValueAtTime(880,A.currentTime+.12);q.gain.setValueAtTime(.15,A.currentTime);q.gain.exponentialRampToValueAtTime(.001,A.currentTime+.35);o.start();o.stop(A.currentTime+.36)}catch(x){}};
function cheerE(m,c,w){try{navigator.vibrate(60)}catch(x){}chime();const el=$("#c-"+w);if(el)el.insertAdjacentHTML("beforeend",`<div class="pop"><b>✓</b><span>${E(m||MSG[Math.floor(Math.random()*MSG.length)])}</span><small>${E(c.i)} · +1 vote${c.a?` · Prime: leave ${E(c.a)} open for next time`:""}</small></div>`);setTimeout(home,1100)}
function finishE(w){const c=cur(w);if(!c)return;clearInterval(TM&&TM.iv);ui[w]="idle";
if(c.sm){c.sm=0;if(!c.up){c.up=1;rec().u++}ES.votes[c.i]=(ES.votes[c.i]||0)+1;sv();cheerE("You started. Now the real step.",c,w);return}
const r=rec();if(w=="now"){ES.idx[c.k]++;ES.cnt++;if(ES.cnt>=2){ES.cnt=0;ES.pos++}r.n++;ES.cur=null}else{if(c.k=="l")r.l[c.id]=1;else{r.p[c.id]=1;ES.pi[c.id]++}r.a++;ES.ca=null}
ES.votes[c.i]=(ES.votes[c.i]||0)+1;ES.log.unshift({d:TD,t:c.t,i:c.i});ES.log=ES.log.slice(0,60);ES.ok=(ES.ok||0)+1;if(ES.ok>=3){ES.lvl=Math.min(2,(ES.lvl||0)+1);ES.ok=0}
const f=$("#c-"+w);ensureE();cheerE(null,c,w)}
function setNeedle(a,b){const n=$("#nd");if(!n)return;n.style.transition="none";n.style.transform=`rotate(${a}deg)`;void n.getBoundingClientRect();n.style.transition="transform 1.8s cubic-bezier(.2,.8,.2,1)";n.style.transform=`rotate(${b}deg)`}
function dayui(){}
const gymBox=()=>{const r=d.rp;if(!r||!r.m)return{s:"setup"};const a=r.m.filter(m=>m.n.trim()),xs=r.e.filter(x=>x.n.trim());if(!a.length||!xs.length)return{s:"setup"};const pp=(r.p||{})[TD]||{},p=pp.e||[];if(new Date().getDay()==5&&!pp.any)return{s:"rest"};if(!p.length)return{s:"plan"};const has=(m,e)=>r.t.some(t=>t.m==m&&t.e==e&&t.d==TD),tot=a.length*p.length,dn=p.reduce((s,x)=>s+a.filter(m=>has(m.i,x.e)).length,0);return{s:"go",a,p,tot,dn,has,r}};
const miniSq=(n,f)=>{const Q=[[4,4,36,4],[36,4,36,36],[36,36,4,36],[4,36,4,4],[4,4,36,36],[4,36,36,4]];return`<svg class="rsq${f?" full":""}" viewBox="0 0 40 40" aria-hidden="true"><rect class="gd" x="4" y="4" width="32" height="32" rx="2"/>${Q.slice(0,n).map(l=>`<line class="on" x1="${l[0]}" y1="${l[1]}" x2="${l[2]}" y2="${l[3]}"/>`).join("")}</svg>`};
const gymCard=()=>{const q=gymBox();let h;
if(q.s=="rest")h=`<div class="gl"><small>GYM</small><h3>Rest day</h3><p>Friday is free. Rest, or train anyway.</p></div><a class="btn o" href="gym.html">Train anyway</a>`;
else if(q.s=="setup")h=`<div class="gl"><small>GYM</small><h3>Set up your gym</h3><p>Name your motivators and exercises once. After that, every day is one tap.</p></div><a class="btn" href="gym.html#setup">Set up</a>`;
else if(q.s=="plan")h=`<div class="gl"><small>GYM</small><h3>Pick today’s exercises</h3><p>Two or three. One tap if it’s the same as last time.</p></div><a class="btn" href="gym.html#today">Open Gym</a>`;
else{const dn=q.dn==q.tot;h=`<div class="gl"><small>GYM · today</small><h3>${dn?"All ticked ✓":q.dn+" of "+q.tot+" ticks"}</h3><div class="prog"><i style="width:${q.dn/q.tot*100}%"></i></div><div class="gsq">${q.a.slice(0,14).map(m=>miniSq(q.r.t.filter(t=>t.m==m.i&&t.d==TD).length,q.p.every(x=>q.has(m.i,x.e)))).join("")}</div></div><a class="btn${dn?" o":""}" href="gym.html#today">${dn?"View":"Tick now"}</a>`}
return`<section class="gymc">${h}</section>`};
function home(){
if(!ES){mn.innerHTML=`<section class="sec"><small>One choice, once</small><h2>Where do we start?</h2><p class="lead">Pick one skill. The others follow automatically, and English, trading and daily life run alongside it.</p><div class="grid">${SK.map(k=>`<button class="card res pickb" data-a="pick" data-k="${k}"><h3>${EN.sk[k].l}</h3><p style="margin:0">${EN.sk[k].v}</p></button>`).join("")}</div></section>`;return}
ensureE();const r=rec(),ang=-135+135*progE(),fr=new Date().getDay()==5,miss=ES.born<isoD(-1)&&tot(isoD(-1))==0,goal=g("goal","");
mn.innerHTML=`<section class="hv"><div class="cw">${compass()}</div><div class="hr"><small>Time left · ends ${E(tgt())}</small>${tiles()}<div class="prog"><i data-tp></i></div></div></section>
${goal?`<p class="north">★ ${E(goal)}</p>`:""}${miss?`<p class="ban">Yesterday was missed. Never miss twice: today only needs the 2-minute start.</p>`:""}
<section class="hg">${fr?`<article class="now"><small>SKILL · Friday</small><h2>Rest in God</h2><p class="st">No skill tasks today. Pray, read, rest and enjoy people.</p></article>`:cardE("now",ES.cur)}${ES.ca?cardE("also",ES.ca):`<article class="also"><small>GENERAL</small><h2>All done for now</h2><p class="st">Nothing else is due. Rest well.</p></article>`}</section>
${gymCard()}
<div class="row" style="margin:14px 0 4px"><span class="pill">${chainN()}-day chain</span><span class="pill">${r.n+r.a} done today</span><button class="pill" data-a="snd">${ES.mute?"Sound off":"Sound on"}</button></div>
${fr?"":`<section class="sec"><small>Coming up</small><ol class="up">${upcoming(3).map(x=>`<li>${E(x)}</li>`).join("")}</ol></section>`}
<section class="sec"><small>Last 14 days</small><div class="chain">${[...Array(14)].map((_,i)=>{const k=isoD(i-13);return`<i class="${tot(k)?"on":""} ${k==TD?"t":""}" title="${k}"></i>`}).join("")}</div></section>
<details class="card"><summary>Proof wall · ${ES.log.length}</summary>${ES.log.slice(0,12).map(l=>`<p style="margin:6px 0">${l.d} · ${E(l.t)}</p>`).join("")||"<p>Your first finished task will appear here.</p>"}<button class="btn sm" data-a="share">Share my week</button></details>`;
setNeedle(lastAng,ang);lastAng=ang;tick()}
if(PG=="index")mn.addEventListener("click",ev=>{const b=ev.target.closest("[data-a]");if(!b)return;const a=b.dataset.a,w=b.dataset.w;
if(a=="pick"){initE(b.dataset.k);home();return}
if(a=="snd"){ES.mute=ES.mute?0:1;sv();b.textContent=ES.mute?"Sound off":"Sound on";return}
if(a=="share"){const s=`My week on Blueprint Compass: ${ES.log.filter(l=>l.d>=isoD(-6)).length} tasks done, ${chainN()}-day chain.\n`+ES.log.slice(0,5).map(l=>"• "+l.t).join("\n");navigator.share?navigator.share({title:"My week",text:s}).catch(()=>{}):navigator.clipboard&&navigator.clipboard.writeText(s).then(()=>b.textContent="Copied ✓");return}
const c=cur(w);if(!c)return;
if(a=="start"){ui[w]="run";startTm(w,120,"two");paintE(w)}
else if(a=="stop"){clearInterval(TM&&TM.iv);ui[w]="idle";paintE(w)}
else if(a=="more"){ui[w]="more";startTm(w,MINS[ES.lvl||0]*60,"more");paintE(w)}
else if(a=="small"){c.sm=1;ES.lvl=0;ES.ok=0;sv();paintE(w)}
else if(a=="done")finishE(w)});
/* settings */
let dp;addEventListener("beforeinstallprompt",e=>{e.preventDefault();dp=e;const b=$("#inst");if(b)b.hidden=false});
function settings(){const seg=(k,o)=>`<div class="seg" data-k="${k}">${o.map(x=>`<button data-v="${x[0]}" aria-pressed="${g(k,k=="size"?"m":k=="calm"?"0":"auto")==x[0]}">${x[1]}</button>`).join("")}</div>`,inp=(id,l,v,t="text")=>`<label class="l" for="${id}">${l}</label><input class="in" id="${id}" type="${t}" value="${E(v)}">`;
mn.innerHTML=hero("Profile & preferences","Settings","Make the compass yours. Everything stays on this device.")+`<section class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr))">
<article class="card"><h3>Profile</h3>${inp("f-name","Your name",g("name",""))}${inp("f-stage","Current stage",g("stage","Master 1 · abroad"))}<label class="l" for="f-goal">North star (your one-sentence goal)</label><textarea class="in" id="f-goal">${E(g("goal",""))}</textarea></article>
<article class="card g"><h3>Countdown</h3>${inp("f-start","Journey start date",g("start"),"date")}${inp("f-date","Master’s end date",tgt(),"date")}<p style="margin:0">Default: 29 June 2028. Changes apply instantly across the app.</p></article>
<article class="card"><h3>Appearance</h3><label class="l">Theme</label>${seg("theme",[["auto","Auto"],["light","Light"],["dark","Dark"]])}<label class="l">Text size</label>${seg("size",[["s","Small"],["m","Medium"],["l","Large"]])}</article>
<article class="card"><h3>Sync across devices</h3><p>Use the same PIN on your phone, laptop and any browser. Your progress follows you.</p><input class="in" id="syp" type="password" autocomplete="off" placeholder="Your sync PIN (12+ characters is best)"><div class="row"><button class="btn sm" id="syc">Connect</button><button class="btn sm o" id="sys">Sync now</button><button class="btn sm o" id="syd">Disconnect</button></div><p class="note" id="sytx" style="margin:10px 0 0"></p></article><article class="card f"><h3>App</h3><p>Install Blueprint Compass for a full-screen, offline-ready experience. On iPhone: Share → Add to Home Screen.</p><button class="btn" id="inst" style="background:#FEC700;color:#02462E" hidden>Install app</button><p class="note" id="ofl" style="margin:10px 0 0;color:inherit">Version 1.0</p></article>
<article class="card"><h3>Your data</h3><p>Progress, journal and settings are stored on this device only.</p><div class="row"><button class="btn sm" id="ex">Export backup</button><label class="btn sm o" style="cursor:pointer">Import<input type="file" id="im" accept="application/json" hidden></label><button class="btn sm o" id="rs">Reset all</button></div></article></section>`;
if(dp)$("#inst").hidden=false;$("#inst").onclick=async()=>{if(dp){dp.prompt();await dp.userChoice;dp=null;$("#inst").hidden=true}};
if(window.matchMedia&&matchMedia("(display-mode: standalone)").matches)$("#ofl").textContent="Installed · Version 1.0";
mn.addEventListener("input",e=>{const m={"f-name":"name","f-stage":"stage","f-goal":"goal","f-start":"start","f-date":"date"}[e.target.id];if(m){if((m=="start"||m=="date")&&!e.target.value)return;st(m,e.target.value);prof();tick()}});
mn.addEventListener("click",e=>{const b=e.target.closest(".seg button");if(b){st(b.parentNode.dataset.k,b.dataset.v);ap();$$("button",b.parentNode).forEach(x=>x.setAttribute("aria-pressed",x==b))}});
$("#ex").onclick=()=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(d,null,2)],{type:"application/json"}));a.download="blueprint-compass-backup.json";a.click()};
$("#im").onchange=e=>{const f=e.target.files[0];if(!f)return;f.text().then(t=>{try{d=JSON.parse(t);{const n=Date.now();d._t={};for(const k in d)if(k!="_t")d._t[k]=n}save();location.reload()}catch(x){alert("That file isn’t a valid backup.")}})};
$("#rs").onclick=()=>{if(confirm("Erase all progress, journal and settings on this device?")){try{localStorage.removeItem(K);localStorage.removeItem("bc-sync")}catch(e){}location.reload()}}}
/* Rep Dedications: monthly workout consistency tracker (data in d.rp, saved with the rest of the app data) */
function reps(){
const U=()=>Math.random().toString(36).slice(2,8),iso=x=>new Date(x.getTime()-x.getTimezoneOffset()*6e4).toISOString().slice(0,10),pd=s=>new Date(s+"T12:00:00"),WK=["Sa","Su","Mo","Tu","We","Th","Fr"],wi=s=>(pd(s).getDay()+1)%7,add=(s,n)=>{const x=pd(s);x.setDate(x.getDate()+n);return iso(x)};
if(!d.rp||!d.rp.m){d.rp={m:Array.from({length:14},()=>({i:U(),n:""})),e:[],t:[],p:{}};save()}
const S=d.rp,sv=()=>st("rp",S),zap=b=>{try{navigator.vibrate(b?[40,60,40]:25);if(ES&&!ES.mute)chime()}catch(x){}};
const V0=window.__gv||{};let tab="today",sel=V0.sel||TD,mon=V0.mon||TD.slice(0,7),actE=V0.actE||null,anim={},focusLast="";
const TABS=["today","month","stats","setup"],hs=()=>{const h=location.hash.slice(1);tab=TABS.includes(h)?h:"today"};hs();
const A=()=>S.m.filter(m=>m.n.trim()),XS=()=>S.e.filter(x=>x.n.trim()),ex=i=>S.e.find(x=>x.i==i),pl=ds=>(S.p[ds]||{}).e||[],P=ds=>S.p[ds]||(S.p[ds]={e:[],any:0}),tk=(m,ds)=>S.t.filter(t=>t.m==m&&t.d==ds),has=(m,e,ds)=>S.t.some(t=>t.m==m&&t.e==e&&t.d==ds),fri=ds=>wi(ds)==6,fr=ds=>fri(ds)&&!(S.p[ds]&&S.p[ds].any),eff=(ds,e)=>{const p=pl(ds).find(x=>x.e==e);return p&&p.r?p.r:(ex(e)||{r:10}).r};
const full=(m,ds)=>{const p=pl(ds);return p.length>0&&p.every(x=>has(m,x.e,ds))},done=ds=>{const a=A(),p=pl(ds);return a.length>0&&p.length>0&&a.every(m=>full(m.i,ds))};
const curE=()=>{const p=pl(sel);return p.some(x=>x.e==actE)?actE:(p[0]&&p[0].e)};
if(!location.hash&&(!A().length||!XS().length))tab="setup";
const dl=ds=>pd(ds).toLocaleDateString("en",{weekday:"long",day:"numeric",month:"long",year:"numeric"}),mdays=()=>{const [y,mo]=mon.split("-").map(Number),nd=new Date(y,mo,0).getDate();return[...Array(nd)].map((_,i)=>`${mon}-${String(i+1).padStart(2,"0")}`)},mlabel=()=>{const [y,mo]=mon.split("-").map(Number);return new Date(y,mo-1,1).toLocaleDateString("en",{month:"long",year:"numeric"})};
/* one square per motivator per day: tick n draws line n (top, right, bottom, left, two diagonals) */
const L=[[4,4,36,4],[36,4,36,36],[36,36,4,36],[4,36,4,4],[4,4,36,36],[4,36,36,4]];
const sq=(m,ds)=>{const n=Math.min(6,tk(m,ds).length),a=anim[m];return`<svg class="rsq${full(m,ds)?" full":""}" viewBox="0 0 40 40" aria-hidden="true"><rect class="gd" x="4" y="4" width="32" height="32" rx="2"/>${L.slice(0,n).map((l,k)=>`<line class="on${a&&a[0]==k?" new":""}" pathLength="1" x1="${l[0]}" y1="${l[1]}" x2="${l[2]}" y2="${l[3]}"${a&&a[0]==k?` style="animation-delay:${a[1]}ms"`:""}/>`).join("")}</svg>`};
const addT=(m,e,ds,dly)=>{if(has(m,e,ds))return;S.t.push({m,e,d:ds,r:eff(ds,e)});anim[m]=[tk(m,ds).length-1,dly||0]},delT=(m,e,ds)=>{S.t=S.t.filter(t=>!(t.m==m&&t.e==e&&t.d==ds))};
const nav=(l,k)=>`<div class="rtop"><button class="ib" data-a="${k}" data-v="-1" aria-label="Previous">‹</button><div>${l}</div><button class="ib" data-a="${k}" data-v="1" aria-label="Next">›</button></div>`;
/* TODAY */
const today=()=>{const ds=sel,a=A(),xs=XS();
if(!a.length||!xs.length)return`<div class="card g"><h3>Start in Setup</h3><p>${a.length?"":"Add at least one motivator. "}${xs.length?"":"Add at least one exercise. "}Every name is yours to choose.</p><button class="btn" data-a="tab" data-v="setup" style="background:#02462E;color:#FEC700">Open Setup</button></div>`;
const wk=add(ds,-wi(ds)),strip=[...Array(7)].map((_,i)=>{const s=add(wk,i);return`<button class="rd${s==ds?" on":""}${fr(s)?" hatch":""}" data-a="day" data-v="${s}" aria-pressed="${s==ds}" aria-label="${dl(s)}${done(s)?", day done":""}"><small>${WK[i]}</small><b>${+s.slice(8)}</b><i>${done(s)?"✓":""}</i></button>`}).join("");
let h=`<div class="rtop"><button class="ib" data-a="dnav" data-v="-1" aria-label="Previous day">‹</button><div><b>${dl(ds)}</b>${ds==TD?" · today":""}</div><button class="ib" data-a="dnav" data-v="1" aria-label="Next day">›</button>${ds!=TD?'<button class="btn sm o" data-a="now">Today</button>':""}</div><div class="rwk">${strip}</div>`;
if(fr(ds))return h+`<div class="card hatch rfree"><h3>Free day</h3><p>Friday is rest. Nothing to track today.</p><button class="btn o" data-a="any">Train anyway</button></div>`;
const lastD=Object.keys(S.p).filter(k=>k<ds&&S.p[k].e.length).sort().pop(),p=pl(ds),sameBtn=!p.length&&lastD?`<button class="btn same" data-a="same" data-v="${lastD}">Same as last time: ${S.p[lastD].e.map(x=>E((ex(x.e)||{n:""}).n)).join(", ")}</button>`:"",ae=curE(),tot=a.length*p.length,dn=p.reduce((s,x)=>s+a.filter(m=>has(m.i,x.e,ds)).length,0);
h+=sameBtn+`<div class="card"><h3>Exercises today</h3><p class="note" style="margin-top:0">Pick 2 or 3 (up to 6). Reps per set start at each exercise’s default; change them for this day only if you like.</p><div class="rex">${xs.map(x=>{const on=p.find(q=>q.e==x.i);return`<div class="rxr"><button class="sb${on?" on":""}" data-a="ex" data-v="${x.i}" aria-pressed="${!!on}">${E(x.n)}</button>${on?`<label class="l rl">reps / set<input class="in rn" type="number" min="1" max="999" inputmode="numeric" data-r="${x.i}" value="${eff(ds,x.i)}" aria-label="Reps per set for ${E(x.n)}"></label>`:""}</div>`}).join("")}</div>${wi(ds)==6&&S.p[ds]&&S.p[ds].any&&!S.t.some(t=>t.d==ds)?'<button class="btn sm o" data-a="free">Make it a free day again</button>':""}</div>`;
if(!p.length)return h+`<p class="note">Pick at least one exercise above to start ticking.</p>`;
h+=`<div class="card"><div class="rxs">${p.map(x=>{const e=ex(x.e),c=a.filter(m=>has(m.i,x.e,ds)).length;return`<button class="rx${x.e==ae?" on":""}" data-a="act" data-v="${x.e}" aria-pressed="${x.e==ae}"><b>${E(e.n)}</b><small>${eff(ds,x.e)} reps/set · ${c}/${a.length}</small></button>`}).join("")}</div><div class="prog"><i style="width:${tot?dn/tot*100:0}%"></i></div><p class="note" style="margin:0">Day progress: ${dn} of ${tot} ticks${done(ds)?" · day done ✓":""}</p></div>`;
const ae2=ex(ae),c2=a.filter(m=>has(m.i,ae,ds)).length;
h+=`<div class="rhead"><div><small>Active exercise</small><h3 style="margin:0">${E(ae2.n)}</h3><span>${c2} / ${a.length} motivators</span></div><button class="btn" data-a="all">Tick all</button></div><div class="rgrid">${a.map(m=>`<button class="rm${has(m.i,ae,ds)?" ok":""}" data-a="tick" data-v="${m.i}" aria-pressed="${has(m.i,ae,ds)}" aria-label="${E(m.n)}, ${E(ae2.n)}">${sq(m.i,ds)}<span>${E(m.n)}</span><small>${tk(m.i,ds).length}/${p.length}</small></button>`).join("")}</div>`;
return h};
/* MONTH */
const month=()=>{const a=A(),days=mdays(),nv=nav(`<b>${mlabel()}</b>`,"mnav");
if(!a.length)return nv+`<p>Add motivators in Setup to see the grid.</p>`;
return nv+`<div class="tw"><table class="rg"><thead><tr><th class="nm" scope="col">Name</th>${days.map(ds=>`<th scope="col" class="${fr(ds)?"hatch ":""}${ds==TD?"tdy":""}"><button data-a="open" data-v="${ds}" aria-label="Open ${dl(ds)}"><small>${WK[wi(ds)]}</small><b>${+ds.slice(8)}</b></button></th>`).join("")}</tr></thead><tbody>${a.map(m=>`<tr><th class="nm" scope="row">${E(m.n)}</th>${days.map(ds=>`<td class="${fr(ds)&&!tk(m.i,ds).length?"hatch":""}${ds==TD?" tdy":""}" data-a="open" data-v="${ds}">${sq(m.i,ds)}</td>`).join("")}</tr>`).join("")}<tr class="rdn"><th class="nm" scope="row">Day done</th>${days.map(ds=>`<td class="${fr(ds)?"hatch":""}" data-a="open" data-v="${ds}">${done(ds)?'<span class="dd" role="img" aria-label="Day done">✓</span>':""}</td>`).join("")}</tr></tbody></table></div><p class="note">Each square fills line by line (top, right, bottom, left, then two diagonals) as exercises are ticked. A gold square means every exercise planned that day is ticked. Hatched columns are free Fridays. Tap a day to open it.</p>`};
/* STATS */
const stats=()=>{const a=A(),ids=new Set(a.map(m=>m.i)),days=mdays(),T=S.t.filter(t=>ids.has(t.m)),okd=ds=>T.some(t=>t.d==ds),inM=T.filter(t=>t.d.startsWith(mon)),nv=nav(`<b>${mlabel()}</b>`,"mnav");
let best=0,run=0;days.forEach(ds=>{if(okd(ds)){run++;best=Math.max(best,run)}else if(!fr(ds))run=0});
let cur=0,x=mon==TD.slice(0,7)?TD:days[days.length-1];for(let i=0;i<900;i++){if(okd(x))cur++;else if(fr(x)){}else if(x==TD){}else break;x=add(x,-1)}
const W=[];days.forEach(ds=>{const c=a.map(m=>[m,tk(m.i,ds).length]),mx=Math.max(0,...c.map(z=>z[1]));if(mx&&c.some(z=>z[1]<mx))W.push(`<li><b>${WK[wi(ds)]} ${+ds.slice(8)}</b>: ${c.filter(z=>z[1]<mx).map(z=>`${E(z[0].n)} has ${z[1]} of ${mx} lines`).join(", ")}</li>`)});
const fd=days.filter(done).length,cd=(c,t,n)=>`<article class="card ${c}"><small>${t}</small><div class="big">${n}</div></article>`;
return nv+`<div class="grid">${cd("g","Days trained",days.filter(okd).length)}${cd("","Full days",fd)}${cd("f","Current streak",cur)}${cd("","Best streak this month",best)}${cd("","Total sets",inM.length)}${cd("g","Total reps",inM.reduce((s,t)=>s+(+t.r||0),0).toLocaleString())}</div><p class="note">Free Fridays never break a streak. Training on a Friday counts.</p>
<section class="sec"><h3>Heads up</h3>${W.length?`<div class="card g"><p style="margin:0 0 6px"><b>Some motivators have fewer lines than others:</b></p><ul class="bl" style="margin:0">${W.slice(0,14).join("")}</ul>${W.length>14?`<p style="margin:6px 0 0">…and ${W.length-14} more days.</p>`:""}</div>`:`<div class="card"><p style="margin:0">${inM.length?"Every motivator is level on every day. Nice.":"No ticks this month yet."}</p></div>`}</section>
${a.length?`<section class="sec"><h3>By motivator</h3><div class="tw"><table><thead><tr><th>Name</th><th>Sets</th><th>Reps</th><th>Full days</th></tr></thead><tbody>${a.map(m=>{const q=inM.filter(t=>t.m==m.i);return`<tr><td><b>${E(m.n)}</b></td><td>${q.length}</td><td>${q.reduce((s,t)=>s+(+t.r||0),0).toLocaleString()}</td><td>${days.filter(ds=>full(m.i,ds)).length}</td></tr>`}).join("")}</tbody></table></div></section>`:""}`};
/* SETUP */
const setup=()=>`<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr))"><article class="card"><h3>Motivators</h3><p class="note" style="margin-top:0">Type a name in a slot. Empty slots stay hidden everywhere else. Rename any time; the ticks stay.</p>${S.m.map((m,i)=>`<div class="rr"><input class="in" data-mn="${m.i}" value="${E(m.n)}" placeholder="Name" maxlength="40" aria-label="Motivator ${i+1} name"><button class="ib" data-a="delm" data-v="${m.i}" aria-label="Remove motivator ${i+1}">✕</button></div>`).join("")}<button class="btn sm" data-a="addm">Add motivator</button></article>
<article class="card"><h3>Exercise library</h3><p class="note" style="margin-top:0">Any names you like. The exercise doesn’t matter, only the ticking. Default reps per set can be changed per day.</p><datalist id="rl"><option value="5"><option value="10"><option value="15"></datalist>${S.e.length?"":'<p>No exercises yet. Add your first one.</p>'}${S.e.map((x,i)=>`<div class="rr"><input class="in" data-en="${x.i}" value="${E(x.n)}" placeholder="Exercise name" maxlength="40" aria-label="Exercise ${i+1} name"><input class="in rn" type="number" min="1" max="999" inputmode="numeric" list="rl" data-er="${x.i}" value="${x.r}" aria-label="Default reps per set for exercise ${i+1}"><button class="ib" data-a="delx" data-v="${x.i}" aria-label="Remove exercise ${i+1}">✕</button></div>`).join("")}<button class="btn sm" data-a="addx">Add exercise</button></article></div>`;
const draw=()=>{window.__gv={sel,mon,actE};const tabs=`<div class="seg" role="group" aria-label="Rep Dedications sections">${TABS.map(t=>`<button data-a="tab" data-v="${t}" aria-pressed="${t==tab}">${t[0].toUpperCase()+t.slice(1)}</button>`).join("")}</div>`;
$("#rpx").innerHTML=tabs+({today,month,stats,setup}[tab])();anim={};if(focusLast){const q=$$(`[data-${focusLast}]`,$("#rpx"));q.length&&q[q.length-1].focus();focusLast=""}};
mn.innerHTML=hero("Monthly consistency","Rep Dedications","Name your motivators, pick today’s exercises, then tick each motivator. Every tick draws one more line in their square.")+'<div id="rpx"></div>';
const X1=$("#rpx");
X1.addEventListener("click",e=>{const b=e.target.closest("[data-a]");if(!b)return;const a=b.dataset.a,v=b.dataset.v,ae=curE(),A1=A();
if(a=="tab"){if(location.hash.slice(1)==v)draw();else location.hash=v;return}
if(a=="day")sel=v;else if(a=="dnav"){sel=add(sel,+v);mon=sel.slice(0,7)}else if(a=="now"){sel=TD;mon=TD.slice(0,7)}
else if(a=="mnav"){const [y,mo]=mon.split("-").map(Number),x=new Date(y,mo-1+ +v,1);mon=`${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,"0")}`}
else if(a=="open"){sel=v;mon=v.slice(0,7);if(location.hash.slice(1)!="today"){location.hash="today";return}}
else if(a=="act")actE=v;
else if(a=="any"){P(sel).any=1;sv()}else if(a=="free"){P(sel).any=0;sv()}
else if(a=="ex"){const q=P(sel),i=q.e.findIndex(x=>x.e==v);if(i>=0){const n=S.t.filter(t=>t.e==v&&t.d==sel).length;if(n&&!confirm(`Remove this exercise and its ${n} tick${n>1?"s":""} for this day?`))return;S.t=S.t.filter(t=>!(t.e==v&&t.d==sel));q.e.splice(i,1)}else if(q.e.length<6){q.e.push({e:v,r:0});if(!actE)actE=v}else{alert("Up to 6 exercises per day.");return}sv()}
else if(a=="same"){const q=P(sel);q.e=S.p[v].e.map(x=>({e:x.e,r:x.r}));if(!actE&&q.e[0])actE=q.e[0].e;sv()}
else if(a=="tick"&&ae){if(has(v,ae,sel))delT(v,ae,sel);else{addT(v,ae,sel);zap(done(sel))}sv()}
else if(a=="all"&&ae){A1.forEach((m,i)=>addT(m.i,ae,sel,i*70));zap(done(sel));sv()}
else if(a=="addm"){S.m.push({i:U(),n:""});sv();focusLast="mn"}else if(a=="addx"){S.e.push({i:U(),n:"",r:10});sv();focusLast="en"}
else if(a=="delm"){const n=S.t.filter(t=>t.m==v).length;if(n&&!confirm(`Remove this motivator and its ${n} tick${n>1?"s":""}?`))return;S.t=S.t.filter(t=>t.m!=v);S.m=S.m.filter(m=>m.i!=v);sv()}
else if(a=="delx"){const n=S.t.filter(t=>t.e==v).length;if(n&&!confirm(`Remove this exercise and its ${n} tick${n>1?"s":""}?`))return;S.t=S.t.filter(t=>t.e!=v);S.e=S.e.filter(x=>x.i!=v);for(const k in S.p)S.p[k].e=S.p[k].e.filter(x=>x.e!=v);if(actE==v)actE=null;sv()}
draw()});
X1.addEventListener("input",e=>{const t=e.target;if(t.dataset.mn){const m=S.m.find(x=>x.i==t.dataset.mn);if(m){m.n=t.value;sv()}}
if(t.dataset.en){const x=ex(t.dataset.en);if(x){x.n=t.value;sv()}}
if(t.dataset.er){const x=ex(t.dataset.er),n=Math.round(+t.value);if(x&&n>=1&&n<=999){x.r=n;sv()}}});
X1.addEventListener("change",e=>{const t=e.target;if(t.dataset.r){const n=Math.round(+t.value),x=ex(t.dataset.r);if(x&&n>=1&&n<=999){const q=P(sel).e.find(z=>z.e==t.dataset.r);if(q)q.r=n==x.r?0:n;S.t.forEach(k=>{if(k.e==t.dataset.r&&k.d==sel)k.r=n});sv()}draw()}});
if(window.__hc)removeEventListener("hashchange",window.__hc);window.__hc=()=>{if(PG=="gym"){hs();draw()}};addEventListener("hashchange",window.__hc);
draw()}
/* Skills */
function skillsPg(){
if(!ES){mn.innerHTML=hero("","Skills")+'<p class="lead">Choose your first skill on Today. Your ladders appear here.</p><a class="btn" href="index.html">Go to Today</a>';return}
mn.innerHTML=hero("","Skills")+`<p class="note" style="margin-top:0">One task at a time, in order. Choose which skill comes next; the task you’re on stays until it’s done.</p><div class="grid skl">${SK.map(k=>{const S=EN.sk[k],n=Math.min(ES.idx[k],S.t.length),f=ES.cur&&ES.cur.k==k;return`<article class="card${f?" g":""}"><small>${f?"NOW":"&nbsp;"}</small><h3>${E(S.l)}</h3><div class="prog"><i style="width:${n/S.t.length*100}%"></i></div><p class="note" style="margin:0 0 8px">${n} of ${S.t.length} done · ${E(S.i)}</p><ol class="lad">${S.t.map((t,i)=>`<li class="${i<n?"d":i==n?"c":""}">${E(t[0])}</li>`).join("")}</ol>${f?"":`<button class="btn sm o" data-a="foc" data-k="${k}">Do this one next</button>`}</article>`}).join("")}</div>`}
/* General: daily life, English, trading (with journal), career */
function generalPg(){
if(!ES){mn.innerHTML=hero("","General")+'<p class="lead">Choose your first skill on Today. Then daily life, English, trading and career appear here.</p><a class="btn" href="index.html">Go to Today</a>';return}
const r=rec(),tj=g("tj",[]),sc=tj.length?Math.round(tj.filter(x=>x.ok).length/tj.length*100):0,dn=EN.life.filter(L=>r.l[L.id]).length;
mn.innerHTML=hero("","General")+`<div class="grid"><article class="card"><small>Daily life · today</small><h3>${dn} of ${EN.life.length}</h3><ul class="chk">${EN.life.map(L=>`<li class="${r.l[L.id]?"d":""}">${r.l[L.id]?"✓":"○"} ${E(L.t)}</li>`).join("")}</ul><p class="note" style="margin:8px 0 0">Each one appears on Today at its time.</p></article>
${["english","trading","career"].map(k=>{const P=EN.par[k],n=ES.pi[k]||0,T=P.t[n%P.t.length];return`<article class="card"><small>${E(P.l)}</small><h3>${n} done</h3><p style="margin:0 0 6px"><b>Next:</b> ${E(T[0])}</p><p class="note" style="margin:0">${E(T[1])}</p>${P.n?`<p class="note" style="margin:8px 0 0">${E(P.n)}</p>`:""}</article>`}).join("")}</div>
<section class="sec"><h3>Trading journal</h3><p class="note" style="margin-top:0">Judge yourself on rules followed, not profit. ${tj.length?`Rule score: <b>${sc}%</b> over ${tj.length} trade${tj.length==1?"":"s"}.`:"Log every demo trade."}</p><div class="card"><div class="tjf"><input class="in" id="tj-s" placeholder="Setup (e.g. support bounce)" maxlength="80"><input class="in" id="tj-r" placeholder="Result (e.g. +1.5R)" maxlength="20"></div><label class="ck"><input type="checkbox" id="tj-ok" checked><span>I followed my rules</span></label><button class="btn sm" data-a="tj-add">Add trade</button>${tj.slice(0,8).map((x,i)=>`<p class="tjr"><span>${x.d} · ${E(x.s||"Trade")} · ${E(x.r||"–")} ${x.ok?"✓":"✗"}</span><button class="ib" data-a="tj-del" data-i="${i}" aria-label="Remove trade">✕</button></p>`).join("")}</div></section>`}
/* Sync: one copy of your data on your Cloudflare Worker, shared by every device with your PIN */
const LOCALK=["theme","size","calm","sc"];
let SY={pin:"",rev:0,on:0};try{SY={...SY,...JSON.parse(localStorage.getItem("bc-sync")||"{}")}}catch(e){}
const sySave=()=>{try{localStorage.setItem("bc-sync",JSON.stringify(SY))}catch(e){}};
let syT=null,syBusy=0,syAgain=0,syLast="";
const syMsg={off:"Not connected. This device only.",pend:"Syncing…",ok:"Synced",err:"Sync problem"};
function syDot(s,m){$$("[data-sy]").forEach(e=>{e.className="sdot "+s;e.title=m||syMsg[s]});const t=$("#sytx");if(t)t.textContent=m||syMsg[s]}
const pack=()=>{const o={};for(const k in d)if(!LOCALK.includes(k))o[k]=d[k];return o},hsh=()=>JSON.stringify(pack());
const meaningful=()=>!!(d.e||(d.rp&&d.rp.t&&d.rp.t.length)||d.name||d.goal||(d.tj&&d.tj.length));
function merge(r){const lt=d._t||(d._t={}),rt=r._t||{},ch=[];for(const k in r){if(k=="_t"||LOCALK.includes(k))continue;const a=lt[k]||0,b=rt[k]||0;if(!(k in d)||b>a){if(JSON.stringify(d[k])!==JSON.stringify(r[k])){d[k]=r[k];ch.push(k)}lt[k]=Math.max(a,b)}}return ch}
async function syApi(method,body){const r=await fetch("/api/sync",{method,headers:{authorization:"Bearer "+SY.pin,"content-type":"application/json"},body:body?JSON.stringify(body):undefined,cache:"no-store"});let j={};try{j=await r.json()}catch(e){}return{s:r.status,j}}
function syRefresh(ch){ES=g("e",null);if(/INPUT|TEXTAREA|SELECT/.test((document.activeElement||{}).tagName||""))return;const run=TM&&TM.iv;
if(PG=="index"&&(ch.includes("e")||ch.includes("rp"))&&!run)home();else if(PG=="gym"&&ch.includes("rp"))reps();else if(PG=="skills"&&ch.includes("e"))skillsPg();else if(PG=="general"&&(ch.includes("e")||ch.includes("tj")))generalPg()}
async function syncNow(){
if(!SY.pin)return;if(syBusy){syAgain=1;return}syBusy=1;syDot("pend");
try{const g1=await syApi("GET");
if(g1.s==401){SY.pin="";sySave();syDot("err","Wrong PIN. Connect again in Settings.");return}
if(g1.s==429){syDot("err","Too many wrong PINs. Try again in an hour.");return}
if(g1.s==501||g1.s==404){syDot("off","Sync isn’t set up on the server yet (see README).");return}
if(g1.s!=200)throw 0;
let j=g1.j,ch=[];
if(j.data&&(j.rev>SY.rev||!SY.on)){
if(!SY.on&&meaningful()){if(confirm("This device already has data.\n\nOK = replace it with your synced data.\nCancel = keep this device’s data and replace the synced copy.")){const keep={};LOCALK.forEach(k=>{if(k in d)keep[k]=d[k]});d=Object.assign({},j.data,keep);ch=Object.keys(j.data)}else{const t=Date.now();d._t=d._t||{};for(const k in d)if(k!="_t")d._t[k]=t}}
else ch=merge(j.data);rawSave()}
SY.rev=j.rev;SY.on=1;sySave();
const p0=pack(),same=j.data&&Object.keys(p0).every(k=>JSON.stringify(p0[k])===JSON.stringify(j.data[k]))&&Object.keys(j.data).every(k=>k in p0);
if(same)syLast=hsh();
else if(hsh()!==syLast){let p=await syApi("PUT",{rev:SY.rev,data:pack()});
if(p.s==409){ch=ch.concat(merge(p.j.data));SY.rev=p.j.rev;rawSave();p=await syApi("PUT",{rev:SY.rev,data:pack()})}
if(p.s!=200)throw 0;SY.rev=p.j.rev;sySave();syLast=hsh()}
syDot("ok","Synced "+new Date().toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}));
if(ch.length)syRefresh(ch)}
catch(e){syDot("pend","Offline. Will retry.")}
finally{syBusy=0;if(syAgain){syAgain=0;setTimeout(syncNow,300)}}}
function syUI(){$("#syc").onclick=()=>{const v=$("#syp").value.trim();if(v.length<6){alert("Use at least 6 characters (12 or more is best).");return}SY={pin:v,rev:0,on:0};sySave();syLast="";syncNow()};
$("#sys").onclick=()=>{if(!SY.pin)alert("Enter your PIN and press Connect first.");else syncNow()};
$("#syd").onclick=()=>{SY={pin:"",rev:0,on:0};sySave();syDot("off")};syDot(SY.pin?"pend":"off")}
onSave=()=>{if(SY.pin){syDot("pend","Saving…");clearTimeout(syT);syT=setTimeout(syncNow,1500)}};
addEventListener("online",syncNow);document.addEventListener("visibilitychange",()=>{if(!document.hidden)syncNow()});setInterval(()=>{if(!document.hidden)syncNow()},30000);
/* render + events */
({index:home,skills:skillsPg,general:generalPg,gym:reps,settings}[PG]||home)();
syDot(SY.pin?"pend":"off");if(PG=="settings")syUI();if(SY.pin)syncNow();
if(PG=="skills")mn.addEventListener("click",e=>{const b=e.target.closest('[data-a="foc"]');if(b){const k=b.dataset.k;ES.ord=[k,...SK.filter(x=>x!=k)];ES.pos=0;ES.cnt=0;sv();skillsPg()}});
if(PG=="general")mn.addEventListener("click",e=>{const b=e.target.closest("[data-a]");if(!b)return;if(b.dataset.a=="tj-add"){const x=$("#tj-s").value.trim(),y=$("#tj-r").value.trim();st("tj",[{d:TD,s:x,r:y,ok:$("#tj-ok").checked},...g("tj",[])].slice(0,300));generalPg()}else if(b.dataset.a=="tj-del"){const t=g("tj",[]);t.splice(+b.dataset.i,1);st("tj",t);generalPg()}});
$$('link[rel~="icon"]').forEach(l=>l.href="icons/c2-192.png");$$('link[rel="apple-touch-icon"]').forEach(l=>l.href="icons/c2-apple.png");
tick();setInterval(tick,1000);
if(location.hash){const t=$(location.hash);t&&t.scrollIntoView()}
if("serviceWorker"in navigator)addEventListener("load",()=>navigator.serviceWorker.register("sw.js",{updateViaCache:"none"}).catch(()=>{}));
})();