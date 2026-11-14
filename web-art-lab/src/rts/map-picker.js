import {MAP_DEFINITIONS,DEFAULT_MAP_ID,createMapWorld,getMapDefinition,TERRAIN} from './maps.js';
import {terrainRectangles,worldDimensions} from './terrain-grid.js';
const escape=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const decimal=n=>Math.round(n*100)/100;
const summaries=new Map();
const supportedCount=value=>Math.max(2,Math.min(32,Math.round(Number(value)||2)));
const presentation=definition=>({type:definition.type??definition.subtitle?.split(' · ')[0]??'军团战场',recommendedPlayers:definition.recommendedPlayers??(definition.id==='azure-islands'?[4,16]:[2,8])});

export function mapPreviewSVG(world,{label='真实战区地形预览',showResources=true}={}){
 const {width,depth}=worldDimensions(world),p=world.palette??{},colors={[TERRAIN.LAND]:p.ground??'#396852',[TERRAIN.WATER]:p.water??'#164c66',[TERRAIN.ROCK]:p.rock??'#6d7271',[TERRAIN.BRIDGE]:p.road??'#ab8e5e',[TERRAIN.LAVA]:p.lava??'#c8562b'},parts=[];
 parts.push(`<svg viewBox="${world.minX-5} ${world.minZ-5} ${width+10} ${depth+10}" role="img" aria-label="${escape(label)}" xmlns="http://www.w3.org/2000/svg"><rect x="${world.minX-5}" y="${world.minZ-5}" width="${width+10}" height="${depth+10}" fill="#102a33"/>`);
 for(const rect of terrainRectangles(world))parts.push(`<rect data-terrain="${rect.value}" x="${rect.minX}" y="${rect.minZ}" width="${rect.maxX-rect.minX}" height="${rect.maxZ-rect.minZ}" fill="${colors[rect.value]??colors[TERRAIN.LAND]}"/>`);
 for(const road of world.roads??[]){if(!Number.isFinite(road.x1))continue;parts.push(`<path d="M${road.x1} ${road.z1}L${road.x2} ${road.z2}" fill="none" stroke="${p.road??'#978765'}" stroke-width="${road.width??2}" opacity=".5"/>`);}
 const radius=Math.max(2,Math.min(width,depth)*.013);
 if(showResources)for(const point of world.oil??[])parts.push(`<path data-oil="${point.id}" d="M${point.x} ${point.z-radius*.65}l${radius*.65} ${radius*.65}l${-radius*.65} ${radius*.65}l${-radius*.65} ${-radius*.65}z" fill="#e6bc63" stroke="#182c2e" stroke-width="${radius*.17}"/>`);
 for(const [i,point]of (world.spawnLocations??[]).entries()){parts.push(`<circle data-spawn="${i}" cx="${decimal(point.x)}" cy="${decimal(point.z)}" r="${radius*1.45}" fill="${i===0?'#132e37':'#542f2b'}" stroke="${i===0?'#9bf4d8':'#edb17c'}" stroke-width="${radius*.37}"/><circle cx="${decimal(point.x)}" cy="${decimal(point.z)}" r="${radius*.5}" fill="${i===0?'#9bf4d8':'#edb17c'}"/>`);}
 parts.push(`<rect x="${world.minX}" y="${world.minZ}" width="${width}" height="${depth}" fill="none" stroke="#c6b175" stroke-width="${Math.max(.6,width/500)}" opacity=".7"/></svg>`);return parts.join('');
}

export function mapSummary(mapId,playerCount=2){
 const count=supportedCount(playerCount),key=`${mapId}:${count}`;if(summaries.has(key)){const cached=summaries.get(key);summaries.delete(key);summaries.set(key,cached);return cached;}
 const definition=getMapDefinition(mapId),world=createMapWorld(mapId,count),size=worldDimensions(world),info=presentation(definition);
 const summary={definition,world,size,...info,caption:`${size.width} × ${size.depth} 米`,recommendation:`建议 ${info.recommendedPlayers.join('—')} 方`,preview:mapPreviewSVG(world,{label:`${definition.name}：${count} 方真实地形、出生点与资源分布`})};
 summaries.set(key,summary);if(summaries.size>28)summaries.delete(summaries.keys().next().value);return summary;
}

export function createMapPicker({container,detail,initialMapId=DEFAULT_MAP_ID,playerCount=2,onChange=()=>{}}){
 let selected=initialMapId,count=supportedCount(playerCount);
 function showDetail(){const {definition,world,caption,recommendation,type}=mapSummary(selected,count);detail.innerHTML=`<span class="map-detail-kicker">${escape(definition.subtitle??type)}</span><h3>${escape(definition.name)}</h3><div class="map-detail-size">${escape(caption)} · ${count} 方部署</div><p class="map-detail-players">${escape(type)} · ${escape(recommendation)} · 支持 2—32 方</p><p>${escape(definition.description??'建立基地、争夺资源，利用地形指挥陆海空协同作战。')}</p>${definition.features?.length?`<p class="map-detail-features">${definition.features.map(escape).join(' · ')}</p>`:''}${definition.geographyNotice?`<small class="map-geography-notice">${escape(definition.geographyNotice)}</small>`:''}`;return world;}
 function select(id,focus=false){selected=id;for(const button of container.querySelectorAll('[data-map-id]')){const active=button.dataset.mapId===id;button.setAttribute('aria-checked',String(active));button.tabIndex=active?0:-1;if(active&&focus)button.focus();}showDetail();onChange(id);}
 function render(){container.innerHTML=MAP_DEFINITIONS.map(definition=>{const {caption,preview,recommendation}=mapSummary(definition.id,count);return `<button type="button" class="deployment-map-card" data-map-id="${escape(definition.id)}" role="radio" aria-checked="${selected===definition.id}" tabindex="${selected===definition.id?0:-1}">${preview}<span class="map-card-copy"><b>${escape(definition.name)}</b><small><span>${escape(definition.subtitle??definition.type??'大地图')}</span><span>${escape(caption)}</span><span>${escape(recommendation)}</span></small></span></button>`;}).join('');
  for(const button of container.querySelectorAll('[data-map-id]')){button.onclick=()=>select(button.dataset.mapId);button.onkeydown=event=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key))return;event.preventDefault();const i=MAP_DEFINITIONS.findIndex(d=>d.id===selected),step=event.key==='ArrowLeft'?-1:event.key==='ArrowUp'?-3:event.key==='ArrowDown'?3:1,index=event.key==='Home'?0:event.key==='End'?MAP_DEFINITIONS.length-1:(i+step+MAP_DEFINITIONS.length)%MAP_DEFINITIONS.length;select(MAP_DEFINITIONS[index].id,true);};}showDetail();
 }
 render();return{get value(){return selected;},setPlayerCount(value){count=supportedCount(value);render();},select};
}
