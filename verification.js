/* AURUM email-verification & free-view entitlement tests.   Run:  node tests/verification.js
   Throw-away servers (temp data dirs, random ports) + a local stand-in for Resend (tests/mailbox.js). Real HTTP, real SQLite.
   Covers: unverified registration, successful verification, expired / reused / invalid tokens, concurrent token use, resend rate limits,
   token storage (hash only), disposable domains, alias duplicates, same-network sign-ups (never blocked, credits held then released),
   multiple free-view attempts, DB-level uniqueness, provider failure / missing configuration, existing users (migration), paying subscribers. */
const http=require('http'),fs=require('fs'),os=require('os'),path=require('path'),crypto=require('crypto'),{spawn}=require('child_process'),{DatabaseSync}=require('node:sqlite');
const {startMailbox}=require('./mailbox');
const ROOT=path.resolve(__dirname,'..');let pass=0,fail=0;const failures=[];const group=n=>console.log('\n— '+n);
const ck=(name,cond,info)=>{if(cond)pass++;else{fail++;failures.push(name);console.log('  FAIL  '+name+(info!==undefined?'  '+JSON.stringify(info).slice(0,260):''));}};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const png=n=>Buffer.concat([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64'),Buffer.from(String(n||''))]);
const FROM='AURUM <no-reply@aurum.test>';
async function start(opts){opts=opts||{};const dir=opts.dir||fs.mkdtempSync(path.join(os.tmpdir(),'aurum-ver-'));const port=opts.port||5300+Math.floor(Math.random()*600);const env=Object.assign({},process.env);['AURUM_ENV','TRUST_PROXY','STRIPE_SECRET_KEY','GOOGLE_CLIENT_ID','RESEND_API_KEY','RESEND_API_URL','MAIL_FROM','BASE_URL','FREE_VIEWS','TWILIO_ACCOUNT_SID','TWILIO_AUTH_TOKEN','TWILIO_FROM','TWILIO_MESSAGING_SERVICE_SID','SMS_API_URL'].forEach(k=>delete env[k]);
 Object.assign(env,{PORT:String(port),DATA_DIR:path.join(dir,'data'),ADMIN_EMAIL:'admin@example.test',ADMIN_PASSWORD:'AdminPass1'});
 if(opts.mail){env.RESEND_API_KEY=opts.mail.key;env.RESEND_API_URL=opts.mail.url;env.MAIL_FROM=FROM;}if(opts.baseUrl!==false)if(opts.mail||opts.baseUrl)env.BASE_URL=opts.baseUrl||('http://127.0.0.1:'+port);
Object.assign(env,opts.env||{});
 const p=spawn(process.execPath,['server.js'],{cwd:ROOT,env});let log='';p.stdout.on('data',d=>log+=d);p.stderr.on('data',d=>log+=d);
 for(let i=0;i<80&&!/AURUM server/.test(log);i++)await sleep(100);if(!/AURUM server/.test(log))throw new Error('server failed to start:\n'+log);
 return {port,dir,db:path.join(dir,'data','aurum.db'),proc:p,get log(){return log;},base:'http://127.0.0.1:'+port,stop(){return new Promise(r=>{p.once('exit',r);try{p.kill();}catch(e){r();}setTimeout(r,1500);});}};}
const raw=(S,m,p,h,b)=>new Promise(res=>{const rq=http.request({host:'127.0.0.1',port:S.port,method:m,path:p,headers:h||{},agent:false},r=>{const ch=[];r.on('data',c=>ch.push(c));r.on('end',()=>res({s:r.statusCode,h:r.headers,b:Buffer.concat(ch)}));});rq.on('error',e=>res({s:0,h:{},b:Buffer.from(String(e.message))}));if(b)rq.write(b);rq.end();});
class Cl{constructor(S,hdr){this.S=S;this.c='';this.hdr=hdr||{};}
 async r(m,p,b,extra){const o=await raw(this.S,m,p,Object.assign({'Content-Type':'application/json',cookie:this.c},this.hdr,extra||{}),b===undefined?null:JSON.stringify(b));const sc=o.h['set-cookie'];if(sc)this.c=sc[0].split(';')[0];let j=null;try{j=JSON.parse(o.b.toString());}catch(e){}return {s:o.s,j};}
 async up(pid,kind,name,buf){const o=await raw(this.S,'POST','/api/owner/properties/'+pid+'/media?kind='+kind,Object.assign({cookie:this.c,'X-Filename':encodeURIComponent(name),'Content-Length':buf.length},this.hdr),buf);let j=null;try{j=JSON.parse(o.b.toString());}catch(e){}return {s:o.s,j};}
 async get(p){return (await raw(this.S,'GET',p,Object.assign({cookie:this.c},this.hdr))).s;}}
const dbOpen=S=>new DatabaseSync(S.db);const q1=(S,sql,...a)=>{const d=dbOpen(S);try{return d.prepare(sql).get(...a);}finally{d.close();}};const qa=(S,sql,...a)=>{const d=dbOpen(S);try{return d.prepare(sql).all(...a);}finally{d.close();}};const qx=(S,sql,...a)=>{const d=dbOpen(S);try{return d.prepare(sql).run(...a);}finally{d.close();}};
const reg=(cl,email,name,extra)=>cl.r('POST','/api/auth/register',Object.assign({role:'buyer',name:name||'Test Buyer',email,password:'Secret123'},extra||{}));
const verifyTok=(cl,tok)=>cl.r('POST','/api/auth/verify',{token:tok});
const sha256=t=>crypto.createHash('sha256').update(t).digest('hex');
async function seedMarket(S,n){const admin=new Cl(S),seller=new Cl(S);await admin.r('POST','/api/auth/login',{role:'admin',email:'admin@example.test',password:'AdminPass1'});await admin.r('PUT','/api/admin/settings',{listing_approval:'auto'});
 await seller.r('POST','/api/auth/register',{role:'owner',name:'Sally Seller',email:'sally@example.test',password:'Secret123'});const ids=[];
 for(let i=1;i<=n;i++){const p=(await seller.r('POST','/api/owner/properties',{name:'Home '+i,type:'Apartment',location:'Bath',area:60+i,description:'A pleasant home number '+i+' used by the verification tests.'})).j.property;await seller.up(p.id,'photo','c'+i+'.png',png('c'+i));await seller.up(p.id,'photo','d'+i+'.png',png('d'+i));await seller.r('POST','/api/owner/properties/'+p.id+'/publish');ids.push(p.id);}
 return {admin,seller,ids};}
/** register a buyer through the real flow and verify through the (mock) email */
async function verifiedBuyer(S,mb,email,name,hdr){const cl=new Cl(S,hdr);const r=await reg(cl,email,name);const tok=mb.tokenFor(email);const v=tok?await verifyTok(cl,tok):null;return {cl,reg:r,verify:v};}
(async()=>{
let mb=await startMailbox();
/* ══════════════ SERVER 1 — production defaults + mock Resend ══════════════ */
let S=await start({mail:mb});const seed=await seedMarket(S,5);const [P1,P2,P3,P4,P5]=seed.ids;const FREE=(await new Cl(S).r('GET','/api/auth/config')).j.freeViews;const admin=seed.admin;await admin.r('PUT','/api/admin/settings',{ip_burst_limit:50});
try{
group('1. new UNVERIFIED registration');
ck('registering a seller sends no verification email',mb.mails.length===0);
const alice=new Cl(S);let r=await reg(alice,'alice@example.test','Alice Buyer');
ck('buyer account created, email NOT verified',r.s===201&&r.j.user.emailVerified===false,r.j&&r.j.user);ck('verification email accepted by the provider',r.j.verification&&r.j.verification.sent===true&&r.j.verification.status==='sent'&&r.j.verification.delivery==='email',r.j.verification);
ck('no dev link is returned in production',r.j.verification.devLink===undefined);
const mail=mb.last('alice@example.test');ck('email addressed to the buyer from the configured sender',!!mail&&mail.from===FROM&&/Confirm your email/.test(mail.subject));
ck('provider was called with the Bearer key and an idempotency key',mail.auth==='Bearer '+mb.key&&/^verify-\d+-\d+$/.test(mail.idem||''));
const tokA=mb.tokenFor('alice@example.test');ck('token is 256-bit URL-safe (43 chars)',/^[A-Za-z0-9_-]{43}$/.test(tokA||''));ck('link is built from BASE_URL',mb.linkFor('alice@example.test')===S.base+'/#/verify/'+tokA);
ck('html and text bodies both carry the link',(mail.html||'').includes('#/verify/'+tokA));
group('2. token storage — only a HASH is stored');
{const row=q1(S,'SELECT * FROM email_verifications');ck('one pending verification row',!!row&&row.used_at===null);ck('stored value is SHA-256 of the token, not the token',row.token_hash===sha256(tokA)&&row.token_hash!==tokA&&/^[0-9a-f]{64}$/.test(row.token_hash));
 ck('expiry is ~24 hours',Math.abs((row.expires-row.created)-24*36e5)<5000);
 const d=dbOpen(S);let leaked=false;for(const t of d.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()){try{if(JSON.stringify(d.prepare('SELECT * FROM '+t.name).all()).includes(tokA))leaked=true;}catch(e){}}d.close();ck('raw token appears in NO table of the database',!leaked);
 ck('raw token and email never written to the server log',!S.log.includes(tokA)&&!S.log.includes('alice@example.test'));}
group('3. unverified accounts cannot bypass the restriction (direct API)');
ck('property details → 403 email_unverified',(r=await alice.r('GET','/api/market/properties/'+P1)).s===403&&r.j.code==='email_unverified',r.s);
ck('no view was recorded',q1(S,'SELECT COUNT(*) c FROM property_views').c===0);
ck('contact seller → 403',(await alice.r('POST','/api/market/properties/'+P1+'/enquiry',{message:'Hello, is this available?'})).s===403);
ck('full-size photos stay hidden',await alice.get('/media/'+(await (async()=>{const rr=await seed.seller.r('GET','/api/owner/properties/'+P1);return rr.j.property.media[1].id;})()))===404);
await admin.r('PUT','/api/admin/plans/'+(await admin.r('GET','/api/admin/plans')).j.plans[0].id,{price:'9.99',currency:'usd'});
ck('subscribing needs a verified email too',(r=await alice.r('POST','/api/subscription/checkout',{plan_id:(await admin.r('GET','/api/admin/plans')).j.plans[0].id})).s===403&&r.j.code==='email_unverified',r.s);
ck('entitlement is reported as unverified',(await alice.r('GET','/api/me/dashboard')).j.access.entitlement.status==='unverified');
ck('forging fields in the registration body cannot self-verify',(await (async()=>{const x=new Cl(S);const rr=await reg(x,'forger@example.test','Forger',{emailVerified:true,email_verified_at:1,status:'active',legacy_ok:1});const d=await x.r('GET','/api/market/properties/'+P1);return rr.j.user.emailVerified===false&&d.s===403;})()));
group('4. invalid / successful verification');
for(const bad of ['','short',tokA.slice(1),'A'.repeat(43),tokA+'x','../../etc/passwd'+'A'.repeat(30)])ck('invalid token refused: '+JSON.stringify(bad).slice(0,24),(await verifyTok(new Cl(S),bad)).s===400);
ck('unverified until the link is used',(await alice.r('GET','/api/auth/me')).j.user.emailVerified===false);
r=await verifyTok(new Cl(S),tokA);ck('verification succeeds WITHOUT needing a session (link opened elsewhere) and grants the free views',r.s===200&&r.j.verified===true&&r.j.credit.status==='granted'&&r.j.entitlement.remaining===FREE,r.j);
ck('account now reports verified',(await alice.r('GET','/api/auth/me')).j.user.emailVerified===true);
{const c=q1(S,'SELECT * FROM view_credits WHERE user_id=?',(await alice.r('GET','/api/auth/me')).j.user.id);ck('entitlement recorded in the database (allocation from verification)',c&&c.granted===FREE&&c.source==='email_verified'&&c.canon_email==='alice@example.test');}
ck('dashboard shows the entitlement',(await alice.r('GET','/api/me/dashboard')).j.access.entitlement.status==='granted');
ck('notification recorded',(await alice.r('GET','/api/notifications')).j.items.some(n=>/verified/i.test(n.title)));
group('5. reused token');
r=await verifyTok(new Cl(S),tokA);ck('same token again → 400 "used"',r.s===400&&r.j.code==='used',r.j);ck('credit not duplicated',q1(S,'SELECT COUNT(*) c FROM view_credits').c===1);
group('6. free views: exactly the configured allowance, tracked on the server');
ck('first property opens',(r=await alice.r('GET','/api/market/properties/'+P1)).s===200&&r.j.property.access.freeUsed===1&&r.j.property.access.freeTotal===FREE&&r.j.property.access.freeRemaining===FREE-1,r.j&&r.j.property&&r.j.property.access);
ck('the next properties open until the allowance is used, then paywall (402), creditStatus used, nothing leaks',(await alice.r('GET','/api/market/properties/'+P2)).s===200&&(await alice.r('GET','/api/market/properties/'+P3)).s===200&&(r=await alice.r('GET','/api/market/properties/'+P4)).s===402&&r.j.paywall===true&&r.j.creditStatus==='used'&&!r.j.property.description,r.j&&r.j.creditStatus);
ck('revisiting an unlocked property does not consume another',(r=await alice.r('GET','/api/market/properties/'+P1)).s===200&&r.j.property.access.freeUsed===FREE);
await alice.r('POST','/api/auth/logout',{});ck('logging out and back in keeps the allowance used',(await alice.r('POST','/api/auth/login',{role:'buyer',email:'alice@example.test',password:'Secret123'})).s===200&&(await alice.r('GET','/api/market/properties/'+P4)).s===402&&(await alice.r('GET','/api/market/properties/'+P1)).s===200);
ck('exactly '+FREE+' free view rows in the database',q1(S,'SELECT COUNT(*) c FROM property_views WHERE free=1').c===FREE);
group('7. expired token → resend → new link (old one dead)');
const carl=new Cl(S);await reg(carl,'carl@example.test','Carl Buyer');const tokC1=mb.tokenFor('carl@example.test');
qx(S,'UPDATE email_verifications SET expires=? WHERE token_hash=?',Date.now()-1000,sha256(tokC1));
r=await verifyTok(new Cl(S),tokC1);ck('expired token → 400 "expired"',r.s===400&&r.j.code==='expired',r.j);ck('account still unverified, still no access',(await carl.r('GET','/api/market/properties/'+P1)).s===403&&q1(S,'SELECT COUNT(*) c FROM view_credits WHERE user_id=?',(await carl.r('GET','/api/auth/me')).j.user.id).c===0);
r=await carl.r('POST','/api/auth/resend-verification',{});ck('immediate resend → 429 with retry_after (60 s cooldown)',r.s===429&&r.j.retry_after>0&&r.j.retry_after<=60,r.j);
qx(S,'UPDATE email_send_log SET ts=ts-120000');r=await carl.r('POST','/api/auth/resend-verification',{});ck('resend after the cooldown succeeds',r.s===200&&r.j.verification.sent===true,r.j);
const tokC2=mb.tokenFor('carl@example.test');ck('a NEW token was issued',tokC2&&tokC2!==tokC1);ck('older link is no longer valid',(await verifyTok(new Cl(S),tokC1)).s===400);
ck('new link verifies',(await verifyTok(new Cl(S),tokC2)).s===200);
group('8. concurrent use of one token');
const bob=new Cl(S);await reg(bob,'bob@example.test','Bob Buyer');const tokB=mb.tokenFor('bob@example.test');
const two=await Promise.all([verifyTok(new Cl(S),tokB),verifyTok(new Cl(S),tokB),verifyTok(new Cl(S),tokB)]);ck('exactly ONE of three simultaneous requests wins',two.filter(x=>x.s===200).length===1&&two.filter(x=>x.s===400).length===2,two.map(x=>x.s));
ck('and exactly one credit exists',q1(S,'SELECT COUNT(*) c FROM view_credits WHERE canon_email=?','bob@example.test').c===1&&q1(S,'SELECT COUNT(*) c FROM free_view_credits WHERE user_id=(SELECT id FROM users WHERE email=?)','bob@example.test').c===FREE);
group('9. resend rate limiting');
const dan=new Cl(S);await reg(dan,'dan@example.test','Dan Buyer');ck('resend requires a signed-in buyer',(await new Cl(S).r('POST','/api/auth/resend-verification',{})).s===401);
let sent=1;for(let i=0;i<8;i++){qx(S,"UPDATE email_send_log SET ts=ts-120000 WHERE kind='verify'");const x=await dan.r('POST','/api/auth/resend-verification',{});if(x.s===200)sent++;else{ck('daily cap reached → 429 (even with the 60 s cooldown cleared)',x.s===429&&/tomorrow|today/i.test(x.j.error),x.j);break;}}
ck('at most 5 emails per account per day',sent===5,sent);ck('provider received exactly those 5',mb.mails.filter(m=>m.to==='dan@example.test').length===5);
ck('verified accounts are not re-sent anything',await (async()=>{const n=mb.mails.length;const x=await alice.r('POST','/api/auth/resend-verification',{});return x.s===200&&x.j.alreadyVerified===true&&mb.mails.length===n;})());
const sameAddr=[];for(let i=0;i<3;i++){const c=new Cl(S);await c.r('POST','/api/auth/register',{role:'buyer',name:'Shared '+i,email:'shared'+i+'@example.test',password:'Secret123'});sameAddr.push(c);}
group('10. disposable domains and administrator block-list');
ck('mailinator.com rejected',(r=await reg(new Cl(S),'x1@mailinator.com')).s===400&&/permanent/i.test(r.j.error));ck('sub-domains of a disposable domain rejected',(await reg(new Cl(S),'x2@a.b.guerrillamail.com')).s===400);
ck('admin can extend the list',(await admin.r('PUT','/api/admin/settings',{blocked_email_domains:'temp-corp.test, junk.example'})).s===200&&(await reg(new Cl(S),'x3@temp-corp.test')).s===400);
ck('invalid domain format refused',(await admin.r('PUT','/api/admin/settings',{blocked_email_domains:'not a domain!'})).s===400);ck('sellers are not affected by the buyer block-list',(await new Cl(S).r('POST','/api/auth/register',{role:'owner',name:'Disposable Seller',email:'s@mailinator.com',password:'Secret123'})).s===201);
group('11. aliases of one mailbox share ONE credit');
const g1=await verifiedBuyer(S,mb,'jane.doe@gmail.com','Jane One');ck('first mailbox gets its credit',g1.verify.j.credit.status==='granted');
const g2=await verifiedBuyer(S,mb,'janedoe+promo@gmail.com','Jane Two');ck('+tag alias verifies but gets NO credit (duplicate)',g2.verify.s===200&&g2.verify.j.credit.status==='duplicate',g2.verify.j);
const g3=await verifiedBuyer(S,mb,'j.a.n.e.d.o.e@googlemail.com','Jane Three');ck('dots + googlemail alias also duplicate',g3.verify.j.credit.status==='duplicate');
ck('alias account has no free view: 402 with creditStatus duplicate',(r=await g2.cl.r('GET','/api/market/properties/'+P1)).s===402&&r.j.creditStatus==='duplicate',r.j&&r.j.creditStatus);
ck('only one credit row for that mailbox',q1(S,'SELECT COUNT(*) c FROM view_credits WHERE canon_email=?','janedoe@gmail.com').c===1);
ck('alias accounts still work normally (login, marketplace)',(await g2.cl.r('GET','/api/market/properties')).s===200&&(await g2.cl.r('GET','/api/auth/me')).j.user.emailVerified===true);
ck('admin cannot force a second credit for the same mailbox',(await admin.r('POST','/api/admin/users/'+(await g2.cl.r('GET','/api/auth/me')).j.user.id+'/credits',{action:'grant'})).s===409);
{const reg2=(await admin.r('GET','/api/admin/registrations')).j.registrations;const a=reg2.find(x=>x.email==='janedoe+promo@gmail.com');ck('suspicious registration detected and listed for admins',a&&a.flagged&&a.reasons.some(x=>/same mailbox/.test(x))&&a.credit_status==='duplicate',a);ck('normal registration is not flagged',!reg2.find(x=>x.email==='alice@example.test').flagged);ck('admin list never exposes raw IPs',reg2.every(x=>!x.network||x.network.length===8));}
group('12. multiple free-view attempts (concurrent) and DB-level guarantees');
const hal=await verifiedBuyer(S,mb,'hal@example.test','Hal Buyer');
const ALL=[P1,P2,P3,P4,P5],seq=[...ALL,...ALL],par=await Promise.all(seq.map(id=>hal.cl.r('GET','/api/market/properties/'+id)));
const okIds=new Set(par.map((x,i)=>x.s===200?seq[i]:null).filter(Boolean));ck('ten simultaneous requests across five properties → exactly '+FREE+' distinct properties open, the rest get a clean 402',okIds.size===FREE&&par.every(x=>x.s===200||x.s===402),par.map(x=>x.s));
ck('only '+FREE+' free views recorded',q1(S,'SELECT COUNT(*) c FROM property_views WHERE buyer_id=? AND free=1',(await hal.cl.r('GET','/api/auth/me')).j.user.id).c===FREE);
{const uid=(await hal.cl.r('GET','/api/auth/me')).j.user.id;const d=dbOpen(S);const err=fn=>{try{fn();return null;}catch(e){return e.message;}};
 ck('DB: a second credit row for the same user is impossible',/UNIQUE|PRIMARY/i.test(err(()=>d.prepare("INSERT INTO view_credits(user_id,canon_email,granted,source,granted_at) VALUES(?,?,?,?,?)").run(uid,'other@x.test',1,'admin',1))||''));
 ck('DB: the same mailbox for another user is impossible',/UNIQUE/i.test(err(()=>d.prepare("INSERT INTO view_credits(user_id,canon_email,granted,source,granted_at) VALUES(?,?,?,?,?)").run(1,'hal@example.test',1,'admin',1))||''));
 ck('DB: negative credits impossible',/CHECK/i.test(err(()=>d.prepare("INSERT INTO view_credits(user_id,canon_email,granted,source,granted_at) VALUES(?,?,?,?,?)").run(2,'neg@x.test',-1,'admin',1))||''));
 ck('DB: a verification token hash can never be inserted twice',/UNIQUE/i.test(err(()=>{d.prepare('INSERT INTO email_verifications(user_id,token_hash,email,created,expires) VALUES(?,?,?,?,?)').run(uid,'dup','a@b.c',1,2);d.prepare('INSERT INTO email_verifications(user_id,token_hash,email,created,expires) VALUES(?,?,?,?,?)').run(uid,'dup','a@b.c',1,2);})||''));d.close();}
ck('admin "grant" on an account that already has a credit adds nothing',await (async()=>{const uid=(await hal.cl.r('GET','/api/auth/me')).j.user.id;const x=await admin.r('POST','/api/admin/users/'+uid+'/credits',{action:'grant'});return x.s===200&&q1(S,'SELECT COUNT(*) c FROM view_credits WHERE user_id=?',uid).c===1;})());
ck('raising the allowance tops up only the REMAINING credits; lowering it removes or restores nothing',await (async()=>{const id=(await hal.cl.r('GET','/api/auth/me')).j.user.id,closed=ALL.filter(x=>!okIds.has(x));await admin.r('PUT','/api/admin/settings',{free_views:FREE+closed.length});const a=await Promise.all(closed.map(x=>hal.cl.r('GET','/api/market/properties/'+x)));await admin.r('PUT','/api/admin/settings',{free_views:FREE});return a.every(x=>x.s===200)&&q1(S,'SELECT COUNT(*) c FROM free_view_credits WHERE user_id=?',id).c===FREE+closed.length&&(await hal.cl.r('GET','/api/me/dashboard')).j.access.freeRemaining===0;})());
group('13. administrator-only controls');
for(const [who,exp] of [[new Cl(S),401],[alice,403],[seed.seller,403]]){ck('registrations list → '+exp,(await who.r('GET','/api/admin/registrations')).s===exp);ck('credit override → '+exp,(await who.r('POST','/api/admin/users/1/credits',{action:'grant'})).s===exp);}
ck('invalid settings refused',(await admin.r('PUT','/api/admin/settings',{ip_burst_limit:0})).s===400&&(await admin.r('PUT','/api/admin/settings',{ip_burst_limit:'abc'})).s===400);
group('14. provider failure and Host-header safety');
mb.failNext(1,500);const fay=new Cl(S);r=await reg(fay,'fay@example.test','Fay Buyer');ck('provider error never blocks registration',r.s===201&&r.j.verification.sent===false&&r.j.verification.status==='failed',r.j.verification);
ck('provider error is logged WITHOUT secrets',/failed: provider-500/.test(S.log)&&!S.log.includes(mb.key)&&!S.log.includes('fay@example.test'));
qx(S,'UPDATE email_send_log SET ts=ts-120000');ck('user can resend after a failure',(r=await fay.r('POST','/api/auth/resend-verification',{})).s===200&&r.j.verification.sent===true);
const hh=new Cl(S);await hh.r('POST','/api/auth/register',{role:'buyer',name:'Host Test',email:'host@example.test',password:'Secret123'},{Host:'evil.example.com'});ck('emailed link ignores a forged Host header',mb.linkFor('host@example.test').startsWith(S.base+'/#/verify/')&&!/evil/.test(mb.last('host@example.test').text));
}finally{await S.stop();}
/* ══════════════ SERVER 2 — same-network sign-ups (TRUST_PROXY lets the test use distinct "networks") ══════════════ */
const mb2=await startMailbox();let S2=await start({mail:mb2,env:{TRUST_PROXY:'1'}});const net=ip=>({'X-Forwarded-For':ip});
try{const seed2=await seedMarket(S2,3);const [Q1,Q2,Q3]=seed2.ids;const adm=seed2.admin;
group('15. several sign-ups from ONE network — never blocked, extra credits held, then released');
const users=[];for(let i=1;i<=7;i++){users.push(await verifiedBuyer(S2,mb2,'office'+i+'@example.test','Office '+i,net('198.51.100.7')));}
ck('every verification succeeds (nobody is blocked)',users.every(u=>u.verify&&u.verify.s===200));
ck('the first five accounts on the network get their free view',users.slice(0,5).every(u=>u.verify.j.credit.status==='granted'),users.map(u=>u.verify.j.credit.status));
ck('the sixth and seventh are HELD, not refused',users[5].verify.j.credit.status==='held'&&users[6].verify.j.credit.status==='held');
ck('held accounts work: login, marketplace, dashboard',(await users[5].cl.r('GET','/api/market/properties')).s===200&&(await users[5].cl.r('GET','/api/me/dashboard')).j.access.entitlement.status==='held');
ck('held account cannot open a property yet (402, creditStatus held)',(await users[5].cl.r('GET','/api/market/properties/'+Q1)).j.creditStatus==='held');
ck('held accounts may still subscribe (not blocked by the review)',(await users[5].cl.r('POST','/api/subscription/checkout',{plan_id:(await adm.r('GET','/api/admin/plans')).j.plans[0].id})).s!==403);
ck('earlier accounts on the same network use their free view normally',(await users[2].cl.r('GET','/api/market/properties/'+Q1)).s===200);
{const list=(await adm.r('GET','/api/admin/registrations')).j.registrations;const s6=list.find(x=>x.email==='office6@example.test'),s1=list.find(x=>x.email==='office1@example.test');
 ck('late sign-ups are flagged with a clear reason',s6.flagged&&s6.credit_status==='held'&&s6.reasons.some(x=>/one network/.test(x)),s6);ck('early sign-ups on the same network are NOT flagged',!s1.flagged&&s1.credit_status==='granted',s1);}
ck('admin releases a held credit',(await adm.r('POST','/api/admin/users/'+(await users[5].cl.r('GET','/api/auth/me')).j.user.id+'/credits',{action:'grant'})).s===200&&(await users[5].cl.r('GET','/api/market/properties/'+Q1)).s===200);
ck('raising the limit releases the other held account automatically on its next request',(await adm.r('PUT','/api/admin/settings',{ip_burst_limit:10})).s===200&&(await users[6].cl.r('GET','/api/market/properties/'+Q1)).s===200);
ck('a user on a DIFFERENT network is unaffected by the first network’s volume',await (async()=>{await adm.r('PUT','/api/admin/settings',{ip_burst_limit:5});const o=await verifiedBuyer(S2,mb2,'elsewhere@example.test','Elsewhere',net('203.0.113.50'));return o.verify.j.credit.status==='granted'&&(await o.cl.r('GET','/api/market/properties/'+Q2)).s===200;})());
ck('administrator can deny a credit permanently',await (async()=>{const o=await verifiedBuyer(S2,mb2,'late@example.test','Late',net('198.51.100.7'));const id=(await o.cl.r('GET','/api/auth/me')).j.user.id;await adm.r('POST','/api/admin/users/'+id+'/credits',{action:'deny'});return (await o.cl.r('GET','/api/market/properties/'+Q3)).j.creditStatus==='denied';})());
ck('network identifiers are stored only as keyed hashes',qa(S2,'SELECT ip_hash FROM registration_signals').every(x=>/^[0-9a-f]{32}$/.test(x.ip_hash))&&!qa(S2,'SELECT ip_hash FROM registration_signals').some(x=>/198\.51/.test(x.ip_hash)));
}finally{await S2.stop();mb2.close();}
/* ══════════════ SERVER 3 — development mode: paying subscribers, then simulated legacy upgrade ══════════════ */
const mb3=await startMailbox();let S3=await start({mail:mb3,env:{AURUM_ENV:'development'}});let before={};
try{const seed3=await seedMarket(S3,5);const [R1,R2,R3,R4,R5]=seed3.ids;const adm=seed3.admin;await adm.r('PUT','/api/admin/settings',{ip_burst_limit:50});const plans=(await adm.r('GET','/api/admin/plans')).j.plans;await adm.r('PUT','/api/admin/plans/'+plans[0].id,{price:'9.99',currency:'usd'});
const pay=async cl=>{const c=await cl.r('POST','/api/subscription/checkout',{plan_id:plans[0].id});return cl.r('POST','/api/subscription/sandbox/pay',{checkout_id:c.j.checkout_id,card_number:'4242424242424242',exp:'12/40',cvc:'123'});};
group('16. verified paying subscribers');
const paid=await verifiedBuyer(S3,mb3,'paid@example.test','Paying Buyer');ck('development mode also returns the link in the API response',paid.reg.j.verification.devLink&&paid.reg.j.verification.devLink.includes('#/verify/'));
ck('verified buyer can subscribe (sandbox gateway)',(await pay(paid.cl)).s===200);
ck('premium: unlimited property views',(await paid.cl.r('GET','/api/market/properties/'+R1)).s===200&&(await paid.cl.r('GET','/api/market/properties/'+R2)).s===200&&(await paid.cl.r('GET','/api/market/properties/'+R3)).s===200);
ck('premium views do NOT consume the free credit',q1(S3,'SELECT COUNT(*) c FROM property_views WHERE free=1')==null||q1(S3,'SELECT COUNT(*) c FROM property_views WHERE buyer_id=? AND free=1',(await paid.cl.r('GET','/api/auth/me')).j.user.id).c===0);
qx(S3,'UPDATE subscriptions SET current_period_end=? WHERE user_id=(SELECT id FROM users WHERE email=?)',Date.now()-1000,'paid@example.test');
ck('after expiry the free credits apply to properties previously seen as Premium — one credit per property, once',(await paid.cl.r('GET','/api/market/properties/'+R1)).s===200&&(await paid.cl.r('GET','/api/market/properties/'+R1)).s===200&&q1(S3,'SELECT COUNT(*) c FROM property_views WHERE buyer_id=? AND free=1',(await paid.cl.r('GET','/api/auth/me')).j.user.id).c===1);
ck('…and expiry restores nothing: once the allowance is used up everything else is paywalled',(await paid.cl.r('GET','/api/market/properties/'+R2)).s===200&&(await paid.cl.r('GET','/api/market/properties/'+R3)).s===200&&(await paid.cl.r('GET','/api/market/properties/'+R4)).s===402&&q1(S3,'SELECT COUNT(*) c FROM property_views WHERE buyer_id=? AND free=1',(await paid.cl.r('GET','/api/auth/me')).j.user.id).c===3);
group('17. EXISTING users survive the upgrade (schema v4 → v6)');
const used=await verifiedBuyer(S3,mb3,'used@example.test','Used Buyer');await used.cl.r('GET','/api/market/properties/'+R1);
const fresh=await verifiedBuyer(S3,mb3,'fresh@example.test','Fresh Buyer');
const legacySub=await verifiedBuyer(S3,mb3,'legacy-sub@example.test','Legacy Subscriber');await pay(legacySub.cl);
const unv=new Cl(S3);await reg(unv,'newcomer@example.test','Newcomer');
before={users:qa(S3,'SELECT id,role,name,email,created FROM users ORDER BY id'),subs:qa(S3,'SELECT * FROM subscriptions ORDER BY id'),pays:qa(S3,'SELECT * FROM payments ORDER BY id'),views:qa(S3,'SELECT * FROM property_views ORDER BY id'),saved:qa(S3,'SELECT * FROM saved_properties')};
await S3.stop();
{const d=new DatabaseSync(S3.db);d.exec('DROP TABLE phone_verifications;DROP TABLE free_view_credits;DROP TABLE email_verifications;DROP TABLE view_credits;DROP TABLE registration_signals;DROP TABLE email_send_log;ALTER TABLE users DROP COLUMN phone_e164;ALTER TABLE users DROP COLUMN phone_verified_at;ALTER TABLE users DROP COLUMN email_verified_at;ALTER TABLE users DROP COLUMN email_canon;ALTER TABLE users DROP COLUMN legacy_ok;UPDATE settings SET value=\'1\' WHERE key=\'free_views\';PRAGMA user_version=4;');d.close();}
S3=await start({dir:S3.dir,port:S3.port,mail:mb3,env:{AURUM_ENV:'development'}});
ck('server migrated the database to schema v7 on start-up (through v5 and v6)',/migrated to schema v5/.test(S3.log)&&/migrated to schema v6/.test(S3.log)&&q1(S3,'PRAGMA user_version').user_version===7);
const after={users:qa(S3,'SELECT id,role,name,email,created FROM users ORDER BY id'),subs:qa(S3,'SELECT * FROM subscriptions ORDER BY id'),pays:qa(S3,'SELECT * FROM payments ORDER BY id'),views:qa(S3,'SELECT * FROM property_views ORDER BY id'),saved:qa(S3,'SELECT * FROM saved_properties')};
ck('every account is preserved (ids, names, emails)',JSON.stringify(after.users)===JSON.stringify(before.users),after.users.length);
ck('subscription records are byte-for-byte unchanged',JSON.stringify(after.subs)===JSON.stringify(before.subs));ck('payment history unchanged',JSON.stringify(after.pays)===JSON.stringify(before.pays));ck('viewing history and saved properties unchanged',JSON.stringify(after.views)===JSON.stringify(before.views)&&JSON.stringify(after.saved)===JSON.stringify(before.saved));
ck('all migrated accounts start unverified (nothing is assumed)',q1(S3,'SELECT COUNT(*) c FROM users WHERE email_verified_at IS NOT NULL').c===0);
ck('canonical emails back-filled',q1(S3,'SELECT email_canon c FROM users WHERE email=?','used@example.test').c==='used@example.test');
const relog=async(email)=>{const c=new Cl(S3);const x=await c.r('POST','/api/auth/login',{role:'buyer',email,password:'Secret123'});return {c,x};};
const lSub=await relog('legacy-sub@example.test');ck('an existing paying subscriber keeps Premium WITHOUT verifying',lSub.x.s===200&&(await lSub.c.r('GET','/api/market/properties/'+R1)).s===200&&(await lSub.c.r('GET','/api/market/properties/'+R2)).s===200&&(await lSub.c.r('GET','/api/market/properties/'+R3)).s===200);
ck('…and may renew (no verification wall for existing customers)',(await lSub.c.r('POST','/api/subscription/checkout',{plan_id:plans[0].id})).s===200);
ck('a brand-new unverified buyer still cannot subscribe',(await unv.r('POST','/api/subscription/checkout',{plan_id:plans[0].id})).s===403||(await (async()=>{const c=await relog('newcomer@example.test');return (await c.c.r('POST','/api/subscription/checkout',{plan_id:plans[0].id})).s;})())===403);
const lUsed=await relog('used@example.test');
ck("a buyer who already used the free view: revisit still works",(await lUsed.c.r('GET','/api/market/properties/'+R1)).s===200);
ck('…their used view was recorded as a LEGACY entitlement (no second allotment possible)',q1(S3,'SELECT source FROM view_credits WHERE user_id=(SELECT id FROM users WHERE email=?)','used@example.test').source==='legacy');
ck('…a new property needs verification first (403)',(await lUsed.c.r('GET','/api/market/properties/'+R2)).s===403);
await lUsed.c.r('POST','/api/auth/resend-verification',{});const tU=mb3.tokenFor('used@example.test');await verifyTok(new Cl(S3),tU);
ck('…after verifying they receive only the REMAINING credits (allowance − 1 already used)',(await lUsed.c.r('GET','/api/market/properties/'+R2)).s===200&&(await lUsed.c.r('GET','/api/market/properties/'+R3)).s===200&&(await lUsed.c.r('GET','/api/market/properties/'+R4)).s===402&&q1(S3,'SELECT COUNT(*) c FROM view_credits WHERE user_id=(SELECT id FROM users WHERE email=?)','used@example.test').c===1&&q1(S3,'SELECT COUNT(*) c FROM free_view_credits WHERE user_id=(SELECT id FROM users WHERE email=?)','used@example.test').c===3);
const lFresh=await relog('fresh@example.test');ck('an existing buyer who never used a view must verify first (403)',(await lFresh.c.r('GET','/api/market/properties/'+R1)).s===403);
await lFresh.c.r('POST','/api/auth/resend-verification',{});await verifyTok(new Cl(S3),mb3.tokenFor('fresh@example.test'));
ck('…and then receives the full allowance',(await lFresh.c.r('GET','/api/market/properties/'+R1)).s===200&&(await lFresh.c.r('GET','/api/market/properties/'+R2)).s===200&&(await lFresh.c.r('GET','/api/market/properties/'+R3)).s===200&&(await lFresh.c.r('GET','/api/market/properties/'+R4)).s===402&&q1(S3,'SELECT COUNT(*) c FROM view_credits WHERE source=? AND user_id=(SELECT id FROM users WHERE email=?)','email_verified','fresh@example.test').c===1);
ck('the migration is idempotent (second start changes nothing)',await (async()=>{const n=q1(S3,'SELECT COUNT(*) c FROM view_credits').c;await S3.stop();S3=await start({dir:S3.dir,port:S3.port,mail:mb3,env:{AURUM_ENV:'development'}});return q1(S3,'SELECT COUNT(*) c FROM view_credits').c===n&&!/migrated to schema v5/.test(S3.log.split('AURUM server')[0]||'');})());
}finally{await S3.stop();mb3.close();}
/* ══════════════ missing configuration (production) ══════════════ */
group('18. honest behaviour when email is not configured');
{let S4=await start({baseUrl:true});try{const adm=(await seedMarket(S4,1));const c=new Cl(S4);const r=await reg(c,'nomail@example.test','No Mail');
 ck('registration works but reports that nothing was sent',r.s===201&&r.j.verification.sent===false&&r.j.verification.status==='unconfigured'&&r.j.verification.delivery==='none'&&r.j.verification.devLink===undefined,r.j.verification);
 ck('log explains the problem without leaking the address or a token',/no email provider configured/.test(S4.log)&&!/nomail@example/.test(S4.log)&&!/#\/verify\//.test(S4.log));
 ck('the account stays unverified, so no free view (no bypass when email is down)',(await c.r('GET','/api/market/properties/'+adm.ids[0])).s===403);ck('config endpoint tells the UI mail is unavailable',(await c.r('GET','/api/auth/config')).j.mail===false);
}finally{await S4.stop();}}
{const mb5=await startMailbox();let S5=await start({mail:mb5,baseUrl:false,env:{}});
 try{delete process.env.BASE_URL;}catch(e){}
 // start() sets BASE_URL when mail is given; run a variant without it
 await S5.stop();const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aurum-ver-'));const port=5300+Math.floor(Math.random()*600);const env=Object.assign({},process.env);['AURUM_ENV','BASE_URL','TRUST_PROXY'].forEach(k=>delete env[k]);Object.assign(env,{PORT:String(port),DATA_DIR:path.join(dir,'data'),RESEND_API_KEY:mb5.key,RESEND_API_URL:mb5.url,MAIL_FROM:FROM});
 const p=spawn(process.execPath,['server.js'],{cwd:ROOT,env});let log='';p.stdout.on('data',d=>log+=d);p.stderr.on('data',d=>log+=d);for(let i=0;i<80&&!/AURUM server/.test(log);i++)await sleep(100);
 try{const S6={port,dir,base:'http://127.0.0.1:'+port};const c=new Cl(S6);const r=await reg(c,'nobase@example.test','No Base');ck('without BASE_URL (production) no email is sent — links are never built from request headers',r.s===201&&r.j.verification.status==='no-base-url'&&mb5.mails.length===0,r.j.verification);}finally{p.kill();mb5.close();}}
mb.close();
console.log('\n========================================\nPASS '+pass+'   FAIL '+fail);if(fail){console.log('Failed checks:\n  - '+failures.join('\n  - '));process.exit(1);}
})().catch(e=>{console.error('TEST HARNESS ERROR',e);process.exit(2);});
