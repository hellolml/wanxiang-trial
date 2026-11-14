import {advertiseLAN} from './lan-discovery.js';
import http from 'node:http';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {writeFile,mkdir,rename,unlink} from 'node:fs/promises';
import {dirname,resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {networkInterfaces as interfaces} from 'node:os';
import {createRTSServer} from './rts-server.js';

export const DESKTOP_VERSION='0.32';
const reply=(res,status,data)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(data));};
const equal=(a,b)=>typeof a==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const loopback=address=>address==='127.0.0.1'||address==='::1'||address==='::ffff:127.0.0.1';
export async function writeReadyFile(path,data){
 if(!path)return;await mkdir(dirname(path),{recursive:true,mode:0o700});const temporary=`${path}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
 try{await writeFile(temporary,JSON.stringify(data),{encoding:'utf8',mode:0o600,flag:'wx'});await rename(temporary,path);}finally{await unlink(temporary).catch(()=>{});}
}
export function watchParent(pid,onExit,{probe=id=>process.kill(id,0),schedule=(fn,ms)=>setInterval(fn,ms),cancel=id=>clearInterval(id)}={}){
 let stopped=false;const timer=schedule(()=>{if(stopped)return;try{probe(pid);}catch(error){if(error.code!=='ESRCH')return;stopped=true;cancel(timer);Promise.resolve(onExit()).catch(()=>{});}},1000);timer.unref?.();return()=>{stopped=true;cancel(timer);};
}
export function createDesktopServer({port=19726,lanPort=19727,staticDir,readyFile,networkInterfaces=interfaces}={}){
 const publicRoot=resolve(staticDir??resolve(import.meta.dirname,'../dist')),readyPath=readyFile&&resolve(readyFile);if(readyPath&&(readyPath===publicRoot||readyPath.startsWith(publicRoot+sep)))throw new Error('Ready file must be outside the public static directory');
 const controlToken=randomBytes(32).toString('base64url'),instanceId=randomBytes(16).toString('hex');let proxy=null,opening=null,closed=false,stopDiscovery=null;
 const lanInfo=()=>{const actualPort=proxy?.address()?.port??lanPort,addresses=new Set();for(const list of Object.values(networkInterfaces()))for(const entry of list??[])if(!entry.internal&&(entry.family==='IPv4'||entry.family===4))addresses.add(entry.address);const urls=[...addresses].sort().map(address=>`http://${address}:${actualPort}/`);return{ok:true,enabled:!!proxy,status:proxy?'enabled':'disabled',port:actualPort,urls,message:urls.length?'其他玩家可在游戏的服务器地址栏输入下方地址，再加入同一房间码；也可以在浏览器打开地址。':'局域网入口已开启，但未检测到可共享的 IPv4 地址，请检查网络连接。'};};
 async function enableLAN(){
  if(proxy)return lanInfo();if(opening)return opening;if(closed)throw new Error('本机服务已关闭');
  opening=(async()=>{const candidate=http.createServer((req,res)=>{
   let path;try{path=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/+/, '/');}catch{return reply(res,400,{ok:false,reason:'无效路径'});}
   if(path==='/api/desktop'||path.startsWith('/api/desktop/'))return reply(res,404,{ok:false,reason:'接口不存在'});
   const headers={...req.headers,host:req.headers.host??`127.0.0.1:${app.address().port}`};delete headers.authorization;delete headers['proxy-authorization'];
   const upstream=http.request({hostname:'127.0.0.1',port:app.address().port,path:req.url,method:req.method,headers,timeout:10000},response=>{res.writeHead(response.statusCode??502,response.headers);response.pipe(res);});
   upstream.on('timeout',()=>upstream.destroy(new Error('上游超时')));upstream.on('error',()=>{if(!res.headersSent)reply(res,502,{ok:false,reason:'本机房间服务不可用'});else res.end();});req.on('aborted',()=>upstream.destroy());req.pipe(upstream);
  });candidate.requestTimeout=10000;candidate.headersTimeout=10000;
   await new Promise((resolve,reject)=>{candidate.once('error',reject);candidate.listen(lanPort,'0.0.0.0',resolve);});if(closed){candidate.closeAllConnections();await new Promise(resolve=>candidate.close(resolve));throw new Error('本机服务已关闭');}proxy=candidate;stopDiscovery=advertiseLAN(lanInfo);return lanInfo();
  })();try{return await opening;}finally{opening=null;}
 }
 async function control(req,res,url){
  if(url.pathname!=='/api/desktop'&&!url.pathname.startsWith('/api/desktop/'))return false;
  if(!loopback(req.socket.remoteAddress)||!equal(req.headers.authorization,`Bearer ${controlToken}`)){reply(res,403,{ok:false,reason:'桌面控制授权无效'});return true;}
  if(url.pathname!=='/api/desktop/lan'){reply(res,404,{ok:false,reason:'接口不存在'});return true;}
  if(req.method!=='POST'){reply(res,405,{ok:false,reason:'请求方法错误'});return true;}
  let size=0,body='';for await(const chunk of req){size+=chunk.length;if(size>1024){reply(res,413,{ok:false,reason:'请求过大'});return true;}body+=chunk;}
  try{const value=JSON.parse(body||'{}');if(!value||Array.isArray(value)||typeof value!=='object')throw new Error();}catch{reply(res,400,{ok:false,reason:'无效 JSON'});return true;}
  try{reply(res,200,await enableLAN());}catch(error){reply(res,409,{ok:false,reason:error.code==='EADDRINUSE'?'局域网端口 19727 已被占用，未替换任何现有服务。':'无法开启局域网入口'});}return true;
 }
 const app=createRTSServer({host:'127.0.0.1',port,staticDir,routeHook:control});
 return{app,get controlToken(){return controlToken;},get instanceId(){return instanceId;},get proxy(){return proxy;},get origin(){return`http://127.0.0.1:${app.address()?.port??port}`;},async start(){try{await app.start();const ready={ok:true,origin:this.origin,controlToken,instanceId,version:DESKTOP_VERSION};await writeReadyFile(readyFile,ready);return ready;}catch(error){await app.close().catch(()=>{});await writeReadyFile(readyFile,{ok:false,version:DESKTOP_VERSION,reason:error.code==='EADDRINUSE'?'本机端口 19726 已被占用，无法启动军团模式。':'军团本机服务启动失败。'}).catch(()=>{});throw error;}},async close(){if(closed)return;closed=true;stopDiscovery?.();if(opening)await opening.catch(()=>{});if(proxy){proxy.closeAllConnections();await new Promise(resolve=>proxy.close(resolve));proxy=null;}await app.close();}};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const args=process.argv.slice(2),i=args.indexOf('--ready-file'),readyFile=i>=0?args[i+1]:undefined,parentIndex=args.indexOf('--parent-pid'),parentPid=parentIndex>=0?Number(args[parentIndex+1]):null;
 if(!readyFile){console.error('Missing --ready-file PATH');process.exitCode=1;}else{
  const service=createDesktopServer({readyFile:resolve(readyFile)});
  try{if(parentIndex>=0&&(!Number.isSafeInteger(parentPid)||parentPid<=1||parentPid===process.pid))throw new Error('Invalid parent pid');await service.start();console.log('Wanxiang Trial desktop service ready on 127.0.0.1:19726');const stopWatching=parentPid?watchParent(parentPid,async()=>{await service.close();process.exit(0);}):()=>{};for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{stopWatching();await service.close();process.exit(0);});}catch(error){console.error(error.code==='EADDRINUSE'?'Desktop port 19726 is already in use.':'Desktop service failed to start.');process.exitCode=1;}
 }
}
