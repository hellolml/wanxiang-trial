import {advertiseLAN} from './lan-discovery.js';
import {createRTSServer} from './rts-server.js';
const args=process.argv.slice(2),value=flag=>{const i=args.indexOf(flag);return i>=0?args[i+1]:undefined;};
const port=Number(value('--port')??5182);if(!Number.isInteger(port)||port<0||port>65535)throw new Error('Invalid --port');
const host=args.includes('--lan')?'0.0.0.0':'127.0.0.1';
const app=createRTSServer({host,port});await app.start();console.log(`RTS server http://${host}:${app.address().port} · 20 Hz authoritative simulation · max 32 players`);if(host==='0.0.0.0')console.log('LAN binding enabled explicitly. Use this computer’s LAN IP; no NAT traversal or internet relay is provided.');
const stopDiscovery=host==='0.0.0.0'?advertiseLAN(()=>({port:app.address().port,urls:[]})):()=>{};
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{stopDiscovery();await app.close();process.exit(0);});
