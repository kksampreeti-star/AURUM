/* AURUM — safe file-path resolution. Every file the server reads on behalf of a request goes through resolveInside().
   Defence in depth, in this order:
     1. the request path is decoded exactly ONCE; anything still containing '%' afterwards (double encoding) is refused;
     2. NUL bytes, backslashes, drive letters / alternate streams (':'), '..' / '.' / empty / dot-file segments are refused;
     3. the candidate is resolved against the base directory and must stay inside it lexically;
     4. fs.realpath() is taken and must STILL be inside the real base directory (defeats symlink / junction escapes);
     5. the target must be a regular file.
   Any failure returns null; callers answer with a generic 404 so nothing about the file system is revealed. */
const fs=require('fs'),path=require('path');
const CASE_INSENSITIVE=process.platform==='win32'||process.platform==='darwin';
const norm=p=>CASE_INSENSITIVE?p.toLowerCase():p;
function inside(base,target){const b=norm(base.endsWith(path.sep)?base:base+path.sep),t=norm(target);return t.startsWith(b);}
/** @param {string} baseDir directory the file must live in  @param {string} rel request-relative path, still percent-encoded  @param {{decode?:boolean,exts?:string[]}} [o] */
function resolveInside(baseDir,rel,o){o=o||{};
 try{let p=String(rel);
  if(o.decode!==false){p=decodeURIComponent(p);}                                   // single decode
  if(p.includes('%'))return null;                                                  // double-encoded
  if(p.includes('\0')||p.includes('\\')||p.includes(':'))return null;
  p=p.replace(/^\/+/,'');                                                           // a leading '/' means "relative to the base", never absolute
  if(!p)return null;
  const segs=p.split('/');
  if(segs.some(s=>s===''||s==='.'||s==='..'||s.startsWith('.')))return null;
  if(o.exts&&!o.exts.includes(path.extname(p).toLowerCase()))return null;
  const realBase=fs.realpathSync(baseDir),full=path.resolve(realBase,...segs);
  if(!inside(realBase,full))return null;
  const real=fs.realpathSync(full);                                                 // follows symlinks / junctions
  if(!inside(realBase,real))return null;
  if(!fs.statSync(real).isFile())return null;
  return real;}
 catch(e){return null;}}
module.exports={resolveInside,inside};
