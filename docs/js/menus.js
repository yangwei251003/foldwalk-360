import {icon} from './icons.js';
import {listAlbums,openAlbum,enterAngle,coverLink} from './album.js';
import {formatTime,clamp,levelName,esc,thumbPath} from './geo.js';
const $=s=>document.querySelector(s);
const cover=()=>$('#backdrop');
const close='<button class="circle" data-a="close" aria-label="关闭">'+icon('close')+'</button>';
const equal=(a,b)=>a===b?' class="on"':'';
const check=x=>x?icon('check'):'';
const norm=x=>x.toLowerCase().replace(/\s+/g,'').replace(/号|栋|座|区/g,'');
const md=v=>String(v).padStart(2,'0');
const row=(id,text,yes=false,glyph='')=>'<button class="row'+(yes?' on':'')+'" data-a="'+id+'">'+(glyph?icon(glyph):'')+'<span>'+text+'</span>'+check(yes)+'</button>';
const together=t=>t?formatTime(t/100):'00:00';
const tabNames=['路线','地点','精选','收藏'];
export class Menus{
 constructor(ui){
  this.ui=ui;this.db=ui.db;this.filter='路线';this.expanded=0;
  this.favorites=new Set;this.store='tour-'+ui.db.tour.title+'-saved';
  try{this.favorites=new Set(JSON.parse(localStorage.getItem(this.store)||'[]'))}catch(e){}
  const input=$('#search input');
  input.addEventListener('input',()=>this.book(true));
  input.addEventListener('keydown',e=>{
   if(e.key==='Enter')$('#book [data-go],#book [data-a^="pick-"],#book [data-a^="album-"]')?.click();
  });
  $('#panel').addEventListener('input',e=>{
  });
  document.addEventListener('keydown',e=>{
   if(e.key!=='Tab'||!this.modal())return;
   const scope=[$('#panel'),$('#popover'),$('#library')].find(v=>!v.hidden&&!v.classList.contains('pinned'));
   if(!scope)return;
   const elements=[...scope.querySelectorAll('button:not([disabled]),input,a[href],select')];
   const a=elements[0],b=elements.at(-1);
   if(e.shiftKey&&(document.activeElement===a||!scope.contains(document.activeElement))){e.preventDefault();b.focus()}
   else if(!e.shiftKey&&(document.activeElement===b||!scope.contains(document.activeElement))){e.preventDefault();a.focus()}
  });
 }
 modal(){return !cover().hidden}
 close(all=false){
  const d=$('#library'),pin=d.classList.contains('pinned');
  const show=!$('#panel').hidden||!$('#popover').hidden;
  $('#panel').hidden=$('#popover').hidden=cover().hidden=true;
  if(!pin||all||!show){
   d.hidden=true;d.classList.remove('pinned');
   if(this.ui.mode==='map'&&pin){
    this.ui.map.show(true,0);this.ui.mapButton(true);
    $('#map-card').style.setProperty('--mx','0px');
   }
  }
  if(this.focused?.isConnected&&!all&&this.focused.closest('aside,section')?.hidden!==true)this.focused.focus({preventScroll:true});
  this.focused=null;
 }
 overlay(clear=false,all=false){
  this.focused=document.activeElement;
  $('#panel').hidden=$('#popover').hidden=true;
  if(all||!$('#library').classList.contains('pinned'))$('#library').hidden=true;
  cover().hidden=false;cover().classList.toggle('clear',clear);
 }
 panel(title,html){
  this.overlay();
  const m=$('#panel');m.innerHTML='<div class="drawer-top"><h2>'+esc(title)+'</h2>'+close+'</div>'+html;
  m.hidden=false;m.scrollTop=0;m.querySelector('button')?.focus({preventScroll:true});
 }
 popup(html,style='',near=null){
  this.overlay(true);const el=$('#popover');
  el.className='paper '+style;el.innerHTML=html;el.hidden=false;el.scrollTop=0;
  el.style.top='';el.style.bottom='';el.style.right='';
  if(near){
   const r=near.getBoundingClientRect();
   el.style.right=clamp(innerWidth-r.right,12,innerWidth-el.offsetWidth-12)+'px';
   if(r.top<innerHeight*.4){el.style.top=Math.max(8,Math.min(r.bottom+10,innerHeight-el.offsetHeight-10))+'px';el.style.bottom='auto'}
  }
  el.querySelector('button')?.focus({preventScroll:true});
 }
 drawer(what='list',pinned=false){
  const d=$('#library');
  if(!pinned)this.overlay();else {
   $('#panel').hidden=$('#popover').hidden=cover().hidden=true;
   this.ui.mapButton(false);this.ui.map.show(true,390);
   $('#map-card').style.setProperty('--mx','195px');
  }
  d.classList.toggle('pinned',pinned);d.hidden=false;
  this.filter=what==='find'?'地点':what==='catalogue'?'建筑':'路线';this.expanded=(this.ui.mode==='world'?this.ui.world?.clip:this.ui.player.clip)?.index||0;
  $('#search input').value='';
  $('#library h2').textContent=what==='find'?'查找地点':what==='catalogue'?'建筑相册':'游览路线';
  this.book(true);
  if(what==='find')$('#search input').focus({preventScroll:true});
  else if(!pinned)d.querySelector('.circle').focus({preventScroll:true});
 }
 book(reset=false){
  const db=this.db,three=this.ui.mode==='world'&&this.ui.world?.loaded,p=three?this.ui.world:this.ui.player,wrap=$('#book'),map=$('#library').classList.contains('pinned');
  const q=norm($('#search input').value),tab=q&&this.filter!=='建筑'?'地点':this.filter,scroll=wrap.scrollTop;
  const thumb=s=>'<img src="'+thumbPath(s)+'" loading="lazy" alt="">';
  const classes=s=>' class="item'+(p.station.id===s.id?' now':'')+'" ';
  const attr=s=>map?'data-a="pick-'+s.id+'"':'data-go="'+s.id+'"'+(three?' data-in="world"':'');
  const selected=s=>'<button '+classes(s)+attr(s)+'>'+thumb(s)+'<span><b>'+esc(s.name)+'</b><small>'+md(db.byKey.get(s.k).index+1)+' · '+together(s.f)+' '+esc(levelName(s.floor))+'</small></span>'+icon(map?'target':'go')+'</button>';
  const tabs=db.albums?['路线','地点','建筑','精选','收藏']:tabNames;
  $('#filters').innerHTML=tabs.map(t=>'<button data-a="filter-'+t+'"'+equal(tab,t)+'>'+t+'</button>').join('');
  let body='';
  if(tab==='建筑'){
   body=listAlbums(db,q)||'<p class="empty">没有匹配的建筑<br>试试景点或作品名称</p>';
  }else if(tab==='路线'){
   const start=db.stations[0];
   body='<button class="jump" data-go="'+start.id+'"'+(three?' data-in="world"':'')+'>'+icon('flag')+'<span><b>从起点出发</b><small>'+esc(start.name)+' · '+formatTime(db.tour.frames/100)+' · 约 '+(db.tour.meters/1000).toFixed(2)+' km</small></span>'+icon('go')+'</button>';
   for(const c of db.clips){
    const open=c.index===this.expanded;
    body+='<button class="item'+(p.clip===c?' now':'')+'" data-a="fold-'+c.index+'" aria-expanded="'+open+'"><span class="tiny" style="flex:none">'+md(c.index+1)+'</span><span><b>'+esc(c.title)+'</b><small>'+esc(c.line)+'</small><small class="code">'+c.time+'　'+together(c.frames)+'</small></span>'+icon(open?'up':'down')+'</button>';
    if(open){
     body+='<div class="subroute-list"><button class="row" data-a="begin-'+c.id+'">'+icon('play')+'本段起点</button>';
     for(const s of c.seq)body+='<button class="subroute'+(p.station===s?' now':'')+'" '+attr(s)+'>'+esc(s.name)+'<span class="code">'+together(s.f)+'</span></button>';
     body+='</div>';
    }
   }
  }else{
   const matches=s=>norm([s.name,s.tags,s.note,s.k,levelName(s.floor),db.byKey.get(s.k).title].join(' ')).includes(q);
   const list=tab==='收藏'?db.stations.filter(x=>this.favorites.has(x.id)):tab==='精选'?(db.tour.picks||[]).map(id=>db.bySlug.get(id)).filter(Boolean):db.stations.filter(matches);
   let prev=null;
   for(const s of list){
    const c=db.byKey.get(s.k);
    if(prev!==c){body+='<h3><b>'+md(c.index+1)+'</b>'+esc(c.title)+'</h3>';prev=c}
    body+=selected(s);
   }
   if(q)body+=listAlbums(db,q,true);
   if(!body)body='<p class="empty">'+(tab==='收藏'?'还没有收藏。打开地点详情，<br>点击「收藏地点」保存在这台设备上。':'没有找到这个地点<br>试试作品名、景点或场馆名称')+'</p>';
  }
  wrap.innerHTML=body;wrap.scrollTop=reset?0:scroll;
 }
 info(st=this.ui.player.station){
  const c=this.db.byKey.get(st.k),fav=this.favorites.has(st.id);
  let group=(this.db.tour.groups||[]).find(g=>g.includes(st.id))||[];
  const same=group.filter(id=>id!==st.id).map(id=>this.db.bySlug.get(id)).filter(Boolean);
  this.detail=st;
  const geo='<dt>位置估计</dt><dd>东 '+st.en[0].toFixed(0)+' m　北 '+st.en[1].toFixed(0)+' m</dd>';
  const html='<img class="hero" src="'+thumbPath(st)+'" alt=""><p>'+esc(st.note)+'</p><dl class="kv"><dt>路线</dt><dd>'+md(c.index+1)+'　'+esc(c.title)+'</dd><dt>段内时间</dt><dd class="code">'+together(st.f)+'　/　'+together(c.frames)+'</dd>'+(st.floor?'<dt>所在层</dt><dd>'+esc(levelName(st.floor))+'</dd>':'')+(this.db.tour.static?'':geo+'<dt>曝光序号</dt><dd class="code">'+c.id+'　#'+st.f+'</dd>')+'</dl>';
  const related=same.length?'<h3>附近视角</h3>'+same.map(s=>'<button class="row" data-go="'+s.id+'">'+icon('layers')+'<span>'+esc(s.name)+'　'+esc(levelName(s.floor))+'</span>'+icon('go')+'</button>').join(''):'';
  this.panel(st.name,html+coverLink(this.db,st.id)+related+'<div class="actions"><button data-a="fav">'+icon('bookmark')+(fav?'取消收藏':'收藏地点')+'</button><button data-go="'+st.id+'" data-in="'+(this.ui.mode==='world'?'view':'world')+'" class="primary">'+icon(this.ui.mode==='world'?'pano':'cube')+(this.ui.mode==='world'?'打开全景':'三维查看')+'</button></div>');
 }
 how(){
  const db=this.db,p=db.tour,repeat=p.static;
  this.panel('游览说明','<p>'+esc(p.school)+' · '+esc(p.campus)+'</p><p>'+db.clips.length+' 段路线，共 '+db.stations.length+' 个命名地点，全程约 '+(p.meters/1000).toFixed(2)+' 公里。</p>'+
   '<h3>全景漫游</h3><p>拖动环顾，滚轮或双指缩放。点白色箭头或按 ↑，沿路线走到下一张全景后停下。按 ↓ 返回上一张。更多选项可关闭「逐步播放全景」，直接切换。播放键连续前进，左右键转身。点击地点标题可收藏。</p>'+
   (db.albums?'<h3>建筑相册</h3><p>在「查找地点」中选择「建筑」，也可以点击地图卡片上的「看相册」。从任一全景角度进入全景，用标题下的箭头在同一组照片间切换。</p>':'')+
   '<h3>园区地图</h3><p>地图上方朝北。点击路线、地点或建筑，选择全景或三维。放大后可点选更密的机位。橙色线标出当前段，蓝绿色线为其他路段。</p>'+
   '<h3>三维园区</h3><p>鸟瞰时拖动旋转，按住 Shift 拖动平移。切换到第一或第三人称后，使用 WASD 或触屏摇杆行走。点击「跟随路线」可沿预设路线参观。</p>'+
   '<p class="muted">快捷键　K 搜索　M 地图　V 三维　R 恢复视角　F 全屏</p>'+
   '<p class="muted">'+esc(p.description)+'</p>'+ 
   '<p class="muted">'+esc(db.plan.attribute)+' · Three.js · Noto Serif SC · IBM Plex Mono</p>'+
   '<div class="actions"><button class="primary" data-go="'+db.stations[0].id+'">'+icon('flag')+'从起点出发</button></div>');
 }
 more(anchor){
  const p=this.ui.player,ready=this.db.ready;
  this.popup(row('info','当前地点',false,'about')+row('fromstart','从起点出发',false,'flag')+row('walkStep','逐步播放全景',p.walkStep,'play')+row('nextAuto','自动衔接下一段',p.autoNext,'route')+row('lock','锁定观看方向',p.lockNorth,'target')+row('how','游览说明',false,'help')+
   (this.db.albums?row('catalogue','建筑相册',false,'layers'):''),
   '',anchor);
 }
 quality(anchor){
  const p=this.ui.player,q=p.clip.quality;
  const c={auto:'自动选择',desktop:'全景影片<small>1536 × 768 · 25 fps</small>'};
  this.popup('<h3>播放画质</h3>'+Object.entries(c).map(([k,v])=>(k==='auto'||q[k])?row('q-'+k,v,p.mode===k):'').join('')+
   '<p class="notes">影片为计算机生成的无声漫游，静止站点使用独立的高清全景图。</p>','',anchor);
 }
 action(a,node){
  const ui=this.ui,p=ui.player;
  if(a.startsWith('album-'))return openAlbum(ui,a.slice(6));
  if(a.startsWith('angle-'))return enterAngle(ui,a.slice(6));
  if(a.startsWith('angle3d-'))return enterAngle(ui,a.slice(8),true);
  if(a==='catalogue')return this.drawer('catalogue',ui.mode==='map'&&!ui.mobile());
  if(a==='info'&&ui.mode==='view'&&ui.angle)return openAlbum(ui,ui.angle.card.id);
  if(a.startsWith('fold-')){
   const id=+a.slice(5);this.expanded=id===this.expanded?-1:id;
   this.book();$('#book [data-a="fold-'+id+'"]')?.scrollIntoView({block:'nearest'});return;
  }
  if(a.startsWith('filter-')){this.filter=a.slice(7);$('#search input').value='';$('#library h2').textContent=({'建筑':'建筑相册','路线':'游览路线','精选':'沿途精选','收藏':'我的收藏'})[this.filter]||'查找地点';this.book(true);return}
  if(a.startsWith('pick-')){ui.selectMap({slug:a.slice(5)},true);return}
  if(a.startsWith('begin-')){
   const c=this.db.byKey.get(a.slice(6));this.close(true);
   if(ui.mode==='world'){ui.world.position(c,0,c.at(0)[4],'first');return}
   ui.setMode('view',null,true).then(()=>p.goTo(c.id,0));return;
  }
  if(a.startsWith('q-')){p.switchQuality(a.slice(2));this.close();return}
  if(a.startsWith('speed-')){p.rate(Number(a.slice(6)));this.close();return}
  if(a.startsWith('layer-')){ui.world.toggleLayer(a.slice(6));this.close();return}
  switch(a){
   case 'speed':return this.popup([.5,.75,1,1.25,1.5,2].map(x=>row('speed-'+x,x+'×',x===p.speed)).join(''),'speeds',node);
   case 'quality':return this.quality(node);
   case 'more':return this.more(node);
   case 'how':return this.how();
   case 'info':return this.info(ui.mode==='world'&&ui.world?.loaded?ui.world.station:p.station);
   case 'fromstart':return ui.choose(this.db.stations[0].id);
   case 'fav':{
    const id=this.detail.id;
    if(this.favorites.has(id))this.favorites.delete(id);else this.favorites.add(id);
    try{localStorage.setItem(this.store,JSON.stringify([...this.favorites]))}catch(e){ui.say('浏览器禁止持久保存，这次浏览仍可查看收藏')}
    return this.info(this.detail);
   }
   case 'lock':p.lockNorth=!p.lockNorth;this.close();ui.say(p.lockNorth?'播放时保持当前朝向':'播放时跟随路径方向');return;
   case 'nextAuto':p.autoNext=!p.autoNext;this.close();ui.say(p.autoNext?'将按时间接续下一段':'本段结束后停留');return;
   case 'walkStep':p.walkStep=!p.walkStep;this.close();ui.say(p.walkStep?'沿游览路线走到下一张全景':'直接切换到相邻全景');return;
   case 'modelLayers':return this.popup(ui.world.menu(row),'',node);
  }
 }
}
