import numpy as np,sys
from PIL import Image
from scipy.ndimage import zoom,gaussian_filter
ss=lambda a,b,x:np.clip((x-a)/(b-a),0,1)**2*(3-2*np.clip((x-a)/(b-a),0,1))
def noise(rng,h,w,cy,cx):  # cy,cx = 縦横のマス数
    a=rng.normal(size=(cy+3,cx+3));z=zoom(a,(h/cy,w/cx),order=3)[:h,:w];return z/ z.std()
def hexc(s):return np.array([int(s[i:i+2],16) for i in(0,2,4)],float)/255
def mix(c,q,t):return c*(1-t[...,None])+q*t[...,None]
def strip(rng,h,w,pal,ppm,knots,cracks,wear):
    """1枚分の板。x=木目方向 ppm=横1mの画素数"""
    B,S,D,L=[hexc(p) for p in pal];y=np.linspace(0,1,h)[:,None]*np.ones((1,w));x=(np.arange(w)/ppm)[None,:]*np.ones((h,1))
    W=.055*noise(rng,h,w,2,max(3,int(w/ppm*1.3)))+.012*noise(rng,h,w,6,int(w/ppm*6));g=y*rng.uniform(7,11)+W*9+rng.uniform(0,9)
    K=np.zeros((h,w))
    for _ in range(knots):
        kx,ky,r=rng.uniform(.1,w/ppm-.1),rng.uniform(.2,.8),rng.uniform(.016,.026);dx=(x-kx)/3.2;dy=(y-ky)*h/w*(w/ppm)
        dy=(y-ky)*.31;q=np.hypot(dx,dy);g+=np.sign(dy)*2.6*np.exp(-(q/(r*1.7))**2)*(1-np.exp(-(np.abs(dy)/.004)**2));K=np.maximum(K,1-ss(r*.55,r*.62,q));ring=np.abs(q-r*.8);K=np.maximum(K,.75*(1-ss(.0008,.0022,ring)))
    c=np.ones((h,w,3))*B*rng.uniform(.93,1.07)
    fib=noise(rng,h,w,h//5,int(w/ppm*7));fib2=noise(rng,h,w,h//3,int(w/ppm*16))
    broad=noise(rng,h,w,3,int(w/ppm*2)+1)+.35*fib
    c=mix(c,S,.55*ss(.35,.55,broad));c=mix(c,L,.50*ss(.75,.95,-broad))
    f=g-np.floor(g);d=np.minimum(f,1-f);wd=np.clip(.055+.05*noise(rng,h,w,4,int(w/ppm*3)),.0,.13);ln=1-ss(wd*.45,wd,d);br=ss(-1.1,-.5,noise(rng,h,w,9,int(w/ppm*4)))
    c=mix(c,D,.62*ln*br);c=mix(c,S,.30*ss(1.0,1.5,fib));c=mix(c,L,.26*ss(1.2,1.8,-fib));c=mix(c,D,.28*ss(1.9,2.3,fib2));c=mix(c,D,.9*K)
    for _ in range(cracks): # 割れ目
        x0=rng.uniform(0,w/ppm);ln_=rng.uniform(.15,.6);y0=rng.uniform(.15,.85);yy=y0+.018*np.interp(x[0],np.linspace(0,w/ppm,40),rng.normal(size=40));t=np.clip((x-x0)/ln_,0,1);ww=.0065*np.sin(np.pi*t)*.31/.31
        c=mix(c,D*.45,(1-ss(ww*.6,ww+1e-6,np.abs(y-yy)))*(ww>.0006));c=mix(c,L,.55*(1-ss(ww*.5,ww+1e-6,np.abs(y-yy-ww*1.5)))*(ww>.0015))
    e=np.minimum(y,1-y)+.010*noise(rng,h,w,3,int(w/ppm*9));c=mix(c,L*1.05,wear*.6*(1-ss(.012,.030,e)));return np.clip(c,0,1)
def atlas(out,H,W,n,pal,ppm,seed,kn,end=False,wear=1):
    rng=np.random.default_rng(seed);h=H//n;im=np.concatenate([strip(np.random.default_rng(seed*100+i),h,W,pal,ppm,kn[i%len(kn)],i%3,wear) for i in range(n)],0)
    if end: # 最後の帯は木口(年輪)
        B,S,D,L=[hexc(p) for p in pal];cell=h
        for k in range(W//cell):
            yy,xx=np.mgrid[0:cell,0:cell]/cell-.5;r=np.hypot(xx-rng.uniform(-.25,.25),yy-rng.uniform(-.1,.5))+.012*noise(rng,cell,cell,5,5);f=(r*rng.uniform(13,17))%1;c=np.ones((cell,cell,3))*S;c=mix(c,D,.7*(1-ss(.10,.22,np.minimum(f,1-f))));c=mix(c,L,.35*ss(.8,1.2,noise(rng,cell,cell,8,8)));im[-h:,k*cell:(k+1)*cell]=c
    Image.fromarray((im*255).astype(np.uint8)).save(out,quality=90);print(out,im.mean((0,1)))
if __name__=='__main__':
    from multiprocessing import Process
    a=Process(target=atlas,args=('tex/floor.jpg',4096,4096,8,('a5a2ae','85829a','4a4759','c6c4d0'),1024,3,[1,0,2,0,1]));b=Process(target=atlas,args=('tex/beam.jpg',2048,4096,8,('807b86','625e6e','34313f','a5a1ad'),1024,8,[0,1,0,1],True))
    a.start();b.start();a.join();b.join()
