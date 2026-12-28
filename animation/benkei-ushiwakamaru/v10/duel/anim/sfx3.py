"""決闘24カットの効果音。部品は sfx.py と同じ。時刻は動き(ev3.json)と camera.json の snd から。python3 sfx3.py → snd/*.wav"""
src=open('sfx.py').read().replace("N=60*SR","N=int(139.9*SR)").replace("'ev.json'","'ev3.json'").replace("int(60/per)","int(139.9/per)").replace("0,59.8,2600","0,139.7,6060").replace("n=int(60*r)+2","n=int(139.9*r)+2")
a=src.index('# ---- 風と川');b=src.index('# ---- 部品');c=src.index("# ---- 布");i0=src.index("def ir(");i1=src.index("far=cur(")
s2=open('sfx2.py').read();sl=s2[s2.index("def slide("):s2.index("z=t0['16'];put(")];gr_=s2[s2.index("def grip("):s2.index("put('foley',z+.47")]
X_=[src[:a],src[i0:i1],src[src.index('for ch in(0,1)'):src.index('# ---- 笛')],src[b:c],src[c:src.index("for id in E:\n    for w in('ushi','ben'):\n        if w not in E[id]: continue\n        v,pn")],src[src.index("def flap("):src.index("# ---- 足音")],src[src.index("def lands("):src.index("for id in E:\n    t0=")]]
exec(X_[0]);exec(X_[1]);S={k:np.zeros((N,2)) for k in('ambience','foley','fight')};ids=sorted(E);t0={k:E[k]['t0'] for k in E}
wg=cur([[0, -20], [6, -19], [6.1, -26], [16, -25], [16.2, -22], [40, -19], [46, -22], [64, -21], [68, -18], [76, -20], [80, -24], [90, -25], [93.9, -19], [96.9, -17], [98.9, -22], [113.9, -22], [119.9, -24], [121.9, -34], [124.3, -34], [126.9, -24], [131.9, -20], [139.9, -18]]);rg=wg-8
for q in X_[2:4]+X_[4:]: exec(q)
exec(gr_);t0={k:E[k]['t0'] for k in E};ids=sorted(E)
for id in ids:   # 衣ずれ
    g={'01':.018,'02':.03,'03':.02,'09':.022,'18':.02,'24':.03}.get(id,.030)
    for w in('ushi','ben'):
        if w not in E[id]: continue
        v,pn,di=track(id,w,((6,.5),(9,.5),(12,.9)));x=cl[w]*np.minimum(v,6)**1.1*g*np.minimum(1.8/np.maximum(di,.8),1.2);a=(pn*.6+1)*np.pi/4;S['foley']+=np.stack([x*np.cos(a),x*np.sin(a)],1)*1.2
def woosh(vv,tn,ref,bands,g,pan):
    i,j=int(tn[0]*SR),min(N,int(tn[-1]*SR));Q=T[i:j];u=np.clip(np.interp(Q,tn,vv)/ref,0,1.5);b=rng.standard_normal(j-i);x=0
    for a,c,k,q in bands: x=x+rmsn(bp(b,a,c,1))*k*u**q
    a=(np.interp(Q,tn,pan)*.7+1)*np.pi/4;S['fight'][i:j]+=np.stack([x*np.cos(a),x*np.sin(a)],1)*1.2*g
for id in ids:   # 刃と体の風切り、足音、足のこすれ
    Ct=C[id];f=np.array(Ct['f']);cz=lambda t:np.interp(t,np.arange(len(f))/30,f[:,5]);P=lambda z,t:np.clip((z-cz(t))/2.6,-1,1);ct=lambda t:np.interp(t,np.arange(len(f))/30,f[:,0])
    if Ct.get('tip'):
        F=Ct['tipFps'];tip=np.array(Ct['tip'])[:,3:6];v=np.linalg.norm(np.gradient(tip,1/F,axis=0),axis=1);v=np.convolve(v,np.hanning(9)/np.hanning(9).sum(),'same');tl=np.arange(len(v))/F
        for q in Ct.get('cuts') or []: pass
        woosh(np.maximum(v-1.5,0),t0[id]+tl,22,((80,200,.8,1.6),(200,520,1.1,2.),(520,1400,.9,2.7),(1400,3800,.42,3.8),(3800,9000,.12,4.8)),.19 if id!='21' else .24,P(tip[:,2],tl))
    for w in('ushi','ben'):
        if w not in E[id]: continue
        A=np.array(E[id][w]);tl=np.arange(len(A))/120
        if w=='ushi':
            for k,g in((0,.035),(3,.04),(6,.035),(9,.04),(12,.03)):
                q=np.linalg.norm(np.gradient(A[:,k:k+3],1/120,axis=0),axis=1);q=np.maximum(np.convolve(q,np.hanning(11)/np.hanning(11).sum(),'same')-3.2,0);woosh(np.minimum(q,14),t0[id]+tl,11,((260,800,1.,1.8),(800,2400,.8,2.3),(2400,6500,.25,3.)),g,P(A[:,14],tl))
        if id in('02','03','18'): continue
        air=[(q[0]) for q in Ct['fx']['snd'] if q[1] in('land','rail')]
        for t,h,pn in sorted(lands(id,w)):
            if w=='ushi' and any(abs(t-q)<.12 for q in air): continue
            put('fight',t0[id]+t,step(.88 if w=='ben' else .28,1),(.55 if w=='ben' else .26)*min(1.15,.5+h*3.2),pn*.7)
        for k in(0,3):
            q=np.linalg.norm(np.gradient(A[:,[k,k+2]],1/120,axis=0),axis=1);lo=A[:,k+1]<A[:,k+1].min()+.03;y=np.interp(T,t0[id]+tl,np.minimum(q,6)*lo,left=0,right=0);i,j=int(t0[id]*SR),min(N,int((t0[id]+E[id]['T'])*SR));y=y[i:j];x=rmsn(bp(rng.standard_normal(j-i),500,3600,1))*y*(.008 if w=='ben' else .005);S['fight'][i:j]+=np.stack([x,x],1)
exec(sl)
def low(p,f=62,d=.7,k=.16): t=tt(d);return np.sin(2*np.pi*(f*t+2.2*(1-np.exp(-t/.03))))*env(d,.002,k)*p
def wh(p,d=.35,lo=300,hi=3000): n=int(d*SR);u=np.linspace(0,1,n);return norm(bp(nz(d)[:n],lo,hi,1))*np.sin(np.pi*u**.7)**2*p
def boom(p): t=tt(1.6);return np.tanh((np.sin(2*np.pi*(46*t+4*(1-np.exp(-t/.05))))*env(1.6,.002,.38)*1.3+norm(bp(nz(1.6),60,400,1))*env(1.6,.002,.12))*1.5)*p
for id in ids:
    Z=t0[id]
    for q in C[id]['fx']['snd']:
        t=Z+q[0];k=q[1];g=q[2] if len(q)>2 else 1
        if k=='swing': put('fight',t-.10,np.sin(2*np.pi*(96*tt(.5)-40*tt(.5)**2))*np.exp(-((tt(.5)-.12)/.07)**2)*(.10 if g=='thr' else .20),1,.1);put('fight',t+.08,metal(.03,.92,.8),1,.1)
        elif k=='land': put('fight',t,step(.5,1),.55+.2*min(1,g),-.2);put('fight',t+.03,step(.4,1),.4,-.1);put('fight',t+.01,flap(.4,.10,13),1,-.1)
        elif k=='rail': put('fight',t,step(.45,1),.6,0);put('fight',t+.01,clack(.18,.6,.6));put('fight',t+.05,creak(.35,36,.06))
        elif k=='jump': put('fight',t-.01,step(.45,1),.5,-.15);put('fight',t+.02,flap(.6,.16,12),1,-.1)
        elif k=='burst': put('fight',t,step(.6,1),.85,-.4);put('fight',t+.01,wh(.22,.4),1,-.3);put('fight',t-.05,creak(.25,38,.08),1,-.4);put('fight',t+.05,flap(.8,.20,14),1,-.2)
        elif k=='near': put('fight',t-.05,wh(.16,.22,1200,6000),1,-.15);put('fight',t+.03,metal(.045,1.05,.8),1,-.1)
        elif k=='clack': put('fight',t,clack(.66*g,.95,.92+.1*rng.random()));put('fight',t+.002,body(.32*g));put('fight',t+.003,metal(.13*g,.95+.1*rng.random(),1.2));put('fight',t,low(.22*g))
        elif k=='body': put('fight',t,body(.72*g),1,.05);put('fight',t,norm(bp(nz(.12),900,5000,1))*env(.12,.0006,.02)*.35*g)
        elif k=='floor': put('fight',t,clack(.42,1.3,.62),1,.05);put('fight',t+.004,metal(.16,.85,1.4),1,.05);put('fight',t+.01,step(.9,1),.6)
        elif k=='slide': slide(t,.5,.55*g,-.35)
        elif k=='thud': put('fight',t,step(1,1),.8,-.2);put('fight',t+.01,body(.45),1,-.2);put('fight',t+.02,flap(.7,.16,12),1,-.2)
        elif k=='thud2': put('fight',t,step(.8,1),.5,-.2)
        elif k=='grip': put('foley',t,grip(.36,.55),1,-.1);put('foley',t+.33,grip(.16,.18),1,-.1);put('foley',t+.2,creak(.4,46,.06))
        elif k=='bstep': put('fight',t,step(1,1),.9,.1);put('fight',t+.03,creak(.45,28,.10),1,.1);put('fight',t,low(.2,55))
        elif k=='bbreath': put('foley',t,breath(.95,.13),1,.35)
        elif k=='ubreath': put('foley',t,breath(.8,.10),1,-.3)
        elif k=='ubreathIn': put('foley',t,breath(.5,.09,False),1,-.3)
        elif k=='windy': put('foley',t,flap(2.4,.09,7),1,-.1)
        elif k=='arm': put('fight',t,wh(.18,.25));put('fight',t+.08,metal(.04))
        elif k=='creak': put('fight',t,creak(.9,32,.16));put('foley',t,grip(.5,.25))
        elif k=='broar': put('foley',t,breath(.55,.16,False),1,.3);put('fight',t+.5,flap(.7,.25,13),1,.3)
        elif k=='big': put('fight',t-.2,wh(.5,.6,90,900),1,.0);put('fight',t-.08,wh(.3,.4,700,4000));put('fight',t-.05,low(.45,58,.8,.2))
        elif k=='charge': put('foley',t,grip(.6,.35),1,-.3);put('foley',t+.1,breath(.8,.09,False),1,-.3)
        elif k=='bturn': put('fight',t,flap(.6,.25,12),1,.2);put('fight',t+.15,step(.9,1),.6,.2)
        elif k=='final': put('fight',t,body(1.0));put('fight',t,boom(.95));put('fight',t+.002,clack(.35,1.2,.7));put('fight',t+.004,norm(bp(nz(.5),700,7000,1))*env(.5,.0008,.09)*.5);put('fight',t+.05,flap(1.2,.3,14))
        elif k=='knee': put('fight',t,step(1,1),1.05,.2);put('fight',t+.02,body(.45),1,.2);put('fight',t+.02,low(.4,52,.9,.22));put('fight',t+.06,creak(.6,24,.12),1,.2)
        elif k=='butt': put('fight',t,clack(.42,1.2,.62),1,.2);put('fight',t+.01,metal(.05,1.05,.8),1,.2)
        elif k=='bowcloth': put('foley',t,flap(1.1,.13,8),1,.35)
        elif k=='handfloor': put('foley',t,step(.4,1),.22,.35);put('foley',t+.12,step(.4,1),.18,.35)
        else: raise SystemExit('知らない音 '+k)
I=ir(1.1,.20,3200,9);S['foley']+=rev(S['foley'],I)*.16;S['fight']+=rev(S['fight'],ir(1.6,.33,3000,10))*.20
q=t0['23']+2.1;S['fight']+=rev(S['fight']*((T>q-.01)&(T<q+.35))[:,None],ir(2.6,.8,2400,11))*.35   # 決着だけ長く響かせる
G={'ambience':-9,'foley':3,'fight':-5.5};mix=0;fade=np.minimum(np.minimum(T/.6,1),np.clip((139.9-T)/1.4,0,1))[:,None]
for k in S: S[k]=np.stack([hp(S[k][:,i],32,1) for i in(0,1)],1)*db(G[k])*fade;mix=mix+S[k]
from scipy.ndimage import minimum_filter1d,uniform_filter1d
q=np.abs(mix).max(1);fr=np.maximum.reduceat(q,np.arange(0,N,48));need=np.minimum(1,.84/np.maximum(fr,1e-6));gr=uniform_filter1d(minimum_filter1d(need,41),20);print('抑え',round(20*np.log10(gr.min()),1),'dB / 3dB以上の割合',round(float((gr<.708).mean()*100),2),'% ピーク',q.max().round(2),'最大の時刻',np.argsort(gr)[:1]*.001);gr=np.interp(np.arange(N),np.arange(len(gr))*48+24,gr)
for k,x in list(S.items())+[('mix',mix)]: wavfile.write(f'snd/{k}.wav',SR,np.round(np.clip(x*gr[:,None],-1,1)*32767).astype(np.int16))
m=mix*gr[:,None]
for id in ids: x=m[int(t0[id]*SR):int((t0[id]+E[id]['T'])*SR)];print(id,f'{20*np.log10(np.sqrt((x**2).mean())+1e-6):.1f}/{20*np.log10(np.abs(x).max()+1e-6):.1f}',end='  ')
print()
