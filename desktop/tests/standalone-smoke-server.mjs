import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes} from 'node:crypto';

const args=process.argv.slice(2),ready=args[args.indexOf('--ready-file')+1],parent=Number(args[args.indexOf('--parent-pid')+1]);
if(!ready||!Number.isInteger(parent)||parent<2)throw Error('Missing native ownership');
const work=path.dirname(path.dirname(ready)),events=path.join(work,'events.jsonl'),token=randomBytes(24).toString('hex');
const record=value=>{let native;try{native=JSON.parse(fs.readFileSync(path.join(work,'status.json')));}catch{}fs.appendFileSync(events,JSON.stringify({...value,native,nodePid:process.pid,parentPid:parent})+'\n');};
const html=`<!doctype html><meta charset="utf-8"><title>万象单窗口测试</title><style>body{background:#102131;color:#d9c08b;padding:40px;font:24px sans-serif}</style><h1 id="route">大厅</h1><pre id="result"></pre><script type="module">
const channel=window.webkit.messageHandlers.wanxiang;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const report=async value=>{document.querySelector('#result').textContent=JSON.stringify(value,null,2);await fetch('/report',{method:'POST',body:JSON.stringify(value)});};
const visibleFrame=()=>Promise.race([new Promise(resolve=>{const next=()=>document.hidden?requestAnimationFrame(next):resolve();requestAnimationFrame(next);}),new Promise((_,reject)=>setTimeout(()=>reject(Error('Visible frame timeout')),7000))]);
window.wanxiangPrepareReturn=async()=>{localStorage.setItem('native-standalone-save','saved-before-exit');await report({event:'prepared',saved:localStorage.getItem('native-standalone-save')});channel.postMessage({type:'return'});return true;};
try{
 if(window.WanxiangDesktop.entry!=='lobby'||!window.WanxiangDesktop.standalone)throw Error('Main application did not enter standalone lobby');
 const gl=document.createElement('canvas').getContext('webgl2');if(!gl)throw Error('WebGL2 missing');gl.clearColor(.25,.5,.75,1);gl.clear(gl.COLOR_BUFFER_BIT);const rgba=new Uint8Array(4);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,rgba);if(rgba[3]!==255)throw Error('WebGL2 readback failed');
 const worker=new Worker('/worker.mjs',{type:'module'});const answer=await new Promise((resolve,reject)=>{worker.onmessage=e=>resolve(e.data);worker.onerror=e=>reject(Error(e.message));setTimeout(()=>reject(Error('Worker timeout')),5000);});worker.terminate();if(answer!==1764)throw Error('Worker failed');
 const visits=Number(localStorage.getItem('native-standalone-visits')||0)+1;localStorage.setItem('native-standalone-visits',String(visits));
 await visibleFrame();channel.postMessage({type:'ready'});await delay(250);
 await report({event:'ready',webgl2:true,moduleWorker:true,visits,version:window.WanxiangDesktop.version,width:innerWidth,height:innerHeight});
 for(const entry of ['rts','lobby','gallery','arsenal','saves','rooms','settings','lobby']){
  document.querySelector('#route').textContent=entry;channel.postMessage({type:'route',entry});await delay(150);await visibleFrame();await report({event:'route',entry});
 }
 const hero=await new Promise((resolve,reject)=>{window.wanxiangNativeResult=(id,result)=>{if(id==='hero-smoke')resolve(result);};channel.postMessage({type:'heroAdventure',requestId:'hero-smoke'});setTimeout(()=>reject(Error('Hero callback timeout')),7000);});if(!hero.ok)throw Error(hero.reason);
 await delay(1700);await visibleFrame();await report({event:'hero-return',visible:!document.hidden});
 await window.wanxiangPrepareReturn();
}catch(error){await report({event:'error',message:error.message});}
</script>`;
const server=http.createServer((req,res)=>{
 if(req.url==='/worker.mjs'){res.setHeader('Content-Type','text/javascript');res.end("import {value} from '/value.mjs';postMessage(value*value)");return;}
 if(req.url==='/value.mjs'){res.setHeader('Content-Type','text/javascript');res.end('export const value=42');return;}
 if(req.url==='/report'){let body='';req.on('data',chunk=>body+=chunk);req.on('end',()=>{record(JSON.parse(body));res.end('{}');});return;}
 res.setHeader('Content-Type','text/html');res.end(html);
});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(19726,'127.0.0.1',resolve);});
fs.writeFileSync(ready,JSON.stringify({ok:true,origin:'http://127.0.0.1:19726',controlToken:token,instanceId:'standalone-smoke',version:'0.29'}),{mode:0o600});record({event:'server'});
const timer=setInterval(()=>{try{process.kill(parent,0);}catch{process.exit(0);}},500);timer.unref();
process.on('SIGTERM',()=>{server.close();setTimeout(()=>process.exit(0),100).unref();});
