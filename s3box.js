/* Test helper: a local stand-in for a PRIVATE S3-compatible bucket (Cloudflare R2). Path-style: /<bucket>/<key>.
   Every request must carry a valid AWS Signature V4 (verified here by recomputing it from the received headers) and the correct
   x-amz-content-sha256 for the body — anything else is refused with 403 / 400, like a private R2 bucket.
     const bx=await startS3box();  env: bx.env()   objects: bx.objects (Map key→{body,type})   bx.log  every request {method,key,signed}
     bx.failNext(n,status,method?)  make the next n matching requests fail      bx.unsigned  count of refused unsigned/invalid requests */
const http=require('http'),crypto=require('crypto');const {signV4}=require('../lib/storage');
async function startS3box(o){o=o||{};const bx={bucket:o.bucket||'aurum-test',accessKey:'AKIATESTKEY'+Math.random().toString(16).slice(2,8),secret:'secret'+Math.random().toString(36).slice(2),objects:new Map(),log:[],unsigned:0,_fail:0,_status:500,_method:null};
 const srv=http.createServer((q,s)=>{const chunks=[];q.on('data',c=>chunks.push(c));q.on('end',()=>{const body=Buffer.concat(chunks),u=new URL(q.url,'http://x'),segs=u.pathname.split('/').filter(Boolean).map(decodeURIComponent),bucket=segs.shift(),key=segs.join('/');
  const rec={method:q.method,key,signed:false};bx.log.push(rec);const deny=(code,msg)=>{bx.unsigned++;s.writeHead(code,{'Content-Type':'application/xml'});s.end('<Error><Code>'+msg+'</Code></Error>');};
  const auth=q.headers.authorization||'';const m=/^AWS4-HMAC-SHA256 Credential=([^/]+)\/(\d{8})\/([^/]+)\/s3\/aws4_request, SignedHeaders=([^,]+), Signature=([0-9a-f]{64})$/.exec(auth);
  if(!m)return deny(403,'AccessDenied');if(m[1]!==bx.accessKey)return deny(403,'InvalidAccessKeyId');
  const amz=q.headers['x-amz-date']||'';if(!/^\d{8}T\d{6}Z$/.test(amz)||Math.abs(Date.now()-Date.parse(amz.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/,'$1-$2-$3T$4:$5:$6Z')))>9e5)return deny(403,'RequestTimeTooSkewed');
  const hdrs={};for(const h of m[4].split(';'))hdrs[h]=q.headers[h];const query={};u.searchParams.forEach((v,k)=>{query[k]=v;});
  const claimed=q.headers['x-amz-content-sha256'];const real=crypto.createHash('sha256').update(body).digest('hex');
  const want=signV4({method:q.method,pathname:u.pathname.split('/').map(x=>x).join('/'),query,headers:hdrs,payloadHash:claimed,region:m[3],service:'s3',accessKey:bx.accessKey,secretKey:bx.secret,amzDate:amz});
  if(want.signature!==m[5])return deny(403,'SignatureDoesNotMatch');if(q.method==='PUT'&&claimed!==real)return deny(400,'XAmzContentSHA256Mismatch');
  if(bucket!==bx.bucket){s.writeHead(404);return s.end('<Error><Code>NoSuchBucket</Code></Error>');}rec.signed=true;
  if(bx._fail>0&&(!bx._method||bx._method===q.method)){bx._fail--;s.writeHead(bx._status,{'Content-Type':'application/xml'});return s.end('<Error><Code>InternalError</Code></Error>');}
  if(q.method==='PUT'){bx.objects.set(key,{body,type:q.headers['content-type']||'application/octet-stream'});s.writeHead(200,{ETag:'"'+real+'"'});return s.end();}
  if(q.method==='DELETE'){bx.objects.delete(key);s.writeHead(204);return s.end();}
  if(q.method==='GET'&&!key&&query['list-type']==='2'){const keys=[...bx.objects.keys()].filter(k=>k.startsWith(query.prefix||'')).sort();s.writeHead(200,{'Content-Type':'application/xml'});return s.end('<ListBucketResult>'+keys.map(k=>'<Contents><Key>'+k.replace(/&/g,'&amp;')+'</Key></Contents>').join('')+'<IsTruncated>false</IsTruncated></ListBucketResult>');}
  if(q.method==='GET'||q.method==='HEAD'){const o2=bx.objects.get(key);if(!o2){s.writeHead(404,{'Content-Type':'application/xml'});return s.end('<Error><Code>NoSuchKey</Code></Error>');}
   const r=/^bytes=(\d*)-(\d*)$/.exec(q.headers.range||'');let a=0,b=o2.body.length-1,st=200;const h={'Content-Type':o2.type,'Accept-Ranges':'bytes'};
   if(r){a=r[1]?+r[1]:0;b=r[2]?Math.min(+r[2],o2.body.length-1):o2.body.length-1;if(!r[1]&&r[2]){a=Math.max(0,o2.body.length-+r[2]);b=o2.body.length-1;}if(a>b||a>=o2.body.length){s.writeHead(416,{'Content-Range':'bytes */'+o2.body.length});return s.end();}st=206;h['Content-Range']='bytes '+a+'-'+b+'/'+o2.body.length;}
   h['Content-Length']=b-a+1;s.writeHead(st,h);return q.method==='HEAD'?s.end():s.end(o2.body.subarray(a,b+1));}
  s.writeHead(405);s.end();});});
 await new Promise(r=>srv.listen(0,'127.0.0.1',r));bx.port=srv.address().port;bx.url='http://127.0.0.1:'+bx.port;
 bx.env=()=>({STORAGE_DRIVER:'s3',S3_ENDPOINT:bx.url,S3_BUCKET:bx.bucket,S3_ACCESS_KEY_ID:bx.accessKey,S3_SECRET_ACCESS_KEY:bx.secret,S3_REGION:'auto',S3_ALLOW_HTTP:'1'});
 bx.failNext=(n,st,method)=>{bx._fail=n;bx._status=st||500;bx._method=method||null;};bx.close=()=>srv.close();return bx;}
module.exports={startS3box};
