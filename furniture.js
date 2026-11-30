/* AURUM — manufactured furniture. Every piece is built from separate parts the way it is made: carcass, doors, drawers, cushions, legs, hardware.
   Local space: x = width, z = depth (front is +z), y up from the floor. `c.pal` is the colour palette of the room the piece stands in. */
(function(){
const C={oak:'#b8915e',wood:'#8a6a46',walnut:'#4f3628',cream:'#efe8d8',beige:'#cbbfa8',char:'#2d2d31',dark:'#1b1b1d',gold:'#c9a35c',white:'#f4f2ee',steel:'#c3c6ca',leaf:'#3c6b3e',leaf2:'#4f8a49',stone:'#e9e5db',leather:'#3a2a22',fabric:'#b7a88c',black:'#121315'};
const F={};
const P=c=>c.pal||{accent:'#c9a35c',a2:'#d98f5c',base:'#eee',sofa:'#b7a88c',rug:'#cbbfa8'};
const sh=(hex,f)=>{const n=parseInt(hex.slice(1),16),cl=v=>Math.max(0,Math.min(255,Math.round(v)));return '#'+((1<<24)|(cl((n>>16)*f)<<16)|(cl(((n>>8)&255)*f)<<8)|cl((n&255)*f)).toString(16).slice(1);};
const WD={k:'wood'},FB={k:'fabric'},LT={k:'leather'},ST={k:'steel'},CH={k:'chrome'},BR={k:'brass'},CE={k:'ceramic'},SN={k:'stone'};
const o_=(b,x)=>Object.assign({},b,x);
/* a tapered round leg */
const leg=(c,x,z,h,col)=>c.tcyl(x,0,z,.024,.016,h,col,10,WD);
/* a cushion: rounded fabric pad with a top stitch line and piped front edge */
function cushion(c,x,y,z,w,h,d,col,r){c.rbox(x,y,z,w,h,d,col,o_(FB,{r:r||Math.min(.05,h*.4)}));
 const dk=sh(col,.7);c.box(x,y+h+.0008,z,w-.1,.0015,.0025,dk,FB);c.box(x,y+h+.0008,z+d/2-.05,w-.1,.0015,.0025,dk,FB);c.cyl(x,y+h*.5,z+d/2-.002,.006,w-.08,dk,6,'x',FB);}
/* a carcass: sides, bottom, top rails, back and optional shelf, leaving the front open for doors / drawers */
function carcass(c,W,D,y0,h,col,o){o=o||{};const t=.018,k=o_(WD,{});
 c.box(0,y0,0,W,t,D-.02,col,k);                                          // bottom
 c.box(-W/2+t/2,y0,0,t,h,D-.02,col,k);c.box(W/2-t/2,y0,0,t,h,D-.02,col,k);    // sides
 c.box(0,y0,-D/2+.012,W,h,.01,sh(col,.85),k);                            // back panel
 c.box(0,y0+h-t,0,W,t,D-.02,col,k);                                      // top
 const n=o.div||0;for(let i=1;i<=n;i++)c.box(-W/2+W*i/(n+1),y0,0,t,h,D-.03,col,k);
 if(o.shelf)for(let i=1;i<=o.shelf;i++)c.box(0,y0+h*i/(o.shelf+1),-.005,W-2*t,.016,D-.07,sh(col,1.06),k);}
/* books of different heights standing on a shelf */
function books(c,x,y,z,len,depth,alongX){const cols=['#8d3b32','#2f4a6b','#c9a35c','#e9e1d0','#4c6b4a','#6b4a2f','#7a5b8a'];let p=-len/2;let i=0;
 while(p<len/2-.03){const bw=.022+((i*7)%4)*.007,bh=.18+((i*5)%4)*.04;if(alongX)c.box(x+p+bw/2,y,z,bw,bh,depth,cols[i%cols.length],{r:.002});else c.box(x,y,z+p+bw/2,depth,bh,bw,cols[i%cols.length],{r:.002});p+=bw+.002;i++;}}

F.bed=(W,D,o,c)=>{const p=P(c),lin=o.color||C.cream;
 [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(q=>leg(c,q[0]*(W/2-.04),q[1]*(D/2-.05),.1,C.walnut));
 c.rbox(0,.1,.0,W+.04,.2,D+.02,C.wood,o_(WD,{r:.012}));                                              // frame / base
 c.rbox(0,.1,D/2+.011,W+.05,.22,.025,sh(C.wood,.9),o_(WD,{r:.01}));                                  // foot rail
 // padded headboard with vertical channels and buttons
 c.rbox(0,.3,-D/2-.03,W+.12,1.0,.07,C.walnut,o_(WD,{r:.012}));
 c.rbox(0,.42,-D/2+.005,W-.04,.62,.06,sh(p.accent,.85),o_(FB,{r:.03}));
 for(let i=1;i<4;i++)c.box(-W/2+.02+(W-.04)*i/4,.45,-D/2+.036,.006,.56,.006,sh(p.accent,.6),FB);
 for(let i=1;i<4;i++)for(let j=0;j<3;j++)c.sph(-W/2+.02+(W-.04)*i/4,.55+j*.17,-D/2+.04,.012,sh(p.accent,.5),{sy:1,k:'brass'});
 // mattress with piped seam, layered bedding
 c.rbox(0,.3,.0,W-.04,.22,D-.04,'#f4f0e6',o_(FB,{r:.05}));c.box(0,.505,0,W-.1,.0015,D-.1,'#e1dccd',FB);
 c.cyl(0,.4,D/2-.02,.006,W-.1,'#e8e2d2',6,'x',FB);
 c.rbox(0,.52,D*.1,W-.04,.07,D*.78,lin,o_(FB,{r:.035}));                                           // sheet layer
 c.rbox(0,.585,D*.17,W-.02,.075,D*.64,sh(p.a2,1.2),o_(FB,{r:.04}));                                // duvet
 c.rbox(0,.64,-D*.12,W-.02,.04,.3,'#f6f2ea',o_(FB,{r:.02}));                                       // folded-back sheet
 [-1,1].forEach(s=>c.rbox(s*(W/2-.004),.4,D*.17,.016,.2,D*.62,sh(p.a2,1.2),o_(FB,{r:.006})));           // duvet drape
 c.rbox(0,.575,D/2-.19,W-.02,.03,.36,p.accent,o_(FB,{r:.012}));                                    // throw at foot
 const n=W>1.4?2:1;for(let i=0;i<n;i++){c.rbox((i-(n-1)/2)*W*.46,.54,-D/2+.3,W*(n>1?.4:.62),.15,.42,'#fbf8f0',o_(FB,{r:.07,rot:-.28}));
  c.box((i-(n-1)/2)*W*.46,.57,-D/2+.38,W*(n>1?.38:.6),.002,.002,'#dedacc',FB);}
 if(W>1.2){c.rbox(-W*.17,.62,-D/2+.58,.4,.14,.1,p.a2,o_(FB,{r:.04,rot:-.5}));c.rbox(W*.17,.62,-D/2+.58,.34,.13,.1,p.accent,o_(FB,{r:.04,rot:-.5}));}};

F.sofa=(W,D,o,c)=>{const p=P(c),col=o.color||C.fabric,aw=.2,nseat=Math.max(1,Math.round((W-2*aw)/.7)),cw=(W-2*aw)/nseat;
 [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(q=>c.tcyl(q[0]*(W/2-.08),0,q[1]*(D/2-.08),.03,.02,.1,C.walnut,10,WD));
 c.rbox(0,.1,0,W-.01,.17,D-.02,sh(col,.78),o_(FB,{r:.03}));                                         // seat deck
 c.rbox(0,.1,-D/2+.1,W-.01,.7,.2,sh(col,.9),o_(FB,{r:.06}));                                       // back frame
 for(const s of [-1,1]){const ax=s*(W/2-aw/2);c.rbox(ax,.1,0,aw,.5,D-.02,col,o_(FB,{r:.05}));c.rbox(ax,.58,.0,aw+.012,.045,D-.03,sh(col,1.08),o_(FB,{r:.02}));c.box(ax,.58,D/2-.012,aw-.03,.0015,.0025,sh(col,.7),FB);}
 for(let i=0;i<nseat;i++){const x=-W/2+aw+cw*(i+.5);cushion(c,x,.27,.05,cw-.012,.15,D-.26,o.cush&&i%2?col:col,.055);
  c.rbox(x,.42,-D/2+.27,cw-.016,.4,.17,sh(col,1.04),o_(FB,{r:.07,rot:-.2}));c.box(x,.82,-D/2+.2,cw-.1,.0015,.0025,sh(col,.7),FB);}
 if(W>1.3){c.rbox(-W/2+aw+.2,.54,-D/2+.34,.4,.38,.12,p.a2,o_(FB,{r:.05,rot:-.28}));c.rbox(W/2-aw-.2,.54,-D/2+.34,.4,.36,.12,'#f4efe4',o_(FB,{r:.05,rot:-.28}));c.rbox(W/2-aw-.5,.5,-D/2+.32,.32,.28,.1,p.accent,o_(FB,{r:.05,rot:-.2}));}};

F.chair=(W,D,o,c)=>{const p=P(c);
 if(o.stool){const r=Math.min(W,D)*.46;c.cyl(0,.62,0,r,.045,sh(p.accent,.9),24,undefined,LT);c.cyl(0,.6,0,r*.92,.03,C.black,20,undefined,{k:'rubber'});c.cyl(0,.1,0,.025,.5,C.steel,12,undefined,CH);
  c.cyl(0,0,0,r*.85,.018,C.steel,24,undefined,CH);c.cyl(0,.2,0,r*.78,.012,C.steel,24,undefined,CH);return;}
 if(o.arm){const col=o.color||C.fabric,aw=.12;
  [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(q=>c.tcyl(q[0]*(W/2-.07),0,q[1]*(D/2-.07),.026,.018,.1,C.walnut,10,WD));
  c.rbox(0,.1,0,W,.17,D,sh(col,.8),o_(FB,{r:.04}));c.rbox(0,.1,-D/2+.09,W,.72,.18,sh(col,.92),o_(FB,{r:.06}));
  [-1,1].forEach(s=>{c.rbox(s*(W/2-aw/2),.1,0,aw,.46,D,col,o_(FB,{r:.04}));c.rbox(s*(W/2-aw/2),.54,0,aw+.01,.04,D-.01,sh(col,1.08),o_(FB,{r:.018}));});
  cushion(c,0,.27,.04,W-2*aw-.02,.14,D-.2,col,.05);c.rbox(0,.42,-D/2+.24,W-2*aw-.04,.38,.15,sh(col,1.04),o_(FB,{r:.07,rot:-.2}));c.rbox(0,.56,-D/2+.34,.36,.32,.1,p.a2,o_(FB,{r:.05,rot:-.3}));return;}
 // dining chair: tapered legs, apron, stretchers, padded seat, slatted back
 const lx=W/2-.035,lz=D/2-.035;
 [[-1,1],[1,1]].forEach(q=>leg(c,q[0]*lx,q[1]*lz,.44,C.walnut));
 [[-1,-1],[1,-1]].forEach(q=>{c.box(q[0]*lx,0,q[1]*lz,.034,.94,.034,C.walnut,o_(WD,{r:.006}));});                  // rear posts
 c.box(0,.34,lz,W-.07,.06,.022,C.walnut,WD);c.box(0,.34,-lz,W-.07,.06,.022,C.walnut,WD);c.box(-lx,.34,0,.022,.06,D-.07,C.walnut,WD);c.box(lx,.34,0,.022,.06,D-.07,C.walnut,WD);
 c.box(-lx,.16,0,.016,.016,D-.07,C.walnut,WD);c.box(lx,.16,0,.016,.016,D-.07,C.walnut,WD);
 c.rbox(0,.43,0,W-.04,.03,D-.04,C.walnut,o_(WD,{r:.008}));cushion(c,0,.46,.0,W-.07,.045,D-.08,p.accent,.02);
 c.rbox(0,.84,-lz,W-.05,.07,.03,C.walnut,o_(WD,{r:.01}));for(let i=0;i<3;i++)c.box(-W*.25+i*W*.25,.5,-lz,.03,.34,.018,C.walnut,WD);};

F.table=(W,D,o,c)=>{const p=P(c),h=o.low?.4:.75,top=o.low?.04:.035,col=o.color||C.oak;
 if(o.round){const r=Math.min(W,D)/2;c.cyl(0,h-top,0,r,top,col,28,undefined,WD);c.cyl(0,h-top-.015,0,r-.03,.015,sh(col,.85),28,undefined,WD);c.tcyl(0,.04,0,.07,.045,h-top-.06,C.walnut,14,WD);c.cyl(0,0,0,r*.45,.04,C.walnut,20,undefined,WD);
  c.cyl(0,h,0,.035,.16,'#7fb7b0',10,undefined,CE);c.sph(0,h+.2,0,.07,p.a2,{k:'fabric'});return;}
 c.rbox(0,h-top,0,W,top,D,col,o_(WD,{r:.012}));
 const ax=W/2-.07,az=D/2-.07;
 c.box(0,h-top-.07,az,W-.12,.07,.022,sh(col,.9),WD);c.box(0,h-top-.07,-az,W-.12,.07,.022,sh(col,.9),WD);c.box(-ax,h-top-.07,0,.022,.07,D-.12,sh(col,.9),WD);c.box(ax,h-top-.07,0,.022,.07,D-.12,sh(col,.9),WD);
 [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(q=>{c.tcyl(q[0]*ax,0,q[1]*az,.036,.022,h-top,C.walnut,12,WD);c.box(q[0]*(ax-.04),h-top-.06,q[1]*(az-.04),.07,.06,.07,sh(col,.8),WD);});
 if(o.low){c.rbox(0,.12,0,W-.18,.025,D-.18,sh(col,.85),o_(WD,{r:.008}));
  c.rbox(-W*.22,h,-D*.12,.24,.03,.17,'#8d3b32',{r:.004});c.rbox(-W*.22,h+.03,-D*.12,.21,.025,.15,'#2f4a6b',{r:.004});c.rbox(-W*.22,h+.055,-D*.12,.18,.02,.13,'#d7b25a',{r:.004});
  c.rbox(W*.16,h,0,.32,.02,.22,C.walnut,o_(WD,{r:.004}));c.cyl(W*.16,h+.02,0,.045,.09,'#efe6d2',14,undefined,CE);c.cyl(W*.16+.1,h+.02,.04,.035,.05,p.a2,10,undefined,CE);
  c.rbox(-W*.02,h,D*.24,.05,.014,.17,'#111',{r:.004,k:'plastic'});}
 else if(W*D>1.4){
  c.cyl(0,h,0,.04,.18,'#7fb7b0',12,undefined,CE);[[0,.24],[.05,.21],[-.05,.22],[.02,.27],[-.03,.26]].forEach((q,i)=>c.sph(q[0],h+q[1],(i%2?.02:-.02),.04,[p.a2,'#f2c14e','#fff','#e85d75','#8fd18f'][i],{k:'fabric'}));
  [-1,1].forEach(s=>{c.rbox(s*W*.3,h,0,.34,.008,.26,p.accent,o_(FB,{r:.003}));c.cyl(s*W*.3,h+.008,0,.11,.012,'#f4f0e6',20,undefined,CE);c.cyl(s*W*.3,h+.02,0,.085,.004,'#e8e2d2',20,undefined,CE);});
  c.cyl(W*.14,h,D*.22,.07,.05,'#e9e1d2',16,undefined,CE);c.sph(W*.14,h+.06,D*.22,.04,'#d8352a');c.sph(W*.14+.04,h+.06,D*.22+.02,.04,'#f08a24');}};

/* kitchen run: toe-kick, carcass, shaker doors, stone worktop, sink / hob, splashback, wall units */
F.counter=(W,D,o,c)=>{const p=P(c),col=o.color||C.walnut,nd=Math.min(8,Math.max(1,Math.round(W/.6)));
 c.box(0,0,-.01,W,.1,D-.11,'#2a2b2e',{k:'rubber'});
 carcass(c,W,D,.1,.78,sh(col,1.05),{div:nd>1?Math.min(nd-1,3):0,shelf:1});
 c.doors({n:nd,w:W-.01,h:.76,y0:.1,z:D/2-.03,color:col,name:'cabinet door',handle:'bar',hy:.65});
 c.rbox(0,.88,.012,W+.006,.03,D+.03,'#e8e4da',o_(SN,{r:.004}));                                      // worktop with overhang
 c.box(0,.911,.012+D/2+.014,W,.002,.002,'#cfcabc',SN);
 if(o.sink||o.hob||o.up){c.rbox(0,.91,-D/2+.012,W,.55,.02,'#f1eee6',o_(CE,{r:.003}));for(let i=1;i<4;i++)c.box(0,.91+i*.137,-D/2+.024,W,.0015,.002,'#cfcabf',CE);}
 if(o.sink){const sx=-W*.2;c.rbox(sx,.905,0,.62,.012,.44,'#c9ccd0',o_(ST,{r:.004}));c.box(sx,.91,0,.54,.006,.36,'#3e4146',ST);c.cyl(sx,.906,.0,.03,.006,'#9a9da1',12,undefined,ST);
  for(let i=0;i<5;i++)c.box(sx+W*.2+.0*i+.0,.912,0,.003,.002,.3,'#bdb9ae',ST);
  c.tap({x:sx,y:.91,z:-D*.3,h:.22,len:.2,drop:.09,fall:.26});c.cyl(sx+.5,.91,-D*.28,.03,.17,p.a2,12,undefined,CE);}
 if(o.hob){const sx=W*.22;c.rbox(sx,.91,0,.6,.008,.52,'#111214',o_({k:'glassy'},{r:.003}));
  [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(q=>{c.cyl(sx+q[0]*.14,.918,q[1]*.12,.085,.004,'#2c2d30',20,undefined,ST);c.cyl(sx+q[0]*.14,.922,q[1]*.12,.045,.004,'#3c3d40',16,undefined,ST);});
  for(let i=0;i<4;i++)c.cyl(sx-.2+i*.13,.846,D/2+.0,.016,.03,'#2c2d30',12,'z',ST);
  c.cyl(sx-.2,.918,-D*.3,.075,.08,C.steel,16,undefined,ST);c.cyl(sx-.2,.998,-D*.3,.078,.008,C.steel,16,undefined,ST);c.cyl(sx-.2,.999,-D*.3,.012,.014,C.black,8,undefined,{k:'plastic'});
  if(!o.up){c.rbox(sx,1.62,-D/2+.27,.9,.16,.54,C.steel,o_(ST,{r:.01}));c.rbox(sx,1.78,-D/2+.1,.3,Math.max(.1,c.H-1.8),.2,C.steel,o_(ST,{r:.008}));c.box(sx,1.615,-D/2+.27,.8,.008,.46,'#9a9da1',ST);}
  [0,1,2,3].forEach(i=>c.cyl(sx+.5+i*.075,.91,-D*.3,.026,.09,['#8d3b32','#d7b25a','#4c6b4a','#e9e1d0'][i],10,undefined,CE));}
 if(W>1.3){c.cyl(-W*.43,.91,.04,.07,.15,C.steel,16,undefined,ST);c.rbox(-W*.43+.06,1.0,.04,.05,.012,.012,C.steel,{r:.003,k:'steel'});c.rbox(W*.02,.91,.06,.42,.022,.27,C.oak,o_(WD,{r:.006}));c.sph(W*.02,.96,.06,.04,'#7bb04a',{k:'fabric'});
  c.cyl(W*.42,.91,-D*.25,.05,.17,'#cfcac0',12,undefined,CE);[['#7a5c3a',.013],['#c9a35c',-.013]].forEach(q=>c.box(W*.42+q[1],1.07,-D*.25,.012,.12,.012,q[0],WD));}
 if(o.up){carcass(c,W,.34,1.45,.72,sh(col,1.05),{shelf:1});
  c.doors({n:Math.min(8,Math.max(1,Math.round(W/.5))),w:W-.01,h:.7,y0:1.46,z:-D/2+.34,color:col,name:'wall cabinet door',handle:'bar',hy:.12});
  c.box(0,1.435,-D/2+.18,W-.06,.012,.03,'#fff6dc',{emis:'#ffe9b0'});}};
F.island=(W,D,o,c)=>{const nd=Math.min(8,Math.max(2,Math.round(W/.6)));
 c.box(0,0,0,W-.14,.1,D-.2,'#2a2b2e',{k:'rubber'});carcass(c,W-.1,D-.1,.1,.78,sh(C.walnut,1.05),{div:Math.min(nd-1,3),shelf:1});
 c.rbox(0,.1,0,W-.1,.78,.012,C.walnut,o_(WD,{r:.003}));
 c.doors({n:nd,w:W-.1,h:.76,y0:.1,z:D/2-.07,color:C.walnut,name:'cabinet door',handle:'bar',hy:.65});
 c.rbox(0,.88,0,W,.04,D,'#e8e4da',o_(SN,{r:.006}));c.rbox(0,.84,D/2-.03,W-.1,.04,.05,sh('#e8e4da',.93),o_(SN,{r:.004}));
 c.cyl(-W*.2,.92,0,.15,.06,'#e9e1d2',24,undefined,CE);[[0,.04,0,'#f08a24'],[.07,.04,.03,'#d8352a'],[-.06,.045,.04,'#7bb04a'],[.01,.1,.01,'#f2c14e']].forEach(q=>c.sph(-W*.2+q[0],.97+q[1],q[2],.045,q[3],{k:'fabric'}));
 c.rbox(W*.25,.92,.05,.34,.022,.22,C.oak,o_(WD,{r:.006}));c.cyl(W*.4,.92,-.1,.04,.14,'#7fb7b0',12,undefined,CE);};
F.fridge=(W,D,o,c)=>{const t=.03,hz=1.85;
 c.box(0,0,0,W-.01,.06,D-.05,'#3a3b3e',{k:'rubber'});
 c.rbox(-W/2+t/2,.06,0,t,hz-.06,D-.04,C.steel,o_(ST,{r:.004}));c.rbox(W/2-t/2,.06,0,t,hz-.06,D-.04,C.steel,o_(ST,{r:.004}));c.rbox(0,hz-t,0,W,t,D-.04,C.steel,o_(ST,{r:.004}));c.box(0,.06,0,W,t,D-.05,'#f0f2f3',CE);
 c.box(0,.06,-D/2+.02,W,hz-.06,.02,'#f0f2f3',CE);
 for(const y of [.6,.95,1.25,1.55])c.box(0,y,-.01,W-.09,.008,D-.1,'#dce8ee',{glass:1});
 c.rbox(0,.12,.0,W-.1,.17,D-.14,'#e4eef2',o_(CE,{r:.01}));c.rbox(0,.32,.0,W-.1,.17,D-.14,'#e4eef2',o_(CE,{r:.01}));
 c.box(0,hz*.55,-D/2+.04,W-.08,.012,.02,'#fff6dc',{emis:'#fff2cf'});
 c.doors({n:1,w:W,h:.7,y0:.08,z:D/2-.02,color:'#c9ced2',name:'freezer door',handle:'vbar',hy:.5,hw:'steel',hwc:'#c3c6ca',style:'flat'});
 c.doors({n:1,w:W,h:1.04,y0:.8,z:D/2-.02,color:'#c9ced2',name:'fridge door',handle:'vbar',hy:.45,hw:'steel',hwc:'#c3c6ca',style:'flat'});
 [['#e85d75',-.18,1.55],['#f2c14e',.05,1.62],['#4f9cd6',.2,1.5]].forEach(q=>c.box(q[1]*W,q[2],D/2+.012,.06,.05,.006,q[0]));c.box(W*.1,1.52,D/2+.012,.14,.18,.004,'#fbf6e6');};
F.wardrobe=(W,D,o,c)=>{const h=Math.min(2.4,c.H-.3),col=o.color||C.walnut,n=Math.min(8,Math.max(2,Math.round(W/.5)));
 c.box(0,0,-.005,W-.02,.07,D-.06,'#201814',{k:'rubber'});
 carcass(c,W,D,.07,h-.07,sh(col,1.02),{div:Math.max(0,Math.round(n/2)-1)});
 // interior: hanging rails with clothes, shelves with folded stacks
 const bays=Math.max(1,Math.round(n/2)),bw=(W-.04)/bays;
 for(let b=0;b<bays;b++){const cx=-W/2+.02+bw*(b+.5);
  if(b%2===0){c.cyl(cx,1.75,0,.012,bw-.04,C.steel,10,'x',CH);for(let i=0;i<Math.min(9,Math.floor(bw/.055));i++){const x=cx-bw/2+.06+i*.055;c.box(x,1.1,0,.028,.65,.38,['#e9e1d0','#2f4a6b','#8d3b32','#4c6b4a','#c9a35c','#6b4a2f','#d8d3c8'][(i+b)%7],{k:'fabric',r:.006});c.box(x,1.73,0,.004,.03,.3,C.steel,ST);}
   c.box(cx,.45,0,bw-.04,.016,D-.12,sh(col,1.1),WD);c.rbox(cx-.1,.46,0,.32,.12,.34,'#e9e1d0',o_(FB,{r:.01}));c.rbox(cx+.12,.46,0,.3,.1,.32,'#2f4a6b',o_(FB,{r:.01}));}
  else{for(let s=1;s<=4;s++){c.box(cx,.07+s*.4,0,bw-.04,.016,D-.12,sh(col,1.1),WD);if(s<4){const cs=['#e9e1d0','#8d3b32','#4f7a9b','#c9a35c'];c.rbox(cx-.08,.09+s*.4,0,.3,.12+(s%2)*.04,.34,cs[s%4],o_(FB,{r:.01}));c.rbox(cx+.14,.09+s*.4,0,.26,.1,.32,cs[(s+1)%4],o_(FB,{r:.01}));}}}}
 c.box(0,h-.0,-.005,W+.02,.02,D-.04,sh(col,.9),WD);
 c.doors({n:n,w:W-.02,h:h-.1,y0:.08,z:D/2-.012,color:col,name:'wardrobe door',handle:'vbar',hy:1.05});};
F.bedside=(W,D,o,c)=>{const p=P(c);
 [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(q=>c.tcyl(q[0]*(W/2-.035),0,q[1]*(D/2-.035),.02,.012,.14,C.walnut,10,WD));
 carcass(c,W,D,.14,.34,C.walnut,{shelf:0});c.rbox(0,.48,0,W+.02,.03,D+.02,C.oak,o_(WD,{r:.008}));c.box(0,.14,0,W-.04,.012,D-.06,sh(C.walnut,.9),WD);
 c.drawers({n:1,w:W-.04,h:.21,y0:.27,z:D/2-.012,color:C.walnut});
 c.rbox(0,.158,.02,W-.1,.1,D-.12,'#2a1f18',o_(WD,{r:.004}));c.rbox(0,.17,.04,.18,.025,.13,p.accent,o_(FB,{r:.004}));c.rbox(0,.195,.04,.17,.02,.12,'#f2efe6',o_(FB,{r:.004}));
 c.lamp({x:-W*.15,y:.51,z:-D*.1,stem:.2,h:.18,r0:.085,r1:.14});c.cyl(-W*.15,.51,-D*.1,.055,.012,C.gold,16,undefined,BR);c.cyl(-W*.15,.52,-D*.1,.012,.2,C.gold,8,undefined,BR);
 c.rbox(W*.2,.51,D*.12,.14,.025,.1,p.accent,o_(FB,{r:.003}));c.box(W*.2,.535,D*.12,.13,.02,.09,'#f2efe6',FB);c.rbox(W*.18,.51,-D*.2,.075,.045,.045,'#222',o_({k:'plastic'},{r:.006}));c.box(W*.18,.522,-D*.2+.023,.04,.015,.004,'#ff3b30',{emis:'#ff2010'});};
F.dresser=(W,D,o,c)=>{const p=P(c);
 [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(q=>c.tcyl(q[0]*(W/2-.05),0,q[1]*(D/2-.05),.03,.018,.12,C.walnut,10,WD));
 carcass(c,W,D,.12,.72,C.walnut,{div:Math.max(0,Math.round(W/.7)-1)});c.rbox(0,.84,0,W+.02,.035,D+.02,C.oak,o_(WD,{r:.008}));
 c.drawers({n:3,w:W-.04,h:.7,y0:.13,z:D/2-.012,color:C.walnut});
 const mw=Math.min(W*.55,.8);c.rbox(0,.98,-D/2+.025,mw+.06,.86,.03,C.gold,o_(BR,{r:.012}));c.rbox(0,.98,-D/2+.044,mw,.8,.008,'#e3ecf0',o_({k:'glassy'},{r:.004}));
 c.rbox(-W*.25,.875,0,.22,.015,.14,C.gold,o_(BR,{r:.004}));c.cyl(-W*.28,.89,0,.02,.1,p.a2,10,undefined,CE);c.cyl(-W*.22,.89,0,.025,.07,'#e6dcc8',10,undefined,CE);c.rbox(W*.25,.875,.02,.16,.03,.1,p.accent,o_(FB,{r:.004}));};
F.tv=(W,D,o,c)=>{const p=P(c),dd=Math.max(D,.38),nd=Math.max(2,Math.round(W/.55));
 [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(q=>c.tcyl(q[0]*(W/2-.06),0,q[1]*(dd/2-.06),.025,.016,.1,C.walnut,10,WD));
 carcass(c,W,dd,.1,.35,C.walnut,{div:nd-1});c.rbox(0,.45,0,W+.02,.03,dd+.02,C.oak,o_(WD,{r:.008}));
 c.doors({n:nd,w:W-.02,h:.33,y0:.11,z:dd/2-.012,color:C.walnut,name:'TV unit door',handle:'knob',hy:.2});
 // television: black bezel, glossy panel, stand
 c.rbox(0,.64,-dd/2+.14,W*.72,.6,.035,'#0b0b0d',o_({k:'glassy'},{r:.008}));c.box(0,.65,-dd/2+.16,W*.7,.56,.004,'#11141a',{emis:'#0a0f18',k:'glassy'});
 c.rbox(0,.48,-dd/2+.14,.28,.14,.02,'#17171a',o_({k:'plastic'},{r:.006}));c.rbox(0,.48,-dd/2+.14,.4,.012,.18,'#17171a',o_({k:'plastic'},{r:.004}));
 c.rbox(0,.485,dd*.12,W*.45,.04,.1,'#17171a',o_({k:'plastic'},{r:.012}));
 c.rbox(-W*.45,.48,0,.12,.15,.02,C.gold,o_(BR,{r:.003}));c.box(-W*.45,.5,.012,.1,.11,.004,p.a2);c.cyl(W*.44,.48,0,.04,.16,p.a2,12,undefined,CE);c.sph(W*.44,.66,0,.05,'#8fd18f',{k:'fabric'});};
F.desk=(W,D,o,c)=>{const p=P(c);
 c.rbox(0,.72,0,W,.035,D,C.walnut,o_(WD,{r:.01}));c.rbox(-W/2+.02,0,0,.03,.72,D-.04,C.walnut,o_(WD,{r:.005}));c.box(0,.5,-D/2+.02,W-.08,.2,.012,sh(C.walnut,.9),WD);
 const dw=Math.min(.42,W*.38);carcass(c,dw,D-.06,.05,.67,C.wood,{});c.box(W/2-dw/2-.01,0,0,dw,.05,D-.08,'#2a1f18',WD);
 const g=c;g.drawers({n:3,w:dw-.02,h:.64,y0:.06,z:D/2-.04,color:C.walnut,x:W/2-dw/2-.01});
 c.rbox(0,.755,-D*.15,.55,.01,.35,'#222',o_({k:'plastic'},{r:.004}));
 c.rbox(0,.915,-D*.15-.2,.55,.34,.02,'#111',o_({k:'glassy'},{r:.006}));c.box(0,.92,-D*.15-.19,.52,.3,.003,'#10203a',{emis:'#10203a',k:'glassy'});c.rbox(0,.76,-D*.15-.18,.05,.17,.03,'#222',o_({k:'steel'},{r:.004}));
 c.rbox(-W*.2,.755,D*.22,.32,.012,.22,'#c9ccd0',o_(ST,{r:.004}));c.rbox(-W*.2,.76,D*.22-.11,.32,.2,.01,'#15171a',o_({k:'glassy'},{r:.004,rot:-.3}));
 c.cyl(W*.3,.755,D*.2,.035,.09,p.a2,12,undefined,CE);c.rbox(-W*.35,.755,D*.1,.2,.02,.15,p.accent,o_(FB,{r:.003}));c.cyl(-W*.38,.755,-D*.2,.04,.1,'#444',12,undefined,ST);
 c.lamp({x:W*.42,y:.755,z:-D*.25,stem:.28,h:.17,r0:.07,r1:.12});c.cyl(W*.42,.755,-D*.25,.06,.012,C.gold,14,undefined,BR);c.cyl(W*.42,.76,-D*.25,.01,.28,C.gold,8,undefined,BR);};
F.shelf=(W,D,o,c)=>{const p=P(c),h=Math.min(2.2,c.H-.5),alongX=true,t=.02;
 carcass(c,alongX?W:D,alongX?D:W,0,h,C.walnut,{});  // carcass helper assumes x-wide; rebuild explicitly for narrow shelves below if needed
 const L=alongX?W:D,N=5;
 for(let r=0;r<N;r++){const y=.2+r*(h-.3)/N;
  if(alongX){c.box(0,y,0,W-.04,t,D-.05,sh(C.walnut,1.08),WD);books(c,0,y+t,D*.05,W*.9,D*.55,true);}
  else{c.box(0,y,0,W-.05,t,D-.04,sh(C.walnut,1.08),WD);books(c,0,y+t,0,D*.9,W*.55,false);}}
 c.cyl(alongX?-W*.3:0,h,alongX?0:-D*.3,.05,.2,p.a2,12,undefined,CE);c.rbox(alongX?W*.25:0,h,alongX?0:D*.25,.18,.16,.03,C.gold,o_(BR,{r:.004}));c.sph(alongX?-W*.3:0,h+.25,alongX?0:-D*.3,.06,'#4f8a49',{k:'fabric'});};
F.wc=(W,D,o,c)=>{c.rbox(0,0,-D*.1,W*.34,.4,D*.5,'#f7f7f5',o_(CE,{r:.06}));c.rbox(0,.15,.04,W*.62,.28,D*.7,'#f7f7f5',o_(CE,{r:.09}));
 c.cyl(0,.42,D*.05,.19,.03,'#f7f7f5',28,undefined,CE);c.cyl(0,.4,D*.05,.14,.025,'#2b3236',24,undefined,CE);c.cyl(0,.445,D*.05,.2,.014,'#efefec',28,undefined,{k:'plastic'});     // bowl, water, seat ring
 c.rbox(0,.43,D*.05-.2,.4,.04,.04,'#e8e8e4',o_({k:'plastic'},{r:.01}));
 c.rbox(0,.4,-D/2+.1,W*.7,.4,.2,'#f7f7f5',o_(CE,{r:.025}));c.rbox(0,.8,-D/2+.1,W*.72,.03,.22,'#f2f2ef',o_(CE,{r:.01}));c.cyl(-.04,.83,-D/2+.1,.017,.014,C.steel,12,undefined,CH);c.cyl(.04,.83,-D/2+.1,.017,.014,C.steel,12,undefined,CH);
 c.cyl(W*.28,.12,-D/2+.04,.012,.3,C.steel,8,undefined,CH);};
F.basin=(W,D,o,c)=>{const p=P(c),col=o.color||C.walnut;
 c.box(0,0,0,W-.06,.1,D-.1,'#2a2b2e',{k:'rubber'});carcass(c,W,D,.1,.7,col,{div:W>.9?1:0,shelf:1});
 c.doors({n:W>.9?2:1,w:W-.02,h:.68,y0:.11,z:D/2-.012,color:col,name:'vanity door',handle:'bar',hy:.6});
 c.rbox(0,.8,0,W+.02,.035,D+.02,'#e8e4da',o_(SN,{r:.005}));
 c.cyl(0,.835,.0,.2,.1,'#f7f7f5',28,undefined,CE);c.cyl(0,.935,0,.205,.012,'#f7f7f5',28,undefined,CE);c.cyl(0,.84,0,.17,.1,'#2b3236',24,undefined,CE);
 c.tap({x:0,y:.835,z:-D*.32,h:.2,len:.16,drop:.07,fall:.18});
 c.cyl(-W*.36,.835,-D*.1,.022,.12,p.a2,10,undefined,{k:'plastic'});c.cyl(W*.36,.835,-D*.1,.032,.1,'#fff',12,undefined,CE);c.box(W*.34,.935,-D*.1,.008,.14,.008,p.accent);c.rbox(-W*.3,.835,D*.15,.12,.03,.08,p.accent,o_(FB,{r:.006}));
 c.rbox(0,1.2,-D/2+.02,W*.8,.9,.025,C.gold,o_(BR,{r:.01}));c.rbox(0,1.2,-D/2+.036,W*.8-.04,.86,.008,'#e3ecf0',o_({k:'glassy'},{r:.004}));c.box(0,1.67,-D/2+.04,W*.8-.1,.025,.012,'#fff6dc',{emis:'#fff2cf'});};
F.shower=(W,D,o,c)=>{const p=P(c);
 c.rbox(0,0,0,W,.06,D,'#f4f4f1',o_(CE,{r:.02}));c.cyl(0,.062,0,.06,.004,'#8a8e92',16,undefined,CH);
 c.box(0,.06,D/2-.015,W,.025,.03,C.steel,CH);                                                                  // glass channel
 c.box(W/2-.012,.06,0,.024,.025,D,C.steel,CH);
 c.box(W/2-.012,.085,0,.008,1.95,D,'#cfe6ee',{glass:1});                                                          // fixed side glass
 c.box(-W*.1,.085,D/2-.015,W*.5,1.95,.008,'#cfe6ee',{glass:1});                                                    // fixed front glass
 c.gdoor({x:W*.15,y:.085,z:D/2-.015,w:W*.35,h:1.95,dir:1});
 c.cyl(-W/2+.2,2.0,-D/2+.14,.13,.012,C.steel,24,undefined,CH);c.cyl(-W/2+.2,1.9,-D/2+.06,.008,.12,C.steel,8,undefined,CH);c.cyl(-W/2+.2,2.0,-D/2+.1,.008,.08,C.steel,8,'z',CH);
 c.cyl(-W/2+.04,1.2,-D*.1,.02,.03,C.steel,12,'z',CH);c.box(-W/2+.06,1.2,-D*.1,.005,.08,.012,C.steel,CH);
 c.rbox(W/2-.1,.9,-D/2+.06,.16,.03,.08,'#f4f4f1',o_(CE,{r:.006}));c.cyl(W/2-.14,.93,-D/2+.06,.03,.2,p.a2,10,undefined,{k:'plastic'});c.cyl(W/2-.07,.93,-D/2+.06,.028,.17,'#fff',10,undefined,{k:'plastic'});};
F.tub=(W,D,o,c)=>{const p=P(c);
 c.rbox(0,0,0,W,.56,D,'#f7f7f5',o_(CE,{r:.09}));c.rbox(0,.5,0,W-.12,.07,D-.12,'#2b3236',o_(CE,{r:.06}));c.rbox(0,.51,0,W-.14,.05,D-.14,'#cfe7ee',o_(CE,{r:.06}));
 c.tap({x:-W/2+.08,y:.56,z:-.0,h:.16,len:.14,drop:.06,fall:.2});c.cyl(W/2-.1,.5,0,.022,.01,C.steel,12,undefined,CH);c.rbox(W*.2,.56,D/2-.08,.1,.04,.07,p.a2,o_(FB,{r:.01}));};
F.washer=(W,D,o,c)=>{c.rbox(0,0,0,W,.86,D,'#f2f3f4',o_(CE,{r:.02}));c.box(0,.04,D/2+.001,W-.04,.012,.004,'#c9ced2',ST);
 c.cyl(0,.4,D/2,Math.min(W,D)*.34,.02,'#c9ced2',28,'z',CH);c.cyl(0,.4,D/2+.014,Math.min(W,D)*.27,.012,'#1c2328',28,'z',{k:'glassy'});c.cyl(0,.4,D/2+.018,Math.min(W,D)*.18,.004,'#2a3a46',24,'z',{k:'glassy'});
 c.rbox(0,.78,D/2-.01,W-.06,.06,.012,'#d7dadd',o_({k:'plastic'},{r:.005}));c.cyl(W*.3,.78,D/2+.005,.022,.02,'#555',14,'z',ST);c.box(-W*.2,.79,D/2+.0,.12,.03,.004,'#222',{emis:'#0b3b2e'});
 c.rbox(-W*.28,.8,D/2-.012,.14,.045,.012,'#e5e8ea',o_({k:'plastic'},{r:.004}));c.box(W*.3,.86,-.02,.08,.2,.07,'#2d6cdf',{r:.01,k:'plastic'});c.rbox(-W*.25,.86,.0,.1,.1,.1,'#e9e1d2',o_(CE,{r:.01}));};
F.rug=(W,D,o,c)=>{const p=P(c);c.rbox(0,0,0,W,.018,D,o.color||C.beige,o_(FB,{r:.006}));c.rbox(0,.016,0,W-.25,.005,D-.25,C.cream,o_(FB,{r:.002}));
 c.box(0,.02,D/2-.16,W-.34,.004,.035,p.a2,FB);c.box(0,.02,-D/2+.16,W-.34,.004,.035,p.a2,FB);c.box(W/2-.16,.02,0,.035,.004,D-.34,p.a2,FB);c.box(-W/2+.16,.02,0,.035,.004,D-.34,p.a2,FB);
 c.box(0,.02,0,W*.35,.004,D*.35,p.accent,FB);for(let i=0;i<Math.floor(W/.05);i++){c.box(-W/2+.025+i*.05,.004,D/2+.012,.006,.004,.025,sh(o.color||C.beige,.9),FB);c.box(-W/2+.025+i*.05,.004,-D/2-.012,.006,.004,.025,sh(o.color||C.beige,.9),FB);}};
F.plant=(W,D,o,c)=>{const r=Math.min(W,D)/2,cols=['#3c6b3e','#4f8a49','#356b3a','#5f9a55'];
 c.tcyl(0,0,0,r*.75,r*.6,.4,'#7a6a5a',16,{k:'ceramic'});c.cyl(0,.4,0,r*.66,.02,'#3a2c20',14,undefined,{k:'rubber'});c.cyl(0,.0,0,r*.8,.015,'#6a5a4a',16,undefined,CE);
 for(let i=0;i<7;i++){const a=i*0.9,rr=r*.3;c.cyl(Math.cos(a)*rr*.4,.4,Math.sin(a)*rr*.4,.006,.35+i*.04,'#4f6a3a',5);c.sph(Math.cos(a)*rr,.78+i*.05,Math.sin(a)*rr,r*.5,cols[i%4],{k:'fabric',sy:.5,sx:1.1});}
 c.sph(0,1.0,0,r*.6,cols[1],{k:'fabric',sy:.55});};
F.recliner=(W,D,o,c)=>{c.rbox(0,.06,0,W,.2,D,C.black,o_({k:'plastic'},{r:.02}));c.rbox(0,.25,.06,W-.14,.17,D-.18,C.leather,o_(LT,{r:.05}));
 c.rbox(0,.3,-D/2+.1,W-.1,.72,.2,C.leather,o_(LT,{r:.07,rot:-.16}));c.rbox(0,.88,-D/2+.06,W*.55,.2,.16,sh(C.leather,1.1),o_(LT,{r:.06,rot:-.2}));
 [-1,1].forEach(s=>{c.rbox(s*(W/2-.07),.22,0,.14,.3,D-.04,C.leather,o_(LT,{r:.04}));c.rbox(s*(W/2-.07),.5,0,.15,.05,D-.08,sh(C.leather,1.15),o_(LT,{r:.02}));});
 c.cyl(W/2-.14,.5,.12,.04,.07,C.gold,14,undefined,BR);c.cyl(W/2-.14,.54,.12,.032,.05,'#1a1a1c',12,undefined,{k:'rubber'});c.rbox(0,.1,D/2-.02,W-.2,.12,.12,C.black,o_({k:'plastic'},{r:.02}));};
F.bench=(W,D,o,c)=>{[[-1,-1],[1,-1],[-1,1],[1,1]].forEach(q=>c.tcyl(q[0]*(W/2-.05),0,q[1]*(D/2-.05),.026,.017,.34,C.walnut,10,WD));c.rbox(0,.34,0,W,.05,D,sh(C.walnut,.9),o_(WD,{r:.01}));cushion(c,0,.39,0,W-.04,.08,D-.04,o.color||C.leather,.03);};
F.screen=(W,D,o,c)=>{c.rbox(0,.45,0,W+.2,2.25,.1,'#050506',o_({k:'plastic'},{r:.01}));c.box(0,.5,.052,W,2.1,.004,'#16202c',{emis:'#16202c',k:'fabric'});c.rbox(-W/2-.4,.5,0,.3,.9,.2,'#1c1c1f',o_(WD,{r:.02}));c.rbox(W/2+.4,.5,0,.3,.9,.2,'#1c1c1f',o_(WD,{r:.02}));};
F.panel=(W,D,o,c)=>{const h=2.6,alongX=W>=D;c.rbox(0,0,0,W,h,D,'#3b2d27',o_(WD,{r:.004}));const n=Math.floor((alongX?W:D)/.25);
 for(let i=0;i<n;i++){const t=-.5+(i+.5)/n;if(alongX)c.rbox(t*W,.05,D/2+.008,.1,h-.1,.014,'#5a4338',o_(FB,{r:.004}));else c.rbox(W/2*0+0,.05,t*D,.014,h-.1,.1,'#5a4338',o_(FB,{r:.004}));}};
F.rack=(W,D,o,c)=>{const h=Math.min(2.3,c.H-.5),alongX=W>=D;c.rbox(0,0,0,W,h,D,'#3d2a1d',o_(WD,{r:.006}));
 for(let r=0;r<8;r++){const y=.15+r*.27;const n=Math.floor((alongX?W:D)/.1);for(let i=0;i<n;i++){const t=-.5+(i+.5)/n,col=['#3d1520','#d8d29c','#2f4a2c'][(i+r)%3];
   if(alongX){c.cyl(t*W*.95,y,D/2,.04,.02,col,10,'z',{k:'glassy'});c.cyl(t*W*.95,y,D/2+.012,.015,.004,'#c9a35c',8,'z',BR);}else{c.cyl(W/2,y,t*D*.95,.04,.02,col,10,'x',{k:'glassy'});}}}};
F.treadmill=(W,D,o,c)=>{c.rbox(0,.12,0,W,.18,D,'#1f2124',o_({k:'plastic'},{r:.03}));c.rbox(0,.3,0,W*.7,.03,D*.9,'#333',o_(LT,{r:.01}));c.cyl(-W/2+.05,.3,-D/2+.1,.02,1.0,C.steel,10,undefined,ST);c.cyl(W/2-.05,.3,-D/2+.1,.02,1.0,C.steel,10,undefined,ST);
 c.rbox(0,1.15,-D/2+.1,W,.25,.1,'#17181a',o_({k:'plastic'},{r:.02}));c.box(0,1.2,-D/2+.15,W*.6,.1,.004,'#0c1a2c',{emis:'#112233'});c.cyl(W/2-.05,1.2,D/2-.05,.035,.2,'#2d6cdf',10);};
F.car=(W,D,o,c)=>{const col=o.color||'#ccc';c.rbox(0,.28,0,W,.5,D,col,o_({k:'paint'},{r:.12}));c.rbox(0,.76,-D*.04,W*.86,.5,D*.5,col,o_({k:'paint'},{r:.14}));c.rbox(0,.8,-D*.04,W*.86+.01,.4,D*.46,'#141b21',o_({k:'glassy'},{r:.1}));
 [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(p=>{c.cyl(p[0]*(W/2-.05),0,p[1]*D*.32,.34,.24,'#111',16,'x',{k:'rubber'});c.cyl(p[0]*(W/2-.04),0,p[1]*D*.32,.2,.25,'#b9bcc0',14,'x',CH);});
 c.box(0,.5,D/2,W*.8,.12,.02,'#ffffff',{emis:'#ffe9a0'});c.box(0,.5,-D/2,W*.8,.1,.02,'#aa1111',{emis:'#330000'});c.box(0,.38,D/2+.005,.4,.12,.01,'#f6f6f0');};
F.pool=(W,D,o,c)=>{c.rbox(0,0,0,W+.9,.06,D+.9,'#e8e2d2',o_(SN,{r:.02}));c.box(0,0,0,W,.085,D,'#3aa0c4',{water:1});};
F.spa=(W,D,o,c)=>{const r=Math.min(W,D)/2;c.cyl(0,0,0,r+.45,.06,'#e8e2d2',28,undefined,SN);c.cyl(0,0,0,r,.085,'#4cb4d4',28,'y',{water:1});};
F.lounger=(W,D,o,c)=>{[[-1,-1],[1,-1],[-1,1],[1,1]].forEach(q=>leg(c,q[0]*(W/2-.05),q[1]*(D/2-.06),.15,C.oak));c.rbox(0,.15,0,W,.06,D,C.oak,o_(WD,{r:.01}));
 c.rbox(0,.21,D*.12,W-.1,.08,D*.74,'#f1ece0',o_(FB,{r:.03}));c.rbox(0,.34,-D*.36,W-.1,.08,D*.3,'#f1ece0',o_(FB,{r:.03,rot:-.5}));c.rbox(0,.34,D*.42,W*.5,.02,.3,'#4fa6a0',o_(FB,{r:.008}));};
F.palm=(W,D,o,c)=>{const h=4.2;for(let i=0;i<14;i++)c.tcyl(0,i*h/14,0,.16-i*.004,.15-i*.004,h/14+.005,i%2?'#7a6044':'#6f563b',9,WD);
 for(let i=0;i<10;i++){const a=i/10*6.283;c.leaf(0,h,0,a,i%2?'#3a7a3a':'#2f6a34');}c.sph(0,h,0,.3,'#4c6b2a',{k:'fabric'});c.sph(.12,h-.1,.1,.1,'#8a6a2a',{k:'fabric'});};
F.bush=(W,D,o,c)=>{const hh=Math.min(1.1,.7+Math.min(W,D)*.3);c.rbox(0,0,0,W*.95,hh,D*.95,'#3b6a3a',o_(FB,{r:Math.min(W,D)*.3}));for(let i=0;i<Math.max(2,Math.floor(Math.max(W,D)/.6));i++){const t=-.4+i*.8/Math.max(1,Math.floor(Math.max(W,D)/.6)-1||1);c.sph(W>D?t*W:0,hh,W>D?0:t*D,Math.min(W,D)*.42,i%2?'#4a8344':'#417a3c',{k:'fabric',sy:.7});}};
F.partwall=(W,D,o,c)=>{c.rbox(0,0,0,W,.12,D,C.walnut,o_(WD,{r:.01}));c.rbox(0,2.3,0,W,.1,D,C.walnut,o_(WD,{r:.01}));const n=Math.floor(W/.13);for(let i=0;i<n;i++)c.rbox(-W/2+(i+.5)*W/n,.12,0,.05,2.18,D*.9,C.oak,o_(WD,{r:.006}));};
F.panel_flat=F.panel;
AURUM.furn=F;AURUM.colors=C;
})();
