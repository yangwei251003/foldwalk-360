import * as T from '../vendor/three.module.min.js';
import {RAD,dist,clamp} from './geo.js';
export function along(clip,f){
 const lo=clip.at(Math.max(0,f-94)),hi=clip.at(Math.min(clip.frames-1,f+135));
 if(dist(lo,hi)<.4)return null;
 return Math.atan2(hi[0]-lo[0],hi[1]-lo[1])/RAD;
}
function ribbon(clip,nav){
 const pts=[],f=[],length=[];
 const push=(j,p,q,s)=>{
  const x=q[0]-p[0],y=q[1]-p[1],l=Math.hypot(x,y);
  if(l<.22)return 0;
  const w=.28,dx=-w*y/l,dy=w*x/l;
  const ip=pts.length/3;
  for(const [a,b] of [[p,s],[q,s+l]]){
   const foot=nav.ground(a[0],a[1],a[2],.58);
   const z=(foot?.z??a[2])+.138;
   pts.push(a[0]+dx,z,-a[1]-dy,a[0]-dx,z,-a[1]+dy);length.push(b,b);
  }
  f.push(ip,ip+1,ip+3,ip,ip+3,ip+2);
  return l;
 };
 let last=clip.at(0),s=0;
 for(let i=20;i<clip.frames+20;i+=20){
  const p=clip.at(i);
  if(dist(last,p)<.54&&i<clip.frames)continue;
  const a=push(i,last,p,s);
  if(a){last=p;s+=a}
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(pts,3));
 g.setAttribute('offset',new T.Float32BufferAttribute(length,1));g.setIndex(f);
 const m=new T.ShaderMaterial({
  side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true,
  uniforms:{tint:{value:new T.Color(0xfc8145)},alpha:{value:.92},wide:{value:0}},
  vertexShader:'attribute float offset; varying float d;void main(){d=offset;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'uniform vec3 tint;uniform float alpha,wide;varying float d;void main(){if(wide<.5&&mod(d,2.13)>.9)discard;gl_FragColor=vec4(tint,alpha);\n#include <colorspace_fragment>\n}'
 });
 const o=new T.Mesh(g,m);o.renderOrder=10;
 return o;
}
export class Trails{
 constructor(scene,db,nav){
  this.db=db;
  this.trails=db.clips.map(c=>{
   if(c.level)return null;
   const o=ribbon(c,nav);scene.add(o);return o;
  });
  this.marker=new T.Group;
  const disc=(r,h,c,y)=>{
   const geom=new T.CylinderGeometry(r,r,h,24);
   const m=new T.MeshBasicMaterial({color:c,depthTest:false,depthWrite:false,transparent:true});
   const o=new T.Mesh(geom,m);o.position.y=y;o.renderOrder=13+y;
   this.marker.add(o);
  };
  disc(1.12,.25,0xffffff,0);disc(.79,.28,0xe95f2f,.19);
  scene.add(this.marker);
  this.all=new Map;
  const base=document.getElementById('labels');base.replaceChildren();
  const roof=new Map;
  for(const b of db.plan.buildings)roof.set(b.go,Math.max(roof.get(b.go)||0,b.base+b.height));
  this.labels=db.plan.labels.map(([x,y,name,id,rank])=>{
   const st=db.bySlug.get(id);
   if(!st)return;
   const node=document.createElement('button');
   node.type='button';node.hidden=true;node.textContent=name;
   node.title='前往'+st.name;node.dataset.go=id;node.dataset.in='world';base.append(node);
   const point=new T.Vector3(x,Math.max(roof.get(id)||0,st.en[2]+3)+4,-y);
   this.all.set(id,node);
   return {id,point,rank,node,name};
  }).filter(Boolean);
  this.slices=[];
 }
 show(w){
  const bird=w.mode==='bird',heavy=w.range>300,guide=w.guide;
  for(const [i,o] of this.trails.entries()){
   if(!o)continue;
   o.visible=!w.trip?.path&&w.trail&&(bird||i===w.clip.index)&&w.paint!=='points'&&w.detail.alpha<.87;
   const u=o.material.uniforms;
   u.tint.value.setHex(i===w.clip.index?0xff7136:0x1b7978);
   u.alpha.value=bird?(i===w.clip.index?1:.68):.79;u.wide.value=bird?1:0;
  }
  this.marker.visible=bird&&w.paint!=='points';
  if(bird){
   this.marker.position.set(w.p.x,w.p.z+.5,-w.p.y);
   this.marker.scale.setScalar(Math.max(.84,w.range*.0095));
  }
  const boxes=[],width=w.canvas.clientWidth,height=w.canvas.clientHeight;
  const top=height<560?103:width<780?183:153;
  const bottom=height-(height<560?84:width<780?185:182);
  const order=this.labels.concat(this.slices).sort((a,b)=>Number(b.id===w.station.id)-Number(a.id===w.station.id)||a.rank-b.rank);
  for(const item of order){
   const node=item.node,current=w.station.id===item.id;
   let visible=w.tags&&bird&&(w.cut?w.cut===item.zone:!item.zone)&&(current||!heavy||item.rank<(width>720?2:1));
   if(w.trip?.path)visible=visible&&(item.id===w.trip.target.id||item.id===w.trip.origin.id);
   if(visible){
    const d=item.point.clone().project(w.camera),x=(d.x+1)*width*.5,y=(1-d.y)*height*.5;
    const r=(item.name.length*13.1+27)*.5;
    if(x<r+9||x>width-r-11||y<top||y>bottom||d.z>1||d.z<0||
       boxes.some(([cx,cy,b])=>Math.abs(x-cx)<r+b+11&&Math.abs(y-cy)<40))visible=false;
    else {
     if(x>width-88-r&&y>height*.29&&y<height*.7)visible=false;
     if(visible){
      node.style.left=x.toFixed(1)+'px';node.style.top=y.toFixed(1)+'px';
      node.classList.toggle('current',current);
      boxes.push([x,y,r]);
     }
    }
   }
   node.hidden=!visible;
  }
 }
}
