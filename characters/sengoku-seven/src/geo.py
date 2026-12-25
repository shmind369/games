# 信長の部品(base_geo.py)を流用し、人物ごとの部品だけを足す
import os,re,numpy as np
from chars import C,CH
S=re.split(r'(?m)^# -{20,}.*$',open(os.path.dirname(os.path.abspath(__file__))+'/base_geo.py').read().split("if __name__")[0])
KA=CH=='katsuie';NO=CH=='nobunaga'
if NO:
    for q_ in S: exec(q_)
else:
    for i in(0,1,2,3,4,5): exec(S[i])
    hd=S[6]; a,b=hd.index("# hair cap"),hd.index("# topknot")
    i0=hd.index("V=[(-10.5,404.5,29.5)"); face,goat,cap,knot=hd[:i0],hd[i0:a],hd[a:b],hd[b:]
    if CH=='ieyasu': face=face.replace("(462,24.5,29,-34),(469,17,15,-27),(473,8,3,-17)","(462,27.5,31.5,-37),(471,23.5,24.5,-32.5),(478,14.5,12.5,-24.5),(481,6,0,-17)")
    exec(face)
    def lock(P,W,th,name='lk',w='head',paint='hair',c=(0,440,-6)):
        P=np.array(P,float);D=np.gradient(P,axis=0);R=[]
        for p,d,wd in zip(P,D,W):
            d=d/np.linalg.norm(d);n=p-np.array(c);n-=d*(n@d);n/=np.linalg.norm(n);s=np.cross(d,n);R.append([p+s*wd,p+n*th*min(1,wd/3),p-s*wd,p-n*th*.6*min(1,wd/3)])
        V,F=loft(R);add(name,V,F,paint,w,grp='Hair')
    def spike(B,tip,w,name='spike',wt='knot',paint='hair',grp='Hair',bend=(0,2,0),fl=.6):
        B=np.array(B,float);tip=np.array(tip,float);d=tip-B;m=B+d*.45+np.array(bend,float);d/=np.linalg.norm(d);up=np.array([0,0,1.]) if abs(d[1])>.8 else np.array([0,1.,0]);a=np.cross(d,up);a/=np.linalg.norm(a);c=np.cross(a,d)
        V=[B+a*w*.55,B+c*w*.4,B-a*w*.55,B-c*w*.4,m+a*w,m+c*w*fl,m-a*w,m-c*w*fl*.7,tip];F=[(i,(i+1)%4,4+(i+1)%4,4+i) for i in range(4)]+[(4+i,4+(i+1)%4,8) for i in range(4)]+[(3,2,1,0)];add(name,V,orient(V,F),paint,wt,grp=grp)
    if C.get('goatee'):
        n0=len(parts);exec(goat);g=C['goatee'];p=parts[n0]
        if g<1: v=p['v'];v[:,1]=403+(v[:,1]-403)*(.75 if g>.52 else .8);v[:,0]*=.75 if g>.52 else 1.05;v[:,2]=30.5+(v[:,2]-30.5)*.8
    # ---- hair caps
    if CH=='mitsuhide': cap=cap.replace("(0,457),(14,462.5),(33,463),(47,462),(54,452),(63,447)","(0,470),(14,464),(33,460),(47,455),(54,447),(63,440)")
    if CH=='tokichiro': cap=cap.replace("(0,457),(14,462.5),(33,463),(47,462),(54,452)","(0,455),(14,455),(33,455),(47,454),(54,450)")
    if CH in('nagahide','katsumasa'): cap=cap.replace("(0,457),(14,462.5),(33,463),(47,462)","(0,461),(14,463.5),(33,464.5),(47,461)")
    if KA: cap=cap.replace("(0,457),(14,462.5),(33,463)","(0,460),(14,464),(33,464)")
    if CH=='ieyasu':
        LN=[(0,457),(20,457),(40,457),(52,452),(58,446),(64,440),(70,428),(76,425.5),(84,437),(90,438),(98,439),(108,430),(118,420),(135,417),(158,415.5),(180,414.5)]
        cap=re.sub(r"LINE=\[.*?\]\n","LINE=LN\n",cap,count=1).replace("q=hp(a,y,j if t>=0 else -6)","q=hp(a,y,j if t>=0 else -6);q=hp(a,y,-9) if q[2]>7-24*max(0,(y-446)/36)**1.6 else q")
    cap=cap[:cap.index("for sg in(1,-1):    # pointed")]
    if CH=='ieyasu':
        cap=cap.replace("    rings.append(rr)","    rings.append(fixline(rr,t))").replace("j=(1.1 if (i+int(t*10))%2 else -.4)*(0<t<.9)","j=0")
        bz=lambda y:7-24*max(0,(y-446)/36)**1.6
        def fixline(rr,t):
            n=len(rr)
            for i in range(n//2+1):
                if t<0 or i==0: continue
                y0=lo[i-1]+(480.5-lo[i-1])*t**.9;y1=lo[i]+(480.5-lo[i])*t**.9
                if hp(az[i-1],y0)[2]>bz(y0) and hp(az[i],y1)[2]<=bz(y1):
                    k=min(np.linspace(0,1,60),key=lambda k:abs(hp(az[i-1]+(az[i]-az[i-1])*k,y0+(y1-y0)*k)[2]-bz(y0+(y1-y0)*k)));q=hp(az[i-1]+(az[i]-az[i-1])*k,y0+(y1-y0)*k);rr[i]=q;rr[-i]=(-q[0],q[1],q[2])
            return rr
    exec(cap)
    ty=dict(fan=(484,-17),bun=(484,-19)).get(C['knot'])
    if ty:
        B0=np.array([0,ty[0],ty[1]],float)
        V,F=loft([sect(474,0,8.5,-6,-27,8,2),sect(482,0,6.4,-10,-24,8,2),sect(488,0,7.0,-11,-26,8,2)]);add('tie',V,F,'tie','knot',grp='Hair')
    if C['knot']=='fan':
        for tip,w,b in(((0,520,-10),8.5,2),((11,516,-15),7.5,2),((-11,515,-17),7.5,2),((19,505,-20),7,2),((-19,504,-21),7,2),((0,517,-31),9,2),((10,510,-39),8,3),((-10,509,-40),8,3),((0,503,-50),8.5,4),((11,494,-44),7,3),((-11,493,-45),7,3)): spike(B0-[0,2,0],np.array(tip)*[1.12,1,1]-[0,5,0],w*1.25,bend=(0,b,0),fl=.8)
    if C['knot']=='bun':
        k=1.12 if KA else 1.
        pts=[(np.sin(t)*np.cos(f)*16*k,497+np.cos(t)*15*k,-23+np.sin(t)*np.sin(f)*17*k) for t in(.25,.8,1.35,1.9,2.6) for f in np.arange(8)/8*2*np.pi+t]
        V,F=hull(pts);add('bun',V,F,'hair','knot',grp='Hair')
        for tip in((9,519,-24),(-11,516,-20),(17,510,-30),(-18,508,-33),(0,515,-43),(12,495,-43),(-10,493,-44),(0,520,-12))+(((23,503,-14),(-24,499,-15),(19,493,-20),(-20,512,-14)) if KA else ()):
            tip=np.array(tip)*[k,1,1]+[0,(k-1)*18-4,0];c=np.array([0,497,-23.]);spike(c+(tip-c)*.35,tip+(tip-c)*.06,8*k,fl=.7,bend=(0,1,0))
    if CH=='mitsuhide':
        for g in(1,-1):
            f=0 if g>0 else 3
            lock([(g*.5,478,17),(g*7,475,31.5),(g*17.5,467,32.5),(g*26,453,24),(g*29.5,438,17),(g*29,421+f,17)],[4,7.5,9,7.5,5,.5],3.6)
            lock([(g*4,480,6),(g*17,475,24),(g*28.5,462,18),(g*33,447,9),(g*32.5,433,7),(g*32,419-f,8)],[5,9,9,7,4.5,.5],3.4)
            lock([(g*10,480,-6),(g*25,474,4),(g*32.5,459,0),(g*34,446,-3),(g*36.5,439,-6)],[6,10,9,6,.5],3.2)
            for x0,z0,x1,y1,z1,w in((30,-15,36,411,-20,8),(28,-26,33,405,-36,9),(19,-35,23,401,-46,9),(7,-39,8,403,-49,8.5)): lock([(g*x0*.9,456,z0*.9),(g*x0*1.02,438,z0*1.02),(g*x0*1.0,420,z0*1.04),(g*x1,y1,z1)],[7,w,w*.95,.5],3.6)
    if KA:
        for g in(1,-1):
            for P in([(28,465,8),(32,456,6),(35,450,4),(41,453,2)],[(29,457,-4),(33.5,446,-6),(37,439,-7),(43.5,441,-7)],[(29,448,-13),(33,435,-15),(36,426,-16),(43,426,-15)],[(29,463,-18),(33,455,-22),(37,448,-24),(43,450,-25)],[(27,444,-24),(30,430,-26),(32,420,-28),(39,417,-29)],[(20,444,-32),(23,429,-34),(24,418,-36),(30,412,-41)],[(10,446,-36),(12,428,-39),(13,416,-40),(17,407,-47)],[(2,444,-37),(3,428,-40),(4,415,-42),(6,405,-48)],[(31,436,1),(33,428,2),(35,421,3),(40,419,5)]): lock([(g*x,y,z) for x,y,z in P],[9,10,8.5,.5],4)
        # beard: top edge follows the cheek, open under the mouth
        az=np.radians(np.linspace(-100,100,17));top=np.interp(np.abs(np.degrees(az)),[0,18,32,50,75,100],[410,411,418,424,434,440])
        R=[]
        for t,hw,zf,zb in((-.12,22,27,-30),(0,29,34.8,-30),(.3,34.5,40.5,-24),(.62,34,42.5,-12),(.85,25,40,2),(1,13,34,14)):
            r=[]
            for i,(a_,y0) in enumerate(zip(az,top)):
                ye=377+(np.degrees(a_)/100)**2*22;y=y0+(ye-y0)*max(t,0)+(-2 if t<0 else 0)+(2.2 if (i%2 and t>.5) else 0);h_=hw+(1.2 if i%2 else 0);r.append((np.sin(a_)*h_,y,(zf+zb)/2+np.cos(a_)*(zf-zb)/2))
            r+=[(r[-1][0]*.55,r[-1][1],r[-1][2]+3),(r[0][0]*.55,r[0][1],r[0][2]+3)];R.append(r)
        V,F=loft(R);add('beard',V,F,'hair','head',grp='Hair')
        for x,y,z,w in((0,368,34,8),(-9,371,34,7),(9,371,34,7),(-18,377,31,7),(18,377,31,7),(-26,386,24,7),(26,386,24,7),(-32,397,14,6.5),(32,397,14,6.5)): spike((x*.86,y+20,z-6),(x*1.16,y,z+1),w*1.15,'beard','head',bend=(0,0,2),fl=.8)
    if CH=='tokichiro':
        def bandpt(a,o,k):
            a_=np.radians(a);y=455.5-7*(1-np.cos(a_))/2*1.6+o;return hp(a,y,k)
        n=20;A=np.arange(n)/n*360;V=[bandpt(a,o,k) for o,k in((-5.2,-1),(-5.2,2.4),(5.2,2.4),(5.2,-1)) for a in A];F=[(i*n+j,i*n+(j+1)%n,((i+1)%4)*n+(j+1)%n,((i+1)%4)*n+j) for i in range(4) for j in range(n)];add('band',V,orient(V,F),'band','head',grp='Hair')
        V,F=hull([(x,y,z) for x in(-5,5) for y in(440,449) for z in(-43,-50)]);add('bknot',V,F,'white','head',grp='Hair')
        for g,l in((1,0),(-1,5)): lock([(g*3,446,-48),(g*7,434,-52),(g*10,420,-54),(g*13,405+l,-52)],[2.6,4.2,5,5.6],1.1,'tail','knot','white',c=(0,425,0))
        rg=np.random.default_rng(4)
        for y0,na,L,off in((459,12,19,0),(467,10,23,14),(474,7,25,5),(480,4,25,30)):
            for i in range(na):
                a=off+i*360/na+rg.uniform(-9,9);b=hp(a,min(y0,480),-5);o=hp(a,min(y0,480),0);d=np.array([o[0],0,o[2]+5.]);d/=np.linalg.norm(d)+1e-6;el={459:.25,467:.7,474:1.3,480:2.8}[y0];d=d+[0,el,0];d/=np.linalg.norm(d);l=L*rg.uniform(.72,1.22);tw=np.array([d[2],0,-d[0]])*rg.uniform(-3,6)
                spike(b,np.array(o)+d*l+tw,9.2,'spike','head',bend=np.array([0,1.5,0])+d*2,fl=.75)
    exec(S[7][:S[7].index("# collar: u around neck")])
    # ---- 袖(肩の板)
    def sode():
        G=[]
        for x,r in((60,26.5),(76,27.2),(92,27),(107,25.5)): G.append([(x,361+r*np.cos(t)*.98,-3+r*np.sin(t)) for t in np.radians(np.linspace(-112,112,9))])
        for g,n in((1,'L'),(-1,'R')):
            H=[[(g*a,b,c) for a,b,c in r] for r in G];sheet('sode'+n,H,2.,'sode','dark',('arm','Left' if g>0 else 'Right'),'Body',flip=-g)
    sode()
    if KA:
        s7=S[7];i,j=s7.index("M=[ # mantle"),s7.index("for sg in(1,-1):\n    V,F=loft([[(sg*37");exec(s7[i:j]);exec(s7[s7.index("# cape rows"):])
        # fur tufts: along the mantle edge, over it, and along the cape outline
        rg=np.random.default_rng(2);ctr=np.array([0,372,-8.])
        def tuft(p,d,L,w,wt):
            d=np.array(d,float);d/=np.linalg.norm(d);p=np.array(p,float);n=p-ctr if wt=='mantle' else np.array([0,.1,-1.]);n=n-d*(n@d);n/=np.linalg.norm(n);a=np.cross(d,n)
            V,F=hull([p-d*L*.5+a*w*.8-n*1.2,p-d*L*.5-a*w*.8-n*1.2,p-d*L*.3+n*.8,p+a*w-n*1.4,p-a*w-n*1.4,p+n*2.4,p+d*L-n*.6]);add('fur',V,F,'fur',wt,grp='Cape')
        for i in range(len(U)*2-1):
            q=i/2;k=int(q);f=q-k;r=U[k] if f==0 else [(a+b)/2 for a,b in zip(U[k],U[k+1])]
            for lv,L in((4,17),(3,16),(2,15),(1,13),(0,9)):
                p=r[lv];s=r[min(lv+1,4)]-r[max(lv-1,0)];s=s/np.linalg.norm(s);n=p-ctr;n[1]=max(n[1],0)*.6+6;n/=np.linalg.norm(n);tuft(p+n*.8,s*.85+n*(.30 if lv<4 else .12)+rg.normal(0,.13,3),L*rg.uniform(.8,1.3),9.5,'mantle')
        for cols,g in(([0,1],1),([1,3],1),([3,5],1),([5,6],1),([6,7],1),([0,1],-1),([1,3],-1),([3,5],-1),([5,6],-1),([6,7],-1)):
            a,b=np.array(BOT[cols[0]],float),np.array(BOT[cols[1]],float);m=max(2,int(np.linalg.norm(a-b)/12.5))
            for t in(np.arange(m)+.5)/m: p=(a+(b-a)*t)*[g,1,1];tuft(p+[0,2,0],[rg.uniform(-.35,.35),-1,-.15],15*rg.uniform(.7,1.35),8.5,'cape')
        for g in(1,-1):
            for t in np.linspace(.16,.98,17): p=(np.array(TOP[7])*(1-t)+np.array(BOT[7])*t+[0,0,-5*np.sin(pi*t)])*[g,1,1];tuft(p+[-2*g,0,0],[g*.8,-1.,0],15*rg.uniform(.7,1.3),8.5,'cape')
        # chest strap with two knobs
        V,F=loft([[(x,y,z) for y,z in((349,zf),(349,zf+3.4),(357.5,zf+3.4),(357.5,zf))] for x,zf in((-41,35),(-30,39),(-14,41.2),(14,41.2),(30,39),(41,35))]);add('strap',V,F,'gold','torso')
        for g in(1,-1):
            V,F=loft([[(g*38+r*np.sign(np.cos(t))*abs(np.cos(t))**.6,354+r*1.1*np.sign(np.sin(t))*abs(np.sin(t))**.6,z) for t in(np.arange(8)+.5)/8*2*pi] for z,r in((34,8),(43,8),(45.5,5.5))]);add('button',V,F,'gold','torso')
            V,F=loft([[(g*x,y,z),(g*(x+6),y,z-4),(g*(x+6),y,z-7),(g*x,y,z-4)] for x,y,z in((37,382,31),(37,366,38.5),(38,352,40),(43,335,38),(48,318,30))]);add('sash',V,F,'gold','torso')
    else:
        ys=[None,380,357,334,305,272,235,190,150,119]
        IN=[(27,399,-4),(30,380,33.5),(33,357,40.5),(35,334,46.5),(37,305,50),(40,272,54),(45,235,60),(51,190,67),(55,150,67),(58,119,67)]
        MI=[(55,397,-4),(55,380,28),(53,357,38.5),(52,334,44),(52,305,46),(58,272,49),(68,235,55),(77,190,61),(83,150,62),(87,119,62)]
        OU=[(90,392,-4),(84,377,19),(76,356,30.5),(67,333,33),(62,305,34),(69,272,33),(84,235,36),(98,190,37),(107,150,37),(114,121,37)]
        BO=[(90,392,-4),(84,377,-27),(76,356,-36.5),(67,333,-37),(61,305,-30),(68,272,-30),(83,235,-35),(97,190,-39),(106,150,-41),(113,121,-42)]
        BZ=[(-31,399),(-38,381),(-41.5,357),(-42,334),(-39.5,305),(-39,272),(-44,235),(-52,190),(-55,150),(-57,117)]
        def sh(nm,G,po,pi_,flip,Q=None): sheet(nm,G,2.2,po,pi_,'coat','Coat',flip=flip)
        for g,n in((1,'L'),(-1,'R')):
            m3=lambda p:np.array(p,float)*[g,1,1]
            sh('coatF'+n,[[m3(r[i]) for i in range(10)] for r in(IN,[(np.array(a)+b)/2+[0,.4*(a[2]>0),.8*(a[2]>0)] for a,b in zip(IN,MI)],MI,[(np.array(a)+b)/2+[0,.4*(a[2]>0),1.6*(a[2]>0)] for a,b in zip(MI,OU)],OU)],'coatF','coati',-g)
            sh('coatS'+n,[[m3(a) for a in OU[3:]],[m3((np.array(a)+b)/2+[5*min(1,max(0,(334-a[1])/60)),0,0]) for a,b in zip(OU[3:],BO[3:])],[m3(a) for a in BO[3:]]],'coatS','coati',-g)
        cols=[]
        for f in(0,.25,.5,.78,1):
            c=[]
            for i,(z,y) in enumerate(BZ):
                o=np.array(BO[i],float)
                if i==0: c.append(np.array({0:(0,399,-31),.25:(19,400,-24),.5:IN[0],.78:MI[0],1:tuple(o)}[f],float))
                else: c.append(np.array([o[0]*f,y+(o[1]-y)*f**2,z+(o[2]-z)*f**2.6]))
            cols.append(c)
        sh('coatB',cols[::1][::-1]+[[p*[-1,1,1] for p in c] for c in cols[1:]],'coatB','coati',-1)
        lo=[(29.5,366,39.5),(29,381,33),(29.5,389,18),(29,396,-3),(20,397,-25),(0,396,-33)];hi=[(24.5,367,42.5),(23.5,383,36),(24,398,21),(24.5,407,-3),(17.5,409,-23.5),(0,408.5,-31.5)]
        H=[[np.array(a)*(1-t)+np.array(b)*t+[1.6*np.sin(pi*t),0,0] for t in(0,.5,1)] for a,b in zip(lo,hi)];H=H+[[p*[-1,1,1] for p in r] for r in H[-2::-1]]
        sh('coatN',H,'ctrim','ctrim',-1)
    k8=S[8].replace("Pm,Ts,En=np.array([55,318,90.]),np.array([61,272,45.]),np.array([99,184,-44.])","Pm,Ts,En=(np.array([35,314,97.]),np.array([74,264,56.]),np.array([141,152,-66.]))")
    exec(k8)
SX=1.
if KA: # 恰幅を良くする
    for p in parts:
        v=p['v'];w=p['w'][0] if isinstance(p['w'],tuple) else p['w']
        if w in('torso','hips','skirt','mantle','cape','neck'): v[:,0]*=1.10;v[:,2]*=1.10 if w not in('neck',) else 1.04
        elif w=='leg': v[:,0]=v[:,0]*1.07+np.sign(v[:,0])*0;v[:,2]*=1.06
        elif w=='arm': k=1.16-.10*np.clip((np.abs(v[:,0])-110)/70,0,1);v[:,1]=361+(v[:,1]-361)*k;v[:,2]=-3+(v[:,2]+3)*k
        elif w=='katana': v[:,0]+=4;v[:,2]+=3
# ---- 抜ける刀: 柄・鍔・刀身は Sword の骨、鞘は Katana の骨
_t=np.linspace(0,.96,14);_o=[Ts+d*3+(En-Ts-d*3)*q+np.array([3.5,5,0])*np.sin(pi*q) for q in _t];_o[0]=Ts+d*2
E0=np.array([3.5,5,0.]);E0-=d*(E0@d);E0/=np.linalg.norm(E0)
_R=[]
for i,c in enumerate(_o):
    t_=np.array(_o[min(i+1,13)])-_o[max(i-1,0)];t_/=np.linalg.norm(t_);e=E0-t_*(E0@t_);e/=np.linalg.norm(e);a=np.cross(t_,e);k=1. if i<12 else .8 if i==12 else .12
    c=np.array(c)+(e*(-1.3) if i==13 else 0);_R.append([c+e*3.5*k,c+a*.8*k+e*.4,c+a*.7*k-e*2.5*k,c-e*2.9*k,c-a*.7*k-e*2.5*k,c-a*.8*k+e*.4])
V,F=loft(_R);add('blade',V,F,'blade','sword',Q=[(t,j,0) for t in _t for j in(1,.35,0,0,0,.35)],grp='Sword')
V,F=tube([_o[0],_o[0]+d*5],[(4,2.4)]*2,8);add('habaki',V,F,'gold','sword',grp='Sword')
for p in parts:
    if p['name'] in('pommel','hilt','tsuba'): p['w']='sword';p['grp']='Sword'
if KA:
    for p in parts[-2:]: p['v']+=[4,0,3]
if __name__=='__main__': print(CH,len(parts),sum(len(p['f']) for p in parts))
