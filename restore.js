#!/usr/bin/env node
/* Restore the database from a snapshot.   node scripts/restore.js <snapshot-file | s3:backups/<name>> --yes
   STOP THE SERVICE FIRST (Railway: scale to 0 / remove the active deployment) — a running server keeps the old file open.
   Steps: verify the snapshot (integrity_check) → move the current aurum.db(+wal/shm) to DATA_DIR/replaced/<time>/ (NOT deleted) → copy the snapshot in →
   verify the result.  Uploaded media is not part of the database; it lives in the bucket (or DATA_DIR/uploads) and is untouched. */
const fs=require('fs'),path=require('path');
const backup=require('../lib/backup'),{makeS3,s3ConfigFromEnv}=require('../lib/storage');
const DATA=process.env.DATA_DIR||process.env.RAILWAY_VOLUME_MOUNT_PATH||path.join(__dirname,'..','data'),DBF=path.join(DATA,'aurum.db');
const args=process.argv.slice(2),src=args.find(a=>!a.startsWith('--'));
(async()=>{if(!src||!args.includes('--yes')){console.error('usage: node scripts/restore.js <snapshot-file | s3:backups/<name>> --yes\n  (stop the service first)');process.exit(1);}
 let file=src,tmp=null;
 if(src.startsWith('s3:')){const s3=makeS3(s3ConfigFromEnv(process.env)),key=src.slice(3),got=await s3.open(key);if(!got){console.error('Not found in the bucket: '+key);process.exit(1);}
  fs.mkdirSync(DATA,{recursive:true});tmp=path.join(DATA,'restore-download-'+Date.now()+'.db');await new Promise((res,rej)=>{const w=fs.createWriteStream(tmp);got.stream.pipe(w);w.on('finish',res);w.on('error',rej);got.stream.on('error',rej);});file=tmp;}
 if(!fs.existsSync(file)){console.error('Snapshot not found: '+file);process.exit(1);}
 let info;try{info=backup.inspect(file);}catch(e){console.error('That file is not a readable SQLite database: '+e.message);process.exit(1);}
 if(info.integrity!=='ok'){console.error('REFUSING: the snapshot fails its integrity check ('+info.integrity+'). Nothing was changed.');process.exit(1);}
 if(!info.counts.users&&info.counts.users!==0){console.error('REFUSING: the snapshot has no users table — it is not an AURUM database. Nothing was changed.');process.exit(1);}
 console.log('[restore] snapshot OK: schema v'+info.version+', rows '+JSON.stringify(info.counts));
 fs.mkdirSync(DATA,{recursive:true});const keepDir=path.join(DATA,'replaced',new Date().toISOString().replace(/[-:]|\.\d{3}/g,''));
 if(fs.existsSync(DBF)){fs.mkdirSync(keepDir,{recursive:true});for(const ext of ['','-wal','-shm'])if(fs.existsSync(DBF+ext))fs.renameSync(DBF+ext,path.join(keepDir,'aurum.db'+ext));console.log('[restore] previous database kept in '+keepDir);}
 fs.copyFileSync(file,DBF);if(tmp)fs.rmSync(tmp,{force:true});
 const after=backup.inspect(DBF);if(after.integrity!=='ok'||JSON.stringify(after.counts)!==JSON.stringify(info.counts)){console.error('[restore] POST-CHECK FAILED — the previous database is still in '+keepDir);process.exit(2);}
 console.log('[restore] done. Start the service and check /healthz. (A newer schema than this code is refused at start-up; an older one is migrated, with an automatic pre-migration backup.)');
})().catch(e=>{console.error('[restore] FAILED: '+e.message);process.exit(1);});
