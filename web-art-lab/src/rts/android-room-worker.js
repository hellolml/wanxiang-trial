import {createRoomEngine} from './room-engine.js';
const engine=createRoomEngine({host:'android-lan',maxRooms:4});
setInterval(()=>engine.advance(),50);
self.onmessage=async e=>{const {id,method,path,body}=e.data;
 const res={reply(status,data){self.postMessage({id,status,data});}};
 try{await engine.handle({method},res,new URL(path,'http://localhost'),body);}
 catch(error){res.reply(error.status??500,{ok:false,reason:error.status?error.message:'房主处理请求失败'});}
};
self.postMessage({ready:true});
