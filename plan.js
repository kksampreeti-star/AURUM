/* AURUM — room planner. Designs living rooms and bedrooms from the plan geometry BEFORE the 3D scene is built:
   generate many candidate arrangements, reject any with collisions / blocked doors / bad orientation, score the rest, keep the best. */
(function(){
const A=window.AURUM,P=A.place,C=P.core;
const VEC={s:[0,1],n:[0,-1],e:[1,0],w:[-1,0]};
const faceOf=v=>v[0]>.5?'e':v[0]<-.5?'w':v[1]>.5?'s':'n';
const area=f=>(f.x1-f.x0)*(f.z1-f.z0);
const mk=(type,r,facing,o)=>({type,x0:Math.min(r[0],r[2]),z0:Math.min(r[1],r[3]),x1:Math.max(r[0],r[2]),z1:Math.max(r[1],r[3]),facing,o:o||{},solid:!['rug'].includes(type),planned:true});
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const inRect=(c,q)=>c[0]>=q[0]&&c[0]<=q[2]&&c[1]>=q[1]&&c[1]<=q[3];
function segHits(a,b,r){ // segment a→b crosses rect r
 let t0=0,t1=1;const d=[b[0]-a[0],b[1]-a[1]];
 for(let k=0;k<2;k++){const lo=r[k],hi=r[k+2];if(Math.abs(d[k])<1e-9){if(a[k]<lo||a[k]>hi)return false;}else{let u=(lo-a[k])/d[k],v=(hi-a[k])/d[k];if(u>v)[u,v]=[v,u];t0=Math.max(t0,u);t1=Math.min(t1,v);if(t0>t1)return false;}}
 return true;}
function frame(B,side){const inw={n:[0,1],s:[0,-1],w:[1,0],e:[-1,0]}[side],lat=side==='n'||side==='s'?[1,0]:[0,1];
 const wp=c=>side==='n'?[c,B[1]]:side==='s'?[c,B[3]]:side==='w'?[B[0],c]:[B[2],c];
 const span=lat[0]?[B[0],B[2]]:[B[1],B[3]],depth=lat[0]?B[3]-B[1]:B[2]-B[0];
 const rect=(a0,a1,c0,c1)=>{const p=wp(c0),q=wp(c1);return [p[0]+inw[0]*a0+(lat[0]?0:0),p[1]+inw[1]*a0,q[0]+inw[0]*a1,q[1]+inw[1]*a1];};
 return {inw,lat,wp,span,depth,rect};}
const run=(items,env,idx)=>{const room0=items.map(f=>C.roomOf(f,env));let n=0;idx.forEach(i=>{n+=C.issues(items,i,env,room0).length;});return n;};
function openingsOn(env,B,side,c0,c1){const L=[];const tol=.35;
 env.openings.forEach(o=>{const hor=o.hor;const onN=hor&&Math.abs(o.z-B[1])<tol,onS=hor&&Math.abs(o.z-B[3])<tol,onW=!hor&&Math.abs(o.x-B[0])<tol,onE=!hor&&Math.abs(o.x-B[2])<tol;
  const on=side==='n'?onN:side==='s'?onS:side==='w'?onW:onE;if(!on)return;const c=hor?o.x:o.z;if(c+o.w/2>c0&&c-o.w/2<c1)L.push(o);});return L;}

/* 60 cm-wide walking path between every doorway of the room (and through it) must survive the layout */
function connected(items,env,room){
 const rr=room.rects,x0=Math.min(...rr.map(q=>q[0])),z0=Math.min(...rr.map(q=>q[1])),x1=Math.max(...rr.map(q=>q[2])),z1=Math.max(...rr.map(q=>q[3])),g=.12,nx=Math.ceil((x1-x0)/g),nz=Math.ceil((z1-z0)/g),RAD=.27;
 const solid=items.filter(f=>f.solid&&!/^(rug|panel|screen)$/.test(f.type)&&!(f.type==='plant'));
 const free=new Uint8Array(nx*nz);
 for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const x=x0+(i+.5)*g,z=z0+(j+.5)*g;if(!rr.some(q=>x>=q[0]&&x<=q[2]&&z>=q[1]&&z<=q[3]))continue;
  if(env.W.some(w=>x>w[0]-RAD&&x<w[2]+RAD&&z>w[1]-RAD&&z<w[3]+RAD))continue;
  if(solid.some(f=>x>f.x0-RAD&&x<f.x1+RAD&&z>f.z0-RAD&&z<f.z1+RAD))continue;free[j*nx+i]=1;}
 const seeds=[];
 env.openings.forEach(o=>{if(o.kind==='w'||o.kind==='W')return;const c=[o.x,o.z];const near=rr.some(q=>c[0]>=q[0]-.4&&c[0]<=q[2]+.4&&c[1]>=q[1]-.4&&c[1]<=q[3]+.4);if(!near)return;
  let best=null,bd=9;for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){if(!free[j*nx+i])continue;const d=Math.hypot(x0+(i+.5)*g-c[0],z0+(j+.5)*g-c[1]);if(d<bd){bd=d;best=[i,j];}}
  if(best&&bd<1.0)seeds.push(best);else seeds.push(null);});
 if(!seeds.length)return true;if(seeds.some(s=>!s))return false;
 const seen=new Uint8Array(nx*nz),q=[seeds[0][1]*nx+seeds[0][0]];seen[q[0]]=1;
 for(let h=0;h<q.length;h++){const k=q[h],i=k%nx,j=(k-i)/nx;for(const [a,b] of [[1,0],[-1,0],[0,1],[0,-1]]){const ii=i+a,jj=j+b;if(ii<0||jj<0||ii>=nx||jj>=nz)continue;const kk=jj*nx+ii;if(free[kk]&&!seen[kk]){seen[kk]=1;q.push(kk);}}}
 return seeds.every(s=>seen[s[1]*nx+s[0]]);}
const FRD={wardrobe:.7,dresser:.55,counter:.8,fridge:.75,desk:.5,shelf:.4,washer:.65,island:.8};
/* a planned piece must never sit inside the working zone (door / drawer swing) of storage or appliances */
function blocksFront(test,cand,env){for(const f of test){if(cand.includes(f))continue;const d=FRD[f.type];if(!d)continue;const r=P.frontRect(f,d,.05);
  for(const c of cand){if(c.type==='rug')continue;if(r[0]<c.x1-.02&&r[2]>c.x0+.02&&r[1]<c.z1-.02&&r[3]>c.z0+.02)return true;}}return false;}/* ───────── living room ───────── */
function planLiving(items,env,room,log){
 const mine=items.filter(f=>C.roomOf(f,env)===room);
 const sofas=mine.filter(f=>f.type==='sofa'),tvs=mine.filter(f=>f.type==='tv');
 if(!sofas.length&&!tvs.length)return items;
 const B=room.big;if(room.area<9||(B[2]-B[0])<2.6||(B[3]-B[1])<2.6)return items;
 const rm=new Set(mine.filter(f=>f.type==='sofa'||f.type==='tv'||f.type==='rug'||(f.type==='table'&&f.o&&f.o.low)||(f.type==='chair'&&f.o&&f.o.arm)));
 const base=items.filter(f=>!rm.has(f));
 const main=sofas.slice().sort((a,b)=>area(b)-area(a))[0];
 const sofaO=main?Object.assign({},main.o):{},tvO=tvs[0]?Object.assign({},tvs[0].o):{},tblF=mine.find(f=>f.type==='table'&&f.o&&f.o.low),armF=mine.find(f=>f.type==='chair'&&f.o&&f.o.arm),rugF=mine.find(f=>f.type==='rug');
 const longOf=f=>Math.max(f.x1-f.x0,f.z1-f.z0);
 let sl=main?clamp(longOf(main),1.8,2.6):2.1;const tw=tvs[0]?clamp(longOf(tvs[0]),1.0,1.5):1.2;
 let best=null,tested=0;
 for(const shrink of [1,.9,.82]){
  for(const side of ['n','s','w','e']){const F=frame(B,side);const Lw=F.span[1]-F.span[0];if(Lw<tw+.8)continue;
   for(const off of [0,-.18,.18,-.32,.32]){const c=(F.span[0]+F.span[1])/2+off*Lw;
    for(const vd of [2.2,2.6,3.0,3.4,3.8]){
     const S=sl*shrink,sd=.9*Math.max(shrink,.9),tvD=.32;if(tvD+vd+sd>F.depth-.15)continue;
     for(const arms of [2,1,0].filter(a=>a<=((env.opts&&env.opts.maxArms!=null)?env.opts.maxArms:2))){
      for(const armSide of arms===1?[-1,1]:[0]){
       const tv=mk('tv',F.rect(0,tvD,c-tw/2,c+tw/2),faceOf(F.inw),Object.assign({},tvO));
       const sofa=mk('sofa',F.rect(tvD+vd,tvD+vd+sd,c-S/2,c+S/2),faceOf(F.inw.map(v=>-v)),Object.assign({},sofaO));
       const tbl=mk('table',F.rect(tvD+vd-.4-.55,tvD+vd-.4,c-.55,c+.55),faceOf(F.inw),Object.assign({},tblF?tblF.o:{},{low:1}));
       if(C.backGap(tv,env)>.15)continue;
       const cand=[tv,sofa,tbl];
       const rug=mk('rug',F.rect(tvD+vd-.4-.55-.35,tvD+vd+.25,c-S/2-.1,c+S/2+.1),faceOf(F.inw),Object.assign({color:'#bfae8d'},rugF?rugF.o:{}));
       const am=[];
       const ac=tvD+vd-.4-.28;
       const want=arms===2?[-1,1]:arms===1?[armSide]:[];
       want.forEach(sg=>{const lc=c+sg*(.55+.2+.55);const r=F.rect(ac-.4,ac+.4,lc-.45,lc+.45);const toward=F.lat.map(v=>-sg*v);am.push(mk('chair',r,faceOf(toward),Object.assign({},armF?armF.o:{},{arm:1})));});
       cand.push(...am);
       const test=base.concat(cand);const idx=cand.map((_,k)=>base.length+k);
       // hard checks: collisions, door swings/passages, walls, room bounds, own front clearance, and every neighbour's own front
       const near=base.map((f,i)=>i).filter(i=>base[i]&&C.roomOf(base[i],env)===room);
       const bad=run(test,env,idx.concat(near));tested++;
       if(bad)continue;
       if(!connected(test,env,room))continue;
       if(blocksFront(test,cand,env))continue;
       // line of sight sofa→TV blocked by tall furniture?
       const sc=[(sofa.x0+sofa.x1)/2,(sofa.z0+sofa.z1)/2],tc=[(tv.x0+tv.x1)/2,(tv.z0+tv.z1)/2];
       if(base.some(f=>/wardrobe|shelf|fridge|rack|island|counter|desk/.test(f.type)&&segHits(sc,tc,[f.x0,f.z0,f.x1,f.z1])))continue;
       // ---- score ----
       let s=0;
       s+=Lw*.35;                                         // prefer the long wall
       s-=Math.abs(vd-2.9)*2.2;                           // viewing distance for a ~55" screen
       const win=openingsOn(env,B,side,c-tw/2-.6,c+tw/2+.6).filter(o=>o.kind==='w'||o.kind==='W'||o.kind==='s');
       s-=win.length*4;                                   // glare / no solid wall behind the TV
       const doorsOn=openingsOn(env,B,side,c-tw/2,c+tw/2).filter(o=>o.kind==='d'||o.kind==='o');s-=doorsOn.length*6;
       const behind=openingsOn(env,B,faceOf(F.inw.map(v=>-v))==='n'?'n':faceOf(F.inw.map(v=>-v)),sofa.x0,sofa.x1);
       const gl=F.lat[0]?[sofa.x0-B[0],B[2]-sofa.x1]:[sofa.z0-B[1],B[3]-sofa.z1];
       s+=(gl[0]>=.75?1.5:gl[0]>=.6?.6:-1.5)+(gl[1]>=.75?1.5:gl[1]>=.6?.6:-1.5);// walking room around the sofa
       const sb=F.depth-(tvD+vd+sd);s+=sb<.35?2:sb<.8?.8:(sb<1.1?-2:0);       // sofa backs onto a wall, or leaves a real path behind it
       s-=Math.abs(off)*Lw*.6;                            // visual balance
       s+=am.length*1.4;                                  // seating
       s-=(1-shrink)*14;                                  // only shrink the furniture when nothing else fits
       // keep the room's free centre: area covered
       s-=(cand.reduce((a,f)=>a+(f.type==='rug'?0:area(f)),0))/room.area*3;
       if(!best||s>best.s)best={s,cand:cand.concat([rug]),side,vd,shrink,off,arms:am.length};
      }}}}}
  if(best)break;
 }
 if(!best){log.push('living room "'+room.name+'": no valid re-plan, kept hand layout ('+tested+' candidates rejected)');return items;}
 log.push('living room "'+room.name+'": TV on '+({n:'north',s:'south',w:'west',e:'east'})[best.side]+' wall, sofa '+best.vd.toFixed(1)+' m away, '+best.arms+' armchair(s)'+(best.shrink<1?', furniture scaled to '+Math.round(best.shrink*100)+'%':'')+' (score '+best.s.toFixed(1)+', '+tested+' candidates tried)');
 return base.concat(best.cand);
}

/* ───────── bedroom ───────── */
function planBedroom(items,env,room,log){
 const mine=items.filter(f=>C.roomOf(f,env)===room);
 const beds=mine.filter(f=>f.type==='bed');if(beds.length!==1)return items;
 const bed0=beds[0],B=room.big;if((B[2]-B[0])<2.2||(B[3]-B[1])<2.2)return items;
 const rm=new Set(mine.filter(f=>f.type==='bed'||f.type==='bedside'||f.type==='rug'||f.type==='bench'));
 const bsF=mine.find(f=>f.type==='bedside'),rugB=mine.find(f=>f.type==='rug');
 const base=items.filter(f=>!rm.has(f));
 const wid0=Math.min(bed0.x1-bed0.x0,bed0.z1-bed0.z0),len0=Math.max(bed0.x1-bed0.x0,bed0.z1-bed0.z0);
 let best=null,tested=0;
 for(const sh of [1,.94,.88,.84]){
  const wd=wid0*sh,ln=len0*sh;
  for(const side of ['n','s','w','e']){const F=frame(B,side);const Lw=F.span[1]-F.span[0];if(Lw<wd+.5||F.depth<ln+.4)continue;
   // headboard on `side`; bed's foot points inward
   for(const off of [0,-.1,.1,-.22,.22,-.34,.34]){const c=(F.span[0]+F.span[1])/2+off*Lw;
    for(const gap of [0,.05]){
     const bed=mk('bed',F.rect(gap,gap+ln,c-wd/2,c+wd/2),faceOf(F.inw),Object.assign({},bed0.o));
     if(C.backGap(bed,env)>.15)continue;
     const cand=[bed];const bs=[];
     const bsz=.42,bsd=.4;
     for(const sg of [-1,1]){const r=F.rect(gap,gap+bsd,sg<0?c-wd/2-.04-bsz:c+wd/2+.04,sg<0?c-wd/2-.04:c+wd/2+.04+bsz);bs.push(mk('bedside',r,faceOf(F.inw),Object.assign({},bsF?bsF.o:{})));}
     const near=base.map((f,i)=>i).filter(i=>base[i]&&C.roomOf(base[i],env)===room);
     // try with both bedsides, then with whichever fit
     const sets=[bs,[bs[0]],[bs[1]],[]];
     for(const set of sets){
      const test=base.concat(cand,set),idx=[...Array(cand.length+set.length)].map((_,k)=>base.length+k);
      if(run(test,env,idx.concat(near)))continue;if(!connected(test,env,room))continue;if(blocksFront(test,cand.concat(set),env))continue;tested++;
      let s=0;
      // access: 60 cm strip beside each long side (not counting the first 0.5 m at the head)
      const strips=[-1,1].map(sg=>F.rect(gap+.5,gap+ln,sg<0?c-wd/2-.6:c+wd/2,sg<0?c-wd/2:c+wd/2+.6));
      const free=r=>!env.W.some(w=>w[0]<r[2]-.03&&w[2]>r[0]+.03&&w[1]<r[3]-.03&&w[3]>r[1]+.03)&&!base.some(f=>f.type!=='rug'&&f.type!=='plant'&&f.x0<Math.max(r[0],r[2])-.03&&f.x1>Math.min(r[0],r[2])+.03&&f.z0<Math.max(r[1],r[3])-.03&&f.z1>Math.min(r[1],r[3])+.03);
      const acc=strips.map(r=>{const q=[Math.min(r[0],r[2]),Math.min(r[1],r[3]),Math.max(r[0],r[2]),Math.max(r[1],r[3])];return free(q);});
      const nAcc=acc.filter(Boolean).length;if(nAcc===0)continue;s+=nAcc===2?6:nAcc===1?2:-4;
      // foot clearance (walk past the end of the bed, reach wardrobes)
      const foot=F.depth-gap-ln;s+=foot>=.9?3:foot>=.7?1.5:foot>=.5?0:-3;
      const wins=openingsOn(env,B,side,c-wd/2,c+wd/2).filter(o=>o.kind==='w'||o.kind==='W');s-=wins.length*4;   // no headboard under a window
      const dr=openingsOn(env,B,side,B[0]-5,B[2]+5).filter(o=>o.kind==='d'||o.kind==='o'||o.kind==='s');s-=dr.length*1.2;
      s+=set.length*1.6;                                  // bedside tables
      s-=Math.abs(off)*Lw*.8;                             // centred on its wall
      s-=(1-sh)*16;                                       // shrink the bed only if needed
      if(!best||s>best.s)best={s,cand:cand.concat(set),sh,side,nAcc,sets:set.length,wd,ln,c,F,gap};
      break;}
    }}}
  if(best)break;
 }
 if(!best){log.push('bedroom "'+room.name+'": no valid re-plan, kept hand layout ('+tested+' candidates)');return items;}
 // rug under the foot of the bed
 const F=best.F,rug=mk('rug',F.rect(best.gap+best.ln*.28,best.gap+best.ln+.7,best.c-best.wd/2-.35,best.c+best.wd/2+.35),faceOf(F.inw),Object.assign({color:'#d5cbb6'},rugB?rugB.o:{}));
 const ok=(()=>{const t=base.concat(best.cand);return true;})();
 log.push('bedroom "'+room.name+'": headboard on '+({n:'north',s:'south',w:'west',e:'east'})[best.side]+' wall, '+best.nAcc+' side(s) accessible, '+best.sets+' bedside table(s)'+(best.sh<1?', bed scaled to '+Math.round(best.sh*100)+'%':'')+' (score '+best.s.toFixed(1)+')');
 return base.concat(best.cand,[rug]);
}

/* ───────── realistic dining tables: size follows the number of chairs, chairs re-seated around it ───────── */
function normTables(items,log){
 const chairs=items.filter(f=>f.type==='chair'&&!(f.o&&(f.o.stool||f.o.arm)));
 items.filter(f=>f.type==='table'&&!(f.o&&f.o.low)).forEach(t=>{
  const tw=t.x1-t.x0,td=t.z1-t.z0,cx=(t.x0+t.x1)/2,cz=(t.z0+t.z1)/2;
  const mine=chairs.filter(c=>{const dx=Math.max(t.x0-c.x1,c.x0-t.x1,0),dz=Math.max(t.z0-c.z1,c.z0-t.z1,0);return Math.hypot(dx,dz)<.7;});
  const lr=mine.filter(c=>Math.abs((c.x0+c.x1)/2-cx)/(tw/2+.3)>Math.abs((c.z0+c.z1)/2-cz)/(td/2+.3)).length,tb=mine.length-lr;
  const horiz=tb>lr?true:lr>tb?false:tw>=td;
  if(mine.length<2){ // no chairs: just keep it a believable size
   const L=Math.min(Math.max(tw,td),1.8),D=Math.min(Math.min(tw,td),1.1);if(L<Math.max(tw,td)-.01||D<Math.min(tw,td)-.01){const nw=horiz?L:D,nd=horiz?D:L;t.x0=cx-nw/2;t.x1=cx+nw/2;t.z0=cz-nd/2;t.z1=cz+nd/2;log.push('table scaled to a realistic size');}return;}
  const side=c=>{const px=((c.x0+c.x1)/2-cx),pz=((c.z0+c.z1)/2-cz);return horiz?(Math.abs(pz)/(td/2+.3)>=Math.abs(px)/(tw/2+.3)?(pz<0?'a':'b'):(px<0?'c':'d')):(Math.abs(px)/(tw/2+.3)>=Math.abs(pz)/(td/2+.3)?(px<0?'a':'b'):(pz<0?'c':'d'));};
  const g={a:[],b:[],c:[],d:[]};mine.forEach(c=>g[side(c)].push(c));
  const n=Math.max(g.a.length,g.b.length,1),ends=(g.c.length?1:0)+(g.d.length?1:0);
  const nd=n>=4?1.05:n>=3?1.0:.9,nl=Math.max(1.2,n*.66+.1);
  const W=horiz?nl:nd,D=horiz?nd:nl;
  if(W>tw+.02&&D>td+.02)return;                         // never grow a table
  const w2=Math.min(W,tw),d2=Math.min(D,td);
  if(w2>=tw-.01&&d2>=td-.01)return;
  t.x0=cx-w2/2;t.x1=cx+w2/2;t.z0=cz-d2/2;t.z1=cz+d2/2;
  const L=horiz?w2:d2;
  ['a','b'].forEach(k=>{const arr=g[k].sort((p,q)=>horiz?((p.x0+p.x1)-(q.x0+q.x1)):((p.z0+p.z1)-(q.z0+q.z1)));arr.forEach((c,i)=>{const cw=c.x1-c.x0,ch=c.z1-c.z0,s=L/arr.length,pos=-L/2+s*(i+.5);
    if(horiz){const x=cx+pos,z=k==='a'?t.z0-ch/2+.08:t.z1+ch/2-.08;c.x0=x-cw/2;c.x1=x+cw/2;c.z0=z-ch/2;c.z1=z+ch/2;}
    else{const z=cz+pos,x=k==='a'?t.x0-cw/2+.08:t.x1+cw/2-.08;c.z0=z-ch/2;c.z1=z+ch/2;c.x0=x-cw/2;c.x1=x+cw/2;}});});
  ['c','d'].forEach(k=>g[k].forEach(c=>{const cw=c.x1-c.x0,ch=c.z1-c.z0;if(horiz){const x=k==='c'?t.x0-cw/2+.08:t.x1+cw/2-.08;c.x0=x-cw/2;c.x1=x+cw/2;c.z0=cz-ch/2;c.z1=cz+ch/2;}else{const z=k==='c'?t.z0-ch/2+.08:t.z1+ch/2-.08;c.z0=z-ch/2;c.z1=z+ch/2;c.x0=cx-cw/2;c.x1=cx+cw/2;}}));
  log.push('dining table resized '+tw.toFixed(1)+'×'+td.toFixed(1)+' → '+(t.x1-t.x0).toFixed(1)+'×'+(t.z1-t.z0).toFixed(1)+' m for '+mine.length+' chairs; chairs re-seated');});}
P.plan=function(items,env){
 C.prepare(env);const log=[];let cur=items;normTables(cur,log);
 for(const room of env.rooms){if(room.void||room.out)continue;const t=A.roomType(room.name,room.out).type;
  try{if(t==='living')cur=planLiving(cur,env,room,log);else if(t==='bed')cur=planBedroom(cur,env,room,log);}catch(e){log.push('planner error in '+room.name+': '+e.message);}}
 return {items:cur,log};
};
})();
