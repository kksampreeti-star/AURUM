const {DatabaseSync}=require('node:sqlite');/* End-to-end marketplace test. Start a THROWAWAY server first:
     AURUM_ENV=development PORT=5199 DATA_DIR=./tmp-e2e ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD=AdminPass1 node server.js
   then:  BASE=http://localhost:5199 DB_PATH=./tmp-e2e/aurum.db node tests/e2e.js
   (The test sets TEST prices through the admin API and uses the sandbox payment gateway — no real money.) */
const B=process.env.BASE||'http://localhost:5199';const DB=process.env.DB_PATH||'./tmp-e2e/aurum.db';
let pass=0,fail=0;const ck=(n,c,x)=>{if(c)pass++;else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x));}};const step=n=>console.log('— '+n);
class C{constructor(){this.c='';}async r(m,p,b){const o={method:m,headers:{'Content-Type':'application/json',cookie:this.c}};if(b!==undefined)o.body=JSON.stringify(b);const r=await fetch(B+p,o);const sc=r.headers.get('set-cookie');if(sc)this.c=sc.split(';')[0];let j=null;try{j=await r.json();}catch(e){}return {s:r.status,j};}
 async media(p){const r=await fetch(B+p,{headers:{cookie:this.c}});return r.status;}
 async up(pid,kind,name,buf){const r=await fetch(B+'/api/owner/properties/'+pid+'/media?kind='+kind,{method:'POST',headers:{cookie:this.c,'X-Filename':name},body:buf});return {s:r.status,j:await r.json()};}}
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
const nextDay=(n)=>{const d=new Date(Date.now()+n*864e5);while(d.getUTCDay()===0)d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10);};
(async()=>{
/* buyers must verify their email before they receive a free view; in development mode the register response carries the link (no mail provider needed) */
const vf=async(cl,r)=>{const l=r&&r.j&&r.j.verification&&r.j.verification.devLink;if(!l)return;await cl.r('POST','/api/auth/verify',{token:l.split('/').pop()});};   // dev mode: the verification link is returned in the API response
const admin=new C(),seller=new C(),buyer=new C(),anon=new C();let r;
step('admin sets TEST prices (pricing is admin-editable; none ships by default)');
r=await anon.r('GET','/api/auth/config');ck('sandbox gateway on in dev',r.j.payments==='sandbox',r.j);
r=await admin.r('POST','/api/auth/login',{role:'admin',email:'admin@example.com',password:'AdminPass1'});ck('admin login',r.s===200,r);
await admin.r('PUT','/api/admin/settings',{listing_approval:'auto'});  /* this scenario tests the AUTO-approval policy explicitly (the default is manual) */
r=await admin.r('GET','/api/admin/plans');ck('plans exist but unpriced',r.j.plans.length===2&&r.j.plans.every(p=>!p.priced),r.j.plans);const [pm,pa]=r.j.plans;
let co=new C();await vf(co,await co.r('POST','/api/auth/register',{role:'buyer',name:'Zed',email:'zed@example.com',password:'Secret123'}));r=await co.r('POST','/api/subscription/checkout',{plan_id:pm.id});ck('cannot buy an unpriced plan',r.s===409,r);
r=await admin.r('PUT','/api/admin/plans/'+pm.id,{price:'9.99',currency:'usd'});ck('set monthly test price',r.s===200,r);r=await admin.r('PUT','/api/admin/plans/'+pa.id,{price:'99',currency:'usd'});ck('set annual test price',r.s===200);
step('1-3 seller registers, adds property, uploads photos + floor plan');
r=await seller.r('POST','/api/auth/register',{role:'owner',name:'Sally Seller',email:'sally@example.com',password:'Secret123',phone:'+44 7700 900200'});ck('seller register',r.s===201,r);const sellerId=r.j.user.id;ck('seller has code',/^S-\d{5}$/.test(r.j.user.code),r.j.user);
r=await seller.r('POST','/api/owner/properties',{name:'Harbour Flat',type:'Apartment',location:'Bristol',area:82,bedrooms:2,bathrooms:1,floor:'4',description:'A bright two-bedroom flat overlooking the harbour with a south balcony.',amenities:'Lift, Balcony, Parking',price:'TBD'});ck('create property',r.s===201,r);const A=r.j.property;ck('property id + code + seller id',A.id>0&&/^P-\d{5}$/.test(A.code)&&A.seller_id===sellerId,A);
r=await seller.r('POST','/api/owner/properties',{name:'Second House',type:'House',location:'Leeds',area:140,bedrooms:3,bathrooms:2,description:'A family house with a garden and a double garage in a quiet street.'});const Bp=r.j.property;
r=await seller.r('POST','/api/owner/properties',{name:'Hidden Draft',type:'House',location:'Leeds',area:100,description:'Never published draft listing.'});const Dr=r.j.property;
let u1=await seller.up(A.id,'photo','p1.png',png),u2=await seller.up(A.id,'photo','p2.png',png),u3=await seller.up(A.id,'plan','plan.png',png);ck('uploads',u1.s===201&&u2.s===201&&u3.s===201,[u1.s,u2.s,u3.s]);const cover=u1.j.media.id,second=u2.j.media.id,plan=u3.j.media.id;
await seller.up(Bp.id,'photo','b1.png',png);const bPhoto=await seller.up(Bp.id,'photo','b2.png',png);
const fillers=[];for(const [n,loc] of [['Filler Cottage','Bath'],['Filler Loft','York']]){const f=(await seller.r('POST','/api/owner/properties',{name:n,type:'House',location:loc,area:90,description:'A tidy home used to spend free views in the marketplace test.'})).j.property;await seller.up(f.id,'photo','f1.png',png);await seller.up(f.id,'photo','f2.png',png);fillers.push(f);}
step('4 generate three designs (room + variations saved server-side)');
r=await seller.r('POST','/api/owner/properties/'+A.id+'/rooms',{name:'Living',spec:{kind:'Living room',width:5,depth:4,height:2.7,doors:[{wall:'s',pos:1,width:.9}],windows:[{wall:'n',pos:2.5,width:1.8}]}});ck('room',r.s===201,r);const rid=r.j.room.id;
r=await seller.r('PUT','/api/owner/rooms/'+rid+'/designs',{designs:['luxury','minimal','european'].map(s=>({style:s,data:{furn:[['sofa',1,1,3,2,'s',{}]]}}))});ck('3 designs',r.j.room.designs.length===3,r);await seller.r('POST','/api/owner/rooms/'+rid+'/select',{style:'minimal'});
step('5-6 publish; buyer must not see drafts');for(const f of fillers)await seller.r('POST','/api/owner/properties/'+f.id+'/publish');
r=await seller.r('POST','/api/owner/properties/'+Bp.id+'/publish');ck('publish B',r.s===200&&r.j.property.status==='published',r);r=await seller.r('POST','/api/owner/properties/'+Dr.id+'/publish');ck('incomplete draft (no photo) cannot publish',r.s===400);const draftPhoto=await seller.up(Dr.id,'photo','d.png',png);
r=await seller.r('POST','/api/owner/properties/'+A.id+'/publish');ck('publish A',r.s===200&&r.j.property.status==='published',r);
await seller.r('POST','/api/auth/logout',{});r=await seller.r('GET','/api/auth/me');ck('seller logged out',!r.j.user);
step('7-8 buyer registers; marketplace shows published only');
r=await buyer.r('POST','/api/auth/register',{role:'buyer',name:'Bea Buyer',email:'bea@example.com',password:'Secret123',phone:'+44 7700 900300'});ck('buyer register',r.s===201);await vf(buyer,r);
r=await buyer.r('GET','/api/market/properties');const ids=r.j.properties.map(x=>x.id);ck('marketplace lists A and B',ids.includes(A.id)&&ids.includes(Bp.id),ids);ck('draft not listed',!ids.includes(Dr.id));ck('card has cover + 3d badge',r.j.properties.find(x=>x.id===A.id).cover==='/media/'+cover&&r.j.properties.find(x=>x.id===A.id).has3d);
ck('cards leak no description',!('description' in r.j.properties[0])&&!('data' in r.j.properties[0]));
r=await buyer.r('GET','/api/market/properties/'+Dr.id);ck('draft details blocked',r.s===404,r.s);ck('draft photo not served to buyer',(await buyer.media('/media/'+draftPhoto.j.media.id))===404);
ck('cover photo public (preview)',(await anon.media('/media/'+cover))===200);ck('non-cover photo hidden before viewing',(await buyer.media('/media/'+second))===404);ck('floor plan hidden before viewing',(await buyer.media('/media/'+plan))===404);
step('9 first property consumes the free view');
r=await buyer.r('GET','/api/market/properties/'+A.id);ck('first view allowed',r.s===200&&r.j.property.data.description.length>10,r);ck('includes rooms+designs+seller',r.j.property.rooms.length===1&&r.j.property.rooms[0].designs.length===3&&r.j.property.seller.code===('S-'+String(sellerId).padStart(5,'0')),r.j.property&&r.j.property.seller);ck('free view counted',r.j.property.access.freeUsed===1);
ck('photos now served for viewed property',(await buyer.media('/media/'+second))===200&&(await buyer.media('/media/'+plan))===200);
r=await buyer.r('GET','/api/market/properties/'+A.id);ck('revisit does not consume another',r.s===200&&r.j.property.access.freeUsed===1);
const dbh=new DatabaseSync(DB);ck('unique view row, count 2',dbh.prepare('SELECT COUNT(*) c FROM property_views').get().c===1&&dbh.prepare('SELECT view_count v FROM property_views').get().v===2);
step('allowance survives logout / login / refresh');
await buyer.r('POST','/api/auth/logout',{});r=await buyer.r('GET','/api/market/properties/'+Bp.id);ck('logged out → 401',r.s===401);
r=await buyer.r('POST','/api/auth/login',{role:'buyer',email:'bea@example.com',password:'Secret123'});ck('relogin',r.s===200);
step('10 allowance used up → paywall');const FREE=(await buyer.r('GET','/api/auth/config')).j.freeViews;ck('allowance comes from backend configuration',FREE===3,FREE);for(const f of fillers){r=await buyer.r('GET','/api/market/properties/'+f.id);ck('free view on '+f.name+' (counter '+r.j.property.access.freeUsed+'/'+FREE+')',r.s===200&&r.j.property.access.freeRemaining===FREE-r.j.property.access.freeUsed);}
r=await buyer.r('GET','/api/market/properties/'+Bp.id);ck('402 paywall after all '+FREE+' free views',r.s===402&&r.j.paywall&&r.j.plans.length===2&&r.j.plans[0].priced,r);ck('paywall leaks no details',!r.j.property.description);
r=await buyer.r('GET','/api/market/properties/'+A.id);ck('first property still open',r.s===200);
r=await buyer.r('PUT','/api/market/saved/'+A.id,{});ck('save is premium (402)',r.s===402);r=await buyer.r('GET','/api/market/properties/'+A.id+'/slots?date='+nextDay(2));ck('booking is premium (402)',r.s===402);
r=await buyer.r('GET','/api/me/dashboard');ck('history locked, data kept',r.j.historyLocked&&r.j.history.count===3);
step('11 test payment (sandbox gateway): failure then success');
r=await buyer.r('POST','/api/subscription/checkout',{plan_id:pm.id});ck('checkout sandbox',r.s===200&&r.j.provider==='sandbox',r);let cid=r.j.checkout_id;
r=await buyer.r('POST','/api/subscription/sandbox/pay',{checkout_id:cid,card_number:'4000 0000 0000 0002',exp:'12/40',cvc:'123'});ck('declined card',r.s===402,r);
r=await buyer.r('GET','/api/market/properties/'+Bp.id);ck('still locked after failed payment',r.s===402);

r=await buyer.r('POST','/api/subscription/checkout',{plan_id:pm.id});cid=r.j.checkout_id;
r=await buyer.r('POST','/api/subscription/sandbox/pay',{checkout_id:cid,card_number:'4111111111111111',exp:'12/40',cvc:'123'});ck('non-test real-looking card refused',r.s===400,r);
r=await buyer.r('POST','/api/subscription/sandbox/pay',{checkout_id:cid,card_number:'4242424242424242',exp:'12/40',cvc:'123'});ck('payment ok',r.s===200&&r.j.subscription.premium,r);
step('12 premium access');
r=await buyer.r('GET','/api/market/properties/'+Bp.id);ck('second property now open',r.s===200&&r.j.property.access.premium);
r=await buyer.r('GET','/api/subscription');ck('subscription info: plan, renewal, 2 payments',r.j.subscription.plan==='Monthly'&&r.j.subscription.renews>Date.now()&&r.j.payments.length===2&&r.j.payments.some(p=>p.status==='failed')&&r.j.payments.some(p=>p.status==='paid'),r.j.payments);
r=await buyer.r('PUT','/api/market/saved/'+A.id,{});ck('can save',r.s===200);r=await buyer.r('GET','/api/me/dashboard');ck('history unlocked',!r.j.historyLocked&&r.j.history.length===4,r.j.history);
step('13 book demo call (first property) with its seller');
const day=nextDay(3);r=await buyer.r('GET','/api/market/properties/'+A.id+'/slots?date='+day);ck('slots from seller availability',r.j.open&&r.j.slots.length===7&&r.j.seller==='Sally Seller',r.j);
r=await buyer.r('POST','/api/market/properties/'+A.id+'/book',{day,slot:'11:00',name:'Bea Buyer',email:'bea@example.com',phone:'+44 7700 900300',message:'Is the balcony south facing?'});ck('book',r.s===201&&r.j.booking.status==='pending'&&r.j.booking.seller.id===sellerId&&r.j.booking.property.id===A.id,r);const bk=r.j.booking;
ck('booking row has buyer, seller, property ids',(()=>{const x=dbh.prepare('SELECT * FROM bookings WHERE id=?').get(bk.id);return x.buyer_id>0&&x.seller_id===sellerId&&x.property_id===A.id;})());
const buyer2=new C();await vf(buyer2,await buyer2.r('POST','/api/auth/register',{role:'buyer',name:'Cal',email:'cal@example.com',password:'Secret123'}));
r=await buyer2.r('GET','/api/market/properties/'+A.id);ck('2nd buyer gets own free views',r.s===200);for(const f of fillers)await buyer2.r('GET','/api/market/properties/'+f.id);r=await buyer2.r('GET','/api/market/properties/'+Bp.id);ck('2nd buyer paywalled independently',r.s===402);
step('prevent double booking');r=await buyer.r('POST','/api/market/properties/'+Bp.id+'/book',{day,slot:'11:00',name:'Bea',email:'bea@example.com',phone:'+44 7700 900300'});ck('same seller same slot rejected (409)',r.s===409,r);
step('14-15 seller sees booking');
r=await seller.r('POST','/api/auth/login',{role:'owner',email:'sally@example.com',password:'Secret123'});ck('seller login',r.s===200);
r=await seller.r('GET','/api/owner/bookings');const sb=r.j.bookings.find(x=>x.id===bk.id);ck('booking in seller dashboard with buyer details',sb&&sb.buyer.name==='Bea Buyer'&&sb.buyer.phone&&sb.buyer.email&&sb.property.name==='Harbour Flat'&&sb.property.cover&&sb.message.includes('balcony')&&sb.day===day&&sb.slot==='11:00'&&sb.status==='pending',sb);
r=await seller.r('GET','/api/notifications');ck('seller notified',r.j.items.some(n=>/New demo call/.test(n.title)));
step('16 seller accepts');r=await seller.r('POST','/api/owner/bookings/'+bk.id+'/accept',{});ck('accept',r.j.booking.status==='accepted',r);
step('17 buyer sees updated status');r=await buyer.r('GET','/api/me/dashboard');const mb=r.j.bookings.find(x=>x.id===bk.id);ck('buyer sees accepted + seller details',mb&&mb.status==='accepted'&&mb.seller.name==='Sally Seller'&&mb.seller.phone&&mb.property.cover,mb);
r=await buyer.r('GET','/api/notifications');ck('buyer notified (booked + accepted)',r.j.items.some(n=>/confirmed/.test(n.title))&&r.j.items.some(n=>/requested/.test(n.title)));
step('reschedule / cancel / reject sync both ways');
const day2=nextDay(4);r=await buyer.r('POST','/api/bookings/'+bk.id+'/reschedule',{day:day2,slot:'14:00'});ck('buyer reschedules → pending again',r.j.booking.status==='pending'&&r.j.booking.day===day2,r);
r=await seller.r('GET','/api/owner/bookings');ck('seller sees new time',r.j.bookings.find(x=>x.id===bk.id).slot==='14:00');
r=await buyer.r('GET','/api/market/properties/'+A.id+'/slots?date='+day);ck('old slot freed',r.j.slots.find(x=>x.time==='11:00').available===true);
r=await seller.r('POST','/api/owner/bookings/'+bk.id+'/reschedule',{day:day2,slot:'15:00'});ck('seller reschedules',r.j.booking.status==='rescheduled'&&r.j.booking.slot==='15:00',r);
r=await buyer.r('GET','/api/me/dashboard');ck('buyer sees seller reschedule',r.j.bookings.find(x=>x.id===bk.id).status==='rescheduled'&&r.j.bookings.find(x=>x.id===bk.id).changed_by==='seller');
r=await seller.r('POST','/api/owner/bookings/'+bk.id+'/reject',{reason:''});ck('reject needs reason',r.s===400);r=await seller.r('POST','/api/owner/bookings/'+bk.id+'/complete',{});ck('cannot complete future call',r.s===400,r);
r=await buyer.r('POST','/api/bookings/'+bk.id+'/cancel',{});ck('buyer cancels',r.j.booking.status==='cancelled');r=await seller.r('GET','/api/owner/bookings');ck('seller sees cancelled',r.j.bookings.find(x=>x.id===bk.id).status==='cancelled');
r=await buyer2.r('POST','/api/bookings/'+bk.id+'/cancel',{});ck("other buyer can't touch it",r.s===404);r=await seller.r('POST','/api/owner/bookings/'+bk.id+'/accept',{});ck('cancelled cannot be accepted',r.s===400);
r=await buyer.r('POST','/api/market/properties/'+A.id+'/book',{day,slot:'11:00',name:'Bea',email:'bea@example.com',phone:'+44 7700 900300'});const bk2=r.j.booking;r=await seller.r('POST','/api/owner/bookings/'+bk2.id+'/reject',{reason:'Away that day'});ck('reject with reason',r.j.booking.status==='rejected'&&r.j.booking.reject_reason==='Away that day');
r=await buyer.r('GET','/api/me/dashboard');ck('buyer sees rejection reason',r.j.bookings.find(x=>x.id===bk2.id).reject_reason==='Away that day');
r=await seller.r('GET','/api/owner/availability');ck('availability default Mon-Sat',r.j.days.length===7&&r.j.days[0].active===0&&r.j.days[1].active===1);
r=await seller.r('PUT','/api/owner/availability',{days:r.j.days.map(d=>({weekday:d.weekday,start:'09:00',end:'12:00',slot_min:30,active:d.weekday!==3}))});ck('availability update',r.s===200,r);
step('analytics');r=await seller.r('GET','/api/owner/analytics');const an=r.j.properties.find(x=>x.id===A.id);ck('analytics: views, unique, saves, bookings',an.total_views>=3&&an.unique_viewers===2&&an.saves===1&&an.bookings>=1,an);
step('expiry + cancellation restrict backend access; saved/history preserved');
r=await buyer.r('POST','/api/subscription/cancel',{});ck('cancel at period end',r.j.subscription.cancel_at_period_end&&r.j.subscription.premium);r=await buyer.r('GET','/api/market/properties/'+Bp.id);ck('still premium until period end',r.s===200);
dbh.prepare('UPDATE subscriptions SET current_period_end=? WHERE user_id=(SELECT id FROM users WHERE email=?)').run(Date.now()-1000,'bea@example.com');
r=await buyer.r('GET','/api/market/properties/'+Bp.id);ck('expired → paywall again',r.s===402,r.status);r=await buyer.r('GET','/api/market/properties/'+A.id);ck('free-viewed property still open',r.s===200);
ck('premium-only property photos closed after expiry',(await buyer.media('/media/'+bPhoto.j.media.id))===200?false:true);
r=await buyer.r('GET','/api/me/dashboard');ck('saved list preserved',r.j.saved.length===1&&r.j.subscription.status==='expired',r.j.subscription);ck('history data preserved but locked',r.j.historyLocked&&r.j.history.count===4);
r=await buyer.r('POST','/api/market/properties/'+A.id+'/book',{day:nextDay(5),slot:'10:00',name:'B',email:'bea@example.com',phone:'+44 7700 900300'});ck('cannot book when expired',r.s===402);
step('admin controls');
r=await admin.r('GET','/api/admin/users');ck('admin lists accounts',r.j.users.length>=5);r=await admin.r('PUT','/api/admin/settings',{listing_approval:'manual'});ck('manual approval',r.s===200);
r=await seller.r('POST','/api/owner/properties',{name:'Approval Test',type:'Studio',location:'Bath',area:30,description:'A compact studio flat near the station with great light.'});const Cp=r.j.property;await seller.up(Cp.id,'photo','c.png',png);r=await seller.r('POST','/api/owner/properties/'+Cp.id+'/publish');ck('goes pending',r.j.property.status==='pending',r.j.property.status);
r=await buyer2.r('GET','/api/market/properties');ck('pending not in marketplace',!r.j.properties.some(x=>x.id===Cp.id));let rvw=(await admin.r('GET','/api/admin/properties/'+Cp.id+'/review')).j;r=await admin.r('POST','/api/admin/properties/'+Cp.id+'/approve',{revision_id:rvw.pending.id,hash:rvw.pending.hash});ck('admin approves',r.s===200);r=await buyer2.r('GET','/api/market/properties');ck('approved appears',r.j.properties.some(x=>x.id===Cp.id));
await seller.r('PUT','/api/owner/properties/'+Cp.id,{name:'Approval Test',type:'Studio',location:'Bath',area:30,description:'A compact studio flat near the station with an edited description.'});rvw=(await admin.r('GET','/api/admin/properties/'+Cp.id+'/review')).j;r=await admin.r('POST','/api/admin/properties/'+Cp.id+'/reject',{revision_id:rvw.pending.id,hash:rvw.pending.hash,reason:'Photos unclear'});r=await buyer2.r('GET','/api/market/properties');ck('rejected CHANGE leaves the approved version live',r.j.properties.some(x=>x.id===Cp.id)&&r.j.properties.find(x=>x.id===Cp.id).name==='Approval Test');
r=await buyer.r('GET','/api/admin/users');ck('buyer cannot use admin api',r.s===403);r=await seller.r('GET','/api/admin/payments');ck('seller cannot use admin api',r.s===403);
r=await admin.r('GET','/api/admin/payments');ck('admin sees payments & subscriptions',r.j.payments.length>=2&&r.j.subscriptions.length>=1);r=await admin.r('GET','/api/admin/bookings');ck('admin sees bookings',r.j.bookings.length>=2);
const sid=(await admin.r('GET','/api/admin/users')).j.users.find(x=>x.email==='sally@example.com').id;r=await admin.r('POST','/api/admin/users/'+sid+'/suspend',{reason:'Fraud check'});ck('suspend seller',r.s===200);
r=await seller.r('GET','/api/owner/properties');ck('suspended seller session killed',r.s===401);r=await buyer2.r('GET','/api/market/properties');ck("suspended seller's listings vanish",!r.j.properties.some(x=>x.id===A.id));
r=await seller.r('POST','/api/auth/login',{role:'owner',email:'sally@example.com',password:'Secret123'});ck('suspended login refused',r.s===403);
r=await admin.r('POST','/api/admin/users/'+sid+'/restore',{});r=await seller.r('POST','/api/auth/login',{role:'owner',email:'sally@example.com',password:'Secret123'});ck('restored',r.s===200);
console.log('PASS',pass,'FAIL',fail);})().catch(e=>{console.error('CRASH',e);process.exit(1);});
