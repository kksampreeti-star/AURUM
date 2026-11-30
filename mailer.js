/* AURUM — transactional email through Resend (https://resend.com), over plain HTTPS: no SDK, no dependency.
   Environment:  RESEND_API_KEY   API key (never logged)
                 MAIL_FROM        verified sender, e.g.  AURUM <no-reply@your-domain.com>
                 RESEND_API_URL   optional override (tests point it at a local mock; default is Resend's endpoint)
   sendMail() never throws and never logs message bodies or links; callers get {ok,id} or {ok:false,error}. */
const API=()=>process.env.RESEND_API_URL||'https://api.resend.com/emails';
const configured=()=>!!(process.env.RESEND_API_KEY&&process.env.MAIL_FROM);
async function sendMail({to,subject,text,html,idempotencyKey}){
 if(!configured())return {ok:false,error:'not-configured'};
 const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),10000);
 try{const headers={Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json'};if(idempotencyKey)headers['Idempotency-Key']=idempotencyKey;
  const r=await fetch(API(),{method:'POST',headers,body:JSON.stringify({from:process.env.MAIL_FROM,to:[to],subject,text,html}),signal:ctl.signal});
  let j={};try{j=await r.json();}catch(e){}
  if(!r.ok)return {ok:false,error:'provider-'+r.status};
  return {ok:true,id:j.id||null};}
 catch(e){return {ok:false,error:e&&e.name==='AbortError'?'timeout':'network'};}
 finally{clearTimeout(timer);}}
module.exports={sendMail,configured};
