// Two silent light signatures, N (-.) and S (...). Simulation time makes
// the beacon hold its phase on pause, resume and replay.
export function reefLight(seconds,north){
 const tick=Math.floor(seconds*4)%20;
 return north?tick<3||tick===4:tick===0||tick===2||tick===4;
}
