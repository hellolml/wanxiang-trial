import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes} from 'node:crypto';
const args=process.argv.slice(2), ready=args[args.indexOf('--ready-file')+1], parent=Number(args[args.indexOf('--parent-pid')+1]);
if(!ready||!Number.isInteger(parent)||parent<2)throw Error('Missing native parent watchdog arguments');
const events=path.join(path.dirname(path.dirname(ready)),'smoke-events.jsonl'),token=randomBytes(24).toString('hex');
const record=data=>fs.appendFileSync(events,JSON.stringify({...data,nodePid:process.pid,parentPid:parent})+'\n');
const html=`<!doctype html><meta charset="utf-8"><title>万象原生集成测试</title><style>body{background:#132231;color:#fff;font:24px sans-serif;padding:48px}</style><h1>原生 WebGL2 与模块 Worker 验证</h1><pre id="result">测试运行中…</pre><script type="module">
const report=async value=>{document.querySelector('#result').textContent=JSON.stringify(value,null,2);await fetch('/report',{method:'POST',body:JSON.stringify(value)});};
const entry=window.WanxiangDesktop.entry;
window.wanxiangPrepareReturn=async()=>{await report({event:'prepared',entry});window.webkit.messageHandlers.wanxiang.postMessage({type:'return'});return true;};
try{
 const canvas=document.createElement('canvas'),gl=canvas.getContext('webgl2');if(!gl)throw Error('WebGL2 context unavailable');
 gl.clearColor(0.25,0.5,0.75,1);gl.clear(gl.COLOR_BUFFER_BIT);const rgba=new Uint8Array(4);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
 if(rgba[3]!==255||Math.abs(rgba[0]-64)>1)throw Error('WebGL2 readback failed');
 const worker=new Worker('/worker.mjs',{type:'module'});const answer=await new Promise((resolve,reject)=>{worker.onmessage=e=>resolve(e.data);worker.onerror=e=>reject(Error(e.message));setTimeout(()=>reject(Error('Module Worker timed out')),5000);});worker.terminate();
 if(answer!==1764)throw Error('Module Worker import failed');
 await report({event:'before-frame',entry,hidden:document.hidden,visibility:document.visibilityState,focused:document.hasFocus()});
 let frames=0;await Promise.race([new Promise(resolve=>{const visibleFrame=()=>{frames++;if(document.hidden){requestAnimationFrame(visibleFrame);return;}resolve();};requestAnimationFrame(visibleFrame);}),new Promise((_,reject)=>setTimeout(()=>reject(Error('First visible animation frame timed out; frames='+frames+'; hidden='+document.hidden)),6000))]);
 const remote=await fetch('http://127.0.0.1:19728/remote',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).then(r=>r.json());if(!remote.ok)throw Error('Cross-origin fetch unavailable');
 const visits=Number(localStorage.getItem('native-smoke-visits')||0)+1;localStorage.setItem('native-smoke-visits',String(visits));
 await report({event:'capabilities',entry,webgl2:true,moduleWorker:true,firstAnimationFrame:true,remoteFetch:true,visits,version:window.WanxiangDesktop.version});
 window.webkit.messageHandlers.wanxiang.postMessage({type:'ready'});
 const lan=await new Promise((resolve,reject)=>{window.wanxiangNativeResult=(id,result)=>resolve(result);window.webkit.messageHandlers.wanxiang.postMessage({type:'enableLAN',requestId:'smoke-lan'});setTimeout(()=>reject(Error('Native LAN callback timed out')),5000);});if(!lan.ok)throw Error('Native LAN callback failed');
 await new Promise(resolve=>requestAnimationFrame(resolve));if(innerWidth<900||innerHeight<600||document.hidden)throw Error('Ready presentation has invalid visible viewport');
 await report({event:'ready',entry,lan:true,width:innerWidth,height:innerHeight,visible:!document.hidden});
 if(entry==='rts')setTimeout(()=>window.wanxiangPrepareReturn(),1200);
}catch(error){await report({event:'error',entry,message:error.message});}
</script>`;
const main=http.createServer((req,res)=>{
 if(req.url==='/worker.mjs'){res.setHeader('Content-Type','text/javascript');res.end("import {value} from '/value.mjs';postMessage(value*value);");return;}
 if(req.url==='/value.mjs'){res.setHeader('Content-Type','text/javascript');res.end('export const value=42;');return;}
 if(req.url==='/report'){let body='';req.on('data',chunk=>body+=chunk);req.on('end',()=>{record(JSON.parse(body));res.end('{}');});return;}
 if(req.url==='/api/desktop/lan'){const ok=req.headers.authorization==='Bearer '+token;record({event:'native-lan',authorized:ok});res.writeHead(ok?200:403,{'Content-Type':'application/json'});res.end(JSON.stringify({ok}));return;}
 res.setHeader('Content-Type','text/html');res.end(html);
});
const remote=http.createServer((req,res)=>{res.setHeader('Access-Control-Allow-Origin','http://127.0.0.1:19726');res.setHeader('Access-Control-Allow-Headers','content-type');res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');res.setHeader('Content-Type','application/json');res.writeHead(req.method==='OPTIONS'?204:200);res.end(req.method==='OPTIONS'?'':JSON.stringify({ok:true}));});
await new Promise((resolve,reject)=>{remote.once('error',reject);remote.listen(19728,'127.0.0.1',resolve);});
await new Promise((resolve,reject)=>{main.once('error',reject);main.listen(19726,'127.0.0.1',resolve);});
fs.writeFileSync(ready,JSON.stringify({ok:true,origin:'http://127.0.0.1:19726',controlToken:token,instanceId:'native-smoke',version:'0.29'}),{mode:0o600});record({event:'server'});
const timer=setInterval(()=>{try{process.kill(parent,0);}catch{process.exit(0);}},500);timer.unref();
process.on('SIGTERM',()=>{main.close();remote.close();setTimeout(()=>process.exit(0),100).unref();});
