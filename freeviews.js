/* AURUM free-view entitlement tests (three lifetime free views per buyer with a VERIFIED EMAIL; phone is optional and never decides anything).
   Run:  node tests/freeviews.js
   Throw-away servers + a stand-in for Resend. Real HTTP, real SQLite.
   Covers: configurable allowance, email-only eligibility, optional phone, per-credit tracking, one credit per distinct property, reopen free,
   fourth-view paywall, concurrency, duplicate mailboxes (aliases), admin allowance changes, Premium and expired subscriptions,
   and existing users: schema v5 users with 0/1/2/3 consumed views, and schema v6 users carrying phone numbers + OTP history. */
const H=require('./harness');const {start,Cl,q1,qa,qx,reg,verifyTok,seedMarket,eligibleBuyer,startMailbox}=H;
const {DatabaseSync}=require('node:sqlite');
let pass=0,fail=0;const failures=[];const group=n=>console.log('\n— '+n);
const ck=(name,cond,info)=>{if(cond)pass++;else{fail++;failures.push(name);console.log('  FAIL  '+name+(info!==undefined?'  '+JSON.stringify(info).slice(0,260):''));}};
const slots=(S,email)=>qa(S,'SELECT f.slot,f.property_id,f.consumed_at,f.source FROM free_view_credits f JOIN users u ON u.id=f.user_id WHERE u.email=? ORDER BY f.slot',email);
const used=(S,email)=>slots(S,email).filter(x=>x.consumed_at).length;
const me=async cl=>(await cl.r('GET','/api/auth/me')).j.user;
const dash=async cl=>(await cl.r('GET','/api/me/dashboard')).j.access;
(async()=>{
const mb=await startMailbox();
/* ══════════════ SERVER 1 — production defaults (FREE_VIEWS unset → 3) ══════════════ */
let S=await start({mail:mb,env:{TWILIO_ACCOUNT_SID:'ACunused',TWILIO_AUTH_TOKEN:'unused',TWILIO_FROM:'+15005550006'}});   // stray SMS variables must have no effect at all
const seed=await seedMarket(S,6);const P=seed.ids,admin=seed.admin;await admin.r('PUT','/api/admin/settings',{ip_burst_limit:100});let r;
try{
group('1. configurable allowance (not hard-coded)');
const cfg=(await new Cl(S).r('GET','/api/auth/config')).j;ck('default allowance is 3 (backend default)',cfg.freeViews===3&&cfg.emailVerification===true,cfg);
ck('no phone / SMS requirement is advertised any more',cfg.phoneVerification===undefined&&cfg.sms===undefined);
ck('admin settings report the same number (and no SMS provider)',await (async()=>{const x=(await admin.r('GET','/api/admin/settings')).j;return x.settings.free_views===3&&x.sms===undefined;})());
{const S2=await start({env:{FREE_VIEWS:'5'}});try{ck('FREE_VIEWS=5 in the environment changes the allowance',(await new Cl(S2).r('GET','/api/auth/config')).j.freeViews===5);}finally{await S2.stop();}}
{const S2=await start({env:{FREE_VIEWS:'banana'}});try{ck('an invalid FREE_VIEWS falls back to the safe default',(await new Cl(S2).r('GET','/api/auth/config')).j.freeViews===3);}finally{await S2.stop();}}
{const S2=await start({env:{FREE_VIEWS:'0'}});try{ck('FREE_VIEWS=0 disables free views entirely',(await new Cl(S2).r('GET','/api/auth/config')).j.freeViews===0);}finally{await S2.stop();}}
ck('admin cannot set a nonsensical allowance',(await admin.r('PUT','/api/admin/settings',{free_views:-1})).s===400&&(await admin.r('PUT','/api/admin/settings',{free_views:99})).s===400);
group('2. email-only eligibility — no phone number needed anywhere');
const ann=new Cl(S);r=await reg(ann,'ann@example.test','Ann Buyer');
ck('registration works with NO phone number',r.s===201&&r.j.user.emailVerified===false&&r.j.user.phone==='',r.j&&r.j.user);
ck('unverified email → 403 email_unverified, only the email step is missing',(r=await ann.r('GET','/api/market/properties/'+P[0])).s===403&&r.j.code==='email_unverified'&&r.j.missing.join()==='email',r.j);
ck('no credit rows exist for an unverified account',q1(S,'SELECT COUNT(*) c FROM free_view_credits').c===0&&q1(S,'SELECT COUNT(*) c FROM view_credits').c===0&&(await dash(ann)).entitlement.status==='unverified');
ck('contact seller and checkout are not a way around it',(await ann.r('POST','/api/market/properties/'+P[0]+'/enquiry',{message:'Hello there, is it available?'})).s===403);
ck('the old phone endpoints are gone',(await ann.r('POST','/api/auth/phone/start',{phone:'+447700900123'})).s===404&&(await ann.r('POST','/api/auth/phone/verify',{code:'123456'})).s===404);
await verifyTok(ann,mb.tokenFor('ann@example.test'));
ck('the moment the email is verified there are exactly 3 untouched credits',slots(S,'ann@example.test').length===3&&slots(S,'ann@example.test').every(x=>x.property_id===null&&x.consumed_at===null),slots(S,'ann@example.test'));
ck('dashboard reports allowance / used / remaining (no phone fields)',await (async()=>{const a=await dash(ann);return a.freeTotal===3&&a.freeUsed===0&&a.freeRemaining===3&&a.allowance===3&&a.entitlement.status==='granted'&&a.phoneVerified===undefined&&a.entitlement.phoneVerified===undefined;})());
ck('the free views work straight away',(await ann.r('GET','/api/market/properties/'+P[0])).s===200);
const pho=new Cl(S);await reg(pho,'pho@example.test','Pho Buyer',{phone:'+44 7700 900999'});
ck('a phone typed at sign-up is optional contact data: stored, never trusted, never a credit',q1(S,'SELECT phone p FROM users WHERE email=?','pho@example.test').p==='+44 7700 900999'&&q1(S,'SELECT phone_verified_at v FROM users WHERE email=?','pho@example.test').v===null&&(await pho.r('GET','/api/market/properties/'+P[0])).s===403&&slots(S,'pho@example.test').length===0);
await verifyTok(pho,mb.tokenFor('pho@example.test'));ck('…and after email verification it gets the same 3 views as everybody',slots(S,'pho@example.test').length===3&&(await dash(pho)).freeRemaining===3);
{const a=new Cl(S),b=new Cl(S);await reg(a,'fam1@example.test','Fam One',{phone:'+44 7700 900777'});await reg(b,'fam2@example.test','Fam Two',{phone:'+44 7700 900777'});await verifyTok(a,mb.tokenFor('fam1@example.test'));await verifyTok(b,mb.tokenFor('fam2@example.test'));
 ck('phone numbers play no part in eligibility: two different mailboxes with the same number both qualify',(await dash(a)).freeRemaining===3&&(await dash(b)).freeRemaining===3);}
group('3. three lifetime views, one per distinct property, fourth view paywalled');
const carl=await eligibleBuyer(S,mb,'carl@example.test','Carl Buyer');const cl=carl.cl;ck('carl is eligible after email verification only',carl.emailVerify.s===200&&carl.emailVerify.j.credit.status==='granted'&&carl.emailVerify.j.entitlement.remaining===3,carl.emailVerify.j);
for(let i=0;i<3;i++){r=await cl.r('GET','/api/market/properties/'+P[i]);ck('property #'+(i+1)+' opens and shows the counters',r.s===200&&r.j.property.access.freeUsed===i+1&&r.j.property.access.freeRemaining===2-i&&r.j.property.access.freeTotal===3,r.j&&r.j.property&&r.j.property.access);}
ck('each credit records WHICH property used it and when',slots(S,'carl@example.test').every((x,i)=>x.property_id===P[i]&&x.consumed_at>0&&x.slot===i+1),slots(S,'carl@example.test'));
r=await cl.r('GET','/api/market/properties/'+P[3]);ck('the 4th distinct property → 402 paywall (creditStatus used, 0 remaining), nothing leaks',r.s===402&&r.j.paywall&&r.j.creditStatus==='used'&&r.j.freeRemaining===0&&r.j.freeUsed===3&&r.j.freeViews===3&&!r.j.property.description,r.j);
ck('…and the paywall also covers the 5th and 6th',(await cl.r('GET','/api/market/properties/'+P[4])).s===402&&(await cl.r('GET','/api/market/properties/'+P[5])).s===402);
for(let i=0;i<4;i++)await cl.r('GET','/api/market/properties/'+P[1]);
ck('reopening an unlocked property any number of times consumes nothing',(await dash(cl)).freeUsed===3&&used(S,'carl@example.test')===3&&q1(S,'SELECT view_count v FROM property_views WHERE buyer_id=(SELECT id FROM users WHERE email=?) AND property_id=?','carl@example.test',P[1]).v===5);
ck('all three unlocked properties stay open',(await cl.r('GET','/api/market/properties/'+P[0])).s===200&&(await cl.r('GET','/api/market/properties/'+P[2])).s===200);
await cl.r('POST','/api/auth/logout',{});ck('logging out and back in changes nothing',(await cl.r('POST','/api/auth/login',{role:'buyer',email:'carl@example.test',password:'Secret123'})).s===200&&(await dash(cl)).freeRemaining===0&&(await cl.r('GET','/api/market/properties/'+P[3])).s===402);
{const d=new DatabaseSync(S.db);const err=fn=>{try{fn();return '';}catch(e){return e.message;}};const uid=q1(S,'SELECT id FROM users WHERE email=?','carl@example.test').id;
 ck('DB: one credit per property per user is enforced',/UNIQUE/i.test(err(()=>d.prepare("INSERT INTO free_view_credits(user_id,slot,property_id,consumed_at,granted_at,source) VALUES(?,?,?,?,?,'admin')").run(uid,9,P[0],1,1))));
 ck('DB: one row per slot number is enforced',/UNIQUE/i.test(err(()=>d.prepare("INSERT INTO free_view_credits(user_id,slot,granted_at,source) VALUES(?,?,?,'admin')").run(uid,1,1))));
 ck('DB: a credit cannot be half-consumed',/CHECK/i.test(err(()=>d.prepare("INSERT INTO free_view_credits(user_id,slot,property_id,granted_at,source) VALUES(?,?,?,?,'admin')").run(uid,8,P[5],1))));d.close();}
ck('contact-seller needs the property to be unlocked already (never spends a credit)',await (async()=>{const dd=await eligibleBuyer(S,mb,'dee@example.test','Dee Buyer');const x=await dd.cl.r('POST','/api/market/properties/'+P[0]+'/enquiry',{message:'Is this still available please?'});return x.s===403&&x.j.code==='not_unlocked'&&(await dash(dd.cl)).freeUsed===0;})());
group('4. concurrency');
const eli=await eligibleBuyer(S,mb,'eli@example.test','Eli Buyer');const seq=[0,1,2,3,4,5,0,1,2,3,4,5];
const par=await Promise.all(seq.map(i=>eli.cl.r('GET','/api/market/properties/'+P[i])));const opened=new Set(par.map((x,i)=>x.s===200?P[seq[i]]:null).filter(Boolean));
ck('12 simultaneous requests over 6 properties unlock exactly 3 distinct properties',opened.size===3&&used(S,'eli@example.test')===3&&q1(S,'SELECT COUNT(*) c FROM property_views WHERE buyer_id=(SELECT id FROM users WHERE email=?) AND free=1','eli@example.test').c===3,[opened.size,par.map(x=>x.s).join('')]);
ck('every other request got a clean 402 (no 500s)',par.every(x=>x.s===200||x.s===402));
const fay=await eligibleBuyer(S,mb,'fay@example.test','Fay Buyer');const sameP=await Promise.all(Array.from({length:10},()=>fay.cl.r('GET','/api/market/properties/'+P[2])));
ck('ten simultaneous requests for the SAME property spend exactly one credit',sameP.every(x=>x.s===200)&&(await dash(fay.cl)).freeUsed===1&&(await dash(fay.cl)).freeRemaining===2);
{const g=new Cl(S);await reg(g,'gus@example.test','Gus Buyer');const tok=mb.tokenFor('gus@example.test');
 const go=await Promise.all([verifyTok(new Cl(S),tok),verifyTok(new Cl(S),tok),verifyTok(new Cl(S),tok),g.r('GET','/api/me/dashboard'),g.r('GET','/api/me/dashboard')]);
 ck('granting is idempotent under concurrency: exactly 3 credit rows, one allocation, never 6',q1(S,'SELECT COUNT(*) c FROM free_view_credits WHERE user_id=(SELECT id FROM users WHERE email=?)','gus@example.test').c===3&&q1(S,'SELECT COUNT(*) c FROM view_credits WHERE user_id=(SELECT id FROM users WHERE email=?)','gus@example.test').c===1&&go.slice(0,3).filter(x=>x.s===200).length===1,go.map(x=>x.s));}
{const a=new Cl(S),b=new Cl(S);await reg(a,'racer@gmail.com','Race A');await reg(b,'ra.cer+promo@gmail.com','Race B');
 const rr=await Promise.all([verifyTok(a,mb.tokenFor('racer@gmail.com')),verifyTok(b,mb.tokenFor('ra.cer+promo@gmail.com'))]);
 const total=q1(S,"SELECT COUNT(*) c FROM free_view_credits f JOIN users u ON u.id=f.user_id WHERE u.email IN ('racer@gmail.com','ra.cer+promo@gmail.com')").c;
 ck('two aliases of ONE mailbox verifying at the same instant: only one set of 3 credits exists',rr.every(x=>x.s===200)&&total===3&&q1(S,"SELECT COUNT(*) c FROM view_credits WHERE canon_email='racer@gmail.com'").c===1,[rr.map(x=>x.s),total]);
 ck('the loser is reported as a duplicate and keeps a working account',[await dash(a),await dash(b)].filter(x=>x.entitlement.status==='duplicate').length===1);}
group('5. duplicate mailboxes and disposable addresses');
const orig=await eligibleBuyer(S,mb,'jane.doe@gmail.com','Jane Original');ck('first mailbox gets its credits',orig.emailVerify.j.credit.status==='granted'&&slots(S,'jane.doe@gmail.com').length===3);
const al1=await eligibleBuyer(S,mb,'janedoe+x@gmail.com','Jane Alias');ck('+tag alias verifies but gets NO credits (duplicate)',al1.emailVerify.s===200&&al1.emailVerify.j.credit.status==='duplicate'&&al1.emailVerify.j.credit.reason==='email'&&slots(S,'janedoe+x@gmail.com').length===0,al1.emailVerify.j);
const al2=await eligibleBuyer(S,mb,'j.a.n.e.d.o.e@googlemail.com','Jane Three');ck('dots + googlemail alias is also a duplicate',(await dash(al2.cl)).entitlement.status==='duplicate'&&slots(S,'j.a.n.e.d.o.e@googlemail.com').length===0);
ck('the duplicate gets a clear paywall, not an error',(r=await al1.cl.r('GET','/api/market/properties/'+P[0])).s===402&&r.j.creditStatus==='duplicate'&&/email address/.test(r.j.error),r.j);
ck('…and keeps a fully working account',(await al1.cl.r('GET','/api/market/properties')).s===200&&(await me(al1.cl)).emailVerified===true);
ck('administrator cannot force a second allocation for the same mailbox',(await admin.r('POST','/api/admin/users/'+(await me(al1.cl)).id+'/credits',{action:'grant'})).s===409);
ck('exactly one allocation per mailbox in the database',q1(S,"SELECT COUNT(*) c FROM view_credits WHERE canon_email='janedoe@gmail.com'").c===1);
ck('disposable mailboxes are still refused at sign-up',(await reg(new Cl(S),'x@mailinator.com')).s===400&&(await reg(new Cl(S),'y@a.b.guerrillamail.com')).s===400);
{const reg2=(await admin.r('GET','/api/admin/registrations')).j.registrations;const a=reg2.find(x=>x.email==='janedoe+x@gmail.com');
 ck('suspicious registration still detected and listed for admins',a&&a.flagged&&a.reasons.some(x=>/same mailbox/.test(x))&&a.credit_status==='duplicate',a);ck('admin rows show verification and credits used, with no phone fields',reg2.every(x=>x.phoneVerified===undefined)&&reg2.find(x=>x.email==='carl@example.test').slots.used===3);}
ck('a genuinely different person is unaffected',(await eligibleBuyer(S,mb,'fresh.person@example.test','Fresh Person')).emailVerify.j.entitlement.remaining===3);
group('6. administrator allowance changes never delete or reset history');
const before=slots(S,'carl@example.test');await admin.r('PUT','/api/admin/settings',{free_views:5});
ck('raising the allowance tops up ONLY the remaining credits of verified users (history kept)',await (async()=>{const a=await dash(cl);const after=slots(S,'carl@example.test');return a.freeTotal===5&&a.freeUsed===3&&a.freeRemaining===2&&after.slice(0,3).every((x,i)=>JSON.stringify(x)===JSON.stringify(before[i]))&&after.length===5;})());
ck('the topped-up user can open two more properties, then the paywall',(await cl.r('GET','/api/market/properties/'+P[3])).s===200&&(await cl.r('GET','/api/market/properties/'+P[4])).s===200&&(await cl.r('GET','/api/market/properties/'+P[5])).s===402);
await admin.r('PUT','/api/admin/settings',{free_views:2});ck('lowering the allowance never removes credits or restores used ones',(await dash(cl)).freeUsed===5&&slots(S,'carl@example.test').length===5&&(await dash(cl)).freeRemaining===0);
await admin.r('PUT','/api/admin/settings',{free_views:3});
group('7. counters reach the UI');
ck('marketplace list tells which properties are unlocked',(await cl.r('GET','/api/market/properties')).j.viewed.length>=3);
ck('subscription endpoint carries the same numbers',await (async()=>{const x=(await ann.r('GET','/api/subscription')).j;return x.freeTotal===3&&x.freeUsed===1&&x.freeRemaining===2&&x.entitlement.status==='granted';})());
ck('unverified buyers see 0 remaining and a missing-email hint',await (async()=>{const u=new Cl(S);await reg(u,'late@example.test','Late Buyer');const x=(await u.r('GET','/api/subscription')).j;return x.freeRemaining===0&&x.entitlement.missing.join()==='email';})());
}finally{await S.stop();}
/* ══════════════ SERVER 2 — development mode: Premium, expiry, and existing users ══════════════ */
const mb2=await startMailbox();let S3=await start({mail:mb2,env:{AURUM_ENV:'development'}});
try{const seed3=await seedMarket(S3,6);const Q=seed3.ids,adm=seed3.admin;await adm.r('PUT','/api/admin/settings',{ip_burst_limit:100});const plans=(await adm.r('GET','/api/admin/plans')).j.plans;await adm.r('PUT','/api/admin/plans/'+plans[0].id,{price:'9.99',currency:'usd'});
const pay=async c=>{const x=await c.r('POST','/api/subscription/checkout',{plan_id:plans[0].id});return c.r('POST','/api/subscription/sandbox/pay',{checkout_id:x.j.checkout_id,card_number:'4242424242424242',exp:'12/40',cvc:'123'});};
group('8. Premium and expired subscriptions');
const prem=await eligibleBuyer(S3,mb2,'prem@example.test','Premium Buyer');ck('buyer can subscribe after email verification',(await pay(prem.cl)).s===200);
ck('Premium opens every property',(await Promise.all(Q.map(id=>prem.cl.r('GET','/api/market/properties/'+id)))).every(x=>x.s===200));
ck('Premium views do not consume free credits',(await dash(prem.cl)).freeUsed===0&&(await dash(prem.cl)).freeRemaining===3&&q1(S3,'SELECT COUNT(*) c FROM property_views WHERE buyer_id=(SELECT id FROM users WHERE email=?) AND free=1','prem@example.test').c===0);
qx(S3,'UPDATE subscriptions SET current_period_end=? WHERE user_id=(SELECT id FROM users WHERE email=?)',Date.now()-1000,'prem@example.test');
r=await prem.cl.r('GET','/api/market/properties/'+Q[0]);ck('after expiry a property seen only as Premium now costs a free credit (once)',r.s===200&&(await dash(prem.cl)).freeUsed===1&&(await dash(prem.cl)).freeRemaining===2);
ck('…reopening it costs nothing more',(await prem.cl.r('GET','/api/market/properties/'+Q[0])).s===200&&(await dash(prem.cl)).freeUsed===1);
await prem.cl.r('GET','/api/market/properties/'+Q[1]);await prem.cl.r('GET','/api/market/properties/'+Q[2]);
ck('expiry restores nothing: 3 used → paywall for the rest',(await prem.cl.r('GET','/api/market/properties/'+Q[3])).s===402&&(await dash(prem.cl)).freeRemaining===0);
const spent=await eligibleBuyer(S3,mb2,'spent@example.test','Spent Buyer');for(let i=0;i<3;i++)await spent.cl.r('GET','/api/market/properties/'+Q[i]);await pay(spent.cl);
ck('a buyer who used all 3 and then subscribed: Premium works',(await spent.cl.r('GET','/api/market/properties/'+Q[5])).s===200);
qx(S3,'UPDATE subscriptions SET current_period_end=? WHERE user_id=(SELECT id FROM users WHERE email=?)',Date.now()-1000,'spent@example.test');
ck('…and when it expires the 3 consumed credits are NOT restored',(await dash(spent.cl)).freeRemaining===0&&(await spent.cl.r('GET','/api/market/properties/'+Q[3])).s===402&&(await spent.cl.r('GET','/api/market/properties/'+Q[0])).s===200&&used(S3,'spent@example.test')===3);
group('9. existing users: schema v5 buyers with 0, 1, 2 and 3 consumed views');
const mk=async(email,nn)=>{const c=new Cl(S3);await reg(c,email,email.split('@')[0]);await verifyTok(c,mb2.tokenFor(email));return {c,email,n:nn,id:(await me(c)).id};};
const L=[await mk('legacy0@example.test',0),await mk('legacy1@example.test',1),await mk('legacy2@example.test',2),await mk('legacy3@example.test',3)];
const lsub=await mk('legacy-sub@example.test',0);await pay(lsub.c);
await S3.stop();
{const d=new DatabaseSync(S3.db);d.exec('DROP TABLE phone_verifications;DROP TABLE free_view_credits;DROP INDEX vc_phone;ALTER TABLE view_credits DROP COLUMN phone_e164;ALTER TABLE users DROP COLUMN phone_e164;ALTER TABLE users DROP COLUMN phone_verified_at;DELETE FROM view_credits;');
 const hv=d.prepare('INSERT INTO property_views(buyer_id,property_id,free,view_count,first_ts,last_ts) VALUES(?,?,1,?,?,?)'),hc=d.prepare("INSERT INTO view_credits(user_id,canon_email,granted,source,granted_at) VALUES(?,?,?,?,?)");
 for(const u of L){for(let i=0;i<u.n;i++)hv.run(u.id,Q[i],2+i,1000+i*10,2000+i*10);hc.run(u.id,u.email,Math.max(1,u.n),u.n>0?'legacy':'email_verified',1000);}
 d.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES('free_views','1')").run();d.exec('PRAGMA user_version=5');d.close();}
const snap={users:qa(S3,'SELECT id,role,name,email,created FROM users ORDER BY id'),views:qa(S3,'SELECT * FROM property_views ORDER BY id'),credits:qa(S3,'SELECT user_id,canon_email,granted,source,granted_at FROM view_credits ORDER BY user_id'),subs:qa(S3,'SELECT * FROM subscriptions ORDER BY id'),pays:qa(S3,'SELECT * FROM payments ORDER BY id')};
S3=await start({dir:S3.dir,port:S3.port,mail:mb2,env:{AURUM_ENV:'development'}});
ck('migrated through v6 to schema v7 and moved the allowance from 1 to 3',/migrated to schema v6/.test(S3.log)&&/allowance updated from 1 to 3/.test(S3.log)&&q1(S3,'PRAGMA user_version').user_version===7&&(await new Cl(S3).r('GET','/api/auth/config')).j.freeViews===3);
ck('accounts, viewing history, subscriptions and payments are unchanged',JSON.stringify(qa(S3,'SELECT id,role,name,email,created FROM users ORDER BY id'))===JSON.stringify(snap.users)&&JSON.stringify(qa(S3,'SELECT * FROM property_views ORDER BY id'))===JSON.stringify(snap.views)&&JSON.stringify(qa(S3,'SELECT * FROM subscriptions ORDER BY id'))===JSON.stringify(snap.subs)&&JSON.stringify(qa(S3,'SELECT * FROM payments ORDER BY id'))===JSON.stringify(snap.pays)&&snap.pays.length>0);
ck('existing credit headers are kept exactly as they were (none deleted, none rewritten)',JSON.stringify(qa(S3,'SELECT user_id,canon_email,granted,source,granted_at FROM view_credits ORDER BY user_id'))===JSON.stringify(snap.credits));
for(const u of L)ck('already-consumed views become recorded credits: '+u.n+' consumed',used(S3,u.email)===u.n&&slots(S3,u.email).filter(x=>x.consumed_at).every(x=>x.source==='legacy')&&slots(S3,u.email).filter(x=>x.consumed_at).map(x=>x.property_id).join()===Q.slice(0,u.n).join());
const login=async u=>{const c=new Cl(S3);await c.r('POST','/api/auth/login',{role:'buyer',email:u.email,password:'Secret123'});return c;};
const lc=[];for(const u of L)lc.push(await login(u));
const expectRemaining=[3,2,1,0];
for(let i=0;i<4;i++){const a=await dash(lc[i]);ck('NO phone needed: used '+L[i].n+' → '+expectRemaining[i]+' remaining (total 3)',a.freeUsed===L[i].n&&a.freeRemaining===expectRemaining[i]&&a.freeTotal===3&&a.entitlement.status==='granted',a);}
ck('history is preserved: their original viewing rows are still the free ones',qa(S3,"SELECT COUNT(*) c FROM property_views WHERE free=1 AND buyer_id IN (?,?,?)",L[1].id,L[2].id,L[3].id)[0].c===6);
ck('user with 0 consumed: gets all 3, then the paywall',(await Promise.all([Q[3],Q[4],Q[5]].map(id=>lc[0].r('GET','/api/market/properties/'+id)))).every(x=>x.s===200)&&(await lc[0].r('GET','/api/market/properties/'+Q[0])).s===402);
ck('user with 1 consumed: gets exactly 2 more',(await lc[1].r('GET','/api/market/properties/'+Q[3])).s===200&&(await lc[1].r('GET','/api/market/properties/'+Q[4])).s===200&&(await lc[1].r('GET','/api/market/properties/'+Q[5])).s===402);
ck('user with 2 consumed: exactly ONE more property opens',(await lc[2].r('GET','/api/market/properties/'+Q[3])).s===200&&(await lc[2].r('GET','/api/market/properties/'+Q[4])).s===402);
ck('user with 3 consumed: no more free views, previously opened ones still open',(await lc[3].r('GET','/api/market/properties/'+Q[4])).s===402&&(await lc[3].r('GET','/api/market/properties/'+Q[2])).s===200&&slots(S3,L[3].email).length===3);
ck('an existing PAYING subscriber keeps unlimited access and spends no credits',await (async()=>{const c=await login(lsub);return (await Promise.all(Q.map(id=>c.r('GET','/api/market/properties/'+id)))).every(x=>x.s===200)&&used(S3,lsub.email)===0;})());
group('10. existing users: schema v6 buyers who carry phone numbers and OTP history');
const mk6=async email=>{const c=new Cl(S3);await reg(c,email,email.split('@')[0]);return {c,email,id:(await me(c)).id};};
const V=[await mk6('v6-verified@example.test'),await mk6('v6-legacy@example.test'),await mk6('v6-blocked@example.test'),await mk6('v6-unverified@example.test')];
for(const u of V.slice(0,3))await verifyTok(u.c,mb2.tokenFor(u.email));
await S3.stop();
{const d=new DatabaseSync(S3.db);const t=Date.now();const ids=[V[0].id,V[1].id,V[2].id];
 d.prepare('DELETE FROM view_credits WHERE user_id IN (?,?,?)').run(...ids);d.prepare('DELETE FROM free_view_credits WHERE user_id IN (?,?,?)').run(...ids);
 // A: email + phone verified under the old rules, 3 credits, 2 consumed, phone recorded on the allocation
 d.prepare("UPDATE users SET phone_e164='+447700941001',phone_verified_at=?,phone='+447700941001' WHERE id=?").run(t,V[0].id);
 d.prepare("INSERT INTO view_credits(user_id,canon_email,phone_e164,granted,source,granted_at) VALUES(?,?,?,?,?,?)").run(V[0].id,V[0].email,'+447700941001',3,'email_verified',t);
 for(let i=1;i<=3;i++)d.prepare("INSERT INTO free_view_credits(user_id,slot,property_id,consumed_at,granted_at,source) VALUES(?,?,?,?,?,'email_phone_verified')").run(V[0].id,i,i<=2?Q[i-1]:null,i<=2?t+i:null,t);
 for(let i=0;i<2;i++)d.prepare('INSERT INTO property_views(buyer_id,property_id,free,view_count,first_ts,last_ts) VALUES(?,?,1,1,?,?)').run(V[0].id,Q[i],t+i,t+i);
 d.prepare("INSERT INTO phone_verifications(user_id,phone_e164,code_hash,attempts,created,expires,used_at) VALUES(?,?,?,?,?,?,?)").run(V[0].id,'+447700941001','a'.repeat(64),1,t,t+6e5,t+1);
 // B: legacy header (old allowance 1) + one consumed slot, phone never verified
 d.prepare("INSERT INTO view_credits(user_id,canon_email,granted,source,granted_at) VALUES(?,?,?,?,?)").run(V[1].id,V[1].email,1,'legacy',t);
 d.prepare("INSERT INTO free_view_credits(user_id,slot,property_id,consumed_at,granted_at,source) VALUES(?,1,?,?,?,'legacy')").run(V[1].id,Q[0],t,t);d.prepare('INSERT INTO property_views(buyer_id,property_id,free,view_count,first_ts,last_ts) VALUES(?,?,1,1,?,?)').run(V[1].id,Q[0],t,t);
 // C: verified email, but held back by the old phone rule (marked duplicate by phone, no allocation); an unused OTP row sits in history
 d.prepare("UPDATE registration_signals SET credit_status='duplicate' WHERE user_id=?").run(V[2].id);d.prepare("INSERT INTO phone_verifications(user_id,phone_e164,code_hash,attempts,created,expires) VALUES(?,?,?,?,?,?)").run(V[2].id,'+447700941002','b'.repeat(64),0,t,t+6e5);
 d.close();}
const ph0={users:qa(S3,'SELECT id,phone,phone_e164,phone_verified_at FROM users ORDER BY id'),otp:qa(S3,'SELECT * FROM phone_verifications ORDER BY id'),alloc:qa(S3,'SELECT * FROM view_credits WHERE user_id=?',V[0].id),views:qa(S3,'SELECT id,buyer_id,property_id,free,first_ts FROM property_views ORDER BY id')};
S3=await start({dir:S3.dir,port:S3.port,mail:mb2,env:{AURUM_ENV:'development'}});
const vc=[];for(const u of V){const c=new Cl(S3);await c.r('POST','/api/auth/login',{role:'buyer',email:u.email,password:'Secret123'});vc.push(c);}
ck('start-up with the new rules runs no migration',!/migrated/.test(S3.log.split('AURUM server')[0]||'')&&q1(S3,'PRAGMA user_version').user_version===7);
ck('A: phone-verified buyer keeps 2 consumed + 1 remaining',(await dash(vc[0])).freeUsed===2&&(await dash(vc[0])).freeRemaining===1&&slots(S3,V[0].email).length===3);
ck('A: remaining credit works, then paywall; earlier views reopen free',(await vc[0].r('GET','/api/market/properties/'+Q[3])).s===200&&(await vc[0].r('GET','/api/market/properties/'+Q[4])).s===402&&(await vc[0].r('GET','/api/market/properties/'+Q[0])).s===200);
ck('B: legacy buyer without a verified phone is topped up to the allowance (1 consumed → 2 remaining), no phone asked for',(await dash(vc[1])).freeUsed===1&&(await dash(vc[1])).freeRemaining===2&&slots(S3,V[1].email).length===3&&(await vc[1].r('GET','/api/market/properties/'+Q[2])).s===200);
ck('C: buyer previously held back by the phone rule now receives their 3 views',(await dash(vc[2])).freeRemaining===3&&(await vc[2].r('GET','/api/market/properties/'+Q[1])).s===200&&q1(S3,'SELECT credit_status s FROM registration_signals WHERE user_id=?',V[2].id).s==='granted');
ck('D: a buyer who never verified their email still gets nothing',(await vc[3].r('GET','/api/market/properties/'+Q[1])).s===403&&slots(S3,V[3].email).length===0);
ck('phone numbers, phone-verification stamps and OTP history are all still in the database, untouched',JSON.stringify(qa(S3,'SELECT id,phone,phone_e164,phone_verified_at FROM users ORDER BY id'))===JSON.stringify(ph0.users)&&JSON.stringify(qa(S3,'SELECT * FROM phone_verifications ORDER BY id'))===JSON.stringify(ph0.otp)&&JSON.stringify(qa(S3,'SELECT * FROM view_credits WHERE user_id=?',V[0].id))===JSON.stringify(ph0.alloc)&&ph0.otp.length===2);
ck('every earlier viewing-history row is still there with its original owner, property and first-seen time',JSON.stringify(qa(S3,'SELECT id,buyer_id,property_id,free,first_ts FROM property_views WHERE id<=?',ph0.views[ph0.views.length-1].id))===JSON.stringify(ph0.views));
ck('the administrator registration list still works for all of them',await (async()=>{const rows=(await adm.r('GET','/api/admin/registrations')).j.registrations;return rows.length>=9&&V.every(u=>rows.find(x=>x.email===u.email))&&rows.find(x=>x.email===V[0].email).slots.used===3;})());
}finally{await S3.stop();mb2.close();}
mb.close();
console.log('\n========================================\nPASS '+pass+'   FAIL '+fail);if(fail){console.log('Failed checks:\n  - '+failures.join('\n  - '));process.exit(1);}
})().catch(e=>{console.error('TEST HARNESS ERROR',e);process.exit(2);});
