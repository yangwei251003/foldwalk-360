/* Depth order and streaming stay in this worker. Rendered positions are metric E,U,-N.
   GPU receives a fixed lookup table at tile changes and a sorted 32-bit index per splat. */
let plan,view,cloud,buffer,size,generation=0,stamp='',lastView,overview,alignment,guidePending;
const startIndex=new Map();
const cache=new Map(),base=new Map(),pending=new Set();
let downloads=0,changed=false,turn=0,scheduled=false,live=true,tick=0;
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const word=x=>new Uint32Array(x.buffer,x.byteOffset,x.byteLength/4);
const url=s=>new URL('../model/tiles/'+s,self.location.href);
const load=async(path)=>{
 const res=await fetch(url(path));
 if(!res.ok)throw Error('无法读取高斯分块 '+path);
 return new Uint8Array(await res.arrayBuffer());
};
async function init(){
 plan=await (await fetch(url('index.json'))).json();
 overview=await load(plan.overview);
 if(overview.length!==20*plan.overview_count)throw Error('高斯概览校验未通过');
 let j=0,offset=0;
 for(const t of plan.tiles){
  startIndex.set(t[0],offset);offset+=t[5];
  const end=j+t[6]*20;
  base.set(t[0],overview.subarray(j,end));
  j=end;
 }
 schedule();
}
function requestGuide(){
 if(guidePending||alignment)return;
 guidePending=true;
 load('alignment.bin').then(a=>{
  if(a.length!==plan.points)throw Error('高斯配准数据长度不符');
  alignment=a;changed=true;stamp='';schedule();
 }).catch(e=>{
  postMessage({error:e.message});
 });
}
function score(t){
 const [id,x,y,a,b,n]=t;
 const c=view.pos,v=[x+16-c[0],(a+b)*.5-c[1],-y-16-c[2]];
 const r=Math.hypot(...v),z=dot(v,view.forward),rad=Math.hypot(22.63,(b-a)*.5);
 const near=r-rad;
 if(z+rad<.07||near>view.far)return null;
 if(Math.abs(dot(v,view.right))>Math.max(z,0)*view.tanX+rad*(1+view.tanX*.38))return null;
 if(Math.abs(dot(v,view.up))>Math.max(z,0)*view.tanY+rad*(1+view.tanY*.38))return null;
 const weight=Math.pow(16+Math.max(0,near),-1.93)*Math.pow(n,.79);
 return {t,r,near,weight};
}
function schedule(){
 if(scheduled||!live||!view||!overview)return;
 scheduled=true;
 setTimeout(()=>{scheduled=false;if(live&&view)refresh()},Math.max(0,53-(performance.now()-tick)));
}
function request(ranked){
 const max=view.mobile?3:5;
 if(downloads>=max||view.aerial)return;
 for(const row of ranked){
  const [id,,,,,n]=row.t;
  if(cache.has(id)||pending.has(id)||row.near>(view.mobile?57:89)||n<320)continue;
  if(downloads>=max)return;
  downloads++;pending.add(id);
  load(id+'.bin').then(buf=>{
   if(buf.length!==n*20)throw Error('高斯分块长度不符');
   cache.set(id,{buf,when:turn});changed=true;
  }).catch(e=>{postMessage({error:e.message});cache.set(id,{buf:base.get(id),when:turn})})
   .finally(()=>{downloads--;pending.delete(id);schedule()});
 }
}
function refresh(){
 const t0=performance.now();tick=t0;turn++;
 if(view.mixed)requestGuide();
 const ranked=plan.tiles.map(score).filter(Boolean).sort((a,b)=>b.weight-a.weight);
 for(const {t} of ranked){
  const item=cache.get(t[0]);if(item)item.when=turn;
 }
 request(ranked);
 let used=0;
 for(const item of cache.values())used+=item.buf.byteLength;
 const keep=view.mobile?21e6:61e6;
 if(used>keep){
  for(const [id,item] of [...cache.entries()].sort((a,b)=>a[1].when-b[1].when)){
   if(used<=keep||item.when===turn)break;
   used-=item.buf.byteLength;cache.delete(id);
  }
 }
 // Allocate prefixes weighted by distance, only when entering a new cell or turning far enough.
 const different=!lastView||Math.hypot(...view.pos.map((a,i)=>a-lastView.pos[i]))>(view.aerial?49:3.1)||
  dot(view.forward,lastView.forward)<.94||Math.abs(view.tanY-lastView.tanY)>.09||
  Math.abs(view.tanX-lastView.tanX)>.1||view.limit!==lastView.limit||view.aerial!==lastView.aerial;
 let packed=null,colours=null;
 if(changed||different){
  let remaining=view.limit;
  for(const row of ranked){
   row.buf=!view.aerial&&cache.get(row.t[0])?.buf||base.get(row.t[0]);
   row.count=0;row.max=row.buf.length/20;
  }
  for(let j=0;j<6&&remaining>0;j++){
   const sum=ranked.reduce((a,b)=>a+(b.max>b.count?b.weight:0),0);
   if(!sum)break;
   const room=remaining;
   for(const row of ranked){
    const n=Math.min(row.max-row.count,Math.ceil(row.weight*room/sum),remaining);
    row.count+=n;remaining-=n;
   }
  }
  const key=ranked.map(q=>q.t[0]+'-'+q.count).join('.');
  if(stamp!==key){
   size=view.limit-remaining;
   const h=Math.max(1,Math.ceil(size/1024));
   cloud=new Float32Array(1024*h*4);
   colours=new Uint32Array(1024*h*3);
   let f=0;
   for(const {t,count,buf} of ranked){
    const xy=new Uint16Array(buf.buffer,buf.byteOffset,buf.byteLength/2),src=word(buf);
    const anchor=startIndex.get(t[0]);
    for(let j=0;j<count;j++,f++){
     const q=j*10,i=j*5,k=f*4,l=f*3;
     cloud[k]=t[1]+xy[q]/2048;
     cloud[k+1]=xy[q+2]/512-16;
     cloud[k+2]=-t[2]-xy[q+1]/2048;
     cloud[k+3]=xy[q+3];
     colours[l]=src[i+2];colours[l+1]=src[i+3];
     colours[l+2]=(src[i+4]&16777215)|((alignment?alignment[anchor+j]:0)<<24);
    }
   }
   packed=cloud.slice();
   stamp=key;generation++;
   buffer={depth:new Uint16Array(size),hist:new Uint32Array(65536)};
  }
  lastView=view;changed=false;
 }
 if(!cloud||!size){
  postMessage({task:view.id,count:0,kind:'order',gen:generation});return;
 }
 const [x,y,z]=view.pos,[dx,dy,dz]=view.forward;
 const {depth,hist}=buffer;
 const bins=65534/view.far;
 let kept=0;
 hist.fill(0);
 for(let i=0;i<size;i++){
  const j=i*4;
  const dist=(cloud[j]-x)*dx+(cloud[j+1]-y)*dy+(cloud[j+2]-z)*dz;
  if(dist<.216||dist>view.far){depth[i]=65535;continue}
  const key=65534-Math.floor(dist*bins);
  hist[key]++;depth[i]=key;kept++;
 }
 for(let i=1;i<65535;i++)hist[i]+=hist[i-1];
 const order=new Float32Array(kept);
 for(let i=size-1;i>=0;i--){
  const k=depth[i];if(k<65535)order[--hist[k]]=i;
 }
 const send={kind:'order',gen:generation,task:view.id,count:kept,order,ms:Math.round(performance.now()-t0),tiles:ranked.length};
 const transfer=[order.buffer];
 if(packed){
  send.cloud=packed;send.bytes=new Uint8Array(colours.buffer);
  transfer.push(packed.buffer,colours.buffer);
 }
 postMessage(send,transfer);
}
onmessage=e=>{
 if(e.data.type==='pause'){view=null;live=false;return}
 if(e.data.type==='close'){close();return}
 view=e.data;live=true;schedule();
};
init().catch(e=>postMessage({error:e.message}));
