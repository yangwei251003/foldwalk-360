import {esc,GET,formatTime} from './geo.js';
import {icon} from './icons.js';
const thumb=v=>'media/thumbs/angle-'+v.id+'.jpg';
const normalize=t=>t.toLowerCase().replace(/\s+/g,'').replace(/号|栋|座|区/g,'');
export async function albums(tour){
 if(tour.static&&!tour.album)return null;
 const data=await GET('data/album.json').catch(()=>null);
 if(!data?.groups?.length)return null;
 const groups=new Map,angles=new Map,byStation=new Map;
 for(const card of data.groups){
  groups.set(card.id,card);
  for(const id of card.links){
   if(!byStation.has(id))byStation.set(id,[]);
   byStation.get(id).push(card);
  }
  for(const v of card.views)angles.set(v.id,{card,v});
 }
 return {...data,groups,angles,byStation};
}
export function byStation(db,id){return db.albums?.byStation.get(id)||[]}
export function coverLink(db,id){
 return byStation(db,id).map(g=>'<button class="row album-related" data-a="album-'+g.id+'">'+icon('layers')+'<span>'+esc(g.name)+' · '+g.views.length+' 个角度</span>'+icon('go')+'</button>').join('');
}
function placeText(c,db){
 const p=c.parts.map(id=>db.plan.buildings.find(t=>t.id===id)).filter(Boolean);
 if(p.length>1)return '模型最高约 '+Math.round(Math.max(...p.map(b=>b.height)))+' m';
 if(!p[0])return '';
 return '模型约 '+Math.round(p[0].height)+' m';
}
export function listAlbums(db,query='',simple=false){
 const a=db.albums;
 if(!a)return '';
 let body='';
 for(const area of a.areas){
  const results=[];
  for(const c of a.groups.values()){
   const terms=[c.name,...c.views.map(v=>v.label),...c.links.map(k=>db.bySlug.get(k)?.tags)].join(' ');
   if(area!==c.area||query&&!normalize(terms).includes(query))continue;
   results.push('<button class="album-pick" data-a="album-'+c.id+'"><img loading="lazy" alt="" src="'+thumb(c.views[0])+'"><span><b>'+esc(c.name)+'</b><small>'+c.views.length+' 个全景角度</small></span></button>');
  }
  if(!results.length)continue;
  if(!simple)body+='<h3>'+esc(area)+'</h3>';
  body+='<div class="album-list">'+results.join('')+'</div>';
 }
 if(!body)return '';
 return (simple?'<h3>相关建筑与场地</h3>':'<div class="album-intro">'+a.groups.size+' 处建筑与场地 · '+a.count+' 个全景角度</div>')+body;
}
export function openAlbum(ui,id){
 const db=ui.db,c=db.albums?.groups.get(id);
 if(!c)return;
 const metric=placeText(c,db);
 const count=c.views.length;
 const group=c.views.map((v,i)=>{
  const clip=db.byKey.get(v.k);
  const time=(clip.index+1)+' 段 · '+formatTime(v.f/100)+'.'+String(v.f%100).padStart(2,'0');
  return '<button class="angle-card" data-a="angle-'+v.id+'" aria-label="环顾'+esc(v.label)+'"><div><img src="'+thumb(v)+'" alt=""><span>'+icon('pano')+'</span></div><b>'+esc(v.label)+'</b><small>第 '+time+'</small></button>';
 }).join('');
 const info='<div class="album-about"><span>'+count+' 个全景视角</span>'+(metric?'<span title="依据多视角画面和楼层数估算">'+metric+'</span>':'')+'</div>';
 const sub='<p class="album-hint">选一张图进入全景，拖动环顾。按播放键，从这处机位继续走。</p>';
 const here=c.views.find(s=>s.id===ui.angle?.v.id)||c.views[0];
 const tools='<div class="actions"><button data-a="catalogue">'+icon('layers')+'全部建筑</button><button class="primary" data-a="angle3d-'+here.id+'">'+icon('cube')+'三维查看</button></div>';
 ui.menus.panel(c.name,info+'<div class="album-list angle-list">'+group+'</div>'+sub+tools);
}
export async function enterAngle(ui,id,world=false){
 const pair=ui.db.albums?.angles.get(id);if(!pair)return;
 ui.menus.close(true);
 const {card,v}=pair;
 if(ui.mode!=='view')await ui.setMode('view',null,true);
 ui.angle=pair;
 const entered=await ui.player.still(v.k,v.f,{az:v.az,el:v.el,reset:true});
 if(!entered||pair!==ui.angle)return;
 if(world){
  await ui.setMode('world','first',true);
  const w=ui.world;
  if(w?.loaded&&w.mode==='first'){w.az=v.az;w.el=Math.min(67,Math.max(-48,v.el));w.report(true);w.request()}
 }else ui.sync(true);
}
export function angleHeading(ui,c,st){
 const controls=document.querySelector('#angle-nav');
 const p=ui.player,{card,v}=ui.angle||{};
 if(!card||v.k!==c.id||v.f!==p.frame||p.playing||ui.mode!=='view'){
  if(p.playing||v&&(v.k!==p.clip.id||v.f!==p.frame))ui.angle=null;
  if(controls)controls.hidden=true;
  return null;
 }
 if(controls){
  const n=card.views.length,i=card.views.findIndex(q=>q.id===v.id);
  const other=inc=>card.views[(i+inc+n)%n].id;
  if(controls.dataset.current!==v.id){
   controls.dataset.current=v.id;
   controls.innerHTML='<button data-a="angle-'+other(-1)+'" aria-label="上一角度">'+icon('prev')+'</button><button data-a="album-'+card.id+'">相册　'+(i+1)+' / '+n+'</button><button data-a="angle-'+other(1)+'" aria-label="下一角度">'+icon('next')+'</button>';
  }
  controls.hidden=false;
 }
 const name=card.name;
 return {name,note:v.label,floor:st.floor};
}
