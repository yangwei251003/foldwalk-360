export const RAD = Math.PI/180;
export const clamp = (x,a,b)=>Math.max(a,Math.min(b,x));
export const angle = x=>((x+540)%360+360)%360-180;
export const bearing = (p,q)=> Math.atan2(q[0]-p[0],q[1]-p[1])/RAD;
export const dist = (p,q)=>Math.hypot(q[0]-p[0],q[1]-p[1]);
export const formatTime=(x,total=false)=>{
 const t=Math.max(0,Math.floor(x+.000001)),p=q=>String(Math.floor(q)).padStart(2,'0');
 return (t>=3600||total?p(t/3600)+':':'')+p((t%3600)/60)+':'+p(t%60);
};
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const GET=async(path,type='json')=>{
 const res=await fetch(path);if(!res.ok)throw Error(path+' · '+res.status);return res[type]();
};
export function lowerBound(values,x){
 let i=0,j=values.length;
 while(i<j){const m=(i+j)>>>1;if(values[m]<x)i=m+1;else j=m}
 return i;
}
export function closest(values,x){
 const i=lowerBound(values,x);
 return !i||i<values.length&&values[i]-x<x-values[i-1]?i:i-1;
}
export const shotPath=(k,v)=>'media/views/'+k+'/'+String(v).padStart(6,'0')+'.jpg';
export const thumbPath=s=>'media/thumbs/'+s.id+'.jpg';
export const levelName=f=>({M:'中层',B1:'负一层',T:'顶层',R:'天台','1':'一层','2':'二层'}[f]||f);
export async function dataset(){
 const tour=await GET('data/tour.json');
 const [ready,plan]=await Promise.all([GET('data/ready.json'),GET('data/plan.json')]);
 const extra=null,ledger=null,compass=null;
 const byKey=new Map,bySlug=new Map;
 tour.stations.forEach((s,i)=>{s.number=i;bySlug.set(s.id,s)});
 const clips=await Promise.all(tour.chapters.map(async (c,index)=>{
  const [raw,north]=await Promise.all([GET('data/'+c.id+'.track','arrayBuffer'),GET('data/'+c.id+'.meridians.json')]);
  const a=new Int32Array(raw),n=a.length/5;
  const quality=ready.chapters[c.id], seq=tour.stations.filter(s=>s.k===c.id);
  const frames=seq.map(s=>s.f);
  const az=new Map(c.shots.map((v,i)=>[v,north[i]]));
  for(const q of Object.values(extra?.shots||{}))if(q.k===c.id)az.set(q.f,q.az);
  const snap=quality.shots.filter(v=>az.has(v));
  const exposures=ledger?.frames?.[c.id]||{};
  const fixed=new Set(quality.shots);
  function preciseURL(f,decode=true){
   if(az.has(f)&&fixed.has(f))return shotPath(c.id,f);
   if(exposures[f])return 'assets/compare/'+exposures[f]+'-360.jpg';
   return '';
  }
  function at(f){
   f=clamp(f,0,c.frames-1);
   const b=f/20,i=Math.min(n-1,Math.floor(b)),ratio=b-i;
   const j=Math.min(n-1,i+1);
   const v=m=>(a[5*i+m]*(1-ratio)+a[5*j+m]*ratio)/100;
   let course=az.has(f)?az.get(f):v(4);
   if(compass){
    const a=Math.floor(f),i=c.offset+a,j=i+(a<c.frames-1?1:0);
    course=compass[i]+(f-a)*angle(compass[j]-compass[i]);
   }
   return [v(0),v(1),v(2),v(3),course];
  }
  function walk(f,r=1,d=4){
   const p=at(f);
   let q,t=f;
   do{t=clamp(t+40*r,0,c.frames-1);q=at(t)}
   while(t>0&&t<c.frames-1&&Math.abs(t-f)<1300&&dist(p,q)<d);
   return [p,q,t];
  }
  const item=Object.assign(c,{index,a,n,quality,snap,at,preciseURL,walk,seq,stationFrames:frames,near:f=>seq[closest(frames,f)]});
  byKey.set(c.id,item);return item;
 }));
 return {tour,ready,plan,clips,byKey,bySlug,stations:tour.stations,detailSites:extra?.shots||{}};
}
export function inputSurface(canvas,actions){
 const down=new Map;
 let lastLen=0,moved=0;
 const length=()=>{const [a,b]=[...down.values()];return Math.hypot(b[0]-a[0],b[1]-a[1])};
 function point(e){
  const r=canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];
 }
 canvas.addEventListener('pointerdown',e=>{
  if(e.button>0)return;
  canvas.setPointerCapture(e.pointerId);down.set(e.pointerId,point(e));
  if(down.size===1){moved=0;actions.start?.(e)}
  if(down.size>=2){moved=80;lastLen=length()}
 });
 canvas.addEventListener('pointermove',e=>{
  const a=down.get(e.pointerId),p=point(e);
  if(!a){actions.hover?.(...p);return}
  down.set(e.pointerId,p);
  const dx=p[0]-a[0],dy=p[1]-a[1];
  moved+=Math.abs(dx)+Math.abs(dy);
  if(down.size===1)actions.drag?.(dx,dy,e);
  else if(down.size===2){
   const [a,b]=[...down.values()],l=length();
   if(lastLen>1&&l>1)actions.zoom?.(l/lastLen,(a[0]+b[0])/2,(a[1]+b[1])/2);
   lastLen=l;
  }
 });
 function end(e){
  if(!down.has(e.pointerId))return;
  down.delete(e.pointerId);
  if(!down.size){
   if(moved<6&&e.type==='pointerup')actions.tap?.(...point(e));
   actions.end?.();
  }
 }
 for(const t of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(t,end);
 canvas.addEventListener('wheel',e=>{
  e.preventDefault();actions.zoom?.(Math.exp(-clamp(e.deltaY*(e.deltaMode?20:1),-155,155)*.0019),...point(e))
 },{passive:false});
}
