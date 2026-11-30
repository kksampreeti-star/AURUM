/* AURUM storage tests (private S3-compatible bucket = Cloudflare R2, against a local signature-verifying stand-in).   Run:  node tests/storage.js
   Signing against AWS's published test vector, upload / delete, the full media authorisation matrix (private stays private), byte-range requests,
   nothing public, failure handling, migrating existing local files WITHOUT deleting them, backups to the bucket, restore from the bucket. */
const H=require('./harness');const {start,raw,Cl,q1,qa,reg,verifyTok,seedMarket,eligibleBuyer,startMailbox,png,sleep,ROOT,spawn}=H;
const {startS3box}=require('./s3box');const {signV4,makeS3,safeKey,sha256hex,s3ConfigFromEnv}=require('../lib/storage');const backup=require('../lib/backup');
const fs=require('fs'),os=require('os'),path=require('path'),{spawnSync}=require('child_process'),{DatabaseSync}=require('node:sqlite');
let pass=0,fail=0;const failures=[];const group=n=>console.log('\n— '+n);
const ck=(name,cond,info)=>{if(cond)pass++;else{fail++;failures.push(name);console.log('  FAIL  '+name+(info!==undefined?'  '+JSON.stringify(info).slice(0,300):''));}};
const CLEAR=['AURUM_ENV','TRUST_PROXY','STORAGE_DRIVER','S3_ENDPOINT','S3_BUCKET','S3_ACCESS_KEY_ID','S3_SECRET_ACCESS_KEY','S3_REGION','S3_ALLOW_HTTP','S3_FORCE_PATH_STYLE','BACKUP_INTERVAL_HOURS','BACKUP_KEEP','DATA_DIR','RAILWAY_ENVIRONMENT','RAILWAY_VOLUME_MOUNT_PATH'];
/* ASYNC on purpose: the mock bucket runs inside THIS process, so a blocking spawnSync would freeze it and the script would time out talking to it */
const sh=(script,env,args)=>new Promise(res=>{const e=Object.assign({},process.env);CLEAR.forEach(k=>delete e[k]);const p=spawn(process.execPath,[path.join(ROOT,'scripts',script),...(args||[])],{cwd:ROOT,env:Object.assign(e,env)});let out='',err='';p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>err+=d);p.on('close',code=>res({status:code,stdout:out,stderr:err}));});
const bodyOf=r=>r.b;const dump=(f,sql)=>{const d=new DatabaseSync(f,{readOnly:true});try{return JSON.stringify(d.prepare(sql).all());}finally{d.close();}};
(async()=>{
group('1. request signing and the S3 client');
{const v=signV4({method:'GET',pathname:'/',query:{Action:'ListUsers',Version:'2010-05-08'},headers:{'content-type':'application/x-www-form-urlencoded; charset=utf-8',host:'iam.amazonaws.com','x-amz-date':'20150830T123600Z'},payloadHash:sha256hex(''),region:'us-east-1',service:'iam',accessKey:'AKIDEXAMPLE',secretKey:'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY',amzDate:'20150830T123600Z'});
 ck('Signature V4 matches the published AWS test vector (independent proof the signer is correct)',v.signature==='5d672d79c15b13162d9279b0855cfba6789a8edb4c82c400e06b5924a6f2b5d7',v.signature);}
ck('storage keys: only safe names are accepted',['abc123.png','backups/aurum-1.db','a-b_c.mp4'].every(k=>safeKey(k)===k)&&['../x','a/../b','/abs','','a//b','x\\y','a b','dir/',('k'.repeat(300))].every(k=>{try{safeKey(k);return false;}catch(e){return true;}}));
{const bx=await startS3box();try{const c=s3ConfigFromEnv(bx.env());c.allowHttp=true;const s3=makeS3(c);const data=Buffer.from('0123456789abcdef');
 await s3.put('t/one.bin',data,'application/x-test');ck('PUT is accepted with a valid signature and payload hash',bx.objects.get('t/one.bin').body.equals(data)&&bx.objects.get('t/one.bin').type==='application/x-test');
 const g=await s3.open('t/one.bin');const chunks=[];await new Promise(r=>{g.stream.on('data',x=>chunks.push(x));g.stream.on('end',r);});ck('GET returns identical bytes',g.status===200&&Buffer.concat(chunks).equals(data));
 const rg=await s3.open('t/one.bin','bytes=2-5');const c2=[];await new Promise(r=>{rg.stream.on('data',x=>c2.push(x));rg.stream.on('end',r);});ck('range GET → 206 with the exact slice and Content-Range',rg.status===206&&Buffer.concat(c2).toString()==='2345'&&rg.contentRange==='bytes 2-5/16');
 ck('HEAD reports the size; a missing key is null (not an error)',(await s3.head('t/one.bin')).size===16&&(await s3.open('t/missing.bin'))===null&&(await s3.head('t/missing.bin'))===null);
 await s3.put('backups/a.db',Buffer.from('x'),'a/b');ck('list by prefix works',JSON.stringify(await s3.list('backups/'))===JSON.stringify(['backups/a.db'])&&(await s3.list('')).length===2);
 await s3.remove('t/one.bin');await s3.remove('t/one.bin');ck('DELETE removes the object (and deleting twice is harmless)',!bx.objects.has('t/one.bin'));
 const bad=makeS3(Object.assign({},c,{secretAccessKey:'wrong-secret'}));let e1='';try{await bad.put('x.bin',data,'a/b');}catch(e){e1=e.message;}ck('a wrong secret is refused by the bucket (403) and reported — never swallowed',/HTTP 403/.test(e1),e1);
 let e2='';try{makeS3(Object.assign({},c,{allowHttp:false}));}catch(e){e2=e.message;}ck('an http:// endpoint is rejected unless explicitly allowed for tests',/must be https/.test(e2));
 ck('every request the client made was signed',bx.log.every(x=>x.signed||x.key==='x.bin'));}finally{bx.close();}}
group('2. server in s3 mode — uploads, authorisation, ranges, privacy');
const bx=await startS3box(),mbx=await startMailbox();let S=await start({mail:mbx,env:bx.env()});
try{const seed=await seedMarket(S,2),P=seed.ids,seller=seed.seller,adm=seed.admin;await adm.r('PUT','/api/admin/settings',{ip_burst_limit:100});
 const dirUp=path.join(S.dir,'data','uploads');const rows=qa(S,'SELECT * FROM property_media ORDER BY id');
 ck('startup log names the bucket as the storage backend',/storage: s3 bucket "aurum-test"/.test(S.log));
 ck('every upload went to the bucket: one object per media row, same key as the database, same bytes and content type',bx.objects.size===rows.length&&rows.every(r=>bx.objects.has(r.file)&&bx.objects.get(r.file).body.length===r.size&&bx.objects.get(r.file).type==='image/png'),[bx.objects.size,rows.length]);
 ck('nothing was written to the volume uploads folder',fs.readdirSync(dirUp).length===0);ck('the bucket saw ONLY signed requests from the app',bx.unsigned===0&&bx.log.every(x=>x.signed));
 const det=(await seller.r('GET','/api/owner/properties/'+P[0])).j.property;const [cover,second]=det.media.filter(m=>m.kind==='photo');
 const b=await eligibleBuyer(S,mbx,'bucket-buyer@example.test','Bucket Buyer'),anon=new Cl(S);const get=(cl,id,h)=>raw(S,'GET','/media/'+id,Object.assign({cookie:cl.c},h||{}));
 let r=await get(anon,cover.id);ck('anonymous: the marketplace cover photo is public (bytes identical to the upload)',r.s===200&&r.b.equals(png('c1')),r.s);
 ck('anonymous: any other photo is NOT served',(await get(anon,second.id)).s===404);
 ck('a verified buyer who has not opened the property cannot read the other photo',(await get(b.cl,second.id)).s===404);
 await b.cl.r('GET','/api/market/properties/'+P[0]);r=await get(b.cl,second.id);
 ck('after using a free view the buyer gets the photo — streamed through the app',r.s===200&&r.b.equals(png('d1'))&&r.h['content-type']==='image/png'&&r.h['cache-control']==='private, no-store'&&r.h['accept-ranges']==='bytes'&&!r.h.location);
 r=await get(b.cl,second.id,{Range:'bytes=0-3'});ck('Range request → 206 with the right slice and Content-Range (video seeking works)',r.s===206&&r.b.equals(png('d1').subarray(0,4))&&r.h['content-range']==='bytes 0-3/'+png('d1').length,[r.s,r.h['content-range']]);
 r=await get(b.cl,second.id,{Range:'bytes=-5'});ck('suffix range works',r.s===206&&r.b.equals(png('d1').subarray(-5)));
 r=await get(b.cl,second.id,{Range:'bytes=99999-'});ck('an unsatisfiable range → 416',r.s===416);
 r=await get(b.cl,second.id,{Range:'bytes=0-1,5-9; evil'});ck('a malformed Range header is ignored (full file), never forwarded to the bucket',r.s===200&&r.b.equals(png('d1')));
 r=await raw(S,'HEAD','/media/'+second.id,{cookie:b.cl.c});ck('HEAD works and carries no body',r.s===200&&r.b.length===0);
 const sc=await seller.up(P[0],'scanphoto','scan.png',png('scan'));ck('seller uploads a PRIVATE room-scan photo',sc.s===201&&bx.objects.size===rows.length+1);
 ck('private scan media: seller 200, admin 200',(await get(seller,sc.j.media.id)).b.equals(png('scan'))&&(await get(adm,sc.j.media.id)).s===200);
 ck('private scan media: NOT the buyer who owns a free view of that property, NOT anonymous',(await get(b.cl,sc.j.media.id)).s===404&&(await get(anon,sc.j.media.id)).s===404);
 const dr=(await seller.r('POST','/api/owner/properties',{name:'Draft Home',type:'House',location:'Bath',area:70,description:'A draft that must stay private until approved.'})).j.property;const du=await seller.up(dr.id,'photo','draft.png',png('draft'));
 ck('a draft property\'s photo is never served to buyers or visitors, even though it sits in the bucket',(await get(b.cl,du.j.media.id)).s===404&&(await get(anon,du.j.media.id)).s===404&&(await get(seller,du.j.media.id)).s===200);
 const leakRe=new RegExp('127\\.0\\.0\\.1:'+bx.port+'|x-amz|aurum-test|X-Amz','i');const texts=[];
 for(const [cl,p] of [[b.cl,'/api/market/properties'],[b.cl,'/api/market/properties/'+P[0]],[seller,'/api/owner/properties/'+P[0]],[adm,'/api/admin/properties'],[anon,'/'],[anon,'/js/market.js'],[anon,'/js/portal.js']]){const rr=await raw(S,'GET',p,{cookie:cl.c});texts.push(rr.b.toString());}
 ck('no API response or page ever contains the bucket address, bucket name or signature parameters',texts.every(t=>!leakRe.test(t)),texts.map(t=>leakRe.test(t)));
 {const before=bx.unsigned,u=await new Promise(res=>require('http').get(bx.url+'/aurum-test/'+rows[0].file,x=>{x.resume();res(x.statusCode);}).on('error',()=>res(0)));ck('the bucket itself refuses an UNSIGNED request (private by construction)',u===403&&bx.unsigned===before+1,u);}
 ck('a tampered database key (../) never reaches the bucket and never serves a file',await (async()=>{const d=new DatabaseSync(S.db);d.prepare('UPDATE property_media SET file=? WHERE id=?').run('../../etc/passwd',second.id);d.close();const x=await get(seller,second.id);const d2=new DatabaseSync(S.db);d2.prepare('UPDATE property_media SET file=? WHERE id=?').run(rows.find(z=>z.id===second.id).file,second.id);d2.close();return (x.s===404||x.s===502)&&!bx.log.some(l=>l.key.includes('..'));})());
 bx.failNext(1,500,'GET');r=await get(b.cl,second.id);ck('bucket outage on read → clean 502, nothing leaked, and it recovers',r.s===502&&!leakRe.test(r.b.toString())&&(await get(b.cl,second.id)).s===200,[r.s,r.b.toString().slice(0,100)]);
 {const n0=qa(S,'SELECT * FROM property_media').length,o0=bx.objects.size;bx.failNext(1,500,'PUT');const x=await seller.up(dr.id,'photo','fail.png',png('fail'));await sleep(100);ck('bucket outage on upload → the API reports an error and NO database row or object is created',x.s>=500&&qa(S,'SELECT * FROM property_media').length===n0&&bx.objects.size===o0,x.s);}
 {const k=qa(S,'SELECT file FROM property_media WHERE id=?',du.j.media.id)[0].file;ck('(draft photo is in the bucket before deletion)',bx.objects.has(k));const dd=await seller.r('DELETE','/api/owner/media/'+du.j.media.id);await sleep(300);ck('deleting a media file removes the object from the bucket',dd.s===200&&!bx.objects.has(k));
  const du2=await seller.up(dr.id,'photo','draft2.png',png('draft2'));const k2=qa(S,'SELECT file FROM property_media WHERE id=?',du2.j.media.id)[0].file;await seller.r('DELETE','/api/owner/properties/'+dr.id);await sleep(300);ck('deleting a property removes its objects too',!bx.objects.has(k2)&&qa(S,'SELECT * FROM property_media WHERE property_id=?',dr.id).length===0);}
 ck('the approval rules still hold: media of an UNAPPROVED edit is not served to buyers',await (async()=>{await adm.r('PUT','/api/admin/settings',{listing_approval:'manual'});const up=await seller.up(P[1],'photo','pending-edit.png',png('pending-edit'));const x=up.s===201?await get(b.cl,up.j.media.id):{s:0};await adm.r('PUT','/api/admin/settings',{listing_approval:'auto'});return up.s===201&&x.s===404;})());
}finally{await S.stop();}
group('3. upload size cap (memory protection)');
{const S2=await start({env:{MAX_UPLOAD_MB:'0.001'}});try{const sd=await seedMarket(S2,0);const p=(await sd.seller.r('POST','/api/owner/properties',{name:'Cap Test',type:'House',location:'Bath',area:70,description:'Used to test the upload size cap.'})).j.property;
 ck('MAX_UPLOAD_MB caps the size of one upload (413) but small files still work',(await sd.seller.up(p.id,'photo','big.png',Buffer.concat([png('x'),Buffer.alloc(3000)]))).s===413&&(await sd.seller.up(p.id,'photo','small.png',png('small'))).s===201);}finally{await S2.stop();}}
group('4. existing local files: served, copied (never deleted), then served from the bucket');
{const bx2=await startS3box();let L=await start({});const sd=await seedMarket(L,1);const dir=L.dir,port=L.port;const media=qa(L,'SELECT id,file,size FROM property_media ORDER BY id');const cover=media[0],other=media[1];await L.stop();
 const upDir=path.join(dir,'data','uploads');const orig=media.map(m=>fs.readFileSync(path.join(upDir,m.file)));ck('fixture: files uploaded under the LOCAL driver exist on disk',media.length===2&&orig.every(x=>x.length>0));
 const L2=await start({dir,port,env:bx2.env()});try{const a=new Cl(L2);await a.r('POST','/api/auth/login',{role:'owner',email:'sally@example.test',password:'Secret123'});
  ck('s3 mode with NOT-yet-migrated files: they are still served (local fallback)',(await raw(L2,'GET','/media/'+cover.id,{cookie:a.c})).b.equals(orig[0])&&bx2.objects.size===0);
  const env={DATA_DIR:path.join(dir,'data'),...bx2.env()};let r=await sh('migrate-uploads.js',env,['--dry-run']);ck('--dry-run reports what it WOULD copy and copies nothing',r.status===0&&/would copy/.test(r.stdout)&&bx2.objects.size===0,r.stdout+r.stderr);
  r=await sh('migrate-uploads.js',env);ck('migration copies every file to the bucket, verified by size',r.status===0&&bx2.objects.size===2&&media.every((m,i)=>bx2.objects.has(m.file)&&bx2.objects.get(m.file).body.equals(orig[i])),r.stdout+r.stderr);
  ck('…and NOTHING was deleted or changed locally',media.every((m,i)=>fs.existsSync(path.join(upDir,m.file))&&fs.readFileSync(path.join(upDir,m.file)).equals(orig[i]))&&/Local files were NOT touched/.test(r.stdout));
  r=await sh('migrate-uploads.js',env);ck('re-running is safe: everything is skipped as already present',r.status===0&&/copied: 0/.test(r.stdout)&&/already in bucket: 2/.test(r.stdout),r.stdout);
  bx2.objects.get(cover.file).body=Buffer.concat([Buffer.from('FROM-BUCKET:'),orig[0]]);const via=await raw(L2,'GET','/media/'+cover.id,{cookie:a.c});ck('once migrated, the bucket copy is the one served',via.b.subarray(0,12).toString()==='FROM-BUCKET:');
  bx2.objects.get(cover.file).body=orig[0];bx2.objects.delete(other.file);const gone=await sh('migrate-uploads.js',env);ck('a file missing from the bucket is re-copied from local on the next run',gone.status===0&&bx2.objects.has(other.file)&&/copied: 1/.test(gone.stdout));
  ck('seller deleting a file removes it from BOTH the bucket and the old local copy',await (async()=>{const p=(await a.r('POST','/api/owner/properties',{name:'Del',type:'House',location:'Bath',area:70,description:'Delete test for the fallback copy.'})).j.property;const up=await a.up(p.id,'photo','d.png',png('del'));const k=qa(L2,'SELECT file FROM property_media WHERE id=?',up.j.media.id)[0].file;fs.writeFileSync(path.join(upDir,k),png('del'));await a.r('DELETE','/api/owner/media/'+up.j.media.id);await sleep(300);return !bx2.objects.has(k)&&!fs.existsSync(path.join(upDir,k));})());
 }finally{await L2.stop();bx2.close();}}
group('5. bucket check, backups to the bucket, restore from the bucket');
{const bx3=await startS3box();const env=bx3.env();let r=await sh('check-storage.js',env);ck('scripts/check-storage.js passes against a correctly private bucket (write, read-back, range, unsigned refused, delete)',r.status===0&&/PASS  UNSIGNED request is refused/.test(r.stdout)&&/Storage OK/.test(r.stdout)&&bx3.objects.size===0,r.stdout+r.stderr);
 r=await sh('check-storage.js',Object.assign({},env,{S3_SECRET_ACCESS_KEY:'wrong'}));ck('…and fails loudly with the wrong credentials',r.status===1&&/FAIL/.test(r.stdout));
 const mb2=await startMailbox();let S3=await start({mail:mb2,env:Object.assign({BACKUP_INTERVAL_HOURS:'0.0002',BACKUP_FIRST_DELAY_MS:'300',BACKUP_KEEP:'3'},env)});
 try{const sd=await seedMarket(S3,1);await sleep(3000);const keys=[...bx3.objects.keys()].filter(k=>k.startsWith('backups/aurum-'));ck('scheduled backups are copied to the bucket under backups/',keys.length>=1,keys);
  const tmpf=path.join(os.tmpdir(),'aurum-bk-'+Date.now()+'.db');fs.writeFileSync(tmpf,bx3.objects.get(keys[keys.length-1]).body);const info=backup.inspect(tmpf);ck('the bucket copy is a valid, complete database',info.integrity==='ok'&&info.version===7&&info.counts.users>=2);fs.rmSync(tmpf,{force:true});
  const data=path.join(S3.dir,'data');r=await sh('backup.js',Object.assign({DATA_DIR:data,BACKUP_KEEP:'5'},env));ck('scripts/backup.js also copies to the bucket',r.status===0&&/copied to the bucket as backups\/aurum-/.test(r.stdout),r.stdout+r.stderr);
  bx3.failNext(9,500,'PUT');r=await sh('backup.js',Object.assign({DATA_DIR:data,BACKUP_KEEP:'5'},env));ck('a bucket outage during backup: exit code 2, says the snapshot is still safe on the volume',r.status===2&&/snapshot is safe on the volume/.test(r.stderr),r.stdout+r.stderr);bx3.failNext(0);
  await S3.stop();const DB=S3.db;const C0=backup.inspect(DB).counts;const key=[...bx3.objects.keys()].filter(k=>k.startsWith('backups/aurum-')).sort().pop();
  {const d=new DatabaseSync(DB);d.exec("DELETE FROM users WHERE email='sally@example.test'");d.close();}ck('disaster: the seller account is gone',backup.inspect(DB).counts.users<C0.users);
  r=await sh('restore.js',{DATA_DIR:data,...env},['s3:'+key,'--yes']);ck('restore FROM THE BUCKET succeeds',r.status===0&&/done\./.test(r.stdout),r.stdout+r.stderr);
  ck('…the database is back (seller account and listings restored), the broken copy was kept',backup.inspect(DB).counts.users>=C0.users-0&&q1(S3,"SELECT COUNT(*) c FROM users WHERE email='sally@example.test'").c===1&&fs.readdirSync(path.join(data,'replaced')).length===1);
  r=await sh('restore.js',{DATA_DIR:data,...env},['s3:backups/does-not-exist.db','--yes']);ck('restore from a missing bucket key fails cleanly',r.status===1&&/Not found in the bucket/.test(r.stderr));
 }finally{await S3.stop();mb2.close();bx3.close();}}
mbx.close();bx.close();
console.log('\n========================================\nPASS '+pass+'   FAIL '+fail);if(fail){console.log('Failed checks:\n  - '+failures.join('\n  - '));process.exit(1);}
})().catch(e=>{console.error('TEST HARNESS ERROR',e);process.exit(2);});
