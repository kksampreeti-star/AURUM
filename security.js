/* AURUM security regression tests.   Run:  node tests/security.js
   Starts its own throw-away servers (temp data dirs, random ports): one in DEFAULT mode (AURUM_ENV unset → production),
   one behind TRUST_PROXY, one in explicit development mode. Nothing here weakens a control to make a test pass: every check
   asserts that something is REFUSED (or, for the positive controls, that legitimate content is still served). */
const {startMailbox}=require('./mailbox');
const http=require('http'),fs=require('fs'),os=require('os'),path=require('path'),{spawn}=require('child_process'),{DatabaseSync}=require('node:sqlite');
const ROOT=path.resolve(__dirname,'..'),{resolveInside}=require(path.join(ROOT,'lib','safe-path'));
let pass=0,fail=0;const failures=[];const group=n=>console.log('\n— '+n);
const ck=(name,cond,info)=>{if(cond)pass++;else{fail++;failures.push(name);console.log('  FAIL  '+name+(info!==undefined?'  '+JSON.stringify(info).slice(0,200):''));}};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
const mp4=Buffer.from([0,0,0,0x18,0x66,0x74,0x79,0x70,0x6d,0x70,0x34,0x32,1,2,3,4]);
/* ── server harness ── */
let MB=null;
async function start(extraEnv,label){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aurum-sec-'));const port=5300+Math.floor(Math.random()*600);const env=Object.assign({},process.env);delete env.AURUM_ENV;delete env.TRUST_PROXY;delete env.STRIPE_SECRET_KEY;delete env.GOOGLE_CLIENT_ID;
 Object.assign(env,{PORT:String(port),DATA_DIR:path.join(dir,'data'),ADMIN_EMAIL:'admin@example.test',ADMIN_PASSWORD:'AdminPass1',RESEND_API_KEY:MB.key,RESEND_API_URL:MB.url,MAIL_FROM:'AURUM <no-reply@aurum.test>',BASE_URL:'http://127.0.0.1:'+port},extraEnv||{});
 const p=spawn(process.execPath,['server.js'],{cwd:ROOT,env});let log='';p.stdout.on('data',d=>log+=d);p.stderr.on('data',d=>log+=d);
 for(let i=0;i<60&&!/AURUM server/.test(log);i++)await sleep(100);if(!/AURUM server/.test(log))throw new Error(label+' server failed to start:\n'+log);
 return {port,dir,db:path.join(dir,'data','aurum.db'),proc:p,get log(){return log;},stop(){try{p.kill();}catch(e){}}};}
/* raw request: the path is sent EXACTLY as written (no client-side normalisation) */
const raw=(S,method,p,hdr,body)=>new Promise(res=>{const rq=http.request({host:'127.0.0.1',port:S.port,method,path:p,headers:hdr||{},agent:false},r=>{const ch=[];r.on('data',c=>ch.push(c));r.on('end',()=>res({s:r.statusCode,h:r.headers,b:Buffer.concat(ch)}));});rq.on('error',e=>res({s:0,h:{},b:Buffer.from(String(e.message))}));if(body)rq.write(body);rq.end();});
class Cl{constructor(S){this.S=S;this.c='';}async r(m,p,b){const h={'Content-Type':'application/json',cookie:this.c};const o=await raw(this.S,m,p,h,b===undefined?null:JSON.stringify(b));const sc=o.h['set-cookie'];if(sc)this.c=sc[0].split(';')[0];let j=null;try{j=JSON.parse(o.b.toString());}catch(e){}return {s:o.s,j,h:o.h};}
 async up(pid,kind,name,buf,room){const o=await raw(this.S,'POST','/api/owner/properties/'+pid+'/media?kind='+kind+(room?'&room='+room:''),{cookie:this.c,'X-Filename':encodeURIComponent(name),'Content-Length':buf.length},buf);return {s:o.s,j:JSON.parse(o.b.toString())};}
 async get(p){return (await raw(this.S,'GET',p,{cookie:this.c})).s;}}
const LEAK=/AURUM server —|SQLite format|zero-dependency Node|root:.*:0:0|\[fonts\]|for 16-bit app support|CREATE TABLE/;
const isRefused=o=>o.s===404||o.s===400||o.s===403;
const noLeak=o=>!LEAK.test(o.b.toString('latin1'));
(async()=>{
MB=await startMailbox();const verifyBuyer=async(S,email)=>raw(S,'POST','/api/auth/verify',{'Content-Type':'application/json'},Buffer.from(JSON.stringify({token:MB.tokenFor(email)})));
/* ════ 1. path resolver unit tests (incl. symlink / junction escape) ════ */
group('resolveInside() — unit tests');
{const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'aurum-sp-')),base=path.join(tmp,'base'),outside=path.join(tmp,'outside');fs.mkdirSync(base);fs.mkdirSync(outside);fs.writeFileSync(path.join(base,'ok.txt'),'ok');fs.writeFileSync(path.join(outside,'secret.txt'),'SECRET');fs.mkdirSync(path.join(base,'sub'));fs.writeFileSync(path.join(base,'sub','a.txt'),'a');
 ck('plain file resolves',resolveInside(base,'ok.txt')===fs.realpathSync(path.join(base,'ok.txt')));ck('nested file resolves',!!resolveInside(base,'sub/a.txt'));ck('leading slash is still relative to base',!!resolveInside(base,'/ok.txt'));
 for(const bad of ['../outside/secret.txt','sub/../../outside/secret.txt','%2e%2e/outside/secret.txt','..%2foutside%2fsecret.txt','%252e%252e/outside/secret.txt','sub\\..\\..\\outside\\secret.txt','/etc/passwd','C:/Windows/win.ini','C:\\Windows\\win.ini','ok.txt\0.png','./ok.txt','sub//a.txt','sub/','','.hidden',path.join(outside,'secret.txt'),outside.replace(/\\/g,'/')+'/secret.txt'])ck('refuses '+JSON.stringify(bad),resolveInside(base,bad)===null);
 ck('refuses a directory',resolveInside(base,'sub')===null);ck('extension allow-list enforced',resolveInside(base,'ok.txt',{exts:['.png']})===null&&!!resolveInside(base,'ok.txt',{exts:['.txt']}));
 let linked=false;try{fs.symlinkSync(outside,path.join(base,'linkdir'),process.platform==='win32'?'junction':'dir');linked=true;}catch(e){}
 if(linked){ck('directory symlink/junction escaping the base is refused',resolveInside(base,'linkdir/secret.txt')===null);}else console.log('  (skipped: could not create a directory symlink/junction on this system)');
 let flinked=false;try{fs.symlinkSync(path.join(outside,'secret.txt'),path.join(base,'filelink.txt'),'file');flinked=true;}catch(e){}
 if(flinked){ck('file symlink escaping the base is refused',resolveInside(base,'filelink.txt')===null);}else console.log('  (skipped: file symlinks need elevated rights on this system)');
 fs.rmSync(tmp,{recursive:true,force:true});}
/* ════ 2. default (production) server ════ */
const P=await start({},'default');const hint=v=>v;
try{
group('static files — traversal & forbidden paths (DEFAULT environment = production)');
const traversal={
 basic:['/../server.js','/js/../server.js','/../../../../etc/passwd','/js/../../server.js','/assets/../server.js','/assets/../../server.js','/css/../data/aurum.db','/../data/aurum.db'],
 encoded:['/js/%2e%2e/server.js','/js/%2E%2E/server.js','/js%2f..%2fserver.js','/js%2F..%2Fdata%2Faurum.db','/%2e%2e/server.js','/assets/%2e%2e/%2e%2e/server.js','/assets%2f..%2fserver.js','/js/..%2fserver.js','/js/%2e%2e%2fdata%2faurum.db'],
 double:['/js/%252e%252e/server.js','/js%252f..%252fserver.js','/assets/%252e%252e%252fserver.js','/%252e%252e%252fserver.js','/js%252f%252e%252e%252fdata%252faurum.db','/assets/%25252e%25252e/server.js'],
 backslash:['/js\\..\\server.js','/js/%5c..%5cserver.js','/assets/..%5cserver.js','/assets/%5c..%5c..%5cserver.js'],
 absolute:['//etc/passwd','/etc/passwd','/C:/Windows/win.ini','/C%3A/Windows/win.ini','/%2fetc%2fpasswd','/assets//etc/passwd','/assets/C:/Windows/win.ini','/assets/%2fetc%2fpasswd','/assets/%2FC%3A%2FWindows%2Fwin.ini',('/'+P.dir.replace(/\\/g,'/')+'/data/aurum.db'),'/assets/'+encodeURIComponent(P.db)],
 nul:['/index.html%00.png','/assets/x.png%00../../server.js','/js/app.js%00.html'],
 dotfiles:['/.gitignore','/.git/config','/assets/.hidden','/js/.env','/.env']};
for(const [k,list] of Object.entries(traversal))for(const p of list){const o=await raw(P,'GET',p);ck(k+' traversal refused: '+p,isRefused(o)&&noLeak(o),{s:o.s});}
const forbidden=['/server.js','/data/aurum.db','/data/aurum.db-wal','/lib/safe-path.js','/tests/e2e.js','/tests/security.js','/docs/audit-report.html','/README.md','/package.json','/js/engine.bak.js','/js/engine-head.tmp','/js/arch.js','/preview.html','/serve.js','/dist/index.html','/vercel.json','/.vercelignore','/js/','/assets/','/js','/css/','/vendor/','/assets/photos/'];
for(const p of forbidden){const o=await raw(P,'GET',p);ck('not served: '+p,isRefused(o)&&noLeak(o),{s:o.s});}
for(const m of ['POST','PUT','DELETE']){const o=await raw(P,m,'/index.html',{},Buffer.from('x'));ck(m+' to a static file refused',o.s===404);}
group('positive controls — legitimate content is still served');
for(const p of ['/','/index.html','/js/app.js','/js/market.js','/js/portal.js','/js/engine.js','/css/style.css','/vendor/three.min.js','/assets/plan-1.webp','/assets/photos/atelier-studio.jpg']){const o=await raw(P,'GET',p);ck('200 '+p,o.s===200&&o.b.length>100,{s:o.s});}
{const o=await raw(P,'GET','/assets/photos/atelier-studio.jpg');ck('image content-type',/image\/jpeg/.test(o.h['content-type']||''));}
{const o=await raw(P,'HEAD','/index.html');ck('HEAD works and has no body',o.s===200&&o.b.length===0);}
/* ── development endpoints in production ── */
group('development-only features are absent in production (AURUM_ENV unset)');
{const before=fs.existsSync(path.join(ROOT,'assets','photos','evil-probe.jpg'));
 const o=await raw(P,'POST','/__save/evil-probe.jpg',{'Content-Type':'text/plain'},Buffer.from('data:image/jpeg;base64,/9j/4AAQ'));ck('/__save → 404',o.s===404);ck('/__save wrote no file',!fs.existsSync(path.join(ROOT,'assets','photos','evil-probe.jpg'))&&!before);
 for(const m of ['GET','PUT'])ck(m+' /__save/x → 404',(await raw(P,m,'/__save/x.jpg')).s===404);
 const A=new Cl(P);let r=await A.r('GET','/api/auth/config');ck('config reports production',r.j&&r.j.dev===false&&r.j.payments==='none',r.j);
 await A.r('POST','/api/auth/register',{role:'buyer',name:'Victim User',email:'victim@example.test',password:'Secret123'});
 const atk=new Cl(P);r=await atk.r('POST','/api/auth/forgot',{role:'buyer',email:'victim@example.test'});ck('forgot-password returns NO reset link',r.s===200&&!('devLink' in r.j)&&!/reset\//.test(JSON.stringify(r.j)),r.j);
 await sleep(200);ck('reset token / email never in production logs',!/#\/reset\/|[0-9a-f]{48}|victim@example\.test/.test(P.log),P.log.slice(-300));
 ck('production log states the reset was not delivered',/no mail transport/.test(P.log));
 const adm=new Cl(P);await adm.r('POST','/api/auth/login',{role:'admin',email:'admin@example.test',password:'AdminPass1'});const pl=(await adm.r('GET','/api/admin/plans')).j.plans;await adm.r('PUT','/api/admin/plans/'+pl[0].id,{price:'1',currency:'usd'});
 const buyer=new Cl(P);await buyer.r('POST','/api/auth/register',{role:'buyer',name:'Test Buyer',email:'tb@example.test',password:'Secret123'});await verifyBuyer(P,'tb@example.test');r=await buyer.r('POST','/api/subscription/checkout',{plan_id:pl[0].id});ck('sandbox gateway: checkout refused in production',r.s===503,r.j);
 r=await buyer.r('POST','/api/subscription/sandbox/pay',{checkout_id:'cs_sandbox_x',card_number:'4242424242424242',exp:'12/40',cvc:'123'});ck('sandbox pay endpoint refused in production',r.s===403||r.s===400,r.s);
 r=await buyer.r('GET','/api/subscription');ck('no Premium obtainable via test card in production',r.j.subscription.status==='none'&&r.j.provider==='none',r.j&&r.j.subscription);}
/* ── unauthorised media access (authorisation, not just path checks) ── */
group('unauthorised file access — /media/:id');
{const seller=new Cl(P),other=new Cl(P),admin=new Cl(P),buyer=new Cl(P),buyer2=new Cl(P),anon=new Cl(P);
 await seller.r('POST','/api/auth/register',{role:'owner',name:'Sally Seller',email:'sally@example.test',password:'Secret123'});await other.r('POST','/api/auth/register',{role:'owner',name:'Other Seller',email:'other@example.test',password:'Secret123'});await admin.r('POST','/api/auth/login',{role:'admin',email:'admin@example.test',password:'AdminPass1'});
 let r=await seller.r('POST','/api/owner/properties',{name:'Probe Flat',type:'Apartment',location:'X',area:50,description:'A probe property used for the security tests only.'});const A=r.j.property;
 const cover=(await seller.up(A.id,'photo','cover.png',png)).j.media.id,second=(await seller.up(A.id,'photo','second.png',png)).j.media.id,plan=(await seller.up(A.id,'plan','plan.png',png)).j.media.id;
 const rid=(await seller.r('POST','/api/owner/properties/'+A.id+'/rooms',{name:'Bedroom',spec:{kind:'Bedroom',width:4,depth:3,height:2.7,doors:[{wall:'s',pos:1,width:.9}],windows:[]}})).j.room.id;
 const scanP=(await seller.up(A.id,'scanphoto','private-scan.png',png,rid)).j.media.id,scanV=(await seller.up(A.id,'scanvideo','private-walk.mp4',mp4,rid)).j.media.id,scan360=(await seller.up(A.id,'scan360','pano.png',png,rid)).j.media.id;
 // a second property that is never published
 const D=(await seller.r('POST','/api/owner/properties',{name:'Draft Home',type:'House',location:'Y',area:80,description:'A draft that is never published, for the tests.'})).j.property;const draftPhoto=(await seller.up(D.id,'photo','draft.png',png)).j.media.id;
 await admin.r('PUT','/api/admin/settings',{listing_approval:'auto'});   /* these media checks need a live listing; approval workflow itself is covered by tests/approval.js */
 ck('publish probe property',(await seller.r('POST','/api/owner/properties/'+A.id+'/publish')).j.property.status==='published');
 await buyer.r('POST','/api/auth/register',{role:'buyer',name:'Bea Buyer',email:'bea@example.test',password:'Secret123'});await buyer2.r('POST','/api/auth/register',{role:'buyer',name:'Cal Buyer',email:'cal@example.test',password:'Secret123'});await verifyBuyer(P,'bea@example.test');await verifyBuyer(P,'cal@example.test');
 ck('anonymous: published cover photo (preview) 200',await anon.get('/media/'+cover)===200);
 ck('anonymous: non-cover photo 404',await anon.get('/media/'+second)===404);ck('anonymous: floor plan 404',await anon.get('/media/'+plan)===404);
 ck('anonymous: DRAFT property photo 404',await anon.get('/media/'+draftPhoto)===404);ck('buyer: DRAFT property photo 404',await buyer.get('/media/'+draftPhoto)===404);
 for(const [n,id] of [['scan photo',scanP],['scan video',scanV],['360 image',scan360]]){ck('anonymous: private '+n+' 404',await anon.get('/media/'+id)===404);}
 ck('buyer who never opened the listing: full photo 404',await buyer.get('/media/'+second)===404);
 ck('open the listing with the free view',(await buyer.r('GET','/api/market/properties/'+A.id)).s===200);
 ck('buyer with access: non-cover photo 200',await buyer.get('/media/'+second)===200);ck('buyer with access: floor plan 200',await buyer.get('/media/'+plan)===200);
 for(const [n,id] of [['scan photo',scanP],['scan video',scanV],['360 image',scan360]])ck('buyer with access: seller-PRIVATE '+n+' still 404',await buyer.get('/media/'+id)===404);
 ck("another buyer still can't see it",await buyer2.get('/media/'+second)===404);
 ck('owner: own scan photo 200',await seller.get('/media/'+scanP)===200);ck("other seller: first seller's media 404",await other.get('/media/'+second)===404&&await other.get('/media/'+scanP)===404&&await other.get('/media/'+draftPhoto)===404);
 ck('admin: can read any media',await admin.get('/media/'+scanP)===200&&await admin.get('/media/'+draftPhoto)===200);
 ck('unknown / malformed media ids 404',(await raw(P,'GET','/media/999999')).s===404&&(await raw(P,'GET','/media/abc')).s===404&&(await raw(P,'GET','/media/1%2f..%2f..%2fserver.js')).s===404&&(await raw(P,'GET','/media/../server.js')).s===404);
 // defence in depth: even a poisoned database row cannot make the media route leave the uploads directory
 const dbh=new DatabaseSync(P.db);const victimFile=(dbh.prepare('SELECT file FROM property_media WHERE id=?').get(cover)).file;
 for(const evil of ['../../server.js','..\\..\\server.js','/etc/passwd','C:/Windows/win.ini','%2e%2e/server.js']){dbh.prepare('UPDATE property_media SET file=? WHERE id=?').run(evil,cover);const o=await raw(P,'GET','/media/'+cover);ck('poisoned DB path '+JSON.stringify(evil)+' → 404, no leak',o.s===404&&noLeak(o),{s:o.s});}
 dbh.prepare('UPDATE property_media SET file=? WHERE id=?').run(victimFile,cover);ck('restored row serves normally',await anon.get('/media/'+cover)===200);dbh.close();
 // upload path handling: hostile client file names never influence the stored path
 const o=await raw(P,'POST','/api/owner/properties/'+A.id+'/media?kind=photo',{cookie:seller.c,'X-Filename':encodeURIComponent('../../../evil.png'),'Content-Length':png.length},png);
 ck('upload with traversal file name stores under a random name',o.s===201&&/^\/media\/\d+$/.test(JSON.parse(o.b.toString()).media.url));
 const stored=fs.readdirSync(path.join(P.dir,'data','uploads'));ck('uploads directory only contains random hex names',stored.every(f=>/^[0-9a-f]{24}\.[a-z0-9]+$/.test(f)),stored.slice(0,3));
 ck('nothing written outside the uploads directory',!fs.existsSync(path.join(ROOT,'evil.png'))&&!fs.existsSync(path.join(P.dir,'evil.png')));}
/* ── headers ── */
group('security headers (production, plain HTTP)');
{const samples={'/':null,'/js/app.js':null,'/css/style.css':null,'/api/auth/config':null,'/media/1':null,'/does-not-exist':null,'/../server.js':null};
 for(const p of Object.keys(samples)){const o=await raw(P,'GET',p);const h=o.h;const csp=String(h['content-security-policy']||'');
  ck(p+' · CSP present, default-src self',/default-src 'self'/.test(csp));ck(p+' · CSP script-src has no unsafe-inline / unsafe-eval / wildcard',/script-src 'self'(;|$)/.test(csp)&&!/script-src[^;]*(unsafe-|\*)/.test(csp));
  ck(p+' · CSP frame-ancestors none, object-src none, base-uri none',/frame-ancestors 'none'/.test(csp)&&/object-src 'none'/.test(csp)&&/base-uri 'none'/.test(csp));
  ck(p+' · X-Frame-Options DENY',h['x-frame-options']==='DENY');ck(p+' · X-Content-Type-Options nosniff',h['x-content-type-options']==='nosniff');ck(p+' · Referrer-Policy set',/strict-origin|no-referrer|same-origin/.test(h['referrer-policy']||''));
  ck(p+' · Permissions-Policy denies mic/geolocation/payment',/microphone=\(\)/.test(h['permissions-policy']||'')&&/geolocation=\(\)/.test(h['permissions-policy']||'')&&/payment=\(\)/.test(h['permissions-policy']||''));
  ck(p+' · COOP + CORP set',!!h['cross-origin-opener-policy']&&h['cross-origin-resource-policy']==='same-origin');ck(p+' · no HSTS over plain HTTP',!h['strict-transport-security']);}
 const o=await raw(P,'GET','/',{'X-Forwarded-Proto':'https'});ck('forged X-Forwarded-Proto is NOT trusted (no HSTS)',!o.h['strict-transport-security']&&!/upgrade-insecure/.test(o.h['content-security-policy']));
 const reg=await raw(P,'POST','/api/auth/register',{'Content-Type':'application/json','X-Forwarded-Proto':'https'},Buffer.from(JSON.stringify({role:'buyer',name:'Cookie Test',email:'ck@example.test',password:'Secret123'})));
 const ckk=String((reg.h['set-cookie']||[])[0]||'');ck('session cookie is HttpOnly + SameSite and (untrusted proxy header) not Secure',/HttpOnly/.test(ckk)&&/SameSite=Lax/.test(ckk)&&!/Secure/.test(ckk));
 const index=(await raw(P,'GET','/')).b.toString();ck('index.html has no inline <script> (CSP-compatible)',!/<script(?![^>]*\bsrc=)[^>]*>/i.test(index)&&!/\son[a-z]+\s*=/i.test(index));}
}finally{P.stop();}
/* ════ 3. behind a TLS-terminating proxy ════ */
const T=await start({TRUST_PROXY:'1'},'proxy');
try{group('HSTS / Secure cookie behind a trusted TLS proxy (TRUST_PROXY=1)');
 const o=await raw(T,'GET','/',{'X-Forwarded-Proto':'https'});ck('HSTS sent when the proxy says https',/max-age=\d{7,}/.test(o.h['strict-transport-security']||'')&&/includeSubDomains/.test(o.h['strict-transport-security']||''));ck('CSP upgrade-insecure-requests added over https',/upgrade-insecure-requests/.test(o.h['content-security-policy']));
 const o2=await raw(T,'GET','/');ck('no HSTS on a plain-http request even with TRUST_PROXY',!o2.h['strict-transport-security']);
 const reg=await raw(T,'POST','/api/auth/register',{'Content-Type':'application/json','X-Forwarded-Proto':'https'},Buffer.from(JSON.stringify({role:'buyer',name:'Cookie Test',email:'ck@example.test',password:'Secret123'})));ck('session cookie is Secure over https',/; Secure/.test(String((reg.h['set-cookie']||[])[0]||'')));
}finally{T.stop();}
/* ════ 4. explicit development mode ════ */
const D=await start({AURUM_ENV:'development'},'dev');
try{group('development mode (AURUM_ENV=development) — features exist ONLY here, and traversal is still refused');
 const A=new Cl(D);let r=await A.r('GET','/api/auth/config');ck('dev server reports development + sandbox gateway',r.j.dev===true&&r.j.payments==='sandbox',r.j);
 ck('dev tools page is served only in development',(await raw(D,'GET','/preview.html')).s===200&&(await raw(D,'GET','/js/arch.js')).s===200);
 await A.r('POST','/api/auth/register',{role:'buyer',name:'Dev Victim',email:'dv@example.test',password:'Secret123'});r=await new Cl(D).r('POST','/api/auth/forgot',{role:'buyer',email:'dv@example.test'});ck('reset link is returned only in development',!!(r.j&&r.j.devLink));
 for(const p of ['/__save/evil-probe.jpg']){const o=await raw(D,'POST',p,{},Buffer.from('x'));ck('/__save does not exist even in development',o.s===404);}
 ck('/__save wrote nothing',!fs.existsSync(path.join(ROOT,'assets','photos','evil-probe.jpg')));
 for(const p of [...traversal_all()]){const o=await raw(D,'GET',p);ck('dev: traversal refused '+p,isRefused(o)&&noLeak(o),{s:o.s});}
 for(const p of ['/server.js','/data/aurum.db','/lib/safe-path.js','/tests/security.js','/js/engine.bak.js'])ck('dev: not served '+p,isRefused(await raw(D,'GET',p)));
}finally{D.stop();}
function traversal_all(){return ['/../server.js','/js/../server.js','/js/%2e%2e/server.js','/js%2f..%2fserver.js','/js%2f..%2fdata%2faurum.db','/js/%252e%252e/server.js','/js%252f..%252fserver.js','/js\\..\\server.js','//etc/passwd','/C:/Windows/win.ini','/assets/%2fetc%2fpasswd','/index.html%00.png'];}
MB.close();console.log('\n========================================\nPASS '+pass+'   FAIL '+fail);if(fail){console.log('Failed checks:\n  - '+failures.join('\n  - '));process.exit(1);}
})().catch(e=>{console.error('TEST HARNESS ERROR',e);process.exit(2);});
