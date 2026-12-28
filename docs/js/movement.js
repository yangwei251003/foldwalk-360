import {GET} from './geo.js';
/* Metres east, north, elevation. A zero field sample is a wall or a void.
   The exterior grid and each deck are independent; pick by current foot height. */
export class Navigation{
 static async fetch(dir='model/'){
  const [header,bytes]=await Promise.all([GET(dir+'nav.json'),GET(dir+'nav.bin','arrayBuffer')]);
  return new Navigation(header,bytes);
 }
 constructor(meta,bytes){
  const a=new Uint16Array(bytes);
  this.radius=meta.radius; this.height=meta.height;
  this.layers=meta.layers.map((m,k)=>{
   const cells=new Uint16Array(m.width*m.height),end=m.offset+m.words;
   let ix=0;
   for(let i=m.offset;i<end;){
    const v=a[i++];if(v)cells[ix++]=v;else ix+=a[i++];
   }
   if(ix!==cells.length||end>a.length)throw Error('导航面数据不完整');
   return {...m,k,cells,x:m.origin[0],y:m.origin[1],s:1/m.step};
  });
 }
 sample(layer,x,y){
  const r=(x-layer.x)*layer.s,t=(layer.y-y)*layer.s,w=layer.width,h=layer.height;
  if(r<.5||r>=w-1.5||t<.5||t>=h-1.5)return NaN;
  const a=layer.cells,u=Math.floor(r),v=Math.floor(t),i=v*w+u;
  const center=a[Math.floor(t+.5)*w+Math.floor(r+.5)];
  if(!center)return NaN;
  const A=a[i],B=a[i+1],C=a[i+w],D=a[i+w+1];
  if(!A||!B||!C||!D)return center*.01-32;
  const dx=r-u,dy=t-v;
  return ((A+(B-A)*dx)*(1-dy)+(C+(D-C)*dx)*dy)*.01-32;
 }
 ground(x,y,z,reach=.56,prior=-1){
  let best=Infinity,chosen=-1,level;
  for(let j=0;j<this.layers.length;j++){
   const layer=this.layers[j];
   if(layer.min>z+reach+.01||layer.max<z-reach-.01)continue;
   const h=this.sample(layer,x,y),err=Math.abs(h-z);
   if(!(err<=reach))continue;
   const transition=prior>=0&&j!==prior;
   const onRamp=layer.kind==='slope';
   const cost=err+(transition?.041:0)-(onRamp?(prior>=0?.19:.015):0);
   if(cost<best){best=cost;chosen=j;level=h}
  }
  return chosen<0?null:{x,y,z:level,layer:chosen};
 }
 locate([x,y,z],reach=.62,restore=.94){
  let p=this.ground(x,y,z,reach);
  if(p)return p;
  for(let r=.085;r<=restore;r+=.085){
   let best=Infinity;
   for(let j=0;j<16;j++){
    const a=j*Math.PI/8;
    const q=this.ground(x+r*Math.sin(a),y+r*Math.cos(a),z,reach);
    if(q&&Math.abs(z-q.z)<best){p=q;best=Math.abs(z-q.z)}
   }
   if(p)return p;
  }
  return null;
 }
 advance(p,e,n,slide=true){
  const len=Math.hypot(e,n);
  if(len<1e-7)return p;
  const count=Math.ceil(len/.081),dx=e/count,dy=n/count;
  for(let j=0;j<count;j++){
   const direct=this.ground(p.x+dx,p.y+dy,p.z,.45,p.layer);
   if(direct){p=direct;continue}
   if(!slide)break;
   // Sliding is axis-limited so that movement never gains speed along a wall.
   const a=Math.abs(dx)>1.e-6&&this.ground(p.x+dx,p.y,p.z,.45,p.layer);
   const b=Math.abs(dy)>1.e-6&&this.ground(p.x,p.y+dy,p.z,.45,p.layer);
   if(!a&&!b)break;
   p=a&&(!b||Math.abs(dx)>=Math.abs(dy))?a:b;
  }
  return p;
 }
 /** Limit a camera boom to the connected free space behind the avatar.
     Missing ceiling or stair surfaces are treated as closed, never as an exit. */
 boom(p,dir,length,start=1.45){
  const steps=Math.ceil(length/.085);let floor=p;
  for(let j=1;j<=steps;j++){
   const d=j*length/steps,x=p.x+dir[0]*d,y=p.y+dir[1]*d,h=p.z+start+dir[2]*d;
   const g=this.ground(x,y,floor.z,.47,floor.layer);
   if(!g||h<g.z+.26)return Math.max(0,d-.34);
   floor=g;
   for(const l of this.layers){
    if(l.k===floor.layer||l.max<g.z+1.1||l.min>h+.83)continue;
    const ceiling=this.sample(l,x,y);
    if(ceiling>g.z+1.1&&ceiling<h+.8)return Math.max(0,d-.34);
   }
   if(h>g.z+2.68&&['basement','lower','upper'].includes(this.layers[floor.layer].kind))return Math.max(0,d-.25);
  }
  return length;
 }
}
export class RouteIndex{
 constructor(clips){
  this.cell=12;this.bins=new Map;this.clips=clips;
  for(const clip of clips){
   const a=clip.a;
   for(let i=0;i<clip.n;i++){
    const k=4096*Math.floor(a[i*5]*.01/this.cell)+Math.floor(a[i*5+1]*.01/this.cell);
    const pts=this.bins.get(k)||[];pts.push(clip.index,i);this.bins.set(k,pts);
   }
  }
 }
 nearest(p,hint=null){
  const c=this.cell,e=Math.floor(p.x/c),n=Math.floor(p.y/c);
  let min=Infinity,k0,i0;
  for(let r=0;r<126;r++){
   for(let x=e-r;x<=e+r;x++)for(let y=n-r;y<=n+r;y++){
    if(r&&x!==e-r&&x!==e+r&&y!==n-r&&y!==n+r)continue;
    const a=this.bins.get(x*4096+y);
    if(!a)continue;
    for(let j=0;j<a.length;j+=2){
     const clip=this.clips[a[j]],i=a[j+1],l=i*5,cs=clip.a;
     const X=cs[l]*.01-p.x,Y=cs[l+1]*.01-p.y,Z=cs[l+2]*.01-p.z;
     const anchor=hint&&clip.id===hint.k?Math.min(3,Math.abs(i*20-hint.f)*.00027):3;
     const d=X*X+Y*Y+Z*Z*7+anchor*anchor;
     if(d<min){min=d;k0=clip;i0=i}
    }
   }
   if(min<(r*c)**2)break;
  }
  if(!k0)return;
  const f=Math.min(k0.frames-1,i0*20),q=k0.at(f);
  return {k:k0.id,f,distance:Math.hypot(q[0]-p.x,q[1]-p.y,q[2]-p.z)};
 }
}
