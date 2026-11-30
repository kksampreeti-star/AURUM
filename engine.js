/* AURUM — 3D property engine (Three.js r128). One engine instance = one property, built from AURUM.buildLayout(P). */
(function(){
const T=THREE,D2R=Math.PI/180,CUT=1.1,EYE=1.6,RAD=0.18;
const rnd=(()=>{let s=7;return()=>{s=(s*16807)%2147483647;return s/2147483647;};})();
const ease=t=>t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;
const angDiff=(a,b)=>{let d=(b-a)%360;if(d>180)d-=360;if(d<-180)d+=360;return d;};

/* ── procedural floor textures ── */
const texCache={};
function makeTex(kind){
 if(texCache[kind])return texCache[kind];
 const S=256,c=document.createElement('canvas');c.width=c.height=S;const g=c.getContext('2d');
 const noise=(a,col)=>{for(let i=0;i<S*S/6;i++){g.fillStyle=col.replace('A',(Math.random()*a).toFixed(3));g.fillRect(Math.random()*S,Math.random()*S,1+Math.random()*2,1+Math.random()*2);}};
 let size=2,shin=0;
 if(kind==='wood'||kind==='wood2'||kind==='deck'){
  const base=kind==='wood'?[176,138,92]:kind==='wood2'?[120,88,58]:[150,112,76];size=kind==='deck'?1.6:2;
  const n=kind==='deck'?6:8,h=S/n;
  for(let i=0;i<n;i++){const v=(Math.random()-.5)*22;g.fillStyle=`rgb(${base[0]+v|0},${base[1]+v|0},${base[2]+v|0})`;g.fillRect(0,i*h,S,h);
   for(let k=0;k<14;k++){g.strokeStyle=`rgba(60,35,15,${Math.random()*.12})`;g.beginPath();const y=i*h+Math.random()*h;g.moveTo(0,y);g.lineTo(S,y+(Math.random()-.5)*3);g.stroke();}
   g.fillStyle='rgba(40,22,10,.55)';g.fillRect(0,i*h,S,1.5);const off=Math.random()*S;g.fillRect(off,i*h,1.5,h);}
 }else if(kind==='marble'||kind==='stone'){
  g.fillStyle=kind==='marble'?'#e9e5dc':'#d9d2c3';g.fillRect(0,0,S,S);noise(.05,'rgba(120,110,95,A)');
  for(let i=0;i<9;i++){g.strokeStyle=`rgba(${kind==='marble'?'150,135,105':'120,110,95'},${.12+Math.random()*.2})`;g.lineWidth=.6+Math.random()*1.2;g.beginPath();let x=Math.random()*S,y=0;g.moveTo(x,y);for(let k=0;k<6;k++){x+=(Math.random()-.5)*60;y+=S/6;g.lineTo(x,y);}g.stroke();}
  g.strokeStyle='rgba(90,80,65,.45)';g.lineWidth=1.5;g.strokeRect(0,0,S,S);g.beginPath();g.moveTo(S/2,0);g.lineTo(S/2,S);g.moveTo(0,S/2);g.lineTo(S,S/2);g.stroke();size=2.4;shin=1;
 }else if(kind==='tile'){
  g.fillStyle='#d8d4cb';g.fillRect(0,0,S,S);noise(.05,'rgba(100,95,85,A)');g.strokeStyle='rgba(110,105,95,.8)';g.lineWidth=2;const n=4;
  for(let i=0;i<=n;i++){g.beginPath();g.moveTo(i*S/n,0);g.lineTo(i*S/n,S);g.moveTo(0,i*S/n);g.lineTo(S,i*S/n);g.stroke();}size=1.2;shin=1;
 }else if(kind==='paver'||kind==='balcony'){
  g.fillStyle=kind==='paver'?'#b3a58d':'#aaa294';g.fillRect(0,0,S,S);noise(.12,'rgba(80,70,55,A)');g.strokeStyle='rgba(70,62,50,.6)';g.lineWidth=2;const n=kind==='paver'?4:3;
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){g.strokeRect(i*S/n+(j%2?S/n/2:0)-S/n,j*S/n,S/n,S/n);g.strokeRect(i*S/n+(j%2?S/n/2:0),j*S/n,S/n,S/n);}size=kind==='paver'?2.4:1.8;
 }else if(kind==='concrete'){
  g.fillStyle='#8f9094';g.fillRect(0,0,S,S);noise(.18,'rgba(40,40,45,A)');g.strokeStyle='rgba(50,50,55,.5)';g.strokeRect(0,0,S,S);size=3;
 }else if(kind==='carpet'){
  g.fillStyle='#34302e';g.fillRect(0,0,S,S);noise(.25,'rgba(120,110,100,A)');size=1.5;
 }else if(kind==='grass'){
  g.fillStyle='#5d7a46';g.fillRect(0,0,S,S);noise(.22,'rgba(30,60,20,A)');noise(.15,'rgba(150,180,90,A)');size=4;
 }
 const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;t.userData={size,shin};return texCache[kind]=t;
}

/* ── batched static geometry ── */
const BOXG=new T.BoxGeometry(1,1,1),CYL={},SPH=new T.SphereGeometry(1,10,8);
const cylG=n=>CYL[n]||(CYL[n]=new T.CylinderGeometry(1,1,1,n));
class Batch{
 constructor(mat,uvS){this.mat=mat;this.uvS=uvS||0;this.p=[];this.n=[];this.u=[];this.i=[];this.c=0;}
 add(g,m4){
  const P=g.attributes.position,N=g.attributes.normal,U=g.attributes.uv,IX=g.index,nm=new T.Matrix3().getNormalMatrix(m4),v=new T.Vector3(),nn=new T.Vector3();
  for(let k=0;k<P.count;k++){
   v.fromBufferAttribute(P,k).applyMatrix4(m4);nn.fromBufferAttribute(N,k).applyMatrix3(nm).normalize();
   this.p.push(v.x,v.y,v.z);this.n.push(nn.x,nn.y,nn.z);
   if(this.uvS){const ax=Math.abs(nn.x),ay=Math.abs(nn.y),az=Math.abs(nn.z),S=this.uvS;
    if(ay>=ax&&ay>=az)this.u.push(v.x/S,v.z/S);else if(ax>=az)this.u.push(v.z/S,v.y/S);else this.u.push(v.x/S,v.y/S);}
   else this.u.push(U.getX(k),U.getY(k));}
  if(IX)for(let k=0;k<IX.count;k++)this.i.push(this.c+IX.getX(k));else for(let k=0;k<P.count;k++)this.i.push(this.c+k);
  this.c+=P.count;}
 mesh(){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(this.p,3));g.setAttribute('normal',new T.Float32BufferAttribute(this.n,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(this.u,2));g.setIndex(this.i);g.computeBoundingSphere();g.computeBoundingBox();return new T.Mesh(g,this.mat);}
}

const INV=new T.MeshBasicMaterial({visible:false});
const vis=o=>{while(o){if(!o.visible)return false;o=o.parent;}return true;};
const FRONT={s:[0,1],n:[0,-1],e:[1,0],w:[-1,0]};
const part=(g,x,y,z,sx,sy,sz,rx,ry,rz)=>({g,m:new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(rx||0,ry||0,rz||0)),new T.Vector3(sx,sy,sz))});
const bx_=(x,y,z,w,h,d,rx,ry,rz)=>part(BOXG,x,y,z,w,h,d,rx,ry,rz);
const cy_=(x,y,z,r,h,rx,ry,rz,seg)=>part(cylG(seg||10),x,y,z,r,h,r,rx,ry,rz);
const geoCache={};
function mergeGeo(key,build,uvS){if(geoCache[key])return geoCache[key];const b=new Batch(INV,uvS||0);build().forEach(p=>b.add(p.g,p.m));const m=b.mesh();return geoCache[key]=m.geometry;}
const kf=v=>typeof v==='number'?v.toFixed(3):String(v);
/* shaker cabinet leaf: stiles, rails, recessed panel, inner lip. Local origin = leaf centre, front = +z */
function cabLeafGeo(lw,h,th,style){return mergeGeo('cab|'+[lw,h,th,style].map(kf).join('|'),()=>{const P=[];
 if(style==='flat'){P.push(part(AURUM.PBR.rbGeo(lw,h,th,.003),0,0,0,1,1,1));return P;}
 const st=Math.min(.06,lw*.2),rl=Math.min(.065,h*.2);
 P.push(bx_(0,h/2-rl/2,0,lw,rl,th),bx_(0,-h/2+rl/2,0,lw,rl,th),bx_(-lw/2+st/2,0,0,st,h-2*rl,th),bx_(lw/2-st/2,0,0,st,h-2*rl,th));
 P.push(bx_(0,0,-th/2+.004,lw-2*st+.012,h-2*rl+.012,.008));
 P.push(bx_(0,h/2-rl-.003,th/2-.003,lw-2*st,.006,.006),bx_(0,-h/2+rl+.003,th/2-.003,lw-2*st,.006,.006),bx_(-lw/2+st+.003,0,th/2-.003,.006,h-2*rl,.006),bx_(lw/2-st-.003,0,th/2-.003,.006,h-2*rl,.006));
 return P;},1.0);}
/* hinges and handle for a cabinet leaf */
function cabHwGeo(lw,h,th,left,handle,hy){return mergeGeo('cabhw|'+[lw,h,th,left,handle,hy].map(kf).join('|'),()=>{const P=[],hx=left?-lw/2:lw/2,sg=left?1:-1,z=th/2;
 [.11,h>1.2?.5:null,h-.11].forEach(y=>{if(y===null)return;const yy=(y>1?y:y)-(y<=1&&y!==.11?0:0);const yc=(y===.11?.11:(y===.5?h*.5:h-.11))-h/2;P.push(cy_(hx,yc,z+.002,.0055,.055,0,0,0,8),bx_(hx+sg*.014,yc,z+.0005,.03,.06,.003));});
 const fx=left?lw/2-.045:-lw/2+.045,y0=(hy||h*.8)-h/2;
 if(handle==='bar'||handle==='vbar'){const L=handle==='vbar'?Math.min(.55,h*.35):.15;P.push(cy_(fx,y0,z+.03,.0055,L,0,0,0,8),cy_(fx,y0+L/2-.02,z+.013,.0045,.026,Math.PI/2,0,0,8),cy_(fx,y0-L/2+.02,z+.013,.0045,.026,Math.PI/2,0,0,8));}
 else if(handle==='knob'){P.push(cy_(fx,y0,z+.01,.006,.02,Math.PI/2,0,0,8),cy_(fx,y0,z+.024,.015,.012,Math.PI/2,0,0,14));}
 return P;});}
/* six-panel interior door slab with raised panels on both faces */
function roomDoorGeo(len,h){return mergeGeo('door|'+kf(len)+'|'+kf(h),()=>{const P=[],th=.042;P.push(bx_(0,0,0,len,h,th));
 const st=.115,rl=.095,cols=2,pw=(len-st*(cols+1))/cols,usable=h-rl*4,rh=[usable*.27,usable*.33,usable*.4];let y=-h/2+rl;
 for(const hh of rh){for(let c=0;c<cols;c++){const x=-len/2+st+pw/2+c*(pw+st);for(const s of [1,-1]){P.push(bx_(x,y+hh/2,s*(th/2+.0035),pw,hh,.007));P.push(bx_(x,y+hh/2,s*(th/2+.0005),pw+.014,hh+.014,.002));}}y+=hh+rl;}
 return P;},1.0);}
function doorHwGeo(len,h,hg){return mergeGeo('doorhw|'+kf(len)+'|'+kf(h)+'|'+hg,()=>{const P=[],th=.042,hx=hg?len/2:-len/2,fx=-Math.sign(hx||1)*(len/2-.075),hs=hg?-1:1;
 [.22,h/2,h-.22].forEach(y=>{const yy=y-h/2;P.push(cy_(hx,yy,th/2+.001,.0085,.095,0,0,0,10),bx_(hx-hs*.016,yy,th/2+.0005,.035,.1,.004));P.push(cy_(hx,yy,-th/2-.001,.0085,.095,0,0,0,10),bx_(hx-hs*.016,yy,-th/2-.0005,.035,.1,.004));});
 for(const s of [1,-1]){P.push(cy_(fx,0,s*(th/2+.008),.028,.014,Math.PI/2,0,0,16));P.push(bx_(fx-Math.sign(fx)*.06*-1,0,s*(th/2+.034),.13,.017,.017));P.push(cy_(fx,0,s*(th/2+.022),.01,.03,Math.PI/2,0,0,8));}
 P.push(bx_(Math.sign(fx)*(len/2),0,0,.005,.15,.03),bx_(Math.sign(fx)*(len/2)-.001,-.12,0,.012,.035,.012));
 return P;});}


class Engine{
 constructor(container,P,cb){
  this.P=P;this.L=AURUM.buildLayout(P);this.L.dyn.length=0;this.cb=cb||{};this.box=container;
  this.mode='walk';this.cut=true;this.furnOn=true;this.night=false;this.style='real';this.sel=-1;
  this.keys={};this.joy=[0,0];this.tw=null;this.tour=null;this.path=null;this.disposed=false;this.eye=EYE;this.seat=null;this.measuring=false;this.mpts=[];
  this.walk={x:0,z:0,y:0,yaw:0,pitch:0,fov:68};this.orb={tx:0,ty:1,tz:0,r:20,th:.5,ph:.9};
  this.matc={};this.groups={};this.glist=[];this.batches={};this.doors=[];this.lampList=[];this.reg=[];this.pickList=[];this.curtains=[];this.labels=[];
  this.stdMats=[];this.dynG=[];this.upG=[];this.planG=[];this.visited=new Set();this.angIdx={};this.curRoom=null;
  this.last=performance.now();this.mapT=0;this.lightT=0;this.dwellT=0;this.hoverT=0;
 }
 async init(){
  const p=(v,l)=>{this.cb.onProgress&&this.cb.onProgress(v,l);return new Promise(r=>setTimeout(r,16));};
  const box=this.box;this.mobile=matchMedia('(pointer:coarse)').matches||innerWidth<700;
  const cv=this.cv=document.createElement('canvas');cv.className='eng-canvas';box.appendChild(cv);
  try{this.r=new T.WebGLRenderer({canvas:cv,antialias:!this.mobile,powerPreference:'high-performance'});}catch(e){throw new Error('WebGL is not available on this device.');}
  this.r.setPixelRatio(Math.min(devicePixelRatio||1,this.mobile?1.5:1.75));this.r.shadowMap.enabled=true;this.r.shadowMap.type=T.PCFSoftShadowMap;this.r.shadowMap.autoUpdate=false;
  this.r.outputEncoding=T.sRGBEncoding;this.r.toneMapping=T.ACESFilmicToneMapping;this.r.toneMappingExposure=.95;
  this.scene=new T.Scene();this.cam=new T.PerspectiveCamera(68,1,0.05,600);this.makeEnv();
  this.lab=document.createElement('div');this.lab.className='rlabels';box.appendChild(this.lab);
  this.tip=document.createElement('div');this.tip.className='etip';box.appendChild(this.tip);
  this.mlab=document.createElement('div');this.mlab.className='emeas';box.appendChild(this.mlab);
  this.L.levels.forEach((lv,li)=>{lv.rooms.forEach(r=>r.key=r.name+'|'+li);const d=new T.Group(),u=new T.Group(),pg=new T.Group();this.scene.add(d,u,pg);this.dynG.push(d);this.upG.push(u);this.planG.push(pg);});
  await p(.05,'Preparing materials');
  this.buildLights();await p(.15,'Raising walls');
  this.buildStructure();await p(.45,'Placing furniture');
  this.buildFurniture();await p(.7,'Fitting doors, curtains and lights');
  this.buildCurtains();this.buildDetails();this.buildAO();this.buildPlanOverlay();await p(.82,'Landscaping');
  this.buildEnv();this.buildMarkers();this.flush();await p(.92,'Finishing');
  this.outline=new T.BoxHelper(new T.Mesh(BOXG),0xD4AF70);this.outline.visible=false;this.outline.material.depthTest=false;this.scene.add(this.outline);
  this.mgroup=new T.Group();this.scene.add(this.mgroup);
  this.setupInput();this.resize();this.addEventListener();
  const e=this.L.start;this.walk.x=e[0];this.walk.z=e[1];this.walk.yaw=e[2]*D2R;this.walk.pitch=-.05;this.walk.fov=this.viewFov();this.walk.y=e[3]*this.L.FH;
  this.applyDay();this.applyVis();this.applyCamera();
  this.loop=this.loop.bind(this);requestAnimationFrame(this.loop);this.cb.onProgress&&this.cb.onProgress(1,'Ready');
 }
 /* ── materials & batches ── */
 mat(color,o){o=o||{};const k=color+(o.glass?'g':'')+(o.water?'w':'')+(o.emis||'')+(o.shin?'s':'');if(this.matc[k])return this.matc[k];
  let m;
  if(o.glass)m=new T.MeshStandardMaterial({color:'#d9eef4',transparent:true,opacity:.2,roughness:.04,metalness:.15,depthWrite:false,side:T.DoubleSide});
  else if(o.water)m=new T.MeshStandardMaterial({color,transparent:true,opacity:.82,roughness:.05,metalness:.1,emissive:'#0a3a4c'});
  else m=new T.MeshStandardMaterial({color,roughness:o.shin?.3:.78,metalness:0});
  m.userData.ei=o.glass?1.2:.3;this.stdMats.push(m);
  if(o.emis&&!o.glass)m.emissive=new T.Color(o.emis);
  return this.matc[k]=m;}
 /* physically based materials: wood grain, woven fabric, leather, brushed steel, chrome, brass, ceramic, stone, plaster */
 pbr(kind,color){const k='p:'+kind+':'+color;if(this.matc[k])return this.matc[k];const K=AURUM.PBR.KINDS[kind]||AURUM.PBR.KINDS.paint,tx=AURUM.PBR.tex(kind);
  const m=new T.MeshStandardMaterial({color,roughness:K.r,metalness:K.m||0,map:K.marble?makeTex('marble'):(tx.map||null),normalMap:tx.normal||null,roughnessMap:tx.rough||null,normalScale:new T.Vector2(K.ns||.5,K.ns||.5)});
  m.userData.uvS=K.marble?2.4:(K.tile||0);m.userData.ei=(K.e||.8)*.45;this.stdMats.push(m);return this.matc[k]=m;}
 mf(col,o){o=o||{};return (o.k&&!o.glass&&!o.water&&!o.emis)?this.pbr(o.k,col):this.mat(col,o);}
 floorMat(kind){const k='f:'+kind;if(this.matc[k])return this.matc[k];const t=makeTex(kind);
  const R={marble:.16,tile:.2,stone:.3,wood:.42,wood2:.38,deck:.7,paver:.85,concrete:.9,carpet:1,balcony:.8}[kind]||.7;
  const m=new T.MeshStandardMaterial({map:t,roughness:R,metalness:0,bumpMap:t,bumpScale:kind==='marble'?.15:(kind==='wood'||kind==='wood2'||kind==='deck'||kind==='tile'||kind==='paver'||kind==='balcony')?1.2:.6});
  m.userData.ei=kind==='marble'?.7:kind==='tile'?.5:.25;this.stdMats.push(m);return this.matc[k]=m;}
 /* image-based light: a soft sky, window panels and warm floor so metal, glass and polish reflect something believable */
 makeEnv(){try{const pm=new T.PMREMGenerator(this.r),s=new T.Scene(),c=document.createElement('canvas');c.width=8;c.height=256;const g=c.getContext('2d'),gr=g.createLinearGradient(0,0,0,256);
   gr.addColorStop(0,'#9fc4e8');gr.addColorStop(.5,'#eef2f6');gr.addColorStop(.52,'#cbb89a');gr.addColorStop(1,'#6a5a46');g.fillStyle=gr;g.fillRect(0,0,8,256);
   s.add(new T.Mesh(new T.SphereGeometry(20,32,16),new T.MeshBasicMaterial({map:new T.CanvasTexture(c),side:T.BackSide})));
   [[0,6,-14,16,9],[-16,4,0,8,7],[15,5,6,9,8]].forEach(p=>{const m=new T.Mesh(new T.PlaneGeometry(p[3],p[4]),new T.MeshBasicMaterial({color:'#fff7ea',side:T.DoubleSide}));m.position.set(p[0],p[1],p[2]);m.lookAt(0,2,0);s.add(m);});
   this.envTex=pm.fromScene(s,.02).texture;this.scene.environment=this.envTex;pm.dispose();}catch(e){console.warn('env map unavailable',e);}}
 /* soft contact shadows under furniture and darkening where walls meet the floor */
 aoMats(){if(this._aoM)return this._aoM;const c1=document.createElement('canvas');c1.width=c1.height=64;const g=c1.getContext('2d');
  for(let i=0;i<16;i++){g.fillStyle='rgba(0,0,0,.05)';const p=i*1.9,w=64-2*p,r=Math.max(2,18-i);g.beginPath();g.moveTo(p+r,p);g.arcTo(p+w,p,p+w,p+w,r);g.arcTo(p+w,p+w,p,p+w,r);g.arcTo(p,p+w,p,p,r);g.arcTo(p,p,p+w,p,r);g.fill();}
  const c2=document.createElement('canvas');c2.width=4;c2.height=64;const h=c2.getContext('2d'),gr=h.createLinearGradient(0,0,0,64);gr.addColorStop(0,'rgba(0,0,0,.5)');gr.addColorStop(.35,'rgba(0,0,0,.16)');gr.addColorStop(1,'rgba(0,0,0,0)');h.fillStyle=gr;h.fillRect(0,0,4,64);
  const mk=t=>new T.MeshBasicMaterial({map:new T.CanvasTexture(t),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
  return this._aoM={soft:mk(c1),grad:mk(c2)};}
 buildAO(){
  const M=this.aoMats(),L=this.L,PL=new T.PlaneGeometry(1,1),NO=new Set(['rug','pool','spa','palm','bush','screen','panel','plant']);
  L.levels.forEach((lv,li)=>{
   lv.furn.forEach(f=>{if(NO.has(f.type))return;const pad=.09,x0=f.x0-pad,x1=f.x1+pad,z0=f.z0-pad,z1=f.z1+pad;
    this.addBox(li,'ao',M.soft,x0,lv.base+.0175,z0,x1,lv.base+.0182,z1,0);});});
  (this._faces||[]).forEach(f=>{const pc=f.pc,li=f.li,base=L.levels[li].base,depth=.5,len=f.len;if(len<.1)return;
   let cx,cz,ry;if(f.hor){cx=(pc.x0+pc.x1)/2;cz=f.sgn>0?pc.z1+depth/2:pc.z0-depth/2;ry=f.sgn>0?0:Math.PI;}else{cz=(pc.z0+pc.z1)/2;cx=f.sgn>0?pc.x1+depth/2:pc.x0-depth/2;ry=f.sgn>0?Math.PI/2:-Math.PI/2;}
   const q=new T.Quaternion().setFromEuler(new T.Euler(-Math.PI/2,ry,0,'YXZ'));
   this.batch(li,'aow',M.grad,0).add(PL,new T.Matrix4().compose(new T.Vector3(cx,base+.0178,cz),q,new T.Vector3(len,depth,1)));});
 }
 grp(li,tag){const k=li+'|'+tag;if(!this.groups[k]){const g=new T.Group();g.userData={li,tag};this.scene.add(g);this.groups[k]=g;this.glist.push(g);}return this.groups[k];}
 batch(li,tag,mat,uvS){const k=li+'|'+tag+'|'+mat.uuid;if(!this.batches[k])this.batches[k]={li,tag,b:new Batch(mat,uvS)};return this.batches[k].b;}
 addBox(li,tag,mat,x0,y0,z0,x1,y1,z1,uvS){
  const m=new T.Matrix4().compose(new T.Vector3((x0+x1)/2,(y0+y1)/2,(z0+z1)/2),new T.Quaternion(),new T.Vector3(x1-x0,y1-y0,z1-z0));
  this.batch(li,tag,mat,uvS||mat.userData.uvS||0).add(BOXG,m);}
 flush(){
  Object.values(this.batches).forEach(({li,tag,b})=>{if(!b.c)return;const m=b.mesh();
   m.castShadow=!(tag==='floor'||tag==='glass'||tag==='water'||tag==='rail'||tag==='ao'||tag==='aow');m.receiveShadow=!(tag==='glass'||tag==='ao'||tag==='aow');
   if(tag==='furn')m.userData.mat0=m.material;
   this.grp(li,tag).add(m);});
  this.batches={};}
 /* ── registry of interactive things ── */
 addReg(e,meshes){e.meshes=meshes;meshes.forEach(m=>{m.userData.reg=e;this.pickList.push(m);});this.reg.push(e);return e;}
 /* ── structure ── */
 buildStructure(){
  const L=this.L,P=this.P,H=L.H,FH=L.FH,wallMat=this.pbr('plaster',P.wallColor||'#f4eee2'),railMat=this.mat('#c9a35c'),glassMat=this.mat('#fff',{glass:1}),frame=this.mat('#2a2a2e'),ceilMat=this.mat('#f7f3ea'),roofMat=this.mat('#bdb7aa'),trim=this.mat('#ece6da');
  L.levels.forEach((lv,li)=>{
   const base=lv.base;
   lv.pieces.forEach(pc=>{
    const y0=base+pc.y0,y1=base+pc.y1;
    if(pc.glass){this.addBox(li,'rail',glassMat,pc.x0,y0,pc.z0,pc.x1,y1,pc.z1);this.addBox(li,'lo',railMat,pc.x0-.02,y1-.03,pc.z0-.02,pc.x1+.02,y1,pc.z1+.02);return;}
    const cut=base+CUT;
    if(y0<cut)this.addBox(li,'lo',wallMat,pc.x0,y0,pc.z0,pc.x1,Math.min(y1,cut),pc.z1,0);
    if(y1>cut)this.addBox(li,'up',wallMat,pc.x0,Math.max(y0,cut),pc.z0,pc.x1,y1,pc.z1,0);
    if(pc.y0<0.01&&pc.col&&(pc.x1-pc.x0>.05)&&(pc.z1-pc.z0>.05)){this.addBox(li,'lo',trim,pc.x0-.014,base,pc.z0-.014,pc.x1+.014,base+.11,pc.z1+.014);this.addBox(li,'lo',trim,pc.x0-.021,base+.11,pc.z0-.021,pc.x1+.021,base+.132,pc.z1+.021);}
   });
   lv.openings.forEach(o=>{
    if(!lv.pieces.some(p=>!p.glass&&o.x>=p.x0-.05&&o.x<=p.x1+.05&&o.z>=p.z0-.05&&o.z<=p.z1+.05&&p.y1>o.head+.05))return; // no wall here (open rail / yard) → no free-standing frame
    const hor=o.hor,w=o.w,t=o.t,y0=base+o.sill,y1=base+o.head;
    const bx=(a0,a1,b0,b1,yy0,yy1,mat,tag)=>{
     if(hor)this.addBox(li,tag||'up',mat,o.x+a0,yy0,o.z+b0,o.x+a1,yy1,o.z+b1);else this.addBox(li,tag||'up',mat,o.x+b0,yy0,o.z+a0,o.x+b1,yy1,o.z+a1);};
    const arch=this.pbr('paint','#f1ece1');
    const frameBoards=()=>{const A=.075,ad=.013;[1,-1].forEach(sg=>{const b0=sg>0?t/2:-t/2-ad,b1=sg>0?t/2+ad:-t/2;bx(-w/2-A,-w/2,b0,b1,y0,y1+A,arch,'up');bx(w/2,w/2+A,b0,b1,y0,y1+A,arch,'up');bx(-w/2-A,w/2+A,b0,b1,y1,y1+A,arch,'up');});};
    if(o.kind==='w'||o.kind==='W'){
     const sillM=this.pbr('stone','#ece7dc');bx(-w/2-.04,w/2+.04,-t*.62,t*.62,y0-.035,y0,sillM);frameBoards();this.makeWindow(li,o,base);
    }else if(o.kind==='o'||o.kind==='d'){
     const f=.05;bx(-w/2,-w/2+f,-t*.55,t*.55,y0,y1,arch,'up');bx(w/2-f,w/2,-t*.55,t*.55,y0,y1,arch,'up');bx(-w/2,w/2,-t*.55,t*.55,y1-f,y1,arch,'up');frameBoards();
     if(o.kind==='d')this.makeDoor(li,o,base);
    }else if(o.kind==='s'){this.makeSlider(li,o,base);}
   });
   const nextLv=li<L.levels.length-1;
   lv.rooms.forEach(r=>{
    r.rects.forEach(q=>{
     if(!r.void){const fy=base+(r.out?0.005:0.015);this.addBox(li,'floor',this.floorMat(r.floor),q[0],base-0.12,q[1],q[2],fy,q[3],makeTex(r.floor).userData.size);}
     if(!r.out||r.roof){
      let skip=false;if(L.stairs.length&&nextLv){skip=L.stairs.some(s=>q[0]<s.x1&&q[2]>s.x0&&q[1]<s.z1&&q[3]>s.z0);}
      if(!skip)this.addBox(li,'ceil',nextLv?ceilMat:roofMat,q[0]-.1,base+H,q[1]-.1,q[2]+.1,base+(nextLv?FH:H+0.15),q[3]+.1);
     }
    });
   });
  });
  this.paintWalls();
  L.stairs.forEach(s=>{
   const m=this.mat('#a98558');
   if(s.h!==undefined){this.addBox(0,'stairs',m,s.x0,0,s.z0,s.x1,s.h,s.z1);return;}
   const n=Math.max(2,Math.round(Math.abs(s.b[0]-s.a[0])/0.26)),dir=Math.sign(s.b[0]-s.a[0]),len=Math.abs(s.b[0]-s.a[0]);
   for(let i=0;i<n;i++){const xa=s.a[0]+dir*len*i/n,xb=s.a[0]+dir*len*(i+1)/n,h=s.a[1]+(s.b[1]-s.a[1])*(i+1)/n;
    this.addBox(0,'stairs',m,Math.min(xa,xb),0,s.z0,Math.max(xa,xb),h,s.z1);}
  });
 }
 /* every room gets its own wall colour, with one accent wall (the longest uninterrupted wall) */
 paintWalls(){
  const L=this.L;
  L.levels.forEach((lv,li)=>{
   const base=lv.base,faces=[],tally={};
   lv.pieces.forEach(pc=>{if(pc.glass)return;const lx=pc.x1-pc.x0,lz=pc.z1-pc.z0,hor=lx>=lz,len=hor?lx:lz;if(len<.08)return;
    const mx=(pc.x0+pc.x1)/2,mz=(pc.z0+pc.z1)/2;
    const sides=hor?[[mx,pc.z1+.3,'S',1],[mx,pc.z0-.3,'N',-1]]:[[pc.x1+.3,mz,'E',1],[pc.x0-.3,mz,'W',-1]];
    sides.forEach(s=>{const rm=this.roomAtPoint(s[0],s[1],li);if(!rm||rm.out||rm.void)return;faces.push({pc,hor,dir:s[2],sgn:s[3],rm});const t=tally[rm.key]||(tally[rm.key]={});t[s[2]]=(t[s[2]]||0)+len;});});
   const accent={};Object.keys(tally).forEach(k=>{let b=null,bv=-1;for(const d in tally[k])if(tally[k][d]>bv){bv=tally[k][d];b=d;}accent[k]=b;});
   const cut=base+CUT,E=.006;
   faces.forEach(f=>{const pc=f.pc,pal=AURUM.roomPaint(f.rm.name,false);f.li=li;f.acc=f.dir===accent[f.rm.key];f.len=f.hor?pc.x1-pc.x0:pc.z1-pc.z0;(this._faces=this._faces||[]).push(f);const m=this.pbr('plaster',f.dir===accent[f.rm.key]?pal.accent:pal.base),y0=base+pc.y0,y1=base+pc.y1;
    let a0,a1,b0,b1;
    if(f.hor){a0=pc.x0;a1=pc.x1;b0=f.sgn>0?pc.z1:pc.z0-E;b1=f.sgn>0?pc.z1+E:pc.z0;}else{a0=pc.z0;a1=pc.z1;b0=f.sgn>0?pc.x1:pc.x0-E;b1=f.sgn>0?pc.x1+E:pc.x0;}
    const put=(tag,ya,yb)=>{if(yb-ya<.005)return;if(f.hor)this.addBox(li,tag,m,a0,ya,b0,a1,yb,b1);else this.addBox(li,tag,m,b0,ya,a0,b1,yb,a1);};
    if(y0<cut)put('lo',y0,Math.min(y1,cut));if(y1>cut)put('up',Math.max(y0,cut),y1);});
  });
 }
 /* ── tiny real-life details: art, switches, vents, smoke alarms, mouldings, handles, doormat ── */
 dbox(li,tag,x,y,z,w,h,d,col,o){o=o||{};const q=new T.Quaternion().setFromEuler(new T.Euler(o.rx||0,o.ry||0,0,'YXZ'));
  this.batch(li,tag,this.mf(col,o),this.mf(col,o).userData.uvS||0).add(BOXG,new T.Matrix4().compose(new T.Vector3(x,this.L.levels[li].base+y+h/2,z),q,new T.Vector3(w,h,d)));}
 dcyl(li,tag,x,y,z,r,h,col,seg,o){this.batch(li,tag,this.mf(col,o||{}),this.mf(col,o||{}).userData.uvS||0).add(cylG(seg||12),new T.Matrix4().compose(new T.Vector3(x,this.L.levels[li].base+y+h/2,z),new T.Quaternion(),new T.Vector3(r,h,r)));}
 wallBox(f,u,y,w,h,d,col,o){const pc=f.pc,E=.006;
  if(f.hor){const z=(f.sgn>0?pc.z1:pc.z0)+f.sgn*(E+d/2);this.dbox(f.li,'up',u,y,z,w,h,d,col,o);}
  else{const x=(f.sgn>0?pc.x1:pc.x0)+f.sgn*(E+d/2);this.dbox(f.li,'up',x,y,u,d,h,w,col,o);}}
 buildDetails(){
  const L=this.L,H=L.H,faces=this._faces||[],TALLT=new Set(['wardrobe','shelf','fridge','partwall','rack','panel','screen']);
  const tallIn=(li,r)=>L.levels[li].furn.some(q=>TALLT.has(q.type)&&q.x0<r[2]&&q.x1>r[0]&&q.z0<r[3]&&q.z1>r[1]);
  const front=(f,u,half,depth)=>f.hor?[u-half,f.sgn>0?f.pc.z1:f.pc.z0-depth,u+half,f.sgn>0?f.pc.z1+depth:f.pc.z0]:[f.sgn>0?f.pc.x1:f.pc.x0-depth,u-half,f.sgn>0?f.pc.x1+depth:f.pc.x0,u+half];
  const mid=f=>f.hor?(f.pc.x0+f.pc.x1)/2:(f.pc.z0+f.pc.z1)/2;
  // crown moulding along the ceiling line
  faces.forEach(f=>{if(f.pc.y1<H-.02||f.len<.3)return;this.wallBox(f,mid(f),H-.075,f.len,.075,.03,'#f8f4ec');});
  // framed art on the best walls, an air-conditioner high on another
  const byRoom={};faces.forEach(f=>{(byRoom[f.rm.key]=byRoom[f.rm.key]||[]).push(f);});
  Object.keys(byRoom).forEach(k=>{const fs=byRoom[k].slice().sort((p,q)=>(q.acc-p.acc)||(q.len-p.len)),rm=fs[0].rm,ty=AURUM.roomType(rm.name,rm.out).type,pal=AURUM.roomPaint(rm.name,false),li=fs[0].li;
   if(ty==='bed'||ty==='living'||ty==='study'||ty==='entry'){let placed=0;
    for(const f of fs){if(f.len<1.5||(f.pc.y1<H-.1||f.pc.y0>.05))continue;const u=mid(f),half=Math.min(.5,f.len*.3);if(tallIn(li,front(f,u,half,.8)))continue;
     const w=Math.min(1.0,f.len*.38),h=w*.72,y=1.25;
     this.wallBox(f,u,y,w,h,.032,placed?'#c9a35c':'#3b2d22');this.wallBox(f,u,y+.04,w-.08,h-.08,.036,'#f6f2ea');
     const cw=w-.18,ch=h-.18;this.wallBox(f,u-cw*.18,y+.09,cw*.5,ch,.04,placed?pal.accent:pal.a2);this.wallBox(f,u+cw*.2,y+.09+ch*.25,cw*.35,ch*.7,.042,placed?pal.a2:pal.accent);this.wallBox(f,u+cw*.05,y+.09+ch*.55,cw*.25,ch*.3,.044,'#f2c14e');
     f.used=true;placed++;if(placed>=2)break;}
    if((ty==='bed'||ty==='living'||ty==='study')&&rm.area>9){
     for(const f of fs){if(f.used||f.len<1.8||(f.pc.y1<H-.1||f.pc.y0>.05))continue;const u=mid(f);if(tallIn(li,front(f,u,.5,.9)))continue;
      this.wallBox(f,u,H-.58,.9,.27,.2,'#f6f6f4');this.wallBox(f,u,H-.58,.9,.05,.205,'#e2e4e6');this.wallBox(f,u+.3,H-.46,.04,.015,.21,'#7fe08a',{emis:'#2a7a35'});f.used=true;break;}}
   }
   if(ty==='util'&&rm.area>6){ // a wall clock in the kitchen
    for(const f of fs){if(f.len<1.6||(f.pc.y1<H-.1||f.pc.y0>.05))continue;const u=mid(f);if(tallIn(li,front(f,u,.4,.7)))continue;
     this.wallBox(f,u,1.75,.3,.3,.04,'#2a2a2e');this.wallBox(f,u,1.79,.22,.22,.046,'#f8f4ec');this.wallBox(f,u+.02,1.9,.012,.09,.05,'#222');this.wallBox(f,u+.03,1.9,.07,.012,.05,'#222');break;}}
  });
  // light switches beside every door; window handles
  L.levels.forEach((lv,li)=>lv.openings.forEach(o=>{
   if(o.kind==='d'){[1,-1].forEach(n=>{const along=n*(o.w/2+.15),px=o.hor?o.x+along:o.x,pz=o.hor?o.z:o.z+along,probe=o.hor?[px,o.z+.35*n]:[o.x+.35*n,pz],rm=this.roomAtPoint(probe[0],probe[1],li);if(!rm||rm.out||rm.void)return;
     const pc=lv.pieces.find(q=>!q.glass&&q.y0<1.1&&q.y1>1.3&&(o.hor?(px>q.x0+.06&&px<q.x1-.06&&o.z>=q.z0-.01&&o.z<=q.z1+.01):(pz>q.z0+.06&&pz<q.z1-.06&&o.x>=q.x0-.01&&o.x<=q.x1+.01)));if(!pc)return;
     const fc={pc,hor:o.hor,sgn:n,li};this.wallBox(fc,o.hor?px:pz,1.16,.08,.08,.008,'#f9f9f7');this.wallBox(fc,o.hor?px:pz,1.19,.035,.025,.014,'#d9d9d4');this.wallBox(fc,o.hor?px:pz,1.135,.035,.02,.012,'#d9d9d4');});}
   else if(o.kind==='w'||o.kind==='W'){const t=[1,-1].find(n=>{const rm=this.roomAtPoint(o.hor?o.x:o.x+.35*n,o.hor?o.z+.35*n:o.z,li);return rm&&!rm.out;});if(!t)return;
    const y=(o.sill+o.head)/2-.05,hx=o.hor?o.x+o.w/2-.09:o.x+t*(o.t*.3+.03),hz=o.hor?o.z+t*(o.t*.3+.03):o.z+o.w/2-.09;
    this.dbox(li,'up',hx,y,hz,o.hor?.02:.03,.1,o.hor?.03:.02,'#c9a35c');}
  }));
  // smoke alarms, ceiling-light trims
  L.levels.forEach((lv,li)=>lv.rooms.forEach(r=>{if(r.out||r.void)return;const x=r.cx+Math.min(.5,r.w*.1),z=r.cz+Math.min(.5,r.d*.1);
   this.dcyl(li,'up',x,H-.03,z,.055,.03,'#f4f4f0',12);this.dcyl(li,'up',x,H-.034,z,.008,.004,'#ff3b30',6,{emis:'#ff2010'});}));
  this.lampList.forEach(l=>{if(l.pend)return;this.dcyl(l.li,'up',l.pos[0],H-.018,l.pos[2],.19,.014,'#d9d3c6',16);});
  // doormat inside the main entrance
  const en=L.entry;let best=null,bd=3.5;L.levels[0].openings.forEach(o=>{if(o.kind!=='d')return;const d=Math.hypot(o.x-en[0],o.z-en[1]);if(d<bd){bd=d;best=o;}});
  if(best){const o=best,rm=this.roomAtPoint(en[0],en[1],0),n=[1,-1].find(s=>{const r2=this.roomAtPoint(o.hor?o.x:o.x+.4*s,o.hor?o.z+.4*s:o.z,0);return r2&&!r2.out&&(!rm||r2===rm||true);});
   if(n){const cx=o.hor?o.x:o.x+n*.5,cz=o.hor?o.z+n*.5:o.z,w=.9,d=.55;
    this.dbox(0,'furn',cx,.016,cz,o.hor?w:d,.012,o.hor?d:w,'#4a3a2c');this.dbox(0,'furn',cx,.026,cz,o.hor?w-.1:d-.1,.006,o.hor?d-.1:w-.1,'#7a6248');}}
 }
 /* hinged door with click-to-toggle + auto open */
 makeDoor(li,o,base){
  const g=new T.Group(),hor=o.hor,w=o.w-.045,hg=o.hg?1:0,h=2.04;
  const hx=hor?(o.x+(hg?o.w/2:-o.w/2)):o.x,hz=hor?o.z:(o.z+(hg?o.w/2:-o.w/2));
  g.position.set(hx,base,hz);
  const lg=new T.Group(),off=(hg?-1:1)*(w/2+.01);lg.position.set(hor?off:0,0,hor?0:off);lg.rotation.y=hor?0:-Math.PI/2;g.add(lg);
  const panel=new T.Mesh(roomDoorGeo(w,h),this.pbr('wood','#9b7a55'));panel.position.y=h/2+.012;panel.castShadow=true;lg.add(panel);
  const hd=new T.Mesh(doorHwGeo(w,h,hg),this.pbr('brass','#d4af6a'));hd.position.y=h/2+.012;lg.add(hd);
  this.upG[li].add(g);
  const d={g,o,li,open:0,manual:null,ang:(hor?-1:1)*o.sw*(hg?-1:1)*Math.PI/2*.95,cx:o.x,cz:o.z,base,slide:false,
   col:{on:false,li,c:hor?[o.x-o.w/2,o.z-o.t/2-.03,o.x+o.w/2,o.z+o.t/2+.03]:[o.x-o.t/2-.03,o.z-o.w/2,o.x+o.t/2+.03,o.z+o.w/2]}};
  this.L.dyn.push(d.col);this.doors.push(d);
  this.addReg({kind:'door',label:()=>d.open>.5?'Close door':'Open door',toggle:()=>this.toggleDoor(d),root:panel,reset:()=>{d.manual=null;d.col.on=false;}},[panel,hd]);}
 makeSlider(li,o,base){
  const hor=o.hor,w=o.w,y1=o.head,fm=this.pbr('steel','#2a2c30'),sg=new T.Group();sg.position.set(o.x,base,o.z);sg.rotation.y=hor?0:Math.PI/2;this.upG[li].add(sg);
  const hdr=new T.Mesh(mergeGeo('sl|trk|'+kf(w)+'|'+kf(y1),()=>[bx_(0,y1+.03,0,w+.1,.07,.09),bx_(0,.012,0,w+.06,.024,.09),bx_(0,.029,-.022,w,.012,.012),bx_(0,.029,.022,w,.012,.012)],.6),fm);sg.add(hdr);
  const panel=(x0,x1,zc,slide)=>{const g=new T.Group();g.position.set(0,0,zc);sg.add(g);const pw=x1-x0,cx=(x0+x1)/2,fh=y1-.03;
   const fr=new T.Mesh(mergeGeo('sl|fr|'+kf(pw)+'|'+kf(fh),()=>[bx_(0,.05,0,pw,.05,.042),bx_(0,fh-.05,0,pw,.05,.042),bx_(-pw/2+.025,fh/2,0,.05,fh,.042),bx_(pw/2-.025,fh/2,0,.05,fh,.042)],.6),fm);fr.position.x=cx;g.add(fr);
   const gl=new T.Mesh(new T.BoxGeometry(pw-.08,fh-.12,.008),this.mat('#fff',{glass:1}));gl.position.set(cx,fh/2,0);g.add(gl);
   const hdl=new T.Mesh(mergeGeo('sl|hd',()=>[bx_(0,0,0,.022,.2,.022),bx_(0,0,.016,.012,.2,.012)]),this.pbr('chrome','#d9dde1'));hdl.position.set(slide?x0+.07:x1-.07,1.0,.03);g.add(hdl);
   return {g,gl,hdl};};
  panel(-w/2,0,-.024,false);const sp=panel(0,w/2,.024,true);
  const d={g:sp.g,o,li,open:0,manual:null,slide:true,hor,w,cx:o.x,cz:o.z,base,
   col:{on:false,li,c:hor?[o.x-o.w/2,o.z-o.t/2-.03,o.x+o.w/2,o.z+o.t/2+.03]:[o.x-o.t/2-.03,o.z-o.w/2,o.x+o.t/2+.03,o.z+o.w/2]}};
  this.L.dyn.push(d.col);this.doors.push(d);
  this.addReg({kind:'slider',label:()=>d.open>.5?'Close sliding door':'Open sliding door',toggle:()=>this.toggleDoor(d),root:sp.g,reset:()=>{d.manual=null;d.col.on=false;}},[sp.gl,sp.hdl]);}
 /* casement window: fixed frame, glazed sashes on hinges, espagnolette handles. Sashes swing into the room. */
 makeWindow(li,o,base){
  const hor=o.hor,w=o.w,hh=o.head-o.sill,fm=this.pbr('steel','#2a2c30'),gm=this.mat('#fff',{glass:1}),br=this.pbr('brass','#d4af6a');
  const tn=[1,-1].find(n=>{const rm=this.roomAtPoint(hor?o.x:o.x+.4*n,hor?o.z+.4*n:o.z,li);return rm&&!rm.out;})||1;
  const g=new T.Group();g.position.set(o.x,base+o.sill,o.z);g.rotation.y=hor?(tn>0?0:Math.PI):(tn>0?Math.PI/2:-Math.PI/2);this.upG[li].add(g);
  const fw=.05,sw=Math.min(w/2-.002,.95),mid=w-2*sw;
  const fixed=new T.Mesh(mergeGeo('win|fx|'+kf(w)+'|'+kf(hh)+'|'+kf(mid),()=>{const P=[bx_(0,fw/2,0,w,fw,.06),bx_(0,hh-fw/2,0,w,fw,.06),bx_(-w/2+fw/2,hh/2,0,fw,hh,.06),bx_(w/2-fw/2,hh/2,0,fw,hh,.06)];
   if(mid>.1)P.push(bx_(-mid/2+.02,hh/2,0,.04,hh,.05),bx_(mid/2-.02,hh/2,0,.04,hh,.05),bx_(0,hh*.62,0,mid,.03,.04));return P;},.6),fm);g.add(fixed);
  if(mid>.1){const mg=new T.Mesh(new T.BoxGeometry(mid-.04,hh-2*fw,.008),gm);mg.position.set(0,hh/2,0);g.add(mg);}
  const sashes=[],sh=hh-2*fw-.012,swi=sw-fw-.006;
  [-1,1].forEach(s=>{const piv=new T.Group();piv.position.set(s*(w/2-fw),fw+.006,0);g.add(piv);
   const cx=-s*swi/2,fr=new T.Mesh(mergeGeo('win|sash|'+kf(swi)+'|'+kf(sh),()=>[bx_(0,.03,0,swi,.06,.04),bx_(0,sh-.03,0,swi,.06,.04),bx_(-swi/2+.03,sh/2,0,.06,sh,.04),bx_(swi/2-.03,sh/2,0,.06,sh,.04),bx_(0,sh*.55,0,swi-.1,.022,.03)],.6),fm);fr.position.set(cx,0,0);piv.add(fr);
   const gl=new T.Mesh(new T.BoxGeometry(swi-.1,sh-.12,.008),gm);gl.position.set(cx,sh/2,0);piv.add(gl);
   const hdl=new T.Mesh(mergeGeo('win|hd',()=>[bx_(0,0,.03,.024,.12,.014),bx_(0,-.03,.045,.014,.07,.014,0,0,0)]),br);hdl.position.set(-s*(swi-.03),sh*.5,0);piv.add(hdl);
   sashes.push({piv,s,parts:[fr,gl,hdl]});});
  const e={kind:'window',t:0,target:0,root:sashes[0].parts[0],label:()=>e.target?'Close window':'Open window',toggle:()=>{e.target=e.target?0:1;},
   tick:dt=>{if(Math.abs(e.t-e.target)>.001){e.t+=(e.target-e.t)*Math.min(1,dt*5);sashes.forEach(q=>q.piv.rotation.y=q.s*(-1)*(-1)*1.15*e.t*(q.s<0?-1:1)*(q.s<0?1:1)*1);}},reset:()=>{e.target=0;}};
  e.tick=dt=>{if(Math.abs(e.t-e.target)>.001){e.t+=(e.target-e.t)*Math.min(1,dt*5);sashes.forEach(q=>{q.piv.rotation.y=(q.s<0?1:-1)*1.15*e.t;});}};
  this.addReg(e,sashes.reduce((A,q)=>A.concat(q.parts),[]));}
 toggleDoor(d){
  const w=this.walk;if(this.L.levelOf(w.y)===d.li&&d.open>.5&&Math.hypot(d.cx-w.x,d.cz-w.z)<(d.slide?.9:.8)){this.cb.onToast&&this.cb.onToast('Step out of the doorway first');return;}
  d.manual=d.open>.5?'closed':'open';d.col.on=d.manual==='closed';}
 openDoorsAlong(pts){const w=this.walk;let prev=[w.x,w.z];
  pts.forEach(p=>{const n=Math.max(1,Math.ceil(Math.hypot(p[0]-prev[0],p[1]-prev[1])/.3));
   for(let i=0;i<=n;i++){const x=prev[0]+(p[0]-prev[0])*i/n,z=prev[1]+(p[1]-prev[1])*i/n;
    this.doors.forEach(d=>{if(d.manual==='closed'&&Math.hypot(d.cx-x,d.cz-z)<.8){d.manual='open';d.col.on=false;}});}prev=p;});}
 /* ── furniture, with interactive parts ── */
 buildFurniture(){
  const L=this.L,F=AURUM.furn,self=this;
  this.lampMat=new T.MeshBasicMaterial({color:'#ffe2a8',side:T.DoubleSide});this.offMat=new T.MeshBasicMaterial({color:'#5f5a52',side:T.DoubleSide});
  L.levels.forEach((lv,li)=>{
   lv.furn.forEach(f=>{
    const fn=F[f.type];if(!fn)return;
    const ew=f.facing==='e'||f.facing==='w',w=ew?(f.z1-f.z0):(f.x1-f.x0),d=ew?(f.x1-f.x0):(f.z1-f.z0);
    const rot={s:0,n:Math.PI,e:Math.PI/2,w:-Math.PI/2}[f.facing]||0;
    const base=lv.base,om=new T.Matrix4().compose(new T.Vector3((f.x0+f.x1)/2,base+0.015,(f.z0+f.z1)/2),new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),rot),new T.Vector3(1,1,1));
    const dyn=this.dynG[li];
    const rmF=this.roomAtPoint((f.x0+f.x1)/2,(f.z0+f.z1)/2,li),pal=AURUM.roomPaint(rmF?rmF.name:'',rmF?rmF.out:true),fo=Object.assign({},f.o||{});
    const ctx={H:L.H,pal,
     box(x,y,z,W,Hh,Dd,col,o){o=o||{};const rbx=o.r>0,g=rbx?AURUM.PBR.rbGeo(W,Hh,Dd,o.r):BOXG,q=new T.Quaternion().setFromEuler(new T.Euler(o.rot||0,o.ry||0,o.rz||0,'YXZ'));
      const m4=new T.Matrix4().compose(new T.Vector3(x,y+Hh/2,z),q,rbx?new T.Vector3(1,1,1):new T.Vector3(W,Hh,Dd));m4.premultiply(om);const mt=self.mf(col,o);
      self.batch(li,o.water?'water':o.glass?'glass':'furn',mt,mt.userData.uvS||0).add(g,m4);},
     rbox(x,y,z,W,Hh,Dd,col,o){o=Object.assign({r:.012},o||{});this.box(x,y,z,W,Hh,Dd,col,o);},
     cyl(x,y,z,r,Hh,col,seg,axis,o){o=o||{};const q=new T.Quaternion().setFromEuler(new T.Euler(axis==='x'?0:(axis==='z'?Math.PI/2:0),0,axis==='x'?Math.PI/2:0,'XYZ')),m4=new T.Matrix4().compose(new T.Vector3(x,y+Hh/2,z),q,new T.Vector3(r,Hh,r));m4.premultiply(om);const mt=self.mf(col,o);
      self.batch(li,o.water?'water':'furn',mt,mt.userData.uvS||0).add(cylG(seg||12),m4);},
     tcyl(x,y,z,r0,r1,Hh,col,seg,o){o=o||{};const m4=new T.Matrix4().compose(new T.Vector3(x,y+Hh/2,z),new T.Quaternion().setFromEuler(new T.Euler(o.rot||0,0,o.rz||0)),new T.Vector3(1,1,1));m4.premultiply(om);const mt=self.mf(col,o);
      self.batch(li,'furn',mt,mt.userData.uvS||0).add(AURUM.PBR.tcyl(r0,r1,Hh,seg||12),m4);},
     sph(x,y,z,r,col,o){o=o||{};const m4=new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion(),new T.Vector3(r*(o.sx||1),r*(o.sy||.85),r*(o.sz||1)));m4.premultiply(om);const mt=self.mf(col,o);self.batch(li,'furn',mt,mt.userData.uvS||0).add(SPH,m4);},
     leaf(x,y,z,a,col){const q=new T.Quaternion().setFromEuler(new T.Euler(0,a,-.5,'YXZ'));const m4=new T.Matrix4().compose(new T.Vector3(x,y,z),q,new T.Vector3(1,1,1));
      m4.multiply(new T.Matrix4().compose(new T.Vector3(.9,0,0),new T.Quaternion(),new T.Vector3(1.8,.03,.4)));m4.premultiply(om);self.batch(li,'furn',self.mat(col),0).add(BOXG,m4);},
     /* openable cabinet / wardrobe doors: shaker leaves on hinges with hardware */
     doors(o){const n=o.n,lw=o.w/n,th=o.thick||.019,style=o.style||'shaker',x0=o.x0||0;
       for(let i=0;i<n;i++){const left=i<n/2,hx=x0+(left?(-o.w/2+i*lw):(-o.w/2+(i+1)*lw));
        const g=new T.Group();g.matrixAutoUpdate=false;g.matrix.copy(om);g.matrixWorldNeedsUpdate=true;dyn.add(g);
        const piv=new T.Group();piv.position.set(hx,o.y0,o.z);g.add(piv);
        const lwi=lw-.004,leaf=new T.Mesh(cabLeafGeo(lwi,o.h,th,style),self.pbr('wood',o.color));leaf.position.set(left?lw/2:-lw/2,o.h/2,0);leaf.castShadow=true;piv.add(leaf);
        const hw=new T.Mesh(cabHwGeo(lwi,o.h,th,left,o.handle||(o.h>1.2?'vbar':'bar'),o.hy||(o.h>1.2?1.05:o.h*.8)),self.pbr(o.hw||'brass',o.hwc||'#d4af6a'));hw.position.copy(leaf.position);piv.add(hw);
        const sign=left?-1:1;
        const e={kind:'door',t:0,target:0,root:leaf,label:()=>(e.target?'Close ':'Open ')+(o.name||'door'),toggle:()=>{e.target=e.target?0:1;},
         tick:dt=>{if(Math.abs(e.t-e.target)>.001){e.t+=(e.target-e.t)*Math.min(1,dt*6);piv.rotation.y=sign*1.8*e.t;}},reset:()=>{e.target=0;}};
        self.addReg(e,[leaf,hw]);}},
     /* complete drawer: front, four-sided box, runners and a pull */
     drawers(o){for(let i=0;i<o.n;i++){const hh=o.h/o.n,fw=o.w-.014,fh=hh-.012;
        const g=new T.Group();g.matrixAutoUpdate=false;g.matrix.copy(om);g.matrixWorldNeedsUpdate=true;dyn.add(g);
        const sl=new T.Group();sl.position.set(o.x||0,o.y0+hh*(i+.5),o.z);g.add(sl);
        const geo=mergeGeo('drw|'+kf(fw)+'|'+kf(fh),()=>{const P=[part(AURUM.PBR.rbGeo(fw,fh,.019,.003),0,0,0,1,1,1)],bw=fw-.05,bh=fh*.66,bd=.36;
          P.push(bx_(-bw/2,-fh*.1,-bd/2-.01,.012,bh,bd),bx_(bw/2,-fh*.1,-bd/2-.01,.012,bh,bd),bx_(0,-fh*.1,-bd-.016,bw,bh,.012),bx_(0,-fh*.1-bh/2+.005,-bd/2-.01,bw,.01,bd));return P;},1.0);
        const fr=new T.Mesh(geo,self.pbr('wood',o.color));fr.castShadow=true;sl.add(fr);
        const pw=Math.min(.16,o.w*.45),hwG=mergeGeo('drwhw|'+kf(pw),()=>[cy_(0,0,.03,.0055,pw,0,0,Math.PI/2,8),cy_(-pw/2+.02,0,.0135,.0045,.027,Math.PI/2,0,0,8),cy_(pw/2-.02,0,.0135,.0045,.027,Math.PI/2,0,0,8)]);
        const hd=new T.Mesh(hwG,self.pbr('brass','#d4af6a'));sl.add(hd);
        const e={kind:'drawer',t:0,target:0,root:fr,label:()=>(e.target?'Close ':'Open ')+'drawer',toggle:()=>{e.target=e.target?0:1;},
         tick:dt=>{if(Math.abs(e.t-e.target)>.001){e.t+=(e.target-e.t)*Math.min(1,dt*6);sl.position.z=o.z+.33*e.t;}},reset:()=>{e.target=0;}};
        self.addReg(e,[fr,hd]);}},
     /* mixer tap: chrome gooseneck, working lever, and a running water stream */
     tap(o){const h=o.h||.2,len=o.len||.17,drop=o.drop||.07,fall=o.fall||.24,ck='#d9dde1',yt=o.y+.02+h;
       this.cyl(o.x,o.y,o.z,.026,.02,ck,16,undefined,{k:'chrome'});this.cyl(o.x,o.y+.02,o.z,.013,h,ck,12,undefined,{k:'chrome'});
       this.sph(o.x,yt,o.z,.0165,ck,{k:'chrome',sy:1});
       this.cyl(o.x,yt-len/2,o.z+len/2,.0105,len,ck,12,'z',{k:'chrome'});this.sph(o.x,yt,o.z+len,.0125,ck,{k:'chrome',sy:1});
       this.cyl(o.x,yt-drop,o.z+len,.0105,drop,ck,12,undefined,{k:'chrome'});this.cyl(o.x,yt-drop-.012,o.z+len,.0145,.016,'#c9ced2',12,undefined,{k:'chrome'});
       const g=new T.Group();g.matrixAutoUpdate=false;g.matrix.copy(om);g.matrixWorldNeedsUpdate=true;dyn.add(g);
       const lev=new T.Group();lev.position.set(o.x+.012,o.y+.02+h*.3,o.z);g.add(lev);
       const lm=new T.Mesh(mergeGeo('lever',()=>[cy_(.0,0,0,.009,.02,0,0,Math.PI/2,10),bx_(.045,0,0,.09,.013,.016)]),self.pbr('chrome',ck));lev.add(lm);
       const wm=new T.MeshStandardMaterial({color:'#cfeaf6',transparent:true,opacity:.5,roughness:.05,emissive:'#0b2f44',emissiveIntensity:.25,depthWrite:false});
       const st=new T.Mesh(new T.CylinderGeometry(.0034,.0046,fall,8),wm);st.position.set(o.x,yt-drop-.02-fall/2,o.z+len);st.visible=false;g.add(st);
       const sp=new T.Mesh(new T.CylinderGeometry(.03,.02,.004,14),wm);sp.position.set(o.x,yt-drop-.02-fall,o.z+len);sp.visible=false;g.add(sp);
       const pk=new T.Mesh(new T.SphereGeometry(.07,8,6),INV);pk.position.set(o.x,yt-.02,o.z+len*.5);g.add(pk);
       const e={kind:'tap',t:0,target:0,root:lm,label:()=>e.target?'Turn tap off':'Turn tap on',toggle:()=>{e.target=e.target?0:1;},
        tick:dt=>{e.t+=(e.target-e.t)*Math.min(1,dt*8);lev.rotation.z=e.t*.9;const on=e.t>.08;st.visible=sp.visible=on;if(on){wm.opacity=.35+.15*Math.sin(performance.now()*.03)+.1*e.t;st.scale.x=st.scale.z=1+.12*Math.sin(performance.now()*.05);}},reset:()=>{e.target=0;}};
       self.addReg(e,[lm,pk,st]);},
     /* table lamp: base, stem, shade and a real light source */
     lamp(o){const wp=new T.Vector3(o.x,o.y,o.z).applyMatrix4(om),rm=self.roomAtPoint(wp.x,wp.z,li);
       const sh=new T.Mesh(new T.CylinderGeometry(o.r0||.1,o.r1||.16,o.h||.2,22,1,true),self.lampMat);sh.material=self.lampMat;sh.position.set(wp.x,wp.y+(o.h||.2)/2+(o.stem||.2),wp.z);dyn.add(sh);
       if(rm){const l=self.addLamp(li,wp.x,wp.y+(o.stem||.2)+(o.h||.2)*.5,wp.z,rm,sh,false,true);}},
     /* frameless glass shower door on stainless hinges */
     gdoor(o){const g=new T.Group();g.matrixAutoUpdate=false;g.matrix.copy(om);g.matrixWorldNeedsUpdate=true;dyn.add(g);
       const piv=new T.Group();piv.position.set(o.x,o.y,o.z);g.add(piv);const dir=o.dir||1,w=o.w,h=o.h;
       const gl=new T.Mesh(new T.BoxGeometry(w,h,.008),self.mat('#fff',{glass:1}));gl.position.set(dir*w/2,h/2,0);piv.add(gl);
       const hw=new T.Mesh(mergeGeo('gd|'+kf(w)+'|'+kf(h)+'|'+dir,()=>[cy_(0,.2,0,.008,.07,0,0,0,8),cy_(0,h-.2,0,.008,.07,0,0,0,8),cy_(dir*(w-.06),h*.5,.03,.008,.5,0,0,0,8),cy_(dir*(w-.06),h*.5+.2,.016,.005,.028,Math.PI/2,0,0,8),cy_(dir*(w-.06),h*.5-.2,.016,.005,.028,Math.PI/2,0,0,8)]),self.pbr('chrome','#d9dde1'));piv.add(hw);
       const e={kind:'door',t:0,target:0,root:gl,label:()=>(e.target?'Close':'Open')+' shower door',toggle:()=>{e.target=e.target?0:1;},tick:dt=>{if(Math.abs(e.t-e.target)>.001){e.t+=(e.target-e.t)*Math.min(1,dt*6);piv.rotation.y=-dir*1.55*e.t;}},reset:()=>{e.target=0;}};
       self.addReg(e,[gl,hw]);}
    };
    if(f.type==='bed'&&!fo.throw)fo.throw=pal.a2;
    if(f.type==='sofa'&&!fo.color){fo.color=pal.sofa;fo.cush=pal.a2;}
    if(f.type==='chair'&&fo.arm&&!fo.color)fo.color=pal.sofa;
    if(f.type==='rug')fo.color=pal.rug;
    if(f.type==='bench'&&!fo.color)fo.color=pal.accent;
    fn(w,d,fo,ctx);
    this.addSeats(f,li,om,w,d,rot,base);
   });
  });
  // ceiling lights (individual) and dining pendants
  const lampMat=this.lampMat,offMat=this.offMat;
  const addLamp=(...q)=>this.addLamp(...q);
  L.levels.forEach((lv,li)=>lv.rooms.forEach(r=>{
   if(r.out&&!r.roof)return;if(r.void)return;
   const n=Math.max(1,Math.round(r.area/28));
   for(let i=0;i<n;i++){const t=(i+.5)/n,x=r.w>=r.d?r.big[0]+r.w*t:r.cx,z=r.w>=r.d?r.cz:r.big[1]+r.d*t;
    const m=new T.Mesh(new T.SphereGeometry(1,20,8,0,Math.PI*2,Math.PI/2,Math.PI/2),lampMat);m.scale.set(.17,.075,.17);m.position.set(x,lv.base+L.H-.022,z);this.upG[li].add(m);
    this.dcyl(li,'up',x,L.H-.016,z,.21,.016,'#e9e4d9',20,{k:'steel'});this.dcyl(li,'up',x,L.H-.026,z,.045,.012,'#2b2d31',10);
    addLamp(li,x,lv.base+L.H-.35,z,r,m,false);}
  }));
  // pendants over dining tables
  L.levels.forEach((lv,li)=>lv.furn.forEach(f=>{
   if(f.type!=='table'||(f.o&&f.o.low)||(f.o&&f.o.round))return;const w=f.x1-f.x0,d=f.z1-f.z0;if(w*d<1.4)return;
   const cx=(f.x0+f.x1)/2,cz=(f.z0+f.z1)/2,rm=this.roomAtPoint(cx,cz,li);if(!rm||rm.out)return;
   const g=new T.Group(),H=L.H;
   const cord=new T.Mesh(new T.CylinderGeometry(.006,.006,.7,4),this.mat('#222'));cord.position.set(cx,lv.base+H-.35,cz);this.upG[li].add(cord);
   const shade=new T.Mesh(new T.CylinderGeometry(.1,.26,.22,24,1,true),lampMat);shade.material=lampMat;shade.position.set(cx,lv.base+H-.8,cz);this.upG[li].add(shade);
   const rim=new T.Mesh(new T.TorusGeometry(.26,.006,6,28),this.pbr('brass','#d4af6a'));rim.rotation.x=Math.PI/2;rim.position.set(cx,lv.base+H-.91,cz);this.upG[li].add(rim);
   const blb=new T.Mesh(new T.SphereGeometry(.035,10,8),new T.MeshBasicMaterial({color:'#fff8e6'}));blb.position.set(cx,lv.base+H-.84,cz);this.upG[li].add(blb);
   this.dcyl(li,'up',cx,H-.04,cz,.06,.04,'#2b2d31',12,{k:'steel'});
   addLamp(li,cx,lv.base+H-.9,cz,rm,shade,true);
  }));
 }
 addLamp(li,x,y,z,room,mesh,pend,small){const l={li,pos:[x,y,z],room,mesh,on:true,pend:!!pend,small:!!small};this.lampList.push(l);
  const pm=new T.Mesh(new T.SphereGeometry(pend?.32:(small?.2:.3),6,4),INV);pm.position.copy(mesh.position);(small?this.dynG[li]:this.upG[li]).add(pm);
  this.addReg({kind:'light',label:()=>l.on?'Switch light off':'Switch light on',toggle:()=>{l.on=!l.on;},root:mesh,reset:()=>{l.on=true;}},[pm]);return l;}
 addSeats(f,li,om,w,d,rot,base){
  const kinds={sofa:'sofa',chair:(f.o&&f.o.arm)?'armchair':(f.o&&f.o.stool)?'stool':'chair',recliner:'cinema seat',bench:'bench'};const kind=kinds[f.type];if(!kind)return;
  if(f.o&&f.o.round)return;
  const n=f.type==='sofa'?Math.max(1,Math.round((w-.4)/.8)):f.type==='bench'?Math.max(1,Math.round(w/.6)):1;
  for(let i=0;i<n;i++){
   const lx=-w/2+(i+.5)*w/n,v=new T.Vector3(lx,.45,.02).applyMatrix4(om);
   const pick=new T.Mesh(new T.BoxGeometry(w/n*.92,.55,d*.85),INV);pick.position.copy(v);pick.position.y=base+.5;pick.rotation.y=rot;this.dynG[li].add(pick);
   const seat={x:v.x,z:v.z,yaw:rot,li,kind};
   this.addReg({kind:'seat',label:()=>'Sit on the '+kind,toggle:()=>this.sitAt(seat),root:pick,reset:()=>{}},[pick]);
  }
 }
 buildCurtains(){
  const L=this.L;
  L.levels.forEach((lv,li)=>lv.openings.forEach(o=>{
   if(o.kind!=='s'&&o.kind!=='W')return;if(o.w<1.1)return;
   const hor=o.hor,tests=[[0,.4],[0,-.4]].map(t=>hor?[o.x,o.z+t[1]]:[o.x+t[1],o.z]);
   let side=0,rmC=null;for(let k=0;k<2;k++){const rm=this.roomAtPoint(tests[k][0],tests[k][1],li);if(rm&&!rm.out){side=k===0?1:-1;rmC=rm;break;}}
   if(!side)return;
   const top=Math.min(o.head+.25,L.H-.1),h=top-.04,col=this.mat(AURUM.roomPaint(rmC.name,false).a2);
   const g=new T.Group();g.position.set(o.x,lv.base+.04,o.z);if(!hor)g.rotation.y=Math.PI/2;
   const off=side*(hor?1:-1)*(o.t/2+.08);const pw=o.w/2+.1;const panels=[];
   [-1,1].forEach(sx=>{const pg=new T.Group();pg.position.set(sx*(o.w/2+.08),0,hor?off:off);const m=new T.Mesh(new T.BoxGeometry(pw,h,.035),col);m.position.set(-sx*pw/2,h/2,0);m.castShadow=true;pg.add(m);g.add(pg);panels.push({pg,m});});
   const bm=this.pbr('brass','#d4af6a'),rod=new T.Mesh(new T.CylinderGeometry(.01,.01,o.w+.4,12),bm);rod.rotation.z=Math.PI/2;rod.position.set(0,h+.03,off);g.add(rod);[-1,1].forEach(sx=>{const fn=new T.Mesh(new T.SphereGeometry(.022,12,8),bm);fn.position.set(sx*(o.w/2+.2),h+.03,off);g.add(fn);const br=new T.Mesh(new T.BoxGeometry(.02,.02,Math.abs(off)+.03),bm);br.position.set(sx*(o.w/2+.1),h+.03,off/2);g.add(br);});
   this.upG[li].add(g);
   const e={kind:'curtain',t:0,target:0,root:g,label:()=>e.target?'Open curtains':'Close curtains',toggle:()=>{e.target=e.target?0:1;},
    tick:dt=>{if(Math.abs(e.t-e.target)>.001){e.t+=(e.target-e.t)*Math.min(1,dt*4);panels.forEach(p=>p.pg.scale.x=.2+.8*e.t);}},reset:()=>{e.target=0;e.t=0;panels.forEach(p=>p.pg.scale.x=.2);}};
   panels.forEach(p=>p.pg.scale.x=.2);
   this.addReg(e,panels.map(p=>p.m));
   this.curtains.push(e);
  }));
 }
 buildPlanOverlay(){
  
  this.L.levels.forEach((lv,li)=>lv.rooms.forEach(r=>{if(r.void)return;const m=new T.MeshBasicMaterial({color:AURUM.roomType(r.name,r.out).color,transparent:true,opacity:.85,depthWrite:false});
   r.rects.forEach(q=>{const p=new T.Mesh(new T.PlaneGeometry(q[2]-q[0],q[3]-q[1]),m);p.rotation.x=-Math.PI/2;p.position.set((q[0]+q[2])/2,lv.base+.03,(q[1]+q[3])/2);this.planG[li].add(p);});}));
  this.planG.forEach(g=>g.visible=false);
  this.planMat=new T.MeshLambertMaterial({color:'#aeb4ba'});
 }
 setStyle(s){this.style=s;const plan=s==='plan';
  this.glist.forEach(g=>{if(g.userData.tag==='furn')g.children.forEach(m=>{m.material=plan?this.planMat:m.userData.mat0;});});
  this.applyVis();this.r.shadowMap.needsUpdate=true;}
 /* ── lights / environment ── */
 buildLights(){
  this.hemi=new T.HemisphereLight('#fff6e6','#b9b09c',.6);this.scene.add(this.hemi);
  const sun=this.sun=new T.DirectionalLight('#fff1d6',.9);const sb=this.L.site,cx=(sb.x0+sb.x1)/2,cz=(sb.z0+sb.z1)/2,ex=Math.max(sb.x1-sb.x0,sb.z1-sb.z0)*.6;
  sun.position.set(cx-ex*.5,ex*1.1,cz+ex*.7);sun.target.position.set(cx,0,cz);this.scene.add(sun,sun.target);
  sun.castShadow=true;const sc=sun.shadow.camera;sc.left=-ex;sc.right=ex;sc.top=ex;sc.bottom=-ex;sc.near=1;sc.far=ex*4;sun.shadow.mapSize.set(this.mobile?1024:2048,this.mobile?1024:2048);sun.shadow.bias=-.0004;sun.shadow.normalBias=.03;
  this.pool=[];for(let i=0;i<(this.mobile?4:6);i++){const l=new T.PointLight('#ffd7a0',0,9,1.6);this.scene.add(l);this.pool.push(l);}
 }
 buildEnv(){
  const P=this.P,L=this.L,sb=L.site,env=P.env;
  const gm=env==='apartment'?new T.MeshLambertMaterial({color:'#2a2d31'}):new T.MeshLambertMaterial({map:(()=>{const t=makeTex('grass').clone();t.needsUpdate=true;t.repeat.set(70,70);return t;})()});
  const g=new T.Mesh(new T.PlaneGeometry(600,600),gm);g.rotation.x=-Math.PI/2;g.position.set((sb.x0+sb.x1)/2,env==='apartment'?-16:-0.03,(sb.z0+sb.z1)/2);g.receiveShadow=env!=='apartment';this.scene.add(g);this.ground=g;
  if(env==='apartment'){
   const c=document.createElement('canvas');c.width=64;c.height=128;const x=c.getContext('2d');x.fillStyle='#2b3440';x.fillRect(0,0,64,128);
   for(let j=0;j<16;j++)for(let i=0;i<8;i++){if(Math.random()<.55){x.fillStyle=Math.random()<.5?'#ffd98a':'#9fb8d4';x.fillRect(i*8+1,j*8+2,5,4);}}
   const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;
   const cx=(sb.x0+sb.x1)/2,cz=(sb.z0+sb.z1)/2;
   for(let i=0;i<46;i++){const a=rnd()*6.283,d=45+rnd()*110,h=18+rnd()*70,w=8+rnd()*14;
    const mt=new T.MeshLambertMaterial({map:t.clone(),emissive:new T.Color('#000')});mt.map.needsUpdate=true;mt.map.repeat.set(w/8,h/12);mt.emissiveMap=mt.map;
    const b=new T.Mesh(new T.BoxGeometry(w,h,w),mt);b.position.set(cx+Math.cos(a)*d,-16+h/2,cz+Math.sin(a)*d);this.scene.add(b);(this.city=this.city||[]).push(b);}
  }
  this.scene.fog=new T.Fog('#cfe3ef',90,420);
 }
 buildMarkers(){
  this.marker=new T.Group();const cone=new T.Mesh(new T.ConeGeometry(.28,.9,18),new T.MeshBasicMaterial({color:'#D4AF70'}));cone.rotation.x=Math.PI;cone.position.y=1.3;
  const ring=new T.Mesh(new T.RingGeometry(.35,.5,28),new T.MeshBasicMaterial({color:'#D4AF70',side:T.DoubleSide,transparent:true,opacity:.9}));ring.rotation.x=-Math.PI/2;ring.position.y=.04;
  this.marker.add(cone,ring);this.marker.visible=false;this.scene.add(this.marker);
  this.dest=new T.Mesh(new T.RingGeometry(.18,.28,24),new T.MeshBasicMaterial({color:'#D4AF70',side:T.DoubleSide,transparent:true,opacity:.9}));this.dest.rotation.x=-Math.PI/2;this.dest.visible=false;this.scene.add(this.dest);
  this.L.levels.forEach((lv,li)=>lv.rooms.forEach(r=>{
   if(r.void&&li===0)return;const d=document.createElement('button');d.className='rlabel';d.innerHTML='<b>'+r.name+'</b><i></i>';
   d.querySelector('i').textContent=r.w.toFixed(1)+' × '+r.d.toFixed(1)+' m'+(this.P.img?' ≈':'');
   d.onclick=e=>{e.stopPropagation();this.goToRoom(r.name,li);};this.lab.appendChild(d);this.labels.push({el:d,r,li});}));
 }
 /* ── visibility / day-night ── */
 topLevel(){return this.mode==='walk'?this.L.levels.length-1:(this.sel<0?this.L.levels.length-1:this.sel);}
 applyVis(){
  const walk=this.mode==='walk',cut=walk?false:(this.mode==='top'?true:this.cut),top=this.topLevel();
  this.glist.forEach(g=>{const {li,tag}=g.userData;let v=li<=top;
   if(v){if(tag==='up'||tag==='glass')v=!cut;else if(tag==='ceil')v=cut?li<top:true;else if(tag==='furn'||tag==='ao')v=this.furnOn;}
   g.visible=v;});
  this.L.levels.forEach((lv,li)=>{this.dynG[li].visible=this.furnOn&&li<=top;this.upG[li].visible=!cut&&li<=top;this.planG[li].visible=this.style==='plan'&&li<=top;});
  this.marker.visible=!walk;
  this.r.shadowMap.needsUpdate=true;
  this.labels.forEach(l=>l.el.style.display='none');}
 applyDay(){
  const n=this.night;this.scene.background=new T.Color(n?'#0a0e1a':'#cfe3ef');this.scene.fog.color.set(n?'#0a0e1a':'#cfe3ef');
  this.sun.intensity=n?.05:.95;this.sun.color.set(n?'#8fa6d6':'#fff1d6');this.hemi.color.set(n?'#1a2540':'#fff6e6');this.hemi.groundColor.set(n?'#14141c':'#b9b09c');
  (this.city||[]).forEach(b=>b.material.emissive.set(n?'#bbbbbb':'#000'));this.stdMats.forEach(m=>{m.envMapIntensity=(m.userData.ei||.9)*(n?.2:1);});
  this.r.shadowMap.needsUpdate=true;}
 setNight(v){this.night=v;this.applyDay();}
 setCut(v){this.cut=v;this.applyVis();}
 setFurn(v){this.furnOn=v;this.applyVis();}
 setLevel(i){this.sel=i;this.applyVis();if(this.mode!=='walk'){this.orb.ty=(i<0?this.L.levels.length-1:i)*this.L.FH*.5+1;}}
 setLights(v){this.lampList.forEach(l=>l.on=v);}
 toggleRoomLights(){const r=this.curRoom;if(!r)return;const ls=this.lampList.filter(l=>l.room===r);if(!ls.length)return;const on=ls.some(l=>l.on);ls.forEach(l=>l.on=!on);return !on;}
 resetAll(){
  this.standUp(true);this.stopTourSilently();this.reg.forEach(e=>e.reset&&e.reset());this.curtains.forEach(e=>{e.t=0;});
  this.night=false;this.applyDay();this.clearMeasure();this.setMeasure(false);this.visited.clear();this.cb.onReset&&this.cb.onReset();}
 /* ── input ── */
 setupInput(){this.ptr=new Map();}
 addEventListener(){
  const cv=this.cv;
  this.h={
   kd:e=>{if(/INPUT|TEXTAREA|SELECT/.test((e.target||{}).tagName))return;const k=e.key.toLowerCase();if(['arrowup','arrowdown','arrowleft','arrowright',' '].includes(k))e.preventDefault();this.keys[k]=true;
    if(k===' '&&this.tour){this.toggleTour();}
    if(this.seat&&(('wasdqe'.includes(k)&&k.length===1)||k.startsWith('arrow')||k==='escape'))this.standUp();
    if(this.mode==='walk'&&this.path&&(('wasdqe'.includes(k)&&k.length===1)||k.startsWith('arrow')))this.path=null;},
   ku:e=>{this.keys[e.key.toLowerCase()]=false;},
   rs:()=>this.resize(),
   pd:e=>{cv.setPointerCapture(e.pointerId);this.ptr.set(e.pointerId,{x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY,t:performance.now(),b:e.button});this.pinch=null;this.hoverOff();},
   pm:e=>{const p=this.ptr.get(e.pointerId);if(!p){if(e.pointerType==='mouse')this.hover(e.clientX,e.clientY);return;}const dx=e.clientX-p.x,dy=e.clientY-p.y;p.x=e.clientX;p.y=e.clientY;
    if(this.ptr.size===2){const a=[...this.ptr.values()],d=Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y),mx=(a[0].x+a[1].x)/2,my=(a[0].y+a[1].y)/2;
     if(this.pinch){const k=this.pinch.d/d;if(this.mode==='walk')this.walk.fov=Math.max(35,Math.min(85,this.walk.fov*k));else this.orb.r=Math.max(3,Math.min(160,this.orb.r*k));
      if(this.mode!=='walk')this.pan(mx-this.pinch.x,my-this.pinch.y);}
     this.pinch={d,x:mx,y:my};p.moved=true;return;}
    if(Math.hypot(e.clientX-p.x0,e.clientY-p.y0)>5)p.moved=true;if(!p.moved)return;
    if(this.tw&&!this.tour)return;
    if(this.mode==='walk'){this.walk.yaw+=dx*.0042;this.walk.pitch=Math.max(-1.2,Math.min(1.2,this.walk.pitch+dy*.0042));}
    else if(this.mode==='top'||p.b===2||e.shiftKey)this.pan(dx,dy);
    else{this.orb.th-=dx*.006;this.orb.ph=Math.max(.06,Math.min(1.5,this.orb.ph-dy*.005));}},
   pu:e=>{const p=this.ptr.get(e.pointerId);this.ptr.delete(e.pointerId);this.pinch=null;if(!p||p.moved)return;if(performance.now()-p.t<500)this.click(e.clientX,e.clientY);},
   wh:e=>{e.preventDefault();const k=Math.exp(e.deltaY*.0011);if(this.mode==='walk')this.walk.fov=Math.max(35,Math.min(85,this.walk.fov*k));else this.orb.r=Math.max(3,Math.min(160,this.orb.r*k));},
   cm:e=>e.preventDefault()};
  addEventListener('keydown',this.h.kd);addEventListener('keyup',this.h.ku);addEventListener('resize',this.h.rs);
  cv.addEventListener('pointerdown',this.h.pd);cv.addEventListener('pointermove',this.h.pm);cv.addEventListener('pointerup',this.h.pu);cv.addEventListener('pointercancel',this.h.pu);cv.addEventListener('wheel',this.h.wh,{passive:false});cv.addEventListener('contextmenu',this.h.cm);
 }
 pan(dx,dy){const o=this.orb,k=o.r*.0016;if(this.mode==='top'){o.tx-=dx*k;o.tz-=dy*k;}else{const c=Math.cos(o.th),s=Math.sin(o.th);o.tx+=(-dx*c-dy*s)*k;o.tz+=(dx*s-dy*c)*k;}}
 resize(){const w=this.box.clientWidth||innerWidth,h=this.box.clientHeight||innerHeight;this.r.setSize(w,h,false);this.cam.aspect=w/h;this.cam.updateProjectionMatrix();this.W=w;this.H=h;}
 ray(cx,cy){const r=this.cv.getBoundingClientRect(),v=new T.Vector2((cx-r.left)/r.width*2-1,-(cy-r.top)/r.height*2+1),rc=new T.Raycaster();rc.setFromCamera(v,this.cam);return rc;}
 pickHit(rc){const list=this.pickList.filter(m=>vis(m));const h=rc.intersectObjects(list,false);return h.length?h[0]:null;}
 worldHit(rc){const gs=this.glist.filter(g=>g.visible&&(g.userData.tag==='floor'||g.userData.tag==='lo'||g.userData.tag==='up'));const h=rc.intersectObjects(gs,true);return h.length?h[0]:null;}
 hover(cx,cy){const now=performance.now();if(now-this.hoverT<50)return;this.hoverT=now;if(this.mode==='trans'||this.measuring){this.hoverOff();return;}
  const rc=this.ray(cx,cy),ph=this.pickHit(rc);if(ph){const wh=this.worldHit(rc);if(wh&&wh.distance<ph.distance-.02){this.hoverOff();return;}
   const e=ph.object.userData.reg;if(e.kind==='seat'&&this.mode!=='walk'){this.hoverOff();return;}
   this.outline.setFromObject(e.root);this.outline.visible=true;const r=this.cv.getBoundingClientRect();this.tip.textContent=e.label();this.tip.style.display='block';this.tip.style.left=(cx-r.left)+'px';this.tip.style.top=(cy-r.top)+'px';this.cv.style.cursor='pointer';}
  else this.hoverOff();}
 hoverOff(){if(this.outline)this.outline.visible=false;if(this.tip)this.tip.style.display='none';if(this.cv)this.cv.style.cursor=this.measuring?'crosshair':'';}
 click(cx,cy){
  if(this.seat){const rc=this.ray(cx,cy),ph=this.pickHit(rc);if(!(ph&&ph.object.userData.reg.kind!=='seat')){this.standUp();return;}}
  const rc=this.ray(cx,cy),wh=this.worldHit(rc);
  if(this.measuring){if(wh)this.measureClick(wh.point);return;}
  const ph=this.pickHit(rc);
  if(ph&&(!wh||ph.distance<=wh.distance+.02)){const e=ph.object.userData.reg;if(e.kind==='seat'&&this.mode!=='walk')return;e.toggle();this.hover(cx,cy);if(matchMedia('(pointer:coarse)').matches)this.cb.onToast&&this.cb.onToast(e.label());return;}
  if(!wh)return;const tag=wh.object.parent.userData.tag,li=wh.object.parent.userData.li;
  if(tag==='floor'){
   if(this.mode==='walk'&&!this.tour){if(li!==this.L.levelOf(this.walk.y)){this.cb.onToast&&this.cb.onToast('Use the stairs to change floor');return;}this.walkTo(wh.point.x,wh.point.z);}
   else if(this.mode!=='walk'){const rm=this.roomAtPoint(wh.point.x,wh.point.z,li);if(rm)this.goToRoom(rm.name,li);}
  }else{ // wall: go to the room on the side that was clicked
   const n=wh.face.normal,px=wh.point.x+n.x*.4,pz=wh.point.z+n.z*.4,rm=this.roomAtPoint(px,pz,li);
   if(rm&&!(this.tour))this.goToRoom(rm.name,li);}
 }
 walkTo(x,z){const li=this.L.levelOf(this.walk.y);const pts=this.L.path(this.walk.x,this.walk.z,x,z,li);if(!pts){this.cb.onToast&&this.cb.onToast('Can’t walk there');return;}
  const rest=pts.slice(1);this.openDoorsAlong(rest);
  this.path={pts:rest,i:0};this.dest.position.set(pts[pts.length-1][0],this.walk.y+.03,pts[pts.length-1][1]);this.dest.visible=true;}
 roomAtPoint(x,z,li){let best=null;for(const r of this.L.levels[li].rooms){if(r.void&&li>0)continue;let inn=false;for(const q of r.rects)if(x>=q[0]&&x<=q[2]&&z>=q[1]&&z<=q[3]){inn=true;break;}if(!inn)continue;if(!best||(best.out&&!r.out)||(best.out===r.out&&r.area<best.area))best=r;}return best;}
 /* ── measure ── */
 setMeasure(v){this.measuring=v;if(!v)this.clearMeasure();if(this.cv)this.cv.style.cursor=v?'crosshair':'';this.hoverOff();}
 clearMeasure(){this.mpts=[];if(this.mgroup)while(this.mgroup.children.length)this.mgroup.remove(this.mgroup.children[0]);if(this.mlab)this.mlab.style.display='none';this.cb.onMeasure&&this.cb.onMeasure(null);}
 measureClick(p){
  if(this.mpts.length>=2)this.clearMeasure();
  this.mpts.push(p.clone());const s=new T.Mesh(new T.SphereGeometry(.07,10,8),new T.MeshBasicMaterial({color:'#D4AF70',depthTest:false}));s.position.copy(p);s.renderOrder=9;this.mgroup.add(s);
  if(this.mpts.length===2){const a=this.mpts[0],b=this.mpts[1];const geo=new T.BufferGeometry().setFromPoints([a,b]),ln=new T.Line(geo,new T.LineBasicMaterial({color:'#D4AF70',depthTest:false}));ln.renderOrder=9;this.mgroup.add(ln);
   const d=a.distanceTo(b);this.mtext=d.toFixed(2)+' m · '+(d*3.28084).toFixed(1)+' ft (approx.)';this.mlab.textContent=this.mtext;this.cb.onMeasure&&this.cb.onMeasure(this.mtext);}
 }
 /* ── camera ── */
 orbitPose(o){const sp=Math.sin(o.ph);return new T.Vector3(o.tx+o.r*sp*Math.sin(o.th),o.ty+o.r*Math.cos(o.ph),o.tz+o.r*sp*Math.cos(o.th));}
 applyCamera(){
  const c=this.cam;
  if(this.mode==='walk'){const w=this.walk;c.up.set(0,1,0);c.position.set(w.x,w.y+this.eye,w.z);c.rotation.order='YXZ';c.rotation.set(w.pitch,w.yaw+Math.PI,0);if(Math.abs(c.fov-w.fov)>.01){c.fov=w.fov;c.updateProjectionMatrix();}}
  else{const o=this.orb;if(this.mode==='top'){c.up.set(0,0,-1);o.ph=0.0001;}else c.up.set(0,1,0);c.position.copy(this.orbitPose(o));c.lookAt(o.tx,o.ty,o.tz);if(c.fov!==(this.mode==='top'?34:46)){c.fov=this.mode==='top'?34:46;c.updateProjectionMatrix();}}
 }
 fitR(top){const b=this.L.bounds,w=b.x1-b.x0,d=b.z1-b.z0,asp=this.W/this.H;
  if(top){const f=34*D2R,t=Math.tan(f/2);return Math.max(d/(2*t),w/(2*t*asp))*1.12+1;}
  return (Math.max(w,d)*1.0+3)/Math.min(1,asp*0.95);}
 defOrbit(top){const b=this.L.bounds;return {tx:(b.x0+b.x1)/2,tz:(b.z0+b.z1)/2,ty:(top?0:this.L.levels.length*this.L.FH*.35),r:this.fitR(top),th:top?0:.55,ph:top?.0001:.95};}
 tween(dur,upd,end){this.tw={t0:performance.now(),dur:dur*1000,upd,end};}
 setMode(m,instant){
  if(m===this.mode)return;const prev=this.mode;this.standUp(true);this.hoverOff();
  const from={p:this.cam.position.clone(),q:this.cam.quaternion.clone(),fov:this.cam.fov};
  const finish=()=>{this.mode=m;this.path=null;this.dest.visible=false;this.applyVis();this.applyCamera();this.cb.onMode&&this.cb.onMode(m);};
  let tp,tq,tfov;const tmp=new T.PerspectiveCamera();
  if(m==='walk'){this.stopTourSilently();const w=this.walk;tmp.position.set(w.x,w.y+this.eye,w.z);tmp.rotation.order='YXZ';tmp.rotation.set(w.pitch,w.yaw+Math.PI,0);tfov=w.fov;}
  else{const d=this.defOrbit(m==='top');Object.assign(this.orb,d);if(this.sel>=0)this.orb.ty=this.sel*this.L.FH*.5;
   const o=this.orb;if(m==='top'){tmp.up.set(0,0,-1);o.ph=.0001;}tmp.position.copy(this.orbitPose(o));tmp.lookAt(o.tx,o.ty,o.tz);tfov=m==='top'?34:46;}
  tmp.updateMatrixWorld();tp=tmp.position.clone();tq=tmp.quaternion.clone();
  this.mode=m==='walk'?'walk':prev;this.applyVis();this.mode=prev;
  if(instant){finish();return;}
  this.mode='trans';this.tween(1.1,t=>{const e=ease(t);this.cam.position.lerpVectors(from.p,tp,e);this.cam.quaternion.slerpQuaternions(from.q,tq,e);this.cam.fov=from.fov+(tfov-from.fov)*e;this.cam.updateProjectionMatrix();},()=>{this.mode=prev;finish();});
 }
 resetCamera(){
  if(this.mode==='walk'){this.stopTourSilently();this.standUp(true);const e=this.L.start;this.flyRoute(this.route(e[0],e[1],e[3]),e[2],e[3],-.05);}
  else{const d=this.defOrbit(this.mode==='top'),o=this.orb,f={...o};this.tween(.9,t=>{const e=ease(t);for(const k in d)o[k]=f[k]+(d[k]-f[k])*e;});}
 }
 wholeHouse(){if(this.mode==='walk')this.setMode('orbit');else this.resetCamera();}
 /* route: collision-free polyline from the current position (start point excluded) */
 route(x,z,li){
  const L=this.L,w=this.walk,cur=L.levelOf(w.y),pts=[],add=a=>a.forEach(p=>pts.push([p[0],p[1]]));
  if(cur===li){const p=L.path(w.x,w.z,x,z,cur);if(p)add(p.slice(1));else pts.push([x,z]);}
  else if(L.link){const lk=L.link;
   if(cur===0){const p=L.path(w.x,w.z,lk.from[0],lk.from[1],0);if(p)add(p.slice(1));add(lk.via);add([lk.to]);const p2=L.path(lk.to[0],lk.to[1],x,z,1);if(p2)add(p2.slice(1));else add([[x,z]]);}
   else{const p=L.path(w.x,w.z,lk.to[0],lk.to[1],1);if(p)add(p.slice(1));add([lk.to]);add(lk.via.slice().reverse());add([lk.from]);const p2=L.path(lk.from[0],lk.from[1],x,z,0);if(p2)add(p2.slice(1));else add([[x,z]]);}}
  else pts.push([x,z]);
  return pts;}
 flyRoute(pts,yawDeg,li,pitch,cb){
  const w=this.walk,start=[w.x,w.z],all=[start].concat(pts),seg=[];let tot=0;
  for(let i=1;i<all.length;i++){const d=Math.hypot(all[i][0]-all[i-1][0],all[i][1]-all[i-1][1]);seg.push(d);tot+=d;}
  this.openDoorsAlong(pts);this.path=null;
  const f={yaw:w.yaw,pitch:w.pitch},f0=w.fov,f1=this.viewFov(),dyaw=angDiff(f.yaw/D2R,yawDeg)*D2R,ty=li*this.L.FH,dur=Math.max(.7,Math.min(3.4,tot/3.0));
  this.tween(dur,t=>{const e=ease(t);let s=e*tot,i=0;while(i<seg.length-1&&s>seg[i]){s-=seg[i];i++;}
   const a=all[i],b=all[i+1]||a,u=seg[i]?Math.min(1,s/seg[i]):1;w.x=a[0]+(b[0]-a[0])*u;w.z=a[1]+(b[1]-a[1])*u;w.y=this.L.groundAt(w.x,w.z,w.y);
   w.yaw=f.yaw+dyaw*e;w.pitch=f.pitch+((pitch||0)-f.pitch)*e;w.fov=f0+(f1-f0)*e;},()=>{w.y=ty;if(cb)cb();});
 }
 goToRoom(name,li){
  const r=li!==undefined?this.L.levels[li].rooms.find(q=>q.name===name):this.L.roomList.find(q=>q.name===name);if(!r)return;
  if(r.void&&r.level>0){const r0=this.L.levels[0].rooms.find(q=>q.name===name);if(r0)return this.goToRoom(name,0);}
  this.stopTourSilently();this.angIdx[r.key]=0;
  if(this.mode==='walk'){this.standUp(true);this.flyRoute(this.route(r.pos[0],r.pos[1],r.level),r.pos[2],r.level,0);}
  else{const o=this.orb,f={...o},lv=this.L.levels[r.level],R=this.mode==='top'?Math.max(r.w,r.d)*1.9+1.5:Math.max(r.w,r.d)*1.5+5;
   this.tween(.9,t=>{const e=ease(t);o.tx=f.tx+(r.cx-f.tx)*e;o.tz=f.tz+(r.cz-f.tz)*e;o.ty=f.ty+(lv.base-f.ty)*e;o.r=f.r+(R-f.r)*e;});
   if(this.sel>=0&&r.level!==this.sel){this.sel=r.level;this.applyVis();this.cb.onLevel&&this.cb.onLevel(this.sel);}}
  this.hlRoom=r.name;this.targetRoom=r;
 }
 /* per-room camera angles: overview, opposite corner, furniture detail, window */
 viewFov(){const a=(this.W||1)/(this.H||1),f=2*Math.atan(Math.tan(.62)/a)*180/Math.PI;return Math.max(68,Math.min(85,f));}
 roomAngles(r){
  if(r._ang)return r._ang;const L=this.L,li=r.level,lv=L.levels[li],a=[{x:r.pos[0],z:r.pos[1],yaw:r.pos[2],label:'Overview'}];
  const big=r.big,ins=.75,toYaw=(x,z,tx,tz)=>Math.atan2(tx-x,tz-z)/D2R;
  const cand=[[big[0]+ins,big[1]+ins],[big[2]-ins,big[1]+ins],[big[0]+ins,big[3]-ins],[big[2]-ins,big[3]-ins]].sort((p,q)=>Math.hypot(q[0]-r.pos[0],q[1]-r.pos[1])-Math.hypot(p[0]-r.pos[0],p[1]-r.pos[1]));
  for(const c of cand){const f=L.nearestFree(c[0],c[1],li,L.seen[li],r.rects);if(f&&Math.hypot(f[0]-c[0],f[1]-c[1])<.7){a.push({x:f[0],z:f[1],yaw:toYaw(f[0],f[1],r.cx,r.cz),label:'Across the room'});break;}}
  let best=null,ba=0;lv.furn.forEach(f=>{if(['rug','car','palm','bush','pool','spa','plant','screen','panel'].includes(f.type))return;const cx=(f.x0+f.x1)/2,cz=(f.z0+f.z1)/2;
   if(!r.rects.some(q=>cx>=q[0]&&cx<=q[2]&&cz>=q[1]&&cz<=q[3]))return;const ar=(f.x1-f.x0)*(f.z1-f.z0);if(ar>ba){ba=ar;best=f;}});
  if(best){const fv=FRONT[best.facing]||[0,1],cx=(best.x0+best.x1)/2,cz=(best.z0+best.z1)/2,hd=Math.abs(fv[0])?(best.x1-best.x0)/2:(best.z1-best.z0)/2;
   const f=L.nearestFree(cx+fv[0]*(hd+1.9),cz+fv[1]*(hd+1.9),li,L.seen[li],r.rects);if(f)a.push({x:f[0],z:f[1],yaw:toYaw(f[0],f[1],cx,cz),label:'Furniture detail'});}
  const win=lv.openings.find(o=>(o.kind==='w'||o.kind==='W'||o.kind==='s')&&r.rects.some(q=>o.x>=q[0]-.3&&o.x<=q[2]+.3&&o.z>=q[1]-.3&&o.z<=q[3]+.3));
  if(win){const f=L.nearestFree(r.cx,r.cz,li,L.seen[li],r.rects);if(f)a.push({x:f[0],z:f[1],yaw:toYaw(f[0],f[1],win.x,win.z),label:'Window view'});}
  return r._ang=a;}
 cycleAngle(){const r=this.curRoom;if(!r||this.mode!=='walk')return;const a=this.roomAngles(r),i=((this.angIdx[r.key]||0)+1)%a.length;this.angIdx[r.key]=i;const g=a[i];
  this.stopTourSilently();this.flyRoute(this.route(g.x,g.z,r.level),g.yaw,r.level,i===2?-.12:0);this.cb.onToast&&this.cb.onToast('Angle: '+g.label);}
 overview(){const r=this.curRoom;if(r)this.goToRoom(r.name,r.level);}
 /* ── sitting ── */
 sitAt(s){
  if(this.seat||this.sitting||this.mode!=='walk')return;const w=this.walk,L=this.L;
  if(L.levelOf(w.y)!==s.li){this.cb.onToast&&this.cb.onToast('Use the stairs to reach that floor');return;}
  this.stopTourSilently();this.sitting=true;
  const ap=L.nearestFree(s.x+Math.sin(s.yaw)*.95,s.z+Math.cos(s.yaw)*.95,s.li,L.seen[s.li])||[s.x,s.z];
  this.flyRoute(this.route(ap[0],ap[1],s.li),s.yaw/D2R,s.li,-.05,()=>{
   const prev={x:w.x,z:w.z,yaw:w.yaw,pitch:w.pitch},f={x:w.x,z:w.z,eye:this.eye};
   this.tween(.9,t=>{const e=ease(t);w.x=f.x+(s.x-f.x)*e;w.z=f.z+(s.z-f.z)*e;this.eye=f.eye+(1.15-f.eye)*e;},()=>{this.seat={s,prev};this.sitting=false;this.cb.onSeat&&this.cb.onSeat('Sitting on the '+s.kind);});});
 }
 standUp(instant){
  if(!this.seat){if(instant){this.sitting=false;this.eye=EYE;}return;}
  const {prev}=this.seat,w=this.walk,f={x:w.x,z:w.z,eye:this.eye};this.seat=null;this.cb.onSeat&&this.cb.onSeat(null);
  if(instant){w.x=prev.x;w.z=prev.z;this.eye=EYE;return;}
  this.tween(.8,t=>{const e=ease(t);w.x=f.x+(prev.x-f.x)*e;w.z=f.z+(prev.z-f.z)*e;this.eye=f.eye+(EYE-f.eye)*e;},()=>{this.eye=EYE;});
 }
 /* ── guided tour ── */
 startTour(){
  this.standUp(true);if(this.mode!=='walk')this.setMode('walk',true);
  this.doors.forEach(d=>{d.manual=null;d.col.on=false;});
  const stops=[];this.P.tour.forEach(n=>{const r=this.L.roomList.find(q=>q.name===n&&!(q.void&&q.level>0));if(!r)return;
   stops.push({r,pos:[r.pos[0],r.pos[1],r.pos[2]]});
   if(r.area>22&&!r.out){const a=this.roomAngles(r)[1];if(a)stops.push({r,pos:[a.x,a.z,a.yaw],second:true});}});
  this.tour={rooms:stops,i:-1,state:'wait',paused:false,t:0};
  this.cb.onTour&&this.cb.onTour({active:true,paused:false,n:stops.length,i:0,name:'Starting at the entrance',info:'',state:'start'});
  const e=this.L.entry;this.path=null;this.flyRoute(this.route(e[0],e[1],0),e[2],0,0,()=>{if(this.tour){this.tourNext(0);}});
 }
 stopTourSilently(){if(this.tour){this.tour=null;this.path=null;this.cb.onTour&&this.cb.onTour({active:false});}}
 stopTour(){this.stopTourSilently();}
 toggleTour(){if(!this.tour)return;this.tour.paused=!this.tour.paused;this.emitTour();}
 emitTour(){const t=this.tour;if(!t)return;const s=t.rooms[Math.max(0,t.i)];this.cb.onTour&&this.cb.onTour({active:true,paused:t.paused,n:t.rooms.length,i:t.i,name:s?s.r.name+(s.second?' · another angle':''):'',info:s?s.r.info:'',state:t.state,progress:t.state==='dwell'?Math.min(1,t.t/4.2):0});}
 tourGo(i){const t=this.tour;if(!t)return;i=(i+t.rooms.length)%t.rooms.length;t.paused=false;this.tw=null;this.tourNext(i);}
 tourNext(i){
  const t=this.tour,s=t.rooms[i];t.i=i;t.state='travel';t.target=s;
  t.pts=this.route(s.pos[0],s.pos[1],s.r.level);t.pi=0;this.emitTour();}
 /* ── per-frame ── */
 loop(now){
  if(this.disposed)return;requestAnimationFrame(this.loop);
  const dt=Math.min(.05,(now-this.last)/1000);this.last=now;this.update(dt,now);this.r.render(this.scene,this.cam);
  this.cb.onFrame&&this.cb.onFrame(dt);}
 update(dt,now){
  const w=this.walk,L=this.L;
  if(this.tw){const t=Math.min(1,(now-this.tw.t0)/this.tw.dur);this.tw.upd(t);if(t>=1){const e=this.tw.end;this.tw=null;e&&e();}}
  const trans=this.mode==='trans';
  if(this.mode==='walk'&&!this.tw){
   const k=this.keys;let fwd=(k.w||k.arrowup?1:0)-(k.s||k.arrowdown?1:0)+(-this.joy[1]),str=(k.d?1:0)-(k.a?1:0)+this.joy[0];const turn=(k.arrowleft||k.q?1:0)-(k.arrowright||k.e?1:0);
   if(this.seat){if(Math.abs(this.joy[0])+Math.abs(this.joy[1])>.3)this.standUp();}
   else{
    if(turn)w.yaw+=turn*1.7*dt;
    if(this.tour){this.tourStep(dt);}
    else if(fwd||str){this.path=null;this.dest.visible=false;const sp=(k.shift?3.2:1.7)*dt,m=Math.hypot(fwd,str)||1,s=Math.sin(w.yaw),c=Math.cos(w.yaw);
     const dx=((fwd/m)*s+(str/m)*-c)*sp,dz=((fwd/m)*c+(str/m)*s)*sp;this.moveBy(dx,dz);}
    else if(this.path){const p=this.path;const tgt=p.pts[p.i];if(!tgt){this.path=null;this.dest.visible=false;}else{
     if(!p.prev)p.prev=[w.x,w.z];
     const ax=p.prev[0],az=p.prev[1],abx=tgt[0]-ax,abz=tgt[1]-az,l2=abx*abx+abz*abz||1e-6,sl=Math.sqrt(l2);
     let tt=((w.x-ax)*abx+(w.z-az)*abz)/l2;tt=Math.max(0,Math.min(1,tt));const tl=Math.min(1,tt+.45/sl),aimx=ax+abx*tl,aimz=az+abz*tl;
     const dx=aimx-w.x,dz=aimz-w.z,d=Math.hypot(dx,dz),dEnd=Math.hypot(tgt[0]-w.x,tgt[1]-w.z);
     if(dEnd<.14){p.prev=[tgt[0],tgt[1]];p.i++;}else{const sp=Math.min(Math.max(d,.01),2.1*dt),bx=w.x,bz=w.z;this.moveBy(dx/(d||1)*sp,dz/(d||1)*sp);
      if(Math.hypot(w.x-bx,w.z-bz)<sp*.3){p.stall=(p.stall||0)+1;if(p.stall>20){const fin=p.pts[p.pts.length-1];if((p.retry||0)<3){const r0=(p.retry||0)+1,np=this.L.path(w.x,w.z,fin[0],fin[1],this.L.levelOf(w.y));if(np){this.path={pts:np.slice(1),i:0,retry:r0};}else this.path=null;}else{this.path=null;this.dest.visible=false;}}}else p.stall=0;
      const want=Math.atan2(dx,dz);w.yaw+=angDiff(w.yaw/D2R,want/D2R)*D2R*Math.min(1,dt*5);}}}
    w.y=this.groundY(w);
   }
  }
  if(!this.tw&&this.mode!=='trans')this.applyCamera();
  // doors: auto open when near unless the visitor set them by hand
  this.doors.forEach(d=>{const near=Math.hypot(d.cx-w.x,d.cz-w.z)<(d.slide?2.0:1.5)&&Math.abs(w.y-d.base)<1.8;
   const tgt=d.manual==='open'?1:d.manual==='closed'?0:(near?1:0);d.open+=(tgt-d.open)*Math.min(1,dt*6);
   if(d.slide){d.g.position.x=-d.open*d.w*.48;}
   else d.g.rotation.y=d.ang*d.open;});
  this.reg.forEach(e=>{if(e.tick)e.tick(dt);});
  if(this.mode!=='walk'){this.marker.position.set(w.x,w.y,w.z);this.marker.rotation.y=w.yaw;}
  if(this.dest.visible)this.dest.scale.setScalar(1+Math.sin(now*.006)*.15);
  // current room + visited
  const li=L.levelOf(w.y),rm=this.roomAtPoint(w.x,w.z,li);
  if(rm!==this.curRoom){this.curRoom=rm;this.dwellT=0;this.cb.onRoom&&this.cb.onRoom(rm);}
  else if(rm&&this.mode==='walk'&&!this.tw){this.dwellT+=dt;if(this.dwellT>1.0&&!this.visited.has(rm.key)){this.visited.add(rm.key);this.cb.onVisited&&this.cb.onVisited(this.visited.size);}}
  this.lightT-=dt;if(this.lightT<=0){this.lightT=.15;this.updateLights(this.mode==='walk'||trans?w.x:this.orb.tx,this.mode==='walk'||trans?w.z:this.orb.tz,w.y);}
  this.lampList.forEach(l=>{const mm=l.on?this.lampMat:this.offMat;if(l.mesh.material!==mm)l.mesh.material=mm;});
  if(this.mode==='top'||this.mode==='orbit'){this.lab.classList.toggle('orb',this.mode==='orbit');this.updateLabels();}
  if(this.mpts.length===2){const m=new T.Vector3().addVectors(this.mpts[0],this.mpts[1]).multiplyScalar(.5).project(this.cam);
   if(m.z<1&&m.z>-1){this.mlab.style.display='block';this.mlab.style.left=((m.x*.5+.5)*this.W)+'px';this.mlab.style.top=((-m.y*.5+.5)*this.H)+'px';}else this.mlab.style.display='none';}
  const base=this.night?.18:.3;this.hemi.intensity=this.mode==='walk'?base:(this.night?.45:.95);
  this.mapT-=dt;if(this.mapT<=0){this.mapT=.12;this.cb.onMap&&this.cb.onMap();}
 }
 groundY(w){return this.L.groundAt(w.x,w.z,w.y);}
 moveBy(dx,dz){const w=this.walk,L=this.L,y=w.y;
  if(!L.hit(w.x+dx,w.z,y,RAD))w.x+=dx;
  if(!L.hit(w.x,w.z+dz,y,RAD))w.z+=dz;}
 tourStep(dt){
  const t=this.tour,w=this.walk;if(!t||t.state==='wait'||t.paused||t.state==='done')return;
  if(t.state==='travel'){
   const tgt=t.pts[t.pi];
   if(!tgt){t.state='dwell';t.t=0;this.visited.add(t.target.r.key);this.cb.onVisited&&this.cb.onVisited(this.visited.size);this.emitTour();return;}
   const dx=tgt[0]-w.x,dz=tgt[1]-w.z,d=Math.hypot(dx,dz);
   if(d<.1){t.pi++;return;}
   const sp=Math.min(d,1.9*dt);w.x+=dx/d*sp;w.z+=dz/d*sp;w.y=this.L.groundAt(w.x,w.z,w.y);
   const want=Math.atan2(dx,dz);w.yaw+=angDiff(w.yaw/D2R,want/D2R)*D2R*Math.min(1,dt*4);w.pitch+=(-w.pitch)*Math.min(1,dt*3);
   if(!this.tourEmit||performance.now()-this.tourEmit>400){this.tourEmit=performance.now();this.emitTour();}
  }else if(t.state==='dwell'){
   t.t+=dt;const yawT=t.target.pos[2]*D2R;
   const sway=Math.sin(t.t*.9)*.45;w.yaw+=(angDiff(w.yaw/D2R,(yawT+sway)/D2R)*D2R)*Math.min(1,dt*2.5);w.pitch+=(-0.04-w.pitch)*Math.min(1,dt*2);
   if(!this.tourEmit||performance.now()-this.tourEmit>150){this.tourEmit=performance.now();this.emitTour();}
   if(t.t>4.2){if(t.i>=t.rooms.length-1){t.state='done';this.cb.onTour&&this.cb.onTour({active:true,done:true,paused:false,n:t.rooms.length,i:t.i,name:'Tour complete',info:'You have visited '+this.visited.size+' spaces. Showing the whole house.',state:'done'});
     setTimeout(()=>{if(this.tour&&this.tour.state==='done'){this.stopTourSilently();this.setMode('orbit');}},3200);}
    else this.tourNext(t.i+1);}
  }
 }
 updateLights(fx,fz,fy){
  const L=this.L,list=[];const walk=this.mode==='walk';
  this.lampList.forEach(l=>{if(!l.on||(!walk&&l.li>this.topLevel()))return;const d=Math.hypot(l.pos[0]-fx,l.pos[2]-fz)+(Math.abs(L.levels[l.li].base-fy)>1.5&&walk?7:0);list.push({l,d});});
  list.sort((a,b)=>a.d-b.d);
  this.pool.forEach((p,i)=>{const e=list[i];if(!e){p.intensity=0;return;}const l=e.l,r=l.room,k=Math.min(1.4,.7+Math.sqrt(r.area)/9);
   p.position.set(l.pos[0],l.pos[1],l.pos[2]);p.distance=l.small?3.4:Math.max(r.w,r.d)*1.2+3.5;p.intensity=(this.night?1.0:.55)*k*(walk?1:.5)*(l.pend?.8:1)*(l.small?.45:1);p.color.set(this.night?'#ffcf8f':'#ffe0b0');});}
 updateLabels(){
  const v=new T.Vector3(),top=this.topLevel(),mode=this.mode,show=mode!=='trans';
  this.labels.forEach(l=>{const el=l.el;if(!show||l.li>top||(l.r.void&&l.li>0)){el.style.display='none';return;}
   v.set(l.r.cx,this.L.levels[l.li].base+(mode==='top'?0.1:1.4),l.r.cz).project(this.cam);
   if(v.z>1||v.z<-1){el.style.display='none';return;}
   el.style.display='block';el.style.left=((v.x*.5+.5)*this.W)+'px';el.style.top=((-v.y*.5+.5)*this.H)+'px';
   el.classList.toggle('on',this.hlRoom===l.r.name);el.classList.toggle('dim',l.r.area<2.5);});}
 playerInfo(){const w=this.walk;return {x:w.x,z:w.z,yaw:w.yaw,li:this.L.levelOf(w.y)};}
 dispose(){this.disposed=true;
  removeEventListener('keydown',this.h.kd);removeEventListener('keyup',this.h.ku);removeEventListener('resize',this.h.rs);
  this.scene.traverse(o=>{if(o.geometry)o.geometry.dispose();});Object.values(this.matc).forEach(m=>m.dispose());
  this.L.dyn.length=0;
  this.r.dispose();this.r.forceContextLoss&&this.r.forceContextLoss();this.cv.remove();this.lab.remove();this.tip.remove();this.mlab.remove();}
}
AURUM.Engine=Engine;
})();
