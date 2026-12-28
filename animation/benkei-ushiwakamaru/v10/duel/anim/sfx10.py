"""v5 の効果音。部品は sfx/sfx2/sfx3、当たりと風切りと土台は作り直し。python3 sfx5.py → snd/*.wav"""
import json
ST=json.load(open('../page/stage.json'))['cuts'];TL=round(ST[-1]['t'][1],4);TS={c['id']:c['t'][0] for c in ST}
s=open('sfx3.py').read()
def rp(a,b,n=None):
    global s
    assert a in s,a[:80]; s=s.replace(a,b)
a=s.index('wg=cur([[');b=s.index('\n',a);wl={'01':-19,'02':-24,'03':-23,'04':-19,'05':-21,'09':-17,'10':-21,'13':-18,'15':-23,'17':-21,'18':-27,'19':-18,'20':-23,'21':-19,'23':-23,'24':-18}
s=s[:a]+'wg=cur(%s);rg=wg-8'%[[0,-20]]+s[b:]
K=[[0,-22]]
for c in ST:
    if c['id'] in wl: K+=[[max(.1,c['t'][0]),K[-1][1]],[c['t'][0]+.4,wl[c['id']]]]
s=s.replace('wg=cur([[0, -20]])','wg=cur(%s)'%K)
rp('139.9',str(TL));rp('139.7',str(round(TL-.2,2)))
rp(',.19 if id!=\'21\' else .24,',',.30 if id!=\'21\' else .40,')
# 新しい部品
new='''
def hann(d,p=1.): n=int(d*SR);return np.hanning(n)**p
def bandn(d,a,b): return rmsn(bp(nz(d),a,b,2))*.25
def grains(d,k,a,b,seed=0):   # 破片がぱらぱら落ちる
    n=int(d*SR);x=np.zeros(n)
    for _ in range(int(26*k)):
        t0_=rng.exponential(d*.28);i=int(t0_*SR);q=rng.uniform(.008,.03);t=tt(q*3)
        if i+len(t)>=n: continue
        f=rng.uniform(a,b);x[i:i+len(t)]+=np.sin(2*np.pi*f*t)*np.exp(-t/q)*rng.uniform(.2,1)*np.exp(-t0_/d)
    return norm(x) if np.abs(x).max()>0 else x
def suck(d,p):   # 当たる直前へ吸い込まれる風
    n=int(d*SR);u=np.linspace(0,1,n);return (bandn(d,120,700)[:n]*u**2.2+bandn(d,700,4200)[:n]*u**4*.8)*np.minimum((1-u)/.04,1)*p*3
def hitx(k,kd):   # 当たり: 破裂 → 肉・木 → 沈む低音 → 余韻
    d=1.1+1.2*k;t=tt(d);x=norm(bp(nz(d),1300,6000,1))*(np.exp(-t/.004)*.60+np.exp(-t/.014)*.20)
    x+=norm(bp(nz(d),170,850,2))*np.exp(-t/(.038+.026*k))*1.05+norm(bp(nz(d),65,240,2))*np.exp(-t/(.10+.07*k))*1.25
    f0,f1=(150,44) if kd!='s' else (135,50);ph=f1*t+(f0-f1)*.034*(1-np.exp(-t/.034));x+=np.sin(2*np.pi*ph)*np.exp(-t/(.16+.14*k))*1.9+np.sin(4*np.pi*ph+.5)*np.exp(-t/(.08+.06*k))*.6
    y=np.tanh(x*(1.5+.7*k))*.72;sb=np.sin(2*np.pi*(33*t+24*.09*(1-np.exp(-t/.09))))*np.minimum(t/.012,1)*np.exp(-t/(.22+.34*k))*(.32+.62*k)
    rm=rmsn(lp(bp(nz(d),36,420,1),300))*np.minimum(t/.03,1)*np.exp(-t/(.24+.36*k))*.17*k
    return y*(.55+.35*k)+sb*.8+rm
def swish(k,d=.34):   # 重い刃の風切り。低 → 高 → 低 と通り抜ける
    n=int(d*SR);u=np.linspace(0,1,n);g=lambda c,w:np.exp(-((u-c)/w)**2);return (bandn(d,70,260)[:n]*g(.50,.24)*1.5+bandn(d,260,900)[:n]*g(.46,.15)*1.2+bandn(d,900,3200)[:n]*g(.42,.09)*.9+bandn(d,3200,9000)[:n]*g(.40,.055)*.5)*k*2.6
def slowm(d,p):   # 時が延びる低いうなり
    n=int(d*SR);t=np.arange(n)/SR;u=t/d;return (np.sin(2*np.pi*(62*t-14*t*t/d))*.7+bandn(d,60,240)[:n]*1.6)*np.sin(np.pi*u)**1.2*p
'''
rp('for id in ids:\n    Z=t0[id]\n    for q in C[id][',new+'for id in ids:\n    Z=t0[id]\n    for q in C[id][')
# 打撃・風切りの行を入れ替え
def line(k,body):
    global s
    import re
    m=re.search(r"        (el)?if k=='%s': .*\n"%k,s);assert m,k;s=s[:m.start()]+"        %sif k=='%s': %s\n"%(m.group(1) or '',k,body)+s[m.end():]
line('swing',"put('fight',t-.17,swish(.62 if g=='thr' else .80,.30 if g=='thr' else .40),1,.1);put('fight',t-.42,suck(.26,.10),1,.25);put('fight',t+.05,metal(.045,.92,.9),1,.1)")
line('near',"put('fight',t-.09,swish(.55,.20),1,-.2);put('fight',t+.01,metal(.10,1.05,1.0),1,-.1)")
line('clack',"put('fight',t,clack(.42*g,.6,.92+.1*rng.random()));put('fight',t+.003,metal(.17*g,.95+.1*rng.random(),1.4))")
line('body',"put('fight',t,body(.40*g),1,.05);put('fight',t,hitx(.45*g,'h')*.5,1,.05)")
line('floor',"put('fight',t,clack(.40,1.3,.62),1,.05);put('fight',t+.004,metal(.20,.85,1.6),1,.05)")
line('thud',"put('fight',t+.02,flap(.7,.24,12),1,-.2);put('fight',t+.03,slab(.7));put('foley',t+.05,breath(.35,.22),1,-.2)")
line('final',"put('fight',t,boom(1.1));put('fight',t+.05,flap(1.2,.3,14))")
line('big',"put('fight',t-.30,swish(1.35,.62));put('fight',t-.62,suck(.42,.22));put('fight',t-.05,low(.55,58,.8,.2))")
line('burst',"put('fight',t,hitx(.55,'f')*.75,1,-.35);put('fight',t+.01,swish(.75,.45),1,-.3);put('fight',t+.03,grains(.5,.6,500,2200)*.05,1,-.35);put('fight',t+.05,flap(.8,.24,14),1,-.2)")
line('jump',"put('fight',t-.01,step(.6,1),.7,-.15);put('fight',t+.0,swish(.45,.30),1,-.1);put('fight',t+.02,flap(.6,.18,12),1,-.1)")
rp("def boom(p)","def slab(p): t=tt(.8);return np.tanh(sum(np.sin(2*np.pi*f*t+rng.uniform(0,6))*np.exp(-t/k)*g for f,k,g in((96,.12,1),(163,.08,.7),(241,.05,.5),(388,.03,.3)))*1.3)*p\ndef boom(p)")
# 当たりの列・直前の静けさ・スローの低音・土台
rp("I=ir(1.1,","""DK=np.ones(N);HB=[]
for id in ids:
    Z=t0[id];Wq=np.array(C[id]['W']);ims=C[id]['fx']['imp']
    for q in ims:
        t=Z+q[0];k=q[1];kd=q[5];h=q[6]/30;pn=float(np.clip((q[4]-C[id]['f'][min(len(C[id]['f'])-1,round(q[0]*30))][5])/2.6,-1,1))*.4;gx=.62+.34*k
        if id=='15' and k<.6: put('fight',t,creak(.4,40,.14));continue
        put('hits',t,hitx(k*(1.15 if kd=='h' else .9),kd),gx,pn)
        if kd=='s': put('hits',t,clack(.30+.2*k,1.1,.66+.15*rng.random()),1,pn);put('hits',t+.004,metal(.10+.07*k,.75+.17*rng.random(),2.),1,pn)
        if kd=='f': put('hits',t,slab(.5*k),1,pn);put('hits',t+.03,grains(.8,k*1.4,480,2600)*.16,1,pn);put('hits',t+.02,creak(.4,30,.10),1,pn)
        if k>.8 and kd!='f': put('fight',t-.30,suck(.29,.10+.10*k),1,pn);put('hits',t+h,swish(.55*k,.34),1,pn)
        if k>1.2: put('hits',t+.01,grains(1.1,1.5,300,1500)*.06,1,pn)
        HB.append((t,k))
        d=.05+.07*min(k,1.4);m=(T>t-d)&(T<t-.004);DK[m]=np.minimum(DK[m],.22 if k>.8 else .5);m=(T>=t)&(T<t+.5);DK[m]=np.minimum(DK[m],1-.55*np.exp(-(T[m]-t)/.18))
    r=np.diff(Wq)*30;i=0;hd=np.zeros(len(r),bool)
    for q in ims: a_=round(q[0]*30);hd[a_:a_+int(q[6])+1]=True
    while i<len(r):
        if r[i]<.72 and r[i]>.1 and not hd[i]:
            j=i
            while j<len(r) and r[j]<.8 and not hd[j]: j+=1
            if j-i>=3: put('fight',Z+i/30-.03,slowm(max(.32,(j-i)/30+.15),.30))
            i=j
        i+=1
DK=np.convolve(DK,np.hanning(481)/np.hanning(481).sum(),'same')[:N]
lv=cur(sum([[[max(.01,t0[i]-.01),a],[t0[i]+.6,b]] for i,a,b in(('01',-60,-31),('02',-30,-27),('04',-27,-23),('08',-23,-27),('10',-26,-21),('13',-22,-23),('15',-21,-20),('17',-21,-28),('18',-29,-36),('19',-34,-20),('21',-20,-23),('23',-25,-21),('24',-34,-40))],[]))
dr=0
for ch in(0,1):
    x=sum(np.sin(2*np.pi*f*T*(1+.0011*(ch*2-1)*(j%2))+j)*g*(.6+.4*np.sin(2*np.pi*T/(5.3+1.7*j)+j*2+ch)) for j,(f,g) in enumerate(((36.7,1.),(55.,.7),(73.4,.6),(77.8,.22),(110.,.25),(146.8,.10))))
    y=rmsn(bp(rng.standard_normal(N),28,150,1))*slow(1.7,.4,1,400+ch)*1.1+rmsn(bp(rng.standard_normal(N),150,520,1))*.22*slow(.9,.2,1,410+ch);S['bed'][:,ch]=(rmsn(x)*.75+rmsn(y))*db(lv)
for k in('ambience','bed','foley','fight'): S[k]*=(DK**(1 if k!='fight' else .35))[:,None]
S['hits']+=rev(S['hits'],ir(1.9,.42,2600,21))*.24;S['hits']=np.tanh(S['hits']/1.15)*1.15
I=ir(1.1,""")
rp("('ambience','foley','fight')}","('ambience','bed','foley','fight','hits')}")
rp("q=t0['23']+2.1;S['fight']+=rev(S['fight']*((T>q-.01)&(T<q+.35))[:,None],ir(2.6,.8,2400,11))*.35","q=t0['23']+C['23']['fx']['imp'][0][0];S['hits']+=rev(S['hits']*((T>q-.01)&(T<q+.35))[:,None],ir(2.8,.9,2200,11))*.5")
rp("G={'ambience':-9,'foley':3,'fight':-5.5}","G={'ambience':-200,'bed':-200,'foley':3,'fight':-6,'hits':-5.5}")
rp("hp(S[k][:,i],32,1)","hp(S[k][:,i],24,1)")
rp("from scipy.ndimage import minimum_filter1d,uniform_filter1d","""from scipy.ndimage import minimum_filter1d,uniform_filter1d
e=np.sqrt(uniform_filter1d((mix**2).mean(1),int(.25*SR)));cg=np.minimum(1,(np.maximum(e,1e-6)/.13)**-.35);cg=cg/np.maximum(cg.max(),1e-6)
for k in S: S[k]=S[k]*cg[:,None]*1.35
mix=mix*cg[:,None]*1.35""")
open('sfx10_gen.py','w').write(s)
s=s.replace("f'snd/{k}.wav'","f'snd10/{k}.wav'");assert 'snd10/' in s
exec(compile(s,'sfx10_gen','exec'))
