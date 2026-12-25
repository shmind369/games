"""効果音の合成。ev.json(動きの位置)と camera.json(刃先)から時刻と強さを取る。python3 sfx.py → snd/*.wav"""
import json,numpy as np
from scipy.signal import butter,sosfilt,fftconvolve
from scipy.io import wavfile
SR=48000;N=60*SR;rng=np.random.default_rng(7);T=np.arange(N)/SR
E=json.load(open('ev.json'));C=json.load(open('../page/camera.json'))['cuts']
db=lambda x:10**(x/20)
def bp(x,a,b,o=2): return sosfilt(butter(o,[a,min(b,SR*.49)],'band',fs=SR,output='sos'),x)
def lp(x,f,o=2): return sosfilt(butter(o,f,'low',fs=SR,output='sos'),x)
def hp(x,f,o=2): return sosfilt(butter(o,f,'high',fs=SR,output='sos'),x)
def norm(x): return x/(np.abs(x).max()+1e-9)
def rmsn(x): return x/(np.sqrt(np.mean(x**2))+1e-12)
def cur(K,t=T): k=np.array(K,float);return np.interp(t,k[:,0],k[:,1])
def slow(per,lo,hi,seed):   # ゆっくり揺れる曲線
    r=np.random.default_rng(seed);n=int(60/per)+4;y=r.uniform(lo,hi,n);x=np.arange(n)*per-per;i=np.clip(((T-x[0])/per).astype(int),0,n-2);u=(T-x[i])/per;u=u*u*(3-2*u);return y[i]*(1-u)+y[i+1]*u
S={k:np.zeros((N,2)) for k in('ambience','flute','foley','fight')}
def put(tr,t,x,g=1,pan=0):   # pan -1..1
    i=int(t*SR);x=x[:max(0,N-i)];a=(np.clip(pan,-1,1)*.75+1)*np.pi/4;S[tr][i:i+len(x),0]+=x*g*np.cos(a)*1.2;S[tr][i:i+len(x),1]+=x*g*np.sin(a)*1.2
def tt(d): return np.arange(int(d*SR))/SR
def env(d,a,k): t=tt(d);return np.minimum(t/a,1)*np.exp(-t/k)
def nz(d): return rng.standard_normal(int(d*SR))
# ---- 風と川
wg=cur([[0,-30],[1.2,-19],[4,-19],[6,-20],[10,-22],[14,-25],[20,-24],[21.5,-22],[23.6,-14.5],[24.2,-18],[28,-20],[32,-19],[34.5,-17],[37.5,-16],[38.2,-19],[42,-19],[46,-20],[47,-24],[57.5,-24],[59,-18],[60,-18]])
rg=cur([[0,-34],[2.5,-27],[3.9,-24],[4.05,-18],[5.9,-18],[6.1,-23],[10,-25],[14,-29],[20,-28],[21.5,-26],[23.6,-18.5],[24.2,-23],[28,-26],[32,-22],[37.8,-21],[38.2,-26],[46,-27],[57.5,-28],[59,-23],[60,-23]])
for ch in(0,1):
    n=rng.standard_normal(N);w=0
    for j,(a,b,g) in enumerate([(70,180,1.),(170,420,.8),(380,800,.45),(750,1500,.16),(1500,4000,.05)]): w=w+rmsn(bp(n,a,b,1))*g*slow(1.1+.5*j,.15,1,50+j)*slow(4.3,.45,1,80)*slow(.7+.2*j,.7,1,90+j+ch*7)
    wh=0
    for j,f in enumerate((430,610)): wh=wh+rmsn(bp(rng.standard_normal(N),f*.93,f*1.07,2))*slow(1.9,0,1,120+j)**3*.22   # 欄干を抜ける風鳴り
    S['ambience'][:,ch]+=rmsn(w+wh)*db(wg)
    r=rmsn(bp(rng.standard_normal(N),250,1400,1))*.55*slow(.5,.6,1,140+ch)+rmsn(bp(rng.standard_normal(N),1400,6000,1))*.22*slow(.31,.4,1,150+ch)
    b=np.zeros(N)
    for t0 in rng.uniform(0,59.8,2600):   # 水の粒
        d=rng.uniform(.012,.06);f=rng.uniform(380,1900);t=tt(d*4);x=np.sin(2*np.pi*(f*t+f*rng.uniform(.5,3)*t*t))*np.exp(-t/d)*np.minimum(t/.002,1);i=int(t0*SR);b[i:i+len(x)]+=x[:N-i]*rng.uniform(.1,1)**2
    S['ambience'][:,ch]+=rmsn(r+rmsn(b)*.55)*db(rg)
# ---- 笛(陰旋法: レ ミ♭ ソ ラ シ♭)
D5,Es5,G5,A5,B5,D6,Es6,G6=[440*2**(k/12) for k in(5,6,10,12,13,17,18,22)]
ph=[(10.15,[(A5,1.55),(B5,.3),(A5,.55),(D6,1.15)]),(13.95,[(Es6,.34),(D6,1.35),(B5,.32),(A5,1.0)]),(17.2,[(G5,.42),(A5,.36),(B5,.52),(A5,1.25)]),(20.0,[(D6,.45),(G6,1.6),(Es6,.32),(D6,1.35)]),(24.0,[(B5,.5),(A5,1.25),(G5,.4),(Es5,.5),(D5,1.05)]),(28.0,[(G5,.3),(A5,.98)])]
f0=np.full(N,A5);am=np.zeros(N);vb=np.zeros(N);ch0=np.zeros(N)
for t0,L in ph:
    t=t0;P=sum(d for _,d in L)
    for j,(f,d) in enumerate(L):
        a,b=int(t*SR),int((t+d)*SR);u=np.arange(b-a)/SR;c=np.zeros(b-a)
        if j: c+=np.log2(L[j-1][0]/f)*np.exp(-u/.016)      # 指のすべり
        else: c+=-.045*np.exp(-u/.07)                       # 吹き始めは少し低い
        if d>.9: c+=(np.log2(2**(1/12))*np.exp(-((u-.02)/.022)**2))*(j>0)   # 打ち指
        f0[a:b]=f*2**c;vb[a:b]=np.clip((u-.4)/.6,0,1)*(d>.8);am[a:b]=1-.10*np.exp(-u/.03)*(j>0);ch0[a:b]+=np.exp(-u/.035)*(1 if j==0 else .35);t+=d
    a,b=int(t0*SR),int((t0+P)*SR);n=b-a;u=np.arange(n)/SR;am[a:b]*=np.minimum(u/.09,1)**1.3*np.minimum((P-u)/(.10 if t0>27 else .28),1)*(.78+.22*np.sin(np.pi*u/P))
    f0[a:b]*=2**(-(.03 if t0<27 else .07)*np.clip(1-(P-u)/.18,0,1)**2)
vib=np.sin(2*np.pi*np.cumsum(4.9+.5*slow(1.3,-1,1,200))/SR);f=f0*2**(vib*vb*20/1200+slow(.21,-4,4,201)/1200);am2=am*(1+.13*vib*vb)
p=2*np.pi*np.cumsum(f)/SR;s=np.sin(p)+.30*am2*np.sin(2*p+.4)+.13*am2**2*np.sin(3*p+1)+.045*am2**2*np.sin(4*p)+.02*np.sin(5*p)
br=rng.standard_normal(N);fl=s*am2*.5+rmsn(bp(br,700,2600,1))*am2*.018+rmsn(hp(br,3000,1))*am2*.010+rmsn(bp(br,900,4000,1))*ch0*(am2>0)*.05
def ir(d,k,dark,seed,pre=.012):
    r=np.random.default_rng(seed);x=r.standard_normal((int(d*SR),2))*np.exp(-np.arange(int(d*SR))/SR/k)[:,None];x=np.stack([lp(hp(x[:,i],220,1),dark,1) for i in(0,1)],1);return np.concatenate([np.zeros((int(pre*SR),2)),x/np.sqrt((x**2).sum(0))])
def rev(x,I): x=x if x.ndim==2 else np.stack([x,x],1);return np.stack([fftconvolve(x[:,i],I[:,i])[:N] for i in(0,1)],1)
far=cur([[0,-17],[10,-19],[14,-12.5],[14.01,-9],[19.9,-8],[20,-14],[23.5,-18],[24.05,-23],[27.9,-25],[28,-9.5],[60,-9.5]]);wet=cur([[0,.8],[13.98,.6],[14,.32],[19.98,.32],[20,.8],[27.98,1],[28,.32],[60,.32]])
dark=lp(fl,2300,1);m=cur([[0,.7],[13.98,.35],[14,0],[19.98,0],[20.02,.85],[27.98,1],[28.02,0],[60,0]]);fx=(fl*(1-m)+dark*m)*db(far)
pn=cur([[0,0],[14,.15],[20,.05],[20.01,-.35],[27.99,-.45],[28,0],[60,0]])
S['flute']+=np.stack([fx*(1-.4*np.maximum(pn,0)),fx*(1+.4*np.minimum(pn,0))],1)*(1-wet*.45)[:,None]+rev(fx*wet,ir(2.8,.62,3800,3,.03))*.75
# ---- 部品
def step(w,s,wood=1.):   # わらじ+板。w=体の重さ 0..1
    d=.45;t=tt(d);f=rng.uniform(.94,1.06)
    th=np.sin(2*np.pi*(f*(118-48*w)*t+f*10*(1-np.exp(-t/.02))/6))*env(d,.003,.05+.05*w)
    bd=sum(np.sin(2*np.pi*f*q*(1-.15*w)*t+rng.uniform(0,6))*np.exp(-t/k)*g for q,k,g in((205,.045,.5),(347,.03,.32),(560,.018,.18)))*np.minimum(t/.002,1)
    st=norm(bp(nz(d),900,5200,1))*env(d,.004,.022)*.35+norm(bp(nz(d),2200,7500,1))*env(d,.02,.045)*.10
    return norm(th*(.55+.6*w)+bd*.5*wood+st*(1-.3*w))*s*.8
def body(p):   # 突き・蹴りが入る音
    d=.6;t=tt(d);x=np.sin(2*np.pi*(58*t+1.7*(1-np.exp(-t/.022))))*env(d,.0015,.095)*1.1+norm(bp(nz(d),160,900,2))*env(d,.001,.045)*.8+norm(bp(nz(d),1200,5200,1))*env(d,.0005,.013)*.55
    return np.tanh(x*1.7)*p
def clack(p,low=1.,f=1.):   # 硬い木どうし
    d=.7;t=tt(d);x=sum(np.sin(2*np.pi*q*f*t+rng.uniform(0,6))*np.exp(-t/k)*g for q,k,g in((392,.075,.8),(1015,.05,.75),(1890,.032,.5),(2960,.02,.32),(4300,.012,.2)))*np.minimum(t/.0006,1)
    x+=norm(bp(nz(d),1500,8000,1))*env(d,.0004,.006)*.7+np.sin(2*np.pi*(70*t+1.2*(1-np.exp(-t/.02))))*env(d,.002,.1)*low;return np.tanh(x*.9)*p
def metal(p,f=1.,k=1.):
    d=1.2;t=tt(d);return sum(np.sin(2*np.pi*q*f*t+rng.uniform(0,6))*np.exp(-t/(kk*k))*g for q,kk,g in((2130,.16,.5),(3470,.12,.8),(5210,.10,.6),(7380,.06,.4),(9150,.03,.25)))*np.minimum(t/.0008,1)*p*.4
def creak(d,f,p):   # 木の軋み: こすれて止まるくり返し
    n=int(d*SR);u=np.linspace(0,1,n);rate=f*(1+.35*np.sin(np.pi*u)+.10*np.interp(u,np.linspace(0,1,9),rng.uniform(-1,1,9)));q=np.cumsum(rate)/SR;k=np.diff(np.floor(q),prepend=0)>0;x=k*rng.uniform(.5,1,n);y=0
    for r,k2,g in((310,.010,1),(720,.007,.8),(1340,.005,.5),(2250,.003,.25)): t=tt(.06);y=y+fftconvolve(x,np.sin(2*np.pi*r*t)*np.exp(-t/k2))[:n]*g
    return norm(y)*np.sin(np.pi*u)**.7*p
def breath(d,p,out=True):
    n=nz(d);u=np.linspace(0,1,len(n));y=sum(norm(bp(n,a,b,2))*g for a,b,g in(((380,640,1.),(1000,1500,.55),(2200,3100,.28)) if out else ((700,1100,.5),(1700,2600,.8),(3200,4800,.45))));e=(np.minimum(u/.18,1)*(1-u)**1.3) if out else (u**1.4*np.minimum((1-u)/.12,1));return y*e*p
def grain(seed,r=38): # 布の細かいむら
    g=np.random.default_rng(seed);n=int(60*r)+2;return np.interp(T*r,np.arange(n),g.uniform(.1,1,n)**1.8)
# ---- 布: 手と腰の速さに比例
def track(id,who,cols):
    A=np.array(E[id][who]);v=sum(np.linalg.norm(np.gradient(A[:,c:c+3],1/120,axis=0),axis=1)*g for c,g in cols);v=np.convolve(v,np.hanning(9)/np.hanning(9).sum(),'same');t0=E[id]['t0'];y=np.interp(T,t0+np.arange(len(v))/120,v,left=0,right=0);pn=np.interp(T,t0+np.arange(len(v))/120,np.clip(A[:,18],-1,1));dist=np.interp(T,t0+np.arange(len(v))/120,A[:,19]);return y,pn,dist
cl={w:(rmsn(bp(rng.standard_normal(N),1300,6500,1))*grain(300+i)+rmsn(bp(rng.standard_normal(N),350,1300,1))*.5*grain(310+i,17)) for i,w in enumerate(('ushi','ben'))}
for id in E:
    for w in('ushi','ben'):
        if w not in E[id]: continue
        v,pn,di=track(id,w,((6,.5),(9,.5),(12,.9)));g={'03':0,'04':.010,'05':.012,'06':.02,'07':.075,'08':.05,'09':.035,'10':.06,'11':.055,'12':.017}[id];x=cl[w]*np.minimum(v,6)**1.15*g*np.minimum(1.8/di,1.2)
        a=(pn*.6+1)*np.pi/4;S['foley']+=np.stack([x*np.cos(a),x*np.sin(a)],1)*1.2
def flap(d,p,r=11):   # 衣がはためく
    n=nz(d);t=tt(d);q=np.cumsum(r*(1+.35*np.interp(t,np.linspace(0,d,12),rng.uniform(-1,1,12))))/SR;e=(np.abs(np.sin(np.pi*q))**5)*np.interp(t,np.linspace(0,d,14),rng.uniform(.25,1,14));u=t/d;return (norm(bp(n,180,900,1))+norm(bp(n,900,4200,1))*.5)*e*np.sin(np.pi*u)**.6*p
# ---- 足音
def lands(id,w):
    A=np.array(E[id][w]);out=[]
    for k in(0,3):
        p=A[:,k:k+3];m=np.linalg.norm(np.diff(p,axis=0),axis=1)*120>.25;i=0
        while i<len(m):
            if m[i]:
                j=i
                while j<len(m) and m[j:j+4].any(): j+=1
                h=p[i:j+1,1].max()-p[min(j,len(p)-1),1]
                if h>.04 and j<len(m)-2: out.append((j/120-.03,h,A[min(j,len(A)-1),18]))
                i=j
            i+=1
    return out
for id in E:
    t0=E[id]['t0']
    for w in('ushi','ben'):
        if w not in E[id] or id in('03','06','12'): continue
        for t,h,pn in lands(id,w): put('foley',t0+t,step(.85 if w=='ben' else .25,1),{'04':cur([[0,.05],[4,.12]],t),'05':.13,'07':.2,'08':.2,'09':.42 if w=='ben' else .13,'10':.24,'11':.55}[id],pn*.6)
# ---- 03 弁慶の静けさ: 息だけ
put('foley',6.6,breath(1.5,.018,False));put('foley',8.3,breath(1.7,.022))
# ---- 07 立ち上がる: 木の軋み、薙刀をつかむ、石突をつく
put('foley',24.70,clack(.10,.2,.8),1,.3)
for t,d,f,p,pn in((24.75,.7,34,.075,.1),(25.35,1.15,24,.13,-.05),(26.35,.55,41,.06,.1),(30.95,.5,30,.025,-.3),(33.1,.6,27,.04,-.5),(43.2,.7,25,.07,0)): put('foley',t,creak(d,f,p),1,pn)
put('foley',27.16,clack(.42,1.2,.62),1,.1);put('foley',27.165,step(1,.5),1,.1);put('foley',27.17,metal(.035,1.05,.7),1,.1);put('foley',25.5,breath(1.1,.03,False));put('foley',27.3,breath(.6,.035))
# ---- 08 笛を納める
put('foley',29.35,breath(.45,.03));put('foley',31.45,norm(bp(nz(.38),900,5200,1)*np.sin(np.pi*np.linspace(0,1,int(.38*SR)))**1.2)*.11);put('foley',31.74,clack(.07,.1,1.5));put('foley',31.0,flap(.5,.03,9))
# ---- 09 / 10 / 11
put('foley',34.1,flap(1.6,.035,7),1,.5);put('foley',36.4,metal(.03,.95,.8),1,-.5)
put('foley',38.3,flap(1.5,.30,10),1,-.1);put('foley',39.35,flap(1.0,.26,13),1,.15);put('foley',40.6,flap(1.3,.13,8),1,.2)
for t,g in((38.72,.10),(39.42,.17)): put('foley',t,norm(bp(nz(.16),500,3500,1)*np.hanning(int(.16*SR))**1.5)*g)   # 構えが決まる袖の音
for t,p,f in((42.92,.075,1.0),(43.02,.04,1.12),(43.72,.09,.94),(43.83,.035,1.2),(45.1,.022,1.05)): put('foley',t,metal(p,f,.8),1,.15)
put('foley',42.88,clack(.09,.2,.75),1,-.1);put('foley',42.35,breath(1.0,.045,False));put('foley',44.0,breath(1.7,.075))
# ---- 12 戦闘
Z=46.;A=np.array(C['12']['tip']);c12=np.array(C['12']['f']);F=C['12']['tipFps'];tip=A[:,3:6];v=np.linalg.norm(np.gradient(tip,1/F,axis=0),axis=1);v=np.convolve(v,np.hanning(7)/np.hanning(7).sum(),'same');tx=Z+np.arange(len(v))/F
vy=np.abs(np.gradient(tip[:,1],1/F))/np.maximum(np.linalg.norm(np.gradient(tip,1/F,axis=0),axis=1),.1);sp=np.interp(tx-Z,[9.7,9.95,10.75,11.0],[0,1,1,0]);v=v*(1-sp*(1-(.42+.42*vy**2)))   # 回転は刃が縦に通るたびに鳴る
def sideP(z,t): return np.clip((z-np.interp(t,Z+np.arange(len(c12))/30,c12[:,5]))/2.6,-1,1)
def woosh(vv,tn,ref,bands,g,pan):
    x=0;u=np.clip(np.interp(T,tn,vv,left=0,right=0)/ref,0,1.6);b=rng.standard_normal(N)
    for a,c,k,q in bands: x=x+rmsn(bp(b,a,c,1))*k*u**q
    a=(pan*.7+1)*np.pi/4;S['fight'][:]+=np.stack([x*np.cos(a),x*np.sin(a)],1)*1.2*g
tz=np.interp(T,tx,tip[:,2],left=0,right=0)
woosh(v,tx,24,((90,260,.9,2.2),(260,700,1.,2.6),(700,1800,.7,3.4),(1800,5200,.28,4.6)),.20,sideP(tz,T))
U=np.array(E['12']['ushi']);tu=Z+np.arange(len(U))/120
for k,g in((0,.075),(3,.085),(6,.05),(9,.05)):
    q=np.linalg.norm(np.gradient(U[:,k:k+3],1/120,axis=0),axis=1);q=np.maximum(np.convolve(q,np.hanning(9)/np.hanning(9).sum(),'same')-3.5,0);woosh(q,tu,11,((260,800,1.,1.8),(800,2400,.8,2.3),(2400,6500,.25,3.)),g,sideP(np.interp(T,tu,U[:,k+2]),T))
for w in('ushi','ben'):
    for t,h,pn in lands('12',w):
        if w=='ushi' and h>.9: continue
        put('fight',Z+t,step(.85 if w=='ben' else .3,1),(.55 if w=='ben' else .30)*min(1.2,.6+h*4),pn*.7)
    A2=np.array(E['12'][w])     # 足が板をこする音
    for k in(0,3):
        q=np.linalg.norm(np.gradient(A2[:,k:k+3],1/120,axis=0),axis=1);lo=A2[:,k+1]<np.percentile(A2[:,k+1],20)+.045;y=np.interp(T,tu,np.minimum(q,7)*lo,left=0,right=0);y=np.convolve(y,np.ones(960)/960,'same');x=rmsn(bp(rng.standard_normal(N),500,3600,1))*grain(400+k,60)*y*(.011 if w=='ben' else .006);S['fight']+=np.stack([x,x],1)
for t,g in((1.06,.5),(5.82,.4),(11.36,.4)): put('fight',Z+t,step(.45,1),g,-.2)     # 踏み切り
for t,g,pn in((6.98,.75,.45),(12.68,.7,.5),(9.12,.35,.2)): put('fight',Z+t,step(.55,1),g,pn);put('fight',Z+t+.028,step(.4,1),g*.7,pn)
hit=C['12']['fx']['hit'];H=lambda i:float(sideP(hit[i][3],Z+hit[i][0]))
for i,g in((0,.50),(1,.56),(5,.55),(6,.72)): put('fight',Z+hit[i][0],body(g),1,H(i)*.6)
put('fight',Z+hit[4][0],body(.5),1,H(4)*.6);put('fight',Z+hit[4][0],norm(bp(nz(.12),900,5000,1))*env(.12,.0006,.02)*.5)   # 掌底は平手の張り
put('fight',Z+hit[2][0],clack(.42,.8,.85));put('fight',Z+hit[2][0]+.004,body(.36))                       # 柄で押し返す
put('fight',Z+hit[3][0],clack(.62,.9,1.));put('fight',Z+hit[3][0]+.002,body(.25))                       # 蹴りを柄で受ける
put('fight',Z+hit[7][0],clack(.72,1.4,.8));put('fight',Z+hit[7][0]+.002,body(.45));put('fight',Z+hit[7][0]+.003,metal(.20,.9,1.3))  # 飛び蹴りと柄
put('fight',Z+4.22,step(1,1),.8,-.2);put('fight',Z+4.23,metal(.06,.9,1),1,-.3)                         # 縦斬りの踏み込み
for t,p in((.55,.03),(5.42,.03),(9.72,.05),(12.9,.05)): put('fight',Z+t,metal(p,rng.uniform(.92,1.1),.8))
put('fight',Z+.35,breath(.6,.035,False));put('fight',Z+9.35,breath(.7,.06,False),1,-.4);put('fight',Z+13.0,breath(.9,.06),1,-.5)
# ---- まとめ
I=ir(1.1,.20,3200,9);S['foley']+=rev(S['foley'],I)*.16;S['fight']+=rev(S['fight'],ir(1.6,.33,3000,10))*.20
G={'ambience':-9,'flute':0,'foley':2,'fight':-1.5};mix=0
fade=np.minimum(np.minimum(T/.7,1),np.clip((60-T)/.45,0,1))[:,None]
for k in S: S[k]=np.stack([hp(S[k][:,i],32,1) for i in(0,1)],1)*db(G[k])*fade;mix=mix+S[k]
pk=np.abs(mix).max(1);from_=np.maximum.reduceat(pk,np.arange(0,N,48));w=20;need=np.minimum(1,.80/np.maximum(from_,1e-6));from scipy.ndimage import minimum_filter1d,uniform_filter1d
gr=uniform_filter1d(minimum_filter1d(need,2*w+1),w);gr=np.interp(np.arange(N),np.arange(len(gr))*48+24,gr);print('最大の抑え',round(20*np.log10(gr.min()),1),'dB','元のピーク',pk.max().round(2))
for k,x in list(S.items())+[('mix',mix)]: wavfile.write(f'snd/{k}.wav',SR,np.round(np.clip(x*gr[:,None],-1,1)*32767).astype(np.int16))
