/* AURUM — email policy helpers (pure functions, no I/O).
   - canonEmail():     the "mailbox identity" used to stop one person collecting free views through aliases
                       (lower-case, '+tag' removed, Gmail/Googlemail dots removed).
   - isDisposableDomain(): well-known throw-away mailbox providers; administrators can extend the list in Settings.
   - newToken()/hashToken(): 256-bit URL-safe random tokens; ONLY the SHA-256 hash is ever stored. */
const crypto=require('crypto');
const DISPOSABLE=new Set(('mailinator.com guerrillamail.com guerrillamail.net guerrillamail.org guerrillamail.biz guerrillamail.de guerrillamailblock.com sharklasers.com grr.la spam4.me pokemail.net '+
 '10minutemail.com 10minutemail.net 10minemail.com 20minutemail.com temp-mail.org temp-mail.io tempmail.com tempmail.net tempmail.org tempmailo.com temporarymail.com throwawaymail.com throwam.com '+
 'yopmail.com yopmail.fr yopmail.net cool.fr.nf jetable.org trashmail.com trashmail.net trashmail.de trashmail.io getnada.com nada.email maildrop.cc dispostable.com fakeinbox.com fakemail.net '+
 'mailnesia.com mytemp.email mohmal.com emailondeck.com burnermail.io moakt.com moakt.cc tmail.ws tmpmail.org tmpmail.net discard.email discardmail.com discardmail.de spamgourmet.com mintemail.com '+
 'mailcatch.com trbvm.com inboxkitten.com emailfake.com mail.tm 1secmail.com 1secmail.net 1secmail.org dropmail.me harakirimail.com spambox.us mailforspam.com anonbox.net e4ward.com tempinbox.com '+
 'tempr.email tempail.com mailtemp.info mail-temp.com mailsac.com guerrillamail.info spamavert.com wegwerfmail.de wegwerfmail.net einrot.com fakemailgenerator.com getairmail.com luxusmail.org '+
 'mt2015.com nospam.ze.tc owlymail.com rmqkr.net sofimail.com sute.jp throwawayemailaddress.com tmailor.com tempmailaddress.com mailpoof.com emltmp.com').split(/\s+/).filter(Boolean));
const emailDomain=e=>String(e||'').toLowerCase().split('@').pop();
function canonEmail(email){const e=String(email||'').trim().toLowerCase(),i=e.lastIndexOf('@');if(i<1)return e;let local=e.slice(0,i),dom=e.slice(i+1);
 local=local.split('+')[0];if(dom==='googlemail.com')dom='gmail.com';if(dom==='gmail.com')local=local.replace(/\./g,'');return local+'@'+dom;}
function isDisposableDomain(domain,extra){const d=String(domain||'').toLowerCase().replace(/\.$/,'');if(!d)return false;
 const list=extra instanceof Set?extra:new Set(extra||[]);const parts=d.split('.');
 for(let i=0;i<parts.length-1;i++){const s=parts.slice(i).join('.');if(DISPOSABLE.has(s)||list.has(s))return true;}return false;}   // also matches sub-domains of a listed domain
const newToken=()=>crypto.randomBytes(32).toString('base64url');          // 43 chars, 256 bits
const hashToken=t=>crypto.createHash('sha256').update(String(t)).digest('hex');
module.exports={canonEmail,emailDomain,isDisposableDomain,newToken,hashToken,DISPOSABLE};
