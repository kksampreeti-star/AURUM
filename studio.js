/* AURUM — Room Studio core.
   Turns an owner's MEASURED room (width, depth, ceiling, doors, windows) into a Three.js model with the existing engine,
   then furnishes the *same geometry* three different ways. Nothing here is guessed from photos: measurements come from the owner
   (or from an external reconstruction service that the owner must confirm). */
(function(){
const A=window.AURUM;const S=A.studio={};
const IN=.1;                       // inner face of the wall, metres from the room origin
const FACE={n:'s',s:'n',w:'e',e:'w'};
S.STYLES=[
 {key:'luxury',label:'Modern Luxury',blurb:'Deep tones, marble, brass accents and a generous sofa group.',floor:'marble',wallColor:'#efe9de',maxArms:2,sofaLen:2.6,
  pal:{base:'#e6dfd2',accent:'#2f3b4a',sofa:'#3a3f4a',rug:'#b9a37a',a2:'#c9a35c'},col:{sofa:'#3b4250',arm:'#8a6f4a',table:'#e9e3d6',bed:'#d8d2c6',rug:'#b9a37a',wood:'#2f2a26'},extras:['console','plants2','dresser']},
 {key:'minimal',label:'Minimalist Contemporary',blurb:'Light neutrals, clean lines and only what the room needs.',floor:'wood2',wallColor:'#f4f3ef',maxArms:1,sofaLen:2.1,
  pal:{base:'#f2f2ee',accent:'#cfd3d6',sofa:'#d8d6d0',rug:'#e6e3dc',a2:'#9aa3a8'},col:{sofa:'#d6d3cc',arm:'#9aa3a8',table:'#efeee9',bed:'#eceae4',rug:'#e6e3dc',wood:'#d9c9ad'},extras:['plant1']},
 {key:'european',label:'Warm European',blurb:'Warm timber, terracotta and olive, books and soft textures.',floor:'wood',wallColor:'#f1e6d3',maxArms:2,sofaLen:2.3,
  pal:{base:'#efe0c9',accent:'#9a5b3c',sofa:'#8a5a3a',rug:'#b07a52',a2:'#6b7f5a'},col:{sofa:'#8a5a3a',arm:'#6b7f5a',table:'#a9754a',bed:'#e8dcc6',rug:'#b07a52',wood:'#8a5e3b'},extras:['bookshelf','plants2','desk']}];
const PAL_KEYS=['living','bed','study','util','bath','entry','out'];
/* run fn with the room palette of a style applied to every room type (engine reads it while it builds), then restore */
S.withStyle=async function(style,fn){const saved={};PAL_KEYS.forEach(t=>{const o=A.roomPaint({living:'Living',bed:'Bedroom',study:'Study',util:'Kitchen',bath:'Bathroom',entry:'Hall',out:'Balcony'}[t],false);saved[t]=[o,Object.assign({},o)];});
 try{if(style)saved.living[0]&&PAL_KEYS.forEach(t=>Object.assign(saved[t][0],style.pal));return await fn();}finally{PAL_KEYS.forEach(t=>Object.assign(saved[t][0],saved[t][1]));}};
/* ───────── geometry ───────── */
const wallLen=(sp,w)=>(w==='n'||w==='s')?sp.width:sp.depth;
function blockers(sp,w,withWindows){const out=[];sp.doors.forEach(d=>{if(d.wall===w)out.push([d.pos-d.width/2-.6,d.pos+d.width/2+.6]);});
 if(withWindows)sp.windows.forEach(d=>{if(d.wall===w)out.push([d.pos-d.width/2-.1,d.pos+d.width/2+.1]);});return out.sort((a,b)=>a[0]-b[0]);}
/* longest free stretch of a wall for an item of length L (returns start coordinate or null) */
function gapFor(sp,w,L,withWindows,take){const len=wallLen(sp,w),B=blockers(sp,w,withWindows).concat(take&&take[w]||[]).sort((a,b)=>a[0]-b[0]);let cur=IN,best=null;
 const consider=(a,b)=>{if(b-a>=L-1e-6&&(!best||b-a>best.len))best={a,b,len:b-a};};B.forEach(b=>{consider(cur,Math.min(b[0],len-IN));cur=Math.max(cur,b[1]);});consider(cur,len-IN);
 if(!best)return null;return best.a+(best.len-L)/2;}
function rectOn(sp,w,a,L,d){const W=sp.width,D=sp.depth;return w==='n'?[a,IN,a+L,IN+d]:w==='s'?[a,D-IN-d,a+L,D-IN]:w==='w'?[IN,a,IN+d,a+L]:[W-IN-d,a,W-IN,a+L];}
function bestWall(sp,L,withWindows,skip,take){let best=null;['n','s','e','w'].forEach(w=>{if(skip&&skip.includes(w))return;const a=gapFor(sp,w,L,withWindows,take);if(a==null)return;const len=wallLen(sp,w);if(!best||len>best.len)best={w,a,len};});return best;}
S.buildProperty=function(spec,name,style,id,opts){opts=opts||{};const W=spec.width,D=spec.depth,H=spec.height;
 const walls=[[0,0,W,0],[W,0,W,D],[0,D,W,D],[0,0,0,D]];const open=[];
 const wpt=(w,pos)=>w==='n'?[pos,0]:w==='s'?[pos,D]:w==='w'?[0,pos]:[W,pos];
 spec.doors.forEach(d=>{const p=wpt(d.wall,d.pos);open.push(['d',p[0],p[1],d.width]);});
 spec.windows.forEach(d=>{const p=wpt(d.wall,d.pos);open.push([d.sill<.35?'W':'w',p[0],p[1],d.width]);});
 const furn=opts.empty||!style?[]:furnish(spec,style);
 const rn=spec.kind||'Room';
 return {id:id,start:rn,no:0,name:name||rn,type:'Room',cat:'Custom',bhk:'—',beds:0,baths:0,env:'apartment',s:1,t:.2,H:H,FH:H+.45,wallColor:style?style.wallColor:'#f4f1ea',
  tagline:'Generated from owner-supplied measurements',desc:'',amen:[],note:'',spawn:[W/2,D-.6,180],tour:[rn],bounds:[-6,-6,W+6,D+6],
  opts:{maxArms:style?style.maxArms:2},
  levels:[{name:'Room',ox:0,oy:0,walls:walls,open:open,rooms:[[rn,[[IN,IN,W-2*IN,D-2*IN]],{floor:style?style.floor:(spec.floor||'wood'),info:'Dimensions as measured by the owner: '+W.toFixed(2)+' × '+D.toFixed(2)+' m, ceiling '+H.toFixed(2)+' m.'}]],furn:furn}]};};
/* ───────── furnishing (one function, three style parameter sets) ───────── */
function furnish(sp,st){const W=sp.width,D=sp.depth,k=(sp.kind||'').toLowerCase(),F=[],take={};const C=st.col;
 const put=(type,w,L,d,wall,o,opt)=>{opt=opt||{};const g=gapFor(sp,wall,L,opt.win!==false&&!opt.sillOK,take);if(g==null)return false;const r=rectOn(sp,wall,g,L,d);F.push([type,r[0],r[1],r[2],r[3],FACE[wall],o||{}]);(take[wall]=take[wall]||[]).push([g-.05,g+L+.05]);return true;};
 const anyWall=(type,L,d,o,opt,skip)=>{const b=bestWall(sp,L,opt&&opt.win===false?false:true,skip,take);if(!b)return false;const r=rectOn(sp,b.w,b.a,L,d);F.push([type,r[0],r[1],r[2],r[3],FACE[b.w],o||{}]);(take[b.w]=take[b.w]||[]).push([b.a-.05,b.a+L+.05]);return b.w;};
 const corner=(type,s,o)=>{const spots=[[IN,IN,'s'],[W-IN-s,IN,'s'],[IN,D-IN-s,'n'],[W-IN-s,D-IN-s,'n']];for(const c of spots){const r=[c[0],c[1],c[0]+s,c[1]+s];if(sp.doors.some(d=>{const p=d.wall==='n'?[d.pos,0]:d.wall==='s'?[d.pos,D]:d.wall==='w'?[0,d.pos]:[W,d.pos];return Math.hypot(p[0]-(r[0]+s/2),p[1]-(r[1]+s/2))<1.1;}))continue;
   if(F.some(f=>f[1]<r[2]&&f[3]>r[0]&&f[2]<r[3]&&f[4]>r[1]))continue;F.push([type,r[0],r[1],r[2],r[3],c[2],o||{}]);return true;}return false;};
 const cx=W/2,cz=D/2;
 if(/bed|sleep|master|suite/.test(k)){const bw=Math.min(W,D)>=3.1?1.6:1.4;
  // bed (planner re-plans its wall/position), wardrobe on the longest clear wall
  F.push(['bed',cx-bw/2,IN+.02,cx+bw/2,IN+2.1,'s',{color:C.bed}]);F.push(['bedside',cx-bw/2-.5,IN,cx-bw/2-.05,IN+.42,'s',{}],['bedside',cx+bw/2+.05,IN,cx+bw/2+.5,IN+.42,'s',{}]);
  F.push(['rug',cx-1.2,IN+1.0,cx+1.2,IN+3.1,'s',{color:C.rug}]);
  anyWall('wardrobe',Math.min(2.4,Math.max(1.4,Math.min(W,D)*.5)),.6,{color:C.wood},{win:true},['n']);
  if(st.extras.includes('desk'))anyWall('desk',1.2,.6,{color:C.wood});if(st.extras.includes('dresser'))anyWall('dresser',1.2,.5,{color:C.wood});
  if(st.extras.includes('plants2')||st.extras.includes('plant1'))corner('plant',.4,{});
 }else if(/kitchen/.test(k)){const cl=Math.min(3.2,Math.max(1.8,Math.max(W,D)*.6));const w1=anyWall('counter',cl,.62,{sink:1,hob:1,up:1,color:C.wood},{win:false});
  anyWall('fridge',.75,.7,{},{win:false});if(W>=3.2&&D>=3.4)F.push(['island',cx-.9,cz-.4,cx+.9,cz+.4,'s',{color:C.wood}]);
  if(st.extras.includes('plant1')||st.extras.includes('plants2'))corner('plant',.35,{});
 }else if(/dining/.test(k)){const tl=Math.min(2.4,Math.max(1.4,Math.max(W,D)*.45)),n=Math.max(4,Math.round(tl/.62)*2>8?8:Math.round(tl/.62)*2),per=n/2;
  const horiz=W>=D,tw=horiz?tl:.95,td=horiz?.95:tl;F.push(['table',cx-tw/2,cz-td/2,cx+tw/2,cz+td/2,'s',{color:C.table}]);
  for(let i=0;i<per;i++){const p=-tl/2+tl/per*(i+.5);if(horiz){F.push(['chair',cx+p-.2,cz-td/2-.5,cx+p+.2,cz-td/2-.02,'s',{}],['chair',cx+p-.2,cz+td/2+.02,cx+p+.2,cz+td/2+.5,'n',{}]);}else{F.push(['chair',cx-td/2-.5,cz+p-.2,cx-td/2-.02,cz+p+.2,'e',{}],['chair',cx+td/2+.02,cz+p-.2,cx+td/2+.5,cz+p+.2,'w',{}]);}}
  if(st.extras.includes('bookshelf'))anyWall('shelf',1.4,.35,{},{win:true});if(st.extras.includes('console'))anyWall('shelf',1.3,.35,{},{win:true});
 }else if(/bath|toilet|wc/.test(k)){anyWall('wc',.7,.75,{},{win:false});anyWall('basin',.8,.5,{},{win:false});if(Math.min(W,D)>=1.6)anyWall('shower',.95,.95,{},{win:false});
 }else if(/study|office|work/.test(k)){anyWall('desk',Math.min(1.8,Math.max(1.2,W*.5)),.7,{color:C.wood},{win:true});F.push(['chair',cx-.25,cz,cx+.25,cz+.5,'n',{}]);anyWall('shelf',1.4,.35,{},{win:true});if(st.extras.includes('plants2')||st.extras.includes('plant1'))corner('plant',.4,{});
 }else if(/hall|foyer|entry|passage/.test(k)){anyWall('bench',1.2,.4,{color:C.wood},{win:true});anyWall('shelf',1,.3,{},{win:true});
 }else{ // living room & anything else: TV + sofa group (planner finalises), plus style extras
  const sl=Math.min(st.sofaLen,Math.max(1.8,Math.max(W,D)*.5)),tvw=Math.min(1.4,Math.max(1.0,Math.min(W,D)*.3));
  const tw=bestWall(sp,tvw,true,null,take);if(tw){const r=rectOn(sp,tw.w,tw.a,tvw,.32);F.push(['tv',r[0],r[1],r[2],r[3],FACE[tw.w],{}]);(take[tw.w]=take[tw.w]||[]).push([tw.a-.05,tw.a+tvw+.05]);
   const ow={n:'s',s:'n',e:'w',w:'e'}[tw.w],sr=rectOn(sp,ow,Math.max(IN,Math.min(Math.max(W,D),(ow==='n'||ow==='s'?cx:cz)-sl/2)),sl,.95);F.push(['sofa',sr[0],sr[1],sr[2],sr[3],FACE[ow],{color:C.sofa}]);}
  else F.push(['sofa',cx-sl/2,cz,cx+sl/2,cz+.95,'n',{color:C.sofa}]);
  F.push(['table',cx-.55,cz-.3,cx+.55,cz+.3,'s',{low:1,color:C.table}]);F.push(['rug',cx-1.4,cz-1,cx+1.4,cz+1,'s',{color:C.rug}]);
  if(st.maxArms>0)F.push(['chair',IN+.2,cz-.4,IN+1.0,cz+.4,'e',{arm:1,color:C.arm}]);if(st.maxArms>1)F.push(['chair',W-IN-1.0,cz-.4,W-IN-.2,cz+.4,'w',{arm:1,color:C.arm}]);
  const skipT=(tw?[tw.w]:[]).concat(['s']);if(st.extras.includes('console'))anyWall('dresser',1.4,.4,{color:C.wood},{win:true},skipT)||anyWall('dresser',1.4,.4,{color:C.wood},{win:true},tw?[tw.w]:null);if(st.extras.includes('bookshelf'))anyWall('shelf',1.6,.35,{},{win:true},skipT)||anyWall('shelf',1.6,.35,{},{win:true},tw?[tw.w]:null);
  if(st.extras.includes('desk'))anyWall('desk',1.1,.55,{color:C.wood},{win:true},tw?[tw.w]:null);
  if(st.extras.includes('plants2')){corner('plant',.45,{});corner('plant',.4,{});}else if(st.extras.includes('plant1'))corner('plant',.4,{});}
 return F;}
/* ───────── engine mounting ───────── */
const noop=()=>{};const CB={onProgress:noop,onToast:noop,onRoom:noop,onMode:noop,onLevel:noop,onVisited:noop,onTour:noop,onSeat:noop,onMeasure:noop,onReset:noop,onMap:noop,onFrame:noop};
S.mount=async function(box,P,style,cb){const lay=A.place;let eng;
 await S.withStyle(style,async()=>{eng=new A.Engine(box,P,Object.assign({},CB,cb||{}));await eng.init();});
 eng.setMode('orbit',true);try{eng.resize();const L=eng.L,rm=L.levels[0].rooms[0],o=eng.orb;o.tx=rm.cx;o.tz=rm.cz;o.ty=L.H*.35;o.r=Math.max(rm.w,rm.d)*1.9+1.2;o.ph=.95;o.th=.35;}catch(e){}return eng;};
S.layoutReport=function(P){const L=A.buildLayout(P);return {audit:L.report||[],plan:L.planLog||[],fixes:(L.placeLog||[]).filter(m=>/resized|removed/.test(m))};};
})();
