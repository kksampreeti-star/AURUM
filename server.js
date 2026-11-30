/* AURUM server — zero-dependency Node (>=22.5): static site + JSON API + SQLite (node:sqlite) + uploads.
   ONE central database connects buyers, sellers and admins:  Users → Properties → PropertyMedia / RoomModels / DesignVariations,
   PropertyViews (free-view metering), Subscriptions + Payments, AvailabilitySlots → Bookings, SavedProperties, Notifications.
   Run:  node server.js     Env (all optional):
     PORT, DATA_DIR
     AURUM_ENV   'production' (DEFAULT) or 'development'. Only 'development' enables: the sandbox payment gateway, reset links in API
                 responses / logs, the dev tools page (preview.html, js/arch.js). Nothing dev-related exists in production.
     TRUST_PROXY=1   believe X-Forwarded-Proto from a reverse proxy (needed for Secure cookies + HSTS when TLS is terminated upstream)
     ADMIN_EMAIL + ADMIN_PASSWORD   creates/updates the first administrator at start-up
     STRIPE_SECRET_KEY + STRIPE_WEBHOOK_SECRET + BASE_URL   real Stripe Checkout (use sk_test_… for Stripe's test mode)
     GOOGLE_CLIENT_ID, SCAN_API_URL, SCAN_API_KEY, SCAN_CALLBACK_SECRET */
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto'),{DatabaseSync}=require('node:sqlite');
const {resolveInside}=require('./lib/safe-path');
const {canonEmail,emailDomain,isDisposableDomain,newToken,hashToken}=require('./lib/email-policy'),mailer=require('./lib/mailer');
const ENV=String(process.env.AURUM_ENV||'production').toLowerCase(),DEV=ENV==='development';          // production is the default; development must be asked for by name
const root=__dirname,PORT=+process.env.PORT||5174,HOST=process.env.HOST||'0.0.0.0';   // Railway injects PORT; 0.0.0.0 = reachable from the platform proxy
const ON_RAILWAY=!!(process.env.RAILWAY_ENVIRONMENT_ID||process.env.RAILWAY_ENVIRONMENT||process.env.RAILWAY_PROJECT_ID),VOLUME=process.env.RAILWAY_VOLUME_MOUNT_PATH||'';
const DATA=path.resolve(process.env.DATA_DIR||(ON_RAILWAY&&VOLUME?VOLUME:path.join(root,'data'))),UP=path.join(DATA,'uploads');
const fatal=m=>{console.error('[fatal] '+m);process.exit(1);};
let SHUTTING=false;
if(ON_RAILWAY&&process.env.ALLOW_EPHEMERAL_DATA!=='1'){      // never run on Railway's throw-away disk: anything written there is erased on every deploy
 if(!VOLUME)fatal('Running on Railway but no volume is attached to this service. Attach a volume (mount path /data) and set DATA_DIR=/data. (ALLOW_EPHEMERAL_DATA=1 overrides this for disposable experiments only.)');
 const rel=path.relative(path.resolve(VOLUME),DATA);if(rel.startsWith('..')||path.isAbsolute(rel))fatal('DATA_DIR ('+DATA+') is not inside the attached volume ('+VOLUME+') — the database would be lost on the next deploy.');}
fs.mkdirSync(UP,{recursive:true});
let storage;try{storage=require('./lib/storage').createStorage(process.env,UP);}catch(e){fatal(e.message);}
const backup=require('./lib/backup');
const rmFile=key=>{storage.remove(key).catch(e=>console.warn('[storage] could not delete '+key+': '+e.message));};   // never blocks a request; a failure leaves an orphan object, never a broken record
const DBF=path.join(DATA,'aurum.db');
{ // schema v3 replaces the earlier prototype schema; keep the old file as a backup instead of silently mixing them
 if(fs.existsSync(DBF)){const t=new DatabaseSync(DBF);const v=t.prepare('PRAGMA user_version').get().user_version;t.close();if(v<3){fs.renameSync(DBF,path.join(DATA,'aurum.pre-v3.'+Date.now()+'.bak'));console.log('[db] old schema backed up, starting schema v3');}}}
const db=new DatabaseSync(DBF);db.exec('PRAGMA journal_mode=WAL;PRAGMA foreign_keys=ON;');
const SCHEMA_VERSION=7,BACKUP_DIR=path.join(DATA,'backups');
const UV0=db.prepare('PRAGMA user_version').get().user_version;           // the version the database had when the process started: every migration decides from THIS, so they cannot skip each other
const setUv=v=>db.exec('PRAGMA user_version='+Math.max(v,db.prepare('PRAGMA user_version').get().user_version));
const inTx=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){try{db.exec('ROLLBACK');}catch(x){}console.error('[db] migration FAILED and was rolled back — the database is unchanged: '+e.message);throw e;}};
if(UV0>SCHEMA_VERSION)fatal('the database is schema v'+UV0+', newer than this code (v'+SCHEMA_VERSION+'). Refusing to start so nothing is damaged — deploy the newer code or restore an older backup.');
if(UV0>=3&&UV0<SCHEMA_VERSION){try{const r=backup.snapshot(db,BACKUP_DIR,'pre-migration-v'+UV0);console.log('[db] pre-migration backup written: '+r.file+' ('+r.size+' bytes)');}catch(e){fatal('could not take the pre-migration backup ('+e.message+') — not migrating.');}}
db.exec(`
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,role TEXT NOT NULL CHECK(role IN('buyer','owner','admin')),name TEXT NOT NULL,email TEXT NOT NULL,phone TEXT,pass_hash TEXT,salt TEXT,google_sub TEXT,status TEXT NOT NULL DEFAULT 'active' CHECK(status IN('active','suspended')),suspend_reason TEXT,created INTEGER NOT NULL,UNIQUE(email,role));
CREATE TABLE IF NOT EXISTS sessions(tok TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,exp INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS resets(tok TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,exp INTEGER NOT NULL,used INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS properties(id INTEGER PRIMARY KEY,code TEXT UNIQUE,seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN('draft','pending','published','rejected')),reject_reason TEXT,data TEXT NOT NULL,total_views INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL,updated INTEGER NOT NULL,published_at INTEGER);
CREATE TABLE IF NOT EXISTS property_media(id INTEGER PRIMARY KEY,property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,room_id INTEGER,kind TEXT NOT NULL,orig TEXT NOT NULL,file TEXT NOT NULL,mime TEXT NOT NULL,size INTEGER NOT NULL,ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS room_models(id INTEGER PRIMARY KEY,property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,name TEXT NOT NULL,spec TEXT NOT NULL,scan_status TEXT NOT NULL DEFAULT 'manual',scan_info TEXT,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS design_variations(id INTEGER PRIMARY KEY,room_id INTEGER NOT NULL REFERENCES room_models(id) ON DELETE CASCADE,style TEXT NOT NULL,data TEXT NOT NULL,selected INTEGER NOT NULL DEFAULT 0,version INTEGER NOT NULL DEFAULT 1,ts INTEGER NOT NULL,UNIQUE(room_id,style));
CREATE TABLE IF NOT EXISTS property_views(id INTEGER PRIMARY KEY,buyer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,free INTEGER NOT NULL DEFAULT 0,view_count INTEGER NOT NULL DEFAULT 1,first_ts INTEGER NOT NULL,last_ts INTEGER NOT NULL,UNIQUE(buyer_id,property_id));
CREATE TABLE IF NOT EXISTS subscription_plans(id INTEGER PRIMARY KEY,key TEXT NOT NULL UNIQUE,name TEXT NOT NULL,interval TEXT NOT NULL CHECK(interval IN('month','year')),price_cents INTEGER CHECK(price_cents IS NULL OR price_cents>=0),currency TEXT,benefits TEXT NOT NULL DEFAULT '[]',active INTEGER NOT NULL DEFAULT 1,sort INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS subscriptions(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,plan_id INTEGER NOT NULL REFERENCES subscription_plans(id),status TEXT NOT NULL CHECK(status IN('active','past_due','canceled','expired')),provider TEXT NOT NULL,provider_ref TEXT,current_period_end INTEGER NOT NULL,cancel_at_period_end INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL,updated INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS payments(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,subscription_id INTEGER REFERENCES subscriptions(id) ON DELETE SET NULL,plan_id INTEGER REFERENCES subscription_plans(id),amount_cents INTEGER NOT NULL,currency TEXT,status TEXT NOT NULL CHECK(status IN('paid','failed','refunded')),provider TEXT NOT NULL,provider_ref TEXT,detail TEXT,ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS checkouts(id TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,plan_id INTEGER NOT NULL REFERENCES subscription_plans(id),provider TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',amount_cents INTEGER NOT NULL,currency TEXT,ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS availability_slots(id INTEGER PRIMARY KEY,seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,weekday INTEGER NOT NULL CHECK(weekday BETWEEN 0 AND 6),start_min INTEGER NOT NULL,end_min INTEGER NOT NULL,slot_min INTEGER NOT NULL DEFAULT 60,active INTEGER NOT NULL DEFAULT 1,UNIQUE(seller_id,weekday),CHECK(end_min>start_min));
CREATE TABLE IF NOT EXISTS bookings(id INTEGER PRIMARY KEY,ref TEXT NOT NULL UNIQUE,buyer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,day TEXT NOT NULL,slot TEXT NOT NULL,name TEXT NOT NULL,email TEXT NOT NULL,phone TEXT NOT NULL,message TEXT,status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN('pending','accepted','rejected','cancelled','completed','rescheduled')),reject_reason TEXT,changed_by TEXT,created INTEGER NOT NULL,updated INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS bk_active ON bookings(seller_id,day,slot) WHERE status IN('pending','accepted','rescheduled');
CREATE INDEX IF NOT EXISTS bk_seller ON bookings(seller_id,day);CREATE INDEX IF NOT EXISTS bk_buyer ON bookings(buyer_id,day);
CREATE TABLE IF NOT EXISTS saved_properties(buyer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,ts INTEGER NOT NULL,PRIMARY KEY(buyer_id,property_id));
CREATE TABLE IF NOT EXISTS enquiries(id INTEGER PRIMARY KEY,buyer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,message TEXT NOT NULL,ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS notifications(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,type TEXT NOT NULL,title TEXT NOT NULL,body TEXT,link TEXT,read INTEGER NOT NULL DEFAULT 0,ts INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS nt_user ON notifications(user_id,read,ts);
`);
const now=()=>Date.now(),J=JSON.stringify,DAY=864e5;
/* ───── settings & plans (editable by admin; nothing priced by default) ───── */
/* free views per eligible buyer: the ONLY place the default lives. Backend configuration: env FREE_VIEWS (0–50); Admin → Settings overrides it at run time. */
const FREE_VIEWS_DEFAULT=(()=>{const v=parseInt(process.env.FREE_VIEWS,10);return Number.isFinite(v)&&v>=0&&v<=50?v:3;})();
const DEFAULTS={free_views:String(FREE_VIEWS_DEFAULT),listing_approval:'manual',site_name:'AURUM',support_email:'',booking_horizon_days:'60',ip_burst_limit:'5',blocked_email_domains:''};
const setting=k=>{const r=db.prepare('SELECT value FROM settings WHERE key=?').get(k);return r?r.value:DEFAULTS[k];};
const setSetting=(k,v)=>db.prepare('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k,String(v));
const BENEFITS=['Unlimited property detail views while subscribed','Property photographs and floor plans','Interactive 3D property previews','Full property information and amenities','Save and shortlist properties','Book demo calls with sellers','Viewing history'];
if(!db.prepare('SELECT 1 FROM subscription_plans').get()){db.prepare("INSERT INTO subscription_plans(key,name,interval,price_cents,currency,benefits,active,sort) VALUES('monthly','Monthly','month',NULL,NULL,?,1,1),('annual','Annual','year',NULL,NULL,?,1,2)").run(J(BENEFITS),J(BENEFITS));}
/* ───── helpers ───── */
const MIME={'.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.gif':'image/gif','.mp4':'video/mp4','.webm':'video/webm','.mov':'video/quicktime','.pdf':'application/pdf'};
const STATIC={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.svg':'image/svg+xml'};
const ASSET_EXTS=['.png','.jpg','.jpeg','.webp','.gif','.svg'];
/* Static files are served from an EXPLICIT allow-list (what index.html loads), plus the assets/ image folder through resolveInside().
   Nothing else in the project folder (server code, data/, tests/, docs/, backups, dev files) can be reached by any URL. */
const SITE_FILES=['index.html','css/style.css','vendor/three.min.js',...['data','layout','validate','plan','pbr','furniture','engine','hero','app','studio','market','portal'].map(n=>'js/'+n+'.js'),...(DEV?['preview.html','js/arch.js']:[])];
const SITE=new Map();SITE_FILES.forEach(rel=>{const f=resolveInside(root,rel,{decode:false});if(f)SITE.set('/'+rel,f);else console.warn('[static] missing allow-listed file: '+rel);});
/* security headers (the equivalent of Helmet, without adding a dependency) */
const GOOGLE_ON=!!process.env.GOOGLE_CLIENT_ID;
const isHttps=q=>!!q.socket.encrypted||(process.env.TRUST_PROXY==='1'&&String(q.headers['x-forwarded-proto']||'').split(',')[0].trim()==='https');
function securityHeaders(q,s){const g=GOOGLE_ON;const csp=["default-src 'self'","script-src 'self'"+(g?' https://accounts.google.com/gsi/client':''),"style-src 'self' 'unsafe-inline' https://fonts.googleapis.com"+(g?' https://accounts.google.com/gsi/style':''),"font-src 'self' https://fonts.gstatic.com","img-src 'self' data: blob:","media-src 'self' blob:","connect-src 'self'"+(g?' https://accounts.google.com':''),"frame-src "+(g?'https://accounts.google.com':"'none'"),"object-src 'none'","base-uri 'none'","form-action 'self'","frame-ancestors 'none'"];
 if(isHttps(q))csp.push('upgrade-insecure-requests');
 s.setHeader('Content-Security-Policy',csp.join('; '));s.setHeader('X-Content-Type-Options','nosniff');s.setHeader('X-Frame-Options','DENY');s.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
 s.setHeader('Permissions-Policy','camera=(self), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), accelerometer=(), gyroscope=(), magnetometer=(), interest-cohort=()');
 s.setHeader('Cross-Origin-Opener-Policy',g?'same-origin-allow-popups':'same-origin');s.setHeader('Cross-Origin-Resource-Policy','same-origin');s.setHeader('X-DNS-Prefetch-Control','off');
 if(isHttps(q))s.setHeader('Strict-Transport-Security','max-age=31536000; includeSubDomains');}
const LIMIT={photo:15e6,plan:25e6,scan360:40e6,scanphoto:15e6,video:250e6,scanvideo:250e6};
{const cap=parseFloat(process.env.MAX_UPLOAD_MB);if(cap>0)for(const k in LIMIT)LIMIT[k]=Math.min(LIMIT[k],cap*1e6);}   // uploads are buffered in memory: MAX_UPLOAD_MB keeps one request inside the container's RAM
const KIND_EXT={photo:['.jpg','.jpeg','.png','.webp'],plan:['.jpg','.jpeg','.png','.webp','.pdf'],scan360:['.jpg','.jpeg','.png','.webp'],scanphoto:['.jpg','.jpeg','.png','.webp'],video:['.mp4','.webm','.mov'],scanvideo:['.mp4','.webm','.mov']};
const send=(s,code,obj,hdr)=>{const b=Buffer.from(J(obj));s.writeHead(code,Object.assign({'Content-Type':'application/json;charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'},hdr||{}));s.end(b);};
class HttpErr extends Error{constructor(c,m,x){super(m);this.code=c;this.extra=x;}}
const bad=m=>new HttpErr(400,m),forbid=m=>new HttpErr(403,m||'Not allowed'),nf=m=>new HttpErr(404,m||'Not found');
const readBody=(q,max)=>new Promise((res,rej)=>{let n=0,over=false,drained=0;const ch=[];q.on('data',c=>{if(over){drained+=c.length;if(drained>max)q.destroy();return;}n+=c.length;if(n>max){over=true;ch.length=0;rej(new HttpErr(413,'File too large'));setTimeout(()=>q.destroy(),5000).unref();return;}ch.push(c);});q.on('end',()=>res(Buffer.concat(ch)));q.on('error',rej);});   // too big: answer 413 cleanly (discard the rest, up to one more limit's worth, then hang up) instead of dropping the connection
const readJSON=async q=>{const b=await readBody(q,1e6);if(!b.length)return {};try{return JSON.parse(b.toString());}catch(e){throw bad('Invalid JSON');}};
const cookie=q=>Object.fromEntries((q.headers.cookie||'').split(';').map(c=>c.trim().split('=')).filter(a=>a[0]).map(a=>[a[0],decodeURIComponent(a.slice(1).join('='))]));
const sha=t=>crypto.createHash('sha256').update(t).digest('hex');
const hashPw=(pw,salt)=>crypto.scryptSync(pw,salt,64,{N:16384,r:8,p:1}).toString('hex');
const okEmail=e=>typeof e==='string'&&e.length<=200&&/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
const clean=(s,n)=>String(s==null?'':s).replace(/[\u0000-\u001f]/g,' ').trim().slice(0,n||200);
const hits=new Map();const limited=(key,max,win)=>{const t=now(),a=(hits.get(key)||[]).filter(x=>t-x<win);a.push(t);hits.set(key,a);return a.length>max;};
const code=(p,id)=>p+'-'+String(id).padStart(5,'0');
const pubUser=u=>u&&{id:u.id,code:code(u.role==='owner'?'S':u.role==='admin'?'A':'B',u.id),role:u.role,name:u.name,email:u.email,phone:u.phone||'',emailVerified:!!u.email_verified_at};
const notify=(uid,type,title,body,link)=>{try{db.prepare('INSERT INTO notifications(user_id,type,title,body,link,ts) VALUES(?,?,?,?,?,?)').run(uid,type,title,body||'',link||'',now());}catch(e){console.error('notify',e.message);}};
function startSession(s,q,uid){const tok=crypto.randomBytes(32).toString('hex');db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sha(tok),uid,now()+14*DAY);
 const secure=isHttps(q)?'; Secure':'';const c='aurum_sid='+tok+'; HttpOnly; SameSite=Lax; Path=/; Max-Age='+14*86400+secure;s.setHeader('Set-Cookie',c);return c;}
function userOf(q){const t=cookie(q).aurum_sid;if(!t)return null;const r=db.prepare('SELECT u.id,u.role,u.name,u.email,u.phone,u.status,u.email_verified_at,s.exp FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.tok=?').get(sha(t));if(!r||r.exp<now()||r.status!=='active')return null;return r;}
const need=(u,role)=>{if(!u)throw new HttpErr(401,'Please sign in');if(role&&u.role!==role)throw forbid('This area is for '+({owner:'sellers',buyer:'buyers',admin:'administrators'})[role]+' only');return u;};
const createUser=(role,name,email,phone,pw,google)=>{const salt=pw?crypto.randomBytes(16).toString('hex'):null;const r=db.prepare('INSERT INTO users(role,name,email,phone,pass_hash,salt,google_sub,created,email_canon,email_verified_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(role,name,email,phone||'',pw?hashPw(pw,salt):null,salt,google||null,now(),canonEmail(email),google?now():null);const id=Number(r.lastInsertRowid);
 if(role==='owner'){const st=db.prepare('INSERT INTO availability_slots(seller_id,weekday,start_min,end_min,slot_min,active) VALUES(?,?,?,?,60,?)');for(let d=0;d<7;d++)st.run(id,d,600,1020,d===0?0:1);}return id;};
/* ───── schema v5 migration: email verification, free-view credits, registration signals. Existing accounts, subscriptions and payments are untouched. ───── */
inTx(function migrateV5(){const uv=UV0;
 const cols=t=>db.prepare('PRAGMA table_info('+t+')').all().map(c=>c.name);
 db.exec(`CREATE TABLE IF NOT EXISTS email_verifications(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,token_hash TEXT NOT NULL UNIQUE,email TEXT NOT NULL,created INTEGER NOT NULL,expires INTEGER NOT NULL,used_at INTEGER);
  CREATE INDEX IF NOT EXISTS ev_user ON email_verifications(user_id);
  CREATE TABLE IF NOT EXISTS view_credits(user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,canon_email TEXT NOT NULL UNIQUE,granted INTEGER NOT NULL CHECK(granted>=0),source TEXT NOT NULL CHECK(source IN('email_verified','admin','legacy')),granted_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS registration_signals(user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,ip_hash TEXT,canon_dupe INTEGER NOT NULL DEFAULT 0,disposable INTEGER NOT NULL DEFAULT 0,burst INTEGER NOT NULL DEFAULT 0,score INTEGER NOT NULL DEFAULT 0,flagged INTEGER NOT NULL DEFAULT 0,reasons TEXT NOT NULL DEFAULT '[]',credit_status TEXT NOT NULL DEFAULT 'pending',created INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS rs_ip ON registration_signals(ip_hash,created);
  CREATE TABLE IF NOT EXISTS email_send_log(id INTEGER PRIMARY KEY,user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,kind TEXT NOT NULL,to_hash TEXT NOT NULL,ip_hash TEXT,ts INTEGER NOT NULL,status TEXT NOT NULL,error TEXT);
  CREATE INDEX IF NOT EXISTS esl_user ON email_send_log(user_id,kind,ts);CREATE INDEX IF NOT EXISTS esl_to ON email_send_log(to_hash,kind,ts);CREATE INDEX IF NOT EXISTS esl_ip ON email_send_log(ip_hash,kind,ts);`);
 const add=(t,c,def)=>{if(!cols(t).includes(c))db.exec('ALTER TABLE '+t+' ADD COLUMN '+c+' '+def);};
 add('users','email_verified_at','INTEGER');add('users','email_canon','TEXT');add('users','legacy_ok','INTEGER NOT NULL DEFAULT 0');
 if(uv<5){
  db.prepare('SELECT id,email FROM users').all().forEach(u=>db.prepare('UPDATE users SET email_canon=? WHERE id=?').run(canonEmail(u.email),u.id));
  db.exec('UPDATE users SET email_verified_at=created WHERE google_sub IS NOT NULL AND email_verified_at IS NULL');                              // Google already verified those mailboxes
  db.exec("UPDATE users SET legacy_ok=1 WHERE id IN (SELECT user_id FROM payments WHERE status='paid' UNION SELECT user_id FROM subscriptions)");   // existing customers keep working without being forced through verification
  db.prepare("SELECT v.buyer_id uid,COUNT(*) n FROM property_views v WHERE v.free=1 GROUP BY v.buyer_id").all().forEach(x=>{     // free views already used become a recorded entitlement, so verifying later cannot grant a second allotment
   const u=db.prepare('SELECT email_canon FROM users WHERE id=?').get(x.uid);if(u)db.prepare("INSERT OR IGNORE INTO view_credits(user_id,canon_email,granted,source,granted_at) VALUES(?,?,?,'legacy',?)").run(x.uid,u.email_canon,Math.max(x.n,Math.max(0,parseInt(setting('free_views'),10)||0)),now());});
  setUv(5);console.log('[db] migrated to schema v5 (email verification + free-view credits)');}});
/* ───── schema v6 migration: three free views per eligible buyer, phone verification, per-credit tracking.
   Nothing is deleted or reset: accounts, subscriptions, payments, viewing history and existing credit records stay exactly as they are. ───── */
inTx(function migrateV6(){const uv=UV0;
 const cols=t=>db.prepare('PRAGMA table_info('+t+')').all().map(c=>c.name);
 db.exec(`CREATE TABLE IF NOT EXISTS phone_verifications(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,phone_e164 TEXT NOT NULL,code_hash TEXT NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL,expires INTEGER NOT NULL,used_at INTEGER);
  CREATE INDEX IF NOT EXISTS pv_user ON phone_verifications(user_id,used_at);
  CREATE TABLE IF NOT EXISTS free_view_credits(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,slot INTEGER NOT NULL CHECK(slot>=1),property_id INTEGER,consumed_at INTEGER,granted_at INTEGER NOT NULL,source TEXT NOT NULL CHECK(source IN('email_verified','email_phone_verified','admin','legacy')),UNIQUE(user_id,slot),CHECK((property_id IS NULL)=(consumed_at IS NULL)));
  CREATE UNIQUE INDEX IF NOT EXISTS fvc_property ON free_view_credits(user_id,property_id) WHERE property_id IS NOT NULL;`);
 const add=(t,c,def)=>{if(!cols(t).includes(c))db.exec('ALTER TABLE '+t+' ADD COLUMN '+c+' '+def);};
 add('users','phone_e164','TEXT');add('users','phone_verified_at','INTEGER');add('view_credits','phone_e164','TEXT');
 db.exec('CREATE UNIQUE INDEX IF NOT EXISTS vc_phone ON view_credits(phone_e164) WHERE phone_e164 IS NOT NULL');
 if(uv<6){
  // every free view a user has ALREADY used becomes a consumed credit (slot numbers 1..n, in the order they happened); the viewing history itself is untouched
  db.prepare('SELECT DISTINCT buyer_id uid FROM property_views WHERE free=1').all().forEach(x=>{let i=0;
   db.prepare('SELECT property_id,first_ts FROM property_views WHERE buyer_id=? AND free=1 ORDER BY first_ts,id').all(x.uid).forEach(v=>{i++;
    db.prepare("INSERT OR IGNORE INTO free_view_credits(user_id,slot,property_id,consumed_at,granted_at,source) VALUES(?,?,?,?,?,'legacy')").run(x.uid,i,v.property_id,v.first_ts,v.first_ts);});});
  // the allowance moves from the old default (1) to the configured default; an administrator's deliberate other value is left alone
  const cur=db.prepare("SELECT value FROM settings WHERE key='free_views'").get();if(cur&&cur.value==='1'&&FREE_VIEWS_DEFAULT!==1){setSetting('free_views',FREE_VIEWS_DEFAULT);console.log('[db] free-view allowance updated from 1 to '+FREE_VIEWS_DEFAULT+' (set FREE_VIEWS or Admin → Settings to change it)');}
  setUv(6);console.log('[db] migrated to schema v6 (phone verification + per-credit free views)');}});
/* ───── schema v7 migration: free_view_credits.source now allows 'email_verified' ─────
   SQLite cannot relax a CHECK in place, so the table is rebuilt INSIDE one transaction: every row is copied with its id, the copy is verified (row count + checksum of every column)
   against the original, the tables are swapped, the unique index is recreated and foreign keys are checked. Any error or mismatch rolls EVERYTHING back (the old table stays untouched)
   and start-up is refused — failures are never ignored. Existing rows keep their original source token: history is not rewritten. A pre-migration backup was taken above. */
inTx(function migrateV7(){
 const row=db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='free_view_credits'").get();
 if(row&&!/'email_verified'/.test(row.sql)){
  const sum=t=>{const h=crypto.createHash('sha256'),rows=db.prepare('SELECT id,user_id,slot,property_id,consumed_at,granted_at,source FROM '+t+' ORDER BY id').all();rows.forEach(r=>h.update(J(r)));return {n:rows.length,h:h.digest('hex')};};
  const before=sum('free_view_credits');
  db.exec('DROP TABLE IF EXISTS free_view_credits_new');
  db.exec("CREATE TABLE free_view_credits_new(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,slot INTEGER NOT NULL CHECK(slot>=1),property_id INTEGER,consumed_at INTEGER,granted_at INTEGER NOT NULL,source TEXT NOT NULL CHECK(source IN('email_verified','email_phone_verified','admin','legacy')),UNIQUE(user_id,slot),CHECK((property_id IS NULL)=(consumed_at IS NULL)))");
  db.exec('INSERT INTO free_view_credits_new(id,user_id,slot,property_id,consumed_at,granted_at,source) SELECT id,user_id,slot,property_id,consumed_at,granted_at,source FROM free_view_credits ORDER BY id');
  const after=sum('free_view_credits_new');if(after.n!==before.n||after.h!==before.h)throw new Error('credit rows differ after the copy ('+before.n+' before, '+after.n+' after)');
  db.exec('DROP INDEX IF EXISTS fvc_property');db.exec('DROP TABLE free_view_credits');db.exec('ALTER TABLE free_view_credits_new RENAME TO free_view_credits');
  db.exec('CREATE UNIQUE INDEX fvc_property ON free_view_credits(user_id,property_id) WHERE property_id IS NOT NULL');
  const bad=db.prepare('PRAGMA foreign_key_check').all();if(bad.length)throw new Error('foreign-key check failed ('+bad.length+' rows)');
  console.log('[db] migrated to schema v7 (free-view source constraint; '+after.n+' credit rows preserved unchanged)');}
 setUv(7);});
/* admin bootstrap */
if(process.env.ADMIN_EMAIL&&process.env.ADMIN_PASSWORD){const e=process.env.ADMIN_EMAIL.toLowerCase(),a=db.prepare("SELECT id FROM users WHERE email=? AND role='admin'").get(e);
 if(!a){createUser('admin','Administrator',e,'',process.env.ADMIN_PASSWORD);console.log('[admin] administrator account created: '+e+' — now remove ADMIN_PASSWORD from the environment');}
 else if(process.env.ADMIN_RESET==='1'){const salt=crypto.randomBytes(16).toString('hex');db.prepare('UPDATE users SET pass_hash=?,salt=? WHERE id=?').run(hashPw(process.env.ADMIN_PASSWORD,salt),salt,a.id);console.log('[admin] administrator password RESET because ADMIN_RESET=1 — remove ADMIN_RESET and ADMIN_PASSWORD now');}
 else console.log('[admin] administrator account exists: '+e+' (password left unchanged; set ADMIN_RESET=1 to reset it deliberately)');}
/* ───── properties ───── */
function cleanListing(b){const d={};d.name=clean(b.name,120);d.type=clean(b.type,60);d.location=clean(b.location,160);d.area=Math.max(0,Math.min(1e5,+b.area||0));d.bedrooms=Math.max(0,Math.min(50,Math.round(+b.bedrooms||0)));d.bathrooms=Math.max(0,Math.min(50,Math.round(+b.bathrooms||0)));d.floor=clean(b.floor,20);d.description=clean(b.description,4000).replace(/\s+/g,' ');d.price=clean(b.price,40);
 d.amenities=(Array.isArray(b.amenities)?b.amenities:String(b.amenities||'').split(',')).map(x=>clean(x,40)).filter(Boolean).slice(0,30);return d;}
const sellerOf=id=>db.prepare('SELECT id,name,email,phone FROM users WHERE id=?').get(id);
const coverOf=pid=>{const m=db.prepare("SELECT id FROM property_media WHERE property_id=? AND deleted=0 AND kind='photo' ORDER BY id LIMIT 1").get(pid);return m?'/media/'+m.id:null;};
const roomsOf=pid=>db.prepare('SELECT * FROM room_models WHERE property_id=? ORDER BY id').all(pid);
function roomView(rm){return {id:rm.id,property_id:rm.property_id,name:rm.name,spec:JSON.parse(rm.spec),scan_status:rm.scan_status,scan_info:rm.scan_info?JSON.parse(rm.scan_info):null,
 designs:db.prepare('SELECT id,style,data,selected,version,ts FROM design_variations WHERE room_id=? ORDER BY id').all(rm.id).map(d=>({id:d.id,style:d.style,data:JSON.parse(d.data),selected:!!d.selected,version:d.version,ts:d.ts}))};}
const mediaOf=pid=>db.prepare('SELECT id,room_id,kind,orig,mime,size,ts FROM property_media WHERE property_id=? AND deleted=0 ORDER BY id').all(pid).map(m=>Object.assign(m,{url:'/media/'+m.id}));
function propView(r,full){const d=JSON.parse(r.data);const o={id:r.id,code:r.code,seller_id:r.seller_id,seller_code:code('S',r.seller_id),status:r.status,reject_reason:r.reject_reason,data:d,created:r.created,updated:r.updated,published_at:r.published_at,total_views:r.total_views};
 o.revision=revisionInfo(r);if(full){o.media=mediaOf(r.id);o.rooms=roomsOf(r.id).map(roomView);}return o;}
const card=r=>{const sn=liveSnap(r);if(!sn)return {id:r.id,code:r.code,name:'Listing unavailable',type:'',location:'',area:0,bedrooms:0,bathrooms:0,price:'',cover:null,has3d:false,published_at:r.published_at,unavailable:true};const d=sn.data;
 return {id:r.id,code:r.code,name:d.name,type:d.type,location:d.location,area:d.area,bedrooms:d.bedrooms,bathrooms:d.bathrooms,price:d.price,cover:liveCover(sn),has3d:sn.rooms.some(x=>x.designs.length>0),published_at:r.published_at};};
const PUBLIC_SQL="p.status='published' AND p.live_revision_id IS NOT NULL AND u.status='active'";
const ownProp=(u,id)=>{const r=db.prepare('SELECT * FROM properties WHERE id=? AND seller_id=?').get(+id,u.id);if(!r)throw nf('Property not found');return r;};
const ownRoom=(u,id)=>{const r=db.prepare('SELECT m.* FROM room_models m JOIN properties p ON p.id=m.property_id WHERE m.id=? AND p.seller_id=?').get(+id,u.id);if(!r)throw nf('Room not found');return r;};
const PUBLIC_KINDS=['photo','plan','video'];
/* ───── listing revisions: the LIVE version is an immutable approved snapshot; everything a seller edits is a working copy ─────
   Buyers, marketplace cards, bookings and media authorisation read ONLY the live snapshot. Any change to the working copy of a published
   listing creates (or refreshes) one pending revision; the live version stays untouched until an administrator approves that exact revision. */
function workingSnapshot(pid){const r=db.prepare('SELECT * FROM properties WHERE id=?').get(pid);
 return {data:JSON.parse(r.data),
  media:db.prepare("SELECT id,room_id,kind,orig,mime,size FROM property_media WHERE property_id=? AND deleted=0 AND kind IN('photo','plan','video') ORDER BY id").all(pid),
  rooms:roomsOf(pid).map(rm=>({id:rm.id,name:rm.name,spec:JSON.parse(rm.spec),designs:db.prepare('SELECT style,data,selected FROM design_variations WHERE room_id=? ORDER BY style').all(rm.id).map(d=>({style:d.style,data:JSON.parse(d.data),selected:!!d.selected}))}))};}
const snapHash=sn=>sha(J(sn));
const revRow=id=>id?db.prepare('SELECT * FROM property_revisions WHERE id=?').get(id):null;
const liveSnap=pr=>{if(!pr||!pr.live_revision_id)return null;const r=revRow(pr.live_revision_id);return r?JSON.parse(r.snapshot):null;};
const liveCover=sn=>{const m=sn&&sn.media.find(x=>x.kind==='photo');return m?'/media/'+m.id:null;};
const propRow=id=>db.prepare('SELECT * FROM properties WHERE id=?').get(id);
const liveName=x=>{const pr=typeof x==='object'?x:propRow(x);if(!pr)return '';const sn=liveSnap(pr);return sn?sn.data.name:JSON.parse(pr.data).name;};
function newRevision(pr,snap,hash,kind){const v=db.prepare('SELECT COALESCE(MAX(version),0)+1 v FROM property_revisions WHERE property_id=?').get(pr.id).v,t=now();
 const id=Number(db.prepare("INSERT INTO property_revisions(property_id,version,kind,status,snapshot,hash,base_revision_id,created,updated) VALUES(?,?,?,'pending',?,?,?,?,?)").run(pr.id,v,kind,J(snap),hash,pr.live_revision_id||null,t,t).lastInsertRowid);
 db.prepare('UPDATE properties SET pending_revision_id=? WHERE id=?').run(id,pr.id);return id;}
const refreshPending=(pr,snap,hash)=>db.prepare("UPDATE property_revisions SET snapshot=?,hash=?,updated=? WHERE id=? AND status='pending'").run(J(snap),hash,now(),pr.pending_revision_id);
function referencedMedia(pr){const ids=new Set();[pr.live_revision_id,pr.pending_revision_id].forEach(id=>{const r=revRow(id);if(r)JSON.parse(r.snapshot).media.forEach(m=>ids.add(m.id));});return ids;}
/** physically remove soft-deleted media once neither the live nor the pending revision needs it */
function gcMedia(pid){const pr=propRow(pid);if(!pr)return;const keep=referencedMedia(pr);db.prepare('SELECT id,file FROM property_media WHERE property_id=? AND deleted=1').all(pid).forEach(m=>{if(!keep.has(m.id)){rmFile(m.file);db.prepare('DELETE FROM property_media WHERE id=?').run(m.id);}});}
function withdrawPending(pr,note){if(!pr.pending_revision_id)return;const t=now();db.prepare("UPDATE property_revisions SET status='withdrawn',review_note=?,reviewed_at=?,updated=? WHERE id=? AND status='pending'").run(note||null,t,t,pr.pending_revision_id);db.prepare('UPDATE properties SET pending_revision_id=NULL WHERE id=?').run(pr.id);gcMedia(pr.id);}
/** administrator (or platform auto-approval policy) accepts one specific pending revision */
function approveRevision(pid,revId,byUserId,note){const pr=propRow(pid),rev=revRow(revId);if(!pr||!rev||rev.property_id!==pid||rev.status!=='pending')throw bad('There is nothing pending to approve');const t=now();
 if(pr.live_revision_id)db.prepare("UPDATE property_revisions SET status='superseded',updated=? WHERE id=? AND status='approved'").run(t,pr.live_revision_id);
 db.prepare("UPDATE property_revisions SET status='approved',reviewed_at=?,reviewed_by=?,review_note=?,updated=? WHERE id=?").run(t,byUserId||null,note||null,t,rev.id);
 db.prepare("UPDATE properties SET live_revision_id=?,pending_revision_id=NULL,status='published',reject_reason=NULL,published_at=COALESCE(published_at,?),admin_hold=0,resubmit_required=0,updated=? WHERE id=?").run(rev.id,t,t,pid);gcMedia(pid);
 const nm=JSON.parse(rev.snapshot).data.name;notify(pr.seller_id,'property',rev.kind==='initial'?'Listing approved':'Changes approved',nm+(rev.kind==='initial'?' is now live in the marketplace.':' — version '+rev.version+' is now live.'),'#/owner/edit/'+pid);}
function rejectRevision(pid,revId,byUserId,why){const pr=propRow(pid),rev=revRow(revId);if(!pr||!rev||rev.property_id!==pid||rev.status!=='pending')throw bad('There is nothing pending to reject');const t=now();
 db.prepare("UPDATE property_revisions SET status='rejected',reviewed_at=?,reviewed_by=?,review_note=?,updated=? WHERE id=?").run(t,byUserId||null,why,t,rev.id);
 if(pr.live_revision_id)db.prepare('UPDATE properties SET pending_revision_id=NULL,resubmit_required=1,updated=? WHERE id=?').run(t,pid);          // the approved version stays live
 else db.prepare("UPDATE properties SET pending_revision_id=NULL,status='rejected',reject_reason=?,updated=? WHERE id=?").run(why,t,pid);
 gcMedia(pid);const nm=JSON.parse(rev.snapshot).data.name;notify(pr.seller_id,'property',pr.live_revision_id?'Changes rejected':'Listing rejected',nm+': '+why+(pr.live_revision_id?' (your previously approved version is still live)':''),'#/owner/edit/'+pid);}
const autoApprove=()=>setting('listing_approval')==='auto';
/** called after EVERY seller edit (details, media, rooms, designs): keeps exactly one pending revision in step with the working copy */
function afterWorkingChange(pid){const pr=propRow(pid);if(!pr||(pr.status!=='published'&&pr.status!=='pending'))return;const snap=workingSnapshot(pid),h=snapHash(snap);
 if(pr.status==='published'){const live=revRow(pr.live_revision_id);
  if(live&&live.hash===h){if(pr.pending_revision_id)withdrawPending(pr,'Changes were reverted to the live version');return;}
  if(pr.resubmit_required)return;                                                    // after a rejection the seller must resubmit explicitly
  if(pr.pending_revision_id)refreshPending(pr,snap,h);else newRevision(pr,snap,h,'change');
  const cur=propRow(pid);if(autoApprove())approveRevision(pid,cur.pending_revision_id,null,'Auto-approved by platform policy');
  else if(!pr.pending_revision_id)notify(pr.seller_id,'property','Changes submitted for review','Your edits to '+snap.data.name+' are waiting for approval. The approved version stays live until then.','#/owner/edit/'+pid);}
 else{if(pr.pending_revision_id)refreshPending(pr,snap,h);}}
/** seller presses Publish / Submit changes */
function submitForReview(pr){const snap=workingSnapshot(pr.id),h=snapHash(snap),d=snap.data,miss=[];
 if(d.name.length<3)miss.push('name');if(!d.type)miss.push('property type');if(!d.location)miss.push('location');if(!(d.area>0))miss.push('total area');if(d.description.length<20)miss.push('a description (20+ characters)');if(!snap.media.some(m=>m.kind==='photo'))miss.push('at least one photo');
 if(miss.length)throw bad('Before publishing add: '+miss.join(', '));
 const live=revRow(pr.live_revision_id);
 if(pr.status==='published'){if(live&&live.hash===h){if(pr.pending_revision_id)withdrawPending(pr,'No difference from the live version');throw bad('There are no changes to submit — the live version already matches.');}
  db.prepare('UPDATE properties SET resubmit_required=0 WHERE id=?').run(pr.id);const cur=propRow(pr.id);if(cur.pending_revision_id)refreshPending(cur,snap,h);else newRevision(cur,snap,h,'change');}
 else if(pr.status==='pending'){refreshPending(pr,snap,h);}
 else{ // draft or rejected
  if(live&&!pr.admin_hold&&live.hash===h){db.prepare("UPDATE properties SET status='published',updated=? WHERE id=?").run(now(),pr.id);notify(pr.seller_id,'property','Property republished',d.name+' is live again (unchanged approved version).','#/owner/edit/'+pr.id);return;}
  newRevision(pr,snap,h,live?'change':'initial');db.prepare("UPDATE properties SET status='pending',reject_reason=NULL,resubmit_required=0,updated=? WHERE id=?").run(now(),pr.id);}
 const cur=propRow(pr.id);
 if(autoApprove())approveRevision(pr.id,cur.pending_revision_id,null,'Auto-approved by platform policy');
 else notify(pr.seller_id,'property','Submitted for approval',d.name+' is waiting for administrator approval.'+(cur.live_revision_id?' The approved version stays live meanwhile.':''),'#/owner/edit/'+pr.id);}
/** what buyers are allowed to see: the approved snapshot, nothing else */
function publicView(pr){const sn=liveSnap(pr);return {id:pr.id,code:pr.code,seller_id:pr.seller_id,seller_code:code('S',pr.seller_id),status:'published',data:sn.data,published_at:pr.published_at,total_views:pr.total_views,
 media:sn.media.filter(m=>PUBLIC_KINDS.includes(m.kind)).map(m=>Object.assign({},m,{url:'/media/'+m.id})),
 rooms:sn.rooms.map(rm=>({id:rm.id,property_id:pr.id,name:rm.name,spec:rm.spec,designs:rm.designs.map(d=>({style:d.style,data:d.data,selected:d.selected}))}))};}
function revisionInfo(r){const hist=db.prepare('SELECT v.id,v.version,v.kind,v.status,v.created,v.updated,v.reviewed_at,v.review_note,u.name reviewer FROM property_revisions v LEFT JOIN users u ON u.id=v.reviewed_by WHERE v.property_id=? ORDER BY v.version DESC').all(r.id);
 const live=hist.find(h=>h.id===r.live_revision_id),pend=hist.find(h=>h.id===r.pending_revision_id),rej=(r.status==='rejected'||r.resubmit_required)?hist.find(h=>h.status==='rejected'):null;
 return {live:live?live.version:null,pending:pend?{id:pend.id,version:pend.version,kind:pend.kind,created:pend.created,updated:pend.updated}:null,resubmit_required:!!r.resubmit_required,admin_hold:!!r.admin_hold,rejection:rej?{version:rej.version,note:rej.review_note,at:rej.reviewed_at}:null,history:hist};}
const PUB_FIELDS=['name','type','location','area','bedrooms','bathrooms','floor','price','description'];
function diffSnap(a,b){const out=[];if(!a)return [{kind:'initial',label:'First submission — nothing is live yet'}];
 PUB_FIELDS.forEach(k=>{if(String(a.data[k])!==String(b.data[k]))out.push({kind:'field',field:k,before:a.data[k],after:b.data[k]});});
 if(J(a.data.amenities||[])!==J(b.data.amenities||[]))out.push({kind:'field',field:'amenities',before:(a.data.amenities||[]).join(', '),after:(b.data.amenities||[]).join(', ')});
 const ma=new Map(a.media.map(m=>[m.id,m])),mb=new Map(b.media.map(m=>[m.id,m]));
 b.media.forEach(m=>{if(!ma.has(m.id))out.push({kind:'media-added',media:m});});a.media.forEach(m=>{if(!mb.has(m.id))out.push({kind:'media-removed',media:m});});
 const ra=new Map(a.rooms.map(r=>[r.id,r])),rb=new Map(b.rooms.map(r=>[r.id,r]));
 b.rooms.forEach(r=>{const o=ra.get(r.id);if(!o)out.push({kind:'room-added',room:r.name});else if(J(o)!==J(r))out.push({kind:'room-changed',room:r.name,detail:(J(o.spec)!==J(r.spec)?'measurements ':'')+(J(o.designs)!==J(r.designs)?'3D designs':'')});});
 a.rooms.forEach(r=>{if(!rb.has(r.id))out.push({kind:'room-removed',room:r.name});});return out;}
/* ───── schema v4 migration: revisions table + columns; existing published / pending listings get an approved / pending revision 1 so nothing changes for buyers ───── */
inTx(function migrateV4(){const uv=UV0;
 const cols=t=>db.prepare('PRAGMA table_info('+t+')').all().map(c=>c.name);
 db.exec(`CREATE TABLE IF NOT EXISTS property_revisions(id INTEGER PRIMARY KEY,property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,version INTEGER NOT NULL,kind TEXT NOT NULL CHECK(kind IN('initial','change')),status TEXT NOT NULL CHECK(status IN('pending','approved','rejected','withdrawn','superseded')),snapshot TEXT NOT NULL,hash TEXT NOT NULL,base_revision_id INTEGER REFERENCES property_revisions(id) ON DELETE SET NULL,created INTEGER NOT NULL,updated INTEGER NOT NULL,reviewed_at INTEGER,reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,review_note TEXT,UNIQUE(property_id,version));
  CREATE UNIQUE INDEX IF NOT EXISTS rev_one_pending ON property_revisions(property_id) WHERE status='pending';
  CREATE UNIQUE INDEX IF NOT EXISTS rev_one_live ON property_revisions(property_id) WHERE status='approved';`);
 const add=(t,c,def)=>{if(!cols(t).includes(c))db.exec('ALTER TABLE '+t+' ADD COLUMN '+c+' '+def);};
 add('properties','live_revision_id','INTEGER REFERENCES property_revisions(id) ON DELETE SET NULL');add('properties','pending_revision_id','INTEGER REFERENCES property_revisions(id) ON DELETE SET NULL');
 add('properties','admin_hold','INTEGER NOT NULL DEFAULT 0');add('properties','resubmit_required','INTEGER NOT NULL DEFAULT 0');add('property_media','deleted','INTEGER NOT NULL DEFAULT 0');
 if(uv<4){db.prepare('SELECT * FROM properties WHERE live_revision_id IS NULL AND pending_revision_id IS NULL').all().forEach(pr=>{
   if(pr.status==='published'){const sn=workingSnapshot(pr.id),t=now();const id=Number(db.prepare("INSERT INTO property_revisions(property_id,version,kind,status,snapshot,hash,created,updated,reviewed_at,review_note) VALUES(?,1,'initial','approved',?,?,?,?,?,'Migrated from schema v3 (was live)')").run(pr.id,J(sn),snapHash(sn),pr.published_at||t,t,t).lastInsertRowid);db.prepare('UPDATE properties SET live_revision_id=? WHERE id=?').run(id,pr.id);}
   else if(pr.status==='pending'){const sn=workingSnapshot(pr.id),t=now();const id=Number(db.prepare("INSERT INTO property_revisions(property_id,version,kind,status,snapshot,hash,created,updated) VALUES(?,1,'initial','pending',?,?,?,?)").run(pr.id,J(sn),snapHash(sn),t,t).lastInsertRowid);db.prepare('UPDATE properties SET pending_revision_id=? WHERE id=?').run(id,pr.id);}});
  setUv(4);console.log('[db] migrated to schema v4 (listing revisions)');}});
function cleanSpec(s){s=s||{};const n=(v,a,b,d)=>{v=+v;return isFinite(v)?Math.max(a,Math.min(b,v)):d;};
 const sp={kind:clean(s.kind||'Living room',40),width:n(s.width,1.5,20,0),depth:n(s.depth,1.5,20,0),height:n(s.height,2.1,6,2.7),floor:clean(s.floor||'wood',20),doors:[],windows:[],measured:s.measured!==false,note:clean(s.note,300)};
 if(!sp.width||!sp.depth)throw bad('Room width and depth (metres) are required — measurements are never guessed');const wall=w=>['n','s','e','w'].includes(w)?w:'n';
 (Array.isArray(s.doors)?s.doors:[]).slice(0,8).forEach(d=>{const len=['n','s'].includes(wall(d.wall))?sp.width:sp.depth,w=n(d.width,.6,2.5,.9);sp.doors.push({wall:wall(d.wall),pos:n(d.pos,w/2,len-w/2,len/2),width:w});});
 (Array.isArray(s.windows)?s.windows:[]).slice(0,10).forEach(d=>{const len=['n','s'].includes(wall(d.wall))?sp.width:sp.depth,w=n(d.width,.4,4,1.2);sp.windows.push({wall:wall(d.wall),pos:n(d.pos,w/2,len-w/2,len/2),width:w,sill:n(d.sill,0,1.5,.9),head:n(d.head,1.2,sp.height,2.1)});});
 if(!sp.doors.length)throw bad('Add at least one door so the room can be entered');return sp;}
/* ───── subscriptions & access control (all enforced here, never in the UI) ───── */
function expireSubs(uid){db.prepare("UPDATE subscriptions SET status='expired',updated=? WHERE status IN('active','canceled') AND current_period_end<=?"+(uid?' AND user_id='+(+uid):'')).run(now(),now());}
function activeSub(uid){expireSubs(uid);return db.prepare("SELECT s.*,p.name plan_name,p.interval,p.price_cents,p.currency FROM subscriptions s JOIN subscription_plans p ON p.id=s.plan_id WHERE s.user_id=? AND s.status='active' AND s.current_period_end>? ORDER BY s.current_period_end DESC LIMIT 1").get(uid,now());}
const freeTotal=()=>Math.max(0,parseInt(setting('free_views'),10)||0);
const freeUsed=uid=>db.prepare('SELECT COUNT(*) c FROM property_views WHERE buyer_id=? AND free=1').get(uid).c;
/* ───── email verification, free-view entitlements, registration signals ─────
   A free view needs (1) a VERIFIED mailbox and (2) a row in view_credits. view_credits has user_id as primary key and canon_email UNIQUE,
   so a credit can be granted once per account AND once per mailbox (aliases / dots / +tags collapse to the same canon_email). */
const VERIFY_TTL=24*36e5;
const baseUrl=q=>{if(process.env.BASE_URL)return process.env.BASE_URL.replace(/\/+$/,'');return DEV?('http://'+(q.headers.host||('localhost:'+PORT))):null;};   // emailed links are never built from a client-supplied Host header in production
const ipSecret=()=>{const s=db.prepare("SELECT value FROM settings WHERE key='ip_hash_secret'").get();if(s)return s.value;const v=crypto.randomBytes(32).toString('hex');setSetting('ip_hash_secret',v);return v;};
const clientIp=q=>{if(process.env.TRUST_PROXY==='1'){const xf=String(q.headers['x-forwarded-for']||'').split(',').map(x=>x.trim()).filter(Boolean);if(xf.length)return xf[xf.length-1];}return q.socket.remoteAddress||'';};   // rightmost hop = the one OUR proxy appended
const ipHash=q=>crypto.createHmac('sha256',ipSecret()).update(clientIp(q)).digest('hex').slice(0,32);   // keyed hash: raw addresses are never stored
const ipBurstLimit=()=>Math.max(1,parseInt(setting('ip_burst_limit'),10)||5);
const extraBlockedDomains=()=>new Set(String(setting('blocked_email_domains')||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean));
function recordRegistration(uid,email,q){const canon=canonEmail(email),h=ipHash(q);
 const dup=db.prepare("SELECT COUNT(*) c FROM users WHERE role='buyer' AND email_canon=? AND id<>?").get(canon,uid).c;
 const burst=db.prepare('SELECT COUNT(DISTINCT user_id) c FROM registration_signals WHERE ip_hash=? AND created>? AND user_id<>?').get(h,now()-DAY,uid).c;
 const disp=isDisposableDomain(emailDomain(email),extraBlockedDomains())?1:0,lim=ipBurstLimit(),reasons=[];let score=0;
 if(disp){score+=60;reasons.push('disposable email domain');}
 if(dup){score+=50;reasons.push('same mailbox as '+dup+' other account(s) (alias / dots / +tag)');}
 if(burst>=lim){score+=40;reasons.push((burst+1)+' sign-ups from one network within 24 h');}else if(burst>=Math.ceil(lim/2)){score+=15;reasons.push((burst+1)+' sign-ups from one network within 24 h (possibly a shared network)');}
 db.prepare('INSERT OR REPLACE INTO registration_signals(user_id,ip_hash,canon_dupe,disposable,burst,score,flagged,reasons,credit_status,created) VALUES(?,?,?,?,?,?,?,?,?,?)').run(uid,h,dup?1:0,disp,burst,score,score>=40?1:0,J(reasons),'pending',now());}
const setCreditStatus=(uid,st)=>db.prepare('UPDATE registration_signals SET credit_status=? WHERE user_id=?').run(st,uid);
const creditRow=uid=>db.prepare('SELECT * FROM view_credits WHERE user_id=?').get(uid);
const isVerified=uid=>{const r=db.prepare('SELECT email_verified_at v FROM users WHERE id=?').get(uid);return !!(r&&r.v);};
/* ───── free-view credits: every credit is an explicit row ─────
   view_credits (one row per account AND per mailbox) is the ALLOCATION record; free_view_credits holds one row per credit
   ("slot"). An unused slot has no property; a consumed slot records which property used it and when. UNIQUE(user_id,slot) makes granting idempotent,
   a UNIQUE(user_id,property_id) index lets one property consume at most one credit, and consuming is a single atomic UPDATE — concurrent requests
   cannot create or spend a credit twice. Rows are never deleted, so consumed credits can never come back (not after a subscription lapses either). */
const slotStats=uid=>db.prepare('SELECT COUNT(*) total,COUNT(consumed_at) used FROM free_view_credits WHERE user_id=?').get(uid);
const creditGranted=uid=>slotStats(uid).total;
/* free_view_credits.source allows 'email_verified','email_phone_verified' (older rows, kept as history),'admin','legacy' — widened by migration v7. */
const SLOT_VERIFIED='email_verified';
function ensureSlots(uid,source){const st=db.prepare('INSERT INTO free_view_credits(user_id,slot,granted_at,source) VALUES(?,?,?,?)'),n=freeTotal();
 for(let i=1;i<=n;i++){try{st.run(uid,i,now(),source);}catch(e){if(!/UNIQUE/i.test(e.message))throw e;}}}   // only "this slot already exists" is ignored — any other failure is loud   // tops up to the configured allowance; consumed history keeps its slot numbers
/** spend ONE credit on property pid → 'ok' | 'already' (this property already holds one — reopening is free) | 'none' (nothing left) */
function consumeCredit(uid,pid){if(db.prepare('SELECT 1 FROM free_view_credits WHERE user_id=? AND property_id=?').get(uid,pid))return 'already';
 try{const r=db.prepare('UPDATE free_view_credits SET property_id=?,consumed_at=? WHERE id=(SELECT id FROM free_view_credits WHERE user_id=? AND property_id IS NULL ORDER BY slot LIMIT 1) AND property_id IS NULL').run(pid,now(),uid);return r.changes===1?'ok':'none';}
 catch(e){if(/UNIQUE/i.test(e.message))return 'already';throw e;}}
/** make the account's credits exist if (and only if) every rule allows it. Idempotent. Needs a VERIFIED EMAIL and nothing else: a phone number is optional contact data and never affects eligibility.
    Returns {status:'granted'|'held'|'duplicate'|'denied'|'unverified'|'n/a'} */
function tryGrantCredit(uid,opts){opts=opts||{};const u=db.prepare('SELECT * FROM users WHERE id=?').get(uid);if(!u||u.role!=='buyer')return {status:'n/a'};
 if(!u.email_verified_at)return {status:'unverified'};
 const src=opts.admin?'admin':SLOT_VERIFIED,sig=db.prepare('SELECT * FROM registration_signals WHERE user_id=?').get(uid);
 if(sig&&sig.credit_status==='denied'&&!opts.admin)return {status:'denied'};
 if(isDisposableDomain(emailDomain(u.email),extraBlockedDomains())){if(sig)setCreditStatus(uid,'denied');return {status:'denied'};}
 const have=creditRow(uid);
 if(have){ensureSlots(uid,src);return {status:'granted'};}      // an allocation already exists (earlier grant, a legacy record, or one made while a phone was required): kept as it is, topped up to the allowance, never duplicated
 if(db.prepare('SELECT 1 FROM view_credits WHERE canon_email=?').get(u.email_canon)){if(sig)setCreditStatus(uid,'duplicate');return {status:'duplicate',reason:'email'};}
 if(!opts.admin&&sig&&sig.ip_hash){const n=db.prepare("SELECT COUNT(*) c FROM view_credits c JOIN registration_signals s ON s.user_id=c.user_id WHERE s.ip_hash=? AND c.granted_at>? AND c.source<>'legacy'").get(sig.ip_hash,now()-DAY).c;
  if(n>=ipBurstLimit()){setCreditStatus(uid,'held');return {status:'held'};}}         // never blocks the account: the credits are held, then released automatically when the 24 h window clears (or by an admin)
 const g=freeTotal();if(g<=0)return {status:'granted'};
 try{db.prepare('INSERT INTO view_credits(user_id,canon_email,granted,source,granted_at) VALUES(?,?,?,?,?)').run(uid,u.email_canon,g,opts.admin?'admin':'email_verified',now());}
 catch(e){if(/UNIQUE/i.test(e.message)){if(sig)setCreditStatus(uid,'duplicate');return {status:'duplicate',reason:'email'};}throw e;}   // lost a race with another account for the same mailbox
 ensureSlots(uid,src);if(sig)setCreditStatus(uid,opts.admin?'admin_granted':'granted');return {status:'granted'};}
function entitlement(uid){const u=db.prepare('SELECT email_verified_at e FROM users WHERE id=?').get(uid),st0=slotStats(uid);
 const o={allowance:freeTotal(),emailVerified:!!(u&&u.e),total:st0.total,used:st0.used,remaining:0};
 if(!o.emailVerified){o.missing=['email'];o.status='unverified';return o;}
 const r=tryGrantCredit(uid),st=slotStats(uid);o.status=r.status;o.reason=r.reason;o.total=st.total;o.used=st.used;o.remaining=r.status==='granted'?Math.max(0,st.total-st.used):0;return o;}
const escHtml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function sendVerification(user,q){const t=now(),h=ipHash(q),toHash=sha(String(user.email).toLowerCase());
 const last=db.prepare("SELECT ts FROM email_send_log WHERE user_id=? AND kind='verify' ORDER BY ts DESC LIMIT 1").get(user.id);
 if(last&&t-last.ts<60e3){const w=Math.ceil((60e3-(t-last.ts))/1e3);throw new HttpErr(429,'Please wait '+w+' seconds before requesting another email.',{retry_after:w});}
 if(db.prepare("SELECT COUNT(*) c FROM email_send_log WHERE user_id=? AND kind='verify' AND ts>?").get(user.id,t-DAY).c>=5)throw new HttpErr(429,'Too many verification emails today — please try again tomorrow or contact support.',{retry_after:3600});
 if(db.prepare("SELECT COUNT(*) c FROM email_send_log WHERE to_hash=? AND kind='verify' AND ts>?").get(toHash,t-DAY).c>=5)throw new HttpErr(429,'Too many verification emails have been sent to this address.',{retry_after:3600});
 if(db.prepare("SELECT COUNT(*) c FROM email_send_log WHERE ip_hash=? AND kind='verify' AND ts>?").get(h,t-36e5).c>=30)throw new HttpErr(429,'Too many verification emails from this network — please try again later.',{retry_after:600});   // generous: shared networks are not punished
 const token=newToken(),base=baseUrl(q);
 db.prepare('DELETE FROM email_verifications WHERE user_id=? AND used_at IS NULL').run(user.id);                  // a new link replaces any older unused one
 db.prepare('INSERT INTO email_verifications(user_id,token_hash,email,created,expires) VALUES(?,?,?,?,?)').run(user.id,hashToken(token),user.email,t,t+VERIFY_TTL);   // only the hash is stored
 const link=base?base+'/#/verify/'+token:null;let status='unconfigured',err=null;
 if(!link){status='no-base-url';err='BASE_URL is not set';console.warn('[mail] BASE_URL is not set — verification emails cannot be sent');}
 else if(!mailer.configured()){status='unconfigured';if(DEV)console.log('[verification · DEVELOPMENT ONLY] '+user.email+' → '+link);else console.warn('[mail] no email provider configured (RESEND_API_KEY / MAIL_FROM) — verification email for account #'+user.id+' was not sent');}
 else{const nm=escHtml(user.name||'there');const r=await mailer.sendMail({to:user.email,subject:'Confirm your email address — AURUM',
   text:'Hi '+(user.name||'there')+',\n\nConfirm your email address to unlock your free property views:\n\n'+link+'\n\nThis link works once and expires in 24 hours. If you did not create an AURUM account you can ignore this message.\n',
   html:'<p>Hi '+nm+',</p><p>Confirm your email address to unlock your free property views:</p><p><a href="'+escHtml(link)+'">Confirm my email</a></p><p style="color:#666">This link works once and expires in 24 hours. If you did not create an AURUM account you can ignore this message.</p>',idempotencyKey:'verify-'+user.id+'-'+t});
  status=r.ok?'sent':'failed';err=r.ok?null:r.error;if(!r.ok)console.warn('[mail] verification email for account #'+user.id+' failed: '+r.error);}
 db.prepare('INSERT INTO email_send_log(user_id,kind,to_hash,ip_hash,ts,status,error) VALUES(?,?,?,?,?,?,?)').run(user.id,'verify',toHash,h,t,status,err);
 return {sent:status==='sent',status,delivery:mailer.configured()?'email':'none',devLink:DEV&&link?link:undefined,expires_in_hours:24};}
/** one place that turns "no free access" into the right HTTP error (403 = verification needed, 402 = paywall) */
function denyFree(acc,extra){extra=Object.assign({},extra||{});const e=acc.entitlement;if(e)Object.assign(extra,{freeViews:e.total||e.allowance,freeUsed:e.used,freeRemaining:e.remaining,missing:e.missing});
 if(acc.reason==='unverified')throw new HttpErr(403,'Please verify your email address to unlock your free property views.',Object.assign({code:'email_unverified',missing:['email']},extra));
 const msg={held:'Your free views are being reviewed because several sign-ups came from your network. Subscribing unlocks everything immediately.',
  duplicate:'Free views were already issued for this email address, so this account has none. Subscribe to keep exploring.',
  denied:'Free views are not available for this account. Subscribe to keep exploring.'}[acc.reason]||'You have used all of your free property views. Subscribe to keep exploring.';
 throw new HttpErr(402,msg,Object.assign({paywall:true,creditStatus:['held','duplicate','denied'].includes(acc.reason)?acc.reason:'used'},extra));}
/** decide whether buyer may open property pid; returns {ok,...}. Does NOT record anything. Enforced here, on the server, for every route. */
function accessFor(uid,pid){const sub=activeSub(uid);const v=db.prepare('SELECT * FROM property_views WHERE buyer_id=? AND property_id=?').get(uid,pid);
 if(sub)return {ok:true,sub,view:v};                                                  // Premium: unlimited, never touches free credits
 if(v&&v.free)return {ok:true,view:v,freeView:true};                                  // reopening an already unlocked property never costs another credit
 const e=entitlement(uid);if(e.status==='granted'&&e.remaining>0)return {ok:true,consume:true,entitlement:e};
 return {ok:false,reason:e.status==='granted'?'used':e.status,entitlement:e};}
function recordView(uid,pid,acc){const t=now();
 if(acc.consume&&consumeCredit(uid,pid)==='none')denyFree({reason:'used',entitlement:entitlement(uid)},{plans:plansPublic()});   // lost a race for the last credit → refuse instead of over-granting
 const v=db.prepare('SELECT id FROM property_views WHERE buyer_id=? AND property_id=?').get(uid,pid);
 if(v){db.prepare('UPDATE property_views SET view_count=view_count+1,last_ts=?,free=CASE WHEN ?=1 THEN 1 ELSE free END WHERE id=?').run(t,acc.consume?1:0,v.id);}   // a property first seen as Premium that later spends a free credit becomes a free view
 else{db.prepare('INSERT INTO property_views(buyer_id,property_id,free,view_count,first_ts,last_ts) VALUES(?,?,?,?,?,?)').run(uid,pid,acc.consume?1:0,1,t,t);}
 db.prepare('UPDATE properties SET total_views=total_views+1 WHERE id=?').run(pid);}
const planView=p=>({id:p.id,key:p.key,name:p.name,interval:p.interval,price_cents:p.price_cents,currency:p.currency,priced:p.price_cents!=null&&!!p.currency,benefits:JSON.parse(p.benefits),active:!!p.active});
const plansPublic=()=>db.prepare('SELECT * FROM subscription_plans WHERE active=1 ORDER BY sort,id').all().map(planView);
const addPeriod=(from,interval)=>{const d=new Date(from);if(interval==='year')d.setUTCFullYear(d.getUTCFullYear()+1);else d.setUTCMonth(d.getUTCMonth()+1);return d.getTime();};
function activatePlan(uid,plan,provider,ref,amount,detail){const cur=activeSub(uid),t=now();let sid;const start=cur&&cur.plan_id===plan.id?cur.current_period_end:t;const end=addPeriod(start,plan.interval);
 if(cur){db.prepare("UPDATE subscriptions SET plan_id=?,status='active',provider=?,provider_ref=?,current_period_end=?,cancel_at_period_end=0,updated=? WHERE id=?").run(plan.id,provider,ref,end,t,cur.id);sid=cur.id;}
 else sid=Number(db.prepare("INSERT INTO subscriptions(user_id,plan_id,status,provider,provider_ref,current_period_end,created,updated) VALUES(?,?,'active',?,?,?,?,?)").run(uid,plan.id,provider,ref,end,t,t).lastInsertRowid);
 db.prepare("INSERT INTO payments(user_id,subscription_id,plan_id,amount_cents,currency,status,provider,provider_ref,detail,ts) VALUES(?,?,?,?,?,'paid',?,?,?,?)").run(uid,sid,plan.id,amount,plan.currency,provider,ref,detail||'',t);
 notify(uid,'subscription','Premium activated','Your '+plan.name+' plan is active until '+new Date(end).toISOString().slice(0,10)+'.','#/buyer/subscription');return sid;}
const failPayment=(uid,plan,provider,ref,amount,why)=>{db.prepare("INSERT INTO payments(user_id,plan_id,amount_cents,currency,status,provider,provider_ref,detail,ts) VALUES(?,?,?,?,'failed',?,?,?,?)").run(uid,plan.id,amount,plan.currency,provider,ref,why,now());
 db.prepare("UPDATE subscriptions SET status='past_due',updated=? WHERE user_id=? AND status='active' AND provider=? AND current_period_end<=?").run(now(),uid,provider,now());notify(uid,'subscription','Payment failed',why,'#/buyer/subscription');};
const STRIPE=!!process.env.STRIPE_SECRET_KEY,SANDBOX=!STRIPE&&DEV;                       // the test gateway exists ONLY when AURUM_ENV=development
function luhn(n){let s=0,alt=false;for(let i=n.length-1;i>=0;i--){let d=+n[i];if(alt){d*=2;if(d>9)d-=9;}s+=d;alt=!alt;}return s%10===0;}
const TEST_CARDS={'4242424242424242':'ok','5555555555554444':'ok','4000000000000002':'Your card was declined.','4000000000009995':'Your card has insufficient funds.','4000000000000069':'Your card has expired.'};
/* ───── bookings ───── */
const validDay=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&!isNaN(new Date(d+'T00:00:00Z'));
const hhmm=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const toMin=t=>{const m=/^(\d\d):(\d\d)$/.exec(t);return m?+m[1]*60+ +m[2]:-1;};
function slotsFor(sellerId,day,excludeBooking){if(!validDay(day))throw bad('Pick a valid date');const dt=new Date(day+'T00:00:00Z'),today=new Date(new Date().toISOString().slice(0,10)+'T00:00:00Z'),hz=Math.min(365,parseInt(setting('booking_horizon_days'),10)||60);
 if(dt<today||dt>new Date(+today+hz*DAY))return {open:false,slots:[]};const a=db.prepare('SELECT * FROM availability_slots WHERE seller_id=? AND weekday=?').get(sellerId,dt.getUTCDay());if(!a||!a.active)return {open:false,slots:[]};
 const taken=new Set(db.prepare("SELECT slot FROM bookings WHERE seller_id=? AND day=? AND status IN('pending','accepted','rescheduled')"+(excludeBooking?' AND id<>'+(+excludeBooking):'')).all(sellerId,day).map(r=>r.slot));
 const isToday=day===new Date().toISOString().slice(0,10),nowM=new Date().getUTCHours()*60+new Date().getUTCMinutes();const out=[];
 for(let m=a.start_min;m+a.slot_min<=a.end_min;m+=a.slot_min){const t=hhmm(m);out.push({time:t,available:!taken.has(t)&&!(isToday&&m<=nowM+30)});}return {open:true,slots:out};}
const slotFree=(sellerId,day,slot,excl)=>{const r=slotsFor(sellerId,day,excl);return r.open&&r.slots.some(s=>s.time===slot&&s.available);};
function bookingView(b){const p=propRow(b.property_id),sn=liveSnap(p),d=sn?sn.data:(p?JSON.parse(p.data):{});const sl=sellerOf(b.seller_id),by=db.prepare('SELECT name,email,phone FROM users WHERE id=?').get(b.buyer_id);
 return {id:b.id,ref:b.ref,status:b.status,day:b.day,slot:b.slot,message:b.message,reject_reason:b.reject_reason,changed_by:b.changed_by,updated:b.updated,created:b.created,
  property:{id:b.property_id,code:p&&p.code,name:d.name,location:d.location,cover:sn?liveCover(sn):(p?coverOf(p.id):null)},seller:{id:b.seller_id,code:code('S',b.seller_id),name:sl&&sl.name,email:sl&&sl.email,phone:sl&&sl.phone},
  buyer:{id:b.buyer_id,code:code('B',b.buyer_id),name:b.name,email:b.email,phone:b.phone,account_name:by&&by.name}};}
const fmtSlot=b=>b.day+' '+b.slot;
const activeBk=['pending','accepted','rescheduled'];
function setStatus(b,status,by,extra){db.prepare('UPDATE bookings SET status=?,changed_by=?,reject_reason=?,updated=? WHERE id=?').run(status,by,extra||null,now(),b.id);}
/* ───── routes ───── */
let mm;
async function api(q,s,url){
 const m=q.method,p=url.pathname,u=userOf(q);
 if(m!=='GET'&&m!=='HEAD'&&!/^\/api\/owner\/properties\/\d+\/media$/.test(p)&&p!=='/api/scan/callback'&&p!=='/api/stripe/webhook'){if(!(q.headers['content-type']||'').includes('application/json')&&q.headers['x-requested-with']!=='aurum')throw bad('Bad request');}
 /* ── auth ── */
 if(p==='/api/auth/me'&&m==='GET')return send(s,200,{user:pubUser(u)});
 if(p==='/api/auth/config'&&m==='GET')return send(s,200,{google:!!process.env.GOOGLE_CLIENT_ID,googleClientId:process.env.GOOGLE_CLIENT_ID||null,scanService:!!process.env.SCAN_API_URL,dev:DEV,payments:STRIPE?'stripe':SANDBOX?'sandbox':'none',freeViews:freeTotal(),approval:setting('listing_approval'),emailVerification:true,mail:mailer.configured()});
 if(p==='/api/auth/register'&&m==='POST'){const b=await readJSON(q);if(!['buyer','owner'].includes(b.role))throw bad('Choose a portal');const email=clean(b.email,200).toLowerCase(),name=clean(b.name,80),pw=String(b.password||'');
  if(name.length<2)throw bad('Enter your name');if(!okEmail(email))throw bad('Enter a valid email address');if(pw.length<8||pw.length>128||!/[a-z]/i.test(pw)||!/\d/.test(pw))throw bad('Password must be 8+ characters with letters and a number');
  if(b.role==='buyer'&&isDisposableDomain(emailDomain(email),extraBlockedDomains()))throw bad('Please use a permanent email address — temporary or disposable mailboxes are not accepted.');
  if(limited('reg|'+clientIp(q),30,36e5))throw new HttpErr(429,'Too many sign-ups, try later');
  if(db.prepare('SELECT 1 FROM users WHERE email=? AND role=?').get(email,b.role))throw new HttpErr(409,'An account with this email already exists in this portal — sign in instead');
  const id=createUser(b.role,name,email,clean(b.phone,30),pw);if(b.role==='buyer')recordRegistration(id,email,q);const c=startSession(s,q,id);
  let verification=null;if(b.role==='buyer')verification=await sendVerification({id,email,name},q).catch(e=>({sent:false,status:'rate-limited',error:e.message,retry_after:e.extra&&e.extra.retry_after}));
  return send(s,201,{user:pubUser({id,role:b.role,name,email,phone:clean(b.phone,30),email_verified_at:null}),verification},{'Set-Cookie':c});}
 if(p==='/api/auth/verify'&&m==='POST'){const b=await readJSON(q);if(limited('verify|'+clientIp(q),60,6e5))throw new HttpErr(429,'Too many attempts — wait a few minutes');
  const tok=String(b.token||''),invalid=()=>new HttpErr(400,'This verification link is not valid.',{code:'invalid'});if(!/^[A-Za-z0-9_-]{43}$/.test(tok))throw invalid();
  const row=db.prepare('SELECT * FROM email_verifications WHERE token_hash=?').get(hashToken(tok));if(!row)throw invalid();
  if(row.used_at)throw new HttpErr(400,'This verification link has already been used.',{code:'used'});
  if(row.expires<now())throw new HttpErr(400,'This verification link has expired. Request a new one.',{code:'expired'});
  const usr=db.prepare('SELECT * FROM users WHERE id=?').get(row.user_id);if(!usr||usr.status!=='active'||usr.email!==row.email)throw invalid();
  const claimed=db.prepare('UPDATE email_verifications SET used_at=? WHERE id=? AND used_at IS NULL').run(now(),row.id);       // atomic: only one request can ever consume a token
  if(!claimed.changes)throw new HttpErr(400,'This verification link has already been used.',{code:'used'});
  db.prepare('UPDATE users SET email_verified_at=COALESCE(email_verified_at,?) WHERE id=?').run(now(),usr.id);
  const credit=usr.role==='buyer'?tryGrantCredit(usr.id):{status:'n/a'};
  {const ent=usr.role==='buyer'?entitlement(usr.id):null;notify(usr.id,'account','Email verified',!ent?'Thanks — your email is verified.':ent.status==='granted'?(ent.remaining>0?'Thanks! You have '+ent.remaining+' free property view'+(ent.remaining===1?'':'s')+' ready.':'Thanks — your email is verified.'):ent.status==='held'?'Thanks — your email is verified. Your free views are being reviewed because of several sign-ups from your network.':ent.status==='duplicate'?'Thanks — your email is verified. Free views were already issued for this mailbox.':'Thanks — your email is verified.','#/market');}
  return send(s,200,{ok:1,verified:true,credit,entitlement:usr.role==='buyer'?entitlement(usr.id):null});}
 if(p==='/api/auth/resend-verification'&&m==='POST'){need(u,'buyer');const row=db.prepare('SELECT * FROM users WHERE id=?').get(u.id);if(row.email_verified_at)return send(s,200,{ok:1,alreadyVerified:true});
  const v=await sendVerification(row,q);return send(s,200,{ok:1,verification:v});}
if(p==='/api/auth/login'&&m==='POST'){const b=await readJSON(q);const email=clean(b.email,200).toLowerCase();if(!['buyer','owner','admin'].includes(b.role))throw bad('Choose a portal');
  if(limited('login|'+clientIp(q)+'|'+email,8,6e5))throw new HttpErr(429,'Too many attempts — wait a few minutes');
  const r=db.prepare('SELECT * FROM users WHERE email=? AND role=?').get(email,b.role);const ok=r&&r.pass_hash&&crypto.timingSafeEqual(Buffer.from(hashPw(String(b.password||''),r.salt),'hex'),Buffer.from(r.pass_hash,'hex'));
  if(!ok)throw new HttpErr(401,'Email or password is incorrect (buyer, seller and admin accounts are separate)');if(r.status!=='active')throw forbid('This account has been suspended'+(r.suspend_reason?': '+r.suspend_reason:'')+'. Contact support.');
  const c=startSession(s,q,r.id);return send(s,200,{user:pubUser(r)},{'Set-Cookie':c});}
 if(p==='/api/auth/logout'&&m==='POST'){const t=cookie(q).aurum_sid;if(t)db.prepare('DELETE FROM sessions WHERE tok=?').run(sha(t));return send(s,200,{ok:1},{'Set-Cookie':'aurum_sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'});}
 if(p==='/api/auth/forgot'&&m==='POST'){const b=await readJSON(q);const email=clean(b.email,200).toLowerCase();if(!['buyer','owner','admin'].includes(b.role))throw bad('Choose a portal');if(limited('forgot|'+clientIp(q),10,36e5))throw new HttpErr(429,'Too many requests');
  const r=db.prepare('SELECT * FROM users WHERE email=? AND role=?').get(email,b.role);let link=null;if(r){const tok=crypto.randomBytes(24).toString('hex');db.prepare('INSERT INTO resets VALUES(?,?,?,0)').run(sha(tok),r.id,now()+30*6e4);if(DEV){link='/#/reset/'+tok;console.log('[password reset · DEVELOPMENT ONLY] '+email+' ('+b.role+') → http://localhost:'+PORT+link);}
   else console.log('[password reset] requested for account #'+r.id+' — no mail transport is configured, so nothing was delivered (token and address are never logged in production)');}
  return send(s,200,{ok:1,message:'If that account exists, a reset link has been sent.',emailDelivery:false,devLink:DEV?link:undefined});}
 if(p==='/api/auth/reset'&&m==='POST'){const b=await readJSON(q),pw=String(b.password||'');if(pw.length<8||!/[a-z]/i.test(pw)||!/\d/.test(pw))throw bad('Password must be 8+ characters with letters and a number');
  const r=db.prepare('SELECT * FROM resets WHERE tok=?').get(sha(String(b.token||'')));if(!r||r.used||r.exp<now())throw bad('This reset link is invalid or has expired');
  const salt=crypto.randomBytes(16).toString('hex');db.prepare('UPDATE users SET pass_hash=?,salt=? WHERE id=?').run(hashPw(pw,salt),salt,r.user_id);db.prepare('UPDATE resets SET used=1 WHERE tok=?').run(r.tok);db.prepare('DELETE FROM sessions WHERE user_id=?').run(r.user_id);return send(s,200,{ok:1});}
 if(p==='/api/auth/google'&&m==='POST'){if(!process.env.GOOGLE_CLIENT_ID)return send(s,501,{error:'Google sign-in is not configured on this server (set GOOGLE_CLIENT_ID).'});const b=await readJSON(q);if(!['buyer','owner'].includes(b.role))throw bad('Choose a portal');
  const r=await fetch('https://oauth2.googleapis.com/tokeninfo?id_token='+encodeURIComponent(String(b.credential||'')));if(!r.ok)throw new HttpErr(401,'Google could not verify that sign-in');const t=await r.json();
  if(t.aud!==process.env.GOOGLE_CLIENT_ID||!(t.email_verified===true||t.email_verified==='true'))throw new HttpErr(401,'Google sign-in rejected');const email=String(t.email).toLowerCase();
  let usr=db.prepare('SELECT * FROM users WHERE email=? AND role=?').get(email,b.role);if(!usr){const id=createUser(b.role,clean(t.name||email.split('@')[0],80),email,'',null,t.sub);if(b.role==='buyer'){recordRegistration(id,email,q);tryGrantCredit(id);}usr=db.prepare('SELECT * FROM users WHERE id=?').get(id);}
  else if(!usr.email_verified_at){db.prepare('UPDATE users SET email_verified_at=? WHERE id=?').run(now(),usr.id);if(usr.role==='buyer')tryGrantCredit(usr.id);usr=db.prepare('SELECT * FROM users WHERE id=?').get(usr.id);}   // Google confirmed this mailbox
  if(usr.status!=='active')throw forbid('This account has been suspended');const c=startSession(s,q,usr.id);return send(s,200,{user:pubUser(usr)},{'Set-Cookie':c});}
 /* ── notifications (any signed-in user) ── */
 if(p==='/api/notifications'&&m==='GET'){need(u);return send(s,200,{unread:db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id=? AND read=0').get(u.id).c,items:db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY ts DESC LIMIT 60').all(u.id)});}
 if(p==='/api/notifications/read'&&m==='POST'){need(u);db.prepare('UPDATE notifications SET read=1 WHERE user_id=?').run(u.id);return send(s,200,{ok:1});}
 /* ── marketplace: public preview cards, gated details ── */
 if(p==='/api/market/properties'&&m==='GET'){const qs=url.searchParams,q0=clean(qs.get('q'),80).toLowerCase(),ty=clean(qs.get('type'),60),bd=+qs.get('beds')||0;
  const rows=db.prepare(`SELECT p.* FROM properties p JOIN users u ON u.id=p.seller_id WHERE ${PUBLIC_SQL} ORDER BY p.published_at DESC LIMIT 500`).all().map(card).filter(c=>(!q0||(c.name+' '+c.location+' '+c.type).toLowerCase().includes(q0))&&(!ty||c.type===ty)&&(!bd||c.bedrooms>=bd));
  let viewed=[];if(u&&u.role==='buyer')viewed=db.prepare('SELECT property_id,free FROM property_views WHERE buyer_id=?').all(u.id);
  return send(s,200,{properties:rows,types:[...new Set(rows.map(r=>r.type).filter(Boolean))],viewed});}
 if((mm=p.match(/^\/api\/market\/properties\/(\d+)$/))&&m==='GET'){need(u,'buyer');const pr=db.prepare(`SELECT p.* FROM properties p JOIN users u ON u.id=p.seller_id WHERE p.id=? AND ${PUBLIC_SQL}`).get(+mm[1]);if(!pr)throw nf('This property is not available');
  const acc=accessFor(u.id,pr.id);if(!acc.ok)denyFree(acc,{plans:plansPublic(),payments:STRIPE?'stripe':SANDBOX?'sandbox':'none',property:card(pr)});
  recordView(u.id,pr.id,acc);const v=publicView(pr);const sl=sellerOf(pr.seller_id);v.seller={id:sl.id,code:code('S',sl.id),name:sl.name};
  v.saved=!!db.prepare('SELECT 1 FROM saved_properties WHERE buyer_id=? AND property_id=?').get(u.id,pr.id);{const ent=entitlement(u.id);v.access={premium:!!acc.sub,freeView:!acc.sub&&acc.consume===true,unlockedFree:!acc.sub,freeUsed:ent.used,freeTotal:ent.total||ent.allowance,freeRemaining:ent.remaining,allowance:ent.allowance};}
  v.media=v.media.filter(x=>['photo','plan','video'].includes(x.kind));return send(s,200,{property:v});}
 if((mm=p.match(/^\/api\/market\/properties\/(\d+)\/slots$/))&&m==='GET'){need(u,'buyer');const pr=db.prepare(`SELECT p.* FROM properties p JOIN users u ON u.id=p.seller_id WHERE p.id=? AND ${PUBLIC_SQL}`).get(+mm[1]);if(!pr)throw nf();
  if(!activeSub(u.id))throw new HttpErr(402,'Booking demo calls is a premium feature',{paywall:true,plans:plansPublic()});const r=slotsFor(pr.seller_id,String(url.searchParams.get('date')),+url.searchParams.get('exclude')||0);return send(s,200,Object.assign({date:url.searchParams.get('date'),seller:sellerOf(pr.seller_id).name},r));}
 if((mm=p.match(/^\/api\/market\/properties\/(\d+)\/book$/))&&m==='POST'){need(u,'buyer');const pr=db.prepare(`SELECT p.* FROM properties p JOIN users u ON u.id=p.seller_id WHERE p.id=? AND ${PUBLIC_SQL}`).get(+mm[1]);if(!pr)throw nf('This property is not available');
  if(!activeSub(u.id))throw new HttpErr(402,'Booking demo calls is a premium feature',{paywall:true,plans:plansPublic()});
  const b=await readJSON(q),day=String(b.day||''),slot=String(b.slot||''),name=clean(b.name,80),email=clean(b.email,200).toLowerCase(),phone=clean(b.phone,30);
  if(!validDay(day))throw bad('Choose a date');if(toMin(slot)<0)throw bad('Choose a time slot');if(name.length<2)throw bad('Enter your name');if(!okEmail(email))throw bad('Enter a valid email');if(!/^[+\d][\d\s()-]{6,}$/.test(phone))throw bad('Enter a valid phone number');
  if(limited('bk|'+u.id,20,36e5))throw new HttpErr(429,'Too many bookings — try later');if(!slotFree(pr.seller_id,day,slot))throw new HttpErr(409,'That time is not available — please pick another slot');
  if(db.prepare("SELECT 1 FROM bookings WHERE buyer_id=? AND property_id=? AND status IN('pending','accepted','rescheduled')").get(u.id,pr.id))throw new HttpErr(409,'You already have an open demo call for this property — reschedule or cancel it first');
  const ref='AUR-'+crypto.randomBytes(3).toString('hex').toUpperCase(),t=now();let id;
  try{id=Number(db.prepare('INSERT INTO bookings(ref,buyer_id,seller_id,property_id,day,slot,name,email,phone,message,status,changed_by,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(ref,u.id,pr.seller_id,pr.id,day,slot,name,email,phone,clean(b.message,800),'pending','buyer',t,t).lastInsertRowid);}
  catch(e){if(/UNIQUE/i.test(e.message))throw new HttpErr(409,'That time was just taken — please pick another slot');throw e;}
  const nm=liveName(pr);notify(u.id,'booking','Demo call requested','Your request for '+nm+' on '+day+' at '+slot+' was sent to the seller (ref '+ref+').','#/buyer/bookings');
  notify(pr.seller_id,'booking','New demo call request',name+' wants a demo call for '+nm+' on '+day+' at '+slot+'.','#/owner/bookings');
  return send(s,201,{booking:bookingView(db.prepare('SELECT * FROM bookings WHERE id=?').get(id))});}
 if((mm=p.match(/^\/api\/market\/properties\/(\d+)\/enquiry$/))&&m==='POST'){need(u,'buyer');const pr=db.prepare(`SELECT p.* FROM properties p JOIN users u ON u.id=p.seller_id WHERE p.id=? AND ${PUBLIC_SQL}`).get(+mm[1]);if(!pr)throw nf();
  {const a=accessFor(u.id,pr.id);if(!a.ok)denyFree(a,{plans:plansPublic()});if(a.consume)throw new HttpErr(403,'Open the property first to contact its seller.',{code:'not_unlocked'});}const msg=clean((await readJSON(q)).message,1500);if(msg.length<5)throw bad('Write a short message (5+ characters)');
  if(limited('enq|'+u.id,20,36e5))throw new HttpErr(429,'Too many enquiries — try later');db.prepare('INSERT INTO enquiries(buyer_id,seller_id,property_id,message,ts) VALUES(?,?,?,?,?)').run(u.id,pr.seller_id,pr.id,msg,now());notify(pr.seller_id,'enquiry','New enquiry',u.name+' asked about '+liveName(pr)+': '+msg.slice(0,120),'#/owner/bookings');return send(s,201,{ok:1});}
 if((mm=p.match(/^\/api\/market\/saved\/(\d+)$/))){need(u,'buyer');const pr=db.prepare(`SELECT p.id FROM properties p JOIN users u ON u.id=p.seller_id WHERE p.id=? AND ${PUBLIC_SQL}`).get(+mm[1]);
  if(m==='PUT'){if(!pr)throw nf();if(!activeSub(u.id))throw new HttpErr(402,'Saving and shortlisting is a premium feature',{paywall:true,plans:plansPublic()});db.prepare('INSERT OR REPLACE INTO saved_properties VALUES(?,?,?)').run(u.id,pr.id,now());return send(s,200,{ok:1});}
  if(m==='DELETE'){db.prepare('DELETE FROM saved_properties WHERE buyer_id=? AND property_id=?').run(u.id,+mm[1]);return send(s,200,{ok:1});}}
 /* ── buyer dashboard ── */
 if(p==='/api/me/dashboard'&&m==='GET'){need(u,'buyer');const sub=activeSub(u.id);
  const cardOf=id=>{const r=db.prepare('SELECT p.* FROM properties p JOIN users s ON s.id=p.seller_id WHERE p.id=?').get(id);return r&&card(r);};
  const saved=db.prepare('SELECT property_id,ts FROM saved_properties WHERE buyer_id=? ORDER BY ts DESC').all(u.id).map(x=>Object.assign({ts:x.ts},cardOf(x.property_id))).filter(x=>x.id);
  const hist=db.prepare('SELECT property_id,view_count,first_ts,last_ts,free FROM property_views WHERE buyer_id=? ORDER BY last_ts DESC').all(u.id);
  return send(s,200,{subscription:subSummary(u.id),saved,history:sub?hist.map(x=>Object.assign({views:x.view_count,last:x.last_ts},cardOf(x.property_id))).filter(x=>x.id):{locked:true,count:hist.length},historyLocked:!sub,
   bookings:db.prepare('SELECT * FROM bookings WHERE buyer_id=? ORDER BY day DESC,slot DESC').all(u.id).map(bookingView),
   access:(()=>{const e=entitlement(u.id);return {freeTotal:e.total||e.allowance,freeUsed:e.used,freeRemaining:e.remaining,allowance:e.allowance,premium:!!sub,emailVerified:e.emailVerified,entitlement:e};})()});}
 if((mm=p.match(/^\/api\/bookings\/(\d+)\/(reschedule|cancel)$/))&&m==='POST'){need(u,'buyer');const b=db.prepare('SELECT * FROM bookings WHERE id=? AND buyer_id=?').get(+mm[1],u.id);if(!b)throw nf('Booking not found');if(!activeBk.includes(b.status))throw bad('This booking can no longer be changed ('+b.status+')');
  const nm=liveName(b.property_id);
  if(mm[2]==='cancel'){setStatus(b,'cancelled','buyer');notify(b.seller_id,'booking','Demo call cancelled',b.name+' cancelled the call for '+nm+' ('+fmtSlot(b)+').','#/owner/bookings');notify(u.id,'booking','Booking cancelled','Your demo call for '+nm+' was cancelled.','#/buyer/bookings');return send(s,200,{booking:bookingView(db.prepare('SELECT * FROM bookings WHERE id=?').get(b.id))});}
  const x=await readJSON(q),day=String(x.day||''),slot=String(x.slot||'');if(!slotFree(b.seller_id,day,slot,b.id))throw new HttpErr(409,'That time is not available');
  try{db.prepare("UPDATE bookings SET day=?,slot=?,status='pending',changed_by='buyer',reject_reason=NULL,updated=? WHERE id=?").run(day,slot,now(),b.id);}catch(e){if(/UNIQUE/i.test(e.message))throw new HttpErr(409,'That time was just taken');throw e;}
  notify(b.seller_id,'booking','Demo call rescheduled',b.name+' moved the call for '+nm+' to '+day+' at '+slot+' — please confirm.','#/owner/bookings');notify(u.id,'booking','Reschedule requested','New time '+day+' '+slot+' sent to the seller.','#/buyer/bookings');
  return send(s,200,{booking:bookingView(db.prepare('SELECT * FROM bookings WHERE id=?').get(b.id))});}
 /* ── subscription ── */
 if(p==='/api/subscription'&&m==='GET'){need(u,'buyer');return send(s,200,{subscription:subSummary(u.id),plans:plansPublic(),payments:db.prepare('SELECT id,amount_cents,currency,status,provider,detail,ts FROM payments WHERE user_id=? ORDER BY ts DESC').all(u.id),provider:STRIPE?'stripe':SANDBOX?'sandbox':'none',entitlement:entitlement(u.id),freeTotal:entitlement(u.id).total||freeTotal(),freeUsed:entitlement(u.id).used,freeRemaining:entitlement(u.id).remaining,emailVerified:isVerified(u.id)});}
 if(p==='/api/subscription/checkout'&&m==='POST'){need(u,'buyer');{const vu=db.prepare('SELECT email_verified_at,legacy_ok FROM users WHERE id=?').get(u.id);if(!vu.email_verified_at&&!vu.legacy_ok)throw new HttpErr(403,'Verify your email address before subscribing.',{code:'email_unverified'});}const b=await readJSON(q),plan=db.prepare('SELECT * FROM subscription_plans WHERE id=? AND active=1').get(+b.plan_id);if(!plan)throw nf('Plan not found');
  if(plan.price_cents==null||!plan.currency)throw new HttpErr(409,'This plan has no price yet — an administrator must set pricing before it can be purchased.');
  if(limited('co|'+u.id,20,36e5))throw new HttpErr(429,'Too many attempts');
  if(STRIPE){const base=process.env.BASE_URL||('http://localhost:'+PORT),f=new URLSearchParams();f.set('mode','subscription');f.set('success_url',base+'/#/buyer/subscription?paid=1');f.set('cancel_url',base+'/#/buyer/subscription');f.set('client_reference_id',String(u.id));f.set('customer_email',u.email);f.set('metadata[plan_id]',String(plan.id));f.set('metadata[user_id]',String(u.id));
   f.set('line_items[0][quantity]','1');f.set('line_items[0][price_data][currency]',plan.currency.toLowerCase());f.set('line_items[0][price_data][unit_amount]',String(plan.price_cents));f.set('line_items[0][price_data][recurring][interval]',plan.interval);f.set('line_items[0][price_data][product_data][name]','AURUM Premium — '+plan.name);
   const r=await fetch('https://api.stripe.com/v1/checkout/sessions',{method:'POST',headers:{Authorization:'Bearer '+process.env.STRIPE_SECRET_KEY,'Content-Type':'application/x-www-form-urlencoded'},body:f});const j=await r.json();if(!r.ok)throw new HttpErr(502,'Payment provider error: '+((j.error&&j.error.message)||r.status));
   db.prepare("INSERT INTO checkouts(id,user_id,plan_id,provider,amount_cents,currency,ts) VALUES(?,?,?,'stripe',?,?,?)").run(j.id,u.id,plan.id,plan.price_cents,plan.currency,now());return send(s,200,{provider:'stripe',url:j.url,checkout_id:j.id});}
  if(!SANDBOX)throw new HttpErr(503,'No payment provider is configured on this server');
  const id='cs_sandbox_'+crypto.randomBytes(10).toString('hex');db.prepare("INSERT INTO checkouts(id,user_id,plan_id,provider,amount_cents,currency,ts) VALUES(?,?,?,'sandbox',?,?,?)").run(id,u.id,plan.id,plan.price_cents,plan.currency,now());
  return send(s,200,{provider:'sandbox',checkout_id:id,plan:planView(plan),note:'SANDBOX gateway — no real money moves. Use test card 4242 4242 4242 4242 (any future expiry, any CVC).'});}
 if(p==='/api/subscription/sandbox/pay'&&m==='POST'){need(u,'buyer');if(!SANDBOX)throw forbid('The sandbox gateway is disabled');const b=await readJSON(q);const co=db.prepare("SELECT * FROM checkouts WHERE id=? AND user_id=? AND provider='sandbox'").get(String(b.checkout_id||''),u.id);if(!co||co.status!=='pending')throw bad('This checkout is no longer valid — start again');
  const plan=db.prepare('SELECT * FROM subscription_plans WHERE id=?').get(co.plan_id),num=String(b.card_number||'').replace(/\s+/g,''),exp=String(b.exp||''),cvc=String(b.cvc||'');
  if(!/^\d{13,19}$/.test(num)||!luhn(num))throw bad('Enter a valid card number (sandbox: use a Stripe-style test card)');if(!/^(0[1-9]|1[0-2])\s*\/\s*\d{2}$/.test(exp))throw bad('Enter expiry as MM/YY');if(!/^\d{3,4}$/.test(cvc))throw bad('Enter the 3-digit security code');
  const [mo,yr]=exp.split('/').map(x=>+x.trim());if(new Date(2000+yr,mo,0,23,59)<new Date())throw bad('This card has expired');
  const verdict=TEST_CARDS[num];if(!verdict)throw bad('Sandbox only accepts test cards (e.g. 4242 4242 4242 4242). Real cards are never processed here.');
  if(verdict!=='ok'){failPayment(u.id,plan,'sandbox',co.id,co.amount_cents,verdict);throw new HttpErr(402,verdict+' (sandbox test card)');}
  db.prepare("UPDATE checkouts SET status='complete' WHERE id=?").run(co.id);activatePlan(u.id,plan,'sandbox',co.id,co.amount_cents,'sandbox test payment');return send(s,200,{ok:1,subscription:subSummary(u.id)});}
 if(p==='/api/subscription/cancel'&&m==='POST'){need(u,'buyer');const sub=activeSub(u.id);if(!sub)throw bad('You have no active subscription');
  if(STRIPE&&sub.provider==='stripe'&&sub.provider_ref&&sub.provider_ref.startsWith('sub_')){const r=await fetch('https://api.stripe.com/v1/subscriptions/'+sub.provider_ref,{method:'POST',headers:{Authorization:'Bearer '+process.env.STRIPE_SECRET_KEY,'Content-Type':'application/x-www-form-urlencoded'},body:'cancel_at_period_end=true'});if(!r.ok)throw new HttpErr(502,'Could not cancel with the payment provider');}
  db.prepare('UPDATE subscriptions SET cancel_at_period_end=1,updated=? WHERE id=?').run(now(),sub.id);notify(u.id,'subscription','Subscription will end','Access continues until '+new Date(sub.current_period_end).toISOString().slice(0,10)+'.','#/buyer/subscription');return send(s,200,{subscription:subSummary(u.id)});}
 if(p==='/api/subscription/resume'&&m==='POST'){need(u,'buyer');const sub=activeSub(u.id);if(!sub)throw bad('No active subscription');db.prepare('UPDATE subscriptions SET cancel_at_period_end=0,updated=? WHERE id=?').run(now(),sub.id);return send(s,200,{subscription:subSummary(u.id)});}
 if(p==='/api/stripe/webhook'&&m==='POST'){if(!STRIPE||!process.env.STRIPE_WEBHOOK_SECRET)throw nf();const raw=await readBody(q,1e6),sig=String(q.headers['stripe-signature']||''),parts=Object.fromEntries(sig.split(',').map(x=>x.split('=')));
  const exp=crypto.createHmac('sha256',process.env.STRIPE_WEBHOOK_SECRET).update(parts.t+'.'+raw.toString()).digest('hex');if(!parts.v1||parts.v1.length!==exp.length||!crypto.timingSafeEqual(Buffer.from(parts.v1),Buffer.from(exp))||Math.abs(Date.now()/1000-(+parts.t))>600)throw forbid('Bad signature');
  const ev=JSON.parse(raw.toString()),o=ev.data.object;
  if(ev.type==='checkout.session.completed'){const co=db.prepare("SELECT * FROM checkouts WHERE id=? AND provider='stripe'").get(o.id);if(co&&co.status==='pending'){const plan=db.prepare('SELECT * FROM subscription_plans WHERE id=?').get(co.plan_id);db.prepare("UPDATE checkouts SET status='complete' WHERE id=?").run(co.id);activatePlan(co.user_id,plan,'stripe',o.subscription||o.id,co.amount_cents,'stripe checkout');}}
  if(ev.type==='invoice.payment_failed'){const sub=db.prepare("SELECT * FROM subscriptions WHERE provider='stripe' AND provider_ref=?").get(o.subscription);if(sub){const plan=db.prepare('SELECT * FROM subscription_plans WHERE id=?').get(sub.plan_id);db.prepare("UPDATE subscriptions SET status='past_due',updated=? WHERE id=?").run(now(),sub.id);failPayment(sub.user_id,plan,'stripe',o.id,o.amount_due||0,'Payment failed');}}
  if(ev.type==='invoice.paid'){const sub=db.prepare("SELECT * FROM subscriptions WHERE provider='stripe' AND provider_ref=?").get(o.subscription);if(sub&&o.billing_reason==='subscription_cycle'){const plan=db.prepare('SELECT * FROM subscription_plans WHERE id=?').get(sub.plan_id);db.prepare("UPDATE subscriptions SET status='expired' WHERE id=?").run(sub.id);activatePlan(sub.user_id,plan,'stripe',o.subscription,o.amount_paid,'stripe renewal');}}
  if(ev.type==='customer.subscription.deleted'){db.prepare("UPDATE subscriptions SET status='canceled',current_period_end=MIN(current_period_end,?),updated=? WHERE provider='stripe' AND provider_ref=?").run(now(),now(),o.id);}
  return send(s,200,{received:true});}
 /* ── seller ── */
 if(p==='/api/owner/properties'&&m==='GET'){need(u,'owner');return send(s,200,{properties:db.prepare('SELECT * FROM properties WHERE seller_id=? ORDER BY updated DESC').all(u.id).map(r=>propView(r,true))});}
 if(p==='/api/owner/properties'&&m==='POST'){need(u,'owner');const b=await readJSON(q),d=cleanListing(b);if(d.name.length<3)throw bad('Give the property a name');const t=now();
  const id=Number(db.prepare("INSERT INTO properties(seller_id,status,data,created,updated) VALUES(?,'draft',?,?,?)").run(u.id,J(d),t,t).lastInsertRowid);db.prepare('UPDATE properties SET code=? WHERE id=?').run(code('P',id),id);return send(s,201,{property:propView(db.prepare('SELECT * FROM properties WHERE id=?').get(id),true)});}
 if((mm=p.match(/^\/api\/owner\/properties\/(\d+)$/))){need(u,'owner');const row=ownProp(u,mm[1]);
  if(m==='GET')return send(s,200,{property:propView(row,true)});
  if(m==='PUT'){const d=cleanListing(await readJSON(q));if(d.name.length<3)throw bad('Give the property a name');db.prepare('UPDATE properties SET data=?,updated=? WHERE id=?').run(J(d),now(),row.id);afterWorkingChange(row.id);return send(s,200,{property:propView(db.prepare('SELECT * FROM properties WHERE id=?').get(row.id),true)});}
  if(m==='DELETE'){db.prepare('SELECT file FROM property_media WHERE property_id=?').all(row.id).forEach(f=>rmFile(f.file));db.prepare('DELETE FROM properties WHERE id=?').run(row.id);return send(s,200,{ok:1});}}
 if((mm=p.match(/^\/api\/owner\/properties\/(\d+)\/(publish|unpublish)$/))&&m==='POST'){need(u,'owner');const row=ownProp(u,mm[1]);
  if(mm[2]==='publish')submitForReview(row);
  else{withdrawPending(row,'Unpublished by the seller');db.prepare("UPDATE properties SET status='draft',updated=? WHERE id=?").run(now(),row.id);}
  return send(s,200,{property:propView(propRow(row.id),true)});}
 if((mm=p.match(/^\/api\/owner\/properties\/(\d+)\/revisions$/))&&m==='GET'){need(u,'owner');const row=ownProp(u,mm[1]);return send(s,200,{revisions:revisionInfo(row).history});}
 if((mm=p.match(/^\/api\/owner\/properties\/(\d+)\/media$/))&&m==='POST'){need(u,'owner');const row=ownProp(u,mm[1]);const kind=url.searchParams.get('kind')||'photo';if(!LIMIT[kind])throw bad('Unknown upload type');
  const orig=clean(decodeURIComponent(String(q.headers['x-filename']||'file')),120).replace(/[\\/]/g,'_'),ext=path.extname(orig).toLowerCase();if(!KIND_EXT[kind].includes(ext))throw bad('That file type is not allowed for '+kind+' (allowed: '+KIND_EXT[kind].join(' ')+')');
  const roomId=url.searchParams.get('room')?+url.searchParams.get('room'):null;if(roomId)ownRoom(u,roomId);if(db.prepare('SELECT COUNT(*) c FROM property_media WHERE property_id=?').get(row.id).c>=200)throw bad('Upload limit reached for this property');
  const body=await readBody(q,LIMIT[kind]);if(!body.length)throw bad('Empty file');const sig=body.subarray(0,12);
  if(['.jpg','.jpeg','.png','.webp','.gif'].includes(ext)&&!((sig[0]===0xff&&sig[1]===0xd8)||(sig[0]===0x89&&sig[1]===0x50)||(sig.toString('ascii',0,4)==='RIFF'&&sig.toString('ascii',8,12)==='WEBP')||sig.toString('ascii',0,3)==='GIF'))throw bad('That file is not a valid image');
  if(ext==='.pdf'&&body.toString('ascii',0,4)!=='%PDF')throw bad('That file is not a valid PDF');
  const file=crypto.randomBytes(12).toString('hex')+ext;await storage.put(file,body,MIME[ext]||'application/octet-stream');let r;try{r=db.prepare('INSERT INTO property_media(property_id,room_id,kind,orig,file,mime,size,ts) VALUES(?,?,?,?,?,?,?,?)').run(row.id,roomId,kind,orig,file,MIME[ext]||'application/octet-stream',body.length,now());}catch(e){rmFile(file);throw e;}
  db.prepare('UPDATE properties SET updated=? WHERE id=?').run(now(),row.id);afterWorkingChange(row.id);return send(s,201,{media:{id:Number(r.lastInsertRowid),kind,orig,url:'/media/'+r.lastInsertRowid,size:body.length,room_id:roomId}});}
 if((mm=p.match(/^\/api\/owner\/media\/(\d+)$/))&&m==='DELETE'){need(u,'owner');const r=db.prepare('SELECT m.* FROM property_media m JOIN properties p ON p.id=m.property_id WHERE m.id=? AND p.seller_id=?').get(+mm[1],u.id);if(!r)throw nf();
  /* a file that the live (or pending) version still shows is only hidden from the working copy; it is physically removed once no approved version needs it */
  if(referencedMedia(propRow(r.property_id)).has(r.id))db.prepare('UPDATE property_media SET deleted=1 WHERE id=?').run(r.id);else{rmFile(r.file);db.prepare('DELETE FROM property_media WHERE id=?').run(r.id);}
  afterWorkingChange(r.property_id);gcMedia(r.property_id);return send(s,200,{ok:1});}
 if((mm=p.match(/^\/api\/owner\/properties\/(\d+)\/rooms$/))&&m==='POST'){need(u,'owner');const row=ownProp(u,mm[1]);const b=await readJSON(q),name=clean(b.name,60);if(name.length<2)throw bad('Name the room');
  if(db.prepare('SELECT COUNT(*) c FROM room_models WHERE property_id=?').get(row.id).c>=30)throw bad('Room limit reached');const sp=cleanSpec(b.spec);const r=db.prepare('INSERT INTO room_models(property_id,name,spec,created) VALUES(?,?,?,?)').run(row.id,name,J(sp),now());afterWorkingChange(row.id);return send(s,201,{room:roomView(db.prepare('SELECT * FROM room_models WHERE id=?').get(r.lastInsertRowid))});}
 if((mm=p.match(/^\/api\/owner\/rooms\/(\d+)$/))){need(u,'owner');const rm=ownRoom(u,mm[1]);
  if(m==='PUT'){const b=await readJSON(q),sp=cleanSpec(b.spec),name=clean(b.name||rm.name,60);db.prepare('UPDATE room_models SET name=?,spec=? WHERE id=?').run(name,J(sp),rm.id);db.prepare('DELETE FROM design_variations WHERE room_id=?').run(rm.id);afterWorkingChange(rm.property_id);return send(s,200,{room:roomView(db.prepare('SELECT * FROM room_models WHERE id=?').get(rm.id))});}
  if(m==='DELETE'){db.prepare('DELETE FROM room_models WHERE id=?').run(rm.id);afterWorkingChange(rm.property_id);return send(s,200,{ok:1});}if(m==='GET')return send(s,200,{room:roomView(rm)});}
 if((mm=p.match(/^\/api\/owner\/rooms\/(\d+)\/scan$/))&&m==='POST'){need(u,'owner');const rm=ownRoom(u,mm[1]);const media=db.prepare("SELECT id,kind,orig FROM property_media WHERE room_id=? AND kind IN('scanphoto','scanvideo','scan360')").all(rm.id);
  if(!media.length)throw bad('Upload room photos, a walkthrough video or a 360° image first');
  if(!process.env.SCAN_API_URL){const info={state:'unavailable',message:'Automatic photo/video → 3D reconstruction needs an external reconstruction service, and none is configured on this server (SCAN_API_URL). Your media is saved. Enter the room measurements manually to build an accurate model.',media:media.length,ts:now()};db.prepare("UPDATE room_models SET scan_status='unavailable',scan_info=? WHERE id=?").run(J(info),rm.id);return send(s,200,{status:'unavailable',info});}
  try{const base=(q.headers['x-forwarded-proto']||'http')+'://'+q.headers.host;const r=await fetch(process.env.SCAN_API_URL,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+(process.env.SCAN_API_KEY||'')},body:J({job:rm.id,callback:base+'/api/scan/callback',media:media.map(x=>({kind:x.kind,url:base+'/media/'+x.id}))})});
   if(!r.ok)throw new Error('service responded '+r.status);const info={state:'queued',message:'Submitted to the reconstruction service. Results are applied only after it reports measurements.',ts:now()};db.prepare("UPDATE room_models SET scan_status='queued',scan_info=? WHERE id=?").run(J(info),rm.id);return send(s,202,{status:'queued',info});}
  catch(e){const info={state:'failed',message:'The reconstruction service could not be reached: '+e.message,ts:now()};db.prepare("UPDATE room_models SET scan_status='failed',scan_info=? WHERE id=?").run(J(info),rm.id);return send(s,502,{status:'failed',info});}}
 if(p==='/api/scan/callback'&&m==='POST'){if(!process.env.SCAN_CALLBACK_SECRET||q.headers['x-callback-secret']!==process.env.SCAN_CALLBACK_SECRET)throw forbid();const b=await readJSON(q),rm=db.prepare('SELECT * FROM room_models WHERE id=?').get(+b.job);if(!rm)throw nf();
  if(b.error){db.prepare("UPDATE room_models SET scan_status='failed',scan_info=? WHERE id=?").run(J({state:'failed',message:clean(b.error,300),ts:now()}),rm.id);return send(s,200,{ok:1});}
  const sp=cleanSpec(Object.assign({},JSON.parse(rm.spec),b.spec,{measured:false}));db.prepare("UPDATE room_models SET spec=?,scan_status='needs_review',scan_info=? WHERE id=?").run(J(sp),J({state:'needs_review',message:'Measurements extracted automatically. Please review them against the real room before generating designs.',ts:now()}),rm.id);afterWorkingChange(rm.property_id);return send(s,200,{ok:1});}
 if((mm=p.match(/^\/api\/owner\/rooms\/(\d+)\/designs$/))&&m==='PUT'){need(u,'owner');const rm=ownRoom(u,mm[1]);const b=await readJSON(q);if(!Array.isArray(b.designs)||!b.designs.length||b.designs.length>6)throw bad('Invalid designs');
  const st=db.prepare('INSERT INTO design_variations(room_id,style,data,version,ts) VALUES(?,?,?,1,?) ON CONFLICT(room_id,style) DO UPDATE SET data=excluded.data,version=design_variations.version+1,ts=excluded.ts');
  b.designs.forEach(d=>{const style=clean(d.style,40);if(!style)throw bad('Design needs a style');const data=J(d.data||{});if(data.length>300000)throw bad('Design too large');st.run(rm.id,style,data,now());});afterWorkingChange(rm.property_id);return send(s,200,{room:roomView(rm)});}
 if((mm=p.match(/^\/api\/owner\/rooms\/(\d+)\/select$/))&&m==='POST'){need(u,'owner');const rm=ownRoom(u,mm[1]);const b=await readJSON(q);const d=db.prepare('SELECT id FROM design_variations WHERE room_id=? AND style=?').get(rm.id,clean(b.style,40));if(!d)throw nf('Design not found');
  db.prepare('UPDATE design_variations SET selected=0 WHERE room_id=?').run(rm.id);db.prepare('UPDATE design_variations SET selected=1 WHERE id=?').run(d.id);afterWorkingChange(rm.property_id);return send(s,200,{room:roomView(rm)});}
 /* seller: availability, bookings, analytics */
 if(p==='/api/owner/availability'&&m==='GET'){need(u,'owner');return send(s,200,{days:db.prepare('SELECT weekday,start_min,end_min,slot_min,active FROM availability_slots WHERE seller_id=? ORDER BY weekday').all(u.id)});}
 if(p==='/api/owner/availability'&&m==='PUT'){need(u,'owner');const b=await readJSON(q);if(!Array.isArray(b.days))throw bad('Invalid availability');const st=db.prepare('INSERT INTO availability_slots(seller_id,weekday,start_min,end_min,slot_min,active) VALUES(?,?,?,?,?,?) ON CONFLICT(seller_id,weekday) DO UPDATE SET start_min=excluded.start_min,end_min=excluded.end_min,slot_min=excluded.slot_min,active=excluded.active');
  b.days.forEach(d=>{const wd=+d.weekday,a=toMin(String(d.start)),e=toMin(String(d.end)),sm=[15,20,30,45,60,90].includes(+d.slot_min)?+d.slot_min:60;if(!(wd>=0&&wd<=6)||a<0||e<0||e<=a)throw bad('Check the hours for '+['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][wd]+' — end must be after start');if(e-a<sm)throw bad('Window too short for the slot length');st.run(u.id,wd,a,e,sm,d.active?1:0);});
  return send(s,200,{days:db.prepare('SELECT weekday,start_min,end_min,slot_min,active FROM availability_slots WHERE seller_id=? ORDER BY weekday').all(u.id)});}
 if(p==='/api/owner/bookings'&&m==='GET'){need(u,'owner');const t=new Date().toISOString().slice(0,10);return send(s,200,{today:t,bookings:db.prepare('SELECT * FROM bookings WHERE seller_id=? ORDER BY day,slot').all(u.id).map(bookingView)});}
 if((mm=p.match(/^\/api\/owner\/bookings\/(\d+)\/(accept|reject|reschedule|complete)$/))&&m==='POST'){need(u,'owner');const b=db.prepare('SELECT * FROM bookings WHERE id=? AND seller_id=?').get(+mm[1],u.id);if(!b)throw nf('Booking not found');const x=await readJSON(q);
  const nm=liveName(b.property_id),act=mm[2];
  if(act==='accept'){if(!['pending','rescheduled'].includes(b.status))throw bad('Only pending requests can be accepted');setStatus(b,'accepted','seller');notify(b.buyer_id,'booking','Demo call confirmed','The seller accepted your call for '+nm+' on '+fmtSlot(b)+'.','#/buyer/bookings');notify(u.id,'booking','Booking accepted',b.name+' · '+nm+' · '+fmtSlot(b),'#/owner/bookings');}
  else if(act==='reject'){const why=clean(x.reason,300);if(why.length<3)throw bad('Please give a reason for rejecting');if(!activeBk.includes(b.status))throw bad('This booking is already '+b.status);setStatus(b,'rejected','seller',why);notify(b.buyer_id,'booking','Demo call declined','The seller could not accept your call for '+nm+': '+why,'#/buyer/bookings');}
  else if(act==='complete'){if(!['accepted','rescheduled'].includes(b.status))throw bad('Only accepted calls can be completed');const at=new Date(b.day+'T'+b.slot+':00Z');if(at.getTime()>now()+14*3600e3)throw bad('This call has not happened yet');setStatus(b,'completed','seller');notify(b.buyer_id,'booking','Demo call completed','Your call for '+nm+' was marked completed.','#/buyer/bookings');}
  else{const day=String(x.day||''),slot=String(x.slot||'');if(!activeBk.includes(b.status))throw bad('This booking is already '+b.status);if(!slotFree(u.id,day,slot,b.id))throw new HttpErr(409,'That time is not available');
   try{db.prepare("UPDATE bookings SET day=?,slot=?,status='rescheduled',changed_by='seller',reject_reason=NULL,updated=? WHERE id=?").run(day,slot,now(),b.id);}catch(e){if(/UNIQUE/i.test(e.message))throw new HttpErr(409,'That time was just taken');throw e;}
   notify(b.buyer_id,'booking','Demo call rescheduled','The seller moved your call for '+nm+' to '+day+' at '+slot+'.','#/buyer/bookings');}
  return send(s,200,{booking:bookingView(db.prepare('SELECT * FROM bookings WHERE id=?').get(b.id))});}
 if((mm=p.match(/^\/api\/owner\/bookings\/(\d+)\/slots$/))&&m==='GET'){need(u,'owner');const b=db.prepare('SELECT * FROM bookings WHERE id=? AND seller_id=?').get(+mm[1],u.id);if(!b)throw nf();return send(s,200,slotsFor(u.id,String(url.searchParams.get('date')),b.id));}
 if(p==='/api/owner/analytics'&&m==='GET'){need(u,'owner');const t=new Date().toISOString().slice(0,10);const rows=db.prepare('SELECT * FROM properties WHERE seller_id=?').all(u.id).map(r=>{const d=JSON.parse(r.data);
   return {id:r.id,code:r.code,name:d.name,status:r.status,total_views:r.total_views,unique_viewers:db.prepare('SELECT COUNT(*) c FROM property_views WHERE property_id=?').get(r.id).c,saves:db.prepare('SELECT COUNT(*) c FROM saved_properties WHERE property_id=?').get(r.id).c,
    bookings:db.prepare("SELECT COUNT(*) c FROM bookings WHERE property_id=? AND status<>'cancelled'").get(r.id).c,upcoming:db.prepare("SELECT COUNT(*) c FROM bookings WHERE property_id=? AND status IN('pending','accepted','rescheduled') AND day>=?").get(r.id,t).c,enquiries:db.prepare('SELECT COUNT(*) c FROM enquiries WHERE property_id=?').get(r.id).c,published_at:r.published_at};}).sort((a,b)=>b.total_views-a.total_views);
  return send(s,200,{properties:rows,totals:rows.reduce((a,r)=>({views:a.views+r.total_views,unique:a.unique+r.unique_viewers,saves:a.saves+r.saves,bookings:a.bookings+r.bookings,upcoming:a.upcoming+r.upcoming}),{views:0,unique:0,saves:0,bookings:0,upcoming:0})});}
 /* ── admin ── */
 if(p.startsWith('/api/admin/')){need(u,'admin');
  if(p==='/api/admin/overview'&&m==='GET'){const c=(sql,...a)=>db.prepare(sql).get(...a).c;return send(s,200,{buyers:c("SELECT COUNT(*) c FROM users WHERE role='buyer'"),sellers:c("SELECT COUNT(*) c FROM users WHERE role='owner'"),pending:c("SELECT COUNT(*) c FROM properties WHERE status='pending'"),published:c("SELECT COUNT(*) c FROM properties WHERE status='published'"),
   activeSubs:c("SELECT COUNT(*) c FROM subscriptions WHERE status='active' AND current_period_end>?",now()),bookings:c('SELECT COUNT(*) c FROM bookings'),payments:c("SELECT COUNT(*) c FROM payments WHERE status='paid'"),provider:STRIPE?'stripe':SANDBOX?'sandbox':'none'});}
  if(p==='/api/admin/users'&&m==='GET')return send(s,200,{users:db.prepare('SELECT id,role,name,email,phone,status,suspend_reason,created FROM users ORDER BY id DESC LIMIT 500').all().map(x=>Object.assign(x,{code:code(x.role==='owner'?'S':x.role==='admin'?'A':'B',x.id)}))});
  if((mm=p.match(/^\/api\/admin\/users\/(\d+)\/(suspend|restore)$/))&&m==='POST'){const t=db.prepare('SELECT * FROM users WHERE id=?').get(+mm[1]);if(!t)throw nf();if(t.role==='admin'||t.id===u.id)throw forbid('Administrators cannot be suspended here');const b=await readJSON(q);
   if(mm[2]==='suspend'){const why=clean(b.reason,200);if(why.length<3)throw bad('Give a reason');db.prepare("UPDATE users SET status='suspended',suspend_reason=? WHERE id=?").run(why,t.id);db.prepare('DELETE FROM sessions WHERE user_id=?').run(t.id);}else db.prepare("UPDATE users SET status='active',suspend_reason=NULL WHERE id=?").run(t.id);return send(s,200,{ok:1});}
  if(p==='/api/admin/properties'&&m==='GET')return send(s,200,{properties:db.prepare("SELECT p.*,u.name seller_name,u.status seller_status FROM properties p JOIN users u ON u.id=p.seller_id ORDER BY (p.pending_revision_id IS NOT NULL OR p.status='pending') DESC,p.updated DESC LIMIT 500").all().map(r=>{const pend=revRow(r.pending_revision_id);return Object.assign(propView(r,false),{seller_name:r.seller_name,seller_status:r.seller_status,cover:coverOf(r.id),photos:db.prepare("SELECT COUNT(*) c FROM property_media WHERE property_id=? AND deleted=0 AND kind='photo'").get(r.id).c,live_name:liveName(r),pending:pend?{id:pend.id,version:pend.version,kind:pend.kind,hash:pend.hash,created:pend.created,updated:pend.updated}:null});})});
  if((mm=p.match(/^\/api\/admin\/properties\/(\d+)\/review$/))&&m==='GET'){const r=propRow(+mm[1]);if(!r)throw nf();const pend=revRow(r.pending_revision_id),live=liveSnap(r),ps=pend?JSON.parse(pend.snapshot):null;
   return send(s,200,{property:{id:r.id,code:r.code,status:r.status,seller_id:r.seller_id,seller_code:code('S',r.seller_id),seller_name:(sellerOf(r.seller_id)||{}).name},live,pending:pend?{id:pend.id,version:pend.version,kind:pend.kind,hash:pend.hash,created:pend.created,updated:pend.updated,snapshot:ps}:null,diff:ps?diffSnap(live,ps):[],history:revisionInfo(r).history});}
  if((mm=p.match(/^\/api\/admin\/properties\/(\d+)\/revisions$/))&&m==='GET'){const r=propRow(+mm[1]);if(!r)throw nf();return send(s,200,{revisions:revisionInfo(r).history});}
  if((mm=p.match(/^\/api\/admin\/properties\/(\d+)\/(approve|reject|unpublish)$/))&&m==='POST'){const r=propRow(+mm[1]);if(!r)throw nf();const b=await readJSON(q),nm=liveName(r);
   if(mm[2]==='unpublish'){withdrawPending(r,'Taken down by an administrator');db.prepare("UPDATE properties SET status='draft',admin_hold=1,updated=? WHERE id=?").run(now(),r.id);notify(r.seller_id,'property','Listing taken down',nm+' was unpublished by an administrator. It must be re-submitted and approved before it goes live again.','#/owner/edit/'+r.id);return send(s,200,{ok:1});}
   const rev=revRow(r.pending_revision_id);if(!rev)throw bad('There is no pending submission to '+mm[2]);
   if(+b.revision_id!==rev.id||String(b.hash||'')!==rev.hash)throw new HttpErr(409,'This submission changed after you opened it — reload it and review the latest version.');
   if(mm[2]==='approve')approveRevision(r.id,rev.id,u.id,clean(b.note,300));else{const why=clean(b.reason,300);if(why.length<3)throw bad('Give a reason');rejectRevision(r.id,rev.id,u.id,why);}
   return send(s,200,{ok:1});}
  if(p==='/api/admin/registrations'&&m==='GET')return send(s,200,{registrations:db.prepare("SELECT u.id,u.name,u.email,u.status,u.email_verified_at,u.created,u.legacy_ok,s.ip_hash,s.score,s.flagged,s.reasons,s.credit_status,c.granted,c.source credit_source,(SELECT COUNT(*) FROM free_view_credits f WHERE f.user_id=u.id) slots_total,(SELECT COUNT(f.consumed_at) FROM free_view_credits f WHERE f.user_id=u.id) slots_used FROM users u LEFT JOIN registration_signals s ON s.user_id=u.id LEFT JOIN view_credits c ON c.user_id=u.id WHERE u.role='buyer' ORDER BY COALESCE(s.flagged,0) DESC,u.created DESC LIMIT 300").all().map(x=>({id:x.id,code:code('B',x.id),name:x.name,email:x.email,status:x.status,verified:!!x.email_verified_at,created:x.created,legacy:!!x.legacy_ok,network:x.ip_hash?x.ip_hash.slice(0,8):null,score:x.score||0,flagged:!!x.flagged,reasons:x.reasons?JSON.parse(x.reasons):[],credit_status:x.credit_status||(x.credit_source==='legacy'?'legacy':'—'),credit:x.granted==null?null:{granted:x.granted,source:x.credit_source},slots:{total:x.slots_total,used:x.slots_used}}))});
  if((mm=p.match(/^\/api\/admin\/users\/(\d+)\/credits$/))&&m==='POST'){const t=db.prepare("SELECT * FROM users WHERE id=? AND role='buyer'").get(+mm[1]);if(!t)throw nf();const b=await readJSON(q);
   if(b.action==='grant'){if(!t.email_verified_at)throw bad('The buyer must verify their email address first');const r=tryGrantCredit(t.id,{admin:true});if(r.status==='duplicate')throw new HttpErr(409,'Another account already received free views for this email address');if(r.status==='denied')throw bad('This domain is on the blocked list');notify(t.id,'account','Free views granted','An administrator released your free property views.','#/market');return send(s,200,{ok:1,credit:r});}
   if(b.action==='deny'){const sig=db.prepare('SELECT 1 FROM registration_signals WHERE user_id=?').get(t.id);if(!sig)db.prepare("INSERT INTO registration_signals(user_id,credit_status,created) VALUES(?,'denied',?)").run(t.id,now());else setCreditStatus(t.id,'denied');return send(s,200,{ok:1});}
   throw bad('Unknown action');}
  if(p==='/api/admin/plans'&&m==='GET')return send(s,200,{plans:db.prepare('SELECT * FROM subscription_plans ORDER BY sort,id').all().map(planView),provider:STRIPE?'stripe':SANDBOX?'sandbox':'none'});
  if(p==='/api/admin/plans'&&m==='POST'){const b=await readJSON(q),key=clean(b.key||b.name,30).toLowerCase().replace(/[^a-z0-9]+/g,'-');if(!key||clean(b.name,60).length<2)throw bad('Name the plan');if(!['month','year'].includes(b.interval))throw bad('Interval must be month or year');
   try{const id=db.prepare('INSERT INTO subscription_plans(key,name,interval,price_cents,currency,benefits,active,sort) VALUES(?,?,?,?,?,?,1,50)').run(key,clean(b.name,60),b.interval,null,null,J(BENEFITS)).lastInsertRowid;return send(s,201,{id:Number(id)});}catch(e){throw new HttpErr(409,'A plan with that key already exists');}}
  if((mm=p.match(/^\/api\/admin\/plans\/(\d+)$/))&&m==='PUT'){const pl=db.prepare('SELECT * FROM subscription_plans WHERE id=?').get(+mm[1]);if(!pl)throw nf();const b=await readJSON(q);let pc=pl.price_cents,cur=pl.currency;
   if(b.price!==undefined){if(b.price===''||b.price===null){pc=null;}else{const n=Math.round(+b.price*100);if(!(n>=0&&n<=1e8))throw bad('Invalid price');pc=n;}}
   if(b.currency!==undefined){const c=String(b.currency).toUpperCase().trim();if(c&&!/^[A-Z]{3}$/.test(c))throw bad('Currency must be a 3-letter code');cur=c||null;}if(pc!=null&&!cur)throw bad('Set a currency (e.g. a 3-letter code) together with the price');
   const ben=Array.isArray(b.benefits)?b.benefits.map(x=>clean(x,120)).filter(Boolean).slice(0,15):JSON.parse(pl.benefits);db.prepare('UPDATE subscription_plans SET name=?,interval=?,price_cents=?,currency=?,benefits=?,active=? WHERE id=?').run(clean(b.name||pl.name,60),['month','year'].includes(b.interval)?b.interval:pl.interval,pc,cur,J(ben),b.active===undefined?pl.active:(b.active?1:0),pl.id);return send(s,200,{ok:1});}
  if(p==='/api/admin/settings'&&m==='GET')return send(s,200,{settings:{free_views:freeTotal(),listing_approval:setting('listing_approval'),site_name:setting('site_name'),support_email:setting('support_email'),booking_horizon_days:+setting('booking_horizon_days'),ip_burst_limit:ipBurstLimit(),blocked_email_domains:setting('blocked_email_domains')},mail:mailer.configured(),provider:STRIPE?'stripe':SANDBOX?'sandbox':'none'});
  if(p==='/api/admin/settings'&&m==='PUT'){const b=await readJSON(q);if(b.free_views!==undefined){const n=Math.round(+b.free_views);if(!(n>=0&&n<=50))throw bad('Free views must be 0–50');setSetting('free_views',n);}if(b.listing_approval!==undefined){if(!['auto','manual'].includes(b.listing_approval))throw bad('Approval must be auto or manual');setSetting('listing_approval',b.listing_approval);}
   if(b.ip_burst_limit!==undefined){const n=Math.round(+b.ip_burst_limit);if(!(n>=1&&n<=100))throw bad('Same-network limit must be 1–100');setSetting('ip_burst_limit',n);}
   if(b.blocked_email_domains!==undefined){const l=String(b.blocked_email_domains).split(',').map(x=>x.trim().toLowerCase()).filter(Boolean);if(l.some(d=>!/^[a-z0-9.-]{3,100}\.[a-z]{2,}$/.test(d)))throw bad('Enter domains like example.com, separated by commas');setSetting('blocked_email_domains',l.join(','));}
   if(b.site_name!==undefined)setSetting('site_name',clean(b.site_name,60));if(b.support_email!==undefined)setSetting('support_email',clean(b.support_email,120));if(b.booking_horizon_days!==undefined){const n=Math.round(+b.booking_horizon_days);if(!(n>=7&&n<=365))throw bad('Horizon 7–365 days');setSetting('booking_horizon_days',n);}return send(s,200,{ok:1});}
  if(p==='/api/admin/payments'&&m==='GET')return send(s,200,{payments:db.prepare('SELECT pay.*,u.name,u.email FROM payments pay JOIN users u ON u.id=pay.user_id ORDER BY pay.ts DESC LIMIT 300').all(),subscriptions:db.prepare('SELECT s.*,u.name,u.email,p.name plan FROM subscriptions s JOIN users u ON u.id=s.user_id JOIN subscription_plans p ON p.id=s.plan_id ORDER BY s.updated DESC LIMIT 300').all()});
  if(p==='/api/admin/bookings'&&m==='GET')return send(s,200,{bookings:db.prepare('SELECT * FROM bookings ORDER BY day DESC,slot DESC LIMIT 500').all().map(bookingView)});
  throw nf('Unknown admin route');}
 throw nf('Unknown API route');}
function subSummary(uid){expireSubs(uid);const s=db.prepare('SELECT s.*,p.name plan_name,p.interval,p.price_cents,p.currency FROM subscriptions s JOIN subscription_plans p ON p.id=s.plan_id WHERE s.user_id=? ORDER BY s.updated DESC LIMIT 1').get(uid);
 if(!s)return {status:'none',premium:false};const live=s.status==='active'&&s.current_period_end>now();return {status:live?'active':s.status,premium:live,plan:s.plan_name,interval:s.interval,price_cents:s.price_cents,currency:s.currency,renews:s.current_period_end,cancel_at_period_end:!!s.cancel_at_period_end,provider:s.provider};}
/* ───── static + media ───── */
function serveFile(q,s,f,type,extra){const st=fs.statSync(f);const range=q.headers.range;const h=Object.assign({'Content-Type':type,'Accept-Ranges':'bytes','X-Content-Type-Options':'nosniff'},extra||{});let r;
 if(range&&(r=/bytes=(\d*)-(\d*)/.exec(range))){let a=r[1]?+r[1]:0,b=r[2]?+r[2]:st.size-1;if(a>b||a>=st.size){s.writeHead(416,{'Content-Range':'bytes */'+st.size});return s.end();}b=Math.min(b,st.size-1);s.writeHead(206,Object.assign(h,{'Content-Range':'bytes '+a+'-'+b+'/'+st.size,'Content-Length':b-a+1}));return fs.createReadStream(f,{start:a,end:b}).pipe(s);}
 s.writeHead(200,Object.assign(h,{'Content-Length':st.size}));fs.createReadStream(f).pipe(s);}
const PRIVATE_KINDS=['scanphoto','scanvideo','scan360'];            // raw room-capture material: seller, admin and the reconstruction service ONLY
function mediaAllowed(q,r){const u=userOf(q);if(u&&u.role==='admin')return true;if(u&&u.role==='owner'&&u.id===r.seller_id)return true;
 if(process.env.SCAN_API_KEY&&q.headers.authorization==='Bearer '+process.env.SCAN_API_KEY)return true;
 if(PRIVATE_KINDS.includes(r.kind))return false;                                                  // never to buyers or anonymous visitors, however much access they have to the listing
 if(r.pstatus!=='published'||r.sstatus!=='active')return false;                                   // buyers never see drafts / pending / rejected / suspended sellers' media
 const sn=liveSnap({live_revision_id:r.live_revision_id});if(!sn||!sn.media.some(m=>m.id===r.id))return false;   // only files that belong to the APPROVED snapshot are ever public (pending, replaced and removed files are not)
 const cov=sn.media.find(m=>m.kind==='photo');if(r.kind==='photo'&&cov&&cov.id===r.id)return true;           // the marketplace preview card photo
 if(u&&u.role==='buyer'){const v=db.prepare('SELECT free FROM property_views WHERE buyer_id=? AND property_id=?').get(u.id,r.property_id);return !!(v&&(v.free||activeSub(u.id)));}
 return false;}
const server=http.createServer(async(q,s)=>{
 try{securityHeaders(q,s);if(SHUTTING)s.setHeader('Connection','close');const url=new URL(q.url,'http://x');const raw=url.pathname;
  if(raw==='/healthz'&&(q.method==='GET'||q.method==='HEAD'))return health(q,s);                  // WHATWG parsing already collapses literal '/../' and '%2e%2e' segments
  if(raw.startsWith('/api/'))return await api(q,s,url);
  if((mm=raw.match(/^\/media\/(\d+)$/))){const r=db.prepare('SELECT m.*,p.status pstatus,p.live_revision_id,p.seller_id,u.status sstatus FROM property_media m JOIN properties p ON p.id=m.property_id JOIN users u ON u.id=p.seller_id WHERE m.id=?').get(+mm[1]);if(!r||!mediaAllowed(q,r))throw nf();
   const mh={'Cache-Control':'private, no-store','Content-Disposition':"inline; filename*=UTF-8''"+encodeURIComponent(r.orig).replace(/['()]/g,escape)};
   if(storage.kind==='s3'){let got=null;                                                                    // private bucket: the browser never sees a bucket URL — we stream the object after the checks above
    try{got=await storage.open(r.file,/^bytes=\d*-\d*$/.test(String(q.headers.range||''))?q.headers.range:undefined);}catch(e){console.error('[storage] '+e.message);throw new HttpErr(502,'Media is temporarily unavailable');}
    if(got){const h=Object.assign({'Content-Type':r.mime,'Accept-Ranges':'bytes','X-Content-Type-Options':'nosniff'},mh);if(got.contentLength!=null)h['Content-Length']=got.contentLength;if(got.contentRange)h['Content-Range']=got.contentRange;
     s.writeHead(got.status,h);if(q.method==='HEAD'){got.stream.destroy();return s.end();}s.on('close',()=>got.stream.destroy());return got.stream.pipe(s);}}
   const f=resolveInside(UP,r.file,{decode:false});if(!f)throw nf();                                    // stored name is validated against the uploads directory every time
   return serveFile(q,s,f,r.mime,mh);}
  if(q.method!=='GET'&&q.method!=='HEAD'){s.writeHead(404,{'Content-Type':'text/plain'});return s.end('not found');}
  let p;try{p=decodeURIComponent(raw);}catch(e){p=null;}                                              // decoded exactly once; a second layer of encoding stays '%…' and is refused below
  let f=null;
  if(p&&!p.includes('%')&&!p.includes('\0')&&!p.includes('\\')){if(p==='/')p='/index.html';f=SITE.get(p)||(p.startsWith('/assets/')?resolveInside(path.join(root,'assets'),p.slice(8),{decode:false,exts:ASSET_EXTS}):null);}
  if(!f){s.writeHead(404,{'Content-Type':'text/plain'});return s.end('not found');}
  s.writeHead(200,{'Content-Type':STATIC[path.extname(f).toLowerCase()]||'application/octet-stream','Cache-Control':'no-store'});if(q.method==='HEAD')return s.end();fs.createReadStream(f).pipe(s);} catch(e){if(e instanceof HttpErr){if(!s.headersSent)return send(s,e.code,Object.assign({error:e.message},e.extra||{}));}else{console.error(e);if(!s.headersSent)return send(s,500,{error:'Something went wrong on the server'});}}
});
/* ───── health check: 200 while the process can serve and the database answers; 503 while draining for a deploy. Reveals nothing sensitive. ───── */
function health(q,s){let ok=!SHUTTING,detail=SHUTTING?'shutting-down':'ok';if(ok){try{db.prepare('SELECT 1').get();}catch(e){ok=false;detail='database-unavailable';}}
 s.writeHead(ok?200:503,{'Content-Type':'application/json','Cache-Control':'no-store'});s.end(q.method==='HEAD'?undefined:J({status:ok?'ok':'unavailable',detail,schema:SCHEMA_VERSION,uptime_s:Math.round(process.uptime())}));}
/* ───── scheduled backups (BACKUP_INTERVAL_HOURS, 0 = off). VACUUM INTO is safe while serving; the snapshot is verified before it is kept and copied to the bucket when one is configured. ───── */
const backupTimers=[];
async function runBackup(){try{const r=backup.snapshot(db,BACKUP_DIR,'aurum');console.log('[backup] '+path.basename(r.file)+' ('+r.size+' bytes, integrity '+r.info.integrity+')');backup.prune(BACKUP_DIR,parseInt(process.env.BACKUP_KEEP,10)||7);
 if(storage.kind==='s3'){try{await backup.upload(r.file,storage.s3);console.log('[backup] copied to the bucket');}catch(e){console.error('[backup] bucket copy FAILED (snapshot is safe on the volume): '+e.message);}}}catch(e){console.error('[backup] FAILED: '+e.message);}}
{const hrs=parseFloat(process.env.BACKUP_INTERVAL_HOURS)||0;if(hrs>0){const every=hrs*36e5,first=setTimeout(()=>{const l=backup.latest(BACKUP_DIR);if(!l||Date.now()-fs.statSync(l).mtimeMs>=every)runBackup();backupTimers.push(setInterval(runBackup,every));},parseInt(process.env.BACKUP_FIRST_DELAY_MS,10)||60000);backupTimers.push(first);}}
/* ───── graceful shutdown: stop accepting, let in-flight requests (uploads!) finish, checkpoint the WAL, close the database ───── */
let finished=false;
function finish(code){if(finished)return;finished=true;backupTimers.forEach(t=>{clearTimeout(t);clearInterval(t);});try{db.exec('PRAGMA wal_checkpoint(TRUNCATE)');}catch(e){}try{db.close();console.log('[shutdown] database closed cleanly');}catch(e){}process.exit(code);}
function shutdown(why,code){if(SHUTTING)return;SHUTTING=true;console.log('[shutdown] '+why+' — draining connections');const limit=parseInt(process.env.SHUTDOWN_TIMEOUT_MS,10)||25000;
 const sweep=setInterval(()=>{if(server.closeIdleConnections)server.closeIdleConnections();},200);
 server.close(()=>{clearInterval(sweep);finish(code||0);});
 setTimeout(()=>{console.warn('[shutdown] timeout after '+limit+' ms — closing the remaining connections');if(server.closeAllConnections)server.closeAllConnections();finish(code||0);},limit).unref();}
process.on('SIGTERM',()=>shutdown('SIGTERM',0));process.on('SIGINT',()=>shutdown('SIGINT',0));
process.on('message',m=>{if(m&&m.type==='aurum-shutdown')shutdown('shutdown message from the parent process',0);});   // only reachable by a parent that spawned us with an IPC channel (tests on Windows, where SIGTERM cannot be handled)
process.on('uncaughtException',e=>{console.error('[fatal] uncaught exception:',e);shutdown('uncaught exception',1);});
process.on('unhandledRejection',e=>console.error('[error] unhandled rejection:',e));
server.listen(PORT,HOST,()=>{console.log('AURUM server listening on http://'+HOST+':'+PORT+'   (mode='+ENV+', schema=v'+SCHEMA_VERSION+', data: '+DATA+', storage: '+storage.describe()+', payments='+(STRIPE?'stripe':SANDBOX?'sandbox':'none')+', google='+!!process.env.GOOGLE_CLIENT_ID+', scan='+!!process.env.SCAN_API_URL+')');
 if(ON_RAILWAY){if(process.env.TRUST_PROXY!=='1')console.warn('[config] TRUST_PROXY is not 1: behind Railway this means no Secure cookies/HSTS and every visitor looks like the same address to the rate limits. Set TRUST_PROXY=1.');
  if(!process.env.BASE_URL)console.warn('[config] BASE_URL is not set: verification emails cannot be sent and Stripe return links will not work.');
  if(storage.kind!=='s3')console.warn('[config] STORAGE_DRIVER is not s3: uploaded media is stored on the volume only (fine for a first test; use the R2 bucket for anything lasting).');
  if(!(parseFloat(process.env.BACKUP_INTERVAL_HOURS)>0))console.warn('[config] BACKUP_INTERVAL_HOURS is not set: no scheduled database backups.');}});
