import * as T from '../vendor/three.module.min.js';
import {RAD,angle,clamp,formatTime,bearing,dist,inputSurface,levelName,shotPath} from './geo.js';
import {icon} from './icons.js';
import {Grounds} from './geometry.js';
import {Navigation,RouteIndex} from './movement.js';
import {Gaussians} from './gaussians.js';
import {Trails,along} from './routes3d.js';
import {Walker} from './walker.js';
import {NearField} from './nearfield.js';
import {RouteColor} from './route-color.js';
import {Destination} from './destination.js';
const $=s=>document.querySelector(s);
const hint=t=>{$('#world-hint').textContent=t};
const walking=new Set(['w','a','s','d','arrowup','arrowleft','arrowdown','arrowright','shift','q','e']);
const qualityName={mesh:'彩色场景',white:'建筑白模',blend:'高斯融合',points:'高斯点云',photo:'近景视差',detail:'近景高斯'};
const button=(id,yes)=>{
 const b=$('[data-eye="'+id+'"]');
 b.classList.toggle('active',yes);b.setAttribute('aria-pressed',String(yes));
};
export class World{
 constructor(ui){
  this.ui=ui;this.db=ui.db;this.canvas=$('#scene');
  this.mobile=matchMedia('(pointer:coarse)').matches||navigator.deviceMemory<=4;
  this.held=new Set;this.stick=[0,0];
  this.scene=new T.Scene;this.scene.background=new T.Color(0x1e2e32);
  this.camera=new T.PerspectiveCamera(60,1,.085,3000);
  this.live=false;this.loaded=false;this.mode='bird';this.paint='mesh';this.quality=1;
  this.firstChoice=this.db.tour.static?'mesh':this.mobile?'photo':'detail';
  this.dusk=false;this.trees=true;this.trail=true;this.tags=true;this.cut='';
  this.pixels=1;this.range=720;this.aim=[0,0,0];this.fov=65;this.back=4.15;
  this.lag=0;this.idleFrames=0;this.followSpeed=1.7;this.guide=false;this.az=23;this.el=-44;
  this.nearCache=null;this.stats={};
  this.index=new RouteIndex(this.db.clips);this.syncDOM();
 }
 async load(){
  const renderer=this.renderer=new T.WebGLRenderer({canvas:this.canvas,antialias:!this.mobile,powerPreference:'high-performance',alpha:false});
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.info.autoReset=true;
  this.grounds=new Grounds(this.scene,this.mobile);
  this.scene.add(new T.HemisphereLight(0xf4fbff,0xf5dec4,1.94));
  const sun=new T.DirectionalLight(0xfff3df,1.82);
  sun.position.set(-8,10,6);this.scene.add(sun);
  const [nav]=await Promise.all([Navigation.fetch(),this.grounds.load()]);
  this.nav=nav;
  this.walker=new Walker(this.scene);
  this.trails=new Trails(this.scene,this.db,this.nav);
  this.gs=new Gaussians(this.scene,this.mobile,()=>this.request(),text=>this.ui.say(text));
  this.detail=new NearField(this);
  this.sequence=new RouteColor(this);
  this.trip=new Destination(this);
  this.roof=this.db.stations.find(st=>this.db.byKey.get(st.k)?.level);
  this.events();this.loaded=true;
 }
 active(v){
  this.live=v;
  if(!v){
   this.sequence?.dispose();
   this.trip?.clear();this.stop();this.gs?.pause();this.held.clear();this.resetJoystick();this.target=null;
   if(this.frameID)cancelAnimationFrame(this.frameID);this.frameID=0;
  }else{this.lastTime=0;this.request()}
 }
 request(){
  if(!this.live||!this.loaded||this.frameID||document.hidden)return;
  this.frameID=requestAnimationFrame(t=>{this.frameID=0;this.draw(t)});
 }
 resize(){
  const w=this.canvas.clientWidth||innerWidth,h=this.canvas.clientHeight||innerHeight;
  const max=this.quality===2?(this.mobile?1650000:3950000):this.mobile?830000:2040000;
  const ratio=Math.min(Math.max(devicePixelRatio,this.mobile&&this.mode==='bird'?1.65:1),this.quality===2?2.5:1.72,Math.sqrt(max/(w*h)))*this.pixels;
  const x=Math.max(1,Math.round(w*ratio)),y=Math.max(1,Math.round(h*ratio));
  if(this.canvas.width!==x||this.canvas.height!==y)this.renderer.setSize(x,y,false);
  this.camera.aspect=w/h;
 }
 position(clip,f,az,eye='bird'){
  this.sequence?.dispose();
  this.trip?.clear();this.stop();this.target=null;this.nearCache=null;
  this.capture=null;
  const raw=clip.at(f),p=this.nav.locate(raw);
  if(!p)throw Error('该机位缺少行走面');
  this.p=p;this.clip=clip;this.f=f;this.station=clip.near(f);this.z=p.z;
  this.anchor=[clip,f,az];this.tight=0;this.lastStation=null;
  this.nearCache={k:clip.id,f,distance:0};
  this.az=az??this.station.az;this.el=this.station.f===f?clamp(this.station.el||0,-35,32):0;
  if(!this.lightOverride)this.dusk=!!clip.level;
  this.view(eye,true);
  this.walker.reset(p,this.az);
  this.report(true);this.request();
 }
 matchExposure(clip,f,hfov){
  if(this.mode!=='first'||!this.p||this.clip.id!==clip.id)return;
  const a=clip.at(f),width=this.canvas.clientWidth||innerWidth,height=this.canvas.clientHeight||innerHeight;
  if(Math.hypot(a[0]-this.p.x,a[1]-this.p.y)>.51||Math.abs(a[2]-this.p.z)>.56)return;
  const H=hfov>=26&&hfov<=116?hfov:90;
  this.fov=clamp(2*Math.atan(Math.tan(H*RAD*.5)*height/width)/RAD,21,95);
  this.capture={x:this.p.x,y:this.p.y,z:this.p.z,h:a[3],k:clip.id,f};
  this.trail=false;this.quality=this.mobile?1:2;
  this.syncDOM();this.request();
 }
 view(eye,restart=false){
  if(!this.p)return;
  if(!['bird','first','third'].includes(eye))eye='bird';
  const old=this.mode;this.mode=eye;
  if(eye==='first'&&old!=='first'&&this.paint==='mesh'){
   this.paint=this.firstChoice;this.support=false;this.isolate=false;
  }
  if(eye!=='first'){this.capture=null;this.sequence?.dispose()}
  if(eye!=='first'&&['photo','detail'].includes(this.paint))this.paint='mesh';
  this.target=null;this.held.clear();this.resetJoystick();this.cut='';this.fitted=false;
  if(eye==='bird'){
   if(old!=='bird'&&!restart)this.resumeHeading=this.az;
   if(restart)this.resumeHeading=this.anchor?.[2];
   this.aim=[this.p.x,this.p.y,this.p.z+2];
   this.fov=53;
   if(restart||old==='bird')this.overview();
   else{this.az=angle(this.az-26);this.range=this.ui.mobile()?54:39;this.el=-39}
  }else{
   if(old==='bird'&&!restart){
    this.az=this.resumeHeading??along(this.clip,this.f)??this.az;
    this.el=this.station?.f===this.f?this.station.el||0:0;
   }
   if(eye==='third'){this.el=-11;this.back=4.15}
   else this.el=clamp(this.el,-67,67);
   this.fov=this.ui.mobile()?70:62;
   this.z=this.p.z;this.walker.reset(this.p,this.az);this.holdUntil=0;
  }
  if(this.trip?.path)this.trip.reframe();
  this.syncDOM();this.report(true);this.request();
 }
 overview(){
  const plan=this.db.plan,[x,y,w,h]=plan.extent;
  const aspect=innerWidth/innerHeight,portrait=aspect<.9;
  const ax=Math.tan(this.fov*RAD*.5)*aspect*(portrait?.905:.93);
  const ay=Math.tan(this.fov*RAD*.5)*(innerHeight<535?.65:portrait?.594:.69);
  const mid=[(x+w)*.5,(y+h)*.5,9];
  const vertices=[];
  for(const b of plan.buildings)for(const [u,v]of b.r)for(const z of [b.base,b.base+b.height])vertices.push([u-mid[0],v-mid[1],z-mid[2]]);
  for(const st of this.db.stations)vertices.push(st.en.map((a,i)=>a-mid[i]));
  // Intersect all translation intervals in camera space, allowing for perspective.
  const pitch=portrait?-54:innerHeight<535?-39:-46;
  const c=Math.cos(pitch*RAD),s=Math.sin(pitch*RAD);
  let best=Infinity;
  for(const az of portrait?[-50,-55,-45,-60,-40,-65,-35]:[34]){
   const u=Math.cos(az*RAD),v=Math.sin(az*RAD);
   let r=-Infinity,l=Infinity,t=-Infinity,b=Infinity;
   for(const [X,Y,Z]of vertices){
    const px=u*X-v*Y,f=v*X+u*Y,py=c*Z-s*f,d=c*f+s*Z;
    r=Math.max(r,px-ax*d);l=Math.min(l,px+ax*d);
    t=Math.max(t,py-ay*d);b=Math.min(b,py+ay*d);
   }
   const range=Math.max((r-l)/(2*ax),(t-b)/(2*ay),30);
   if(range<best){
    const right=(r+l)*.5,up=(t+b)*.5;
    best=range;this.az=az;this.el=pitch;this.range=range;
    this.aim=[mid[0]+u*right-v*s*up,mid[1]-v*right-u*s*up,mid[2]+c*up];
   }
  }
  this.fitted=true;this.fitRange=this.range;
 }
 syncDOM(){
  if(!this.live&&this.loaded)return;
  document.body.dataset.eye=this.mode;document.body.dataset.surface=this.paint;
  for(const name of ['first','third','bird'])button(name,name===this.mode);
  const label=$('#layer-label');
  label.textContent=(this.ui.mobile()?'':'图层 · ')+qualityName[this.paint]+' ▾';
  const buttonFollow=$('#drive [data-a=follow]');
  const follow=this.guide||!!this.trip?.moving;
  const key=follow?'pause':'play';
  const labelText=this.trip?.path?(this.trip.moving?'暂停':this.trip.s>0?'继续':'出发'):(this.guide?'暂停跟随':'跟随路线');
  buttonFollow.innerHTML=icon(key)+'<span>'+labelText+'</span>';
  buttonFollow.setAttribute('aria-pressed',String(follow));
  hint(this.mode==='bird'?'拖动旋转  ·  Shift 平移  ·  点建筑进入':this.guide?'沿游览路线前进  ·  拖动环顾':'WASD 行走  ·  Shift 加速  ·  拖动环顾');
 }
 zoom(f){
  if(this.mode==='bird'){this.fitted=false;this.range=clamp(this.range/f,11,Math.max(148,this.fitRange*1.1||0))}
  else if(this.mode==='third')this.back=clamp(this.back/f,1.5,8.5);
  else this.fov=clamp(this.fov/f,29,92);
  this.request();
 }
 north(){this.fitted=false;this.az=0;this.holdUntil=performance.now()+7000;this.request()}
 recenter(){
  if(this.trip?.path){this.trip.reframe();this.request();return}
  if(this.mode==='bird'){this.overview();this.cut='';this.request();return}
  this.position(...this.anchor,this.mode);
 }
 nearest(){
  if(!this.p)return;
  return this.nearCache||this.index.nearest(this.p,{k:this.clip.id,f:this.f});
 }
 stop(){
  this.sequence?.freeze();
  this.trip?.pause();
  if(this.guide){this.guide=false;this.syncDOM();this.request()}
 }
 follow(){
  if(!this.live||!this.p)return;
  if(this.trip?.path){this.trip.toggle();return}
  if(this.guide){this.stop();return}
  const n=this.nearest();
  const clip=this.db.byKey.get(n.k);
  this.clip=clip;this.f=n.f;this.guide=true;this.target=null;
  this.holdUntil=0;
  const p=this.nav.locate(clip.at(this.f));
  if(p){this.p=p;this.z=p.z;this.walker.reset(p,this.az)}
  if(this.mode==='bird'){
   this.fitted=false;this.resumeHeading=null;
   this.range=this.ui.mobile()?46:32;
   this.aim=[p.x,p.y,p.z+1.75];this.el=-41;
  }
  this.az=along(this.clip,this.f)??this.az;
  if(this.mode==='first')this.el=clip.level?-14:0;
  this.capture=null;
  this.sequence?.start();
  this.syncDOM();this.request();
 }
 advanceRoute(dt,now){
  let clip=this.clip;
  this.f=this.sequence?this.sequence.step(dt,now):this.f+dt*100*this.followSpeed;
  if(this.f>=clip.frames){
   const next=this.db.clips[clip.index+1];
   if(!next){
    this.f=clip.frames-1;this.stop();this.ui.say('已到达终点');return;
   }
   this.clip=clip=next;this.f=0;
   const q=this.nav.locate(clip.at(0));
   if(!q){this.stop();return}
   this.p=q;this.z=q.z;this.az=along(clip,0)??clip.at(0)[4];
   this.walker.reset(q,this.az);
   if(!this.lightOverride)this.dusk=!!clip.level;
   if(this.mode!=='bird')this.el=clip.level?-12:this.mode==='third'?-11:0;
   this.ui.say((clip.level?'进入独立天台机位':'进入下一段')+' · '+clip.title,3600);
  }
  const f=Math.min(clip.frames-1,this.f);
  const p=clip.at(f),a=this.nav.ground(p[0],p[1],p[2],.58)??this.nav.locate(p);
  if(!a){this.stop();this.ui.say('前方没有可用行走面');return}
  this.p=a;this.nearCache={k:clip.id,f:Math.round(f),distance:0};
  if(this.mode==='bird')this.aim=[a.x,a.y,a.z+2];
  if(now>this.holdUntil&&this.mode!=='bird'){
   const desired=along(clip,f)??(clip.level?clip.at(f)[4]:null);
   if(desired!=null)this.az=angle(this.az+angle(desired-this.az)*Math.min(.51,dt*3.75));
  }
 }
 manual(dt,now){
  const held=this.held;
  if(this.guide||(!held.size&&!this.target&&!this.stick[0]&&!this.stick[1]))return;
  this.az=angle(this.az+86*dt*(Number(held.has('e'))-Number(held.has('q'))));
  let a=Number(held.has('w')||held.has('arrowup'))-Number(held.has('s')||held.has('arrowdown'))+this.stick[1];
  let b=Number(held.has('d')||held.has('arrowright'))-Number(held.has('a')||held.has('arrowleft'))+this.stick[0];
  const m=Math.max(1,Math.hypot(a,b)),ang=this.az*RAD;
  let x=(Math.sin(ang)*a+Math.cos(ang)*b)/m,y=(Math.cos(ang)*a-Math.sin(ang)*b)/m;
  if(this.mode==='bird'){
   const speed=(held.has('shift')?1.1:.54)*dt*this.range;
   this.pan(x*speed,y*speed);return;
  }
  let speed=(held.has('shift')?4.41:this.mobile?2.45:2.14)*dt;
  if(this.target){
   x=this.target[0]-this.p.x;y=this.target[1]-this.p.y;
   const d=Math.hypot(x,y);
   if(d<.135){this.target=null;return}
   x/=d;y/=d;speed=Math.min(speed,d);
  }
  if(Math.abs(x)+Math.abs(y)<.001)return;
  const p=this.nav.advance(this.p,x*speed,y*speed);
  if(Math.hypot(p.x-this.p.x,p.y-this.p.y)<speed*.02){
   if(now>this.tight){this.ui.say('已到边界，换个方向继续走',1200);this.tight=now+3100}
   this.target=null;
  }
  this.p=p;this.nearCache=null;
 }
 pan(dx,dy){
  this.fitted=false;
  const [a,b,c,d]=this.db.plan.extent;
  this.aim[0]=clamp(this.aim[0]+dx,a,c);this.aim[1]=clamp(this.aim[1]+dy,b,d);
 }
 cameraPose(dt){
  const cam=this.camera,bird=this.mode==='bird';
  const beta=this.el*RAD,theta=this.az*RAD;
  const x=Math.cos(beta)*Math.sin(theta),y=Math.cos(beta)*Math.cos(theta),z=Math.sin(beta);
  const p=this.p,t=this.aim;
  cam.fov=this.fov;cam.near=bird?Math.max(.7,Math.min(this.range*.32,t[2]-z*this.range-108)):.069;
  cam.far=bird?Math.max(3300,this.range+1600):1690;
  cam.updateProjectionMatrix();
  this.walker.root.visible=false;
  if(bird){
   cam.position.set(t[0]-x*this.range,t[2]-z*this.range,-t[1]+y*this.range);
  }else if(this.mode==='first'){
   const eye=this.guide?clamp(this.clip.at(this.f)[3]-this.clip.at(this.f)[2],1.51,2.26):this.clip.level?2.16:1.72;
   let y=this.z+eye;
   if(this.capture){
    const s=this.capture,range=Math.hypot(p.x-s.x,p.y-s.y,p.z-s.z);
    if(range>=1.48||s.k!==this.clip.id)this.capture=null;
    else{
     const t=clamp(range/1.48,0,1);
     y+=(s.h-y)*(1-t*t*(3-2*t));
    }
   }
   cam.position.set(p.x,this.detail.eye(y),-p.y);
  }else{
   const high=1.42;
   const max=this.nav.boom(p,[-x,-y,-z],this.back,high);
   const length=this.boom==null?max:Math.min(max,this.boom+dt*11);
   this.boom=length;
   cam.position.set(p.x-x*length,this.z+high-z*length,-p.y+y*length);
   this.walker.root.visible=length>.79&&this.paint!=='points';
   this.walker.pose(p,this.az,dt,this.nav);
  }
  if(this.mode!=='first')this.detail.eye(0);
  cam.lookAt(cam.position.x+x,cam.position.y+z,cam.position.z-y);
  cam.updateMatrixWorld(true);
 }

 report(force=false){
  if(!this.p||!this.live)return;
  const near=this.nearest();
  if(!near)return;
  const clip=this.db.byKey.get(near.k),st=clip.near(near.f);
  this.station=st;this.clip=clip;
  if(!this.guide)this.f=near.f;
  const section=this.canvas.dataset.sequence?'observed':(['photo','detail'].includes(this.paint)?(this.detail.dome.visible?this.support?'confidence':
    this.detail.uniforms.splat.value>1.5?'local-only':this.detail.uniforms.splat.value>.5?'local-splats':'parallax':'geometry'):
   this.mode==='bird'&&this.range>375&&!this.guide?'overview':near.distance>7.5?Math.round(near.distance):'local');
  if(force||this.lastStation!==st||this.lastSection!==section){
   this.lastSection=section;
   this.ui.display(clip,st);this.lastStation=st;
   if(section==='overview'){
    $('#caption').textContent='点击建筑或地名进入全景机位，也可以切换人称自由行走。';
   }else if(section==='observed'){
    $('#caption').textContent='当前颜色取自沿途全景视频，深度来自相邻机位。进入全景可听声音。';
   }else if(section==='geometry'){
    $('#caption').textContent='此处显示网格。靠近全景机位，或从游览路线选择地点，可查看近景视差。';
   }else if(section==='confidence'){
    $('#caption').textContent='绿色有多视角观测，蓝色为估算，橙色是动态物体或脚下区域，灰色为天空。';
   }else if(section==='parallax'){
    $('#caption').textContent='用全景图和估算深度显示小范围视差。可轻移几步，或进入全景查看原始视角。';
   }else if(section==='local-splats'){
    $('#caption').textContent='近景高斯取色自本机位，缺少多视角观测的区域用全景补齐。';
   }else if(section==='local-only'){
    $('#caption').textContent='仅展示本机位有多视角深度支持的高斯。暗色部分缺少观测。';
   }else if(near.distance>7.5){
    $('#caption').textContent='最近的全景路线约在 '+Math.round(near.distance)+' 米外。';
   }
  }
  const p=this.p;
  this.ui.map.set(clip,[p.x,p.y,p.z,p.z+1.67,this.az],this.az,st);
  $('.dial').style.transform='rotate('+(-this.az)+'deg)';
  const badge=$('#level');
  const layer=this.nav.layers[p.layer];
  const floor={basement:'负一层',middle:'中层',track:'跑道层',lower:'下层',upper:'上层',roof:'天台',slope:'坡道'}[layer.kind];
  badge.textContent=floor||levelName(st.floor)||'';
  this.canvas.dataset.where=[clip.id,near.f,p.x.toFixed(2),p.y.toFixed(2),p.z.toFixed(2),layer.id].join(',');
 }
 draw(now){
  if(!this.p||!this.live||document.hidden)return;
  const elapsed=now-(this.lastTime||now-16.67),dt=clamp(elapsed/1000,.002,.082);
  this.lastTime=now;
  const active=this.guide||this.trip.moving||this.target||this.held.size||Math.hypot(...this.stick)>.011;
  if(this.ui.menus.modal()){this.held.clear();this.resetJoystick();if(this.guide||this.trip.moving)this.stop()}
  else if(this.trip.moving)this.trip.tick(dt,now);
  else if(this.guide)this.advanceRoute(dt,now);
  else this.manual(dt,now);
  this.z+=(this.p.z-this.z)*(1.-Math.exp(-dt*18));
  if(Math.abs(this.p.z-this.z)<.002)this.z=this.p.z;
  this.resize();
  this.cameraPose(dt);
  const camera=this.camera;
  if(this.dusk&&this.roof&&!this.grounds.settings.captured.value&&!this.grounds.pendingSky){
   const s=this.roof;
   this.grounds.roof(shotPath(s.k,s.f),this.db.byKey.get(s.k).at(s.f)[4]).then(()=>this.request()).catch(()=>{this.grounds.pendingSky=true});
  }
  this.grounds.update(camera,this);
  this.detail.show(camera,dt,active);
  this.trails.show(this);
  if(this.trip.path)this.trip.hud();
  this.gs.update(camera,this,this.renderer);
  this.renderer.render(this.scene,this.camera);
  if(!this.hudAt||now-this.hudAt>137||!active){this.report();this.hudAt=now}
  const stats=this.renderer.info.render;
  this.stats={triangles:stats.triangles,calls:stats.calls,splats:this.gs.geo.instanceCount,ms:Math.round(elapsed),quality:Math.round(this.pixels*100)};
  this.canvas.dataset.draw=[stats.triangles,stats.calls,this.gs.geo.instanceCount,Math.round(this.pixels*100)].join(',');
  if(this.capture)this.canvas.dataset.capture=[this.capture.k,this.capture.f,this.az.toFixed(3),this.el.toFixed(3),this.camera.position.y.toFixed(3),this.camera.fov.toFixed(3)].join(',');
  else if(this.canvas.hasAttribute('data-capture'))delete this.canvas.dataset.capture;
  if(active&&!this.ui.menus.modal()&&elapsed<245){
   this.lastN=(this.lastN||0)+1;this.sum=(this.sum||0)+elapsed;
   if(this.lastN>=24){
    const ms=this.sum/this.lastN;
    this.canvas.dataset.fps=(1000/ms).toFixed(1);
    if(this.quality===1){
     if(ms>40)this.pixels=Math.max(.63,this.pixels*.86);
     if(ms<22)this.pixels=Math.min(1,this.pixels+.042);
    }
    this.lastN=0;this.sum=0;
   }
  }
  if(active)this.idleFrames=0;else this.idleFrames++;
  if((active&&!this.ui.menus.modal())||this.idleFrames<3||
    Math.abs(this.p.z-this.z)>.002||(this.mode==='third'&&this.walker.amount>.009))this.request();
 }
 menu(row){
  const mark=(id,label,active,glyph='')=>row('layer-'+id,label,active,glyph);
  const splats=this.db.tour.static?'':mark('detail','近景高斯 · 第一人称',this.paint==='detail','layers')+
    mark('photo','近景视差 · 第一人称',this.paint==='photo','orbit')+
    (this.paint==='detail'?mark('isolate','仅看机位高斯',this.isolate,'target'):'')+
    (['photo','detail'].includes(this.paint)?mark('support','显示深度依据',this.support,'target'):'')+
    (['photo','detail'].includes(this.paint)?mark('sequence','沿线全景连续取色',this.sequence?.enabled,'play'):'')+
    mark('blend','网格与高斯融合',this.paint==='blend','layers')+mark('points','仅高斯点',this.paint==='points','target');
  return '<h3>场景外观</h3>'+mark('mesh','彩色场景',this.paint==='mesh','cube')+splats+
   mark('white','建筑白模',this.paint==='white','cube')+
   '<hr>'+mark('tags','鸟瞰地名',this.tags,'pin')+mark('trail','游览路线',this.trail,'route')+
   mark('trees','树木',this.trees,'layers')+mark('dusk','傍晚光线',this.dusk,'eye')+
   mark('quality','精细显示',this.quality===2,'plus')+
   '<p class="notes">试试切换傍晚光线，或改为白模查看几何结构。</p>';
 }
 toggleLayer(k){
  if(k in qualityName){
   this.paint=k;this.firstChoice=k;
   if(['photo','detail'].includes(k)){
    this.support=false;this.isolate=false;
    if(this.mode!=='first')this.view('first');
    this.ui.say('小幅移动可看视差。离开全景机位后，画面会过渡到三维网格。',3400);
   }
   if(k==='points')this.ui.say('仅显示有视差支撑的点。深色区域缺少重建数据。',3500);
  }else if(['trail','tags','trees','dusk','support','isolate'].includes(k)){
   this[k]=!this[k];if(k==='dusk')this.lightOverride=true;
   if(k==='isolate'&&this.isolate)this.support=false;
   if(k==='support'&&this.support)this.isolate=false;
   if(k==='support'&&this.support)this.ui.say('绿 · 多视角　蓝 · 估算　橙 · 动态或脚下　灰 · 天空',5000);
  }else if(k==='sequence'){
   this.sequence.enabled=!this.sequence.enabled;
   this.sequence.dispose();
   this.ui.say(this.sequence.enabled?'沿线跟随时按全景原速取色，靠近游览路线停步时自动选取附近的全景帧。':'仅从附近的照片机位取色。');
  }else if(k==='quality'){
   this.quality=this.quality===2?1:2;this.pixels=1;
  }
  if(!this.sequence?.wants())this.sequence?.dispose();
  this.syncDOM();this.request();
 }
 tap(x,y){
  if(!this.p||!this.live)return;
  const q=this.grounds.hit(this.camera,x/this.canvas.clientWidth*2-1,1-y/this.canvas.clientHeight*2);
  if(!q)return;
  if(this.mode==='bird'){
   let [e,n,z]=q.point;
   const building=this.db.plan.buildings.find(b=>b.id===q.tag.split('/')[1]);
   if(building){this.ui.choose(building.go,'world');return}
   const foot=this.nav.locate([e,n,z],.91,1.48);
   if(!foot){
    const s=this.db.stations.reduce((a,b)=>dist(q.point,a.en)<dist(q.point,b.en)?a:b);
    if(s&&dist(q.point,s.en)<8){this.ui.choose(s.id,'world');return}
    this.ui.say('此处在行走边界之外');return;
   }
   this.trip.clear();this.stop();this.p=foot;this.z=foot.z;this.nearCache=null;
   this.az=angle(this.az);this.el=0;this.report(true);this.view('first',true);
  }else{
   this.stop();
   const d=Math.hypot(q.point[0]-this.p.x,q.point[1]-this.p.y);
   if(d<.22)return;
   const found=this.nav.locate(q.point,.49,.25);
   if(!found||d>26){this.ui.say('请点选附近可走的路面，或通过地图跳转',1600);return}
   this.trip.clear();this.target=[found.x,found.y];this.request();
  }
 }
 resetJoystick(){
  this.stick=[0,0];this.pointer=null;
  $('#joystick>div').style.transform='translate(-50%,-50%)';
 }
 events(){
  const s=this.canvas;
  const active=()=>this.live&&!!this.p&&!this.ui.menus.modal();
  window.addEventListener('resize',()=>{if(this.fitted&&this.mode==='bird')this.overview();this.syncDOM();this.request()});
  window.addEventListener('blur',()=>{this.held.clear();this.resetJoystick();this.stop()});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)this.stop();else this.request()});
  document.addEventListener('keydown',e=>{
   if(e.metaKey||e.ctrlKey||e.altKey||!active()||e.target.matches('input,textarea,select'))return;
   const k=e.key.toLowerCase();
   if(walking.has(k)){
    e.preventDefault();this.target=null;if(k!=='shift')this.trip.clear();this.stop();this.held.add(k);this.request();
   }else if(k===' '&&!e.target.matches('button,a')){
    e.preventDefault();if(!e.repeat)this.follow();
   }else if(['1','2','3'].includes(k))this.view(['first','third','bird'][+k-1]);
  });
  document.addEventListener('keyup',e=>{this.held.delete(e.key.toLowerCase());if(active())this.request()});
  inputSurface(s,{
   start:()=>{s.focus({preventScroll:true});this.holdUntil=performance.now()+4200;this.target=null},
   drag:(dx,dy,e)=>{
    if(!active())return;
    this.fitted=false;
    this.holdUntil=performance.now()+4200;
    if(this.mode==='bird'&&e.shiftKey){
     const u=this.range/this.canvas.clientHeight,theta=this.az*RAD;
     this.pan(u*(-Math.cos(theta)*dx+Math.sin(theta)*dy),u*(Math.sin(theta)*dx+Math.cos(theta)*dy));
    }else{
     const scale=this.fov/Math.min(this.canvas.clientHeight,this.canvas.clientWidth)*1.07;
     this.az=angle(this.az-dx*scale);
     const bird=this.mode==='bird';
     this.el=clamp(this.el+dy*scale,bird?-84:this.mode==='third'?-47:-84,bird?-16:this.mode==='third'?22:84);
    }
    this.request();
   },
   tap:(x,y)=>{if(active())this.tap(x,y)},
   zoom:f=>{if(active())this.zoom(f)}
  });
  const pad=$('#joystick'),padInner=pad.firstElementChild;
  const move=e=>{
   if(e.pointerId!==this.pointer||!active())return;
   const r=pad.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2;
   const a=r.width*.31,m=Math.max(a,Math.hypot(x,y));
   this.stick=[x/m,-y/m];
   padInner.style.transform='translate(-50%,-50%) translate('+(x/m*a)+'px,'+(y/m*a)+'px)';
   this.request();
  };
  pad.addEventListener('pointerdown',e=>{
   if(!active())return;
   pad.setPointerCapture(e.pointerId);this.pointer=e.pointerId;this.trip.clear();this.stop();this.target=null;move(e);
  });
  pad.addEventListener('pointermove',move);
  for(const key of ['pointerup','pointercancel','lostpointercapture'])pad.addEventListener(key,e=>{
   if(this.pointer===e.pointerId)this.resetJoystick();this.request();
  });
  s.addEventListener('webglcontextlost',e=>{e.preventDefault();this.stop();this.ui.say('三维显示资源不足，可切换全景后重试')});
  s.addEventListener('webglcontextrestored',()=>this.request());
 }
}
