{
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const ic=(k,c="")=>`<svg class="ic ${c}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k]||ICON.today}"/></svg>`;
const DESIGNS=[
 ["Clear menu","The menu on the left stays, with every page under its place and a number where work is waiting.","Best if you want today's layout, only tidier. Least to relearn."],
 ["Top tabs","No side menu. Places run along the top, their pages sit under them, and the page gets the full width.","Best on a laptop, for reading numbers and lists."],
 ["Front desk","Work comes first: the list of what is waiting stays beside every page, and opening a row never loses your place.","Best when two or three people answer members all day."],
 ["Big buttons","No menu to learn. Large coloured buttons, large text, one way back.","Best for new staff and for working on a phone."],
 ["Assistant first","The Assistant sits on the left of every page and has the work ready. You check it and press send.","Best if you would rather ask than click."]];
const HUE={today:"#1a1b35",people:"#5549c8",coach:"#b84473",content:"#2f7a45",messages:"#2c6cac",money:"#8a6a12",settings:"#4b5270",help:"#a8501a"};
const ROLE={o:"Owner",c:"Coach",s:"Support",m:"Content"};
const S={d:1,page:"today",role:"o",phone:false,compare:true,asst:false,guide:null,kb:"first-day",tab:0};
try{const r=JSON.parse(localStorage.getItem("ck-admin-mock")||"{}");if(ROLE[r.role])S.role=r.role}catch(e){}
const PEOPLE=["Simran Gill","Priya Dhaliwal","Harleen Sandhu","Navi Brar","Ritu Sharma","Amrit Toor","Jasleen Virk","Meera Gill","Deep Sohal","Ravina Sekhon"];
const COUNT={support:29,calls:10,leads:2,calendar:2,whatsapp:1,payments:1,learning:3,"coach-learning":3};
const NEEDS=[[29,"help requests","Answer the oldest first. Two replies are written.","support","people"],[10,"people to call today","Picked from 150 who went quiet.","calls","people"],[2,"consultations tonight","First one at 6:00 PM, Manpreet Uppal.","calendar","people"],[3,"replies ready to send","Written by the Assistant for new enquiries.","leads","messages"],[1,"declined card","Navi Brar. Access ends December 17.","payments","money"]];
const menuFor=p=>(MENU[p]||[]).filter(m=>m[2].includes(S.role));
const placesFor=()=>PLACES.filter(p=>menuFor(p[0]).length);
const allowed=id=>{const p=PAGES[id];if(!p)return false;if(p.place==="help"||id.startsWith("place-"))return true;const m=(MENU[p.place]||[]).find(x=>x[0]===p.up);return !m||m[2].includes(S.role)};
PLACES.forEach(p=>{if(p[0]!=="today")PAGES["place-"+p[0]]={id:"place-"+p[0],place:p[0],up:"",t:p[1],sub:p[2],hub:1,blocks:[]}});

/* ---------- small pieces ---------- */
const pill=v=>{const i=v.indexOf("|");return`<span class="pill ${v.slice(0,i)}">${esc(v.slice(i+1))}</span>`};
const cell=v=>{v=String(v??"");if(/^btn\|/.test(v))return`<button class="b s" data-toast>${esc(v.slice(4))}</button>`;if(/^(ok|warn|bad|info|mute|gold)\|/.test(v))return pill(v);return esc(v)};
const plain=v=>String(v??"").replace(/^(ok|warn|bad|info|mute|gold|btn)\|/,"");
const btns=(a=[])=>a.length?`<div class="row">${a.map((x,i)=>`<button class="b ${i?"":"p"}" data-toast>${esc(x)}</button>`).join("")}</div>`:"";
const go=(id,label,cls="lnk")=>`<button class="${cls}" data-go="${id}">${label}</button>`;
let uid=0;
const field=f=>{const id="f"+(++uid);
 if(f.t==="check")return`<label class="chk"><input type="checkbox" id="${id}" ${f.v?"checked":""}><span>${esc(f.l)}</span></label>`;
 if(f.t==="radio")return`<fieldset class="f"><legend>${esc(f.l)}</legend>${f.o.map(o=>`<label class="chk"><input type="radio" name="${id}" ${o===f.v?"checked":""}><span>${esc(o)}</span></label>`).join("")}</fieldset>`;
 if(f.t==="file")return`<div class="f"><span class="lb">${esc(f.l)}</span><div class="file"><button class="b s" data-toast>Choose file</button><span>${esc(f.v)}</span></div></div>`;
 const c=f.t==="area"?`<textarea id="${id}" rows="3">${esc(f.v)}</textarea>`:f.t==="select"?`<select id="${id}">${f.o.map(o=>`<option ${o===f.v?"selected":""}>${esc(o)}</option>`).join("")}</select>`:`<input id="${id}" type="${f.t==="date"?"date":"text"}" ${f.t==="num"?'inputmode="numeric" class="num"':""} value="${esc(f.v)}">`;
 return`<div class="f ${f.t==="num"?"inl":""}"><label for="${id}">${esc(f.l)}</label>${c}${f.h?`<small>${esc(f.h)}</small>`:""}</div>`};
const bar=(l,v,m,x="")=>`<div class="bar"><span>${esc(l)}</span><i><b style="width:${Math.max(2,Math.min(100,100*v/m))}%"></b></i><em>${x||v.toLocaleString("en-CA")}</em></div>`;
const ring=([l,v,p])=>`<div class="ring"><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="27"/><circle class="on" cx="32" cy="32" r="27" pathLength="100" stroke-dasharray="${p} 100" transform="rotate(-90 32 32)"/></svg><b>${p}%</b><span>${esc(l)}<small>${esc(v)}</small></span></div>`;
const img=(src,alt)=>src?`<img src="${src}" alt="${esc(alt||"")}">`:`<div class="noimg">${esc(alt||"No picture yet")}</div>`;

/* ---------- tables: each design reads the same rows its own way ---------- */
function table(b){
 const act=r=>b.open?`<button class="lnk" data-go="${b.open}">${esc(r[0])}</button>`:cell(r[0]);
 const tools=(b.search?`<label class="find">${ic("search")}<input type="search" placeholder="${esc(b.search)}" aria-label="${esc(b.search)}" data-filter></label>`:"");
 const bulk=b.tick?`<div class="bulk" hidden><b></b><button class="b s" data-toast>Add tag</button><button class="b s" data-toast>Give a training</button><button class="b s" data-toast>Download CSV</button></div>`:"";
 if(S.d===4)return tools+bulk+`<div class="cards">${b.rows.map(r=>`<div class="rec" data-row>${b.tick?`<input type="checkbox" data-tick aria-label="Choose ${esc(r[0])}">`:""}<h4>${cell(r[0])}</h4>${r.slice(1).map((c,i)=>c===""?"":/^btn\|/.test(c)?cell(c):`<p><span>${esc(b.cols[i+1])}</span>${cell(c)}</p>`).join("")}${b.open?`<button class="b p" data-go="${b.open}">Open</button>`:""}</div>`).join("")}</div>`;
 if(S.d===3&&b.open)return tools+bulk+`<div class="split"><div class="recs">${b.rows.map((r,i)=>`<button class="recrow" data-row data-peek="${i}" aria-pressed="${i===0}"><b>${esc(plain(r[0]))}</b>${cell(r[1])}<small>${esc(b.cols[2])}: ${esc(plain(r[2]))}</small></button>`).join("")}</div><div class="peek" data-cols='${esc(JSON.stringify(b.cols))}' data-rows='${esc(JSON.stringify(b.rows))}' data-open="${b.open}">${peek(b.cols,b.rows[0],b.open)}</div></div>`;
 return tools+bulk+`<table><thead><tr>${b.tick?`<th class="tk"><input type="checkbox" data-tickall aria-label="Choose everyone shown"></th>`:""}${b.cols.map(c=>`<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${b.rows.map(r=>`<tr data-row>${b.tick?`<td class="tk"><input type="checkbox" data-tick aria-label="Choose ${esc(r[0])}"></td>`:""}${r.map((c,i)=>`<td data-l="${esc(b.cols[i])}">${i?cell(c):act(r)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
}
const peek=(cols,r,open)=>`<h4>${esc(plain(r[0]))}</h4><dl>${r.slice(1).map((c,i)=>c===""?"":`<div><dt>${esc(cols[i+1])}</dt><dd>${cell(c)}</dd></div>`).join("")}</dl><div class="row">${go(open,"Open full page","b p")}<button class="b" data-toast>Message</button></div>`;

/* ---------- blocks ---------- */
const FULL=new Set(["groups","stats","board","inbox","tickets","covers","bookings","callcards","slots","guides","guide","learning"]);
const TWO=new Set(["table","line","rings","approve","chat","tagset"]);
const R={
 table,
 groups:b=>`<div class="groups">${b.items.map((x,i)=>`<button aria-pressed="${!i}" data-group="${esc(GROUPRX[x[0]]||"")}"><b>${esc(x[1])}</b><span>${esc(x[0])}</span></button>`).join("")}</div>`,
 stats:b=>`<div class="stats">${b.items.map(x=>`<div><span>${esc(x[0])}</span><b>${esc(x[1])}</b><small>${esc(x[2])}</small></div>`).join("")}</div>`,
 form:b=>`${b.img?img(b.img,b.t):""}${b.f.map(field).join("")}${btns(b.b)}`,
 facts:b=>`<dl>${b.items.map(x=>`<div><dt>${esc(x[0])}</dt><dd>${cell(x[1])}</dd></div>`).join("")}</dl>${btns(b.b).replace('b p"','b"')}`,
 bars:b=>b.items.map(x=>bar(x[0],x[1],x[2],/goal|Weighed|active|Did a|Finished|Calories|\(g\)/.test(x[0])?`${x[1].toLocaleString("en-CA")} of ${x[2].toLocaleString("en-CA")}`:"")).join(""),
 funnel:b=>b.items.map(x=>bar(x[0],x[1],Math.max(...b.items.map(i=>i[1])))).join(""),
 line:b=>`<div class="key">${b.s.map((s,i)=>`<span class="c${i}">${esc(s[0])}</span>`).join("")}</div><svg class="line" role="img" aria-label="${esc(b.t||"Trend")}" data-line='${esc(JSON.stringify({x:b.x,s:b.s,min:b.min||0}))}'></svg>`,
 rings:b=>`<div class="rings">${b.items.map(ring).join("")}</div>`,
 note:b=>`<p>${esc(b.x)}</p>${b.b?`<div class="row"><button class="b" ${b.go?`data-go="${b.go}"`:"data-toast"}>${esc(b.b[0])}</button></div>`:""}`,
 steps:b=>`<ol class="steps">${b.items.map((x,i)=>`<li class="${x[2]}"><i>${x[2]==="done"?"✓":i+1}</i><div><b>${esc(x[0])}</b>${x[1]?`<small>${esc(x[1])}</small>`:""}</div></li>`).join("")}</ol>`,
 timeline:b=>`<ul class="tl">${b.items.map(x=>`<li><small>${esc(x[0])}</small>${esc(x[1])}</li>`).join("")}</ul>`,
 toggles:b=>b.items.map(x=>`<div class="tg"><div><b>${esc(x[0])}</b><small>${esc(x[1])}</small></div>${b.edit?`<button class="b s" data-toast>Edit</button>`:""}<button role="switch" aria-checked="${!!x[2]}" aria-label="${esc(x[0])}" class="sw"></button></div>`).join(""),
 check:b=>`<ul class="ck">${b.items.map(x=>`<li class="${x[1]?"y":"n"}"><i>${x[1]?"✓":"!"}</i>${esc(x[0])}</li>`).join("")}</ul>`,
 photos:b=>`<div class="ph">${b.items.map(x=>`<figure><svg viewBox="0 0 60 80" aria-hidden="true"><circle cx="30" cy="17" r="8"/><path d="M19 30h22l-3 22v24h-6V56h-4v20h-6V52z"/></svg><figcaption>${esc(x)}</figcaption></figure>`).join("")}</div>`,
 board:b=>`<div class="board">${b.cols.map(c=>`<section data-col><h4>${esc(c[0])} <span>${c[1].length}</span></h4>${c[1].map(x=>`<article draggable="true">${go("lead",esc(x[0]))}<small>${esc(x[1])}, ${esc(x[2])}</small>${x[3]?pill(x[3]):""}</article>`).join("")||`<p class="none">Nobody here</p>`}</section>`).join("")}</div>`,
 bookings:b=>b.items.map(d=>`<h4 class="day">${esc(d[0])}</h4>${d[1].map(x=>`<div class="bk"><b class="tm">${x[0]}</b><div>${go("lead",esc(x[1]))}<small>${esc(x[2])}</small><small>${x[3]}</small></div><div class="row"><button class="b s" data-toast>Call</button><button class="b s" data-toast>Done</button><button class="b s" data-toast>No-show</button><button class="b s" data-toast>Move</button><button class="b s" data-toast>Cancel</button></div></div>`).join("")}`).join(""),
 slots:b=>{const t=[];for(let h=8;h<20;h++)for(const m of["00","30"])t.push(`${h>12?h-12:h}:${m} ${h<12?"AM":"PM"}`);return`<div class="row">${b.b.map((x,i)=>`<button class="b" data-slots="${i}">${x}</button>`).join("")}<button class="b" data-slots="9">Open whole day</button></div><div class="slots">${t.map((x,i)=>i===8?`<button disabled>${x}<small>Kiran</small></button>`:`<button aria-pressed="${i>2&&i<6}" data-slot="${i}">${x}<small>${i>2&&i<6?"Blocked":"Open"}</small></button>`).join("")}</div>`},
 callcards:b=>`<div class="cards">${b.items.map(x=>`<div class="rec"><h4>${go("member",esc(x[0]))}</h4><p>${pill((x[1]==="Free"?"mute|":"ok|")+x[1])}</p><p>${esc(x[2])}</p><p>${esc(x[3])}</p><button class="b p" data-toast>Call ${x[4]}</button><div class="row">${["Talked","Voicemail","No answer"].map(o=>`<button class="b s" data-called="${o}">${o}</button>`).join("")}</div></div>`).join("")}</div>`,
 tickets:b=>b.items.map(x=>`<article class="tk1"><header><b>${esc(x[0])}</b>${pill("info|"+x[1])}<small>${esc(x[2])}</small></header><p class="q">${esc(x[3])}</p><label>${x[4]?"Reply, written for you. Change anything.":"Reply"}<textarea rows="3" id="r${++uid}">${esc(x[4])}</textarea></label><div class="row"><button class="b p" data-solve>Send and mark solved</button><button class="b" data-toast>Send, keep open</button>${x[4]?"":`<button class="b" data-write>Write it for me</button>`}</div></article>`).join(""),
 covers:b=>`<div class="covers">${b.items.map(x=>{const t=S.page==="trainings"?"training-outline":S.page==="email-templates"?"email-new":"";const im=x[4]?img(x[4],x[0]):`<div class="noimg">${esc(x[0])}</div>`;return`<article>${im}<div><h4>${t?go(t,esc(x[0])):esc(x[0])}</h4><p>${pill(x[1])} ${esc(x[2])}</p><small>${esc(x[3])}</small></div></article>`}).join("")}</div>`,
 outline:b=>`<div class="ol">${b.items.map(x=>x[1]?`<details open><summary>${esc(x[0])}</summary>${x[1].map(l=>{const i=l.indexOf("|");return`<button data-pick>${esc(l.slice(0,i))}${pill(l.slice(i+1))}</button>`}).join("")}<button class="add" data-toast>Add a lesson</button></details>`:`<h4>${esc(x[0])}</h4>`).join("")}</div>`,
 tagset:b=>b.items.map(x=>`<h4>${esc(x[0])}</h4><div class="chips">${x[1].map(c=>`<button data-toast>${esc(c)}</button>`).join("")}</div>`).join(""),
 chat:b=>`<div class="chat">${b.items.map(x=>`<p class="${x[0]}">${esc(x[1])}</p>`).join("")}</div>`,
 inbox:b=>`<div class="split"><div class="recs">${b.items.map((x,i)=>`<button class="recrow" aria-pressed="${!i}"><b>${esc(x[0])}${x[3]?`<em class="n">${x[3]}</em>`:""}</b><small>${esc(x[1])}</small><small>${x[2]}</small></button>`).join("")}</div><div><div class="chat">${b.chat.map(x=>`<p class="${x[0]}">${esc(x[1])}</p>`).join("")}</div><small>${b.left}</small><label>Reply, written for you. Change anything.<textarea rows="3" id="wa">${esc(b.draft)}</textarea></label><div class="row"><button class="b p" data-toast>Send on WhatsApp</button><button class="b" data-toast>Send a template</button><button class="b" data-toast>Mark done</button>${go("lead","Open the lead","b")}</div></div></div>`,
 flow:b=>`<ol class="flow">${b.items.map((x,i)=>`<li class="${i===2?"on":""}"><small>${x[0]}</small>${esc(x[1])}</li>`).join("")}</ol>`,
 mail:b=>`<div class="mail"><b>Chardikala Fitness</b><h4>${esc(b.x[0])}</h4>${img(b.img,b.x[0])}<p>${esc(b.x[1])}</p><span class="b p">${esc(b.x[2])}</span></div>`,
 phone:b=>`<div class="ph1 ${b.lock?"lock":""}">${b.img?img(b.img,b.x[0]):""}${b.x.map((x,i)=>i===(b.lock?1:0)?`<h4>${esc(x)}</h4>`:`<p>${esc(x)}</p>`).join("")}</div>`,
 approve:b=>b.items.map(x=>`<div class="ap">${pill("gold|"+x[0])}<small>${esc(x[2])}</small><textarea rows="2" aria-label="Suggestion" id="a${++uid}">${esc(x[1])}</textarea><div class="row"><button class="b p" data-drop="Approved. Coach uses it from the next question.">Approve</button><button class="b" data-drop="Dismissed.">Dismiss</button></div></div>`).join(""),
 guides:()=>guides(),guide:()=>article(S.kb,1),learning:()=>learning()};
const GROUPRX={"Everyone":".","CK Members":"CK Member|Payment problem","Free":"Free|Setup","Quiet 7+ days":"\\b(9|1\\d) days ago","Setup not finished":"Setup not finished","New this week":"Dec 1[0-6]","Ready":"Ready","Converting":"Converting","Waiting":"Waiting","Needs attention":"Failed","All":".","Drafts":"Draft","Scheduled":"Scheduled","Sent":"Sent","Can email":"Agreed|News","No permission":"Not sure","Unsubscribed":"Unsubscribed"};
const block=b=>{const w=FULL.has(b.k)?3:b.w||(TWO.has(b.k)?2:1);const bare=["groups","stats","board","covers","guides","guide","learning","callcards"].includes(b.k)&&!b.t;
 return`<section class="bl k-${b.k} w${w} ${bare?"bare":""} ${b.tone?"t-"+b.tone:""}">${b.t?`<h3>${esc(b.t)}</h3>`:""}<div class="bd">${R[b.k](b)}</div></section>`};

/* ---------- today ---------- */
const trend={k:"line",w:2,t:"Sign-ups and workouts, last 7 days",x:days,s:[["New sign-ups",signups],["Workouts done",workouts]]};
const funnel={k:"funnel",t:"From lead to member, last 7 days",items:[["New leads",45],["Signed up in the app",70],["Finished setup",51],["Did a workout or lesson",9],["Became a member",2]]};
const health={k:"rings",w:2,t:"Member health, last 7 days",items:[["Trained","20 of 255",8],["Planned workouts done","26 of 286",9],["Did a daily check-in","8 of 255",3],["Notifications on","90 of 117 iPhones",77]]};
const asked={k:"note",t:"What members ask Coach",x:"No questions this week. Ask Coach is live for staff only.",b:["Open Ask Coach"],go:"coach-questions"};
const nums={k:"stats",items:[["New sign-ups","70","35% fewer than the week before"],["Workouts done","26","32% fewer"],["Emails opened","18","98% fewer, after the launch email"],["Ask Coach questions","0","staff only for now"]]};
const needs=()=>NEEDS.filter(n=>allowed(n[3]));
const needList=()=>`<div class="needs">${needs().map(n=>`<button data-go="${n[3]}"><b>${n[0]}</b><span>${n[1]}<small>${n[2]}</small></span><em>Open</em></button>`).join("")}</div>`;
const tonightBox=()=>`<div class="stack w1">${tonight}${S.role==="o"||S.role==="c"?block(asked):""}</div>`;
const tonight=`<section class="bl w1"><h3>Tonight</h3><div class="bd"><ul class="tl"><li><small>6:00 PM</small>Manpreet Uppal, first consultation</li><li><small>6:30 PM</small>Harleen Sandhu, home workouts</li></ul><div class="row">${go("calendar","Open the calendar","b")}</div></div></section>`;
const period=`<div class="seg" role="group" aria-label="Time">${["Today","7 days","30 days","Quarter"].map((x,i)=>`<button aria-pressed="${i===1}" data-seg>${x}</button>`).join("")}</div>`;
function today(){
 const ops=S.role==="o",who={o:"Chanveer",c:"Coach",s:"there",m:"there"}[S.role],hi=`Good afternoon, ${who}`;
 const rest=ops?[trend,funnel,health,asked]:S.role==="c"?[health,asked]:[];
 const g=a=>`<div class="grid">${a.map(x=>typeof x==="string"?x:block(x)).join("")}</div>`;
 if(S.role==="m")return`<header class="hd"><div><h1>${hi}</h1><p>One video needs a retry and one training is missing a lesson video.</p></div></header>${g([PAGES.videos.blocks[1],PAGES["training-details"].blocks[1]])}`;
 if(S.d===2)return`<header class="hd lead"><div><p>Wednesday, December 16</p><h1>${ops?"70 people signed up this week. Nine have trained.":hi}</h1></div>${period}</header><div class="two"><div>${ops?`<svg class="line tall" role="img" aria-label="Sign-ups and workouts by day" data-line='${esc(JSON.stringify({x:days,s:trend.s,min:0}))}'></svg><div class="key"><span class="c0">New sign-ups</span><span class="c1">Workouts done</span></div>`:needList()}</div><aside><h3>Do these first</h3>${needList()}</aside></div>${g(ops?[nums,funnel,health,asked]:rest)}`;
 if(S.d===3){const t=PAGES.support.blocks[1];return`<header class="hd"><div><h1>Next: Harleen is waiting</h1><p>Sent three times. The oldest of 29 help requests.</p></div>${go("support","See all 29","b")}</header>${g([`<section class="bl w2"><div class="bd">${R.tickets({items:[t.items[0]]})}</div></section>`,tonight,...(ops?[nums,trend,funnel,health,asked]:rest)])}`}
 if(S.d===4)return`<header class="hd"><div><h1>${hi}</h1><p>Do these first, then pick a place.</p></div></header><div class="first">${needs().slice(0,3).map(n=>`<button data-go="${n[3]}"><b>${n[0]}</b><span>${n[1]}</span></button>`).join("")}</div>${hubTiles()}<details class="more"><summary>This week's numbers</summary>${g(ops?[nums,trend,funnel,health,asked]:rest)}</details>`;
 if(S.d===5)return`<header class="hd"><div><h1>Three things are ready for you</h1><p>${hi}. Check each one, change the words, press send.</p></div></header><div class="ready">${[["Reply to Harleen","Help request, sent three times","Hi Harleen, thanks for asking. That training is for CK Members. Chanveer can explain how it works on a free 15-minute call. Which day suits you?","Send reply","support"],["Reply to Meera","New enquiry from Instagram, 2 hours ago","Hi Meera, thank you for writing to us! Are you free for a quick 15-minute call with Chanveer this week?","Send reply","leads"],["Check in with Jasleen","11 days quiet, reason given: no time","Hi Jasleen, we miss you! Would one 20-minute session this week fit? I can pick it for you.","Send message","calls"]].map(x=>`<article><h3>${x[0]}</h3><small>${x[1]}</small><textarea rows="4" aria-label="${x[0]}" id="y${++uid}">${x[2]}</textarea><div class="row"><button class="b p" data-drop="Sample only. In the real Admin this would be sent now.">${x[3]}</button>${go(x[4],"Open","b")}</div></article>`).join("")}</div><div class="grid"><section class="bl w2"><h3>Also waiting</h3><div class="bd">${needList()}</div></section>${tonightBox()}${(ops?[nums,trend,funnel,health]:rest.slice(0,1)).map(block).join("")}</div>`;
 return`<header class="hd"><div><h1>${hi}</h1><p>Wednesday, December 16</p></div>${period}</header><div class="grid"><section class="bl w2 hot"><h3>Do these first</h3><div class="bd">${needList()}</div></section>${tonightBox()}${(ops?[nums,trend,funnel,health]:rest.slice(0,1)).map(block).join("")}</div>`;
}
const hubTiles=p=>p?`<div class="tiles">${menuFor(p).map(m=>`<button data-go="${m[0]}" style="--h:${HUE[p]}">${COUNT[m[0]]?`<em>${COUNT[m[0]]}</em>`:""}<b>${esc(m[1])}</b><span>${esc(PAGES[m[0]].sub)}</span></button>`).join("")}</div>`
 :`<div class="tiles home">${placesFor().filter(x=>x[0]!=="today").map(x=>`<button data-go="${menuFor(x[0]).length>1?"place-"+x[0]:menuFor(x[0])[0][0]}" style="--h:${HUE[x[0]]}">${ic(x[0])}<b>${x[1]}</b><span>${x[2]}</span></button>`).join("")}<button data-go="guides" style="--h:${HUE.help}">${ic("help")}<b>Knowledge base</b><span>How to do every job</span></button></div>`;

/* ---------- knowledge base ---------- */
const art=id=>KB.find(a=>a.id===id)||KB[0];
const kbRow=a=>`<button class="kr" data-kb="${a.id}"><b>${esc(a.t)}</b><small>${a.min} min, ${a.who.toLowerCase()}</small></button>`;
function guides(){return`<label class="find big">${ic("search")}<input type="search" id="kbq" placeholder="What do you need to do? For example: block a holiday" aria-label="Search the guides" data-kbq></label><div id="kbres" class="krs"></div>
 <div id="kball"><h3>New here? Read these in order</h3><div class="paths">${PATHS.map(p=>`<section><h4>${p[0]}</h4><ol>${p[1].map(i=>`<li><button class="lnk" data-kb="${i}">${esc(art(i).t)}</button></li>`).join("")}</ol></section>`).join("")}</div>
 ${KB_GROUPS.map(g=>{const a=KB.filter(x=>x.place===g[0]);return`<h3>${g[1]}</h3><div class="krs">${a.map(kbRow).join("")}</div>`}).join("")}</div>`}
function article(id,full){const a=art(id),i=KB.indexOf(a),n=KB[i+1];return`<article class="art"><h2>${esc(a.t)}</h2><p class="meta">${a.min} minutes. For: ${esc(a.who)}. ${a.added?"Added from your answer just now.":"Checked December 16, 2026."}</p><ol>${a.steps.map(s=>`<li><label><input type="checkbox"><span>${esc(s)}</span></label></li>`).join("")}</ol>${a.note?`<p class="tip"><b>Good to know.</b> ${esc(a.note)}</p>`:""}<div class="row">${allowed(a.page)?go(a.page,"Take me to the page","b p"):""}<button class="b" data-toast>This helped</button><button class="b" data-suggest="${a.id}">Suggest a change</button></div>${full&&n?`<p>Next: <button class="lnk" data-kb="${n.id}">${esc(n.t)}</button></p>`:""}</article>`}

/* ---------- how the Assistant learns ---------- */
const L={pending:[{t:"Correction",x:"When someone asks about Saturday classes, say we train one to one and offer a call.",w:"Chanveer pressed Not right, yesterday"},{t:"Style",x:"Keep first replies under 50 words and end with one question.",w:"Seen in 6 drafts you shortened"},{t:"Guide out of date",x:"Use the call list: the new outcome Asked to pause is missing from the steps.",w:"Found when the page changed"}],
 open:[{q:"How do I pause someone's membership for a month?",n:3},{q:"What do we say when a client asks for a refund?",n:2}],
 known:[{t:"Note",x:"Studio closed December 25 to January 1"},{t:"Note",x:"Winter Challenge starts January 5"},{t:"Style",x:"Signs off as Coach Chanveer, not CK Team"}]};
function learning(){return`<div class="grid">
 <section class="bl w3 how"><h3>Five ways it learns</h3><div class="bd"><ol class="ways">${[["You change a draft","It copies how you write.","ok|Works today"],["You say Remember","It keeps the fact and uses it in every chat.","ok|Works today"],["You press Not right","Your correction waits below for an OK.","gold|New"],["It cannot answer","The question is kept. Your answer becomes a guide.","gold|New"],["Every Monday","It reviews the week, suggests fixes and shows its own score.","gold|New"]].map(x=>`<li><b>${x[0]}</b><span>${x[1]}</span>${pill(x[2])}</li>`).join("")}</ol></div></section>
 <section class="bl w2"><h3>Waiting for your OK (${L.pending.length})</h3><div class="bd">${L.pending.map((p,i)=>`<div class="ap">${pill("gold|"+p.t)}<small>${esc(p.w)}</small><textarea rows="2" id="p${i}" aria-label="Change the words">${esc(p.x)}</textarea><div class="row"><button class="b p" data-ok="${i}">Approve</button><button class="b" data-no="${i}">Dismiss</button></div></div>`).join("")||"<p>Nothing is waiting.</p>"}</div></section>
 ${block({k:"line",t:"Drafts sent without changes, %",w:1,x:["Nov 10","Nov 17","Nov 24","Dec 1","Dec 8","Dec 15"],s:[["Sent as written",[42,48,55,61,66,71]]]})}
 <section class="bl w2"><h3>Questions without an answer (${L.open.length})</h3><div class="bd">${L.open.map((o,i)=>`<div class="ap"><b>${esc(o.q)}</b><small>Asked ${o.n} ${o.n===1?"time":"times"}</small><label>Write the steps, one on each line<textarea rows="3" id="o${i}"></textarea></label><div class="row"><button class="b p" data-teach="${i}">Make it a guide</button><button class="b" data-unask="${i}">Not needed</button></div></div>`).join("")||"<p>It could answer everything this week.</p>"}</div></section>
 <section class="bl w1"><h3>What it remembers</h3><div class="bd">${L.known.map((k,i)=>`<div class="kn"><div>${pill("mute|"+k.t)}<p>${esc(k.x)}</p></div><button class="b s" data-forget="${i}">Forget</button></div>`).join("")}</div></section></div>`}

/* ---------- the Assistant ---------- */
const hello=()=>S.role==="o"?{r:"a",x:"Three replies are written and waiting for you. Also open:",needs:1}:({r:"a",x:"Ask me how anything in Admin works. Sending messages stays with owners and admins."});
let chat=[hello()];
const STOP=new Set("a an the i we you to do does is are was of for in on at my me our it this that and or how what when where who can could should would with someone from be have has s say".split(" "));
const stem=w=>w.replace(/(ings?|ed|es|s)$/,"");
const words=s=>(s.toLowerCase().match(/[a-z0-9']+/g)||[]).filter(w=>!STOP.has(w)).map(stem).filter(w=>w.length>1);
function match(q){const w=[...new Set(words(q))];if(!w.length)return null;let best=null,bs=0;for(const a of KB){const t=new Set(words(a.t)),k=new Set(words(a.keys)),s=new Set(words(a.steps.join(" ")+" "+a.note));let n=0;for(const x of w)n+=t.has(x)?3:k.has(x)?2:s.has(x)?.6:0;if(n>bs){bs=n;best=a}}return bs>=3.5||bs/(w.length+1)>=1.25?best:null}
function answer(q){
 const l=q.toLowerCase().trim();
 if(/^remember\b/.test(l)){const x=q.trim().replace(/^remember\s*(that\s*)?/i,"");if(x)L.known.unshift({t:"Note",x});return{x:"Saved. I will use this in every chat from now on. You can remove it in Assistant learning.",go:["learning","Open Assistant learning"]}}
 if(/miss|needs? me|call first|most important|waiting|today\?/.test(l)&&!/how (do|can)/.test(l))return{x:"Here is what is waiting, most urgent first.",needs:1};
 const how=/\b(how (do|can|to|should)|where|can i|what if|what do (i|we))\b/.test(l),a=match(q);
 if(a&&(how||!/^(draft|write|message|email|push|tag|move|block|book|add|reply|post|send|give|summari)/.test(l))&&!ASKS.has(q))return{kb:a.id};
 if(/^(draft|write|message|email|push|tag|move|block|book|add|reply|send|give|summari)/.test(l))return S.role==="o"?{card:q}:{x:"Only owners and admins can send or change things with me. I can show you the steps instead.",kb:a&&a.id};
 if(ASKS.has(q))return{x:"The real Assistant reads your live numbers for this one. The mockup has no live data, so it can only answer how-to questions and show prepared cards."};
 const k=L.open.find(o=>o.q.toLowerCase()===l);if(k)k.n++;else L.open.unshift({q,n:1});
 return{x:"I don't have a guide for that yet, so I won't guess. I added your question to the list for the owners. Once one of them answers, I will know it too.",go:["learning","See the list"],un:1};
}
const ASKS=new Set(Object.values(PAGES).flatMap(p=>p.ask||[]));
const msg=(m,i)=>m.r==="u"?`<p class="m">${esc(m.x)}</p>`:`<div class="a">${m.x?`<p>${esc(m.x)}</p>`:""}${m.needs?`<ul>${needs().map(n=>`<li>${go(n[3],`${n[0]} ${n[1]}`)}</li>`).join("")}</ul>`:""}${m.kb?(a=>`<b>${esc(a.t)}</b><ol>${a.steps.map(s=>`<li>${esc(s)}</li>`).join("")}</ol><div class="row">${allowed(a.page)?go(a.page,"Take me there","b s"):""}<button class="b s" data-kb="${a.id}">Open the guide</button></div>`)(art(m.kb)):""}${m.card?`<div class="crd"><b>Ready for you to check</b><p>${esc(m.card)}</p><textarea rows="3" aria-label="Words to send" id="c${i}">${esc(m.card.toLowerCase().includes("winter challenge")?"Winter Challenge starts January 5. 30 days, one short session a day. Open the app to see Day 1.":"The words would be written here from your real data. You can change them before anything goes out.")}</textarea><div class="row"><button class="b p s" data-toast>Send</button><button class="b s" data-toast>Schedule</button></div></div>`:""}${m.go&&allowed(m.go[0])?`<div class="row">${go(m.go[0],m.go[1],"b s")}</div>`:""}${i&&!m.un&&!m.fb?`<div class="row fb"><button data-fb="y" data-i="${i}">Helpful</button><button data-fb="n" data-i="${i}">Not right</button></div>`:""}${m.fb==="n"?`<form data-fix="${i}"><label>What should I have said?<textarea rows="2" id="x${i}"></textarea></label><button class="b p s">Teach it</button></form>`:m.fb?`<small>${esc(m.fb==="y"?"Thanks, noted.":m.fb)}</small>`:""}</div>`;
const asst=()=>{const p=PAGES[S.page],asks=S.role==="o"?(p.ask||["What needs me today?","How do I block a holiday?","Remember we are closed December 25"]):["How do I answer a help request?","What should I do first today?","How do I find a member?"];
 return`<aside class="as" aria-label="Assistant"><header>${ic("spark")}<b>Assistant</b>${S.d===5&&!S.phone?"":`<button class="ib" data-as aria-label="Close the Assistant">${ic("close")}</button>`}</header><div class="log">${chat.map(msg).join("")}</div><div class="sug">${asks.map(a=>`<button data-ask="${esc(a)}">${esc(a)}</button>`).join("")}</div><form data-chat><label class="vh" for="q">Message the Assistant</label><input id="q" autocomplete="off" placeholder="Ask, or say what you need"><button class="b p">Send</button></form></aside>`};

/* ---------- page and shells ---------- */
const tabs=p=>{if(!p.tabs)return"";const t=TABS[p.tabs];return`<nav class="tabs" aria-label="Sections">${t.map(x=>`<button data-go="${x[0]}" ${x[0]===p.id?'aria-current="page"':""}>${esc(x[1])}${COUNT[x[0]]&&/learning/.test(x[0])?`<em>${x[0]==="learning"?L.pending.length+L.open.length:COUNT[x[0]]}</em>`:""}</button>`).join("")}</nav>`};
function body(){const p=PAGES[S.page];
 if(p.id==="today")return today();
 if(p.hub)return`<header class="hd"><div><h1>${p.t}</h1><p>${p.sub}</p></div></header>${hubTiles(p.place)}`;
 const hero=p.hero?`<div class="hero"><i>${p.hero[0].split(" ").map(x=>x[0]).join("")}</i><div><h1>${esc(p.hero[0])}</h1><p>${esc(p.hero[1])}</p><small>${p.hero[2]}, ${p.hero[3]}</small></div><div class="row"><button class="b" data-toast>Call</button><button class="b" data-toast>WhatsApp</button><button class="b" data-toast>Email</button></div></div>`:"";
 const acts=(p.act||[]).map(a=>`<button class="b ${a[2]?"p":""}" ${a[1]?`data-go="${a[1]}"`:"data-toast"}>${esc(a[0])}</button>`).join("");
 const how=p.how?`<button class="b how1" data-how="${p.how}">${ic("help")}How this works</button>`:"";
 return`${p.back&&S.d!==4?`<button class="lnk bk0" data-go="${p.back[0]}">${ic("back")}${p.back[1]}</button>`:""}${hero||""}<header class="hd ${hero?"mini":""}"><div>${hero?`<p>${esc(p.sub)}</p>`:p.id==="guide"?"":`<h1>${esc(p.t)}</h1>${p.sub?`<p>${esc(p.sub)}</p>`:""}`}</div><div class="row">${acts}${how}</div></header>${tabs(p)}<div class="grid">${p.blocks.map(block).join("")}</div>`}
const subOn=(id,up)=>id===up;
const sBtn=c=>`<button class="sch ${c||""}" data-search>${ic("search")}<span>Search</span><kbd>⌘K</kbd></button>`;
const cnt=id=>COUNT[id]?`<em>${COUNT[id]}</em>`:"";
const logo=`<b class="logo"><i>CK</i>Chardikala</b>`;
const bottom=()=>{const a=placesFor().filter(p=>["today","people","messages","content"].includes(p[0])).slice(0,4),pl=PAGES[S.page].place;return`<nav class="bot" aria-label="Phone menu">${a.map(p=>`<button data-go="${S.d===4&&p[0]!=="today"?"place-"+p[0]:menuFor(p[0])[0][0]}" ${pl===p[0]?'aria-current="page"':""}>${ic(p[0])}${p[1]}</button>`).join("")}<button data-sheet>${ic("menu")}More</button></nav>`};
const SHELL={
 1:(b,p)=>`<nav class="side" aria-label="Admin">${logo}${sBtn()}<div class="ml">${placesFor().map(x=>{const m=menuFor(x[0]),on=x[0]===p.place,t=m.reduce((n,i)=>n+(COUNT[i[0]]||0),0);return`<button class="pl" data-go="${m[0][0]}" ${on?'aria-current="true"':""}>${ic(x[0])}<span>${x[1]}</span>${!on&&t?`<em>${t}</em>`:""}</button>${on&&m.length>1?`<div class="sub">${m.map(i=>`<button data-go="${i[0]}" ${subOn(i[0],p.up)?'aria-current="page"':""}>${i[1]}${cnt(i[0])}</button>`).join("")}</div>`:""}`}).join("")}</div><button class="pl kb" data-go="guides" ${p.place==="help"?'aria-current="true"':""}>${ic("help")}<span>Knowledge base</span></button></nav><main>${b}</main>`,
 2:(b,p)=>`<div class="top"><div class="t1">${logo}<nav aria-label="Places">${placesFor().map(x=>`<button data-go="${menuFor(x[0])[0][0]}" ${x[0]===p.place?'aria-current="true"':""}>${x[1]}</button>`).join("")}</nav>${sBtn()}<button class="kbb" data-go="guides" ${p.place==="help"?'aria-current="true"':""}>${ic("help")}<span>Knowledge base</span></button></div>${(MENU[p.place]||[]).length>1?`<nav class="t2" aria-label="Pages">${menuFor(p.place).map(i=>`<button data-go="${i[0]}" ${subOn(i[0],p.up)?'aria-current="page"':""}>${i[1]}${cnt(i[0])}</button>`).join("")}</nav>`:""}</div><main>${b}</main>`,
 3:(b,p)=>{const m=menuFor(p.place);return`<nav class="rail" aria-label="Admin"><b class="logo"><i>CK</i></b>${placesFor().map(x=>`<button data-go="${menuFor(x[0])[0][0]}" ${x[0]===p.place?'aria-current="true"':""}>${ic(x[0])}${x[1]}</button>`).join("")}<button class="kb" data-go="guides" ${p.place==="help"?'aria-current="true"':""}>${ic("help")}Guides</button></nav><div class="col">${sBtn()}${m.length>1?`<div class="sub">${m.map(i=>`<button data-go="${i[0]}" ${subOn(i[0],p.up)?'aria-current="page"':""}>${i[1]}${cnt(i[0])}</button>`).join("")}</div>`:""}<h3>Waiting now</h3><div class="wait">${[["Harleen Sandhu","Help request, sent 3 times","support","bad|Oldest"],["Meera Gill","New enquiry, 2 hours","leads","gold|Reply ready"],["Manpreet Uppal","Consultation, 6:00 PM","calendar","info|Today"],["Navi Brar","Card declined","payments","warn|Dec 17"],["Jasleen Virk","11 days quiet","calls","mute|Call"],["Ritu Sharma","Help request","support","info|New"]].filter(w=>allowed(w[2])).map(w=>`<button data-go="${w[2]}"><b>${w[0]}</b><small>${w[1]}</small>${pill(w[3])}</button>`).join("")}</div></div><main>${b}</main>`},
 4:(b,p)=>{const hub=p.place!=="today"&&p.place!=="help"&&!p.hub&&menuFor(p.place).length>1,back=p.id==="today"?null:p.back||(hub?["place-"+p.place,PLACES.find(x=>x[0]===p.place)[1]]:["today","Home"]);return`<div class="hb" style="--h:${HUE[p.place]}">${back?`<button class="bk" data-go="${back[0]}">${ic("back")}${back[1]}</button>`:logo}${sBtn()}<button class="kbb" data-go="guides">${ic("help")}<span>Knowledge base</span></button></div><main style="--h:${HUE[p.place]}">${b}</main>`},
 5:(b,p)=>{const m=menuFor(p.place);return`${asst()}<div class="work"><div class="bar5"><nav aria-label="Places">${placesFor().map(x=>`<button data-go="${menuFor(x[0])[0][0]}" ${x[0]===p.place?'aria-current="true"':""}>${ic(x[0])}<span>${x[1]}</span></button>`).join("")}<button data-go="guides" ${p.place==="help"?'aria-current="true"':""}>${ic("help")}<span>Guides</span></button></nav>${sBtn()}</div><main>${m.length>1?`<nav class="t2" aria-label="Pages">${m.map(i=>`<button data-go="${i[0]}" ${subOn(i[0],p.up)?'aria-current="page"':""}>${i[1]}${cnt(i[0])}</button>`).join("")}</nav>`:""}${b}</main></div>`}};
const mob=p=>{const m=menuFor(p.place);return(S.d===1||S.d===3)&&m.length>1?`<nav class="t2 mob" aria-label="Pages">${m.map(i=>`<button data-go="${i[0]}" ${i[0]===p.up?'aria-current="page"':""}>${i[1]}${cnt(i[0])}</button>`).join("")}</nav>`:""};
const mock=()=>{const p=PAGES[S.page];return SHELL[S.d](mob(p)+body(),p)+bottom()+(S.d===5?`<button class="fab on5" data-as>${ic("spark")}<span>Assistant</span></button>`:`<button class="fab" data-as>${ic("spark")}<span>Assistant</span></button>`)+(S.asst&&(S.d!==5||S.small)?`<div class="dr">${asst()}</div>`:"")+(S.guide?`<div class="dr gd" role="dialog" aria-label="How this works"><button class="ib" data-closeg aria-label="Close the guide">${ic("close")}</button>${article(S.guide)}</div>`:"")+`<div class="toast" role="status"></div>`};

/* ---------- drawing ---------- */
function draw(svg){const d=JSON.parse(svg.dataset.line),W=svg.clientWidth||500,H=svg.clientHeight||200,l=34,r=14,t=12,b=26,all=d.s.flatMap(s=>s[1]),mn=d.min,step=Math.max(1,[1,2,5,10,20,25,50,100,200,250,500].find(x=>(Math.max(...all)-mn)/x<=4)||1000),mx=mn+Math.ceil((Math.max(...all)-mn)/step)*step,X=i=>l+(W-l-r)*i/(d.x.length-1),Y=v=>t+(H-t-b)*(1-(v-mn)/(mx-mn));let h="";
 for(let v=mn;v<=mx;v+=step)h+=`<line x1="${l}" x2="${W-r}" y1="${Y(v)}" y2="${Y(v)}" class="gl"/><text x="${l-8}" y="${Y(v)+4}" text-anchor="end">${v}</text>`;
 const k=Math.ceil(d.x.length/(W/64));d.x.forEach((x,i)=>{if(i%k===0)h+=`<text x="${X(i)}" y="${H-6}" text-anchor="${i===0?"start":i===d.x.length-1?"end":"middle"}">${esc(x)}</text>`});
 d.s.forEach((s,j)=>{h+=`<path class="p${j}" d="M${s[1].map((v,i)=>X(i)+" "+Y(v)).join("L")}"/>`+s[1].map((v,i)=>`<circle class="p${j}" cx="${X(i)}" cy="${Y(v)}" r="3.5"><title>${esc(s[0])}, ${esc(d.x[i])}: ${v}</title></circle>`).join("")});
 svg.setAttribute("viewBox",`0 0 ${W} ${H}`);svg.innerHTML=h}
const stage=$("#stage"),cmp=$("#compare");
const groupsOf=()=>[...PLACES.map(p=>[p[0],p[1]]),["help","Knowledge base"]];
const label=p=>{const t=p.tabs&&TABS[p.tabs].find(x=>x[0]===p.id),m=(MENU[p.place]||[]).find(x=>x[0]===p.id);if(p.hero)return"Member: "+t[1];if(p.id==="lead")return"Lead record";if(p.id==="coach-chat")return"One chat";if(p.id==="email-series")return"One series";if(p.id==="email-result")return"Campaign results";if(t){const base={training:"Training: ",email:"Email: ",calendar:"Calendar: ",coach:"Ask Coach: ",whatsapp:"WhatsApp: ",leads:"Leads: ",assistant:"Assistant: "}[p.tabs];return base+t[1].replace("Assistant learning","learning")}return m?m[1]:p.t};
const ORDER=groupsOf().flatMap(g=>Object.values(PAGES).filter(p=>p.place===g[0]&&!p.hub).map(p=>p.id));
function chrome(){
 $("#ds").innerHTML=DESIGNS.map((d,i)=>`<button data-d="${i+1}" aria-pressed="${!S.compare&&S.d===i+1}"><b>${i+1}</b><span>${d[0]}</span></button>`).join("");
 $("#cmpb").setAttribute("aria-pressed",S.compare);
 $("#jump").innerHTML=groupsOf().map(g=>`<optgroup label="${g[1]}">${ORDER.filter(i=>PAGES[i].place===g[0]).map(i=>`<option value="${i}" ${i===S.page?"selected":""}>${esc(label(PAGES[i]))}</option>`).join("")}</optgroup>`).join("");
 $("#role").value=S.role;$("#phone").setAttribute("aria-pressed",S.phone);$("#n").textContent=`${Math.max(0,ORDER.indexOf(S.page))+1} of ${ORDER.length}`}
function render(keep){
 if(!PAGES[S.page])S.page="today";if(PAGES[S.page].hub&&S.d!==4&&!S.compare)S.page=menuFor(PAGES[S.page].place)[0][0];if(!allowed(S.page))S.page="today";
 uid=0;chrome();stage.hidden=S.compare;cmp.hidden=!S.compare;
 if(S.compare){const d0=S.d;$("#cg").innerHTML=DESIGNS.map((d,i)=>{S.d=i+1;const h=PAGES[S.page].hub&&S.d!==4?"today":S.page,o=S.page;S.page=h;const m=mock();S.page=o;return`<article><div class="shot"><div class="mock d${i+1}" inert>${m.replace(/ id="[^"]*"| for="[^"]*"/g,"")}</div><button class="over" data-d="${i+1}" aria-label="Open design ${i+1}, ${d[0]}"></button></div><h2>${i+1}. ${d[0]}</h2><p>${d[1]}</p><p class="best">${d[2]}</p><button class="b p" data-d="${i+1}">Open design ${i+1}</button></article>`}).join("")+`<aside class="pick"><h2>My pick: design 1</h2><p>It keeps the navy and gold look you chose, shows every page under its place, and your team has the least to relearn.</p><h3>The same in all five</h3><ul><li>Work that is waiting comes before charts.</li><li>How this works, on each page, opens the right guide.</li><li>Each person sees only the pages for their role.</li><li>The Assistant learns from corrections, and you approve what it learns.</li></ul></aside>`;S.d=d0;scale();$$("#cg svg.line").forEach(draw);return}
 const old=$("main",stage),top=keep&&old?old.scrollTop:0;
 stage.innerHTML=`<div class="mock d${S.d} ${S.phone?"phone":""}">${mock()}</div>`;
 const el=$(".mock",stage),sm=el.clientWidth<760;if(sm!==!!S.small){S.small=sm;return render(keep)}
 $("main",stage).scrollTop=top;$$("svg.line",stage).forEach(draw);const lg=$(".log",stage);if(lg)lg.scrollTop=lg.scrollHeight;
 const h="#d"+S.d+"-"+S.page;if(location.hash!==h)history.replaceState(null,"",h)}
const scale=()=>$$(".shot").forEach(s=>{const k=s.clientWidth/1280;s.firstElementChild.style.transform=`scale(${k})`;s.style.height=800*k+"px"});
let tt;const toast=x=>{const t=$(".toast",stage);if(!t)return;t.textContent=x;t.classList.add("on");clearTimeout(tt);tt=setTimeout(()=>t.classList.remove("on"),3200)};
const nav=id=>{S.page=id;S.guide=null;S.asst=S.asst&&!S.small;S.sheet=0;render()};
const say=q=>{q=q.trim();if(!q)return;chat.push({r:"u",x:q});chat.push({r:"a",...answer(q)});if(S.d!==5||S.small)S.asst=true;render(1);const i=$("#q",stage);if(i&&!S.small)i.focus()};
/* search */
const sd=$("#sd"),sq=$("#sq"),sr=$("#sr");
const search=()=>{const q=sq.value.trim().toLowerCase(),hit=s=>s.toLowerCase().includes(q);const pg=ORDER.filter(i=>allowed(i)&&i!=="guide"&&(!q||hit(label(PAGES[i])+" "+PAGES[i].sub))).slice(0,q?6:5),kb=KB.filter(a=>q?hit(a.t+" "+a.keys):["first-day","daily-routine"].includes(a.id)).slice(0,5),pe=q?PEOPLE.filter(hit).slice(0,4):[];
 sr.innerHTML=(pe.length?`<h3>People</h3>${pe.map(p=>`<button data-go="${PEOPLE.indexOf(p)>6?"lead":"member"}">${p}</button>`).join("")}`:"")+(pg.length?`<h3>Pages</h3>${pg.map(i=>`<button data-go="${i}">${esc(label(PAGES[i]))}</button>`).join("")}`:"")+(kb.length?`<h3>Guides</h3>${kb.map(a=>`<button data-kb="${a.id}">${esc(a.t)}</button>`).join("")}`:"")+(q?`<button data-ask="${esc(sq.value)}">Ask the Assistant: ${esc(sq.value)}</button>`:"")};
const openSearch=()=>{if(S.compare)return;sq.value="";search();sd.showModal();sq.focus()};
sq.addEventListener("input",search);

document.addEventListener("click",e=>{const b=e.target.closest("button");if(e.target===sd)return sd.close();if(!b)return;const d=b.dataset;
 if(d.d){S.d=+d.d;S.compare=false;S.asst=false;S.guide=null;return render()}
 if(b.id==="cmpb"){S.compare=true;return render()}
 if(b.id==="phone"){S.phone=!S.phone;S.compare=false;return render()}
 if(b.id==="prev"||b.id==="next"){const i=Math.max(0,ORDER.indexOf(S.page)),n=ORDER.length;let j=i;do j=(j+(b.id==="next"?1:n-1))%n;while(!allowed(ORDER[j]));return nav(ORDER[j])}
 if(d.go){if(sd.open)sd.close();$("#sheet").open&&$("#sheet").close();return nav(d.go)}
 if(d.kb){S.kb=d.kb;if(sd.open)sd.close();return nav("guide")}
 if("search"in d)return openSearch();
 if("sheet"in d){const p=placesFor();$("#shb").innerHTML=p.map(x=>`<h3>${x[1]}</h3>${menuFor(x[0]).map(m=>`<button data-go="${m[0]}">${m[1]}</button>`).join("")}`).join("")+`<h3>Help</h3><button data-go="guides">Knowledge base</button>`;return $("#sheet").showModal()}
 if("close"in d)return b.closest("dialog").close();
 if("as"in d){S.asst=!S.asst;S.guide=null;render(1);const i=$("#q",stage);if(S.asst&&i)i.focus();return}
 if(d.how){S.guide=d.how;S.asst=false;return render(1)}
 if("closeg"in d){S.guide=null;return render(1)}
 if(d.ask){if(sd.open)sd.close();return say(d.ask)}
 if(d.fb){const m=chat[+d.i];m.fb=d.fb;render(1);const x=$("#x"+d.i,stage);if(x)x.focus();return}
 if(d.ok!=null&&"ok"in d){const i=+d.ok,x=$("#p"+i,stage).value.trim();L.known.unshift({t:L.pending[i].t,x});L.pending.splice(i,1);render(1);return toast("Approved. The Assistant uses it from now on.")}
 if("no"in d){L.pending.splice(+d.no,1);render(1);return toast("Dismissed. It will not be used.")}
 if("forget"in d){L.known.splice(+d.forget,1);render(1);return toast("Forgotten.")}
 if("unask"in d){L.open.splice(+d.unask,1);render(1);return toast("Removed from the list.")}
 if("teach"in d){const i=+d.teach,v=$("#o"+i,stage).value.split("\n").map(x=>x.trim()).filter(Boolean);if(!v.length){$("#o"+i,stage).focus();return toast("Write at least one step first.")}const q=L.open[i].q;KB.push({id:"new-"+KB.length,place:"assistant",t:q.charAt(0).toUpperCase()+q.slice(1),who:"Everyone",min:1,page:"learning",keys:q,steps:v,note:"",added:1});L.open.splice(i,1);render(1);return toast("Guide added. Ask the Assistant that question again.")}
 if(d.suggest){L.pending.unshift({t:"Guide change",x:art(d.suggest).t+": ",w:"You, just now"});S.guide=null;nav("learning");return toast("Write the change in the first box, then approve it.")}
 if(b.getAttribute("role")==="switch"){const on=b.getAttribute("aria-checked")!=="true";b.setAttribute("aria-checked",on);return toast(`${b.getAttribute("aria-label")} is ${on?"on":"off"} in this mockup.`)}
 if(d.peek!=null&&"peek"in d){const s=b.closest(".split"),p=$(".peek",s);$$("[data-peek]",s).forEach(x=>x.setAttribute("aria-pressed",x===b));p.innerHTML=peek(JSON.parse(p.dataset.cols),JSON.parse(p.dataset.rows)[+d.peek],p.dataset.open);return}
 if("group"in d){$$("button",b.parentNode).forEach(x=>x.setAttribute("aria-pressed",x===b));if(d.group){const rx=new RegExp(d.group);$$("[data-row]",b.closest(".grid")).forEach(r=>r.hidden=!rx.test(r.textContent))}return}
 if("seg"in d){$$("button",b.parentNode).forEach(x=>x.setAttribute("aria-pressed",x===b));return toast("The numbers would change to "+b.textContent.toLowerCase()+". The mockup keeps the 7-day ones.")}
 if("slot"in d){const on=b.getAttribute("aria-pressed")!=="true";b.setAttribute("aria-pressed",on);$("small",b).textContent=on?"Blocked":"Open";return}
 if("slots"in d){const k=+d.slots;$$("[data-slot]",stage).forEach(x=>{const i=+x.dataset.slot,h=k===0||k===1&&i<8||k===2&&i>=8&&i<18||k===3&&i>=18;if(h||k===9){x.setAttribute("aria-pressed",k!==9);$("small",x).textContent=k!==9?"Blocked":"Open"}});return}
 if("drop"in d){const a=b.closest("article,.ap");a.remove();return toast(d.drop)}
 if("solve"in d){b.closest("article").classList.add("done");return toast("Marked solved in this mockup. Nothing was sent.")}
 if("write"in d){b.closest("article").querySelector("textarea").value="Hi Ritu, try a supported squat to a bench, or a low step-up, instead of lunges. Stop if the pain is sharp. Want me to change your plan this week?";return b.remove()}
 if("called"in d){b.closest(".rec").classList.add("done");return toast(d.called+". Saved in this mockup; the person would leave the list for 7 days.")}
 if("pick"in d)return toast("Opens that lesson on the right.");
 if("toast"in d)return toast("Sample only. Nothing was sent or changed.")});
document.addEventListener("submit",e=>{e.preventDefault();const f=e.target;if("chat"in f.dataset)say($("input",f).value);else if(f.dataset.fix){const i=+f.dataset.fix,x=$("textarea",f).value.trim();if(!x)return;L.pending.unshift({t:"Correction",x,w:"You pressed Not right, just now"});chat[i].fb="Thank you. It is waiting for an OK in Assistant learning.";render(1)}});
document.addEventListener("input",e=>{const t=e.target;if("filter"in t.dataset){const q=t.value.toLowerCase();$$("[data-row]",t.closest(".bd")).forEach(r=>r.hidden=!r.textContent.toLowerCase().includes(q))}
 if("kbq"in t.dataset){const q=t.value.trim().toLowerCase(),r=$("#kbres",stage);$("#kball",stage).hidden=!!q;if(!q){r.innerHTML="";return}const a=KB.filter(x=>(x.t+" "+x.keys+" "+x.steps.join(" ")).toLowerCase().includes(q)),m=match(q);if(m&&!a.includes(m))a.unshift(m);r.innerHTML=a.map(kbRow).join("")||`<p>No guide for that yet. <button class="lnk" data-ask="${esc(t.value)}">Ask the Assistant</button>, and it goes on the list for the owners.</p>`}});
document.addEventListener("change",e=>{const t=e.target;if(t.id==="jump"){const c=S.compare;S.page=t.value;S.guide=null;S.compare=c;return render()}if(t.id==="role"){S.role=t.value;chat=[hello()];try{localStorage.setItem("ck-admin-mock",JSON.stringify({role:S.role}))}catch(x){}return render()}
 if("tickall"in t.dataset)$$("[data-tick]",t.closest("table")).forEach(x=>x.checked=t.checked);if("tick"in t.dataset||"tickall"in t.dataset){const bd=t.closest(".bd"),n=$$("[data-tick]:checked",bd).length,b=$(".bulk",bd);b.hidden=!n;$("b",b).textContent=n+" chosen"}});
document.addEventListener("keydown",e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"){e.preventDefault();openSearch()}if(e.key==="Escape"&&!sd.open&&(S.guide||S.asst)){S.guide=null;S.asst=false;render(1)}});
let drag;stage.addEventListener("dragstart",e=>{drag=e.target.closest("article")});stage.addEventListener("dragover",e=>{if(drag&&e.target.closest("[data-col]"))e.preventDefault()});stage.addEventListener("drop",e=>{const c=e.target.closest("[data-col]");if(!c||!drag)return;e.preventDefault();$(".none",c)?.remove();c.append(drag);$$("[data-col]",stage).forEach(s=>$("h4 span",s).textContent=$$("article",s).length);drag=null});
const route=()=>{const m=location.hash.match(/^#d([1-5])-([a-z0-9-]+)$/);if(m&&PAGES[m[2]]){S.d=+m[1];S.page=m[2];S.compare=false}};
addEventListener("hashchange",()=>{route();render()});
let rw;addEventListener("resize",()=>{clearTimeout(rw);rw=setTimeout(()=>{if(S.compare){scale();return}const el=$(".mock",stage);if(el&&(el.clientWidth<760)!==!!S.small)render(1);else $$("svg.line",stage).forEach(draw)},120)});
$("#np").textContent=ORDER.length;$("#ng").textContent=KB.length;
window.__ck={S,render,ORDER,KB,answer,L};
route();render();
}
