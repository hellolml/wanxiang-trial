// Only the small headers are needed to paint the slot list. A body's write,
// read-back and header update either all commit together or all roll back.
const DB='wanxiang.rts.saves';
const validHeader=h=>Number.isFinite(h?.savedAt)&&Number.isFinite(new Date(h.savedAt).getTime())&&
 Number.isFinite(h.time)&&h.time>=0&&typeof h.mapId==='string'&&Number.isSafeInteger(h.length)&&h.length>0;

function openDatabase(factory){
 return new Promise((resolve,reject)=>{
  const request=factory.open(DB,1);
  let blocked=false;
  request.onupgradeneeded=()=>{
   request.result.createObjectStore('headers');
   request.result.createObjectStore('bodies');
  };
  request.onerror=()=>reject(request.error??new Error('无法打开存档库'));
  request.onblocked=()=>{blocked=true;reject(new Error('请先关闭其他正在使用存档的窗口'));};
  request.onsuccess=()=>{if(blocked)request.result.close();else resolve(request.result);};
 });
}

async function transact(factory,stores,mode,start){
 const db=await openDatabase(factory);
 try{
  return await new Promise((resolve,reject)=>{
   const tx=db.transaction(stores,mode);
   let failure,read;
   const abort=error=>{failure=error;tx.abort();};
   tx.onabort=()=>reject(failure??tx.error??new Error('存档事务失败'));
   tx.oncomplete=()=>{try{resolve(read());}catch(error){reject(error);}};
   try{read=start(tx,abort);}catch(error){abort(error);}
  });
 }finally{db.close();}
}

export function createSaveSlots(factory){
 return {
  headers(ids){
   return transact(factory,['headers'],'readonly',tx=>{
    const store=tx.objectStore('headers'),requests=ids.map(id=>store.get(String(id)));
    return ()=>requests.map(req=>req.result===undefined?null:validHeader(req.result)?req.result:{invalid:true});
   });
  },
  read(id){
   return transact(factory,['headers','bodies'],'readonly',tx=>{
    const key=String(id),header=tx.objectStore('headers').get(key),body=tx.objectStore('bodies').get(key);
    return ()=>{
     if(header.result===undefined&&body.result===undefined)return null;
     if(!validHeader(header.result)||typeof body.result!=='string'||body.result.length!==header.result.length)throw new Error('存档记录不完整');
     return body.result;
    };
   });
  },
  write(id,header,record){
   if(typeof record!=='string'||!validHeader({...header,length:record.length}))throw new Error('无效存档记录');
   return transact(factory,['headers','bodies'],'readwrite',(tx,abort)=>{
    const key=String(id),headers=tx.objectStore('headers'),bodies=tx.objectStore('bodies');
    const previous=headers.get(key);
    previous.onsuccess=()=>{
     if(validHeader(previous.result)&&previous.result.savedAt>header.savedAt)abort(new Error('已有更新的存档，本次未覆盖'));
    };
    bodies.put(record,key);
    headers.put({...header,length:record.length},key);
    const check=bodies.get(key);
    check.onsuccess=()=>{if(check.result!==record)abort(new Error('存档回读不一致，已保留旧档'));};
    return ()=>true;
   });
  }
 };
}
