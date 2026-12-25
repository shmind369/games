"""五条大橋の舞台セット → GLB。単位m、y上、橋の進行方向=z、月と町=+x側。床の上面が y=0"""
import numpy as np,json,struct,io
from PIL import Image
rng=np.random.default_rng(11);HW=4.0;L=48.;FL=8.   # 内幅の半分, 半長, 平らな部分の半長
hh=lambda z:-2.6*np.clip((np.abs(z)-FL)/(L-FL),0,None)**1.3   # 中央は完全に水平、両端へゆるく下がる反り
class M:
    def __init__(s): s.p=[];s.n=[];s.u=[];s.i=[];s.k=0
    def add(s,p,n,u,i): s.p.append(p);s.n.append(n);s.u.append(u);s.i.append(np.asarray(i)+s.k);s.k+=len(p)
    def get(s): return np.concatenate(s.p),np.concatenate(s.n),np.concatenate(s.u),np.concatenate(s.i).ravel()
def frame(ax): return {0:np.eye(3),1:np.array([[0,1,0],[0,0,1],[1,0,0]],float),2:np.array([[0,0,1],[1,0,0],[0,1,0]],float)}[ax]
def box(m,c,size,ax=2,ch=.012,seg=1,strip=None,n=8,ppl=4.,bend=True,end=None,skip=(),tilt=0,uo=None,ppl_floor=0):
    """size=(長さ,幅,高さ)。ax=長さ方向の軸。面取りつき。UV: 長さ方向 1/ppl m、幅方向は帯1本"""
    l,w,h=size;F=frame(ax);
    if ax==0: F=np.array([[1,0,0],[0,0,1],[0,1,0]],float)  # 幅=z 高さ=y
    if ax==2: F=np.array([[0,0,1],[1,0,0],[0,1,0]],float)
    if ax==1: F=np.array([[0,1,0],[1,0,0],[0,0,1]],float)
    st=rng.integers(0,n if ppl_floor else 7) if strip is None else strip;o=rng.uniform(0,1) if uo is None else uo;c=np.asarray(c,float)
    xs=np.linspace(-l/2+ch,l/2-ch,seg+1);a,b=w/2,h/2;k=ch
    ring=[(-a+k,b),(a-k,b),(a,b-k),(a,-b+k),(a-k,-b),(-a+k,-b),(-a,-b+k),(-a,b-k)];s2=np.sqrt(.5)
    nr=[(0,1),(s2,s2),(1,0),(s2,-s2),(0,-1),(-s2,-s2),(-1,0),(-s2,s2)]
    def put(P,N,U,I):
        P=np.asarray(P,float)
        if tilt: P=P+np.array([0,0,1])*P[:,1:2]*tilt
        W=P@F+c;
        if bend: W[:,1]+=hh(W[:,2])
        m.add(W,np.asarray(N,float)@F,np.asarray(U,float),I)
    def V(q): return (st+.03+.94*np.clip(q,0,1))/n
    for j in range(8):
        if j in skip: continue
        (y0,z0),(y1,z1)=ring[j],ring[(j+1)%8];q0,q1=(0,1) if j%2==0 else (.0,.02);P=[];U=[]
        if j in(2,6) : q0,q1=.05,.95
        for x in xs: P+=[(x,y0,z0),(x,y1,z1)];U+=[(x/ppl+o,V(q0)),(x/ppl+o,V(q1))]
        I=[];[I.extend([(2*t,2*t+2,2*t+1),(2*t+1,2*t+2,2*t+3)]) for t in range(seg)];put(P,[(0,)+nr[j]]*len(P),U,I)
    e0=rng.integers(0,16)/16
    for sg in(-1,1): # 端面
        X=sg*(l/2);xi=sg*(l/2-ch);A=[(X,y*(a-k)/a if abs(y)==a else y,z*(b-k)/b if abs(z)==b else z) for y,z in ring];A=[(X,np.clip(y,-a+k,a-k),np.clip(z,-b+k,b-k)) for y,z in ring]
        if end is not None: U=[(e0+(.05+.9*(p[1]/w+.5))/16,(7+.05+.9*(p[2]/h+.5))/8) for p in A]
        else: U=[(xi/ppl+o,V(p[1]/w+.5)) for p in A]
        I=[(0,t,t+1) if sg<0 else (0,t+1,t) for t in range(1,7)];put(A,[(sg,0,0)]*8,U,I)
        for j in range(8):
            y0,z0=ring[j];y1,z1=ring[(j+1)%8];P=[(xi,y0,z0),(xi,y1,z1),A[j],A[(j+1)%8]];N=np.array([sg,nr[j][0],nr[j][1]],float);N/=np.linalg.norm(N);I=[(0,2,1),(1,2,3)] if sg>0 else [(0,1,2),(1,3,2)];put(P,[N]*4,[(xi/ppl+o,V(.01)),(xi/ppl+o,V(.02)),(X/ppl+o,V(.01)),(X/ppl+o,V(.02))],I)
def hull(m,c,size,ax,t=.006,seg=1,bend=True): # 輪郭線用: 一回り大きい箱を裏返す
    l,w,h=[q+2*t for q in size];F={0:np.array([[1,0,0],[0,0,1],[0,1,0]],float),2:np.array([[0,0,1],[1,0,0],[0,1,0]],float),1:np.array([[0,1,0],[1,0,0],[0,0,1]],float)}[ax]
    xs=np.linspace(-l/2,l/2,seg+1);R=[(-w/2,h/2),(w/2,h/2),(w/2,-h/2),(-w/2,-h/2)];P=np.array([(x,)+r for x in xs for r in R]);I=[]
    for s in range(seg):
        for j in range(4): a,b=4*s+j,4*s+(j+1)%4;I+=[(a,b,a+4),(b,b+4,a+4)]
    e=4*seg;I+=[(0,2,1),(0,3,2),(e,e+1,e+2),(e,e+2,e+3)];det=np.linalg.det(F);W=P@F+np.asarray(c,float)
    if det<0: I=[t[::-1] for t in I]
    if bend: W[:,1]+=hh(W[:,2])
    m.add(W,np.tile([0,1.,0],(len(P),1)),np.zeros((len(P),2)),I)
def lathe(m,c,prof,n=28,uv=(0,1),inv=False):
    prof=np.array(prof,float);k=len(prof);T=np.linspace(0,2*np.pi,n+1);d=np.gradient(prof,axis=0);N2=np.stack([d[:,1],-d[:,0]],1);N2=-N2/np.linalg.norm(N2,axis=1)[:,None];N2=-N2
    P=[(c[0]+r*np.sin(t),c[1]+y,c[2]+r*np.cos(t)) for r,y in prof for t in T];N=[(a*np.sin(t),b,a*np.cos(t)) for a,b in N2 for t in T];U=[(uv[0]+t/2/np.pi*.2,(uv[1]+.05+.9*j/(k-1))/8) for j in range(k) for t in T]
    I=[];[I.extend([(j*(n+1)+i,j*(n+1)+i+1,(j+1)*(n+1)+i),(j*(n+1)+i+1,(j+1)*(n+1)+i+1,(j+1)*(n+1)+i)]) for j in range(k-1) for i in range(n)]
    I=np.array(I);W=np.array(P);W[:,1]+=hh(W[:,2])*0+hh(np.full(len(W),c[2]));m.add(W,np.array(N),np.array(U),I[:,::-1] if inv else I)
# ---------------------------------------------------------------- 床
fl=M();nail=M();nr_=26;pw=2*HW/nr_;TH=.075;JO=2.0  # 根太の間隔
for r in range(nr_):
    x=-HW+pw*(r+.5);z=-L-[0,2,0,2][r%4]*.5-rng.integers(0,2)*2.
    while z<L:
        ln=JO*rng.choice([1,2,2,2]);z0,z1=max(z,-L),min(z+ln,L);z+=ln
        if z1-z0<.3: continue
        far=min(abs(z0),abs(z1))>FL-2;y=rng.normal(0,.0014);w=pw-rng.uniform(.006,.011)
        box(fl,(x,-TH/2+y,(z0+z1)/2),(z1-z0-.006,w,TH),2,.006,max(1,int((z1-z0)/1)) if far else 1,skip=(3,4,5),tilt=rng.normal(0,.004),ppl_floor=1)
        for zz in [z0+.09,z1-.09]+[q for q in np.arange(np.ceil(z0/JO)*JO,z1,JO) if q-z0>.5 and z1-q>.5]:
            for s in(-1,1):
                a=np.linspace(0,2*np.pi,9)[:-1]+rng.uniform(0,1);cx,cz=x+s*pw*.30+rng.normal(0,.004),zz+rng.normal(0,.006);R=.0085;yy=y+.0032+float(hh(np.array(cz)))
                near=int(abs(cz)<FL+1);P=[(cx,yy+.0012,cz)]+[(cx+R*.72*np.sin(t),yy,cz+R*.72*np.cos(t)) for t in a]+[(cx+R*1.15*np.sin(t),yy-.006,cz+R*1.15*np.cos(t)) for t in a]
                N=[(0,1,0)]+[(.4*np.sin(t),.9,.4*np.cos(t)) for t in a]+[(.8*np.sin(t),.6,.8*np.cos(t)) for t in a];I=[(0,1+i,1+(i+1)%8) for i in range(8)]+[t for _ in range(near) for i in range(8) for t in((1+i,9+i,1+(i+1)%8),(1+(i+1)%8,9+i,9+(i+1)%8))];q=17 if near else 9;nail.add(np.array(P)[:q],np.array(N)[:q],np.zeros((q,2)),I)
under=M();box(under,(0,-.13,0),(2*L,2*HW+.1,.02),2,.002,32)  # 隙間から見える下地
# ---------------------------------------------------------------- 欄干
BAY=5.4;SUB=BAY/4;RX=HW+.02;rail={-1:M(),1:M()};rol={-1:M(),1:M()};posts=np.arange(-8,9)*BAY
for sd in(-1,1):
    m,o=rail[sd],rol[sd];X=sd*RX
    for z in posts:
        box(m,(X,.62,z),(1.36,.25,.25),1,.016,bend=True,end=1);hull(o,(X,.62,z),(1.36,.25,.25),1)
        s=rng.integers(0,7);lathe(m,(X,1.30,z),[(.10,0),(.108,.012),(.100,.03),(.088,.045),(.082,.06)]+[(.132*np.sin(t),.175-.132*np.cos(t)) for t in np.linspace(.66,np.pi-.001,18)],uv=(rng.uniform(),s))
        lathe(o,(X,1.30,z),[(.115,-.004),(.115,.03),(.095,.05)]+[(.138*np.sin(t),.175-.138*np.cos(t)) for t in np.linspace(.7,np.pi-.001,14)],20,inv=True)
    for b in range(16):
        z=(posts[b]+posts[b+1])/2;sg=1 if abs(z)<FL-3 else 6;ln=BAY-.25+.02
        for y,w,h in((1.03,.19,.17),(.61,.105,.115),(.115,.23,.22)): box(m,(X,y,z),(ln,w,h),2,.013 if w>.15 else .010,sg);hull(o,(X,y,z),(ln-.02,w,h),2,.006,sg)
        for k in(1,2,3):
            zz=posts[b]+k*SUB;box(m,(X,.585,zz),(.74,.135,.15),1,.010);hull(o,(X,.585,zz),(.70,.135,.15),1)
# ---------------------------------------------------------------- 橋げた・橋脚
st=M();so=M()
for x in(-HW-.02,-HW/2,0,HW/2,HW+.02):
    for b in range(16): z=(posts[b]+posts[b+1])/2;box(st,(x,-.40,z),(BAY-.01,.30,.46),2,.02,6);abs(x)>HW and hull(so,(x,-.40,z),(BAY,.30,.46),2,.012,6)
for z in np.arange(-L+1,L,JO): box(st,(0,-.70,z),(2*HW+1.0,.16,.16),0,.012,end=1)
WY=-5.2
for z in posts[1:-1:2]:
    y0=float(hh(np.array(z)))
    box(st,(0,-.98,z),(2*HW+1.7,.52,.42),0,.03,end=1);hull(so,(0,-.98,z),(2*HW+1.7,.52,.42),0,.014)
    for x in(-3.5,0,3.5): h=6.2;box(st,(x,-1.19-h/2,z),(h,.78,.78),1,.05);hull(so,(x,-1.19-h/2,z),(h,.78,.78),1,.014)
    box(st,(0,-2.9,z),(2*HW+.8,.20,.34),0,.02,end=1);hull(so,(0,-2.9,z),(2*HW+.8,.20,.34),0,.012)
# ---------------------------------------------------------------- 水面・遠景・空
wt=M();g=np.linspace(-1,1,33);P=[];[P.append((300*a*abs(a)**.6,WY,300*b*abs(b)**.6)) for a in g for b in g];I=[t for i in range(32) for j in range(32) for t in((i*33+j,i*33+j+1,(i+1)*33+j),(i*33+j+1,(i+1)*33+j+1,(i+1)*33+j))];P=np.array(P);wt.add(P,np.tile([0,1.,0],(len(P),1)),P[:,[0,2]]/12,I)
def arc(m,R,a0,a1,y0,y1,n): # 内側を向いた円筒。角度0=+x、a>0 は -z 側が画面左→ u は画面の左から右
    T=np.radians(np.linspace(a0,a1,n+1));P=[];U=[];N=[]
    for i,t in enumerate(T):
        for v,y in((1,y0),(0,y1)): P.append((R*np.cos(t),y,R*np.sin(t)));U.append((i/n,v));N.append((-np.cos(t),0,-np.sin(t)))
    I=[t for i in range(n) for t in((2*i,2*i+2,2*i+1),(2*i+1,2*i+2,2*i+3))];m.add(np.array(P),np.array(N),np.array(U),I)
town=M();R=150;w=np.radians(128)*R;H=w*1024/7168;arc(town,R,-64,64,WY-H*.055,WY+H*.945,48)
hills=M();R2=165;w=np.radians(260)*R2;H2=w*1024/6144*.62;arc(hills,R2,50,310,WY-H2*.09,WY+H2*.91,64)
dome=M();n,k=48,24;P=[];U=[]
for j in range(k+1):
    e=np.radians(-20+110*j/k)
    for i in range(n+1): a=2*np.pi*i/n;P.append((400*np.cos(e)*np.cos(a),400*np.sin(e),400*np.cos(e)*np.sin(a)));U.append((i/n,1-j/k))
I=[t for j in range(k) for i in range(n) for t in((j*(n+1)+i,j*(n+1)+i+1,(j+1)*(n+1)+i),(j*(n+1)+i+1,(j+1)*(n+1)+i+1,(j+1)*(n+1)+i))];P=np.array(P);dome.add(P,-P/400,np.array(U),I)
def hexc(s):return np.array([int(s[i:i+2],16) for i in(0,2,4)],float)
el=np.linspace(90,-20,512);sky=np.stack([np.interp(el,[-20,0,4,11,22,45,90],[hexc(c)[q] for c in('34508b','4f6fb0','4463a2','2c457c','1d2f5b','131d3c','0d142b')]) for q in range(3)],1);sk=np.repeat(sky[:,None],8,1)+np.random.default_rng(0).uniform(-.5,.5,(512,8,1));Image.fromarray(np.clip(sk,0,255).astype(np.uint8)).save('tex/sky.png')
quad=lambda w,h:(lambda m:(m.add(np.array([(-w/2,-h/2,0),(w/2,-h/2,0),(-w/2,h/2,0),(w/2,h/2,0)],float),np.tile([0,0,1.],(4,1)),np.array([(0,1),(1,1),(0,0),(1,0)],float),[(0,1,2),(1,3,2)]),m)[1])(M())
# ================================================================ GLB書き出し
C=json.load(open('stage.json'));B=bytearray();J=dict(asset=dict(version='2.0',generator='gojo-stage'),scene=0,scenes=[dict(name='GojoBridge',nodes=[0])],nodes=[dict(name='GojoBridge_Set',children=[])],meshes=[],materials=[],textures=[],images=[],samplers=[dict(magFilter=9729,minFilter=9987,wrapS=10497,wrapT=33071)],accessors=[],bufferViews=[],cameras=[],extensionsUsed=['KHR_lights_punctual','KHR_materials_unlit'],extensions=dict(KHR_lights_punctual=dict(lights=[])))
def bv(d,t=None):
    while len(B)%4:B.append(0)
    v=dict(buffer=0,byteOffset=len(B),byteLength=len(d));B.extend(d)
    if t:v['target']=t
    J['bufferViews'].append(v);return len(J['bufferViews'])-1
def ac(a,ty,ct,t,mm=False):
    x=dict(bufferView=bv(a.tobytes(),t),componentType=ct,count=len(a) if ty!='SCALAR' else a.size,type=ty)
    if mm:x['min']=a.min(0).tolist();x['max']=a.max(0).tolist()
    J['accessors'].append(x);return len(J['accessors'])-1
def tex(f):
    d=open(f,'rb').read();J['images'].append(dict(name=f.split('/')[-1],bufferView=bv(d),mimeType='image/png' if f.endswith('png') else 'image/jpeg'));J['textures'].append(dict(sampler=0,source=len(J['images'])-1));return len(J['textures'])-1
def mat(n,t=None,col=(1,1,1),a=None,unlit=False,dbl=False,rough=.85):
    m=dict(name=n,pbrMetallicRoughness=dict(baseColorFactor=list(col)+[1],metallicFactor=0,roughnessFactor=rough))
    if t:m['pbrMetallicRoughness']['baseColorTexture']=dict(index=tex(t))
    if a:m['alphaMode']=a
    if unlit:m['extensions']=dict(KHR_materials_unlit={})
    if dbl:m['doubleSided']=True
    J['materials'].append(m);return len(J['materials'])-1
def node(n,par=0,**k):
    J['nodes'].append(dict(name=n,**k));i=len(J['nodes'])-1;J['nodes'][par].setdefault('children',[]).append(i);return i
def mesh(n,m,mt,par=0,**k):
    p,nn,u,i=m.get();p=p.astype(np.float32)
    f=i.reshape(-1,3);g=np.cross(p[f[:,1]]-p[f[:,0]],p[f[:,2]]-p[f[:,0]])  # 面の向きを法線にそろえる(輪郭線は除く)
    if 'Outline' not in n: fl_=(g*nn[f].sum(1)).sum(1)<0;f=f.copy();f[fl_]=f[fl_][:,::-1]
    J['meshes'].append(dict(name=n,primitives=[dict(attributes=dict(POSITION=ac(p,'VEC3',5126,34962,True),NORMAL=ac((nn/np.maximum(np.linalg.norm(nn,axis=1,keepdims=True),1e-9)).astype(np.float32),'VEC3',5126,34962),TEXCOORD_0=ac(u.astype(np.float32),'VEC2',5126,34962)),indices=ac(f.astype(np.uint32).ravel(),'SCALAR',5125,34963),material=mt)]));print(n,len(f),p.min(0).round(2),p.max(0).round(2));return node(n,par,mesh=len(J['meshes'])-1,**k)
lin=lambda s:[round(float((v/255)**2.2),4) for v in hexc(s)]
mF=mat('Floor','tex/floor.jpg');mB=mat('Beam','tex/beam.jpg',col=(.50,.49,.56));mN=mat('Nail',col=lin('3a3a48'),rough=.5);mU=mat('Under',col=lin('14151f'));mO=mat('Outline',col=lin('0f0e16'),unlit=True)
br=node('Bridge');mesh('Bridge_Floor',fl,mF,br);mesh('Bridge_Nails',nail,mN,br);mesh('Bridge_Under',under,mU,br)
for sd,n in((1,'Moonside'),(-1,'Nearside')): q=node('Railing_'+n,br);mesh('Railing_'+n+'_Wood',rail[sd],mB,q);mesh('Railing_'+n+'_Outline',rol[sd],mO,q)
mesh('Bridge_Structure',st,mB,br);mesh('Bridge_Structure_Outline',so,mO,br)
mesh('Water',wt,mat('Water',col=lin('2a4580'),rough=.15))
bk=node('Backdrop');mesh('Backdrop_Town',town,mat('Town','tex/town.png',a='BLEND',unlit=True),bk);mesh('Backdrop_Hills',hills,mat('Hills','tex/hills.png',a='BLEND',unlit=True),bk);mesh('Sky',dome,mat('Sky','tex/sky.png',unlit=True))
g_=np.zeros((256,256,4));yy,xx=np.mgrid[0:256,0:256]/255;g_[...,:3]=hexc('5474b4');g_[...,3]=255*np.clip(1-abs(xx*2-1)**3,0,1)*np.where(yy<.68,(yy/.68)**2.2,1)*np.clip((1-yy)/.12,0,1);Image.fromarray(g_.astype(np.uint8)).save('tex/mist.png')
mm=mat('Mist','tex/mist.png',a='BLEND',unlit=True,dbl=True);ms=node('Mist')
for i,(z,w_,h_,y_) in enumerate([(30,46,7,.6),(38,60,11,1.6),(47,80,17,2.4)]):
    for s_ in(-1,1): mesh(f'Mist_{"PN"[s_<0]}{i}',quad(w_,h_),mm,ms,translation=[0,y_,z*s_])
def look(pos,tg,up=(0,1,0)): # -z が tg を向く四元数
    f=np.array(pos,float)-np.array(tg,float);f/=np.linalg.norm(f);r=np.cross(up,f);r/=np.linalg.norm(r);u=np.cross(f,r);m=np.stack([r,u,f],1)
    from scipy.spatial.transform import Rotation as Ro;return [float(v) for v in Ro.from_matrix(m).as_quat()]
def sph(az,el,R): a,e=np.radians(az),np.radians(el);return np.array([R*np.cos(e)*np.cos(a),R*np.sin(e),R*np.cos(e)*np.sin(a)])
D=C['defaults'];mo=D['moon'];p=sph(mo['az'],mo['el'],360);s=2*360*np.tan(np.radians(mo['size']/2));mn=node('Moon',translation=p.tolist(),rotation=look(p,2*p));mesh('Moon_Halo',quad(1,1),mat('Moon_Halo','tex/halo.png',a='BLEND',unlit=True,dbl=True),mn,scale=[s*4,s*4,1],translation=[0,0,-1.]);mesh('Moon_Disc',quad(1,1),mat('Moon','tex/moon.png',a='BLEND',unlit=True,dbl=True),mn,scale=[s,s,1])
cl=node('Clouds');cm=[mat(f'Cloud{i}',f'tex/cloud{i}.png',a='BLEND',unlit=True,dbl=True) for i in range(5)]
for i,(t,az,el_,w_,fx) in enumerate(C['clouds']): p=sph(az,el_,320);mesh(f'Cloud_{i:02d}',quad(1,.5),cm[t],cl,translation=p.tolist(),rotation=look(p,2*p),scale=[w_*fx,w_,1])
LT=node('Lights');Ls=J['extensions']['KHR_lights_punctual']['lights']
for n,(az,el_,I_,c) in {'Key_Moon':(D['light']['az'],D['light']['el'],D['light']['key'],D['light']['keyColor']),'Rim':(D['light']['az']+D['light']['rimAz'],20,D['light']['rim'],D['light']['rimColor'])}.items(): Ls.append(dict(name=n,type='directional',color=lin(c[1:]),intensity=I_));p=sph(az,el_,30);node('Light_'+n,LT,translation=p.tolist(),rotation=look(p,(0,0,0)),extensions=dict(KHR_lights_punctual=dict(light=len(Ls)-1)))
CM=node('Cameras')
for c in C['cuts']:
    for k in'AB':
        if k not in c: continue
        q=c[k];J['cameras'].append(dict(name=f"Cam_{c['id']}_{k}",type='perspective',perspective=dict(yfov=float(np.radians(q['fov'])),aspectRatio=16/9,znear=.05,zfar=900)));node(f"Cam_{c['id']}_{k}",CM,camera=len(J['cameras'])-1,translation=q['pos'],rotation=look(q['pos'],q['at']))
MK=node('Marks')
for n,q in C['marks'].items(): a=np.radians(q[3]);node('Mark_'+n,MK,translation=q[:3],rotation=[0,float(np.sin(a/2)),0,float(np.cos(a/2))])
while len(B)%4:B.append(0)
J['buffers']=[dict(byteLength=len(B))];j=json.dumps(J,separators=(',',':'),ensure_ascii=False).encode();j+=b' '*(-len(j)%4);open('GojoBridge_Set.glb','wb').write(struct.pack('<4sII',b'glTF',2,28+len(j)+len(B))+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(B),b'BIN\0')+bytes(B));print(28+len(j)+len(B))
