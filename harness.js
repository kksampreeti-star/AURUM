/* Shared test harness: throw-away AURUM servers (temp data dirs, random ports), raw HTTP client, mock Resend. */
const http=require('http'),fs=require('fs'),os=require('os'),path=require('path'),crypto=require('crypto'),{spawn}=require('child_process'),{DatabaseSync}=require('node:sqlite');
const {startMailbox}=require('./mailbox');
const ROOT=path.resolve(__dirname,'..');const FROM='AURUM <no-reply@aurum.test>';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const png=n=>Buffer.concat([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64'),Buffer.from(String(n||''))]);
const sha256=t=>crypto.createHash('sha256').update(t).digest('hex');
/** opts: mail (mock handle), env (extra env), dir/port (reuse a data dir), baseUrl (true|false|string) */
async function start(opts){opts=opts||{};const dir=opts.dir||fs.mkdtempSync(path.join(os.tmpdir(),'aurum-t-'));const port=opts.port||5300+Math.floor(Math.random()*600);const env=Object.assign({},process.env);
 ['AURUM_ENV','TRUST_PROXY','STRIPE_SECRET_KEY','GOOGLE_CLIENT_ID','RESEND_API_KEY','RESEND_API_URL','MAIL_FROM','BASE_URL','FREE_VIEWS','TWILIO_ACCOUNT_SID','TWILIO_AUTH_TOKEN','TWILIO_FROM','TWILIO_MESSAGING_SERVICE_SID','SMS_API_URL','HOST','STORAGE_DRIVER','S3_ENDPOINT','S3_BUCKET','S3_ACCESS_KEY_ID','S3_SECRET_ACCESS_KEY','S3_REGION','S3_ALLOW_HTTP','S3_FORCE_PATH_STYLE','MAX_UPLOAD_MB','BACKUP_INTERVAL_HOURS','BACKUP_KEEP','BACKUP_FIRST_DELAY_MS','SHUTDOWN_TIMEOUT_MS','ADMIN_RESET','ALLOW_EPHEMERAL_DATA','RAILWAY_ENVIRONMENT','RAILWAY_ENVIRONMENT_ID','RAILWAY_PROJECT_ID','RAILWAY_VOLUME_MOUNT_PATH','DATA_DIR'].forEach(k=>delete env[k]);
 Object.assign(env,{PORT:String(port),DATA_DIR:path.join(dir,'data'),ADMIN_EMAIL:'admin@example.test',ADMIN_PASSWORD:'AdminPass1'});
 if(opts.mail){env.RESEND_API_KEY=opts.mail.key;env.RESEND_API_URL=opts.mail.url;env.MAIL_FROM=FROM;}
 if(opts.baseUrl===true||typeof opts.baseUrl==='string'||(opts.baseUrl!==false&&opts.mail))env.BASE_URL=typeof opts.baseUrl==='string'?opts.baseUrl:'http://127.0.0.1:'+port;
 Object.assign(env,opts.env||{});
 const p=spawn(process.execPath,['server.js'],Object.assign({cwd:ROOT,env},opts.ipc?{stdio:['ignore','pipe','pipe','ipc']}:{}));let log='';p.stdout.on('data',d=>log+=d);p.stderr.on('data',d=>log+=d);
 for(let i=0;i<80&&!/AURUM server/.test(log);i++)await sleep(100);if(!/AURUM server/.test(log))throw new Error('server failed to start:\n'+log);
 return {port,dir,db:path.join(dir,'data','aurum.db'),proc:p,exited:new Promise(r=>p.once('exit',(code,signal)=>r({code,signal}))),shutdown(){p.send({type:'aurum-shutdown'});},get log(){return log;},base:'http://127.0.0.1:'+port,stop(){return new Promise(r=>{p.once('exit',r);try{p.kill();}catch(e){r();}setTimeout(r,1500);});}};}
const raw=(S,m,p,h,b)=>new Promise(res=>{const rq=http.request({host:'127.0.0.1',port:S.port,method:m,path:p,headers:h||{},agent:false},r=>{const ch=[];r.on('data',c=>ch.push(c));r.on('end',()=>res({s:r.statusCode,h:r.headers,b:Buffer.concat(ch)}));});rq.on('error',e=>res({s:0,h:{},b:Buffer.from(String(e.message))}));if(b)rq.write(b);rq.end();});
class Cl{constructor(S,hdr){this.S=S;this.c='';this.hdr=hdr||{};}
 async r(m,p,b,extra){const o=await raw(this.S,m,p,Object.assign({'Content-Type':'application/json',cookie:this.c},this.hdr,extra||{}),b===undefined?null:JSON.stringify(b));const sc=o.h['set-cookie'];if(sc)this.c=sc[0].split(';')[0];let j=null;try{j=JSON.parse(o.b.toString());}catch(e){}return {s:o.s,j};}
 async up(pid,kind,name,buf){const o=await raw(this.S,'POST','/api/owner/properties/'+pid+'/media?kind='+kind,Object.assign({cookie:this.c,'X-Filename':encodeURIComponent(name),'Content-Length':buf.length},this.hdr),buf);let j=null;try{j=JSON.parse(o.b.toString());}catch(e){}return {s:o.s,j};}
 async get(p){return (await raw(this.S,'GET',p,Object.assign({cookie:this.c},this.hdr))).s;}}
const dbOpen=S=>new DatabaseSync(S.db);
const q1=(S,sql,...a)=>{const d=dbOpen(S);try{return d.prepare(sql).get(...a);}finally{d.close();}};
const qa=(S,sql,...a)=>{const d=dbOpen(S);try{return d.prepare(sql).all(...a);}finally{d.close();}};
const qx=(S,sql,...a)=>{const d=dbOpen(S);try{return d.prepare(sql).run(...a);}finally{d.close();}};
const reg=(cl,email,name,extra)=>cl.r('POST','/api/auth/register',Object.assign({role:'buyer',name:name||'Test Buyer',email,password:'Secret123'},extra||{}));
const verifyTok=(cl,tok)=>cl.r('POST','/api/auth/verify',{token:tok});
/** publish n properties (each with two photos) as a seller; approval set to auto for speed */
async function seedMarket(S,n){const admin=new Cl(S),seller=new Cl(S);await admin.r('POST','/api/auth/login',{role:'admin',email:'admin@example.test',password:'AdminPass1'});await admin.r('PUT','/api/admin/settings',{listing_approval:'auto'});
 await seller.r('POST','/api/auth/register',{role:'owner',name:'Sally Seller',email:'sally@example.test',password:'Secret123'});const ids=[];
 for(let i=1;i<=n;i++){const p=(await seller.r('POST','/api/owner/properties',{name:'Home '+i,type:'Apartment',location:'Bath',area:60+i,description:'A pleasant home number '+i+' used by the tests.'})).j.property;await seller.up(p.id,'photo','c'+i+'.png',png('c'+i));await seller.up(p.id,'photo','d'+i+'.png',png('d'+i));await seller.r('POST','/api/owner/properties/'+p.id+'/publish');ids.push(p.id);}
 return {admin,seller,ids};}
/** register a buyer and verify the email through the real flow (mock Resend). No phone is involved. */
async function eligibleBuyer(S,mb,email,name,hdr){const cl=new Cl(S,hdr);const r=await reg(cl,email,name);const tok=mb.tokenFor(email);const ev=tok?await verifyTok(cl,tok):null;return {cl,reg:r,emailVerify:ev};}
module.exports={start,spawn,raw,Cl,dbOpen,q1,qa,qx,reg,verifyTok,sha256,png,sleep,seedMarket,eligibleBuyer,startMailbox,FROM,ROOT};
