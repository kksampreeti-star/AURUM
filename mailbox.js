/* Test helper: a local stand-in for Resend's HTTP API (POST /emails). AURUM talks to it exactly as it would talk to Resend
   (same URL path, JSON body, Bearer key, Idempotency-Key header); the test then reads the "delivered" messages to follow real links.
     const mb=await startMailbox();   env: RESEND_API_KEY=mb.key  RESEND_API_URL=mb.url  MAIL_FROM='AURUM <no-reply@aurum.test>'
     mb.mails                 every accepted message  {to,subject,text,html,from,auth,idem}
     mb.failNext(n,status)    make the next n requests fail with `status` (default 500)
     mb.tokenFor(email)       the token in the newest message to that address (or null) */
const http=require('http');
async function startMailbox(){const mb={mails:[],requests:0,key:'re_test_'+Math.random().toString(36).slice(2),_fail:0,_status:500};
 const srv=http.createServer((q,s)=>{let body='';q.on('data',c=>body+=c);q.on('end',()=>{mb.requests++;
  if(q.method!=='POST'||q.url!=='/emails'){s.writeHead(404);return s.end('{}');}
  if(q.headers.authorization!=='Bearer '+mb.key){s.writeHead(401,{'Content-Type':'application/json'});return s.end('{"message":"bad key"}');}
  if(mb._fail>0){mb._fail--;s.writeHead(mb._status,{'Content-Type':'application/json'});return s.end('{"message":"provider error"}');}
  let j={};try{j=JSON.parse(body);}catch(e){s.writeHead(400);return s.end('{}');}
  mb.mails.push({to:(j.to||[])[0],subject:j.subject,text:j.text,html:j.html,from:j.from,auth:q.headers.authorization,idem:q.headers['idempotency-key']});
  s.writeHead(200,{'Content-Type':'application/json'});s.end(JSON.stringify({id:'mock-'+mb.mails.length}));});});
 await new Promise(r=>srv.listen(0,'127.0.0.1',r));mb.port=srv.address().port;mb.url='http://127.0.0.1:'+mb.port+'/emails';
 mb.failNext=(n,st)=>{mb._fail=n;mb._status=st||500;};mb.close=()=>srv.close();
 mb.last=to=>[...mb.mails].reverse().find(m=>m.to===to)||null;
 mb.tokenFor=to=>{const m=mb.last(to);if(!m)return null;const x=/#\/verify\/([A-Za-z0-9_-]{43})/.exec(m.text||'');return x?x[1]:null;};
 mb.linkFor=to=>{const m=mb.last(to);if(!m)return null;const x=/(https?:\/\/[^\s]+#\/verify\/[A-Za-z0-9_-]{43})/.exec(m.text||'');return x?x[1]:null;};
 return mb;}
module.exports={startMailbox};
