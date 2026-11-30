#!/usr/bin/env node
/* Take a verified snapshot of the database now.   node scripts/backup.js [--no-upload]
   Writes DATA_DIR/backups/aurum-<UTC time>.db, keeps the newest BACKUP_KEEP (default 7), and — when STORAGE_DRIVER=s3 — also copies it to the
   private bucket under backups/.  Safe to run while the server is running.  On Railway: `railway ssh` (or `railway run` from the service shell) then run it. */
const fs=require('fs'),path=require('path'),{DatabaseSync}=require('node:sqlite');
const backup=require('../lib/backup'),{makeS3,s3ConfigFromEnv}=require('../lib/storage');
const DATA=process.env.DATA_DIR||process.env.RAILWAY_VOLUME_MOUNT_PATH||path.join(__dirname,'..','data'),DBF=path.join(DATA,'aurum.db');
(async()=>{if(!fs.existsSync(DBF)){console.error('No database at '+DBF);process.exit(1);}
 const db=new DatabaseSync(DBF);let r;try{r=backup.snapshot(db,path.join(DATA,'backups'),'aurum');}finally{db.close();}
 console.log('[backup] '+r.file+'  ('+r.size+' bytes, schema v'+r.info.version+', integrity '+r.info.integrity+')');console.log('[backup] rows: '+JSON.stringify(r.info.counts));
 const gone=backup.prune(path.join(DATA,'backups'),parseInt(process.env.BACKUP_KEEP,10)||7);if(gone.length)console.log('[backup] pruned '+gone.length+' old snapshot(s)');
 if(String(process.env.STORAGE_DRIVER||'').toLowerCase()==='s3'&&!process.argv.includes('--no-upload')){try{const key=await backup.upload(r.file,makeS3(s3ConfigFromEnv(process.env)));console.log('[backup] copied to the bucket as '+key);}catch(e){console.error('[backup] snapshot is safe on the volume, but the bucket copy FAILED: '+e.message);process.exit(2);}}
 else console.log('[backup] no bucket copy (STORAGE_DRIVER is not s3 or --no-upload given) — this snapshot lives on the same volume as the database');
})().catch(e=>{console.error('[backup] FAILED: '+e.message);process.exit(1);});
