"""カット13〜20の効果音。音の部品は sfx.py と同じ。python3 sfx2.py → snd/*.wav"""
src=open('sfx.py').read().replace("N=60*SR","N=30*SR").replace("'ev.json'","'ev2.json'").replace("int(60/per)","int(30/per)").replace("0,59.8,2600","0,29.8,1300")
a=src.index('# ---- 風と川');b=src.index('# ---- 部品');c=src.index("# ---- 布");i0=src.index("def ir(");i1=src.index("far=cur(")
X_=[src[:a],src[i0:i1],src[a:src.index('# ---- 笛')],src[b:c],src[c:src.index("for id in E:\n    for w in('ushi','ben'):\n        if w not in E[id]: continue\n        v,pn")],src[src.index("def flap("):src.index("# ---- 足音")],src[src.index("def lands("):src.index("for id in E:\n    t0=")]];X_[2]=X_[2][X_[2].index('for ch in(0,1)'):]
exec(X_[0]);exec(X_[1])
S={k:np.zeros((N,2)) for k in('ambience','foley','fight')}
wg=cur([[0,-20],[2.9,-21],[3.05,-33],[3.7,-33],[4.6,-24],[5,-22],[6.6,-20],[7.2,-17],[9,-18],[10.4,-22],[11.2,-20],[13,-23],[13.1,-28],[14,-26],[16,-22],[20,-19],[22,-21],[25,-21],[26,-20],[27.5,-17.5],[28.6,-21],[29.2,-19],[30,-20]])
rg=wg-9;rg=np.where((T>3)&(T<4.6),rg-3,rg)
exec(X_[2]);exec(X_[3]);exec(X_[4])
t0={k:E[k]['t0'] for k in E}
for id in E:
    for w in('ushi','ben'):
        if w not in E[id]: continue
        v,pn,di=track(id,w,((6,.5),(9,.5),(12,.9)));g={'13':.06,'14':.03,'15':.016,'16':.016,'17':.03,'18':.018,'19':.016,'20':.035}[id];x=cl[w]*np.minimum(v,6)**1.15*g*np.minimum(1.8/di,1.2);a=(pn*.6+1)*np.pi/4;S['foley']+=np.stack([x*np.cos(a),x*np.sin(a)],1)*1.2
exec(X_[5]);exec(X_[6])
def D(id): A=np.array(E[id]['ushi']);return lambda t:float(np.interp(t,np.arange(len(A))/120,A[:,19]))
# ---- 13 握る: 革と木がきしむ「ギュッ」
z=t0['13']
def grip(d,p):
    n=int(d*SR);u=np.linspace(0,1,n);r=170+150*u**.7+25*np.interp(u,np.linspace(0,1,14),rng.uniform(-1,1,14));q=np.cumsum(r)/SR;k=(np.diff(np.floor(q),prepend=0)>0)*rng.uniform(.45,1,n);y=0
    for f,kk,g in((620,.006,.8),(1180,.005,1),(1960,.004,.75),(3100,.002,.35)): t=tt(.04);y=y+fftconvolve(k,np.sin(2*np.pi*f*t)*np.exp(-t/kk))[:n]*g
    e=np.minimum(u/.12,1)*np.minimum((1-u)/.10,1)*(.35+.65*u);return (norm(y)*.7+norm(bp(nz(d)[:n],700,3800,1))*.38)*e*p
put('foley',z+.47,grip(.36,.42),1,-.12);put('foley',z+.80,norm(np.sin(2*np.pi*95*tt(.12)))*env(.12,.003,.03)*.16);put('foley',z+.86,grip(.16,.12),1,-.12);put('foley',z+.42,creak(.45,46,.06),1,-.1);put('foley',z+.86,metal(.025,.9,.8),1,-.3)
put('foley',z+1.55,breath(1.2,.055))
# ---- 14 一瞬の静寂 → 呼吸
z=t0['14'];put('foley',z+.62,breath(.55,.075,False));put('foley',z+1.22,breath(.70,.085))
# ---- 足音(着地の時刻は動きから)
for id,gu,gb in(('15',.34,.10),('16',.30,.55),('18',.40,.3),('19',.32,.6),('20',.14,.3)):
    for w in('ushi','ben'):
        if w not in E[id]: continue
        L=sorted(lands(id,w))
        for t,h,pn in L:
            if w=='ushi' and (h>.5 or (id=='19' and 1.0<t<3)): continue
            k=1
            if id=='15' and w=='ushi': k=cur([[0,.35],[1.6,.7],[2.2,1.0],[4,1.45]],t)
            if id=='18' and w=='ushi': k=np.clip(3.6/D(id)(t),.25,1.4)
            sp=1.
            put('fight',t0[id]+t,step(.85 if w=='ben' else .32,1),(gb if w=='ben' else gu)*k*min(1.2,.6+h*3),pn*.7)
            if w=='ushi' and id in('15','18') and h>.1: put('fight',t0[id]+t+.004,norm(bp(nz(.09),1200,6500,1))*env(.09,.002,.02)*.10*k,1,pn*.7)   # 草鞋が板を蹴る
print({i:[round(x[0],2) for x in sorted(lands(i,'ushi'))] for i in('15','18')})
put('fight',t0['15']+1.64,step(.6,1),.75,-.3);put('fight',t0['15']+1.63,creak(.3,38,.10),1,-.3);put('fight',t0['15']+1.62,flap(.5,.30,14),1,-.2);put('fight',t0['15']+2.2,flap(1.8,.20,13),1,-.2)
put('fight',t0['18']+1.08,step(.5,1),.32,-.1);put('foley',t0['18']+1.5,flap(2.4,.10,13),1,-.1)
# ---- 風切り: 刃の速さから
def woosh(vv,tn,ref,bands,g,pan):
    u=np.clip(np.interp(T,tn,vv,left=0,right=0)/ref,0,1.6);b=rng.standard_normal(N);x=0
    for a,c,k,q in bands: x=x+rmsn(bp(b,a,c,1))*k*u**q
    a=(pan*.7+1)*np.pi/4;S['fight'][:]+=np.stack([x*np.cos(a),x*np.sin(a)],1)*1.2*g
pk={}
for id,g in(('16',.19),('19',.21)):
    F=C[id]['tipFps'];tip=np.array(C[id]['tip'])[:,3:6];v=np.linalg.norm(np.gradient(tip,1/F,axis=0),axis=1);v=np.convolve(v,np.hanning(9)/np.hanning(9).sum(),'same');tx=t0[id]+np.arange(len(v))/F;ct=np.array(C[id]['f']);v=np.where(tx-t0[id]<1.75,v,v*.3)
    pn=np.clip((np.interp(T,tx,tip[:,2])-np.interp(T,t0[id]+np.arange(len(ct))/30,ct[:,5]))/2.6,-1,1)
    woosh(v,tx,v.max(),((70,170,.85,1.6),(170,420,1.15,2.),(420,1100,.9,2.8),(1100,3200,.42,4.),(3200,8000,.13,5.)),g,pn);j=v.argmax();pk[id]=tx[j]
    d=.5;t=tt(d);put('fight',tx[j]-.10,np.sin(2*np.pi*(92*t-38*t*t))*np.exp(-((t-.13)/.07)**2)*.30,1,-.1)   # 「ブオンッ」の腹に来る低い成分
    put('fight',tx[j]+.10,flap(.45,.22,15),1,.3);put('fight',tx[j]+.30,metal(.05,.92,.9),1,.3)
print('振りの最速',{k:round(float(v),2) for k,v in pk.items()})
for id in('15','16','18','19'):   # 体が風を切る
    U=np.array(E[id]['ushi']);tu=t0[id]+np.arange(len(U))/120
    for k,g in((6,.03),(9,.03),(12,.05)):
        q=np.linalg.norm(np.gradient(U[:,k:k+3],1/120,axis=0),axis=1);q=np.maximum(np.convolve(q,np.hanning(15)/np.hanning(15).sum(),'same')-2.,0);woosh(q,tu,9,((260,800,1.,1.6),(800,2400,.7,2.1),(2400,6500,.2,2.8)),g,np.zeros(N))
def slide(t,d,p,pn=0):   # 「ザッ!」草鞋が板をこする
    u=np.linspace(0,1,int(d*SR));n=nz(d)[:len(u)];g=np.interp(u*d*70,np.arange(int(d*70)+2),rng.uniform(.35,1,int(d*70)+2));x=(norm(bp(n,450,1800,1))+norm(bp(n,1800,6800,1))*.75)*g*np.minimum(u/.02,1)*np.exp(-u*2.6)*np.minimum((1-u)/.15,1);put('fight',t,x*p,1,pn)
z=t0['16'];put('fight',z+1.88,step(.4,1),.45,-.4);slide(z+1.88,.45,.30,-.4);slide(z+.98,.25,.16,-.2);put('fight',z+.55,breath(.4,.10,False),1,.4);put('foley',z+2.7,breath(1.1,.05),1,.4)
z=t0['17'];put('foley',z+.20,breath(.30,.17,False));put('foley',z+1.75,breath(.9,.045))   # 息をのむ
z=t0['18'];put('foley',z+.15,breath(.9,.09),1,.45);put('foley',z+2.6,breath(.6,.07,False),1,.45);put('foley',z+3.4,metal(.05,.9,.9),1,.3)
z=t0['19'];put('fight',z+.62,breath(.28,.14,False),1,.35);put('fight',z+1.12,step(.5,1),.5,-.1);put('fight',z+1.88,step(.6,1),.85,-.1);put('fight',z+1.915,step(.45,1),.6,.1);slide(z+1.89,.98,.80,0);slide(z+1.89,.18,.40,0);put('fight',z+2.1,creak(.5,30,.09));put('foley',z+3.0,breath(.55,.07,False));put('foley',z+3.6,breath(.8,.08));put('fight',z+1.2,flap(.6,.25,13),1,-.2)
z=t0['20'];put('foley',z+.1,flap(2.2,.10,8),1,-.35);put('foley',z+2.4,flap(2.3,.13,7),1,-.3);put('foley',z+1.27,norm(bp(nz(.5),500,3200,1))*np.sin(np.pi*np.linspace(0,1,int(.5*SR)))**1.5*.05,1,-.4);put('foley',z+1.9,metal(.06,.95,1.2),1,.2);put('foley',z+1.5,creak(.6,27,.035),1,-.3)
# ---- まとめ
I=ir(1.1,.20,3200,9);S['foley']+=rev(S['foley'],I)*.16;S['fight']+=rev(S['fight'],ir(1.6,.33,3000,10))*.20
G={'ambience':-9,'foley':3,'fight':-1.5};mix=0
fade=np.minimum(np.minimum(T/.05,1),np.clip((30-T)/.45,0,1))[:,None]
for k in S: S[k]=np.stack([hp(S[k][:,i],32,1) for i in(0,1)],1)*db(G[k])*fade;mix=mix+S[k]
from scipy.ndimage import minimum_filter1d,uniform_filter1d
q=np.abs(mix).max(1);fr=np.maximum.reduceat(q,np.arange(0,N,48));need=np.minimum(1,.80/np.maximum(fr,1e-6));gr=uniform_filter1d(minimum_filter1d(need,41),20);gr=np.interp(np.arange(N),np.arange(len(gr))*48+24,gr);print('最大の抑え',round(20*np.log10(gr.min()),1),'dB','元のピーク',q.max().round(2))
for k,x in list(S.items())+[('mix',mix)]: wavfile.write(f'snd/{k}.wav',SR,np.round(np.clip(x*gr[:,None],-1,1)*32767).astype(np.int16))
st=[0,3,5,9,13,16,20,25,30];R={k:np.clip(x,-1,1) for k,x in list(S.items())+[('mix',mix)]};print('cut',*R)
for i in range(8): print(13+i,' '.join(f'{20*np.log10(np.sqrt((x[st[i]*SR:st[i+1]*SR]**2).mean())+1e-6):6.1f}/{20*np.log10(np.abs(x[st[i]*SR:st[i+1]*SR]).max()+1e-6):6.1f}' for x in R.values()))
