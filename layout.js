/* AURUM — layout: converts raw plan data into metres, splits walls around openings, builds colliders, rooms and 2D plan drawings */
(function(){
const KIND={d:{sill:0,head:2.1},o:{sill:0,head:2.1},s:{sill:0,head:2.3},w:{sill:0.9,head:2.1},W:{sill:0.4,head:2.4}};
const NONSOLID=new Set(['rug','screen','panel_flat']);
const cache={};

const A_place=()=>window.AURUM&&window.AURUM.place;
function buildLayout(P){
 if(cache[P.id])return cache[P.id];
 const s=P.s,H=P.H,FH=P.FH,warn=[];
 const L={id:P.id,s,H,FH,levels:[],warn,multi:P.levels.length>1,dyn:[]};
 P.levels.forEach((lv,li)=>{
  const cx=u=>(u-lv.ox)*s, cz=u=>(u-lv.oy)*s;
  const base=li*FH, yr=L.multi?(li===0?[-5,2.0]:[2.0,99]):[-5,99];
  const T=(P.t||0.15)*s;
  const out={name:lv.name,base,yr,rooms:[],pieces:[],colliders:[],openings:[],furn:[],glass:[]};
  // walls
  const walls=lv.walls.map(w=>{
   const o=w[5]||{},t=(w[4]||P.t)*s,hor=w[1]===w[3];
   const a=hor?Math.min(cx(w[0]),cx(w[2])):Math.min(cz(w[1]),cz(w[3])),b=hor?Math.max(cx(w[0]),cx(w[2])):Math.max(cz(w[1]),cz(w[3]));
   const c=hor?cz(w[1]):cx(w[0]);
   return {hor,a,b,c,t,h:o.h!==undefined?o.h:H,glass:!!o.glass,ops:[]};
  }).filter(w=>w.h>0);
  // attach openings
  lv.open.forEach(o=>{
   const w=o[3]*s; if(w<0.3)return;
   const px=cx(o[1]),pz=cz(o[2]);let best=null,bd=1e9;
   walls.forEach(W=>{
    const pa=W.hor?px:pz,pp=W.hor?pz:px,d=Math.abs(pp-W.c);
    if(pa-w/2<W.a-W.t-0.05||pa+w/2>W.b+W.t+0.05)return;
    if(d<bd&&d<=W.t*1.6+0.12){bd=d;best=W;}
   });
   if(!best){warn.push('opening '+o[0]+' @'+o[1]+','+o[2]+' has no wall');return;}
   const k=KIND[o[0]],op=o[4]||{};
   const W=best,pa=W.hor?px:pz;
   W.ops.push({kind:o[0],c:pa,w,sill:k.sill,head:Math.min(k.head,W.h),hg:op.hg||0,sw:op.sw||1});
  });
  // split walls into pieces
  const addP=(W,a0,a1,y0,y1,col)=>{
   if(a1-a0<0.005||y1-y0<0.005)return;
   const p=W.hor?{x0:a0,x1:a1,z0:W.c-W.t/2,z1:W.c+W.t/2}:{x0:W.c-W.t/2,x1:W.c+W.t/2,z0:a0,z1:a1};
   p.y0=y0;p.y1=y1;p.glass=W.glass;p.col=col;out.pieces.push(p);
   if(col&&y0<1.0)out.colliders.push([p.x0,p.z0,p.x1,p.z1,yr[0],yr[1]]);
  };
  walls.forEach(W=>{
   const e=W.glass?0:W.t/2;let cur=W.a-e;
   W.ops.sort((p,q)=>p.c-q.c).forEach(o=>{
    const lo=Math.max(cur,o.c-o.w/2),hi=o.c+o.w/2;
    addP(W,cur,lo,0,W.h,true);
    if(o.sill>0)addP(W,lo,hi,0,o.sill,true);
    if(o.head<W.h)addP(W,lo,hi,o.head,W.h,false);
    const mid=W.hor?{x:o.c,z:W.c}:{x:W.c,z:o.c};
    out.openings.push({kind:o.kind,x:mid.x,z:mid.z,w:o.w,hor:W.hor,t:W.t,sill:o.sill,head:o.head,hg:o.hg,sw:o.sw,wh:W.h});
    if(o.kind==='w'||o.kind==='W'){ // windows block movement
     out.colliders.push(W.hor?[lo,W.c-W.t/2,hi,W.c+W.t/2,yr[0],yr[1]]:[W.c-W.t/2,lo,W.c+W.t/2,hi,yr[0],yr[1]]);
    }
    cur=Math.max(cur,hi);
   });
   addP(W,cur,W.b+e,0,W.h,true);
  });
  // rooms
  lv.rooms.forEach((r,ri)=>{
   const o=r[2]||{};
   const rects=r[1].map(q=>[cx(q[0]),cz(q[1]),cx(q[0]+q[2]),cz(q[1]+q[3])]);
   let area=0,big=rects[0];rects.forEach(q=>{const a=(q[2]-q[0])*(q[3]-q[1]);area+=a;if(a>(big[2]-big[0])*(big[3]-big[1]))big=q;});
   out.rooms.push({name:r[0],rects,opts:o,out:!!o.out,void:!!o.void,roof:!!o.roof,floor:o.floor||'wood',info:o.info||'',area,big,
    w:big[2]-big[0],d:big[3]-big[1],cx:(big[0]+big[2])/2,cz:(big[1]+big[3])/2,level:li,spot:o.spot||null});
  });
  out.nWall=out.colliders.length;
  // furniture
  // keep doorways clear: drop furniture that sits in a doorway approach zone
  const zones=out.openings.filter(o=>o.kind!=='w'&&o.kind!=='W').map(o=>o.hor?[o.x-o.w/2,o.z-.55,o.x+o.w/2,o.z+.55]:[o.x-.55,o.z-o.w/2,o.x+.55,o.z+o.w/2]);
  L.pruned=L.pruned||[];
  lv.furn=lv.furn.filter(f=>{const q=[Math.min(cx(f[1]),cx(f[3])),Math.min(cz(f[2]),cz(f[4])),Math.max(cx(f[1]),cx(f[3])),Math.max(cz(f[2]),cz(f[4]))];
   if(f[0]==='rug'||f[0]==='car'||f[0]==='palm'||f[0]==='bush'||f[0]==='pool'||f[0]==='spa')return true;
   const hit=zones.some(z=>q[0]<z[2]&&q[2]>z[0]&&q[1]<z[3]&&q[3]>z[1]);if(hit)L.pruned.push('L'+li+' '+f[0]+' '+q.map(v=>v.toFixed(1)).join(','));return !hit;});
  const items0=lv.furn.map(f=>({type:f[0],x0:Math.min(cx(f[1]),cx(f[3])),x1:Math.max(cx(f[1]),cx(f[3])),z0:Math.min(cz(f[2]),cz(f[4])),z1:Math.max(cz(f[2]),cz(f[4])),facing:f[5]||'s',o:f[6]||{},solid:!NONSOLID.has(f[0])}));
  const env={pieces:out.pieces,openings:out.openings,rooms:out.rooms,H,opts:P.opts||{}};
  let itemsP=items0;if(A_place()&&A_place().plan&&!(P.noPlan)){const pl=A_place().plan(items0,env);itemsP=pl.items;(L.planLog=L.planLog||[]).push(...pl.log.map(m=>(P.levels.length>1?lv.name+': ':'')+m));}
  const rs=A_place()?A_place().resolve(itemsP,env):{items:itemsP,log:[]};
  (L.placeLog=L.placeLog||[]).push(...rs.log.map(m=>(L.levels.length>1||P.levels.length>1?lv.name+': ':'')+m));
  out.audit=A_place()?A_place().audit(rs.items,env):[];
  rs.items.forEach(it=>{
   const x0=it.x0,x1=it.x1,z0=it.z0,z1=it.z1,type=it.type,o=it.o,solid=it.solid;
   out.furn.push({type,x0,z0,x1,z1,facing:it.facing,o,solid});
   if(solid&&type!=='pool'&&type!=='spa'&&!(type==='bush'&&false)){
    const pad=type==='palm'?-0.15:(type==='chair'&&!o.arm&&!o.stool?-0.09:0);
    out.colliders.push([x0-pad,z0-pad,x1+pad,z1+pad,yr[0],yr[1]]);
   }
   if(type==='pool'||type==='spa')out.colliders.push([x0,z0,x1,z1,yr[0],yr[1]]);
  });
  L.levels.push(out);
 });
 L.report=[];L.levels.forEach(l=>(l.audit||[]).forEach(m=>L.report.push((L.levels.length>1?l.name+' · ':'')+m)));
 // stairs
 L.stairs=[];
 if(P.stairs){
  const lv=P.levels[0],cx=u=>(u-lv.ox)*s,cz=u=>(u-lv.oy)*s;
  P.stairs.forEach(st=>{
   const r=st.r,q={x0:cx(r[0]),z0:cz(r[1]),x1:cx(r[2]),z1:cz(r[3])};
   if(st.h!==undefined){q.h=st.h;}
   else{q.ax=st.ax;q.a=[cx(st.a[0]),st.a[1]];q.b=[cx(st.b[0]),st.b[1]];}
   L.stairs.push(q);
   const mn=st.h!==undefined?st.h:Math.min(st.a[1],st.b[1]);
   if(mn>=1)L.levels[0].colliders.push([q.x0,q.z0,q.x1,q.z1,-5,0.9]);
  });
  if(P.link){const l=P.link;L.link={from:[cx(l.from[0]),cz(l.from[1])],via:l.via.map(v=>[cx(v[0]),cz(v[1])]),to:[cx(l.to[0]),cz(l.to[1])]};}
 }
 // bounds (building)
 let bx0=1e9,bz0=1e9,bx1=-1e9,bz1=-1e9;
 L.levels.forEach(lv=>{lv.pieces.forEach(p=>{bx0=Math.min(bx0,p.x0);bz0=Math.min(bz0,p.z0);bx1=Math.max(bx1,p.x1);bz1=Math.max(bz1,p.z1);});
  lv.rooms.forEach(r=>r.rects.forEach(q=>{bx0=Math.min(bx0,q[0]);bz0=Math.min(bz0,q[1]);bx1=Math.max(bx1,q[2]);bz1=Math.max(bz1,q[3]);}));});
 L.bounds={x0:bx0,z0:bz0,x1:bx1,z1:bz1};
 const sb=P.bounds;L.site=sb?{x0:sb[0]*s,z0:sb[1]*s,x1:sb[2]*s,z1:sb[3]*s}:{x0:bx0-6,z0:bz0-6,x1:bx1+6,z1:bz1+6};
 if(P.levels[0].ox||P.levels[0].oy){}
 L.area=L.levels.reduce((a,lv)=>a+lv.rooms.filter(r=>!r.out&&!r.void).reduce((b,r)=>b+r.area,0),0);
 L.outArea=L.levels.reduce((a,lv)=>a+lv.rooms.filter(r=>r.out).reduce((b,r)=>b+r.area,0),0);
 L.roomList=[];L.levels.forEach((lv,li)=>lv.rooms.forEach(r=>{if(!r.void||true)L.roomList.push(r);}));
 L.findRoom=n=>L.roomList.find(r=>r.name===n);
 // collision helpers
 L.hit=(x,z,y,r,li)=>{
  const lvl=li!==undefined?li:L.levelOf(y);const all=L.levels[lvl].colliders;
  for(let i=0;i<all.length;i++){const c=all[i];if(y<c[4]||y>c[5])continue;
   const nx=Math.max(c[0],Math.min(x,c[2])),nz=Math.max(c[1],Math.min(z,c[3])),dx=x-nx,dz=z-nz;if(dx*dx+dz*dz<r*r)return true;}
  for(let i=0;i<L.dyn.length;i++){const d=L.dyn[i];if(!d.on||d.li!==lvl)continue;const c=d.c,nx=Math.max(c[0],Math.min(x,c[2])),nz=Math.max(c[1],Math.min(z,c[3])),dx=x-nx,dz=z-nz;if(dx*dx+dz*dz<r*r)return true;}
  const sb=L.site;if(x<sb.x0+r||x>sb.x1-r||z<sb.z0+r||z>sb.z1-r)return true;
  return false;};
 L.groundAt=(x,z,y)=>{
  let best=null,bd=9;
  for(const q of L.stairs){
   if(x<q.x0||x>q.x1||z<q.z0||z>q.z1)continue;
   let h;if(q.h!==undefined)h=q.h;else{const t=(x-q.a[0])/(q.b[0]-q.a[0]);if(t<0||t>1)continue;h=q.a[1]+(q.b[1]-q.a[1])*t;}
   const d=Math.abs(h-y);if(d<=0.55&&d<bd){bd=d;best=h;}
  }
  if(best!==null)return best;
  return L.multi&&y>2.0?FH:0;};
 L.levelOf=y=>L.multi&&y>2.0?1:0;
 // walkable grid per level + room spots
 const cell=0.12,g={cell},RADG=0.24;
 g.x0=L.site.x0;g.z0=L.site.z0;g.nx=Math.ceil((L.site.x1-L.site.x0)/cell);g.nz=Math.ceil((L.site.z1-L.site.z0)/cell);
 g.cells=L.levels.map((lv,li)=>{const a=new Uint8Array(g.nx*g.nz),y=li*FH+0.1;
  for(let j=0;j<g.nz;j++)for(let i=0;i<g.nx;i++)a[j*g.nx+i]=L.hit(g.x0+(i+0.5)*cell,g.z0+(j+0.5)*cell,y,RADG,li)?0:1;return a;});
 L.grid=g;
 L.cellAt=(x,z)=>[Math.floor((x-g.x0)/cell),Math.floor((z-g.z0)/cell)];
 L.free=(x,z,li)=>{const [i,j]=L.cellAt(x,z);return i>=0&&j>=0&&i<g.nx&&j<g.nz&&g.cells[li][j*g.nx+i]===1;};
 L.nearestFree=(x,z,li,seen,rects)=>{let b=null,bd=1e9;const [ci,cj]=L.cellAt(x,z);
  for(let R=0;R<80&&!b;R++){for(let j=cj-R;j<=cj+R;j++)for(let i=ci-R;i<=ci+R;i++){
   if(i<0||j<0||i>=g.nx||j>=g.nz||g.cells[li][j*g.nx+i]!==1||(seen&&!seen[j*g.nx+i]))continue;
   const px=g.x0+(i+0.5)*cell,pz=g.z0+(j+0.5)*cell;if(rects&&!rects.some(q=>px>=q[0]&&px<=q[2]&&pz>=q[1]&&pz<=q[3]))continue;const d=(px-x)**2+(pz-z)**2;if(d<bd){bd=d;b=[px,pz];}}}
  return b;};
 L.path=(x0,z0,x1,z1,li)=>{
  const cells=g.cells[li],nx=g.nx,nz=g.nz;
  const s0=L.nearestFree(x0,z0,li),e0=L.nearestFree(x1,z1,li);if(!s0||!e0)return null;
  const [si,sj]=L.cellAt(s0[0],s0[1]),[ei,ej]=L.cellAt(e0[0],e0[1]);
  const prev=new Int32Array(nx*nz).fill(-2),q=[sj*nx+si];prev[q[0]]=-1;let h=0,found=false;
  const dirs=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
  while(h<q.length){const cur=q[h++],ci=cur%nx,cj=(cur/nx)|0;if(ci===ei&&cj===ej){found=true;break;}
   for(const d of dirs){const ni=ci+d[0],nj=cj+d[1];if(ni<0||nj<0||ni>=nx||nj>=nz)continue;const k=nj*nx+ni;
    if(prev[k]!==-2||!cells[k])continue;if(d[0]&&d[1]&&(!cells[cj*nx+ni]||!cells[nj*nx+ci]))continue;prev[k]=cur;q.push(k);}}
  if(!found)return null;
  const pts=[];let k=ej*nx+ei;while(k!==-1){pts.push([g.x0+((k%nx)+0.5)*cell,g.z0+(((k/nx)|0)+0.5)*cell]);k=prev[k];}
  pts.reverse();
  // string-pull
  const clear=(a,b)=>{const n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/0.05);for(let i=1;i<n;i++){const t=i/n;if(L.hit(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,li*FH+0.1,RADG-0.01,li))return false;}return true;};
  const res=[pts[0]];let i=0;while(i<pts.length-1){let j=pts.length-1;while(j>i+1&&!clear(pts[i],pts[j]))j--;res.push(pts[j]);i=j;}
  return res;};
 L.reach=(x0,z0,li)=>{ // set of reachable cells
  const cells=g.cells[li],nx=g.nx,nz=g.nz,s0=L.nearestFree(x0,z0,li),[si,sj]=L.cellAt(s0[0],s0[1]);
  const seen=new Uint8Array(nx*nz),q=[sj*nx+si];seen[q[0]]=1;let h=0;
  while(h<q.length){const cur=q[h++],ci=cur%nx,cj=(cur/nx)|0;
   for(const d of [[1,0],[-1,0],[0,1],[0,-1]]){const ni=ci+d[0],nj=cj+d[1];if(ni<0||nj<0||ni>=nx||nj>=nz)continue;const k=nj*nx+ni;if(seen[k]||!cells[k])continue;seen[k]=1;q.push(k);}}
  return seen;};
 L.entry=(()=>{const sp=P.spawn,lv=P.levels[0];return [(sp[0]-lv.ox)*s,(sp[1]-lv.oy)*s,sp[2]];})();
 L.seen=[null,null];
 L.seen[0]=L.reach(L.entry[0],L.entry[1],0);
 if(L.link&&L.multi)L.seen[1]=L.reach(L.link.to[0],L.link.to[1],1);
 // room spots (entry point beside a door, looking into the room)
 L.levels.forEach((lv,li)=>lv.rooms.forEach(r=>{
  if(r.spot){const sp=r.spot;r.pos=[sp[0]*s-P.levels[li].ox*s,sp[1]*s-P.levels[li].oy*s,sp[2]];
   r.pos=L.free(r.pos[0],r.pos[1],li)?r.pos:null;}
  if(!r.pos){
   const [x0,z0,x1,z1]=r.big;let cand=null,cd=1e9;
   lv.openings.forEach(o=>{
    if(o.kind==='w'||o.kind==='W')return;
    const near=o.hor?(o.x>x0-0.2&&o.x<x1+0.2&&(Math.abs(o.z-z0)<0.35||Math.abs(o.z-z1)<0.35)):(o.z>z0-0.2&&o.z<z1+0.2&&(Math.abs(o.x-x0)<0.35||Math.abs(o.x-x1)<0.35));
    if(!near)return;
    const d=Math.hypot(o.x-r.cx,o.z-r.cz);if(d<cd){cd=d;cand=o;}});
   let px=r.cx,pz=r.cz;
   if(cand){let nx=0,nz=0;if(cand.hor)nz=(r.cz>cand.z)?1:-1;else nx=(r.cx>cand.x)?1:-1;px=cand.x+nx*1.0;pz=cand.z+nz*1.0;
    if(!L.free(px,pz,li)||(L.seen[li]&&!L.seen[li][L.cellAt(px,pz)[1]*g.nx+L.cellAt(px,pz)[0]])){px=cand.x+nx*1.5;pz=cand.z+nz*1.5;}}
   else{px=r.cx-(r.w>r.d?r.w*0.3:0);pz=r.cz-(r.w>r.d?0:r.d*0.3);}
   let f=L.nearestFree(px,pz,li,L.seen[li],r.rects)||L.nearestFree(px,pz,li,L.seen[li])||L.nearestFree(px,pz,li)||[px,pz];
   r.pos=[f[0],f[1],0];
   r.pos[2]=Math.atan2(r.cx-f[0],r.cz-f[1])*180/Math.PI; // yaw: degrees; 0 faces +z
  }else if(r.pos[2]===undefined){}
 }));
 // best viewpoint: where most of the room can be seen at once (eye height), looking at the busiest direction
 const TALL=new Set(['wardrobe','shelf','fridge','partwall','rack','panel','screen','palm']);
 L.levels.forEach((lv,li)=>{
  const blockers=[];lv.pieces.forEach(p=>{if(!p.glass&&p.y0<=1.6&&p.y1>=1.6)blockers.push([p.x0,p.z0,p.x1,p.z1]);});
  lv.furn.forEach(f=>{if(TALL.has(f.type))blockers.push([f.x0,f.z0,f.x1,f.z1]);});
  lv.rooms.forEach(r=>{
   if(r.void&&li>0)return;
   if(L.stairs.length&&L.stairs.some(q=>r.big[0]<q.x1&&r.big[2]>q.x0&&r.big[1]<q.z1&&r.big[3]>q.z0))return;
   const step=Math.max(.36,Math.sqrt(r.area)/12),tstep=Math.max(.45,Math.sqrt(r.area)/10);
   let bx0=1e9,bz0=1e9,bx1=-1e9,bz1=-1e9;r.rects.forEach(q=>{bx0=Math.min(bx0,q[0]);bz0=Math.min(bz0,q[1]);bx1=Math.max(bx1,q[2]);bz1=Math.max(bz1,q[3]);});
   const nearB=blockers.filter(b=>b[0]<bx1+.5&&b[2]>bx0-.5&&b[1]<bz1+.5&&b[3]>bz0-.5);
   const hits=(ax,az,bx,bz)=>{for(const b of nearB){let t0=0,t1=1,ok=true;const dx=bx-ax,dz=bz-az;
     for(let k=0;k<2;k++){const o=k?az:ax,d=k?dz:dx,lo=k?b[1]:b[0],hi=k?b[3]:b[2];
      if(Math.abs(d)<1e-9){if(o<lo||o>hi){ok=false;break;}}else{let u=(lo-o)/d,w=(hi-o)/d;if(u>w){const t=u;u=w;w=t;}t0=Math.max(t0,u);t1=Math.min(t1,w);if(t0>t1){ok=false;break;}}}
     if(ok)return true;}return false;};
   const doors=lv.openings.filter(o=>o.kind!=='w'&&o.kind!=='W'&&o.x>bx0-.4&&o.x<bx1+.4&&o.z>bz0-.4&&o.z<bz1+.4);
   const targets=[],cands=[],y=li*FH+.1,seen=L.seen[li];
   r.rects.forEach(q=>{
    for(let z=q[1]+tstep/2;z<q[3];z+=tstep)for(let x=q[0]+tstep/2;x<q[2];x+=tstep){if(!L.hit(x,z,y,.05,li))targets.push([x,z]);}
    const mx=(q[2]-q[0])>1.8?.55:.3,mz=(q[3]-q[1])>1.8?.55:.3;for(let z=q[1]+mz;z<q[3]-.2;z+=step)for(let x=q[0]+mx;x<q[2]-.2;x+=step){if(L.hit(x,z,y,r.area>12?.62:.38,li))continue;const c=L.cellAt(x,z);if(seen&&!seen[c[1]*g.nx+c[0]])continue;cands.push([x,z]);}});
   if(!targets.length||!cands.length)return;
   let best=null,bs=-1;
   for(const c of cands){
    const vis=targets.map(t=>Math.hypot(t[0]-c[0],t[1]-c[1])<.5?true:!hits(c[0],c[1],t[0],t[1]));
    let dd=0;if(doors.length){dd=1e9;doors.forEach(o=>{dd=Math.min(dd,Math.hypot(o.x-c[0],o.z-c[1]));});}
    for(let a=0;a<360;a+=15){const yaw=a*Math.PI/180;let n=0;
     for(let i=0;i<targets.length;i++){if(!vis[i])continue;let d=Math.atan2(targets[i][0]-c[0],targets[i][1]-c[1])-yaw;while(d>Math.PI)d-=2*Math.PI;while(d<-Math.PI)d+=2*Math.PI;if(Math.abs(d)<=.62)n++;}
     const sc=n/targets.length-dd*.0006;if(sc>bs){bs=sc;best=[c[0],c[1],a>180?a-360:a];}}}
   if(best){r.pos=[best[0],best[1],best[2]];r.viewScore=bs;}
  });
 });
 L.entry=(()=>{const sp=P.spawn,lv=P.levels[0];return [(sp[0]-lv.ox)*s,(sp[1]-lv.oy)*s,sp[2]];})();
 {const rr=P.start&&L.roomList.find(q=>q.name===P.start&&!(q.void&&q.level>0));L.start=rr?[rr.pos[0],rr.pos[1],rr.pos[2],rr.level]:[L.entry[0],L.entry[1],L.entry[2],0];}
 return cache[P.id]=L;
}

/* ───────── room types (one colour language everywhere) ───────── */
const ROOM_TYPES={bed:{label:'Bedrooms',color:'#5b8def'},study:{label:'Study, theatre, gym',color:'#9b7be0'},bath:{label:'Bathrooms',color:'#27b3a6'},util:{label:'Kitchen & utility',color:'#f5a04a'},living:{label:'Living & dining',color:'#59c46f'},entry:{label:'Entry & passages',color:'#d9c08e'},out:{label:'Balconies & outdoor',color:'#8fdcec'}};
function roomType(name,out){const n=name.toLowerCase();let t='entry';
 if(/balcony|terrace|porch|patio|yard/.test(n))t='out';else if(/bath|toilet/.test(n))t='bath';else if(/kitchen|utility|laundry|wash|wine|pantry/.test(n))t='util';
 else if(/bed|suite|dress|wardrobe|closet|sleeping/.test(n))t='bed';else if(/study|office|theatre|gym/.test(n))t='study';else if(/living|dining|great|drawing|lounge/.test(n))t='living';
 else if(out)t='out';return {type:t,color:ROOM_TYPES[t].color,label:ROOM_TYPES[t].label};}
const ROOM_PAINT={
 bed:{base:'#e9eef8',accent:'#7f9fd8',sofa:'#a7b9e0',rug:'#b6c6ea',a2:'#e0a458'},
 study:{base:'#ece7f6',accent:'#8f7ccb',sofa:'#b6a7e0',rug:'#c6b8ea',a2:'#e0b458'},
 bath:{base:'#e3f3f1',accent:'#3fb0a5',sofa:'#9fd3cc',rug:'#8fd0c8',a2:'#f2c27a'},
 util:{base:'#fcefdc',accent:'#f09a4a',sofa:'#f3c58e',rug:'#f1c08a',a2:'#7aa7d6'},
 living:{base:'#e7f4e4',accent:'#5fb36f',sofa:'#8fb89a',rug:'#d8b98f',a2:'#e07a4f'},
 entry:{base:'#f6eddb',accent:'#c9a56d',sofa:'#d9c19a',rug:'#d9c3a0',a2:'#6f8fc4'},
 out:{base:'#f1ece0',accent:'#cfae7a',sofa:'#d9ccb0',rug:'#c9b48a',a2:'#4fa6a0'}};
const roomPaint=(name,out)=>ROOM_PAINT[roomType(name||'',out).type];
const rgba=(hex,al)=>{const n=parseInt(hex.slice(1),16);return 'rgba('+(n>>16)+','+((n>>8)&255)+','+(n&255)+','+al+')';};
/* ───────── 2D plan drawing (covers, minimap, floor-plan modal) ───────── */
function drawPlan(cv,P,li,opt){
 opt=opt||{};const L=buildLayout(P),lv=L.levels[li||0];
 const dpr=Math.min(2,window.devicePixelRatio||1),W=cv.clientWidth||cv.width,Hh=cv.clientHeight||cv.height;
 if(cv.width!==Math.round(W*dpr)||cv.height!==Math.round(Hh*dpr)){cv.width=Math.round(W*dpr);cv.height=Math.round(Hh*dpr);}
 const g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,Hh);
 let x0=1e9,z0=1e9,x1=-1e9,z1=-1e9;
 const ext=(a,b,c,d)=>{x0=Math.min(x0,a);z0=Math.min(z0,b);x1=Math.max(x1,c);z1=Math.max(z1,d);};
 L.levels.forEach(l=>{l.pieces.forEach(p=>ext(p.x0,p.z0,p.x1,p.z1));l.rooms.forEach(r=>{if(!r.out||opt.outdoor!==false)r.rects.forEach(q=>ext(q[0],q[1],q[2],q[3]));});});
 const pad=opt.pad!==undefined?opt.pad:16,sc=Math.min((W-pad*2)/(x1-x0),(Hh-pad*2)/(z1-z0));
 const ox=(W-(x1-x0)*sc)/2-x0*sc,oz=(Hh-(z1-z0)*sc)/2-z0*sc,X=v=>v*sc+ox,Z=v=>v*sc+oz;
 const gold=opt.line||'#D4AF70',fill=opt.fill||'rgba(212,175,112,0.07)',txt=opt.text||'#F5F1E8';
 if(opt.bg){g.fillStyle=opt.bg;g.fillRect(0,0,W,Hh);}
 lv.rooms.forEach(r=>{
  const hl=opt.hl===r.name;
  r.rects.forEach(q=>{
   g.fillStyle=opt.typeFill?rgba(roomType(r.name,r.out).color,r.void?.2:(hl||opt.hover===r.name?.9:.55)):hl?'rgba(212,175,112,0.30)':r.void?'rgba(255,255,255,0.03)':r.out?'rgba(120,150,110,0.10)':fill;
   g.fillRect(X(q[0]),Z(q[1]),(q[2]-q[0])*sc,(q[3]-q[1])*sc);
   if(hl&&opt.hlStroke){g.strokeStyle=opt.hlStroke;g.lineWidth=2.5;g.strokeRect(X(q[0])+1,Z(q[1])+1,(q[2]-q[0])*sc-2,(q[3]-q[1])*sc-2);}});
 });
 // stairs
 if(L.stairs.length&&opt.stairs!==false){g.strokeStyle='rgba(212,175,112,0.55)';g.lineWidth=1;
  L.stairs.forEach(q=>{if(q.h!==undefined){return;}const n=10;for(let i=0;i<=n;i++){const t=i/n,xx=q.a[0]+(q.b[0]-q.a[0])*t;g.beginPath();g.moveTo(X(xx),Z(q.z0));g.lineTo(X(xx),Z(q.z1));g.stroke();}});}
 // furniture
 if(opt.furn!==false){g.strokeStyle=opt.furnLine||'rgba(245,241,232,0.28)';g.lineWidth=1;
  lv.furn.forEach(f=>{if(f.type==='bush'||f.type==='palm'){g.beginPath();g.arc(X((f.x0+f.x1)/2),Z((f.z0+f.z1)/2),Math.max(2,Math.min(f.x1-f.x0,f.z1-f.z0)*sc*0.45),0,6.3);g.stroke();return;}
   if(f.type==='pool'||f.type==='spa'){g.fillStyle='rgba(90,170,200,0.28)';g.fillRect(X(f.x0),Z(f.z0),(f.x1-f.x0)*sc,(f.z1-f.z0)*sc);return;}
   g.strokeRect(X(f.x0),Z(f.z0),(f.x1-f.x0)*sc,(f.z1-f.z0)*sc);});}
 // walls
 lv.pieces.forEach(p=>{if(p.y0>1.0)return;
  if(p.glass){g.strokeStyle='rgba(120,190,220,0.8)';g.lineWidth=1.2;g.strokeRect(X(p.x0),Z(p.z0),Math.max(1,(p.x1-p.x0)*sc),Math.max(1,(p.z1-p.z0)*sc));return;}
  g.fillStyle=gold;g.fillRect(X(p.x0),Z(p.z0),Math.max(1.2,(p.x1-p.x0)*sc),Math.max(1.2,(p.z1-p.z0)*sc));});
 // openings
 lv.openings.forEach(o=>{
  const h=o.hor;
  if(o.kind==='w'||o.kind==='W'||o.kind==='s'){g.strokeStyle='#7fc4e0';g.lineWidth=2;g.beginPath();
   if(h){g.moveTo(X(o.x-o.w/2),Z(o.z));g.lineTo(X(o.x+o.w/2),Z(o.z));}else{g.moveTo(X(o.x),Z(o.z-o.w/2));g.lineTo(X(o.x),Z(o.z+o.w/2));}g.stroke();}
  else if(o.kind==='d'&&sc*o.w>6){g.strokeStyle='rgba(245,241,232,0.55)';g.lineWidth=1;g.beginPath();
   const r=o.w*sc;if(h){g.moveTo(X(o.x-o.w/2),Z(o.z));g.arc(X(o.x-o.w/2),Z(o.z),r,0,-Math.PI/2*o.sw,o.sw>0);}else{g.moveTo(X(o.x),Z(o.z-o.w/2));g.arc(X(o.x),Z(o.z-o.w/2),r,Math.PI/2,0,o.sw<0);}g.stroke();}
 });
 // labels
 if(opt.labels){
  g.textAlign='center';g.textBaseline='middle';
  lv.rooms.forEach(r=>{
   if(r.void&&li>0&&false)return;
   let fs=Math.max(8,Math.min(opt.fs||12,Math.sqrt(r.w*r.d)*sc*0.2));if(opt.fit){fs=Math.min(fs,(r.w*sc*0.92)/(r.name.length*0.64));if(fs<7)return;}
   g.font='600 '+fs+'px Inter,system-ui,sans-serif';g.fillStyle=txt;
   const px=X(r.cx),pz=Z(r.cz);
   if(!opt.fit&&r.w*sc<fs*r.name.length*0.5&&r.d*sc<fs*5)return;
   g.fillText(r.name.toUpperCase(),px,pz-(opt.dims?fs*0.6:0));
   if(opt.dims){g.font='400 '+(fs*0.82)+'px Inter,system-ui,sans-serif';g.fillStyle=opt.dimColor||'rgba(212,175,112,0.9)';g.fillText((r.w).toFixed(1)+' × '+(r.d).toFixed(1)+' m'+(opt.approx?' ≈':''),px,pz+fs*0.65);}
  });}
 // visited ticks
 if(opt.visited)lv.rooms.forEach(r=>{if(r.void||!opt.visited.has(r.name+'|'+(li||0)))return;const q=r.big,tx=X(q[0])+9,tz=Z(q[1])+9;if((q[2]-q[0])*sc<24||(q[3]-q[1])*sc<24)return;
  g.fillStyle='#1f9d55';g.beginPath();g.arc(tx,tz,7,0,6.3);g.fill();g.strokeStyle='#fff';g.lineWidth=1.8;g.beginPath();g.moveTo(tx-3.2,tz);g.lineTo(tx-.8,tz+2.6);g.lineTo(tx+3.4,tz-2.6);g.stroke();});
 // player
 if(opt.player){const p=opt.player;g.save();g.translate(X(p.x),Z(p.z));
  g.rotate(-p.yaw+Math.PI);g.fillStyle='rgba(229,40,60,0.40)';g.beginPath();g.moveTo(0,0);g.arc(0,0,22,-Math.PI/2-0.6,-Math.PI/2+0.6);g.closePath();g.fill();g.rotate(p.yaw-Math.PI);g.fillStyle='#e5283c';g.strokeStyle='#fff';g.lineWidth=1.5;g.beginPath();g.arc(0,0,5.5,0,6.3);g.fill();g.stroke();g.restore();}
 return {sc,ox,oz,toM:(px,py)=>[(px-ox)/sc,(py-oz)/sc]};
}
window.AURUM.roomType=roomType;window.AURUM.roomPaint=roomPaint;window.AURUM.ROOM_TYPES=ROOM_TYPES;window.AURUM.buildLayout=buildLayout;window.AURUM.drawPlan=drawPlan;
})();
