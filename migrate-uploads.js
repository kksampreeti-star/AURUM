#!/usr/bin/env node
/* Copy existing uploaded files from DATA_DIR/uploads to the private bucket.   node scripts/migrate-uploads.js [--dry-run]
   COPY ONLY: nothing is ever deleted or moved locally. Re-runnable: files already in the bucket with the same size are skipped; every copy is verified by size.
   Needs STORAGE_DRIVER=s3 + S3_* in the environment (the server itself reads the bucket first and falls back to local files, so it is safe to run this while live). */
const fs=require('fs'),path=require('path'),{DatabaseSync}=require('node:sqlite');
const {makeS3,s3ConfigFromEnv,safeKey}=require('../lib/storage');
const DATA=process.env.DATA_DIR||process.env.RAILWAY_VOLUME_MOUNT_PATH||path.join(__dirname,'..','data'),DBF=path.join(DATA,'aurum.db'),UP=path.join(DATA,'uploads'),dry=process.argv.includes('--dry-run');
(async()=>{if(!fs.existsSync(DBF)){console.error('No database at '+DBF);process.exit(1);}
 const s3=makeS3(s3ConfigFromEnv(process.env)),db=new DatabaseSync(DBF,{readOnly:true});const rows=db.prepare('SELECT DISTINCT file,size FROM property_media').all();db.close();
 let copied=0,skipped=0,missing=[],failed=[];
 for(const r of rows){let key;try{key=safeKey(r.file);}catch(e){failed.push(r.file+' (invalid key)');continue;}
  const f=path.join(UP,key);if(!fs.existsSync(f)){const h=await s3.head(key).catch(()=>null);if(h)skipped++;else missing.push(key);continue;}
  const size=fs.statSync(f).size;try{const h=await s3.head(key);if(h&&h.size===size){skipped++;continue;}
   if(dry){console.log('[dry-run] would copy '+key+' ('+size+' bytes)');copied++;continue;}
   await s3.put(key,fs.readFileSync(f),'application/octet-stream');const v=await s3.head(key);if(!v||v.size!==size)throw new Error('size mismatch after upload');copied++;console.log('copied '+key+' ('+size+' bytes)');}
  catch(e){failed.push(key+': '+e.message);}}
 console.log('\n'+(dry?'[dry-run] ':'')+'files in database: '+rows.length+'  copied: '+copied+'  already in bucket: '+skipped+'  missing everywhere: '+missing.length+'  failed: '+failed.length);
 missing.forEach(k=>console.log('  MISSING '+k));failed.forEach(k=>console.log('  FAILED  '+k));console.log('Local files were NOT touched.');process.exit(failed.length?1:0);
})().catch(e=>{console.error('[migrate-uploads] FAILED: '+e.message);process.exit(1);});
