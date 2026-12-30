{
const VER=(document.currentScript?.src.match(/app\.js(\?v=[0-9a-f]{8})$/)||[])[1]||'';   // GitHub용은 app.js?v=…의 값을 자료 주소에도 붙여 예전 파일이 섞이지 않게 한다
const $=i=>document.getElementById(i),cv=$('c'),g=cv.getContext('2d');
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt()+';');
const calm=matchMedia('(prefers-reduced-motion:reduce)');
const num=n=>Number(n).toLocaleString('ko-KR');
// 적은 수도 0%로 보이지 않게 소수점을 늘리고, 다 채우기 전에는 100%가 되지 않게 내림한다
const pct=(a,b)=>{if(!a||!b)return'0%';if(a>=b)return'100%';const p=a/b*100,k=p<.1?100:10;return Math.max(.01,Math.floor(p*k+1e-9)/k)+'%'};
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const nice=d=>/^\d{4}-\d\d-\d\d$/.test(d||'')?d.split('-').map(Number).join('. ')+'.':'날짜 없음';
const cho=s=>[...s].map(c=>{const k=c.charCodeAt()-44032;return k>=0&&k<11172?'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'[k/588|0]:c}).join('');

/* ---------- 기록 저장: 산 하나가 문서 하나 { n:이름, d:날짜, m:메모, t:기록한 시각 } ---------- */
const KEY='hiking-map';
let crs=null,cap=45,rec={},col=null,pend={},chain={};
const local=()=>{try{return JSON.parse(localStorage.getItem(KEY))||{}}catch{return {}}};
const keep=()=>{try{localStorage.setItem(KEY,JSON.stringify(rec));return true}catch{return false}};
let mode='wait';                       // wait: 저장소 확인 중, db: 내 계정, local: 이 기기
function send(id){
  const v=rec[id]?{...rec[id]}:null;pend[id]=v;
  chain[id]=(chain[id]||Promise.resolve()).then(()=>v?col.doc(id).set(v):col.doc(id).delete())
    .then(()=>{if(pend[id]===v||JSON.stringify(pend[id])===JSON.stringify(v))delete pend[id]})
    .catch(()=>toast('저장하지 못했어요. 인터넷 연결을 확인해 주세요.','다시 저장',()=>send(id)));
}
function save(id,v){
  if(v)rec[id]=v;else delete rec[id];
  if(mode==='db')send(id);else if(mode==='wait')pend[id]=v||null;else if(!keep())toast('이 브라우저에서는 기록을 저장할 수 없어요.');
  changed();
}
async function store(){
  const c=window.claude;let db=null,uid=null;
  try{if(c?.use){const[d,u]=await Promise.all([c.use('db'),c.use('user')]);uid=u&&await u.id();if(uid)db=d}}catch{}
  if(!db){rec={...local(),...rec};for(const k in pend)if(!pend[k])delete rec[k];mode='local';if(Object.keys(pend).length)keep();pend={};setTimeout(()=>ready=true);if(c?.use)toast('기록이 이 기기에만 저장돼요.');changed();return}
  col=db.collection('data/users/'+uid);mode='db';
  for(const id in pend)send(id);
  col.onSnapshot(s=>{
    const r={};s.docs.forEach(d=>{if(d.id!=='trip')r[d.id]={...d.data()}});  // trip: 잠시 있던 종주 목록 문서
    for(const id in pend)if(pend[id])r[id]=pend[id];else delete r[id];
    rec=r;changed();ready=true;
  },()=>toast('기록을 불러오지 못했어요. 새로고침해 주세요.'));
}

/* ---------- 지도 ---------- */
const U=.5;                            // 데이터 1 = 반 격자(약 61m)
let M=[],by={},land,borders,shade,W=0,H=0,dpr=1,v={x:0,y:0,k:1},fit=1,sel=null,tab='전국',tabs=[],seg=0,lim=80,anim={},paths={},C={},raf=0;
const path=r=>{const p=new Path2D();let x=r[0],y=r[1];p.moveTo(x,y);for(let i=2;i<r.length;i+=2)p.lineTo(x+=r[i],y+=r[i+1]);p.closePath();return p};
const box=r=>{let x=r[0],y=r[1],a=x,b=y,c=x,d=y;for(let i=2;i<r.length;i+=2){x+=r[i];y+=r[i+1];if(x<a)a=x;if(x>c)c=x;if(y<b)b=y;if(y>d)d=y}return[a,b,c,d]};
function colors(){const t=document.createElement('i');document.body.append(t);for(const k of['sea','land','hill','edge','c0','c1','c2','c3','c4','c5','r0','r1','r2','r3','r4','ink','bg','btn']){t.style.color='var(--'+k+')';C[k]=getComputedStyle(t).color}t.remove()}
function group(){
  const a=new Path2D(),b={},now=performance.now();
  for(const m of M){if(rec[m.id]){if(!(now-anim[m.id]<800))(b[m.co]??=new Path2D()).addPath(m.p)}else a.addPath(m.p)}
  for(const id in anim)if(now-anim[id]<800&&by[id])a.addPath(by[id].p);
  paths={a,b};
}
const wide=()=>tab==='전국'&&v.k/fit<1.8;
const mk1=([id,name,h,reg,top,c,r,sd,f,co])=>({co:'c'+(co||0),id,name,h,reg,top,c,b:box(r),p:path(r),ch:cho(name),sd,f});
// 자료 정리로 목록에서 빠진 산이라도 이미 기록한 산이면 지도에 남긴다
let old=null;
function rescue(){
  if(old||!M.length||!Object.keys(rec).some(i=>!by[i]))return;
  old=fetch('old.json'+VER).then(r=>r.json()).then(a=>{const n=a.filter(r=>rec[r[0]]&&!by[r[0]]).map(mk1);if(!n.length)return;n.forEach(m=>{m.gone=1;by[m.id]=m});M=M.concat(n);changed()}).catch(()=>{old=null});
}
const ask=()=>{if(!raf)raf=requestAnimationFrame(draw)};
function draw(){
  raf=0;if(!land)return;steps();
  g.setTransform(dpr,0,0,dpr,0,0);g.fillStyle=C.sea;g.fillRect(0,0,W,H);
  const world=()=>g.setTransform(dpr*v.k,0,0,dpr*v.k,dpr*v.x,dpr*v.y),px=1/v.k;
  world();g.lineJoin='round';
  g.fillStyle=C.land;g.fill(land);
  g.fillStyle=C.hill;g.fill(paths.a);
  for(const k in paths.b){g.fillStyle=C[k];g.fill(paths.b[k])}
  const now=performance.now();let more=false;
  for(const id in anim){
    const q=(now-anim[id])/800,m=by[id];
    if(q>=1||!rec[id]){delete anim[id];group();more=true;if(rec[id]){g.fillStyle=C[m.co];g.fill(m.p)}continue}
    more=true;g.fillStyle=C[m.co];const r=Math.hypot(m.b[2]-m.b[0],m.b[3]-m.b[1])*(1-(1-q)**3);
    g.save();g.clip(m.p);g.beginPath();g.arc(m.c[0],m.c[1],r,0,7);g.fill();g.restore();
  }
  const z=v.k/fit;
  if(shade&&z>2.5){g.globalAlpha=Math.min(.42,(z-2.5)*.2);g.drawImage(shade,0,0,9300,9400);g.globalAlpha=1}
  g.strokeStyle=C.land;g.lineWidth=Math.min(1.4,.35+v.k/fit*.12)*px;if(v.k/fit>2)g.stroke(paths.a);if(z<=4)g.lineWidth=2.5*px;for(const k in paths.b){if(z<=4)g.strokeStyle=C[k];g.stroke(paths.b[k])}
  g.strokeStyle=C.edge;g.lineWidth=1.2*px;g.stroke(borders);
  if(tab!=='전국'){g.globalAlpha=.62;g.fillStyle=C.sea;for(const t of tabs)if(t.p&&t.n!==tab)g.fill(t.p,'evenodd');g.globalAlpha=1;
    for(const m of M)if(m.sd.length>1&&mine(m)&&!anim[m.id]){g.fillStyle=rec[m.id]?C[m.co]:C.hill;g.fill(m.p)}}
  const s=by[sel];
  if(s){g.strokeStyle=C.ink;g.lineWidth=2.2*px;g.stroke(s.p)}
  if(crs?.c?.length&&s){
    g.globalAlpha=.55;g.fillStyle=C.bg;g.fillRect(-v.x/v.k,-v.y/v.k,W/v.k,H/v.k);g.globalAlpha=1;g.lineCap='round';
    const L=crs.c.map((c,i)=>i).sort((a,b)=>(a===crs.on)-(b===crs.on));
    for(const i of L){const c=crs.c[i],on=i===crs.on;g.strokeStyle=C.bg;g.lineWidth=(on?9:5)*px;g.stroke(c.p);g.strokeStyle=C['r'+i];g.lineWidth=(on?5.5:2.5)*px;g.stroke(c.p)}
    g.setTransform(dpr,0,0,dpr,0,0);
    const dot=(q,r,f)=>{g.beginPath();g.arc(q[0]*v.k+v.x,q[1]*v.k+v.y,r,0,7);g.fillStyle=C.bg;g.fill();g.beginPath();g.arc(q[0]*v.k+v.x,q[1]*v.k+v.y,r-2.5,0,7);g.fillStyle=f;g.fill()};
    for(const i of L)dot(crs.c[i].q[0],i===crs.on?9:7,C['r'+i]);
    const c=crs.c[crs.on],a=c.q[0],z=c.q.at(-1);dot(z,9,C.ink);
    tag(c.n,a,a[1]>=z[1]?22:-22);tag(s.name,z,a[1]>=z[1]?-22:22);
  }else labels(s);
  if(more)ask();
}
const mine=m=>tab==='전국'||m.sd.includes(tab);
function tag(t,q,dy){g.textAlign='center';g.textBaseline='middle';g.font='700 15px "IBM Plex Sans KR","Malgun Gothic",sans-serif';const w=g.measureText(t).width/2+6,x=Math.max(w,Math.min(W-w,q[0]*v.k+v.x)),y=q[1]*v.k+v.y+dy;g.lineWidth=5;g.strokeStyle=C.bg;g.strokeText(t,x,y);g.fillStyle=C.ink;g.fillText(t,x,y)}
function labels(s){
  g.setTransform(dpr,0,0,dpr,0,0);g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';
  const used=[],z=v.k/fit;
  const put=(m,force)=>{
    const r=m.f[2]*v.k*.8,near=r>=9,x=(near?m.f[0]:m.c[0])*v.k+v.x,y=near?m.f[1]*v.k+v.y:m.b[3]*v.k+v.y+10;if(x<-40||y<-20||x>W+40||y>H+20)return;
    const on=!!rec[m.id],f=force?16:14,w=m.name.length*f*.95+6,b=[x-w/2,y-f*.7,x+w/2,y+f*.7];
    if(!force&&used.some(u=>b[0]<u[2]&&b[2]>u[0]&&b[1]<u[3]&&b[3]>u[1]))return;
    used.push(b);g.font=(on||force?'700 ':'500 ')+f+'px "IBM Plex Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif';
    g.lineWidth=4;g.strokeStyle=C.bg;g.strokeText(m.name,x,y);g.fillStyle=C.ink;g.fillText(m.name,x,y);
  };
  if(tab==='전국'&&z<1.8&&!s){
    for(const t of tabs)if(t.b){const x=t.l[0]*v.k+v.x,n=t.e.firstChild.data,y=t.l[1]*v.k+v.y-(n==='제주'?18:0);
      g.font='700 16px "IBM Plex Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif';g.lineWidth=5;g.strokeStyle=C.bg;g.strokeText(n,x,y);g.fillStyle=C.ink;g.fillText(n,x,y);if(t.d){const p=`(${pct(t.d,t.c)})`;g.font='700 13px "IBM Plex Sans KR","Malgun Gothic",sans-serif';g.strokeText(p,x,y+16);g.fillStyle=C.btn;g.fillText(p,x,y+16)}}
    return;
  }
  if(s)put(s,true);
  for(const m of M)if(rec[m.id]&&m!==s)put(m);
  if(z>1.8)for(const m of M)if(m.top&&!rec[m.id]&&m!==s&&mine(m))put(m);
  if(z>3)for(const m of M)if(!m.top&&!rec[m.id]&&m!==s&&mine(m)&&(m.b[2]-m.b[0])*v.k>30)put(m);
}
function clamp(){
  v.k=Math.min(fit*cap,Math.max(fit*.8,v.k));
  v.x=Math.min(W*.6-600*v.k,Math.max(W*.4-8700*v.k,v.x));v.y=Math.min(H*.6-300*v.k,Math.max(H*.4-9300*v.k,v.y));
}
// 처음 화면: 본토와 제주가 모두 들어오게 맞춘다
const B=[500,-160,6500,9500];
function home(){v.k=fit;v.x=(W-(B[0]+B[2])*fit)/2;v.y=(H-(B[1]+B[3])*fit)/2;ask()}
function size(){
  const r=$('map').getBoundingClientRect();if(!r.width||!r.height)return;
  const cx=(W/2-v.x)/v.k,cy=(H/2-v.y)/v.k,z=v.k/fit,first=!W;
  W=r.width;H=r.height;dpr=Math.min(2,devicePixelRatio||1);cv.width=W*dpr;cv.height=H*dpr;
  fit=Math.min(W/(B[2]-B[0]),H/(B[3]-B[1]))*.97;
  if(first)home();else{v.k=z*fit;v.x=W/2-cx*v.k;v.y=H/2-cy*v.k;clamp()}
  draw();
}
function zoom(f,x=W/2,y=H/2){const k=v.k;v.k*=f;v.k=Math.min(fit*cap,Math.max(fit*.8,v.k));v.x=x-(x-v.x)*v.k/k;v.y=y-(y-v.y)*v.k/k;clamp();ask()}
let fly=0;
function go(m){
  const w=Math.max(m.b[2]-m.b[0],m.b[3]-m.b[1]),k=Math.min(fit*14,Math.max(fit*3,Math.min(W,H)*.3/w));move(k,m.c[0],m.c[1],W<700||H<620?H*.28:H*.46);
}
function move(k,mx,my,up){
  const a={...v},b={k,x:W/2-mx*k,y:up-my*k},id=++fly;
  if(calm.matches){Object.assign(v,b);return ask()}
  const t0=performance.now(),c0=[(W/2-a.x)/a.k,(up-a.y)/a.k];
  const step=t=>{if(id!==fly)return;const q=Math.min(1,Math.max(0,(t-t0)/600)),e=q<.5?4*q**3:1-(2-2*q)**3/2,kk=a.k*(b.k/a.k)**e,s=a.k===b.k?e:(1/a.k-1/kk)/(1/a.k-1/b.k);
    v.k=kk;v.x=W/2-(c0[0]+(mx-c0[0])*s)*kk;v.y=up-(c0[1]+(my-c0[1])*s)*kk;ask();if(q<1)requestAnimationFrame(step)};
  requestAnimationFrame(step);
}
// 전국 화면에서는 시/도로, 그 안에서는 산으로 한 단계씩 들어간다
function region(x,y){const X=(x-v.x)/v.k,Y=(y-v.y)/v.k;g.setTransform(1,0,0,1,0,0);return tabs.find(t=>t.p&&g.isPointInPath(t.p,X,Y,'evenodd'))?.n}
function tap(x,y){
  if(crs){  // 코스를 보는 동안에는 가까운 길을 고른다
    let d=24,b=-1;crs.c?.forEach((c,i)=>{for(let k=1;k<c.q.length;k++){const X=c.q[k-1][0]*v.k+v.x-x,Y=c.q[k-1][1]*v.k+v.y-y,U=(c.q[k][0]-c.q[k-1][0])*v.k,V=(c.q[k][1]-c.q[k-1][1])*v.k,t=Math.max(0,Math.min(1,-(X*U+Y*V)/(U*U+V*V||1))),e=Math.hypot(X+U*t,Y+V*t);if(e<d-(i===crs.on?0:.01)){d=e;b=i}}});
    if(b>=0){crs.on=b;card(true);ask()}return}
  const r=region(x,y);
  if(wide()&&!sel){if(r)setTab(r);return}
  const m=hit(x,y);
  if(m&&(mine(m)||rec[m.id])){pick(m.id);const w=Math.max(m.b[2]-m.b[0],m.b[3]-m.b[1]);if(w*v.k<Math.min(W,H)*.2||small()&&m.f[1]*v.k+v.y>H*.5)go(m);return}
  if(tab!=='전국'&&r&&r!==tab)return setTab(r);
  pick(null);
}
function back(){if(crs)return leave();if(sel){const t=tab;pick(null);view(t)}else setTab('전국')}
$('back').onclick=back;
function steps(){
  if(!tabs.length)return;const show=!!sel||tab!=='전국'||v.k/fit>1.3;$('step').hidden=!show;if(!show)return;
  const a=['전국'];if(tab!=='전국')a.push(tabs.find(t=>t.n===tab).e.firstChild.data);if(sel)a.push(by[sel].name);if(crs)a.push('코스');const x=a.join(' › ');if($('crumb').textContent!==x)$('crumb').textContent=x;
}
$('rand').onclick=()=>{
  const a=M.filter(m=>mine(m)&&!rec[m.id]);if(!a.length)return toast('여기 산은 모두 다녀왔어요.');
  const m=a[Math.floor(Math.random()**2*a.length)];pick(m.id);go(m);toast(m.name+', 여기 어때요?');  // 이름난 산, 높은 산이 조금 더 자주 나온다
};
function hit(x,y){
  const X=(x-v.x)/v.k,Y=(y-v.y)/v.k;g.setTransform(1,0,0,1,0,0);
  for(const m of M)if(X>=m.b[0]&&X<=m.b[2]&&Y>=m.b[1]&&Y<=m.b[3]&&g.isPointInPath(m.p,X,Y))return m;
  let best=null,d=22/v.k;for(const m of M){const e=Math.hypot(m.c[0]-X,m.c[1]-Y);if(e<d){d=e;best=m}}
  return best;
}
const pt=new Map();let moved=0,gap=0;
const at=e=>{const r=cv.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]};
cv.addEventListener('pointerdown',e=>{fly++;cv.setPointerCapture(e.pointerId);if(!pt.size)moved=0;pt.set(e.pointerId,at(e));if(pt.size===2){const[a,b]=[...pt.values()];gap=Math.hypot(a[0]-b[0],a[1]-b[1]);moved=99}cv.classList.add('drag')});
cv.addEventListener('pointermove',e=>{
  const o=pt.get(e.pointerId);if(!o)return;const n=at(e);
  if(pt.size===1){moved+=Math.hypot(n[0]-o[0],n[1]-o[1]);if(moved>6){v.x+=n[0]-o[0];v.y+=n[1]-o[1];clamp();ask()}pt.set(e.pointerId,n)}
  else{const m0=mid();pt.set(e.pointerId,n);const m1=mid(),[a,b]=[...pt.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]);v.x+=m1[0]-m0[0];v.y+=m1[1]-m0[1];if(gap>0)zoom(d/gap,...m1);gap=d}
});
const mid=()=>{const[a,b]=[...pt.values()];return[(a[0]+b[0])/2,(a[1]+b[1])/2]};
const up=e=>{const had=pt.delete(e.pointerId);if(!pt.size)cv.classList.remove('drag');if(had&&e.type==='pointerup'&&!pt.size&&moved<=6&&land)tap(...at(e))};
cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
cv.addEventListener('wheel',e=>{e.preventDefault();fly++;zoom(Math.exp(-Math.max(-120,Math.min(120,e.deltaY*(e.deltaMode?30:1)))*.0025),...at(e))},{passive:false});
$('zi').onclick=()=>{fly++;zoom(1.7)};$('zo').onclick=()=>{fly++;zoom(1/1.7)};

const past=r=>Array.isArray(r?.v)?r.v.filter(d=>/^\d{4}-\d\d-\d\d$/.test(d)):[],times=r=>past(r).length+1;

/* ---------- 화면 ---------- */
let tm;
function toast(t,b,f){const e=$('toast');e.textContent=t;if(b){const x=document.createElement('button');x.type='button';x.textContent=b;x.onclick=()=>{e.hidden=true;f()};e.append(x)}e.hidden=false;clearTimeout(tm);tm=setTimeout(()=>e.hidden=true,6000)}
const open=o=>{document.body.classList.toggle('open',o);$('logb').setAttribute('aria-expanded',o);$('logb').textContent=o?'지도':'목록'};
$('logb').onclick=()=>{const o=!document.body.classList.contains('open');if(!o&&$('q').value){$('q').value='';list()}open(o)};
const small=()=>matchMedia('(max-width:759px)').matches;
let last=0;
function changed(){
  if(!M.length)return;rescue();
  const ids=Object.keys(rec).filter(i=>by[i]),n=ids.length;
  $('n').textContent=num(n);$('all').textContent=num(M.length);$('pct').textContent=`(${pct(n,M.length)})`;for(const t of tabs)t.c=t.n==='전국'?M.length:M.filter(m=>m.sd.includes(t.n)).length;document.body.classList.toggle('up',n>0);
  if(ready&&last>=0&&n===last+1){
    const l=level(n),d=tabs.find(t=>t.n!=='전국'&&t.d<t.c&&ids.filter(i=>by[i].sd.includes(t.n)).length===t.c);
    if(d)toast(d.e.firstChild.data+' 산을 모두 다녀왔어요.');else if(l>level(last))toast(LV[l-1][1]+' 단계가 되었어요.');
  }
  last=n;const l=level(n),nx=LV[l];$('lv').textContent=(l?LV[l-1][1]:'첫 산을 기록해 보세요')+(l&&nx?`, ${nx[1]}까지 ${num(nx[0]-n)}곳`:'');
  for(const t of tabs){t.d=ids.filter(i=>t.n==='전국'||by[i].sd.includes(t.n)).length;t.e.children[0].textContent=num(t.d)+'곳 ';t.e.children[1].textContent=`(${pct(t.d,t.c)})`;t.e.setAttribute('aria-pressed',t.n===tab)}
  group();ask();list();card();
}
const LB={"서울":[1995,1541],"인천":[1164,1762],"경기":[2519,2366],"세종":[2402,3368]};  // 겹치지 않게 옮긴 이름 자리
let ready=false;
const LV=[[1,'새내기'],[5,'동네 산꾼'],[15,'주말 산꾼'],[30,'능선 산꾼'],[60,'종주 산꾼'],[100,'백산 달성'],[300,'삼백산 달성'],[1000,'천산 달성']];
const level=n=>LV.filter(l=>l[0]<=n).length;
function mkTabs(l){
  const order='서울 인천 경기 강원 충북 충남 대전 세종 전북 전남광주 경북 대구 경남 부산 울산 제주'.split(' '),q=(a,p)=>a.sort((x,y)=>x-y)[Math.min(a.length-1,Math.floor(a.length*p))];
  tabs=['전국',...order].map(n=>{
    const s=n==='전국'?M:M.filter(m=>m.sd[0]===n),e=document.createElement('button');e.type='button';e.dataset.t=n;e.append(n==='전남광주'?'전남·광주':n,document.createElement('small'),document.createElement('b'));$('tabs').append(e);
    const t={n,e,c:n==='전국'?M.length:M.filter(m=>m.sd.includes(n)).length};
    if(n!=='전국'){t.p=l[n];const x=()=>s.map(m=>m.c[0]),y=()=>s.map(m=>m.c[1]);const p=n==='인천'?.2:.02;t.b=[q(x(),p)-150,q(y(),.02)-150,q(x(),.98)+150,q(y(),.98)+150];t.l=LB[n]||[(t.b[0]+t.b[2])/2,(t.b[1]+t.b[3])/2]}
    return t});
  $('tabs').onclick=e=>{const n=e.target.closest('[data-t]')?.dataset.t;if(n)setTab(n)};
}
function setTab(n,still){
  tab=n;lim=80;$('q').value='';$('list').scrollTop=0;pick(null);changed();const t=tabs.find(t=>t.n===n);
  t.e.scrollIntoView({block:'nearest',inline:'center'});if(!still)view(n);
}
function view(n){
  const t=tabs.find(t=>t.n===n);
  if(!t.b)return move(fit,(B[0]+B[2])/2,(B[1]+B[3])/2,H/2);
  const b=t.b;move(Math.min(fit*20,W/(b[2]-b[0]),H/(b[3]-b[1]))*.92,(b[0]+b[2])/2,(b[1]+b[3])/2,H/2);
}
const mk='<svg viewBox="0 0 40 34" aria-hidden="true"><path class="b" d="M4 32c-3 0-3-4-1-7L15 8q5-6 10 0l12 17c2 3 2 7-1 7z"/>',zz=mk+'</svg>',hi=mk+'<path class="v" d="M13 22l5 5 9-10"/></svg>';
function list(){
  if(!tabs.length)return;
  const q=$('q').value.replace(/\s/g,''),t=tabs.find(t=>t.n===tab),nm=tab==='전국'?'전국':t.e.firstChild.data;let r;
  $('where').innerHTML=q?'찾은 산':`<span>${nm} ${num(t.d)} / ${num(t.c)}곳</span><em>(${pct(t.d,t.c)})</em>`;$('bar').style.width=(t.d?Math.max(3,t.d/t.c*100):0)+'%';$('top').lastElementChild.hidden=$('seg').hidden=!!q;
  $('s0').setAttribute('aria-pressed',!seg);$('s1').setAttribute('aria-pressed',!!seg);
  if(q){
    const c=/^[ㄱ-ㅎ]+$/.test(q),s=m=>{const n=c?m.ch:m.name;return n===q?0:n.startsWith(q)?1:n.includes(q)?2:!c&&(m.reg+m.name).replace(/\s/g,'').includes(q)?3:9};
    r=M.map(m=>[s(m),m]).filter(a=>a[0]<9).sort((a,b)=>a[0]-b[0]||b[1].top-a[1].top||b[1].h-a[1].h).map(a=>a[1]);
  }else{
    r=M.filter(m=>mine(m)&&(!seg||rec[m.id]));
    if(seg)r.sort((a,b)=>{const x=rec[a.id],y=rec[b.id];return String(y.d||'').localeCompare(String(x.d||''))||(+y.t||0)-(+x.t||0)});
  }
  const row=m=>{const o=rec[m.id];return`<div class="r"><button class="w" type="button" data-i="${m.id}">${esc(m.name)}<small>${o?nice(o.d)+(times(o)>1?` (${times(o)}번)`:'')+(o.m?' '+esc(o.m):''):num(m.h)+'m, '+esc(m.reg)}</small></button><button class="k" type="button" data-k="${m.id}" style="--c:var(--${m.co})${/[34]/.test(m.co)?';--v:#4a2f1a':''}" aria-pressed="${!!o}" aria-label="${esc(m.name)} 다녀왔어요">${o?hi:zz}</button></div>`};
  const f=document.activeElement?.dataset?.k;
  $('list').innerHTML=r.slice(0,lim).map(row).join('')+(r.length>lim?`<button id="more" type="button">더 보기 (${num(r.length-lim)}곳 남음)</button>`:'')+(seg&&!q&&r.length?'<button id="copy" type="button">목록 복사하기</button>':'');
  if(!r.length)$('list').innerHTML=`<p>${q?'찾는 산이 없어요. 다른 이름으로 찾아보세요.':'아직 다녀온 산이 없어요. 산 이름 옆의 산 모양을 누르면 바로 기록돼요.'}</p>`;
  if(seg&&!q)$('list').insertAdjacentHTML('beforeend',`<div class="bk">${Object.keys(rec).length?'<button id="bout" type="button">기록 파일로 저장</button>':''}<button id="bin" type="button">기록 불러오기</button></div>`);
  if(f)$('list').querySelector(`[data-k="${f}"]`)?.focus({preventScroll:true});
}
$('s0').onclick=()=>{seg=0;lim=80;list()};$('s1').onclick=()=>{seg=1;lim=80;list()};
$('q').oninput=()=>{lim=80;$('list').scrollTop=0;list();if(small())open(!!$('q').value)};
$('q').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&$('q').value.trim())$('list').querySelector('[data-i]')?.click()};
function mark(id){const m=by[id];if(!calm.matches)anim[id]=performance.now();save(id,{n:m.name,d:today(),m:'',t:Date.now()})}
function unmark(id){const old={...rec[id]};save(id,null);toast(by[id].name+' 기록을 지웠어요.','되돌리기',()=>save(id,old))}
// 기록을 파일로 옮긴다. 불러올 때는 지금 기록을 지우지 않고 합친다
const isDay=d=>/^\d{4}-\d\d-\d\d$/.test(d);
async function backup(){
  const t=JSON.stringify({app:'hiking-map',v:1,saved:today(),records:rec},null,1),n=`등산기록_${today()}.json`;
  if(!dl){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([t],{type:'application/json'}));a.download=n;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),9000);return toast('기록 파일을 저장했어요.')}
  const d=await Promise.race([dl,new Promise(r=>setTimeout(()=>r(null),8000))]);if(!d)return toast('이 화면에서는 파일을 저장할 수 없어요. 웹 브라우저에서 열어 주세요.');
  try{await d.save({filename:n,data:t});toast('기록 파일을 저장했어요.')}catch(e){toast(e?.code==='declined'?'저장을 취소했어요.':'파일을 저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.')}
}
function restore(t){
  let R;try{R=JSON.parse(t);if(R.app!=='hiking-map')throw 0;R=R.records}catch{return toast('등산지도에서 저장한 기록 파일이 아니에요.')}
  const was={},txt=x=>typeof x==='string'?x:'';let add=0,mix=0;
  for(const id in R){
    const o=R[id];if(!/^m\d{5,6}_\d{5}$/.test(id)||!o||typeof o!=='object')continue;
    const c=rec[id],days=[...new Set([o.d,...past(o),...(c?[c.d,...past(c)]:[])].filter(d=>isDay(d)))].sort(),n={n:txt(c?.n)||txt(o.n).slice(0,40),d:days.pop()||'',m:(txt(c?.m)||txt(o.m)).slice(0,200),t:+c?.t||+o.t||Date.now()};if(days.length)n.v=days;
    if(c&&c.d===n.d&&c.m===n.m&&past(c).length===days.length)continue;
    was[id]=c||null;rec[id]=n;c?mix++:add++;
  }
  const put=()=>{if(mode==='db')for(const i in was)send(i);else if(mode==='wait')for(const i in was)pend[i]=rec[i]||null;else if(!keep())toast('이 브라우저에서는 기록을 저장할 수 없어요.');last=-1;changed()};
  if(!add&&!mix)return toast('새로 넣을 기록이 없어요. 이미 모두 들어 있어요.');
  put();toast(`${num(add+mix)}곳의 기록을 불러왔어요.`,'되돌리기',()=>{for(const i in was)if(was[i])rec[i]=was[i];else delete rec[i];put()});
}
function load(){const f=document.createElement('input');f.type='file';f.accept='.json,application/json';f.onchange=()=>f.files[0]?.text().then(restore,()=>toast('파일을 읽지 못했어요.'));f.click()}
$('list').onclick=e=>{
  if(e.target.id==='bout')return backup();if(e.target.id==='bin')return load();
  if(e.target.id==='copy'){const a=M.filter(m=>mine(m)&&rec[m.id]).sort((a,b)=>String(rec[b.id].d||'').localeCompare(String(rec[a.id].d||'')));Promise.resolve().then(()=>navigator.clipboard.writeText(a.map(m=>[m.name,m.reg,nice(rec[m.id].d),...past(rec[m.id]).map(nice),rec[m.id].m].filter(Boolean).join(', ')).join('\n'))).then(()=>toast('다녀온 산 목록을 복사했어요.'),()=>toast('복사하지 못했어요.'));return}
  if(e.target.id==='more'){lim+=200;return list()}
  const k=e.target.closest('[data-k]')?.dataset.k;if(k)return rec[k]?unmark(k):mark(k);
  const i=e.target.closest('[data-i]')?.dataset.i;if(!i)return;const m=by[i];
  if($('q').value){$('q').value='';if(!mine(m))setTab('전국',true)}
  $('q').blur();open(false);list();pick(i);go(m)};
function pick(i){sel=i;crs=null;cap=45;card(true);ask()}
/* ---------- 산별 코스: r/<번호>.json에 미리 만들어 둔 것을 읽는다 ---------- */
const files={},hm=m=>{m=Math.round(m/5)*5||5;return m<60?m+'분':(m/60|0)+'시간'+(m%60?' '+m%60+'분':'')},kmt=m=>(m/1000).toFixed(1)+'km';
const xy=(x,y)=>[(x/1e5-125.62042236328125)/.0006866455078125,((1-Math.asinh(Math.tan(y/1e5*Math.PI/180))/Math.PI)/2*262144-100696)*2];  // build/b2.py의 격자 기준
async function courses(m){
  crs={id:m.id,on:0};const me=crs;card(true);
  const k=[...m.id].reduce((a,c)=>a+c.charCodeAt(),0)%60;
  try{
    const f=await(files[k]??=fetch(`r/${k}.json`+VER).then(r=>{if(!r.ok)throw 0;return r.json()})),o=f[m.id];if(crs!==me)return;
    me.o=o?.[0]||0;
    me.c=(o?.[1]||[]).map(([n,len,up,dn,t1,t2,lv,l])=>{const e=[],q=[],p=new Path2D();let x=0,y=0,h=0;for(let i=0;i<l.length;i+=3){x+=l[i];y+=l[i+1];h+=l[i+2];e.push([x,y,h]);const a=xy(x,y);q.push(a);i?p.lineTo(...a):p.moveTo(...a)}return{n,len,up,dn,t1,t2,lv,e,q,p}});
  }catch{delete files[k];if(crs!==me)return;me.bad=true}
  card(true);if(me.c?.length)look();ask();
}
function look(){
  const q=crs.c.flatMap(c=>c.q),x=q.map(a=>a[0]),y=q.map(a=>a[1]),a=Math.min(...x),b=Math.max(...x),c=Math.min(...y),d=Math.max(...y),s=small(),w=s?0:380,h=s?H-$('card').offsetHeight-26:H,top=s?70:80;
  cap=220;const k=Math.min(fit*cap,(W-w-90)/(b-a+1),Math.max(60,h-top-80)/(d-c+1));move(k,(a+b)/2-w/2/k,(c+d)/2,(h+top)/2-6);
}
function leave(){const m=by[sel];crs=null;cap=45;card(true);go(m)}
function courseCard(e,m){
  const c=crs.c,row=(c,i)=>`<li style="--c:var(--r${i})"${i===crs.on?' class="on"':''}><button type="button" data-c="${i}" aria-pressed="${i===crs.on}"><b>${esc(c.n)}<em>${c.lv}</em></b><small>${kmt(c.len)}, 올라가는 데 ${hm(c.t1)}</small></button>${i===crs.on?`<div class="more"><span>오르막 ${num(c.up)}m<br>왕복 ${kmt(c.len*2)}, ${hm(c.t1+c.t2)}</span><button type="button" id="gpx">GPX 저장</button></div>`:''}</li>`;
  e.innerHTML=`<button class="x" type="button" aria-label="코스 닫기">×</button><h2>${esc(m.name)} 코스</h2>`+(crs.bad?'<p>코스를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 열어 주세요.</p>':!c?'<p>코스를 불러오는 중이에요</p>':!c.length?'<p>이 산에는 지도에 등록된 등산로가 없어서 코스를 보여 드릴 수 없어요.</p>':
    `${crs.o>80?`<p>정상에서 약 ${num(Math.round(crs.o/10)*10)}m 떨어진 등산로 끝까지예요.</p>`:''}<ul>${c.map(row).join('')}</ul><p class="tip">시간은 쉬는 시간을 뺀 예상이에요. 통제되는 길이 있을 수 있으니 출발 전에 확인하세요.</p>`);
  e.hidden=false;e.querySelector('.x').onclick=leave;
  e.querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>{crs.on=+b.dataset.c;const t=e.querySelector('ul').scrollTop;card(true);e.querySelector('ul').scrollTop=t;e.querySelector(`[data-c="${crs.on}"]`).focus({preventScroll:true});ask()});
  e.querySelector('li.on')?.scrollIntoView({block:'nearest'});if($('gpx'))$('gpx').onclick=()=>gpx(m,c[crs.on]);
}
const dl=window.claude?.use?window.claude.use('downloads').catch(()=>null):null;
async function gpx(m,c){
  const nm=`${m.name} ${c.n} ${kmt(c.len)}`,file=nm.replace(/[\\/:*?"<>|,]/g,'').replace(/\s+/g,'_');
  const t=`<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Hiking Map" xmlns="http://www.topografix.com/GPX/1/1">\n<metadata><name>${esc(nm)}</name><copyright author="OpenStreetMap contributors"><license>https://opendatacommons.org/licenses/odbl/1-0/</license></copyright></metadata>\n<trk><name>${esc(nm)}</name><trkseg>\n${c.e.map(q=>`<trkpt lat="${(q[1]/1e5).toFixed(5)}" lon="${(q[0]/1e5).toFixed(5)}"><ele>${q[2]}</ele></trkpt>`).join('\n')}\n</trkseg></trk>\n</gpx>\n`;
  if(!dl){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([t],{type:'application/gpx+xml'}));a.download=file+'.gpx';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),9000);return toast('GPX 파일을 저장했어요.')}
  const d=await Promise.race([dl,new Promise(r=>setTimeout(()=>r(null),8000))]);if(!d)return toast('이 화면에서는 파일을 저장할 수 없어요. 웹 브라우저에서 열어 주세요.');
  try{await d.save({filename:file+'.zip',data:zip(file+'.gpx',t)});toast('저장했어요. 압축(zip)을 풀면 GPX 파일이 들어 있어요.')}catch(e){toast(e?.code==='declined'?'저장을 취소했어요.':'파일을 저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.')}
}
// 압축 없는 zip (파일 하나). claude.ai에서는 .gpx를 바로 저장할 수 없어서 쓴다
function zip(name, text) {
  const enc = new TextEncoder(), d = enc.encode(text), n = enc.encode(name); let c = -1; for (const b of d) { c ^= b; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xEDB88320 : 0); } c = ~c >>> 0;
  const now = new Date(), dt = ((now.getFullYear() - 1980) << 9 | (now.getMonth() + 1) << 5 | now.getDate()), tm = now.getHours() << 11 | now.getMinutes() << 5;
  const o = new Uint8Array(30 + n.length + d.length + 46 + n.length + 22), v = new DataView(o.buffer), common = p => { v.setUint16(p, 20, true); v.setUint16(p + 2, 0x800, true); v.setUint16(p + 6, tm, true); v.setUint16(p + 8, dt, true); v.setUint32(p + 10, c, true); v.setUint32(p + 14, d.length, true); v.setUint32(p + 18, d.length, true); v.setUint16(p + 22, n.length, true); };
  v.setUint32(0, 0x04034b50, true); common(4); o.set(n, 30); o.set(d, 30 + n.length); const q = 30 + n.length + d.length;
  v.setUint32(q, 0x02014b50, true); v.setUint16(q + 4, 20, true); common(q + 6); o.set(n, q + 46); const z = q + 46 + n.length;
  v.setUint32(z, 0x06054b50, true); v.setUint16(z + 8, 1, true); v.setUint16(z + 10, 1, true); v.setUint32(z + 12, 46 + n.length, true); v.setUint32(z + 16, q, true); return o;
}

let shown='';
function card(force){
  const e=$('card'),m=by[sel];if(!m){e.hidden=true;shown='';return}
  e.classList.toggle('crs',!!crs);if(crs){if(force||e.hidden)courseCard(e,m);shown='';return}
  const r=rec[m.id],k=sel+JSON.stringify(r||0);if(!force&&k===shown)return;
  if(!force&&r&&e.contains(document.activeElement)&&document.activeElement.tagName==='INPUT')return;
  shown=k;
  e.innerHTML=`<button class="x" type="button" aria-label="닫기">×</button><h2>${esc(m.name)}</h2><p>${num(m.h)}m, ${esc(m.reg)}${m.top?', 100대 명산':''}${m.gone?'<br>공식 산 목록에서 확인되지 않은 이름이에요.':''}</p>`+
    (r?`<label for="d">날짜<input id="d" type="date" max="${today()}"></label><label for="m">메모<input id="m" type="text" maxlength="200" placeholder="함께 간 사람, 코스"></label>${past(r).length?`<div class="past">${past(r).map((d,i)=>`<button type="button" data-v="${i}" aria-label="${nice(d)} 기록 지우기">${nice(d)} ×</button>`).join('')}</div>`:''}<div class="foot"><button class="again" type="button">+ 또 다녀왔어요</button><button class="del" type="button">기록 지우기</button></div>`:'<button class="go" type="button">다녀왔어요</button>');
  e.insertAdjacentHTML('beforeend','<button class="cs" type="button">코스 보기</button>');e.querySelector('.cs').onclick=()=>courses(m);
  e.hidden=false;e.querySelector('.x').onclick=()=>pick(null);
  const id=m.id;
  if(r){
    $('d').value=r.d||'';$('m').value=r.m||'';
    const put=()=>{if(rec[id]&&$('d')&&sel===id&&(rec[id].d!==$('d').value||rec[id].m!==$('m').value))save(id,{...rec[id],d:$('d').value,m:$('m').value.trim()})};
    $('d').onchange=put;$('m').onchange=put;$('m').onkeydown=x=>{if(x.key==='Enter'&&!x.isComposing)x.target.blur()};
    e.querySelector('.del').onclick=()=>unmark(id);
    const set=(n,t)=>{const old={...rec[id]};save(id,n);card(true);toast(t,'되돌리기',()=>{save(id,old);card(true)})};
    e.querySelector('.again').onclick=()=>{const o=rec[id],p=past(o);if(o.d)p.push(o.d);set({...o,v:p,d:today(),t:Date.now()},`${m.name} ${p.length+1}번째 기록을 남겼어요.`)};
    e.querySelectorAll('[data-v]').forEach(b=>b.onclick=()=>{const p=past(rec[id]);p.splice(+b.dataset.v,1);set({...rec[id],v:p},'지난 기록을 지웠어요.')});
  }else e.querySelector('.go').onclick=()=>mark(id);
}
addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('step').hidden&&!/INPUT/.test(document.activeElement.tagName))back()});
new MutationObserver(()=>{colors();ask()}).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
matchMedia('(prefers-color-scheme:dark)').addEventListener('change',()=>{colors();ask()});

async function start(s){
  colors();
  try{
    const get=f=>fetch(f+VER).then(r=>{if(!r.ok)throw 0;return r.json()});
    const[a,l]=await Promise.all([get('mountains.json'),get('land.json')]);
    M=a.map(mk1);M.forEach(m=>by[m.id]=m);
    land=new Path2D();borders=new Path2D();const lp={};for(const[n,...d]of l){lp[n]=new Path2D();for(const r of d){const p=path(r);land.addPath(p);borders.addPath(p);lp[n].addPath(p)}}
    mkTabs(lp);
  }catch{$('load').textContent='지도를 불러오지 못했어요. 새로고침해 주세요.';return}
  $('load').hidden=true;
  group();new ResizeObserver(size).observe($('map'));size();
  if(s?.v&&s.z){v.k=fit*s.z;v.x=W/2-s.v[0]*v.k;v.y=H/2-s.v[1]*v.k;clamp()}
  if(s&&tabs.some(t=>t.n===s.tab))tab=s.tab;if(s?.seg)seg=1;if(s?.q)$('q').value=s.q;
  if(by[s?.sel])sel=s.sel;
  changed();if(s?.memo&&$('m'))$('m').value=s.memo;
  const im=new Image();im.onload=()=>{shade=im;ask()};im.src='shade.webp'+VER;
  document.fonts?.load('500 14px "IBM Plex Sans KR"',[...new Set(M.map(m=>m.name).join(''))].join('')).then(ask,ask);
  store();
}
const hot=window.claude?.hot;
hot?.snapshot?.(()=>({sel,tab,seg,q:$('q').value,memo:$('m')?.value||'',z:v.k/fit,v:[(W/2-v.x)/v.k,(H/2-v.y)/v.k]}));
hot?.ready?hot.ready(start):start(hot?.data);
}
