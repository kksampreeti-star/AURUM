/* AURUM — SQLite backups (zero dependencies).
   A backup is a consistent, compacted copy made with VACUUM INTO (safe while the server is running and writing), written to a temporary name,
   verified (PRAGMA integrity_check + schema version + table counts) and only then renamed into place. Nothing is ever overwritten.
   Optionally the snapshot is also copied to the private object-storage bucket under backups/ — a snapshot that lives on the SAME volume as the
   database does not protect you if the volume is lost. */
const fs=require('fs'),path=require('path'),{DatabaseSync}=require('node:sqlite');
const NAME_RE=/^aurum-\d{8}T\d{9}Z\.db$/,PRE_RE=/^pre-migration-v\d+-\d{8}T\d{9}Z\.db$/;
const stamp=()=>new Date().toISOString().replace(/[-:]/g,'').replace('.','');   // UTC, millisecond precision: two backups in the same second can never collide
const q=p=>"'"+String(p).replace(/'/g,"''")+"'";
const TABLES=['users','properties','property_media','property_views','subscriptions','payments','view_credits','free_view_credits'];

/** inspect a database file read-only: integrity, schema version, row counts of the important tables */
function inspect(file){const d=new DatabaseSync(file,{readOnly:true});try{const ic=d.prepare('PRAGMA integrity_check').all().map(r=>Object.values(r)[0]);const o={integrity:ic.length===1&&ic[0]==='ok'?'ok':ic.slice(0,3).join('; '),version:d.prepare('PRAGMA user_version').get().user_version,counts:{}};
 for(const t of TABLES){try{o.counts[t]=d.prepare('SELECT COUNT(*) c FROM '+t).get().c;}catch(e){o.counts[t]=null;}}return o;}finally{d.close();}}

/** snapshot `db` (an open DatabaseSync) into dir. prefix: 'aurum' (scheduled / manual) or 'pre-migration-v<N>'. Returns {file,info,size}. */
function snapshot(db,dir,prefix){fs.mkdirSync(dir,{recursive:true});const name=(prefix||'aurum')+'-'+stamp()+'.db',final=path.join(dir,name),tmp=final+'.partial';
 if(fs.existsSync(final))throw new Error('backup target already exists: '+final);fs.rmSync(tmp,{force:true});
 try{db.exec('VACUUM INTO '+q(tmp));const info=inspect(tmp);if(info.integrity!=='ok')throw new Error('backup failed its integrity check: '+info.integrity);fs.renameSync(tmp,final);return {file:final,info,size:fs.statSync(final).size};}
 catch(e){fs.rmSync(tmp,{force:true});throw e;}}

/** keep the newest `keep` scheduled snapshots (and the newest 10 pre-migration ones); returns the names removed */
function prune(dir,keep){const gone=[];const drop=(re,n)=>{const f=fs.readdirSync(dir).filter(x=>re.test(x)).sort().reverse();f.slice(n).forEach(x=>{fs.rmSync(path.join(dir,x),{force:true});gone.push(x);});};
 if(fs.existsSync(dir)){drop(NAME_RE,Math.max(1,keep||7));drop(PRE_RE,10);}return gone;}

function latest(dir){if(!fs.existsSync(dir))return null;const f=fs.readdirSync(dir).filter(x=>NAME_RE.test(x)).sort().reverse()[0];return f?path.join(dir,f):null;}

/** copy a snapshot to the bucket (key backups/<name>) and confirm the stored size */
async function upload(file,s3){const key='backups/'+path.basename(file),buf=fs.readFileSync(file);await s3.put(key,buf,'application/octet-stream');const h=await s3.head(key);if(!h||h.size!==buf.length)throw new Error('uploaded backup size mismatch');return key;}

module.exports={inspect,snapshot,prune,latest,upload,NAME_RE,PRE_RE};
