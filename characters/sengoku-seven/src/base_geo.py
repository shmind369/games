# low-poly parts, in picture pixels: x = character's left, y up from the sole, z forward
import numpy as np
parts=[]
def add(name,V,F,paint,w,Q=None,grp='Body',Qf=None):
    V=np.array(V,float);T=[];fi=[]
    for k,f in enumerate(F):
        f=list(f);fi+=[k]*(len(f)-2)
        if len(f)==4:
            a,b,c,d=V[f]; T+= [(f[0],f[1],f[2]),(f[0],f[2],f[3])] if np.linalg.norm(a-c)<=np.linalg.norm(b-d) else [(f[0],f[1],f[3]),(f[1],f[2],f[3])]
        else: T+=[(f[0],f[i],f[i+1]) for i in range(1,len(f)-1)]
    parts.append(dict(name=name,v=V,f=np.array(T),fi=np.array(fi),paint=paint,w=w,q=np.zeros((len(V),3)) if Q is None else np.array(Q,float),grp=grp))
def orient(V,F,c=None):
    V=np.array(V,float);vol=0
    for f in F:
        for i in range(1,len(f)-1): vol+=np.dot(V[f[0]],np.cross(V[f[i]],V[f[i+1]]))
    return F if vol>0 else [tuple(reversed(f)) for f in F]
def hull(V):
    from scipy.spatial import ConvexHull
    V=np.array(V,float);h=ConvexHull(V);c=V.mean(0);return V,[tuple(t) if np.cross(V[t[1]]-V[t[0]],V[t[2]]-V[t[0]])@(V[t[0]]-c)>0 else tuple(t[::-1]) for t in h.simplices]
def loft(rings,cap=(1,1)):
    n=len(rings[0]);V=[p for r in rings for p in r];F=[]
    for i in range(len(rings)-1):
        for j in range(n): a=i*n+j;b=i*n+(j+1)%n;F.append((a,b,b+n,a+n))
    if cap[0]:F.append(tuple(range(n))[::-1])
    if cap[1]:F.append(tuple((len(rings)-1)*n+j for j in range(n)))
    return V,orient(V,F)
def sect(y,cx,hw,zf,zb,n=12,p=2.6,ph=0):
    a=np.arange(n)/n*2*np.pi+ph;s,c=np.sin(a),np.cos(a);r=1/((abs(s))**p+(abs(c))**p)**(1/p);cz,rz=(zf+zb)/2,(zf-zb)/2
    return [(cx+hw*s_*r_,y,cz+rz*c_*r_) for s_,c_,r_ in zip(s,c,r)]
def mir(V): return [(-x,y,z) for x,y,z in V]
def both(name,V,F,paint,w,**k):
    for sg,sd in((1,'Left'),(-1,'Right')):
        VV=V if sg>0 else mir(V); add(name+sd[0],VV,orient(VV,F),paint,(w[0],sd)+tuple(w[1:]) if isinstance(w,tuple) else w,**k)
def rbx(c,h,ax=None):   # box from centre, half sizes, axes
    ax=np.eye(3) if ax is None else np.array(ax,float);V=[np.array(c)+sum(s*hh*a for s,hh,a in zip(S,h,ax)) for S in((-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1))]
    F=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(2,3,7,6),(1,2,6,5),(0,4,7,3)];return V,orient(V,F)
pi=np.pi
# ------------------------------------------------ torso, neck
tr=[(276,44,42,-26),(292,45,44,-27),(303,45,44,-27),(328,49,44,-29),(346,53,42,-30),(368,53,35,-31),(383,45,26,-31),(394,30,17,-27),(401,18.5,14,-21)]
V,F=loft([sect(y,0,h,a,b,14,3.0,pi/14*0) for y,h,a,b in tr]);add('torso',V,F,'torso','torso')
V,F=loft([sect(388,0,14,10,-19,10,2.2),sect(400,0,14,11,-18,10,2.2),sect(420,0,14,12,-18,10,2.2)]);add('neck',V,F,'skin','neck')
# kimono collar bands: white under-collar and dark over-collar, standing slightly off the chest
for nm,dx,off,W,pt in(('eri',0,1.6,4.2,'white'),('eri2',4.6,3.2,8.5,'cloth')):
    c=[(16.5+dx,404,-10),(16.0+dx,403,4),(11+dx*.9,395,17.5),(5.5+dx*.8,386,25.5),(-1.5+dx*.55,377,31.5)]
    v=[];
    if nm=='eri':c[0]=(16,397,-10);c[1]=(15.5,398.5,4)
    if nm=='eri2':c[0]=(17+dx,396,-10);c[1]=(16+dx,397,4)
    for i,(x,y,z) in enumerate(c): n=np.array([.3,.45,.85]) if i>1 else np.array([.75,.6,.25]);n/=np.linalg.norm(n);o=np.array([W*.95,-W*.10 if i<2 else W*.05,-W*.42 if i>1 else 0]);p=np.array([x,y,z]);v+=[p+n*off,p+o+n*off,p+o-n*2,p-n*2]
    f=[(a+j,a+(j+1)%4,a+4+(j+1)%4,a+4+j) for a in range(0,16,4) for j in range(4)]+[(3,2,1,0),(16,17,18,19)]
    for sg in(1,-1): VV=v if sg>0 else mir(v); add(nm+('L' if sg>0 else 'R'),VV,orient(VV,f),pt,'torso')
# ------------------------------------------------ belts
def ringband(name,rowsY,h,zf,zb,t,paint,w,cx=0,n=14,p=3.0,peak=0,grp='Body',mirror=False):
    y0,y1=rowsY;R=[sect(y0,cx,h-1,zf-1,zb+1,n,p),sect(y0,cx,h+t,zf+t,zb-t,n,p),sect(y1,cx,h+t,zf+t,zb-t,n,p),sect(y1,cx,h-1,zf-1,zb+1,n,p)]
    if peak: R=[[(x,y+peak*np.clip((z-(zf+zb)/2)/((zf-zb)/2),0,1)*max(0,1-abs(x-cx)/h),z) for x,y,z in r] for r in R]
    V=[q for r in R for q in r];F=[(i*n+j,i*n+(j+1)%n,((i+1)%4)*n+(j+1)%n,((i+1)%4)*n+j) for i in range(4) for j in range(n)];F=orient(V,F)
    both(name,V,F,paint,w,grp=grp) if mirror else add(name,V,F,paint,w,grp=grp)
ringband('goldbelt',(292.5,300),45,44,-27,2.6,'gold','torso');ringband('obi',(278,289),45,43,-27,3.6,'obi','hips')
V,F=loft([sect(277.5,0,3.5,51,46,8,2),sect(281,0,7,54,45,8,2),sect(287,0,6.5,54,45,8,2),sect(291,0,3,51,46,8,2)]);add('knot',V,F,'obi','hips')
# ------------------------------------------------ skirt plates (kusazuri)
def skirt(a0,a1,y1,name,out=1.,xtop=0):
    T=dict(h=46.5,zf=45,zb=-28);Bm=dict(h=81,zf=59,zb=-43);NU,NV=4,4;V=[];Q=[]
    def pt(a,t,off):
        a=np.radians(a);s,c=np.sin(a),np.cos(a);r=1/(abs(s)**2.7+abs(c)**2.7)**(1/2.7);y=278-(278-186)*t
        h=T['h']+(Bm['h']-T['h'])*t;zf=T['zf']+(Bm['zf']-T['zf'])*t;zb=T['zb']+(Bm['zb']-T['zb'])*t;cz,rz=(zf+zb)/2,(zf-zb)/2
        n=np.array([s,.3,c]);return np.array([h*s*r,y,cz+rz*c*r])+n*off*out
    tm=(278-y1)/(278-186)
    for off in(1.2,-1.0):
        for i in range(NV+1):
            for j in range(NU+1):
                u=j/NU;t=tm*i/NV;xt=xtop*(1-t/tm)*(2*u-1); g=1.6*(1-t/tm*.35)   # small gaps between plates
                sgn=1 if a1>a0 else -1
                V.append(pt(a0+(a1-a0)*u+xt+sgn*g*(1-2*u),t,off));Q.append((u,i/NV,1 if off>0 else 0))
    m=(NU+1)*(NV+1);F=[]
    for i in range(NV):
        for j in range(NU): a=i*(NU+1)+j;F+=[(a,a+1,a+NU+2,a+NU+1),(m+a+NU+1,m+a+NU+2,m+a+1,m+a)]
    rim=[j for j in range(NU+1)]+[(i+1)*(NU+1)-1 for i in range(1,NV+1)]+[NV*(NU+1)+j for j in range(NU-1,-1,-1)]+[i*(NU+1) for i in range(NV-1,0,-1)]
    for a,b in zip(rim,rim[1:]+rim[:1]): F.append((b,a,m+a,m+b))
    add(name,V,orient(V,F),'plate','skirt',Q=Q)
skirt(-23,23,206,'plF',xtop=7)
for sg,n in((1,'L'),(-1,'R')):
    for k,(a,b) in enumerate(((35,72),(74,107),(109,146))): skirt(sg*a,sg*b,184.5,'pl%s%d'%(n,k))
skirt(149,211,186,'plB')
# ------------------------------------------------ hakama, shins, feet
lg=[(279,22,23,41,-26),(230,30,29.5,45,-32),(186,40.5,35.5,48,-38),(151,44,39,50,-42),(138,44,31,41,-36),(124,45,19.5,22,-23),(116,45,18.5,21,-22)]
V,F=loft([sect(y,c,h,a,b,10,2.5,pi/10) for y,c,h,a,b in lg]);both('hakama',V,F,'hakama',('leg',))
V,F=loft([sect(y,c,h,a,b,8,2.4,pi/8) for y,c,h,a,b in((121,45,19,21,-22),(104,45.5,20,23,-25),(88,46,20.5,21,-27),(64,49.5,16,16,-20),(43,52,12.5,13,-16),(31,52,10.5,11,-15))]);both('shin',V,F,'boot',('leg',))
ringband('knee',(108,121),21,24,-25,2.6,'gold',('leg',),cx=45,n=8,p=2.4,peak=5,mirror=True);ringband('ank',(36,44),12.6,13,-16,2.4,'gold',('leg',),cx=52,n=8,p=2.4,mirror=True)
R=[]
for z,cx,h,t in((-20,52,10,26),(-17,52,13,33),(12,53,14,36),(27,56,17,27),(46,60,20.5,18.5),(58,62,17,10)):
    R.append([(cx-h,0,z),(cx+h,0,z),(cx+h*1.02,t*.42,z),(cx+h*.74,t,z-(0 if z<40 else 3)),(cx-h*.74,t,z-(0 if z<40 else 3)),(cx-h*1.02,t*.42,z)])
V,F=loft(R);both('foot',V,F,'shoe',('leg',))
# ------------------------------------------------ arms (T pose)
def xsect(x,cy,ry,cz,rz,n=8,p=2.3): a=(np.arange(n)+.5)/n*2*pi;s,c=np.sin(a),np.cos(a);r=1/(abs(s)**p+abs(c)**p)**(1/p);return [(x,cy+ry*c_*r_,cz+rz*s_*r_) for s_,c_,r_ in zip(s,c,r)]
V,F=loft([xsect(x,y,ry,-3,rz) for x,y,ry,rz in((38,361,20,18),(52,362,22.5,20),(74,361,21.5,20),(104,359.5,21,19.5),(114,360.5,18.5,18),(124,361,15.5,15.5))]);both('uarm',V,F,'cloth',('arm',))
V,F=loft([xsect(x,y,ry,-3,rz) for x,y,ry,rz in((120,361,15.5,15),(129,361.5,16.5,16),(141,361.5,17.8,17),(160,361,15.5,15),(178,360.5,12,12))]);both('farm',V,F,'cloth',('arm',))
def xband(nm,x0,x1,ry,t):
    n=8;R=[xsect(x0,361,ry-1,-3,ry-1),xsect(x0,361,ry+t,-3,ry+t),xsect(x1,360.6,ry+t,-3,ry+t),xsect(x1,360.6,ry-1,-3,ry-1)];V=[q for r in R for q in r];F=[(i*n+j,i*n+(j+1)%n,((i+1)%4)*n+(j+1)%n,((i+1)%4)*n+j) for i in range(4) for j in range(n)];both(nm,V,orient(V,F),'gold',('arm',))
xband('elb',118.5,129,16.2,1.8);xband('wri',177,186,12,1.6)
def bx(x,yt,yb,zf,zb): c=min(yt-yb,zf-zb)*.25;return [(x,yt,zb+c),(x,yt,zf-c),(x,yt-c,zf),(x,yb+c,zf),(x,yb,zf-c),(x,yb,zb+c),(x,yb+c,zb),(x,yt-c,zb)]
V,F=loft([bx(183,369,352,4.5,-10.5),bx(192,370.5,351.5,7,-13),bx(205,369,354,9,-14.5),bx(214,367,356,9,-14.5)]);both('palm',V,F,'skin',('hand',))
FI=[('Index',6.0,3.0,20),('Middle',.2,3.1,22.5),('Ring',-5.6,3.0,20.5),('Little',-11.2,2.7,16.5)]
for nm,z,r,L in FI:
    V,F=loft([bx(212,365.6,358.2,z+r,z-r),bx(212+L*.5,364.6,358.0,z+r*.96,z-r*.96),bx(212+L*.9,362.8,357.6,z+r*.82,z-r*.82),bx(212+L,361.4,358,z+r*.55,z-r*.55)]);both(nm,V,F,'skin',('finger',nm,212+L*.5))
th=[((188,361,4),4.6),((198,357.5,13.5),4.2),((207,354,18.5),3.6),((213,352,20.5),2.2)]
def tubering(c,d,r,n=6,up=(0,1,0)):
    d=np.array(d,float);d/=np.linalg.norm(d);a=np.cross(d,up);a/=np.linalg.norm(a);b=np.cross(a,d);t=np.arange(n)/n*2*pi;return [tuple(np.array(c)+a*np.cos(q)*(r if np.isscalar(r) else r[0])+b*np.sin(q)*(r if np.isscalar(r) else r[1])) for q in t]
def tube(P,R,n=6,up=(0,1,0)):
    P=np.array(P,float);D=np.gradient(P,axis=0);return loft([tubering(p,d,r,n,up) for p,d,r in zip(P,D,R)])
V,F=tube([a for a,_ in th],[b for _,b in th]);both('Thumb',V,F,'skin',('finger','Thumb',199))
# ------------------------------------------------ head
HR=[(398.5,8,29,10),(404,14.5,31,-2),(411,19.5,31.5,-11),(421,23,31.5,-23),(434,25,31.5,-31),(439,25.3,30.8,-33),(446,25.6,32.6,-34),(462,24.5,29,-34),(469,17,15,-27),(473,8,3,-17)]
V,F=loft([sect(y,0,h,a,b,16,2.35) for y,h,a,b in HR]);add('head',V,F,'face','head')
V=[(-3.0,441,30.5),(3.0,441,30.5),(0,440,34),(-5.6,424,30.5),(5.6,424,30.5),(0,425.5,40),(0,421.8,32),(-3.4,425,34),(3.4,425,34)]
V+=[(0,440,26),(0,424,26)];V,F=hull(V);add('nose',V,F,'skin','head')
e=[];
for x,k in((24.5,1.),(28.5,1.12),(30.6,.72)): e.append([(x,428+dy*k*1.0-(0 if dy>0 else 0),-4+dz*k-(x-24)*.55) for dy,dz in((9.5,0),(7,5),(0,5.2),(-7,3),(-10,-.5),(-6,-3.6),(2,-5.5),(7.5,-4.5))])
V,F=loft(e);both('ear',V,F,'ear','head')
V=[(-10.5,404.5,29.5),(10.5,404.5,29.5),(0,409.5,33.4),(-6,399.5,30.5),(6,399.5,30.5),(0,394.5,35),(0,398,20),(0,403,35.4)];F=[(0,3,7),(0,7,2),(1,2,7),(1,7,4),(3,5,7),(7,5,4),(3,6,5),(5,6,4),(0,6,3),(1,4,6)];V,F=hull(V);add('goatee',V,F,'hair','head')
# hair cap: azimuth grid from the hair line up to the crown
HH=[(415,24,30,-30),(424,27.5,33,-37),(436,30.5,34,-41),(450,32.5,34,-42.5),(462,31.5,32.5,-41),(471,26.5,25,-35),(478,17,13,-26),(481.5,8,0,-19)]
HA=np.array(HH);hs=lambda y:[np.interp(y,HA[:,0],HA[:,i]) for i in(1,2,3)]
LINE=[(0,457),(14,462.5),(33,463),(47,462),(54,452),(63,447),(70,428),(78,425.5),(84,437),(98,439),(108,430),(118,420),(135,417),(158,415.5),(180,414.5)]
az=[a for a,_ in LINE]+[360-a for a,_ in LINE[-2:0:-1]];lo=[b for _,b in LINE]+[b for _,b in LINE[-2:0:-1]]
def hp(a,y,k=0.):
    h,f,b=hs(y);a=np.radians(a);s,c=np.sin(a),np.cos(a);r=1/(abs(s)**2.3+abs(c)**2.3)**(1/2.3);return (( h+k)*s*r,y,(f+b)/2+((f-b)/2+k)*c*r)
rings=[]
for t in(-1,0,.22,.45,.66,.84,1.):
    rr=[]
    for i,(a,l) in enumerate(zip(az,lo)):
        y=l+(480.5-l)*max(t,0)**.9; j=(1.1 if (i+int(t*10))%2 else -.4)*(0<t<.9); q=hp(a,y,j if t>=0 else -6); rr.append((q[0],q[1]+(1.5 if t<0 else 0),q[2]))
    rings.append(rr)
V,F=loft(rings,(0,1));add('hair',V,F,'hair','head',grp='Hair')
for sg in(1,-1):    # pointed tufts beside the temples
    for tip,b0,b1,b2 in(((34.5,465,-13),(28.5,457,14),(33,447,2),(30,455,-20)),((35,450.5,-17),(30,449,12),(32.5,439,1),(30.5,443,-24))):
        V=[(sg*x,y,z) for x,y,z in(tip,b0,b1,b2)];V,F=hull(V);add('tuft',V,F,'hair','head',grp='Hair')
# topknot
B0=np.array([0,484,-11.]);V,F=loft([sect(476,0,8.5,-2,-21,8,2),sect(483,0,6.2,-5,-18,8,2),sect(488,0,7.0,-4,-18.5,8,2)]);add('tie',V,F,'gold','knot',grp='Hair')
for tip,w,b in(((0,520,-15),11,0),((-18,513,-20),9,0),((13,511,-22),8.5,0),((-30.5,496,-4),8.5,0),((22,498,-3),8.5,0),((-22,484,-8),7,0),((19,485,-10),7,0),((0,499,24),9.5,5),((8,508,-2),8,0),((0,512,-37),9.5,0),((0,483,-49),9.5,5),((9,490,-42),8,3),((-10,488,-41),8,3)):
    tip=np.array(tip,float);d=tip-B0;w*=1.22;m=B0+d*.5+np.array([0,b+2,0]);d/=np.linalg.norm(d);up=np.array([0,0,1.]) if abs(d[1])>.8 else np.array([0,1.,0]);a=np.cross(d,up);a/=np.linalg.norm(a);c=np.cross(a,d)
    V=[B0+a*3,B0+c*3,B0-a*3,B0-c*3,m+a*w,m+c*w*.62,m-a*w,m-c*w*.42,tip];F=[(i,(i+1)%4,4+(i+1)%4,4+i) for i in range(4)]+[(4+i,4+(i+1)%4,8) for i in range(4)]+[(3,2,1,0)];add('spike',V,orient(V,F),'hair','knot',grp='Hair')
# ------------------------------------------------ sheets: collar, mantle, cape
def sheet(name,G,th,paintO,paintI,w,grp,Qv=None,flip=1):
    """G[i][j] grid; outer side painted paintO, inner paintI; welded rim"""
    G=np.array(G,float);nu,nv=G.shape[:2];N=np.zeros_like(G)
    for i in range(nu-1):
        for j in range(nv-1):
            n=np.cross(G[i+1,j+1]-G[i,j],G[i,j+1]-G[i+1,j]);n/=np.linalg.norm(n)+1e-9
            for a,b in((0,0),(0,1),(1,0),(1,1)):N[i+a,j+b]+=n
    N/=np.linalg.norm(N,axis=2)[...,None]+1e-9
    N*=flip;ix=lambda i,j:i*nv+j;F=[(ix(i,j),ix(i,j+1),ix(i+1,j+1),ix(i+1,j)) for i in range(nu-1) for j in range(nv-1)]
    a=(G+N*th/2).reshape(-1,3);b=(G-N*th/2).reshape(-1,3)
    n0=np.cross(a[F[0][1]]-a[F[0][0]],a[F[0][3]]-a[F[0][0]]);
    if n0@N[0,0]<0:F=[f[::-1] for f in F]
    Q=[(i/(nu-1),j/(nv-1),1) for i in range(nu) for j in range(nv)];Q=np.array(Q) if Qv is None else np.array(Qv,float).reshape(-1,3)
    Qi=Q.copy();Qi[:,2]=0
    rim=[ix(0,j) for j in range(nv)]+[ix(i,nv-1) for i in range(1,nu)]+[ix(nu-1,j) for j in range(nv-2,-1,-1)]+[ix(i,0) for i in range(nu-2,0,-1)];m=len(a)
    R=[(p,q,m+q,m+p) for p,q in zip(rim,rim[1:]+rim[:1])];n1=np.cross(a[rim[1]]-a[rim[0]],b[rim[0]]-a[rim[0]]);out=a[rim[0]]-G[1,1]
    if n1@out<0:R=[r[::-1] for r in R]
    add(name+'_o',a,F,paintO,w,Q=Q,grp=grp);add(name+'_i',b,[f[::-1] for f in F],paintI,w,Q=Qi,grp=grp);add(name+'_r',np.r_[a,b],R,paintO,w,Q=np.r_[Q,Q],grp=grp)
# collar: u around neck (front-left -> back -> front-right), v bottom->top
A=[(27,381,31,26.5,383,33),(33,390,22,39,404,26),(37,394,8,47,413.5,13),(37,394.5,-10,45.5,415,-14),(31,395,-26,38,417.5,-32),(17,395.5,-33,21,419.5,-40.5),(0,395.5,-35,0,420,-43)]
U=A+[(-a,b,c,-d,e,f) for a,b,c,d,e,f in A[-2::-1]]
sheet('collar',[[np.array(p[:3])*(1-t)+np.array(p[3:])*t for t in(0,.5,1)] for p in U],2.4,'collarO','collarI','torso','Cape')
M=[ # mantle: inner edge, middle, outer edge
 ((26,379,34),(30,375,36.5),(29,370,37.5)),((31,387,28),(38,378,33),(43,368.5,36)),((37,393.5,17),(48,386,24),(62,370.5,30.5)),((41,396.5,4),(63,396,6),(92,385.5,14)),((41,397,-10),(64,397.5,-9),(97,386.5,-8)),
 ((38,395,-24),(60,388,-29),(80,366,-35)),((25,387,-34),(38,369,-41),(52,342,-48.5)),((11,378,-37),(18,350,-49),(25,319,-58)),((0,374,-38),(0,338,-52),(0,297,-64))]
U=[[np.array(a) for a in r] for r in M];U=U+[[a*[-1,1,1] for a in r] for r in U[-2::-1]]
U=[[r[0],(r[0]+r[1])/2+[0,1,0],r[1],(r[1]+r[2])/2+[0,1.2,0],r[2]] for r in U]
sheet('mantle',U,2.4,'mantleO','lining','mantle','Cape',flip=-1)
for sg in(1,-1):
    V,F=loft([[(sg*37+r*np.cos(t),380.5+r*np.sin(t),z) for t in np.arange(8)/8*2*pi] for z,r in((31,6.2),(37.5,6.2),(39.5,4))]);add('button',V,F,'gold','torso',grp='Cape')
    V,F=rbx((sg*31.5,368,38),(4.2,3.4,2.4),[[.8,.6*sg,0],[-.6*sg,.8,0],[0,0,1]]);add('toggle',V,F,'gold','torso',grp='Cape')
# cape rows from shoulder to hem; columns from centre to the outer edge (z-fold in the middle)
TOP=[(0,366,-32),(22,370,-32),(28,371,-29),(46,377,-26),(47,377,-22),(63,381,-17),(60,381,-22),(80,380,-11)]
BOT=[(0,77,-110),(47,77,-111),(57,77,-104),(91,77,-104),(95,75,-82),(136,70,-72),(121,94,-96),(185.5,117.5,-62)]
NV_=8;tag=[0,0,0,0,1,1,2,2]
def cape(cols,name,po,pi_):
    G=[[np.array(TOP[c])*(1-t)+np.array(BOT[c])*t+np.array([0,0,-5*np.sin(pi*t)]) for t in np.linspace(0,1,NV_+1)] for c in cols];return G
C=cape([5,4,3,2,1,0],'',0,0);C=[[p*[-1,1,1] for p in r] for r in C]+cape([1,2,3,4,5],'',0,0);sheet('capeC',C,2.0,'capeC','capeCi','cape','Cape')
for sg,n in((1,'L'),(-1,'R')):
    for cols,nm in(([5,6],'capeG'),([6,7],'capeS')):
        G=[[p*[sg,1,1] for p in r] for r in cape(cols,'',0,0)]
        if nm=='capeS': G=[G[0],[(a+b)/2+np.array([0,0,-3*np.sin(pi*k/NV_)]) for k,(a,b) in enumerate(zip(*G))],G[1]]
        if nm=='capeG':G[1]=[p+np.array([-1.2*sg,0,2]) for p in G[1]]
        if sg<0:G=G[::-1]
        sheet(nm+n,G,2.0,nm,nm+'i','cape','Cape')
# ------------------------------------------------ katana (left hip)
Pm,Ts,En=np.array([55,318,90.]),np.array([61,272,45.]),np.array([99,184,-44.])
d=(Ts-Pm)/np.linalg.norm(Ts-Pm);V,F=tube([Pm,Pm+d*7],[(6.2,5),(6.2,5)],8);add('pommel',V,F,'gold','katana',grp='Katana')
V,F=tube([Pm+d*6.5,(Pm+Ts)/2,Ts],[(5,4),(4.7,3.8),(5,4)],8);q=[(np.dot(np.array(v)-Pm,d),0,0) for v in V];add('hilt',V,F,'hilt','katana',Q=q,grp='Katana')
V,F=tube([Ts-d*.2,Ts+d*3.4],[(13,11),(13,11)],8);add('tsuba',V,F,'gold','katana',grp='Katana')
S=[Ts+d*3+(En-Ts-d*3)*t+np.array([3.5,5,0])*np.sin(pi*t) for t in np.linspace(0,1,8)];V,F=tube(S,[(5.6,4.4)]*6+[(5.2,4),(4.2,3.2)],8);q=[(i//8/7,0,0) for i in range(len(V))];add('saya',V,F,'saya','katana',Q=q,grp='Katana')
k=S[1]*.55+S[2]*.45-0;V,F=tube([S[1],S[1]+(S[2]-S[1])*.28],[(6.8,5.6)]*2,8);add('sayaring',V,F,'gold','katana',grp='Katana')
if __name__=='__main__': print(len(parts),sum(len(p['f']) for p in parts))
