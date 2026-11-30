/* AURUM — media storage drivers (zero dependencies).
     STORAGE_DRIVER=local (default)  files live in DATA_DIR/uploads (needs a persistent volume on Railway)
     STORAGE_DRIVER=s3               a PRIVATE S3-compatible bucket (Cloudflare R2, AWS S3, MinIO…). Nothing is ever public: the browser only ever
                                     talks to /media/:id, which applies the same authorisation rules as before and then streams the object.
   The database stores only an opaque key (property_media.file), so switching drivers needs no schema change.
   In s3 mode reads fall back to the local uploads folder (files not yet copied by scripts/migrate-uploads.js stay visible), and nothing is
   ever deleted from the local folder by a migration. Credentials come from the environment only — never from the repository. */
const fs=require('fs'),path=require('path'),crypto=require('crypto'),http=require('http'),https=require('https');
const sha256hex=d=>crypto.createHash('sha256').update(d).digest('hex'),hmac=(k,d)=>crypto.createHmac('sha256',k).update(d).digest();
const EMPTY_SHA=sha256hex('');
const awsEnc=s=>encodeURIComponent(s).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
const KEY_RE=/^[A-Za-z0-9][A-Za-z0-9._\/-]{0,200}$/;
function safeKey(k){k=String(k||'');if(!KEY_RE.test(k)||k.includes('..')||k.includes('//')||k.endsWith('/'))throw new Error('invalid storage key');return k;}

/** AWS Signature Version 4. headers: lower-case names → values (must include host and x-amz-date). query: {name:value}. */
function signV4(o){const date=o.amzDate.slice(0,8),region=o.region,service=o.service||'s3';
 const names=Object.keys(o.headers).map(h=>h.toLowerCase()).sort();
 const canonHeaders=names.map(h=>h+':'+String(o.headers[h]).trim().replace(/\s+/g,' ')+'\n').join(''),signed=names.join(';');
 const q=Object.keys(o.query||{}).sort().map(k=>awsEnc(k)+'='+awsEnc(o.query[k])).join('&');
 const canonical=[o.method,o.pathname,q,canonHeaders,signed,o.payloadHash].join('\n');
 const scope=date+'/'+region+'/'+service+'/aws4_request',toSign=['AWS4-HMAC-SHA256',o.amzDate,scope,sha256hex(canonical)].join('\n');
 const k=hmac(hmac(hmac(hmac('AWS4'+o.secretKey,date),region),service),'aws4_request'),signature=crypto.createHmac('sha256',k).update(toSign).digest('hex');
 return {signature,signedHeaders:signed,canonicalRequest:canonical,authorization:'AWS4-HMAC-SHA256 Credential='+o.accessKey+'/'+scope+', SignedHeaders='+signed+', Signature='+signature};}

function makeS3(cfg){const ep=new URL(cfg.endpoint),pathStyle=cfg.pathStyle!==false,lib=ep.protocol==='http:'?http:https;
 if(ep.protocol!=='https:'&&!cfg.allowHttp)throw new Error('S3_ENDPOINT must be https:// (set S3_ALLOW_HTTP=1 only for a local test server)');
 const target=(key,query)=>{const enc=key?key.split('/').map(awsEnc).join('/'):'';
  return pathStyle?{host:ep.host,pathname:(ep.pathname.replace(/\/+$/,''))+'/'+awsEnc(cfg.bucket)+(enc?'/'+enc:'')}:{host:cfg.bucket+'.'+ep.host,pathname:'/'+enc};};
 function request(method,key,o){o=o||{};const t=target(key,o.query),body=o.body||null,amzDate=new Date().toISOString().replace(/[:-]|\.\d{3}/g,'');
  const hdrs=Object.assign({host:t.host,'x-amz-date':amzDate,'x-amz-content-sha256':body?sha256hex(body):EMPTY_SHA},o.headers||{});
  const sg=signV4({method,pathname:t.pathname,query:o.query,headers:hdrs,payloadHash:hdrs['x-amz-content-sha256'],region:cfg.region,service:'s3',accessKey:cfg.accessKeyId,secretKey:cfg.secretAccessKey,amzDate});
  const send=Object.assign({},hdrs,{authorization:sg.authorization});delete send.host;if(body)send['content-length']=body.length;
  const qs=Object.keys(o.query||{}).sort().map(k=>awsEnc(k)+'='+awsEnc(o.query[k])).join('&');
  return new Promise((res,rej)=>{const r=lib.request({protocol:ep.protocol,hostname:t.host.replace(/:\d+$/,''),port:(t.host.match(/:(\d+)$/)||[])[1]||(ep.protocol==='http:'?80:443),method,path:t.pathname+(qs?'?'+qs:''),headers:send,agent:false,timeout:30000},res);
   r.on('timeout',()=>r.destroy(new Error('storage request timed out')));r.on('error',rej);if(body)r.write(body);r.end();});}
 const drain=r=>new Promise(res=>{r.on('data',()=>{});r.on('end',res);r.on('error',res);r.resume();});
 const text=r=>new Promise((res,rej)=>{const c=[];r.on('data',d=>c.push(d));r.on('end',()=>res(Buffer.concat(c).toString()));r.on('error',rej);});
 const fail=async(r,what)=>{const b=(await text(r)).slice(0,200).replace(/\s+/g,' ');throw new Error('storage '+what+' failed: HTTP '+r.statusCode+(b?' '+b:''));};
 return {
  async put(key,buf,mime){const r=await request('PUT',safeKey(key),{body:buf,headers:{'content-type':mime||'application/octet-stream'}});if(r.statusCode!==200){return fail(r,'upload');}await drain(r);},
  async open(key,range){const r=await request('GET',safeKey(key),{headers:range?{range}:{}});
   if(r.statusCode===404){await drain(r);return null;}
   if(r.statusCode===200||r.statusCode===206||r.statusCode===416)return {status:r.statusCode,contentLength:r.headers['content-length'],contentRange:r.headers['content-range'],stream:r};
   return fail(r,'download');},
  async head(key){const r=await request('HEAD',safeKey(key));await drain(r);if(r.statusCode===404)return null;if(r.statusCode!==200)throw new Error('storage head failed: HTTP '+r.statusCode);return {size:+r.headers['content-length']};},
  async remove(key){const r=await request('DELETE',safeKey(key));if(r.statusCode!==204&&r.statusCode!==200&&r.statusCode!==404)return fail(r,'delete');await drain(r);},
  async list(prefix){const out=[];let token=null;do{const q={'list-type':'2',prefix:prefix||''};if(token)q['continuation-token']=token;const r=await request('GET','',{query:q});if(r.statusCode!==200)return fail(r,'list');const x=await text(r);
    for(const m of x.matchAll(/<Key>([^<]+)<\/Key>/g))out.push(m[1].replace(/&amp;/g,'&'));const n=/<NextContinuationToken>([^<]+)<\/NextContinuationToken>/.exec(x);token=n?n[1].replace(/&amp;/g,'&'):null;}while(token);return out;},
  urlFor:key=>{const t=target(safeKey(key));return ep.protocol+'//'+t.host+t.pathname;},   // only used by scripts/check-storage.js to prove an UNSIGNED request is refused
  describe:()=>'s3 bucket "'+cfg.bucket+'" at '+ep.host};}

/** env → config (or throws a precise message). Used by the server and by the scripts. */
function s3ConfigFromEnv(env){const need=['S3_ENDPOINT','S3_BUCKET','S3_ACCESS_KEY_ID','S3_SECRET_ACCESS_KEY'],miss=need.filter(k=>!env[k]);if(miss.length)throw new Error('STORAGE_DRIVER=s3 needs '+miss.join(', '));
 return {endpoint:env.S3_ENDPOINT,bucket:env.S3_BUCKET,region:env.S3_REGION||'auto',accessKeyId:env.S3_ACCESS_KEY_ID,secretAccessKey:env.S3_SECRET_ACCESS_KEY,pathStyle:env.S3_FORCE_PATH_STYLE!=='0',allowHttp:env.S3_ALLOW_HTTP==='1'};}

function createStorage(env,uploadDir){const driver=String(env.STORAGE_DRIVER||'local').toLowerCase();
 const localPath=k=>path.join(uploadDir,safeKey(k));
 const local={kind:'local',describe:()=>'local disk ('+uploadDir+')',
  async put(key,buf){fs.writeFileSync(localPath(key),buf);},async remove(key){fs.rmSync(localPath(key),{force:true});},localPath,
  async open(){return null;},async head(key){try{return {size:fs.statSync(localPath(key)).size};}catch(e){return null;}}};
 if(driver==='local')return local;
 if(driver!=='s3')throw new Error('STORAGE_DRIVER must be "local" or "s3"');
 const s3=makeS3(s3ConfigFromEnv(env));
 return {kind:'s3',describe:s3.describe,localPath,s3,
  put:(k,b,m)=>s3.put(k,b,m),open:(k,r)=>s3.open(k,r),head:k=>s3.head(k),
  async remove(key){await s3.remove(key);fs.rmSync(localPath(key),{force:true});}};}   // a deliberate delete (seller removed the file) clears both places; migrations never delete

module.exports={createStorage,makeS3,signV4,s3ConfigFromEnv,safeKey,sha256hex};
