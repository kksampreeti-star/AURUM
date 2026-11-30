/* AURUM — architectural audit. Checks the floor plan itself (before any furniture): room sizes, overlaps, gaps, connectivity,
   door/window sanity, ventilation, adjacency rules, areas. AURUM.arch.audit(L) → {errors, warns, info, graph} */
(function(){
const A=window.AURUM,arch={};
const MIN={bed:[2.4,7.5],living:[2.8,10],util:[1.5,4],bath:[1.1,2.2],study:[2.0,5],entry:[.9,0],out:[1.0,2.0]};
const rn=r=>A.roomType(r.name,r.out).type;
function audit(L){
 const err=[],warn=[],info=[];const E=(m)=>err.push(m),W=(m)=>warn.push(m);let footprint=0,roomsArea=0;const graph={};
 L.levels.forEach((lv,li)=>{
  const pre=L.levels.length>1?lv.name+' · ':'';
  const rooms=lv.rooms.filter(r=>!r.void);
  const at=(x,z)=>{let b=null;for(const r of rooms)if(r.rects.some(q=>x>=q[0]&&x<=q[2]&&z>=q[1]&&z<=q[3])){if(!b||(b.out&&!r.out))b=r;}return b;};
  /* 1 · room sizes */
  rooms.forEach(r=>{const t=rn(r),m=MIN[t];roomsArea+=r.area;if(!m)return;
   r.rects.forEach(q=>{});const s=r.rects.length===1?Math.min(r.w,r.d):Math.min(...r.rects.map(q=>Math.min(q[2]-q[0],q[3]-q[1])));
   const isPass=/passage|gallery|foyer|staircase|hall|dress|wardrobe|closet|wash|toilet|laundry|utility/i.test(r.name);
   if(!isPass&&!r.out&&(Math.min(r.w,r.d)<m[0]-.01&&r.rects.length===1||r.area<m[1]-.01))W(pre+r.name+': small for a '+t+' room ('+r.w.toFixed(1)+'×'+r.d.toFixed(1)+' m, '+r.area.toFixed(1)+' m²)');
   if(/passage|gallery/i.test(r.name)&&Math.min(r.w,r.d)>2.2)W(pre+r.name+': passage is '+Math.min(r.w,r.d).toFixed(1)+' m wide — oversized for circulation');
   if(Math.max(r.w,r.d)/Math.min(r.w,r.d)>3.4&&!isPass&&!r.out&&r.rects.length===1)W(pre+r.name+': very narrow proportions ('+(Math.max(r.w,r.d)/Math.min(r.w,r.d)).toFixed(1)+':1)');});
  /* 2 · overlaps between rooms */
  for(let i=0;i<rooms.length;i++)for(let j=i+1;j<rooms.length;j++){let ov=0;rooms[i].rects.forEach(a=>rooms[j].rects.forEach(b=>{const w=Math.min(a[2],b[2])-Math.max(a[0],b[0]),h=Math.min(a[3],b[3])-Math.max(a[1],b[1]);if(w>.02&&h>.02)ov+=w*h;}));
   if(ov>.05)E(pre+'rooms "'+rooms[i].name+'" and "'+rooms[j].name+'" overlap by '+ov.toFixed(2)+' m²');}
  /* 3 · gaps: cells enclosed on all four sides by rooms/walls but belonging to nothing */
  const wr=lv.pieces.filter(p=>p.col&&p.y0<1.2).map(p=>[p.x0,p.z0,p.x1,p.z1]);
  const all=rooms.flatMap(r=>r.rects),bx0=Math.min(...all.map(q=>q[0])),bz0=Math.min(...all.map(q=>q[1])),bx1=Math.max(...all.map(q=>q[2])),bz1=Math.max(...all.map(q=>q[3]));
  const g=.15,nx=Math.ceil((bx1-bx0)/g),nz=Math.ceil((bz1-bz0)/g);const kind=new Uint8Array(nx*nz);
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const x=bx0+(i+.5)*g,z=bz0+(j+.5)*g;kind[j*nx+i]=at(x,z)?1:wr.some(w=>x>=w[0]&&x<=w[2]&&z>=w[1]&&z<=w[3])?2:0;}
  let gap=0,gb=[9e9,9e9,-9e9,-9e9];const cand=new Uint8Array(nx*nz);const enc=(i,j,di,dj)=>{for(let k=1;k<400;k++){const a=i+di*k,b=j+dj*k;if(a<0||b<0||a>=nx||b>=nz)return false;if(kind[b*nx+a])return true;}return false;};
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++)if(!kind[j*nx+i]&&enc(i,j,1,0)&&enc(i,j,-1,0)&&enc(i,j,0,1)&&enc(i,j,0,-1))cand[j*nx+i]=1;
  for(let j=2;j<nz-2;j++)for(let i=2;i<nx-2;i++){let all4=true;for(let a=-2;a<=2&&all4;a++)for(let b=-2;b<=2;b++)if(!cand[(j+b)*nx+i+a]){all4=false;break;}if(all4){gap+=g*g;const x=bx0+i*g,z=bz0+j*g;gb=[Math.min(gb[0],x),Math.min(gb[1],z),Math.max(gb[2],x),Math.max(gb[3],z)];}}
  if(gap>1.2)W(pre+'about '+gap.toFixed(1)+' m² of enclosed floor belongs to no room (gap or void) around x '+gb[0].toFixed(1)+'–'+gb[2].toFixed(1)+', z '+gb[1].toFixed(1)+'–'+gb[3].toFixed(1));
  footprint+=(bx1-bx0)*(bz1-bz0);
  /* 4 · openings → connectivity */
  const nb=(o)=>{const e=.5;const a=o.hor?at(o.x,o.z-e):at(o.x-e,o.z),b=o.hor?at(o.x,o.z+e):at(o.x+e,o.z);return [a,b];};
  const adj=new Map();rooms.forEach(r=>adj.set(r,new Set()));let entrance=[];
  const spans={};
  lv.openings.forEach((o,k)=>{const [a,b]=nb(o);const isW=o.kind==='w'||o.kind==='W';
   /* widths */
   if(!isW){const lim=o.kind==='d'?[.7,1.3]:[.7,5];if(o.w<lim[0]-.01||o.w>lim[1]+.01)W(pre+'door at ('+o.x.toFixed(1)+','+o.z.toFixed(1)+') is '+o.w.toFixed(2)+' m wide');}
   if(isW){if(!(a&&a.out===false&&(!b||b.out))&&!(b&&b.out===false&&(!a||a.out))&&!(a&&b&&a.out!==b.out)&&!(a&&b&&a!==b&&false))if(a&&b&&!a.out&&!b.out)W(pre+'window at ('+o.x.toFixed(1)+','+o.z.toFixed(1)+') sits between "'+a.name+'" and "'+b.name+'" (interior wall)');return;}
   if(a&&b&&a!==b){adj.get(a)&&adj.get(a).add(b);adj.get(b)&&adj.get(b).add(a);o.rooms=[a,b];}
   else if(a||b){const r=a||b;if(!r.out||/porch|yard/i.test(r.name))entrance.push(r);o.rooms=[r];}
   else W(pre+'opening at ('+o.x.toFixed(1)+','+o.z.toFixed(1)+') connects nothing');
   const key=(o.hor?'h'+o.z.toFixed(1):'v'+o.x.toFixed(1));(spans[key]=spans[key]||[]).push([o.hor?o.x-o.w/2:o.z-o.w/2,o.hor?o.x+o.w/2:o.z+o.w/2,o]);});
  Object.values(spans).forEach(s=>{s.sort((p,q)=>p[0]-q[0]);for(let i=1;i<s.length;i++)if(s[i][0]<s[i-1][1]-.02)E(pre+'two openings overlap on the same wall near ('+s[i][2].x.toFixed(1)+','+s[i][2].z.toFixed(1)+')');});
  lv.openings.filter(o=>o.kind==='d').forEach(o=>{const [a,b]=nb(o);if(a&&b&&a===b)W(pre+'door at ('+o.x.toFixed(1)+','+o.z.toFixed(1)+') opens within a single room ('+a.name+')');
   if(!a&&!b)E(pre+'door at ('+o.x.toFixed(1)+','+o.z.toFixed(1)+') leads nowhere');});
  /* door swings must not hit each other */
  const sw=lv.openings.filter(o=>o.kind==='d').map(o=>{const w=o.w-.045;return o.hor?[o.x-o.w/2,o.z-w*((o.sw||1)>0?0:1),o.x+o.w/2,o.z+w*((o.sw||1)>0?1:0)]:[o.x-w*((o.sw||1)>0?0:1),o.z-o.w/2,o.x+w*((o.sw||1)>0?1:0),o.z+o.w/2];});
  for(let i=0;i<sw.length;i++)for(let j=i+1;j<sw.length;j++){const a=sw[i],b=sw[j],w=Math.min(a[2],b[2])-Math.max(a[0],b[0]),h=Math.min(a[3],b[3])-Math.max(a[1],b[1]);if(w>.25&&h>.25)W(pre+'door swings collide near ('+((a[0]+a[2])/2).toFixed(1)+','+((a[1]+a[3])/2).toFixed(1)+')');}
  /* connectivity (per level graph) */
  const key=r=>pre+r.name;rooms.forEach(r=>{graph[key(r)]=[...adj.get(r)].map(key);});
  /* open-plan adjacency: rooms that touch (≤0.6 m apart over ≥0.8 m) with no wall between them */
  for(let i=0;i<rooms.length;i++)for(let j=i+1;j<rooms.length;j++){let hit=false;rooms[i].rects.forEach(a=>rooms[j].rects.forEach(b=>{if(hit)return;
    const ox=Math.min(a[2],b[2])-Math.max(a[0],b[0]),oz=Math.min(a[3],b[3])-Math.max(a[1],b[1]);
    if(ox>=.8&&oz<=0&&oz>-.7){const x=(Math.max(a[0],b[0])+Math.min(a[2],b[2]))/2,z=(Math.min(a[3],b[3])+Math.max(a[1],b[1]))/2;let free=0;for(let t=-.4;t<=.4;t+=.2)if(!wr.some(w=>x+t>=w[0]&&x+t<=w[2]&&z>=w[1]&&z<=w[3]))free++;if(free>=3)hit=true;}
    if(oz>=.8&&ox<=0&&ox>-.7){const z=(Math.max(a[1],b[1])+Math.min(a[3],b[3]))/2,x=(Math.min(a[2],b[2])+Math.max(a[0],b[0]))/2;let free=0;for(let t=-.4;t<=.4;t+=.2)if(!wr.some(w=>x>=w[0]&&x<=w[2]&&z+t>=w[1]&&z+t<=w[3]))free++;if(free>=3)hit=true;}}));
   if(hit){adj.get(rooms[i]).add(rooms[j]);adj.get(rooms[j]).add(rooms[i]);}}
  lv._entrance=entrance;lv._adj=adj;lv._rooms=rooms;lv._at=at;
  /* 5 · ventilation / daylight */
  rooms.forEach(r=>{const t=rn(r);if(r.out||/staircase|passage|gallery|foyer|hall|parking|garage|dress|wardrobe|closet|cellar|utility|laundry|wash|pooja|toilet|bath|spa|gym|theatre/i.test(r.name)&&!/toilet|bath/i.test(r.name))return;
   const wins=lv.openings.filter(o=>{if(o.kind==='d'||o.kind==='o')return false;const [a,b]=nb(o);return a===r||b===r;});
   const exits=lv.openings.filter(o=>o.kind==='s'&&(()=>{const [a,b]=nb(o);return (a===r&&b&&b.out)||(b===r&&a&&a.out);})());
   const glass=wins.reduce((s,o)=>s+o.w*((o.head||2.1)-(o.sill||.9)),0)+exits.reduce((s,o)=>s+o.w*2.1,0);
   if(!wins.length&&!exits.length&&!(lv.name&&false))W(pre+r.name+': no window or outdoor opening (no daylight / ventilation)');
   else if(!/toilet|bath/i.test(r.name)&&r.area>6&&glass<r.area*.08)W(pre+r.name+': little glazing ('+Math.round(glass/r.area*100)+'% of floor area)');});
 });
 /* cross-level: connectivity from entrance(s) */
 L.levels.forEach((lv,li)=>{const pre=L.levels.length>1?lv.name+' · ':'';const rooms=lv._rooms,adj=lv._adj;if(!rooms.length)return;
  let seeds=lv._entrance.concat(rooms.filter(r=>r.out&&/porch|yard|parking|garage|entrance/i.test(r.name)));
  if(li>0&&L.levels.length>1)seeds=rooms.slice(0,1);
  if(!seeds.length){seeds=rooms.slice(0,1);W(pre+'no external entrance found on this level');}
  const seen=new Set(seeds);const q=seeds.slice();while(q.length){const r=q.pop();adj.get(r).forEach(n=>{if(!seen.has(n)){seen.add(n);q.push(n);}});}
  rooms.forEach(r=>{if(!seen.has(r)&&!/staircase/i.test(r.name))E(pre+r.name+': cannot be reached from any entrance (isolated room)');});
  /* adjacency rules */
  rooms.forEach(r=>{const t=rn(r),nbs=[...adj.get(r)];const types=nbs.map(n=>rn(n));
   if(/toilet|bath|wc/i.test(r.name)&&!/master|attached/i.test(r.name)){const bad=nbs.filter(n=>/kitchen|dining|living|drawing|great/i.test(n.name));if(bad.length)W(pre+r.name+': opens directly into '+bad.map(n=>n.name).join(', '));}
   if(t==='bed'&&nbs.some(n=>/kitchen/i.test(n.name)))W(pre+r.name+': opens straight into the kitchen');
   if(t==='bed'&&!nbs.length)E(pre+r.name+': bedroom has no door');});
  info.push(pre+rooms.length+' rooms, '+rooms.reduce((s,r)=>s+r.area,0).toFixed(0)+' m² of room area');});
 return {errors:err,warns:warn,info,graph};
}
function P_link(L){return !!L.link||L.levels.length>1;}
arch.audit=audit;A.arch=arch;
})();
