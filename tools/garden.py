"""Build the small procedural art garden used by the static Foldwalk example.

All geometry, silhouettes, surface colours, routes and camera poses originate here.
Use python tools/garden.py for the entire demo. For quick checks add --stills.
"""
import os,sys,time,math,gzip,json,argparse,hashlib,subprocess
from pathlib import Path
from functools import lru_cache
from collections import defaultdict
import numpy as np
import cv2
from embreex import rtcore_scene
from embreex.mesh_construction import TriangleMesh

R=Path(__file__).resolve().parents[1]/'docs'
D=R/'data'
M=R/'model'
B=R/'media'
for folder in (D,M,B/'views',B/'thumbs',B/'desktop'):
    folder.mkdir(parents=True,exist_ok=True)
cv2.setNumThreads(1)
rng=np.random.default_rng(28)
def put(path,data):
    path.write_text(json.dumps(data,separators=(',',':'),ensure_ascii=False,allow_nan=False),'utf8')
def unit(v):return v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-8)
def colour(s):return [int(s[i:i+2],16)for i in (0,2,4)]
def box(x,y,w,d):
    return [[x-w/2,y-d/2],[x+w/2,y-d/2],[x+w/2,y+d/2],[x-w/2,y+d/2]]
def xyz(x,y,z):return np.array([x,y,z],dtype=float)
def ring(x,y,z,r,i,n):
    a=i*math.tau/n
    return xyz(x+r*math.cos(a),y+r*math.sin(a),z)
def circle(x,y,r,n=48):
    return [list(ring(x,y,0,r,i,n)[:2])for i in range(n)]
walls=[];trunks=[];shape=defaultdict(list);roofs=[];grass=[];roads=[];marks=[]
def face(name,c,*p):
    q=np.asarray(p)
    for i in range(1,len(q)-1):
        tri=q[[0,i,i+1]]
        if np.linalg.norm(np.cross(tri[1]-tri[0],tri[2]-tri[0]))>1e-8:
            shape[name].append((tri,colour(c)))
def rectangular(name,col,p,u,v,w):
    a,b,c,d=p-u-v-w,p+u-v-w,p+u+v-w,p-u+v-w
    e,f,g,h=[v+2*w for v in (a,b,c,d)]
    for quad in [(a,d,c,b),(e,f,g,h),(a,b,f,e),(d,h,g,c),(b,c,g,f),(a,e,h,d)]:
        face(name,col,*quad)
def tile(name,c,x,y,z,width,depth,dz,angle=0):
    a=math.radians(angle);u=xyz(math.cos(a),math.sin(a),0);v=xyz(-u[1],u[0],0)
    rectangular(name,c,xyz(x,y,z),u*width*.5,v*depth*.5,xyz(0,0,dz*.5))
def beam(name,c,a,b,w,h=None):
    a=np.asarray(a);b=np.asarray(b);v=unit(b-a)
    u=unit(np.cross([0,0,1]if abs(v[2])<.95 else[0,1,0],v))
    rectangular(name,c,(a+b)/2,u*w*.5,np.cross(v,u)*(h or w)*.5,(b-a)/2)
def drum(name,c,x,y,z,r,R,h,n=24):
    for i in range(n):
        a,b=ring(x,y,z,r,i,n),ring(x,y,z,r,i+1,n)
        e,f=ring(x,y,z+h,R,i,n),ring(x,y,z+h,R,i+1,n)
        face(name,c,a,b,f,e)
        face(name,c,e,f,xyz(x,y,z+h));face(name,c,b,a,xyz(x,y,z))
def crown(name,c,p,size,n=8):
    # Faceted canopy, made of a closed ring with slanted bands.
    for j in range(5):
        def edge(i,h):
            lat=h*math.pi/5-math.pi/2
            r=math.cos(lat)
            return np.asarray(p)+ring(0,0,math.sin(lat),r,i+.34*h,n)*size
        for i in range(n):face(name,c,edge(i,j),edge(i+1,j),edge(i+1,j+1),edge(i,j+1))
def panel(key,title,x,y,width,depth,h,go,skin='plain'):
    roofs.append(dict(id=key,name=title,r=box(x,y,width,depth),height=h,base=0,go=go,skin=skin))
    marks.append([x,y,title,go,1])
def wall(x,y,w,d):walls.append((x,y,w,d))
def tree(x,y,h,tint):
    stem='foliage/orchard';p=xyz(x,y,0)
    tone=('#a88d66'if tint==1 else '#7c6752')[1:]
    drum(stem,tone,x,y,0,h*.039,h*.022,h*.76,7)
    trunks.append((x,y,.19))
    palette=[['408978','84b283','579670','65985a'],['cb6135','e5a435','d47329','ed8647'],['166e67','658a47','4b865d','27866b']][tint]
    for j in range(4):
        angle=j*2.35+h
        b=p+xyz(.18*math.sin(angle),.18*math.cos(angle),.58+.087*j)*h
        beam(stem,tone,p+xyz(0,0,h*.31),b,.035*h)
        crown(stem,palette[j],b,np.array([.217,.195,.255])*h)
def south_arcade():
    name='garden/ribbon'
    # Repeated vermilion portals sweep from a tall entry to a low overlook.
    for i in range(19):
        x=-9.25+i*.82
        z=3.35+.82*math.cos(i*.40)+.47*math.sin(i*.3)
        st='d94924'if i%2 else 'bb3a21'
        for side in (-1,1):
            y=-8+2.42*side
            foot=xyz(x,y,0);top=xyz(x,y+side*.35,z)
            beam(name,st,foot,top,.15,.27)
            wall(x,y,.35,.61)
            tile(name,'553528',x,y,.13,.36,.54,.26)
        beam(name,'ed5b2c',xyz(x,-10.91,z),xyz(x,-5.09,z),.16,.28)
        for j in (0,1):
            y=-9.45+j*2.9
            tile(name,'ec9a49',x,y,z+.14,.125,2.91,.05)
            tile(name,'fde6ae',x,y,z-.17,.08,1.37,.08)
    for y in (-9.74,-6.26):
        for i in range(18):
            def at(t):return xyz(-9.25+t*.82,y,3.35+.82*math.cos(t*.40)+.47*math.sin(t*.30)+.2)
            beam(name,'581f25',at(i),at(i+1),.064,.112)
    for i in range(26):
        x=-11.55+i*.709
        tile('walkways/sand','e4ceaa'if i%2 else 'eedabc',x,-8,.009,.694,4.43,.018)
    panel('ribbon','朱廊',-2.,-8,15.7,5.2,4.55,'ribbon','yellow')
def island():
    # A tapered observatory with an open lantern above a jade drum.
    n='garden/lantern';x=-3.6;y=1.62
    t=lambda col,z,r,h,rr=None:drum(n,col,x,y,z,r,rr if rr is not None else r,h,64)
    t('d6cfb2',-.18,4.1,.59);t('a8aa94',.40,3.88,.22)
    t('22515c',.62,3.17,4.22,3.64);t('d8c29c',4.83,3.99,.25)
    for z in (1.11,2.16,3.2,4.24):t('90b8ae',z,3.18+(z-.6)*.115,.092)
    for i in range(56):
        a=ring(x,y,.61,3.2,i,56)
        b=ring(x,y,4.84,3.72,i+1,56)
        beam(n,'efd8ad',a,b,.098,.12)
    t('fcf4cd',5.06,4.21,.23,3.82)
    t('8e6238',5.26,2.18,2.73,1.82)
    for i in range(28):
        a=ring(x,y,5.25,3.37,i,28)
        b=ring(x,y,8.25,2.72,i+2,28)
        beam(n,'fcbb41',a,b,.22,.22)
    t('f9edcc',8.15,3.02,.27,2.91)
    t('317873',8.42,3.17,1.28,.46)
    t('ffbb50',9.69,.53,.31,.31)
    t('f69d2f',9.98,.12,1.54,.093)
    crown(n,'ffba39',xyz(x,y,11.52),np.ones(3)*.265)
    roofs.append(dict(id='lantern',name='照水塔',r=circle(x,y,4.1),height=11.81,base=0,go='lantern',skin='lib'))
    marks.append([x,y,'照水塔','lantern',0])
def gallery():
    n='garden/hall';x=16.2;y=2
    tile(n,'23767c',x,y,2.45,7.5,17,4.9)
    wall(x,y,7.5,17)
    for j in range(6):
        t=-5.3+j*2.95
        for i in range(4):
            tile(n,'1c394a',12.40,t+.64*i-.9,2.26,.14,.61,4.13)
        for ix in (-1,1):
            yz=t+ix*1.37
            a=xyz(10.91,yz,0);b=xyz(10.46,t,5.18)
            beam(n,'e9e1cf',a,b,.32)
            wall(10.9,yz,.38,.38)
        for i in range(8):
            w=xyz(10.1+i*1.405,t-1.475,5.015)
            v=xyz(10.1+i*1.405,t,5.98)
            end=xyz(10.1+i*1.405,t+1.475,5.015)
            beam(n,'e7bf7b',w,v,.115);beam(n,'e7bf7b',v,end,.115)
            if i:
                u=xyz(1.405,0,0)
                face(n,'fcf3d6',w-u,w,v,v-u);face(n,'e4dcc1',v-u,v,end,end-u)
        tile(n,'fceac6',12.21,t+1.33,2.46,.83,.16,4.92)
    panel('hall','折顶馆',x,y,8,17,6,'sails','glass')
def wheel():
    n='garden/dial';x=5;y=14.65
    drum(n,'b5b297',x,y,0,2.62,2.6,.39)
    trunks.append((x,y,2.62))
    for j in range(48):
        def point(k):
            t=math.tau*k/48
            return xyz(x+math.sin(t)*2.53,y+math.sin(t)*1.18,3.27+math.cos(t)*2.8)
        beam(n,'f0a919'if j%3 else 'ea701e',point(j),point(j+1),.51,.54)
        if j%2==0:
            beam(n,'c2823e',point(j),xyz(x,y,3.27),.035)
    crown(n,'dc4b1c',xyz(x,y,3.27),xyz(.61,.61,.61),12)
    for dx in [-2.15,2.15]:
        beam(n,'6d5239',xyz(x+dx,y,.38),xyz(x,y,3.27),.16,.19)
    panel('dial','晨光轮',x,y,5.8,2.6,6.4,'dial')

def plant():
    # Quiet meadow with rounded crowns, water lilies and stepped seats.
    tile('land/site','95b078',0,0,-.36,118,93,.56)
    tile('land/water','559fa3',-3.,1.95,-.056,17,13.1,.031)
    wall(-3.,1.95,17.1,13.15)
    grass.append(dict(kind='lake',r=box(-3.,1.95,17.1,13.15)))
    for x,y,w,d in [(-3.,-4.66,17.44,.24),(-3.,8.60,17.44,.24),(-11.61,1.96,.24,13.3),(5.62,1.96,.24,13.3)]:
        tile('walkways/rim','e6dab8',x,y,.038,w,d,.225)
    for _ in range(288):
        x=rng.uniform(-11.41,5.49);y=rng.uniform(-4.51,8.45)
        if math.hypot(x+3.6,y-1.62)<4.3:continue
        if _%4:
            tile('garden/ripple','77bdba'if _%5 else '9ed5c8',x,y,-.034,rng.uniform(.19,.7),.047,.012)
        else:
            r=rng.uniform(.09,.3)
            drum('garden/ripple','56855b',x,y,-.038,r,r,.029,7)
            if _%12==0:crown('garden/ripple','e4956d',xyz(x,y,.012),xyz(.06,.06,.07),5)
    route=[[-19,-8],[8,-8],[8,11],[0,11],[-14,11],[-14,-8]]
    roads.append(dict(kind='path',r=route,w=4.4))
    for x,y,w,d in [(-5.4,-8.,30.,4.8),(8.11,1.,4.7,23.2),(-3.77,11.,23.74,4.41),(-14.2,1.,4.4,17.8)]:
        tile('walkways/stone','d5c5ae',x,y,-.04,w,d,.078)
    for i in range(16):
        t=-8+i*1.36
        for j in (0,1):
            tile('walkways/sand','f7dcb1' if (i+j)%2 else 'eedabc',7.01+2.18*j,t,.009,2.153,1.32,.018)
    for i in range(25):
        tile('walkways/sand','edd6ac',-11.97+.771*i,11,.013,.755,4.19,.026)
    # An open bandstand with a finished back and layered seats.
    for j in range(6):
        tile('garden/tiers','f4d9ac',-9,13.9+j*.78,.135+j*.13,11-j*.46,.8,.30+j*.26)
        tile('garden/tiers','ba6647',-9,13.9+j*.78,.3+j*.26,11.1-j*.46,.82,.064)
    wall(-9,15.85,11.1,4.9)
    panel('tiers','阶台',-9,15.87,11,4.78,1.71,'stage')
    for side in (-1,1):
        for j in range(4):
            t=-11.2+side*j*2.12
            tile('garden/bench','a76e4a',t,-11.7,.43,1.84,.58,.14)
            wall(t,-11.7,1.93,.61)
            for d in (-.74,.74):tile('garden/bench','3b625d',t+d,-11.7,.2,.09,.46,.4)
    for a in range(29):
        t=a*math.tau/29
        x=26*math.cos(t);y=21*math.sin(t)
        tree(x,y,rng.uniform(4.3,9.6),int(rng.choice([0,2,2,0,1])))
    for i in range(8):
        tree(-20.1,-12.5+3.9*i,rng.uniform(4.7,7.7),[2,0,1,0][i%4])
        if i<6:tree(9.7-i*5.1,-14.2,4.9+i*.36,i%3)
    for x,y,r in [(10.8,-10.35,5.7),(12.3,12.2,6.9),(1.6,15.3,6.6),(-17.2,14.61,6.9),(-16.2,-3.9,6.5)]:
        tree(x,y,r,0 if x<4 else 1)
    # Slender bronze lights line the edge.
    for x,y in [(-12.2,-4.7),(-12.2,8.6),(5.54,8.9),(5.83,-4.93),(-.86,-4.93),(-7.1,-4.93)]:
        drum('garden/light','4a3b34',x,y,0,.064,.051,2.7,8)
        drum('luminaire/lamp','ffe2a1',x,y,2.7,.21,.18,.53,12)
        drum('garden/light','4a3b34',x,y,3.23,.29,.03,.16,12)
        trunks.append((x,y,.12))
    for j in range(50):
        t=math.tau*j/50
        r=47+3*math.sin(8*t);x=r*math.cos(t);y=.89*r*math.sin(t)
        colour='97b2ab' if j%3 else 'a6bdac'
        z=11+4*math.sin(3*t)+1.55*math.sin(11*t)
        drum('hills/grove',colour,x,y,-1,9,1.3,z,7)
    grass.extend([dict(kind='grove',r=box(0,-15.5,41,5.1)),dict(kind='grove',r=box(-19,2,4.7,31))])

def construct():
    south_arcade();gallery();island();wheel();plant()
    verts=[];pigments=[];span={}
    for name,group in shape.items():
        start=len(verts)
        for xyz_,rgb in group:verts.append(xyz_);pigments.append(rgb)
        span[name]=slice(start,len(verts))
    triangles=np.stack(verts).astype('f')
    normal=unit(np.cross(triangles[:,1]-triangles[:,0],triangles[:,2]-triangles[:,0]))
    albedo=np.array(pigments,dtype='f')/255.
    return triangles,normal,albedo,span
def setup():
    global tri,normal,albedo,span,scene,mesh,light,sun,shades
    tri,normal,albedo,span=construct()
    print('triangles',len(tri),flush=True)
    scene=rtcore_scene.EmbreeScene()
    ix=np.arange(len(tri)*3,dtype='i').reshape(-1,3)
    mesh=TriangleMesh(scene,tri.reshape(-1,3),ix)
    sun=unit(np.array([-.625,-.441,.728],dtype='f'))
    def sample(weights):
        pos=np.einsum('ijk,j->ik',tri,weights).astype('f')
        origin=pos+normal*.003+sun*.003
        ids=scene.run(origin,np.tile(sun,(len(tri),1)))
        return (ids<0).astype('f')
    light=np.stack([sample(w) for w in [(.86,.07,.07),(.07,.86,.07),(.07,.07,.86)]],axis=1)
    diff=np.maximum(0,normal@sun)
    sky=.5+.5*normal[:,2]
    shade=(.32+.36*sky[:,None])*np.array([.818,.91,1.091])
    day=.90*diff[:,None]*np.array([1.03,.926,.764])
    # Flat stylised colours with one hard-edged shadow ray per visible point.
    shades=np.empty((2,len(tri)+1,3),'u1')
    for j in (0,1):
        lit=np.clip(albedo*np.sqrt(shade+j*day)*1.035,0,1)
        shades[j,:-1]=np.rint(255*lit)
        shades[j,-1]=[170,207,222]

def package():
    chunks=bytearray()
    def pack(buffer):
        chunks.extend(bytes(-len(chunks)%4))
        pos=len(chunks);chunks.extend(buffer.tobytes());return pos
    records=[]
    for tag,q in span.items():
        p=tri[q].reshape(-1,3)[:,[0,2,1]].copy();p[:,2]*=-1
        n=np.repeat(normal[q][:,[0,2,1]],3,axis=0);n[:,2]*=-1
        lo=p.min(0);step=np.maximum((p.max(0)-lo)/65535,1e-10)
        a=pack(np.rint((p-lo)/step).astype('<u2'))
        b=pack(np.rint(127*np.c_[n,np.full(len(p),.91)]).astype('i1'))
        pigment=np.c_[np.repeat(np.power(albedo[q],2.20),3,axis=0),light[q].ravel()]
        c=pack(np.rint(255*pigment).astype('u1'))
        t=2 if len(p)<65535 else 4
        d=pack(np.arange(len(p),dtype='<u'+str(t)))
        records.append(dict(tag=tag,mat='solid',p=a,n=b,c=c,ix=d,count=len(p),size=t,
          levels=[len(p)]*3,lo=lo.tolist(),step=step.tolist()))
    (M/'draw-raw.bin').write_bytes(chunks)
    (M/'draw.bin').write_bytes(gzip.compress(bytes(chunks),compresslevel=7,mtime=0))
    put(M/'draw.json',dict(format=1,raw='draw-raw.bin',buffer='draw.bin',length=len(chunks),
        meshes=records,textures=[],levels=[len(tri)]*3,tris=len(tri),sha256=hashlib.sha256(chunks).hexdigest()))
    put(D/'plan.json',dict(extent=[-24,-18,25,21],attribute='Foldwalk  ·  Procedural scene',
        buildings=roofs,roads=roads,areas=grass,labels=marks))

def ground(x,y):
    mask=(x>-19.19)&(x<20.42)&(y>-14)&(y<18.61)
    for u,v,w,d in walls:
        mask&=(np.abs(x-u)>w*.5+.40)|(np.abs(y-v)>d*.5+.40)
    for u,v,r in trunks:mask&=(x-u)**2+(y-v)**2>(r+.40)**2
    return mask
def nav(stops):
    x=-22+np.arange(361)*.125;y=20-np.arange(300)*.125
    inside=ground(x[None,:],y[:,None])
    tokens=[];zeros=0
    for v in inside.ravel():
        if v:
            if zeros:tokens.extend([0,zeros]);zeros=0
            tokens.append(3200)
        else:zeros+=1
    if zeros:tokens.extend([0,zeros])
    (M/'nav.bin').write_bytes(np.array(tokens,'<u2').tobytes())
    put(M/'nav.json',dict(radius=.28,height=1.78,layers=[dict(id='garden',label='地面',name='花园',kind='site',
        width=len(x),height=len(y),min=0,max=0,step=.125,origin=[-22,20],offset=0,words=len(tokens))]))
    coords=[(i,j)for i in range(-19,21)for j in range(-13,19)if ground(i,j)]
    idx=dict(zip(coords,range(len(coords))))
    edges=[]
    for p,(u,v)in enumerate(coords):
        for a,b in [(1,0),(0,1),(1,-1),(1,1)]:
            dest=(u+a,v+b)
            if dest not in idx:continue
            t=np.linspace(0,1,25)
            if not np.all(ground(u+a*t,v+b*t)):continue
            ix=np.rint((u+a*t+22)*8).astype('i');iy=np.rint((20-v-b*t)*8).astype('i')
            if not np.all(inside[iy,ix]):continue
            edges.append([p,idx[dest],round(math.hypot(a,b)*1000),1])
    marker={s['id']:idx[tuple(s['en'][:2])] for s in stops}
    arr=np.array([[100*u,100*v,0,0,1]for u,v in coords],'<i4')
    (M/'paths.bin').write_bytes(arr.tobytes()+np.array(edges,'<i4').tobytes())
    put(M/'paths.json',dict(version=1,buffer='paths.bin',vertices=len(coords),edges=len(edges),stops=marker))
    print('paths',len(coords),len(edges),marker,flush=True)

ROUTES=[
 ('0101','回廊与水岸','西堤出发，穿过朱廊，到达水岸东角。',1200,[
 (0,'begin','西堤入口',66,9,'朱廊沿着水岸延伸。拖动画面，看看右手边的金色林梢。'),
 (180,'ribbon','朱廊',81,12,'抬头看交错起伏的横梁。'),
 (360,'lantern','照水塔',12,15,'从两道柱子之间望向水面的塔影。'),
 (600,'arch','廊下',89,21,'折梁在头顶落下，前方逐渐开阔。'),
 (900,'stone','灯下石阶',-34,8,'沿水岸的石阶寻找对岸的座席。'),
 (1080,'elbow','东转角',38,8,'绕过朱廊尽头，折顶馆在右侧。')]),
 ('0102','折顶与阶台','从池畔一路向北，沿着晨光轮向西转。',1800,[
 (0,'east','池畔南端',5,6,'左侧是水面，右侧可以看见连续的折顶。'),
 (180,'sails','折顶馆',48,16,'白色屋面下，斜柱向两侧打开。'),
 (540,'water','镜池',-85,13,'转向西面，照水塔和环形栏杆隔水相望。'),
 (840,'window','檐下回望',145,12,'从另一面看玻璃幕墙与深檐。'),
 (1140,'dial','晨光轮',-42,18,'在池角向左转，轮心正好落在两根支柱之间。'),
 (1680,'stage','阶台',-60,4,'西侧阶台面朝镜池，身后是另一排树。')])]
def position(k,f):
    if k=='0101':return -12+f/60.,-8,90.
    t=np.clip((f-1040)/200.,0.,1.)
    return 8-max(f-1140,0)/60.,-8+min(1140,f)/60.,float(-90*t*t*(3.-2*t))
def data():
    chapters=[];stations=[];offset=0
    for i,(k,title,line,n,rows)in enumerate(ROUTES):
        shots=set(range(0,n,100))|{n-1}
        for f,sid,name,a,e,note in rows:
            x,y,deg=position(k,f)
            assert math.isclose(x,round(x)) and math.isclose(y,round(y))
            stations.append(dict(id=sid,name=name,k=k,f=f,floor='',note=note,tags=name,
                en=[round(x),round(y),0],az=a,el=e,base=deg))
            shots.add(f)
        shots=sorted(shots)
        chapters.append(dict(id=k,frames=n,offset=offset,title=title,line=line,meters=n//60,
            time='00:00:'+str(offset//100).zfill(2),gap=0,shots=shots))
        offset+=n
        raw=[]
        for f in range(0,n+1,20):
            x,y,deg=position(k,f)
            assert ground(x,y),(x,y)
            raw.append([round(100*x),round(100*y),0,167,round(100*deg)])
        (D/(k+'.track')).write_bytes(np.asarray(raw,'<i4').tobytes())
        put(D/(k+'.meridians.json'),[position(k,f)[2] for f in shots])
    nav(stations)
    tour=dict(title='折光园漫步',brand='折光园 · 环游',school='Foldwalk',campus='虚构场景',static=True,
       description='使用程序生成的建筑、园林和无声全景片段。两段路径全长 50 米，未引用实景照片或地理坐标。',
       landing='begin',fps=100,frames=offset,meters=50,stations=stations,chapters=chapters,
       picks=['begin','lantern','sails','dial','stage'],groups=[['ribbon','lantern','arch'],['east','sails','water','window']])
    put(D/'tour.json',tour)
    return tour

@lru_cache(maxsize=2)
def sphere(width):
    h=width//2
    a=(np.arange(width,dtype='f')+.5)*math.tau/width-math.pi
    b=math.pi/2-(np.arange(h,dtype='f')+.5)*math.pi/h
    ray=np.empty((h,width,3),'f')
    ray[...,0]=np.cos(b[:,None])*np.sin(a)
    ray[...,1]=np.cos(b[:,None])*np.cos(a)
    ray[...,2]=np.sin(b[:,None])
    return ray.reshape(-1,3)

def render(k,f,width):
    x,y,a=position(k,f);s=math.sin(math.radians(a));c=math.cos(math.radians(a))
    directions=sphere(width)
    out=np.empty((len(directions),3),np.uint8)
    mat=np.array([[c,-s,0],[s,c,0],[0,0,1]],'f')
    for i in range(0,len(directions),130048):
        ray=np.ascontiguousarray(directions[i:i+130048]@mat)
        origin=np.empty_like(ray);origin[:]=[x,y,1.67]
        hits=scene.run(origin,ray,output=1)
        ids=hits['primID'].copy()
        mask=(hits['geomID']>=0)&(ids>=0)
        sky=~mask
        ids[sky]=-1
        dist=hits['tfar'][mask]
        origin[mask]+=ray[mask]*(dist[:,None]-.0013)+.0018*sun
        visibility=scene.run(origin[mask],np.broadcast_to(sun,(len(dist),3)).copy())<0
        pix=np.empty(ray.shape,'f')
        pix[mask]=shades[visibility.astype('i'),ids[mask]]
        far=mask&(hits['tfar']>17.)
        pix[far]+=(np.array([223.,222.,192.])-pix[far])*np.clip((hits['tfar'][far,None]-17.)*.012,0,.62)
        wet=mask&(ids>=span['land/water'].start)&(ids<span['land/water'].stop)
        if wet.any():
            r=ray[wet];r[:,2]*=-1
            reflection=scene.run(origin[wet],r,output=1)
            ia=reflection['primID'].copy();ia[reflection['geomID']<0]=-1
            pix[wet]=.61*pix[wet]+.39*shades[1,ia]
        if sky.any():
            t=ray[sky]
            height=np.maximum(0,t[:,2:])**.68
            col=np.array([249.,232.,186.])+(np.array([70.,161.,196.])-[249.,232.,186.])*height
            disk=np.clip(t@sun,0.,1.)[:,None]
            pix[sky]=col+(disk**15)*np.array([52.,32.,2.])+(disk>.998)*np.array([175.,100.,61.])
        out[i:i+len(ray)]=np.clip(pix[:,::-1],0,255)
    return out.reshape(width//2,width,3)
def save(p,picture,quality):
    ok,buf=cv2.imencode('.jpg',picture,[cv2.IMWRITE_JPEG_QUALITY,quality])
    if not ok:raise OSError('Could not encode image')
    p.write_bytes(buf.tobytes())
def thumb(picture,a,e):
    x=(np.arange(416,dtype='f')-207.5)/180
    y=(116.5-np.arange(234,dtype='f'))/180
    az=math.radians(a);pitch=math.radians(e)
    s=math.sin(pitch);c=math.cos(pitch)
    u=np.arctan2(x,c-y[:,None]*s)+az
    v=np.arctan2(s+y[:,None]*c,np.hypot(x,c-y[:,None]*s))
    h,w=picture.shape[:2]
    return cv2.remap(picture,(u/math.tau+.5)*w-.5,(.5-v/math.pi)*h-.5,cv2.INTER_LINEAR,borderMode=cv2.BORDER_WRAP)
def publish(tour):
    result=dict(static=True,model=True,master=False,local=False,chapters={})
    for ch in tour['chapters']:
        k=ch['id'];shots=ch['shots']
        frames=[f for f in shots if (B/'views'/k/f'{f:06d}.jpg').is_file()]
        result['chapters'][k]=dict(desktop=(B/'desktop'/(k+'.mp4')).is_file(),mobile=False,master=False,shots=frames)
    put(D/'ready.json',result)
def images(tour,opt):
    for ch in tour['chapters']:
        k=ch['id'];d=B/'views'/k;d.mkdir(parents=True,exist_ok=True)
        for f in ch['shots']:
            stops=[s for s in tour['stations'] if (s['k'],s['f'])==(k,f)]
            if opt.preview and not stops:continue
            fn=d/f'{f:06d}.jpg'
            if opt.resume and fn.is_file():pic=cv2.imdecode(np.frombuffer(fn.read_bytes(),'u1'),1)
            else:
                pic=render(k,f,opt.width*opt.still_samples)
                if opt.still_samples>1:
                    pic=cv2.resize(pic,(opt.width,opt.width//2),interpolation=cv2.INTER_AREA)
                save(fn,pic,92)
            for s in stops:save(B/'thumbs'/(s['id']+'.jpg'),thumb(pic,s['az']-s['base'],s['el']),92)
            print('view',k,f,flush=True)
    publish(tour)
def films(tour,opt):
    start=time.monotonic()
    w=opt.video_width
    for ch in tour['chapters']:
        k=ch['id'];dest=B/'desktop'/(k+'.mp4')
        if opt.resume and dest.is_file():continue
        tmp=dest.with_suffix('.part.mp4')
        cmd=['ffmpeg','-hide_banner','-loglevel','error','-y','-f','rawvideo','-s',f'{w}x{w//2}','-pixel_format','bgr24',
             '-framerate','25','-i','pipe:0','-an','-filter_threads','1','-vf','scale=out_color_matrix=bt709,format=yuv420p',
             '-c:v','libx264','-threads','2','-g','25','-bf','2','-preset','veryfast','-crf','18','-movflags','+faststart',
             '-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709',str(tmp)]
        with subprocess.Popen(cmd,stdin=subprocess.PIPE)as encoder:
            for f in range(0,ch['frames'],4):
                raw=render(k,f,w*opt.movie_samples)
                if opt.movie_samples>1:raw=cv2.resize(raw,(w,w//2),interpolation=cv2.INTER_AREA)
                encoder.stdin.write(raw.tobytes())
                if f%100==0:print('record',k,f,'s',round(time.monotonic()-start,2),flush=True)
            encoder.stdin.close()
            if encoder.wait():raise RuntimeError('ffmpeg failed')
        tmp.replace(dest)
        publish(tour)
def main():
    a=argparse.ArgumentParser();a.add_argument('--stills',action='store_true');a.add_argument('--preview',action='store_true')
    a.add_argument('--resume',action='store_true');a.add_argument('--width',type=int,default=2560)
    a.add_argument('--video-width',type=int,default=1536)
    a.add_argument('--still-samples',type=int,choices=[1,2],default=2)
    a.add_argument('--movie-samples',type=int,choices=[1,2],default=2)
    opt=a.parse_args()
    setup();package()
    tour=data();images(tour,opt)
    if not opt.preview and not opt.stills:films(tour,opt)
if __name__=='__main__':main()
