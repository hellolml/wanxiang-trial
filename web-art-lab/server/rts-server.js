import http from 'node:http';
import {createJSONResponder} from './json-response.js';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {createRoomEngine,APIError} from '../src/rts/room-engine.js';
export {MAX_OBSERVERS} from '../src/rts/room-engine.js';
export const DESKTOP_WEB_ORIGIN='http://127.0.0.1:19726';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.glb':'model/gltf-binary','.woff2':'font/woff2'};
export function createRTSServer({host='127.0.0.1',port=5182,tickMs=50,reservationMs=120000,disconnectMs=5000,staticDir=resolve(import.meta.dirname,'../dist'),maxRooms=128,routeHook=null}={}){
 if(!Number.isFinite(tickMs)||tickMs<10||tickMs>100)throw new Error('tickMs must be 10..100');
 const responses=createJSONResponder();let timer=null;
 const json=(res,status,data)=>responses.send(res.req,res,status,()=>data);
 const engine=createRoomEngine({host,tickMs,reservationMs,disconnectMs,maxRooms,json,responses});const rooms=engine.rooms;
 async function bodyOf(req){let total=0;const chunks=[];for await(const chunk of req){total+=chunk.length;if(total>32768)throw new APIError(413,'请求过大');chunks.push(chunk);}try{const body=JSON.parse(Buffer.concat(chunks).toString()||'{}');if(!body||typeof body!=='object'||Array.isArray(body))throw new Error();return body;}catch{throw new APIError(400,'无效 JSON');}}
 async function route(req,res){
  const url=new URL(req.url,'http://localhost');if(routeHook&&await routeHook(req,res,url))return;if(!url.pathname.startsWith('/api/rts'))return serveStatic(url,res);
  // Only the bundled WebView may make cross-origin room requests. Ordinary
  // browser clients remain same-origin; native control routes are never exposed.
  const origin=req.headers.origin;if(origin){res.setHeader('vary','Origin');if(origin!==DESKTOP_WEB_ORIGIN&&origin!==`http://${req.headers.host}`)throw new APIError(403,'此来源不允许访问房间服务器');if(origin===DESKTOP_WEB_ORIGIN){res.setHeader('access-control-allow-origin',DESKTOP_WEB_ORIGIN);}}
  if(req.method==='OPTIONS'){
   if(origin!==DESKTOP_WEB_ORIGIN||!['GET','POST'].includes(req.headers['access-control-request-method']))throw new APIError(403,'不允许的跨域请求');
   const headers=String(req.headers['access-control-request-headers']??'').split(',').map(value=>value.trim().toLowerCase()).filter(Boolean);if(headers.some(value=>value!=='content-type'))throw new APIError(403,'不允许的跨域请求头');
   res.writeHead(204,{'access-control-allow-methods':'GET, POST','access-control-allow-headers':'content-type','access-control-max-age':'600'});res.end();return;
  }
  return engine.handle(req,res,url,req.method==='POST'?await bodyOf(req):{});
 }
 async function serveStatic(url,res){
  let pathname;try{pathname=decodeURIComponent(url.pathname);}catch{throw new APIError(400,'无效路径');}const file=resolve(staticDir,pathname.replace(/^\/+/,'' )||'index.html');if(file!==staticDir&&!file.startsWith(`${staticDir}${sep}`))throw new APIError(403,'访问被拒绝');
  try{const info=await stat(file);const target=info.isDirectory()?resolve(file,'index.html'):file,data=await readFile(target);res.writeHead(200,{'content-type':mime[extname(target)]??'application/octet-stream','cache-control':'no-cache'});res.end(data);}catch{return json(res,404,{ok:false,reason:'文件不存在；请先 npm run build，或使用 Vite 代理 /api/rts'});}
 }
 const advance=()=>engine.advance();
 const server=http.createServer((req,res)=>route(req,res).catch(error=>{if(!res.headersSent)return json(res,error.status??500,{ok:false,reason:error.status?error.message:'服务器处理失败'});else res.end();}).catch(()=>res.destroy()));server.requestTimeout=10000;server.headersTimeout=10000;
 return{server,rooms,advance,responseStats:()=>responses.stats(),get tick(){return engine.tick;},address:()=>server.address(),async start(){await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,host,resolve);});timer=setInterval(advance,tickMs);timer.unref();return this;},async close(){clearInterval(timer);responses.close();for(const room of rooms.values())for(const item of room.commands)item.resolve({ok:false,reason:'服务器关闭',sequence:item.sequence});server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}};
}
