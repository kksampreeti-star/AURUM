#!/usr/bin/env node
/* Prove the bucket is wired up correctly and PRIVATE.   node scripts/check-storage.js
   1 signed write  2 signed read-back (identical bytes)  3 signed range read  4 UNSIGNED read must be refused (not public)  5 delete.  Uses a throw-away probe key. */
const crypto=require('crypto'),https=require('https'),http=require('http');
const {makeS3,s3ConfigFromEnv}=require('../lib/storage');
(async()=>{const cfg=s3ConfigFromEnv(process.env),s3=makeS3(cfg),key='healthcheck/probe-'+crypto.randomBytes(6).toString('hex')+'.txt',body=Buffer.from('aurum storage probe '+Date.now());let ok=true;
 const step=(n,pass,extra)=>{console.log((pass?'PASS  ':'FAIL  ')+n+(extra?'  '+extra:''));if(!pass)ok=false;};
 try{await s3.put(key,body,'text/plain');step('signed write to '+s3.describe(),true);
  const g=await s3.open(key);const c=[];await new Promise(r=>{g.stream.on('data',d=>c.push(d));g.stream.on('end',r);});step('signed read-back is identical',Buffer.concat(c).equals(body));
  const rg=await s3.open(key,'bytes=0-4');const c2=[];await new Promise(r=>{rg.stream.on('data',d=>c2.push(d));rg.stream.on('end',r);});step('signed range read (needed for video seeking)',rg.status===206&&Buffer.concat(c2).toString()===body.subarray(0,5).toString(),'status '+rg.status);
  const u=new URL(s3.urlFor(key)),st=await new Promise(res=>{(u.protocol==='http:'?http:https).get(u,r=>{r.resume();res(r.statusCode);}).on('error',()=>res(0));});
  step('UNSIGNED request is refused (bucket is not public)',st===401||st===403||st===404,'HTTP '+st);
 }catch(e){step('storage round-trip',false,e.message);}
 finally{try{await s3.remove(key);step('probe object deleted',true);}catch(e){step('probe object deleted',false,e.message);}}
 console.log(ok?'\nStorage OK.':'\nStorage check FAILED.');process.exit(ok?0:1);
})();
