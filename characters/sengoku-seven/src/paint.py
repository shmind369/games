import numpy as np
import base_paint as b
from base_paint import *
from chars import C,CH
G_=lambda k,d:h(C.get(k,d))
b.GO=GO=h('c99a4c') if CH!='ieyasu' else h('c8983f')
CL_=h(C['cloth']);LA=h(C['lace']);PL=h(C['plate']);D=h('1f1e27')
def petals(u,v,r,n=5,rot=0,gap=.10,core=.16):
    x,y=u/r,v/r;R=np.hypot(x,y);f=np.degrees(np.arctan2(x,y))+rot;s=360/n;g=f-s*np.round(f/s);t=np.abs(g)/(s/2);e=(1-.30*t**2.6)-.10*np.exp(-(t/.16)**2)
    a=.8/r;return (1-ss(e-a,e+a,R))*ss(gap-a,gap+a,R*np.sin(np.radians(s/2-np.abs(g))))*ss(core-a,core+a,R)
def leaf(u,v,ang,L,w):
    a=np.radians(ang);t=u*np.sin(a)+v*np.cos(a);s=u*np.cos(a)-v*np.sin(a);q=np.clip(t/L,0,1);ww=w*np.sin(np.pi*q**.75);return (np.abs(s)<ww)*(t>L*.08)*(t<L)*(np.abs(s)>.35*(q<.6))*1.
def scatter(seed,x0,x1,y0,y1,dmin,n=400):
    rg=np.random.default_rng(seed);P=[]
    for _ in range(n):
        p=rg.uniform([x0,y0],[x1,y1])
        if all(np.hypot(*(p-q[:2]))>dmin for q in P): P.append((*p,rg.uniform(0,72),rg.uniform(.8,1.12),rg.integers(0,4)))
    return P
def motifs(u,v,P,r,only=None):
    m=np.zeros(len(u))
    for a,c,ro,k,ty in P:
        du,dv=u-a,v-c;i=np.hypot(du,dv)<r*1.5
        if not i.any(): continue
        x,y=du[i],dv[i];ty=only if only is not None else ty;rr=r*k
        if ty<=1: q=petals(x,y,rr,5,ro)
        elif ty==2: q=np.maximum.reduce([leaf(x,y,ro+t,rr*1.1,rr*.26) for t in(-48,0,48,180)])
        else: q=petals(x,y,rr*.8,4,ro,.13,.2)
        m[i]=np.maximum(m[i],q)
    return m
PF=scatter(3,45,122,122,290,22);PB=scatter(8,-112,112,122,383,27,1500);PS=scatter(5,-40,40,122,300,23)
FL=[(48,352,10,1.05,0),(66,346,40,1.,0),(52,331,55,1.,0),(66,364,0,.8,0),(57,312,20,1.,0),(44,300,0,.8,0),(64,328,0,.7,0),(43,337,20,.6,0),(45,317,0,.6,0)]
b_go=b.go
def mon(x,y):
    r=np.hypot(x,y)
    if CH=='ieyasu':
        m=line(r-13.6,1.7)
        for k in(0,120,240):
            a=np.radians(k);cx,cy=6.7*np.sin(a),6.7*np.cos(a);q=np.hypot(x-cx,y-cy);m=np.maximum(m,(1-ss(5.2,5.7,q))*(1-.8*np.maximum.reduce([line((x-cx)*np.cos(a+t)-(y-cy)*np.sin(a+t),.55)*(q>.8) for t in(-.8,0,.8)])))
        return m*(r<16)
    if CH=='mitsuhide': return np.maximum(petals(x,y,8.5,4,0,.10,.14),0)
    if CH=='tokichiro': return np.maximum.reduce([leaf(x,y+4,t,L,w) for t,L,w in((0,14,3.2),(-42,14,2.8),(42,14,2.8),(-78,14,2.3),(78,14,2.3))])
    return np.maximum.reduce([leaf(x,y+4,t,L,w) for t,L,w in((0,13,3.4),(-50,12,3),(50,12,3),(-100,9,2.4),(100,9,2.4))])
def go(name,p,n,q):
    x,y,z=p.T;ax=np.abs(x);N=len(p);u,v,t=q.T
    if name=='blade': c=fill(h('c9d2dc'),N);c=mix(c,h('f4f8fb'),ss(.50+.07*np.sin(u*70),.62+.07*np.sin(u*70),v));return mix(c,h('8e99a6'),.6*(1-ss(.10,.2,v)))
    if CH=='nobunaga': b.GO=h('d3ab5c');return b_go(name,p,n,q)
    if name=='tie': return fill(h(C['tie']),N)
    if name=='band':
        c=fill(WH,N);c=mix(c,h('a49c98'),.7*line(y-(456-.09*(33-z)),.5));m=leaf(x-6,y-455.3,-86,12.5,2.2)*(z>20);return mix(c,h('4a4650'),m)
    if name=='cloth':
        c=fill(CL_,N)
        if C.get('arm') : c=np.where((ax>118)[:,None],h(C['arm']),c)
        c=mix(c,D,.45*(ax>131)*(ax<176)*np.maximum(line(np.mod(z+3,8)-4,.6),0));return mix(c,LA,.55*(ax>131)*(ax<176)*line(ax-172,1.1))
    if name=='gold': return fill(GO,N)
    if name=='dark': return fill(CL_*.75,N)
    if name=='obi':
        o=h(C.get('obi','9c5230'));c=fill(o,N);return mix(mix(c,h('5a2c1c') if CH!='katsuie' else h('7a5628'),.55*np.maximum(line(y-283.5,.7),line(y-287.2,.5))),h('c98f5c'),.5*line(y-280,1.2))
    if name=='torso':
        c=fill(PL*(.95 if CH!='katsuie' else 1.05),N);f=(z>4)
        if CH=='katsuie':
            for hh in(306,320,334,365): c=mix(c,D,.55*line(y-hh+1.6,.8));c=mix(c,LA,line(y-hh+.4*np.sin(x*.7),1.3)*(np.sin(x*.9+hh)>-.78))
            c=mix(c,D,.5*line(np.mod(x+4.5,9)-4.5,.55));c=mix(c,GO,line(y-381-.02*x,3.6)*(ax<27)*f);return c
        v0=y-(379.5+1.10*ax);c=mix(c,CL_,1.*(y>377)*(~f));c=mix(c,SK,f*ss(-.2,.2,v0)*(y>378));c=mix(c,h('c98f66'),.45*f*(v0>0)*(y>378))
        T=h(C['ctrim'])
        c=mix(c,T,f*line(y-375.5,3.6)*(ax<34));c=mix(c,D,f*.8*line(y-373.2,.7)*(ax<34))
        for hh in(365,354.5): 
            c=mix(c,D,f*.7*line(y-hh+1.7,.8));c=mix(c,LA,f*line(y-hh,1.9));c=mix(c,np.minimum(LA*1.25,1),f*(np.hypot(np.mod(x+7.5,15)-7.5,y-hh)<1.9))
        for hh in(319,308): c=mix(c,D,f*.6*line(y-hh,.8))
        c=mix(c,D,.45*(z<0)*line(x,.6));return mix(c,h(C['mon']),mon(x,y-(336 if CH!='ieyasu' else 334))*f*(ax<18))
    if name in('plate','sode'):
        e=np.minimum(u,1-u);o=t>.5;c=fill(PL,N)
        if name=='plate':
            for k in(1,2,3,4): c=mix(c,D,.55*line((u-k/5)*30,.4))
            for hh in(.285,.53,.775): c=mix(c,D,.45*ss(0,.05,v-hh-.02)*(1-ss(.05,.11,v-hh)));c=mix(c,LA,line((v-hh)*92+.35*np.sin(u*70),1.7)*(np.sin(u*46+hh*9)>-.72))
            T=GO if CH=='katsuie' else LA;w=.075;c=mix(c,D,line((e-w-.018)*30,.5));c=mix(c,T,1-ss(w-.012,w,e));c=mix(c,D,line((v-.925)*92,.7));c=mix(c,T,ss(.932,.94,v))
        else: # u: along the arm, v: around it
            for hh in(.3,.56,.8): c=mix(c,D,.5*line((u-hh)*47-1.4,.8));c=mix(c,LA,line((u-hh)*47+.3*np.sin(v*60),1.5)*(np.sin(v*50+hh*9)>-.75))
            c=mix(c,D,.5*line((np.mod(v*10,1)-.5)*10,.5));T=GO if CH in('katsuie','ieyasu') else LA;ev=np.minimum(v,1-v);c=mix(c,T,np.maximum(ss(.945,.955,u),1-ss(.022,.03,ev)))
        return np.where(o[:,None],c,D)
    if name=='hakama': c=fill(h(C['hak']) if 'hak' in C else CL_*1.02,N);return mix(c,D,.35*(1-ss(120,150,y)))
    if name=='boot':
        c=fill(h(C.get('boot','35343f')),N);return mix(c,D,.45*np.maximum(line(ax-39,.7),line(ax-54,.7))*(z>0)*(y>44))
    if name=='shoe': c=fill(h(C.get('shoe','34323a')),N);c=mix(c,D,.8*line(y-(17+.42*np.clip(38-z,-20,60)*.55),.9)*(z>4));return mix(c,h('26242a'),1-ss(2.6,3.,y))
    if name=='fur': 
        w=np.sin(x*.55+y*.21)*np.sin(y*.33-x*.17+z*.2);return fill(h('8d6544'),N)*(1+.10*w-.16*(1-ss(330,392,y))*(y>300))[:,None]
    if name=='mantleO': return fill(h('86603f'),N)
    if name=='lining': return fill(h('5b3f2b'),N)
    if name[:4]=='cape':
        inn=name[-1]=='i';k=name[4];c=fill(h('5f422d') if inn else h('8a6342'),N)*{'C':.86 if inn else 1.,'G':.8,'S':1.12 if inn else 1.02}[k]
        s=np.maximum(0,np.sin(ax*.16+1.2*np.sin(y*.021+ax*.05)))**10*ss(-1,.2,np.sin(y*.05+ax*.4));return c*(1-.16*s)[:,None]
    if name=='ctrim': return fill(h(C['trim']),N)
    if name in('coatF','coatS','coatB'):
        B=h(C['coat']);L=h(C['light']);T=h(C['trim']);c=fill(B,N);c=c*(1+.05*np.sin(y*.05))[:,None]
        if name=='coatF':
            m=motifs(ax,y,PF,10)*(y<296)*(u>.17);m=np.maximum(m,petals(ax-66,y-383,8.5,5,15)*(z>0))
            wd=lambda a:a*np.interp(y,[119,235,305,357,380],[56,39,25,43,54])   # 大まかな幅(u→長さ)
            lp=wd(u);pa=(lp>8.5)&(lp<np.interp(y,[300,357],[25,39]))&(y>300)&(y<367)
            m=np.where(pa,motifs(ax,y,FL,11,0),m);bo=np.minimum.reduce([lp-8.5,np.interp(y,[300,357],[25,39])-lp,y-300,367-y]);c=mix(c,L,.8*m);c=mix(c,L,.8*line(bo-.6,1.3)*(bo>-1))
            c=mix(c,h('241d2c')*.6+B*.4,.8*line(lp-7,.7));c=mix(c,T,1-ss(6.3,6.7,lp))
            ot=wd(1-u);c=mix(c,T,(1-ss(3,3.4,ot))*(y>334));c=mix(c,B*.6,.7*line(ot-3.7,.6)*(y>334))
        if name=='coatS': c=mix(c,L,.75*motifs(z,y,PS,10))
        if name=='coatB':
            c=mix(c,L,.75*motifs(x,y,PB,12.5)*(ax>3));c=mix(c,B*.55,.8*line(x,.9)*(y<262));c=mix(c,B*.7,.6*line(y-280,.9)*(ax<34));ed=np.minimum(u,1-u)*170;c=mix(c,T,(1-ss(3,3.4,ed))*(y>334))
        hem=y-(119+0*x);c=mix(c,T,1-ss(3.4,3.9,hem+(1.5 if name!='coatB' else 1.)));return c
    if name=='coati': return fill(h(C['coat'])*.45,N)
    if name=='face':
        c=fill(SK,N);f=z>8;X,Y=(x*6+557),(528-y)*6
        if CH in('nagahide',): c=mix(c,HA,f*inside([(500,728),(526,738),(557,706),(589,738),(616,728),(600,765),(557,800),(515,765)],X,Y)*1.)
        if CH=='katsumasa': c=mix(c,HA,f*inside([(496,738),(530,742),(557,722),(584,742),(620,738),(604,770),(557,800),(511,770)],X,Y)*1.)
        if CH=='tokichiro': c=mix(c,HA,f*inside([(532,744),(557,730),(582,744),(574,768),(557,790),(540,768)],X,Y)*1.)
        if CH=='katsuie': c=mix(c,HA,f*(y<404)*1.)
        if CH=='ieyasu': c=mix(c,HA*.35+SK*.65,.0*ax)
        c=mix(c,h('dba77e'),.35*f*ss(19,24,ax)*(y<436));return mix(c,h('d9a57c'),.55*(n[:,1]<-.6))
    return b_go(name,p,n,q)
