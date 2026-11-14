import dgram from 'node:dgram';
export function advertiseLAN(getInfo){
 const socket=dgram.createSocket({type:'udp4',reuseAddr:true});let closed=false;
 socket.on('message',(message,remote)=>{if(message.toString()!=='WX_DISCOVER_V1')return;const info=getInfo();const body=Buffer.from(JSON.stringify({ok:true,protocol:1,name:'电脑房主',port:info.port,urls:info.urls}));if(body.length<4096)socket.send(body,remote.port,remote.address,()=>{});});
 socket.on('error',()=>{});socket.bind(19728,'0.0.0.0',()=>socket.unref());
 return()=>{if(!closed){closed=true;try{socket.close();}catch{}}};
}
