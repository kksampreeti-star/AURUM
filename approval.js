/* AURUM listing-approval regression tests.   Run:  node tests/approval.js
   Starts a throw-away server (temp data dir, random port, DEFAULT environment) and drives the real HTTP API.
   Covers: initial submission, admin approval, editing an approved listing (description / price / images / 3D designs),
   public visibility during re-review, version history, rejected changes, unpublish→edit→republish, admin take-down,
   stale-review protection, mass-assignment and unauthorised approval attempts. */
const {startMailbox}=require('./mailbox');
const http=require('http'),fs=require('fs'),os=require('os'),path=require('path'),{spawn}=require('child_process'),{DatabaseSync}=require('node:sqlite');
const ROOT=path.resolve(__dirname,'..');let pass=0,fail=0;const failures=[];const group=n=>console.log('\n— '+n);
const ck=(name,cond,info)=>{if(cond)pass++;else{fail++;failures.push(name);console.log('  FAIL  '+name+(info!==undefined?'  '+JSON.stringify(info).slice(0,240):''));}};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const png=n=>{const b=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');return Buffer.concat([b,Buffer.from(String(n||''))]);};   // distinct bytes per image
let MB=null;

async function start(extraEnv){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aurum-appr-'));const port=5300+Math.floor(Math.random()*600);const env=Object.assign({},process.env);['AURUM_ENV','TRUST_PROXY','STRIPE_SECRET_KEY','GOOGLE_CLIENT_ID'].forEach(k=>delete env[k]);
 Object.assign(env,{PORT:String(port),DATA_DIR:path.join(dir,'data'),ADMIN_EMAIL:'admin@example.test',ADMIN_PASSWORD:'AdminPass1',RESEND_API_KEY:MB.key,RESEND_API_URL:MB.url,MAIL_FROM:'AURUM <no-reply@aurum.test>',BASE_URL:'http://127.0.0.1:'+port},extraEnv||{});
 const p=spawn(process.execPath,['server.js'],{cwd:process.env.SERVER_DIR||ROOT,env});let log='';p.stdout.on('data',d=>log+=d);p.stderr.on('data',d=>log+=d);
 for(let i=0;i<60&&!/AURUM server/.test(log);i++)await sleep(100);if(!/AURUM server/.test(log))throw new Error('server failed to start:\n'+log);
 return {port,dir,db:path.join(dir,'data','aurum.db'),uploads:path.join(dir,'data','uploads'),proc:p,stop(){try{p.kill();}catch(e){}}};}
const raw=(S,m,p,h,b)=>new Promise(res=>{const rq=http.request({host:'127.0.0.1',port:S.port,method:m,path:p,headers:h||{},agent:false},r=>{const ch=[];r.on('data',c=>ch.push(c));r.on('end',()=>res({s:r.statusCode,h:r.headers,b:Buffer.concat(ch)}));});rq.on('error',e=>res({s:0,h:{},b:Buffer.from(String(e.message))}));if(b)rq.write(b);rq.end();});
class Cl{constructor(S){this.S=S;this.c='';}
 async r(m,p,b){const o=await raw(this.S,m,p,{'Content-Type':'application/json',cookie:this.c},b===undefined?null:JSON.stringify(b));const sc=o.h['set-cookie'];if(sc)this.c=sc[0].split(';')[0];let j=null;try{j=JSON.parse(o.b.toString());}catch(e){}return {s:o.s,j};}
 async up(pid,kind,name,buf){const o=await raw(this.S,'POST','/api/owner/properties/'+pid+'/media?kind='+kind,{cookie:this.c,'X-Filename':encodeURIComponent(name),'Content-Length':buf.length},buf);let j=null;try{j=JSON.parse(o.b.toString());}catch(e){}return {s:o.s,j};}
 async get(p){return (await raw(this.S,'GET',p,{cookie:this.c})).s;}}
(async()=>{
MB=await startMailbox();const S=await start();const dbh=()=>new DatabaseSync(S.db);
const admin=new Cl(S),seller=new Cl(S),other=new Cl(S),buyer=new Cl(S),buyer2=new Cl(S),anon=new Cl(S);let r;
try{
await admin.r('POST','/api/auth/login',{role:'admin',email:'admin@example.test',password:'AdminPass1'});
await seller.r('POST','/api/auth/register',{role:'owner',name:'Sally Seller',email:'sally@example.test',password:'Secret123'});await other.r('POST','/api/auth/register',{role:'owner',name:'Other Seller',email:'other@example.test',password:'Secret123'});
await buyer.r('POST','/api/auth/register',{role:'buyer',name:'Bea Buyer',email:'bea@example.test',password:'Secret123'});await buyer2.r('POST','/api/auth/register',{role:'buyer',name:'Cal Buyer',email:'cal@example.test',password:'Secret123'});
for(const e of ['bea@example.test','cal@example.test'])await raw(S,'POST','/api/auth/verify',{'Content-Type':'application/json'},Buffer.from(JSON.stringify({token:MB.tokenFor(e)})));   // buyers verify through the (mock) email, like real users
const live=async()=>{const rr=await buyer.r('GET','/api/market/properties/'+P.id);return rr;};
const card=async()=>{const rr=await anon.r('GET','/api/market/properties');return rr.j.properties.find(x=>x.id===P.id);};
const rev=async(who)=> (await (who||seller).r('GET','/api/'+(who===admin?'admin':'owner')+'/properties/'+P.id+'/revisions')).j.revisions;
const review=async()=>(await admin.r('GET','/api/admin/properties/'+P.id+'/review')).j;
const approve=async(rv,extra)=>admin.r('POST','/api/admin/properties/'+P.id+'/approve',Object.assign({revision_id:rv.pending.id,hash:rv.pending.hash},extra||{}));
let P;
group('defaults');
ck('default approval mode is MANUAL (secure by default)',(await admin.r('GET','/api/admin/settings')).j.settings.listing_approval==='manual');
group('1. initial submission');
r=await seller.r('POST','/api/owner/properties',{name:'Harbour Flat',type:'Apartment',location:'Bristol',area:82,bedrooms:2,bathrooms:1,price:'£250,000',description:'ORIGINAL description of a bright flat overlooking the harbour.',amenities:'Lift, Balcony'});P=r.j.property;
ck('new listing starts as draft with no revision',P.status==='draft'&&P.revision.history.length===0);
const cover=(await seller.up(P.id,'photo','cover.png',png('cover'))).j.media.id,plan=(await seller.up(P.id,'plan','plan.png',png('plan'))).j.media.id;
r=await seller.r('POST','/api/owner/properties/'+P.id+'/publish');ck('publish → PENDING (not live)',r.s===200&&r.j.property.status==='pending'&&r.j.property.revision.pending&&r.j.property.revision.pending.kind==='initial'&&r.j.property.revision.live===null,r.j&&r.j.property&&r.j.property.status);
ck('exactly one pending revision (v1)',(await rev()).length===1&&(await rev())[0].status==='pending'&&(await rev())[0].version===1);
r=await seller.r('POST','/api/owner/properties/'+P.id+'/publish');ck('re-submitting is idempotent (still one pending revision)',r.s===200&&(await rev()).filter(x=>x.status==='pending').length===1);
ck('pending listing is NOT in the marketplace',!(await card()));ck('pending listing details 404 for buyers',(await buyer.r('GET','/api/market/properties/'+P.id)).s===404);ck('pending listing cover photo 404 for the public',await anon.get('/media/'+cover)===404);
group('2. unauthorised approval attempts');
const rv0=await review();
for(const [who,name,exp] of [[seller,'seller',403],[other,'another seller',403],[buyer,'buyer',403],[anon,'anonymous',401]]){for(const act of ['approve','reject','unpublish']){r=await who.r('POST','/api/admin/properties/'+P.id+'/'+act,{revision_id:rv0.pending.id,hash:rv0.pending.hash,reason:'x'});ck(name+' cannot '+act+' → '+exp,r.s===exp,r.s);}}
ck('seller cannot read the admin review endpoint',(await seller.r('GET','/api/admin/properties/'+P.id+'/review')).s===403);
r=await seller.r('POST','/api/owner/properties/'+P.id+'/approve',{});ck('there is no seller-side approve route',r.s===404);
r=await seller.r('PUT','/api/owner/properties/'+P.id,{name:'Harbour Flat',type:'Apartment',location:'Bristol',area:82,bedrooms:2,bathrooms:1,price:'£250,000',description:'ORIGINAL description of a bright flat overlooking the harbour.',amenities:'Lift, Balcony',status:'published',live_revision_id:1,pending_revision_id:null,admin_hold:0,resubmit_required:0,approved:true,published_at:1,total_views:999});
ck('mass-assignment: status/live_revision/approval fields in a PUT body are ignored',r.s===200&&r.j.property.status==='pending'&&r.j.property.revision.live===null&&r.j.property.total_views===0,r.j&&r.j.property&&r.j.property.status);
r=await seller.r('POST','/api/owner/properties',{name:'Sneaky',type:'House',location:'X',area:50,description:'Created with a forged status field in the body.',status:'published',live_revision_id:1});ck('mass-assignment on create: still a draft',r.j.property.status==='draft'&&r.j.property.revision.live===null);
ck('still not public after the forged requests',!(await card()));
group('3. admin approval');
r=await admin.r('POST','/api/admin/properties/'+P.id+'/approve',{});ck('approve without naming the revision → 409',r.s===409,r.s);
r=await admin.r('POST','/api/admin/properties/'+P.id+'/approve',{revision_id:rv0.pending.id,hash:'deadbeef'});ck('approve with a wrong hash → 409',r.s===409);
r=await approve(rv0);ck('approve the reviewed revision → 200',r.s===200,r.j);
ck('property is live: marketplace lists it',!!(await card())&&(await card()).name==='Harbour Flat');
r=await live();ck('buyer sees the approved details',r.s===200&&/ORIGINAL/.test(r.j.property.data.description)&&r.j.property.data.price==='£250,000',r.s);
ck('revision v1 is approved with the admin as reviewer',(await rev())[0].status==='approved'&&(await rev())[0].reviewer==='Administrator');
ck('buyer can load approved images',await buyer.get('/media/'+cover)===200&&await buyer.get('/media/'+plan)===200);
r=await admin.r('POST','/api/admin/properties/'+P.id+'/approve',{revision_id:rv0.pending.id,hash:rv0.pending.hash});ck('re-approving the same revision is refused',r.s===400);
group('4. editing the DESCRIPTION of an approved listing');
const NEWDESC='CHANGED description — this wording has not been reviewed by anyone yet.';
r=await seller.r('PUT','/api/owner/properties/'+P.id,{name:'Harbour Flat',type:'Apartment',location:'Bristol',area:82,bedrooms:2,bathrooms:1,price:'£250,000',description:NEWDESC,amenities:'Lift, Balcony'});
ck('listing stays published but a change is now PENDING (v2)',r.j.property.status==='published'&&r.j.property.revision.live===1&&r.j.property.revision.pending&&r.j.property.revision.pending.version===2&&r.j.property.revision.pending.kind==='change',r.j.property.revision);
r=await live();ck('PUBLIC still shows the previously approved description',/ORIGINAL/.test(r.j.property.data.description)&&!/CHANGED/.test(JSON.stringify(r.j.property)));
ck("seller's own working copy shows the new description",(await seller.r('GET','/api/owner/properties/'+P.id)).j.property.data.description===NEWDESC);
let rv=await review();ck('admin review shows a diff containing the description',rv.diff.some(d=>d.kind==='field'&&d.field==='description'&&/ORIGINAL/.test(d.before)&&/CHANGED/.test(d.after)));ck('admin review exposes the live and pending versions side by side',/ORIGINAL/.test(rv.live.data.description)&&/CHANGED/.test(rv.pending.snapshot.data.description));
group('5. editing the PRICE');
const pend2=rv.pending.id;r=await seller.r('PUT','/api/owner/properties/'+P.id,{name:'Harbour Flat',type:'Apartment',location:'Bristol',area:82,bedrooms:2,bathrooms:1,price:'£1',description:NEWDESC,amenities:'Lift, Balcony'});
ck('a second edit refreshes the SAME pending revision (no duplicates)',r.j.property.revision.pending.id===pend2&&(await rev()).filter(x=>x.status==='pending').length===1);
ck('public price is still the approved price',(await card()).price==='£250,000'&&(await live()).j.property.data.price==='£250,000');
rv=await review();ck('diff now lists price and description',rv.diff.some(d=>d.field==='price'&&d.before==='£250,000'&&d.after==='£1')&&rv.diff.some(d=>d.field==='description'));
const hashBefore=rv.pending.hash;
group('6. editing IMAGES');
const newPhoto=(await seller.up(P.id,'photo','new-cover.png',png('new'))).j.media.id;
ck('new image is NOT visible to the public while pending',await anon.get('/media/'+newPhoto)===404&&await buyer.get('/media/'+newPhoto)===404);
ck('seller can see their own new image',await seller.get('/media/'+newPhoto)===200);
const nFilesBefore=fs.readdirSync(S.uploads).length;r=await seller.r('DELETE','/api/owner/media/'+cover);ck('deleting the live cover is accepted',r.s===200);
ck('…but the approved cover is STILL served to the public (soft delete)',await anon.get('/media/'+cover)===200&&await buyer.get('/media/'+cover)===200);
ck('…and its file is still on disk',fs.readdirSync(S.uploads).length===nFilesBefore);
ck('…and the marketplace card still uses the approved cover',(await card()).cover==='/media/'+cover);
ck("working copy no longer lists the deleted image",!(await seller.r('GET','/api/owner/properties/'+P.id)).j.property.media.some(m=>m.id===cover));
rv=await review();ck('diff shows the added and removed images',rv.diff.some(d=>d.kind==='media-added'&&d.media.id===newPhoto)&&rv.diff.some(d=>d.kind==='media-removed'&&d.media.id===cover));ck('admin can open the pending image to review it',await admin.get('/media/'+newPhoto)===200);
group('7. editing 3D designs / rooms');
const rid=(await seller.r('POST','/api/owner/properties/'+P.id+'/rooms',{name:'Living',spec:{kind:'Living room',width:5,depth:4,height:2.7,doors:[{wall:'s',pos:1,width:.9}],windows:[]}})).j.room.id;await seller.r('PUT','/api/owner/rooms/'+rid+'/designs',{designs:[{style:'minimal',data:{furn:[['sofa',1,1,3,2,'s',{}]]}}]});
ck('public view shows NO 3D rooms yet (not approved)',(await live()).j.property.rooms.length===0&&!(await card()).has3d);
rv=await review();ck('diff lists the new room',rv.diff.some(d=>d.kind==='room-added'&&d.room==='Living'));
group('8. stale-review protection (changed after the admin opened it)');
ck('pending hash changed since the earlier review',rv.pending.hash!==hashBefore);
const stale=rv.pending;await seller.r('PUT','/api/owner/properties/'+P.id,{name:'Harbour Flat',type:'Apartment',location:'Bristol',area:82,bedrooms:2,bathrooms:1,price:'£300,000',description:NEWDESC,amenities:'Lift, Balcony'});
r=await admin.r('POST','/api/admin/properties/'+P.id+'/approve',{revision_id:stale.id,hash:stale.hash});ck('approving a version that changed after review → 409',r.s===409);
ck('nothing changed publicly after the refused approval',(await card()).price==='£250,000');
group('9. approving the re-review');
rv=await review();r=await approve(rv,{note:'Looks fine'});ck('admin approves v2',r.s===200);
ck('NOW the public sees the new price / description / cover',(await card()).price==='£300,000'&&/CHANGED/.test((await live()).j.property.data.description)&&(await card()).cover==='/media/'+newPhoto,await card());
ck('3D room is public after approval',(await live()).j.property.rooms.length===1&&(await card()).has3d);
ck('replaced cover is now unreachable and its file was cleaned up',await anon.get('/media/'+cover)===404&&await buyer.get('/media/'+cover)===404&&await seller.get('/media/'+cover)===404);
ck('floor plan (unchanged) still public',await buyer.get('/media/'+plan)===200);
const hist=await rev();ck('history: v1 superseded, v2 approved, newest first',hist.length===2&&hist[0].version===2&&hist[0].status==='approved'&&hist[0].review_note==='Looks fine'&&hist[1].version===1&&hist[1].status==='superseded',hist);
ck('admin sees the same history',(await rev(admin)).length===2);
ck('only one approved revision per listing (DB-enforced)',(()=>{const d=dbh();let ok=false;try{d.prepare("INSERT INTO property_revisions(property_id,version,kind,status,snapshot,hash,created,updated) VALUES(?,99,'change','approved','{}','x',1,1)").run(P.id);}catch(e){ok=/UNIQUE/i.test(e.message);}d.close();return ok;})());
ck('only one pending revision per listing (DB-enforced)',(()=>{const d=dbh();let ok=false;try{d.prepare("INSERT INTO property_revisions(property_id,version,kind,status,snapshot,hash,created,updated) VALUES(?,98,'change','pending','{}','x',1,1)").run(P.id);d.prepare("INSERT INTO property_revisions(property_id,version,kind,status,snapshot,hash,created,updated) VALUES(?,97,'change','pending','{}','x',1,1)").run(P.id);}catch(e){ok=/UNIQUE/i.test(e.message);}d.prepare("DELETE FROM property_revisions WHERE version IN (97,98)").run();d.close();return ok;})());
group('10. rejected change keeps the approved version live');
r=await seller.r('PUT','/api/owner/properties/'+P.id,{name:'Harbour Flat',type:'Apartment',location:'Bristol',area:82,bedrooms:2,bathrooms:1,price:'£300,000',description:'MISLEADING claim: guaranteed 30% returns, no checks needed at all.',amenities:'Lift, Balcony'});
rv=await review();ck('v3 pending',rv.pending&&rv.pending.version===3);
r=await admin.r('POST','/api/admin/properties/'+P.id+'/reject',{revision_id:rv.pending.id,hash:rv.pending.hash,reason:''});ck('reject needs a reason',r.s===400);
r=await admin.r('POST','/api/admin/properties/'+P.id+'/reject',{revision_id:rv.pending.id,hash:rv.pending.hash,reason:'Misleading financial claim'});ck('admin rejects v3',r.s===200);
ck('approved v2 is STILL what the public sees',!/MISLEADING/.test(JSON.stringify((await live()).j.property))&&/CHANGED/.test((await live()).j.property.data.description));
r=await seller.r('GET','/api/owner/properties/'+P.id);ck('seller sees status published, no pending, rejection note + resubmit flag',r.j.property.status==='published'&&!r.j.property.revision.pending&&r.j.property.revision.resubmit_required&&r.j.property.revision.rejection.note==='Misleading financial claim',r.j.property.revision);
await seller.r('PUT','/api/owner/properties/'+P.id,{name:'Harbour Flat',type:'Apartment',location:'Bristol',area:82,bedrooms:2,bathrooms:1,price:'£300,000',description:'Fixed description without the misleading claim, honest and plain.',amenities:'Lift, Balcony'});
ck('after a rejection edits do NOT auto-resubmit',!(await seller.r('GET','/api/owner/properties/'+P.id)).j.property.revision.pending);
r=await seller.r('POST','/api/owner/properties/'+P.id+'/publish');ck('explicit resubmit creates v4 pending',r.s===200&&r.j.property.revision.pending.version===4);
rv=await review();await approve(rv);ck('v4 approved and live',/Fixed description/.test((await live()).j.property.data.description)&&(await rev())[0].version===4&&(await rev())[0].status==='approved');
group('11. reverting an edit withdraws the pending revision');
const cur=(await seller.r('GET','/api/owner/properties/'+P.id)).j.property.data;
await seller.r('PUT','/api/owner/properties/'+P.id,Object.assign({},cur,{price:'£999'}));ck('edit creates v5 pending',(await seller.r('GET','/api/owner/properties/'+P.id)).j.property.revision.pending.version===5);
await seller.r('PUT','/api/owner/properties/'+P.id,Object.assign({},cur,{amenities:(cur.amenities||[]).join(', ')}));r=await seller.r('GET','/api/owner/properties/'+P.id);ck('putting the old content back withdraws the pending revision',!r.j.property.revision.pending&&(await rev()).find(x=>x.version===5).status==='withdrawn');
r=await seller.r('POST','/api/owner/properties/'+P.id+'/publish');ck('submitting with no changes is refused',r.s===400);
group('12. unpublish → edit → republish cannot bypass review');
await seller.r('POST','/api/owner/properties/'+P.id+'/unpublish');ck('unpublished: hidden from the marketplace',!(await card())&&(await buyer.r('GET','/api/market/properties/'+P.id)).s===404);
r=await seller.r('POST','/api/owner/properties/'+P.id+'/publish');ck('republishing UNCHANGED approved content goes live again without a new review',r.j.property.status==='published'&&!!(await card()));
await seller.r('POST','/api/owner/properties/'+P.id+'/unpublish');
await seller.r('PUT','/api/owner/properties/'+P.id,Object.assign({},cur,{amenities:(cur.amenities||[]).join(', '),description:'Edited WHILE unpublished to dodge the review, this text was never approved.'}));
r=await seller.r('POST','/api/owner/properties/'+P.id+'/publish');ck('republishing EDITED content → PENDING, not live',r.j.property.status==='pending'&&r.j.property.revision.pending.kind==='change');
ck('public cannot see the edited text or the listing meanwhile',!(await card())&&(await buyer.r('GET','/api/market/properties/'+P.id)).s===404);
rv=await review();await approve(rv);ck('after approval the edited text is live',/dodge the review/.test((await live()).j.property.data.description));
group('13. admin take-down cannot be undone by the seller');
r=await admin.r('POST','/api/admin/properties/'+P.id+'/unpublish',{});ck('admin takes the listing down',r.s===200&&!(await card()));
r=await seller.r('POST','/api/owner/properties/'+P.id+'/publish');ck('seller republishing unchanged content after an admin take-down → PENDING (needs admin)',r.j.property.status==='pending'&&!(await card()));
rv=await review();await approve(rv);ck('admin approval restores it',!!(await card()));
group('14. other sellers / buyers cannot touch the listing');
ck("other seller can't edit",(await other.r('PUT','/api/owner/properties/'+P.id,{name:'Hijack',type:'House',location:'x',area:1,description:'hijacked'})).s===404);ck("other seller can't submit/unpublish",(await other.r('POST','/api/owner/properties/'+P.id+'/publish')).s===404&&(await other.r('POST','/api/owner/properties/'+P.id+'/unpublish')).s===404);
ck("other seller can't delete media",(await other.r('DELETE','/api/owner/media/'+plan)).s===404);ck('buyer cannot use owner endpoints',(await buyer.r('PUT','/api/owner/properties/'+P.id,{name:'x'})).s===403);
ck('a seller cannot change the approval mode',(await seller.r('PUT','/api/admin/settings',{listing_approval:'auto'})).s===403);
group('15. bookings use the approved version');
r=await admin.r('GET','/api/admin/plans');
group('16. auto-approval mode is an ADMIN policy (and still versioned)');
await admin.r('PUT','/api/admin/settings',{listing_approval:'auto'});
await seller.r('PUT','/api/owner/properties/'+P.id,Object.assign({},(await seller.r('GET','/api/owner/properties/'+P.id)).j.property.data,{amenities:'Lift',price:'£777'}));
ck('in auto mode an edit goes live immediately…',(await card()).price==='£777');const h2=await rev();ck('…but it is still recorded as a new approved version with a policy note',h2[0].status==='approved'&&/Auto-approved/.test(h2[0].review_note)&&h2[1].status==='superseded',h2[0]);
await admin.r('PUT','/api/admin/settings',{listing_approval:'manual'});
await seller.r('PUT','/api/owner/properties/'+P.id,Object.assign({},(await seller.r('GET','/api/owner/properties/'+P.id)).j.property.data,{amenities:'Lift',price:'£555'}));ck('back in manual mode edits are held again',(await card()).price==='£777'&&!!(await seller.r('GET','/api/owner/properties/'+P.id)).j.property.revision.pending);
}finally{S.stop();MB.close();}
console.log('\n========================================\nPASS '+pass+'   FAIL '+fail);if(fail){console.log('Failed checks:\n  - '+failures.join('\n  - '));process.exit(1);}
})().catch(e=>{console.error('TEST HARNESS ERROR',e);process.exit(2);});
