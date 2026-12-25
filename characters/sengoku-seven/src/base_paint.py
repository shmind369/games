import numpy as np,geo
def h(s): return np.array([int(s[i:i+2],16) for i in(0,2,4)],float)/255
SK,BK,CL,GO,RD,RI,HA,WH,SAY=h('f3cda3'),h('3a383c'),h('353337'),h('d3ab5c'),h('9c3c33'),h('7c2d28'),h('2e2b2e'),h('e9e2d8'),h('35241c')
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
def fill(c,n): return np.tile(c,(n,1)).astype(float)
def mix(col,c,m): m=np.clip(m,0,1)[:,None];return col*(1-m)+np.asarray(c)*m
def line(d,w,a=.18): return 1-ss(w/2-a,w/2+a,np.abs(d))
def seg(P,u,v):
    P=np.array(P,float);b=np.full(len(u),1e9)
    for p,q in zip(P,P[1:]): d=q-p;t=np.clip(((u-p[0])*d[0]+(v-p[1])*d[1])/(d@d),0,1);b=np.minimum(b,np.hypot(u-p[0]-t*d[0],v-p[1]-t*d[1]))
    return b
def inside(P,u,v):
    c=np.zeros(len(u),bool);j=len(P)-1
    for i in range(len(P)): a,b=P[i],P[j];c^=((a[1]>v)!=(b[1]>v))&(u<(b[0]-a[0])*(v-a[1])/(b[1]-a[1]+1e-12)+a[0]);j=i
    return c
def crest(u,v,r):
    """Oda mokko: gold mask in [0,1]"""
    x,y=u/r,v/r;R=np.hypot(x,y);f=np.degrees(np.arctan2(x,y));k=np.round(f/72);g=f-72*k;t=np.abs(g)/36;aa=.25/r*2
    gap=R*np.sin(np.radians(36-np.abs(g)))
    lobe=1.0-.115*t**3.2-.012*np.cos(np.radians(g*5))*0
    m=(1-ss(lobe-aa,lobe+aa,R))*ss(.655-aa,.655+aa,R)*ss(.020-aa,.020+aa,gap)
    m=np.maximum(m,(1-ss(.617-aa,.617+aa,R))*ss(.590-aa,.590+aa,R)*ss(.012,.03,gap+.012))
    fr=.505+.035*np.cos(np.radians(g*12))-.10*t**4
    m2=(1-ss(fr-aa,fr+aa,R))*ss(.022-aa,.022+aa,gap)
    for q in(0,): dd=np.abs(R*np.sin(np.radians(g-q)));m2=m2*(1-(1-ss(.009,.009+aa*1.2,dd))*(R<(.27 if q==0 else .22)))
    m2=m2*ss(.115-aa,.115+aa,R);m=np.maximum(m,m2);return np.maximum(m,1-ss(.082-aa,.082+aa,R))
gold=lambda p:fill(GO,len(p))
def go(name,p,n,q):
    x,y,z=p.T;ax=np.abs(x);N=len(p);u,v,t=q.T;D=h('221f25')
    if name=='gold': return gold(p)
    if name=='skin': c=fill(SK,N);return mix(c,h('d9a57c'),.45*(1-ss(385,402,y))*(ax<20))
    if name=='ear': c=fill(SK,N);return mix(c,h('cf946b'),.55*(1-ss(.6,1.,np.hypot((y-428)/6.5,(z+6)/3.2)))*(ax>28.5))
    if name=='white': return fill(WH,N)
    if name=='cloth': return fill(CL,N)
    if name=='obi': c=fill(h('a83a33'),N);return mix(c,h('6d211e'),.6*np.maximum(line(y-283.5-.03*x,.8),line(y-286.5+.02*x,.5)))
    if name=='torso':
        c=fill(BK,N);f=(z>4)
        v0=y-(379.5+1.10*ax);c=mix(c,SK,f*ss(-.2,.2,v0)*(y>378));c=mix(c,h('c98f66'),.45*f*(v0>0)*(y>378))
        c=mix(c,GO,f*line(y-375.5,4.8)*(ax<27));c=mix(c,D,f*.8*np.maximum(line(y-372.7,.7),line(y-378.4,.7))*(ax<27))
        for P in([(33.5,374),(38.7,362),(39,345),(48.5,321)],[(39,345),(30,298)]): f=(z>4)&((y<346)&(ax<40)|(y>=345)|(z>16+(ax>47)*4));d=seg(P,ax,y);c=mix(c,GO*.88,f*line(d,4.6));c=mix(c,D,f*.7*line(d-2.5,.7))
        c=mix(c,D,.5*f*line(x,.5)*(y<366)*(np.hypot(x,y-341)>23));c=mix(c,D,.45*(z<0)*line(x,.6))
        return mix(c,GO,crest(x,y-341,22)*f*(np.hypot(x,y-341)<23))
    if name=='plate':
        c=fill(h('3e3c44'),N);o=t>.5;cen=(np.abs(x)<60)&(z>30)
        for k in(1,2,3,4): c=mix(c,D,.55*line((u-k/5)*30,.35)*o)
        for hh in((.30,.545,.79) if True else ()): c=mix(c,D,.5*ss(0,.05,v-hh)*(1-ss(.05,.11,v-hh))*o)
        c=c*(1-.10*np.mod(np.floor(v/.245),2))[:,None]
        for hh in(.285,.53,.775):
            w=line((v-hh)*92+.35*np.sin(u*70),1.7)*(np.sin(u*46+hh*9)>-.72);c=mix(c,GO,w*o)
        e=np.minimum(u,1-u);c=mix(c,D,line((e-.105)*30,.5)*o);c=mix(c,GO,(1-ss(.085,.1,e))*o);c=mix(c,D,line((v-.835)*92,.7)*o*(v>.8));c=mix(c,GO*.98,ss(.835,.845,v)*o)
        return np.where(o[:,None],c,D)
    if name=='hakama': c=fill(h('37343a'),N);return mix(c,h('2c292f'),.5*(1-ss(120,150,y)))
    if name=='boot': return fill(h('3a373a'),N)
    if name=='shoe': c=fill(h('3c383b'),N);c=mix(c,D,.8*line(y-(17+.42*np.clip(38-z,-20,60)*.55),.9)*(z>4));return mix(c,h('2b282c'),1-ss(2.6,3.,y))
    if name=='hair': return fill(HA,N)
    if name=='face':
        c=fill(SK,N);f=z>8;X,Y=(x*6+557),(528-y)*6
        c=mix(c,HA,f*inside([(478,722),(520,736),(557,703),(595,736),(637,720),(628,745),(600,765),(557,800),(515,765),(488,748)],X,Y)*1.)
        c=mix(c,h('dba77e'),.35*f*ss(19,24,ax)*(y<436));c=mix(c,h('d9a57c'),.55*(n[:,1]<-.6));return c
    if name in('collarO','collarI'):
        c=fill(h('343138') if name[-1]=='O' else RD*.9,N);e=np.minimum(u,1-u);return mix(c,GO,np.maximum(ss(.80,.83,v),1-ss(.055,.062,e)))
    if name=='mantleO': e=np.minimum(u,1-u);c=fill(RD*.95,N);c=mix(c,h('5e1f1b'),.6*line((v-.845)*60,1.));return mix(c,GO,np.maximum(ss(.855,.87,v),1-ss(.028,.036,e)))
    if name=='lining': return fill(RI*.8,N)
    if name[:4]=='cape':
        inn=name[-1]=='i';k=name[4];k='F' if k=='C' and False else k;b=(RI if inn else RD)*{'C':.72 if inn else 1.,'F':.80,'G':.74,'S':1.03}[k]*(.80 if inn and k!='S' else 1.);c=fill(b,N)
        if k=='C': c=np.where((np.abs(u*10-5)>3)[:,None],(RI*.60 if inn else RD*.78),c)
        if k=='C' and not inn: c=c*(1-.13*np.exp(-((ax-(26+30*(390-y)/310))/(4+5*(390-y)/310))**2))[:,None]
        if k=='C' and not inn: r=np.hypot(x,y-184);c=mix(c,GO*(1-.10*np.exp(-((ax-44)/5)**2))[:,None],crest(x,y-184,62)*(r<64))
        if k=='S' and inn: c=mix(c,GO*(.92 if k=='S' else .6),crest(ax-113,y-178,43)*(np.hypot(ax-113,y-178)<44))
        return c
    if name=='hilt':
        c=fill(h('2e2622'),N);r=p-geo.Pm;d=geo.d;a=np.cross(d,[0,1,0]);a/=np.linalg.norm(a);b=np.cross(a,d);w=np.degrees(np.arctan2(r@b,r@a));w=(np.mod(w+45,90)-45)/57.3*4.6;g=np.mod(u,7.6)-3.8;return mix(c,h('dcc58c'),(np.abs(g)/2.5+np.abs(w)/1.7<1)*1.)
    if name=='saya': return fill(SAY,N)
    raise KeyError(name)
