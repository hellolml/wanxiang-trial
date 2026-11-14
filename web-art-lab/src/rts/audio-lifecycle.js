/** Page suspension stops queued previews without changing saved mute choices.
 * Foreground playback resumes at the next user gesture, preserving autoplay
 * rules and avoiding an unsolicited completion sound on return. */
export function installAudioVisibility(document,players){
 let disposed=false;
 const suspend=()=>{
  if(disposed||!document.hidden)return;
  // Each player's suspend cancels pending timers synchronously before awaiting
  // AudioContext.suspend. One failed device must not prevent the other stopping.
  return Promise.allSettled(players.map(player=>{try{return player.suspendAudio();}catch(error){return Promise.reject(error);}}));
 };
 document.addEventListener('visibilitychange',suspend);
 return()=>{disposed=true;document.removeEventListener('visibilitychange',suspend);};
}
