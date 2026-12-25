import numpy as np
from PIL import Image
from scipy.ndimage import zoom,gaussian_filter,shift
from wood import ss,hexc,mix
def fbm(rng,h,w,c,o=6,ab=False):
    s=np.zeros((h,w));a=1
    for k in range(o):
        n=c*2**k;q=zoom(rng.normal(size=(max(2,int(n*h/w))+3,n+3)),1,order=1);z=zoom(q,(h/(q.shape[0]-3),w/(q.shape[1]-3)),order=3)[:h,:w];s+=a*(1-1.6*np.abs(z) if ab else z);a*=.52
    return (s-s.mean())/s.std()
def moon(n=1024):
    y,x=(np.mgrid[0:n,0:n]+.5)/n*2-1;y=-y;R=.985;r=np.hypot(x,y)/R;rng=np.random.default_rng(5);c=np.ones((n,n,3))*hexc('fbfdff');nz=fbm(rng,n,n,5);n2=fbm(rng,n,n,18,4)
    m=np.zeros((n,n))
    for cx,cy,rx,ry in[(-.42,.42,.30,.27),(-.62,.02,.22,.36),(-.30,-.32,.26,.20),(-.50,-.55,.16,.13),(.08,.50,.20,.17),(.30,.30,.21,.19),(.48,.05,.16,.24),(.30,-.02,.15,.13),(.70,.40,.10,.13),(.62,-.22,.10,.12),(-.12,.12,.14,.10)]: m=np.maximum(m,1-np.hypot((x-cx)/rx,(y-cy)/ry))
    q=np.minimum(m,.42)+.17*nz+.06*n2;c=mix(c,hexc('c3d3ee'),.9*ss(.10,.17,q));c=mix(c,hexc('aabfe4'),.65*ss(.34,.40,q));c=mix(c,hexc('dfe9f8'),.7*ss(1.1,1.5,n2+.5*nz)*(q<.05))
    for cx,cy,rr,l in[(-.05,-.68,.045,.5),(-.33,.10,.035,.22),(-.62,.18,.022,.15),(.2,-.45,.02,.12)]: # 光条クレーター
        d=np.hypot(x-cx,y-cy);t=np.arctan2(y-cy,x-cx);ray=(np.sin(t*9+3*np.sin(t*4))>.55)*(1-ss(.1*l,l,d));c=mix(c,hexc('ffffff'),np.clip(.55*ray+.95*(1-ss(rr*.9,rr*1.1,d)),0,1));c=mix(c,hexc('b9cbe9'),.8*(np.abs(d-rr*1.15)<rr*.13))
    c=mix(c,hexc('cfe0fa'),.75*ss(.86,1.,r));a=1-ss(.972,.998,r);c=np.clip(c,0,1);Image.fromarray((np.dstack([c,a])*255).astype(np.uint8)).save('tex/moon.png')
    n=512;y,x=(np.mgrid[0:n,0:n]+.5)/n*2-1;r=np.hypot(x,y);rm=.25;g=np.where(r<rm,.64,np.exp(-(r-rm)/.07)*.30+np.exp(-(r-rm)/.22)*.34)*(1-ss(.72,1,r));Image.fromarray((np.dstack([np.ones((n,n,3))*hexc('b9cdf5'),np.clip(g,0,1)])*255).astype(np.uint8)).save('tex/halo.png')
def cloud(i,kind,w=2048,h=1024):
    rng=np.random.default_rng(70+i);y,x=np.mgrid[0:h,0:w].astype(float);x=x/w;y=1-y/h;wx=fbm(rng,h,w,4,5);wy=fbm(rng,h,w,6,6);st=zoom(fbm(rng,h//8,w//32,7,4),(8,32),order=3)[:h,:w];bl=fbm(rng,h,w,11,6,True);fine=fbm(rng,h,w,30,5)
    X=x+.012*wx+.004*fine;Y=y+.011*wy+.010*fine;d=np.full((h,w),-2.)
    if kind=='puff': # 左上が高く、右下へちぎれて流れる
        n=11
        for k in range(n):
            t=k/(n-1);a=.13+.62*t;top=np.interp(t,[0,.18,.45,.75,1],[.16,.40,.27,.15,.05])*rng.uniform(.75,1.15);b=.40-.13*t
            d=np.maximum(d,1-np.hypot((X-a)/(.060+top*.23),(Y-b)/(top*.86))) if top>.03 else d
        for k in range(12): a=rng.uniform(.45,.93);d=np.maximum(d,.75*(1-np.hypot((X-a)/rng.uniform(.05,.14),(Y-(.42-.16*a)-rng.uniform(-.03,.12)+(X-a)*.35)/rng.uniform(.012,.030))))
        f=d+.125*bl+.05*st-.04;base=.36-.12*(x-.13)/.62;f-=np.maximum(0,base-y)*3.2
    else:
        for k in range(16): a=rng.uniform(.2,.8);d=np.maximum(d,.8*(1-np.hypot((X-a)/rng.uniform(.08,.22),(Y-.5-rng.uniform(-.15,.15)*(1-abs(a-.5)*1.4)+(x-.5)*.10)/rng.uniform(.012,.034))))
        f=d+.10*bl+.14*st;base=np.full((h,w),.3)
    f-=9*np.maximum(0,.06-np.minimum(np.minimum(x,1-x),np.minimum(y,1-y)))
    a=ss(.0,.045,f)*np.clip(.55+f*1.5,0,1)*(.25+.75*ss(-.03,.13,y-base)) if kind=='puff' else ss(0,.10,f)*np.clip(.35+f*1.4,0,.8)
    sf=gaussian_filter(np.clip(f,-.3,.7),13);up=sf-shift(sf,(40,18),order=1,mode='nearest');lit=gaussian_filter(up+.018*bl,3)+.006*fine
    c=np.ones((h,w,3))*hexc('3f5b97');c=mix(c,hexc('5672b1'),ss(-.10,.02,lit));c=mix(c,hexc('708cc8'),ss(.055,.105,lit));c=mix(c,hexc('aec4ee'),.55*ss(.17,.24,lit))
    Image.fromarray((np.dstack([np.clip(c,0,1),np.clip(a,0,1)])*255).astype(np.uint8)).save(f'tex/cloud{i}.png')
if __name__=='__main__':
    from multiprocessing import Pool
    with Pool(4) as p: r=[p.apply_async(moon)]+[p.apply_async(cloud,(i,k)) for i,k in enumerate(['puff','puff','puff','wisp','wisp'])];[q.get() for q in r]
