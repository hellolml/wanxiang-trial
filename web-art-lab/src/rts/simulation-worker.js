import {SimulationWorkerRuntime} from './simulation-worker-runtime.js';
const runtime=new SimulationWorkerRuntime({post:(message,transfer)=>self.postMessage(message,transfer??[]),schedule:(fn,ms)=>setTimeout(()=>{try{fn();}catch(error){runtime.fail(error);}},ms)});
self.onmessage=event=>{try{runtime.handle(event.data);}catch(error){runtime.fail(error);}};
self.onmessageerror=()=>runtime.fail(new Error('工作线程收到无法解码的消息'));
