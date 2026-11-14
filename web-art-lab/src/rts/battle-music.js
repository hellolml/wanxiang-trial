/** One streaming stereo music voice, independent of weapon AudioContexts. */
export class BattleMusic {
 constructor({mediaFactory=()=>new Audio(new URL('./audio/quiet-front-sparse.m4a',document.baseURI).href),setTimer=(fn,ms)=>globalThis.setTimeout(fn,ms),clearTimer=id=>globalThis.clearTimeout(id)}={}){
  this.mediaFactory=mediaFactory;this.setTimer=setTimer;this.clearTimer=clearTimer;this.media=null;this.enabled=true;this.volume=.28;this.battle=false;this.suspended=false;this.unlocked=false;this.disposed=false;this.previewTimer=null;this.previewing=false;this.pending=null;this.error='';
 }
 ensure(){if(!this.media){this.media=this.mediaFactory();this.media.loop=true;this.media.preload='auto';this.media.volume=this.volume;this.media.addEventListener?.('error',()=>{this.error='战斗音乐加载失败';});}return this.media;}
 get wanted(){return !this.disposed&&!this.suspended&&this.enabled&&this.volume>0&&(this.battle||this.previewing);}
 async configure({enabled=this.enabled,volume=this.volume*100,activate=false}={}){
  this.enabled=!!enabled;this.volume=Number.isFinite(Number(volume))?Math.max(0,Math.min(100,Number(volume)))/100:0;
  if(this.media)this.media.volume=this.volume;
  if(!this.enabled||!this.volume)this.cancelPreview();this.sync();
  return activate&&this.enabled&&this.volume>0?this.unlock():this.enabled;
 }
 unlock(){
  if(this.disposed||!this.enabled||!this.volume)return Promise.resolve(false);this.suspended=false;
  if(this.pending)return this.pending;
  const media=this.ensure();
  // Call play synchronously within the real gesture. A silent first play grants
  // this element playback permission even when the match begins asynchronously.
  if(!this.wanted)media.volume=0;
  let play;try{play=media.play();}catch(error){this.error=error.message;return Promise.resolve(false);}
  const pending=Promise.resolve(play).then(()=>{if(this.disposed){media.pause();return false;}this.unlocked=true;this.error='';media.volume=this.volume;if(!this.wanted)media.pause();return true;},error=>{this.unlocked=false;this.error=error?.message??'轻触启用音乐';media.pause();return false;}).finally(()=>{if(this.pending===pending)this.pending=null;});
  this.pending=pending;return pending;
 }
 sync(){if(!this.wanted){this.media?.pause();return;}if(!this.unlocked||this.pending||!this.media?.paused)return;void this.unlock();}
 setBattle(active){if(this.battle===!!active)return;this.battle=!!active;this.sync();}
 preview(){if(this.disposed||!this.enabled||!this.volume)return Promise.resolve(false);this.cancelPreview();this.previewing=true;this.previewTimer=this.setTimer(()=>{this.previewTimer=null;this.previewing=false;this.sync();},20000);return this.unlock();}
 cancelPreview(){if(this.previewTimer!==null)this.clearTimer(this.previewTimer);this.previewTimer=null;this.previewing=false;}
 suspendAudio(){this.suspended=true;this.cancelPreview();this.media?.pause();return Promise.resolve();}
 get info(){return {enabled:this.enabled,volume:Math.round(this.volume*100),playing:!!this.media&&!this.media.paused,state:this.disposed?'disposed':this.suspended?'suspended':this.unlocked?'ready':'locked',error:this.error};}
 dispose(){this.disposed=true;this.cancelPreview();this.media?.pause();if(this.media){this.media.removeAttribute?.('src');this.media.load?.();}this.media=null;}
}
