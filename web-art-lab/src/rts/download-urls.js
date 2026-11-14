// WKDownload may still read a blob after the native save panel opens. Its URL
// must survive while the player chooses a destination, including cancelled saves.
export function createDownloadURLs({desktop=false,host=globalThis.window,urlAPI=globalThis.URL,schedule=setTimeout,cancel=clearTimeout}={}) {
 const urls=new Set(),timers=new Map();let disposed=false;
 function revoke(url){if(!urls.delete(url))return;const timer=timers.get(url);if(timer!==undefined)cancel(timer);timers.delete(url);urlAPI.revokeObjectURL(url);}
 function dispose(){if(disposed)return;disposed=true;for(const url of [...urls])revoke(url);host?.removeEventListener?.('pagehide',dispose);}
 host?.addEventListener?.('pagehide',dispose);
 return {
  create(blob,revokeAfterMs=1000){if(disposed)throw new Error('导出窗口已关闭');const url=urlAPI.createObjectURL(blob);urls.add(url);if(!desktop)timers.set(url,schedule(()=>revoke(url),revokeAfterMs));return url;},
  dispose,
 };
}
