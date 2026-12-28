import * as T from '../vendor/three.module.min.js';
import {GET,clamp} from './geo.js';
const VERT=/* glsl */`
attribute vec4 packedNormal;
attribute vec4 pigment;
varying vec3 vWorld, vLight, vDiffuse;
varying vec2 vUv;
uniform float dusk;
uniform float unshaded;
uniform float emission;
void main(){
 vec3 n=packedNormal.xyz;
 vec3 world=(modelMatrix*vec4(position,1.0)).xyz;
 float ao=packedNormal.w;
 vec3 sun=normalize(vec3(-.625,.728,.441));
 float facing=max(0.0,dot(n,sun));
 float hemi=clamp(.42+.58*n.y,.09,1.0);
 vec3 sky=mix(vec3(.68,.595,.47),vec3(.68,.87,1.03),hemi);
 vec3 bounce=mix(vec3(.73,.765,.82),sky,.51);
 vec3 shade=bounce*(.52+.47*ao);
 vec3 beam=vec3(1.03,.885,.705)*(.84*pigment.w+.055)*facing;
 vec3 side=vec3(.055,.065,.068)*max(0.0,dot(n,vec3(.67,.44,-.57)));
 vec3 day=shade+beam+side;
 float sunset=max(0.0,dot(n,normalize(vec3(-.81,.24,.49))));
 vec3 eve=mix(vec3(.27,.24,.23),vec3(.41,.48,.62),hemi)*(.63+.38*ao)
           +vec3(1.50,.755,.34)*(.81*pigment.w+.085)*sunset;
 vLight=mix(day,eve,dusk);
 if(emission>.5)vLight=vec3(1.9,1.82,1.63);
 vLight=mix(vLight,vec3(1.),unshaded);
 vDiffuse=pigment.rgb;
 vWorld=world;
 vUv=uv;
 gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}
`;

const FRAG=/* glsl */`
varying vec3 vWorld,vLight,vDiffuse;
varying vec2 vUv;
uniform sampler2D picture;
uniform float dusk;
uniform float rangeScale;
uniform float matte;
uniform float opacity;
uniform float aerial;
uniform float depthLimit;
uniform float roughness;
uniform float sliceHeight;
float hash(vec3 p) {
 p=fract(p*.1031);
 p+=dot(p,p.yxz+33.33);
 return fract((p.x+p.y)*p.z);
}
void main(){
 if(vWorld.y>sliceHeight)discard;
 vec3 col=vDiffuse;
 vec3 V=vWorld-cameraPosition;
 float r=length(V);
 #ifdef HAS_PHOTO
  vec4 texel=texture2D(picture,vUv);
  #ifdef TWIGS
   if(texel.a < mix(.354,.275,smoothstep(60.,300.,r)))discard;
   col*=1.15;
  #endif
  col*=texel.rgb;
 #endif
 #ifdef CANOPY
  float a=hash(floor(vWorld*5.2));
  float b=hash(floor(vWorld*11.1));
  col*=mix(1.,.68+.48*a+.29*b,1.-smoothstep(8.,73.,r));
 #endif
 #ifdef WATER_PLANE
  if(vWorld.y<-.36){
   float s=sin(vWorld.x*3.64+sin(vWorld.z*.879)+sin(vWorld.z*13.12))*.85;
   float z=pow(max(0.,1.+V.y/r),2.);
   col=mix(col,vec3(.35,.58,.63)+s*.027,z*.87);
  }
 #endif
 #ifdef TERRAIN
  float edge=clamp(min(min(vUv.x,1.-vUv.x),min(vUv.y,1.-vUv.y))*10.,0.,1.);
  col=mix(vec3(.48,.60,.55),col,smoothstep(.0,1.,edge));
  if(r<85.0)col*=.95+.10*hash(floor(vWorld*19.8));
 #endif
 float paper=dot(col,vec3(.24,.59,.17));
 col=mix(col,vec3(.88,.842,.76)*(.82+.18*paper),matte);
 col*=vLight;
 vec3 fog=mix(vec3(.683,.786,.786),vec3(.795,.60,.474),dusk);
 float d=r*rangeScale;
 float f=1.0-exp(-d*d);
 f=mix(f,min(.58,f*.91),aerial);
 col=mix(col,fog,min(.99,f));
 gl_FragColor=vec4(col,opacity);
 #include <colorspace_fragment>
}
`;
const SKY_V=/* glsl */`
varying vec3 ray;
void main(){
 ray=position;
 vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*ray,1.);
 gl_Position=clip.xyww;
}
`;
const SKY_F=/* glsl */`
varying vec3 ray;
uniform float dusk;
uniform float aerial;
uniform float captured;
uniform float phase;
uniform sampler2D skyPhoto;
const float PI=3.14159265;
void main(){
 vec3 dir=normalize(ray);
 float h=max(dir.y,0.);
 vec3 day=mix(vec3(.683,.786,.786),vec3(.119,.373,.664),pow(h,.42));
 float sunrise=clamp(dot(dir,normalize(vec3(-.79,.18,.49))),0.,1.);
 vec3 late=mix(vec3(.795,.6,.474),vec3(.091,.21,.39),pow(h,.49));
 late+=vec3(.73,.33,.094)*pow(sunrise,16.)+vec3(.62,.73,.64)*pow(sunrise,1300.);
 if(captured>.5 && dusk>.001){
  float x=fract(.5+(atan(dir.x,-dir.z)-phase)/(PI*2.));
  float y=.5-asin(dir.y)/PI;
  // The roof and any foreground subjects occupy the lower hemisphere and two side sectors.
  // Show the distant, photographed horizon only where those objects are absent.
  float wrap=min(x,1.-x);
  float mask=smoothstep(.135,.227,wrap);
  float farRidge=smoothstep(.426,.505,x)*(1.-smoothstep(.66,.742,x));
  float low=mix(.219,.054,mask);
  float w=max(smoothstep(low,low+.097,dir.y),farRidge*smoothstep(-.102,-.027,dir.y));
  vec3 image=texture2D(skyPhoto,vec2(x,y)).rgb;
  late=mix(late,image,w);
  late=mix(late,vec3(.421,.415,.371),1.-smoothstep(-.158,-.026,dir.y));
 }
 vec3 col=mix(day,late,dusk);
 if(dir.y<-.003)col=mix(col,mix(vec3(.49,.61,.54),vec3(.46,.48,.42),dusk),smoothstep(.006,.26,-dir.y)*(.38+.58*aerial));
 gl_FragColor=vec4(col,1.);
 #include <colorspace_fragment>
}
`;
export function texture(path,aniso=4){
 return new T.TextureLoader().loadAsync(path).then(t=>{
  t.colorSpace=T.SRGBColorSpace;t.flipY=false;t.anisotropy=aniso;
  t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;
  t.generateMipmaps=true;t.needsUpdate=true;
  return t;
 });
}
async function unpack(meta){
 if(!globalThis.DecompressionStream)return new Uint8Array(await GET('model/'+meta.raw,'arrayBuffer'));
 const response=await fetch('model/'+meta.buffer);
 if(!response.ok)throw Error('缺少三维网格');
 const decoded=response.body.pipeThrough(new DecompressionStream('gzip'));
 const buf=await new Response(decoded).arrayBuffer();
 if(buf.byteLength!==meta.length)throw Error('三维网格数据不完整');
 return new Uint8Array(buf);
}
function geometry(m,buf){
 const g=new T.BufferGeometry(),n=m.count;
 const q=new Uint16Array(buf,m.p,n*3);
 const v=new Float32Array(n*3);
 let lo=m.lo,k=m.step;
 for(let j=0;j<n*3;j+=3){
  v[j]=q[j]*k[0]+lo[0];v[j+1]=q[j+1]*k[1]+lo[1];v[j+2]=q[j+2]*k[2]+lo[2];
 }
 g.setAttribute('position',new T.BufferAttribute(v,3));
 g.setAttribute('packedNormal',new T.BufferAttribute(new Int8Array(buf,m.n,n*4),4,true));
 g.setAttribute('pigment',new T.BufferAttribute(new Uint8Array(buf,m.c,n*4),4,true));
 if(m.uv!==undefined)g.setAttribute('uv',new T.BufferAttribute(new Uint16Array(buf,m.uv,n*2),2,true));
 g.setIndex(new T.BufferAttribute(new (m.size===2?Uint16Array:Uint32Array)(buf,m.ix,m.levels[2]),1));
 g.computeBoundingSphere();g.computeBoundingBox();
 return g;
}
export class Grounds{
 constructor(scene,low=false){
  this.scene=scene;this.low=low;
  this.group=new T.Group;scene.add(this.group);
  this.props=new Map;
  this.objects=[];
  this.settings={
   dusk:{value:0},aerial:{value:0},matte:{value:0},rangeScale:{value:1/440},
   opacity:{value:1},captured:{value:0},phase:{value:0},skyPhoto:{value:null}
  };
  this.sky=new T.Mesh(new T.BoxGeometry(2,2,2),new T.ShaderMaterial({
   uniforms:this.settings,vertexShader:SKY_V,fragmentShader:SKY_F,side:T.BackSide,depthWrite:false,depthTest:true
  }));
  this.sky.frustumCulled=false;this.sky.renderOrder=5;
  scene.add(this.sky);
 }
 async load(){
  const doc=this.doc=await GET('model/draw.json');
  const [raw,maps]=await Promise.all([
   unpack(doc),Promise.all(doc.textures.map(t=>texture('model/'+(this.low?t.small:t.file),this.low?2:6)))
  ]);
  this.pictures=new Map(doc.textures.map((item,j)=>[item.name,maps[j]]));
  for(const item of doc.meshes){
   const type=item.tag.split('/')[0],variant=item.mat+(['land','foliage'].includes(type)?type+(item.tag==='land/water'?'-wet':''):'');
   let mat=this.props.get(variant);
   if(!mat){
    const src=this.pictures.get(item.mat);
    const options={};if(src)options.HAS_PHOTO=1;
    if(type==='foliage')options.CANOPY=1;
    if(item.mat==='branches')options.TWIGS=1;
    if(item.tag==='land/water')options.WATER_PLANE=1;
    if(item.tag==='land/site')options.TERRAIN=1;
    mat=new T.ShaderMaterial({
     side:T.DoubleSide,defines:options,vertexShader:VERT,fragmentShader:FRAG,
     uniforms:{...this.settings,picture:{value:src||null},emission:{value:item.mat==='luminaire'?1:0},
      unshaded:{value:item.tag==='land/site'?.56:0},sliceHeight:{value:10000}}
    });
    this.props.set(variant,mat);
   }
   const g=geometry(item,raw.buffer);
   const mesh=new T.Mesh(g,mat);
   mesh.name=item.tag;mesh.matrixAutoUpdate=false;
   mesh.userData={type,levels:item.levels};mesh.updateMatrix();
   this.group.add(mesh);this.objects.push(mesh);
  }
  this.scene.updateMatrixWorld(true);
 }
 async roof(path,course){
  if(this.settings.captured.value>.5||this.pendingSky)return;
  this.pendingSky=true;
  try{
   this.settings.skyPhoto.value=await texture(path,1);
   this.settings.phase.value=course*Math.PI/180;
   this.settings.captured.value=1;
  }finally{this.pendingSky=false}
 }
 update(camera,state){
  const opt=this.settings,h=camera.position.y,fly=state.mode==='bird';
  opt.dusk.value=state.dusk?1:0;
  opt.aerial.value=fly?clamp(h/180,.0,1.):0;
  opt.rangeScale.value=1/(fly?Math.max(620,h*2.64+360):h>41?860:465);
  opt.matte.value=state.paint==='white'?.97:0;
  const detailed=state.quality===2;
  this.sky.visible=state.paint!=='points';
  this.group.visible=state.paint!=='points';
  if(!this.group.visible)return;
  const far=fly?Infinity:h>39?990:(this.low?320:610);
  for(const o of this.objects){
   const d=o.geometry.boundingBox.distanceToPoint(camera.position),k=o.userData.type;
   const tree=k==='foliage',small=k==='walkways';
   o.visible=!(tree&&!state.trees)&&d<far&&!(small&&d>305&&!detailed);
   if(!o.visible)continue;
   const i=detailed||d<(this.low?27:78)?2:d<(this.low?86:169)?1:0;
   o.geometry.setDrawRange(0,o.userData.levels[i]);
  }
 }
 hit(camera,x,y,candidates=this.objects){
  const rc=new T.Raycaster();
  rc.setFromCamera(new T.Vector2(x,y),camera);
  const items=candidates.filter(a=>a.visible&&a.userData.type!=='foliage'&&a.userData.type!=='walkways');
  const a=rc.intersectObjects(items,false)[0];if(!a)return;
  return {point:[a.point.x,-a.point.z,a.point.y],tag:a.object.name};
 }
}
