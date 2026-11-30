/* AURUM — placement validation and repair. Works in metres on a level's furniture list.
   resolve(): moves / drops pieces that collide, block a door swing, block their own doors and drawers, or sit where they can't be used.
   audit():   reports what remains, plus the human-use checks (sofa↔TV, bed access, dining chairs, kitchen triangle, crowding). */
(function(){
const A=window.AURUM=window.AURUM||{};
const FR={s:[0,1],n:[0,-1],e:[1,0],w:[-1,0]};
const WALLB=new Set(['wardrobe','counter','shelf','dresser','tv','desk','fridge','wc','basin','rack','washer']);
const FRONTD={wardrobe:.65,counter:.75,fridge:.7,dresser:.5,shelf:.35,desk:.5,basin:.55,wc:.5,shower:.5,island:.75,washer:.6,sofa:.3,recliner:.0,tub:.3};
const PRIO={wardrobe:1,counter:1,fridge:1,basin:1,wc:1,shower:1,tub:1,island:2,bed:2,washer:2,rack:2,tv:3,sofa:4,desk:4,dresser:5,shelf:5,table:6,recliner:5,bedside:7,bench:8,chair:8,plant:9};
const OUTDOOR=new Set(['pool','spa','palm','bush','car','lounger']);
const REMOVABLE=new Set(['plant','bench','chair','bedside','shelf','table','dresser']);
const prio=f=>PRIO[f.type]||6;
const R=f=>[f.x0,f.z0,f.x1,f.z1];
const pen=(a,b)=>[Math.min(a[2],b[2])-Math.max(a[0],b[0]),Math.min(a[3],b[3])-Math.max(a[1],b[1])];
const hit=(a,b,t)=>{const p=pen(a,b);return p[0]>t&&p[1]>t;};
const dims=f=>{const ew=f.facing==='e'||f.facing==='w';return {w:ew?f.z1-f.z0:f.x1-f.x0,d:ew?f.x1-f.x0:f.z1-f.z0};};
const cen=f=>[(f.x0+f.x1)/2,(f.z0+f.z1)/2];
function frontRect(f,d,pad){const [x0,z0,x1,z1]=R(f);pad=pad||0;
 switch(f.facing){case 's':return [x0+pad,z1,x1-pad,z1+d];case 'n':return [x0+pad,z0-d,x1-pad,z0];case 'e':return [x1,z0+pad,x1+d,z1-pad];default:return [x0-d,z0+pad,x0,z1-pad];}}
function backGap(f,env){const [x0,z0,x1,z1]=R(f),fv=FR[f.facing],bx=fv[0]?(fv[0]>0?x0:x1):(x0+x1)/2,bz=fv[1]?(fv[1]>0?z0:z1):(z0+z1)/2,dx=-fv[0],dz=-fv[1];
 for(let t=0;t<=.6;t+=.02){const px=bx+dx*t,pz=bz+dz*t;if(env.W.some(w=>px>=w[0]&&px<=w[2]&&pz>=w[1]&&pz<=w[3]))return t;}return 9;}
function roomOf(f,env){const c=cen(f);let best=null;for(const r of env.rooms){if(r.void)continue;if(r.rects.some(q=>c[0]>=q[0]&&c[0]<=q[2]&&c[1]>=q[1]&&c[1]<=q[3])){if(!best||(best.out&&!r.out)||(best.out===r.out&&r.area<best.area))best=r;}}return best;}
function inRoom(f,room){if(!room)return true;const pts=[[f.x0,f.z0],[f.x1,f.z0],[f.x0,f.z1],[f.x1,f.z1]];return pts.every(p=>room.rects.some(q=>p[0]>=q[0]-.12&&p[0]<=q[2]+.12&&p[1]>=q[1]-.12&&p[1]<=q[3]+.12));}
function prepare(env){
 env.W=env.pieces.filter(p=>p.y0<1.2&&(p.col||p.glass)).map(p=>[p.x0,p.z0,p.x1,p.z1]);
 env.zones=[];
 env.openings.forEach(o=>{if(o.kind==='w'||o.kind==='W')return;
  if(o.kind==='d'){const w=o.w-.045,hg=o.hg?1:0,ux=hg?-1:1,sw=(o.sw||1)>0?1:-1;
   if(o.hor){const hx=o.x+(hg?o.w/2:-o.w/2);env.zones.push({k:'swing',r:[Math.min(hx,hx+ux*w),Math.min(o.z,o.z+sw*w),Math.max(hx,hx+ux*w),Math.max(o.z,o.z+sw*w)],o});}
   else{const hz=o.z+(hg?o.w/2:-o.w/2);env.zones.push({k:'swing',r:[Math.min(o.x,o.x+sw*w),Math.min(hz,hz+ux*w),Math.max(o.x,o.x+sw*w),Math.max(hz,hz+ux*w)],o});}
   const e=.45;env.zones.push({k:'pass',r:o.hor?[o.x-o.w/2,o.z-e,o.x+o.w/2,o.z+e]:[o.x-e,o.z-o.w/2,o.x+e,o.z+o.w/2],o});}
  else{const e=o.kind==='s'?.8:.5;env.zones.push({k:'pass',r:o.hor?[o.x-o.w/2,o.z-e,o.x+o.w/2,o.z+e]:[o.x-e,o.z-o.w/2,o.x+e,o.z+o.w/2],o});}});
}
function pairOK(a,b,p){if(a.type==='rug'||b.type==='rug'||a.type==='panel'||b.type==='panel'||a.type==='screen'||b.type==='screen')return true;
 const t=[a.type,b.type],m=Math.min(p[0],p[1]),has=x=>t.includes(x);
 if(has('chair')&&(has('table')||has('desk')))return m<.42;
 if(has('chair')&&has('island'))return m<.32;
 if(has('bed')&&has('bedside'))return m<.06;
 if(has('chair')&&has('chair'))return m<.06;
 return false;}
function exemptFront(owner,other){if(other.type==='rug'||other.type==='panel'||other.type==='screen')return true;
 if(owner.type==='sofa'&&other.type==='table'&&other.o&&other.o.low)return true;
 if((owner.type==='desk'||owner.type==='island')&&other.type==='chair')return true;
 if(owner.type==='sofa'&&(other.type==='tv'))return false;
 return false;}
/* issues owned by item i */
function issues(items,i,env,room0){const f=items[i];if(!f||OUTDOOR.has(f.type))return [];const out=[],r=R(f),room=room0[i];
 if(f.type==='rug')return [];
 for(let j=0;j<items.length;j++){if(j===i||!items[j]||OUTDOOR.has(items[j].type))continue;const g=items[j],p=pen(r,R(g));
  if(p[0]>.03&&p[1]>.03&&!pairOK(f,g,p)){if(prio(g)>prio(f)||(prio(g)===prio(f)&&j>i))continue;out.push({k:'overlap',j});}}
 if(env.W.some(w=>hit(r,w,.03)))out.push({k:'wall'});
 for(const z of env.zones){if(hit(r,z.r,z.k==='swing'?.04:.05)){if(f.type==='chair'&&f.o&&f.o.stool&&z.k==='pass'&&false)continue;out.push({k:z.k==='swing'?'door':'passage'});break;}}
 if(!inRoom(f,room))out.push({k:'room'});
 const fd=FRONTD[f.type];
 if(fd&&!(room&&room.out)){const fr=frontRect(f,fd,.04);
  if(env.W.some(w=>hit(fr,w,.05)))out.push({k:'front-wall'});
  for(let j=0;j<items.length;j++){if(j===i||!items[j])continue;const g=items[j];if(OUTDOOR.has(g.type)||exemptFront(f,g))continue;if(hit(fr,R(g),.04)){if(prio(g)>prio(f)||(prio(g)===prio(f)&&j>i))continue;out.push({k:'front',j});}}}
 return out;}
function moves(f){const m=[],fv=FR[f.facing],along=WALLB.has(f.type)?(fv[0]?[[0,1],[0,-1]]:[[1,0],[-1,0]]):[[1,0],[-1,0],[0,1],[0,-1]];
 for(const d of [.05,.1,.15,.2,.3,.4,.5,.6,.8,1,1.3]){for(const a of along)m.push([a[0]*d,a[1]*d]);}return m;}
const shift=(f,m)=>{f.x0+=m[0];f.x1+=m[0];f.z0+=m[1];f.z1+=m[1];};
function shrink(f,sc){const w=f.x1-f.x0,h=f.z1-f.z0,ew=f.facing==='e'||f.facing==='w',cx=(f.x0+f.x1)/2,cz=(f.z0+f.z1)/2;const dX=ew?w*sc:w*sc,dZ=h*sc;
 if(f.facing==='s'){f.x0=cx-dX/2;f.x1=cx+dX/2;f.z1=f.z0+dZ;}else if(f.facing==='n'){f.x0=cx-dX/2;f.x1=cx+dX/2;f.z0=f.z1-dZ;}else if(f.facing==='e'){f.x1=f.x0+dX;f.z0=cz-dZ/2;f.z1=cz+dZ/2;}else{f.x0=f.x1-dX;f.z0=cz-dZ/2;f.z1=cz+dZ/2;}}
function resolve(items,env){
 prepare(env);const log=[],room0=items.map(f=>roomOf(f,env));
 // snap wall-backed pieces and headboards flush to their wall when they float within 45 cm of it
 items.forEach((f,i)=>{if(!f||OUTDOOR.has(f.type)||(f.o&&f.o.fixed))return;if(!(WALLB.has(f.type)||f.type==='bed'))return;const rm=room0[i];if(rm&&rm.out)return;const g=backGap(f,env);if(g>.012&&g<=.45){const fv=FR[f.facing],sv=[-fv[0]*(g-.005),-fv[1]*(g-.005)];shift(f,sv);if(issues(items,i,env,room0).length){shift(f,[-sv[0],-sv[1]]);}else log.push(f.type+' snapped to its wall ('+g.toFixed(2)+'m)');}});
 const order=items.map((f,i)=>i).sort((a,b)=>prio(items[a])-prio(items[b]));
 for(let pass=0;pass<5;pass++){let changed=false;
  for(const i of order){const f=items[i];if(!f||(f.o&&f.o.fixed))continue;if(!issues(items,i,env,room0).length)continue;
   const saved=R(f);let fixed=false;
   for(const m of moves(f)){shift(f,m);if(!issues(items,i,env,room0).length){fixed=true;log.push(f.type+' moved '+Math.hypot(m[0],m[1]).toFixed(2)+'m ('+f.x0.toFixed(1)+','+f.z0.toFixed(1)+')');changed=true;break;}f.x0=saved[0];f.z0=saved[1];f.x1=saved[2];f.z1=saved[3];}
   if(!fixed&&!/^(rug|panel|screen|partwall)$/.test(f.type)){const lo=f.type==='bed'?.82:f.type==='wc'||f.type==='basin'?.85:.7;
    for(const sc of [.94,.88,.82,.76,.7]){if(sc<lo)break;f.x0=saved[0];f.z0=saved[1];f.x1=saved[2];f.z1=saved[3];shrink(f,sc);let ok=!issues(items,i,env,room0).length,how='';
     if(!ok){const sv2=R(f);for(const m of moves(f)){shift(f,m);if(!issues(items,i,env,room0).length){ok=true;break;}f.x0=sv2[0];f.z0=sv2[1];f.x1=sv2[2];f.z1=sv2[3];}}
     if(ok){fixed=true;changed=true;log.push(f.type+' resized to '+Math.round(sc*100)+'% to fit at ('+f.x0.toFixed(1)+','+f.z0.toFixed(1)+')');break;}}}
   if(!fixed){f.x0=saved[0];f.z0=saved[1];f.x1=saved[2];f.z1=saved[3];
    if(pass>=2&&REMOVABLE.has(f.type)){log.push(f.type+' removed (no usable position) at ('+f.x0.toFixed(1)+','+f.z0.toFixed(1)+')');items[i]=null;changed=true;}}}
  if(!changed)break;}
 const kept=items.filter(Boolean);
 fit(kept,env,log);
 return {items:kept,log};}
/* fit(): after resolve, shrink pieces that make a room crowded or block access until the audit is happy (never below ~70%) */
function fit(items,env,log){
 const FIT=new Set(['bed','wardrobe','table','sofa','desk','island','dresser','bench','shower','tub','counter','shelf','chair']);
 for(let it=0;it<7;it++){prepare(env);const room0=items.map(f=>roomOf(f,env));const msgs=audit(items,env);if(!msgs.length)break;let did=false;
  for(const m of msgs){const mm=/^([^:]+): (.*)$/.exec(m);if(!mm)continue;const rn=mm[1],txt=mm[2];
   let idx=items.map((f,i)=>i).filter(i=>room0[i]&&room0[i].name===rn&&FIT.has(items[i].type)&&!(items[i].o&&items[i].o.fixed));
   let pick=[];
   if(/covers/.test(txt))pick=idx.sort((a,b)=>area(items[b])-area(items[a])).slice(0,2);
   else if(/side of the bed|free side/.test(txt))pick=idx.filter(i=>items[i].type==='bed'||items[i].type==='wardrobe'||items[i].type==='bench');
   else if(/pull the chair/.test(txt))pick=idx.filter(i=>items[i].type==='table');
   else{const t=/^(\w+) at /.exec(txt);if(t)pick=idx.filter(i=>items[i].type===t[1]);}
   for(const i of pick){const f=items[i];f._sc=f._sc||1;if(f._sc<=(f.type==='bed'?.84:.72))continue;const sv=R(f);shrink(f,.93);
    const before=issues(items,i,env,room0).length;if(before){f.x0=sv[0];f.z0=sv[1];f.x1=sv[2];f.z1=sv[3];continue;}
    f._sc*=.93;did=true;log.push(f.type+' in '+rn+' resized to '+Math.round(f._sc*100)+'% ('+txt.slice(0,40)+')');}}
  if(!did)break;}}
const area=f=>(f.x1-f.x0)*(f.z1-f.z0);
/* post-resolve audit + human-use checks */
function audit(items,env,name){prepare(env);const rep=[],room0=items.map(f=>roomOf(f,env));const T=(room,msg)=>rep.push((name?name+' · ':'')+(room?room.name+': ':'')+msg);
 items.forEach((f,i)=>{if(f.type==='rug'||OUTDOOR.has(f.type))return;const is=issues(items,i,env,room0),room=room0[i];
  const seen=new Set();is.forEach(x=>{const k=x.k+(x.j!==undefined?items[x.j].type:'');if(seen.has(k))return;seen.add(k);T(room,f.type+' at ('+cen(f).map(v=>v.toFixed(1)).join(',')+') '+({overlap:'overlaps '+(x.j!==undefined?items[x.j].type:''),wall:'intersects a wall',door:'blocks a door swing',passage:'blocks a doorway / passage','front-wall':'faces a wall too closely',front:'blocks access to its own front by a '+(x.j!==undefined?items[x.j].type:''),room:'extends outside its room'}[x.k]));});
  if(WALLB.has(f.type)&&room&&!room.out&&!(f.o&&f.o.onPart)){const g=backGap(f,env);if(g>.16)T(room,f.type+' at ('+cen(f).map(v=>v.toFixed(1)).join(',')+') is '+(g>=9?'far from':g.toFixed(2)+'m off')+' its wall');}});
 const byRoom={};items.forEach((f,i)=>{const r=room0[i];if(!r)return;(byRoom[r.name]=byRoom[r.name]||{room:r,items:[]}).items.push(f);});
 Object.values(byRoom).forEach(({room,items:its})=>{
  const solid=its.filter(f=>f.type!=='rug'&&f.type!=='plant'&&!OUTDOOR.has(f.type)),cov=solid.reduce((a,f)=>a+(f.x1-f.x0)*(f.z1-f.z0),0)/room.area,lim={bed:.5,util:.55,bath:.55,study:.55,living:.45}[A.roomType(room.name,room.out).type]||.38;if(/wardrobe|closet|dress|cellar|laundry/i.test(room.name))return;
  if(!room.out&&cov>lim&&room.area>4)T(room,'furniture covers '+Math.round(cov*100)+'% of the floor (limit '+Math.round(lim*100)+'%)');
  const sofas=its.filter(f=>f.type==='sofa'),tvs=its.filter(f=>f.type==='tv'),lows=its.filter(f=>f.type==='table'&&f.o&&f.o.low),arms=its.filter(f=>f.type==='chair'&&f.o&&f.o.arm);
  if(!room.out&&sofas.length&&!tvs.length&&!lows.length&&room.area>8)T(room,'seating without a focal point');
  const angTo=(f,t)=>{const c=cen(f),tc=cen(t),px=Math.max(t.x0,Math.min(c[0],t.x1)),pz=Math.max(t.z0,Math.min(c[1],t.z1)),near=(px===c[0]&&pz===c[1])?tc:[px,pz],v=[near[0]-c[0],near[1]-c[1]],l=Math.hypot(v[0],v[1])||1,fv=FR[f.facing];let a=Math.acos(Math.max(-1,Math.min(1,(v[0]*fv[0]+v[1]*fv[1])/l)))*180/Math.PI;return {dist:l,ang:a};};
  const viewAng=(s,t)=>{const c=cen(s),tc=cen(t),v=[tc[0]-c[0],tc[1]-c[1]],fv=FR[s.facing],fwd=v[0]*fv[0]+v[1]*fv[1],lat=Math.abs(v[0]*(-fv[1])+v[1]*fv[0]),W=dims(s).w,eff=Math.max(0,lat-W*.42);return {dist:Math.hypot(v[0],v[1]),ang:Math.atan2(eff,Math.max(.01,fwd))*180/Math.PI,fwd};};
  const seeTV=(s,tv)=>{const a=viewAng(s,tv),b=viewAng(tv,s);return a.fwd>0&&a.dist>=1.1&&a.dist<=5.2&&a.ang<=34&&b.ang<=38;};
  const watching=f=>tvs.some(tv=>seeTV(f,tv));
  const facing=(f,t,maxA,maxD)=>{const a=angTo(f,t);return a.ang<=maxA&&a.dist<=maxD;};
  if(tvs.length&&sofas.length){const main=sofas.slice().sort((a,b)=>(b.x1-b.x0)*(b.z1-b.z0)-(a.x1-a.x0)*(a.z1-a.z0))[0];
   if(!watching(main)){const tv=tvs[0],a=viewAng(main,tv),b=viewAng(tv,main);T(room,'main sofa cannot watch the TV ('+a.ang.toFixed(0)+'° off its axis, TV is '+b.ang.toFixed(0)+'° off, '+a.dist.toFixed(1)+'m)');}
   sofas.forEach(s=>{if(s===main)return;if(!watching(s)&&!lows.some(t=>facing(s,t,40,1.4)))T(room,'secondary sofa faces neither the TV nor a coffee table');});}
  lows.forEach(t=>{const near=sofas.concat(arms).slice().sort((a,b)=>angTo(a,t).dist-angTo(b,t).dist)[0];if(!near)return;const fr=frontRect(near,1.2),gapV=FR[near.facing][0]?Math.abs((FR[near.facing][0]>0?near.x1:near.x0)-(FR[near.facing][0]>0?t.x0:t.x1)):Math.abs((FR[near.facing][1]>0?near.z1:near.z0)-(FR[near.facing][1]>0?t.z0:t.z1));
   if(near.type==='sofa'&&(gapV<.2||gapV>.8))T(room,'coffee table is '+gapV.toFixed(2)+'m from the sofa (target 0.35–0.45)');});
  arms.forEach(a=>{if(room.out)return;if(!watching(a)&&!lows.some(t=>facing(a,t,50,2.4))&&!sofas.some(s=>facing(a,s,55,3))&&!its.some(g=>(g.type==='shelf'||g.type==='desk'||g.type==='bed'||g.type==='table'||g.type==='chair'&&g!==a)&&facing(a,g,50,2.4)))T(room,'armchair faces nothing useful');});
  tvs.forEach(tv=>{if(sofas.length&&!sofas.some(s=>viewAng(tv,s).ang<=38))T(room,'TV does not face any seating');});
  // beds: access on both sides where there is room
  its.filter(f=>f.type==='bed').forEach(b=>{const fv=FR[b.facing];let sides;
   if(fv[1]){const za=fv[1]>0?b.z0+.5:b.z0,zb=fv[1]>0?b.z1:b.z1-.5;sides=[[b.x0-.6,za,b.x0,zb],[b.x1,za,b.x1+.6,zb]];}else{const xa=fv[0]>0?b.x0+.5:b.x0,xb=fv[0]>0?b.x1:b.x1-.5;sides=[[xa,b.z0-.6,xb,b.z0],[xa,b.z1,xb,b.z1+.6]];}
   const free=sides.map(rr=>!(env.W.some(w=>hit(rr,w,.05))||its.some(g=>g!==b&&g.type!=='rug'&&g.type!=='bedside'&&g.type!=='plant'&&hit(rr,R(g),.05))));   if(!free[0]&&!free[1])T(room,'bed has no free side to get in or out');else if(room.area>13&&(!free[0]||!free[1]))T(room,'only one side of the bed is accessible');
   const g=backGap(b,env);if(g>.2)T(room,'headboard is not against a wall ('+(g>=9?'no wall':g.toFixed(2)+'m')+')');});
  // dining: chairs face the table, room to pull them out
  const tables=its.filter(f=>f.type==='table'&&!(f.o&&(f.o.low||f.o.round))&&(f.x1-f.x0)*(f.z1-f.z0)>1.2);
  its.filter(f=>f.type==='chair'&&!(f.o&&(f.o.arm||f.o.stool))).forEach(c=>{const tgt=tables.concat(its.filter(f=>f.type==='desk')).slice().sort((a,b)=>angTo(c,a).dist-angTo(c,b).dist)[0];
   if(!tgt){T(room,'chair has no table or desk to face');return;}const a=angTo(c,tgt);if(a.ang>28)T(room,'chair does not face the '+tgt.type+' ('+a.ang.toFixed(0)+'°)');
   const back=frontRect({facing:{s:'n',n:'s',e:'w',w:'e'}[c.facing],x0:c.x0,z0:c.z0,x1:c.x1,z1:c.z1},.55,.06);if(tgt.type==='table'&&(env.W.some(w=>hit(back,w,.05))||its.some(g=>g!==c&&g!==tgt&&g.type!=='rug'&&g.type!=='plant'&&hit(back,R(g),.05))))T(room,'no room to pull the chair out');});
  // kitchen workflow
  if(A.roomType(room.name,room.out).type==='util'&&/kitchen/i.test(room.name)){const sink=its.some(f=>f.type==='counter'&&f.o&&f.o.sink),hob=its.some(f=>f.type==='counter'&&f.o&&f.o.hob),fr=its.some(f=>f.type==='fridge');
   if(!(sink&&hob&&fr))T(room,'kitchen is missing '+[!sink&&'a sink',!hob&&'a hob',!fr&&'a fridge'].filter(Boolean).join(' / '));}
 });
 return rep;}
/* circulation: can a 60 cm-wide person reach every room from the entrance? (run on a built layout) */
function circulation(L){const g=L.grid,res=[];
 for(let li=0;li<L.levels.length;li++){const start=li===0?L.entry:L.link&&L.link.to;if(!start)continue;
  const nx=g.nx,nz=g.nz,cells=new Uint8Array(nx*nz),c=.3,step=g.cell;
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++)cells[j*nx+i]=L.hit(g.x0+(i+.5)*step,g.z0+(j+.5)*step,li*L.FH+.1,c,li)?0:1;
  const s0=L.nearestFree(start[0],start[1],li),[si,sj]=L.cellAt(s0[0],s0[1]);const seen=new Uint8Array(nx*nz),q=[sj*nx+si];seen[q[0]]=1;let h=0;
  while(h<q.length){const cur=q[h++],ci=cur%nx,cj=(cur/nx)|0;for(const d of [[1,0],[-1,0],[0,1],[0,-1]]){const ni=ci+d[0],nj=cj+d[1];if(ni<0||nj<0||ni>=nx||nj>=nz)continue;const k=nj*nx+ni;if(seen[k]||!cells[k])continue;seen[k]=1;q.push(k);}}
  L.levels[li].rooms.forEach(r=>{if(r.void&&li>0)return;let n=0;r.rects.forEach(rc=>{for(let z=rc[1];z<rc[3];z+=.15)for(let x=rc[0];x<rc[2];x+=.15){const [ci,cj]=L.cellAt(x,z);if(seen[cj*nx+ci])n++;}});
   if(n<8)res.push((L.levels.length>1?L.levels[li].name+' · ':'')+r.name+': not reachable by a 60 cm-wide path');});}
 return res;}
A.place={resolve,audit,circulation,frontRect,core:{issues,prepare,roomOf,R,shrink,backGap}};
})();
