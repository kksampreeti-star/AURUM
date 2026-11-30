/* AURUM — application shell: routing, discovery, property pages, 3D viewer UI */
(function(){
const A=window.AURUM,PROPS=A.PROPS,$=(s,r)=>(r||document).querySelector(s),$$=(s,r)=>[...(r||document).querySelectorAll(s)];
const main=$('#main'),nav=$('#nav'),overlay=$('#overlay');
const store={get(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d;}catch(e){return d;}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}},
 sget(k,d){try{const v=sessionStorage.getItem(k);return v?JSON.parse(v):d;}catch(e){return d;}},sset(k,v){try{sessionStorage.setItem(k,JSON.stringify(v));}catch(e){}}};
let favs=new Set(store.get('aurum.fav',[])),cmp=store.sget('aurum.cmp',[]),user=store.get('aurum.user',null);
let cleanup=[];const onLeave=f=>cleanup.push(f);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function toast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('on');clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove('on'),2400);}
/* metrics */
const L=P=>A.buildLayout(P);
const bhkKey=P=>P.bhk.split(' +')[0];
const bedsVal=P=>P.bhk==='Studio'?0:P.beds;
const areaM2=P=>Math.round(L(P).area);
const areaTxt=P=>'≈ '+areaM2(P)+' m² · '+Math.round(areaM2(P)*10.764).toLocaleString()+' sq ft';
const bedTxt=P=>P.bhk==='Studio'?'Studio':P.beds+' bed';
const heart='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>';
const scale='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 4v16M5 7h14M5 7l-2.5 6a3 3 0 0 0 5 0zM19 7l-2.5 6a3 3 0 0 0 5 0z"/></svg>';
function updFav(){const n=favs.size,b=$('#favCount');b.textContent=n;b.classList.toggle('on',n>0);}
function toggleFav(id){favs.has(id)?favs.delete(id):favs.add(id);store.set('aurum.fav',[...favs]);updFav();$$('[data-fav="'+id+'"]').forEach(b=>b.classList.toggle('on',favs.has(id)));
 toast(favs.has(id)?'Saved to your favourites':'Removed from favourites');if(route.name==='explore'&&ex.fav)renderList();}
function toggleCmp(id,box){const i=cmp.indexOf(id);if(i>=0)cmp.splice(i,1);else{if(cmp.length>=3){toast('Compare up to 3 homes');if(box)box.checked=false;return;}cmp.push(id);}store.sset('aurum.cmp',cmp);
 $$('[data-cmp="'+id+'"]').forEach(b=>b.checked=cmp.includes(id));trayUpd();}
function trayUpd(){const t=$('#compareTray');if(!cmp.length||document.body.classList.contains('viewer-open')){t.hidden=true;return;}t.hidden=false;
 t.innerHTML='<span><b>'+cmp.length+'</b> selected to compare</span><button class="btn btn-gold sm" id="doCmp"'+(cmp.length<2?' disabled':'')+'>Compare</button><button class="btn sm" id="clrCmp">Clear</button>';
 $('#doCmp').onclick=openCompare;$('#clrCmp').onclick=()=>{cmp=[];store.sset('aurum.cmp',cmp);$$('[data-cmp]').forEach(b=>b.checked=false);trayUpd();};}
/* plan art */
function drawCover(cv,P,opt){requestAnimationFrame(()=>{A.drawPlan(cv,P,0,Object.assign({pad:cv.clientWidth*.1,furn:true,line:'#D4AF70',fill:'rgba(212,175,112,.10)',outdoor:false},opt||{}));});}
function lazyCovers(root){const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){const cv=e.target,P=A.byId(cv.dataset.cover);drawCover(cv,P);io.unobserve(cv);}}),{rootMargin:'200px'});
 $$('canvas[data-cover]',root).forEach(c=>io.observe(c));onLeave(()=>io.disconnect());}
function card(P){
 const l=L(P);return `<article class="card reveal"><div class="card-act"><button class="round ${favs.has(P.id)?'on':''}" data-fav="${P.id}" aria-label="Save ${esc(P.name)}">${heart}</button></div>
 <a class="cover" href="#/property/${P.id}" aria-label="${esc(P.name)}"><img src="assets/photos/${P.id}.jpg" alt="Stock photo representing ${esc(P.name)}" loading="lazy" decoding="async" data-fb="assets/photos/${P.id}-model.jpg"><span class="tag">${esc(P.cat)}</span><span class="no">0${P.no}</span></a>
 <div class="card-b"><h3>${esc(P.name)}</h3>
 <div class="meta"><span><b>${P.bhk}</b></span><span>${areaTxt(P)}</span><span>${bedTxt(P)} · ${P.baths} bath</span></div>
 <p>${esc(P.tagline)}</p>
 <label class="cmp-check"><input type="checkbox" data-cmp="${P.id}" ${cmp.includes(P.id)?'checked':''}> Compare</label>
 <a class="btn" href="#/property/${P.id}">Explore Property <span>→</span></a></div></article>`;}
function bindCards(root){$$('[data-fav]',root).forEach(b=>b.onclick=e=>{e.preventDefault();toggleFav(b.dataset.fav);});$$('[data-cmp]',root).forEach(b=>b.onchange=()=>toggleCmp(b.dataset.cmp,b));lazyCovers(root);reveal(root);}
function reveal(root){const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target);}}),{threshold:.08});$$('.reveal',root||document).forEach(el=>io.observe(el));onLeave(()=>io.disconnect());}
/* footer */
const footer=`<footer id="contact"><div class="wrap"><div class="fgrid"><div><a class="brand" href="#/">AURUM</a><p>A home discovery platform where you walk through a property before you ever visit it.</p>
<div class="social" aria-label="Social links"><a href="#/contact" aria-label="Instagram"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/></svg></a><a href="#/contact" aria-label="LinkedIn"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5 9v10M5 5v1M10 19V9m0 4a4 4 0 0 1 8 0v6"/></svg></a><a href="#/contact" aria-label="YouTube"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="6" width="18" height="12" rx="4"/><path d="m10 9.5 5 2.5-5 2.5z"/></svg></a></div></div>
<div><h4>Explore</h4><ul><li><a href="#/">Home</a></li><li><a href="#/explore">Explore Homes</a></li><li><a href="#/collections">Property Collections</a></li><li><a href="#/about">About</a></li></ul></div>
<div><h4>Collections</h4><ul>${['Studio Living','Modern Apartments','Luxury Homes','Family Residences'].map(c=>`<li><a href="#/explore?cat=${encodeURIComponent(c)}">${c}</a></li>`).join('')}</ul></div>
<div><h4>Contact</h4><ul><li>Email: <span style="color:#777">[your contact email]</span></li><li>Phone: <span style="color:#777">[your phone number]</span></li><li>Studio: <span style="color:#777">[your address]</span></li></ul><div style="margin-top:18px"><button class="btn sm" id="btnReg">Register interest</button></div></div></div>
<div class="fbot"><span>© ${new Date().getFullYear()} Aurum. Demonstration platform. Property photographs are free stock images from Unsplash used as stand-ins; they do not show these exact homes. Layouts are illustrative; no prices or availability are shown.</span><span>Black &amp; gold, built with Three.js</span></div></div></footer>`;
function bindFooter(root){const b=$('#btnReg',root);if(b)b.onclick=openRegister;}
/* ───────────── router ───────────── */
let route={name:'home'};
function parse(){const h=location.hash.replace(/^#\/?/,''),[path,qs]=h.split('?'),seg=path.split('/').filter(Boolean),q=Object.fromEntries(new URLSearchParams(qs||''));
 if(!seg.length)return{name:'home',q};if(seg[0]==='explore')return{name:'explore',q};if(seg[0]==='property'&&seg[1])return{name:seg[2]==='3d'?'viewer':'detail',id:seg[1],q};
 if(['collections','about','contact','experience'].includes(seg[0]))return{name:'home',scroll:seg[0],q};return{name:'home',q};}
let lastName=null,heroInst=null;
function go(){
 const r=parse();if(lastName==='explore')store.sset('aurum.scroll',window.scrollY);
 cleanup.forEach(f=>{try{f();}catch(e){}});cleanup=[];overlay.innerHTML='';
 if(heroInst){heroInst.stop();heroInst=null;}
 document.body.classList.toggle('viewer-open',r.name==='viewer');
 route=r;$('#links').classList.remove('open');
 $$('#links a').forEach(a=>a.classList.toggle('on',a.dataset.r===(r.scroll||(r.name==='home'?'home':r.name==='explore'||r.name==='detail'?'explore':''))));
 const P=r.id?A.byId(r.id):null;
 if(r.id&&!P){main.innerHTML='<div class="page wrap"><div class="empty"><h2>Property not found</h2><p><a class="btn" href="#/explore">Browse homes</a></p></div></div>';lastName=null;return;}
 try{
  if(r.name==='home')viewHome(r);else if(r.name==='explore')viewExplore(r);else if(r.name==='detail')viewDetail(P);else viewViewer(P,r);
 }catch(err){console.error(err);main.innerHTML='<div class="page wrap"><div class="empty"><h2>Something went wrong</h2><p>'+esc(err.message)+'</p><a class="btn" href="#/">Back home</a></div></div>';}
 if(r.name!=='explore'&&r.name!=='home'||(r.name==='home'&&!r.scroll))window.scrollTo(0,0);
 lastName=r.name;trayUpd();onScroll();
 document.title=(P?P.name+' — ':'')+'AURUM'+(P?'':' — Find a Home Beyond Imagination');
}
function onScroll(){nav.classList.toggle('solid',window.scrollY>60||route.name!=='home');}
addEventListener('scroll',onScroll,{passive:true});addEventListener('hashchange',go);document.addEventListener('error',e=>{const t=e.target;if(t&&t.tagName==='IMG'&&t.dataset&&t.dataset.fb&&!t.dataset.fbDone){t.dataset.fbDone='1';t.src=t.dataset.fb;}},true);
/* ───────────── home ───────────── */
function viewHome(r){
 const six=PROPS.map(card).join('');
 main.innerHTML=`
 <section class="hero" id="top"><div class="hero-bg" id="heroBg" aria-hidden="true"></div>
  <div class="hero-in"><div class="eyebrow">Aurum · Home Discovery</div><h1>Find a Home <em>Beyond</em> Imagination.</h1><p>Discover exceptional spaces. Explore every corner. Experience your future home before you step inside.</p>
  <div class="cta"><a class="btn btn-gold" href="#/explore">Explore Properties</a><a class="btn" href="#/experience">Discover the Experience</a></div></div><div class="scroll">SCROLL</div></section>
 <section class="sec" id="homes"><div class="wrap"><div class="shead"><div><div class="eyebrow">The Collection</div><h2>Explore Our Homes</h2></div><a class="btn" href="#/explore">View all &amp; filter →</a></div><div class="grid" id="homeGrid">${six}</div></div></section>
 <hr class="hr">
 <section class="sec exp" id="experience"><div class="wrap exp-grid"><div><div class="eyebrow">Immersive 3D</div><h2>Don’t Just View It. Walk&nbsp;Through&nbsp;It.</h2>
  <p class="lead" style="margin-top:22px">Every home on Aurum is a real, explorable 3D model built from its floor plan. Step through the door, move room to room, look around, and understand the space the way you would on a visit.</p>
  <ul class="ticks"><li>Walk through doorways in first person — walls and furniture are solid.</li><li>Switch to a cutaway 3D view or a top-down plan to read the layout at a glance.</li><li>Jump to any room, or sit back and follow a guided tour.</li></ul>
  <a class="btn btn-gold" href="#/property/meridian-2bhk/3d">Try a 3D walkthrough</a></div>
  <div class="exp-vis"><canvas id="expCv"></canvas><div class="pill">Live preview · Meridian 2 BHK</div></div></div></section>
 <section class="sec" id="collections"><div class="wrap"><div class="shead"><div><div class="eyebrow">Browse by lifestyle</div><h2>Property Collections</h2></div></div>
  <div class="coll">${[['Studio Living','atelier-studio','Compact, intelligent, beautifully zoned.'],['Modern Apartments','meridian-2bhk','Urban living with warmth.'],['Luxury Homes','aurum-residence','Space, stone and walnut.'],['Family Residences','gold-row-townhouse','Rooms that grow with you.']].map(c=>`<a href="#/explore?cat=${encodeURIComponent(c[0])}"><img src="assets/photos/${c[1]}.jpg" alt="" loading="lazy"><h3>${c[0]}</h3><span>${PROPS.filter(p=>p.cat===c[0]).length} homes →</span></a>`).join('')}</div></div></section>
 <section class="sec" style="padding-top:0"><div class="wrap"><div class="shead"><div><div class="eyebrow">Simple by design</div><h2>How It Works</h2></div></div>
  <div class="steps"><div class="step"><i>01</i><h3>Discover a property</h3><p>Browse, search and filter six distinct homes — from a studio to a pool-court villa.</p></div><div class="step"><i>02</i><h3>Explore it in immersive 3D</h3><p>Walk every room, open every doorway, switch to the floor plan or follow the guided tour.</p></div><div class="step"><i>03</i><h3>Find the home that feels right</h3><p>Save favourites, compare layouts side by side and decide with confidence.</p></div></div></div></section>
 <section class="sec" id="about" style="padding-top:0"><div class="wrap about"><div><div class="eyebrow">About</div><h2>Space, understood before you arrive.</h2></div><div><p class="lead">Aurum is a home discovery experience built around one idea: a floor plan should be something you can walk through. Each property here is modelled from its plan with true room proportions, real doorways and solid walls, so scale and flow are clear before a visit.</p><p class="lead" style="margin-top:14px">Three homes are built from supplied drawings and three are original designs. Dimensions marked “≈” are estimates; nothing here implies pricing or availability.</p>
  <div class="stat"><div><b>6</b><span>Homes</span></div><div><b>6</b><span>3D models</span></div><div><b>1–4</b><span>Bedrooms</span></div></div></div></div></section>
 <section class="cta-band"><div class="wrap"><h2>Your Next Home Is Waiting to Be Discovered.</h2><a class="btn btn-gold" href="#/explore">Explore All Properties</a></div></section>
 ${footer}`;
 const hb=$('#heroBg');heroInst=A.startHero?A.startHero(hb):null;if(!heroInst)hb.classList.add('hero-fallback');
 bindCards(main);bindFooter(main);
 // live plan preview
 const cv=$('#expCv');animPlan(cv,A.byId('meridian-2bhk'));
 if(r.scroll){const id=r.scroll==='experience'?'experience':r.scroll;setTimeout(()=>{const el=document.getElementById(id);if(el)window.scrollTo({top:el.getBoundingClientRect().top+scrollY-(id==='contact'?0:60),behavior:'smooth'});},60);}
}
function animPlan(cv,P){
 const Ly=L(P),lv=Ly.levels[0],pts=[];let cur=null;
 P.tour.forEach(n=>{const rm=lv.rooms.find(r=>r.name===n);if(!rm)return;if(!cur){cur=[rm.pos[0],rm.pos[1]];pts.push(cur);return;}
  const p=Ly.path(cur[0],cur[1],rm.pos[0],rm.pos[1],0);if(p){p.slice(1).forEach(q=>pts.push(q));cur=[rm.pos[0],rm.pos[1]];}});
 const seg=[];let tot=0;for(let i=1;i<pts.length;i++){const d=Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]);seg.push(d);tot+=d;}
 let vis=true,run=true;const io=new IntersectionObserver(e=>vis=e[0].isIntersecting);io.observe(cv);const t0=performance.now();
 function frame(now){if(!run)return;requestAnimationFrame(frame);if(!vis)return;let d=((now-t0)/1000*1.5)%tot,i=0;while(i<seg.length&&d>seg[i]){d-=seg[i];i++;}
  const a=pts[i],b=pts[i+1]||a,f=seg[i]?d/seg[i]:0,x=a[0]+(b[0]-a[0])*f,z=a[1]+(b[1]-a[1])*f,yaw=Math.atan2(b[0]-a[0],b[1]-a[1]);
  A.drawPlan(cv,P,0,{pad:22,labels:true,fs:12,player:{x,z,yaw},line:'#D4AF70',bg:'#0b0b0b'});}
 requestAnimationFrame(frame);onLeave(()=>{run=false;io.disconnect();});}
/* ───────────── explore ───────────── */
let ex=Object.assign({q:'',type:'all',beds:'any',size:'any',sort:'featured',cat:'all',fav:false},store.sget('aurum.explore',{}));
function filtered(){
 const q=ex.q.trim().toLowerCase();
 let a=PROPS.filter(P=>{
  if(q&&!(P.name+' '+P.cat+' '+P.type+' '+P.bhk+' '+P.desc+' '+P.amen.join(' ')).toLowerCase().includes(q))return false;
  if(ex.type!=='all'&&bhkKey(P)!==ex.type)return false;
  if(ex.cat!=='all'&&P.cat!==ex.cat)return false;
  if(ex.beds!=='any'){const b=bedsVal(P);if(ex.beds==='4'?b<4:b!==+ex.beds)return false;}
  const m=areaM2(P);if(ex.size==='s'&&m>=60)return false;if(ex.size==='m'&&(m<60||m>=150))return false;if(ex.size==='l'&&(m<150||m>=250))return false;if(ex.size==='xl'&&m<250)return false;
  if(ex.fav&&!favs.has(P.id))return false;return true;});
 const s=ex.sort;if(s==='area-asc')a.sort((x,y)=>areaM2(x)-areaM2(y));if(s==='area-desc')a.sort((x,y)=>areaM2(y)-areaM2(x));if(s==='beds')a.sort((x,y)=>bedsVal(y)-bedsVal(x));if(s==='name')a.sort((x,y)=>x.name.localeCompare(y.name));
 return a;}
function renderList(){const a=filtered(),g=$('#exGrid');$('#exCount').textContent=a.length+' of '+PROPS.length+' homes';
 g.innerHTML=a.length?a.map(card).join(''):'<div class="empty" style="grid-column:1/-1"><h3 style="font-size:34px;margin-bottom:10px">No homes match</h3><p>Try clearing a filter or search term.</p><button class="btn" id="exClr">Clear filters</button></div>';
 bindCards(g);$$('.reveal',g).forEach(e=>e.classList.add('in'));const c=$('#exClr');if(c)c.onclick=()=>{ex={q:'',type:'all',beds:'any',size:'any',sort:'featured',cat:'all',fav:false};syncTool();renderList();};store.sset('aurum.explore',ex);}
function syncTool(){$('#exQ').value=ex.q;$$('#exType button').forEach(b=>b.classList.toggle('on',b.dataset.v===ex.type));['beds','size','sort','cat'].forEach(k=>$('#ex_'+k).value=ex[k]);$('#exFav').classList.toggle('on',ex.fav);}
function viewExplore(r){
 if(r.q&&r.q.cat){ex.cat=r.q.cat;ex.type='all';}
 main.innerHTML=`<div class="page"><div class="wrap phead"><div class="eyebrow">Discover</div><h1>Explore Homes</h1><p>Search, filter and compare. Every home opens into its own interactive 3D model.</p></div>
 <div class="tool"><div class="wrap"><div class="search"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg><input class="field" id="exQ" placeholder="Search by name, type or category" aria-label="Search"></div>
 <div class="chips" id="exType">${['all','Studio','1 BHK','2 BHK','3 BHK','4 BHK'].map(v=>`<button data-v="${v}">${v==='all'?'All':v}</button>`).join('')}</div>
 <select class="field" id="ex_cat" aria-label="Collection"><option value="all">All collections</option>${['Studio Living','Modern Apartments','Luxury Homes','Family Residences'].map(c=>`<option>${c}</option>`).join('')}</select>
 <select class="field" id="ex_beds" aria-label="Bedrooms"><option value="any">Any bedrooms</option><option value="0">Studio</option><option value="1">1 bedroom</option><option value="2">2 bedrooms</option><option value="3">3 bedrooms</option><option value="4">4+ bedrooms</option></select>
 <select class="field" id="ex_size" aria-label="Size"><option value="any">Any size</option><option value="s">Under 60 m²</option><option value="m">60 – 150 m²</option><option value="l">150 – 250 m²</option><option value="xl">250 m² +</option></select>
 <select class="field" id="ex_sort" aria-label="Sort"><option value="featured">Featured</option><option value="area-asc">Area: small to large</option><option value="area-desc">Area: large to small</option><option value="beds">Most bedrooms</option><option value="name">Name A–Z</option></select>
 <button class="btn sm" id="exFav">${heart.replace('<svg','<svg width="14" height="14"')} Saved only</button></div></div>
 <div class="wrap"><div class="count" id="exCount"></div><div class="grid" id="exGrid"></div></div>
 <div style="height:100px"></div>${footer}</div>`;
 syncTool();renderList();bindFooter(main);
 $('#exQ').oninput=e=>{ex.q=e.target.value;renderList();};
 $$('#exType button').forEach(b=>b.onclick=()=>{ex.type=b.dataset.v;syncTool();renderList();});
 ['beds','size','sort','cat'].forEach(k=>$('#ex_'+k).onchange=e=>{ex[k]=e.target.value;renderList();});
 $('#exFav').onclick=()=>{ex.fav=!ex.fav;syncTool();renderList();};
 if(lastName==='detail'||lastName==='viewer'){const y=store.sget('aurum.scroll',0);requestAnimationFrame(()=>window.scrollTo(0,y));}else window.scrollTo(0,0);
}
/* ───────────── compare / modals ───────────── */
function modal(html,cls){overlay.innerHTML=`<div class="modal" id="mdl"><div class="mbox ${cls||''}"><button class="icon-btn x" id="mx" aria-label="Close"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5 5l14 14M19 5 5 19"/></svg></button>${html}</div></div>`;
 const close=()=>overlay.innerHTML='';$('#mx').onclick=close;$('#mdl').onclick=e=>{if(e.target.id==='mdl')close();};const k=e=>{if(e.key==='Escape'){close();removeEventListener('keydown',k);}};addEventListener('keydown',k);return close;}
function openCompare(){const a=cmp.map(A.byId);if(a.length<2)return;
 const rows=[['Category',P=>P.cat],['Type',P=>P.type],['BHK',P=>P.bhk],['Modelled area',P=>areaTxt(P)],['Bedrooms',P=>bedTxt(P)],['Bathrooms',P=>P.baths],['Floors',P=>P.levels.length],['Rooms modelled',P=>L(P).roomList.filter(r=>!r.void).length],['Source',P=>P.source],['Amenities',P=>'<ul style="margin:0;padding-left:16px">'+P.amen.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>']];
 modal(`<h3>Compare homes</h3><p style="color:var(--muted);margin:0 0 18px">Areas are modelled estimates, not confirmed measurements.</p><div style="overflow:auto"><table class="cmp"><tr><th></th>${a.map(P=>`<td><b>${esc(P.name)}</b><a class="btn sm" style="margin-top:10px" href="#/property/${P.id}">View</a></td>`).join('')}</tr>${rows.map(r=>`<tr><th>${r[0]}</th>${a.map(P=>`<td>${r[1](P)}</td>`).join('')}</tr>`).join('')}</table></div>`);}
function openSearch(){const close=modal(`<h3>Search homes</h3><input class="field" id="sq" placeholder="Name, category, type…" autofocus><div class="sres" id="sres"></div>`,'');
 const q=$('#sq'),res=$('#sres'),upd=()=>{const t=q.value.trim().toLowerCase();const a=PROPS.filter(P=>!t||(P.name+' '+P.cat+' '+P.type+' '+P.bhk+' '+P.amen.join(' ')).toLowerCase().includes(t));
  res.innerHTML=a.length?a.map(P=>`<a href="#/property/${P.id}"><span>${esc(P.name)}<br><small>${P.cat} · ${P.bhk}</small></span><small>${areaTxt(P)}</small></a>`).join(''):'<p style="color:var(--muted)">No matches.</p>';$$('a',res).forEach(x=>x.onclick=close);};
 q.oninput=upd;upd();setTimeout(()=>q.focus(),50);}
function openSign(mode){const close=modal(`<h3>${mode==='start'?'Get started':'Sign in'}</h3><p style="color:var(--muted);margin:0">${user?'Signed in as <b>'+esc(user.name)+'</b>.':'Create a profile to keep your favourites on this device. Nothing is sent anywhere.'}</p>
 ${user?'<div style="margin-top:22px;display:flex;gap:10px"><button class="btn" id="so">Sign out</button></div>':'<form id="sf"><label for="sn">Your name</label><input class="field" id="sn" required maxlength="40"><div style="margin-top:22px"><button class="btn btn-gold" type="submit">Continue</button></div></form>'}`,'sm');
 const sf=$('#sf');if(sf)sf.onsubmit=e=>{e.preventDefault();user={name:$('#sn').value.trim()};store.set('aurum.user',user);syncUser();close();toast('Welcome, '+user.name);if(mode==='start')location.hash='#/explore';};
 const so=$('#so');if(so)so.onclick=()=>{user=null;store.set('aurum.user',null);syncUser();close();toast('Signed out');};}
function syncUser(){$('#btnSign').textContent=user?user.name.split(' ')[0]:'Sign In';$('#btnStart').textContent=user?'Explore':'Get Started';}
function openRegister(){const close=modal(`<h3>Register interest</h3><p style="color:var(--muted);margin:0">Tell us which home you like. This demo stores your note on this device only.</p><form id="rf"><label for="rn">Name</label><input class="field" id="rn" required><label for="rp">Home</label><select class="field" id="rp">${PROPS.map(P=>`<option value="${P.id}">${esc(P.name)}</option>`).join('')}</select><label for="rm">Message</label><textarea class="field" id="rm" rows="3"></textarea><div style="margin-top:22px"><button class="btn btn-gold" type="submit">Save my interest</button></div></form>`,'sm');
 $('#rf').onsubmit=e=>{e.preventDefault();const l=store.get('aurum.interest',[]);l.push({n:$('#rn').value,p:$('#rp').value,m:$('#rm').value,t:Date.now()});store.set('aurum.interest',l);close();toast('Thank you — saved on this device');};}
$('#btnSearch').onclick=openSearch;$('#btnSign').onclick=()=>openSign('in');$('#btnStart').onclick=()=>user?location.hash='#/explore':openSign('start');
$('#btnFav').onclick=()=>{ex.fav=true;store.sset('aurum.explore',ex);if(route.name==='explore'){syncTool();renderList();}else location.hash='#/explore';};
$('#burger').onclick=()=>$('#links').classList.toggle('open');syncUser();updFav();
/* ───────────── detail ───────────── */
function viewDetail(P){
 const Ly=L(P),multi=Ly.multi,rooms=Ly.roomList.filter(r=>!r.void);
 const approx=!!P.img;const similar=PROPS.filter(p=>p.id!==P.id).sort((a,b)=>(b.cat===P.cat)-(a.cat===P.cat)||Math.abs(areaM2(a)-areaM2(P))-Math.abs(areaM2(b)-areaM2(P))).slice(0,3);
 main.innerHTML=`<article>
 <section class="dhero"><img id="dCover" src="assets/photos/${P.id}.jpg" alt="Stock photo representing ${esc(P.name)}"><div class="wrap"><a href="#/explore" class="eyebrow" style="margin-bottom:26px">← Back to all homes</a><div class="chip">${esc(P.cat)}</div><h1 style="margin-top:16px">${esc(P.name)}</h1><p>${esc(P.tagline)}</p>
 <div style="display:flex;gap:12px;flex-wrap:wrap"><a class="btn btn-gold" href="#/property/${P.id}/3d">Enter 3D Experience</a><button class="btn" id="dFav">${favs.has(P.id)?'Saved ✓':'Save home'}</button><button class="btn" id="dCmp">${cmp.includes(P.id)?'In comparison ✓':'Add to compare'}</button></div></div></section>
 <div class="wrap"><div class="facts"><div><b>${P.bhk}</b><span>Classification</span></div><div><b>${areaM2(P)} m²</b><span>Modelled area ≈</span></div><div><b>${P.bhk==='Studio'?'—':P.beds}</b><span>Bedrooms</span></div><div><b>${P.baths}</b><span>Bathrooms</span></div><div><b>${P.levels.length}</b><span>Floor${P.levels.length>1?'s':''}</span></div></div>
 <div class="dgrid"><div><div class="eyebrow">The Home</div><h2>About this property</h2><p>${esc(P.desc)}</p><div class="eyebrow" style="margin-top:44px">Amenities</div><div class="amen">${P.amen.map(a=>`<span class="chip">${esc(a)}</span>`).join('')}</div>
  <div class="note"><b style="color:var(--ivory)">About the data.</b> ${esc(P.note)}${Ly.outArea?' Outdoor areas (terraces, patios, porches) are not included in the area shown.':''} Areas marked ≈ are estimates, not confirmed measurements.</div></div>
 <div class="fp"><div class="fp-tabs" id="fpTabs"></div><div id="fpBody"></div></div></div>
 <div class="eyebrow" style="margin-top:80px">Rooms</div><h2 style="font-size:44px">Jump straight to a room</h2>
 <div class="rooms">${rooms.map(r=>`<button data-room="${esc(r.name)}"><b>${esc(r.name)}</b><span>${r.w.toFixed(1)} × ${r.d.toFixed(1)} m${approx?' ≈':''}${multi?' · '+Ly.levels[r.level].name:''}</span></button>`).join('')}</div>
 <div class="enter"><div><div class="eyebrow">Immersive</div><h2>Step inside ${esc(P.name)}</h2><p style="margin:16px 0 28px">Walk through doorways in first person, orbit a cutaway model, read the top-down plan or follow the guided tour. Keyboard, mouse and touch are all supported.</p><a class="btn btn-gold" href="#/property/${P.id}/3d">Enter 3D Experience</a></div><img id="dEnter" src="assets/photos/${P.id}-model.jpg" alt="3D model of ${esc(P.name)}"></div>
 <div class="sim"><div class="eyebrow">You may also like</div><div class="grid" id="simGrid">${similar.map(card).join('')}</div></div></div>
 <div style="height:90px"></div>${footer}</article>`;

 
 // floor plan tabs
 const tabs=[];if(P.img)tabs.push({k:'img',t:'Original drawing'});L(P).levels.forEach((lv,i)=>tabs.push({k:'m'+i,t:(P.img?'3D model · ':'Floor plan · ')+lv.name}));
 let cur=tabs[0].k;const body=$('#fpBody'),tb=$('#fpTabs');
 const showTab=()=>{tb.innerHTML=tabs.map(t=>`<button class="vb ${t.k===cur?'on':''}" data-k="${t.k}">${t.t}</button>`).join('');
  if(cur==='img')body.innerHTML=`<img src="${P.img}" alt="Original floor plan for ${esc(P.name)}" loading="lazy">`;
  else{body.innerHTML='<canvas id="fpc"></canvas>';{const b=Ly.bounds,r=(b.x1-b.x0)/(b.z1-b.z0);document.getElementById('fpc').style.aspectRatio=Math.max(.8,Math.min(1.7,r*1.08));}requestAnimationFrame(()=>A.drawPlan($('#fpc'),P,+cur.slice(1),{pad:18,labels:true,dims:true,approx,fs:11}));}
  $$('button',tb).forEach(b=>b.onclick=()=>{cur=b.dataset.k;showTab();});};showTab();
 $('#dFav').onclick=()=>{toggleFav(P.id);$('#dFav').textContent=favs.has(P.id)?'Saved ✓':'Save home';};
 $('#dCmp').onclick=()=>{toggleCmp(P.id);$('#dCmp').textContent=cmp.includes(P.id)?'In comparison ✓':'Add to compare';};
 $$('[data-room]',main).forEach(b=>b.onclick=()=>location.hash='#/property/'+P.id+'/3d?room='+encodeURIComponent(b.dataset.room));
 bindCards($('#simGrid'));bindFooter(main);
}
/* ───────────── 3D viewer ───────────── */
function viewViewer(P,r){
 const Ly=L(P),multi=Ly.multi,approx=!!P.img;let eng=null;const closeFns=[];
 const RT=A.ROOM_TYPES,rtOf=n=>A.roomType(n);
 const order=[];Ly.levels.forEach((lv,li)=>lv.rooms.forEach(rm=>{if(!(rm.void&&li>0))order.push({rm,li,key:rm.name+'|'+li});}));
 const roomAtL=(x,z,li)=>{let best=null;for(const rm of Ly.levels[li].rooms){if(rm.void&&li>0)continue;if(!rm.rects.some(q=>x>=q[0]&&x<=q[2]&&z>=q[1]&&z<=q[3]))continue;if(!best||(best.out&&!rm.out)||(best.out===rm.out&&rm.area<best.area))best=rm;}return best;};
 // which rooms connect through doors, openings and sliding doors
 const adj=new Map();Ly.levels.forEach((lv,li)=>lv.openings.forEach(o=>{if(o.kind==='w'||o.kind==='W')return;
  const a=o.hor?roomAtL(o.x,o.z+.5,li):roomAtL(o.x+.5,o.z,li),b=o.hor?roomAtL(o.x,o.z-.5,li):roomAtL(o.x-.5,o.z,li);
  if(!a||!b||a===b)return;[[a,b],[b,a]].forEach(([p,q])=>{const k=p.name+'|'+li;if(!adj.has(k))adj.set(k,[]);adj.get(k).push({key:q.name+'|'+li,li,rm:q,door:[o.x,o.z]});});}));
 const legend=Object.entries(RT).map(([k,v])=>`<li><i style="background:${v.color}"></i>${v.label}</li>`).join('');
 main.innerHTML=`<div class="viewer v3" id="vw"><div class="stage" id="stage"></div>
 <div class="vload" id="vload"><div><div class="eyebrow" style="justify-content:center">Entering</div><h2>${esc(P.name)}</h2><div class="bar"><i id="vbar"></i></div><small id="vmsg">Preparing</small></div></div>

 <div class="u-left">
  <div class="glass u-card"><a class="u-back" href="#/property/${P.id}" title="Back to the property page" aria-label="Back to property">← Back</a>
   <div class="u-title"><b>${esc(P.name)}</b><span>3D layout model from the floor plan</span></div>
   <button class="u-i" id="uInfo" aria-expanded="false" aria-controls="uDetails" title="Property details" aria-label="Property details">i</button>
   <div class="u-details" id="uDetails" hidden><dl><dt>Type</dt><dd>${esc(P.type)} · ${esc(P.bhk)}</dd><dt>Modelled area</dt><dd>≈ ${areaM2(P)} m²</dd><dt>Bedrooms</dt><dd>${P.bhk==='Studio'?'Studio':P.beds}</dd><dt>Bathrooms</dt><dd>${P.baths}</dd></dl><p>${P.amen.map(esc).join(' · ')}</p></div></div>
  <div class="glass u-legend" id="uLegend"><button class="u-lh" id="uLegT" aria-expanded="true">Room colours <span aria-hidden="true">▾</span></button><div class="u-lb"><ul>${legend}</ul><p>Finishes and furnishings are illustrative</p></div></div>
 </div>

 <div class="u-top" id="uTop">
  <div class="u-row1">
   <div class="glass u-seg" id="uStyle" role="group" aria-label="Style"><button data-s="real" class="on">Realistic</button><button data-s="plan">Plan colours</button></div>
   <div class="glass u-seg" id="vmodes" role="group" aria-label="View"><button data-m="walk" class="on">Walkthrough</button><button data-m="orbit">3D view</button><button data-m="top">Top-down</button></div>
   <div class="u-pn"><button class="glass u-btn" id="uPrev" title="Previous room" aria-label="Previous room">‹ Prev</button><button class="glass u-btn" id="uNext" title="Next room" aria-label="Next room">Next ›</button></div>
  </div>
  <div class="u-row2">
   <button class="glass u-btn" id="uRoomView" title="View this room from its doorway">Room view</button>
   <button class="glass u-btn dark" id="vTour" title="Play a guided tour of every room">▶ Play tour</button>
   <button class="glass u-btn" id="dPlan" title="Open the floor plan (F)">Floor plan</button>
   <button class="glass u-btn" id="oReset" title="Back to the start view">Reset view</button>
   <button class="glass u-btn" id="dHelp" title="How to move">How to move</button>
   <label class="glass u-btn u-chk" title="Show or hide furniture"><input type="checkbox" id="oFurn" checked> Furniture</label>
   <label class="glass u-btn u-chk" id="uCutW" hidden title="Cut walls down so you can see inside"><input type="checkbox" id="oCut" checked> Cutaway</label>
   ${multi?`<label class="glass u-btn u-chk" id="uLvlW" hidden>Floor <select id="oLvl"><option value="-1">All</option>${Ly.levels.map((l,i)=>`<option value="${i}">${l.name}</option>`).join('')}</select></label>`:''}
   <button class="glass u-btn u-legbtn" id="uLegBtn">Colours</button>
  </div>
 </div>

 <div class="u-right"><div class="glass u-map" id="vmap" title="Tap the map to jump"><canvas id="mapc" aria-label="Mini-map"></canvas></div>
  <div class="glass u-goto" id="uGoto"><h4>Go to</h4><div id="uGotoL"></div></div></div>

 <div class="u-dock" id="uDock" role="toolbar" aria-label="Tools">
  <button id="tNight" title="Switch between night and day"><span class="gl">☾</span><span id="tNightL">Night</span></button>
  <button id="tLights" title="Switch every light on or off"><span class="gl">✦</span>All lights</button>
  <button id="tRoomL" title="Switch the lights in this room"><span class="gl">◍</span>Room lights</button>
  <button id="tAngle" title="Next camera angle in this room"><span class="gl">◎</span>Angle</button>
  <button id="tOver" title="Back to this room’s overview"><span class="gl">⌂</span>Overview</button>
  <button id="tMeas" title="Measure a distance"><span class="gl">↔</span>Measure</button>
  <button id="dFs" title="Full screen"><span class="gl">⛶</span>Full screen</button>
  <button id="tReset" title="Reset doors, lights, curtains and day/night"><span class="gl">↺</span>Reset all</button>
  <button id="tHouse" title="See the whole house"><span class="gl">▣</span>Whole house</button>
 </div>

 <div class="u-bottom" id="uBottom">
  <button class="u-stand" id="stand" hidden>Stand up</button>
  <div class="glass u-tour" id="vtour" hidden><div class="u-tt"><button class="u-btn" id="tPrev" title="Previous stop" aria-label="Previous stop">⏮</button><button class="u-btn dark" id="tPlay" title="Pause or resume (Space)">Pause</button><button class="u-btn" id="tNext" title="Next stop" aria-label="Next stop">⏭</button>
    <div class="u-tn"><b id="tN"></b><span id="tC"></span></div><button class="u-btn" id="tRs" title="Restart the tour">Restart</button><button class="u-btn" id="tX" title="Exit the tour">Exit</button></div><div class="u-tp"><i id="tP"></i></div></div>
  <div class="glass u-cap" id="uCap" aria-live="polite"><b id="vcN"></b><span id="vcS"></span><i id="vcF"></i></div>
  <div class="u-chips" id="uChips" role="toolbar" aria-label="Rooms"></div>
 </div>
 <div class="glass u-note" id="uNote" role="note" title="The layout comes from the plan. Finishes, furniture styles and lighting are example design choices."><span aria-hidden="true">ⓘ</span><span class="nt">Illustrative interior</span></div>
 <div class="joy" id="joy"><i></i><span>Move</span></div>

 <div class="u-modal" id="help" hidden role="dialog" aria-modal="true" aria-labelledby="hTitle"><div class="glass u-mbox"><h3 id="hTitle">How to move</h3><ul class="u-help">
  <li><b>Walk</b> W A S D or arrow keys. Shift runs. Touch: use the joystick.</li>
  <li><b>Look</b> Drag the view. Q and E turn. Scroll or pinch to zoom.</li>
  <li><b>Tap to walk</b> Click or tap the floor and you walk there.</li>
  <li><b>Mini-map</b> Tap a spot on the map to jump. Your dot shows where you face.</li>
  <li><b>Click things</b> Doors, wardrobes, drawers, curtains and lights respond. Hover shows what a click does.</li>
  <li><b>Sit down</b> Click a sofa or chair. Stand up, Esc or any move key gets you up.</li>
  <li><b>Tour</b> Play tour visits every room. Space pauses. Dragging only looks around.</li>
  <li><b>Wall click</b> Click a wall to go to the room on that side of it.</li>
  <li><b>Real-life rules</b> Walls and furniture block you. Doorways are the way through. F opens the floor plan.</li></ul><button class="u-btn dark" id="hOk">Got it</button></div></div>

 <div class="u-modal u-fpm" id="fpm" hidden role="dialog" aria-modal="true" aria-labelledby="fpT"><div class="glass u-fpbox"><div class="u-fph"><b id="fpT">Floor plan</b><span id="fpHint"></span><div class="u-fpb"><button class="u-btn" id="fpStart" title="Go back to the entrance">Start</button><button class="u-btn" id="fpFull" title="See the whole house">Full house view</button><button class="u-btn dark" id="fpX">Close</button></div></div><div class="u-fplv" id="fpLv"></div><canvas id="fpmc" aria-label="Floor plan"></canvas></div></div>
 </div>`;
 const vw=$('#vw');let lvl=0,vmapT=null,curKey='',gotoSig='';
 const fail=m=>{$('#vload').innerHTML='<div class="verr"><h3 style="font-size:32px">Couldn’t start the 3D view</h3><p>'+esc(m)+'</p><a class="btn" href="#/property/'+P.id+'">Back to property</a></div>';};
 const small=()=>matchMedia('(max-width:820px)').matches||matchMedia('(pointer:coarse)').matches;
 /* ── live UI state ── */
 const dirText=(dx,dz,yaw)=>{let d=Math.atan2(dx,dz)-yaw;while(d>Math.PI)d-=2*Math.PI;while(d<-Math.PI)d+=2*Math.PI;const a=Math.abs(d)*180/Math.PI;return a<32?'ahead':a>148?'behind you':d>0?'on your left':'on your right';};
 function gotoList(rm){const li=rm.level,key=rm.name+'|'+li,p=eng.playerInfo();let c=(adj.get(key)||[]).slice();
  if(c.length<3){const have=new Set(c.map(x=>x.key));order.filter(o=>o.li===li&&o.key!==key&&!have.has(o.key)).sort((a,b)=>Math.hypot(a.rm.pos[0]-p.x,a.rm.pos[1]-p.z)-Math.hypot(b.rm.pos[0]-p.x,b.rm.pos[1]-p.z)).slice(0,3-c.length).forEach(o=>c.push({key:o.key,li,rm:o.rm,door:[o.rm.pos[0],o.rm.pos[1]]}));}
  const best=new Map();c.forEach(x=>{const dx=x.door[0]-p.x,dz=x.door[1]-p.z,d=Math.hypot(dx,dz),e=best.get(x.key);if(!e||d<e.d)best.set(x.key,{x,d,dx,dz});});
  return [...best.values()].sort((a,b)=>a.d-b.d).slice(0,3).map(o=>({rm:o.x.rm,li:o.x.li,txt:Math.max(1,Math.round(o.d))+' m · '+dirText(o.dx,o.dz,p.yaw)}));}
 function refresh(){
  if(!eng)return;const walk=eng.mode==='walk';if(!eng.tw)eng.targetRoom=null;
  const rm=(eng.tw&&eng.targetRoom)||eng.curRoom,li=rm?rm.level:Ly.levelOf(eng.walk.y);
  // caption: always the room being entered or occupied
  const k=rm?rm.name+'|'+rm.level:'';
  if(k!==curKey){curKey=k;$('#vcN').textContent=rm?rm.name:P.name;$('#vcS').textContent=rm?rm.w.toFixed(1)+' × '+rm.d.toFixed(1)+' m · '+Math.round(rm.area*10.764)+' sq ft':'';$('#vcF').textContent=rm?(approx?'from plan (estimate)':'from plan'):'';
   $$('#uChips button').forEach(b=>{const on=b.dataset.k===k;b.classList.toggle('on',on);b.setAttribute('aria-current',on?'true':'false');if(on&&!small()){b.scrollIntoView({inline:'center',block:'nearest'});}});}
  $$('#uChips button').forEach(b=>b.classList.toggle('vis',eng.visited.has(b.dataset.k)));
  // go to (updates with heading)
  if(rm&&!eng.tour){const gl=gotoList(rm),sig=k+gl.map(g=>g.rm.name+g.txt).join('|');if(sig!==gotoSig){gotoSig=sig;$('#uGotoL').innerHTML=gl.map((g,i)=>`<button data-i="${i}"><span>${esc(g.rm.name)}</span><small>${g.txt}</small></button>`).join('')||'<small>No connected rooms</small>';$$('#uGotoL button').forEach((b,i)=>b.onclick=()=>eng.goToRoom(gl[i].rm.name,gl[i].li));}}
  // states and visibility
  $('#uGoto').hidden=!!eng.tour||!walk;
  ['tRoomL','tAngle','tOver','uRoomView'].forEach(id=>{$('#'+id).hidden=!walk;});
  $$('#vmodes button').forEach(b=>{const on=b.dataset.m===eng.mode||(eng.mode==='trans'&&b.classList.contains('on'));b.classList.toggle('on',on);});
  $$('#uStyle button').forEach(b=>b.classList.toggle('on',b.dataset.s===eng.style));
  $('#uCutW').hidden=eng.mode!=='orbit';const lw=$('#uLvlW');if(lw)lw.hidden=walk;
  const anyOn=eng.lampList.some(l=>l.on);$('#tLights').classList.toggle('on',anyOn);
  const rl=rm?eng.lampList.filter(l=>l.room===rm):[];$('#tRoomL').classList.toggle('on',rl.some(l=>l.on));$('#tRoomL').disabled=!rl.length;
  $('#tNight').classList.toggle('on',eng.night);$('#tNightL').textContent=eng.night?'Day':'Night';
  $('#tMeas').classList.toggle('on',eng.measuring);
  $('#vTour').hidden=!!eng.tour;
  $('#uCap').classList.toggle('hide',!!eng.tour||!walk);
  const fp=$('#fpm');if(!fp.hidden)$('#fpHint').textContent='Tap a room to go there · visited '+eng.visited.size+' of '+order.length;
 }
 const cb={
  onProgress:(v,l)=>{$('#vbar').style.width=(v*100)+'%';$('#vmsg').textContent=l;},
  onToast:toast,
  onRoom:()=>refresh(),
  onMode:()=>refresh(),
  onLevel:i=>{const s=$('#oLvl');if(s)s.value=i;},
  onVisited:()=>{refresh();if(!$('#fpm').hidden)fpDraw();},
  onTour:t=>{const bar=$('#vtour');bar.hidden=!t.active;if(!t.active){refresh();return;}
   $('#tN').textContent=t.name||'';$('#tC').textContent=t.done?'Tour complete':(t.state==='start'?'Starting at the entrance':(Math.max(1,t.i+1))+' of '+t.n);$('#tPlay').textContent=t.paused?'Resume':'Pause';
   $('#tP').style.width=(t.done?100:((Math.max(0,t.i)+(t.progress||0))/t.n*100))+'%';refresh();},
  onSeat:t=>{$('#stand').hidden=!t;if(t)toast('Seated — drag to look around');},
  onMeasure:t=>{if(t)toast('Measured '+t);},
  onReset:()=>{refresh();toast('Everything reset');},
  onMap:()=>{drawMap();refresh();}};
 function drawMap(){if(!eng)return;const pi=eng.playerInfo(),cv=$('#mapc');lvl=pi.li;
  vmapT=A.drawPlan(cv,P,lvl,{pad:6,line:'#1d2733',furn:false,typeFill:true,hl:eng.curRoom&&eng.curRoom.name,hlStroke:'#e5283c',visited:eng.visited,player:{x:pi.x,z:pi.z,yaw:pi.yaw},stairs:false,outdoor:true});}
 (async()=>{
  try{eng=new A.Engine($('#stage'),P,cb);window.__eng=eng;await eng.init();}catch(err){console.error(err);fail(err.message||String(err));return;}
  $('#vload').classList.add('done');setTimeout(()=>{const v=$('#vload');if(v)v.style.display='none';},700);
  $('#uChips').innerHTML=order.map(o=>`<button class="u-chip" data-k="${esc(o.key)}" data-n="${esc(o.rm.name)}" data-l="${o.li}" title="Go to ${esc(o.rm.name)}"><i style="background:${rtOf(o.rm.name,o.rm.out).color}"></i>${esc(o.rm.name)}</button>`).join('');
  $$('#uChips button').forEach(b=>b.onclick=()=>eng.goToRoom(b.dataset.n,+b.dataset.l));
  const fitChips=()=>{const c=$('#uChips'),root=c.closest('.v3')||document.body;let s=.75;root.style.setProperty('--cs',s);const rows=()=>{const t=new Set([...c.children].map(b=>b.offsetTop));return t.size;};const max=innerWidth<700?3:2;while(rows()>max&&s>.42){s=Math.round((s-.04)*100)/100;root.style.setProperty('--cs',s);}};fitChips();addEventListener('resize',fitChips);closeFns.push(()=>removeEventListener('resize',fitChips));
  refresh();drawMap();
  if(r.q&&r.q.room)eng.goToRoom(r.q.room);
  if(!store.get('aurum.help',false)){$('#help').hidden=false;store.set('aurum.help',true);$('#hOk').focus();}
 })();
 /* ── controls ── */
 if(small()){$('#uLegend').classList.add('collapsed');}else if(matchMedia('(max-height:620px)').matches){$('#uLegend').classList.add('collapsed');}
 const legT=()=>{const l=$('#uLegend'),c=l.classList.toggle('collapsed');$('#uLegT').setAttribute('aria-expanded',String(!c));l.classList.toggle('open',!c);vw.classList.toggle('legopen',!c&&small());};
 $('#uLegT').onclick=legT;$('#uLegBtn').onclick=legT;
 $('#uInfo').onclick=()=>{const d=$('#uDetails');d.hidden=!d.hidden;$('#uInfo').setAttribute('aria-expanded',String(!d.hidden));};
 $$('#vmodes button').forEach(b=>b.onclick=()=>eng&&eng.setMode(b.dataset.m));
 $$('#uStyle button').forEach(b=>b.onclick=()=>{if(eng){eng.setStyle(b.dataset.s);refresh();}});
 const stepRoom=d=>{if(!eng)return;const cur=eng.curRoom?eng.curRoom.name+'|'+eng.curRoom.level:'';let i=order.findIndex(o=>o.key===cur);if(i<0)i=d>0?-1:0;const n=order[(i+d+order.length)%order.length];if(n)eng.goToRoom(n.rm.name,n.li);};
 $('#uNext').onclick=()=>stepRoom(1);$('#uPrev').onclick=()=>stepRoom(-1);
 $('#uRoomView').onclick=()=>eng&&eng.overview();
 $('#vTour').onclick=()=>{if(!eng)return;eng.startTour();};
 $('#tPlay').onclick=()=>eng.toggleTour();$('#tPrev').onclick=()=>eng.tourGo(eng.tour.i-1);$('#tNext').onclick=()=>eng.tourGo(eng.tour.i+1);$('#tRs').onclick=()=>{eng.stopTour();eng.startTour();};$('#tX').onclick=()=>eng.stopTour();
 $('#oReset').onclick=()=>eng&&eng.resetCamera();
 const openHelp=()=>{$('#help').hidden=false;$('#hOk').focus();};$('#dHelp').onclick=openHelp;$('#hOk').onclick=()=>{$('#help').hidden=true;};
 $('#oFurn').onchange=e=>eng&&eng.setFurn(e.target.checked);$('#oCut').onchange=e=>eng&&eng.setCut(e.target.checked);const ol=$('#oLvl');if(ol)ol.onchange=e=>eng&&eng.setLevel(+e.target.value);
 $('#tNight').onclick=()=>{eng.setNight(!eng.night);refresh();};
 $('#tLights').onclick=()=>{const any=eng.lampList.some(l=>l.on);eng.setLights(!any);toast(any?'All lights off':'All lights on');refresh();};
 $('#tRoomL').onclick=()=>{const v=eng.toggleRoomLights();toast(v===undefined?'No light in this space':'Room lights '+(v?'on':'off'));refresh();};
 $('#tAngle').onclick=()=>eng.cycleAngle();
 $('#tOver').onclick=()=>eng.overview();
 $('#tMeas').onclick=()=>{eng.setMeasure(!eng.measuring);if(eng.measuring)toast('Click two points on the floor or a wall');refresh();};
 $('#dFs').onclick=()=>{if(document.fullscreenElement)document.exitFullscreen();else if(vw.requestFullscreen)vw.requestFullscreen().catch(()=>toast('Full screen is blocked here'));else toast('Full screen is not available');};
 $('#tReset').onclick=()=>eng.resetAll();
 $('#tHouse').onclick=()=>eng.wholeHouse();
 $('#stand').onclick=()=>eng.standUp();
 // minimap
 $('#vmap').onclick=e=>{if(!eng||!vmapT)return;const cv=$('#mapc'),b=cv.getBoundingClientRect(),[x,z]=vmapT.toM(e.clientX-b.left,e.clientY-b.top);
  const rm=eng.roomAtPoint(x,z,lvl);if(eng.mode==='walk'&&!eng.tour){if(Ly.levelOf(eng.walk.y)===lvl&&Ly.free(x,z,lvl))eng.walkTo(x,z);else if(rm)eng.goToRoom(rm.name,lvl);}else if(rm)eng.goToRoom(rm.name,lvl);};
 // floor-plan modal
 let fpl=0,fpT=null,fpHover=null;
 function fpDraw(){const cv=$('#fpmc');if(!eng)return;const pi=eng.playerInfo();
  fpT=A.drawPlan(cv,P,fpl,{pad:34,labels:true,fit:true,dims:true,approx,fs:15,typeFill:true,line:'#1d2733',text:'#1d2733',dimColor:'#3b4a5a',furn:true,furnLine:'rgba(29,39,51,.28)',player:pi.li===fpl?pi:null,visited:eng.visited,hl:eng.curRoom&&eng.curRoom.level===fpl?eng.curRoom.name:null,hlStroke:'#e5283c',hover:fpHover,bg:'#fbfcfd'});
  $('#fpHint').textContent='Tap a room to go there · visited '+eng.visited.size+' of '+order.length;
  $('#fpLv').innerHTML=multi?Ly.levels.map((l,i)=>`<button class="u-btn ${i===fpl?'dark':''}" data-i="${i}">${l.name}</button>`).join(''):'';$$('#fpLv button').forEach(b=>b.onclick=()=>{fpl=+b.dataset.i;fpDraw();});}
 const openPlan=()=>{if(!eng)return;$('#fpm').hidden=false;fpl=eng.playerInfo().li;requestAnimationFrame(fpDraw);$('#fpX').focus();};
 const closePlan=()=>{$('#fpm').hidden=true;};
 $('#dPlan').onclick=openPlan;$('#fpX').onclick=closePlan;
 $('#fpStart').onclick=()=>{closePlan();eng.resetCamera();};$('#fpFull').onclick=()=>{closePlan();eng.wholeHouse();};
 const fpAt=e=>{const b=e.currentTarget.getBoundingClientRect(),[x,z]=fpT.toM(e.clientX-b.left,e.clientY-b.top);return eng.roomAtPoint(x,z,fpl);};
 $('#fpmc').onclick=e=>{if(!fpT||!eng)return;const rm=fpAt(e);if(rm){closePlan();eng.goToRoom(rm.name,fpl);}};
 $('#fpmc').onmousemove=e=>{if(!fpT||!eng)return;const rm=fpAt(e),n=rm?rm.name:null;e.currentTarget.style.cursor=rm?'pointer':'default';if(n!==fpHover){fpHover=n;fpDraw();}};
 $('#fpm').onclick=e=>{if(e.target.id==='fpm')closePlan();};$('#help').onclick=e=>{if(e.target.id==='help')$('#help').hidden=true;};
 const onRs=()=>{if(!$('#fpm').hidden)fpDraw();};addEventListener('resize',onRs);closeFns.push(()=>removeEventListener('resize',onRs));
 // joystick
 const joy=$('#joy'),knob=$('i',joy);let jp=null;
 const jm=e=>{const b=joy.getBoundingClientRect(),cx=b.left+b.width/2,cy=b.top+b.height/2;let dx=(e.clientX-cx)/(b.width/2),dy=(e.clientY-cy)/(b.height/2);const m=Math.hypot(dx,dy);if(m>1){dx/=m;dy/=m;}
  knob.style.transform=`translate(${dx*30}px,${dy*30}px)`;if(eng){eng.joy=[dx,dy];if(eng.tour)eng.stopTour();eng.path=null;}};
 joy.onpointerdown=e=>{jp=e.pointerId;joy.setPointerCapture(jp);jm(e);};joy.onpointermove=e=>{if(e.pointerId===jp)jm(e);};
 const jend=e=>{if(e.pointerId!==jp)return;jp=null;knob.style.transform='';if(eng)eng.joy=[0,0];};joy.onpointerup=jend;joy.onpointercancel=jend;
 // keyboard: Esc closes panels, stands up and exits the tour; F toggles the floor plan; Space is handled by the engine
 const kd=e=>{if(/INPUT|TEXTAREA|SELECT/.test((e.target||{}).tagName))return;const k=e.key.toLowerCase();
  if(k==='escape'){if(!$('#fpm').hidden)closePlan();else if(!$('#help').hidden)$('#help').hidden=true;else if(eng&&eng.tour)eng.stopTour();else if(eng&&eng.measuring){eng.setMeasure(false);refresh();}}
  else if(k==='f'&&!e.ctrlKey&&!e.metaKey){if($('#fpm').hidden)openPlan();else closePlan();}
  else if(eng&&eng.tour&&'wasd'.includes(k)&&k.length===1)eng.stopTour();};
 addEventListener('keydown',kd);closeFns.push(()=>removeEventListener('keydown',kd));
 closeFns.push(()=>{if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});});
 onLeave(()=>{closeFns.forEach(f=>f());if(eng&&!eng.disposed){try{eng.dispose();}catch(e){}}window.__eng=null;});
}
/* start */
go();
A.app={go,filtered,ex:()=>ex};
})();
