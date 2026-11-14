import {gzip as gzipCallback,constants} from 'node:zlib';
import {promisify} from 'node:util';

const gzip=promisify(gzipCallback);
export const RESPONSE_CACHE_LIMITS=Object.freeze({maxEntries:128,maxBytes:64*1024*1024,ttlMs:1500,maxCompressionJobs:64,maxCompressionBytes:64*1024*1024});

// An absent header must stay identity. Explicit q=0 takes precedence over '*'.
export function negotiateJSONEncoding(header){
 if(!header)return{encoding:'identity',identityAllowed:true};
 const weights=new Map();for(const part of String(header).split(',')){const [rawName,...parameters]=part.trim().toLowerCase().split(';'),name=rawName.trim(),quality=parameters.map(p=>p.trim()).find(p=>p.startsWith('q='));if(!name)continue;const value=quality?Number(quality.slice(2)):1;weights.set(name,Number.isFinite(value)&&value>=0&&value<=1?value:0);}
 const wildcard=weights.get('*'),gz=weights.get('gzip')??wildcard??0,identity=weights.get('identity')??(wildcard===0?0:1),explicitIdentity=weights.get('identity');
 if(gz>0&&(explicitIdentity===undefined||gz>=explicitIdentity))return{encoding:'gzip',identityAllowed:identity>0};
 return{encoding:identity>0?'identity':null,identityAllowed:identity>0};
}
function vary(res,name){const existing=String(res.getHeader('vary')??'').split(',').map(s=>s.trim()).filter(Boolean);if(!existing.some(s=>s.toLowerCase()===name.toLowerCase()))existing.push(name);res.setHeader('vary',existing.join(', '));}

/** Bounded per-server response cache; credentials are never part of cached data. */
export function createJSONResponder(options={}){
 const limits={...RESPONSE_CACHE_LIMITS,...options};for(const key of Object.keys(RESPONSE_CACHE_LIMITS))if(!Number.isSafeInteger(limits[key])||limits[key]<1)throw new Error(`Invalid response cache limit: ${key}`);const entries=new Map(),scopes=new Map();let cachedBytes=0,pendingJobs=0,pendingBytes=0,closed=false;
 const metrics={serializations:0,compressions:0,cacheHits:0,gzipHits:0,evictions:0};
 function remove(key){const entry=entries.get(key);if(!entry)return;entries.delete(key);cachedBytes-=entry.size;const keys=scopes.get(entry.scope);keys?.delete(key);if(keys&&!keys.size)scopes.delete(entry.scope);}
 function prune(now=Date.now()){for(const [key,entry]of entries)if(entry.expiresAt<=now)remove(key);while(entries.size>limits.maxEntries||cachedBytes>limits.maxBytes){metrics.evictions++;remove(entries.keys().next().value);}}
 function clearScope(scope){for(const key of [...(scopes.get(scope)??[])])remove(key);}
 function entryFor(produce,{key,scope}={}){
  prune();let entry=key===undefined?null:entries.get(key);if(entry){metrics.cacheHits++;entries.delete(key);entries.set(key,entry);return entry;}
  const raw=Buffer.from(JSON.stringify(produce()));metrics.serializations++;entry={raw,scope,key,size:raw.byteLength,expiresAt:Date.now()+limits.ttlMs,gzip:null,pending:null};
  if(key!==undefined&&!closed&&raw.byteLength<=limits.maxBytes){entries.set(key,entry);cachedBytes+=entry.size;let keys=scopes.get(scope);if(!keys){keys=new Set();scopes.set(scope,keys);}keys.add(key);prune();}return entry;
 }
 async function compressed(entry){
  if(entry.gzip){metrics.gzipHits++;return entry.gzip;}if(entry.pending){metrics.gzipHits++;return entry.pending;}
  // Bound libuv's compression queue as well as retained cache buffers. A burst
  // beyond the limit gets a retryable response rather than unbounded work.
  if(closed||pendingJobs>=limits.maxCompressionJobs||pendingBytes+entry.raw.byteLength>limits.maxCompressionBytes){const error=new Error('服务器同步繁忙，请稍后重试');error.status=503;throw error;}
  pendingJobs++;pendingBytes+=entry.raw.byteLength;metrics.compressions++;
  entry.pending=gzip(entry.raw,{level:constants.Z_BEST_SPEED}).then(buffer=>{
   entry.gzip=buffer;if(entries.get(entry.key)===entry){entry.size+=buffer.byteLength;cachedBytes+=buffer.byteLength;prune();}return buffer;
  }).finally(()=>{pendingJobs--;pendingBytes-=entry.raw.byteLength;entry.pending=null;});return entry.pending;
 }
 async function send(req,res,status,produce,cache){
  vary(res,'Accept-Encoding');const negotiation=negotiateJSONEncoding(req.headers['accept-encoding']);
  if(!negotiation.encoding){res.writeHead(406,{'cache-control':'no-store','content-length':'0'});res.end();return;}
  const entry=entryFor(produce,cache);let body=entry.raw,encoding=null;
  if(negotiation.encoding==='gzip'&&(body.byteLength>=512||!negotiation.identityAllowed)){
   try{body=await compressed(entry);encoding='gzip';}catch(error){if(error.status!==503)throw error;if(res.destroyed||res.writableEnded)return;const busy=negotiation.identityAllowed?Buffer.from(JSON.stringify({ok:false,reason:error.message})):Buffer.alloc(0);res.writeHead(503,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','retry-after':'1','content-length':busy.byteLength});res.end(busy);return;}
  }
  if(res.destroyed||res.writableEnded)return;const headers={'content-type':'application/json; charset=utf-8','cache-control':'no-store','content-length':body.byteLength};if(encoding)headers['content-encoding']=encoding;res.writeHead(status,headers);res.end(body);
 }
 return{send,prune,clearScope,stats:()=>({...metrics,entries:entries.size,cachedBytes,pendingJobs,pendingBytes}),close(){closed=true;for(const key of [...entries.keys()])remove(key);}};
}
